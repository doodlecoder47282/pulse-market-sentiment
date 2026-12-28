// server/weeklyRecord.ts
//
// GET /api/weekly-record: the one weekly record (shared/weeklyRecord.ts) and what is said about a trained forecast
// (server/forecastModel.ts). It runs on the read alone, with no timer: a read also saves the Models levels that are due
// from the model build already made, and grades the Models rows whose dates have settled (one daily-bar request for each
// symbol with a row due, at most every 30 minutes). The priced paths are saved when the tab is given them (recordPaths).
// Off in the sample edition: its prices are made up. Read-only data: no message, no order.
import { sqlite } from "./storage";
import { editionFromEnv } from "../shared/edition";
import { etDate, isTradingDay, sessionCloseMs } from "../shared/exchangeCalendar";
import { dailyBarEtDate } from "../shared/macroCalendar";
import { SETTLE_MARGIN_MS } from "../shared/outlookWindowRecord";
import type { ForecastView } from "../shared/forecastView";
import { WEEKS_RULE, type ModelsJson } from "../shared/modelsRecord";
import type { PricedPathsReply } from "../shared/pricedPaths";
import { weeklyView, type WeeklyView } from "../shared/weeklyRecord";
import { forecastView } from "./forecastModel";
import { createModelsRecord, type ModelsRecord } from "./modelsRecord";
import { readRecordRows } from "./weeklyRecordRows";

export const OFF_IN_SAMPLE = "the sample edition saves nothing";
export type WeeklyRecordReply = WeeklyView & { forecast: ForecastView | null };

const isDemo = () => editionFromEnv() === "demo";
let made: ModelsRecord | null = null;
const store = (): ModelsRecord => (made ??= createModelsRecord(sqlite as any));

/** Saves the morning's priced paths out of the answer the tab was just given. Never throws, asks for nothing. */
export function recordPaths(reply: PricedPathsReply, nowMs: number = Date.now()): void {
  if (isDemo()) return;
  try { store().savePaths(reply, nowMs); } catch (e: any) { console.warn(`[weeklyRecord] paths not saved: ${e?.message ?? e}`); }
}

async function saveLevels(nowMs: number): Promise<void> {
  try {
    const { internalJson } = await import("./internalApi");
    // peek=1: the model build already made; never starts one.
    store().saveLevels(await internalJson<ModelsJson>("/api/models?symbol=^GSPC&peek=1", { timeoutMs: 5_000 }), nowMs);
  } catch { /* not built yet: a later read this morning saves them */ }
}

/** Saves the week's 13-week path when it is due, from the build already made. The morning recorder looks (server/morningReads.ts), so it needs no screen on this card. */
export async function saveWeeks(nowMs: number = Date.now()): Promise<void> {
  if (isDemo()) return;
  await gradeHeld(nowMs);
  if (!store().weeksDue(nowMs)) return;
  const { internalJson } = await import("./internalApi");
  store().saveWeeks(await internalJson<ModelsJson>("/api/models?symbol=^GSPC&peek=1", { timeoutMs: 5_000 }), Date.now());
}
/** How far back held daily bars must reach before they grade a row: past the oldest open one (a 3 Months level, the path's 13th week). */
const HELD_REACH_MS = 170 * 86_400_000;
/** Grades the S&P 500 rows that are due from daily bars already held (the pivot card's own read each morning). Asks Schwab for nothing. */
async function gradeHeld(nowMs: number): Promise<void> {
  const today = etDate(nowMs), close = isTradingDay(today) ? sessionCloseMs(today) : null;
  if (!store().due(nowMs, close != null && nowMs >= close + SETTLE_MARGIN_MS).includes("$SPX")) return;
  const h = (await import("./schwab")).heldDailyBars("$SPX", nowMs - HELD_REACH_MS);
  if (h) store().grade("$SPX", h.candles.map((c) => ({ date: dailyBarEtDate(c.datetime, etDate), high: c.high, low: c.low, close: c.close })), h.fetchedAtMs);
}
/** The path's own count for its Details. */
export function weeksRecord(nowMs: number = Date.now()): { line: string; rule: string } {
  store().weeksDue(nowMs);
  return { line: store().weeksLine(nowMs), rule: WEEKS_RULE };
}

const GRADE_EVERY_MS = 30 * 60_000;
let lastGrade = 0, grading: Promise<void> | null = null;
function gradeDue(nowMs: number): void {
  if (grading || nowMs - lastGrade < GRADE_EVERY_MS) return;
  const today = etDate(nowMs), close = isTradingDay(today) ? sessionCloseMs(today) : null;
  const symbols = store().due(nowMs, close != null && nowMs >= close + SETTLE_MARGIN_MS);
  if (!symbols.length) return;
  lastGrade = nowMs;
  grading = (async () => {
    const { getPriceHistory, schwabRequestContext } = await import("./schwab");
    const { settledEndDateMs } = await import("./dailyBarsSettled");
    // Behind the screens: grading waits for a slot, never ahead of what a page asked for.
    await schwabRequestContext.run({ interactive: false, route: "weekly-record" }, async () => { for (const s of symbols) {
      const ph = await getPriceHistory(s, "month", 6, "daily", 1, false, { endDateMs: settledEndDateMs(nowMs) });
      if (!ph.candles?.length || ph.stale) continue;
      store().grade(s, ph.candles.map((c) => ({ date: dailyBarEtDate(c.datetime, etDate), high: c.high, low: c.low, close: c.close })), ph.asOfMs ?? nowMs);
    } });
  })().catch((e: any) => console.warn(`[weeklyRecord] not graded: ${e?.message ?? e}`)).finally(() => { grading = null; });
}

export async function getWeeklyRecord(nowMs: number = Date.now()): Promise<WeeklyRecordReply> {
  if (isDemo()) return { ...weeklyView([], { asOfMs: nowMs, off: OFF_IN_SAMPLE }), forecast: forecastView([], null) };
  await saveLevels(nowMs);
  try { await saveWeeks(nowMs); } catch { /* a later look saves it */ }
  try { gradeDue(nowMs); } catch { /* graded at a later read */ }
  const { rows, unread } = await readRecordRows(sqlite as any, nowMs);
  let forecast: ForecastView | null = null;
  try {
    for (const r of store().rows()) rows.push(r);
    const t = store().trial(nowMs);
    forecast = forecastView(t.record, t.today, undefined, { unchecked: t.unchecked, mismatched: t.mismatched });
  } catch (e: any) { unread.push({ source: "Models paths and levels", why: String(e?.message ?? e).slice(0, 80) }); }
  return { ...weeklyView(rows, { asOfMs: nowMs, unread }), forecast };
}
