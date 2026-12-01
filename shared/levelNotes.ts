/**
 * levelNotes.ts: which of the Today card's notes must be on the card and which can sit one tap away.
 *
 * The with-volume comparison goes on the card when counting the day's trading moves the ceiling, the floor
 * or the turning point by at least WITH_VOLUME_SHOW_PTS (10: the distance the level record already uses for
 * "away" and "through"), or names a level where the served reading has none (or the reverse): that is doubt
 * about the very levels the card names (2026-11-30: a turning point 50 points apart). The comparison is only
 * printed when there is trading to compare with (in session, or a last-session volume), so the rule cannot
 * fire where the card would have nothing to say.
 */
export const WITH_VOLUME_SHOW_PTS = 10;
export const UNPRICED_SHOW_SHARE = 0.2;

type Three = { ceiling: number | null; floor: number | null; turningPoint: number | null };

export function withVolumeGapMatters(served: Three, withVolume: Three | null | undefined, comparable: boolean, pts: number = WITH_VOLUME_SHOW_PTS): boolean {
  if (!withVolume || !comparable) return false;
  const far = (a: number | null, b: number | null) => (a == null || b == null ? a !== b : Math.abs(a - b) >= pts);
  return far(served.ceiling, withVolume.ceiling) || far(served.floor, withVolume.floor) || far(served.turningPoint, withVolume.turningPoint);
}

/** The count of contracts with no usable gamma, when at least a fifth had none; null otherwise. The count is of
 *  contracts whose gamma is not a positive number (server/odteForward.ts): no implied volatility, or a gamma that
 *  rounds to nothing far from the price late on expiry day. It claims no consequence for the levels. */
export function unpricedNote(priced: number | null | undefined, unpriced: number | null | undefined, share: number = UNPRICED_SHOW_SHARE): string | null {
  const p = priced ?? 0, u = unpriced ?? 0;
  if (u <= 0 || p + u <= 0 || u / (p + u) < share) return null;
  return `${u.toLocaleString("en-US")} of ${(p + u).toLocaleString("en-US")} contracts in this expiry had no usable gamma (no implied volatility, or too far from the price to count this close to expiry).`;
}
