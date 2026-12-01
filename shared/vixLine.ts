// The VIX line under the Signals Today card (sheet phase 2; owner 2026-12-01: the friend's sheet carried
// "VIX 20.90, expected range 19.57 to 22.23").
//
// The range is what options on the VIX itself price for one day: VVIX is the 30-day implied volatility of
// the VIX, as an annual percentage, so one trading day's typical move is VIX x (VVIX / 100) / sqrt(252).
// Checked against the friend's figures for 2026-12-01: 20.90 with a VVIX near 101 gives about 1.33 either
// way, 19.57 to 22.23. It is a typical (one standard deviation) move in the options' pricing, not a limit
// and not a forecast: the VIX ends a day outside it roughly one day in three if the pricing is right.
// No "under 20 means chop, over 21 means downside" lines: those are rules of thumb with no record here.

export interface VixLineInput {
  vix: number | null | undefined;
  vvix: number | null | undefined;
  /** Schwab's stale flag for either quote: true = old during the session. */
  stale?: boolean | null;
}

export interface VixLine {
  state: "ok" | "no_range" | "unavailable";
  vix: number | null;
  move: number | null;
  low: number | null;
  high: number | null;
  sentence: string;
}

const TRADING_DAYS = 252;
const ok = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x > 0;
const f2 = (n: number) => n.toFixed(2);

export function vixLine(i: VixLineInput): VixLine {
  if (!ok(i.vix)) return { state: "unavailable", vix: null, move: null, low: null, high: null, sentence: "VIX: no reading from Schwab just now." };
  const old = i.stale === true ? " The quote is not current." : "";
  if (!ok(i.vvix)) {
    return { state: "no_range", vix: i.vix, move: null, low: null, high: null, sentence: `VIX ${f2(i.vix)}. No one-day range: VVIX, which it is worked out from, has no reading.${old}` };
  }
  const move = i.vix * (i.vvix / 100) / Math.sqrt(TRADING_DAYS);
  const low = i.vix - move, high = i.vix + move;
  return {
    state: "ok", vix: i.vix, move, low, high,
    sentence: `VIX ${f2(i.vix)}. Options on the VIX price a typical one-day move of about ${f2(move)} either way: roughly ${f2(low)} to ${f2(high)} (from VVIX ${i.vvix.toFixed(1)}). A typical move, not a limit: about one day in three ends outside it if the pricing is right.${old}`,
  };
}
