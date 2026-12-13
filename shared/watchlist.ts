// The Chart tab's watchlist, saved on the server (docs/HMDI_FRAMEWORK.md section 9): the rules for what may be
// saved, and the state each row's quote is in. Pure: the server checks every save with these, the client the same.

export const WATCHLIST_MAX = 50;
export const LABEL_MAX = 16;

export type WatchEntry = { symbol: string; label: string };

/** The list a new install starts with (the old in-memory list). */
export const DEFAULT_WATCHLIST: readonly WatchEntry[] = [
  { symbol: "SPY", label: "SPY" },
  { symbol: "QQQ", label: "QQQ" },
  { symbol: "IWM", label: "IWM" },
  { symbol: "NVDA", label: "NVDA" },
  { symbol: "AAPL", label: "AAPL" },
  { symbol: "TSLA", label: "TSLA" },
  { symbol: "BTC-USD", label: "BTC" },
];

// A stock, ETF or index ("SPY", "BRK/B", "$SPX", "^GSPC"), a future root ("/ES"), or a pair or suffixed symbol the
// chart can draw ("BTC-USD", "ES=F"). A letter or digit after the one optional leading mark; at most 17 characters.
const SYMBOL_RE = /^[\^$/]?[A-Z0-9][A-Z0-9./=-]{0,15}$/;

/** The symbol as saved ("spy " to "SPY"), or null when it is not one. */
export function normalizeWatchSymbol(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().toUpperCase();
  return s.length <= 17 && SYMBOL_RE.test(s) ? s : null;
}

/** A label with control characters stripped, trimmed, at most LABEL_MAX characters; the symbol when empty. */
export function cleanLabel(raw: unknown, symbol: string): string {
  const s = typeof raw === "string" ? raw.replace(/[\u0000-\u001f\u007f-\u009f]/g, "").trim().slice(0, LABEL_MAX) : "";
  return s || symbol;
}

export type WatchlistCheck = { ok: true; list: WatchEntry[] } | { ok: false; error: string };

/**
 * A whole list from a request body ({ symbols: [{ symbol, label }] }, or plain strings). Duplicates are dropped
 * (first kept); an entry that is not a symbol, or more than WATCHLIST_MAX entries, refuses the whole save.
 */
export function checkWatchlist(body: unknown): WatchlistCheck {
  const items = (body as { symbols?: unknown } | null)?.symbols;
  if (!Array.isArray(items)) return { ok: false, error: "symbols must be a list" };
  const out: WatchEntry[] = [];
  const seen = new Set<string>();
  const bad: string[] = [];
  for (const it of items) {
    const rawSym = typeof it === "string" ? it : (it as { symbol?: unknown } | null)?.symbol;
    const symbol = normalizeWatchSymbol(rawSym);
    if (!symbol) { bad.push(String(rawSym ?? "").slice(0, 20)); continue; }
    if (seen.has(symbol)) continue;
    seen.add(symbol);
    out.push({ symbol, label: cleanLabel(typeof it === "string" ? null : (it as { label?: unknown }).label, symbol) });
  }
  if (bad.length) return { ok: false, error: `not a ticker: ${bad.slice(0, 5).map((b) => JSON.stringify(b)).join(", ")}` };
  if (out.length > WATCHLIST_MAX) return { ok: false, error: `at most ${WATCHLIST_MAX} tickers (got ${out.length})` };
  return { ok: true, list: out };
}

/** The Schwab spelling to quote a saved symbol by, or null for one Schwab does not quote (a crypto pair, "ES=F"). */
export function quoteSymbolOf(symbol: string): string | null {
  const s = symbol.toUpperCase();
  if (/[-/]USDT?$|=/.test(s)) return null;
  const caret: Record<string, string> = { "^GSPC": "$SPX", "^SPX": "$SPX", "^NDX": "$NDX", "^RUT": "$RUT", "^VIX": "$VIX", "^DJI": "$DJX" };
  if (caret[s]) return caret[s];
  if (s.startsWith("^")) return null;
  return s;
}

/** live: a fresh quote in the session; stale: older than two minutes in the session or age unknown; closed: the market is shut (the last price, not live); not_read: no quote. */
export type QuoteState = "live" | "stale" | "closed" | "not_read";

export function quoteStateOf(q: { last: number | null; stale: boolean | null | undefined } | null, marketOpen: boolean): QuoteState {
  if (!q || q.last == null || !Number.isFinite(q.last) || q.last <= 0) return "not_read";
  if (!marketOpen) return "closed";
  return q.stale === false ? "live" : "stale";
}

/** A watchlist price: two decimals, thousands grouped ("6,850.25"). Both digit bounds are 2: a minimum above the
 *  maximum is a RangeError in Intl, which once took the whole Chart tab down for any price of 1,000 or more. */
export function watchPrice(v: number): string {
  return Number.isFinite(v) ? v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "n/a";
}

export const QUOTE_STATE_WORD: Record<QuoteState, string> = { live: "live", stale: "stale", closed: "closed", not_read: "not read" };

// Replies (server/watchlistStore.ts).
export interface WatchlistReply { symbols: WatchEntry[]; saved: boolean; version: number; updatedAtMs: number | null; storedIn: "server" | "demo"; sample: boolean }

export interface WatchQuoteRow {
  symbol: string; label: string; quoteSymbol: string | null;
  last: number | null; change: number | null; changePct: number | null;
  state: QuoteState; ageSec: number | null; reason: string | null;
}

export interface WatchQuotesReply { rows: WatchQuoteRow[]; marketOpen: boolean; asOfMs: number; source: "schwab"; sample: boolean }
