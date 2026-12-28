// shared/structures.ts
//
// The structures reader (owner, 2026-12-13: "we need to be able to read flow perfect spreads and all"). Two legs that
// traded together, read from the terminal's own chain reads, named as a vertical, a calendar or diagonal, a straddle or
// strangle, a risk reversal or a roll, each with a confidence tier (A, B, C) and always labelled "inferred". Pure: the
// server (server/structures.ts), Active Flow (shared/activeFlowAssemble.ts), the sample edition and the tests use it.
//
// What the data can say (and cannot):
//   - Schwab gives no option trade-by-trade record. Each print here is either one chain read in which a contract's running day
//     volume rose (per-read rows, server/chainReads.ts, kept from Dec 14, 2026) or, where those rows are missing, one
//     five-minute step of contract_vol_5m (server/contractVolume.ts). The size is the volume added in that read or step:
//     every trade in it together, never one order. The price, time and quote are the last trade's at that read.
//   - Open or close is known only from the next session's posted open interest.
//   - No exchange or condition codes: a complex order cannot be told from two single ones.
// So two legs are a structure only when they match on time, size and burst, and the row says "inferred".
//
// House words: no buy, sell, take, will, target or bias in any form (shared/flowRead.ts FLOW_BANNED).
import { fullDate } from "./fullDate";
import { etDate, nextTradingDay } from "./exchangeCalendar";
import { etTimeLabel } from "./etTime";
import { printSide, type PrintSide } from "./printSide";
import { monthDay, strikeText } from "./flowRead";

// ── Rules (named, set by hand, not fitted to data) ─────────────────────────────────────────────────────────────

/** Each leg at least this many contracts in its read or step. */
export const LEG_MIN_CONTRACTS = 250;
/** The two legs' sizes differ by at most this share of the larger. */
export const SIZE_TOLERANCE = 0.1;
/** The two legs' last trades at most this far apart. */
export const TIME_TOL_MS = 2_000;
/** Vertical: strikes at most this share of their midpoint apart. Diagonal: strikes at most this share apart too. */
export const MAX_WIDTH_PCT = 0.05;
/** A leg is a burst when its five-minute step is at least this many times the contract's usual step that session. */
export const BURST_MIN = 5;
/** A same-day straddle or strangle within AT_PRICE_0DTE_PCT of the price needs this much of a burst. */
export const BURST_AT_PRICE_0DTE = 10;
export const AT_PRICE_0DTE_PCT = 0.005;
/** Open interest confirms an opening (or a roll's two halves) when it moved by at least this share of the size. */
export const OI_CONFIRM_SHARE = 0.5;
/** Tier points: a tighter time gap and a closer size match. */
export const TIGHT_GAP_MS = 500;
export const CLOSE_SIZE = 0.03;
/** Quote quality: each leg's quote at most this wide, as a share of its middle. */
export const QUOTE_WIDTH_MAX = 0.1;

export const STRUCTURE_RULES: Array<{ name: string; value: string; text: string }> = [
  { name: "LEG_MIN_CONTRACTS", value: `${LEG_MIN_CONTRACTS}`, text: "each leg traded at least this many contracts in its read (or five-minute step)" },
  { name: "SIZE_TOLERANCE", value: `${Math.round(SIZE_TOLERANCE * 100)}%`, text: "the two legs' sizes differ by at most a tenth of the larger" },
  { name: "TIME_TOL_MS", value: "2 seconds", text: "the two legs' last trades are at most two seconds apart" },
  { name: "BURST_MIN", value: `${BURST_MIN}x`, text: "each leg's five-minute step is at least five times that contract's usual step that session (the median of its other steps with volume)" },
  { name: "BURST_AT_PRICE_0DTE", value: `${BURST_AT_PRICE_0DTE}x`, text: "a same-day straddle or strangle within 0.5% of the price needs a burst of ten times: such contracts trade together all day" },
  { name: "MAX_WIDTH_PCT", value: `${Math.round(MAX_WIDTH_PCT * 100)}%`, text: "a vertical's or a diagonal's strikes are at most 5% of their midpoint apart" },
  { name: "OI_CONFIRM_SHARE", value: `${Math.round(OI_CONFIRM_SHARE * 100)}%`, text: "a roll is confirmed when the next session's open interest fell on one leg and rose on the other, each by at least half the size" },
];

/** What can and cannot be known, in plain words (Details and Copy for AI). */
export const STRUCTURE_LIMITS: string[] = [
  "Inferred, never confirmed: Schwab gives no option trade-by-trade record, only each contract's running day volume and its last trade at each chain read.",
  "Size is the volume added in one chain read (or, where per-read rows are missing, in one five-minute step): every trade in it together, not one order.",
  "Open or close is known only from the next session's posted open interest, the morning after.",
  "There are no exchange or condition codes, so a complex order cannot be told from two single ones that lined up.",
  "Net delta counts the leg at the ask as held and the leg at the bid as written; if the trader stood on the other side of both, the sign flips.",
];

// ── Types ────────────────────────────────────────────────────────────────────────────────────────────────────

export type OptType = "C" | "P";
export interface OiRecord { day: string; oi: number }

