// server/enginePasses.ts
//
// Which request-heavy engines are in a pass right now: the whale scan (server/flowAlertEngine.ts, its Discord alerts)
// and the flow collector (server/flowCollector.ts, a burst of chain requests every five minutes). The Big orders
// scanner (server/bigOrders.ts) sends nothing while either is in a pass, so it never makes them wait for a request
// slot or fall back to a stale chain. Pure bookkeeping: no request, no timer.

export type EngineName = "whale" | "collector";
/** Start times of the passes under way, per engine (two passes of one engine can overlap). */
const since = new Map<EngineName, number[]>();
/** A pass that has not ended after this long is treated as ended (a crash inside it must not stop the scanner for good). */
export const PASS_STALE_MS = 5 * 60_000;

export function beginPass(name: EngineName, nowMs = Date.now()): void { const a = since.get(name) ?? []; a.push(nowMs); since.set(name, a); }
export function endPass(name: EngineName): void { const a = since.get(name); if (a) { a.shift(); if (!a.length) since.delete(name); } }
/** The engines in a pass now. */
export function enginesInPass(nowMs = Date.now()): EngineName[] {
  return Array.from(since.entries()).filter(([, a]) => a.some((t) => nowMs - t < PASS_STALE_MS)).map(([n]) => n);
}
/** Run `fn` as one pass of `name`. */
export async function inPass<T>(name: EngineName, fn: () => Promise<T>): Promise<T> {
  beginPass(name);
  try { return await fn(); } finally { endPass(name); }
}
