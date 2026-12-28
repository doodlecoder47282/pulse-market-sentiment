/**
 * server/chainAudit.ts
 * 10 institutional-grade SPX option chain computations.
 * Consumes raw Schwab OptionChainResponse and returns a typed ChainAuditResult.
 *
 * Computations:
 *  1. DEX (Delta Exposure) profile
 *  2. Live Vanna Exposure
 *  3. Live Charm Exposure
 *  4. IV Skew per expiry (25-delta skew)
 *  5. Term Structure (ATM IV by DTE)
 *  6. Unusual Volume Detection (volOiRatio > 2.0)
 *  7. Dealer Positioning Score (-100..+100)
 *  8. GEX Decay Ladder by DTE bucket
 *  9. Settlement probability per strike (nearest expiry, SVI implied distribution)
 * 10. Vol Risk Premium (VRP)
 */

import { ivForClock } from "./chainClock";
import { expirySummary, type ExpiryRow } from "../shared/outlook";
import type { OptionChainResponse } from "./schwab";
import { etEpochMs } from "./etTime";
import { timeToExpiry, settlementStyleOf, type SettlementStyle } from "./timeToExpiry";
import { chainPricingClock } from "./pricingClock";
import { gamma as bsGamma, vega as bsVega, impliedVol, normCdf } from "./greeks";
import { dividendYieldFor, dollarGexPerPct, FLIP_DIV_YIELD, FLIP_RATE, repricedFlipFromRows } from "./gammaProfile";
import { cdfAt, fitImpliedDistribution, type OptionQuote } from "./breedenLitzenberger";

// ─── Internal contract shape ──────────────────────────────────────────────────

export interface Contract {
  strike: number;
  side: "call" | "put";
  expiry: string;              // "YYYY-MM-DD"
  dte: number;                 // whole calendar days (bucket label only; 0 = expires today)
  style: SettlementStyle;      // AM (SOQ, 09:30 ET open) or PM (session close)
  tYears: number;              // timeToExpiry(): calendar minutes to settlement / 525,600, 15-min floor
  sigma?: number;              // effectiveIV(c, spot), cached once per audit (buildChainAudit); no carry, for vanna to zomma
  sigmaCarry?: number;         // the same solved with the rate and dividend yield, for the gamma priced with them
  /** Vendor delta in [-1, 1]; null = missing or Schwab's -999 sentinel (never 0). */
  delta: number | null;
  gamma: number;
  theta: number;
  vega: number;
  rho: number;
  iv: number;                  // Schwab "volatility" field (0-100 scale, we normalise to 0-1)
  theoreticalIV: number | null;
  oi: number;
  volume: number;
  mark: number;
  last: number;
  bid: number;
  ask: number;
  inTheMoney: boolean;
}

// ─── Public result types ──────────────────────────────────────────────────────

/** DEX values are $ delta notional: delta x OI x 100 x spot (customer-side signs: calls +, puts -). */
export interface DEXStrike {
  strike: number;
  callDex: number;
  putDex: number;
  netDex: number;
}

export interface DEXResult {
  profile: DEXStrike[];
  maxPositive: { strike: number; value: number } | null;
  maxNegative: { strike: number; value: number } | null;
  flipStrike: number | null;  // cumulative net DEX flips sign from spot upward
  /** "sign_change": a real sign change in cumulative net DEX above spot; "peak_fallback": no sign change in the
   *  quoted strikes, so the strike with the largest |net DEX| above spot is shown instead (a different thing,
   *  labelled); "none": no strikes above spot. */
  flipMethod: "sign_change" | "peak_fallback" | "none";
  totalCallDex: number;
  totalPutDex: number;
  totalNetDex: number;
  /** "ok": every contract with OI had a delta; "partial": totals cover only the
   *  contracts with a delta (see dexCoverage); "unavailable": none had one
   *  (totals are not an observed zero). */
  dexState?: "ok" | "partial" | "unavailable";
  dexCoverage?: { contractsWithDelta: number; contractsMissingDelta: number; oiMissingShare: number | null };
}

export interface VannaStrike {
  strike: number;
  vannaExposure: number;
}

export interface VannaResult {
  /** Per strike: LONG-HOLDER (aggregate open interest) vanna, calls and puts
   *  added with their own sign as held by a long position; no dealer sign. */
  profile: VannaStrike[];
  peakVannaStrike: number | null;
  totalVannaDollarPerVolPct: number;  // $ per 1% vol move, long-holder sum
  /** Convention of profile / peak / total above. Heatseeker's netVanna uses
   *  the naive DEALER convention (dealers long calls, short puts:
   *  calls minus puts), shown here as totalVannaDealerNaive. */
  convention?: "long-holder-aggregate";
  /** Same $ per +1 vol point with the naive dealer SIGN (calls +, puts -),
   *  the convention of Heatseeker's Net Vanna. Not the same number: this sums
   *  every expiry in the request at r = q = 0, Heatseeker one expiry inside
   *  its display window on its own r/q basis. */
  totalVannaDealerNaive?: number;
}

export interface CharmStrike {
  strike: number;
  charmExposure: number;
}

export interface CharmResult {
  /** Per strike, long-holder (aggregate OI) convention, mixed horizons. */
  profile: CharmStrike[];
  peakCharmStrike: number | null;
  /** $ delta-notional change, spot and IV unchanged, over the next calendar day
   *  or until settlement if that is sooner (0DTE: the decay left into the close).
   *  MIXES two horizons: kept for compatibility; use the split below. */
  totalCharmPerDay: number;
  horizon?: "1d-or-to-settlement";
  /** Contracts settling within the next 24 hours (time to settlement < 1
   *  calendar day; usually today's 0DTE, after the close also tomorrow's
   *  expiry): delta change from now to settlement (terminal delta 1 / 0).
   *  Long-holder sum. */
  totalCharmToSettlement?: number;
  /** All contracts settling later than 24 hours from now: delta change over exactly one calendar day. */
  totalCharmOneDay?: number;
  /** Naive dealer sign (calls +, puts -), comparable with Heatseeker. */
  totalCharmToSettlementDealerNaive?: number;
  totalCharmOneDayDealerNaive?: number;
  convention?: "long-holder-aggregate";
}

// Vomma: vega's sensitivity to IV (∂vega/∂σ). Tells you how vol-of-vol
// scales your vega P&L. High |vomma| = vega itself moves a lot in vol shocks.
export interface VommaStrike {
  strike: number;
  vommaExposure: number;
}

export interface VommaResult {
  profile: VommaStrike[];
  peakVommaStrike: number | null;
  totalVommaDollarPerVolPct: number;  // $/1% vol move on vega
}

// Zomma: gamma's sensitivity to IV (∂gamma/∂σ). Tells you how dealer pinning
// strength flexes when vol regime shifts. Critical for 0DTE GEX modeling.
export interface ZommaStrike {
  strike: number;
  zommaExposure: number;
}

