// shared/activeFlow.ts
//
// The Chart tab's Active Flow section (owner, 2026-12-13: "for charts tab i would like it to be more specific and
// defined visual like this, not exact but use this as a guide, make it batcave style"). Pure: the rules, the math
// and every sentence the section shows, so the server, the screen, the sample edition and the tests use one copy.
//
// Four blocks, each with its own states (never folded into one another):
//   1. Latest alerts: the whale alerts on the ticker (server/whalePersistence.ts whale_alerts), newest first.
//   2. Whales still open: each whale contract not yet expired, with the share of its opening still open by open
//      interest (%LEFT), the whale's average fill (entry), the mark and a P&L shown only when the side is proven.
//   3. Spreads still open: verticals inferred from the terminal's own chain reads (two strikes, same ticker, expiry
//      and type, last trade in the same minute, matched size). Always labelled "inferred spread".
//   4. Dark pool levels: inferred from FINRA's free daily off-exchange volume and Schwab's daily bars. FINRA gives no
//      trade prices, so a level is never a print: it is the dollar-weighted typical price of the heaviest days.
//
// House words: no buy, sell, take or will in any form ("closed" for a position open interest shows was closed, "ask
// side" and "bid side" for where prints sat). BANNED_WORDS is the check the tests run on every string here.

import { fullDate } from "./fullDate";
import { etClock, etDate, isTradingDay, nextTradingDay, prevTradingDay } from "./exchangeCalendar";
import { etTimeLabel } from "./etTime";

// ── Rules (named, set by hand, not fitted to data) ─────────────────────────────────────────────────────────────

/** Whale alerts and whales are read over this many calendar days. */
export const WINDOW_DAYS = 7;
/** At most this many whale alerts are read for a ticker, newest first; a read that hit it is marked capped. */
export const ALERT_READ_CAP = 300;
/** Rows on the card face per table; the rest are in Details. */
export const FACE_ROWS = 5;
/** Open interest confirms an opening when it rose by at least this share of the whale's day volume. */
export const OPENING_SHARE_MIN = 0.5;
/** In the regular session, a quote older than this is stale. */
export const STALE_QUOTE_MS = 10 * 60_000;
/** Spread pairing: each leg at least this many contracts in its five-minute step. */
export const SPREAD_MIN_CONTRACTS = 250;
/** Spread pairing: the two legs' sizes differ by at most this share of the larger. */
export const SPREAD_SIZE_TOLERANCE = 0.1;
/**
 * Spread pairing: the two legs' last trades at most this far apart. Schwab's chain gives each contract's last trade
 * time to the millisecond (tradeTimeInLong), but only as of each chain read; two legs of one order print together, so
 * the window is the tightest the data supports without leaning on the clock of a single read.
 */
export const SPREAD_TIME_TOL_MS = 2_000;
/** Spread pairing: the strikes at most this share of their midpoint apart (a 5% wide vertical at most). */
export const SPREAD_MAX_WIDTH_PCT = 0.05;
/** Dark pool: the window of FINRA daily files, in calendar days. */
export const DARK_WINDOW_DAYS = 30;
/** Dark pool: days whose typical prices sit within this share of each other form one level. */
export const DARK_GROUP_PCT = 0.005;
/** Dark pool: levels shown. */
export const DARK_LEVELS = 3;
/** Index roots: no share volume, so no FINRA figure (their chains are read as "$SPX" and so on). */
export const INDEX_ROOTS: ReadonlySet<string> = new Set(["SPX", "SPXW", "NDX", "NDXP", "RUT", "VIX", "XSP", "DJX", "OEX", "XEO"]);
export const isIndexSymbol = (raw: string) => /^[$^]/.test(raw) || INDEX_ROOTS.has(raw.replace(/^[$^]/, "").toUpperCase());
/** FINRA posts each daily file by 6:00 PM ET on the trade date. */
export const FINRA_DAILY_POST_MIN = 18 * 60;

export const RULE_LINES: Array<{ name: string; value: string; text: string }> = [
  { name: "WINDOW_DAYS", value: `${WINDOW_DAYS} days`, text: "whale alerts and whales are read over the last seven calendar days" },
  { name: "OPENING_SHARE_MIN", value: `${Math.round(OPENING_SHARE_MIN * 100)}%`, text: "open interest confirms an opening when the next session's posted open interest rose by at least half the whale's day volume" },
  { name: "STALE_QUOTE_MS", value: "10 minutes", text: "in the regular session a mark from a quote older than ten minutes is shown as stale" },
  { name: "SPREAD_MIN_CONTRACTS", value: `${SPREAD_MIN_CONTRACTS}`, text: "each leg of an inferred spread traded at least this many contracts in its five-minute step" },
  { name: "SPREAD_SIZE_TOLERANCE", value: `${Math.round(SPREAD_SIZE_TOLERANCE * 100)}%`, text: "the two legs' sizes differ by at most a tenth of the larger" },
  { name: "SPREAD_TIME_TOL_MS", value: "2 seconds", text: "the two legs' last trades are at most two seconds apart" },
  { name: "SPREAD_MAX_WIDTH_PCT", value: `${Math.round(SPREAD_MAX_WIDTH_PCT * 100)}%`, text: "the two strikes are at most 5% of their midpoint apart" },
  { name: "DARK_GROUP_PCT", value: `${(DARK_GROUP_PCT * 100).toFixed(1)}%`, text: "days whose typical prices sit within half a percent of each other are grouped into one inferred level of off-exchange volume (dark pools and wholesalers together)" },
];

// ── Words ────────────────────────────────────────────────────────────────────────────────────────────────────

/** The house rule: buy, sell, take and will in any form are never written. */
export const BANNED_WORDS = /\b(buy\w*|bought|sell\w*|sold|sale|sales|take|takes|taken|taking|took|will)\b/i;
export const hasBannedWord = (s: string | null | undefined): boolean => BANNED_WORDS.test(String(s ?? ""));

