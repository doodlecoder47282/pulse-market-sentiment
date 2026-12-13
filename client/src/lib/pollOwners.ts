// client/src/lib/pollOwners.ts
//
// One poll per request, however many cards watch it (HMDI-3 part 4). Two Heatseeker cards on one Workspace board
// each observe the same react-query key; react-query gives every observer its own timer, so two cards on the same
// ticker would ask Schwab's chain twice every 5 seconds. Each observer joins here under its request's key: the first
// to join owns the poll (it alone sets a refetch interval) and the rest read the same cache; when the owner leaves,
// the next in line takes over. No React here, so the rule is checked on its own (tests/quant/heat-stack.test.ts).
const holders = new Map<string, symbol[]>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function subscribePolls(cb: () => void): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}
/** Join the watchers of `key` (once: a second join by the same watcher changes nothing). */
export function joinPoll(key: string, who: symbol): void {
  const list = holders.get(key) ?? [];
  if (list.includes(who)) return;
  holders.set(key, [...list, who]);
  emit();
}
export function leavePoll(key: string, who: symbol): void {
  const list = holders.get(key);
  if (!list || !list.includes(who)) return;
  const next = list.filter((x) => x !== who);
  if (next.length) holders.set(key, next); else holders.delete(key);
  emit();
}
/** The watcher that polls `key`: the one that has been watching longest; null when nobody watches. */
export function pollOwner(key: string): symbol | null {
  return holders.get(key)?.[0] ?? null;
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
