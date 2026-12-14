// server/dowTiming.ts
//
// Runs the pre-registered day-of-week timing test (shared/dowTiming.ts, rules in shared/gamePlanRules.ts TIMING) on
// Schwab's daily $SPX bars over the 20-year window (the longest Schwab offers, as the Models years zoom reads) and
// Schwab's daily $VIX closes for the VIX groups. Schwab only; nothing is filled in: a VIX history that cannot be read
// leaves the VIX groups not read and says so. Held 12 hours (the bars change once a day). In the demo edition it runs
// on the sample market's history and says so.

import { editionFromEnv } from "../shared/edition";
import { etDate } from "../shared/exchangeCalendar";
import { dailyBarEtDate } from "../shared/macroCalendar";
import { dayTable, runTimingTest, timingLine, timingWeeks, type DayBar, type DayTable, type TimingResult } from "../shared/dowTiming";
import { TIMING } from "../shared/gamePlanRules";

const HOLD_MS = 12 * 3_600_000;
const FAIL_HOLD_MS = 10 * 60_000;
let held: { at: number; result: TimingResult | null; reason: string | null; sample: boolean; table?: DayTable | null } | null = null;
let inFlight: Promise<{ result: TimingResult | null; reason: string | null; sample: boolean; table?: DayTable | null }> | null = null;

async function readBars(symbol: string): Promise<{ bars: DayBar[]; reason: string | null }> {
  const { getPriceHistory } = await import("./schwab");
  const ph = await getPriceHistory(symbol, "year", TIMING.yearsRead, "daily", 1);
  const bars = (ph.candles ?? []).map((c: any) => ({ date: dailyBarEtDate(c.datetime, etDate), open: c.open, high: c.high, low: c.low, close: c.close }))
    .filter((b) => [b.open, b.high, b.low, b.close].every((x) => Number.isFinite(x) && x > 0));
  return { bars, reason: bars.length ? null : ph.reason ?? `Schwab returned no daily ${symbol} bars` };
}

export async function getTimingResult(nowMs: number = Date.now()): Promise<{ result: TimingResult | null; reason: string | null; sample: boolean; /** The plain count by weekday over the same weeks (the Models week board). */ table?: DayTable | null }> {
  if (held && nowMs - held.at < (held.result ? HOLD_MS : FAIL_HOLD_MS)) return held;
  if (inFlight) return inFlight;
  inFlight = (async () => {
    const sample = editionFromEnv() === "demo";
    try {
      const spx = await readBars("$SPX");
      if (!spx.bars.length) return { result: null, reason: spx.reason, sample };
      let vix: Map<string, number> | null = null;
      try { const v = await readBars("$VIX"); if (v.bars.length) vix = new Map(v.bars.map((b) => [b.date, b.close])); } catch { vix = null; }
      const weeks = timingWeeks(spx.bars, vix);
      const result = runTimingTest(weeks);
      console.log(`[dow-timing] ${result.weeks} weeks ${result.firstWeek} to ${result.lastWeek}; passing ${result.passing.length}; every week: ${result.cells.filter((c) => c.group === "all").map((c) => `${c.extreme} day ${c.day} fit ${c.fitCount}/${c.nFit} pU ${c.fitPU?.toExponential(2)} pS ${c.fitPS?.toExponential(2)} check ${c.checkCount}/${c.nCheck} pU ${c.checkPU?.toExponential(2)} pS ${c.checkPS?.toExponential(2)}`).join("; ")}`);
      return { result, reason: null, sample, table: dayTable(weeks, nowMs) };
    } catch (e: any) {
      return { result: null, reason: String(e?.message ?? e).slice(0, 160), sample };
    }
  })().then((v) => { held = { at: nowMs, ...v }; return v; }).finally(() => { inFlight = null; });
  return inFlight;
}

/** The Week plan's timing line, or why none. */
export async function timingLineNow(nowMs: number = Date.now()): Promise<{ show: boolean; face: string | null; detail: string }> {
  const r = await getTimingResult(nowMs);
  const line = timingLine(r.result, r.reason);
  if (r.sample) return { show: false, face: null, detail: `${line.detail} Sample edition: run on the simulated market's history, not real prices; never shown on the face.` };
  return line;
}