export const LEGEND_FACE = "Blue = call · Amber = put · Grey = closed";
export const WHALE_LEGEND_FACE = "%LEFT is how much of the whale's new position is still open. Symbols explained in Details.";
/** The symbol key, in Details. */
export const WHALE_KEY = "Key: a ~ before a mark means there was no live two-sided quote, so the last trade is shown. A — under P&L means no P&L is shown: the side is not proven, or open interest shows the position closed and its exit price is not known. Grey rows are closed.";
export const DARK_FACE_NOTE = "Off-exchange volume (dark pools and wholesalers), 30 days; inferred, not trade prints.";
export const DARK_AI_TITLE = "dark pool levels (inferred from off-exchange volume)";
export const ruleLine = (name: string) => { const r = RULE_LINES.find((x) => x.name === name); return r ? `${r.name} (${r.value}): ${r.text}` : null; };

// ── Types ────────────────────────────────────────────────────────────────────────────────────────────────────

export type OptType = "C" | "P";
export type PrintSide = "ask" | "bid" | "mid" | "unknown";

/** One day's posted open interest for a contract. `day` is the session it was read in (it counts positions at the prior close). */
export interface OiRecord { day: string; oi: number }

export type OiState = "pending" | "not_read" | "no_rise" | "open" | "closed";

export interface OiRead {
  state: OiState;
  /** Posted open interest read on the whale's day (positions before it traded). */
  before: number | null;
  /** The next session's posted open interest. */
  next: number | null;
  nextDay: string | null;
  /** The latest posted open interest and the session it was read in. */
  now: number | null;
  nowDay: string | null;
  /** Contracts the open interest shows opened (at most the day volume), and how many of them are still open. */
  opened: number | null;
  left: number | null;
  /** left / opened, 0..1. */
  pct: number | null;
  /** The rise was at least OPENING_SHARE_MIN of the day volume. */
  confirmed: boolean;
  /** The start figure is the chain's open interest at detection (no posted read of the whale's day was kept). */
  startFromScan: boolean;
}

/** %LEFT and the opening test from the posted open interest. Pure. */
export function readOi(input: {
  whaleDay: string;
  today: string;
  /** The whale's day volume; null when not known (then the whole rise counts as opened and nothing is confirmed). */
  dayVolume: number | null;
  records: readonly OiRecord[];
  /** Open interest the chain carried when the whale was flagged; used only when no posted read of the whale's day exists. */
  scanOi?: number | null;
}): OiRead {
  const recs = input.records.filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.day) && Number.isFinite(r.oi) && r.oi >= 0).slice().sort((a, b) => (a.day < b.day ? -1 : 1));
  const onDay = recs.find((r) => r.day === input.whaleDay);
  const scan = input.scanOi != null && Number.isFinite(input.scanOi) && input.scanOi >= 0 ? input.scanOi : null;
  const before = onDay ? onDay.oi : scan;
  const startFromScan = !onDay && scan != null;
  const after = recs.filter((r) => r.day > input.whaleDay);
  const nextRec = after[0] ?? null;
  const nowRec = after[after.length - 1] ?? null;
  const base: OiRead = { state: "pending", before, next: nextRec?.oi ?? null, nextDay: nextRec?.day ?? null, now: nowRec?.oi ?? null, nowDay: nowRec?.day ?? null, opened: null, left: null, pct: null, confirmed: false, startFromScan };
  if (!nextRec) {
    // Posted the morning after the whale's session. Until that session has passed it is pending; after it, a missing
    // read is "not read", never "none".
    const due = nextTradingDay(input.whaleDay);
    return { ...base, state: input.today <= due ? "pending" : "not_read" };
  }
  if (before == null) return { ...base, state: "not_read" };
  const rise = nextRec.oi - before;
  const vol = input.dayVolume != null && Number.isFinite(input.dayVolume) && input.dayVolume > 0 ? input.dayVolume : null;
  if (rise <= 0) return { ...base, state: "no_rise", opened: 0, left: 0, pct: null };
  const opened = vol != null ? Math.min(vol, rise) : rise;
  const left = Math.max(0, Math.min(opened, (nowRec!.oi) - before));
  const pct = opened > 0 ? left / opened : null;
  const confirmed = vol != null && rise >= OPENING_SHARE_MIN * vol;
  return { ...base, state: left <= 0 ? "closed" : "open", opened, left, pct, confirmed };
}

/** Where the whale's prints sat, as the existing classifier says (server/flowAttribution.ts askSideRead, flowTag). */
export function printSide(tag: string | null | undefined, reason: string | null | undefined): { side: PrintSide; pct: number | null; n: number | null; basis: "attributed" | "last_print" | "none" } {
  const m = /(\d{1,3})% of ([\d,]+) attributed contracts printed at the ask/.exec(String(reason ?? ""));
  if (m) {
    const pct = Math.max(0, Math.min(100, Number(m[1])));
    const n = Number(m[2].replace(/,/g, ""));
    // askSideRead: at least 55% at the ask is the ask side. The classifier gives no bid share (the rest is bid and mid
    // together), so an attributed read under 55% is "not the ask side", never "the bid side".
    return { side: pct >= 55 ? "ask" : "mid", pct, n: Number.isFinite(n) ? n : null, basis: "attributed" };
  }
  const t = String(tag ?? "").toUpperCase();
  if (t === "AT_ASK" || t === "ABOVE_ASK") return { side: "ask", pct: null, n: null, basis: "last_print" };
  if (t === "AT_BID" || t === "BELOW_BID") return { side: "bid", pct: null, n: null, basis: "last_print" };
  if (t === "MID") return { side: "mid", pct: null, n: null, basis: "last_print" };
  return { side: "unknown", pct: null, n: null, basis: "none" };
}

export interface Mark { value: number | null; approx: boolean; at: number | null; stale: boolean; basis: "mid" | "last" | "none" }

