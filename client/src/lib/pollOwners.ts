// client/src/lib/pollOwners.ts
//
// One poll per request, however many cards watch it (HMDI-3 part 4). Two Heatseeker cards on one Workspace board
// each observe the same react-query key; react-query gives every observer its own timer, so two cards on the same
// ticker would ask Schwab's chain twice every 5 seconds. Each observer joins here under its request's key: the first
// to join owns the poll (it alone sets a refetch interval) and the rest read the same cache; when the owner leaves,
// the next in line takes over. No React here, so the rule is checked on its own (tests/quant/heat-stack.test.ts).
//
// A watcher can also claim its place while it is being drawn (claimPoll, HMDI-3 part 5), before its effect joins: the
// answer to "do I poll?" is then right on the first draw, so no card is drawn a second time just to learn that another
// card polls. Places are kept in the order they were claimed. A claim that is never joined (a draw React threw away)
// stops counting after CLAIM_MS, and the watchers are told so the next in line takes over.
const holders = new Map<string, symbol[]>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** How long a claim counts without being joined (a draw that was committed joins within the same frame). */
export const CLAIM_MS = 5_000;
// Each watcher's place in line for a request (lower first), and the claims not joined yet with when they were made.
const places = new Map<string, Map<symbol, number>>();
const claims = new Map<string, Map<symbol, number>>();
let seq = 0;
const placeOf = (key: string, who: symbol): number => {
  let m = places.get(key);
  if (!m) { m = new Map(); places.set(key, m); }
  let n = m.get(who);
  if (n === undefined) { n = ++seq; m.set(who, n); }
  return n;
};
const forget = (key: string, who: symbol): void => {
  const m = places.get(key);
  if (m) { m.delete(who); if (!m.size) places.delete(key); }
  const c = claims.get(key);
  if (c) { c.delete(who); if (!c.size) claims.delete(key); }
};

export function subscribePolls(cb: () => void): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}
/**
 * Claim a place among the watchers of `key` while drawing, before the effect that joins. Nobody is told (a later
 * claim never changes who polls). Joined already, or claimed already: nothing changes.
 */
export function claimPoll(key: string, who: symbol, nowMs: number = Date.now()): void {
  if (holders.get(key)?.includes(who)) return;
  let c = claims.get(key);
  if (!c) { c = new Map(); claims.set(key, c); }
  if (c.has(who)) return;
  placeOf(key, who);
  c.set(who, nowMs);
  // Never joined (the draw was thrown away): once it stops counting, tell the watchers so the next in line polls.
  if (typeof setTimeout === "function") {
    const t = setTimeout(() => { if (claims.get(key)?.has(who)) { forget(key, who); emit(); } }, CLAIM_MS + 50);
    (t as unknown as { unref?: () => void }).unref?.();
  }
}
/** Join the watchers of `key` (once: a second join by the same watcher changes nothing), at the place it claimed. */
export function joinPoll(key: string, who: symbol): void {
  const list = holders.get(key) ?? [];
  if (list.includes(who)) return;
  const at = placeOf(key, who);
  const c = claims.get(key);
  if (c) { c.delete(who); if (!c.size) claims.delete(key); }
  const m = places.get(key)!;
  holders.set(key, [...list, who].sort((a, b) => (m.get(a) ?? at) - (m.get(b) ?? at)));
  emit();
}
export function leavePoll(key: string, who: symbol): void {
  const list = holders.get(key);
  if (!list || !list.includes(who)) { forget(key, who); return; }
  const next = list.filter((x) => x !== who);
  if (next.length) holders.set(key, next); else holders.delete(key);
  forget(key, who);
  emit();
}
/** The watcher that polls `key`: the first in line among those watching and those drawing now; null when nobody is. */
export function pollOwner(key: string, nowMs: number = Date.now()): symbol | null {
  const m = places.get(key);
  let best: symbol | null = holders.get(key)?.[0] ?? null;
  const c = claims.get(key);
  if (c && m) for (const [who, at] of c) {
    if (nowMs - at > CLAIM_MS) continue;
    if (best === null || (m.get(who) ?? Infinity) < (m.get(best) ?? Infinity)) best = who;
  }
  return best;
}
/** Whether `who` polls `key`: it is the owner, or nobody watches the request yet (the first to ask takes it). */
export function pollOwns(key: string, who: symbol): boolean {
  const owner = pollOwner(key);
  return owner === null || owner === who;
}
/** How many watch `key` (for the tests). */
export function pollWatchers(key: string): number {
  return holders.get(key)?.length ?? 0;
}
