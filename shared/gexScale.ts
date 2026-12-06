// The gamma map's total, scaled to the stock it belongs to (Models build list P7). Pure.
//
// The map's dollars cannot be compared across tickers: $2 billion per 1% is ordinary for SPX and
// enormous for a small cap. Two ratios make one reading that means the same thing on any ticker:
//
//   tilt   net / gross, from -100% to +100%. Net is the call dollars minus the put dollars; gross is
//          the call dollars plus the put dollars, each side summed by itself BEFORE any netting, so
//          calls and puts that cancel at one strike still count in the gross. Near 0 the two sides
//          offset; near +100% almost all of it is on the call side.
//   share  |net| per 1% move, as a percent of the stock's average day of trading in dollars
//          (close x volume, last 20 settled sessions). It is how much of a normal day's trading the
//          modelled hedging for a 1% move would be.
//
// Limits, said in the line: the map is a model. It assumes dealers hold the other side of all open
// interest (long calls, short puts), which nobody outside the dealers can see, and it has not been
// tested against history on this desk. The words for size are fixed cut-offs, not measured effects.

export const DOLLAR_VOLUME_SESSIONS = 20;
export const DOLLAR_VOLUME_MIN = 10;
export const BALANCED_TILT_PCT = 15;
export const SHARE_SMALL_PCT = 1;
export const SHARE_LARGE_PCT = 5;

export interface DailyBar { close: number; volume: number }

/** Average close x volume over the last `sessions` bars (oldest first). Null with fewer than DOLLAR_VOLUME_MIN usable bars. */
export function avgDollarVolume(bars: readonly DailyBar[], sessions: number = DOLLAR_VOLUME_SESSIONS): { usd: number; n: number } | null {
  const use = bars.filter((b) => b.close > 0 && b.volume > 0).slice(-sessions);
  if (use.length < DOLLAR_VOLUME_MIN) return null;
  return { usd: use.reduce((s, b) => s + b.close * b.volume, 0) / use.length, n: use.length };
}

export interface GexScale {
  /** Net as a percent of gross, -100 to 100. */
  tiltPct: number;
  /** |net| per 1% move as a percent of the average day's dollar volume; null when the volume is not known. */
  sharePct: number | null;
  netUsd: number; grossUsd: number;
  line: string;
}

const usd = (v: number): string => {
  const a = Math.abs(v), s = v < 0 ? "-" : "";
  return a >= 1e9 ? `${s}$${(a / 1e9).toFixed(2)} billion` : a >= 1e6 ? `${s}$${(a / 1e6).toFixed(1)} million` : a >= 1e3 ? `${s}$${(a / 1e3).toFixed(0)} thousand` : `${s}$${a.toFixed(0)}`;
};

/** `callUsd`, `putUsd`: each side's dollars per 1% move summed by itself over the map (puts as a positive size). `strikes`: how many strikes the map holds. */
export function gexScale(map: { callUsd: number; putUsd: number; strikes: number }, volume: { usd: number; n: number } | null, name: string): GexScale | null {
  const call = Math.abs(map.callUsd), put = Math.abs(map.putUsd), strikes = map.strikes;
  if (!Number.isFinite(call) || !Number.isFinite(put)) return null;
  const net = call - put, gross = call + put;
  if (!(gross > 0) || strikes < 3) return null;
  const tiltPct = (net / gross) * 100;
  const side = Math.abs(tiltPct) < BALANCED_TILT_PCT ? "the call side and the put side nearly offset"
    : tiltPct > 0 ? "it leans to the call side, which in the model means dealer hedging works against moves"
    : "it leans to the put side, which in the model means dealer hedging adds to moves";
  const sharePct = volume && volume.usd > 0 ? (Math.abs(net) / volume.usd) * 100 : null;
  const size = sharePct == null ? `Its size against an average day of trading is not given: ${name}'s daily volume could not be read, or it is an index with no share volume of its own.`
    : `For a 1% move the net is ${usd(Math.abs(net))} of modelled hedging, ${sharePct < 0.1 ? "under 0.1" : sharePct.toFixed(1)}% of ${name}'s average day of trading (${usd(volume!.usd)}, last ${volume!.n} sessions): ${sharePct < SHARE_SMALL_PCT ? "small" : sharePct < SHARE_LARGE_PCT ? "noticeable" : "large"} against the tape (fixed cut-offs at 1% and 5%, not measured effects).`;
  return {
    tiltPct, sharePct, netUsd: net, grossUsd: gross,
    line: `${name}'s gamma map, ${strikes} strikes within 15% of the price and the 12 nearest expirations inside 45 days: calls ${usd(call)} against puts ${usd(put)} per 1% move, a net of ${usd(net)}, ${tiltPct >= 0 ? "+" : "-"}${Math.abs(tiltPct).toFixed(0)}% of the two added together: ${side}. ${size} A model: it assumes dealers hold the other side of all open interest, and it has not been tested against history here.`,
  };
}
