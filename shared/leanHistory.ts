// What the price-based part of the direction call has done before, for this ticker.
//
// Owner, 2026-12-03: "to really get a better probability". The direction call is a score from hand-set
// rules. The only honest way to put a frequency beside it is to count. The option-based inputs cannot be
// counted backwards (the desk has no old option chains), but the price-based ones can: trend, momentum, RSI,
// strength against SPY and the market backdrop need only daily closes, and ten years of those are loaded.
//
// So for every past session the same rules are run on the closes known that evening (never a later one),
// and the next session's close says whether the call was right. The card then reports, for calls on the
// same side at least as strong as today's: how many there were and how many were right, beside the count for
// every day. Close to close; the live call is saved intraday, which is said. Counts, never a rate without
// its n. Pure, no I/O.
import { gradeLean, tickerLean, LEAN_FLAT_PCT, type LeanInput } from "./tickerLean";

export interface DayClose { day: string; close: number }
export interface PastCall { day: string; score: number; direction: "up" | "down" | "none"; outcome: "right" | "wrong" | "flat" | null; /** The fear gauge's close that day, when read. */ vix?: number | null; /** The next close against this one, on the same flat band the calls are graded with. */ next: "higher" | "lower" | "flat" | null }

/** The inputs the history can supply for session `k`: closes through k, SPY and the fear gauge that day. */
export interface HistoryExtra { sector?: readonly (number | null)[]; sectorFund?: string | null; sectorName?: string | null; vix3m?: readonly (number | null)[] }
export function priceOnlyInput(closes: readonly number[], k: number, spy: readonly (number | null)[], vix: readonly (number | null)[], marketIsSelf: boolean, extra: HistoryExtra = {}): LeanInput {
  const pct = (a: number | null | undefined, b: number | null | undefined) => (a != null && b != null && a > 0 && b > 0 ? (a / b - 1) * 100 : null);
  const s5t = k >= 5 ? pct(closes[k], closes[k - 5]) : null, s5m = k >= 5 ? pct(spy[k], spy[k - 5]) : null;
  const s5s = k >= 5 && extra.sector ? pct(extra.sector[k], extra.sector[k - 5]) : null;
  return {
    spot: closes[k], closes: closes.slice(Math.max(0, k - 63), k), todayPct: k >= 1 ? pct(closes[k], closes[k - 1]) : null,
    volumePace: null, ceiling: null, floor: null, gammaBelowOverAbove: null, pricedMiddle: null, flowUp: null, flowDown: null,
    strength5: marketIsSelf || s5t == null || s5m == null ? null : s5t - s5m,
    marketPct: k >= 1 ? pct(spy[k], spy[k - 1]) : null, vixPct: k >= 1 ? pct(vix[k], vix[k - 1]) : null, marketIsSelf,
    sector5: s5s == null || s5m == null ? null : s5s - s5m, sectorFund: extra.sectorFund ?? null, sectorName: extra.sectorName ?? null,
    vix: vix[k] ?? null, vix3m: extra.vix3m ? extra.vix3m[k] ?? null : null, vvix: null,
  };
}

/** Every past session's price-only call and what the next close did. The last session has no outcome yet. */
export function pastCalls(days: readonly DayClose[], spyByDay: Readonly<Record<string, number>>, vixByDay: Readonly<Record<string, number>>, marketIsSelf = false, more: { sectorByDay?: Readonly<Record<string, number>>; sectorFund?: string | null; sectorName?: string | null; vix3mByDay?: Readonly<Record<string, number>> } = {}): PastCall[] {
  const d = days.filter((x) => x && Number.isFinite(x.close) && x.close > 0);
  const c = d.map((x) => x.close), spy = d.map((x) => spyByDay[x.day] ?? null), vix = d.map((x) => vixByDay[x.day] ?? null);
  const extra: HistoryExtra = {
    sector: more.sectorByDay ? d.map((x) => more.sectorByDay![x.day] ?? null) : undefined, sectorFund: more.sectorFund, sectorName: more.sectorName,
    vix3m: more.vix3mByDay ? d.map((x) => more.vix3mByDay![x.day] ?? null) : undefined,
  };
  const out: PastCall[] = [];
  for (let k = 25; k < d.length; k++) {
    const l = tickerLean(priceOnlyInput(c, k, spy, vix, marketIsSelf, extra));
    const next = k + 1 < d.length ? c[k + 1] : null;
    out.push({
      day: d[k].day, score: l.score, direction: l.direction, vix: vix[k] ?? null,
      outcome: next == null || l.direction === "none" ? null : (gradeLean(l.direction, c[k], next) as "right" | "wrong" | "flat"),
      next: next == null ? null : Math.abs((next / c[k] - 1) * 100) < LEAN_FLAT_PCT ? "flat" : next > c[k] ? "higher" : "lower",
    });
  }
  return out;
}

