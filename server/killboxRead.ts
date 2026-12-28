// server/killboxRead.ts
//
// The Killbox count (Heatseeker, GET /api/killbox/forward): dealer exposure by strike over every expiry the chain
// carries (30 days as the card asks), its two strikes and its turning point. Pure: the route fetches the chain.
//
// Contracts are counted by OPEN INTEREST ALONE (owner, 2026-11-25; master list X15), as on every other tab. Until
// 2026-12-28 this card alone switched its weight by itself: volume when open interest was thin, open interest plus a
// quarter of the volume when volume ran past five times open interest. Volume is not position: a contract traded twice
// counts twice, and Schwab reads it as zero once the session is over, so a level could move with no position changed.
// The same three levels with a quarter of the volume added come back beside them under their own name (`withVolume`).
// With no open interest on the chain there are no levels, and the reply says why; volume never stands in.
import { buildOiBasis, chainReadMs, gammaWeighting, HYBRID_VOLUME_WEIGHT } from "../shared/gammaBasis";
import { contractYears, ivForClock } from "./chainClock";
import { dividendYieldFor, dollarGexPerPct, flipInputs, FLIP_RATE, repricedFlipFromChain } from "./gammaProfile";
import { contractExposure } from "./greekExposure";
import { gamma as bsGamma } from "./greeks";
import { chainPricingClock } from "./pricingClock";
import { schwabNum } from "./schwabChainRows";

type Lens = "gex" | "vanna" | "charm" | "vomma" | "zomma";
interface StrikeAgg extends Record<Lens, number> { strike: number; gexWithVolume: number }

export interface KillboxLevels { callWall: number | null; callWallValue: number; putWall: number | null; putWallValue: number; gammaFlip: number | null }

const count = (x: unknown): number => Math.max(0, schwabNum(x) ?? 0); // drops Schwab's -999 sentinels; missing is 0
const oiOf = (c: any): number => count(c?.openInterest);
const withVolumeOf = (c: any): number => oiOf(c) + count(c?.totalVolume) * HYBRID_VOLUME_WEIGHT;

export const KILLBOX_NO_OI = "Schwab posted no open interest on these contracts, so there is no position to count";
export const KILLBOX_NO_IV = "no contract could be priced (no usable implied volatility or vendor gamma; typical after the close)";

