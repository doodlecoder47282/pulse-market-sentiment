// server/dipStudy.ts
//
// What followed past moves like today's, for one ticker: ten years of its daily closes (the same request the
// seasonality page makes), today's price from the quote, and the fear gauge's close by day for the split.
// Rules and wording: shared/dipStudy.ts. A count of history; no forecast, no order. Off in the demo edition.

import { editionFromEnv } from "../shared/edition";
import { etDate, isRegularSessionOpen, isTradingDay, sessionOpenMs } from "../shared/exchangeCalendar";
import { tickerSpelling } from "../shared/tickerFlow";
import { barDay } from "../shared/outlookRecord";
import { dipStudy, type DayClose, type DipStudy } from "../shared/dipStudy";
import { getQuotes } from "./schwab";
import { settledDailyHistory } from "./settledHistory";

const KEY_OK = /^\$?[A-Z][A-Z0-9.\/]{0,9}$/;
const TTL_MS = 5 * 60_000;
const YEARS = 10;
const _cache = new Map<string, { ts: number; body: DipStudyResponse }>();

export interface DipStudyResponse extends DipStudy { symbol: string; asOf: number; priceTimeMs: number | null; lastIsRunning: boolean }

/** `failed`: the reason when the read itself failed (not connected, an error, the throttle); null when it answered. */
async function closes(symbol: string, today: string): Promise<{ days: DayClose[]; failed: string | null }> {
  const resp: any = await settledDailyHistory(symbol, "year", YEARS);
  const out: DayClose[] = [];
  for (const c of resp?.candles ?? []) {
    const close = Number(c?.close), t = Number(c?.datetime);
    if (!Number.isFinite(close) || !(close > 0) || !Number.isFinite(t)) continue;
    const day = barDay(Math.floor(t / 1000));
    // A bar dated today may be a running one (and a held copy of it would be up to an hour old): today's
    // price comes from the quote below instead.
    if (day >= today) continue;
    if (out.length && out[out.length - 1].day === day) out[out.length - 1] = { day, close }; else out.push({ day, close });
  }
  const failed = !out.length && (resp?.dataState === "unavailable" || resp?.error || resp?.reason) ? String(resp?.reason ?? resp?.error ?? "no answer from the data feed") : null;
  return { days: out, failed };
}

const off = (symbol: string, reason: string, nowMs: number): DipStudyResponse => ({
  symbol, asOf: nowMs, priceTimeMs: null, lastIsRunning: false, state: "unavailable", reason, sessions: 0, fromDay: null, toDay: null,
  movePct: null, underHighPct: null, found: [], baseline: [], lines: [],
});

export async function buildDipStudy(raw: string, nowMs: number = Date.now()): Promise<DipStudyResponse> {
  const key = tickerSpelling(raw);
  if (editionFromEnv() === "demo") return off(key, "the demo edition's prices are made up, so no history is counted", nowMs);
  if (!KEY_OK.test(key)) return off(key, "not a ticker this can read", nowMs);
  const hit = _cache.get(key);
  if (hit && nowMs - hit.ts < TTL_MS) return hit.body;

  const { days, failed } = await closes(key, etDate(nowMs));
  // Today's price, when the daily bars do not hold today yet: the quote, only if it was made in today's session.
  const today = etDate(nowMs);
  let priceTimeMs: number | null = null, lastIsRunning = false;
  let vixNow: number | null = null;
  try {
    const vixKey = "$VIX";
    const qs = await getQuotes(key === vixKey ? [key] : [key, vixKey]);
    const q = qs.find((x: any) => tickerSpelling(String(x?.symbol ?? "")) === key) ?? (key === vixKey ? qs[0] : undefined);
    const v = qs.find((x: any) => tickerSpelling(String(x?.symbol ?? "")) === vixKey);
    if (v && typeof v.last === "number" && v.last > 0) vixNow = v.last;
    const price = q ? (q.regularMarketLast ?? q.last) : null;
    const when = q ? (q.regularMarketTradeTimeMs ?? q.quoteTimeMs ?? null) : null;
    const openMs = isTradingDay(today) ? sessionOpenMs(today) : null;
    if (days.length && days[days.length - 1].day < today && openMs != null && typeof price === "number" && price > 0 && typeof when === "number" && when >= openMs && etDate(when) === today) {
      days.push({ day: today, close: price });
      priceTimeMs = when;
      lastIsRunning = isRegularSessionOpen(nowMs);
    }
  } catch { /* no quote: the read is as of the last daily close */ }

  let vixByDay: Record<string, number> | undefined;
  try { vixByDay = Object.fromEntries((await closes("$VIX", etDate(nowMs))).days.map((d) => [d.day, d.close])); } catch { vixByDay = undefined; }

  const body: DipStudyResponse = { symbol: key, asOf: nowMs, priceTimeMs, lastIsRunning, ...dipStudy({ name: key.replace(/^\$/, ""), days, lastIsRunning, vixByDay, vixNow, readFailed: failed }) };
  if (failed == null) _cache.set(key, { ts: nowMs, body });
  if (_cache.size > 200) _cache.delete(_cache.keys().next().value as string);
  return body;
}
