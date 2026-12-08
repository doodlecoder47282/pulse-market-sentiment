// server/engineHistory.ts
//
// Daily bars for the price physics engine: SPX (index $SPX) with its open, high, low and close, and SPY's
// daily volume for the terrain test (the index has no volume of its own). Schwab only (owner's standing
// rule for equities and index data); no other source is asked. Stored in the existing SQLite database
// (server/storage.ts) so a restart does not ask Schwab for twenty years again.
//
// How much history: Schwab's daily price history is asked for 20 years, then 15, then 10, and the longest
// answer is kept; the span actually stored is reported with every answer (EngineView.dataSpan). After the
// first fill, one year is asked once per settled session to add the newest bar. A bar whose high and low do
// not contain its open and close is dropped, never repaired. Off in the demo edition (simulated bars).

import { sqlite } from "./storage";
import { editionFromEnv } from "../shared/edition";
import { cleanBars } from "../shared/engineBars";
import { settledThrough } from "./breadthMath";
import { settledEndDateMs } from "./dailyBarsSettled";
import type { EngineBar } from "../shared/engineTypes";

export const ENGINE_SYMBOL = "$SPX";
export const ENGINE_VOLUME_SYMBOL = "SPY";
/** Years asked for, longest first (Schwab's documented choices for a yearly period). */
export const HISTORY_YEARS = [20, 15, 10] as const;
/** Fewer stored bars than this: ask for the full history again. */
const FULL_FILL_MIN_BARS = 2000;
/** A full re-ask at most this often, in case Schwab gave less the first time. */
const FULL_REFILL_MS = 7 * 86400_000;
const RETRY_MS = 20 * 60_000;