/** The live mid when quoted; else the last trade, marked approximate. Stale only inside the regular session. */
export function markOf(q: { bid?: number | null; ask?: number | null; last?: number | null; quoteAt?: number | null; lastAt?: number | null }, nowMs: number, sessionOpen: boolean): Mark {
  const bid = q.bid, ask = q.ask;
  if (bid != null && ask != null && Number.isFinite(bid) && Number.isFinite(ask) && bid > 0 && ask > 0 && ask >= bid) {
    const at = q.quoteAt ?? null;
    return { value: (bid + ask) / 2, approx: false, at, stale: sessionOpen && at != null && nowMs - at > STALE_QUOTE_MS, basis: "mid" };
  }
  if (q.last != null && Number.isFinite(q.last) && q.last > 0) {
    const at = q.lastAt ?? q.quoteAt ?? null;
    return { value: q.last, approx: true, at, stale: sessionOpen && at != null && nowMs - at > STALE_QUOTE_MS, basis: "last" };
  }
  return { value: null, approx: false, at: null, stale: false, basis: "none" };
}

/**
 * P&L is shown only for a proven side still open: prints on the ask or bid side and open interest confirming an opening.
 * A position open interest shows closed has no P&L: its exit price is not known, and today's mark is not it.
 */
export function pnlProven(side: PrintSide, oi: OiRead): boolean {
  return (side === "ask" || side === "bid") && oi.confirmed && oi.state === "open";
}

/** Why the P&L is "—", in a few words (Details and Copy for AI). */
export function pnlWhy(side: PrintSide, oi: OiRead): string | null {
  if (pnlProven(side, oi)) return null;
  if (oi.state === "closed") return "closed, exit price unknown";
  if (side !== "ask" && side !== "bid") return "print side not clear";
  if (oi.state === "pending") return "open interest not posted yet";
  if (oi.state === "not_read") return "open interest not read";
  if (oi.state === "no_rise") return "open interest did not rise";
  return "open interest rose less than half the day volume";
}

/** P&L per contract as a share of entry, for the side that opened: the ask side gains as the price rises, the bid side as it falls. */
export function pnlPct(side: PrintSide, entry: number | null, mark: number | null): number | null {
  if (entry == null || mark == null || !(entry > 0)) return null;
  if (side === "ask") return (mark - entry) / entry;
  if (side === "bid") return (entry - mark) / entry;
  return null;
}

// ── Rows ─────────────────────────────────────────────────────────────────────────────────────────────────────

export interface AlertRow {
  id: number | string;
  occ: string;
  type: OptType;
  strike: number;
  expiry: string;
  detectedAt: number;
  /** Day premium at the fire, dollars (an estimate: the scanner's observed prices). */
  premium: number;
  side: PrintSide;
  sidePct: number | null;
  /** Attributed contracts the share is of. */
  sideN: number | null;
  sideBasis: "attributed" | "last_print" | "none";
  oi: OiRead;
}

export type WhaleStatus = "open" | "closed" | "pending" | "not_read" | "no_rise";

export interface WhaleRow {
  occ: string;
  type: OptType;
  strike: number;
  expiry: string;
  /** ET date the whale was flagged. */
  day: string;
  detectedAt: number;
  premium: number;
  /** The day's volume in the contract (the whale's session). */
  dayVolume: number;
  /** The whale's average fill: the day premium over its contracts (dollars per share). */
  entry: number | null;
  mark: Mark;
  side: PrintSide;
  sidePct: number | null;
  sideN: number | null;
  sideBasis: "attributed" | "last_print" | "none";
  oi: OiRead;
  status: WhaleStatus;
  /** Share of entry; null when the side is not proven or a price is missing. */
  pnl: number | null;
  proven: boolean;
  why: string | null;
}

export function whaleStatus(oi: OiRead): WhaleStatus {
  return oi.state === "open" ? "open" : oi.state === "closed" ? "closed" : oi.state === "pending" ? "pending" : oi.state === "no_rise" ? "no_rise" : "not_read";
}

/** Open first (largest premium), then pending, then closed (grey), then the rest. */
export function sortWhales(rows: WhaleRow[]): WhaleRow[] {
  const rank: Record<WhaleStatus, number> = { open: 0, pending: 1, closed: 2, no_rise: 3, not_read: 4 };
  return rows.slice().sort((a, b) => rank[a.status] - rank[b.status] || b.premium - a.premium || b.detectedAt - a.detectedAt);
}

// ── Inferred spreads ─────────────────────────────────────────────────────────────────────────────────────────

/** One contract's volume in one five-minute step of the terminal's chain reads, with the step's last trade. */
export interface SpreadPrint {
  occ: string;
  symbol: string;
  expiry: string;
  type: OptType;
  strike: number;
  /** Start of the five-minute step, epoch ms. */
  step: number;
  /** Time of the last trade at the step's last read, epoch ms; null when the chain did not carry one. */
  tradeMs: number | null;
  contracts: number;
  /** Last trade price at the step's last read. */
  price: number | null;
  side: PrintSide;
}

export interface SpreadLeg { occ: string; strike: number; contracts: number; price: number | null; side: PrintSide }
export type SpreadKind = "debit" | "credit" | "unclear";

export interface InferredSpread {
  symbol: string;
  expiry: string;
  type: OptType;
  /** The earlier leg's last trade time (epoch ms); the other is at most SPREAD_TIME_TOL_MS later. */
  tradeMs: number;
  /** How far apart the two legs' last trades were, ms. */
  gapMs: number;
  lower: SpreadLeg;
  upper: SpreadLeg;
  /** Matched size: the smaller leg. */
  size: number;
  kind: SpreadKind;
  /** Per share: the ask-side leg's price less the bid-side leg's; null when the sides are unclear or a price is missing. */
  net: number | null;
}

export const sizesMatch = (a: number, b: number) => a > 0 && b > 0 && Math.abs(a - b) <= SPREAD_SIZE_TOLERANCE * Math.max(a, b);
export const widthOk = (lo: number, hi: number) => hi > lo && hi - lo <= SPREAD_MAX_WIDTH_PCT * ((hi + lo) / 2);