/** One contract's volume in one chain read (basis "read") or one five-minute step (basis "step"). */
export interface LegPrint {
  occ: string;
  symbol: string;
  expiry: string;
  type: OptType;
  strike: number;
  basis: "read" | "step";
  /** The chain read's time (basis "read"), else the step's start. */
  at: number;
  /** The five-minute step the print falls in (its start, epoch ms). */
  step: number;
  /** The last trade's time at that read; null when the chain carried none (such a print is never paired). */
  tradeMs: number | null;
  contracts: number;
  price: number | null;
  bid: number | null;
  ask: number | null;
  /** The step's volume over the contract's usual step that session; null when it cannot be measured. */
  multiple: number | null;
  delta: number | null;
  spot: number | null;
}

export type StructureKind = "vertical" | "calendar" | "diagonal" | "straddle" | "strangle" | "risk_reversal" | "roll";
export type StructureSides = "opposite" | "paid" | "received" | "unclear";
export type StructureOi = "rose" | "pending" | "fell" | "mixed" | "flat" | "not_read";
export type Tier = "A" | "B" | "C";

export interface StructureLeg {
  occ: string; type: OptType; strike: number; expiry: string; contracts: number; price: number | null;
  side: PrintSide; multiple: number | null; delta: number | null;
  oi: { before: number | null; next: number | null; change: number | null };
}

export interface Structure {
  id: string;
  kind: StructureKind;
  symbol: string;
  /** ET date of the trade. */
  day: string;
  basis: "read" | "step";
  /** Both legs rose in the very same chain read (basis "read"). */
  sameRead: boolean;
  tradeMs: number;
  gapMs: number;
  /** Ordered: lower strike first (vertical), nearer expiry first (calendar, diagonal, roll), call first (call and put). */
  legs: [StructureLeg, StructureLeg];
  size: number;
  sides: StructureSides;
  /** Per share: positive is paid, negative received; null when a price is missing or the sides are unclear. */
  net: number | null;
  dollars: number | null;
  /** Vertical only. */
  width: number | null;
  breakEven: number[];
  /** Per spread (per share), with the leg at the ask held: null when a delta is missing. */
  delta: number | null;
  oi: StructureOi;
  /** A roll: the leg whose open interest fell (old) and the one that rose (new). */
  roll: { from: string; to: string } | null;
  tier: Tier;
  points: number;
  /** On the card face; otherwise Details only, with `why`. */
  face: boolean;
  why: string | null;
}

export interface Rejection { a: string; b: string; reason: RejectReason }
export type RejectReason = "size" | "time" | "no_burst" | "same_side" | "opposite_sides" | "net_outside_width" | "at_price_0dte" | "not_read" | "no_spot";

// ── Reading ──────────────────────────────────────────────────────────────────────────────────────────────────

/** The usual step of a contract: the median of its other steps with volume; null with fewer than three. */
export function usualStep(others: readonly number[]): number | null {
  const v = others.filter((x) => Number.isFinite(x) && x > 0).sort((a, b) => a - b);
  if (v.length < 3) return null;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}
/** A step's multiple of its contract's usual step; null when the usual step cannot be measured. */
export function stepMultiple(vol: number, others: readonly number[]): number | null {
  const u = usualStep(others);
  return u != null && u > 0 && vol > 0 ? vol / u : null;
}

export const sizesMatch = (a: number, b: number) => a > 0 && b > 0 && Math.abs(a - b) <= SIZE_TOLERANCE * Math.max(a, b);
const sideOf = (p: LegPrint): PrintSide => printSide({ bid: p.bid, ask: p.ask, last: p.price });
const clear = (s: PrintSide) => s === "ask" || s === "bid";

interface Shape { kind: StructureKind; sides: StructureSides; reject?: RejectReason }

/** What two prints of one ticker could be, by geometry and sides; `reject` names the rule a pair failed. */
export function shapeOf(a: LegPrint, b: LegPrint): Shape | { kind: null; reject: RejectReason } {
  const sa = sideOf(a), sb = sideOf(b);
  const bothClear = clear(sa) && clear(sb);
  const opposite = bothClear && sa !== sb;
  const same = bothClear && sa === sb;
  const sidesOpp: StructureSides = !bothClear ? "unclear" : opposite ? "opposite" : sa === "ask" ? "paid" : "received";
  if (a.type === b.type) {
    let kind: StructureKind;
    const mid = (a.strike + b.strike) / 2;
    const near = Math.abs(a.strike - b.strike) <= MAX_WIDTH_PCT * mid;
    if (a.expiry === b.expiry) kind = a.strike !== b.strike && near ? "vertical" : "roll";
    else kind = a.strike === b.strike ? "calendar" : near ? "diagonal" : "roll";
    if (same) return { kind: null, reject: "same_side" };
    return { kind, sides: sidesOpp };
  }
  if (a.expiry !== b.expiry) return { kind: null, reject: "not_read" };
  const call = a.type === "C" ? a : b, put = a.type === "C" ? b : a;
  if (call.strike === put.strike) {
    if (opposite) return { kind: null, reject: "opposite_sides" };
    return { kind: "straddle", sides: sidesOpp };
  }
  const spot = a.spot ?? b.spot;
  if (spot == null || !(spot > 0)) return { kind: null, reject: "no_spot" };
  const bothOtm = call.strike > spot && put.strike < spot;
  if (!bothOtm) return { kind: null, reject: "not_read" };
  if (!bothClear) return { kind: "strangle", sides: "unclear" };
  return opposite ? { kind: "risk_reversal", sides: "opposite" } : { kind: "strangle", sides: sidesOpp };
}

