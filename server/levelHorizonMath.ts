// The counting for option levels by horizon (R-C6): one horizon from a chain, only its expiries counted. Imports no
// network module, so the tests run it on the sample chain.
import { gexByStrikeFromChain } from "./gammaProfile";
import { contractYears } from "./chainClock";
import { chainPricingClock } from "./pricingClock";
import { HORIZON_DTE, type HorizonKey, type HorizonLevels } from "../shared/levelHorizons";

type Maps = Record<string, Record<string, any[]>>;
const dteOf = (k: string) => { const m = /:(-?\d+)/.exec(k); return m ? parseInt(m[1], 10) : NaN; };
const dayOf = (k: string) => k.split(":")[0];

export function notRead(key: HorizonKey, reason: string): HorizonLevels {
  return { key, state: "not_read", reason, ceiling: null, floor: null, turningPoint: null, expiries: 0, firstExpiry: null, lastExpiry: null, contracts: 0 };
}

/**
 * One horizon from a chain: only its expiries are counted. An expiry with no time left (the close of its last day has
 * passed) is dropped before the sets are chosen, so after 4 PM ET (1 PM on a half day) "same day" is the next expiry.
 * Which expiries are live goes by `nowMs`; the options are priced on the chain's pricing clock (pricingClock.ts).
 * `contracts` and `expiries` count what the levels were worked out from. Pure of the network.
 */
export function horizonFromChain(chain: any, key: HorizonKey, nowMs: number): HorizonLevels {
  const calls: Maps = chain?.callExpDateMap ?? {}, puts: Maps = chain?.putExpDateMap ?? {};
  const listed = Array.from(new Set([...Object.keys(calls), ...Object.keys(puts)])).filter((k) => Number.isFinite(dteOf(k)) && dteOf(k) >= 0);
  if (!listed.length) return notRead(key, "the chain lists no expiry");
  const all = (m: Maps, k: string) => Object.values(m[k] ?? {}).flatMap((x) => x ?? []);
  const live = listed.filter((k) => [...all(calls, k), ...all(puts, k)].some((c) => contractYears(k, c, nowMs) > 0)).sort((a, b) => dteOf(a) - dteOf(b) || a.localeCompare(b));
  if (!live.length) return notRead(key, "every expiry in the chain has passed its close");
  const max = HORIZON_DTE[key];
  // Same day: the nearest expiry with time left, alone. The others: every such expiry within their days.
  const keep = key === "day" ? live.filter((k) => dteOf(k) === dteOf(live[0])) : live.filter((k) => dteOf(k) <= max);
  if (!keep.length) return notRead(key, `no expiry with time left within ${max} days`);
  const pick = (m: Maps): Maps => Object.fromEntries(Object.entries(m).filter(([k]) => keep.includes(k)));
  const gex = gexByStrikeFromChain({ ...chain, callExpDateMap: pick(calls), putExpDateMap: pick(puts) }, chainPricingClock(chain?.receivedAtMs, nowMs), Math.max(max, dteOf(live[0]), 1));
  if (gex.dataState !== "ok") return notRead(key, "the chain carries no price for the underlying");
  if (!gex.profile.length) {
    const oi = keep.some((k) => [...all(calls, k), ...all(puts, k)].some((c) => (Number(c?.openInterest) || 0) > 0));
    return notRead(key, oi ? "no contract with open interest has a usable implied volatility" : "no contract in this set carries open interest");
  }
  const used = gex.gexByDteDay ?? [];
  const days = keep.filter((k) => used.some((u) => u.dte === dteOf(k))).map(dayOf).sort();
  return { key, state: "ok", reason: null, ceiling: gex.callWall, floor: gex.putWall, turningPoint: gex.zeroGamma, expiries: new Set(days).size, firstExpiry: days[0] ?? null, lastExpiry: days[days.length - 1] ?? null, contracts: used.reduce((a, u) => a + u.contracts, 0) };
}
