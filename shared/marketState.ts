// The one market-state label, worked out in one place from stated rules.
//
// The strip above every tab, the folded phone line, every tab's summary line, the Regime tab, the Trade Desk's regime
// card and Edge Lab all print marketStateFace() of the same reply (/api/regime/headline, one query key), so two tabs
// cannot name the market differently (owner's list X3 and R1).
//
// Each rule is checked in order against measured inputs. A rule is true, false or cannot be checked (an input it needs
// was not read and the inputs that were read do not already rule it out). The first true rule names the state, but only
// when every rule above it is known to be false: if one of them cannot be checked, the state is "Not read" and says
// which input is missing. "No clear setup" needs every rule known to be false; it is never the answer to missing data.
//
// The thresholds are hand-set. They describe conditions that are present; none is a forecast or a probability.
import { fullDate } from "./fullDate";

export type MarketStateKey =
  | "vol_expansion" | "sharp_fall" | "gamma_squeeze" | "pinning" | "mean_reversion" | "trend_continuation" | "neutral" | "unavailable";
export type TermState = "contango" | "backwardation" | "flat" | "unknown";
export type HedgeSide = "long_gamma" | "short_gamma" | "unknown";
export type HedgeTrend = "rising" | "falling" | "flat" | "unknown";
export type MarketTier = "bullish" | "bearish" | "neutral" | "warning";

/** SPY's change over its last five completed sessions; `pct` null with the reason when it was not read. */
export interface WeekMove { pct: number | null; through: string | null; why?: string | null }

export interface MarketStateInputs {
  vix9d: number | null; vix: number | null; vix3m: number | null;
  vixChangePct: number | null;
  termState: string;
  gexRegime: string;
  /** Net over total 30-day dealer gamma, -1 to +1. */
  gexShare: number;
  /** Absent on an older server's reply. */
  gexTrend?: string;
  week?: WeekMove | null;
}

export const RULE = {
  /** (3-month VIX less 9-day VIX) over VIX: above this the curve has its usual shape. */
  CURVE_USUAL: 0.05,
  /** Below this short-term fear is above longer-term. */
  CURVE_STRESS: -0.02,
  VIX_JUMP: 3, VIX_EASE: -1, VIX_QUIET: 2, VIX_MOVING: 1,
  SHARE_STRONG: 0.25, SHARE_SOME: 0.15,
  /** The 24-hour change in dealer hedging, against the larger of its two ends, that counts as rising or falling. */
  TREND: 0.15, TREND_MIN_READS: 3,
  /** SPY over five completed sessions, in percent. */
  WEEK_FALL: -5, WEEK_SESSIONS: 5,
} as const;

const ok = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
// Percent and share arithmetic in binary lands a hair off a round threshold; the last digits are not data.
const tidy = (x: number) => Math.round(x * 1e9) / 1e9;

/** The VIX curve's shape; "unknown" when any of the three readings is missing. */
export function termOf(vix9d: number | null, vix: number | null, vix3m: number | null): { state: TermState; slope: number | null } {
  if (!ok(vix9d) || !ok(vix) || !ok(vix3m) || !(vix > 0) || !(vix9d > 0) || !(vix3m > 0)) return { state: "unknown", slope: null };
  const slope = tidy((vix3m - vix9d) / vix);
  return { state: slope > RULE.CURVE_USUAL ? "contango" : slope < RULE.CURVE_STRESS ? "backwardation" : "flat", slope };
}

/** The last 24 hours of net dealer gamma, oldest first; "unknown" under three reads. */
export function hedgeTrendOf(series: readonly number[]): { state: HedgeTrend; change: number | null } {
  const s = series.filter(ok);
  if (s.length < RULE.TREND_MIN_READS) return { state: "unknown", change: null };
  const a = s[0], b = s[s.length - 1];
  const change = tidy((b - a) / Math.max(1, Math.abs(a), Math.abs(b)));
  return { state: change > RULE.TREND ? "rising" : change < -RULE.TREND ? "falling" : "flat", change };
}

/**
 * SPY's move over its last five completed sessions, from stored daily closes (oldest first). `expected` is the last
 * completed session and `previous` the one before it: closes that stop earlier than that are too old to describe now.
 */
export function weekMoveOf(bars: ReadonlyArray<{ date: string; close: number }>, expected: string, previous: string): WeekMove {
  const s = bars.filter((b) => ok(b.close) && b.close > 0 && b.date <= expected);
  if (!s.length) return { pct: null, through: null, why: "SPY's daily closes have not come back from Schwab" };
  const last = s[s.length - 1];
  if (last.date < previous) return { pct: null, through: last.date, why: `SPY's daily closes stop at ${fullDate(last.date)}` };
  if (s.length < RULE.WEEK_SESSIONS + 1) return { pct: null, through: last.date, why: `only ${s.length} of the ${RULE.WEEK_SESSIONS + 1} daily closes needed for SPY were read` };
  const then = s[s.length - 1 - RULE.WEEK_SESSIONS].close;
  return { pct: tidy((last.close / then - 1) * 100), through: last.date, why: null };
}