const legOf = (p: LegPrint, recs: readonly OiRecord[] | undefined, day: string): StructureLeg => {
  const r = recs ?? [];
  const before = r.find((x) => x.day === day)?.oi ?? null;
  const next = r.filter((x) => x.day > day).sort((x, y) => (x.day < y.day ? -1 : 1))[0]?.oi ?? null;
  return { occ: p.occ, type: p.type, strike: p.strike, expiry: p.expiry, contracts: p.contracts, price: p.price, side: sideOf(p), multiple: p.multiple, delta: p.delta, oi: { before, next, change: before != null && next != null ? next - before : null } };
};

/** Both legs' open interest the next session. */
export function structureOi(day: string, today: string, legs: readonly StructureLeg[]): StructureOi {
  if (legs.some((l) => l.oi.before == null)) return "not_read";
  if (legs.some((l) => l.oi.next == null)) return today <= nextTradingDay(day) ? "pending" : "not_read";
  const ch = legs.map((l) => l.oi.change!);
  if (ch.every((c) => c > 0)) return "rose";
  if (ch.every((c) => c < 0)) return "fell";
  if (ch.some((c) => c > 0) && ch.some((c) => c < 0)) return "mixed";
  return "flat";
}

/** Value at expiry of one share of the structure at price S, with the leg at the ask held and the leg at the bid written. */
function payoff(legs: readonly StructureLeg[], signs: readonly number[], S: number): number {
  let v = 0;
  legs.forEach((l, i) => { const intr = l.type === "C" ? Math.max(0, S - l.strike) : Math.max(0, l.strike - S); v += signs[i] * (intr - (l.price ?? 0)); });
  return v;
}
/** The prices at expiry where a one-expiry structure is worth what it cost: the payoff's zeros (piecewise linear). */
export function breakEvens(legs: readonly StructureLeg[], signs: readonly number[]): number[] {
  const ks = Array.from(new Set(legs.map((l) => l.strike))).sort((a, b) => a - b);
  const top = ks[ks.length - 1] * 3 + 1;
  const pts = [0, ...ks, top];
  const out: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const x0 = pts[i], x1 = pts[i + 1], y0 = payoff(legs, signs, x0), y1 = payoff(legs, signs, x1);
    if (y0 === 0 && i > 0) continue;
    if ((y0 < 0 && y1 > 0) || (y0 > 0 && y1 < 0)) out.push(Math.round((x0 + (x1 - x0) * (-y0 / (y1 - y0))) * 100) / 100);
    else if (y1 === 0 && i < pts.length - 2 && payoff(legs, signs, x1 - 1e-6) !== 0) out.push(Math.round(x1 * 100) / 100);
  }
  return Array.from(new Set(out));
}

export interface ReadInput {
  prints: readonly LegPrint[];
  /** Posted open interest per contract (spaces removed from the OCC symbol), by session. */
  posted: ReadonlyMap<string, readonly OiRecord[]>;
  today: string;
}

const norm = (occ: string) => String(occ ?? "").replace(/\s+/g, "");

/**
 * Pair the prints into structures. Each print is used once; clear sides pair before unclear ones, then the closest
 * times, then the closest sizes. A print with no trade time is never paired. Both legs must be of one basis (two
 * per-read prints, or two five-minute steps). Returns the structures (face first, then by time) and the pairs that met
 * the time and size rules but failed another, with the rule (tests and Details).
 */
