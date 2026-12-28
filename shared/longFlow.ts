// shared/longFlow.ts
//
// Long-dated positions, followed from day to day (owner review, Dec 20, 2026, R-S6, R-C8, R-W5: "if someone puts on
// $300M a year out, does the terminal catch it and follow it for months"). Big orders (shared/bigOrders.ts) finds unusual
// contracts on every expiry and forgets them after ten days; this keeps the notable long-dated ones until they expire.
// Pure: the server (server/longFlow.ts), the sample edition and the tests run the same code.
//
// Input: the chains the terminal already reads (the chain observer, server/contractVolume.ts). No request of its own.
//
// What the data can say, and cannot:
//   - A chain carries each contract's running day volume, its last trade, its quote and its open interest. It does not
//     say who traded, whether one party or many, whether legs traded together, or whether a trade was a sweep.
//   - Open interest is posted once a day, in the morning, and counts every holder. The rise the morning after a busy day
//     is the net number of contracts opened; a later fall says contracts were closed, never whose.
// So every state here is inferred, and "not known" is a state of its own with its reason.
//
// House words: no buy, sell, take, will, target or bias in any form (shared/flowRead.ts FLOW_BANNED).

import { expiryPassed, nextTradingDay } from "./exchangeCalendar";
import { fullDate } from "./fullDate";
import { daysTo, strikeText } from "./flowRead";
import { FOLLOW_SHARE } from "./oiFollowThrough";
import { INDEX_PRODUCTS, bare, bucketOf, premiumText, type DteBucket } from "./bigOrders";
import { printSide, type PrintSide } from "./printSide";
import { sizesMatch, TIME_TOL_MS } from "./structures";
import { etTime } from "./etTime";

// ── Rules (named, set by hand, not fitted to data) ─────────────────────────────────────────────────────────────

/** Calendar days to expiry a position needs to be followed. */
export const LONG_MIN_DTE = 60;
/** Dollars traded in the contract that day (contracts x last price x 100): single names, and index products. */
export const LONG_PREMIUM_SINGLE = 1_000_000;
export const LONG_PREMIUM_INDEX = 5_000_000;
export const LONG_MIN_CONTRACTS = 100;
export const longFloorFor = (symbol: string) => (INDEX_PRODUCTS.has(bare(symbol)) ? LONG_PREMIUM_INDEX : LONG_PREMIUM_SINGLE);
/** Of the contracts opened: this share or more left is still open; this share or less is closed; between is smaller. */
export const OPEN_SHARE = 0.75;
export const CLOSED_SHARE = 0.25;
/** An open-interest figure older than this many sessions no longer says where the position stands. */
export const STALE_SESSIONS = 3;
/** Positions followed at once; past it the smallest is dropped, and the count is said. */
export const MAX_FOLLOWED = 600;
/** A price move of a whole multiple, within this share, is checked as a possible split. */
export const SPLIT_TOL = 0.15;
export const SPLIT_OI_TOL = 0.35;
export const SPLIT_MAX = 50;

const n0 = (n: number) => Math.round(n).toLocaleString("en-US");
export const LONG_RULES: Array<{ name: string; text: string }> = [
  { name: "Listed", text: `a contract ${LONG_MIN_DTE} days or more from expiry with $${LONG_PREMIUM_SINGLE / 1e6}M or more traded in one day ($${LONG_PREMIUM_INDEX / 1e6}M on an index product) and at least ${LONG_MIN_CONTRACTS} contracts; dollars are the day's contracts x the last price x 100, an estimate` },
  { name: "Inferred spread", text: `two or three such legs whose last trades are at most ${TIME_TOL_MS / 1000} seconds apart in one chain read, with sizes within a tenth of each other (a butterfly: one, two, one), together worth at least that much; the chain never says they were one order` },
  { name: "Opened", text: `the rise in open interest from the morning of the busy day to the next posted morning, at most that day's volume; under ${Math.round(FOLLOW_SHARE * 100)}% of the volume the trading is said not to have opened a position` },
  { name: "Still open, smaller, closed", text: `the opened contracts still in open interest: ${Math.round(OPEN_SHARE * 100)}% or more is still open, ${Math.round(CLOSED_SHARE * 100)}% or less is closed, between is smaller` },
  { name: "Not known", text: `no posted open interest on the day it was seen or since, none for more than ${STALE_SESSIONS} sessions, or a price jump that may be a split and is not settled` },
];
export const LONG_LIMITS: string[] = [
  "Schwab's chains hold each contract's day totals. They cannot show who traded, one party or many, a sweep, or legs traded together.",
  "Open interest is posted once a day, in the morning, and counts every holder: it says contracts were opened or closed, not by whom. Every state here is inferred from it.",
  "Price is the middle of the contract's quote then and now. It is not a result: which side anyone is on is not known.",
  "A contract is only seen when a chain the terminal read held it: strikes far outside the read's band, and volume after the last read of a day, are missed.",
];

// ── Input ──────────────────────────────────────────────────────────────────────────────────────────────────────