/**
 * Verticals inferred from prints: the same ticker, expiry and type, two strikes at most SPREAD_MAX_WIDTH_PCT apart,
 * both legs' last trades at most SPREAD_TIME_TOL_MS apart, both at least SPREAD_MIN_CONTRACTS, sizes within
 * SPREAD_SIZE_TOLERANCE. Each print is used once; the closest times pair first, then the closest sizes. A print with
 * no trade time is never paired. Pure.
 */
export function pairSpreads(prints: readonly SpreadPrint[]): InferredSpread[] {
  const groups = new Map<string, SpreadPrint[]>();
  for (const p of prints) {
    if (p.tradeMs == null || !Number.isFinite(p.tradeMs) || !(p.contracts >= SPREAD_MIN_CONTRACTS) || !Number.isFinite(p.strike)) continue;
    const k = `${p.symbol}|${p.expiry}|${p.type}`;
    const g = groups.get(k) ?? [];
    g.push(p); groups.set(k, g);
  }
  const out: InferredSpread[] = [];
  for (const g of groups.values()) {
    const cand: Array<{ a: SpreadPrint; b: SpreadPrint; gap: number; diff: number }> = [];
    for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
      const a = g[i], b = g[j];
      const gap = Math.abs(a.tradeMs! - b.tradeMs!);
      if (a.strike === b.strike || a.occ === b.occ || gap > SPREAD_TIME_TOL_MS || !sizesMatch(a.contracts, b.contracts)) continue;
      if (!widthOk(Math.min(a.strike, b.strike), Math.max(a.strike, b.strike))) continue;
      cand.push({ a, b, gap, diff: Math.abs(a.contracts - b.contracts) / Math.max(a.contracts, b.contracts) });
    }
    cand.sort((x, y) => x.gap - y.gap || x.diff - y.diff || Math.abs(x.a.strike - x.b.strike) - Math.abs(y.a.strike - y.b.strike));
    const used = new Set<string>();
    for (const c of cand) {
      // A print is one contract in one step; the same contract in another step can pair again.
      const ka = `${c.a.occ}|${c.a.step}`, kb = `${c.b.occ}|${c.b.step}`;
      if (used.has(ka) || used.has(kb)) continue;
      used.add(ka); used.add(kb);
      const [lo, hi] = c.a.strike < c.b.strike ? [c.a, c.b] : [c.b, c.a];
      const leg = (p: SpreadPrint): SpreadLeg => ({ occ: p.occ, strike: p.strike, contracts: p.contracts, price: p.price, side: p.side });
      out.push({ symbol: lo.symbol, expiry: lo.expiry, type: lo.type, tradeMs: Math.min(lo.tradeMs!, hi.tradeMs!), gapMs: c.gap, lower: leg(lo), upper: leg(hi), size: Math.min(lo.contracts, hi.contracts), ...spreadKind(lo, hi) });
    }
  }
  return out.sort((x, y) => y.tradeMs - x.tradeMs || y.size - x.size);
}

/**
 * Debit or credit from the print sides: one leg on the ask side and the other on the bid side. A call vertical with
 * the ask side on the lower strike (a put vertical: on the higher strike) costs a net debit; the reverse is a credit.
 */
function spreadKind(lo: SpreadPrint, hi: SpreadPrint): { kind: SpreadKind; net: number | null } {
  const opposite = (lo.side === "ask" && hi.side === "bid") || (lo.side === "bid" && hi.side === "ask");
  if (!opposite) return { kind: "unclear", net: null };
  const askLeg = lo.side === "ask" ? lo : hi, bidLeg = lo.side === "ask" ? hi : lo;
  const debit = lo.type === "C" ? askLeg === lo : askLeg === hi;
  const net = askLeg.price != null && bidLeg.price != null ? Math.round((askLeg.price - bidLeg.price) * 100) / 100 : null;
  return { kind: debit ? "debit" : "credit", net };
}

export type SpreadOiState = "rose" | "pending" | "falling" | "mixed" | "flat" | "not_read";
export interface SpreadRow extends InferredSpread {
  /** Each leg's posted open interest on the spread's day and the next session; change = next less that day. */
  oiLower: { before: number | null; next: number | null; change: number | null };
  oiUpper: { before: number | null; next: number | null; change: number | null };
  /**
   * rose: both legs rose (shown as open). pending: the next session has not posted yet (shown, "OI pending").
   * falling: both fell. mixed: one rose and the other fell. flat: neither fell, not both rose. not_read: a leg's posted
   * figure was not read for that day or the next. Only rose and pending are on the face.
   */
  oiState: SpreadOiState;
}
export const spreadOnFace = (r: SpreadRow) => r.oiState === "rose" || r.oiState === "pending";

/** The open interest state of an inferred spread from each leg's posted figures (never a carried one). Pure. */
export function spreadOi(day: string, today: string, lo: readonly OiRecord[], hi: readonly OiRecord[]): Pick<SpreadRow, "oiLower" | "oiUpper" | "oiState"> {
  const legOf = (recs: readonly OiRecord[]) => {
    const before = recs.find((r) => r.day === day)?.oi ?? null;
    const next = recs.filter((r) => r.day > day).sort((a, b) => (a.day < b.day ? -1 : 1))[0]?.oi ?? null;
    return { before, next, change: before != null && next != null ? next - before : null };
  };
  const L = legOf(lo), U = legOf(hi);
  let oiState: SpreadOiState;
  if (L.before == null || U.before == null) oiState = "not_read";
  else if (L.next == null || U.next == null) oiState = today <= nextTradingDay(day) ? "pending" : "not_read";
  else if (L.change! > 0 && U.change! > 0) oiState = "rose";
  else if (L.change! < 0 && U.change! < 0) oiState = "falling";
  else if ((L.change! > 0 && U.change! < 0) || (L.change! < 0 && U.change! > 0)) oiState = "mixed";
  else oiState = "flat";
  return { oiLower: L, oiUpper: U, oiState };
}

// ── Dark pool levels (inferred) ──────────────────────────────────────────────────────────────────────────────