export function readStructures(x: ReadInput): { rows: Structure[]; rejected: Rejection[] } {
  const ok = x.prints.filter((p) => p.tradeMs != null && Number.isFinite(p.tradeMs) && p.contracts >= LEG_MIN_CONTRACTS && Number.isFinite(p.strike));
  const bySym = new Map<string, LegPrint[]>();
  for (const p of ok) { const g = bySym.get(p.symbol) ?? []; g.push(p); bySym.set(p.symbol, g); }
  const rejected: Rejection[] = [];
  const cands: Array<{ a: LegPrint; b: LegPrint; shape: Shape; gap: number; diff: number }> = [];
  for (const g of bySym.values()) {
    g.sort((p, q) => p.tradeMs! - q.tradeMs!);
    for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
      const a = g[i], b = g[j];
      const gap = b.tradeMs! - a.tradeMs!;
      if (gap > TIME_TOL_MS) break;
      if (a.occ === b.occ || a.basis !== b.basis) continue;
      if (!sizesMatch(a.contracts, b.contracts)) { rejected.push({ a: a.occ, b: b.occ, reason: "size" }); continue; }
      const s = shapeOf(a, b);
      if (s.kind == null) { rejected.push({ a: a.occ, b: b.occ, reason: s.reject }); continue; }
      const minMult = Math.min(a.multiple ?? 0, b.multiple ?? 0);
      if (a.multiple == null || b.multiple == null || minMult < BURST_MIN) { rejected.push({ a: a.occ, b: b.occ, reason: "no_burst" }); continue; }
      if ((s.kind === "straddle" || s.kind === "strangle") && a.expiry === etDate(a.tradeMs!)) {
        const spot = a.spot ?? b.spot;
        const atPrice = spot != null && [a, b].some((p) => Math.abs(p.strike - spot) <= AT_PRICE_0DTE_PCT * spot);
        if ((atPrice || spot == null) && minMult < BURST_AT_PRICE_0DTE) { rejected.push({ a: a.occ, b: b.occ, reason: "at_price_0dte" }); continue; }
      }
      cands.push({ a, b, shape: s as Shape, gap, diff: Math.abs(a.contracts - b.contracts) / Math.max(a.contracts, b.contracts) });
    }
  }
  cands.sort((p, q) => Number(p.shape.sides === "unclear") - Number(q.shape.sides === "unclear") || Number(q.a.at === q.b.at && q.a.basis === "read") - Number(p.a.at === p.b.at && p.a.basis === "read") || p.gap - q.gap || p.diff - q.diff);
  const used = new Set<string>();
  const rows: Structure[] = [];
  for (const c of cands) {
    const ka = `${c.a.occ}|${c.a.at}`, kb = `${c.b.occ}|${c.b.at}`;
    if (used.has(ka) || used.has(kb)) continue;
    const r = buildStructure(c.a, c.b, c.shape, c.gap, x.posted, x.today);
    if (r == null) { rejected.push({ a: c.a.occ, b: c.b.occ, reason: "net_outside_width" }); continue; }
    used.add(ka); used.add(kb);
    rows.push(r);
  }
  rows.sort((p, q) => Number(q.face) - Number(p.face) || q.tradeMs - p.tradeMs || q.size - p.size);
  return { rows, rejected };
}

function buildStructure(a: LegPrint, b: LegPrint, shape: Shape, gap: number, posted: ReadonlyMap<string, readonly OiRecord[]>, today: string): Structure | null {
  const day = etDate(Math.min(a.tradeMs!, b.tradeMs!));
  // Leg order.
  let [p, q] = [a, b];
  if (shape.kind === "vertical") [p, q] = a.strike < b.strike ? [a, b] : [b, a];
  else if (shape.kind === "calendar" || shape.kind === "diagonal" || shape.kind === "roll") [p, q] = a.expiry < b.expiry || (a.expiry === b.expiry && a.strike < b.strike) ? [a, b] : [b, a];
  else [p, q] = a.type === "C" ? [a, b] : [b, a];
  const legs: [StructureLeg, StructureLeg] = [legOf(p, posted.get(norm(p.occ)), day), legOf(q, posted.get(norm(q.occ)), day)];
  const size = Math.min(p.contracts, q.contracts);
  let kind = shape.kind;
  const sides = shape.sides;
  // Signs: the leg at the ask held (+1), the leg at the bid written (-1).
  const signs = legs.map((l) => (l.side === "ask" ? 1 : l.side === "bid" ? -1 : 0));
  const prices = legs.every((l) => l.price != null && l.price > 0);
  const net = sides === "unclear" || !prices ? null : Math.round(legs.reduce((s, l, i) => s + signs[i] * (l.price as number), 0) * 100) / 100;
  let width: number | null = null;
  if (kind === "vertical") {
    width = Math.round((legs[1].strike - legs[0].strike) * 100) / 100;
    // A vertical's net lies between nothing and its width: outside it, the two prints were not one spread.
    // Its sign is fixed too: holding the lower-strike call (or the higher-strike put) costs money, the other way round
    // brings it in. A pair priced the impossible way round is two prints, not one spread.
    if (net != null) {
      const debit = (legs[0].type === "C") === (signs[0] === 1);
      if (!(Math.abs(net) > 0 && Math.abs(net) < width) || (net > 0) !== debit) return null;
    }
  }
  const oneExpiry = legs[0].expiry === legs[1].expiry;
  const breakEven = net != null && oneExpiry && kind !== "roll" ? breakEvens(legs, signs) : [];
  const delta = sides === "unclear" || legs.some((l) => l.delta == null) ? null : Math.round(legs.reduce((s, l, i) => s + signs[i] * (l.delta as number), 0) * 100) / 100;
  let oi = structureOi(day, today, legs);
  // A roll: one leg's open interest fell and the other's rose, each by at least half the size.
  let roll: Structure["roll"] = null;
  if (a.type === b.type && sides === "opposite" && oi === "mixed") {
    const fell = legs.find((l) => (l.oi.change ?? 0) <= -OI_CONFIRM_SHARE * size), rose = legs.find((l) => (l.oi.change ?? 0) >= OI_CONFIRM_SHARE * size);
    if (fell && rose && fell !== rose) { kind = "roll"; roll = { from: fell.occ, to: rose.occ }; }
  }
  // Tier points.
  const minMult = Math.min(p.multiple ?? 0, q.multiple ?? 0);
  const sizeDiff = Math.abs(p.contracts - q.contracts) / Math.max(p.contracts, q.contracts);
  const quoteOk = (x: LegPrint) => x.bid != null && x.ask != null && x.ask > x.bid && x.bid >= 0 && (x.ask - x.bid) <= QUOTE_WIDTH_MAX * ((x.ask + x.bid) / 2);
  const sameRead = a.basis === "read" && b.basis === "read" && a.at === b.at;
  const oiPts = roll ? 2 : oi === "rose" ? 2 : 0;
  const points = (minMult >= BURST_AT_PRICE_0DTE ? 2 : minMult >= BURST_MIN ? 1 : 0) + (gap <= TIGHT_GAP_MS ? 1 : 0) + (sizeDiff <= CLOSE_SIZE ? 1 : 0)
    + (quoteOk(p) && quoteOk(q) ? 1 : 0) + (sameRead ? 1 : 0) + oiPts;
  const tier: Tier = points >= 6 && oiPts > 0 ? "A" : points >= 4 ? "B" : "C";
  // The face: clear sides, and open interest that rose or is not posted yet; a roll only once open interest confirms it.
  let why: string | null = null;
  if (sides === "unclear") why = "sides unclear: a leg's last trade was between the bid and ask, or had no quote";
  else if (kind === "roll" && !roll) why = "a roll is shown only after the next day's open interest fell on one leg and rose on the other";
  else if (!roll && oi === "fell") why = "open interest fell on both legs the next day: not an opening";
  else if (!roll && oi === "mixed") why = "open interest rose on one leg and fell on the other, by less than half the size";
  else if (!roll && oi === "flat") why = "open interest did not rise on both legs the next day";
  else if (!roll && oi === "not_read") why = "open interest not read for both legs";
  if (roll) oi = "mixed";
  return {
    id: `${p.occ}|${q.occ}|${Math.min(a.tradeMs!, b.tradeMs!)}`, kind, symbol: a.symbol, day, basis: a.basis, sameRead,
    tradeMs: Math.min(a.tradeMs!, b.tradeMs!), gapMs: gap, legs, size, sides, net,
    dollars: net != null ? Math.abs(net) * size * 100 : null, width, breakEven, delta, oi, roll, tier, points, face: why == null, why,
  };
}