export interface ZommaResult {
  profile: ZommaStrike[];
  peakZommaStrike: number | null;
  totalZommaDollarPerVolPct: number;  // $-gamma change per 1% vol move
}

export interface SkewEntry {
  expiry: string;
  dte: number;
  put25IV: number | null;
  call25IV: number | null;
  atmIV: number | null;
  skew: number | null;         // putIV - callIV
  elevatedFear: boolean;
}

export interface TermStructureEntry {
  expiry: string;
  dte: number;
  atmIV: number | null;
}

export interface TermStructureResult {
  term: TermStructureEntry[];
  contango: boolean | null;
  steepness: number | null;    // back - front in vol points
}

export interface UnusualContract {
  symbol: string;
  strike: number;
  side: "call" | "put";
  expiry: string;
  dte: number;
  volume: number;
  oi: number;
  volOiRatio: number;
  lastPrice: number;
  dollarVolume: number;
  deltaNotional: number | null;   // null when the contract has no delta
}

export interface DealerScoreResult {
  score: number;               // -100..+100
  rawLong: number;
  rawShort: number;
  regime: "call_dominant" | "put_dominant" | "neutral";
}

export interface GEXBucket {
  callWall: number | null;
  putWall: number | null;
  zeroGamma: number | null;
  totalGex: number;            // $ per 1% move, same basis as the flip (see gexBasis)
  contractCount: number;
  /** Walls, totalGex and the flip all use Black-Scholes gamma with our clock
   *  (c.tYears) and effectiveIV, r/q = FLIP_RATE/FLIP_DIV_YIELD, so the regime
   *  sign and the flip cannot disagree. Vendor gamma (unknown T convention)
   *  is no longer mixed in. */
  gexBasis?: "black-scholes-our-clock";
}

export interface GEXDecayResult {
  zerodte: GEXBucket;
  short: GEXBucket;     // 1-2 DTE
  weekly: GEXBucket;    // 3-7 DTE
  monthly: GEXBucket;   // 8+ DTE
  combined: GEXBucket;
}

export interface PinStrike {
  strike: number;
  /** Risk-neutral P(settle within [lower, upper]) in percent (0-100), from the
   *  SVI-smoothed implied distribution of the nearest expiry. */
  prob: number;
  distance: number;         // points from spot
  lower?: number;           // strike - half the local strike spacing
  upper?: number;           // strike + half the local strike spacing
  /** prob / (upper - lower): percent per index point. Strikes are ranked by
   *  this, so a strike in a 25-point-spaced region is not favoured over one
   *  in a 5-point region just because its bin is wider. */
  probPerPoint?: number;
}

export interface PinningMeta {
  method: "svi-implied-settlement-probability";
  measure: "risk-neutral";
  state: "ok" | "unavailable";
  reason: string | null;
  expiry: string | null;
  /** Settlement style fitted: one style only (SPX AM and SPXW PM settle at
   *  different instants on different prices); PM preferred. */
  settlementStyle?: SettlementStyle | null;
  quotesUsed: number;
  coverage: number | null;   // implied mass inside the quoted strike range
  fitRmse: number | null;    // $ per share, OTM price residual RMSE
  note: string;
}

export interface VRPEntry {
  expiry: string;
  dte: number;
  marketIV: number | null;
  theoreticalIV: number | null;
  /** marketIV - theoreticalIV: positive = implied vol above the vendor's model vol (rich). */
  vrp: number | null;
  /** Descriptive, never an instruction. no_model: the vendor's theoretical
   *  vol equals the market IV, so it is not an independent estimate and the
   *  premium is not measurable from this chain. */
  signal: "iv_rich" | "iv_cheap" | "fair" | "no_model" | "n/a";
}

export interface ChainAuditResult {
  // 1
  dex: DEXResult;
  // 2
  vanna: VannaResult;
  // 3
  charm: CharmResult;
  // 3b
  vomma: VommaResult;
  // 3c
  zomma: ZommaResult;
  // 4
  skew: SkewEntry[];
  // 5
  termStructure: TermStructureResult;
  // 6
  unusualVolume: UnusualContract[];
  // 7
  dealerScore: DealerScoreResult;
  // 8
  gexDecay: GEXDecayResult;
  // 9
  pinning: PinStrike[];
  pinningMeta?: PinningMeta;
  // 10
  vrp: VRPEntry[];

  /** One row per expiry in the chain that was read: open interest, its share, max pain, ATM IV and the implied one-sigma move (shared/outlook.ts). */
  expiries: ExpiryRow[];

