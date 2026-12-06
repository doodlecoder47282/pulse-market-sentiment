// Crypto desk: what the coins that reached the target had that the others did not.
//
// Owner direction, 2026-12-05: "dig deeper into ... what similarities those coins that reach the 5,000,000
// market cap [had] that the others did not ... so we can adjust our framework". The first pass (attention
// marks at the first signal) found no separation. This reads everything else the desk stored per coin:
// the first-signal numbers, the launch bundle, and the first readable one-minute tape.
//
// For each stored number: among graded first signals with a known outcome that recorded it, the coins are
// split at the median into a higher half and a lower half, and the share that touched 2x or the target cap
// is counted in each. A number is listed only when both halves have 50 or more coins, the gap between their
// win shares is at least 2 standard errors of that difference, and the same half does better in the older and
// the newer coins: a screen for what to test next, not a finding.
//
// Three cautions the table carries with it:
//   * The tape and the bundle are read minutes AFTER the first signal (the tape row says how late). A tape
//     number can therefore already contain part of the move it is being compared with. It can only be used
//     as an entry condition at the moment it was read, not at the first signal.
//   * Many numbers are compared at once, so some will separate by chance. Each one that does must hold on
//     coins logged afterwards before it becomes a rule.
//   * Coins with no outcome on record are left out here (most of the log); the tier table gives the worst case.
// Pure, no I/O.

import { firstPerCoin, type ReplayRow } from "./cryptoReplay";
import { holdersUsable } from "./cryptoHolderQueue";

export const PROFILE_VERSION = "profile-2026.12.06-1";
export const PROFILE_MIN_HALF = 50;
/** A gap counts only at this many standard errors of the difference between the two halves' shares. */
export const PROFILE_MIN_SE = 2;
/** A tape read later than this after the signal, or after the coin's sampled peak, is not counted. */
export const TAPE_MAX_MINUTES = 15;
/** Each period (older and newer half of the coins that recorded the number) needs this many coins per half to be checked for direction. */
export const PROFILE_MIN_PERIOD_HALF = 20;

type Get = (r: ReplayRow) => number | null;
const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);
const f = (k: string): Get => (r) => num((r.features as any)?.[k]);
/** The stored tape counts only when it was read soon after the signal and before the coin's sampled peak: read later, it already holds the move it would be compared with. */
export function tapeUsable(r: ReplayRow): boolean {
  const c = (r.features as any)?.candles;
  if (!c || c.state !== "ok") return false;
  const late = num(c.minutesAfterSignal), readAt = num(c.readAt), peakAt = num((r as any).peakAt);
  if (late == null || late > TAPE_MAX_MINUTES) return false;
  return !(readAt != null && peakAt != null && readAt >= peakAt);
}
const tape = (k: string): Get => (r) => (tapeUsable(r) ? num((r.features as any).candles[k]) : null);
const bundle = (k: string): Get => (r) => { const b = (r.features as any)?.bundle; return b && b.state === "ok" ? num(b[k]) : null; };

export const PROFILE_FIELDS: Array<{ key: string; name: string; when: "first signal" | "first signal, or read within 15 minutes of it" | "tape, read later" | "launch bundle, read later"; get: Get }> = [
  { key: "mcapAtSignal", name: "market cap at the signal ($)", when: "first signal", get: (r) => num(r.mcapAtSignal) },
  { key: "liquidityAtSignal", name: "pool liquidity at the signal ($)", when: "first signal", get: (r) => num(r.liquidityAtSignal) },
  { key: "liqToMcap", name: "liquidity as a share of market cap", when: "first signal", get: (r) => (num(r.mcapAtSignal) && num(r.liquidityAtSignal) != null ? (r.liquidityAtSignal as number) / (r.mcapAtSignal as number) : null) },
  { key: "ageMinutes", name: "minutes since the pool was created", when: "first signal", get: f("ageMinutes") },
  { key: "score", name: "the desk's score", when: "first signal", get: f("score") },
  { key: "volAccel", name: "volume acceleration", when: "first signal", get: f("volAccel") },
  { key: "netBuyRatio5m", name: "share of 5-minute trades that were buys", when: "first signal", get: f("netBuyRatio5m") },
  { key: "fomo", name: "the fomo score", when: "first signal", get: f("fomo") },
  { key: "rcLpLockedPct", name: "liquidity locked (%)", when: "first signal", get: f("rcLpLockedPct") },
  { key: "top10Pct", name: "held by the top 10 wallets (%)", when: "first signal, or read within 15 minutes of it", get: (r) => holdersUsable(r.features, r.detectedAt, (r as any).peakAt) },
  { key: "tape.volumeTrend", name: "recent volume against the stretch before (1 = flat)", when: "tape, read later", get: tape("volumeTrend") },
  { key: "tape.upCloseShare", name: "share of recent minutes that closed up", when: "tape, read later", get: tape("upCloseShare") },
  { key: "tape.reclaimShare", name: "latest price as a share of the high so far", when: "tape, read later", get: tape("reclaimShare") },
  { key: "tape.maxDrawdownPct", name: "deepest fall from the high so far (%)", when: "tape, read later", get: tape("maxDrawdownPct") },
  { key: "tape.firstDipPct", name: "size of the first dip from the high (%)", when: "tape, read later", get: tape("firstDipPct") },
  { key: "tape.upperWickShare", name: "upper wicks as a share of the range (selling into rises)", when: "tape, read later", get: tape("upperWickShare") },
  { key: "tape.lowerWickShare", name: "lower wicks as a share of the range (buying into dips)", when: "tape, read later", get: tape("lowerWickShare") },
  { key: "bundle.windowPct", name: "supply bought in the launch window (%)", when: "launch bundle, read later", get: bundle("windowPct") },
  { key: "bundle.sameBlockPct", name: "supply bought in the creation block (%)", when: "launch bundle, read later", get: bundle("sameBlockPct") },
  { key: "bundle.creatorBoughtPct", name: "supply the creator bought (%)", when: "launch bundle, read later", get: bundle("creatorBoughtPct") },
  { key: "bundle.windowWallets", name: "wallets buying in the launch window", when: "launch bundle, read later", get: bundle("windowWallets") },
];

