// server/mlGreekFeatures.ts
//
// Live feature dict for the ML quantile forecaster (Model B), feature schema
// v3. IO only: the math is in mlFeatureMath.ts (pure, tested).
//
// Inputs, all from Schwab and all on the SAME index:
//   - today's $SPX 1-minute bars (Schwab price history), only the minutes that
//     have finished: they give the 5-minute returns, the spot and the clock
//     (mlFeatureMath.featuresAtMinute), so one minute is behind all three;
//   - dealer levels computed from the Schwab $SPX option chain (the caller
//     passes the chain; mlFeatureMath.dealerLevelsFromChain), never the
//     Signals snapshot gamma (that was CBOE SPY points measured against SPX
//     spot: review R2-F item 1);
//   - VIX and its previous close.
//
// Missing inputs give NaN features (JSON null on the wire and in the log),
// never 0 or a training median: the served model routes NaN exactly as it was
// trained (LightGBM native missing values). The dict is logged every few
// minutes in RTH by mlDataLog.ts (ml_feature_log, with schema_version) next
// to real Schwab SPX minute bars; the trainer uses only schema-v3 rows.
//
// Result is cached for 30 s.

import { getPriceHistory } from "./schwab";
import {
  featuresAtMinute, dealerLevelsFromChain, ML_FEATURE_SCHEMA_VERSION,
  type ChainLike, type DealerLevels, type Bar5m,
} from "./mlFeatureMath";

export { ML_FEATURE_SCHEMA_VERSION };

let CACHE: { at: number; data: Record<string, number> } | null = null;
const CACHE_MS = 30_000;

export interface MlFeatureInputs {
  /** Symbol of the bars and of the dealer chain's underlying. */
  spotUnderlying?: string;
  vix: number | null;
  vixPrev: number | null;
  /** When the VIX quote was read. */
  vixAtMs?: number | null;
  /** Schwab $SPX option chain (any error variant -> pass null). */
  spxChain?: ChainLike | null;
  /** When the chain was fetched (used when the chain carries no asOfMs). */
  chainFetchedAtMs?: number | null;
  /** Why spxChain is null, when it is. */
  chainReason?: string | null;
  /** Injected $SPX 1-minute bars (t: bar open). Absent: Schwab price history. */
  minuteBars?: Bar5m[] | null;
}

export interface MlFeatureProvenance {
  at: number;
  /** The end of the finished minute the prices are from; null when there is none. */
  minuteEndMs: number | null;
  schemaVersion: number;
  missing: string[];
  reasons: Record<string, string>;
  minuteBars: number;
  liveChainAudit: boolean;
  dealerAsOfMs: number | null;
  dealer: DealerLevels | null;
  /** Why `dealer` is null, when it is. */
  dealerReason: string | null;
}

let _lastProvenance: MlFeatureProvenance | null = null;

export interface MlFeatureBuild { features: Record<string, number>; spot: number | null; provenance: MlFeatureProvenance }

/** The feature dict from injected inputs (NaN = missing), at the last minute finished by `byMs`. */
export async function buildMlFeaturesFromInputs(inputs: MlFeatureInputs, opts: { byMs?: number; forRecord?: boolean } = {}): Promise<MlFeatureBuild> {
  const byMs = opts.byMs ?? Date.now(), forRecord = opts.forRecord === true;
  let minuteBars: Bar5m[] = inputs.minuteBars ?? [];
  if (!inputs.minuteBars) {
    try {
      const ph = await getPriceHistory("$SPX", "day", 1, "minute", 1, false, forRecord ? { skipCache: true } : undefined);
      minuteBars = ph.candles.map((c) => ({ t: c.datetime, o: c.open, h: c.high, l: c.low, c: c.close }));
    } catch { /* missing, not zero */ }
  }
  const underlying = inputs.spotUnderlying ?? "$SPX";
  const dl = inputs.spxChain
    ? dealerLevelsFromChain(inputs.spxChain, underlying, { nowMs: byMs, fetchedAtMs: inputs.chainFetchedAtMs ?? undefined })
    : { levels: null, reason: inputs.chainReason ?? "chain_unavailable" };
  const r = featuresAtMinute({
    minuteBars, byMs, spotUnderlying: underlying, vix: inputs.vix, vixPrev: inputs.vixPrev, vixAtMs: inputs.vixAtMs,
    dealer: dl.levels, dealerReason: dl.reason, forRecord,
  });
  const provenance: MlFeatureProvenance = {
    at: byMs, minuteEndMs: r.atMs, schemaVersion: r.schemaVersion, missing: r.missing, reasons: r.reasons, minuteBars: r.atMs == null ? 0 : minuteBars.length,
    liveChainAudit: r.liveChain, dealerAsOfMs: r.dealerAsOfMs, dealer: dl.levels, dealerReason: dl.reason,
  };
  return { features: r.features, spot: r.spot, provenance };
}

/** Provenance of the most recent build: missing features with reasons, dealer levels used. */
export function getLastMlFeatureProvenance(): MlFeatureProvenance | null {
  return _lastProvenance;
}

/** Cached wrapper. Caller injects the input resolver to avoid circular imports. */
export async function buildMlFeatures(
  resolveInputs: () => Promise<MlFeatureInputs>,
): Promise<Record<string, number>> {
  if (CACHE && Date.now() - CACHE.at < CACHE_MS) return CACHE.data;
  const inputs = await resolveInputs();
  const built = await buildMlFeaturesFromInputs(inputs);
  _lastProvenance = built.provenance;
  CACHE = { at: Date.now(), data: built.features };
  return built.features;
}

export function _resetMlFeaturesCache() {
  CACHE = null;
}