  // Metadata
  contractsProcessed: number;
  expiriesFound: number;
  dataQuality: "full" | "partial" | "minimal";
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Convert Schwab expiry key like "2025-05-16:5" → "2025-05-16" */
function parseExpiryKey(key: string): string {
  return key.split(":")[0];
}

/** Parse DTE (whole calendar days, bucket label) from expiry string "YYYY-MM-DD" vs now */
function parseDTE(expiryDate: string, nowMs: number = Date.now()): number {
  const exp = new Date(etEpochMs(expiryDate, 16, 0)); // 4pm ET, DST-aware
  const diff = (exp.getTime() - nowMs) / (1000 * 60 * 60 * 24);
  return Math.max(0, Math.round(diff));
}

/** Safe divide */
function safeDivide(a: number, b: number): number {
  if (b === 0 || !isFinite(b)) return 0;
  return a / b;
}

/** Normalise Schwab IV from percentage (e.g. 22.5) to decimal (0.225) */
function normIV(rawIV: number | null | undefined): number {
  if (rawIV == null || !isFinite(rawIV) || rawIV <= 0) return 0;
  // Schwab returns volatility as a percentage (e.g. 22.5 = 22.5%)
  return rawIV > 2 ? rawIV / 100 : rawIV;
}

// ─── Extract contracts from Schwab chain maps ─────────────────────────────────

function extractContracts(
  callExpDateMap: Record<string, Record<string, any[]>>,
  putExpDateMap: Record<string, Record<string, any[]>>,
  nowMs: number = Date.now(),
  /** The instant the day counts (bucket labels only) are measured from. */
  dayMs: number = nowMs,
): Contract[] {
  const contracts: Contract[] = [];

  function processMap(map: Record<string, Record<string, any[]>>, side: "call" | "put") {
    for (const expKey of Object.keys(map)) {
      const expiry = parseExpiryKey(expKey);
      const dte = parseDTE(expiry, dayMs);
      const strikesObj = map[expKey];
      for (const strikeStr of Object.keys(strikesObj)) {
        const strike = parseFloat(strikeStr);
        if (!isFinite(strike)) continue;
        for (const c of strikesObj[strikeStr]) {
          // Settlement-aware clock. A Schwab $SPX chain lists AM-settled SPX
          // monthlies and PM-settled SPXW under the same expiry key; the SPX
          // monthly settles at the 09:30 ET open, SPXW at the close. Settled
          // contracts carry no risk, so they are dropped from every metric.
          const style = settlementStyleOf({
            symbol: c.symbol, optionRoot: c.optionRoot, settlementType: c.settlementType,
          });
          const tte = timeToExpiry(expiry, { nowMs, style });
          if (tte.expired) continue;
          const iv = normIV(c.volatility);
          const theoreticalIV = c.theoreticalVolatility != null && isFinite(c.theoreticalVolatility)
            ? normIV(c.theoreticalVolatility)
            : null;
          contracts.push({
            strike,
            side,
            expiry,
            dte,
            style,
            tYears: tte.years,
            // Missing / sentinel delta is missing, not an observed 0 delta.
            delta: typeof c.delta === "number" && Number.isFinite(c.delta) && Math.abs(c.delta) <= 1 ? c.delta : null,
            gamma: c.gamma ?? 0,
            theta: c.theta ?? 0,
            vega: c.vega ?? 0,
            rho: c.rho ?? 0,
            iv,
            theoreticalIV,
            oi: c.openInterest ?? 0,
            volume: c.totalVolume ?? 0,
            mark: c.mark ?? 0,
            last: c.last ?? 0,
            bid: c.bid ?? 0,
            ask: c.ask ?? 0,
            inTheMoney: c.inTheMoney ?? false,
          });
        }
      }
    }
  }

  processMap(callExpDateMap, "call");
  processMap(putExpDateMap, "put");
  return contracts;
}

// ─── 1. DEX ───────────────────────────────────────────────────────────────────

export function computeDEX(contracts: Contract[], spot: number): DEXResult {
  const strikeMap = new Map<number, DEXStrike>();
  let withDelta = 0, missingDelta = 0, oiMissing = 0, oiTotal = 0;

  for (const c of contracts) {
    if (c.oi > 0) {
      oiTotal += c.oi;
      if (c.delta == null) { missingDelta++; oiMissing += c.oi; } else withDelta++;
    }
    if (c.delta == null) continue; // missing delta: counted above, never summed as 0
    if (!strikeMap.has(c.strike)) {
      strikeMap.set(c.strike, { strike: c.strike, callDex: 0, putDex: 0, netDex: 0 });
    }
    const row = strikeMap.get(c.strike)!;
    // $ delta notional: delta x OI x 100 (shares per contract) x S ($/share).
    // Puts keep their negative sign from Schwab. The old value stopped at
    // shares (no x S) while the panel printed it with "$": 1/S of the real
    // dollars (SPX 6,700: 1.5M delta-shares printed "$1.5M", really $10.05B). Vendor delta outside
    // [-1, 1] (Schwab's -999 closed-market sentinel) is skipped, not summed.
    const dex = c.delta * c.oi * 100 * spot;
    if (c.side === "call") row.callDex += dex;
    else row.putDex += dex;
    row.netDex = row.callDex + row.putDex;
  }

  const profile = Array.from(strikeMap.values()).sort((a, b) => a.strike - b.strike);

  // A strike is the largest positive (negative) only if its net DEX IS positive
  // (negative). When every strike nets to zero, or no contract carried a delta,
  // there is no such strike: null, never "strike 2,000, $0".
  const maxPositive = profile.reduce<DEXStrike | null>((best, p) =>
    p.netDex > 0 && p.netDex > (best?.netDex ?? 0) ? p : best, null);
  const maxNegative = profile.reduce<DEXStrike | null>((best, p) =>
    p.netDex < 0 && p.netDex < (best?.netDex ?? 0) ? p : best, null);

  // Flip strike: walking up from spot, first strike where cumulative net DEX changes sign.
  // Seed with total net DEX below spot so the cumulative reflects full dealer inventory, not just
  // the strikes above. Without the seed, cumDex starts at 0 and often never "flips" (monotonic).
  const aboveSpot = profile.filter(p => p.strike >= spot);
  const belowSpot = profile.filter(p => p.strike < spot);
  let cumDex = belowSpot.reduce((s, p) => s + p.netDex, 0);
  let flipStrike: number | null = null;
  for (const p of aboveSpot) {
    const prev = cumDex;
    cumDex += p.netDex;
    if ((prev < 0 && cumDex >= 0) || (prev > 0 && cumDex <= 0)) {
      flipStrike = p.strike;
      break;
    }
  }
  // Fallback: no sign change above spot inside the quoted strikes. The strike
  // with the largest |netDex| above spot is shown instead, and NAMED as such
  // (flipMethod "peak_fallback"): it is where dealer delta inventory is
  // largest, not where it flips, and the card says which it is showing.
  let flipMethod: DEXResult["flipMethod"] = flipStrike != null ? "sign_change" : "none";
  if (flipStrike == null && aboveSpot.length > 0) {
    // (The old seed `Math.abs(best?.netDex ?? -Infinity)` was Infinity, so this
    // branch never produced a strike: the card showed a dash, never the peak.)
    const peak = aboveSpot.reduce<DEXStrike | null>((best, p) =>
      best == null || Math.abs(p.netDex) > Math.abs(best.netDex) ? p : best, null);
    flipStrike = peak ? peak.strike : null;
    if (flipStrike != null) flipMethod = "peak_fallback";
  }

  const totalCallDex = profile.reduce((s, p) => s + p.callDex, 0);
  const totalPutDex = profile.reduce((s, p) => s + p.putDex, 0);
  const totalNetDex = totalCallDex + totalPutDex;

  return {
    profile,
    maxPositive: maxPositive ? { strike: maxPositive.strike, value: maxPositive.netDex } : null,
    maxNegative: maxNegative ? { strike: maxNegative.strike, value: maxNegative.netDex } : null,
    flipStrike,
    flipMethod,
    totalCallDex,
    totalPutDex,
    totalNetDex,
    dexState: withDelta === 0 ? "unavailable" : missingDelta > 0 ? "partial" : "ok",
    dexCoverage: {
      contractsWithDelta: withDelta,
      contractsMissingDelta: missingDelta,
      oiMissingShare: oiTotal > 0 ? oiMissing / oiTotal : null,
    },
  };
}

// ─── 2-3c shared Black-Scholes terms ─────────────────────────────────────────
//
// Vanna, charm, vomma and zomma are computed from one self-consistent
// Black-Scholes evaluation per contract (r = q = 0) using:
//   T     = c.tYears (timeToExpiry: calendar minutes to the settlement instant
//           / 525,600, 15-minute floor), so 0DTE contracts are included until
//           they settle;
//   sigma = an implied vol that is valid for that T (see effectiveIV).
// The earlier version recovered d1 from the vendor delta, used the vendor vega
// and T = whole days / 365, and skipped every contract with dte <= 0, which
// dropped the entire 0DTE expiry. It also mixed the vendor's own (unknown) T
// convention with ours.

/** Expiries this close (calendar years) get IV re-solved from the quote mid. */
const RESOLVE_IV_MAX_T = 3 / 365;

/**
 * Implied vol consistent with c.tYears. An implied vol is only meaningful with
 * the T used to solve it (Hull, "Options, Futures, and Other Derivatives",
 * implied volatility chapter): Schwab does not document the time convention
 * behind its "volatility" field, and for 0DTE the difference between
 * conventions is large. For expiries within 3 days we therefore solve sigma
 * from the two-sided quote mid with our T (r = q = 0; carry over <= 3 days is
 * negligible). Otherwise, or if the quote is unusable, the vendor IV is used.
 *
 * That zero-carry sigma belongs with greeks priced at r = q = 0 (vanna to
 * zomma). The GEX buckets price gamma with a rate and a dividend yield, so
 * they use carryIV: solving without and pricing with is what the calculation
 * check called F3 (docs/CALC_CHECK_2026-12-22.md).
 */
function effectiveIV(c: Contract, spot: number): number {
  if (c.sigma != null) return c.sigma;
  if (c.tYears > 0 && c.tYears <= RESOLVE_IV_MAX_T && c.bid > 0 && c.ask >= c.bid && spot > 0) {
    const mid = (c.bid + c.ask) / 2;
    const solved = impliedVol(mid, spot, c.strike, c.tYears, 0, 0, c.side === "call" ? "C" : "P");
    if (solved != null && isFinite(solved) && solved > 0.005 && solved < 4.99) return solved;
  }
  return c.iv;
}

/** The sigma that goes with gamma priced at r = FLIP_RATE and dividend yield q. */
function carryIV(c: Contract, spot: number, q: number): number {
  if (c.sigmaCarry != null) return c.sigmaCarry;
  return ivForClock({ vendorIv: c.iv, bid: c.bid, ask: c.ask, spot, strike: c.strike, T: c.tYears, type: c.side === "call" ? "C" : "P", r: FLIP_RATE, q });
}

interface BsTerms { T: number; sigma: number; d1: number; d2: number; phiD1: number }

/** d1, d2, phi(d1) for one contract (r = q = 0), or null if not computable. */
function bsTerms(c: Contract, spot: number): BsTerms | null {
  const T = c.tYears;
  if (!(T > 0) || !(spot > 0) || !(c.strike > 0)) return null;
  const sigma = effectiveIV(c, spot);
  if (!(sigma > 0)) return null;
  const sRootT = sigma * Math.sqrt(T);
  const d1 = (Math.log(spot / c.strike) + 0.5 * sigma * sigma * T) / sRootT;
  const d2 = d1 - sRootT;
  if (!isFinite(d1) || !isFinite(d2)) return null;
  const phiD1 = Math.exp(-0.5 * d1 * d1) / Math.sqrt(2 * Math.PI);
  return { T, sigma, d1, d2, phiD1 };
}

// ─── 2. Vanna ─────────────────────────────────────────────────────────────────

function computeVanna(contracts: Contract[], spot: number): VannaResult {
  const strikeMap = new Map<number, number>();
  let dealerNaive = 0;

  for (const c of contracts) {
    if (c.oi <= 0) continue;
    const t = bsTerms(c, spot);
    if (!t) continue;
    // Black-Scholes vanna = dDelta/dSigma = -phi(d1) * d2 / sigma (per 1.0 vol, per share;
    // same for calls and puts). Computed directly, so it no longer depends on the
    // vendor's vega units (finding 7.5).
    const vanna = -t.phiD1 * t.d2 / t.sigma;
    // Units: $ change in dealer-agnostic delta notional per +1 vol point
    //   = vanna x 0.01 (one vol point) x OI x 100 (shares per contract) x S ($/share).
    const vannaExp = vanna * 0.01 * c.oi * 100 * spot;
    strikeMap.set(c.strike, (strikeMap.get(c.strike) ?? 0) + vannaExp);
    dealerNaive += c.side === "call" ? vannaExp : -vannaExp;
  }

  const profile: VannaStrike[] = Array.from(strikeMap.entries())
    .map(([strike, vannaExposure]) => ({ strike, vannaExposure }))
    .sort((a, b) => a.strike - b.strike);

  const peakVannaStrike = profile.reduce<VannaStrike | null>(
    (best, p) => Math.abs(p.vannaExposure) > Math.abs(best?.vannaExposure ?? 0) ? p : best,
    null,
  )?.strike ?? null;

  const totalVannaDollarPerVolPct = profile.reduce((s, p) => s + p.vannaExposure, 0);

  return { profile, peakVannaStrike, totalVannaDollarPerVolPct, convention: "long-holder-aggregate", totalVannaDealerNaive: dealerNaive };
}

// ─── 3. Charm ─────────────────────────────────────────────────────────────────

function computeCharm(contracts: Contract[], spot: number): CharmResult {
  const strikeMap = new Map<number, number>();
  let toSettle = 0, oneDay = 0, toSettleDealer = 0, oneDayDealer = 0;

  for (const c of contracts) {
    if (c.oi <= 0) continue;
    const t = bsTerms(c, spot);
    if (!t) continue;
    // Delta decay over h = min(1 calendar day, time to settlement), spot and IV
    // held fixed: Delta(T - h) - Delta(T), with r = q = 0 (Black-Scholes delta
    // N(d1); the put delta is N(d1) - 1, so the change is the same for puts).
    // At settlement delta is terminal: 1 in the money, 0 out of it (1/2 at
    // the strike). This replaces charm/365 (the instantaneous rate scaled to a
    // day), which for 0DTE extrapolated a rate over a day that does not exist:
    // K = 6610, S = 6600, sigma 15%, 2 h left, OI 1,000 read -$846M/day while
    // the delta actually left to lose is 0.252 x 1000 x 100 x 6600 = -$166.6M.
    // For tenors well over a day the finite difference equals charm/365 to
    // first order.
    const h = Math.min(1 / 365, t.T);
    const deltaNow = normCdf(t.d1);
    const tau = t.T - h;
    let deltaLater: number;
    if (tau <= 1e-12) {
      deltaLater = spot > c.strike ? 1 : spot < c.strike ? 0 : 0.5;
    } else {
      const sRootTau = t.sigma * Math.sqrt(tau);
      deltaLater = normCdf((Math.log(spot / c.strike) + 0.5 * t.sigma * t.sigma * tau) / sRootTau);
    }
    // Units: $ delta notional change over h = (Delta change) x OI x 100 (shares per contract) x S ($/share).
    const charmExp = (deltaLater - deltaNow) * c.oi * 100 * spot;
    strikeMap.set(c.strike, (strikeMap.get(c.strike) ?? 0) + charmExp);
    // Report the two horizons separately: summing "delta left to lose before
    // a settlement inside 24 h" with "one day of decay" adds unlike quantities.
    // The split is by the horizon actually used (h < 1 day), not by the
    // expiry's calendar date, so the bucket always matches the arithmetic.
    const dealer = c.side === "call" ? charmExp : -charmExp;
    if (h < 1 / 365) { toSettle += charmExp; toSettleDealer += dealer; }
    else { oneDay += charmExp; oneDayDealer += dealer; }
  }

  const profile: CharmStrike[] = Array.from(strikeMap.entries())
    .map(([strike, charmExposure]) => ({ strike, charmExposure }))
    .sort((a, b) => a.strike - b.strike);

  const peakCharmStrike = profile.reduce<CharmStrike | null>(
    (best, p) => Math.abs(p.charmExposure) > Math.abs(best?.charmExposure ?? 0) ? p : best,
    null,
  )?.strike ?? null;

  const totalCharmPerDay = profile.reduce((s, p) => s + p.charmExposure, 0);

  return {
    profile, peakCharmStrike, totalCharmPerDay, horizon: "1d-or-to-settlement",
    totalCharmToSettlement: toSettle,
    totalCharmOneDay: oneDay,
    totalCharmToSettlementDealerNaive: toSettleDealer,
    totalCharmOneDayDealerNaive: oneDayDealer,
    convention: "long-holder-aggregate",
  };
}

/** Beasley-Springer-Moro approximation of inverse normal CDF. Accurate to ~1e-7 over (0,1). */
export function invNormCDF(p: number): number {
  if (p <= 0 || p >= 1 || !isFinite(p)) return 0;
  // Coefficients
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.383577518672690e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const pLow = 0.02425;
  const pHigh = 1 - pLow;
  let q: number, r: number;
  if (p < pLow) {
    q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0]*q + c[1])*q + c[2])*q + c[3])*q + c[4])*q + c[5]) /
           ((((d[0]*q + d[1])*q + d[2])*q + d[3])*q + 1);
  }
  if (p <= pHigh) {
    q = p - 0.5;
    r = q * q;
    return (((((a[0]*r + a[1])*r + a[2])*r + a[3])*r + a[4])*r + a[5])*q /
           (((((b[0]*r + b[1])*r + b[2])*r + b[3])*r + b[4])*r + 1);
  }
  q = Math.sqrt(-2 * Math.log(1 - p));
  return -(((((c[0]*q + c[1])*q + c[2])*q + c[3])*q + c[4])*q + c[5]) /
           ((((d[0]*q + d[1])*q + d[2])*q + d[3])*q + 1);
}

