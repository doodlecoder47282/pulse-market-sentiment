/**
 * flowAlerts.ts: pure helpers for the client-side Flow Alerts panel.
 *
 * Alert ids are deterministic (type, symbol, strike, side), so the same
 * condition is the same alert on every poll: WALL (open interest is fixed all
 * day), HEAVY STRIKE (cumulative day volume) and UNUSUAL_VOL used to get a
 * random id each 30-second poll and were re-added as "new" events, filling
 * the list with copies of three facts and inflating the high-severity count.
 */
import { HIT_MIN_STEP } from "./flowRead";

export type FlowAlertType = "CONTRACT" | "UNUSUAL_VOL" | "BLOCK" | "MAGNET" | "PC_SHIFT" | "WALL";
export type AlertSeverity = "low" | "med" | "high";

export interface FlowAlert {
  id: string;
  ts: number;
  type: FlowAlertType;
  symbol: string;
  strike?: number;
  expiry?: string;
  side?: "C" | "P";
  message: string;
  severity: AlertSeverity;
  /** Heavy strike: calls and puts on the strike across every expiry, and the two expiries with the most volume. */
  split?: HeavySplit;
  /** One contract (type CONTRACT): its volume today and its open interest from the prior close. */
  contract?: { volume: number; oi: number | null; heavy: boolean; wall: boolean };
}

export interface HeavySplit { call: number; put: number; expiries: Array<{ expiry: string; volume: number }> }

/** A heavy strike: at least this many contracts today on one strike, every expiry added. */
export const HEAVY_STRIKE_MIN = 2000;
export const HEAVY_STRIKE_HIGH = 5000;

type ExpMap = Record<string, Record<string, Array<{ totalVolume?: number | null }>>>;

/**
 * Heavy strikes from one chain (Schwab's callExpDateMap / putExpDateMap): each strike's day volume with every expiry
 * added, split into calls and puts, with the two expiries that carry the most. The strike is the chain's own key
 * parsed as a number (552.5 stays 552.5). Pure.
 */
export function heavyStrikes(callMap: ExpMap, putMap: ExpMap, min: number = HEAVY_STRIKE_MIN): Array<{ strike: number; total: number; split: HeavySplit }> {
  const by = new Map<number, { call: number; put: number; exp: Map<string, number> }>();
  const add = (map: ExpMap, side: "call" | "put") => {
    for (const expKey of Object.keys(map ?? {})) {
      const expiry = expKey.split(":")[0];
      for (const k of Object.keys(map[expKey] ?? {})) {
        const strike = parseFloat(k);
        if (!Number.isFinite(strike)) continue;
        const vol = (map[expKey][k] ?? []).reduce((n, c) => n + (Number.isFinite(c?.totalVolume as number) ? Number(c.totalVolume) : 0), 0);
        if (!(vol > 0)) continue;
        const b = by.get(strike) ?? { call: 0, put: 0, exp: new Map<string, number>() };
        b[side] += vol;
        b.exp.set(expiry, (b.exp.get(expiry) ?? 0) + vol);
        by.set(strike, b);
      }
    }
  };
  add(callMap, "call"); add(putMap, "put");
  const out: Array<{ strike: number; total: number; split: HeavySplit }> = [];
  for (const [strike, b] of by) {
    const total = b.call + b.put;
    if (total < min) continue;
    const expiries = Array.from(b.exp.entries()).map(([expiry, volume]) => ({ expiry, volume })).sort((x, y) => y.volume - x.volume || (x.expiry < y.expiry ? -1 : 1)).slice(0, 2);
    out.push({ strike, total, split: { call: b.call, put: b.put, expiries } });
  }
  return out.sort((a, b) => b.total - a.total);
}

// ── Grouped per contract (master list S8) ───────────────────────────────────────────────────────────────────────
// "All alerts" repeated a line per strike and per kind: a strike heavy today with a wall on it was two rows, its calls and
// puts a third, and none named an expiry. A contract that is heavy, or holds a wall of open interest, is now one row with
// both facts. Strikes that only reach a threshold with every expiry added together stay, in one folded group.

