// The counting for option levels by horizon (R-C6) and for one expiry the reader picks (R-C23): only the set's own
// expiries counted, by one function. Imports no network module, so the tests run it on the sample chain.
import { gexByStrikeFromChain } from "./gammaProfile";
import { contractYears } from "./chainClock";
import { fullDate } from "../shared/fullDate";
import { chainPricingClock } from "./pricingClock";
import { maxServeAgeMs } from "./schwabDataPolicy";
import { HORIZON_DTE, type HorizonKey, type HorizonLevels } from "../shared/levelHorizons";

type Maps = Record<string, Record<string, any[]>>;
const dteOf = (k: string) => { const m = /:(-?\d+)/.exec(k); return m ? parseInt(m[1], 10) : NaN; };
const dayOf = (k: string) => k.split(":")[0];

export function notRead(key: HorizonLevels["key"], reason: string): HorizonLevels {
  return { key, state: "not_read", reason, ceiling: null, floor: null, turningPoint: null, expiries: 0, firstExpiry: null, lastExpiry: null, contracts: 0, openInterest: 0 };
}

const all = (m: Maps, k: string) => Object.values(m[k] ?? {}).flatMap((x) => x ?? []);
/** The chain's expiry keys with time left, nearest first (after the close on its last day an expiry is gone). */
function liveKeys(chain: any, nowMs: number): { listed: number; live: string[] } {
  const calls: Maps = chain?.callExpDateMap ?? {}, puts: Maps = chain?.putExpDateMap ?? {};
  const listed = Array.from(new Set([...Object.keys(calls), ...Object.keys(puts)])).filter((k) => Number.isFinite(dteOf(k)) && dteOf(k) >= 0);
  return { listed: listed.length, live: listed.filter((k) => [...all(calls, k), ...all(puts, k)].some((c) => contractYears(k, c, nowMs) > 0)).sort((a, b) => dteOf(a) - dteOf(b) || a.localeCompare(b)) };
}
/** The expiries a reader can pick from a chain: each with time left, once, nearest first. */
export const pickableExpiries = (chain: any, nowMs: number): string[] => Array.from(new Set(liveKeys(chain, nowMs).live.map(dayOf)));

/** The levels of one set of expiry keys, counted alone. Which expiries are live goes by `nowMs` (liveKeys); the options
 *  are priced on the chain's own pricing clock, as every tab's are (server/pricingClock.ts). */
function countKeys(chain: any, key: HorizonLevels["key"], keep: string[], maxDte: number, nowMs: number): HorizonLevels {
  const calls: Maps = chain?.callExpDateMap ?? {}, puts: Maps = chain?.putExpDateMap ?? {};
  const pick = (m: Maps): Maps => Object.fromEntries(Object.entries(m).filter(([k]) => keep.includes(k)));
  const gex = gexByStrikeFromChain({ ...chain, callExpDateMap: pick(calls), putExpDateMap: pick(puts) }, chainPricingClock(chain?.receivedAtMs, nowMs), maxDte);
  if (gex.dataState !== "ok") return notRead(key, "the chain carries no price for the underlying");
  const openInterest = keep.reduce((n, k) => n + [...all(calls, k), ...all(puts, k)].reduce((a, c) => a + Math.max(0, Number(c?.openInterest) || 0), 0), 0);
  if (!gex.profile.length) return notRead(key, openInterest > 0 ? "no contract with open interest has a usable implied volatility" : "no contract in this set carries open interest");
  const used = gex.gexByDteDay ?? [];
  const days = keep.filter((k) => used.some((u) => u.dte === dteOf(k))).map(dayOf).sort();
  return { key, state: "ok", reason: null, ceiling: gex.callWall, floor: gex.putWall, turningPoint: gex.zeroGamma, expiries: new Set(days).size, firstExpiry: days[0] ?? null, lastExpiry: days[days.length - 1] ?? null, contracts: used.reduce((a, u) => a + u.contracts, 0), openInterest };
}

