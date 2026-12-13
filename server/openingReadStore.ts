// server/openingReadStore.ts
//
// The opening record: every 0DTE opening re-read (shared/openingRead.ts) with its time, levels, flags and inputs,
// one row per (day, symbol, kind, mark). The database is passed in, so the shape is tested on an in-memory
// database; the service (server/openingRead.ts) passes the app's own. The demo edition keeps its reads in memory
// (memoryOpeningStore) and writes nothing to disk.

import type { OpeningRead } from "../shared/openingRead";

/** The columns kept for each read. */
export const OPENING_READ_COLUMNS = ["date_et", "symbol", "kind", "mark_min", "read_at", "state", "reason", "stale", "levels_json", "flags_json", "inputs_json", "rules_version"] as const;

export const OPENING_READ_DDL = `
  CREATE TABLE IF NOT EXISTS odte_opening_reads (
    date_et TEXT NOT NULL,        -- New York session date
    symbol TEXT NOT NULL,         -- "$SPX"
    kind TEXT NOT NULL,           -- premarket | mark | watch
    mark_min INTEGER NOT NULL,    -- Eastern minutes after midnight: the mark (575..600) or the 5-minute slot
    read_at INTEGER NOT NULL,     -- epoch ms the read was taken
    state TEXT NOT NULL,          -- ok | chain_not_read
    reason TEXT,                  -- why the chain was not read
    stale INTEGER NOT NULL,       -- 1 when the chain was stale at the read
    levels_json TEXT,             -- ceiling, floor, turning point, magnet, price, expiry, chain time, strike step
    flags_json TEXT NOT NULL,     -- [{ id, text }], each id a rule in shared/openingReadRules.ts
    inputs_json TEXT NOT NULL,    -- supply and demand at strikes, VIX and 10-year as read, threshold
    rules_version TEXT NOT NULL,
    PRIMARY KEY (date_et, symbol, kind, mark_min)
  );
`;

/** A read as one row (the persistence shape). */
export function rowOfRead(r: OpeningRead): Record<(typeof OPENING_READ_COLUMNS)[number], string | number | null> {
  return {
    date_et: r.dateEt, symbol: r.symbol, kind: r.kind, mark_min: r.markMin, read_at: r.readAtMs, state: r.state,
    // For a read taken, the reason column holds why it was stale (if it was); for a chain not read, why not.
    reason: r.state === "ok" ? r.staleWhy : r.reason, stale: r.stale ? 1 : 0, levels_json: r.levels ? JSON.stringify(r.levels) : null,
    flags_json: JSON.stringify(r.flags), inputs_json: JSON.stringify(r.inputs), rules_version: r.inputs.rulesVersion,
  };
}

const parse = <T>(s: unknown, d: T): T => { if (typeof s !== "string" || !s) return d; try { return JSON.parse(s) as T; } catch { return d; } };

/** A row back to a read. */
export function readOfRow(row: any): OpeningRead {
  const inputs = parse<OpeningRead["inputs"] | null>(row.inputs_json, null);
  return {
    dateEt: row.date_et, symbol: row.symbol, kind: row.kind, markMin: Number(row.mark_min), readAtMs: Number(row.read_at),
    state: row.state === "ok" ? "ok" : "chain_not_read", reason: row.state === "ok" ? null : row.reason ?? null, stale: Number(row.stale) === 1,
    staleWhy: row.state === "ok" && Number(row.stale) === 1 ? row.reason ?? null : null, levels: parse(row.levels_json, null), flags: parse(row.flags_json, []),
    inputs: inputs ?? { flow: { state: "not_read", reason: "inputs not stored", atCeiling: null, atFloor: null, top: null, bandPrem: 0, strikes: 0 }, regime: { vix: { state: "not_read", value: null, prevClose: null, change: null, readAtMs: null, reason: "not stored", note: null }, tenYear: { state: "not_read", value: null, prevClose: null, change: null, readAtMs: null, reason: "not stored", note: null } }, rulesVersion: row.rules_version },
  };
}

