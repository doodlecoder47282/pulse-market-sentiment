// The VIX line under the Signals Today card (sheet phase 2; owner 2026-12-01: the friend's sheet carried
// "VIX 20.90, expected range 19.57 to 22.23").
//
// The band is VVIX scaled to one trading day: VVIX is the 30-day implied volatility of VIX options, as an
// annual percentage, so VIX x (VVIX / 100) / sqrt(252) is one day's share of it if volatility were even
// across the 30 days. Checked against the friend's figures for 2026-12-01: 20.90 with a VVIX near 101 gives
// about 1.33, 19.57 to 22.23.
// What it is not: VIX options are priced off VIX futures, not the VIX itself, and the VIX usually moves more
// day to day than its futures, so as a band for the VIX this tends to be narrow. It is a rough
// one-standard-deviation band, not a limit and not a forecast. No share of days "inside" is claimed: VIX
// changes are skewed and fat-tailed. No "under 20 means chop" lines: rules of thumb with no record here.

export interface VixLineInput {
  vix: number | null | undefined;
  vvix: number | null | undefined;
  /** Schwab's stale flag for either quote: true = old during the session. */
  stale?: boolean | null;
  /** False outside the regular session: the two readings are then the last session's. */
  sessionOpen?: boolean;
  /** The page's own state: while it loads nothing is said; when its read failed, that is said without naming a source. */
  loading?: boolean;
  failed?: boolean;
}

export interface VixLine {
  state: "ok" | "no_range" | "unavailable" | "loading";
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
  const none = { vix: null, move: null, low: null, high: null };
  if (i.loading) return { state: "loading", ...none, sentence: "" };
  if (i.failed) return { state: "unavailable", ...none, sentence: "VIX: not available just now (the page's market read failed)." };
  if (!ok(i.vix)) return { state: "unavailable", ...none, sentence: "VIX: no reading just now." };
  const when = i.sessionOpen === false ? " Market closed: these are the last session's readings." : "";
  const old = i.stale === true ? " The quote is not current." : "";
  if (!ok(i.vvix)) {
    return { state: "no_range", vix: i.vix, move: null, low: null, high: null, sentence: `VIX ${f2(i.vix)}. No one-day band: VVIX, which it is worked out from, has no reading.${when}${old}` };
  }
  const move = i.vix * (i.vvix / 100) / Math.sqrt(TRADING_DAYS);
  const low = i.vix - move, high = i.vix + move;
  return {
    state: "ok", vix: i.vix, move, low, high,
    sentence: `VIX ${f2(i.vix)}. VVIX ${i.vvix.toFixed(1)} (the 30-day implied volatility of VIX options), scaled to one trading day, is about ${f2(move)} points: roughly ${f2(low)} to ${f2(high)}. A rough one-standard-deviation band, not a limit; it describes VIX futures, and the VIX itself often moves more.${when}${old}`,
  };
}
