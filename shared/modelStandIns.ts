// shared/modelStandIns.ts
//
// A Models build saved before December 28, 2026 can hold two stand-ins: a move of a fixed 1% a day (when the VIX and the
// option prices were both missing) and a hand-set split of the odds (when no option-implied odds were read). Neither was
// read from anything, so a stored build is cleared of them before it is served. Pure.
import { HAND_SET_WHY } from "./viewOdds";

/**
 * Why a view has no expected move. The option prices may well have been read: the 0DTE view needs an expiry dated today,
 * which after the close, on a weekend or on a holiday does not exist, and a longer view's prices can be refused as unusable.
 */
export const moveNotReadWhy = (daily: boolean): string => `the VIX was not read and ${daily ? "there is no usable same-day straddle" : "this view's expiry gave no usable option prices"}`;

function clearAudit(a: any, vix: unknown, daily: boolean): any {
  if (!a) return a;
  if (a.expectedMove?.source === "fixed-fallback") return { ...a, expectedMove: null, moveNotRead: moveNotReadWhy(daily), scenarioTargets: null, closeTargets: null, scenarioProb: null, scenarioProbSource: null, scenarioProbNote: null, scenarioProbEvent: null, oddsNotRead: `the expected move was not read (${moveNotReadWhy(daily)})`, flipDistanceEM: null };
  let out = a;
  // The 1-day figure beside a longer view does not say where it came from: with no VIX it may be the stand-in.
  // A build that carries `moveNotRead` (null or not) was made under this rule: its 1-day figure is a real straddle.
  if (!daily && !("moveNotRead" in a) && !(typeof vix === "number" && vix > 0) && a.scenarioTargets?.oneDayEM != null) out = { ...out, scenarioTargets: { ...a.scenarioTargets, oneDayEM: null }, flipDistanceEM: null };
  if (a.scenarioProb && a.scenarioProbSource !== "risk-neutral-implied") {
    const ends = out.closeTargets;
    const bare = (e: any) => (e ? { ...e, prob: null } : e);
    out = { ...out, scenarioProb: null, scenarioProbSource: null, scenarioProbNote: null, scenarioProbEvent: null, oddsNotRead: HAND_SET_WHY, closeTargets: ends ? { bull: bare(ends.bull), base: bare(ends.base), bear: bare(ends.bear) } : ends };
  }
  return out;
}

/** The stored horizon with nothing on it that was not read; the same object when it holds no stand-in. */
export function dropStandIns<T extends { audit?: any; own?: any; paths?: any; vol?: any; horizon?: any }>(h: T): T {
  if (!h?.audit) return h;
  const daily = h.horizon === "daily", vix = h.vol?.vix;
  const audit = clearAudit(h.audit, vix, daily);
  const ownAudit = h.own?.audit ? clearAudit(h.own.audit, vix, daily) : null;
  if (audit === h.audit && (!ownAudit || ownAudit === h.own.audit)) return h;
  const paths = !audit.scenarioTargets ? []
    : audit.scenarioProb ? h.paths
      : (h.paths ?? []).map((p: any) => ({ ...p, probability: null, probabilitySource: undefined, probabilityEvent: undefined, pCloseBeyond: null, pTouch: null, touchWithheld: null }));
  return { ...h, audit, paths, ...(h.own ? { own: { ...h.own, audit: ownAudit } } : {}) };
}
