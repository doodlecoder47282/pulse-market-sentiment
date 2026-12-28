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

import { addDays, etDate, expiryPassed, nextTradingDay } from "./exchangeCalendar";
import { fullDate } from "./fullDate";
import { daysTo, strikeText } from "./flowRead";
import { FOLLOW_SHARE } from "./oiFollowThrough";
import { BUCKET_LABEL, DTE_BUCKETS, INDEX_PRODUCTS, bare, bucketOf, premiumText, type DteBucket } from "./bigOrders";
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
  { name: "The rise", text: `the net rise in open interest from the morning of a busy day to the next posted morning, at most that day's volume; under ${Math.round(FOLLOW_SHARE * 100)}% of the volume it is called little net rise. Each busy day is judged alone; busy days with no posting between them share one rise` },
  { name: "Still open, smaller, closed", text: `how much of that rise is still in open interest: ${Math.round(OPEN_SHARE * 100)}% or more reads still open, ${Math.round(CLOSED_SHARE * 100)}% or less reads closed, between reads smaller` },
  { name: "Not known", text: `no posted open interest on the day it was seen or since, none for more than ${STALE_SESSIONS} sessions, or a price jump that may be a split; one not settled in ${STALE_SESSIONS} sessions ends the following` },
];
export const LONG_LIMITS: string[] = [
  "Schwab's chains hold each contract's day totals. They cannot show who traded, one party or many, a sweep, or legs traded together.",
  "Open interest is posted once a day, in the morning, and counts every holder: it says contracts were opened or closed, not by whom. Every state here is inferred from it.",
  "Other holders share the count: someone else opening can hide a close, and someone else closing can look like one.",
  "Price is the middle of the quote then and now. A spread's net adds the legs last traded at the ask and subtracts those at the bid: above zero reads as paid, below zero as received. It is not a result: which side anyone is on is not known.",
  "Priced range: one standard deviation each way from the at-the-money call and put of that expiry, about two closes in three if options are priced fairly. One volatility stands for every strike, and early exercise is left out. It is the market's pricing, not a forecast, and says nothing about the position.",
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
export type LongDone = "closed" | "not_opened" | "expired" | "dropped" | /** A price jump never settled: stopped, not guessed. */ "untraced" | /** Started while an older row on the same contract waited on a price jump, then folded into it. */ "merged";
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
  /** The day it was finished. */
  doneDay?: string;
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

/** The jump a position still has to settle: the one it is waiting on, unless the price came back; else a new one. */
function jumpOf(it: LongItem, spot: number | null): { n: number; reverse: boolean } | null {
  if (!it.splitCheck) return splitGuess(it.lastSpot, spot);
  if (it.lastSpot != null && spot != null && Math.abs(Math.log(spot / it.lastSpot)) < Math.log(1.3)) return null;
  return it.splitCheck;
}
const finish = (it: LongItem, done: LongDone, day: string) => { it.done = done; it.doneDay = day; };
/** A price jump open for STALE_SESSIONS sessions is not going to settle: the position is stopped, and says so. */
const jumpExpired = (it: LongItem, day: string) => it.splitCheck != null && sessionsAfter(it.splitCheck.day, day) >= STALE_SESSIONS;
const finishedAs = (it: LongItem, day: string, nowMs: number): "closed" | "not_opened" | null => {
  const st = it.legs.map((l) => legState(l, it.splitCheck, day, nowMs));
  if (!st.every((s) => s.settled)) return null;
  const live = st.filter((s) => s.state !== "expired");
  return live.length && live.every((s) => s.state === "closed") ? "closed" : live.length && live.every((s) => s.state === "not_opened") ? "not_opened" : null;
};

const sameLegs = (a: LongItem, b: LongItem) => a.kind === b.kind && a.legs.every((l, i) => l.type === b.legs[i].type && l.expiry === b.legs[i].expiry && Math.abs(l.strike - b.legs[i].strike) < 0.006);
/** The readings and busy days of `b` added to `a`, in `a`'s units; a day `a` already has keeps its own reading. */
function foldIn(a: LongItem, b: LongItem): void {
  const f = factorOf(a) / factorOf(b), byDay = (x: { day: string }, y: { day: string }) => (x.day < y.day ? -1 : 1), up = (n: number | null) => (n == null ? null : n * f), down = (n: number | null) => (n == null ? null : n / f);
  a.legs.forEach((l, i) => {
    for (const d of b.legs[i].days) if (!l.days.some((q) => q.day === d.day)) l.days.push({ ...d, oi: down(d.oi), volume: down(d.volume), mid: up(d.mid), spot: up(d.spot) });
    for (const e of b.legs[i].events) {
      const same = l.events.find((q) => q.day === e.day), add = { day: e.day, volume: e.volume / f, price: e.price * f, premium: e.premium };
      if (!same) l.events.push(add); else if (add.volume > same.volume) Object.assign(same, add);
    }
    l.days.sort(byDay); l.events.sort(byDay);
  });
}

/**
 * Whether a possible split happened, from the contracts themselves: after an n-for-1 split a contract's open interest is
 * n times what it was, on a strike n times lower. Each followed leg votes; no clear answer is "unsettled". The old
 * symbol can name a different contract after a split (the 100 strike was the 200 before a 2-for-1), so the price jump is
 * settled before anything is recorded.
 */
function settleSplit(items: readonly LongItem[], g: { n: number; reverse: boolean }, byOcc: ReadonlyMap<string, LongRow>, byStrike: ReadonlyMap<string, LongRow>, posted: boolean): "split" | "move" | "unsettled" {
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
    if (offMap <= SPLIT_OI_TOL && offMap < offSame) split++;
    else if (offSame <= SPLIT_OI_TOL) move++;
    // A reverse split takes the old symbol away; a contract listed anew starts near zero, so a held share says a plain rise.
    else if (g.reverse && same != null && same >= CLOSED_SHARE * before) move++;
    // The lower strike is not even listed while the old one is: a plain fall.
    else if (!g.reverse && same != null && !byStrike.has(strikeKey(l.type, l.expiry, l.strike / g.n))) move++;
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
  // Positions with an unsettled price jump, by the jump; the others, and new orders, go on as usual.
  const jumps = new Map<string, { g: { n: number; reverse: boolean }; items: LongItem[] }>();
  for (const it of active) { const g = jumpOf(it, x.spot); if (g) { const k = `${g.n}${g.reverse}`, j = jumps.get(k) ?? { g, items: [] }; j.items.push(it); jumps.set(k, j); } }
  const long: LongRow[] = [];
  const dteOf = new Map<string, number>();
  for (const r of x.rows) {
    if (!r.occ) continue;
    let dte = dteOf.get(r.expiry);
    if (dte == null) { dte = daysTo(r.expiry, x.day) ?? -1; dteOf.set(r.expiry, dte); }
    expiries.add(r.expiry);
    if (want.has(r.occ)) byOcc.set(r.occ, r);
    if (jumps.size && dte >= 0) byStrike.set(strikeKey(r.type, r.expiry, r.strike), r);
    if (dte >= 0 && r.volume != null && r.volume >= LONG_MIN_CONTRACTS) long.push(r);
  }

  // 1. A price jump of a whole multiple: settle it before recording anything.
  const held = new Set<LongItem>(), waited = active.filter((it) => it.splitCheck).map((it) => ({ it, from: it.splitCheck!.day }));
  for (const { g, items } of jumps.values()) {
    const v = settleSplit(items, g, byOcc, byStrike, x.oiPosted);
    if (v === "move") continue;
    for (const it of items) {
      changed.add(it);
      if (v === "unsettled") {
        held.add(it);
        it.splitCheck ??= { day: x.day, n: g.n, reverse: g.reverse };
        if (jumpExpired(it, x.day)) finish(it, "untraced", x.day);
        continue;
      }
      it.splits.push({ day: x.day, n: g.n }); it.splitCheck = null; it.lastSpot = x.spot;
      for (const l of it.legs) {
        l.strike = Math.round((l.strike / g.n) * 100) / 100;
        const row = byStrike.get(strikeKey(l.type, l.expiry, l.strike));
        if (row) { l.occ = row.occ; byOcc.set(row.occ, row); } else l.occ = `${l.occ}/${g.n}`; // the new symbol is not in this read
      }
    }
  }
  // A position whose jump is settled takes back what was started on its contract while it waited: one contract, one row.
  for (const { it, from } of waited) if (!held.has(it) && !it.done) for (const q of active) if (q !== it && !q.done && !q.splitCheck && !held.has(q) && q.seenDay >= from && sameLegs(it, q)) {
    foldIn(it, q); finish(q, "merged", x.day); changed.add(it); changed.add(q);
  }
  // 2. Today's figures of the followed positions.
  for (const it of active) {
    if (held.has(it) || it.done) continue;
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
          // What was already over is finished, and this is a new position (made below).
          const over = finishedAs(it, x.day, x.readMs);
          if (over) finish(it, over, x.day);
          else l.events.push({ day: x.day, volume: r.volume / f, price: price * f, premium: prem });
        }
      }
    }
  }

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
    const same = had ?? (kind === "single" ? undefined : active.find((q) => q.kind === kind && !q.done && !held.has(q) && q.legs.every((l, i) => l.occ === legs[i].r.occ)));
    const over = same && same !== had ? finishedAs(same, x.day, x.readMs) : null;
    if (same && over) { finish(same, over, x.day); changed.add(same); }
    if (same && !over) { // the same legs again: more of the same position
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
  const singles = new Set(Array.from(book.items.values()).filter((it) => it.symbol === sym && it.kind === "single" && !held.has(it) && (it.done == null || it.seenDay === x.day)).flatMap((it) => it.legs.map((l) => l.occ)));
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
  if (open.length > MAX_FOLLOWED) for (const it of open.sort((a, b) => a.premium - b.premium).slice(0, open.length - MAX_FOLLOWED)) { finish(it, "dropped", x.day); book.dropped++; changed.add(it); }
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
export const STATE_WORD: Record<LongState, string> = { open: "Still open", smaller: "Smaller", closed: "Closed", unknown: "Not known", not_opened: "Little net rise", expired: "Expired" };
export interface LegState {
  state: LongState;
  /** Contracts opened (inferred from the next posted open interest) and how many of them are left; null: not known. */
  opened: number | null; left: number | null;
  /** The session the last posted open interest is from. */
  asOf: string | null;
  why: string;
  /** The reason in a few words, for the card's face (states that are not known). */
  short?: string;
  /** The first of two sessions in a row that read closed, or did not open: the leg is finished. */
  settled: boolean;
}

function sessionsAfter(from: string, to: string, cap = 60): number {
  let d = from, n = 0;
  while (d < to && n < cap) { d = nextTradingDay(d); if (d <= to) n++; }
  return n;
}

export function legState(l: LongLeg, splitCheck: LongItem["splitCheck"], today: string, nowMs: number, stopped = false): LegState {
  const no = (short: string, why: string, x: Partial<LegState> = {}): LegState => ({ state: "unknown", opened: null, left: null, asOf: null, settled: false, short, why, ...x });
  const posted = l.days.filter((d) => d.oi != null) as Array<LongDay & { oi: number }>;
  const seen = l.events[0].day, asOf = posted.length ? posted[posted.length - 1].day : null;
  const expired = expiryPassed(l.expiry, nowMs);
  if (splitCheck && (!expired || stopped)) {
    const end = stopped ? `; not settled in ${STALE_SESSIONS} sessions, so it is no longer followed` : ", not settled yet";
    return no(stopped ? "price jump: following stopped" : "price jump: a split or a move", splitCheck.reverse
      ? `the stock's price rose about ${splitCheck.n} times on ${fullDate(splitCheck.day)}: a rise, or a reverse split, which gives the contract a new symbol${end}`
      : `the stock's price fell to about 1/${splitCheck.n} on ${fullDate(splitCheck.day)}: a split or a fall${end}`, { asOf });
  }
  const before = posted.find((d) => d.day === seen);
  if (!before) return no("no first-day open interest", "open interest was not posted on the day it was seen, so there is nothing to compare with", { asOf });
  // Each busy day against the postings on either side of it. Busy days with no posting between them share one rise, counted
  // once; a day still waiting for its next posting says nothing yet; a day that mostly turned over adds nothing and removes
  // nothing.
  const groups = new Map<string, { base: LongDay & { oi: number }; next: LongDay & { oi: number }; vol: number }>();
  let waiting = 0;
  for (const e of l.events) {
    const base = posted.filter((d) => d.day <= e.day).pop()!, next = posted.find((d) => d.day > e.day);
    if (!next) { waiting++; continue; }
    const g = groups.get(base.day) ?? { base, next, vol: 0 };
    g.vol += e.volume; groups.set(base.day, g);
  }
  if (!groups.size) {
    if (expired) return { state: "expired", opened: null, left: null, asOf, settled: true, why: "expired before a next-day open interest was read" };
    const due = nextTradingDay(seen);
    if (today <= due) return no(`open interest due ${fullDate(due)}`, `new open interest is posted the morning of ${fullDate(due)}`, { asOf });
    if (l.missedDay) return no("strike outside the chain read", `its strike was outside the chain read on ${fullDate(l.missedDay)}`, { asOf });
    return no("no open interest read since", "no open interest read since the day it was seen", { asOf });
  }
  let opened = 0, base = 0, from = "", rose = 0, traded = 0;
  const twiceClosed = (to: string | null): string | null => {
    const t = posted.filter((d) => d.day >= from && (to == null || d.day <= to)), low = (o: number) => (o - base) / opened <= CLOSED_SHARE;
    for (let i = 0; i + 1 < t.length; i++) if (low(t[i].oi) && low(t[i + 1].oi)) return t[i].day;
    return null;
  };
  for (const g of groups.values()) {
    const rise = Math.min(g.vol, Math.max(0, g.next.oi - g.base.oi));
    rose += rise; traded += g.vol;
    if (rise < FOLLOW_SHARE * g.vol) continue;
    if (opened > 0 && twiceClosed(g.base.day)) opened = 0; // the earlier rise was over: this one starts again
    if (!opened) base = g.base.oi;
    opened += rise; from = g.next.day;
  }
  const last = posted[posted.length - 1];
  if (!opened) {
    if (waiting && !expired) return no("a new busy day, not posted yet", `the first busy day showed little net rise; the latest one is not posted yet`, { asOf });
    return { state: "not_opened", opened: rose, left: null, asOf, settled: posted.filter((d) => d.day > seen).length >= 2 || last.day < today,
      why: `open interest rose ${n0(rose)} on ${n0(traded)} traded: the volume mostly turned over, or opening and closing offset` };
  }
  const left = Math.max(0, Math.min(opened, last.oi - base)), closedAt = twiceClosed(null), rest = `${riseText(left, opened)} in open interest`;
  // Closed is final once two posted mornings in a row say so (one morning's figure can be corrected), and nothing is waiting.
  if (closedAt) return { state: "closed", opened, left, asOf: closedAt, settled: !waiting, why: `most of the rise was gone by ${fullDate(closedAt)}: ${rest}` };
  if (expired) return { state: "expired", opened, left, asOf: last.day, settled: true, why: `at the last reading, ${fullDate(last.day)}, ${rest}` };
  if (sessionsAfter(last.day, today) > STALE_SESSIONS) return no(`last read ${fullDate(last.day)}`, `open interest last read ${fullDate(last.day)}${l.missedDay ? "; its strike is outside the chain now read" : ""}`, { opened, left: null, asOf: last.day });
  const s = (last.oi - base) / opened;
  const state: LongState = s >= OPEN_SHARE ? "open" : s <= CLOSED_SHARE ? "closed" : "smaller";
  return { state, opened, left, asOf: last.day, settled: false, why: s > 1.1 ? `${rest}, which has grown since` : rest };
}
/** "2,000 of the 10,000 rise remains", "the whole 9,000 rise remains". */
export const riseText = (left: number, opened: number) => (Math.round(left) >= Math.round(opened) ? `the whole ${n0(opened)} rise remains` : `${n0(left)} of the ${n0(opened)} rise remains`);

/** The range options price to one expiry, from its at-the-money call and put (server/longRange.ts): one standard deviation each way, about two closes in three. */
export interface LongRange { expiry: string; lo: number; hi: number; /** The volatility behind it, a decimal. */ vol: number; spot: number; readMs: number }
/** The ranges kept by ticker and expiry, and why one was not read. */
export type RangeBook = ReadonlyMap<string, { range: LongRange | null; why: string | null }>;
export const rangeKey = (symbol: string, expiry: string) => `${bare(symbol)}|${expiry}`;

export interface LongView {
  /** The options-priced range to the position's last expiry; null when it was not read, with why. */
  range: LongRange | null; rangeWhy: string | null; /** The day it was read, when that is not the reply's day. */ rangeDay?: string | null;
  id: string; symbol: string; kind: LongKind; bucket: DteBucket; dte: number;
  legs: Array<{ occ: string; type: "C" | "P"; strike: number; strikeSeen: number; expiry: string; side: PrintSide; ratio: 1 | 2; volume: number; state: LongState; opened: number | null; left: number | null; oi: number | null }>;
  seenDay: string; seenMs: number; premium: number;
  state: LongState; opened: number | null; left: number | null; asOf: string | null; why: string; short: string | null;
  /** Legs already expired while another is not (or that expired earlier): the size, price and dates are the remaining leg's. */
  expiredLegs: number;
  /** Posted open interest by session (the first remaining leg's), for the small chart. */
  oiDays: Array<{ day: string; oi: number }>;
  /** A spread's net keeps its sign: above zero paid, below zero received. */
  priceSeen: number | null; priceNow: number | null; priceDay: string | null; net: boolean;
  spotSeen: number | null; spotNow: number | null;
  /** Sessions since it was seen with a reading, of all sessions since. */
  read: number; sessions: number;
  /** Later days it met the size rule again. */
  again: number;
  splits: Array<{ day: string; n: number }>;
  done: LongDone | null;
}

/** The legs together, signed: legs last traded at the ask added, at the bid subtracted. One leg is its own price. */
function netOf(legs: readonly LongLeg[], at: (l: LongLeg) => number | null): number | null {
  if (legs.length === 1) return at(legs[0]);
  let v = 0;
  for (const l of legs) { const m = at(l); if (m == null) return null; v += (l.side === "bid" ? -1 : 1) * l.ratio * m; }
  return Math.round(v * 1e6) / 1e6;
}

/** A position's range from the kept ones: only one read within the last STALE_SESSIONS sessions, else why not. */
function rangeFor(ranges: RangeBook | undefined, symbol: string, expiry: string, today: string): Pick<LongView, "range" | "rangeWhy" | "rangeDay"> {
  const k = ranges?.get(rangeKey(symbol, expiry));
  if (!k) return { range: null, rangeWhy: "no chain holding this expiry has been read since it was followed" };
  if (!k.range) return { range: null, rangeWhy: k.why ?? "no reason kept" };
  const day = etDate(k.range.readMs);
  return sessionsAfter(day, today) > STALE_SESSIONS ? { range: null, rangeWhy: `last read ${fullDate(day)}` } : { range: k.range, rangeWhy: null, rangeDay: day === today ? null : day };
}

export function viewLong(it: LongItem, today: string, nowMs: number, ranges?: RangeBook): LongView {
  const st = it.legs.map((l) => legState(l, it.splitCheck, today, nowMs, it.done === "untraced"));
  const lastExp = it.legs.reduce((m, l) => (l.expiry > m ? l.expiry : m), "");
  // Once a leg has expired the spread is no longer one: what is shown is the leg that is left (or that expired last).
  const live = it.legs.map((l, i) => ({ l, s: st[i] })).filter(({ l }) => !expiryPassed(l.expiry, nowMs));
  const use = live.length ? live : it.legs.map((l, i) => ({ l, s: st[i] })).filter(({ l }) => l.expiry === lastExp);
  const expiredLegs = it.legs.length - use.length;
  const has = (s: LongState) => use.some((x) => x.s.state === s), all = (s: LongState) => use.every((x) => x.s.state === s);
  let state: LongState, why: string, short: string | null = null;
  if (use.length === 1) { ({ state, why } = use[0].s); short = use[0].s.short ?? null; }
  else if (all("expired")) { state = "expired"; why = use[0].s.why; }
  else if (has("unknown")) { const u = use.find((x) => x.s.state === "unknown")!.s; state = "unknown"; why = u.why; short = u.short ?? null; }
  else if (all("not_opened")) { state = "not_opened"; why = "open interest showed little net rise on any leg"; }
  else if (has("not_opened")) { state = "unknown"; short = "open interest rose on one leg only"; why = "open interest rose on one leg only: it may have moved an older position rather than opened a spread"; }
  else if (all("open")) { state = "open"; why = "most of the rise remains in open interest on every leg"; }
  else if (all("closed")) { state = "closed"; why = "most of the rise is gone from open interest on every leg"; }
  else { state = "smaller"; why = "part of the rise is gone from open interest, or most of it on one leg"; }
  if (expiredLegs) why = `one leg expired, the figures are the ${strikeText(use[0].l.strike)}${use[0].l.type} ${fullDate(use[0].l.expiry)} alone; ${why}`;
  // For a spread the counts are the smallest leg's: no more spreads can be left than that.
  const cnt = (k: "opened" | "left") => { const v = use.map(({ l, s }) => (s[k] == null ? null : s[k]! / l.ratio)); return v.some((q) => q == null) ? null : Math.round(Math.min(...(v as number[]))); };
  const first = use[0].l, legs = use.map((u) => u.l);
  // The latest day every leg shown has a price: a net is never put together from two days.
  const midOn = (l: LongLeg, day: string) => l.days.find((d) => d.day === day)?.mid ?? null;
  const priceDay = first.days.map((d) => d.day).filter((d) => legs.every((l) => midOn(l, d) != null)).pop() ?? null;
  const read = first.days.filter((d) => d.day > it.seenDay).length;
  // A finished position is counted to its last reading, an expired one to its expiry.
  const until = [today, ...(expiryPassed(first.expiry, nowMs) ? [first.expiry] : []), ...(it.done && it.done !== "expired" ? [first.days[first.days.length - 1]?.day ?? today] : [])].sort()[0];
  const sessions = sessionsAfter(it.seenDay, until, 900);
  const spots = first.days.filter((d) => d.spot != null);
  return {
    ...(it.done || expiryPassed(lastExp, nowMs) ? { range: null, rangeWhy: null } : rangeFor(ranges, it.symbol, lastExp, today)),
    id: it.id, symbol: it.symbol, kind: it.kind, dte: Math.max(0, daysTo(lastExp, today) ?? 0), bucket: bucketOf(Math.max(0, daysTo(lastExp, today) ?? 0)),
    legs: it.legs.map((l, i) => ({ occ: l.occ, type: l.type, strike: l.strike, strikeSeen: l.strikeSeen, expiry: l.expiry, side: l.side, ratio: l.ratio, volume: l.events[0].volume, state: st[i].state, opened: st[i].opened, left: st[i].left, oi: lastOi(l) })),
    seenDay: it.seenDay, seenMs: it.seenMs, premium: it.premium, state, why, short, expiredLegs, opened: cnt("opened"), left: state === "unknown" ? null : cnt("left"), asOf: use.map((u) => u.s.asOf).filter((d): d is string => !!d).sort()[0] ?? null,
    oiDays: first.days.filter((d) => d.oi != null).map((d) => ({ day: d.day, oi: Math.round(d.oi!) })),
    priceSeen: netOf(legs, (l) => l.days[0]?.mid ?? null), priceNow: priceDay ? netOf(legs, (l) => midOn(l, priceDay)) : null, priceDay, net: legs.length > 1,
    spotSeen: it.spotSeen, spotNow: spots.length ? spots[spots.length - 1].spot : null,
    read: Math.min(read, sessions), sessions, again: Math.max(0, first.events.length - 1), splits: it.splits.slice(), done: it.done,
  };
}

/** Finished positions stay in memory this long (the card shows PAST_DAYS); the database keeps them longer. */
export const MEMORY_DAYS = 45;
/**
 * Finish what is over: every leg expired, closed on two mornings in a row, little net rise, or a price jump never settled.
 * Returns the changed, and forgets what finished long ago (and yesterday's dropped), so the book does not grow.
 */
export function settleLong(book: LongBook, today: string, nowMs: number): LongItem[] {
  const out: LongItem[] = [], cutoff = addDays(today, -MEMORY_DAYS);
  for (const [id, it] of Array.from(book.items)) {
    if (it.done) { const d = it.doneDay ?? it.lastReadDay; if (it.done === "dropped" || it.done === "merged" ? d < today : d < cutoff) book.items.delete(id); continue; }
    if (it.legs.every((l) => expiryPassed(l.expiry, nowMs))) finish(it, "expired", today);
    else if (jumpExpired(it, today)) finish(it, "untraced", today);
    else { const over = finishedAs(it, today, nowMs); if (over) finish(it, over, today); }
    if (it.done) out.push(it);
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
export function longResponse(book: LongBook, x: { symbol: string | null; day: string; nowMs: number; since?: string | null; sample?: boolean; limit?: number; ranges?: RangeBook }): LongFlowResponse {
  const sym = x.symbol ? bare(x.symbol) : null;
  const items = Array.from(book.items.values()).filter((it) => it.done !== "dropped" && it.done !== "merged" && (!sym || it.symbol === sym));
  const inSpread = new Map<string, number>();
  for (const it of items) if (it.legs.length > 1) for (const l of it.legs) inSpread.set(`${it.seenDay}|${l.occ}`, (inSpread.get(`${it.seenDay}|${l.occ}`) ?? 0) + l.events[0].volume);
  const listed = items.filter((it) => it.legs.length > 1 || (inSpread.get(`${it.seenDay}|${it.legs[0].occ}`) ?? 0) < 0.5 * it.legs[0].events[0].volume);
  const views = listed.map((it) => viewLong(it, x.day, x.nowMs, x.ranges)).sort((a, b) => b.premium - a.premium || (a.seenDay < b.seenDay ? 1 : -1));
  const now = views.filter((v) => !v.done && v.state !== "not_opened" && v.state !== "expired");
  const cutoff = new Date(Date.parse(`${x.day}T12:00:00Z`) - PAST_DAYS * 86_400_000).toISOString().slice(0, 10);
  const endOf = (v: LongView) => book.items.get(v.id)?.doneDay ?? v.asOf ?? v.seenDay;
  const past = views.filter((v) => !now.includes(v) && endOf(v) >= cutoff).sort((a, b) => (endOf(a) < endOf(b) ? 1 : endOf(a) > endOf(b) ? -1 : b.premium - a.premium));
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
  if (v.opened == null || v.left == null) return v.short ?? "";
  return riseText(v.left, v.opened);
}
/** The card's one sentence, and the rows on its face. */
export const LONG_FACE_NOTE = `Big orders ${LONG_MIN_DTE}+ days out, by daily open interest; who traded is not known. Priced range: about 2 closes in 3.`;
const rpx = (n: number) => (n >= 1000 ? n0(n) : n >= 100 ? n.toFixed(0) : n.toFixed(2));
const readOn = (v: Pick<LongView, "rangeDay">) => (v.rangeDay ? `, read ${fullDate(v.rangeDay)}` : "");
/** "priced range 118 to 231", with its date when it was not read today, or that it was not read; null for a finished position. */
export function rangeText(v: Pick<LongView, "range" | "rangeWhy" | "rangeDay">): string | null {
  return v.range ? `priced range ${rpx(v.range.lo)} to ${rpx(v.range.hi)}${readOn(v)}` : v.rangeWhy ? "priced range not read" : null;
}
/** The same in one sentence, with the date it is for, when it was read and why it was not. */
export function rangeLine(v: Pick<LongView, "range" | "rangeWhy">): string | null {
  const r = v.range;
  if (!r) return v.rangeWhy ? `the options-priced range to its expiry is not read (${v.rangeWhy})` : null;
  return `options priced about two closes in three between ${rpx(r.lo)} and ${rpx(r.hi)} by ${fullDate(r.expiry)}, from a price of ${rpx(r.spot)} and an at-the-money volatility of ${Math.round(r.vol * 100)}% a year, read ${fullDate(etDate(r.readMs))}, ${etTime(r.readMs)} ET`;
}
/** The horizons present, each with its positions' priced ranges: the longest-dated last. */
export function horizonRanges(rows: readonly LongView[]): string[] {
  return DTE_BUCKETS.flatMap((b) => {
    const seen = new Map<string, string>();
    for (const v of rows) if (v.bucket === b && !v.done) { const e = v.legs.reduce((m, l) => (l.expiry > m ? l.expiry : m), ""); seen.set(rangeKey(v.symbol, e), `${v.symbol} by ${fullDate(e)} ${v.range ? `${rpx(v.range.lo)} to ${rpx(v.range.hi)}${readOn(v)}` : "not read"}`); }
    return seen.size ? [`${BUCKET_LABEL[b]}, the range options price for each expiry followed: ${[...seen.values()].join("; ")}.`] : [];
  });
}
export const LONG_FACE_ROWS = 6;
export const px = (n: number | null) => (n == null ? "not read" : n.toFixed(2));
const signed = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(n).toFixed(2)}`;
/** A start under this is too near zero for a percent. */
export const PCT_MIN_PRICE = 0.05;
export const PCT_MIN_NET = 0.5;
/** The change a share since it was seen: dollars, and a percent only when both prices are above zero and the start is not near it. */
export function priceChange(v: Pick<LongView, "priceSeen" | "priceNow" | "net">): string | null {
  if (v.priceSeen == null || v.priceNow == null) return null;
  const d = v.priceNow - v.priceSeen, sign = (n: number) => (n >= 0.005 ? "+" : n <= -0.005 ? "−" : ""), usd = `${sign(d)}$${Math.abs(d).toFixed(2)}`;
  if (v.priceNow <= 0 || v.priceSeen < (v.net ? PCT_MIN_NET : PCT_MIN_PRICE)) return usd;
  const p = Math.round((v.priceNow / v.priceSeen - 1) * 100), pct = `${p > 0 ? "+" : p < 0 ? "−" : ""}${Math.abs(p)}%`;
  return v.net ? `${usd}, ${pct}` : pct;
}
/** The price then: "17.15"; a spread's net says which way it went: "paid 10.60", "received 3.20". */
export function seenPrice(v: Pick<LongView, "priceSeen" | "net">): string {
  if (v.priceSeen == null || !v.net) return px(v.priceSeen);
  return v.priceSeen >= 0.005 ? `paid ${v.priceSeen.toFixed(2)}` : v.priceSeen <= -0.005 ? `received ${Math.abs(v.priceSeen).toFixed(2)}` : "even";
}
/** The price now; a spread's net keeps its sign. */
export const nowPrice = (v: Pick<LongView, "priceNow" | "net">): string => (v.priceNow == null ? "not read" : v.net ? `net ${signed(v.priceNow)}` : v.priceNow.toFixed(2));
/** Everything about one position in one sentence (Details, Copy for AI, screen readers). */
export function longLine(v: LongView): string {
  const ch = priceChange(v);
  return [
    `${v.symbol} ${strikesText(v)} ${expiriesText(v)}${v.legs.length > 1 ? ` (inferred ${KIND_WORD[v.kind]})` : ""}: seen ${fullDate(v.seenDay)}, ${etTime(v.seenMs)} ET, about ${premiumText(v.premium)} traded that day (${v.legs.map((l) => `${n0(l.volume)} ${strikeText(l.strikeSeen)}${l.type}${l.side === "ask" ? " at ask" : l.side === "bid" ? " at bid" : ""}`).join(", ")})`,
    `${STATE_WORD[v.state].toLowerCase()}${v.state === "unknown" ? "" : " (inferred)"}: ${v.why}${v.asOf && v.state !== "unknown" ? `, open interest of ${fullDate(v.asOf)}` : ""}`,
    `${v.net ? "net price a share" : v.expiredLegs ? "price of the leg shown" : "price"} ${seenPrice(v)} then, ${nowPrice(v)}${v.priceDay ? ` on ${fullDate(v.priceDay)}` : ""}${ch ? ` (${ch})` : ""}`,
    ...(rangeLine(v) ? [rangeLine(v)!] : []),
    `read on ${v.read} of ${v.sessions} sessions since`,
    ...(v.again ? [`met the size rule again on ${v.again} later day${v.again === 1 ? "" : "s"}`] : []),
    ...v.splits.map((s) => `${s.n}-for-1 split on ${fullDate(s.day)}, inferred from the price, the strikes and open interest; figures are in the units of the day it was seen`),
  ].join("; ") + ".";
}
export function longDetailLines(r: LongFlowResponse): string[] {
  return [
    r.since ? `Following ${r.followed} position${r.followed === 1 ? "" : "s"}${r.symbol ? ` on ${r.symbol}` : ""}. The record starts ${fullDate(r.since)}: nothing before that day was seen.${r.dropped ? ` ${n0(r.dropped)} of the smallest were dropped at the limit of ${MAX_FOLLOWED}.` : ""}` : "Nothing is followed yet. The record starts with the first chain read of a session.",
    ...horizonRanges(r.rows),
    ...LONG_RULES.map((x) => `${x.name}: ${x.text}.`),
    ...LONG_LIMITS,
    "It reads the chains the terminal already asks Schwab for and sends no request of its own. The desk never places orders.",
  ];
}
