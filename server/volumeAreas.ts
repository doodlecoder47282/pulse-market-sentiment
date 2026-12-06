// server/volumeAreas.ts
//
// Unusual-volume price areas for one ticker (rules: shared/volumeAreas.ts), from Schwab's five-minute bars
// of the last ten sessions: one request, held five minutes per ticker. Regular session only: a pre-market
// bar has no "usual" worth comparing with. Read-only: nothing is saved here yet (the record of how price
// behaved at each area is the next piece), no message, no order.

import { getPriceHistory } from "./schwab";
import { etDate, sessionCloseMs, sessionOpenMs } from "../shared/exchangeCalendar";
import { tickerSpelling } from "../shared/tickerFlow";
import { areasLine, barSlot, volumeAreas, BAR_MINUTES, UNUSUAL_MULTIPLE, type VolBar, type VolumeAreas } from "../shared/volumeAreas";

export const AREA_SESSIONS = 10;
const HOLD_MS = 5 * 60_000;

export interface VolumeAreasResp extends VolumeAreas {
  symbol: string;
  /** End of the last five-minute bar read; null when no bar was read. */
  asOfMs: number | null;
  line: string;
  notes: string[];
}

const held = new Map<string, { at: number; value: VolumeAreasResp }>();

export async function buildVolumeAreas(raw: string, nowMs: number = Date.now()): Promise<VolumeAreasResp> {
  const symbol = tickerSpelling(raw);
  const notes = [
    `An area is where five-minute bars traded at least ${UNUSUAL_MULTIPLE} times the usual volume of the same five minutes on the other sessions, added up by price. Regular session only, last ${AREA_SESSIONS} sessions.`,
    "A bar's dollars are spread evenly over the prices between its low and its high; where inside the bar they traded is not known, so an area's dollars are an estimate.",
    "The price here is the close of the last regular-session bar, so after hours it can differ from the latest trade shown above.",
    "A bar's volume is every trade, on and off exchange together. These are unusual-volume areas, not a list of dark-pool trades, and they do not say who traded or which way.",
    "Not a forecast. Whether price holds or breaks at an area has not been graded yet.",
  ];
  const fail = (reason: string): VolumeAreasResp => ({
    symbol, asOfMs: null, state: "unavailable", reason, last: null, sessions: 0, barsRead: 0, unusualBars: 0, unusualDollars: 0, allDollars: 0, areas: [], shownShare: 0, step: null,
    line: `Unusual-volume areas for ${symbol || "this ticker"} could not be read: ${reason}.`, notes,
  });
  if (!symbol) return fail("no ticker given");
  const hit = held.get(symbol);
  if (hit && nowMs - hit.at < HOLD_MS) return hit.value;
  const h = await getPriceHistory(symbol, "day", AREA_SESSIONS, "minute", BAR_MINUTES, false);
  if (!h.candles.length) return fail(h.reason ?? "Schwab returned no five-minute bars");
  const bars: VolBar[] = [];
  const edges = new Map<string, { open: number | null; close: number | null }>();
  for (const c of h.candles) {
    if (!Number.isFinite(c.datetime)) continue;
    const day = etDate(c.datetime);
    let e = edges.get(day);
    if (!e) { e = { open: sessionOpenMs(day), close: sessionCloseMs(day) }; edges.set(day, e); }
    if (e.open == null || e.close == null || c.datetime < e.open || c.datetime >= e.close) continue;
    bars.push({ t: c.datetime, high: c.high, low: c.low, close: c.close, volume: c.volume, day, slot: barSlot(c.datetime, e.open, e.close) });
  }
  if (!bars.length) return fail("no regular-session bars in the window");
  const lastBar = bars[bars.length - 1];
  const v = volumeAreas(bars, lastBar.close);
  // An index does not trade: its bars carry no volume, and there is nothing to find.
  const value: VolumeAreasResp = v.allDollars > 0
    ? { ...v, symbol, asOfMs: Math.min(lastBar.t + BAR_MINUTES * 60_000, nowMs), line: areasLine(v, symbol), notes }
    : { ...fail("its bars carry no volume (an index does not trade; use the ETF or the future)"), sessions: v.sessions, barsRead: v.barsRead };
  // A failed read is not held: the next request tries again (the bar read has its own cache).
  if (value.state !== "unavailable") held.set(symbol, { at: nowMs, value });
  if (held.size > 200) for (const [k, x] of held) if (nowMs - x.at > HOLD_MS) held.delete(k);
  return value;
}