/** Open interest of one contract, or of one strike with every expiry added, that counts as a wall. */
export const WALL_MIN = 10_000;
export const wallSeverity = (oi: number): AlertSeverity => (oi >= 50_000 ? "high" : oi >= 25_000 ? "med" : "low");
export const CONTRACT_ROWS_MAX = 20;

/** The contracts of one chain that are heavy today or hold a wall, one alert each, the busiest first. Pure. */
export function contractAlerts(callMap: Record<string, any>, putMap: Record<string, any>, symbol: string, ts: number): FlowAlert[] {
  const out: FlowAlert[] = [];
  for (const [side, map] of [["C", callMap], ["P", putMap]] as const) for (const ek of Object.keys(map ?? {})) for (const sk of Object.keys(map[ek] ?? {})) {
    const strike = parseFloat(sk), expiry = ek.split(":")[0];
    if (!Number.isFinite(strike)) continue;
    let volume = 0, oi: number | null = null;
    for (const c of map[ek][sk] ?? []) { if (Number.isFinite(c?.totalVolume)) volume += Number(c.totalVolume); if (Number.isFinite(c?.openInterest)) oi = (oi ?? 0) + Number(c.openInterest); }
    const heavy = volume >= HEAVY_STRIKE_MIN, wall = oi != null && oi >= WALL_MIN;
    if (!heavy && !wall) continue;
    const sev: AlertSeverity = volume >= HEAVY_STRIKE_HIGH ? "high" : heavy ? "med" : "low", ws = wall ? wallSeverity(oi!) : "low";
    const rank = { low: 0, med: 1, high: 2 } as const, n = (v: number) => v.toLocaleString("en-US");
    out.push({
      id: `${alertKey("CONTRACT", symbol, strike, side)}:${expiry}`, ts, type: "CONTRACT", symbol, strike, side, expiry, severity: rank[sev] >= rank[ws] ? sev : ws,
      contract: { volume, oi, heavy, wall },
      message: `${n(volume)} contracts today, every trade added (not one print); ${oi != null ? `${n(oi)} open at the prior close` : "open interest not read"}`,
    });
  }
  return out.sort((a, b) => b.contract!.volume - a.contract!.volume || (b.contract!.oi ?? 0) - (a.contract!.oi ?? 0)).slice(0, CONTRACT_ROWS_MAX);
}

/** The strike alerts no contract row already covers: heavy or walled only with every expiry added. */
export function strikeOnly(strikes: readonly FlowAlert[], contracts: readonly FlowAlert[]): FlowAlert[] {
  const heavy = new Set(contracts.filter((c) => c.contract!.heavy).map((c) => c.strike)), wall = new Set(contracts.filter((c) => c.contract!.wall).map((c) => `${c.strike}${c.side}`));
  return strikes.filter((a) => (a.type === "BLOCK" ? !heavy.has(a.strike) : a.type === "WALL" ? !wall.has(`${a.strike}${a.side}`) : true));
}

export function alertKey(type: string, symbol: string, strike: number | undefined, side: string | undefined): string {
  return `${type}:${symbol}:${strike ?? "x"}:${side ?? "x"}`;
}

/** Merge a poll's alerts into the list: a known key is updated in place
 *  (message, severity; ts kept from its first appearance unless the severity
 *  rose), a new key is prepended. */
export function mergeAlerts(prev: FlowAlert[], incoming: FlowAlert[], cap = 30): FlowAlert[] {
  const rank = { low: 0, med: 1, high: 2 } as const;
  const byId = new Map(prev.map((a) => [a.id, a] as const));
  const fresh: FlowAlert[] = [];
  for (const a of incoming) {
    const old = byId.get(a.id);
    if (!old) { fresh.push(a); continue; }
    byId.set(a.id, { ...old, message: a.message, severity: a.severity, split: a.split ?? old.split, contract: a.contract ?? old.contract, ts: rank[a.severity] > rank[old.severity] ? a.ts : old.ts });
  }
  return [...fresh, ...prev.map((a) => byId.get(a.id) ?? a)].slice(0, cap);
}

