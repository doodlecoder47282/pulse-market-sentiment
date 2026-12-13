// The saved watchlist's table, with a version per save so two devices never overwrite each other silently: a save
// names the version it was based on, and one based on an older version is refused (the caller answers 409 with the
// list as saved). Takes any SQLite handle (better-sqlite3 on the server, node:sqlite in the tests). Every value is a
// bound parameter.

import { checkWatchlist, DEFAULT_WATCHLIST, type WatchEntry } from "../shared/watchlist";

export interface SqlDbRw { exec(sql: string): unknown; prepare(sql: string): { get(...p: unknown[]): unknown; run(...p: unknown[]): unknown } }
export interface SavedList { symbols: WatchEntry[]; saved: boolean; version: number; updatedAtMs: number | null }

export function createWatchlistTable(db: SqlDbRw) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS watchlist_saved (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      list_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      version INTEGER NOT NULL DEFAULT 0
    );
  `);
  try { db.exec(`ALTER TABLE watchlist_saved ADD COLUMN version INTEGER NOT NULL DEFAULT 0`); } catch { /* already there */ }
  const sel = db.prepare(`SELECT list_json, updated_at, version FROM watchlist_saved WHERE id = 1`);
  const ins = db.prepare(`INSERT INTO watchlist_saved (id, list_json, updated_at, version) VALUES (1, ?, ?, 1) ON CONFLICT(id) DO NOTHING`);
  const upd = db.prepare(`UPDATE watchlist_saved SET list_json = ?, updated_at = ?, version = version + 1 WHERE id = 1 AND version = ?`);

  function load(): SavedList {
    const row = sel.get() as { list_json: string; updated_at: number; version: number } | undefined;
    if (row) {
      let parsed: unknown = null;
      try { parsed = { symbols: JSON.parse(row.list_json) }; } catch { parsed = null; }
      const c = checkWatchlist(parsed);
      if (c.ok) return { symbols: c.list, saved: true, version: Number(row.version), updatedAtMs: Number(row.updated_at) };
    }
    return { symbols: [...DEFAULT_WATCHLIST], saved: false, version: row ? Number(row.version) : 0, updatedAtMs: null };
  }

  /** Save `list` if the saved version is still `baseVersion`; otherwise nothing is written and `stale` is true. */
  function save(list: WatchEntry[], baseVersion: number, nowMs = Date.now()): { stale: boolean; current: SavedList } {
    const json = JSON.stringify(list);
    const changed = baseVersion === 0
      ? Number((ins.run(json, nowMs) as { changes: number | bigint }).changes) || Number((upd.run(json, nowMs, 0) as { changes: number | bigint }).changes)
      : Number((upd.run(json, nowMs, baseVersion) as { changes: number | bigint }).changes);
    return { stale: !changed, current: load() };
  }
  return { load, save };
}

/** A save's base version: a whole number 0 or more, else null (the request is refused). */
export function baseVersionOf(body: unknown): number | null {
  const v = (body as { baseVersion?: unknown } | null)?.baseVersion;
  return typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null;
}
