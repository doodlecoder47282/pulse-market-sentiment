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
import { etClock, sessionCloseMinutes } from "./exchangeCalendar";
export interface FlowContractIn {
  type: "C" | "P"; strike: number; expiration: string; dte: number;
  volume: number; openInterest: number; volOiRatio: number; isNewStrike: boolean;
  notional: number; tag?: string | null;
  /** false: the quote could not place the last trade, so the tag is not a reading (shared/flowTag.ts). */
  sideKnown?: boolean | null;
}
export interface FlowRow {
  key: string; type: "C" | "P"; strike: number; expiry: string; dte: number;
  /** The expiry as an ISO date (the contract chip, shared/flowRead.ts). */
  expiryIso: string;
  dollars: number; volume: number; openInterest: number;
  /** The option's price behind the dollars (dollars / contracts / 100); null when it cannot be worked out. */
  each: number | null;
  /** "4.2x its open interest of 1,000" (the multiple always with its base), or "no open interest before this session" for a strike with none. */
  against: string;
  /** The scan marked the strike as new (no open interest at the close before this session). */
  newStrike: boolean;
  /** Where the most recent trade printed against the quote; null when at the middle or not known. */
  lastTrade: string | null;
  /** The last trade printed at or beyond the ask or the bid, when the quote could place it; else null. */
  crossed: "ask" | "bid" | null;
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
    expiry: longExpiry(c.expiration), expiryIso: c.expiration,
    dollars: c.notional, volume: c.volume, openInterest: c.openInterest,
    each: c.volume > 0 ? c.notional / (c.volume * 100) : null,
    against: c.isNewStrike || !(c.openInterest > 0) ? "no open interest before this session" : `${(c.volume / c.openInterest).toFixed(1)}x its open interest of ${c.openInterest.toLocaleString("en-US")}`,
    newStrike: c.isNewStrike === true,
    lastTrade: c.tag && LAST_TRADE[c.tag] ? LAST_TRADE[c.tag] : null,
    crossed: c.sideKnown === false ? null : c.tag === "AT_ASK" || c.tag === "ABOVE_ASK" ? "ask" as const : c.tag === "AT_BID" || c.tag === "BELOW_BID" ? "bid" as const : null,
  }));
  return { rows, leftOut: sorted.length - rows.length, calls: ok.filter((c) => c.type === "C").length, puts: ok.filter((c) => c.type === "P").length };
}

/**
 * Where a strike sits against the underlying's price: "strike 4.20 above SPY 719.80 (0.6%)". The strikes
 * are the ticker's own (owner, 2026-12-07, read SPY's 724 as an S&P 500 index level): every row names the
 * ticker and its price. Null when the price is not known; the card then says so once.
 */
export function strikeDistance(symbol: string, strike: number, spot: number | null | undefined): string | null {
  if (typeof spot !== "number" || !Number.isFinite(spot) || !(spot > 0) || !Number.isFinite(strike)) return null;
  const px = spot.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const d = strike - spot;
  if (Math.abs(d) < 0.005) return `strike at ${symbol} ${px}`;
  return `strike ${Math.abs(d).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${d > 0 ? "above" : "below"} ${symbol} ${px} (${((Math.abs(d) / spot) * 100).toFixed(1)}%)`;
}

/** One plain line under the card's title (owner, 2026-12-07: the list was read as the desk's picks). */
export const FLOW_NOT_A_PICK = "A list of what traded, not a pick. Same-day contracts near the price often trade many times their open interest late in a session; that alone is routine.";

// ── Tiers (owner, 2026-12-07: "no highlight and clear definition on what to take vs what may not be best") ──
// A filter from stated rules over the fields the scan already returns. Not a pick, not a score of quality and
// not a probability. Every threshold is hand-set and none has been tested against what followed:
//   multiple 5x                2.5 times the bar a contract clears to be listed at all (2x)
//   dollars $1,000,000         the size the card's own money format starts writing in millions
//   near the price 1%          about one ordinary day's move in a large index fund
//   small open interest 500    under it, a few hundred contracts already make a large multiple; applied only to
//                              rows under the $1,000,000 floor (review, 2026-12-07: a $1.23B trade on a new strike
//                              and a $40M trade on 450 open interest were marked routine). A large trade on a
//                              small or new base can stand out, and its row names the base.
//   contracts 5,000            STANDS OUT needs at least this many traded, whatever the base: the old floor (open
//                              interest 1,000 at 5x). A deep in-the-money contract reaches $1,000,000 on the scan's
//                              100-contract minimum (re-review, 2026-12-07: 100 traded on open interest 12 stood out).
//   far from the price 50%     a strike more than this far from the price gets no tier and the note "strike far from
//                              the price: check the data" (a sample row 842.6% away was printed as standing out).
//   late in the session        the last 2 hours of the session by the exchange calendar (shared/exchangeCalendar.ts):
//                              from 2:00 PM, or 11:00 AM on a 1:00 PM early-close day; "read after the close" after
//                              that day's close; "read on a day the market was closed" on a weekend or holiday.
//                              Without a read time, none of these.
export const TIER_RULES = { minMultiple: 5, minDollars: 1_000_000, minContracts: 5_000, nearPricePct: 1, smallOpenInterest: 500, farFromPricePct: 50, lateWindowMin: 120 } as const;
export const FAR_STRIKE_NOTE = "strike far from the price: check the data";
export type FlowTierId = "stands-out" | "routine" | "plain";
export interface FlowTier { tier: FlowTierId; /** The word printed on the row; null for a plain row. */ word: string | null; /** Why, in the row's own facts; on a row with no word, a note (FAR_STRIKE_NOTE) or null. */ reason: string | null }