export interface LongRow {
  occ: string; type: "C" | "P"; strike: number; expiry: string;
  /** Running day volume. */
  volume: number | null;
  /** Schwab's own open interest at this read; null when missing or carried over. */
  oi: number | null;
  bid: number | null; ask: number | null; last: number | null;
  tradeMs: number | null;
}
export interface LongRead {
  symbol: string; day: string; readMs: number; spot: number | null;
  /** The chain was judged to carry today's posted open interest (server/oiHold.ts). */
  oiPosted: boolean;
  rows: readonly LongRow[];
}

// ── State ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** One session's reading of one leg, in the units of the day it was first seen (a later split is undone). */
export interface LongDay { day: string; oi: number | null; mid: number | null; spot: number | null; volume: number | null; readMs: number }
/** A day the leg met the size rule: the first is the day it was seen. */
export interface LongEvent { day: string; volume: number; price: number; premium: number }
export interface LongLeg {
  occ: string; type: "C" | "P"; strike: number; expiry: string;
  /** The strike on the day it was seen (before any split). */
  strikeSeen: number;
  side: PrintSide; ratio: 1 | 2;
  events: LongEvent[]; days: LongDay[];
  /** The last session a chain held this expiry but not this strike. */
  missedDay: string | null;
}
export type LongKind = "single" | "vertical" | "calendar" | "diagonal" | "straddle" | "strangle" | "risk_reversal" | "butterfly";
export type LongDone = "closed" | "not_opened" | "expired" | "dropped";
export interface LongItem {
  id: string; symbol: string; kind: LongKind;
  seenDay: string; seenMs: number; spotSeen: number | null;
  /** Gross dollars traded on the day it was seen (every leg). */
  premium: number;
  legs: LongLeg[];
  splits: Array<{ day: string; n: number }>;
  /** A price jump that may be a split, not settled: readings stop until it is. */
  splitCheck: { day: string; n: number; reverse: boolean } | null;
  /** The last underlying price read, in today's units. */
  lastSpot: number | null;
  done: LongDone | null;
  /** The last session a chain of this ticker was read (whatever it held). */
  lastReadDay: string;
}

export interface LongBook {
  items: Map<string, LongItem>;
  /** Today's previous volume per long-dated contract, and the expiries read today: what one read added. */
  vol: Map<string, number>; expiries: Set<string>; volDay: string;
  dropped: number;
}
export const newLongBook = (): LongBook => ({ items: new Map(), vol: new Map(), expiries: new Set(), volDay: "", dropped: 0 });

const midOf = (r: Pick<LongRow, "bid" | "ask" | "last">): number | null =>
  r.bid != null && r.ask != null && r.bid >= 0 && r.ask > 0 && r.ask >= r.bid ? (r.bid + r.ask) / 2 : r.last != null && r.last > 0 ? r.last : null;
const factorOf = (it: LongItem) => it.splits.reduce((f, s) => f * s.n, 1);
const strikeKey = (type: string, expiry: string, strike: number) => `${type}|${expiry}|${Math.round(strike * 100)}`;
const lastOi = (l: LongLeg): number | null => { for (let i = l.days.length - 1; i >= 0; i--) if (l.days[i].oi != null) return l.days[i].oi; return null; };

/** The whole multiple a price fell or rose by between two reads, when it is near one; null for an ordinary move. */
export function splitGuess(before: number | null, now: number | null): { n: number; reverse: boolean } | null {
  if (before == null || now == null || !(before > 0) || !(now > 0)) return null;
  const reverse = now > before, r = reverse ? now / before : before / now, n = Math.round(r);
  if (n < 2 || n > SPLIT_MAX || Math.abs(r / n - 1) > SPLIT_TOL) return null;
  return { n, reverse };
}

/**
 * Whether a possible split happened, from the contracts themselves: after an n-for-1 split a contract's open interest is
 * n times what it was, on a strike n times lower. Each followed leg votes; no clear answer is "unsettled". The old
 * symbol can name a different contract after a split (the 100 strike was the 200 before a 2-for-1), so the price jump is
 * settled before anything is recorded.
 */
function settleSplit(items: readonly LongItem[], g: { n: number; reverse: boolean }, byOcc: ReadonlyMap<string, LongRow>, byStrike: ReadonlyMap<string, LongRow>, posted: boolean, day: string): "split" | "move" | "unsettled" {
  if (!posted) return "unsettled";
  let split = 0, move = 0;
  for (const it of items) for (const l of it.legs) {
    const was = lastOi(l);
    if (was == null || !(was > 0)) continue;
    const before = was * factorOf(it); // open interest in the units before this jump
    const same = byOcc.get(l.occ)?.oi ?? null;
    const offSame = same != null && same > 0 ? Math.abs(same / before - 1) : Infinity;
    const mapped = g.reverse ? null : byStrike.get(strikeKey(l.type, l.expiry, l.strike / g.n))?.oi ?? null;
    const offMap = mapped != null && mapped > 0 ? Math.abs(mapped / (before * g.n) - 1) : Infinity;
    const waited = it.splitCheck != null && sessionsAfter(it.splitCheck.day, day) >= STALE_SESSIONS;
    if (offMap <= SPLIT_OI_TOL && offMap < offSame) split++;
    else if (offSame <= SPLIT_OI_TOL) move++;
    // The lower strike is not even listed while the old one is, or the days have passed with no match: a plain fall.
    else if (!g.reverse && same != null && (!byStrike.has(strikeKey(l.type, l.expiry, l.strike / g.n)) || waited)) move++;
  }
  return split > move ? "split" : move > split ? "move" : "unsettled";
}