// ── From the stored rows ─────────────────────────────────────────────────────────────────────────────────────

/** One contract_vol_5m row (server/contractVolume.ts). */
export interface RawStep { occ: string; step: number; expiry: string; strike: number; side: OptType; vol: number; last: number | null; bid: number | null; ask: number | null; trade_ms: number | null; delta?: number | null; spot?: number | null }
/** One contract_reads row (server/chainReads.ts): the volume one chain read added to a contract. */
export interface RawRead { occ: string; read_ms: number; expiry: string; strike: number; side: OptType; added: number; last: number | null; bid: number | null; ask: number | null; trade_ms: number | null; delta: number | null; spot: number | null }

const STEP_MS = 5 * 60_000;
const occKey = (occ: string) => String(occ ?? "").replace(/\s+/g, "");

/**
 * The prints the reader pairs. Per-read rows are used for every ET day that has them; the five-minute steps fill the
 * days that do not (the rows started on Dec 14, 2026, and a restart or a quiet ticker leaves gaps). A print's burst
 * multiple is its five-minute step's against the contract's usual step that session, from `history` (each contract's
 * steps with volume by "occ|day"; the steps given are used where history has no entry).
 */
export function legPrints(x: { symbol: string; steps: readonly RawStep[]; reads: readonly RawRead[]; history?: ReadonlyMap<string, ReadonlyArray<{ step: number; vol: number }>> }): LegPrint[] {
  const readDays = new Set(x.reads.map((r) => etDate(r.read_ms)));
  const hist = new Map<string, Array<{ step: number; vol: number }>>();
  for (const [k, v] of x.history ?? new Map()) hist.set(k, v.slice());
  for (const s of x.steps) {
    const k = `${occKey(s.occ)}|${etDate(s.step)}`;
    if (x.history?.has(k)) continue;
    const a = hist.get(k) ?? [];
    if (!a.some((y) => y.step === s.step)) a.push({ step: s.step, vol: s.vol });
    hist.set(k, a);
  }
  const multipleAt = (occ: string, step: number): number | null => {
    const h = hist.get(`${occKey(occ)}|${etDate(step)}`) ?? [];
    const own = h.find((y) => y.step === step);
    if (!own) return null;
    return stepMultiple(own.vol, h.filter((y) => y.step !== step).map((y) => y.vol));
  };
  const out: LegPrint[] = [];
  for (const r of x.reads) {
    const step = Math.floor(r.read_ms / STEP_MS) * STEP_MS;
    out.push({ occ: occKey(r.occ), symbol: x.symbol, expiry: r.expiry, type: r.side, strike: r.strike, basis: "read", at: r.read_ms, step, tradeMs: r.trade_ms, contracts: r.added, price: r.last, bid: r.bid, ask: r.ask, multiple: multipleAt(r.occ, step), delta: r.delta ?? null, spot: r.spot ?? null });
  }
  for (const s of x.steps) {
    if (readDays.has(etDate(s.step))) continue;
    out.push({ occ: occKey(s.occ), symbol: x.symbol, expiry: s.expiry, type: s.side, strike: s.strike, basis: "step", at: s.step, step: s.step, tradeMs: s.trade_ms, contracts: s.vol, price: s.last, bid: s.bid, ask: s.ask, multiple: multipleAt(s.occ, s.step), delta: s.delta ?? null, spot: s.spot ?? null });
  }
  return out;
}