// ─── 3b. Vomma (∂vega/∂σ) ─────────────────────────────────────────────────────

function computeVomma(contracts: Contract[], spot: number): VommaResult {
  const strikeMap = new Map<number, number>();

  for (const c of contracts) {
    if (c.oi <= 0) continue;
    const t = bsTerms(c, spot);
    if (!t) continue;
    // Vomma = vega * d1 * d2 / sigma, with vega = S * phi(d1) * sqrt(T) per 1.0 vol per share.
    const vega = bsVega(spot, c.strike, t.sigma, t.T, 0, 0);
    const vomma = vega * t.d1 * t.d2 / t.sigma;
    // Units: $ change in position vega (vega in $ per 1 vol point) per +1 vol point
    //   = vomma x 0.01 x 0.01 x OI x 100 (shares per contract).
    // Matches the previous output if Schwab's vega is quoted per 1 vol point.
    const vommaExp = vomma * 0.01 * 0.01 * c.oi * 100;
    strikeMap.set(c.strike, (strikeMap.get(c.strike) ?? 0) + vommaExp);
  }

  const profile: VommaStrike[] = Array.from(strikeMap.entries())
    .map(([strike, vommaExposure]) => ({ strike, vommaExposure }))
    .sort((a, b) => a.strike - b.strike);

  const peakVommaStrike = profile.reduce<VommaStrike | null>(
    (best, p) => Math.abs(p.vommaExposure) > Math.abs(best?.vommaExposure ?? 0) ? p : best,
    null,
  )?.strike ?? null;

  const totalVommaDollarPerVolPct = profile.reduce((s, p) => s + p.vommaExposure, 0);

  return { profile, peakVommaStrike, totalVommaDollarPerVolPct };
}

