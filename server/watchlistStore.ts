// The Chart tab's watchlist, saved on the server so the iPhone app and the Mac show the same list
// (docs/HMDI_FRAMEWORK.md sections 1 and 9). One list: the terminal is one account.
//
//   GET /api/watchlist          the saved list (the default list until the first save)
//   PUT /api/watchlist          { symbols: [{ symbol, label }] }: the whole list, checked by shared/watchlist.ts
//   GET /api/watchlist/quotes   last price, change and state per symbol, from Schwab quotes only
// Behind the /api access gate like every route. Every query is parameterized. The demo edition is read-only (its
// /api refuses every write, server/accessGate.ts makeDemoReadOnly): it serves the default list and the sample
// market's quotes, said so, and saves nothing.

import type { Express } from "express";
import { sqlite } from "./storage";
import { editionFromEnv } from "../shared/edition";
import { checkWatchlist, DEFAULT_WATCHLIST, quoteStateOf, quoteSymbolOf, type WatchEntry, type WatchlistReply, type WatchQuoteRow, type WatchQuotesReply } from "../shared/watchlist";
import { isRegularSessionOpen } from "./exchangeCalendar";

let ready = false;
try {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS watchlist_saved (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      list_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);
  ready = true;
} catch (e) {
  console.warn("[watchlist] init failed:", (e as Error).message);
}

const isDemo = () => editionFromEnv() === "demo";


export function loadWatchlist(): WatchlistReply {
  if (isDemo()) return { symbols: [...DEFAULT_WATCHLIST], saved: false, updatedAtMs: null, storedIn: "demo", sample: true };
  if (!ready) throw new Error("watchlist table not ready");
  const row = sqlite.prepare(`SELECT list_json, updated_at FROM watchlist_saved WHERE id = 1`).get() as { list_json: string; updated_at: number } | undefined;
  if (row) {
    let parsed: unknown = null;
    try { parsed = { symbols: JSON.parse(row.list_json) }; } catch { parsed = null; }
    const c = checkWatchlist(parsed);
    if (c.ok) return { symbols: c.list, saved: true, updatedAtMs: row.updated_at, storedIn: "server", sample: false };
  }
  return { symbols: [...DEFAULT_WATCHLIST], saved: false, updatedAtMs: null, storedIn: "server", sample: false };
}

export function saveWatchlist(list: WatchEntry[], nowMs = Date.now()): WatchlistReply {
  if (isDemo()) throw new Error("the demo edition saves nothing");
  if (!ready) throw new Error("watchlist table not ready");
  sqlite.prepare(
    `INSERT INTO watchlist_saved (id, list_json, updated_at) VALUES (1, ?, ?)
     ON CONFLICT(id) DO UPDATE SET list_json = excluded.list_json, updated_at = excluded.updated_at`,
  ).run(JSON.stringify(list), nowMs);
  return loadWatchlist();
}


let quoteCache: { key: string; at: number; data: WatchQuotesReply } | null = null;

/** Quotes for `list` (the page's list, checked like a save), else the saved list. */
export async function watchlistQuotes(nowMs = Date.now(), list?: WatchEntry[]): Promise<WatchQuotesReply> {
  const symbols = list ?? loadWatchlist().symbols;
  const key = symbols.map((s) => s.symbol).join(",");
  if (quoteCache && quoteCache.key === key && nowMs - quoteCache.at < 10_000) return quoteCache.data;
  const marketOpen = isRegularSessionOpen(nowMs);
  const wire = [...new Set(symbols.map((s) => quoteSymbolOf(s.symbol)).filter((x): x is string => !!x))];
  let quotes: Awaited<ReturnType<typeof import("./schwab").getQuotes>> = [];
  let failed: string | null = null;
  if (wire.length) {
    try { const { getQuotes } = await import("./schwab"); quotes = await getQuotes(wire); }
    catch (e: any) { failed = String(e?.message ?? e).slice(0, 120); }
  }
  const by = new Map(quotes.map((q) => [q.symbol, q]));
  const rows: WatchQuoteRow[] = symbols.map((s) => {
    const qs = quoteSymbolOf(s.symbol);
    const q = qs ? by.get(qs) ?? null : null;
    const state = quoteStateOf(q ? { last: q.last, stale: q.stale } : null, marketOpen);
    const reason = !qs ? "not a symbol Schwab quotes (a crypto pair or a suffixed symbol)"
      : state === "not_read" ? (failed ? `Schwab quote failed (${failed})` : "no quote from Schwab (not connected, or no such symbol)") : null;
    const changePct = q?.changePercent ?? (q?.last != null && q?.prevClose ? ((q.last - q.prevClose) / q.prevClose) * 100 : null);
    return { symbol: s.symbol, label: s.label, quoteSymbol: qs, last: state === "not_read" ? null : q!.last, change: state === "not_read" ? null : q!.change ?? null,
      changePct: state === "not_read" ? null : changePct ?? null, state, ageSec: q?.ageMs != null ? Math.round(q.ageMs / 1000) : null, reason };
  });
  const data: WatchQuotesReply = { rows, marketOpen, asOfMs: nowMs, source: "schwab", sample: isDemo() };
  quoteCache = { key, at: nowMs, data };
  return data;
}

export function registerWatchlistRoutes(app: Express): void {
  app.get("/api/watchlist", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try { res.json(loadWatchlist()); }
    catch (e: any) { res.status(500).json({ error: "watchlist_failed", message: String(e?.message ?? e).slice(0, 200) }); }
  });
  app.put("/api/watchlist", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const c = checkWatchlist(req.body);
    if (!c.ok) return res.status(400).json({ error: "bad_watchlist", message: c.error });
    try { res.json(saveWatchlist(c.list)); }
    catch (e: any) { res.status(500).json({ error: "watchlist_save_failed", message: String(e?.message ?? e).slice(0, 200) }); }
  });
  app.get("/api/watchlist/quotes", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    // ?symbols=SPY,QQQ: the page's own list (so a ticker just added is quoted before its save lands), checked
    // like a save; without it, the saved list.
    let list: WatchEntry[] | undefined;
    if (typeof req.query.symbols === "string" && req.query.symbols.length) {
      const c = checkWatchlist({ symbols: req.query.symbols.split(",") });
      if (!c.ok) return res.status(400).json({ error: "bad_watchlist", message: c.error });
      list = c.list;
    }
    try { res.json(await watchlistQuotes(Date.now(), list)); }
    catch (e: any) { res.status(500).json({ error: "watchlist_quotes_failed", message: String(e?.message ?? e).slice(0, 200) }); }
  });
}
