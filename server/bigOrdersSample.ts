// The sample edition's Big orders: made-up chain reads run through the real flag rules (shared/bigOrders.ts flagRead)
// and the real structures reader, so the card, Details and Copy for AI show what the live read would. Every row is
// sample data and says so. No Schwab request.

import { etDate, etWallToEpochMs, isTradingDay, prevTradingDay } from "../shared/exchangeCalendar";
import { BIG_UNIVERSE, bare, flagRead, newMemory, rankOrders, rotationEveryMin, SCAN_BUDGET_PER_MIN, STRIKES_TEXT, type BigOrder, type BigOrdersResponse, type BigRow } from "../shared/bigOrders";
import { readStructures, type LegPrint, type OiRecord } from "../shared/structures";

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** n calendar days out, moved forward to a trading day. */
function expiryIn(today: string, n: number): string {
  let d = addDays(today, n);
  for (let i = 0; i < 7 && !isTradingDay(d); i++) d = addDays(d, 1);
  return d;
}
const pad = (s: string, w: number) => s.padEnd(w, " ");
const occOf = (root: string, expiry: string, type: "C" | "P", strike: number) =>
  `${pad(root, 6)}${expiry.slice(2, 4)}${expiry.slice(5, 7)}${expiry.slice(8, 10)}${type}${String(Math.round(strike * 1000)).padStart(8, "0")}`;

interface Leg { root: string; type: "C" | "P"; strike: number; dte: number; oi: number | null; usual: number; big: number; price: number; side: "ask" | "bid" | "mid"; delta: number; first?: boolean; at?: number; gapMs?: number }

/** One contract's reads: five usual reads, then the big one (or a first read with the day's volume). */
function rowsFor(l: Leg, today: string, readMs: number, k: number): BigRow {
  const expiry = expiryIn(today, l.dte);
  const half = Math.max(0.01, l.price * 0.02);
  const bid = Math.round((l.price - (l.side === "bid" ? 0 : l.side === "ask" ? 2 * half : half)) * 100) / 100;
  const ask = Math.round((l.price + (l.side === "ask" ? 0 : l.side === "bid" ? 2 * half : half)) * 100) / 100;
  const added = k < 5 ? Math.round(l.usual * (0.85 + 0.06 * k)) : l.big;
  return {
    occ: occOf(l.root, expiry, l.type, l.strike), type: l.type, strike: l.strike, expiry, added: l.first ? 0 : added,
    cum: l.first ? l.big : 0, first: !!l.first, oi: l.oi, last: l.price, bid, ask, tradeMs: readMs - 1500 + (l.gapMs ?? 0), delta: l.delta,
  };
}

const TICKERS: Array<{ symbol: string; spot: number; legs: Leg[] }> = [
  { symbol: "SPX", spot: 6052, legs: [
    { root: "SPXW", type: "C", strike: 6050, dte: 0, oi: 4210, usual: 70, big: 2400, price: 8.5, side: "ask", delta: 0.52 },
  ] },
  { symbol: "SPY", spot: 603.4, legs: [
    { root: "SPY", type: "P", strike: 600, dte: 0, oi: 38_400, usual: 180, big: 6000, price: 1.85, side: "bid", delta: -0.31 },
    // A long-dated call, over a year out: its day volume over 5 times its open interest on the first read.
    { root: "SPY", type: "C", strike: 700, dte: 400, oi: 1100, usual: 0, big: 6500, price: 18.2, side: "ask", delta: 0.42, first: true },
  ] },
  { symbol: "NVDA", spot: 141.2, legs: [
    { root: "NVDA", type: "C", strike: 145, dte: 4, oi: 52_000, usual: 90, big: 3000, price: 2.1, side: "ask", delta: 0.34 },
    // A calendar: the near month written at the bid, the far month held at the ask, 0.4 s apart in one read.
    { root: "NVDA", type: "C", strike: 150, dte: 21, oi: 18_300, usual: 100, big: 1200, price: 4.1, side: "bid", delta: 0.33 },
    { root: "NVDA", type: "C", strike: 150, dte: 45, oi: 9_800, usual: 100, big: 1200, price: 7.3, side: "ask", delta: 0.41, gapMs: 400 },
  ] },
  { symbol: "TSLA", spot: 421.5, legs: [
    { root: "TSLA", type: "P", strike: 400, dte: 21, oi: 12_700, usual: 120, big: 1500, price: 9.8, side: "bid", delta: -0.29 },
  ] },
  { symbol: "META", spot: 612.3, legs: [
    { root: "META", type: "C", strike: 640, dte: 11, oi: 6_100, usual: 100, big: 700, price: 5.0, side: "mid", delta: 0.28 },
  ] },
  { symbol: "AAPL", spot: 246.1, legs: [
    { root: "AAPL", type: "C", strike: 260, dte: 45, oi: 0, usual: 0, big: 1800, price: 3.45, side: "ask", delta: 0.27, first: true },
  ] },
  { symbol: "QQQ", spot: 525.8, legs: [
    { root: "QQQ", type: "P", strike: 500, dte: 150, oi: 2000, usual: 0, big: 12_000, price: 14.2, side: "bid", delta: -0.3, first: true },
  ] },
];

