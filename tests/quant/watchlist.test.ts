// The saved watchlist (HMDI-2): what a save may hold (shared/watchlist.ts), the server's parameterized table, and
// the quote state of each row.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkWatchlist, cleanLabel, normalizeWatchSymbol, quoteStateOf, quoteSymbolOf, DEFAULT_WATCHLIST, WATCHLIST_MAX } from "../../shared/watchlist";

test("symbols: stocks, class shares, indexes, futures roots and the chart's pairs; nothing else", () => {
  for (const ok of ["SPY", "brk/b", " nvda ", "$SPX", "^GSPC", "/ES", "BTC-USD", "ES=F", "BRK.B"]) assert.ok(normalizeWatchSymbol(ok), ok);
  assert.equal(normalizeWatchSymbol(" spy "), "SPY");
  for (const bad of ["", " ", "SPY;DROP TABLE", "<script>", "A B", "$$SPX", "TOOLONGSYMBOLNAMEXX", "'SPY'", "S\u0000PY", 42, null, undefined, {}]) {
    assert.equal(normalizeWatchSymbol(bad as any), null, JSON.stringify(bad));
  }
});

test("a save: duplicates dropped, labels cleaned, any bad entry refuses the whole save, at most 50", () => {
  const c = checkWatchlist({ symbols: [{ symbol: "spy", label: "S&P\u0007 ETF" }, "SPY", { symbol: "nvda" }, "^GSPC"] });
  assert.ok(c.ok);
  if (c.ok) assert.deepEqual(c.list, [{ symbol: "SPY", label: "S&P ETF" }, { symbol: "NVDA", label: "NVDA" }, { symbol: "^GSPC", label: "^GSPC" }]);
  const bad = checkWatchlist({ symbols: ["SPY", "DROP TABLE x"] });
  assert.equal(bad.ok, false);
  if (!bad.ok) assert.match(bad.error, /not a ticker: "DROP TABLE x"/);
  assert.equal(checkWatchlist({ symbols: "SPY" }).ok, false);
  assert.equal(checkWatchlist(null).ok, false);
  const fifty = Array.from({ length: WATCHLIST_MAX }, (_, i) => `T${i}`);
  assert.equal(WATCHLIST_MAX, 50);
  assert.ok(checkWatchlist({ symbols: fifty }).ok);
  const over = checkWatchlist({ symbols: [...fifty, "ZZZ"] });
  assert.equal(over.ok, false);
  if (!over.ok) assert.match(over.error, /at most 50 tickers \(got 51\)/);
  // Fifty-one entries that are duplicates of fifty: allowed (the cap counts distinct tickers).
  assert.ok(checkWatchlist({ symbols: [...fifty, "T0"] }).ok);
  assert.equal(cleanLabel("x".repeat(40), "X").length, 16);
  assert.equal(cleanLabel("\u0000\u001f", "QQQ"), "QQQ");
  assert.ok(checkWatchlist({ symbols: DEFAULT_WATCHLIST }).ok, "the default list passes its own check");
});

test("quotes: Schwab spelling, and pairs are not quoted (not read, never zero)", () => {
  assert.equal(quoteSymbolOf("SPY"), "SPY");
  assert.equal(quoteSymbolOf("^GSPC"), "$SPX");
  assert.equal(quoteSymbolOf("BTC-USD"), null);
  assert.equal(quoteSymbolOf("ES=F"), null);
  assert.equal(quoteStateOf({ last: 685.2, stale: false }, true), "live");
  assert.equal(quoteStateOf({ last: 685.2, stale: true }, true), "stale");
  assert.equal(quoteStateOf({ last: 685.2, stale: null }, true), "stale", "age unknown in the session is not live");
  assert.equal(quoteStateOf({ last: 685.2, stale: false }, false), "closed");
  assert.equal(quoteStateOf({ last: 0, stale: false }, true), "not_read", "a zero price is not a quote");
  assert.equal(quoteStateOf(null, true), "not_read");
});

