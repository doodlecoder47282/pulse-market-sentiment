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
//   3. Structures: two-leg structures inferred from the terminal's own chain reads (shared/structures.ts: verticals,
//      calendars and diagonals, straddles and strangles, risk reversals, rolls), each with a tier and "inferred".
//   4. Dark pool levels: inferred from FINRA's free daily off-exchange volume and Schwab's daily bars. FINRA gives no
//      trade prices, so a level is never a print: it is the dollar-weighted typical price of the heaviest days.
//
// House words: no buy, sell, take or will in any form ("closed" for a position open interest shows was closed, "ask
// side" and "bid side" for where prints sat). BANNED_WORDS is the check the tests run on every string here.

import { fullDate } from "./fullDate";
import { etClock, etDate, isTradingDay, nextTradingDay, prevTradingDay, sessionCloseMs } from "./exchangeCalendar";
import { etTimeLabel } from "./etTime";
import { structureDetailLines, type StructuresView } from "./structures";
import { FLOW_BANNED } from "./flowRead";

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
  { name: "DARK_GROUP_PCT", value: `${(DARK_GROUP_PCT * 100).toFixed(1)}%`, text: "days whose typical prices sit within half a percent of each other are grouped into one inferred level of off-exchange volume (dark pools and wholesalers together)" },
];

// ── Words ────────────────────────────────────────────────────────────────────────────────────────────────────

/** The house rule: buy, sell, take, will, target and bias in any form are never written (shared/flowRead.ts). */
export const BANNED_WORDS = FLOW_BANNED;
export const hasBannedWord = (s: string | null | undefined): boolean => BANNED_WORDS.test(String(s ?? ""));

export const LEGEND_FACE = "Blue = call · Amber = put · Grey = closed";
export const WHALE_LEGEND_FACE = "%LEFT is how much of the whale's new position is still open. Symbols explained in Details.";
/** The symbol key, in Details. */
export const WHALE_KEY = "Key: a ~ before a mark means there was no live two-sided quote, so the last trade is shown. A — under P&L means no P&L is shown: the side is not proven, or open interest shows the position closed and its exit price is not known. Grey rows are closed.";
export const DARK_FACE_NOTE = "Off-exchange volume (dark pools and wholesalers), 30 days; inferred, not trade prints.";

/** "Nov 4, 2026 – Dec 12, 2026": both ends full dates with the year (the house rule). */
export function dateRange(from: string, to: string): string {
  return from === to ? fullDate(to) : `${fullDate(from)} – ${fullDate(to)}`;
}

/**
 * What the levels were measured from and over which days, said plainly (owner review, Dec 20, 2026, R-C2 and R-C9):
 * "FINRA off-exchange volume, Nov 4, 2026 – Dec 12, 2026 (30 sessions)". Null when no day was used.
 */
export function darkBasisLine(d: Pick<DarkPoolView, "from" | "through" | "daysUsed">): string | null {
  if (!d.from || !d.through || !d.daysUsed) return null;
  return `FINRA off-exchange volume, ${dateRange(d.from, d.through)} (${d.daysUsed} session${d.daysUsed === 1 ? "" : "s"})`;
}

/** A level's own days: "Dec 3, 2026 – Dec 9, 2026 · 4 days". */
export function levelDays(l: Pick<DarkLevel, "days">): string {
  const ds = l.days.slice().sort();
  if (!ds.length) return "";
  return `${dateRange(ds[0], ds[ds.length - 1])} · ${ds.length} day${ds.length === 1 ? "" : "s"}`;
}
export const DARK_AI_TITLE = "dark pool levels (inferred from off-exchange volume)";
export const ruleLine = (name: string) => { const r = RULE_LINES.find((x) => x.name === name); return r ? `${r.name} (${r.value}): ${r.text}` : null; };

// ── Types ────────────────────────────────────────────────────────────────────────────────────────────────────

export type OptType = "C" | "P";
/** Where a trade sat against the quote: one set of words for the terminal (shared/printSide.ts): at ask, at bid,
 *  between, no quote. Here an attributed read under 55% at the ask is "between" (not the ask side, never the bid side). */