// ─── 3c. Zomma (∂gamma/∂σ) ─────────────────────────────────────────────────────

function computeZomma(contracts: Contract[], spot: number): ZommaResult {
  const strikeMap = new Map<number, number>();

  for (const c of contracts) {
    if (c.oi <= 0) continue;
    const t = bsTerms(c, spot);
    if (!t) continue;
    // Zomma = gamma * (d1 * d2 - 1) / sigma, per 1.0 vol (gamma per share).
    const g = bsGamma(spot, c.strike, t.sigma, t.T, 0, 0);
    const zomma = g * (t.d1 * t.d2 - 1) / t.sigma;
    // Units: $ change in dollar gamma (GEX convention: gamma x OI x 100 x S^2 x 0.01,
    // i.e. $ delta change per 1% spot move) per +1 vol point
    //   = zomma x 0.01 (vol point) x OI x 100 x S^2 x 0.01.
    // The previous formula omitted the vol-point 0.01, so it was per 100 vol
    // points and 100x larger than its "per vol pct" label.
    const zommaExp = zomma * 0.01 * c.oi * 100 * spot * spot * 0.01;
    strikeMap.set(c.strike, (strikeMap.get(c.strike) ?? 0) + zommaExp);
  }

  const profile: ZommaStrike[] = Array.from(strikeMap.entries())
    .map(([strike, zommaExposure]) => ({ strike, zommaExposure }))
    .sort((a, b) => a.strike - b.strike);

  const peakZommaStrike = profile.reduce<ZommaStrike | null>(
    (best, p) => Math.abs(p.zommaExposure) > Math.abs(best?.zommaExposure ?? 0) ? p : best,
    null,
  )?.strike ?? null;

  const totalZommaDollarPerVolPct = profile.reduce((s, p) => s + p.zommaExposure, 0);

  return { profile, peakZommaStrike, totalZommaDollarPerVolPct };
}

// ─── 4. IV Skew per expiry ────────────────────────────────────────────────────

