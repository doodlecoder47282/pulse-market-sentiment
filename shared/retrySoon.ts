// A card whose read came back empty for a passing reason asks again soon, a few times.
//
// Seen live 2026-12-04, 8:14 PM ET, just after a server restart: the feed's own request allowance was spent
// for a minute, every ticker card said "self-throttle (100 requests/min); no cached Schwab response", and
// each then waited its normal five minutes before asking again, so the page stayed empty. A passing reason
// is one the server words as throttled, uncached or "just now"; a lasting one (no listed options, too few
// bars) is not asked again early. The quick asks are capped per card so an outage is not hammered. Pure.

export const SOON_MS = 25_000;
export const SOON_TRIES = 6;

const PASSING = /self-throttle|no cached|just now|schwab_unavailable|rate limit|timed out|temporar|history error|no price for the ticker/i;
/** Reasons that will not clear by asking again: the feed is not connected at all. These win over a passing word. */
const LASTING = /not connected|schwab_required|re-?auth/i;

/**
 * True when the reason reads as passing. No reason at all is treated as lasting: an empty answer that does
 * not say why (a gamma map with no open interest, say) is not asked again early.
 */
export function passingReason(reason: string | null | undefined): boolean {
  if (reason == null || reason === "") return false;
  return !LASTING.test(reason) && PASSING.test(reason);
}

/** How long to wait before the next ask: soon while the read is empty for a passing reason and tries remain. */
export const SOON_SPREAD_MS = 15_000;
/** `spread` is 0 to 1 (a random draw at the call site): the cards' retries are spread so they do not all land at once when the allowance clears. */
export function nextAskMs(i: { read: boolean; reason?: string | null; asks: number; normalMs: number; spread?: number }): number {
  if (i.read) return i.normalMs;
  return passingReason(i.reason) && i.asks < SOON_TRIES ? SOON_MS + Math.round(Math.min(1, Math.max(0, i.spread ?? 0)) * SOON_SPREAD_MS) : i.normalMs;
}

/**
 * What an empty chart says. "Reconnect Schwab" is said only when the feed is in fact not connected: on
 * 2026-12-04 the chart said it while Schwab was linked and the cause was the request allowance.
 */
export function chartEmptyLines(reason: string | null | undefined, symbol: string): { title: string; sub: string; retrying: boolean } {
  const r = String(reason ?? "").trim();
  if (/not connected|schwab_required|re-?auth/i.test(r)) return { title: "Schwab is not connected", sub: `Connect Schwab in Settings to see candles for ${symbol}.`, retrying: false };
  if (passingReason(r)) return { title: `Candles for ${symbol} did not come back just now`, sub: `${r.replace(/\.$/, "")}. Asking again in a moment.`, retrying: true };
  return { title: `No candles for ${symbol} right now`, sub: r ? `${r.replace(/\.$/, "")}.` : "The feed gave no reason.", retrying: false };
}