test("server: one small table, parameterized writes, every save checked, behind /api", () => {
  const src = readFileSync("server/watchlistStore.ts", "utf8");
  const tbl = readFileSync("server/watchlistTable.ts", "utf8");
  assert.match(tbl, /CREATE TABLE IF NOT EXISTS watchlist_saved/);
  assert.match(tbl, /VALUES \(1, \?, \?, 1\)/);
  assert.match(tbl, /WHERE id = 1 AND version = \?/);
  for (const f of [src, tbl]) assert.doesNotMatch(f, /\$\{[^}]*\}\s*(WHERE|VALUES|SET)/, "no value is put into SQL text");
  assert.match(src, /const c = checkWatchlist\(req\.body\);\n\s*if \(!c\.ok\) return res\.status\(400\)/);
  assert.match(src, /if \(r\.stale\) return res\.status\(409\)/);
  assert.match(src, /app\.put\("\/api\/watchlist"/);
  const routes = readFileSync("server/routes.ts", "utf8");
  assert.match(routes, /registerWatchlistRoutes\(app\);/);
});

// ── Review of #369: prices of 1,000 and more, saves only after the saved list is read, versions ───────────────
import { watchPrice } from "../../shared/watchlist";
import { applyWatchOps, createWatchSync, STALE_NOTICE, watchRetryMs, type PutResult, type WatchServerList } from "../../shared/watchSync";
import { baseVersionOf, createWatchlistTable } from "../../server/watchlistTable";
import { DatabaseSync } from "node:sqlite";

test("watch prices: two decimals at any size (a price of 1,000 or more once threw a RangeError and took the Chart tab down)", () => {
  assert.equal(watchPrice(6850.25), "6,850.25");
  assert.equal(watchPrice(685.2), "685.20");
  assert.equal(watchPrice(1000), "1,000.00");
  assert.equal(watchPrice(21345.5), "21,345.50");
  assert.equal(watchPrice(0.05), "0.05");
  assert.equal(watchPrice(1234567.891), "1,234,567.89");
  assert.equal(watchPrice(Number.NaN), "n/a");
  assert.doesNotMatch(readFileSync("client/src/components/panels/WatchlistPanel.tsx", "utf8"), /maximumFractionDigits: v >= 1000 \? 1/);
  // Each panel sits in its own error boundary.
  for (const f of ["WatchlistPanel", "ContractChartPanel", "PremiumCard"]) assert.match(readFileSync(`client/src/components/panels/${f}.tsx`, "utf8"), /<ErrorBoundary compact label=/, f);
});

const ent = (s: string) => ({ symbol: s, label: s });
const DEF = ["SPY", "QQQ", "IWM"].map(ent);
function harness(get: () => Promise<WatchServerList>, put: (b: { symbols: Array<{ symbol: string }>; baseVersion: number }) => Promise<PutResult>) {
  const timers: Array<{ fn: () => void; ms: number }> = [];
  const states: any[] = [];
  const puts: any[] = [];
  const sync = createWatchSync(DEF, { get, put: async (b) => { puts.push(b); return put(b); }, schedule: (fn, ms) => { const t = { fn, ms }; timers.push(t); return () => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); }; }, onState: (s) => states.push(s) });
  return { sync, timers, states, puts, last: () => states[states.length - 1] };
}
const flush = () => new Promise((r) => setTimeout(r, 0));
const server = (symbols: string[], version: number): WatchServerList => ({ symbols: symbols.map(ent), saved: version > 0, version, updatedAtMs: version * 1000, storedIn: "server" });

