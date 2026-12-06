// Which coin gets the next holder-concentration read, and when a late read may be counted. Pure.
//
// Found 2026-12-06 on the live record: of 1,618 first signals with a known outcome, none had the top-10
// holder share recorded. Two causes in the reading order, both fixed here:
//   1. One indexed read is allowed per pass, and a coin that missed it waited 30 minutes for the next try.
//      A new coin's story is mostly over by then.
//   2. A share read after the signal was written stayed on the card and never reached the signal's row.
// So a coin the desk has listed and whose share is unread goes to the front, is retried within minutes for a
// bounded number of tries, and a share read late is written to the row with the time it was read. Whether a
// late read may be counted against the outcome is decided by holdersUsable, on the same rule as the tape.

/** A listed coin with an unread share is retried this soon... */
export const HOLDER_FAST_RETRY_MS = 2 * 60_000;
/** ...up to this many reads, then at the normal pace. */
export const HOLDER_FAST_TRIES = 6;
/** A share read later than this after the signal, or at or after the coin's sampled peak, is not counted. */
export const HOLDER_MAX_MINUTES = 15;

export interface HolderQueueItem {
  securityCheckedAt: number | null;
  authorityActive: boolean;
  top10Pct: number | null;
  /** The desk has this coin on its list now (ENTER or WATCH). */
  listed: boolean;
  /** Holder reads tried for this coin so far (this process). */
  tries: number;
  score: number | null;
}

const waitingListed = (c: HolderQueueItem) => c.listed && c.top10Pct == null;

/**
 * True when the coin is due a security read now. `slowRetryMs` is the rule book's normal retry.
 * The fast retry exists to get the holder share, so it applies only while the holder read can be made
 * (`indexedAvailable`): during a rate-limit back-off a retry would spend a request and learn nothing.
 */
export function holderReadDue(c: HolderQueueItem, nowMs: number, slowRetryMs: number, indexedAvailable: boolean): boolean {
  if (c.securityCheckedAt == null) return true;
  const since = nowMs - c.securityCheckedAt;
  if (c.authorityActive && since > slowRetryMs) return true;
  if (c.top10Pct != null) return false;
  if (indexedAvailable && waitingListed(c) && c.tries < HOLDER_FAST_TRIES) return since > HOLDER_FAST_RETRY_MS;
  return since > slowRetryMs;
}

/**
 * Which of the due coins a pass reads, as indexes into `due`. One slot goes to the listed coin that has
 * waited on its share with the fewest tries; the rest go to coins never checked (a new coin's mint and
 * freeze authority must not wait behind retries), best score first, then to whatever else is due.
 */
export function holderPassPicks(due: readonly HolderQueueItem[], slots: number): number[] {
  const idx = due.map((_, i) => i);
  const byScore = (a: number, b: number) => (due[b].score ?? 0) - (due[a].score ?? 0);
  const waiting = idx.filter((i) => waitingListed(due[i]) && due[i].securityCheckedAt != null).sort((a, b) => due[a].tries - due[b].tries || byScore(a, b));
  const picks: number[] = waiting.slice(0, 1);
  const rest = idx.filter((i) => !picks.includes(i)).sort((a, b) => {
    const na = due[a].securityCheckedAt == null ? 0 : 1, nb = due[b].securityCheckedAt == null ? 0 : 1;
    return na - nb || byScore(a, b);
  });
  for (const i of rest) { if (picks.length >= slots) break; picks.push(i); }
  return picks.slice(0, Math.max(0, slots));
}

const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);

/**
 * The recorded top-10 share, when it may be compared with the outcome: read with the signal (no read time on
 * the row), or read within HOLDER_MAX_MINUTES of it and before the coin's sampled peak. A share read after
 * the move already reflects who sold into it.
 */
/** The share only when it was on the row as the signal was written: what a decision at the signal could have used. */
export function holdersAtSignal(features: unknown): number | null {
  const f = (features ?? {}) as Record<string, unknown>;
  return num(f.top10ReadAt) == null ? num(f.top10Pct) : null;
}

export function holdersUsable(features: unknown, detectedAt: number, peakAt: number | null | undefined): number | null {
  const f = (features ?? {}) as Record<string, unknown>;
  const pct = num(f.top10Pct);
  if (pct == null) return null;
  const readAt = num(f.top10ReadAt);
  if (readAt == null) return pct;
  if (readAt - detectedAt > HOLDER_MAX_MINUTES * 60_000) return null;
  if (peakAt != null && Number.isFinite(peakAt) && readAt >= peakAt) return null;
  return pct;
}