/** The view for a ticker from what the server read (Active Flow and the Structures panel use this one function). */
export function assembleStructures(x: {
  symbol: string; nowMs: number; windowDays: number; sample?: boolean;
  state: "ok" | "not_read"; reason?: string | null; detail?: string | null;
  steps: readonly RawStep[]; reads: readonly RawRead[]; history?: ReadonlyMap<string, ReadonlyArray<{ step: number; vol: number }>>;
  /** Distinct five-minute steps and chain reads read for the ticker in the window. */
  stepsRead: number; readsRead: number;
  posted: ReadonlyMap<string, readonly OiRecord[]> | null;
}): StructuresView {
  const base: StructuresView = { symbol: x.symbol, state: "not_read", reason: x.reason ?? null, detail: x.detail ?? null, rows: [], readsRead: x.readsRead, stepsRead: x.stepsRead, windowDays: x.windowDays, sample: x.sample || undefined, readAtMs: x.nowMs };
  if (x.state === "not_read") return base;
  if (x.stepsRead === 0 && x.readsRead === 0) return { ...base, reason: `no chain read for ${x.symbol} in the last ${x.windowDays} days: nothing on the desk read its option chain during a session` };
  if (x.posted == null) return { ...base, reason: "open interest read failed" };
  const today = etDate(x.nowMs);
  const prints = legPrints(x).filter((p) => p.expiry >= today);
  const rows = readStructures({ prints, posted: x.posted, today }).rows.slice(0, 40);
  return { ...base, state: rows.some((r) => r.face) ? "ok" : "none", reason: null, rows };
}

// ── Words ────────────────────────────────────────────────────────────────────────────────────────────────────

export const KIND_WORDS: Record<StructureKind, string> = {
  vertical: "vertical", calendar: "calendar", diagonal: "diagonal", straddle: "straddle", strangle: "strangle", risk_reversal: "risk reversal", roll: "roll",
};

/** "1.2K each", "850 each". */
export function eachText(n: number): string {
  return n >= 1000 ? `${(Math.round(n / 100) / 10).toFixed(1)}K each` : `${Math.round(n)} each`;
}