export function killboxRead(chain: any, symbol: string, nowMs: number) {
  const spot: number = chain.underlying.last;
  const q = dividendYieldFor(symbol, spot);
  const pricedAtMs = chainPricingClock(chain.receivedAtMs, nowMs); // one clock on every tab (server/pricingClock.ts)
  const agg = new Map<number, StrikeAgg>();
  let totalOI = 0, totalVolume = 0, contractsPriced = 0, contractsUnpriced = 0;

  for (const side of ["C", "P"] as const) {
    const map = side === "C" ? chain.callExpDateMap : chain.putExpDateMap;
    for (const ek of Object.keys(map || {})) for (const sk of Object.keys(map[ek] || {})) {
      const strike = parseFloat(sk);
      if (!isFinite(strike)) continue;
      let row = agg.get(strike);
      if (!row) agg.set(strike, (row = { strike, gex: 0, vanna: 0, charm: 0, vomma: 0, zomma: 0, gexWithVolume: 0 }));
      for (const c of map[ek][sk] || []) {
        const oi = oiOf(c);
        totalOI += oi; totalVolume += count(c.totalVolume);
        const wide = withVolumeOf(c);
        if (wide === 0) continue;
        // Calendar minutes to the real settlement instant (AM SPX, PM SPXW, half days) / 525,600; settled: skipped.
        const T = contractYears(ek, c, pricedAtMs);
        if (!(T > 0)) continue;
        const ivPct = schwabNum(c.volatility) ?? 0;
        // sigma valid for our T (solved again from the mid inside 3 days)
        const sigma = ivForClock({
          vendorIv: ivPct > 0 && ivPct < 500 ? ivPct / 100 : 0,
          bid: Number(c.bid), ask: Number(c.ask), spot, strike, T, type: side, r: FLIP_RATE, q,
        });
        // Black-Scholes gamma on the turning point's own basis. A contract with no usable sigma is counted as unpriced
        // and skipped; Schwab's own gamma stands in only inside (0, 1] (it sends -999 after the close).
        const rawGamma = schwabNum(c.gamma);
        const gamma = sigma > 0 ? bsGamma(spot, strike, sigma, T, FLIP_RATE, q) : rawGamma != null && rawGamma > 0 && rawGamma <= 1 ? rawGamma : 0;
        const sign = side === "C" ? 1 : -1;
        if (gamma > 0) row.gexWithVolume += sign * dollarGexPerPct(gamma, wide, spot);
        if (oi === 0) continue;
        if (!(gamma > 0)) { contractsUnpriced++; continue; }
        contractsPriced++;
        row.gex += sign * dollarGexPerPct(gamma, oi, spot); // $ per 1% move: gamma x contracts x 100 x S^2 x 0.01
        if (sigma > 0) {
          // Dollar units the lenses print ($/1%vol, $/day): server/greekExposure.ts, with the carry sigma was solved with.
          const x = contractExposure({ spot, strike, sigma, T, contracts: oi, r: FLIP_RATE, q, type: side });
          row.vanna += sign * x.vannaPerVolPt;
          row.charm += sign * x.charmPerDay;
          row.vomma += sign * x.vommaPerVolPt;
          row.zomma += sign * x.zommaPerVolPt;
        }
      }
    }
  }

  const strikes = Array.from(agg.values()).sort((a, b) => a.strike - b.strike);
  const profile = (key: Lens) => strikes.filter((r) => Math.abs(r[key]) > 1e-9).map((r) => ({ strike: r.strike, exposure: r[key] }));
  const profiles = { gex: profile("gex"), vanna: profile("vanna"), charm: profile("charm"), vomma: profile("vomma"), zomma: profile("zomma") };

  /** The two strikes and the turning point (the app-wide re-priced crossing) for one way of counting contracts. */
  const levelsFor = (key: "gex" | "gexWithVolume", weight: (c: any) => number): KillboxLevels => {
    let callWall: number | null = null, callWallValue = 0, putWall: number | null = null, putWallValue = 0;
    for (const r of strikes) {
      if (r.strike >= spot && r[key] > callWallValue) { callWallValue = r[key]; callWall = r.strike; }
      if (r.strike <= spot && r[key] < putWallValue) { putWallValue = r[key]; putWall = r.strike; }
    }
    const any = strikes.some((r) => Math.abs(r[key]) > 1e-9);
    return { callWall, callWallValue, putWall, putWallValue, gammaFlip: any ? repricedFlipFromChain(chain, spot, { nowMs: pricedAtMs, r: FLIP_RATE, q, weight }).zeroGamma : null };
  };
  const levels = levelsFor("gex", oiOf);
  // With no open interest this reading would be volume alone, a stand-in under another name: there is none.
  const wideLevels = totalOI > 0 && totalVolume > 0 ? levelsFor("gexWithVolume", withVolumeOf) : null;

  const gex = profiles.gex, totalAbs = gex.reduce((s, p) => s + Math.abs(p.exposure), 0), totalNetGex = gex.reduce((s, p) => s + p.exposure, 0);
  let stability = 0.5;
  if (totalAbs > 0) {
    const netNear = gex.filter((p) => Math.abs(p.strike - spot) <= spot * 0.02).reduce((s, p) => s + p.exposure, 0);
    stability = Math.max(0, Math.min(1, 0.5 + netNear / (totalAbs * 2)));
  }
  // No priced contract: nothing to call a regime; the card says why.
  const regime: "long_gamma" | "short_gamma" | "indeterminate" = contractsPriced === 0 || gex.length === 0 ? "indeterminate" : totalNetGex > 0 ? "long_gamma" : "short_gamma";
  const dataState: "ok" | "no_iv" | "no_oi" = contractsPriced > 0 ? "ok" : totalOI > 0 ? "no_iv" : "no_oi";
  const expiryKeys = Array.from(new Set([...Object.keys(chain.callExpDateMap ?? {}), ...Object.keys(chain.putExpDateMap ?? {})]));

  return {
    symbol,
    dataState,
    reason: dataState === "ok" ? null : dataState === "no_oi" ? KILLBOX_NO_OI : KILLBOX_NO_IV,
    contracts: { priced: contractsPriced, unpriced: contractsUnpriced },
    // When Schwab produced the chain (the route's asOf is the reply's time).
    chainAsOfMs: chain.asOfMs,
    chainStale: chain.stale,
    chainLastSession: chain.lastSession === true,
    chainMaxAgeMs: chain.maxAgeMs,
    chainSource: "schwab" as const,
    spot,
    weightMode: "oi" as const,
    // Which session's open interest, and the weight (shared/gammaBasis.ts).
    oiBasis: buildOiBasis(chainReadMs(chain), chain.oiState),
    weighting: gammaWeighting("oi"),
    totalOI,
    totalVolume,
    profiles,
    levels,
    /** The same three levels with a quarter of the volume added: a second reading by name, never the card's levels. */
    withVolume: wideLevels ? { callWall: wideLevels.callWall, putWall: wideLevels.putWall, gammaFlip: wideLevels.gammaFlip } : null,
    flipInputs: flipInputs({ weight: "open_interest", universe: "all-expiries-in-request", expiryKeys }),
    stability,
    regime,
    strikeCount: strikes.length,
  };
}
export type KillboxRead = ReturnType<typeof killboxRead>;