export interface OpeningStore {
  keptIn: "database" | "memory";
  /** A read is kept for this slot; with `okOnly`, only a good read counts (a failed attempt does not). */
  has(dateEt: string, symbol: string, kind: OpeningRead["kind"], markMin: number, okOnly?: boolean): boolean;
  /**
   * Keep a read. A good read of a slot stands: a later one for the same slot is ignored. A failed read (chain not
   * read) is replaced by the next attempt for its slot, so one failure inside a mark's grace does not lose the mark.
   */
  put(r: OpeningRead): void;
  day(dateEt: string, symbol: string): OpeningRead[];
  /** The days with a locked (10:00) or fallback mark read, newest first. */
  lockedDays(symbol: string, limit?: number): Array<{ dateEt: string; reads: OpeningRead[] }>;
}

interface DbLike { exec(sql: string): unknown; prepare(sql: string): { run(...a: any[]): unknown; get(...a: any[]): any; all(...a: any[]): any[] } }

export function sqliteOpeningStore(db: DbLike): OpeningStore {
  db.exec(OPENING_READ_DDL);
  const ins = db.prepare(`INSERT INTO odte_opening_reads (${OPENING_READ_COLUMNS.join(", ")}) VALUES (${OPENING_READ_COLUMNS.map((c) => "@" + c).join(", ")})
    ON CONFLICT(date_et, symbol, kind, mark_min) DO UPDATE SET ${OPENING_READ_COLUMNS.filter((c) => !["date_et", "symbol", "kind", "mark_min"].includes(c)).map((c) => `${c} = excluded.${c}`).join(", ")}
    WHERE odte_opening_reads.state != 'ok'`);
  return {
    keptIn: "database",
    has: (d, s, k, m, okOnly = false) => !!db.prepare(`SELECT 1 FROM odte_opening_reads WHERE date_et = ? AND symbol = ? AND kind = ? AND mark_min = ?${okOnly ? " AND state = 'ok'" : ""}`).get(d, s, k, m),
    put: (r) => { ins.run(rowOfRead(r)); },
    day: (d, s) => (db.prepare("SELECT * FROM odte_opening_reads WHERE date_et = ? AND symbol = ? ORDER BY read_at ASC").all(d, s) as any[]).map(readOfRow),
    lockedDays: (s, limit = 250) => {
      const days = db.prepare("SELECT DISTINCT date_et FROM odte_opening_reads WHERE symbol = ? AND kind = 'mark' AND state = 'ok' ORDER BY date_et DESC LIMIT ?").all(s, limit) as Array<{ date_et: string }>;
      return days.map((x) => ({ dateEt: x.date_et, reads: (db.prepare("SELECT * FROM odte_opening_reads WHERE date_et = ? AND symbol = ? AND kind = 'mark' ORDER BY mark_min ASC").all(x.date_et, s) as any[]).map(readOfRow) }));
    },
  };
}

/** The demo edition's store: the same rows in memory, nothing on disk, gone on restart. */
export function memoryOpeningStore(): OpeningStore {
  const rows = new Map<string, OpeningRead>();
  const key = (d: string, s: string, k: string, m: number) => `${d}|${s}|${k}|${m}`;
  return {
    keptIn: "memory",
    has: (d, s, k, m, okOnly = false) => { const r = rows.get(key(d, s, k, m)); return !!r && (!okOnly || r.state === "ok"); },
    put: (r) => { const k = key(r.dateEt, r.symbol, r.kind, r.markMin); const old = rows.get(k); if (!old || old.state !== "ok") rows.set(k, readOfRow(rowOfRead(r))); },
    day: (d, s) => [...rows.values()].filter((r) => r.dateEt === d && r.symbol === s).sort((a, b) => a.readAtMs - b.readAtMs),
    lockedDays: () => [],
  };
}
