// A card whose read came back empty for a passing reason asks again soon, a few times.
//
// Seen live 2026-12-04, 8:14 PM ET, just after a server restart: the feed's own request allowance was spent
// for a minute, every ticker card said "self-throttle (100 requests/min); no cached Schwab response", and
// each then waited its normal five minutes before asking again, so the page stayed empty. A passing reason
// is one the server words as throttled, uncached or "just now"; a lasting one (no listed options, too few
// bars) is not asked again early. The quick asks are capped per card so an outage is not hammered. Pure.

export const SOON_MS = 25_000;
export const SOON_TRIES = 6;

const PASSING = /self-throttle|no cached|just now|schwab_unavailable|rate limit|timed out|temporar/i;

/** True when the reason reads as passing. No reason at all (a failed request) counts as passing. */
export function passingReason(reason: string | null | undefined): boolean {
  return reason == null || reason === "" || PASSING.test(reason);
}

/** How long to wait before the next ask: soon while the read is empty for a passing reason and tries remain. */
export function nextAskMs(i: { read: boolean; reason?: string | null; asks: number; normalMs: number }): number {
  if (i.read) return i.normalMs;
  return passingReason(i.reason) && i.asks < SOON_TRIES ? SOON_MS : i.normalMs;
}
