// A second, separate working-out of the SPX same-day (0DTE) option levels, used to check the first.
//
// The served levels come from server/odteForward.ts (per-strike exposures), server/gammaProfile.ts (the
// turning point) and shared/odteMap.ts (which strike is the ceiling, floor and pin). This module redoes all
// of that arithmetic from the same raw inputs with its own code: its own normal distribution, its own
// option-price formula and volatility solver, its own gamma, its own sums, its own search for the turning
// point and its own choice of strikes. It imports none of those modules. If the two disagree, one of them
// has a mistake, and the card says which level and by how much.
//
// What it shows: that two separate pieces of code agree on the arithmetic. What it does not show:
//   - that the inputs both use are right. Shared, and so not checked: Schwab's bid, ask, open interest,
//     volume and volatility for each contract (and the cleaning of the volatility to a decimal); the index
//     price; which expiry is "today's"; the time left to each contract's settlement, including the
//     morning- and afternoon-settled contracts on a monthly Friday and the clock used outside the session;
//     how many contracts each one counts for (open interest, or the labelled fallback that adds volume);
//     the rate and dividend yield;
//   - that the rules for choosing a level are the right rules. They are the same rules by design, copied
//     from the first calculation: strikes within 3% of the price, a level within 2% carrying at least 1% of
//     the exposure, the pin within 1.5%, a strike within 0.03% counted as "at" the price, whole-dollar
//     comparison with the higher strike winning a tie, a 101-point search across 5% either way for the
//     turning point, the nearest sign change;
//   - that the method's assumptions hold (above all, dealers long every call and short every put);
//   - that a level will hold.
// Known gap: a sign change so small that one calculation keeps it and the other drops it as rounding (under a
// millionth of the peak) would show as a failed check with nothing wrong. Rare, and not handled.
// Checked: ceiling, floor, pin level and turning point. Not checked: pockets, shelves, the priced range and
// the with-volume levels.
export interface CheckContract {
  strike: number;
  side: "C" | "P";
  /** Contracts counted (open interest, or the labelled fallback weight). */
  weight: number;
  bid: number | null;
  ask: number | null;
  /** Schwab's volatility as a decimal; 0 when it gave none. */
  vendorIv: number;
  /** Years to this contract's settlement, on the calendar clock. */
  T: number;
}

// ── own normal distribution ────────────────────────────────────────────────────────────────────────────
const SQRT_PI = 1.7724538509055160273;
const SQRT_2 = 1.4142135623730950488;

/** erf by its Taylor series for |x| < 3 and by a continued fraction for the tail. Accurate to ~1e-13. */
export function checkErf(x: number): number {
  if (!Number.isFinite(x)) return x > 0 ? 1 : x < 0 ? -1 : NaN;
  const a = Math.abs(x);
  let v: number;
  if (a < 3) {
    let term = a, sum = a;
    for (let n = 1; n < 200; n++) {
      term *= -(a * a) / n;
      const add = term / (2 * n + 1);
      sum += add;
      if (Math.abs(add) < 1e-17 * Math.abs(sum)) break;
    }
    v = (2 / SQRT_PI) * sum;
  } else {
    // erfc(a) = exp(-a^2) / (a sqrt(pi)) x 1 / (1 + 1/(2a^2) / (1 + 2/(2a^2) / (1 + ...)))
    let f = 0;
    for (let k = 60; k >= 1; k--) f = (k / 2) / (a + f);
    v = 1 - Math.exp(-a * a) / (SQRT_PI * (a + f));
  }
  return x < 0 ? -v : v;
}

export function checkNormCdf(x: number): number {
  return 0.5 * (1 + checkErf(x / SQRT_2));
}

function density(x: number): number {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
}

// ── own option price, volatility solver and gamma ──────────────────────────────────────────────────────
export function checkPrice(S: number, K: number, sigma: number, T: number, r: number, q: number, side: "C" | "P"): number {
  const vol = sigma * Math.sqrt(T);
  const fwd = S * Math.exp((r - q) * T);
  const dPlus = Math.log(fwd / K) / vol + vol / 2;
  const dMinus = dPlus - vol;
  const disc = Math.exp(-r * T);
  return side === "C"
    ? disc * (fwd * checkNormCdf(dPlus) - K * checkNormCdf(dMinus))
    : disc * (K * checkNormCdf(-dMinus) - fwd * checkNormCdf(-dPlus));
}

