/**
 * flowAlerts.ts: pure helpers for the client-side Flow Alerts panel.
 *
 * Alert ids are deterministic (type, symbol, strike, side), so the same
 * condition is the same alert on every poll: WALL (open interest is fixed all
 * day), HEAVY STRIKE (cumulative day volume) and UNUSUAL_VOL used to get a
 * random id each 30-second poll and were re-added as "new" events, filling
 * the list with copies of three facts and inflating the high-severity count.
 */
export type FlowAlertType = "UNUSUAL_VOL" | "BLOCK" | "MAGNET" | "PC_SHIFT" | "WALL";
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
    byId.set(a.id, { ...old, message: a.message, severity: a.severity, split: a.split ?? old.split, ts: rank[a.severity] > rank[old.severity] ? a.ts : old.ts });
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