test("a failed read is retried with backoff and never followed by a save: the defaults are never written over the saved list", async () => {
  let tries = 0;
  const h = harness(async () => { tries++; if (tries < 3) throw new Error("503"); return server(["NVDA", "TSLA"], 4); }, async (b) => ({ status: 200, body: server(b.symbols.map((x) => x.symbol), 5) }));
  h.sync.start(); await flush();
  assert.equal(h.last().phase, "not_read");
  // Changes before the list is in hand: shown, queued, not saved.
  h.sync.change({ kind: "add", entry: ent("AMD") });
  h.sync.change({ kind: "remove", symbol: "SPY" });
  await flush();
  assert.equal(h.puts.length, 0, "no save before the saved list is read");
  assert.deepEqual(h.last().list.map((e: any) => e.symbol), ["QQQ", "IWM", "AMD"]);
  assert.deepEqual(h.timers.map((t) => t.ms), [2000]);
  h.timers.shift()!.fn(); await flush();
  assert.deepEqual(h.timers.map((t) => t.ms), [4000], "backoff doubles");
  assert.equal(h.puts.length, 0);
  h.timers.shift()!.fn(); await flush(); await flush();
  // Read at last: the queued changes are applied to the server's list (not the defaults) and saved on its version.
  assert.equal(h.puts.length, 1);
  assert.deepEqual(h.puts[0].symbols.map((x: any) => x.symbol), ["NVDA", "TSLA", "AMD"]);
  assert.equal(h.puts[0].baseVersion, 4);
  assert.equal(h.last().phase, "saved");
  assert.deepEqual(h.last().list.map((e: any) => e.symbol), ["NVDA", "TSLA", "AMD"]);
  assert.equal(watchRetryMs(10), 60_000, "at most a minute");
});

test("a save refused as stale (409) adopts the saved list with a notice; one save at a time; errors retry", async () => {
  let n = 0;
  const h = harness(async () => server(["SPY"], 1), async (b) => {
    n++;
    if (n === 1) return { status: 200, body: server(b.symbols.map((x) => x.symbol), b.baseVersion + 1) };
    if (n === 2) return { status: "error", reason: "network" };
    return { status: 409, body: server(["SPY", "META"], 9) };
  });
  h.sync.start(); await flush(); await flush();
  h.sync.change({ kind: "add", entry: ent("AAPL") });
  h.sync.change({ kind: "add", entry: ent("MSFT") }); // while the first save is in flight
  await flush(); await flush(); await flush();
  assert.deepEqual(h.puts.map((p) => [p.baseVersion, p.symbols.map((x: any) => x.symbol).join(",")]), [[1, "SPY,AAPL"], [2, "SPY,AAPL,MSFT"]], "the second save waits for the first and uses its version");
  assert.equal(h.last().phase, "not_saved");
  h.timers.shift()!.fn(); await flush(); await flush();
  assert.equal(h.puts.length, 3);
  assert.deepEqual(h.last().list.map((e: any) => e.symbol), ["SPY", "META"], "the saved list is adopted");
  assert.equal(h.last().notice, STALE_NOTICE);
  assert.equal(h.last().version, 9);
  assert.deepEqual(applyWatchOps(DEF, [{ kind: "add", entry: ent("SPY") }]).length, 3, "no duplicates");
});

test("the table: a save names its base version; a stale one writes nothing", () => {
  const db = new DatabaseSync(":memory:");
  const t = createWatchlistTable(db as any);
  assert.deepEqual(t.load(), { symbols: [...DEFAULT_WATCHLIST], saved: false, version: 0, updatedAtMs: null });
  const a = t.save([ent("SPY")], 0, 1000);
  assert.equal(a.stale, false);
  assert.equal(a.current.version, 1);
  const mac = t.save([ent("SPY"), ent("QQQ")], 1, 2000);
  assert.equal(mac.current.version, 2);
  const phone = t.save([ent("SPY"), ent("TSLA")], 1, 3000); // read at version 1, the Mac saved since
  assert.equal(phone.stale, true);
  assert.deepEqual(phone.current.symbols.map((e) => e.symbol), ["SPY", "QQQ"], "nothing written");
  assert.equal(t.save([ent("X")], 0, 4000).stale, true, "a first save cannot overwrite an existing list");
  assert.equal(baseVersionOf({ baseVersion: 3 }), 3);
  for (const b of [{}, { baseVersion: -1 }, { baseVersion: 1.5 }, { baseVersion: "2" }, null]) assert.equal(baseVersionOf(b), null);
});