function computeIVSkew(contracts: Contract[]): SkewEntry[] {
  // Group by expiry
  const byExpiry = new Map<string, { dte: number; calls: Contract[]; puts: Contract[] }>();
  for (const c of contracts) {
    if (!byExpiry.has(c.expiry)) byExpiry.set(c.expiry, { dte: c.dte, calls: [], puts: [] });
    const g = byExpiry.get(c.expiry)!;
    if (c.side === "call") g.calls.push(c);
    else g.puts.push(c);
  }

  const entries: SkewEntry[] = [];

  for (const [expiry, group] of byExpiry) {
    const { dte, calls, puts } = group;

    // ATM IV: call and put closest to delta=0.50 / -0.50
    const atmCall = calls.filter(c => c.iv > 0 && c.delta != null).sort((a, b) =>
      Math.abs(Math.abs(a.delta!) - 0.5) - Math.abs(Math.abs(b.delta!) - 0.5)
    )[0];
    const atmPut = puts.filter(c => c.iv > 0 && c.delta != null).sort((a, b) =>
      Math.abs(Math.abs(a.delta!) - 0.5) - Math.abs(Math.abs(b.delta!) - 0.5)
    )[0];
    const atmIV = atmCall && atmPut ? (atmCall.iv + atmPut.iv) / 2
      : atmCall?.iv ?? atmPut?.iv ?? null;

    // 25-delta: call closest to delta=0.25, put closest to delta=-0.25
    const call25 = calls.filter(c => c.iv > 0 && c.delta != null).sort((a, b) =>
      Math.abs(a.delta! - 0.25) - Math.abs(b.delta! - 0.25)
    )[0];
    const put25 = puts.filter(c => c.iv > 0 && c.delta != null).sort((a, b) =>
      Math.abs(a.delta! + 0.25) - Math.abs(b.delta! + 0.25)
    )[0];

    const put25IV = put25?.iv ?? null;
    const call25IV = call25?.iv ?? null;
    const skew = put25IV != null && call25IV != null ? put25IV - call25IV : null;

    entries.push({
      expiry,
      dte,
      put25IV,
      call25IV,
      atmIV,
      skew,
      elevatedFear: skew != null && skew > 0.03,
    });
  }

  return entries.sort((a, b) => a.dte - b.dte);
}

// ─── 5. Term Structure ────────────────────────────────────────────────────────

function computeTermStructure(contracts: Contract[], spot: number): TermStructureResult {
  const byExpiry = new Map<string, { dte: number; contracts: Contract[] }>();
  for (const c of contracts) {
    if (!byExpiry.has(c.expiry)) byExpiry.set(c.expiry, { dte: c.dte, contracts: [] });
    byExpiry.get(c.expiry)!.contracts.push(c);
  }

  const term: TermStructureEntry[] = [];

  for (const [expiry, group] of byExpiry) {
    const { dte, contracts: cs } = group;
    // ATM: contract closest to spot by strike
    const byDist = cs.filter(c => c.iv > 0).sort((a, b) =>
      Math.abs(a.strike - spot) - Math.abs(b.strike - spot)
    );
    // Average ATM call + put IV
    const atmCall = byDist.filter(c => c.side === "call")[0];
    const atmPut = byDist.filter(c => c.side === "put")[0];
    const atmIV = atmCall && atmPut ? (atmCall.iv + atmPut.iv) / 2
      : atmCall?.iv ?? atmPut?.iv ?? null;

    term.push({ expiry, dte, atmIV });
  }

  term.sort((a, b) => a.dte - b.dte);

  // Contango: front IV < back IV
  const validEntries = term.filter(e => e.atmIV != null);
  let contango: boolean | null = null;
  let steepness: number | null = null;
  if (validEntries.length >= 2) {
    const front = validEntries[0].atmIV!;
    const back = validEntries[validEntries.length - 1].atmIV!;
    contango = front < back;
    steepness = back - front;
  }

  return { term, contango, steepness };
}

// ─── 6. Unusual Volume ────────────────────────────────────────────────────────

function computeUnusualVolume(contracts: Contract[], spot: number): UnusualContract[] {
  const flagged: UnusualContract[] = [];

  for (const c of contracts) {
    if (c.volume <= 0 || c.oi <= 0) continue;
    const volOiRatio = c.volume / c.oi;
    if (volOiRatio < 2.0) continue;

    const price = c.mark > 0 ? c.mark : (c.bid + c.ask) / 2;
    const dollarVolume = price * c.volume * 100;
    const deltaNotional = c.delta != null ? c.delta * c.oi * 100 * spot : null;

    flagged.push({
      symbol: `${c.side.toUpperCase()}_${c.strike}_${c.expiry}`,
      strike: c.strike,
      side: c.side,
      expiry: c.expiry,
      dte: c.dte,
      volume: c.volume,
      oi: c.oi,
      volOiRatio,
      lastPrice: price,
      dollarVolume,
      deltaNotional,
    });
  }

  // Sort by volOiRatio × dollarVolume descending, take top 20
  return flagged
    .sort((a, b) => b.volOiRatio * b.dollarVolume - a.volOiRatio * a.dollarVolume)
    .slice(0, 20);
}

// ─── 7. Dealer Positioning Score ─────────────────────────────────────────────

function computeDealerScore(contracts: Contract[], spot: number): DealerScoreResult {
  // Gaussian decay: bandwidth ~2% of spot
  const bandwidth = 0.02 * spot;

  let callScore = 0;
  let putScore = 0;

  for (const c of contracts) {
    if (c.oi <= 0 || c.delta == null) continue;
    const weight = Math.exp(-Math.abs(c.strike - spot) / bandwidth);
    const deltaCont = Math.abs(c.delta) * c.oi * 100;
    if (c.side === "call") callScore += weight * deltaCont;
    else putScore += weight * deltaCont;
  }

  // Positive = call delta dominates near ATM; negative = put delta dominates.
  // NOTE: this is a DELTA-dominance score, not a gamma regime — true gamma regime
  // comes from net GEX sign (gexDecay). Labels renamed to match what it measures.
  const rawScore = callScore - putScore;
  const maxRaw = callScore + putScore;
  const normalised = maxRaw > 0 ? (rawScore / maxRaw) * 100 : 0;

  return {
    score: Math.round(normalised * 10) / 10,
    rawLong: callScore,
    rawShort: putScore,
    regime: normalised > 10 ? "call_dominant"
           : normalised < -10 ? "put_dominant"
           : "neutral",
  };
}

// ─── 8. GEX Decay Ladder ─────────────────────────────────────────────────────

