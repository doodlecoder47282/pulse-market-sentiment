// Sample rows for the demo edition (BATCAVE_EDITION=demo): made-up five-minute contract steps in the shape of
// contract_vol_5m, so the Net premium, Flow Tide and Contract chart panels run their real sums (shared/netPremium.ts)
// on sample data at any hour. Every reply built from them says sample. Nothing here is a real trade.
// Deterministic: the same symbol and session always give the same rows.

import type { PremiumRow } from "../shared/netPremium";
import { etDate, isRegularSessionOpen, isTradingDay, prevTradingDay, sessionCloseMs, sessionOpenMs } from "./exchangeCalendar";

function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BASE: Record<string, number> = { SPY: 685, QQQ: 610, IWM: 245, AAPL: 278, MSFT: 480, NVDA: 186, GOOGL: 312, META: 640, AMZN: 228, TSLA: 455, $SPX: 6850 };

/** The latest `n` sessions (today first when it has opened), newest first. */
export function sampleDays(nowMs: number, n: number): string[] {
  let d = etDate(nowMs);
  const open = sessionOpenMs(d);
  if (!isTradingDay(d) || (open != null && nowMs < open)) d = prevTradingDay(d);
  const out: string[] = [];
  for (let i = 0; i < n; i++) { out.push(d); d = prevTradingDay(d); }
  return out;
}

const pad = (n: number, w: number) => String(n).padStart(w, "0");
function occOf(symbol: string, expiry: string, side: "C" | "P", strike: number): string {
  const root = symbol.replace(/^\$/, "") === "SPX" ? "SPXW" : symbol.replace(/^\$/, "");
  return `${root}${expiry.slice(2, 4)}${expiry.slice(5, 7)}${expiry.slice(8, 10)}${side}${pad(Math.round(strike * 1000), 8)}`;
}

/** Sample rows for one underlying over the latest `sessions` sessions, steps up to `nowMs` today. */
export function sampleRows(symbol: string, nowMs: number, sessions = 5): PremiumRow[] {
  const base = BASE[symbol] ?? 50 + (hash32(symbol) % 400);
  const step5 = 5 * 60_000;
  const strikeGap = base > 1000 ? 25 : base > 300 ? 5 : base > 100 ? 2.5 : 1;
  const rows: PremiumRow[] = [];
  for (const day of sampleDays(nowMs, sessions)) {
    const open = sessionOpenMs(day), close = sessionCloseMs(day);
    if (open == null || close == null) continue;
    const end = Math.min(close, day === etDate(nowMs) && isRegularSessionOpen(nowMs) ? nowMs : close);
    const r = rng(hash32(`${symbol}|${day}`));
    const atm = Math.round(base / strikeGap) * strikeGap;
    const expiries = [day, addDaysIso(day, 2), addDaysIso(day, 7), addDaysIso(day, 35)];
    const contracts: Array<{ side: "C" | "P"; strike: number; expiry: string; px: number; tilt: number; size: number }> = [];
    for (const [i, expiry] of expiries.entries()) for (const k of [-2, -1, 0, 1, 2]) for (const side of ["C", "P"] as const) {
      const strike = atm + k * strikeGap * (i + 1);
      const moneyness = side === "C" ? (atm - strike) / base : (strike - atm) / base;
      const px = Math.max(0.05, Math.round((base * 0.004 * (i + 1) + Math.max(0, moneyness) * base) * 100) / 100);
      // Calls lean to the ask, puts to the bid: a sample with both signs.
      contracts.push({ side, strike, expiry, px, tilt: (side === "C" ? 0.58 : 0.26) + (r() - 0.5) * 0.2, size: Math.round((i === 0 ? 260 : 90) * (1 - Math.abs(k) * 0.18) * (0.6 + r())) });
    }
    for (const c of contracts) {
      const occ = occOf(symbol, c.expiry, c.side, c.strike);
      let px = c.px, first = true;
      for (let t = open + (Math.floor(r() * 3) * step5); t <= end; t += step5) {
        if (r() < 0.25) continue;
        px = Math.max(0.05, Math.round(px * (1 + (r() - 0.5) * 0.06) * 100) / 100);
        const spread = Math.max(0.01, Math.round(px * 0.04 * 100) / 100);
        const bid = Math.round((px - spread / 2) * 100) / 100, ask = Math.round((px + spread / 2) * 100) / 100;
        const u = r();
        // The last trade: at the ask, at the bid, in the middle, or no quote read (about 4%).
        const noQuote = u > 0.96;
        const last = u < c.tilt ? ask : u < c.tilt + 0.3 ? bid : Math.round(((bid + ask) / 2) * 100) / 100;
        const vol = first ? 0 : Math.max(1, Math.round(c.size * (0.3 + r() * 1.4)));
        rows.push({ day, occ, step: t, symbol, expiry: c.expiry, strike: c.strike, side: c.side, vol, baseline: first ? Math.round(c.size * (1 + r() * 4)) : 0,
          prem: vol * last * 100, last, bid: noQuote ? null : bid, ask: noQuote ? null : ask, oi: Math.round(c.size * 40 * (1 + r())) });
        first = false;
      }
    }
  }
  return rows;
}

function addDaysIso(day: string, n: number): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}
