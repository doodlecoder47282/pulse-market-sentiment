// server/heldBuild.ts
//
// One build at a time per key, held for a while once it is done. The hold starts when the build finishes: a build that
// needs longer than the hold (a first Game plan takes 25 to 55 seconds) would otherwise be old as soon as it was ready
// and be built again for the next request. Requests that come while a build runs share it. A failed build is not held.
export function heldBuild<K, V>(holdMs: number, clock: () => number = Date.now) {
  const held = new Map<K, { at: number; value: V }>();
  const busy = new Map<K, Promise<V>>();
  return (key: K, build: () => Promise<V>): Promise<V> => {
    const hit = held.get(key);
    if (hit && clock() - hit.at < holdMs) return Promise.resolve(hit.value);
    const running = busy.get(key);
    if (running) return running;
    const p = (async () => {
      const value = await build();
      held.set(key, { at: clock(), value });
      return value;
    })().finally(() => { busy.delete(key); });
    busy.set(key, p);
    return p;
  };
}
