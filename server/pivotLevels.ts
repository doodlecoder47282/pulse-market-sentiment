// server/pivotLevels.ts
//
// The S&P 500's own 45-day option levels for the Models pivot card (master list M1): every S&P 500 expiry within 45
// days, counted by the function every other ticker's 45-day set uses (server/levelHorizonMath.ts), in index points. Until
// 2026-12-28 the card took SPY's strikes and converted them at the live price ratio.
//
// Requests: the four near segments of the shared chain ladder, the same cached reads the Models views and the regime
// headline make, so opening the card beside them asks Schwab for nothing more. Read alone it is at most four, and an
// answer is held five minutes, as a ticker's 45-day read is. A chain that was not read gives no levels and the reason.
import { horizonFromChain } from "./levelHorizonMath";
import type { OptionChainResponse } from "./schwab";

export interface PivotOptionLevels {
  callWall: number | null; putWall: number | null; gammaFlip: number | null;
  /** When Schwab priced the chain; null with nothing read. */
  readAtMs: number | null;
  state: "ok" | "last_session" | "stale" | "not_read";
  reason: string | null;
}

const HOLD_MS = 5 * 60_000, FAIL_HOLD_MS = 60_000;
let held: { at: number; v: PivotOptionLevels } | null = null;
let flying: Promise<PivotOptionLevels> | null = null;
export function _clearPivotLevels(): void { held = null; flying = null; }

export function pivotLevelsFromChain(chain: OptionChainResponse, nowMs: number): PivotOptionLevels {
  const none = (reason: string): PivotOptionLevels => ({ callWall: null, putWall: null, gammaFlip: null, readAtMs: null, state: "not_read", reason });
  if ("error" in chain) return none(`the S&P 500 option chain was not read (${chain.reason ?? chain.error})`);
  const h = horizonFromChain(chain, "month", nowMs);
  if (h.state !== "ok") return none(h.reason ?? "the S&P 500 option chain gave no level");
  if (h.ceiling == null && h.floor == null && h.turningPoint == null) return none("the S&P 500 option chain names no level right now");
  return { callWall: h.ceiling, putWall: h.floor, gammaFlip: h.turningPoint, readAtMs: chain.asOfMs ?? null, state: chain.stale ? "stale" : chain.lastSession ? "last_session" : "ok", reason: null };
}

export async function spxPivotLevels(nowMs: number = Date.now(), read?: () => Promise<OptionChainResponse>): Promise<PivotOptionLevels> {
  if (held && nowMs >= held.at && nowMs - held.at < (held.v.state === "not_read" ? FAIL_HOLD_MS : HOLD_MS)) return held.v;
  if (flying) return flying;
  flying = (async () => {
    const chain = await (read ?? (async () => (await import("./schwab")).getOptionChainLadder("$SPX", 45)))()
      .catch((e: any): OptionChainResponse => ({ error: "schwab_unavailable", source: null, reason: String(e?.message ?? e).slice(0, 120) }));
    const v = pivotLevelsFromChain(chain, nowMs);
    held = { at: nowMs, v };
    return v;
  })().finally(() => { flying = null; });
  return flying;
}
