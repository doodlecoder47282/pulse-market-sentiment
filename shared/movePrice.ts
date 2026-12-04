// Is the move options are pricing large or small beside the moves this ticker has actually made?
//
// The at-the-money straddle is what a buyer pays for a move either way by the expiry. Its cost is set
// beside the last year of the ticker's own closes: over every stretch of the same number of sessions,
// how often did the close-to-close move come to more than the straddle's share of the price? A count,
// with its n, over overlapping stretches (said on the card). No Greeks, no model.
//
// For scale: if moves followed a bell curve and the straddle were priced exactly at the average move,
// about 42 stretches in 100 would exceed it. The "rich" and "cheap" lines are set either side of that
// by hand (30 and 55 in 100) and the card says they are a rule. Pure, no I/O.

export const MOVE_PRICE_SESSIONS = 252;
export const MOVE_PRICE_MIN_WINDOWS = 60;
export const MOVE_RICH_BELOW = 0.3;
export const MOVE_CHEAP_FROM = 0.55;

export interface MovePrice {
  state: "ok" | "unavailable";
  reason: string | null;
  /** The straddle as a share of the price, percent. */
  pricedPct: number | null;
  /** Sessions the comparison spans, stretches counted, and how many moved more than the priced move. */
  sessions: number | null; windows: number; beyond: number;
  verdict: "rich" | "cheap" | "in line" | null;
  lines: string[];
}

const off = (reason: string): MovePrice => ({ state: "unavailable", reason, pricedPct: null, sessions: null, windows: 0, beyond: 0, verdict: null, lines: [] });

/**
 * @param closes settled daily closes, oldest first, none from today
 * @param sessions session closes between now and the expiry's close, the expiry's included (today's too when it is still ahead)
 */
export function movePrice(i: { name: string; spot: number | null; straddle: number | null; sessions: number | null; closes: readonly number[]; expiryLabel?: string | null }): MovePrice {
  if (!(i.spot != null && i.spot > 0) || !(i.straddle != null && i.straddle > 0)) return off("the at-the-money call and put were not both quoted");
  if (i.sessions == null || i.sessions < 1) return off("the expiry closes today, so there is no whole session left to compare");
  const c = i.closes.filter((x) => Number.isFinite(x) && x > 0).slice(-(MOVE_PRICE_SESSIONS + i.sessions));
  const n = i.sessions, priced = i.straddle / i.spot;
  let windows = 0, beyond = 0;
  for (let k = n; k < c.length; k++) { windows++; if (Math.abs(c[k] / c[k - n] - 1) > priced) beyond++; }
  if (windows < MOVE_PRICE_MIN_WINDOWS) return off(`too few daily closes to compare with (${windows} stretches, ${MOVE_PRICE_MIN_WINDOWS} needed)`);
  const share = beyond / windows;
  const verdict = share < MOVE_RICH_BELOW ? "rich" as const : share >= MOVE_CHEAP_FROM ? "cheap" as const : "in line" as const;
  const span = n === 1 ? "one session" : `${n} sessions`;
  const pct = (priced * 100).toFixed(1);
  const head = `Options are pricing a move of about ${pct}% either way${i.expiryLabel ? ` by ${i.expiryLabel}` : ""} (the cost of the at-the-money call and put together). Over the last year, ${i.name} moved more than that across ${span} in ${beyond} of ${windows} stretches.`;
  const rule = verdict === "rich"
    ? `By the desk's rule (under ${Math.round(MOVE_RICH_BELOW * 100)} in 100) that is priced large beside its own past year: a bought call or put needs a bigger move than this ticker has usually made to pay for itself. A spread gives up some of the gain to cut what is paid.`
    : verdict === "cheap"
      ? `By the desk's rule (${Math.round(MOVE_CHEAP_FROM * 100)} in 100 or more) that is priced small beside its own past year: this ticker has usually moved more than a bought call or put costs here.`
      : `By the desk's rule (${Math.round(MOVE_RICH_BELOW * 100)} to ${Math.round(MOVE_CHEAP_FROM * 100)} in 100) that is about in line with its own past year.`;
  return {
    state: "ok", reason: null, pricedPct: priced * 100, sessions: n, windows, beyond, verdict,
    lines: [head, rule, "The stretches overlap, so they are not independent. For scale, a fairly priced move would be exceeded in about 42 of 100. The past year says nothing about an event still ahead, such as earnings."],
  };
}