function computeSingleGEXBucket(contracts: Contract[], spot: number, q: number): GEXBucket {
  const strikeMap = new Map<number, { callGex: number; putGex: number; netGex: number }>();

  for (const c of contracts) {
    const sigma = carryIV(c, spot, q);
    if (!(sigma > 0) || !(c.tYears > 0) || !(c.oi > 0)) continue;
    if (!strikeMap.has(c.strike)) strikeMap.set(c.strike, { callGex: 0, putGex: 0, netGex: 0 });
    const row = strikeMap.get(c.strike)!;
    // $ per 1% move: gamma x OI x 100 x S^2 x 0.01, gamma on the flip's basis
    const gex = dollarGexPerPct(bsGamma(spot, c.strike, sigma, c.tYears, FLIP_RATE, q), c.oi, spot);
    if (c.side === "call") row.callGex += gex;
    else row.putGex -= gex;
    row.netGex = row.callGex + row.putGex;
  }

  const profile = Array.from(strikeMap.entries())
    .map(([strike, v]) => ({ strike, ...v }))
    .sort((a, b) => a.strike - b.strike);

  if (!profile.length) return { callWall: null, putWall: null, zeroGamma: null, totalGex: 0, contractCount: 0, gexBasis: "black-scholes-our-clock" };

  const aboveSpot = profile.filter(p => p.strike >= spot);
  const belowSpot = profile.filter(p => p.strike < spot);
  const callWall = aboveSpot.reduce<typeof profile[0] | null>(
    (best, p) => (!best || p.callGex > best.callGex ? p : best), null);
  const putWall = belowSpot.reduce<typeof profile[0] | null>(
    (best, p) => (!best || p.putGex < best.putGex ? p : best), null);

  // Gamma flip: app-wide re-priced definition (gammaProfile.ts), not the
  // cumulative-by-strike sign change.
  const zeroGamma = repricedFlipFromRows(
    contracts.map((c) => ({ type: c.side === "call" ? "C" as const : "P" as const, strike: c.strike, iv: carryIV(c, spot, q), oi: c.oi, dte: c.dte, T: c.tYears })),
    spot,
    { r: FLIP_RATE, q },
  ).zeroGamma;

  const totalGex = profile.reduce((s, p) => s + p.netGex, 0);

  return {
    callWall: callWall?.strike ?? null,
    putWall: putWall?.strike ?? null,
    zeroGamma,
    totalGex,
    contractCount: contracts.length,
    gexBasis: "black-scholes-our-clock",
  };
}

function computeGEXDecay(contracts: Contract[], spot: number, q: number): GEXDecayResult {
  const zeroContracts = contracts.filter(c => c.dte === 0);
  const shortContracts = contracts.filter(c => c.dte >= 1 && c.dte <= 2);
  const weeklyContracts = contracts.filter(c => c.dte >= 3 && c.dte <= 7);
  const monthlyContracts = contracts.filter(c => c.dte >= 8);

  return {
    zerodte: computeSingleGEXBucket(zeroContracts, spot, q),
    short: computeSingleGEXBucket(shortContracts, spot, q),
    weekly: computeSingleGEXBucket(weeklyContracts, spot, q),
    monthly: computeSingleGEXBucket(monthlyContracts, spot, q),
    combined: computeSingleGEXBucket(contracts, spot, q),
  };
}

// ─── 9. Settlement probability per strike (was "Pinning Probability") ─────────
//
// The old number was a gamma x OI x Gaussian(distance) score normalised to
// sum to 100% over strikes, built on vendor gamma (including Schwab's -999
// sentinel): a concentration index, not a probability. It is replaced by the
// risk-neutral probability that the nearest expiry SETTLES within half a
// strike spacing of each strike,
//   P(K - w/2 <= S_T <= K + w/2) = F(K + w/2) - F(K - w/2),
// read from the SVI-smoothed implied distribution (breedenLitzenberger.ts:
// Breeden & Litzenberger 1978; Gatheral & Jacquier 2014, "Arbitrage-free SVI
// volatility surfaces", Quantitative Finance 14(1), arXiv:1204.0646), w the
// local strike spacing. It is a Q-measure number (contains risk premia), and a
// smooth implied density carries no pinning dynamics: it is the market-implied
// chance of settling near each strike, not a forecast that price is "pinned".
// Same quality gate as the Models scenario odds: >= 10 quotes, >= 60% of the
// implied mass inside the quoted strikes; otherwise "unavailable".

const PIN_MIN_QUOTES = 10;
const PIN_MIN_COVERAGE = 0.6;

function computePinning(contracts: Contract[], spot: number): { pins: PinStrike[]; meta: PinningMeta } {
  const note = "risk-neutral P(settle within +/- half a strike spacing), SVI-smoothed implied distribution of the nearest expiry; not a model of pinning dynamics";
  const unavailable = (reason: string, expiry: string | null = null, quotesUsed = 0): { pins: PinStrike[]; meta: PinningMeta } => ({
    pins: [],
    meta: { method: "svi-implied-settlement-probability", measure: "risk-neutral", state: "unavailable", reason, expiry, quotesUsed, coverage: null, fitRmse: null, note },
  });
  if (!(spot > 0)) return unavailable("no spot");
  // Nearest expiry still trading (settled contracts were dropped upstream).
  const live = contracts.filter((c) => c.tYears > 0);
  if (!live.length) return unavailable("no live contracts");
  let nearest = live[0];
  for (const c of live) if (c.tYears < nearest.tYears) nearest = c;
  const expiry = nearest.expiry;
  const sameDate = live.filter((c) => c.expiry === expiry);
  // ONE settlement style per fit: an SPX monthly (AM, settles on the 09:30
  // SOQ) and SPXW (PM, settles on the close) listed under the same date are
  // different underlyings at different instants with different clocks.
  // PM (SPXW) preferred; AM only when the date has no PM contracts.
  const style: SettlementStyle = sameDate.some((c) => c.style === "PM") ? "PM" : "AM";
  const group = sameDate.filter((c) => c.style === style);
  const T = Math.max(...group.map((c) => c.tYears));

  // One mid per strike and side.
  const calls = new Map<number, number>(), puts = new Map<number, number>();
  for (const c of group) {
    if (!(c.ask > 0) || !(c.bid >= 0) || c.ask < c.bid) continue;
    const m = c.side === "call" ? calls : puts;
    if (!m.has(c.strike)) m.set(c.strike, 0.5 * (c.bid + c.ask));
  }
  const strikes = Array.from(new Set([...Array.from(calls.keys()), ...Array.from(puts.keys())])).sort((a, b) => a - b);
  const quotes: OptionQuote[] = strikes.map((K) => ({ strike: K, callMid: calls.get(K) ?? null, putMid: puts.get(K) ?? null }));
  const dist = fitImpliedDistribution(quotes, { spot, r: FLIP_RATE, T });
  if (!dist) return unavailable("implied distribution fit failed (too few usable quotes)", expiry, quotes.length);
  if (dist.quotesUsed < PIN_MIN_QUOTES) return unavailable(`only ${dist.quotesUsed} usable quotes (need ${PIN_MIN_QUOTES})`, expiry, dist.quotesUsed);
  if (!(dist.coverage >= PIN_MIN_COVERAGE)) return unavailable(`quoted strikes cover ${(dist.coverage * 100).toFixed(0)}% of the implied mass (need ${PIN_MIN_COVERAGE * 100}%)`, expiry, dist.quotesUsed);

  const pins: PinStrike[] = [];
  for (let i = 0; i < strikes.length; i++) {
    const K = strikes[i];
    const gaps = [i > 0 ? K - strikes[i - 1] : Infinity, i < strikes.length - 1 ? strikes[i + 1] - K : Infinity];
    const w = Math.min(gaps[0], gaps[1]);
    if (!Number.isFinite(w) || w <= 0) continue;
    const lower = K - w / 2, upper = K + w / 2;
    const p = cdfAt(dist, upper) - cdfAt(dist, lower);
    const prob = Math.max(0, p) * 100;
    pins.push({ strike: K, prob, distance: K - spot, lower, upper, probPerPoint: prob / w });
  }
  pins.sort((a, b) => (b.probPerPoint ?? 0) - (a.probPerPoint ?? 0));
  return {
    pins: pins.slice(0, 5),
    meta: {
      method: "svi-implied-settlement-probability", measure: "risk-neutral", state: "ok", reason: null,
      expiry, settlementStyle: style, quotesUsed: dist.quotesUsed, coverage: dist.coverage, fitRmse: dist.fitRmse, note,
    },
  };
}

