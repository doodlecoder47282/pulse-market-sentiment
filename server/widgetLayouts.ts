/**
 * widgetLayouts.ts — server-side persistence for the fixed tabs' "Customize" stacks (client/src/components/WidgetStack.tsx).
 * localStorage is blocked in the hosted iframe, so layout lives in SQLite: one row per tab with the order, the hidden
 * set and the collapsed set (cards drawn as their header only; docs/HMDI_FRAMEWORK.md section 6). The body is checked
 * by shared/workspacePanels.ts checkWidgetLayout before it gets here, and every query is parameterized.
 *
 * Migration: the table from before the collapsed set (tab, order_json, hidden_json, updated_at) gets a collapsed_json
 * column with the default '[]', added only when it is missing, so every saved stack loads unchanged with nothing
 * collapsed. Running it again changes nothing.
 *
 * The database is passed in, so the store is tested on an in-memory database (tests/quant/widget-stack.test.ts); the
 * server passes its own.
 */
export const WIDGET_LAYOUTS_DDL = `
  CREATE TABLE IF NOT EXISTS widget_layouts (
    tab TEXT PRIMARY KEY,
    order_json TEXT NOT NULL,
    hidden_json TEXT NOT NULL,
    collapsed_json TEXT NOT NULL DEFAULT '[]',
    updated_at INTEGER NOT NULL
  );
`;

interface Stmt { run: (...a: unknown[]) => unknown; get: (...a: unknown[]) => unknown; all: (...a: unknown[]) => unknown[] }
export interface Db { exec: (sql: string) => unknown; prepare: (sql: string) => Stmt }

export type WidgetLayout = { order: string[]; hidden: string[]; collapsed: string[] };

export interface WidgetLayoutStore {
  get(tab: string): WidgetLayout | null;
  save(tab: string, layout: WidgetLayout, nowMs?: number): void;
  reset(tab: string): void;
}

/** The table, with the collapsed column added to a table made before it existed. Safe to run on every start. */
export function migrateWidgetLayouts(db: Db): { addedCollapsed: boolean } {
  db.exec(WIDGET_LAYOUTS_DDL);
  const cols = (db.prepare("PRAGMA table_info(widget_layouts)").all() as Array<{ name?: unknown }>).map((c) => String(c?.name ?? ""));
  if (cols.includes("collapsed_json")) return { addedCollapsed: false };
  db.exec("ALTER TABLE widget_layouts ADD COLUMN collapsed_json TEXT NOT NULL DEFAULT '[]'");
  return { addedCollapsed: true };
}

/** A stored JSON list of keys: strings only; anything else (unreadable, not a list) is an empty list. */
function keys(raw: unknown): string[] {
  if (typeof raw !== "string") return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((k): k is string => typeof k === "string") : [];
  } catch {
    return [];
  }
}

export function sqliteWidgetLayoutStore(db: Db): WidgetLayoutStore {
  migrateWidgetLayouts(db);
  const getQ = db.prepare("SELECT order_json, hidden_json, collapsed_json FROM widget_layouts WHERE tab = ?");
  const putQ = db.prepare(
    `INSERT INTO widget_layouts (tab, order_json, hidden_json, collapsed_json, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(tab) DO UPDATE SET
       order_json = excluded.order_json,
       hidden_json = excluded.hidden_json,
       collapsed_json = excluded.collapsed_json,
       updated_at = excluded.updated_at`,
  );
  const delQ = db.prepare("DELETE FROM widget_layouts WHERE tab = ?");
  return {
    get(tab) {
      const row = getQ.get(tab) as { order_json: string; hidden_json: string; collapsed_json?: string } | undefined;
      if (!row) return null;
      // An unreadable order is no saved layout (the tab shows its defaults), as before.
      try { if (!Array.isArray(JSON.parse(row.order_json))) return null; } catch { return null; }
      return { order: keys(row.order_json), hidden: keys(row.hidden_json), collapsed: keys(row.collapsed_json ?? "[]") };
    },
    save(tab, layout, nowMs = Date.now()) {
      putQ.run(tab, JSON.stringify(layout.order), JSON.stringify(layout.hidden), JSON.stringify(layout.collapsed ?? []), nowMs);
    },
    reset(tab) {
      delQ.run(tab);
    },
  };
}

let store: WidgetLayoutStore | null = null;
/** The server's store on its own database (opened on first use). */
export async function widgetLayoutStore(): Promise<WidgetLayoutStore> {
  if (store) return store;
  const { sqlite } = await import("./storage");
  store = sqliteWidgetLayoutStore(sqlite as unknown as Db);
  return store;
}
