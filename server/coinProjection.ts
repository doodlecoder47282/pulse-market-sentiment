// server/coinProjection.ts
//
// The Majors model on the Crypto tab (owner request 2026-12-07): BTC, ETH, SOL and LTC at four horizons.
// This file only reads; every number and sentence is made in shared/coinProjection.ts (pure, tested).
//
// Reads, all read-only:
//   daily bars   Coinbase Exchange GET /products/{id}/candles?granularity=86400 (keyless, the exchange the
//                Crypto tab's majors strip already reads; server/sources/cryptoMajors.ts readDailyCandles,
//                cached five minutes there).
//   market tie   for BTC only: QQQ's settled daily closes from Schwab, the same read the stock projection
//                uses for SPY (server/settledHistory.ts). Not read in the demo edition, whose stock prices
//                are simulated; when Schwab cannot answer the link is said to be unread, never guessed.
//   macro        the desk's stored FRED readings (server/cryptoContext.ts macroRecent): context, not inputs.
//
// Held answers: an answer under a minute old is returned as is. One up to ten minutes old is returned at
// once while a fresh one is built behind it, so the tab never waits on the exchange after the first read;
// the answer carries the time its bars were read. Nothing is saved and nothing is graded yet.

import { readDailyCandles, DAILY_VENUE } from "./sources/cryptoMajors";
import { macroRecent } from "./cryptoContext";
import { settledDailyHistory } from "./settledHistory";
import { isDemoEdition } from "./schwab";
import { etDate } from "../shared/exchangeCalendar";
import { barDay } from "../shared/outlookRecord";
import { buildCoinModel, COINS, MACRO_READINGS, type CoinModel, type CoinSymbol, type DailyCandle, type MacroSeriesIn } from "../shared/coinProjection";

export const MARKET_FUND = "QQQ";
const MARKET_FUND_IS = "the fund that tracks the Nasdaq 100 index of large US stocks";
const FRESH_MS = 60_000;
const SERVE_WHILE_REFRESHING_MS = 10 * 60_000;
const MARKET_WAIT_MS = 2500;

const _held = new Map<CoinSymbol, { at: number; value: CoinModel }>();
const _building = new Map<CoinSymbol, Promise<CoinModel>>();

/** QQQ's settled closes by New York date, today left out; or the reason they are not there. */
async function marketCloses(nowMs: number): Promise<{ closes: Record<string, number> | null; why: string | null }> {
  if (isDemoEdition()) return { closes: null, why: "this demo runs on simulated stock prices, so no link to the real stock market is measured" };
  try {
    const waited = new Promise<null>((resolve) => setTimeout(() => resolve(null), MARKET_WAIT_MS));
    const h: any = await Promise.race([settledDailyHistory(MARKET_FUND, "year", 1, nowMs), waited]);
    if (h == null) return { closes: null, why: `${MARKET_FUND}'s daily closes did not come back in time just now` };
    const today = etDate(nowMs), out: Record<string, number> = {};
    for (const c of h?.candles ?? []) {
      const cl = Number(c?.close), t = Number(c?.datetime);
      if (cl > 0 && Number.isFinite(t)) { const d = barDay(Math.floor(t / 1000)); if (d < today) out[d] = cl; }
    }
    if (!Object.keys(out).length) return { closes: null, why: `${MARKET_FUND}'s daily closes could not be read just now${typeof h?.reason === "string" && h.reason ? ` (${String(h.reason).slice(0, 80)})` : ""}` };
    return { closes: out, why: null };
  } catch {
    return { closes: null, why: `${MARKET_FUND}'s daily closes could not be read just now` };
  }
}

function macroReadings(): MacroSeriesIn[] | null {
  try { return macroRecent(MACRO_READINGS); } catch { return null; }
}

async function build(coin: CoinSymbol, nowMs: number): Promise<CoinModel> {
  const isBtc = coin === "BTC";
  const [mine, btc, market] = await Promise.all([
    readDailyCandles(coin),
    isBtc ? Promise.resolve(null) : readDailyCandles("BTC"),
    isBtc ? marketCloses(nowMs) : Promise.resolve(null),
  ]);
  const bars: DailyCandle[] | null = mine.value;
  return buildCoinModel({
    coin, venue: DAILY_VENUE,
    candles: bars, candlesWhy: bars ? null : mine.error,
    btc: btc ? btc.value : null, btcWhy: btc && !btc.value ? btc.error : null, btcReadAtMs: btc ? btc.fetchedAtMs : null,
    market: market && market.closes ? { symbol: MARKET_FUND, description: MARKET_FUND_IS, closes: market.closes } : null,
    marketWhy: market ? market.why : null,
    macro: macroReadings(),
    nowMs, readAtMs: mine.fetchedAtMs,
  });
}

function refresh(coin: CoinSymbol): Promise<CoinModel> {
  const running = _building.get(coin);
  if (running) return running;
  const p = build(coin, Date.now())
    .then((value) => { _held.set(coin, { at: Date.now(), value }); return value; })
    .finally(() => { _building.delete(coin); });
  _building.set(coin, p);
  return p;
}

/** The model for one coin. Never throws for a missing read: the answer's state and reason say what is missing. */
export async function buildCoinProjection(coin: CoinSymbol, nowMs: number = Date.now()): Promise<CoinModel> {
  const hit = _held.get(coin);
  if (hit && nowMs - hit.at < FRESH_MS) return hit.value;
  const next = refresh(coin);
  // A good answer a few minutes old is shown while the next one is built; it states when its bars were read.
  if (hit && hit.value.state === "ok" && nowMs - hit.at < SERVE_WHILE_REFRESHING_MS) { void next.catch(() => undefined); return hit.value; }
  return next;
}

/** One read of each coin after start-up, so the first open of the Crypto tab does not wait on the exchange. */
export async function warmCoinProjections(): Promise<void> {
  for (const coin of COINS) { try { await buildCoinProjection(coin); } catch { /* the tab reads it on demand */ } }
}
