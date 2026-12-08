// server/engineMarkColumns.ts
//
// The columns the engine's history mark must have (server/engineHistory.ts reads all of them). A table made
// by an earlier build can lack one (fails came later), so each missing column is added, and only a missing
// one: an older table cannot make markOf throw. No imports, so a test can run it on an in-memory database.

export const MARK_COLUMNS: ReadonlyArray<readonly [string, string]> = [
  ["through", "TEXT"], ["checked_ms", "INTEGER"], ["full_ms", "INTEGER"], ["years", "INTEGER"],
  ["fails", "INTEGER NOT NULL DEFAULT 0"], ["note", "TEXT"],
];

interface Db { prepare(sql: string): { all(...a: unknown[]): unknown[] }; exec(sql: string): unknown }

/** Add the mark columns a table lacks; returns the names added. */
export function ensureMarkColumns(db: Db): string[] {
  const have = new Set((db.prepare("PRAGMA table_info(engine_history_mark)").all() as Array<{ name: string }>).map((c) => c.name));
  const added: string[] = [];
  for (const [name, type] of MARK_COLUMNS) {
    if (have.has(name)) continue;
    db.exec(`ALTER TABLE engine_history_mark ADD COLUMN ${name} ${type}`);
    added.push(name);
  }
  return added;
}
