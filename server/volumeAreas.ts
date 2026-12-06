// server/volumeAreas.ts
//
// Unusual-volume price areas for one ticker (rules: shared/volumeAreas.ts), from Schwab's one-minute bars
// of the last ten sessions grouped into five-minute bars (a second request for five-minute bars only when
// the minutes come back short), held five minutes per ticker. Regular session only: a pre-market
// bar has no "usual" worth comparing with. Read-only: nothing is saved here yet (the record of how price
// behaved at each area is the next piece), no message, no order.

import { getPriceHistory } from "./schwab";
import { tickerSpelling } from "../shared/tickerFlow";
import { areasLine, volumeAreas, BAR_MINUTES, MAX_AREA_PCT, MIN_OTHER_SESSIONS, UNUSUAL_MULTIPLE, type VolumeAreas } from "../shared/volumeAreas";
import { fiveMinuteBars } from "../shared/volumeBars";
import { areaRecord, saveAndGradeAreas } from "./volumeAreaRecord";

export const AREA_SESSIONS = 10;
const HOLD_MS = 5 * 60_000;

export interface VolumeAreasResp extends VolumeAreas {
  symbol: string;
  /** End of the last five-minute bar read; null when no bar was read. */
  asOfMs: number | null;
  line: string;
  notes: string[];
  /** The saved-and-graded record of the areas (shared/areaRecord.ts); null when the record is not available. */
  record: { ticker: string; all: string } | null;
}

const held = new Map<string, { at: number; value: VolumeAreasResp }>();

export async function buildVolumeAreas(raw: string, nowMs: number = Date.now()): Promise<VolumeAreasResp> {
  const symbol = tickerSpelling(raw);
  const notes = [
    `An area is where five-minute bars traded at least ${UNUSUAL_MULTIPLE} times the usual volume of the same five minutes on the other sessions, added up by price. Regular session only, last ${AREA_SESSIONS} sessions.`,
    "Each bar's dollars are spread evenly over the prices between its own low and high; where inside the bar they traded is not known, so an area's dollars are an estimate.",
    `An area is at most ${(MAX_AREA_PCT * 100).toFixed(1)}% of the price wide, and the price just around it is not listed as a second area. A day that traded heavily across a wide range shows as its heaviest slice; what traded just around each area is shown beside it, and the rest is in the share not listed.`,
    "The price here is the close of the last regular-session bar, so after hours it can differ from the latest trade shown above.",
    "A bar's volume is every trade, on and off exchange together. These are unusual-volume areas, not a list of dark-pool trades, and they do not say who traded or which way.",
    "Not a forecast. Each session's areas are saved after the close and graded on what price does the next time it comes to them, beside a plain band the same distance away; the record is under the table.",
  ];
  const fail = (reason: string): VolumeAreasResp => ({
    symbol, asOfMs: null, state: "unavailable", reason, last: null, sessions: 0, barsRead: 0, unusualBars: 0, unusualDollars: 0, allDollars: 0, areas: [], shownShare: 0, step: null,
    line: `Unusual-volume areas for ${symbol || "this ticker"} could not be read: ${reason}.`, notes, record: null,
  });
  if (!symbol) return fail("no ticker given");
  const hit = held.get(symbol);
  if (hit && nowMs - hit.at < HOLD_MS) return hit.value;
  // One-minute bars first: each five-minute bar is then built from its minutes, and its dollars are placed
  // by them. When Schwab gives too few sessions of minutes, the five-minute bars are read instead.
  const m1 = await getPriceHistory(symbol, "day", AREA_SESSIONS, "minute", 1, false);
  let bars = fiveMinuteBars(m1.candles, 1);
  let placedBy: "one-minute bars" | "five-minute bars" = "one-minute bars";
  if (new Set(bars.map((b) => b.day)).size < MIN_OTHER_SESSIONS + 1) {
    const m5 = await getPriceHistory(symbol, "day", AREA_SESSIONS, "minute", BAR_MINUTES, false);
    if (!m5.candles.length && !m1.candles.length) return fail(m5.reason ?? m1.reason ?? "Schwab returned no intraday bars");
    // The five-minute read failing leaves the minutes that did come back: the answer then says how many
    // sessions there are, not that there were no bars.
    if (m5.candles.length) { bars = fiveMinuteBars(m5.candles, BAR_MINUTES); placedBy = "five-minute bars"; }
  }
  notes.splice(1, 0, `Dollars are placed by ${placedBy}.`);
  if (!bars.length) return fail("no regular-session bars in the window");
  const lastBar = bars[bars.length - 1];
  const v = volumeAreas(bars, lastBar.close);
  // An index does not trade: its bars carry no volume, and there is nothing to find.
  // Save this session's areas once it has closed, and grade the saved ones from the same bars.
  let record: VolumeAreasResp["record"] = null;
  if (v.state === "ok" && v.allDollars > 0) {
    saveAndGradeAreas(symbol, v.areas, v.last, bars, lastBar.day, nowMs);
    record = areaRecord(symbol);
  }
  const value: VolumeAreasResp = v.allDollars > 0
    ? { ...v, symbol, asOfMs: Math.min(lastBar.t + BAR_MINUTES * 60_000, nowMs), line: areasLine(v, symbol), notes, record }
    : { ...fail("its bars carry no volume (an index does not trade; use the ETF or the future)"), sessions: v.sessions, barsRead: v.barsRead };
  // A failed read is not held: the next request tries again (the bar read has its own cache).
  if (value.state !== "unavailable") held.set(symbol, { at: nowMs, value });
  if (held.size > 200) for (const [k, x] of held) if (nowMs - x.at > HOLD_MS) held.delete(k);
  return value;
}