/**
 * One chain read against the book: record today's figures of every followed position on the ticker, add the new ones.
 * Returns the positions that changed (the server stores them). Reads come in time order.
 */
export function observeLong(book: LongBook, x: LongRead): LongItem[] {
  const sym = bare(x.symbol), changed = new Set<LongItem>();
  if (book.volDay !== x.day) { book.vol.clear(); book.expiries.clear(); book.volDay = x.day; }
  const active = Array.from(book.items.values()).filter((it) => it.symbol === sym && it.done == null);
  const byOcc = new Map<string, LongRow>(), byStrike = new Map<string, LongRow>(), expiries = new Set<string>();
  const want = new Set(active.flatMap((it) => it.legs.map((l) => l.occ)));
  const guess = active.length ? splitGuess(active.find((it) => it.lastSpot != null)?.lastSpot ?? null, x.spot) : null;
  const long: LongRow[] = [];
  const dteOf = new Map<string, number>();
  for (const r of x.rows) {
    if (!r.occ) continue;
    let dte = dteOf.get(r.expiry);
    if (dte == null) { dte = daysTo(r.expiry, x.day) ?? -1; dteOf.set(r.expiry, dte); }
    expiries.add(r.expiry);
    if (want.has(r.occ)) byOcc.set(r.occ, r);
    if (guess && dte >= 0) byStrike.set(strikeKey(r.type, r.expiry, r.strike), r);
    if (dte >= 0 && r.volume != null && r.volume >= LONG_MIN_CONTRACTS) long.push(r);
  }

  // 1. A price jump of a whole multiple: settle it before recording anything.
  let hold = false;
  if (guess) {
    const v = settleSplit(active, guess, byOcc, byStrike, x.oiPosted, x.day);
    if (v === "split") {
      for (const it of active) {
        it.splits.push({ day: x.day, n: guess.n }); it.splitCheck = null; it.lastSpot = x.spot;
        for (const l of it.legs) {
          l.strike = Math.round((l.strike / guess.n) * 100) / 100;
          const row = byStrike.get(strikeKey(l.type, l.expiry, l.strike));
          if (row) { l.occ = row.occ; byOcc.set(row.occ, row); } else l.occ = `${l.occ}/${guess.n}`; // the new symbol is not in this read
        }
        changed.add(it);
      }
    } else if (v === "unsettled") {
      hold = true;
      for (const it of active) if (!it.splitCheck) { it.splitCheck = { day: x.day, ...guess }; changed.add(it); }
    }
  }
  // 2. Today's figures of the followed positions.
  if (!hold) for (const it of active) {
    const f = factorOf(it);
    it.splitCheck = null;
    if (x.spot != null) it.lastSpot = x.spot;
    if (it.lastReadDay !== x.day) { it.lastReadDay = x.day; changed.add(it); }
    for (const l of it.legs) {
      if (expiryPassed(l.expiry, x.readMs)) continue;
      let r = byOcc.get(l.occ);
      if (!r && l.occ.includes("/")) { r = x.rows.find((q) => q.type === l.type && q.expiry === l.expiry && Math.abs(q.strike - l.strike) < 0.006); if (r) l.occ = r.occ; }
      if (!r) { if (expiries.has(l.expiry) && l.missedDay !== x.day && l.days[l.days.length - 1]?.day !== x.day) { l.missedDay = x.day; changed.add(it); } continue; }
      l.missedDay = null;
      const mid = midOf(r);
      const cur = l.days[l.days.length - 1];
      const oi = x.oiPosted && r.oi != null && r.oi >= 0 ? r.oi / f : cur?.day === x.day ? cur.oi : null;
      const next: LongDay = { day: x.day, oi, mid: mid != null ? mid * f : cur?.day === x.day ? cur.mid : null, spot: x.spot != null ? x.spot * f : null, volume: r.volume != null ? r.volume / f : null, readMs: x.readMs };
      if (cur?.day === x.day) l.days[l.days.length - 1] = next; else l.days.push(next);
      changed.add(it);
      // A day it met the size rule again counts as more of the same position (its rise is added to what was opened).
      if (it.kind === "single" && r.volume != null) {
        const price = r.last != null && r.last > 0 ? r.last : mid, ev = l.events[l.events.length - 1];
        const prem = price != null ? r.volume * price * 100 : 0;
        if (price != null && ev.day === x.day && r.volume / f > ev.volume) {
          ev.volume = r.volume / f; ev.price = price * f; ev.premium = prem;
          if (l.events.length === 1) it.premium = prem;
        } else if (price != null && ev.day !== x.day && r.volume >= LONG_MIN_CONTRACTS && prem >= longFloorFor(sym)) {
          l.events.push({ day: x.day, volume: r.volume / f, price: price * f, premium: prem });
        }
      }
    }
  }
  if (hold) return Array.from(changed);

  // 3. New positions: inferred spreads first, then single contracts.
  const floor = longFloorFor(sym);
  const make = (kind: LongKind, legs: Array<{ r: LongRow; size: number; ratio: 1 | 2; side: PrintSide }>, premium: number, known = true): void => {
    const it: LongItem = {
      id: `${x.day}|${legs.map((l) => l.r.occ).join("+")}`, symbol: sym, kind, seenDay: x.day, seenMs: x.readMs, spotSeen: x.spot, premium,
      splits: [], splitCheck: null, lastSpot: x.spot, done: null, lastReadDay: x.day,
      legs: legs.map(({ r, size, ratio, side }) => {
        const price = r.last != null && r.last > 0 ? r.last : midOf(r)!;
        return { occ: r.occ, type: r.type, strike: r.strike, strikeSeen: r.strike, expiry: r.expiry, side, ratio, missedDay: null,
          events: [{ day: x.day, volume: size, price, premium: size * price * 100 }],
          days: [{ day: x.day, oi: x.oiPosted && r.oi != null && r.oi >= 0 ? r.oi : null, mid: midOf(r), spot: x.spot, volume: r.volume, readMs: x.readMs }] };
      }),
    };
    const had = book.items.get(it.id);
    const same = had ?? (kind === "single" ? undefined : active.find((q) => q.kind === kind && q.legs.every((l, i) => l.occ === legs[i].r.occ)));
    if (same) { // the same legs again: more of the same position
      if (kind === "single" || same.done) return;
      const f = factorOf(same);
      same.legs.forEach((l, i) => {
        const e = l.events[l.events.length - 1], size = legs[i].size / f, price = it.legs[i].events[0].price * f;
        if (e.day !== x.day) l.events.push({ day: x.day, volume: size, price, premium: size * price * 100 });
        // After a restart the first read carries the whole day's volume: never counted on top of what was kept.
        else if (known) { e.volume += size; e.premium += size * price * 100; } else e.volume = Math.max(e.volume, size);
      });
      if (known && same.seenDay === x.day) same.premium += premium;
      changed.add(same); return;
    }
    book.items.set(it.id, it); changed.add(it);
  };
  const added = long.map((r) => {
    const was = book.vol.get(r.occ), known = was != null || book.expiries.has(`${sym}|${r.expiry}`);
    return { r, add: r.volume! - (known ? was ?? 0 : 0), known };
  });
  for (const s of pairLong(added.filter((a) => a.add >= LONG_MIN_CONTRACTS), x.day, floor)) make(s.kind, s.legs, s.premium, s.known);
  const singles = new Set(Array.from(book.items.values()).filter((it) => it.symbol === sym && it.kind === "single" && (it.done == null || it.seenDay === x.day)).flatMap((it) => it.legs.map((l) => l.occ)));
  for (const r of long) {
    if (singles.has(r.occ) || dteOf.get(r.expiry)! < LONG_MIN_DTE) continue;
    const price = r.last != null && r.last > 0 ? r.last : midOf(r);
    if (price == null) continue;
    const premium = r.volume! * price * 100;
    if (premium >= floor) make("single", [{ r, size: r.volume!, ratio: 1, side: printSide(r) }], premium);
  }
  for (const r of long) book.vol.set(r.occ, r.volume!);
  for (const e of expiries) book.expiries.add(`${sym}|${e}`);
  // 4. The limit: the smallest go, said on the card.
  const open = Array.from(book.items.values()).filter((it) => it.done == null);
  if (open.length > MAX_FOLLOWED) for (const it of open.sort((a, b) => a.premium - b.premium).slice(0, open.length - MAX_FOLLOWED)) { it.done = "dropped"; book.dropped++; changed.add(it); }
  return Array.from(changed);
}

