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
  assert.match(src, /CREATE TABLE IF NOT EXISTS watchlist_saved/);
  assert.match(src, /VALUES \(1, \?, \?\)/);
  assert.doesNotMatch(src, /\$\{[^}]*\}\s*(WHERE|VALUES|SET)/, "no value is put into SQL text");
  assert.match(src, /const c = checkWatchlist\(req\.body\);\n\s*if \(!c\.ok\) return res\.status\(400\)/);
  assert.match(src, /app\.put\("\/api\/watchlist"/);
  const routes = readFileSync("server/routes.ts", "utf8");
  assert.match(routes, /registerWatchlistRoutes\(app\);/);
});