export type PrintSide = "ask" | "bid" | "between" | "noquote";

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
    return { side: pct >= 55 ? "ask" : "between", pct, n: Number.isFinite(n) ? n : null, basis: "attributed" };
  }
  const t = String(tag ?? "").toUpperCase();
  if (t === "AT_ASK" || t === "ABOVE_ASK") return { side: "ask", pct: null, n: null, basis: "last_print" };
  if (t === "AT_BID" || t === "BELOW_BID") return { side: "bid", pct: null, n: null, basis: "last_print" };
  if (t === "MID") return { side: "between", pct: null, n: null, basis: "last_print" };
  return { side: "noquote", pct: null, n: null, basis: "none" };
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
  /** The contract expired before today (owner review, Dec 20, 2026, R-C7): such an alert sits in the expired group. */
  expired: boolean;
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
  /** "expires today, Dec 16, 2026" or "expires tomorrow, Dec 17, 2026"; null further out. */
  expiryNote: string | null;
  /**
   * Closed by open interest and paired as a roll (shared/structures.ts: the next day's open interest fell on this
   * contract and rose on another, each by at least half the size): the contract it moved to. Null for a plain close or
   * when the open interest does not tell.
   */
  rolledTo: { type: OptType; strike: number; expiry: string } | null;
}

/**
 * The expiry in words when it is near: today or the next calendar day, with the full date (R-C7: a whale "still
 * open" that expires tomorrow says so). Null from two days out, or once expired.
 */
