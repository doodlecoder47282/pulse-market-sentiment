// server/engineHistory.ts
//
// Daily bars for the price physics engine: SPX (index $SPX) with its open, high, low and close, and SPY's
// daily volume for the terrain test (the index has no volume of its own). Schwab only (owner's standing
// rule for equities and index data); no other source is asked. Stored in the existing SQLite database
// (server/storage.ts) so a restart does not ask Schwab for twenty years again.
//
// How much history: Schwab's daily price history is asked for 20 years (15, then 10, only if a longer ask
// returns nothing); the span actually stored is reported with every answer (EngineView.dataSpan). The full
// ask is repeated once a week, Saturday 10:00 AM Eastern; otherwise one year is asked when a new session has
// settled. Every ask waits 20 minutes after the last, doubling after failures, and nothing is asked from
// 9:15 to 10:00 AM Eastern on a trading day (shared/engineSchedule.ts). A bar whose high and low do not
// contain its open and close is dropped, never repaired. Off in the demo edition (simulated bars).

import { sqlite } from "./storage";
import { editionFromEnv } from "../shared/edition";
import { cleanBars } from "../shared/engineBars";
import { historyPlan } from "../shared/engineSchedule";
import { settledThrough } from "./breadthMath";
import { settledEndDateMs } from "./dailyBarsSettled";
import { ensureMarkColumns } from "./engineMarkColumns";
import type { EngineBar } from "../shared/engineTypes";

export const ENGINE_SYMBOL = "$SPX";
export const ENGINE_VOLUME_SYMBOL = "SPY";
/**
 * Years asked for, longest first (Schwab's documented choices for a yearly period). The first answer with
 * bars is kept: a shorter request cannot return more. A shorter one is asked only when a longer one returned
 * nothing (for example a period Schwab refuses).
 */
export const HISTORY_YEARS = [20, 15, 10] as const;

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
      fails INTEGER NOT NULL DEFAULT 0, -- asks in a row without bars (the wait doubles with each)
      note TEXT
    );
  `);
  // A table made by an earlier build can lack a column markOf reads: add only what is missing.
  const added = ensureMarkColumns(sqlite);
  if (added.length) console.log(`[engine] history mark: added ${added.join(", ")}`);
  ready = true;
} catch (e) {
  console.warn("[engine] history store init failed:", (e as Error).message);
}

interface Mark { through: string | null; checked_ms: number | null; full_ms: number | null; years: number | null; fails: number; note: string | null }
const markOf = (symbol: string): Mark | null => (sqlite.prepare("SELECT through, checked_ms, full_ms, years, fails, note FROM engine_history_mark WHERE symbol = ?").get(symbol) as Mark | undefined) ?? null;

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
  // When to ask is decided in shared/engineSchedule.ts (quiet window, growing wait, weekly full re-ask).
  const plan = historyPlan(m ? { through: m.through, checkedMs: m.checked_ms, fails: m.fails ?? 0, fullMs: m.full_ms } : null, nowMs, expected);
  if (plan.action === "none") return out(false, null);
  const needFull = plan.action === "full";
  const fail = (note: string): RefreshOutcome => {
    sqlite.prepare("INSERT INTO engine_history_mark (symbol, through, checked_ms, full_ms, years, fails, note) VALUES (?,?,?,?,?,1,?) ON CONFLICT(symbol) DO UPDATE SET checked_ms = excluded.checked_ms, fails = engine_history_mark.fails + 1, note = excluded.note")
      .run(symbol, m?.through ?? null, nowMs, m?.full_ms ?? null, m?.years ?? null, note);
    return out(true, note);
  };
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
      best = { years, bars };
      break;
    }
    if (!best) return fail(`Schwab gave no daily bars (${notes.join("; ")})`);
    store(symbol, best.bars);
    const through = best.bars[best.bars.length - 1].date;
    const span = `${best.bars[0].date} to ${through}, ${best.bars.length} bars`;
    // A short full answer still counts as a completed full ask: the next one is the weekly re-ask.
    sqlite.prepare("INSERT INTO engine_history_mark (symbol, through, checked_ms, full_ms, years, fails, note) VALUES (?,?,?,?,?,0,?) ON CONFLICT(symbol) DO UPDATE SET through = excluded.through, checked_ms = excluded.checked_ms, full_ms = COALESCE(excluded.full_ms, engine_history_mark.full_ms), years = COALESCE(excluded.years, engine_history_mark.years), fails = 0, note = excluded.note")
      .run(symbol, through, nowMs, needFull ? nowMs : null, needFull ? best.years : null, needFull ? `asked ${best.years} years, got ${span}` : `topped up: ${span}`);
    if (needFull) console.log(`[engine] ${symbol} daily history (${plan.why}): asked ${best.years} years, got ${span}`);
    return out(true, null);
  } catch (e: any) {
    return fail(`fetch failed: ${String(e?.message ?? e).slice(0, 120)}`);
  }
}

export function historyNote(symbol: string): string | null {
  return ready ? markOf(symbol)?.note ?? null : null;
}
