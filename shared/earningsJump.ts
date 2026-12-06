// The move options price for an earnings report, read from the step in implied variance across it
// (Models build list P4). Pure.
//
// Option prices give total variance to each expiration: w = (implied vol)^2 x time. Between two
// expirations with nothing scheduled, w grows at an ordinary daily rate. Across an earnings report it
// grows by that ordinary amount PLUS a lump for the report. The lump is what is left after taking the
// ordinary rate (measured on a neighbouring stretch with no report in it) off the stretch that holds the
// report. Its square root is the one-standard-deviation move priced for the report by itself.
//
// Limits, said in the line: it is what options price, not a forecast; it leans on at-the-money vols at a few
// expirations, so it is rough; and when no neighbouring stretch is clean, no figure is given.

export interface TermPoint { expiry: string; T: number; w: number }
export type EarningsTiming = "BMO" | "AMC" | "DMH" | "UNK";

export interface EarningsJump {
  state: "ok" | "none" | "unknown";
  /** One standard deviation of the report's own move, percent; null unless state is "ok". */
  jumpPct: number | null;
  /** The expiration that first holds the report. */
  expiry: string | null;
  line: string;
}

/**
 * `term`: expirations oldest first with total variance w and years T. `date`: the report's day
 * (YYYY-MM-DD). A report after the close moves the stock the next session, so the first expiration that
 * holds it is one AFTER its date; before the open or during the day, one on or after it. Unknown timing is
 * read as after the close (the later, safer side).
 */
export function earningsJump(term: readonly TermPoint[], date: string, timing: EarningsTiming, name: string): EarningsJump {
  const no = (state: "none" | "unknown", line: string): EarningsJump => ({ state, jumpPct: null, expiry: null, line });
  // Total variance cannot fall with time: a later expiration quoted lower is noise, flattened here.
  const pts: TermPoint[] = [];
  let wMax = 0;
  for (const p of term) { if (!(p.T > 0) || !Number.isFinite(p.w)) continue; wMax = Math.max(wMax, p.w); pts.push({ expiry: p.expiry, T: p.T, w: wMax }); }
  const holds = (expiry: string) => (timing === "BMO" || timing === "DMH" ? expiry >= date : expiry > date);
  const i = pts.findIndex((p) => holds(p.expiry));
  if (i < 0) return no("unknown", `Options listed for ${name} do not reach past its report, so the move priced for it cannot be read.`);
  const after = pts[i], before = i > 0 ? pts[i - 1] : { expiry: "", T: 0, w: 0 };
  const dT = after.T - before.T;
  if (!(dT > 0)) return no("unknown", `The move priced for ${name}'s report cannot be read from these expirations.`);
  // The ordinary rate, from a neighbouring stretch with no report in it: the one after, else the one before.
  let rate: number | null = null;
  if (i + 1 < pts.length && pts[i + 1].T > after.T) rate = (pts[i + 1].w - after.w) / (pts[i + 1].T - after.T);
  else if (i >= 2 && before.T > pts[i - 2].T) rate = (before.w - pts[i - 2].w) / (before.T - pts[i - 2].T);
  else if (i === 1 && before.T > 0) rate = before.w / before.T;
  if (rate == null || !(rate >= 0)) return no("unknown", `There is no stretch of ${name}'s options without the report in it to compare with, so the move priced for the report cannot be separated out.`);
  const lump = after.w - before.w - rate * dT;
  if (!(lump > 0)) return no("none", `Options are not pricing an extra move for ${name}'s report: the stretch that holds it is priced like the ones around it.`);
  const jumpPct = Math.sqrt(lump) * 100;
  return {
    state: "ok", jumpPct, expiry: after.expiry,
    line: `For the report by itself, options price a move of about ${jumpPct.toFixed(1)}% either way (one standard deviation), on top of ordinary trading. That is what is left in the ${after.expiry} options after taking off the ordinary daily rate of the options around them. It is already inside the bands above. A rough reading from a few expirations, and what options price, not a forecast.`,
  };
}
