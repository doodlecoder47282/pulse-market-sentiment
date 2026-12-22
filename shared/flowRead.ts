// shared/flowRead.ts
//
// "Flow you can read" (owner, 2026-12-13: "some things need to be highlighted like contracts ... we need to be able to
// read flow perfect spreads and all"). One contract chip, one pair of side words and colours, one banned-word check,
// used by every flow row: Options flow, Unusual activity, Whale flow, Active Flow, the 0DTE tracker and map, the
// Contract chart and the chart overlay label. Pure, so the tests and the scan read the same copy the screen draws.
//
// Colours (client/src/styles/flow.css): calls blue (--bc-call) and puts amber (--bc-put), as everywhere; where a trade
// sat against the quote has its own pair that is neither: teal at the ask (--bc-ask), violet at the bid (--bc-bid),
// grey between or with no quote (--bc-between). Severity is drawn as weight and an icon, never as a call/put colour.
import { fullDate } from "./fullDate";
import { etDate, sessionCloseMs } from "./exchangeCalendar";
import { etTime } from "./etTime";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// ── House words ──────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The house rule for the flow screens and their Copy for AI: buy, sell, take, will, target and bias are never written,
 * in any form (bought, sold, took, targeted, biased ...). "sale" and "sales" are caught too (shared/activeFlow.ts).
 */
export const FLOW_BANNED = /\b(buy\w*|bought|sell\w*|sold|sale|sales|take|takes|taken|taking|took|will|target\w*|bias\w*)\b/i;
export const hasFlowBanned = (s: string | null | undefined): boolean => FLOW_BANNED.test(String(s ?? ""));
/** Every banned word in a text, for a test's message. */
export function flowBannedIn(s: string | null | undefined): string[] {
  const out: string[] = [];
  const re = new RegExp(FLOW_BANNED.source, "gi");
  let m: RegExpExecArray | null;
  const t = String(s ?? "");
  while ((m = re.exec(t))) out.push(m[0]);
  return out;
}

// ── Strikes and dates ────────────────────────────────────────────────────────────────────────────────────────

/** 740 -> "740", 552.5 -> "552.5", 101.25 -> "101.25": never rounded to a whole number (552.5 was drawn as 553). */
export function strikeText(strike: number): string {
  if (!Number.isFinite(strike)) return "n/a";
  if (Number.isInteger(strike)) return String(strike);
  const one = Math.round(strike * 10) / 10;
  return Math.abs(one - strike) < 1e-9 ? one.toFixed(1) : (Math.round(strike * 100) / 100).toFixed(2);
}

/** "2026-12-14" -> "Dec 14". */
export function monthDay(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m && MONTHS[Number(m[2]) - 1] ? `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}` : iso;
}