export interface ProfileRow {
  key: string; name: string; when: string;
  /** Coins with a known outcome that recorded this number, and the winners among them. */
  n: number; wins: number;
  median: number | null;
  medianWinners: number | null; medianRest: number | null;
  high: { n: number; wins: number; share: number | null };
  low: { n: number; wins: number; share: number | null };
  /** The gap between the halves' shares, in points, and in standard errors of that difference. */
  gap: number | null; gapSe: number | null;
  /** Same direction in the older and the newer half of these coins; null when a period is too thin to say. */
  steady: boolean | null;
  /** First and last detection among the coins counted (epoch ms). */
  from: number | null; to: number | null;
  /** "higher" or "lower" when that half clears the screen in the whole and in both periods; otherwise why not. */
  separates: "higher" | "lower" | "no" | "not steady" | "too few";
  line: string;
}

const WIN = new Set(["HIT_5M", "DOUBLED"]);
const med = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const share = (w: number, n: number) => (n > 0 ? Math.round((w / n) * 1000) / 10 : null);
const sig = (x: number | null) => (x == null ? "not recorded" : Math.abs(x) >= 1000 ? Math.round(x).toLocaleString("en-US") : Math.abs(x) >= 10 ? x.toFixed(1) : x.toFixed(2));
type Have = { v: number; win: boolean; at: number };
const halves = (have: readonly Have[], m: number) => {
  // Ties at the median go to the lower half, so a number that is mostly one value (a buy share of 1.00) does not fake a split.
  const hi = have.filter((x) => x.v > m), lo = have.filter((x) => x.v <= m);
  const hw = hi.filter((x) => x.win).length, lw = lo.filter((x) => x.win).length;
  return { high: { n: hi.length, wins: hw, share: share(hw, hi.length) }, low: { n: lo.length, wins: lw, share: share(lw, lo.length) } };
};