/** One trade day: FINRA's off-exchange volume (CNMS TotalVolume) and Schwab's daily bar. */
export interface DarkDay { day: string; offExVolume: number; high: number; low: number; close: number; /** Schwab's consolidated day volume, when known. */ volume?: number | null }
export interface DarkLevel { price: number; dollars: number; shares: number; days: string[] }

export const typicalPrice = (d: { high: number; low: number; close: number }) => (d.high + d.low + d.close) / 3;

/**
 * Inferred levels: each day's off-exchange dollars are its FINRA off-exchange share volume times its typical price
 * ((high + low + close) / 3, from Schwab's daily bar). Days are taken heaviest first; a day joins the first level whose
 * price is within DARK_GROUP_PCT of its typical price, else starts a level. A level's price is the dollar-weighted
 * typical price of its days (a VWAP of the heavy days), its dollars their sum. The top DARK_LEVELS by dollars. Pure.
 */
export function darkPoolLevels(days: readonly DarkDay[], top = DARK_LEVELS): DarkLevel[] {
  const ok = days.filter((d) => Number.isFinite(d.offExVolume) && d.offExVolume > 0 && [d.high, d.low, d.close].every((x) => Number.isFinite(x) && x > 0));
  const withD = ok.map((d) => { const tp = typicalPrice(d); return { d, tp, dollars: d.offExVolume * tp }; }).sort((a, b) => b.dollars - a.dollars);
  const levels: Array<{ wsum: number; dollars: number; shares: number; days: string[] }> = [];
  for (const x of withD) {
    const hit = levels.find((l) => Math.abs(x.tp - l.wsum / l.dollars) <= DARK_GROUP_PCT * (l.wsum / l.dollars));
    if (hit) { hit.wsum += x.tp * x.dollars; hit.dollars += x.dollars; hit.shares += x.d.offExVolume; hit.days.push(x.d.day); }
    else levels.push({ wsum: x.tp * x.dollars, dollars: x.dollars, shares: x.d.offExVolume, days: [x.d.day] });
  }
  return levels
    .map((l) => ({ price: l.wsum / l.dollars, dollars: l.dollars, shares: l.shares, days: l.days.slice().sort() }))
    .sort((a, b) => b.dollars - a.dollars)
    .slice(0, top);
}

/** The latest FINRA daily file that should be posted by now: today after 6 PM ET on a trading day, else the trading day before. */
export function expectedFinraDay(nowMs: number): string {
  const c = etClock(nowMs);
  if (isTradingDay(c.date) && c.minutes >= FINRA_DAILY_POST_MIN) return c.date;
  return prevTradingDay(c.date);
}

export type DarkState = "ok" | "lagged" | "none" | "not_read" | "not_applicable";
/** FINRA's symbol form and Schwab's differ for class shares (BRK.B, BRK/B, BRK-B): both sides are written with a dot. */
export const finraSymbol = (s: string) => String(s ?? "").trim().toUpperCase().replace(/^[$^]/, "").replace(/[\/\-\s]+/g, ".");
export interface DarkWeekly {
  state: "not_connected" | "ok" | "not_read" | "reading";
  reason: string | null;
  /** Week start (Monday) of the latest week FINRA has published for the symbol. */
  weekOf: string | null;
  atsShares: number | null;
  otcShares: number | null;
  /** ATS volume as a share of all off-exchange volume that week (ATS + non-ATS OTC). */
  atsShare: number | null;
  tier: string | null;
}
export interface DarkPoolView {
  state: DarkState;
  /** A short class for the face ("FINRA files not read yet"); the raw detail, capped, is in `detail` for Details. */
  reason: string | null;
  detail?: string | null;
  levels: DarkLevel[];
  /** The newest FINRA daily file read, and the one that should be posted by now. */
  through: string | null;
  expected: string | null;
  /** Trade days in the window with both a FINRA total and a Schwab bar. */
  daysUsed: number;
  windowDays: number;
  /** The last day's off-exchange share of Schwab's consolidated volume, with its counts. */
  lastShare: number | null;
  lastDay?: string | null;
  lastOffEx?: number | null;
  lastVolume?: number | null;
  weekly: DarkWeekly;
}

// ── The reply ────────────────────────────────────────────────────────────────────────────────────────────────

export type WhaleBlockState = "ok" | "none" | "not_read" | "not_scanned";

export interface ActiveFlowResponse {
  symbol: string;
  readAtMs: number;
  sample?: boolean;
  /** The regular session is open now (marks can be stale only then). */
  sessionOpen: boolean;
  windowDays: number;
  whales: {
    state: WhaleBlockState;
    /** A short class for the face; the raw detail, capped, in `detail` for Details. */
    reason: string | null;
    detail?: string | null;
    /** The whale gate in one sentence. */
    gate: string | null;
    alerts: AlertRow[];
    rows: WhaleRow[];
    /** The scanner's coverage now ("fresh", "closed", "failed", ...); null when not known. */
    scanner: string | null;
    /** True when the read hit ALERT_READ_CAP: only the newest alerts were read, older ones in the window were not. */
    capped?: boolean;
  };
  /** stepsRead: distinct five-minute steps of the terminal's chain reads for the ticker in the window. */
  spreads: { state: "ok" | "none" | "not_read"; reason: string | null; detail?: string | null; rows: SpreadRow[]; stepsRead: number };
  darkPool: DarkPoolView;
}

// ── Text ─────────────────────────────────────────────────────────────────────────────────────────────────────

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function fmtStrike(strike: number): string {
  return Number.isInteger(strike) ? String(strike) : strike.toFixed(strike * 10 === Math.round(strike * 10) ? 1 : 2);
}
/** "185C" / "182.5P". */
export const strikeLabel = (type: OptType, strike: number) => `${fmtStrike(strike)}${type}`;

/** "Dec 13" and "2026": the expiry drawn large with its year beside it. */
export function expiryParts(iso: string): { md: string; y: string } {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? { md: `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}`, y: m[1] } : { md: iso, y: "" };
}

