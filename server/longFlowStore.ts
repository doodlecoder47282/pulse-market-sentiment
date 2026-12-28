// server/longFlowStore.ts
// The long-dated positions' two tables (server/longFlow.ts), against any SQLite handle so the tests run them in memory.
import { MEMORY_DAYS, newLongBook, rangeKey, type LongBook, type LongDay, type LongItem, type LongRange } from "../shared/longFlow";

export interface LongDb { exec(q: string): unknown; prepare(q: string): { run(...a: any[]): any; all(...a: any[]): any[]; get(...a: any[]): any }; transaction?: (fn: () => void) => () => void }

/** Finished positions are kept this long after they end (the record a later grading needs). */
export const KEEP_DONE_DAYS = 400;

export function initLongFlow(db: LongDb): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS long_flow (
      id TEXT PRIMARY KEY,        -- day it was seen | its legs
      symbol TEXT NOT NULL,
      seen_day TEXT NOT NULL,
      last_day TEXT NOT NULL,     -- the last session its ticker was read
      done TEXT,                  -- closed, not_opened, expired, dropped; null while followed
      premium REAL NOT NULL,
      body TEXT NOT NULL          -- the position as JSON, without its day rows
    );
    CREATE INDEX IF NOT EXISTS idx_long_flow_done ON long_flow(done, last_day);
    CREATE TABLE IF NOT EXISTS long_flow_days (
      id TEXT NOT NULL, leg INTEGER NOT NULL, day TEXT NOT NULL,
      oi REAL, mid REAL, spot REAL, vol REAL, read_ms INTEGER NOT NULL,
      PRIMARY KEY (id, leg, day)
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS long_flow_ranges (
      symbol TEXT NOT NULL, expiry TEXT NOT NULL,
      lo REAL, hi REAL, vol REAL, spot REAL,
      why TEXT,                   -- why the range was not read; null when it was
      read_ms INTEGER NOT NULL,
      PRIMARY KEY (symbol, expiry)
    ) WITHOUT ROWID;
  `);
}
const inTx = (db: LongDb, fn: () => void) => { db.exec("BEGIN"); try { fn(); db.exec("COMMIT"); } catch (e) { db.exec("ROLLBACK"); throw e; } };

/** Write positions with their latest `days` day rows per leg (all of them for a new one). */
export function saveLong(db: LongDb, items: readonly LongItem[], days = 2): void {
  if (!items.length) return;
  const a = db.prepare(`INSERT INTO long_flow (id, symbol, seen_day, last_day, done, premium, body) VALUES (?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET last_day = excluded.last_day, done = excluded.done, premium = excluded.premium, body = excluded.body`);
  const b = db.prepare(`INSERT INTO long_flow_days (id, leg, day, oi, mid, spot, vol, read_ms) VALUES (?,?,?,?,?,?,?,?)
    ON CONFLICT(id, leg, day) DO UPDATE SET oi = excluded.oi, mid = excluded.mid, spot = excluded.spot, vol = excluded.vol, read_ms = excluded.read_ms`);
  inTx(db, () => {
    for (const it of items) {
      a.run(it.id, it.symbol, it.seenDay, it.lastReadDay, it.done, it.premium, JSON.stringify({ ...it, legs: it.legs.map((l) => ({ ...l, days: [] })) }));
      it.legs.forEach((l, i) => { for (const d of l.days.slice(-days)) b.run(it.id, i, d.day, d.oi, d.mid, d.spot, d.volume, d.readMs); });
    }
  });
}

/** Finished positions past the keep time leave with their day rows. Run at load and once a day. */
export function pruneLong(db: LongDb, today: string): void {
  const cutoff = new Date(Date.parse(`${today}T12:00:00Z`) - KEEP_DONE_DAYS * 86_400_000).toISOString().slice(0, 10);
  inTx(db, () => {
    db.prepare(`DELETE FROM long_flow_days WHERE id IN (SELECT id FROM long_flow WHERE done IS NOT NULL AND last_day < ?)`).run(cutoff);
    db.prepare(`DELETE FROM long_flow WHERE done IS NOT NULL AND last_day < ?`).run(cutoff);
  });
}

/** The followed positions and those finished in the last 45 days, with their day rows. */
export function loadLong(db: LongDb, today: string): LongBook {
  const book = newLongBook();
  pruneLong(db, today);
  const back = (n: number) => new Date(Date.parse(`${today}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
  book.dropped = Number(db.prepare(`SELECT COUNT(*) AS n FROM long_flow WHERE done = 'dropped'`).get()?.n ?? 0);
  const rows = db.prepare(`SELECT id, done, body FROM long_flow WHERE done IS NULL OR (done NOT IN ('dropped', 'merged') AND last_day >= ?)`).all(back(MEMORY_DAYS)) as Array<{ id: string; done: LongItem["done"]; body: string }>;
  const q = db.prepare(`SELECT leg, day, oi, mid, spot, vol AS volume, read_ms AS readMs FROM long_flow_days WHERE id = ? ORDER BY day`);
  for (const r of rows) {
    try {
      const it = JSON.parse(r.body) as LongItem;
      it.done = r.done ?? null;
      for (const d of q.all(r.id) as Array<LongDay & { leg: number }>) { const { leg, ...day } = d; it.legs[leg]?.days.push({ ...day }); }
      if (it.legs.every((l) => l.days.length && l.events.length)) book.items.set(it.id, it);
    } catch (e) { console.warn("[longFlow] a kept position could not be read:", (e as Error).message); }
  }
  return book;
}

export type KeptRange = { range: LongRange | null; why: string | null };
/** The latest priced range of a ticker's expiry. A failed read never replaces a range that was read: that one ages out. */
export function saveRange(db: LongDb, symbol: string, expiry: string, k: KeptRange, readMs: number): void {
  const r = k.range;
  db.prepare(`INSERT INTO long_flow_ranges (symbol, expiry, lo, hi, vol, spot, why, read_ms) VALUES (?,?,?,?,?,?,?,?)
    ON CONFLICT(symbol, expiry) DO UPDATE SET lo = excluded.lo, hi = excluded.hi, vol = excluded.vol, spot = excluded.spot, why = excluded.why, read_ms = excluded.read_ms`)
    .run(symbol, expiry, r?.lo ?? null, r?.hi ?? null, r?.vol ?? null, r?.spot ?? null, r ? null : k.why, readMs);
}
export function loadRanges(db: LongDb, today: string): Map<string, KeptRange> {
  db.prepare(`DELETE FROM long_flow_ranges WHERE expiry < ?`).run(today);
  return new Map((db.prepare(`SELECT * FROM long_flow_ranges`).all() as any[]).map((r) => [rangeKey(r.symbol, r.expiry), {
    range: r.lo != null && r.hi != null ? { expiry: r.expiry, lo: r.lo, hi: r.hi, vol: r.vol, spot: r.spot, readMs: r.read_ms } : null, why: r.why ?? null,
  }]));
}
