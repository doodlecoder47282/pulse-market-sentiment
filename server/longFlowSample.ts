// The sample edition's long-dated positions: made-up chains, one a session for the last 52 sessions, run through the real
// rules (shared/longFlow.ts observeLong), so the card shows what the live record would. Every row is sample data and
// says so. No Schwab request.
import { etDate, etWallToEpochMs, isTradingDay, prevTradingDay } from "../shared/exchangeCalendar";
import { longResponse, newLongBook, observeLong, rangeKey, settleLong, type LongBook, type LongFlowResponse, type LongRow, type RangeBook } from "../shared/longFlow";
import { PRICING_RATE } from "../shared/pricingInputs";
import { bsPrice } from "./greeks";
import { longRange } from "./longRange";
import { timeToExpiry } from "./timeToExpiry";

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** The Friday on or before a date, moved back to a trading day. */
function friday(iso: string): string {
  let d = iso;
  while (new Date(`${d}T12:00:00Z`).getUTCDay() !== 5) d = addDays(d, -1);
  while (!isTradingDay(d)) d = addDays(d, -1);
  return d;
}
const occOf = (root: string, e: string, t: string, k: number) => `${root}${e.slice(2, 4)}${e.slice(5, 7)}${e.slice(8, 10)}${t}${String(Math.round(k * 1000)).padStart(8, "0")}`;

interface Made {
  symbol: string; spot: number; drift: number;
  /** Sessions ago it was busy; calendar days to expiry from today. */
  ago: number; dte: number;
  legs: Array<{ type: "C" | "P"; strike: number; price: number; to: number; side: "ask" | "bid"; vol: number; oi: number }>;
  /** Share of the day's volume that opened, and how much of it is left at each later session (1 = all). */
  opened: number; left: (sessionsSince: number) => number;
  /** Sessions since on which the ticker was not read. */
  missing?: readonly number[];
}
const MADE: Made[] = [
  { symbol: "NVDA", spot: 141.2, drift: 0.09, ago: 38, dte: 389, opened: 0.96, left: (n) => (n < 20 ? 1 : 0.94), legs: [{ type: "C", strike: 150, price: 17.5, to: 23.4, side: "ask", vol: 24_000, oi: 8_200 }] },
  { symbol: "SPY", spot: 603.4, drift: 0.03, ago: 30, dte: 403, opened: 0.88, left: (n) => (n < 9 ? 1 : n < 18 ? 0.8 : 0.52), legs: [{ type: "C", strike: 700, price: 11.8, to: 14.1, side: "ask", vol: 32_000, oi: 12_400 }] },
  { symbol: "QQQ", spot: 525.8, drift: 0.02, ago: 24, dte: 172, opened: 0.92, left: () => 1, legs: [
    { type: "P", strike: 450, price: 9.4, to: 6.9, side: "bid", vol: 12_000, oi: 21_300 }, { type: "P", strike: 500, price: 20.6, to: 15.2, side: "ask", vol: 12_000, oi: 17_800 }] },
  { symbol: "AMZN", spot: 228.9, drift: -0.02, ago: 17, dte: 634, opened: 0.9, left: () => 0.97, missing: [5, 6], legs: [{ type: "C", strike: 250, price: 31.2, to: 27.6, side: "ask", vol: 4_100, oi: 2_050 }] },
  { symbol: "TSLA", spot: 421.5, drift: 0.05, ago: 34, dte: 263, opened: 0.85, left: (n) => (n < 12 ? 1 : n < 24 ? 0.55 : 0.08), legs: [{ type: "C", strike: 500, price: 38.5, to: 52.3, side: "ask", vol: 5_200, oi: 3_900 }] },
  { symbol: "META", spot: 612.3, drift: 0, ago: 0, dte: 200, opened: 0, left: () => 0, legs: [{ type: "C", strike: 700, price: 33.8, to: 33.8, side: "ask", vol: 3_400, oi: 1_150 }] },
  { symbol: "AAPL", spot: 246.1, drift: 0.01, ago: 9, dte: 80, opened: 0.05, left: () => 1, legs: [{ type: "P", strike: 230, price: 5.9, to: 5.2, side: "bid", vol: 6_800, oi: 15_700 }] },
  { symbol: "MSFT", spot: 478.2, drift: 0.04, ago: 50, dte: -4, opened: 0.9, left: (n) => (n < 25 ? 1 : 0.7), legs: [{ type: "C", strike: 480, price: 14.6, to: 9.8, side: "ask", vol: 6_000, oi: 4_400 }] },
];

