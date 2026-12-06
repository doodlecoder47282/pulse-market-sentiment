// Crypto desk: what the coins that reached the target had that the others did not.
//
// Owner direction, 2026-12-05: "dig deeper into ... what similarities those coins that reach the 5,000,000
// market cap [had] that the others did not ... so we can adjust our framework". The first pass (attention
// marks at the first signal) found no separation. This reads everything else the desk stored per coin:
// the first-signal numbers, the launch bundle, and the first readable one-minute tape.
//
// For each stored number: among graded first signals with a known outcome that recorded it, the coins are
// split at the median into a higher half and a lower half, and the share that touched 2x or the target cap
// is counted in each. A number "separates" only when both halves have 50 or more coins and their win shares
// differ by 8 points or more; that line is hand-set and is a screen for what to test next, not a finding.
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

export const PROFILE_VERSION = "profile-2026.12.06-1";
export const PROFILE_MIN_HALF = 50;
export const PROFILE_MIN_GAP = 8;

type Get = (r: ReplayRow) => number | null;
const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);
const f = (k: string): Get => (r) => num((r.features as any)?.[k]);
const tape = (k: string): Get => (r) => { const c = (r.features as any)?.candles; return c && c.state === "ok" ? num(c[k]) : null; };
const bundle = (k: string): Get => (r) => { const b = (r.features as any)?.bundle; return b && b.state === "ok" ? num(b[k]) : null; };

export const PROFILE_FIELDS: Array<{ key: string; name: string; when: "first signal" | "tape, read later" | "launch bundle, read later"; get: Get }> = [
  { key: "mcapAtSignal", name: "market cap at the signal ($)", when: "first signal", get: (r) => num(r.mcapAtSignal) },
  { key: "liquidityAtSignal", name: "pool liquidity at the signal ($)", when: "first signal", get: (r) => num(r.liquidityAtSignal) },
  { key: "liqToMcap", name: "liquidity as a share of market cap", when: "first signal", get: (r) => (num(r.mcapAtSignal) && num(r.liquidityAtSignal) != null ? (r.liquidityAtSignal as number) / (r.mcapAtSignal as number) : null) },
  { key: "ageMinutes", name: "minutes since the pool was created", when: "first signal", get: f("ageMinutes") },
  { key: "score", name: "the desk's score", when: "first signal", get: f("score") },
  { key: "volAccel", name: "volume acceleration", when: "first signal", get: f("volAccel") },
  { key: "netBuyRatio5m", name: "share of 5-minute trades that were buys", when: "first signal", get: f("netBuyRatio5m") },
  { key: "fomo", name: "the fomo score", when: "first signal", get: f("fomo") },
  { key: "rcLpLockedPct", name: "liquidity locked (%)", when: "first signal", get: f("rcLpLockedPct") },
  { key: "top10Pct", name: "held by the top 10 wallets (%)", when: "first signal", get: f("top10Pct") },
  { key: "tape.minutesAfterSignal", name: "minutes from the signal to the tape read", when: "tape, read later", get: tape("minutesAfterSignal") },
  { key: "tape.volumeTrend", name: "recent volume against the stretch before (1 = flat)", when: "tape, read later", get: tape("volumeTrend") },
  { key: "tape.upCloseShare", name: "share of recent minutes that closed up", when: "tape, read later", get: tape("upCloseShare") },
  { key: "tape.reclaimShare", name: "latest price as a share of the high so far", when: "tape, read later", get: tape("reclaimShare") },
  { key: "tape.maxDrawdownPct", name: "deepest fall from the high so far (%)", when: "tape, read later", get: tape("maxDrawdownPct") },
  { key: "tape.firstDipPct", name: "size of the first dip from the high (%)", when: "tape, read later", get: tape("firstDipPct") },
  { key: "tape.upperWickShare", name: "upper wicks as a share of the range (selling into rises)", when: "tape, read later", get: tape("upperWickShare") },
  { key: "tape.lowerWickShare", name: "lower wicks as a share of the range (buying into dips)", when: "tape, read later", get: tape("lowerWickShare") },
  { key: "bundle.windowPct", name: "supply bought in the launch window (%)", when: "launch bundle, read later", get: bundle("windowPct") },
  { key: "bundle.stillHeldPct", name: "launch-window supply still held (%)", when: "launch bundle, read later", get: bundle("stillHeldPct") },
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
  /** "higher" or "lower" when the half with more winners clears the screen; "no" when it does not; "too few" below the minimum. */
  separates: "higher" | "lower" | "no" | "too few";
  line: string;
}