export const HISTORY_MIN = 30;
/** The fear gauge's bands the count is split by. Hand-set. */
export const VIX_BANDS: ReadonlyArray<{ name: string; from: number; to: number }> = [
  { name: "under 16", from: 0, to: 16 }, { name: "16 to 24", from: 16, to: 24 }, { name: "24 or more", from: 24, to: Infinity },
];
export const vixBand = (v: number | null | undefined) => (v != null && Number.isFinite(v) && v > 0 ? VIX_BANDS.find((b) => v >= b.from && v < b.to) ?? null : null);
export interface HistoryRead { state: "ok" | "none" | "thin"; n: number; right: number; wrong: number; flat: number; baseUp: number; baseN: number; lines: string[] }

/**
 * For a call on `direction` with price-only score `score`: past calls on the same side at least that far
 * from 50, and how they went, beside every day's count.
 */
export function historyRead(calls: readonly PastCall[], score: number, direction: "up" | "down" | "none", name: string, years: number, opts: { vixNow?: number | null; inputs?: string } = {}): HistoryRead {
  const inputs = opts.inputs ?? "trend, momentum, RSI, strength against SPY, market backdrop";
  const done = calls.filter((x) => x.next != null);
  const baseN = done.length, baseUp = done.filter((x) => x.next === "higher").length, baseDown = done.filter((x) => x.next === "lower").length;
  // The same footing as the calls: about-flat sessions are set aside in both.
  const base = `Any day in the same ${years.toFixed(1)} years, counted the same way: the next session closed higher in ${baseUp} and lower in ${baseDown}${baseN - baseUp - baseDown ? `, with ${baseN - baseUp - baseDown} about flat` : ""}.`;
  if (direction === "none") return { state: "none", n: 0, right: 0, wrong: 0, flat: 0, baseUp, baseN, lines: [`The price-based inputs alone give no lean today (${score} of 100), so there is no past case to count. ${base}`] };
  const same = done.filter((x) => x.direction === direction && (direction === "up" ? x.score >= score : x.score <= score));
  const right = same.filter((x) => x.outcome === "right").length, wrong = same.filter((x) => x.outcome === "wrong").length, flat = same.length - right - wrong;
  const n = same.length;
  const how = `${direction === "up" ? `${score} or higher` : `${score} or lower`}`;
  const head = `On ${n} past sessions ${name} looked at least as ${direction === "up" ? "strong" : "weak"} as today on the inputs history can count (${score} of 100 on those alone).`;
  const counted = `History can only count the inputs that come from daily closes (${inputs}). On those alone today scores ${score} of 100, which is why that figure can differ from the call above; the past sessions counted are the ones that scored ${how}.`;
  if (!n) return { state: "thin", n, right, wrong, flat, baseUp, baseN, lines: [`${head} ${base}`, counted] };
  const few = n < HISTORY_MIN ? ` Too few to read much into (under ${HISTORY_MIN}).` : "";
  // The same count on the sessions when the fear gauge closed in today's band.
  const band = vixBand(opts.vixNow);
  let bandLine: string | null = null;
  if (band) {
    const inBand = same.filter((x) => vixBand(x.vix) === band);
    const r = inBand.filter((x) => x.outcome === "right").length, w = inBand.filter((x) => x.outcome === "wrong").length;
    bandLine = inBand.length
      ? `Of those, on the ${inBand.length} when the fear gauge closed ${band.name}, as it reads now (${(opts.vixNow as number).toFixed(1)}): ${direction === "up" ? "higher" : "lower"} in ${r} and ${direction === "up" ? "lower" : "higher"} in ${w}${inBand.length - r - w ? `, with ${inBand.length - r - w} about flat` : ""}.${inBand.length < HISTORY_MIN ? ` Too few to read much into (under ${HISTORY_MIN}).` : ""}`
      : `None of those came with the fear gauge closing ${band.name}, as it reads now (${(opts.vixNow as number).toFixed(1)}).`;
  }
  return {
    state: n < HISTORY_MIN ? "thin" : "ok", n, right, wrong, flat, baseUp, baseN,
    lines: [
      `${head} The next session closed ${direction === "up" ? "higher" : "lower"} in ${right} and ${direction === "up" ? "lower" : "higher"} in ${wrong}${flat ? `, with ${flat} about flat` : ""}.${few}`,
      ...(bandLine ? [bandLine] : []),
      base,
      counted + " Counted close to close on closes known that evening. The rules were written in December 2026 and applied backwards, so this is not a test they were made before; sessions in a row count separately, so the number of independent cases is smaller than it looks; and only a ticker that still trades today has a history to count. It leaves out everything the option market adds. The live call is saved during the session, not at the close.",
    ],
  };
}
