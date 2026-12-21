// The counting for option levels by horizon (R-C6): one horizon from a chain, only its expiries counted. Imports no
// network module, so the tests run it on the sample chain.
import { gexByStrikeFromChain } from "./gammaProfile";
import { HORIZON_DTE, type HorizonKey, type HorizonLevels } from "../shared/levelHorizons";

type Maps = Record<string, Record<string, any[]>>;
const dteOf = (k: string) => { const m = /:(-?\d+)/.exec(k); return m ? parseInt(m[1], 10) : NaN; };
const dayOf = (k: string) => k.split(":")[0];

export function notRead(key: HorizonKey, reason: string): HorizonLevels {
  return { key, state: "not_read", reason, ceiling: null, floor: null, turningPoint: null, expiries: 0, firstExpiry: null, lastExpiry: null, contracts: 0 };
}

/** One horizon from a chain: only its expiries are counted. Pure of the network. */
export function horizonFromChain(chain: any, key: HorizonKey, nowMs: number): HorizonLevels {
  const calls: Maps = chain?.callExpDateMap ?? {}, puts: Maps = chain?.putExpDateMap ?? {};
  const keys = Array.from(new Set([...Object.keys(calls), ...Object.keys(puts)])).filter((k) => Number.isFinite(dteOf(k)) && dteOf(k) >= 0).sort((a, b) => dteOf(a) - dteOf(b) || a.localeCompare(b));
  if (!keys.length) return notRead(key, "the chain lists no expiry");
  const max = HORIZON_DTE[key];
  // Same day: the nearest expiry alone (today's when there is one). The others: every expiry within their days.
  const keep = new Set(key === "day" ? keys.filter((k) => dteOf(k) === dteOf(keys[0])) : keys.filter((k) => dteOf(k) <= max));
  if (!keep.size) return notRead(key, `no expiry within ${max} days`);
  const pick = (m: Maps): Maps => Object.fromEntries(Object.entries(m).filter(([k]) => keep.has(k)));
  const subCalls = pick(calls), subPuts = pick(puts);
  const sub = { ...chain, callExpDateMap: subCalls, putExpDateMap: subPuts };
  const gex = gexByStrikeFromChain(sub, nowMs, Math.max(max, dteOf(keys[0]), 1));
  if (gex.dataState !== "ok") return notRead(key, "the chain carries no price for the underlying");
  let contracts = 0;
  for (const m of [subCalls, subPuts]) for (const e of Object.values(m)) for (const arr of Object.values(e)) for (const c of arr ?? []) if ((Number(c?.openInterest) || 0) > 0) contracts++;
  if (!gex.profile.length) return { ...notRead(key, "no contract in this set carries open interest and a usable implied volatility"), expiries: keep.size };
  const days = [...keep].map(dayOf).sort();
  return { key, state: "ok", reason: null, ceiling: gex.callWall, floor: gex.putWall, turningPoint: gex.zeroGamma, expiries: new Set(days).size, firstExpiry: days[0], lastExpiry: days[days.length - 1], contracts };
}

