// server/inflightShare.ts
//
// Identical Schwab requests already on the wire share one call (server/schwab.ts schwabFetchMeta). A caller with an
// age limit (getQuotes maxAgeMs: the Chart tab's direction call reads a quote no older than 20 seconds) joins a
// shared call only when its answer is fresh enough. When the shared answer is older (a cached copy, or a stale copy
// served after a failed refresh), the follow-up call is itself shared under its own key, so several such callers
// waiting at once make one more request between them, not one each. Pure: no imports, no I/O.

export interface Freshened { freshness: { asOfMs: number } | null }

/** The key a follow-up call is shared under. */
export const freshKey = (key: string): string => `${key}|fresh`;

/**
 * `run` makes the call. Without `maxAgeMs` this is the plain sharing rule: join the call on the wire, else start
 * one. With it: join the call on the wire and keep its answer when no older than `maxAgeMs`; otherwise join (or
 * start) the one follow-up call for that key.
 */
export async function shareInflight<T extends Freshened>(
  inflight: Map<string, Promise<T>>, key: string, run: () => Promise<T>, maxAgeMs?: number, now: () => number = Date.now,
): Promise<T> {
  const start = (k: string): Promise<T> => {
    const p = run().finally(() => { if (inflight.get(k) === p) inflight.delete(k); });
    inflight.set(k, p);
    return p;
  };
  if (maxAgeMs == null) return inflight.get(key) ?? start(key);
  const shared = inflight.get(key);
  if (!shared) return start(key);
  const r = await shared;
  if (r.freshness == null || now() - r.freshness.asOfMs <= maxAgeMs) return r;
  return inflight.get(freshKey(key)) ?? start(freshKey(key));
}