// ─── 10. Vol Risk Premium ─────────────────────────────────────────────────────

function computeVRP(contracts: Contract[], spot: number): VRPEntry[] {
  const byExpiry = new Map<string, { dte: number; contracts: Contract[] }>();
  for (const c of contracts) {
    if (!byExpiry.has(c.expiry)) byExpiry.set(c.expiry, { dte: c.dte, contracts: [] });
    byExpiry.get(c.expiry)!.contracts.push(c);
  }

  const entries: VRPEntry[] = [];

  for (const [expiry, group] of byExpiry) {
    const { dte, contracts: cs } = group;
    // Find ATM contracts (closest to spot)
    const atmContracts = cs
      .filter(c => c.iv > 0)
      .sort((a, b) => Math.abs(a.strike - spot) - Math.abs(b.strike - spot))
      .slice(0, 4);

    if (!atmContracts.length) {
      entries.push({ expiry, dte, marketIV: null, theoreticalIV: null, vrp: null, signal: "n/a" });
      continue;
    }

    // Average ATM market IV
    const marketIVs = atmContracts.map(c => c.iv).filter(v => v > 0);
    const marketIV = marketIVs.length > 0 ? marketIVs.reduce((a, b) => a + b, 0) / marketIVs.length : null;

    // Average ATM theoretical IV (Schwab's model)
    const theoreticalIVs = atmContracts
      .map(c => c.theoreticalIV)
      .filter((v): v is number => v != null && v > 0);
    const theoreticalIV = theoreticalIVs.length > 0
      ? theoreticalIVs.reduce((a, b) => a + b, 0) / theoreticalIVs.length
      : null;

    let vrp: number | null = null;
    let signal: VRPEntry["signal"] = "n/a";

    if (marketIV != null && theoreticalIV != null) {
      // A vendor "theoretical" vol that is the market IV to the digit is not
      // a model estimate (Schwab's theoreticalVolatility usually mirrors
      // volatility): no premium can be read from it, and "fair" would be a
      // false reading of healthy agreement.
      const independent = atmContracts.some((c) => c.theoreticalIV != null && Math.abs(c.theoreticalIV - c.iv) > 1e-6);
      if (!independent) {
        signal = "no_model";
      } else {
        vrp = marketIV - theoreticalIV;
        if (vrp > 0.02) signal = "iv_rich";        // implied above the model vol
        else if (vrp < -0.02) signal = "iv_cheap"; // implied below the model vol
        else signal = "fair";
      }
    }

    entries.push({ expiry, dte, marketIV, theoreticalIV, vrp, signal });
  }

  return entries.sort((a, b) => a.dte - b.dte);
}

// ─── Main export ──────────────────────────────────────────────────────────────

/**
 * Build the full chain audit from a Schwab OptionChainResponse.
 * @param chain - raw Schwab chain (must be non-error variant)
 * @param spot  - current underlying price
 * @param nowMs - valuation instant (epoch ms); defaults to the chain's pricing
 *                clock (server/pricingClock.ts); the days-to-expiry labels
 *                still count from today. Contracts already
 *                settled at nowMs (0DTE after the close, AM-settled SPX monthlies
 *                after the 09:30 ET open) are excluded from every metric.
 */
export function buildChainAudit(
  chain: Exclude<OptionChainResponse, { error: string }>,
  spot: number,
  nowMs?: number,
): ChainAuditResult {
  const contracts = extractContracts(chain.callExpDateMap, chain.putExpDateMap, nowMs ?? chainPricingClock(chain.receivedAtMs), nowMs ?? Date.now());
  // sigma valid for each contract's T, solved once (Newton on the mid inside 3 days)
  for (const c of contracts) c.sigma = effectiveIV(c, spot);
  // The underlying's own dividend yield; a chain that does not name it is the S&P 500's, as in gammaProfile.
  const sym = (chain as any).symbol ?? (chain as any).underlying?.symbol ?? null;
  const q = sym ? dividendYieldFor(sym, spot) : FLIP_DIV_YIELD;
  for (const c of contracts) c.sigmaCarry = carryIV(c, spot, q);

  const expiries = [...new Set(contracts.map(c => c.expiry))];

  // Data quality assessment
  // Schwab sends -999 sentinels for every greek when the market is closed:
  // only in-range values count as greeks.
  const hasGreeks = contracts.some(c => c.delta != null && c.delta !== 0 && c.gamma > 0 && c.gamma < 900);
  const hasTheoreticalIV = contracts.some(c => c.theoreticalIV != null && c.theoreticalIV > 0);
  const pinning = computePinning(contracts, spot);
  const dataQuality: ChainAuditResult["dataQuality"] =
    !hasGreeks ? "minimal"
    : !hasTheoreticalIV ? "partial"
    : "full";

  return {
    dex: computeDEX(contracts, spot),
    vanna: computeVanna(contracts, spot),
    charm: computeCharm(contracts, spot),
    vomma: computeVomma(contracts, spot),
    zomma: computeZomma(contracts, spot),
    skew: computeIVSkew(contracts),
    termStructure: computeTermStructure(contracts, spot),
    unusualVolume: computeUnusualVolume(contracts, spot),
    dealerScore: computeDealerScore(contracts, spot),
    gexDecay: computeGEXDecay(contracts, spot, q),
    pinning: pinning.pins,
    pinningMeta: pinning.meta,
    vrp: computeVRP(contracts, spot),
    expiries: expirySummary(contracts.map((c) => ({ expiry: c.expiry, dte: c.dte, tYears: c.tYears, side: c.side, strike: c.strike, oi: c.oi, iv: c.sigma ?? c.iv })), spot),
    contractsProcessed: contracts.length,
    expiriesFound: expiries.length,
    dataQuality,
  };
}