const usd = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}K` : `$${Math.round(n)}`);

/** The contracts and date: "730/740C · Dec 19, 2026", "740C · Dec 19 / Jan 16, 2027", "740C/720P · Dec 19, 2026". */
export function structureName(s: Structure): string {
  const [l0, l1] = s.legs;
  if (s.kind === "vertical") return `${strikeText(l0.strike)}/${strikeText(l1.strike)}${l0.type} · ${fullDate(l0.expiry)}`;
  if (s.kind === "calendar") return `${strikeText(l0.strike)}${l0.type} · ${monthDay(l0.expiry)} / ${fullDate(l1.expiry)}`;
  if (s.kind === "roll" && s.roll) {
    const from = s.legs.find((l) => l.occ === s.roll!.from) ?? l0, to = s.legs.find((l) => l.occ === s.roll!.to) ?? l1;
    return `${strikeText(from.strike)}${from.type} ${from.expiry === to.expiry ? "" : `${monthDay(from.expiry)} `}to ${strikeText(to.strike)}${to.type} ${fullDate(to.expiry)}`;
  }
  if (s.kind === "diagonal" || s.kind === "roll") {
    if (l0.expiry === l1.expiry) return `${strikeText(l0.strike)}${l0.type} / ${strikeText(l1.strike)}${l1.type} · ${fullDate(l0.expiry)}`;
    return `${strikeText(l0.strike)}${l0.type} ${monthDay(l0.expiry)} / ${strikeText(l1.strike)}${l1.type} ${fullDate(l1.expiry)}`;
  }
  return `${strikeText(l0.strike)}C/${strikeText(l1.strike)}P · ${fullDate(l0.expiry)}`;
}

/** "inferred vertical", "roll, OI confirmed". */
export function kindText(s: Structure): string {
  if (s.kind === "roll") return s.roll ? "inferred roll, OI confirmed" : "inferred roll, OI not confirmed";
  return `inferred ${KIND_WORDS[s.kind]}${s.sides === "unclear" ? ", sides unclear" : ""}`;
}

/** "SPY 730/740C · Dec 19, 2026 · 1.2K each · inferred vertical · tier B" */
export function structureHeader(s: Structure): string {
  return `${s.symbol} ${structureName(s)} · ${eachText(s.size)} · ${kindText(s)} · tier ${s.tier}`;
}

const SIDE_WORD: Record<PrintSide, string> = { ask: "at ask", bid: "at bid", between: "between", noquote: "no quote" };

/** "730C at ask 1,210 @ 4.20" (the expiry is added when the two legs' expiries differ). */
export function legLine(l: StructureLeg, withDate = false): string {
  return `${strikeText(l.strike)}${l.type}${withDate ? ` ${monthDay(l.expiry)}` : ""} ${SIDE_WORD[l.side]} ${Math.round(l.contracts).toLocaleString("en-US")}${l.price != null ? ` @ ${l.price.toFixed(2)}` : ""}`;
}
export const legLines = (s: Structure) => s.legs.map((l) => legLine(l, s.legs[0].expiry !== s.legs[1].expiry));

/** "paid 3.10 a share (~$372K); width 10.00; break-even 733.10" */
export function netLine(s: Structure): string {
  if (s.net == null) return s.sides === "unclear" ? "net not known: sides unclear" : "net not known: a leg had no price";
  const head = `${s.net > 0 ? "paid" : s.net < 0 ? "received" : "even"} ${Math.abs(s.net).toFixed(2)} a share (~${usd(s.dollars ?? 0)})`;
  const parts = [head];
  if (s.width != null) parts.push(`width ${s.width.toFixed(2)}`);
  if (s.legs[0].expiry !== s.legs[1].expiry) parts.push("break-even depends on volatility");
  else if (s.breakEven.length === 1) parts.push(`break-even ${s.breakEven[0].toFixed(2)}`);
  else if (s.breakEven.length > 1) parts.push(`break-even ${s.breakEven.map((x) => x.toFixed(2)).join(" and ")}`);
  return parts.join("; ");
}

/** "net delta +0.35 a spread: gains as SPY rises" */
export function deltaLine(s: Structure): string {
  const unit = s.kind === "vertical" || s.kind === "calendar" || s.kind === "diagonal" ? "a spread" : "a pair";
  if (s.delta == null) return s.sides === "unclear" ? "net delta not known: sides unclear" : "net delta not known: the chain read carried no delta";
  const d = s.delta;
  const sign = `${d > 0 ? "+" : d < 0 ? "-" : ""}${Math.abs(d).toFixed(2)}`;
  // A straddle or strangle is about the size of the move more than its direction: said first.
  const vol = s.kind === "straddle" || s.kind === "strangle" ? (s.sides === "paid" ? "; gains from a large move either way" : s.sides === "received" ? "; gains if the price stays between the break-evens" : "") : "";
  if (Math.abs(d) < (vol ? 0.15 : 0.05)) return `net delta ${sign} ${unit}: moves little with ${s.symbol} at first${vol}`;
  return `net delta ${sign} ${unit}: gains as ${s.symbol} ${d > 0 ? "rises" : "falls"}${vol}`;
}

/** "OI next day: both rose" */
export function oiChip(s: Structure): string {
  if (s.roll) return "OI next day: old leg fell, new leg rose";
  const w: Record<StructureOi, string> = { rose: "both rose", pending: "pending", fell: "fell", mixed: "mixed", flat: "no rise", not_read: "not read" };
  return `OI next day: ${w[s.oi]}`;
}

/** Which rule paired the legs: per read or per five-minute step. */
export function basisText(s: Structure): string {
  return s.basis === "read" ? (s.sameRead ? "paired by chain read: both legs rose in the same read" : "paired by chain read") : "paired by five-minute step (no per-read rows for that day)";
}

/** The false-positive caveat for each kind (Details). */
export const CAVEATS: Record<StructureKind, string> = {
  vertical: "Vertical: two strikes of one expiry, one at the ask and one at the bid, in matched size within two seconds. Two separate orders can line up this way, most often on busy index options near the price.",
  calendar: "Calendar: one strike in two expiries, opposite sides, matched size. It can also be two unrelated orders, or one holder moving out in time.",
  diagonal: "Diagonal: two expiries and two nearby strikes, opposite sides, matched size. The least certain shape: two separate orders fit it easily.",
  straddle: "Straddle: a call and a put at one strike and expiry, both at the ask (paid) or both at the bid (received). Busy same-day contracts near the price trade together all day, so those need a burst of ten times.",
  strangle: "Strangle: an out-of-the-money call and put of one expiry on the same side. As with a straddle, same-day contracts near the price need a burst of ten times.",
  risk_reversal: "Risk reversal: an out-of-the-money call and put of one expiry on opposite sides, sizes within a tenth. Two unrelated hedges can fit it.",
  roll: "Roll: one leg closed and another opened in matched size. On the face only after the next day's open interest fell on one leg and rose on the other; before that it can be any two trades.",
};
export const NOT_READ_LINE = "Not read: butterflies, condors, ratios and anything with more than two legs; a call and a put of different expiries.";

/** One line per structure for Details and Copy for AI. */
export function structureLine(s: Structure): string {
  return `${etTimeLabel(s.tradeMs)} ${fullDate(s.day)}: ${structureHeader(s)}; legs ${legLines(s).join(" / ")}; ${netLine(s)}; ${deltaLine(s)}; ${oiChip(s)}; ${basisText(s)}; legs ${(s.gapMs / 1000).toFixed(1)} s apart${s.why ? `; Details only: ${s.why}` : ""}`;
}

// ── The view ─────────────────────────────────────────────────────────────────────────────────────────────────

export interface StructuresView {
  symbol: string;
  state: "ok" | "none" | "not_read";
  reason: string | null;
  detail?: string | null;
  rows: Structure[];
  /** Distinct chain reads (or steps) read for the ticker in the window, and how many of each basis. */
  readsRead: number;
  stepsRead: number;
  windowDays: number;
  sample?: boolean;
  readAtMs: number;
}

/** The empty-state sentence, or null when rows are on the face. */
export function structuresStateLine(v: StructuresView): string | null {
  if (v.state === "not_read") return `Structures not read (${v.reason ?? "no reason given"}).`;
  const off = v.rows.filter((r) => !r.face).length;
  if (!v.rows.some((r) => r.face) && off) return `None on the face: ${off} inferred pair${off === 1 ? "" : "s"} did not qualify (Details).`;
  if (!v.rows.length) return `None inferred from ${v.stepsRead.toLocaleString("en-US")} five-minute steps and ${v.readsRead.toLocaleString("en-US")} chain reads.`;
  return null;
}

/** Every Details sentence for the structures block. */
export function structureDetailLines(v: StructuresView): string[] {
  const kinds = Array.from(new Set(v.rows.map((r) => r.kind)));
  return [
    ...STRUCTURE_LIMITS,
    ...STRUCTURE_RULES.map((r) => `${r.name} (${r.value}): ${r.text}.`),
    "Tier: points for a burst of five times (one) or ten times (two), last trades within half a second (one), sizes within 3% (one), both quotes no wider than a tenth of their middle (one), both legs rising in the same chain read (one) and the next day's open interest confirming (two). A: six or more with open interest confirming; B: four or more; C: the rest.",
    ...(kinds.length ? kinds : (Object.keys(CAVEATS) as StructureKind[])).map((k) => CAVEATS[k]),
    NOT_READ_LINE,
    v.detail ? `Read detail: ${v.detail}` : null,
    `Read for ${v.symbol} over ${v.windowDays} days: ${v.readsRead.toLocaleString("en-US")} chain reads with per-read rows and ${v.stepsRead.toLocaleString("en-US")} five-minute steps.`,
    ...v.rows.filter((r) => !r.face).map((r) => `Details only: ${structureLine(r)}`),
  ].filter((x): x is string => !!x);
}

// ── A set of names together (the Mag 7 panel, R-W10) ─────────────────────────────────────────────────────────

export const SPREADS_TITLE = "Inferred spreads";
export const SPREADS_FACE_ROWS = 3;
export const SPREADS_LISTED = 12;
export interface SpreadSet {
  state: "ok" | "none" | "not_read";
  /** Every name's structures that qualify for a face, largest dollars first; one with no net price last. */
  rows: Structure[];
  names: Array<{ symbol: string; state: StructuresView["state"]; reason: string | null; found: number }>;
  windowDays: number; readAtMs: number; sample?: boolean;
}
/** Several names' views as one list. A name that was not read keeps its reason and is never counted as having none. */
export function spreadSet(views: readonly StructuresView[], nowMs: number): SpreadSet {
  const rows = views.flatMap((v) => v.rows.filter((r) => r.face)).sort((a, b) => (b.dollars ?? -1) - (a.dollars ?? -1) || b.tradeMs - a.tradeMs || a.id.localeCompare(b.id));
  const names = views.map((v) => ({ symbol: v.symbol, state: v.state, reason: v.reason, found: v.rows.filter((r) => r.face).length }));
  return { state: rows.length ? "ok" : names.every((n) => n.state === "not_read") ? "not_read" : "none", rows, names, windowDays: views[0]?.windowDays ?? 0, readAtMs: nowMs, ...(views.some((v) => v.sample) ? { sample: true } : {}) };
}
/** The line in place of rows, or null when there are some. Four words at most: the card is near its budget, and the reasons are in Details. */
export function spreadsStateLine(s: SpreadSet | null, failed = false): string | null {
  if (!s) return `${SPREADS_TITLE}: ${failed ? "not read" : "being read"}.`;
  if (s.state === "ok") return null;
  // None found while a name was not read is not "none".
  return `${SPREADS_TITLE}: ${s.state === "not_read" ? "not read" : s.names.some((n) => n.state === "not_read") ? "partly read" : "none"}.`;
}
/** The Details lines: what was read by name, every spread listed, and what the data cannot say. */
export function spreadsDetailLines(s: SpreadSet | null, failed = false): string[] {
  if (!s) return [failed ? `${SPREADS_TITLE}: not read, because the request failed.` : spreadsStateLine(null)!];
  const miss = s.names.filter((n) => n.state === "not_read");
  return [
    `${SPREADS_TITLE}, last ${s.windowDays} days, from the chain reads already stored: ${s.names.filter((n) => n.state !== "not_read").map((n) => `${n.symbol} ${n.found}`).join(", ") || "no name read"}.`,
    ...(miss.length ? [`Not read: ${miss.map((n) => `${n.symbol} (${n.reason ?? "no reason given"})`).join("; ")}.`] : []),
    ...s.rows.slice(0, SPREADS_LISTED).map(structureLine),
    ...(s.rows.length > SPREADS_LISTED ? [`${s.rows.length - SPREADS_LISTED} smaller ones are not listed.`] : []),
    ...STRUCTURE_LIMITS, NOT_READ_LINE,
  ];
}