/** "$211K", "$2.6M", "$1.2B". */
export function compactUsd(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "n/a";
  const a = Math.abs(n), s = n < 0 ? "-" : "";
  if (a >= 1e9) return `${s}$${(a / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${s}$${Math.round(a / 1e3)}K`;
  return `${s}$${Math.round(a)}`;
}
export function compactNum(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "n/a";
  const a = Math.abs(n), s = n < 0 ? "-" : "";
  if (a >= 1e6) return `${s}${(a / 1e6).toFixed(1)}M`;
  if (a >= 1e4) return `${s}${(a / 1e3).toFixed(1)}K`;
  return `${s}${Math.round(a).toLocaleString("en-US")}`;
}
export const price2 = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? "n/a" : n.toFixed(2));

/** "21h ago", "45m ago", "3d ago". */
export function ageText(ms: number, nowMs: number): string {
  const d = Math.max(0, nowMs - ms);
  if (d < 60 * 60_000) return `${Math.max(1, Math.round(d / 60_000))}m ago`;
  if (d < 48 * 3600_000) return `${Math.round(d / 3600_000)}h ago`;
  return `${Math.round(d / 86_400_000)}d ago`;
}

/** "Dec 11, 2026, 3:55 PM ET": the full date with its year, and the Eastern time. */
export function whenText(ms: number): string {
  const day = etDate(ms);
  const t = etTimeLabel(ms);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && t ? `${fullDate(day)}, ${t}` : t;
}

/**
 * The print side on the face: "ASK 91%" (share of attributed contracts at the ask), "ASK 30%" when it is not the ask
 * side (the rest is bid and mid together, so it is never called the bid side), or the last print alone.
 */
export function sideText(side: PrintSide, pct: number | null): string {
  if (pct != null) return `ASK ${pct}%`;
  if (side === "ask") return "ASK (last)";
  if (side === "bid") return "BID (last)";
  if (side === "mid") return "MID (last)";
  return "side n/a";
}
/** The same with its n, for Details and Copy for AI: "ASK 91% of 9,850 contracts", "last print at the ask". */
export function sideFull(side: PrintSide, pct: number | null, n: number | null): string {
  if (pct != null) return `ASK ${pct}% of ${n != null ? n.toLocaleString("en-US") : "n/a"} contracts${pct < 55 ? " (not the ask side)" : ""}`;
  if (side === "ask") return "last print at the ask (too few prints to attribute the day)";
  if (side === "bid") return "last print at the bid (too few prints to attribute the day)";
  if (side === "mid") return "last print between bid and ask";
  return "print side not available";
}

/** The alert row's open interest cell: "OI pend", "OI +8.2K", "OI closed". */
export function oiCell(oi: OiRead): string {
  if (oi.state === "pending") return "OI pend";
  if (oi.state === "not_read") return "OI not read";
  if (oi.state === "no_rise") return "OI no rise";
  if (oi.state === "closed") return "OI closed";
  return `OI +${compactNum(oi.opened)}`;
}

/** %LEFT cell. */
export function leftCell(oi: OiRead): string {
  if (oi.state === "pending") return "OI pend";
  if (oi.state === "not_read") return "OI not read";
  if (oi.state === "no_rise") return "no rise";
  return oi.pct != null ? `${Math.round(oi.pct * 100)}%` : "n/a";
}

/** %LEFT with its base: "72% of 8,600 opened". */
export function leftFull(oi: OiRead): string {
  if (oi.state === "open" || oi.state === "closed") return `${leftCell(oi)} of ${(oi.opened ?? 0).toLocaleString("en-US")} opened`;
  return leftCell(oi);
}

export function markCell(m: Mark): string {
  if (m.value == null) return "n/a";
  return `${m.approx ? "~" : ""}${price2(m.value)}`;
}

export function pnlCell(r: WhaleRow): string {
  if (!r.proven || r.pnl == null) return "—";
  const p = Math.round(r.pnl * 100);
  return `${p > 0 ? "+" : ""}${p}%`;
}

export function spreadLabel(s: InferredSpread): string {
  return `${fmtStrike(s.lower.strike)}/${fmtStrike(s.upper.strike)}${s.type}`;
}
export function spreadKindText(s: InferredSpread): string {
  const t = s.type === "C" ? "call" : "put";
  return s.kind === "unclear" ? `${t} vertical, sides unclear` : `${t} ${s.kind} vertical`;
}
export function legText(l: SpreadLeg, type: OptType): string {
  const side = l.side === "ask" ? "ask side" : l.side === "bid" ? "bid side" : l.side === "mid" ? "mid" : "side n/a";
  return `${fmtStrike(l.strike)}${type} ${side} ${compactNum(l.contracts)}${l.price != null ? ` at ${price2(l.price)}` : ""}`;
}
export function spreadOiText(r: SpreadRow): string {
  if (r.oiState === "rose") return "both rose";
  if (r.oiState === "pending") return "OI pending";
  if (r.oiState === "falling") return "both fell";
  if (r.oiState === "mixed") return "one rose, one fell";
  if (r.oiState === "flat") return "no rise";
  return "OI not read";
}

/** The header line under the ticker: "Dec 13, 2026 · 1:34 AM ET · 7 alerts". */
export function headerLine(r: ActiveFlowResponse): string {
  const n = r.whales.alerts.length;
  // A failed or skipped read is never shown as a count of zero.
  const count = r.whales.state === "not_read" || r.whales.state === "not_scanned" ? "alerts not read" : `${n} alert${n === 1 ? "" : "s"}`;
  return `${fullDate(etDate(r.readAtMs))} · ${etTimeLabel(r.readAtMs)} · ${count}`;
}

/** The whale block's state as one short chip (and the empty-state sentence). */
export function whaleStateLine(r: ActiveFlowResponse): { chip: string; text: string | null; tone: "quiet" | "warn" } {
  const w = r.whales;
  if (w.state === "not_read") return { chip: "not read", text: `Whales not read (${w.reason ?? "no reason given"}).`, tone: "warn" };
  if (w.state === "not_scanned") return { chip: "not scanned", text: `Not read: ${r.symbol} is not on the whale scan list.`, tone: "warn" };
  if (w.state === "none") return { chip: "none", text: `No whales on ${r.symbol} in the last ${r.windowDays} days.`, tone: "quiet" };
  return { chip: `${w.alerts.length} alert${w.alerts.length === 1 ? "" : "s"}`, text: null, tone: "quiet" };
}