export function expiryNote(expiry: string, today: string, nowMs?: number): string | null {
  if (expiry === today) {
    // After the day's close (4 PM ET, 1 PM on a half day) the contract has expired: it no longer "expires today".
    const close = sessionCloseMs(today);
    if (nowMs != null && close != null && nowMs >= close) return `expired at today's close, ${fullDate(expiry)}`;
    return `expires today, ${fullDate(expiry)}`;
  }
  const t = new Date(Date.parse(`${today}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  if (expiry === t) return `expires tomorrow, ${fullDate(expiry)}`;
  return null;
}

/** A closed whale's outcome in words: "rolled to 750C expiring Jan 16, 2027" or "closed". */
export function closedText(w: Pick<WhaleRow, "status" | "rolledTo">): string | null {
  if (w.status !== "closed") return null;
  return w.rolledTo ? `rolled to ${strikeLabel(w.rolledTo.type, w.rolledTo.strike)} expiring ${fullDate(w.rolledTo.expiry)}` : "closed";
}

export function whaleStatus(oi: OiRead): WhaleStatus {
  return oi.state === "open" ? "open" : oi.state === "closed" ? "closed" : oi.state === "pending" ? "pending" : oi.state === "no_rise" ? "no_rise" : "not_read";
}

/** Open first (largest premium), then pending, then closed (grey), then the rest. */
export function sortWhales(rows: WhaleRow[]): WhaleRow[] {
  const rank: Record<WhaleStatus, number> = { open: 0, pending: 1, closed: 2, no_rise: 3, not_read: 4 };
  return rows.slice().sort((a, b) => rank[a.status] - rank[b.status] || b.premium - a.premium || b.detectedAt - a.detectedAt);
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
  /** The first trade day the levels used (with `through`, the date range they come from; R-C9). */
  from?: string | null;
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
  /** Schwab's last daily close held: how far each level sits from the price (R-C20). */
  lastClose?: { day: string; close: number } | null;
  /** Each trade day used, oldest first, with the days that stand out marked (R-C9: the notable volume spikes). */
  daily?: DarkDaily[];
}

// ── Off-exchange volume by day, and its spikes (owner review, Dec 20, 2026, R-C9) ────────────────────────────────

/** A day is a spike when its off-exchange volume is at least this many times the median of the other days held. */
export const SPIKE_MULTIPLE = 2;
/** Fewest other days needed before any day is judged. */
export const SPIKE_MIN_DAYS = 10;
export interface DarkDaily { day: string; offExVolume: number; price: number; multiple: number | null; spike: boolean }

/** Each day against the median of the others. Pure. */
export function offExDaily(days: readonly DarkDay[]): DarkDaily[] {
  const ok = days.filter((d) => Number.isFinite(d.offExVolume) && d.offExVolume > 0).slice().sort((a, b) => a.day.localeCompare(b.day));
  return ok.map((d, i) => {
    const others = ok.filter((_, k) => k !== i).map((x) => x.offExVolume).sort((a, b) => a - b);
    const n = others.length;
    const med = n === 0 ? 0 : n % 2 ? others[(n - 1) / 2] : (others[n / 2 - 1] + others[n / 2]) / 2;
    const multiple = n >= SPIKE_MIN_DAYS && med > 0 ? d.offExVolume / med : null;
    return { day: d.day, offExVolume: d.offExVolume, price: typicalPrice(d), multiple, spike: multiple != null && multiple >= SPIKE_MULTIPLE };
  });
}

/** "2 spikes (n=30 sessions): Dec 3, 2026 (2.4x); Dec 10, 2026 (2.1x).", "No spike in 30 sessions ...", or why it is not judged. At most 12 words. */
export function spikesLine(daily: readonly DarkDaily[] | null | undefined): string {
  const d = daily ?? [];
  if (d.length < SPIKE_MIN_DAYS + 1) return `Spikes: not read (${d.length} session${d.length === 1 ? "" : "s"} held; ${SPIKE_MIN_DAYS + 1} are needed).`;
  const s = d.filter((x) => x.spike).sort((a, b) => (b.multiple as number) - (a.multiple as number));
  if (!s.length) return `No spike in ${d.length} sessions (n=${d.length}): no day reached ${SPIKE_MULTIPLE} times the usual.`;
  return `${s.length} spike${s.length === 1 ? "" : "s"} (n=${d.length} sessions): ${s.slice(0, 2).map((x) => `${fullDate(x.day)} (${(x.multiple as number).toFixed(1)}x)`).join("; ")}${s.length > 2 ? `; ${s.length - 2} more` : ""}.`;
}

/**
 * Why there is no one-year view yet, said plainly (R-C9). FINRA publishes a daily file for every trading day, and
 * each holds every symbol; this server keeps DARK_KEEP_DAYS of them. A year is about 250 files and some 2.5 million
 * rows, which is the owner's call on database size and a one-off backfill.
 */
export const DARK_KEEP_DAYS = 45;
export const DARK_YEAR_NOT_READ = `1 year: not read. This server keeps ${DARK_KEEP_DAYS} days of FINRA's daily files, not 250.`;
export const DARK_YEAR_WHY = `One-year view: not read. FINRA posts one free daily file per trading day, each listing every symbol; this server keeps the last ${DARK_KEEP_DAYS} days of them (about 30 sessions), so spikes are marked over that window only. A year needs about 250 files read once and kept (roughly 2.5 million rows, or fewer if only watched tickers are kept past ${DARK_KEEP_DAYS} days): a decision on database size for the owner, not a missing source.`;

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
    /** The gate for the card's face, built from the live settings ("$2.5M+ a day, 1–3 days to expiry, 15 tickers"; R-C21). */
    gateShort?: string | null;
    alerts: AlertRow[];
    rows: WhaleRow[];
    /** The scanner's coverage now ("fresh", "closed", "failed", ...); null when not known. */
    scanner: string | null;
    /** True when the read hit ALERT_READ_CAP: only the newest alerts were read, older ones in the window were not. */
    capped?: boolean;
    /**
     * Alerts and whales in the window whose contract expired before today: kept out of the live lists and shown as a
     * marked group (owner review, Dec 20, 2026, R-C7: Dec 14 contracts were listed on Dec 16).
     */
    expired?: { alerts: AlertRow[]; whales: WhaleRow[] };
  };
  /** Two-leg structures inferred from the terminal's chain reads (shared/structures.ts): replaces the spreads block. */
  structures: StructuresView;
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
 * The print side on the face: "at ask 91%" (share of attributed contracts at the ask), "at ask 30%" when it is not the ask
 * side (the rest is bid and mid together, so it is never called the bid side), or the last print alone.
 */
export function sideText(side: PrintSide, pct: number | null): string {
  if (pct != null) return `at ask ${pct}%`;
  if (side === "ask") return "at ask (last)";
  if (side === "bid") return "at bid (last)";
  if (side === "between") return "between (last)";
  return "no quote";
}
/** The same with its n, for Details and Copy for AI: "at ask 91% of 9,850 contracts", "last print at the ask". */
export function sideFull(side: PrintSide, pct: number | null, n: number | null): string {
  if (pct != null) return `at ask ${pct}% of ${n != null ? n.toLocaleString("en-US") : "n/a"} contracts${pct < 55 ? " (not the ask side)" : ""}`;
  if (side === "ask") return "last print at the ask (too few prints to attribute the day)";
  if (side === "bid") return "last print at the bid (too few prints to attribute the day)";
  if (side === "between") return "last print between bid and ask";
  return "no quote: print side not available";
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
  if (w.state === "not_scanned") return { chip: "not scanned", text: `Not read: ${r.symbol} is not on the whale scan list; Big orders, below, reads every expiry.`, tone: "warn" };
  if (w.state === "none") {
    const ex = (w.expired?.alerts.length ?? 0) + (w.expired?.whales.length ?? 0);
    return ex
      ? { chip: "none live", text: `No live whales on ${r.symbol}: those of the last ${r.windowDays} days have expired (Expired, below).`, tone: "quiet" }
      : { chip: "none", text: `No whales on ${r.symbol} in the last ${r.windowDays} days.`, tone: "quiet" };
  }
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

/** What the alerts table lists, for its face, from the live whale settings (R-C21). At most ten words. */
export function gateShort(g: { premiumFloor: number; minDte: number; maxDte: number }, tickers: number): string {
  const m = `$${(g.premiumFloor / 1e6).toFixed(1).replace(/\.0$/, "")}M+`;
  return `${m} a day, ${g.minDte === g.maxDte ? g.minDte : `${g.minDte}–${g.maxDte}`} day${g.maxDte === 1 ? "" : "s"} to expiry, ${tickers} tickers`;
}

/** The session a Schwab daily candle belongs to: its time is midnight Central, so half a day later is the same Eastern date all year. */
export const barDay = (candleMs: number): string => etDate(candleMs + 12 * 3_600_000);

/** A level this far from the last close sits on days the price has since left (R-C20). */
export const FAR_LEVEL_PCT = 0.1;
/** "3% above the last close"; `far` past FAR_LEVEL_PCT. Null without a close. */
export function levelDistance(price: number, last: { close: number } | null | undefined): { text: string; far: boolean } | null {
  if (!last || !(last.close > 0) || !(price > 0)) return null;
  const d = price / last.close - 1, pct = Math.round(Math.abs(d) * 100);
  return { text: pct === 0 ? "at the last close" : `${pct}% ${d > 0 ? "above" : "below"} the last close`, far: Math.abs(d) > FAR_LEVEL_PCT };
}

/** Every Details and Copy-for-AI sentence for the section, by block. */
export function detailLines(r: ActiveFlowResponse): { alerts: string[]; whales: string[]; structures: string[]; dark: string[] } {
  const alerts = [
    r.whales.gate ? `Whale gate: ${r.whales.gate}` : null,
    "How to read it: it shows where unusually large short-dated trading was and where it sat against the quote. Check the open interest the next day: a rise says new positions, no rise says the volume closed or turned over. It is not a signal.",
    "Each row is one whale alert: when it fired, the contract, the print side the scanner read (at ask n%: the share of attributed contracts printed at the ask, under 55% is not the ask side; (last): the last print only), the open interest after it, and the day premium at the fire (an estimate at observed prices).",
    r.whales.detail ? `Read detail: ${r.whales.detail}` : null,
    "Expired: alerts whose contract expired before today are not in the list; they sit in the Expired group with the date.",
    "OI pend: the next session's open interest is not posted yet. OI +n: contracts the next session's posted open interest shows opened (at most the day volume). OI no rise: open interest did not rise, so the volume did not show as new positions. OI not read: no posted figure was read when it was due.",
    r.whales.scanner ? `Whale scanner now: ${r.whales.scanner}.` : null,
  ];
  const whales = [
    WHALE_KEY,
    "How to read it: the share left says how much of that day's opening is still held; a falling share says the positions are being closed. Longer-dated orders are in Big orders, and followed for months in Long-dated positions on Signals.",
    "Still open: whale contracts flagged in the window that have not expired, open ones first. A contract expiring today or tomorrow says so, with the date. Expired ones leave this list and sit in the Expired group under it.",
    "Rolled: open interest fell on this contract and rose on another of the same type the next day, each by at least half the size (the structures reader's roll). Closed: open interest fell and no such pair was read.",
    `%LEFT: the contracts still open above the whale-day start (posted open interest now less the posted figure on the whale's day), as a share of what opened (the next session's rise, at most the day volume). Open interest counts every holder of the contract, not only this one. Only figures Schwab has posted for the session are used, never one carried over from an earlier session.`,
    "ENTRY: the whale's average fill, the day premium over its contracts. MARK: the mid of Schwab's latest quote; ~ when there is no two-sided quote and the last trade is shown instead.",
    `P&L: shown only while the position is open and its side is proven, the prints on the ask or bid side and open interest rising by at least ${Math.round(OPENING_SHARE_MIN * 100)}% of the day volume. The ask side gains as the option's price rises, the bid side as it falls. Otherwise —.`,
    "Grey: open interest is back to or under the whale-day start: closed. Its P&L is —, because the exit price is not known.",
    ...r.whales.rows.map((x) => `${strikeLabel(x.type, x.strike)} ${fullDate(x.expiry)}: %LEFT ${leftFull(x.oi)}; print side ${sideFull(x.side, x.sidePct, x.sideN)}.`),
    ...r.whales.rows.filter((x) => !x.proven).map((x) => `${strikeLabel(x.type, x.strike)} ${fullDate(x.expiry)}: P&L — (${x.why ?? "side not proven"}).`),
    ...r.whales.rows.filter((x) => x.oi.startFromScan).map((x) => `${strikeLabel(x.type, x.strike)} ${fullDate(x.expiry)}: the start figure is the chain's open interest at the flag (no posted read of that day kept).`),
  ];
  const structures = structureDetailLines(r.structures);
  const d = r.darkPool;
  const dark = [
    DARK_HOW,
    ...DARK_SOURCES,
    d.reason ? `State: ${d.reason}.` : null,
    d.detail ? `Read detail: ${d.detail}` : null,
    darkBasisLine(d) ? `Measured: ${darkBasisLine(d)}. Each level is worked out from that volume and Schwab's daily bars, not from trade prices.` : null,
    d.through ? `Newest FINRA daily file read: ${fullDate(d.through)}${d.expected && d.expected !== d.through ? `; ${fullDate(d.expected)} should be posted by now` : ""}. ${d.daysUsed} trade days used.` : null,
    d.lastShare != null ? `Last day${d.lastDay ? ` (${fullDate(d.lastDay)})` : ""}: off-exchange ${Math.round(d.lastShare * 100)}% of consolidated volume (${(d.lastOffEx ?? 0).toLocaleString("en-US")} of ${(d.lastVolume ?? 0).toLocaleString("en-US")} shares).` : null,
    "Symbols: class shares are matched with the separator written as a dot (BRK.B, BRK/B and BRK-B are one symbol), since FINRA's file layout gives no rule for it.",
    d.daily?.length ? spikesLine(d.daily) : null,
    ...(d.daily ?? []).filter((x) => x.spike).map((x) => `Spike: ${fullDate(x.day)}, ${compactNum(x.offExVolume)} shares off exchange, ${(x.multiple as number).toFixed(1)} times the median of the other days; typical price that day ${price2(x.price)}.`),
    d.daily?.length ? `Spike rule: a day whose off-exchange volume is at least ${SPIKE_MULTIPLE} times the median of the other days held (at least ${SPIKE_MIN_DAYS} others).` : null,
    d.state !== "not_applicable" ? DARK_YEAR_WHY : null,
    ...d.levels.map((l, i) => `Level ${i + 1}: ${price2(l.price)}, ${compactUsd(l.dollars)} (${compactNum(l.shares)} shares) on ${l.days.length} day${l.days.length === 1 ? "" : "s"}: ${l.days.map(fullDate).join("; ")}.${levelDistance(l.price, d.lastClose) ? ` ${levelDistance(l.price, d.lastClose)!.text}, ${fullDate(d.lastClose!.day)}${levelDistance(l.price, d.lastClose)!.far ? ": old, the price has left those days" : ""}.` : ""}`),
    d.weekly.state === "ok" ? `FINRA weekly (week of ${d.weekly.weekOf ? fullDate(d.weekly.weekOf) : "n/a"}, ${d.weekly.tier ?? "tier n/a"}): ${compactNum(d.weekly.atsShares)} shares in alternative trading systems, ${compactNum(d.weekly.otcShares)} in other off-exchange trading; ATS ${d.weekly.atsShare != null ? Math.round(d.weekly.atsShare * 100) : "n/a"}% of the ${compactNum((d.weekly.atsShares ?? 0) + (d.weekly.otcShares ?? 0))} together.` : `FINRA weekly: ${d.weekly.reason ?? d.weekly.state}.`,
  ];
  const clean = (a: Array<string | null>) => a.filter((x): x is string => !!x && x.trim().length > 0);
  return { alerts: clean(alerts), whales: clean(whales), structures: clean(structures), dark: clean(dark) };
}

/** One line per row for Copy for AI. */
export const alertLine = (a: AlertRow, nowMs: number) =>
  `${whenText(a.detectedAt)} (${ageText(a.detectedAt, nowMs)}): ${strikeLabel(a.type, a.strike)} expiring ${fullDate(a.expiry)}, ${sideFull(a.side, a.sidePct, a.sideN)}, ${oiCell(a.oi)}, ${compactUsd(a.premium)}`;
export const whaleLine = (w: WhaleRow) =>
  `${fullDate(w.day)}: ${strikeLabel(w.type, w.strike)} expiring ${fullDate(w.expiry)}${w.expiryNote ? ` (${w.expiryNote})` : ""}, premium ${compactUsd(w.premium)}, entry ${price2(w.entry)}, mark ${markCell(w.mark)}${w.mark.stale ? " (stale)" : ""}, left ${leftFull(w.oi)}, P&L ${pnlCell(w)}${w.why ? ` (${w.why})` : ""}${closedText(w) ? `, ${closedText(w)}${w.rolledTo ? " (open interest fell here and rose there the next day; inferred)" : ""}` : ""}, ${sideFull(w.side, w.sidePct, w.sideN)}`;