/** true, false, or null when an input is missing and what was read does not settle it. */
type Known = boolean | null;
const all = (...xs: Known[]): Known => (xs.includes(false) ? false : xs.includes(null) ? null : true);

type InputKey = "vixChange" | "curve" | "hedging" | "trend" | "week";
interface Checked { key: MarketStateKey; match: Known; needs: Array<[InputKey, Known]> }

const curveRead = (i: MarketStateInputs) => ["contango", "backwardation", "flat"].includes(i.termState);
const hedgeRead = (i: MarketStateInputs) => (i.gexRegime === "long_gamma" || i.gexRegime === "short_gamma") && ok(i.gexShare);

function checks(i: MarketStateInputs): Checked[] {
  const v = i.vixChangePct;
  const vix = (f: (x: number) => boolean): Known => (ok(v) ? f(tidy(v)) : null);
  const curve = (f: (s: string) => boolean): Known => (curveRead(i) ? f(i.termState) : null);
  const hedge = (f: (side: string, share: number) => boolean): Known => (hedgeRead(i) ? f(i.gexRegime, tidy(Math.abs(i.gexShare))) : null);
  const trend = (f: (t: string) => boolean): Known => (["rising", "falling", "flat"].includes(String(i.gexTrend)) ? f(String(i.gexTrend)) : null);
  const w = i.week?.pct;
  const rule = (key: MarketStateKey, ...needs: Array<[InputKey, Known]>): Checked => ({ key, needs, match: all(...needs.map((n) => n[1])) });
  return [
    rule("vol_expansion", ["curve", curve((s) => s === "backwardation")], ["vixChange", vix((x) => x > RULE.VIX_JUMP)], ["hedging", hedge((s) => s === "short_gamma")]),
    rule("sharp_fall", ["week", ok(w) ? tidy(w) <= RULE.WEEK_FALL : null]),
    rule("gamma_squeeze", ["hedging", hedge((s, n) => s === "long_gamma" && n > RULE.SHARE_STRONG)], ["trend", trend((t) => t === "rising")], ["vixChange", vix((x) => x < RULE.VIX_EASE)]),
    rule("pinning", ["hedging", hedge((s, n) => s === "long_gamma" && n > RULE.SHARE_SOME)], ["curve", curve((s) => s === "contango")], ["vixChange", vix((x) => Math.abs(x) < RULE.VIX_QUIET)]),
    rule("mean_reversion", ["hedging", hedge((s) => s === "short_gamma")], ["curve", curve((s) => s !== "backwardation")], ["vixChange", vix((x) => x < RULE.VIX_EASE)]),
    rule("trend_continuation", ["hedging", hedge((s) => s === "short_gamma")], ["trend", trend((t) => t !== "flat")], ["vixChange", vix((x) => Math.abs(x) > RULE.VIX_MOVING)]),
  ];
}

const why = (k: InputKey, i: MarketStateInputs): string => {
  if (k === "curve") return "the VIX curve did not come back from Schwab";
  if (k === "vixChange") return ok(i.vix) ? "today's change in the VIX did not come back from Schwab" : "the VIX did not come back from Schwab";
  if (k === "hedging") return "30-day dealer hedging did not come back from Schwab";
  if (k === "trend") return `dealer hedging has fewer than ${RULE.TREND_MIN_READS} saved reads in the last 24 hours`;
  return i.week?.why || "SPY's daily closes were not in this reply";
};

export interface MarketState { key: MarketStateKey; tier: MarketTier; /** Why it is not read, one reason per missing input. */ missing: string[] }

/** The state for these inputs. */
export function marketState(i: MarketStateInputs): MarketState {
  const notRead = (keys: InputKey[]): MarketState => ({ key: "unavailable", tier: "neutral", missing: Array.from(new Set(keys)).map((k) => why(k, i)) });
  for (const c of checks(i)) {
    if (c.match === null) return notRead(c.needs.filter((n) => n[1] === null).map((n) => n[0]));
    if (c.match) return { key: c.key, tier: tierOf(c.key, i), missing: [] };
  }
  // Every rule is false. With the curve, the VIX or the hedging unread that is an accident of the other
  // inputs, not a read of the market, so it is still "Not read". (The 24-hour trend is asked for only where it decides.)
  const unread: InputKey[] = [];
  if (!curveRead(i)) unread.push("curve");
  if (!ok(i.vixChangePct)) unread.push("vixChange");
  if (!hedgeRead(i)) unread.push("hedging");
  return unread.length ? notRead(unread) : { key: "neutral", tier: "neutral", missing: [] };
}

function tierOf(k: MarketStateKey, i: MarketStateInputs): MarketTier {
  if (k === "vol_expansion" || k === "sharp_fall") return "warning";
  if (k === "gamma_squeeze") return "bullish";
  if (k === "trend_continuation") return ok(i.vixChangePct) && i.vixChangePct > 0 ? "bearish" : "bullish";
  return "neutral";
}
