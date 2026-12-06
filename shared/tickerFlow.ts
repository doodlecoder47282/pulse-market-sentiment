/**
 * tickerFlow.ts: one ticker's unusual option activity as rows a reader can scan (owner, 2026-12-01).
 *
 * In: the contracts /api/flow/unusual already flags (server/schwabFlow.ts: today's volume at least twice the
 * open interest and at least 100 contracts, from the Schwab chain). Out: the largest by dollars, each with
 * plain facts. What is NOT here, because the Schwab chain does not carry it: whether the volume was bought or
 * sold, whether it was one sweep or many small trades, and who traded. "Last trade at the ask" compares the
 * last trade's price with the bid and ask in the same chain read; the quote may have moved since that trade.
 * Dollars = contracts traded x 100 shares x the option's mark (Schwab's mark when inside the bid and ask,
 * else the last trade or the middle of the quote: server/schwabFlow.ts calcMid).
 */
export interface FlowContractIn {
  type: "C" | "P"; strike: number; expiration: string; dte: number;
  volume: number; openInterest: number; volOiRatio: number; isNewStrike: boolean;
  notional: number; tag?: string | null;
  /** false: the quote could not place the last trade, so the tag is not a reading (shared/flowTag.ts). */
  sideKnown?: boolean | null;
}
export interface FlowRow {
  key: string; type: "C" | "P"; strike: number; expiry: string; dte: number;
  dollars: number; volume: number; openInterest: number;
  /** The option's price behind the dollars (dollars / contracts / 100); null when it cannot be worked out. */
  each: number | null;
  /** "4.2x open interest", or "no open interest before today" for a strike with none. */
  against: string;
  /** Where the most recent trade printed against the quote; null when at the middle or not known. */
  lastTrade: string | null;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/**
 * "2027-01-08" as "Jan 8, 2027". Month name and year, always: "01/08" was read as December 8 against a
 * broker's chain (owner, 2026-12-06), and two expirations a year apart print the same in month/day.
 */
export function longExpiry(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m && MONTHS[Number(m[2]) - 1] ? `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}` : iso;
}

const LAST_TRADE: Record<string, string> = {
  ABOVE_ASK: "last trade above the ask", AT_ASK: "last trade at the ask",
  AT_BID: "last trade at the bid", BELOW_BID: "last trade below the bid",
};

export const FLOW_MAX_ROWS = 8;

export function tickerFlowRows(contracts: FlowContractIn[] | null | undefined, max: number = FLOW_MAX_ROWS): { rows: FlowRow[]; leftOut: number; calls: number; puts: number } {
  const ok = (contracts ?? []).filter((c) => (c.type === "C" || c.type === "P") && Number.isFinite(c.strike) && Number.isFinite(c.notional) && c.notional > 0 && typeof c.expiration === "string");
  const sorted = ok.slice().sort((a, b) => b.notional - a.notional || a.strike - b.strike);
  const rows = sorted.slice(0, Math.max(1, max)).map((c) => ({
    key: `${c.type}|${c.strike}|${c.expiration}`,
    type: c.type, strike: c.strike, dte: c.dte,
    expiry: longExpiry(c.expiration),
    dollars: c.notional, volume: c.volume, openInterest: c.openInterest,
    each: c.volume > 0 ? c.notional / (c.volume * 100) : null,
    against: c.isNewStrike || !(c.openInterest > 0) ? "no open interest before this session" : `${(c.volume / c.openInterest).toFixed(1)}x open interest`,
    lastTrade: c.tag && LAST_TRADE[c.tag] ? LAST_TRADE[c.tag] : null,
  }));
  return { rows, leftOut: sorted.length - rows.length, calls: ok.filter((c) => c.type === "C").length, puts: ok.filter((c) => c.type === "P").length };
}

/** The scan keeps at most this many contracts, largest dollars first (server/schwabFlow.ts `limit`). */
export const FLOW_SCAN_LIMIT = 200;
/** The scan reads expiries out to this many days (server/schwabFlow.ts `maxDte`). */
export const FLOW_SCAN_DAYS = 90;

/**
 * One spelling of a ticker for every card: upper case; a bare cash-index name gets Schwab's "$" ("SPX" ->
 * "$SPX"); a class share takes Schwab's slash ("BRK.B" and "BRK-B" -> "BRK/B"). Anything else passes through.
 */
const CASH_INDEXES = new Set(["SPX", "NDX", "RUT", "VIX", "DJX", "XSP"]);
const CARET_INDEXES: Record<string, string> = { "^GSPC": "$SPX", "^SPX": "$SPX", "^NDX": "$NDX", "^RUT": "$RUT", "^VIX": "$VIX", "^DJI": "$DJX" };
export function tickerSpelling(raw: string): string {
  const up = String(raw ?? "").trim().toUpperCase();
  if (CARET_INDEXES[up]) return CARET_INDEXES[up];
  const s = up.replace(/[^A-Z0-9.$/-]/g, "").slice(0, 10);
  if (!s) return "";
  if (CASH_INDEXES.has(s)) return `$${s}`;
  const cls = /^([A-Z]{1,5})[.-]([A-Z])$/.exec(s);
  return cls ? `${cls[1]}/${cls[2]}` : s;
}

/**
 * False for the formats that are not a US stock, ETF or index: a pair ("BTC-USD", "ETH/USDT") and Yahoo's
 * suffixed symbols ("EURUSD=X", "ES=F"). By format only, never by name: SOL, BTC and ETH are also listed
 * tickers with options, and a name list would silently drop them.
 */
export function hasListedOptions(raw: string): boolean {
  const up = String(raw ?? "").trim().toUpperCase();
  return !!up && !/[-\/]USDT?$|=/.test(up);
}

/**
 * The ticker the Chart tab's cards show: always the chart's own, spelled one way. The one exception is a
 * chart symbol with no listed options (a crypto pair, a future): the cards keep the last ticker that has
 * them, and `follows` is false so the page can say so.
 */
export function deskSymbol(chart: string | null | undefined, lastOptionable: string): { symbol: string; follows: boolean } {
  const c = String(chart ?? "").trim();
  if (c && hasListedOptions(c)) { const s = tickerSpelling(c); if (s) return { symbol: s, follows: true }; }
  return { symbol: lastOptionable, follows: false };
}

export function flowMoney(n: number): string {
  if (!Number.isFinite(n)) return "";
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `$${Math.round(n / 1e3)}K`;
  return `$${Math.round(n)}`;
}

/** The play card's flow line counts unusual contracts expiring within this many days. Hand-set. */
export const ACTIVE_FLOW_DAYS = 15;

export interface ActiveFlow { up: number; down: number; middle: number; /** Dollars in contracts whose quote could not place the last trade. */ unknown: number; contracts: number; lean: "up" | "down" | "mixed" | "none"; line: string }

/**
 * Dollars in unusual near-dated contracts, split by where each one's LAST trade printed against its quote:
 * calls at or above the ask and puts at or below the bid lean up; puts at or above the ask and calls at or
 * below the bid lean down; a last trade at the middle is counted for neither. One trade stands in for a
 * contract's whole session, and a print at the ask does not say who traded or why: the line says so.
 * "Mostly" needs one side at least twice the other.
 */
export function activeFlow(contracts: FlowContractIn[] | null | undefined, maxDte: number = ACTIVE_FLOW_DAYS): ActiveFlow {
  let up = 0, down = 0, middle = 0, unknown = 0, n = 0;
  for (const c of contracts ?? []) {
    if (!(c.type === "C" || c.type === "P") || !Number.isFinite(c.notional) || !(c.notional > 0) || !Number.isFinite(c.dte) || c.dte < 0 || c.dte > maxDte) continue;
    n++;
    if (c.sideKnown === false) { unknown += c.notional; continue; }
    const atAsk = c.tag === "AT_ASK" || c.tag === "ABOVE_ASK", atBid = c.tag === "AT_BID" || c.tag === "BELOW_BID";
    if ((c.type === "C" && atAsk) || (c.type === "P" && atBid)) up += c.notional;
    else if ((c.type === "P" && atAsk) || (c.type === "C" && atBid)) down += c.notional;
    else middle += c.notional;
  }
  // The summary word only says where more of the dollars sit; it is not a direction call.
  const lean: ActiveFlow["lean"] = !(up + down > 0) ? "none" : up >= 2 * down ? "up" : down >= 2 * up ? "down" : "mixed";
  const scope = `unusual contracts expiring within ${maxDte} days`;
  const what = "Unusual means the contract traded at least 100 contracts and at least twice its open interest in the latest session, or had no open interest before it. Dollars are the session's volume valued at the current mid price, not what was paid.";
  if (!n) return { up, down, middle, unknown, contracts: n, lean, line: `Active flow: no ${scope} in the latest session. ${what}` };
  const parts = [
    `${flowMoney(up)} in contracts whose last trade was a call at the ask or a put at the bid`,
    `${flowMoney(down)} in ones whose last trade was a put at the ask or a call at the bid`,
    ...(middle > 0 ? [`${flowMoney(middle)} last traded at the middle`] : []),
    ...(unknown > 0 ? [`${flowMoney(unknown)} with no quote to place the last trade`] : []),
  ];
  const more = lean === "up" ? " More of the dollars sit in the first group." : lean === "down" ? " More of the dollars sit in the second group." : "";
  return { up, down, middle, unknown, contracts: n, lean, line: `Active flow (${n} ${scope}): ${parts.join("; ")}.${more} Each contract's whole session is filed by its last trade, which is one print and does not say who traded or why. ${what}` };
}
