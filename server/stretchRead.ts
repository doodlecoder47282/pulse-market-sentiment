// server/stretchRead.ts
//
// GET /api/outlook/stretch: the stretch read (shared/stretch.ts). It gathers what the terminal already asks for: the
// Regime tab's washout read, and ten years of settled daily closes of SPY, the VIX and the three-month VIX through the
// hour-long hold the ticker cards share (server/settledHistory.ts). No option chain. In the sample edition prices are
// made up, so no history is counted; the calendar part and the washout read stand as they do on Regime.
import { editionFromEnv } from "../shared/edition";
import { etDate, prevTradingDay } from "../shared/exchangeCalendar";
import type { DayClose } from "../shared/dipStudy";
import { barDay } from "../shared/outlookRecord";
import { readStretch, type StretchRead } from "../shared/stretch";
import { settledDailyHistory } from "./settledHistory";

const YEARS = 10;
/** Settled closes before today, and why there are none. */
async function closes(symbol: string, name: string, nowMs: number): Promise<{ days: DayClose[]; why: string | null }> {
  const today = etDate(nowMs), out: DayClose[] = [];
  let why: string | null = null;
  try {
    const r: any = await settledDailyHistory(symbol, "year", YEARS, nowMs);
    for (const c of r?.candles ?? []) {
      const close = Number(c?.close), t = Number(c?.datetime);
      if (!(close > 0) || !Number.isFinite(t)) continue;
      const day = barDay(Math.floor(t / 1000));
      if (day >= today) continue;
      if (out.length && out[out.length - 1].day === day) out[out.length - 1] = { day, close }; else out.push({ day, close });
    }
    if (!out.length) why = `${name}'s daily closes did not come back from Schwab${r?.reason ? ` (${String(r.reason).slice(0, 100)})` : ""}`;
  } catch (e: any) { why = `${name}'s daily closes could not be read (${String(e?.message ?? e).slice(0, 100)})`; }
  return { days: out, why };
}

export async function buildStretchRead(nowMs: number = Date.now()): Promise<StretchRead> {
  const { buildWashoutRead } = await import("./regime");
  let washout: StretchRead["washout"] = null, washoutWhy: string | null = null;
  try { washout = await buildWashoutRead(nowMs); } catch (e: any) { washoutWhy = `the sector closes could not be read (${String(e?.message ?? e).slice(0, 100)})`; }
  const today = etDate(nowMs);
  // The closes read here stop at the session before today, so on the evening of a session that session is not in yet.
  const expected = prevTradingDay(today), previous = prevTradingDay(expected);
  if (editionFromEnv() === "demo") return readStretch({ nowMs, spy: [], vix: [], vix3m: [], expected, previous, washout, washoutWhy, noHistory: "the sample edition's prices are made up, so no history is counted" });
  const [spy, vix, vix3m] = [await closes("SPY", "SPY", nowMs), await closes("$VIX", "the VIX", nowMs), await closes("$VIX3M", "the three-month VIX", nowMs)];
  return readStretch({ nowMs, spy: spy.days, vix: vix.days, vix3m: vix3m.days, expected, previous, washout, washoutWhy, why: { spy: spy.why, vix: vix.why, vix3m: vix3m.why } });
}