/**
 * Which of a poll's alerts to show given what the user dismissed (id -> severity at dismissal).
 * A dismissed standing condition (WALL, HEAVY STRIKE, UNUSUAL_VOL, BLOCK: fixed or cumulative all day) stays
 * hidden, because its id is the same on every poll; it returns only if its severity has risen since.
 * A PC_SHIFT is an event between two polls with one id per symbol, so a dismissal never hides a later one.
 */
export function afterDismissal(incoming: FlowAlert[], dismissed: Map<string, AlertSeverity>): FlowAlert[] {
  const rank = { low: 0, med: 1, high: 2 } as const;
  return incoming.filter((a) => {
    if (a.type === "PC_SHIFT") return true;
    const was = dismissed.get(a.id);
    if (was == null) return true;
    if (rank[a.severity] > rank[was]) { dismissed.delete(a.id); return true; }
    return false;
  });
}

// ── Abnormal only (owner review, Dec 20, 2026, R-S7 and R-W3) ───────────────────────────────────────────────────
// "Flow alerts are mostly same-day and all carry the same time. He wants abnormal flow only: the same contract hit again
// and again with price not yet there." A hit is a five-minute step that added HIT_MIN_STEP (1,000) contracts or more to
// one contract (shared/flowRead.ts heavySteps); the default view lists contracts hit at least ABNORMAL_MIN_HITS times
// today whose strike the price has not reached (a call's strike above the price, a put's below it). Each row carries its
// own times: its first and last hit. Everything else is behind the "All alerts" filter.


export const ABNORMAL_MIN_HITS = 2;

export interface ContractSteps {
  occ: string; side: "C" | "P"; strike: number; expiry: string; volume: number; premium: number;
  steps: ReadonlyArray<{ step: number; volume: number }>;
}
export interface AbnormalHit {
  occ: string; side: "C" | "P"; strike: number; expiry: string;
  /** Five-minute steps today of HIT_MIN_STEP contracts or more. */
  hits: number;
  /** Start of the first and the last such step, epoch ms. */
  firstMs: number; lastMs: number;
  /** Contracts in those steps, and the day's volume. */
  hitVolume: number; volume: number; premium: number;
  /** How far the price is from the strike, as a share of the price (positive: not reached yet). */
  awayPct: number;
}

/**
 * The abnormal-only list: each contract (once, from any of the lists) hit at least `minHits` times today with the
 * price short of its strike. Most hits first, then the latest hit, then dollars. Pure.
 */
export function abnormalHits(lists: ReadonlyArray<ReadonlyArray<ContractSteps>>, spot: number | null | undefined, minHits = ABNORMAL_MIN_HITS): AbnormalHit[] {
  if (spot == null || !Number.isFinite(spot) || spot <= 0) return [];
  const seen = new Set<string>();
  const out: AbnormalHit[] = [];
  for (const list of lists) for (const c of list) {
    const key = c.occ.replace(/\s+/g, "");
    if (seen.has(key)) continue;
    seen.add(key);
    const heavy = c.steps.filter((s) => s.volume >= HIT_MIN_STEP).sort((a, b) => a.step - b.step);
    if (heavy.length < minHits) continue;
    const away = c.side === "C" ? (c.strike - spot) / spot : (spot - c.strike) / spot;
    if (!(away > 0)) continue;
    out.push({
      occ: c.occ, side: c.side, strike: c.strike, expiry: c.expiry, hits: heavy.length,
      firstMs: heavy[0].step, lastMs: heavy[heavy.length - 1].step,
      hitVolume: heavy.reduce((a, s) => a + s.volume, 0), volume: c.volume, premium: c.premium, awayPct: away,
    });
  }
  return out.sort((a, b) => b.hits - a.hits || b.lastMs - a.lastMs || b.premium - a.premium);
}

/** The gate in one line, for the card and Details. */
export const ABNORMAL_RULE = `the same contract hit in ${ABNORMAL_MIN_HITS} or more five-minute steps today (${HIT_MIN_STEP.toLocaleString("en-US")} contracts or more in each) while the price has not reached its strike`;