interface Added { r: LongRow; add: number; known: boolean }
type Pair = { kind: LongKind; legs: Array<{ r: LongRow; size: number; ratio: 1 | 2; side: PrintSide }>; premium: number; known: boolean };
/** Inferred spreads in one read: legs that last traded within two seconds of each other, sizes matching, sides clear. */
export function pairLong(rows: readonly Added[], day: string, floor: number): Pair[] {
  const c = rows.map((a) => ({ ...a, side: printSide(a.r), price: a.r.last ?? 0 }))
    .filter((a) => a.r.tradeMs != null && a.price > 0 && (a.side === "ask" || a.side === "bid"))
    .sort((p, q) => q.add * q.price - p.add * p.price).slice(0, 60);
  const dte = (e: string) => daysTo(e, day) ?? -1;
  const money = (l: Array<{ add: number; price: number }>) => l.reduce((s, a) => s + a.add * a.price * 100, 0);
  const cands: Array<Pair & { gap: number }> = [];
  const push = (kind: LongKind, l: Array<(typeof c)[number]>, ratios: Array<1 | 2>) => {
    const t = l.map((a) => a.r.tradeMs!), gap = Math.max(...t) - Math.min(...t), premium = money(l);
    if (gap > TIME_TOL_MS || premium < floor || Math.max(...l.map((a) => dte(a.r.expiry))) < LONG_MIN_DTE) return;
    cands.push({ kind, gap, premium, known: l.every((a) => a.known), legs: l.map((a, i) => ({ r: a.r, size: a.add, ratio: ratios[i], side: a.side })) });
  };
  for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) {
    const [a, b] = c[i].r.strike <= c[j].r.strike ? [c[i], c[j]] : [c[j], c[i]];
    if (Math.abs(a.r.tradeMs! - b.r.tradeMs!) > TIME_TOL_MS) continue;
    const opposite = a.side !== b.side;
    // A butterfly: these two are the wings (same side, matching sizes), the body half way between at twice the size.
    if (a.r.type === b.r.type && a.r.expiry === b.r.expiry && !opposite && sizesMatch(a.add, b.add)) {
      const m = c.find((q) => q.r.type === a.r.type && q.r.expiry === a.r.expiry && q.side !== a.side && Math.abs(q.r.strike - (a.r.strike + b.r.strike) / 2) < 0.006 && sizesMatch(q.add, 2 * a.add));
      if (m) push("butterfly", [a, m, b], [1, 2, 1]);
    }
    if (sizesMatch(a.add, b.add)) {
      if (a.r.type === b.r.type) {
        if (!opposite) continue;
        if (a.r.expiry === b.r.expiry) push("vertical", [a, b], [1, 1]);
        else push(a.r.strike === b.r.strike ? "calendar" : "diagonal", a.r.expiry < b.r.expiry ? [a, b] : [b, a], [1, 1]);
      } else if (a.r.expiry === b.r.expiry) {
        const [call, put] = a.r.type === "C" ? [a, b] : [b, a];
        if (opposite) { if (call.r.strike !== put.r.strike) push("risk_reversal", [call, put], [1, 1]); }
        else push(call.r.strike === put.r.strike ? "straddle" : "strangle", [call, put], [1, 1]);
      }
    }
  }
  cands.sort((p, q) => q.legs.length - p.legs.length || p.gap - q.gap || q.premium - p.premium);
  const used = new Set<string>(), out: Pair[] = [];
  for (const { gap: _g, ...p } of cands) { if (p.legs.some((l) => used.has(l.r.occ))) continue; p.legs.forEach((l) => used.add(l.r.occ)); out.push(p); }
  return out;
}