const WIN = new Set(["HIT_5M", "DOUBLED"]);
const med = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const share = (w: number, n: number) => (n > 0 ? Math.round((w / n) * 1000) / 10 : null);
const sig = (x: number | null) => (x == null ? "not recorded" : Math.abs(x) >= 1000 ? Math.round(x).toLocaleString("en-US") : Math.abs(x) >= 10 ? x.toFixed(1) : x.toFixed(2));

export function profileRow(field: (typeof PROFILE_FIELDS)[number], priced: readonly ReplayRow[]): ProfileRow {
  const have = priced.map((r) => ({ v: field.get(r), win: WIN.has(String(r.outcome)) })).filter((x): x is { v: number; win: boolean } => x.v != null);
  const n = have.length, wins = have.filter((x) => x.win).length;
  const m = med(have.map((x) => x.v));
  // Ties at the median go to the lower half, so a number that is mostly one value (a buy share of 1.00) does not fake a split.
  const hi = have.filter((x) => m != null && x.v > m), lo = have.filter((x) => m != null && x.v <= m);
  const high = { n: hi.length, wins: hi.filter((x) => x.win).length, share: share(hi.filter((x) => x.win).length, hi.length) };
  const low = { n: lo.length, wins: lo.filter((x) => x.win).length, share: share(lo.filter((x) => x.win).length, lo.length) };
  const enough = high.n >= PROFILE_MIN_HALF && low.n >= PROFILE_MIN_HALF;
  const gap = high.share != null && low.share != null ? high.share - low.share : 0;
  const separates: ProfileRow["separates"] = !enough ? "too few" : gap >= PROFILE_MIN_GAP ? "higher" : gap <= -PROFILE_MIN_GAP ? "lower" : "no";
  const base = { key: field.key, name: field.name, when: field.when, n, wins, median: m, medianWinners: med(have.filter((x) => x.win).map((x) => x.v)), medianRest: med(have.filter((x) => !x.win).map((x) => x.v)), high, low, separates };
  const counts = `higher half ${high.wins} of ${high.n}${enough && high.share != null ? ` (${high.share}%)` : ""}, lower half ${low.wins} of ${low.n}${enough && low.share != null ? ` (${low.share}%)` : ""}`;
  const line = n === 0 ? `${field.name}: not recorded on any coin with a known outcome.`
    : separates === "too few" ? `${field.name}: recorded on ${n} coins, too few in each half to compare (${counts}).`
    : separates === "no" ? `${field.name}: no clear difference. Touched 2x or the target: ${counts}. Typical value ${sig(base.medianWinners)} for those that did, ${sig(base.medianRest)} for the rest.`
    : `${field.name}: the ${separates} half did better. Touched 2x or the target: ${counts}. Typical value ${sig(base.medianWinners)} for those that did, ${sig(base.medianRest)} for the rest.`;
  return { ...base, line };
}

export function profileReadout(rows: ReplayRow[]): { version: string; priced: number; wins: number; separating: ProfileRow[]; rest: ProfileRow[]; caveats: string[] } {
  const priced = firstPerCoin(rows).filter((r) => r.outcome && r.outcome !== "OPEN" && r.outcome !== "NO_DATA");
  const all = PROFILE_FIELDS.map((fl) => profileRow(fl, priced));
  const gapOf = (r: ProfileRow) => Math.abs((r.high.share ?? 0) - (r.low.share ?? 0));
  return {
    version: PROFILE_VERSION, priced: priced.length, wins: priced.filter((r) => WIN.has(String(r.outcome))).length,
    separating: all.filter((r) => r.separates === "higher" || r.separates === "lower").sort((a, b) => gapOf(b) - gapOf(a)),
    rest: all.filter((r) => r.separates === "no" || r.separates === "too few"),
    caveats: [
      `Coins are split at the middle value of each number. A number is listed as separating only when both halves have ${PROFILE_MIN_HALF} or more coins and their shares differ by ${PROFILE_MIN_GAP} points or more: a hand-set screen for what to test next, not a finding.`,
      "The tape and the launch bundle are read minutes after the first signal, so a tape number can already contain part of the move. It can be used only as a condition at the moment it was read, never as if it were known at the first signal.",
      `${PROFILE_FIELDS.length} numbers are compared at once, so one or two can separate by chance alone. Each must hold on coins logged after this before it becomes a rule.`,
      "Only coins with a known outcome are counted. Most logged coins have none; the table above gives the worst case with those counted as losses.",
    ],
  };
}