/** The volatility whose price equals `price`, by halving the interval [0.001, 5]; null when none is inside it. */
export function checkSolveSigma(price: number, S: number, K: number, T: number, r: number, q: number, side: "C" | "P"): number | null {
  if (!(price > 0 && S > 0 && K > 0 && T > 0)) return null;
  let lo = 0.001, hi = 5;
  const fLo = checkPrice(S, K, lo, T, r, q, side) - price;
  const fHi = checkPrice(S, K, hi, T, r, q, side) - price;
  if (!(fLo <= 0 && fHi >= 0)) return null; // the price is under the least or over the most this range can give
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (checkPrice(S, K, mid, T, r, q, side) < price) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Inside this many years a contract's volatility is solved from its own bid and ask. */
export const CHECK_SOLVE_MAX_T = 3 / 365;

/**
 * The volatility the method uses for one contract: solved from the middle of a two-sided quote when
 * settlement is within three days and the answer is between 0.5% and 499%, otherwise Schwab's figure.
 */
export function checkSigma(c: CheckContract, spot: number, r: number, q: number): number {
  const { bid, ask, T } = c;
  if (T > 0 && T <= CHECK_SOLVE_MAX_T && bid != null && ask != null && Number.isFinite(bid) && Number.isFinite(ask)
    && bid > 0 && ask >= bid && spot > 0 && c.strike > 0) {
    const s = checkSolveSigma((bid + ask) / 2, spot, c.strike, T, r, q, c.side);
    if (s != null && s > 0.005 && s < 4.99) return s;
  }
  return c.vendorIv;
}

export function checkGamma(S: number, K: number, sigma: number, T: number, r: number, q: number): number {
  if (!(S > 0 && K > 0 && sigma > 0 && T > 0)) return 0;
  const vol = sigma * Math.sqrt(T);
  const dPlus = (Math.log(S / K) + (r - q) * T) / vol + vol / 2;
  return Math.exp(-q * T) * density(dPlus) / (S * vol);
}

/** Dollars of dealer hedging per 1% move for `contracts` contracts: gamma x contracts x 100 x S^2 x 1%. */
function exposure(gamma: number, contracts: number, S: number): number {
  return gamma * contracts * 100 * S * S * 0.01;
}

// ── the levels, worked out again ───────────────────────────────────────────────────────────────────────
export interface RecomputedLevels {
  /** Net exposure per strike within 3% of the price (the strikes the map is drawn from). */
  strikes: Array<{ strike: number; gex: number }>;
  priced: number;
  unpriced: number;
  pin: number | null;
  ceiling: number | null;
  floor: number | null;
  /** The turning point as the method defines it (volatility solved with the carry r and q). */
  turningPoint: number | null;
  /** The same search with the exposures' own volatility (Schwab's figure kept when no quote solves): how far that one choice moves it. */
  turningPointSameVol: number | null;
  /** Every sign change found in the turning-point search. */
  crossings: number[];
  /**
   * For each level, every strike that qualifies for it under the rules and whose exposure, in THIS
   * calculation, is within CHECK_TIE_REL of the one picked. More than one entry is a near tie.
   */
  ties: { ceiling: number[]; floor: number[]; pin: number[] };
}

/** Two qualifying strikes are a near tie when the smaller exposure is within this share of the larger. */
export const CHECK_TIE_REL = 0.001;

export interface RecomputeInput {
  spot: number;
  contracts: readonly CheckContract[];
  /** Rate and dividend yield the method prices gamma with. */
  r: number;
  q: number;
}

const BAND = 0.02;        // strikes within 2% of the price can be a level
const MIN_SHARE = 0.01;   // and must carry at least 1% of the gross exposure
const PIN_BAND = 0.015;   // the pin is within 1.5%
const AT_BAND = 0.0003;   // within 0.03% a strike is "at" the price: neither above nor below
const MAP_BAND = 0.03;    // the map keeps strikes within 3%
const GRID_LOW = 0.95, GRID_HIGH = 1.05, GRID_POINTS = 101;
const NOISE = 1e-6;       // a crossing between points under a millionth of the peak is rounding, not a level

function crossingsOf(rows: Array<{ strike: number; sign: number; sigma: number; T: number; weight: number }>, spot: number, r: number, q: number): number[] {
  if (!(spot > 0) || rows.length === 0) return [];
  const net = (S: number) => {
    let t = 0;
    for (const x of rows) t += x.sign * exposure(checkGamma(S, x.strike, x.sigma, x.T, r, q), x.weight, S);
    return t;
  };
  const lo = GRID_LOW * spot, step = (GRID_HIGH * spot - lo) / (GRID_POINTS - 1);
  const pts: Array<{ s: number; g: number }> = [];
  for (let i = 0; i < GRID_POINTS; i++) { const s = lo + i * step; pts.push({ s, g: net(s) }); }
  let peak = 0;
  for (const p of pts) if (Number.isFinite(p.g)) peak = Math.max(peak, Math.abs(p.g));
  const floor = NOISE * peak;
  const found: number[] = [];
  let last: { s: number; g: number } | null = null;
  for (const p of pts) {
    if (!Number.isFinite(p.g) || p.g === 0 || Math.abs(p.g) < floor) continue;
    if (last && (last.g > 0) !== (p.g > 0)) {
      let a = last.s, b = p.s;
      const positiveAtA = last.g > 0;
      for (let i = 0; i < 60 && b - a > 1e-9 * Math.max(1, Math.abs(a)); i++) {
        const m = (a + b) / 2, g = net(m);
        if (g === 0) { a = b = m; break; }
        if ((g > 0) === positiveAtA) a = m; else b = m;
      }
      found.push((a + b) / 2);
    }
    last = p;
  }
  return found;
}

function nearest(xs: readonly number[], spot: number): number | null {
  let best: number | null = null;
  for (const x of xs) if (best == null || Math.abs(x - spot) < Math.abs(best - spot)) best = x;
  return best;
}

export function recomputeLevels(input: RecomputeInput): RecomputedLevels {
  const { spot, r, q } = input;
  const byStrike = new Map<number, number>();
  const flipRows: Array<{ strike: number; sign: number; sigma: number; T: number; weight: number }> = [];
  const sameVolRows: typeof flipRows = [];
  let priced = 0, unpriced = 0;
  for (const c of input.contracts) {
    if (!(c.T > 0) || !Number.isFinite(c.strike)) continue;
    if (!(c.weight > 0)) continue;
    const sign = c.side === "C" ? 1 : -1;
    // Exposures: volatility solved and gamma priced with the same r and q.
    const sigma = checkSigma(c, spot, r, q);
    const g = checkGamma(spot, c.strike, sigma, c.T, r, q);
    if (g > 0 && Number.isFinite(g)) {
      byStrike.set(c.strike, (byStrike.get(c.strike) ?? 0) + sign * exposure(g, c.weight, spot));
      priced++;
      sameVolRows.push({ strike: c.strike, sign, sigma, T: c.T, weight: c.weight });
    } else {
      if (!byStrike.has(c.strike)) byStrike.set(c.strike, 0);
      unpriced++;
    }
    // Turning point: volatility solved with r and q (the profile's choice); no usable volatility, no row.
    const vendor = c.vendorIv > 0 ? c.vendorIv : NaN;
    const sigmaCarry = checkSigma({ ...c, vendorIv: vendor }, spot, r, q);
    if (Number.isFinite(sigmaCarry) && sigmaCarry > 0) flipRows.push({ strike: c.strike, sign, sigma: sigmaCarry, T: c.T, weight: c.weight });
  }
  const strikes = Array.from(byStrike, ([strike, gex]) => ({ strike, gex }))
    .filter((s) => Math.abs(s.strike - spot) / spot <= MAP_BAND)
    .sort((a, b) => a.strike - b.strike);

  // Which strike is which: whole dollars, as the map shows them; among equals the higher strike.
  let gross = 0;
  for (const s of strikes) gross += Math.abs(s.gex);
  type Pick = { strike: number; v: number } | null;
  type Cand = { strike: number; v: number };
  let pin = null as Pick;
  let ceiling = null as Pick;
  let floor = null as Pick;
  const eligible = { ceiling: [] as Cand[], floor: [] as Cand[], pin: [] as Cand[] };
  if (priced >= 10) {
    for (let i = strikes.length - 1; i >= 0; i--) {
      const s = strikes[i];
      const dist = Math.abs(s.strike - spot) / spot;
      if (dist > BAND || !(gross > 0) || Math.abs(s.gex) / gross < MIN_SHARE) continue;
      const v = Math.round(s.gex);
      if (!(v > 0)) continue;
      const at = Math.abs(s.strike - spot) < spot * AT_BAND;
      const c = { strike: s.strike, v };
      if (dist <= PIN_BAND) { eligible.pin.push(c); if (!pin || v > pin.v) pin = c; }
      if (!at && s.strike > spot) { eligible.ceiling.push(c); if (!ceiling || v > ceiling.v) ceiling = c; }
      if (!at && s.strike < spot) { eligible.floor.push(c); if (!floor || v > floor.v) floor = c; }
    }
  }
  const tied = (list: Cand[], top: Pick) => (top ? list.filter((c) => c.v >= top.v * (1 - CHECK_TIE_REL)).map((c) => c.strike) : []);
  const ties = { ceiling: tied(eligible.ceiling, ceiling), floor: tied(eligible.floor, floor), pin: tied(eligible.pin, pin) };
  const crossings = priced >= 10 ? crossingsOf(flipRows, spot, r, q) : [];
  return {
    strikes, priced, unpriced,
    pin: pin?.strike ?? null, ceiling: ceiling?.strike ?? null, floor: floor?.strike ?? null,
    turningPoint: nearest(crossings, spot),
    turningPointSameVol: priced >= 10 ? nearest(crossingsOf(sameVolRows, spot, r, q), spot) : null,
    crossings,
    ties,
  };
}

// ── the comparison the card shows ──────────────────────────────────────────────────────────────────────
/** What the forward keeps of the second calculation: its levels, and the exposure that differs most. */
export interface LevelRecheck {
  priced: number;
  pin: number | null;
  ceiling: number | null;
  floor: number | null;
  turningPoint: number | null;
  turningPointSameVol: number | null;
  /** Every sign change the second calculation found (the turning point is the one nearest the price). */
  crossings: number[];
  /** Per level, the qualifying strikes that are a near tie with the one picked, by this calculation's own exposures. */
  ties: RecomputedLevels["ties"];
  /** The strike whose exposure differs most between the two, as a share of the largest exposure on the map. */
  worstStrike: { strike: number; servedGex: number; checkedGex: number; sharePct: number } | null;
}

/** Compares the two calculations' per-strike exposures and keeps the second one's levels. */
export function summarizeRecheck(servedStrikes: ReadonlyArray<{ strike: number; gex: number }>, re: RecomputedLevels): LevelRecheck {
  let peak = 0;
  for (const s of servedStrikes) peak = Math.max(peak, Math.abs(s.gex));
  for (const s of re.strikes) peak = Math.max(peak, Math.abs(s.gex));
  const mine = new Map(re.strikes.map((s) => [s.strike, s.gex] as const));
  const theirs = new Map(servedStrikes.map((s) => [s.strike, s.gex] as const));
  let worst: LevelRecheck["worstStrike"] = null;
  for (const k of new Set([...mine.keys(), ...theirs.keys()])) {
    const a = theirs.get(k) ?? 0, b = mine.get(k) ?? 0;
    const sharePct = peak > 0 ? (Math.abs(a - b) / peak) * 100 : 0;
    if (!worst || sharePct > worst.sharePct) worst = { strike: k, servedGex: a, checkedGex: b, sharePct };
  }
  return {
    priced: re.priced, pin: re.pin, ceiling: re.ceiling, floor: re.floor,
    turningPoint: re.turningPoint, turningPointSameVol: re.turningPointSameVol, crossings: re.crossings, ties: re.ties, worstStrike: worst,
  };
}

export interface ServedLevels {
  pin: number | null;
  ceiling: number | null;
  floor: number | null;
  /** Served to the whole point. */
  turningPoint: number | null;
  /** The index price: used only to tell two equally distant sign changes from a real difference. */
  spot?: number | null;
}

export interface LevelCheckRow {
  name: string;
  served: number | null;
  checked: number | null;
  match: boolean;
  /** Set when the two named different prices that are a near tie: not a failure, and said on the card. */
  nearTie?: boolean;
}

export interface LevelCheck {
  state: "match" | "differs";
  rows: LevelCheckRow[];
  contracts: number;
  worstStrike: LevelRecheck["worstStrike"];
  /** How far the turning point moves if it used the exposures' own volatility. Information, not a failure. */
  turningPointVolChoicePts: number | null;
  sentence: string;
  basis: string;
}

/** Two exposures agree when they are within this share of the largest exposure on the map. */
export const CHECK_EXPOSURE_TOL = 0.005;
/** The turning point is served to the whole point; within this many points the two agree. */
export const CHECK_TURNING_TOL_PTS = 1;

export const levelCheckBasis = (pinName = "pin"): string =>
  `The ceiling, floor, ${pinName} and turning point above are worked out a second time by separate code and the two answers are compared. Agreement means the two calculations agree on the arithmetic. It does not check what they share: Schwab's bid, ask, open interest, volume and volatility for each contract, the index price, which expiry is used, the time left to settlement, how many contracts each one counts for, and the rate and dividend yield. The rules for choosing each level are the same in both by design. Not checked: pockets, shelves, the priced range and the with-volume levels. It does not test the method's assumptions (dealers long every call and short every put), and it says nothing about whether a level will hold.`;

const lvl = (n: number | null) => (n == null ? "none" : n.toLocaleString("en-US", { maximumFractionDigits: 0 }));

/** `pinName` is the map's pin in the desk's words: the caller passes it from the one naming table, since this file imports nothing. */
export function compareLevels(served: ServedLevels, re: LevelRecheck, pinName = "pin"): LevelCheck {
  // A near tie: the strike shown is not the one the check picked, but it qualifies for that level under the
  // check's own rules and its exposure, in the check's own numbers, is within a tenth of a percent of the
  // pick's. Which is "largest" then turns on the last decimal place. A strike that does not qualify (wrong
  // side of the price, too far, too small, negative) is never a tie.
  const strikeRow = (name: LevelCheckRow["name"], a: number | null, b: number | null, tied: readonly number[]): LevelCheckRow => {
    if (a === b) return { name, served: a, checked: b, match: true };
    const tie = a != null && b != null && tied.includes(a);
    return { name, served: a, checked: b, match: tie, ...(tie ? { nearTie: true } : {}) };
  };
  const turningRow = (): LevelCheckRow => {
    const a = served.turningPoint, b = re.turningPoint;
    const base = { name: "turning point" as const, served: a, checked: b == null ? null : Math.round(b) };
    if (a == null || b == null) return { ...base, match: a == null && b == null };
    if (Math.abs(a - b) <= CHECK_TURNING_TOL_PTS) return { ...base, match: true };
    // Two sign changes about equally far from the price: the "nearest" is then a coin toss between them.
    const spot = served.spot;
    const tie = spot != null && re.crossings.some((c) => Math.abs(a - c) <= CHECK_TURNING_TOL_PTS && Math.abs(Math.abs(c - spot) - Math.abs(b - spot)) <= CHECK_TURNING_TOL_PTS);
    return { ...base, match: tie, ...(tie ? { nearTie: true } : {}) };
  };
  const rows: LevelCheckRow[] = [
    strikeRow("ceiling", served.ceiling, re.ceiling, re.ties?.ceiling ?? []),
    strikeRow("floor", served.floor, re.floor, re.ties?.floor ?? []),
    strikeRow(pinName, served.pin, re.pin, re.ties?.pin ?? []),
    turningRow(),
  ];
  const worst = re.worstStrike;
  const exposuresAgree = !worst || worst.sharePct <= CHECK_EXPOSURE_TOL * 100;
  const bad = rows.filter((x) => !x.match);
  const ties = rows.filter((x) => x.nearTie);
  const state: LevelCheck["state"] = bad.length === 0 && exposuresAgree ? "match" : "differs";
  const volPts = re.turningPoint != null && re.turningPointSameVol != null ? Math.abs(re.turningPoint - re.turningPointSameVol) : null;
  let sentence: string;
  if (state === "match") {
    sentence = `Checked: a second, separate calculation from the same ${re.priced.toLocaleString("en-US")} priced contracts gives the same ceiling, floor, ${pinName} and turning point.`;
    if (ties.length) {
      sentence = `Checked: a second, separate calculation from the same ${re.priced.toLocaleString("en-US")} priced contracts agrees, with a near tie on the ${ties.map((x) => `${x.name} (${lvl(x.served)} shown; ${lvl(x.checked)} is as large to within a tenth of a percent)`).join(" and the ")}.`;
    }
  } else {
    const parts = bad.map((x) => `${x.name}: shown ${lvl(x.served)}, the check gives ${lvl(x.checked)}`);
    if (!exposuresAgree && worst) parts.push(`the exposure at ${lvl(worst.strike)} differs by ${worst.sharePct.toFixed(1)}% of the largest on the map`);
    sentence = `Check failed: the second calculation does not agree (${parts.join("; ")}). The levels shown may be wrong.`;
  }
  return { state, rows, contracts: re.priced, worstStrike: worst, turningPointVolChoicePts: volPts, sentence, basis: levelCheckBasis(pinName) };
}

/** The card's line: the check's own sentence, or a plain statement that these levels were not checked. */
export function levelCheckLine(c: LevelCheck | null | undefined): string {
  return c ? c.sentence : "Not checked: the second calculation did not run for this read, so the levels above have not been compared.";
}