const ET_CLOCK = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit", hour12: true });

/**
 * When the read was taken, in words, for a same-day row: "read late in the session (3:40 PM)" in the session's
 * last 2 hours, "read after the close (5:29 PM)" after that day's close, "read on a day the market was closed"
 * on a weekend or holiday; null earlier in the session, before the open, or with no time.
 */
export function sessionReadWords(readAtMs: number | null | undefined, rules: typeof TIER_RULES = TIER_RULES): string | null {
  if (typeof readAtMs !== "number" || !Number.isFinite(readAtMs) || readAtMs <= 0) return null;
  const { date, minutes } = etClock(readAtMs);
  const close = sessionCloseMinutes(date);
  if (close == null) return "read on a day the market was closed";
  const clock = ET_CLOCK.format(new Date(readAtMs)).replace(/[\u202f\u00a0]/g, " ");
  if (minutes >= close) return `read after the close (${clock})`;
  return minutes >= close - rules.lateWindowMin ? `read late in the session (${clock})` : null;
}

/**
 * The row's tier. `readAtMs` is when the chain was read (epoch ms): it decides only the words on a same-day
 * row ("late in the session"), never the tier.
 */
export function flowTier(r: FlowRow, spot: number | null | undefined, readAtMs?: number | null, rules: typeof TIER_RULES = TIER_RULES): FlowTier {
  const today = Number.isFinite(r.dte) && r.dte <= 0;
  const hasSpot = typeof spot === "number" && Number.isFinite(spot) && spot > 0;
  // A strike this far from the price is more likely a bad record or the wrong ticker's price than a trade to mark.
  if (hasSpot && (Math.abs(r.strike - (spot as number)) / (spot as number)) * 100 > rules.farFromPricePct) {
    return { tier: "plain", word: null, reason: FAR_STRIKE_NOTE };
  }
  if (today) {
    // Same-day: routine when within 1% of the price, and also when the price is unknown (it cannot be shown to
    // be far). The reason says which was checked; with no price it does not say "near".
    const pct = hasSpot ? (Math.abs(r.strike - (spot as number)) / (spot as number)) * 100 : null;
    if (pct == null || pct <= rules.nearPricePct) {
      const what = pct == null ? "expires today; no price to measure against" : `expires today, within ${rules.nearPricePct}% of the price`;
      const when = sessionReadWords(readAtMs, rules);
      return { tier: "routine", word: "ROUTINE", reason: when ? `${what} · ${when}` : what };
    }
    // Same-day and further from the price: no word, and never stands out.
    return { tier: "plain", word: null, reason: null };
  }
  const noBase = r.newStrike || !(r.openInterest > 0);
  const big = r.dollars >= rules.minDollars;
  // A small base only makes a small trade routine; a large trade on it is judged on the rules below.
  if (!big && (noBase || r.openInterest < rules.smallOpenInterest)) {
    const base = noBase ? (r.newStrike ? "new strike, no open interest before this session" : "no open interest before this session") : `small open interest (${r.openInterest.toLocaleString("en-US")})`;
    return { tier: "routine", word: "ROUTINE", reason: `under ${flowMoney(rules.minDollars)} · ${base}` };
  }
  const multipleOk = noBase || r.volume / r.openInterest >= rules.minMultiple;
  if (big && multipleOk && r.volume >= rules.minContracts && r.crossed) {
    const base = noBase ? (r.newStrike ? "new strike: no open interest before this session" : "no open interest before this session") : r.against;
    return { tier: "stands-out", word: "STANDS OUT", reason: `later expiry · ${base} · last trade at or beyond the ${r.crossed}` };
  }
  return { tier: "plain", word: null, reason: null };
}

