// The strip above every tab, in plain words.
//
// The market is put into one of seven states from measured inputs with fixed rules (shared/marketState.ts, served by
// /api/regime/headline). This turns that state and its inputs into a short label, one
// sentence and three facts a new options trader can read. Nothing here is a forecast: it names which
// conditions are present and what the model says they usually go with.
//
// The inputs and their plain names:
//   - VIX and its change today: "the market's fear gauge".
//   - The VIX curve (9-day against 3-month): short-term fear above longer-term means traders are paying up
//     for protection right now; below is the usual, calmer shape.
//   - Net dealer gamma across SPX options out to 30 days: whether the model has dealer hedging leaning
//     with moves (bigger swings) or against them (smaller swings). This is a DIFFERENT set of options from
//     the top card, which reads today's expiry only, so the two can differ; the sentence says which it is.
//   - SPY's change over its last five completed sessions, so a week of heavy falling is never called quiet.
//
// marketStateFace() is what every place prints. It takes the query as it stands (loading, failed, read) so the strip,
// the tabs' summary lines, Regime, the Trade Desk card and Edge Lab share the label, the wait and the failure too.
import { fullDate } from "./fullDate";
import { RULE, marketState, type MarketStateInputs, type MarketStateKey, type MarketTier } from "./marketState";

export type StripRegime = MarketStateKey;
export type StripInputs = MarketStateInputs;

export interface StripRead {
  label: string;
  sentence: string;
  /** The rule that produced the label, for the tooltip. */
  rule: string;
  facts: string[];
}

export const STRIP_LABELS: Record<StripRegime, string> = {
  vol_expansion: "Stress rising",
  sharp_fall: "Sharp fall this week",
  gamma_squeeze: "Calm, hedging absorbing more",
  pinning: "Quiet, hedging absorbs moves",
  mean_reversion: "Stress easing",
  trend_continuation: "Bigger swings, VIX moving",
  neutral: "No clear setup",
  unavailable: "Not read",
};

/** The rule's own lines (shared/marketState.ts RULE), so the words cannot drift from the code. */
const pctOf = (x: number) => `${Math.round(x * 100)}%`;
const RULES: Record<StripRegime, string> = {
  vol_expansion: "short-term fear above longer-term, VIX up more than 3% today, and 30-day dealer hedging leaning with moves",
  sharp_fall: "SPY down 5% or more over its last five completed sessions, checked before the calmer states",
  gamma_squeeze: `30-day dealer hedging leaning strongly against moves (more than ${pctOf(RULE.SHARE_STRONG)} net), SPX dealer hedging rising over the last 24 hours, and VIX down more than 1% today`,
  pinning: `30-day dealer hedging leaning against moves (more than ${pctOf(RULE.SHARE_SOME)} net), the usual VIX curve, and VIX moving less than 2% today`,
  mean_reversion: "30-day dealer hedging leaning with moves, the fear curve read and short-term fear not above longer-term, and VIX down more than 1% today",
  trend_continuation: "30-day dealer hedging leaning with moves, SPX dealer hedging rising or falling over the last 24 hours, and VIX moving more than 1% today",
  neutral: "every input was read and none of the six named rules matched",
  unavailable: "a rule that could apply needs an input that was not read",
};

const f1 = (x: number | null | undefined) => (typeof x === "number" && Number.isFinite(x) ? x.toFixed(1) : null);

export function stripRead(regime: StripRegime, i: StripInputs): StripRead {
  const label = STRIP_LABELS[regime] ?? STRIP_LABELS.unavailable;
  const rule = `Fixed rule with hand-set lines, not a forecast: ${RULES[regime] ?? RULES.unavailable}.`;
  const vix = f1(i.vix);
  const chg = typeof i.vixChangePct === "number" && Number.isFinite(i.vixChangePct) ? i.vixChangePct : null;
  // Short clauses: the strip sits above every tab and must stay one or two lines.
  const vixPart = vix == null ? "VIX not read"
    : chg == null ? `VIX ${vix}`
    : Math.abs(chg) < 0.05 ? `VIX ${vix}, flat today`
    : `VIX ${vix}, ${chg > 0 ? "up" : "down"} ${Math.abs(chg).toFixed(1)}% today`;
  const curvePart = i.termState === "backwardation" ? "short-term fear above longer-term"
    : i.termState === "contango" ? "short-term fear below longer-term (the usual shape)"
    : i.termState === "flat" ? "short-term and longer-term fear about equal"
    : "fear curve not read";
  const dealerPart = i.gexRegime === "short_gamma" ? "30-day SPX options: dealer hedging leans with moves (bigger swings in the model)"
    : i.gexRegime === "long_gamma" ? "30-day SPX options: dealer hedging leans against moves (smaller swings in the model)"
    : "30-day dealer hedging not read";
  const week = i.week?.pct != null && Number.isFinite(i.week.pct)
    ? `SPY ${i.week.pct < 0 ? "down" : "up"} ${Math.abs(i.week.pct).toFixed(1)}% over ${RULE.WEEK_SESSIONS} sessions${i.week.through ? ` to ${fullDate(i.week.through)}` : ""}` : null;
  const missing = regime === "unavailable" ? marketState(i).missing : [];
  const sentence = regime === "unavailable"
    ? `Not read: ${missing.join("; ") || "an input is missing"}.`
    : regime === "sharp_fall"
      ? `${label}: ${week ?? "SPY's five-session move not read"} · ${vixPart} · ${curvePart}.`
      : `${label}: ${vixPart} · ${curvePart} · ${dealerPart}.`;
  const facts: string[] = [];
  const v9 = f1(i.vix9d), v3 = f1(i.vix3m);
  if (vix != null) facts.push(`VIX (the fear gauge): 9-day ${v9 ?? "n/a"} · 30-day ${vix} · 3-month ${v3 ?? "n/a"}`);
  if (i.gexRegime !== "unknown" && Number.isFinite(i.gexShare)) {
    facts.push(`30-day options: ${Math.abs(i.gexShare * 100).toFixed(0)}% net leaning ${i.gexShare < 0 ? "with" : "against"} moves`);
  }
  if (week) facts.push(week);
  return { label, sentence, rule, facts };
}

/** The reply every place reads (/api/regime/headline). */
export interface MarketStateReply { regime: StripRegime; inputs: StripInputs; tier?: MarketTier; asOf?: number }
export interface MarketStateFace extends StripRead { state: "loading" | "failed" | "read" | "not_read" }

/** What a place prints for the query as it stands. A failed refresh says so; it never shows the last label as current. */
export function marketStateFace(q: { data?: MarketStateReply | null; isError?: boolean }): MarketStateFace {
  if (q.isError) return { state: "failed", label: "Not read", sentence: "Not read: the server did not answer.", rule: "", facts: [] };
  if (!q.data) return { state: "loading", label: "Being read", sentence: "The market state is being read.", rule: "", facts: [] };
  // A state this build does not know (a newer server) is not read, never "No clear setup".
  const known = Object.prototype.hasOwnProperty.call(STRIP_LABELS, q.data.regime) ? q.data.regime : "unavailable";
  return { state: known === "unavailable" ? "not_read" : "read", ...stripRead(known, q.data.inputs) };
}