export function profileRow(field: (typeof PROFILE_FIELDS)[number], priced: readonly ReplayRow[]): ProfileRow {
  const have: Have[] = priced.map((r) => ({ v: field.get(r), win: WIN.has(String(r.outcome)), at: Number(r.detectedAt) })).filter((x): x is Have => x.v != null).sort((a, b) => a.at - b.at);
  const n = have.length, wins = have.filter((x) => x.win).length;
  const m = med(have.map((x) => x.v));
  const { high, low } = m == null ? { high: { n: 0, wins: 0, share: null }, low: { n: 0, wins: 0, share: null } } : halves(have, m);
  const enough = high.n >= PROFILE_MIN_HALF && low.n >= PROFILE_MIN_HALF;
  const gap = high.share != null && low.share != null ? Math.round((high.share - low.share) * 10) / 10 : null;
  const p1 = high.n ? high.wins / high.n : 0, p2 = low.n ? low.wins / low.n : 0;
  const se = enough ? Math.sqrt((p1 * (1 - p1)) / high.n + (p2 * (1 - p2)) / low.n) * 100 : null;
  const gapSe = gap != null && se != null && se > 0 ? Math.round((gap / se) * 10) / 10 : null;
  // The win share itself moved over the record, and several numbers drift with time: a number is listed only
  // when the same half does better in the older AND the newer half of the coins that recorded it (the same
  // middle value in both), so a split that is really "old coins against new coins" does not pass.
  let steady: boolean | null = null;
  if (m != null && n >= 4 * PROFILE_MIN_PERIOD_HALF) {
    const cut = Math.floor(n / 2), a = halves(have.slice(0, cut), m), b = halves(have.slice(cut), m);
    const ok = [a.high.n, a.low.n, b.high.n, b.low.n].every((x) => x >= PROFILE_MIN_PERIOD_HALF);
    if (ok) { const ga = (a.high.share as number) - (a.low.share as number), gb = (b.high.share as number) - (b.low.share as number); steady = ga !== 0 && gb !== 0 && Math.sign(ga) === Math.sign(gb); }
  }
  const clears = enough && gapSe != null && Math.abs(gapSe) >= PROFILE_MIN_SE;
  const separates: ProfileRow["separates"] = !enough ? "too few" : !clears ? "no" : steady !== true ? "not steady" : (gap as number) > 0 ? "higher" : "lower";
  const base = { key: field.key, name: field.name, when: field.when, n, wins, median: m, medianWinners: med(have.filter((x) => x.win).map((x) => x.v)), medianRest: med(have.filter((x) => !x.win).map((x) => x.v)), high, low, gap, gapSe, steady, from: have.length ? have[0].at : null, to: have.length ? have[have.length - 1].at : null, separates };
  const counts = `higher half ${high.wins} of ${high.n}${enough && high.share != null ? ` (${high.share}%)` : ""}, lower half ${low.wins} of ${low.n}${enough && low.share != null ? ` (${low.share}%)` : ""}`;
  const typical = `Typical value ${sig(base.medianWinners)} for those that did, ${sig(base.medianRest)} for the rest.`;
  const of = `recorded on ${n} of ${priced.length} coins with a known outcome`;
  const line = n === 0 ? `${field.name}: not recorded on any coin with a known outcome.`
    : separates === "too few" ? `${field.name}: ${of}, too few in each half to compare (${counts}).`
    : separates === "no" ? `${field.name}: no clear difference (${of}). Touched 2x or the target: ${counts}. ${typical}`
    : separates === "not steady" ? `${field.name}: a gap in the whole record that ${steady === false ? "points the other way in one half of it" : "could not be checked in both halves of it"}, so it is not listed (${of}). Touched 2x or the target: ${counts}.`
    : `${field.name}: the ${separates} half did better, in the older and the newer coins alike (${of}). Touched 2x or the target: ${counts}, a gap of ${Math.abs(gap as number)} points (${Math.abs(gapSe as number)} standard errors). ${typical}`;
  return { ...base, line };
}

export function profileReadout(rows: ReplayRow[]): { version: string; priced: number; wins: number; separating: ProfileRow[]; rest: ProfileRow[]; caveats: string[] } {
  const priced = firstPerCoin(rows).filter((r) => r.outcome && r.outcome !== "OPEN" && r.outcome !== "NO_DATA");
  const all = PROFILE_FIELDS.map((fl) => profileRow(fl, priced));
  const gapOf = (r: ProfileRow) => Math.abs(r.gapSe ?? 0);
  return {
    version: PROFILE_VERSION, priced: priced.length, wins: priced.filter((r) => WIN.has(String(r.outcome))).length,
    separating: all.filter((r) => r.separates === "higher" || r.separates === "lower").sort((a, b) => gapOf(b) - gapOf(a)),
    rest: all.filter((r) => r.separates !== "higher" && r.separates !== "lower"),
    caveats: [
      `Coins are split at the middle value of each number. A number is listed only when both halves have ${PROFILE_MIN_HALF} or more coins, the gap between their shares is at least ${PROFILE_MIN_SE} standard errors, and the same half does better in the older and the newer coins. That is a screen for what to test next, not a finding.`,
      `${PROFILE_FIELDS.length} numbers are compared at once. At ${PROFILE_MIN_SE} standard errors about 1 in 20 numbers with no real effect still passes, so about one of these can be listed by chance. Each must hold on coins logged after this before it becomes a rule.`,
      `A tape is counted only when it was read within ${TAPE_MAX_MINUTES} minutes of the signal and before the coin's sampled peak; read later it already holds the move. Two stored numbers are left out for that reason: how late the tape was read, and how much of the launch-window supply is still held (it is updated until the coin is graded).`,
      "The tape and the launch bundle are recorded only for coins the desk kept on its list, so those rows lean toward coins that stayed alive. Each line says how many coins recorded the number.",
      "Only coins with a known outcome are counted. Most logged coins have none; the table above gives the worst case with those counted as losses.",
    ],

  };
}