// ── The state of a position ────────────────────────────────────────────────────────────────────────────────────

export type LongState = "open" | "smaller" | "closed" | "unknown" | "not_opened" | "expired";
export const STATE_WORD: Record<LongState, string> = { open: "Still open", smaller: "Smaller", closed: "Closed", unknown: "Not known", not_opened: "Did not open", expired: "Expired" };
export interface LegState {
  state: LongState;
  /** Contracts opened (inferred from the next posted open interest) and how many of them are left; null: not known. */
  opened: number | null; left: number | null;
  /** The session the last posted open interest is from. */
  asOf: string | null;
  why: string;
  /** The first of two sessions in a row that read closed, or did not open: the leg is finished. */
  settled: boolean;
}

function sessionsAfter(from: string, to: string, cap = 60): number {
  let d = from, n = 0;
  while (d < to && n < cap) { d = nextTradingDay(d); if (d <= to) n++; }
  return n;
}

export function legState(l: LongLeg, splitCheck: LongItem["splitCheck"], today: string, nowMs: number): LegState {
  const no = (why: string, x: Partial<LegState> = {}): LegState => ({ state: "unknown", opened: null, left: null, asOf: null, settled: false, why, ...x });
  const posted = l.days.filter((d) => d.oi != null) as Array<LongDay & { oi: number }>;
  const seen = l.events[0].day, asOf = posted.length ? posted[posted.length - 1].day : null;
  const expired = expiryPassed(l.expiry, nowMs);
  if (splitCheck && !expired) return no(splitCheck.reverse
    ? `the stock's price rose about ${splitCheck.n} times on ${fullDate(splitCheck.day)}: a reverse split gives the contract a new symbol, which is not followed`
    : `the stock's price fell to about 1/${splitCheck.n} on ${fullDate(splitCheck.day)}: a split or a fall, not settled yet`, { asOf });
  const before = posted.find((d) => d.day === seen);
  if (!before) return no("open interest was not posted on the day it was seen, so there is nothing to compare with", { asOf });
  // What was opened: each busy day's rise in open interest to the next posted morning, at most that day's volume.
  let opened = 0, afterFirst: (LongDay & { oi: number }) | null = null;
  for (const [i, e] of l.events.entries()) {
    const base = posted.filter((d) => d.day <= e.day).pop(), next = posted.find((d) => d.day > e.day);
    if (!base || !next) continue;
    opened += Math.min(e.volume, Math.max(0, next.oi - base.oi));
    if (i === 0) afterFirst = next;
  }
  if (!afterFirst) {
    if (expired) return { state: "expired", opened: null, left: null, asOf, settled: true, why: "expired before a next-day open interest was read" };
    const due = nextTradingDay(seen);
    return no(today <= due ? `new open interest is posted the morning of ${fullDate(due)}` : l.missedDay ? `its strike was outside the chain read on ${fullDate(l.missedDay)}` : "no open interest read since the day it was seen", { asOf });
  }
  const vol = l.events.reduce((s, e) => s + e.volume, 0);
  const after = posted.filter((d) => d.day > seen);
  if (opened < FOLLOW_SHARE * vol) {
    return { state: "not_opened", opened, left: null, asOf, settled: after.length >= 2 || afterFirst.day < today,
      why: `open interest rose ${n0(opened)} on ${n0(vol)} traded: it mostly turned over that day, or closed older contracts` };
  }
  const share = (oi: number) => (oi - before.oi) / opened;
  // Closed is final once two posted mornings in a row say so (one morning's figure can be corrected).
  const lastBusy = l.events[l.events.length - 1].day;
  const tail = after.filter((d) => d.day > lastBusy);
  let closedAt: string | null = null;
  for (let i = 0; i + 1 < tail.length; i++) if (share(tail[i].oi) <= CLOSED_SHARE && share(tail[i + 1].oi) <= CLOSED_SHARE) { closedAt = tail[i].day; break; }
  const last = after[after.length - 1];
  const left = Math.max(0, Math.min(opened, last.oi - before.oi));
  if (closedAt) return { state: "closed", opened, left, asOf: closedAt, settled: true, why: `open interest was back near where it began by ${fullDate(closedAt)}` };
  if (expired) return { state: "expired", opened, left, asOf: last.day, settled: true, why: `${n0(left)} of ${n0(opened)} were still in open interest at the last reading, ${fullDate(last.day)}` };
  if (sessionsAfter(last.day, today) > STALE_SESSIONS) return no(`open interest last read ${fullDate(last.day)}${l.missedDay ? "; its strike is outside the chain now read" : ""}`, { opened, left: null, asOf: last.day });
  const s = share(last.oi);
  const state: LongState = s >= OPEN_SHARE ? "open" : s <= CLOSED_SHARE ? "closed" : "smaller";
  return { state, opened, left, asOf: last.day, settled: false,
    why: s > 1.1 ? `every contract opened is still in open interest, which has grown since` : `${n0(left)} of ${n0(opened)} opened contracts are still in open interest` };
}

