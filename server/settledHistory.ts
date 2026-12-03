// server/settledHistory.ts
//
// Settled daily bars for the ticker cards, held for an hour.
//
// Seen live 2026-12-02: switching tickers on the Chart tab hit the desk's own limit of 100 requests a minute
// to the data feed ("self-throttle"), and a card showed nothing. The cards added that week each asked for
// daily history on their own: the past-moves count wants ten years for the ticker and ten for the fear
// gauge, the read wants three months for the ticker, for SPY and for three macro factors, and each asked
// again every five minutes (the feed layer's own lifetime for daily bars). A daily history that ends at the
// previous session's close does not change during a session, so one copy an hour is enough.
//
// Only an answer that came back with bars is kept; a failed read is never cached. Callers that grade a
// record against a close must keep calling getPriceHistory themselves: they need the bars' own read time.
import { getPriceHistory } from "./schwab";
import { etDate } from "../shared/exchangeCalendar";

export const SETTLED_HISTORY_TTL_MS = 60 * 60_000;
const MAX_ENTRIES = 400;
const _held = new Map<string, { at: number; resp: any }>();

export async function settledDailyHistory(symbol: string, periodType: "month" | "year", period: number, nowMs: number = Date.now()): Promise<any> {
  // Keyed by the New York date as well, so a copy never outlives midnight, when the session just closed joins the history.
  const key = `${symbol}|${periodType}|${period}|${etDate(nowMs)}`;
  const hit = _held.get(key);
  if (hit && nowMs - hit.at < SETTLED_HISTORY_TTL_MS) return hit.resp;
  const resp: any = await getPriceHistory(symbol, periodType, period, "daily", 1);
  if (Array.isArray(resp?.candles) && resp.candles.length > 0) {
    _held.set(key, { at: nowMs, resp });
    if (_held.size > MAX_ENTRIES) _held.delete(_held.keys().next().value as string);
  }
  return resp;
}