function build(today: string): LongBook {
  const days = [today];
  while (days.length < 52) days.unshift(prevTradingDay(days[0]));
  const book = newLongBook();
  for (const [i, day] of days.entries()) {
    const ago = days.length - 1 - i;
    // The busy day's read is mid-session; every other reading is the day's last.
    for (const [k, m] of MADE.entries()) {
      const since = m.ago - ago;
      if (since < 0 || m.missing?.includes(since)) continue;
      const readMs = etWallToEpochMs(day, since === 0 ? 11 * 60 + 5 + k * 23 : 15 * 60 + 50);
      const t = m.ago > 0 ? since / m.ago : 0, wave = Math.sin(since * 0.9 + k) * 0.03;
      const expiry = friday(addDays(today, m.dte));
      if (expiry < day) continue;
      const rows: LongRow[] = m.legs.map((l, j) => {
        const p = Math.round((l.price + (l.to - l.price) * t) * (1 + (since ? wave : 0)) * 100) / 100, half = Math.max(0.05, Math.round(p * 2) / 100);
        const bid = l.side === "bid" ? p : p - 2 * half, ask = l.side === "ask" ? p : p + 2 * half;
        return { occ: occOf(m.symbol, expiry, l.type, l.strike), type: l.type, strike: l.strike, expiry, volume: since === 0 ? l.vol : 40 + ((since * 37 + k * 11) % 60),
          oi: since === 0 ? l.oi : Math.round(l.oi + l.vol * m.opened * m.left(since)), bid: Math.round(bid * 100) / 100, ask: Math.round(ask * 100) / 100, last: p, tradeMs: readMs - 1500 + j * 300 };
      });
      observeLong(book, { symbol: m.symbol, day, readMs, spot: Math.round(m.spot * (1 - m.drift * (1 - t)) * 100) / 100, oiPosted: true, rows });
    }
    settleLong(book, day, etWallToEpochMs(day, 16 * 60 + 30));
  }
  return book;
}

/** Made-up yearly volatilities, and the priced ranges the real function reads from made-up quotes at them. */
const VOL: Record<string, number> = { NVDA: 0.42, SPY: 0.17, QQQ: 0.21, AMZN: 0.31, TSLA: 0.55, META: 0.34, AAPL: 0.26, MSFT: 0.25 };
function sampleRanges(today: string): RangeBook {
  const out = new Map<string, { range: any; why: string | null }>(), readMs = etWallToEpochMs(today, 15 * 60 + 50);
  for (const m of MADE) {
    const expiry = friday(addDays(today, m.dte)), T = timeToExpiry(expiry, { nowMs: readMs }).years, k = Math.round(m.spot / 5) * 5;
    if (!(T > 0)) continue;
    const quotes = [0, 1, 2, 3, 4, 5].flatMap((n) => (["C", "P"] as const).map((side) => { const strike = k + n * 5, p = bsPrice(m.spot, strike, VOL[m.symbol] ?? 0.3, T, PRICING_RATE, 0, side); return { side, strike, expiry, bid: p * 0.99, ask: p * 1.01 }; }));
    const t = longRange(expiry, quotes, m.spot, readMs, readMs);
    out.set(rangeKey(m.symbol, expiry), t.ok ? { range: t.range, why: null } : { range: null, why: t.why });
  }
  return out;
}

let kept: { today: string; book: LongBook; ranges: RangeBook } | null = null;
export function sampleLongFlow(symbol: string | null, nowMs = Date.now()): LongFlowResponse {
  const cal = etDate(nowMs), today = isTradingDay(cal) ? cal : prevTradingDay(cal);
  if (!kept || kept.today !== today) kept = { today, book: build(today), ranges: sampleRanges(today) };
  return longResponse(kept.book, { symbol, day: today, nowMs, sample: true, ranges: kept.ranges });
}
