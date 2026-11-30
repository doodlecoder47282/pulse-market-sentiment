// The live $SPX / SPY price ratio, for showing a level read from the SPY chain on an SPX chart. Never a fixed
// 10: the ratio is not 10 and it moves. Null when either price is missing, so the caller shows no level
// rather than an approximate one.
export function spxOverSpy(spx: number | null | undefined, spy: number | null | undefined): number | null {
  if (typeof spx !== "number" || typeof spy !== "number" || !Number.isFinite(spx) || !Number.isFinite(spy) || spx <= 0 || spy <= 0) return null;
  const r = spx / spy;
  // A ratio far from the two instruments' relationship means one price is not what it claims to be (a stale
  // or wrong-symbol quote): refuse it.
  return r > 8 && r < 12 ? r : null;
}

/**
 * The two prices to divide, taken at the same instant. In the regular session both trade, so the two last
 * prices pair. Outside it the index stands at its close while SPY keeps trading in extended hours, so the
 * pair is the index's last with SPY's last REGULAR-session price; dividing the index close by an
 * extended-hours SPY price would move every converted level by SPY's after-hours change (seen 2026-11-30:
 * SPY 731.30 after hours against a 728.32 close, 0.4%, about 30 SPX points). No regular-session SPY price
 * outside the session means no ratio.
 */
export function pairedSpxOverSpy(q: { spxLast: number | null | undefined; spyLast: number | null | undefined; spyRegularLast: number | null | undefined; regularSessionOpen: boolean }): number | null {
  return spxOverSpy(q.spxLast, q.regularSessionOpen ? q.spyLast : q.spyRegularLast);
}
