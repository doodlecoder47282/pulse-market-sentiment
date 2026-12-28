// shared/geckoBudget.ts
//
// One allowance for every GeckoTerminal call this server makes. The keyless page (docs.coingecko.com, "Keyless public
// API", read 2026-12-28) says about 5 calls a minute for GeckoTerminal, shared by address and lower when the service is
// busy; back off exponentially on a 429; not suitable for scheduled polling. These are a provider's terms, not trading
// rules, so they are here and not in shared/cryptoRules.ts. Pure: the caller passes the time.
//
// Who may ask, in any rolling minute (5 in all):
//   scan      the new-pool search, 2 a minute. It is still a scheduled read: see docs/CRYPTO_DESK.md, section 12.
//   open      a person opened a coin.
//   record    the one tape a coin's first signal row keeps.
//   history   daily closes of the owner's watched tokens, only while their card is open.
// 2 are kept for scan, so the other three share 3; record and history share 2 of those, so an opened coin has one left.

export type GeckoUse = "scan" | "open" | "record" | "history";
export const GECKO_PER_MINUTE = 5;
export const GECKO_SCAN_KEPT = 2;
export const GECKO_BACKGROUND_MAX = 2;
const WINDOW_MS = 60_000;
const PAUSE_MAX_MS = 30 * 60_000;

export type GeckoAnswer = { ok: true } | { ok: false; reason: string; retryAfterMs: number };

export class GeckoBudget {
  private calls: Array<{ at: number; use: GeckoUse }> = [];
  private pausedUntil = 0;
  private refusals = 0;

  /** Ask for one call. A yes is spent at once, whether or not the call then succeeds. */
  ask(use: GeckoUse, now: number): GeckoAnswer {
    if (now < this.pausedUntil) return { ok: false, reason: "GeckoTerminal asked the desk to slow down", retryAfterMs: this.pausedUntil - now };
    this.calls = this.calls.filter((c) => now - c.at < WINDOW_MS);
    const wait = (list: Array<{ at: number }>, max: number): number => (list.length < max ? 0 : list[list.length - max].at + WINDOW_MS - now);
    const background = (u: GeckoUse) => u === "record" || u === "history";
    const ms = Math.max(wait(this.calls, GECKO_PER_MINUTE),
      use === "scan" ? 0 : wait(this.calls.filter((c) => c.use !== "scan"), GECKO_PER_MINUTE - GECKO_SCAN_KEPT),
      background(use) ? wait(this.calls.filter((c) => background(c.use)), GECKO_BACKGROUND_MAX) : 0);
    if (ms > 0) return { ok: false, reason: `the free allowance of ${GECKO_PER_MINUTE} reads a minute is used up`, retryAfterMs: ms };
    this.calls.push({ at: now, use });
    return { ok: true };
  }

  /** The service said 429: every use waits 1 minute, then 2, 4, 8, up to 30. Several late answers to one burst count once. */
  tooMany(now: number): void {
    if (now < this.pausedUntil) return;
    this.refusals++;
    this.pausedUntil = now + Math.min(PAUSE_MAX_MS, WINDOW_MS * 2 ** (this.refusals - 1));
  }
  answered(now: number): void { if (now >= this.pausedUntil) this.refusals = 0; }
}

/**
 * Is a coin's first signal row still owed its tape? One is worth a call only when it can be used: over `minCandles` minutes
 * of life (fewer cannot be read as a tape), within `maxAfterSignalMin` of the signal (later ones are not counted by the
 * record), and not tried in the last `retryMs`.
 */
export function recordTapeDue(x: { createdAt: number | null; firstSignalAt: number | null; hasTape: boolean; lastTryAt: number | null }, now: number, lim: { minCandles: number; maxAfterSignalMin: number; retryMs: number }): boolean {
  if (x.hasTape || x.firstSignalAt == null || x.createdAt == null) return false;
  if (now - x.createdAt < (lim.minCandles + 1) * 60_000 || now - x.firstSignalAt > lim.maxAfterSignalMin * 60_000) return false;
  return x.lastTryAt == null || now - x.lastTryAt >= lim.retryMs;
}
