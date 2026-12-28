// server/heldBuild.ts
//
// One build at a time per key, held for a while once it is done. The hold starts when the build finishes: a build that
// needs longer than the hold (a first Game plan takes 25 to 55 seconds) would otherwise be old as soon as it was ready
// and be built again for the next request. Requests that come while a build runs share it.
//
// A build that never ends is given up at `deadlineMs`: everyone waiting gets the reason and the next request starts a
// new build. What the abandoned build returns later is dropped, so it cannot replace a newer result. A failed build is
// not held, nor is a result `keep` turns down (one that says it could not be read): the next request builds again.
export interface HeldBuildOptions<V> {
  holdMs: number;
  /** Longer than the slowest normal build. */
  deadlineMs: number;
  keep?: (value: V) => boolean;
  clock?: () => number;
}

export function heldBuild<K, V>({ holdMs, deadlineMs, keep = () => true, clock = Date.now }: HeldBuildOptions<V>) {
  const held = new Map<K, { at: number; value: V }>();
  const busy = new Map<K, Promise<V>>();
  return (key: K, build: () => Promise<V>): Promise<V> => {
    const hit = held.get(key);
    if (hit && clock() - hit.at < holdMs) return Promise.resolve(hit.value);
    const running = busy.get(key);
    if (running) return running;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`the build did not finish in ${Math.round(deadlineMs / 1000)} seconds`)), deadlineMs);
    });
    const p = (async () => {
      try {
        // Held only from here, after the race: a result that comes after the deadline never reaches the map.
        // The build starts at once; inside a promise, so that one which throws straight away is a rejection like any
        // other. Thrown here, it would clear `busy` before the line below files it, and be "running" for good.
        const value = await Promise.race([new Promise<V>((done) => done(build())), deadline]);
        if (keep(value)) held.set(key, { at: clock(), value });
        return value;
      } finally {
        clearTimeout(timer);
        busy.delete(key);
      }
    })();
    busy.set(key, p);
    return p;
  };
}