export function whalesCardChips(r: ActiveFlowResponse): string[] {
  const rows = r.whales.rows;
  const out: string[] = [];
  const pend = rows.filter((x) => x.oi.state === "pending").length;
  const notRead = rows.filter((x) => x.oi.state === "not_read").length;
  const stale = rows.filter((x) => x.mark.stale).length;
  if (pend) out.push(`${pend} OI pending`);
  if (notRead) out.push(`${notRead} OI not read`);
  if (stale) out.push(`${stale} mark${stale === 1 ? "" : "s"} stale`);
  return out;
}

export function spreadStateLine(r: ActiveFlowResponse): string | null {
  const s = r.spreads;
  if (s.state === "not_read") return `Spreads not read (${s.reason ?? "no reason given"}).`;
  const off = s.rows.filter((x) => !spreadOnFace(x)).length;
  if (s.state === "none" && off) return `None still open: ${off} inferred pair${off === 1 ? "" : "s"} did not show as opened (Details).`;
  if (s.state === "none") return `None inferred from ${compactNum(s.stepsRead)} five-minute steps read.`;
  return null;
}

export function darkStateChip(d: DarkPoolView): string {
  if (d.state === "not_read") return "not read";
  if (d.state === "none") return `none, through ${d.through ? fullDate(d.through) : "n/a"}`;
  if (d.state === "not_applicable") return "not read";
  if (d.state === "lagged") return `lagged: through ${d.through ? fullDate(d.through) : "n/a"}`;
  return `daily, through ${d.through ? fullDate(d.through) : "n/a"}`;
}
export function weeklyChip(w: DarkWeekly): string {
  if (w.state === "not_connected") return "FINRA weekly: not connected";
  if (w.state === "reading") return "FINRA weekly: reading";
  if (w.state === "not_read") return "FINRA weekly: not read";
  const total = w.atsShares != null && w.otcShares != null ? w.atsShares + w.otcShares : null;
  return `ATS ${w.atsShare != null ? Math.round(w.atsShare * 100) : "n/a"}% of ${compactNum(total)} shares, week of ${w.weekOf ? fullDate(w.weekOf) : "n/a"}`;
}
/** The dark pool block's face sentence when no levels are shown. */
export function darkStateText(r: ActiveFlowResponse): string {
  const d = r.darkPool;
  if (d.state === "none") return `None: FINRA's daily files list no off-exchange volume for ${r.symbol} in the last ${d.windowDays} days.`;
  if (d.state === "not_applicable") return `Not read: ${r.symbol} is an index (no share volume).`;
  return `Not read (${d.reason ?? "no reason given"}).`;
}

export const DARK_HOW = `Inferred, not trade prints: FINRA's free files give off-exchange share volume per day (dark pools and wholesalers' internalized trades together), no prices. Each level is the dollar-weighted typical price ((high + low + close) / 3, Schwab daily bars) of the heaviest off-exchange days within ${(DARK_GROUP_PCT * 100).toFixed(1)}% of each other; its dollars are those days' off-exchange shares times that price, summed over ${DARK_WINDOW_DAYS} days.`;
export const DARK_SOURCES = [
  "FINRA daily file (CNMS, consolidated NMS, cdn.finra.org): off-exchange share volume per symbol in the regular session, every trade reported to a FINRA trade reporting facility (dark pools and broker internalization together); posted by 6 PM ET the same trade day; free, no key.",
  "FINRA weekly OTC Transparency (api.finra.org): share volume per symbol in alternative trading systems (dark pools) and other off-exchange trading, per week; about 2 weeks late for S&P 500 and Russell 1000 names (Tier 1), about 4 weeks for the rest; free, but every request needs a FINRA API key (FINRA_API_CLIENT_ID and FINRA_API_CLIENT_SECRET on the server).",
  "Neither source gives a trade's price or time. The levels are inferred and never real prints.",
];