export interface LongView {
  id: string; symbol: string; kind: LongKind; bucket: DteBucket; dte: number;
  legs: Array<{ occ: string; type: "C" | "P"; strike: number; strikeSeen: number; expiry: string; side: PrintSide; ratio: 1 | 2; volume: number; state: LongState; opened: number | null; left: number | null; oi: number | null }>;
  seenDay: string; seenMs: number; premium: number;
  state: LongState; opened: number | null; left: number | null; asOf: string | null; why: string;
  /** Posted open interest by session (the first leg's), for the small chart. */
  oiDays: Array<{ day: string; oi: number }>;
  priceSeen: number | null; priceNow: number | null; priceDay: string | null;
  spotSeen: number | null; spotNow: number | null;
  /** Sessions since it was seen with a reading, of all sessions since. */
  read: number; sessions: number;
  /** Later days it met the size rule again. */
  again: number;
  splits: Array<{ day: string; n: number }>;
  done: LongDone | null;
}

/** The value of the legs together at one reading: a single's own middle price; a spread's net, legs at the ask counted plus. */
function netAt(it: LongItem, at: (l: LongLeg) => number | null): number | null {
  if (it.legs.length === 1) return at(it.legs[0]);
  let v = 0;
  for (const l of it.legs) { const m = at(l); if (m == null) return null; v += (l.side === "bid" ? -1 : 1) * l.ratio * m; }
  return Math.abs(v);
}