/** The rules as the card states them, in full (behind "How rows are marked"). */
export function tierRulesText(rules: typeof TIER_RULES = TIER_RULES): string {
  const m = flowMoney(rules.minDollars);
  const c = rules.minContracts.toLocaleString("en-US");
  return `Stands out = expires after today, at least ${m} in dollars, at least ${c} contracts traded, at least ${rules.minMultiple} times its open interest (or a strike with no open interest before this session), and a last trade at or beyond the bid or the ask. A small or new base is named on the row. `
    + `Routine = expires today within ${rules.nearPricePct}% of the price (or with no price to measure against), or under ${m} with open interest under ${rules.smallOpenInterest}. `
    + `A strike more than ${rules.farFromPricePct}% from the price gets no word and the note "${FAR_STRIKE_NOTE}". `
    + `A same-day row read in the session's last ${rules.lateWindowMin / 60} hours (from 2:00 PM Eastern, or 11:00 AM on a 1:00 PM early-close day) says "late in the session", one read after that day's close says "after the close", and one read on a weekend or holiday says so; the hours come from the exchange calendar. `
    + `Every other row has no word. These are hand-set rules and have not been tested against what followed.`;
}

/** The rules in one line, printed on the card above the rows. */
export function tierRulesShort(rules: typeof TIER_RULES = TIER_RULES): string {
  const m = flowMoney(rules.minDollars);
  return `Stands out: expires later, ${m} or more, ${rules.minContracts.toLocaleString("en-US")}+ contracts, at least ${rules.minMultiple}x its open interest (or none before this session), last trade at or beyond the bid or ask. Routine: expires today within ${rules.nearPricePct}% of the price, or under ${m} on open interest under ${rules.smallOpenInterest}.`;
}

export const TIER_NOT_A_PICK = "Stands out is a filter from stated rules. It is not a pick and not a forecast.";

/** "Nothing stands out right now. 4 routine rows below." / "1 row stands out. 4 routine rows below." */
export function tierSummary(tiers: readonly FlowTierId[]): string {
  const out = tiers.filter((t) => t === "stands-out").length, routine = tiers.filter((t) => t === "routine").length;
  const head = out === 0 ? "Nothing stands out right now." : `${out} ${out === 1 ? "row stands" : "rows stand"} out.`;
  return routine > 0 ? `${head} ${routine} routine ${routine === 1 ? "row" : "rows"} below.` : head;
}

export interface FlowGroup { id: "later" | "today"; title: string; rows: FlowRow[]; leftOut: number }

/**
 * The same rows in two groups, later expirations first: late in a session the rule (volume at least twice
 * open interest) is always topped by same-day contracts near the price, whose open interest is small by
 * then. The rule is unchanged; the grouping only keeps those from crowding out the rest. Largest dollars
 * first inside each group, at most `max` rows a group. A contract with no days-to-expiry figure counts as later.
 */
export function flowGroups(contracts: FlowContractIn[] | null | undefined, max: number = FLOW_MAX_ROWS): { groups: FlowGroup[]; calls: number; puts: number; leftOut: number } {
  const all = contracts ?? [];
  const isToday = (c: FlowContractIn) => Number.isFinite(c.dte) && c.dte <= 0;
  const later = tickerFlowRows(all.filter((c) => !isToday(c)), max), today = tickerFlowRows(all.filter(isToday), max);
  const groups: FlowGroup[] = [
    { id: "later" as const, title: "Later expirations", rows: later.rows, leftOut: later.leftOut },
    { id: "today" as const, title: "Expiring today", rows: today.rows, leftOut: today.leftOut },
  ].filter((g) => g.rows.length > 0);
  return { groups, calls: later.calls + today.calls, puts: later.puts + today.puts, leftOut: later.leftOut + today.leftOut };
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
 * What to say when a ticker box is submitted with nothing usable in it (owner review, December 20, 2026, R-S9: the
 * button did nothing and said nothing). null when the text can be a symbol. `fallback`: a ticker the empty box stands
 * for (the one scanned last), so an empty submit is not a mistake there.
 */
export function tickerProblem(raw: string, fallback = ""): string | null {
  const t = String(raw ?? "").trim();
  if (!t) return fallback ? null : "Type a ticker first, for example NVDA.";
  return /^[$^/]?[A-Za-z][A-Za-z0-9]{0,8}(?:[.\-/][A-Za-z0-9]{1,4})?$/.test(t) ? null : `"${t.slice(0, 12)}" is not a ticker symbol. Use letters, for example NVDA or BRK.B.`;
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