/** Every Details and Copy-for-AI sentence for the section, by block. */
export function detailLines(r: ActiveFlowResponse): { alerts: string[]; whales: string[]; spreads: string[]; dark: string[] } {
  const alerts = [
    r.whales.gate ? `Whale gate: ${r.whales.gate}` : null,
    "Each row is one whale alert: when it fired, the contract, the print side the scanner read (ASK n%: the share of attributed contracts printed at the ask, under 55% is not the ask side; (last): the last print only), the open interest after it, and the day premium at the fire (an estimate at observed prices).",
    r.whales.detail ? `Read detail: ${r.whales.detail}` : null,
    "OI pend: the next session's open interest is not posted yet. OI +n: contracts the next session's posted open interest shows opened (at most the day volume). OI no rise: open interest did not rise, so the volume did not show as new positions. OI not read: no posted figure was read when it was due.",
    r.whales.scanner ? `Whale scanner now: ${r.whales.scanner}.` : null,
  ];
  const whales = [
    WHALE_KEY,
    "Still open: whale contracts flagged in the window that have not expired, open ones first.",
    `%LEFT: the contracts still open above the whale-day start (posted open interest now less the posted figure on the whale's day), as a share of what opened (the next session's rise, at most the day volume). Open interest counts every holder of the contract, not only this one. Only figures Schwab has posted for the session are used, never one carried over from an earlier session.`,
    "ENTRY: the whale's average fill, the day premium over its contracts. MARK: the mid of Schwab's latest quote; ~ when there is no two-sided quote and the last trade is shown instead.",
    `P&L: shown only while the position is open and its side is proven, the prints on the ask or bid side and open interest rising by at least ${Math.round(OPENING_SHARE_MIN * 100)}% of the day volume. The ask side gains as the option's price rises, the bid side as it falls. Otherwise —.`,
    "Grey: open interest is back to or under the whale-day start: closed. Its P&L is —, because the exit price is not known.",
    ...r.whales.rows.map((x) => `${strikeLabel(x.type, x.strike)} ${fullDate(x.expiry)}: %LEFT ${leftFull(x.oi)}; print side ${sideFull(x.side, x.sidePct, x.sideN)}.`),
    ...r.whales.rows.filter((x) => !x.proven).map((x) => `${strikeLabel(x.type, x.strike)} ${fullDate(x.expiry)}: P&L — (${x.why ?? "side not proven"}).`),
    ...r.whales.rows.filter((x) => x.oi.startFromScan).map((x) => `${strikeLabel(x.type, x.strike)} ${fullDate(x.expiry)}: the start figure is the chain's open interest at the flag (no posted read of that day kept).`),
  ];
  const spreads = [
    `Inferred spread: two strikes of the same ticker, expiry and type, at most ${Math.round(SPREAD_MAX_WIDTH_PCT * 100)}% of their midpoint apart, whose last trades were at most ${SPREAD_TIME_TOL_MS / 1000} seconds apart with sizes within a tenth of each other, each at least ${SPREAD_MIN_CONTRACTS} contracts in its five-minute step of the terminal's chain reads. Schwab gives each contract's last trade time to the millisecond, but only as of each chain read, and carries no individual trades, so a pair is a match of timing and size, never a confirmed order.`,
    "Debit: the ask side on the lower strike of a call vertical (the higher strike of a put vertical); credit: the reverse; sides unclear: the two legs' last trades were not one on the ask and one on the bid.",
    "Still open: listed only after both legs' posted open interest rose the next session; until that posts, OI pending. Posted figures only, never one carried over from an earlier session.",
    r.spreads.detail ? `Read detail: ${r.spreads.detail}` : null,
    `Five-minute steps read for ${r.symbol} in the window: ${r.spreads.stepsRead.toLocaleString("en-US")}.`,
    ...r.spreads.rows.filter((x) => !spreadOnFace(x)).map((x) => `Not open: ${spreadLine(x)}.`),
  ];
  const d = r.darkPool;
  const dark = [
    DARK_HOW,
    ...DARK_SOURCES,
    d.reason ? `State: ${d.reason}.` : null,
    d.detail ? `Read detail: ${d.detail}` : null,
    d.through ? `Newest FINRA daily file read: ${fullDate(d.through)}${d.expected && d.expected !== d.through ? `; ${fullDate(d.expected)} should be posted by now` : ""}. ${d.daysUsed} trade days used.` : null,
    d.lastShare != null ? `Last day${d.lastDay ? ` (${fullDate(d.lastDay)})` : ""}: off-exchange ${Math.round(d.lastShare * 100)}% of consolidated volume (${(d.lastOffEx ?? 0).toLocaleString("en-US")} of ${(d.lastVolume ?? 0).toLocaleString("en-US")} shares).` : null,
    "Symbols: class shares are matched with the separator written as a dot (BRK.B, BRK/B and BRK-B are one symbol), since FINRA's file layout gives no rule for it.",
    ...d.levels.map((l, i) => `Level ${i + 1}: ${price2(l.price)}, ${compactUsd(l.dollars)} (${compactNum(l.shares)} shares) on ${l.days.length} day${l.days.length === 1 ? "" : "s"}: ${l.days.map(fullDate).join("; ")}.`),
    d.weekly.state === "ok" ? `FINRA weekly (week of ${d.weekly.weekOf ? fullDate(d.weekly.weekOf) : "n/a"}, ${d.weekly.tier ?? "tier n/a"}): ${compactNum(d.weekly.atsShares)} shares in alternative trading systems, ${compactNum(d.weekly.otcShares)} in other off-exchange trading; ATS ${d.weekly.atsShare != null ? Math.round(d.weekly.atsShare * 100) : "n/a"}% of the ${compactNum((d.weekly.atsShares ?? 0) + (d.weekly.otcShares ?? 0))} together.` : `FINRA weekly: ${d.weekly.reason ?? d.weekly.state}.`,
  ];
  const clean = (a: Array<string | null>) => a.filter((x): x is string => !!x && x.trim().length > 0);
  return { alerts: clean(alerts), whales: clean(whales), spreads: clean(spreads), dark: clean(dark) };
}

/** One line per row for Copy for AI. */
export const alertLine = (a: AlertRow, nowMs: number) =>
  `${whenText(a.detectedAt)} (${ageText(a.detectedAt, nowMs)}): ${strikeLabel(a.type, a.strike)} expiring ${fullDate(a.expiry)}, ${sideFull(a.side, a.sidePct, a.sideN)}, ${oiCell(a.oi)}, ${compactUsd(a.premium)}`;
export const whaleLine = (w: WhaleRow) =>
  `${fullDate(w.day)}: ${strikeLabel(w.type, w.strike)} expiring ${fullDate(w.expiry)}, premium ${compactUsd(w.premium)}, entry ${price2(w.entry)}, mark ${markCell(w.mark)}${w.mark.stale ? " (stale)" : ""}, left ${leftFull(w.oi)}, P&L ${pnlCell(w)}${w.why ? ` (${w.why})` : ""}${w.status === "closed" ? ", closed" : ""}, ${sideFull(w.side, w.sidePct, w.sideN)}`;
export function spreadLine(s: SpreadRow): string {
  const oi = (l: SpreadRow["oiLower"]) => (l.change != null ? `${l.change > 0 ? "+" : ""}${l.change.toLocaleString("en-US")}` : "n/a");
  return `${whenText(s.tradeMs)} (legs ${(s.gapMs / 1000).toFixed(1)} s apart): inferred spread ${spreadLabel(s)} expiring ${fullDate(s.expiry)}, ${spreadKindText(s)}, size ${compactNum(s.size)}${s.net != null ? `, net ${price2(Math.abs(s.net))} ${s.kind}` : ""}, legs ${legText(s.lower, s.type)} and ${legText(s.upper, s.type)}, open interest: ${spreadOiText(s)} (legs ${oi(s.oiLower)} / ${oi(s.oiUpper)})`;
}
