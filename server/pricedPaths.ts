// server/pricedPaths.ts
//
// The priced paths of SPX, SPY, QQQ, IWM, NDX and VIX (shared/pricedPaths.ts), for the Models tab's card. Schwab option
// chains only: one read per symbol, wide enough for the lines (out to the 25-delta options, half as far again, over the
// sessions drawn), from which every expiry is read strike by strike. When each is read: server/pricedPathsReader.ts.
import { getOptionChain, requestsLastMinute, schwabRequestContext } from "./schwab";
import { contractStyle } from "./chainClock";
import { createPathsReader } from "./pricedPathsReader";
import { addDays, etDate, isRegularSessionOpen, isTradingDay, nextTradingDay, sessionCloseMs } from "../shared/exchangeCalendar";
import { NO_OPTIONS_WHY, PATH_HOLD_CLOSED_MS, PATH_HOLD_MS, PATH_SESSIONS, expiryQuotes, marksFromExpiries, notReadPath, type PathName, type PricedPath } from "../shared/pricedPaths";

/** VIX expiries read: the weeklies and the monthly inside about two months. */
const VIX_DTE = 45;
/**
 * Strikes asked for on VIX. The usual plan is centred on the VIX now and asks for 20 when it is under about 14, but its
 * options are priced on the futures, which then sit well above it: 20 stopped short of the middle half on the later
 * expiries, 40 reached it, and more than 40 added none (tests/quant/priced-paths.test.ts). Where a wide quote leaves the
 * low strikes with no bid, no count helps: that expiry stays "not read".
 */
export const VIX_STRIKES = 40;

/** Calendar days to the last session drawn. */
function daysAhead(nowMs: number): number {
  const today = etDate(nowMs);
  let d = today, days = 0;
  for (let n = 0; n < PATH_SESSIONS; n++) d = nextTradingDay(d);
  while (addDays(today, days) < d) days++;
  return days;
}

async function readPath(s: { key: string; name: PathName }, nowMs: number): Promise<PricedPath> {
  const vix = s.name === "VIX", today = etDate(nowMs);
  // scanOnly: these wider reads add no rows to the five-minute contract table unless the ticker is on screen or on the flow
  // scan (server/volRecord.ts recordPolicy), as the Big orders scanner's do.
  const chain: any = vix ? await getOptionChain(s.key, VIX_DTE, { scanOnly: true, minStrikes: VIX_STRIKES }) : await getOptionChain(s.key, daysAhead(nowMs), { coverage: "wing25", scanOnly: true });
  if ("error" in chain) return notReadPath(s.name, chain.reason ?? NO_OPTIONS_WHY);
  const spot = Number(chain.underlying?.last);
  if (!(spot > 0)) return notReadPath(s.name, `no ${s.name} price came with its option chain`);
  // VIX options settle at the open of their last day, so today's have settled. The others are read from the contracts that
  // settle at the close (an index's monthly date also lists ones that settle at the open), today's until the close.
  const closeMs = isTradingDay(today) ? sessionCloseMs(today) : null;
  const { marks, why } = vix
    ? marksFromExpiries(expiryQuotes(chain), { today })
    : marksFromExpiries(expiryQuotes(chain, (c) => String(contractStyle(c)) === "PM"), { today, spot, todayCounts: closeMs != null && closeMs > nowMs, maxDay: PATH_SESSIONS });
  if (!marks.length) return notReadPath(s.name, why ?? NO_OPTIONS_WHY, spot);
  return { name: s.name, state: "ok", reason: null, spot, priceAsOfMs: chain.asOfMs ?? null, stale: chain.stale === true, lastSession: chain.lastSession === true, marks, from: "each expiry's option prices" };
}

export const buildPricedPaths = createPathsReader({
  read: readPath,
  used: requestsLastMinute,
  holdMs: (nowMs) => (isRegularSessionOpen(nowMs) ? PATH_HOLD_MS : PATH_HOLD_CLOSED_MS),
  now: Date.now,
  // Out of the asking screen's own request: the screens are served first.
  background: (run) => schwabRequestContext.run({ interactive: false, route: "priced-paths" }, run),
});