/** One expiry's levels, that expiry alone (the calculation of every horizon). A date the chain does not list is said so. */
export function expiryFromChain(chain: any, expiry: string, nowMs: number): HorizonLevels {
  const { live } = liveKeys(chain, nowMs), keep = live.filter((k) => dayOf(k) === expiry);
  if (!keep.length) return notRead("expiry", `no options expiring ${fullDate(expiry)} with time left were read for it`);
  return countKeys(chain, "expiry", keep, Math.max(1, ...keep.map(dteOf)), nowMs);
}

/**
 * One horizon from a chain: only its expiries are counted. An expiry with no time left (the close of its last day has
 * passed) is dropped before the sets are chosen, so after 4 PM ET (1 PM on a half day) "same day" is the next expiry.
 * Which expiries are live goes by `nowMs`; the options are priced on the chain's pricing clock (pricingClock.ts).
 * `contracts` and `expiries` count what the levels were worked out from. Pure of the network.
 */
export function horizonFromChain(chain: any, key: HorizonKey, nowMs: number): HorizonLevels {
  const { listed, live } = liveKeys(chain, nowMs);
  if (!listed) return notRead(key, "the chain lists no expiry");
  if (!live.length) return notRead(key, "every expiry in the chain has passed its close");
  const max = HORIZON_DTE[key];
  // Same day: the nearest expiry with time left, alone. The others: every such expiry within their days.
  const keep = key === "day" ? live.filter((k) => dteOf(k) === dteOf(live[0])) : live.filter((k) => dteOf(k) <= max);
  if (!keep.length) return notRead(key, `no expiry with time left within ${max} days`);
  return countKeys(chain, key, keep, Math.max(max, dteOf(live[0]), 1), nowMs);
}

/** How long the wider (1 year) read is held, and may be called current. */
export const YEAR_HOLD_MS = 15 * 60_000;
export interface HeldHorizon { levels: HorizonLevels; spot: number | null; readAtMs: number | null; readState?: "stale" | "last_session" }
const notHeld = (key: HorizonKey, reason: string): HeldHorizon => ({ levels: notRead(key, reason), spot: null, readAtMs: null });
const agedOut = (sinceMs: unknown, nowMs: number, limitMs: number): boolean => !(typeof sinceMs === "number" && Number.isFinite(sinceMs) && sinceMs <= nowMs && nowMs - sinceMs <= limitMs);
/**
 * Same day or 1 week for the morning record, from a chain reply that is held. The reply keeps the state it had when it
 * arrived: when later reads fail, nothing marks it old. So its age is measured here, from when it was received, against
 * the longest a chain is ever served as current (server/schwabDataPolicy.ts).
 */
export function heldNear(chain: any, key: "day" | "week", nowMs: number): HeldHorizon {
  if (!chain) return notHeld(key, "no SPY option chain is held");
  if (agedOut(chain.receivedAtMs, nowMs, maxServeAgeMs("chains", nowMs))) return notHeld(key, "the SPY option chain held is too old to be called current");
  return { levels: horizonFromChain(chain, key, nowMs), spot: Number(chain?.underlying?.last) || null, readAtMs: Number.isFinite(chain?.asOfMs) ? chain.asOfMs : null, readState: chain.stale === true ? "stale" : chain.lastSession === true ? "last_session" : undefined };
}
/** 1 year from the wider read, only inside its own hold. */
export function heldYear(w: { at: number; year: HorizonLevels; spot: number | null; readAtMs: number | null; state?: "stale" | "last_session" } | undefined, nowMs: number): HeldHorizon {
  if (!w) return notHeld("year", "the 1 year set was not read this morning");
  if (agedOut(w.at, nowMs, YEAR_HOLD_MS)) return notHeld("year", "the 1 year set held is past its 15 minutes");
  return { levels: w.year, spot: w.spot, readAtMs: w.readAtMs, readState: w.state };
}