export function viewLong(it: LongItem, today: string, nowMs: number): LongView {
  const st = it.legs.map((l) => legState(l, it.splitCheck, today, nowMs));
  const live = st.filter((s) => s.state !== "expired");
  const all = (s: LongState) => live.length > 0 && live.every((x) => x.state === s);
  let state: LongState, why: string;
  if (it.legs.length === 1) { state = st[0].state; why = st[0].why; }
  else if (!live.length) { state = "expired"; why = st[0].why; }
  else if (live.some((s) => s.state === "unknown")) { state = "unknown"; why = live.find((s) => s.state === "unknown")!.why; }
  else if (all("not_opened")) { state = "not_opened"; why = "open interest did not rise on any leg by enough to call it opened"; }
  else if (live.some((s) => s.state === "not_opened")) { state = "unknown"; why = "open interest rose on one leg only: it may have moved an older position rather than opened a spread"; }
  else if (all("open")) { state = "open"; why = "open interest still holds what was opened on every leg"; }
  else if (all("closed")) { state = "closed"; why = "open interest gave back what was opened on every leg"; }
  else { state = "smaller"; why = "open interest gave back part of what was opened, or one leg of it"; }
  // For a spread the counts are the smallest leg's: no more spreads can be left than that.
  const cnt = (k: "opened" | "left") => { const v = st.map((s, i) => (s[k] == null ? null : s[k]! / it.legs[i].ratio)); return v.some((q) => q == null) ? null : Math.round(Math.min(...(v as number[]))); };
  const first = it.legs[0], lastExp = it.legs.reduce((m, l) => (l.expiry > m ? l.expiry : m), "");
  const lastMid = (l: LongLeg) => { for (let i = l.days.length - 1; i >= 0; i--) if (l.days[i].mid != null) return l.days[i]; return null; };
  const read = first.days.filter((d) => d.day > it.seenDay).length;
  // A finished position is counted to its last reading, an expired one to its expiry.
  const until = [today, ...(expiryPassed(first.expiry, nowMs) ? [first.expiry] : []), ...(it.done === "closed" || it.done === "not_opened" ? [first.days[first.days.length - 1]?.day ?? today] : [])].sort()[0];
  const sessions = sessionsAfter(it.seenDay, until, 900);
  const spots = first.days.filter((d) => d.spot != null);
  return {
    id: it.id, symbol: it.symbol, kind: it.kind, dte: Math.max(0, daysTo(lastExp, today) ?? 0), bucket: bucketOf(Math.max(0, daysTo(lastExp, today) ?? 0)),
    legs: it.legs.map((l, i) => ({ occ: l.occ, type: l.type, strike: l.strike, strikeSeen: l.strikeSeen, expiry: l.expiry, side: l.side, ratio: l.ratio, volume: l.events[0].volume, state: st[i].state, opened: st[i].opened, left: st[i].left, oi: lastOi(l) })),
    seenDay: it.seenDay, seenMs: it.seenMs, premium: it.premium, state, why, opened: cnt("opened"), left: state === "unknown" ? null : cnt("left"), asOf: st.map((s) => s.asOf).filter((d): d is string => !!d).sort()[0] ?? null,
    oiDays: first.days.filter((d) => d.oi != null).map((d) => ({ day: d.day, oi: Math.round(d.oi!) })),
    priceSeen: netAt(it, (l) => l.days[0]?.mid ?? null), priceNow: netAt(it, (l) => lastMid(l)?.mid ?? null), priceDay: lastMid(first)?.day ?? null,
    spotSeen: it.spotSeen, spotNow: spots.length ? spots[spots.length - 1].spot : null,
    read: Math.min(read, sessions), sessions, again: Math.max(0, first.events.length - 1), splits: it.splits.slice(), done: it.done,
  };
}

/** Finish what is over: every leg expired, closed on two mornings in a row, or never opened. Returns the changed. */
export function settleLong(book: LongBook, today: string, nowMs: number): LongItem[] {
  const out: LongItem[] = [];
  for (const it of book.items.values()) {
    if (it.done) continue;
    if (it.legs.every((l) => expiryPassed(l.expiry, nowMs))) { it.done = "expired"; out.push(it); continue; }
    const st = it.legs.map((l) => legState(l, it.splitCheck, today, nowMs));
    if (!st.every((s) => s.settled)) continue;
    const live = st.filter((s) => s.state !== "expired");
    if (live.every((s) => s.state === "closed")) { it.done = "closed"; out.push(it); }
    else if (live.every((s) => s.state === "not_opened")) { it.done = "not_opened"; out.push(it); }
  }
  return out;
}

// ── The reply ──────────────────────────────────────────────────────────────────────────────────────────────────

export interface LongFlowResponse {
  state: "ok" | "none" | "not_read"; reason: string | null; sample?: boolean;
  asOfMs: number; day: string; symbol: string | null;
  /** Followed now, largest first; then `past`: closed, expired or never opened in the last 30 days. */
  rows: LongView[]; past: LongView[];
  /** Positions followed now, before the cut to `rows`; and how many were dropped at the limit. */
  followed: number; dropped: number;
  /** The first day anything was followed: nothing before it was seen. */
  since: string | null;
}

export const PAST_DAYS = 30;
/** The reply from a book. A contract that is a leg of a spread seen the same day, for most of its volume, is not listed twice. */
export function longResponse(book: LongBook, x: { symbol: string | null; day: string; nowMs: number; since?: string | null; sample?: boolean; limit?: number }): LongFlowResponse {
  const sym = x.symbol ? bare(x.symbol) : null;
  const items = Array.from(book.items.values()).filter((it) => it.done !== "dropped" && (!sym || it.symbol === sym));
  const inSpread = new Map<string, number>();
  for (const it of items) if (it.legs.length > 1) for (const l of it.legs) inSpread.set(`${it.seenDay}|${l.occ}`, (inSpread.get(`${it.seenDay}|${l.occ}`) ?? 0) + l.events[0].volume);
  const listed = items.filter((it) => it.legs.length > 1 || (inSpread.get(`${it.seenDay}|${it.legs[0].occ}`) ?? 0) < 0.5 * it.legs[0].events[0].volume);
  const views = listed.map((it) => viewLong(it, x.day, x.nowMs)).sort((a, b) => b.premium - a.premium || (a.seenDay < b.seenDay ? 1 : -1));
  const now = views.filter((v) => !v.done && v.state !== "not_opened" && v.state !== "expired");
  const cutoff = new Date(Date.parse(`${x.day}T12:00:00Z`) - PAST_DAYS * 86_400_000).toISOString().slice(0, 10);
  const past = views.filter((v) => !now.includes(v) && (v.asOf ?? v.seenDay) >= cutoff).sort((a, b) => ((a.asOf ?? a.seenDay) < (b.asOf ?? b.seenDay) ? 1 : -1));
  const since = x.since !== undefined ? x.since : items.reduce<string | null>((m, it) => (m == null || it.seenDay < m ? it.seenDay : m), null);
  return {
    state: now.length ? "ok" : "none", reason: now.length ? null : sym ? `nothing followed on ${sym}` : "nothing followed yet", ...(x.sample ? { sample: true } : {}),
    asOfMs: x.nowMs, day: x.day, symbol: sym, rows: now.slice(0, x.limit ?? 120), past: past.slice(0, 60), followed: now.length, dropped: book.dropped, since,
  };
}