export function sampleBigOrders(symbol: string | null, nowMs = Date.now()): BigOrdersResponse {
  // On a day with no session the sample is the last session's (its reads end at 3:50 PM ET that day), so a same-day
  // order is still 0DTE and every bucket the card shows has rows.
  const cal = etDate(nowMs);
  const today = isTradingDay(cal) ? cal : prevTradingDay(cal);
  const flags: BigOrder[] = [];
  const legs: LegPrint[] = [];
  const posted = new Map<string, OiRecord[]>();
  const readEnd = today === cal ? nowMs - 4 * 60_000 : etWallToEpochMs(today, 15 * 60 + 50);
  for (const t of TICKERS) {
    const mem = newMemory();
    // Six reads a minute apart; the big read last. SPX gets a second big read (×2 today).
    const reads = t.symbol === "SPX" ? 7 : 6;
    for (let k = 0; k < reads; k++) {
      const readMs = readEnd - (reads - 1 - k) * 60_000;
      const rows = t.legs.filter((l) => !l.first || k === reads - 1).map((l) => rowsFor(l, today, readMs, Math.min(k, 5)));
      flags.push(...flagRead({ symbol: t.symbol, day: today, readMs, spot: t.spot, rows, mem, legs, posted }));
    }
  }
  const prev = prevTradingDay(today);
  const last: BigOrder[] = [
    { ...flags.find((o) => o.symbol === "NVDA" && o.strike === 145)!, day: prev, id: "last-1", readMs: Date.parse(`${prev}T15:12:00Z`), oiNext: { day: today, oi: 54_900, change: 2_900 } },
    { ...flags.find((o) => o.symbol === "TSLA")!, day: prev, id: "last-2", readMs: Date.parse(`${prev}T18:40:00Z`), oiNext: { day: today, oi: 12_100, change: -600 } },
  ];
  const sym = symbol ? bare(symbol) : null;
  const rows = flags.filter((o) => !sym || o.symbol === sym).sort(rankOrders);
  const structures = readStructures({ prints: legs.filter((p) => !sym || p.symbol === sym), posted, today }).rows;
  const screen = ["SPY", "NVDA"];
  return {
    state: rows.length ? "ok" : "none", reason: rows.length ? null : `no flag on ${sym} in the sample`, sample: true, asOfMs: nowMs, day: today, symbol: sym,
    rows, last: { day: prev, rows: last.filter((o) => !sym || o.symbol === sym) }, structures,
    coverage: {
      tickers: BIG_UNIVERSE.length, readToday: BIG_UNIVERSE.length, onScreen: screen, rotationEveryMin: rotationEveryMin(BIG_UNIVERSE, screen), achievedPerMin: SCAN_BUDGET_PER_MIN, day: today,
      onScreenEveryMin: 1, lastFullPassMs: today === cal ? nowMs - 3 * 60_000 : readEnd + 60_000, passDone: 0, contracts: 186_400, expiries: 4_120,
      requestsLastMin: 24, budgetPerMin: SCAN_BUDGET_PER_MIN, appRequestsLastMin: 61, rateNow: SCAN_BUDGET_PER_MIN, strikes: STRIKES_TEXT,
    },
  };
}