/** Calendar days from `today` to `expiry` (both ET dates), or null when either is not a date. */
export function daysTo(expiry: string, today: string): number | null {
  const a = Date.parse(`${String(expiry).slice(0, 10)}T12:00:00Z`), b = Date.parse(`${String(today).slice(0, 10)}T12:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((a - b) / 86_400_000);
}

// ── The contract chip ────────────────────────────────────────────────────────────────────────────────────────

/** A strike within this share of the price is "at the price". */
export const AT_PRICE_PCT = 0.005;

export interface ChipInput {
  type: "C" | "P";
  strike: number;
  /** ISO date (a longer string is cut to its date). */
  expiry: string;
  /** Today's ET date. */
  today: string;
  /** The underlying's price; the at-price mark is not drawn without one. */
  spot?: number | null;
  /** The contract is followed in Tracked signals. */
  watching?: boolean;
  /** Now, epoch ms: from the close on expiry day the contract reads "expired", not "0DTE". */
  nowMs?: number;
}

export interface ContractChip {
  /** "740C" */
  strike: string;
  /** "Dec 14, 2026" */
  date: string;
  /** "Dec 14" (phones: the card's sub-line carries the year). */
  dateShort: string;
  year: string;
  /** "0DTE", "5DTE", "expired" */
  dte: string;
  daysOut: number | null;
  /** Expires today. */
  today: boolean;
  /** Strike within AT_PRICE_PCT of the price. */
  atPrice: boolean;
  watching: boolean;
  /** "740C · Dec 14, 2026 · 0DTE" */
  text: string;
  /** "740C · Dec 14 · 0DTE" */
  textShort: string;
  /** Read aloud: "740 call, expires Dec 14, 2026, 0DTE, at the price, expires today, watching". */
  aria: string;
}

export function contractChip(x: ChipInput): ContractChip {
  const iso = String(x.expiry ?? "").slice(0, 10);
  const days = daysTo(iso, x.today);
  // Expiry day after the close has expired: "expired", not "0DTE" (R-C7).
  const close = days === 0 && x.nowMs != null ? sessionCloseMs(iso) : null;
  const ended = close != null && (x.nowMs as number) >= close;
  const dte = days == null ? "n/a" : days < 0 || ended ? "expired" : `${days}DTE`;
  const strike = `${strikeText(x.strike)}${x.type}`;
  const date = fullDate(iso);
  const dateShort = monthDay(iso);
  const spot = x.spot != null && Number.isFinite(x.spot) && x.spot > 0 ? x.spot : null;
  const atPrice = spot != null && Math.abs(x.strike - spot) <= AT_PRICE_PCT * spot;
  const today = days === 0 && !ended;
  const watching = !!x.watching;
  const flags = [atPrice ? "at the price" : null, today ? "expires today" : null, watching ? "watching" : null].filter(Boolean);
  return {
    strike, date, dateShort, year: iso.slice(0, 4), dte, daysOut: days, today, atPrice, watching,
    text: `${strike} · ${date} · ${dte}`,
    textShort: `${strike} · ${dateShort} · ${dte}`,
    aria: `${strikeText(x.strike)} ${x.type === "C" ? "call" : "put"}, expires ${date}, ${dte}${flags.length ? `, ${flags.join(", ")}` : ""}`,
  };
}

/** The id Tracked signals files an unusual-flow contract under (server signalTracker.makeId). */
export const trackId = (source: string, symbol: string, type: "C" | "P", strike: number, expiry: string) =>
  `${source}:${symbol.toUpperCase()}:${type}:${strike}:${expiry}`;

/** Every contract followed in Tracked signals, as "SYM|C|740|2026-12-14", whatever card started the follow. */
export function watchedKeys(tracked: unknown): Set<string> {
  const out = new Set<string>();
  const groups = (tracked as { groups?: Array<{ items?: Array<Record<string, unknown>> }> } | null)?.groups ?? [];
  for (const g of groups) for (const i of g.items ?? []) {
    if (!i || i.status !== "OPEN") continue;
    const parts = String(i.id ?? "").split(":");
    // source:SYMBOL:TYPE:STRIKE:EXPIRY
    if (parts.length >= 5 && (parts[2] === "C" || parts[2] === "P")) out.add(watchKey(parts[1], parts[2] as "C" | "P", Number(parts[3]), parts[4]));
  }
  return out;
}
export const watchKey = (symbol: string, type: "C" | "P", strike: number, expiry: string) =>
  `${String(symbol).replace(/^[$^]/, "").toUpperCase()}|${type}|${Number(strike)}|${String(expiry).slice(0, 10)}`;

// ── Where a trade sat against the quote ──────────────────────────────────────────────────────────────────────

/** One set of words for the side of a trade: at ask, at bid, between, no quote (shared/printSide.ts). */
export type SideWord = "ask" | "bid" | "between" | "noquote";
export const SIDE_LABEL: Record<SideWord, string> = { ask: "at ask", bid: "at bid", between: "between", noquote: "no quote" };

/** The scanner's quote tag (shared/flowTag.ts) as a side. `known` false: the quote could not place the trade. */
export function sideOfTag(tag: string | null | undefined, known: boolean = true): SideWord {
  const t = String(tag ?? "").toUpperCase();
  if (t === "AT_ASK" || t === "ABOVE_ASK") return "ask";
  if (t === "AT_BID" || t === "BELOW_BID") return "bid";
  if (t === "MID" && known) return "between";
  return "noquote";
}

/** "call at ask", "put at bid", "call between", "put, no quote": the row's label in place of a lean word. */
export function sideTypeLabel(type: "C" | "P", side: SideWord): string {
  const t = type === "C" ? "call" : "put";
  return side === "noquote" ? `${t}, no quote` : `${t} ${SIDE_LABEL[side]}`;
}

/**
 * The Options flow tiles from the rows themselves, so a tile can never disagree with the rows under it (review of PR
 * #384: "$0 / $0" beside rows tagged at the ask): dollars at the ask, at the bid, and the net of sides (calls at the ask
 * and puts at the bid, less calls at the bid and puts at the ask). Rows between or with no quote count in neither.
 */
export function sidesSummary(rows: ReadonlyArray<{ type: "C" | "P"; tag?: string | null; notional: number; sideKnown?: boolean }>): { atAsk: number; atBid: number; net: number; n: number } {
  let atAsk = 0, atBid = 0, net = 0;
  for (const r of rows) {
    const v = Number.isFinite(r.notional) ? r.notional : 0;
    const side = sideOfTag(r.tag, r.sideKnown !== false);
    if (side === "ask") { atAsk += v; net += r.type === "C" ? v : -v; }
    else if (side === "bid") { atBid += v; net += r.type === "P" ? v : -v; }
  }
  return { atAsk, atBid, net, n: rows.length };
}

// ── Size emphasis ────────────────────────────────────────────────────────────────────────────────────────────

/** The keys of the `n` largest items by `value` (ties keep the first). */
export function largestKeys<T>(items: readonly T[], key: (t: T) => string, value: (t: T) => number, n = 3): Set<string> {
  return new Set(items.slice().filter((t) => Number.isFinite(value(t)) && value(t) > 0).sort((a, b) => value(b) - value(a)).slice(0, n).map(key));
}

/** How many times each key appears: a contract seen in more than one alert or step today. */
export function repeatCounts<T>(items: readonly T[], key: (t: T) => string): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of items) m.set(key(t), (m.get(key(t)) ?? 0) + 1);
  return m;
}

/** "×3 today" for a contract hit 3 times; null for 1. */
export const repeatTag = (n: number | undefined) => (n != null && n > 1 ? `×${n} today` : null);

/** A "hit": a five-minute step in which one contract added at least this many contracts (shared/contractBuild.ts BURST_MIN_VOLUME). */
export const HIT_MIN_STEP = 1000;
/** How many of a contract's steps today were hits ("×3 today" when three). */
export const heavySteps = (steps: ReadonlyArray<{ volume: number }> | null | undefined) => (steps ?? []).filter((s) => s.volume >= HIT_MIN_STEP).length;

/** A bar's width as a share of the largest, 0..100. */
export const barPct = (v: number, max: number) => (max > 0 && Number.isFinite(v) ? Math.max(0, Math.min(100, (Math.abs(v) / max) * 100)) : 0);

// ── Times ────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The last trade's time, Eastern: "3:41 PM" on the read's own day, "Dec 12, 3:59 PM" on an earlier one, "n/a" when the
 * chain carried none. Schwab's chain gives each contract's last trade time (tradeTimeInLong): one trade, not a tape.
 */
export function lastTradeText(tradeMs: number | null | undefined, readMs: number): string {
  if (tradeMs == null || !Number.isFinite(tradeMs) || tradeMs <= 0) return "n/a";
  const t = etTime(tradeMs);
  return etDate(tradeMs) === etDate(readMs) ? t : `${monthDay(etDate(tradeMs))}, ${t}`;
}

/** The chart overlay's whale label: "$2.6M 710P Dec 14". */
export function whaleLabel(premiumText: string, type: "C" | "P", strike: number, expiry: string): string {
  return `${premiumText} ${strikeText(strike)}${type} ${monthDay(expiry)}`;
}
