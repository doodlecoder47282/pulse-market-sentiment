// Regular-session five-minute bars for shared/volumeAreas.ts, built from Schwab candles. Pure.
import { etDate, sessionCloseMs, sessionOpenMs } from "./exchangeCalendar";
import { barSlot, BAR_MINUTES, type VolBar } from "./volumeAreas";

export type Candle = { datetime: number; open: number; high: number; low: number; close: number; volume: number };

/**
 * Regular-session five-minute bars from Schwab candles of `minutes` length (1 or 5). One-minute candles are
 * grouped into their five-minute bar and kept inside it as `parts`.
 */
export function fiveMinuteBars(candles: readonly Candle[], minutes: number): VolBar[] {
  const edges = new Map<string, { open: number | null; close: number | null }>();
  const out = new Map<string, VolBar>();
  const FIVE = BAR_MINUTES * 60_000;
  for (const c of [...candles].sort((a, b) => a.datetime - b.datetime)) {
    if (!Number.isFinite(c.datetime) || !Number.isFinite(c.high) || !Number.isFinite(c.low) || !Number.isFinite(c.close) || !Number.isFinite(c.volume)) continue;
    const day = etDate(c.datetime);
    let e = edges.get(day);
    if (!e) { e = { open: sessionOpenMs(day), close: sessionCloseMs(day) }; edges.set(day, e); }
    if (e.open == null || e.close == null || c.datetime < e.open || c.datetime >= e.close) continue;
    const t = e.open + Math.floor((c.datetime - e.open) / FIVE) * FIVE, key = `${day}|${t}`;
    const b = out.get(key);
    if (!b) {
      out.set(key, { t, high: c.high, low: c.low, close: c.close, volume: c.volume, day, slot: barSlot(t, e.open, e.close), ...(minutes < BAR_MINUTES ? { parts: [{ high: c.high, low: c.low, close: c.close, volume: c.volume }] } : {}) });
    } else {
      b.high = Math.max(b.high, c.high); b.low = Math.min(b.low, c.low); b.close = c.close; b.volume += c.volume;
      b.parts?.push({ high: c.high, low: c.low, close: c.close, volume: c.volume });
    }
  }
  return [...out.values()].sort((a, b) => a.t - b.t);
}