let ready = false;
try {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS engine_daily_bars (
      symbol TEXT NOT NULL,
      date TEXT NOT NULL,           -- New York date of the session
      o REAL NOT NULL, h REAL NOT NULL, l REAL NOT NULL, c REAL NOT NULL,
      v REAL,                       -- volume as Schwab gives it (none for the index)
      PRIMARY KEY (symbol, date)
    );
    CREATE TABLE IF NOT EXISTS engine_history_mark (
      symbol TEXT PRIMARY KEY,
      through TEXT,                 -- newest settled session a fetch returned
      checked_ms INTEGER,
      full_ms INTEGER,              -- last full-history request
      years INTEGER,                -- years that request was answered for
      note TEXT
    );
  `);
  ready = true;
} catch (e) {
  console.warn("[engine] history store init failed:", (e as Error).message);
}

interface Mark { through: string | null; checked_ms: number | null; full_ms: number | null; years: number | null; note: string | null }
const markOf = (symbol: string): Mark | null => (sqlite.prepare("SELECT through, checked_ms, full_ms, years, note FROM engine_history_mark WHERE symbol = ?").get(symbol) as Mark | undefined) ?? null;

function store(symbol: string, bars: EngineBar[]): void {
  const ins = sqlite.prepare("INSERT OR REPLACE INTO engine_daily_bars (symbol, date, o, h, l, c, v) VALUES (?,?,?,?,?,?,?)");
  sqlite.transaction(() => { for (const b of bars) ins.run(symbol, b.date, b.open, b.high, b.low, b.close, b.volume ?? null); })();
}

export function storedBars(symbol: string): EngineBar[] {
  if (!ready) return [];
  return (sqlite.prepare("SELECT date, o, h, l, c, v FROM engine_daily_bars WHERE symbol = ? ORDER BY date ASC").all(symbol) as Array<{ date: string; o: number; h: number; l: number; c: number; v: number | null }>)
    .map((r) => ({ date: r.date, open: r.o, high: r.h, low: r.l, close: r.c, volume: r.v }));
}

/** SPX bars with SPY's volume on the same date (null where SPY has no bar). */
export function engineBars(): EngineBar[] {
  const vol = new Map(storedBars(ENGINE_VOLUME_SYMBOL).map((b) => [b.date, b.volume ?? null]));
  return storedBars(ENGINE_SYMBOL).map((b) => ({ ...b, volume: vol.get(b.date) ?? null }));
}

export interface RefreshOutcome { symbol: string; asked: boolean; stored: number; through: string | null; years: number | null; note: string | null }

/** Bring one symbol's stored bars to the last settled session. Never throws. */
export async function refreshEngineHistory(symbol: string, nowMs: number = Date.now()): Promise<RefreshOutcome> {
  const out = (asked: boolean, note: string | null): RefreshOutcome => {
    const m = ready ? markOf(symbol) : null;
    const stored = ready ? (sqlite.prepare("SELECT COUNT(*) AS n FROM engine_daily_bars WHERE symbol = ?").get(symbol) as { n: number }).n : 0;
    return { symbol, asked, stored, through: m?.through ?? null, years: m?.years ?? null, note: note ?? m?.note ?? null };
  };
  if (!ready) return out(false, "the bar store could not be opened");
  if (editionFromEnv() === "demo") return out(false, "off in the demo edition: its bars are simulated");
  const expected = settledThrough(nowMs);
  const m = markOf(symbol);
  const count = (sqlite.prepare("SELECT COUNT(*) AS n FROM engine_daily_bars WHERE symbol = ?").get(symbol) as { n: number }).n;
  const needFull = count < FULL_FILL_MIN_BARS || !m?.full_ms || nowMs - m.full_ms > FULL_REFILL_MS;
  if (!needFull && m?.through && m.through >= expected) return out(false, null);
  if (m?.checked_ms && nowMs - m.checked_ms < RETRY_MS && !(needFull && !m.full_ms)) return out(false, null);
  try {
    const { getPriceHistory } = await import("./schwab");
    const endDateMs = settledEndDateMs(nowMs);
    let best: { years: number; bars: EngineBar[] } | null = null;
    const tries: number[] = needFull ? [...HISTORY_YEARS] : [1];
    const notes: string[] = [];
    for (const years of tries) {
      const resp = await getPriceHistory(symbol, "year", years, "daily", 1, false, { endDateMs });
      const bars = cleanBars(resp.candles ?? [], expected);
      if (!bars.length) { notes.push(`${years} years: ${resp.reason ?? resp.dataState ?? "no bars"}`); continue; }
      if (!best || bars.length > best.bars.length) best = { years, bars };
      // A longer answer is not coming from a shorter request: stop at the first that reaches back far.
      if (needFull && bars.length >= years * 240) break;
    }
    const checked = nowMs;
    if (!best) {
      sqlite.prepare("INSERT INTO engine_history_mark (symbol, through, checked_ms, full_ms, years, note) VALUES (?,?,?,?,?,?) ON CONFLICT(symbol) DO UPDATE SET checked_ms = excluded.checked_ms, note = excluded.note")
        .run(symbol, m?.through ?? null, checked, m?.full_ms ?? null, m?.years ?? null, `Schwab gave no daily bars (${notes.join("; ")})`);
      return out(true, `Schwab gave no daily bars (${notes.join("; ")})`);
    }
    store(symbol, best.bars);
    const through = best.bars[best.bars.length - 1].date;
    const span = `${best.bars[0].date} to ${through}, ${best.bars.length} bars`;
    sqlite.prepare("INSERT INTO engine_history_mark (symbol, through, checked_ms, full_ms, years, note) VALUES (?,?,?,?,?,?) ON CONFLICT(symbol) DO UPDATE SET through = excluded.through, checked_ms = excluded.checked_ms, full_ms = COALESCE(excluded.full_ms, engine_history_mark.full_ms), years = COALESCE(excluded.years, engine_history_mark.years), note = excluded.note")
      .run(symbol, through, checked, needFull ? checked : null, needFull ? best.years : null, needFull ? `asked ${best.years} years, got ${span}` : `topped up: ${span}`);
    if (needFull) console.log(`[engine] ${symbol} daily history: asked ${best.years} years, got ${span}`);
    return out(true, null);
  } catch (e: any) {
    sqlite.prepare("INSERT INTO engine_history_mark (symbol, checked_ms, note) VALUES (?,?,?) ON CONFLICT(symbol) DO UPDATE SET checked_ms = excluded.checked_ms, note = excluded.note")
      .run(symbol, nowMs, `fetch failed: ${String(e?.message ?? e).slice(0, 120)}`);
    return out(true, `fetch failed: ${String(e?.message ?? e).slice(0, 120)}`);
  }
}

export function historyNote(symbol: string): string | null {
  return ready ? markOf(symbol)?.note ?? null : null;
}