// ── Words ──────────────────────────────────────────────────────────────────────────────────────────────────────

export const KIND_WORD: Record<LongKind, string> = { single: "single contract", vertical: "vertical", calendar: "calendar", diagonal: "diagonal", straddle: "straddle", strangle: "strangle", risk_reversal: "risk reversal", butterfly: "butterfly" };
/** "150C", "150/170C", "600P x1/x2/x1": the strikes as they are now. */
export function strikesText(v: Pick<LongView, "legs">): string {
  const one = v.legs.every((l) => l.type === v.legs[0].type);
  const ks = v.legs.map((l) => strikeText(l.strike));
  if (one) return `${ks.every((k) => k === ks[0]) ? ks[0] : ks.join("/")}${v.legs[0].type}`;
  return v.legs.map((l) => `${strikeText(l.strike)}${l.type}`).join("/");
}
export function expiriesText(v: Pick<LongView, "legs">): string {
  return Array.from(new Set(v.legs.map((l) => l.expiry))).map(fullDate).join(" / ");
}
/** The one line under a row's name: how much is left, in the state's words. */
export function leftText(v: LongView): string {
  if (v.opened == null || v.left == null) return v.state === "unknown" ? "open interest pending" : "";
  return `${n0(v.left)} of ${n0(v.opened)} left`;
}
/** The card's one sentence, and the rows on its face. */
export const LONG_FACE_NOTE = `Big orders ${LONG_MIN_DTE} days or more out, followed by the open interest posted each morning. It cannot say who traded.`;
export const LONG_FACE_ROWS = 6;
export const px = (n: number | null) => (n == null ? "not read" : n.toFixed(2));
export function priceChange(v: Pick<LongView, "priceSeen" | "priceNow">): string | null {
  if (v.priceSeen == null || v.priceNow == null || !(v.priceSeen >= 0.05)) return null;
  const p = Math.round((v.priceNow / v.priceSeen - 1) * 100);
  return `${p > 0 ? "+" : p < 0 ? "−" : ""}${Math.abs(p)}%`;
}
/** Everything about one position in one sentence (Details, Copy for AI, screen readers). */
export function longLine(v: LongView): string {
  const ch = priceChange(v);
  return [
    `${v.symbol} ${strikesText(v)} ${expiriesText(v)}${v.legs.length > 1 ? ` (inferred ${KIND_WORD[v.kind]})` : ""}: seen ${fullDate(v.seenDay)}, ${etTime(v.seenMs)} ET, about ${premiumText(v.premium)} traded that day (${v.legs.map((l) => `${n0(l.volume)} ${strikeText(l.strikeSeen)}${l.type}${l.side === "ask" ? " at ask" : l.side === "bid" ? " at bid" : ""}`).join(", ")})`,
    `${STATE_WORD[v.state].toLowerCase()}${v.state === "unknown" ? "" : " (inferred)"}: ${v.why}${v.asOf && v.state !== "unknown" ? `, open interest of ${fullDate(v.asOf)}` : ""}`,
    `price ${px(v.priceSeen)} then, ${px(v.priceNow)}${v.priceDay ? ` on ${fullDate(v.priceDay)}` : ""}${ch ? ` (${ch})` : ""}`,
    `read on ${v.read} of ${v.sessions} sessions since`,
    ...(v.again ? [`met the size rule again on ${v.again} later day${v.again === 1 ? "" : "s"}`] : []),
    ...v.splits.map((s) => `${s.n}-for-1 split on ${fullDate(s.day)}, inferred from the price, the strikes and open interest; figures are in the units of the day it was seen`),
  ].join("; ") + ".";
}
export function longDetailLines(r: LongFlowResponse): string[] {
  return [
    r.since ? `Following ${r.followed} position${r.followed === 1 ? "" : "s"}${r.symbol ? ` on ${r.symbol}` : ""}. The record starts ${fullDate(r.since)}: nothing before that day was seen.${r.dropped ? ` ${n0(r.dropped)} of the smallest were dropped at the limit of ${MAX_FOLLOWED}.` : ""}` : "Nothing is followed yet. The record starts with the first chain read of a session.",
    ...LONG_RULES.map((x) => `${x.name}: ${x.text}.`),
    ...LONG_LIMITS,
    "It reads the chains the terminal already asks Schwab for and sends no request of its own. The desk never places orders.",
  ];
}
