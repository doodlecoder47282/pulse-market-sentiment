// server/charmByTime.ts
//
// Modelled dealer hedging from the passing of time alone, hour by hour to the close (shared/charmByTime.ts says what it
// is). For each contract the change in its delta over a stretch is Delta(T at the end) - Delta(T at the start) with the
// price and the volatility held, by the same Black-Scholes delta, rate and dividend yield the 0DTE map's gamma uses
// (server/greekExposure.ts deltaRQ). Contract lines carry the map's dealer sign (calls +1, puts -1) and weight, so:
//   dealers' delta change over the stretch  = sum of sign x weight x 100 x price x (Delta end - Delta start)
//   the hedge that offsets it               = minus that, the figure served (above zero leans up).
// The stretches join end to end, so their sum is the change from the first to the close. Pure.
import { CONTRACT_MULTIPLIER, deltaRQ } from "./greekExposure";
import { charmMarks, type CharmByTime } from "../shared/charmByTime";

export interface CharmContract { strike: number; side: "C" | "P"; weight: number; /** Volatility valid for T, as a fraction; 0 when none was usable. */ sigma: number; /** Years to this contract's settlement at `pricedMs`. */ T: number }

const YEAR_MS = 525_600 * 60_000;
/** The strikes counted, as the map: within this fraction of the price. */
export const CHARM_BAND = 0.03;

export function charmByTime(i: { spot: number; contracts: readonly CharmContract[]; day: string; pricedMs: number; openMs: number | null; closeMs: number | null; r: number; q: number }): CharmByTime | null {
  const { spot: S, r, q, pricedMs } = i;
  if (!(S > 0) || i.openMs == null || i.closeMs == null || !Number.isFinite(pricedMs)) return null;
  const marks = charmMarks(Math.max(pricedMs, i.openMs), i.closeMs);
  if (marks.length < 2) return null;
  const near = i.contracts.filter((c) => c.weight > 0 && c.T > 0 && Math.abs(c.strike - S) / S <= CHARM_BAND);
  const usable = near.filter((c) => c.sigma > 0);
  if (!usable.length) return null;
  // The dealers' signed delta, in dollars, at each mark.
  const at = marks.map((m) => usable.reduce((sum, c) => {
    const left = Math.max(0, c.T - (m - pricedMs) / YEAR_MS);
    return sum + (c.side === "C" ? 1 : -1) * c.weight * CONTRACT_MULTIPLIER * S * deltaRQ(S, c.strike, c.sigma, left, r, q, c.side);
  }, 0));
  const windows = marks.slice(1).map((to, k) => ({ fromMs: marks[k], toMs: to, flow: Math.round(at[k] - at[k + 1]) }));
  if (windows.some((w) => !Number.isFinite(w.flow))) return null;
  return { day: i.day, windows, total: Math.round(at[0] - at[at.length - 1]), counted: usable.length, leftOut: near.length - usable.length };
}
