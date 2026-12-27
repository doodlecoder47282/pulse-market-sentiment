// server/workspaceBoards.ts
//
// Workspace boards on the server (docs/HMDI_FRAMEWORK.md section 6), so the iPhone app and the Mac show the same
// boards. One table, workspace_boards: id, name, preset key, ticker, panels JSON (key, instance id, pinned ticker,
// per-class position and size), version and updated_at. Every body is checked by shared/workspacePanels.ts
// checkBoard (known panel keys, at most 40 panels, names of at most 40 characters with control characters
// removed, positions on the grid, the 8-chain Schwab budget) and every query is parameterized.
//
// Routes, all under /api and so behind the /api access gate (server/accessGate.ts):
//   GET    /api/workspace/boards        { boards, limits }
//   PUT    /api/workspace/boards/:id    save one board (create with version 0, or replace the stored version it names);
//                                       { board } with its new version; 409 { board: stored copy or null } when the
//                                       board changed or was created or deleted on another device; 422 past 30 boards
//   DELETE /api/workspace/boards/:id    delete one board
// The demo edition's /api is read-only (makeDemoReadOnly refuses the PUT and DELETE before they get here); its
// client builds the presets from shared/workspacePanels.ts and never writes. The GET answers there with no boards.
//
// The database is passed in, so the store is tested on an in-memory database; the server passes its own.
import type { Express } from "express";
import { editionFromEnv } from "../shared/edition";
import { MAX_BOARDS, MAX_CHAIN_TICKERS, MAX_NAME, MAX_PANELS, checkBoard, isBoardId, upgradeSavedPanels, type Board, type BoardPanel } from "../shared/workspacePanels";

export const WORKSPACE_DDL = `
  CREATE TABLE IF NOT EXISTS workspace_boards (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    preset TEXT,
    ticker TEXT NOT NULL,
    panels_json TEXT NOT NULL,
    version INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
`;

interface Stmt { run: (...a: unknown[]) => unknown; get: (...a: unknown[]) => unknown; all: (...a: unknown[]) => unknown[] }
export interface Db { exec: (sql: string) => unknown; prepare: (sql: string) => Stmt }

interface Row { id: string; name: string; preset: string | null; ticker: string; panels_json: string; version: number; updated_at: number }

export type SaveResult = { ok: true; board: Board } | { ok: false; status: number; error: string; conflict?: boolean; current?: Board | null };

export interface WorkspaceStore {
  list(): Board[];
  save(id: string, body: unknown, nowMs: number): SaveResult;
  remove(id: string): boolean;
}

function rowToBoard(r: Row): Board | null {
  let panels: BoardPanel[];
  try { panels = JSON.parse(r.panels_json); } catch { return null; }
  // A retired key (the Mag 7 premium slot, before Net premium merged) becomes what replaced it (shared/workspacePanels.ts).
  panels = upgradeSavedPanels(r.preset, Array.isArray(panels) ? panels : [], { name: r.name, ticker: r.ticker });
  // Rows are re-checked on the way out, so a row written by an older build with a key since removed still loads.
  const checked = checkBoard({ name: r.name, ticker: r.ticker, preset: r.preset, version: r.version, panels: Array.isArray(panels) ? panels.filter((p: any) => p && typeof p === "object") : [] }, r.id);
  if (checked.ok) return { ...checked.board, updatedAt: r.updated_at };
  // Drop only what fails (an unknown key), keeping the rest of the board.
  const kept = (Array.isArray(panels) ? panels : []).filter((p) => checkBoard({ name: r.name, ticker: r.ticker, preset: null, panels: [p] }, r.id).ok);
  const again = checkBoard({ name: r.name, ticker: r.ticker, preset: r.preset, version: r.version, panels: kept }, r.id);
  return again.ok ? { ...again.board, updatedAt: r.updated_at } : null;
}

export function sqliteWorkspaceStore(db: Db): WorkspaceStore {
  db.exec(WORKSPACE_DDL);
  const listQ = db.prepare("SELECT id, name, preset, ticker, panels_json, version, updated_at FROM workspace_boards ORDER BY created_at, id");
  const getQ = db.prepare("SELECT version FROM workspace_boards WHERE id = ?");
  const countQ = db.prepare("SELECT COUNT(*) AS n FROM workspace_boards");
  const insertQ = db.prepare("INSERT INTO workspace_boards (id, name, preset, ticker, panels_json, version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
  const updateQ = db.prepare("UPDATE workspace_boards SET name = ?, preset = ?, ticker = ?, panels_json = ?, version = ?, updated_at = ? WHERE id = ? AND version = ?");
  const deleteQ = db.prepare("DELETE FROM workspace_boards WHERE id = ?");
  return {
    list() {
      return (listQ.all() as Row[]).map(rowToBoard).filter((b): b is Board => b != null);
    },
    save(id, body, nowMs) {
      const c = checkBoard(body, id);
      if (!c.ok) return { ok: false, status: 400, error: c.error };
      const prev = getQ.get(id) as { version: number } | undefined;
      const b = c.board;
      const panels = JSON.stringify(b.panels);
      // Optimistic versions: a save names the version it was made from. A board changed (or created) on another
      // device since then is refused with 409 and the stored copy, never overwritten silently; so is a create
      // (version 0) of an id that exists, which is how two devices seeding the presets at once meet.
      const current = () => (listQ.all() as Row[]).filter((r) => r.id === id).map(rowToBoard)[0] ?? null;
      if (!prev) {
        if (b.version !== 0) return { ok: false, status: 409, conflict: true, current: null, error: "This board was deleted on another device." };
        const n = (countQ.get() as { n: number }).n;
        if (n >= MAX_BOARDS) return { ok: false, status: 422, error: `You have ${MAX_BOARDS} boards, the most allowed. Delete one first.` };
        insertQ.run(id, b.name, b.preset, b.ticker, panels, 1, nowMs, nowMs);
        return { ok: true, board: { ...b, version: 1, updatedAt: nowMs } };
      }
      if (b.version !== prev.version) return { ok: false, status: 409, conflict: true, current: current(), error: "This board was changed on another device." };
      const version = prev.version + 1;
      // The version in the WHERE clause makes the check and the write one step: a second writer in between changes nothing.
      const r = updateQ.run(b.name, b.preset, b.ticker, panels, version, nowMs, id, prev.version) as { changes?: number };
      if (r && typeof r.changes === "number" && r.changes === 0) return { ok: false, status: 409, conflict: true, current: current(), error: "This board was changed on another device." };
      return { ok: true, board: { ...b, version, updatedAt: nowMs } };
    },
    remove(id) {
      if (!isBoardId(id)) return false;
      deleteQ.run(id);
      return true;
    },
  };
}

let store: WorkspaceStore | null = null;
async function liveStore(): Promise<WorkspaceStore> {
  if (store) return store;
  const { sqlite } = await import("./storage");
  store = sqliteWorkspaceStore(sqlite as unknown as Db);
  return store;
}

export const WORKSPACE_LIMITS = { boards: MAX_BOARDS, panels: MAX_PANELS, name: MAX_NAME, chainTickers: MAX_CHAIN_TICKERS };

export function registerWorkspaceRoutes(app: Express): void {
  app.get("/api/workspace/boards", async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    // The demo keeps nothing: its client draws the presets from the shared seed.
    if (editionFromEnv() === "demo") return res.json({ boards: [], limits: WORKSPACE_LIMITS, demo: true });
    try {
      res.json({ boards: (await liveStore()).list(), limits: WORKSPACE_LIMITS });
    } catch (e: any) {
      res.status(500).json({ error: "workspace_read_failed", message: String(e?.message ?? e).slice(0, 200) });
    }
  });
  app.put("/api/workspace/boards/:id", async (req, res) => {
    const id = String(req.params.id);
    if (!isBoardId(id)) return res.status(400).json({ error: "bad_id", message: "board id must be 1 to 40 lower-case letters, digits or dashes" });
    try {
      const r = (await liveStore()).save(id, req.body, Date.now());
      if (!r.ok) return res.status(r.status).json(r.conflict ? { error: "version_conflict", message: r.error, board: r.current ?? null } : { error: r.status === 422 ? "too_many_boards" : "bad_board", message: r.error });
      res.json({ board: r.board });
    } catch (e: any) {
      res.status(500).json({ error: "workspace_save_failed", message: String(e?.message ?? e).slice(0, 200) });
    }
  });
  app.delete("/api/workspace/boards/:id", async (req, res) => {
    const id = String(req.params.id);
    if (!isBoardId(id)) return res.status(400).json({ error: "bad_id", message: "board id must be 1 to 40 lower-case letters, digits or dashes" });
    try {
      (await liveStore()).remove(id);
      res.json({ ok: true });
    } catch (e: any) {
      res.status(500).json({ error: "workspace_delete_failed", message: String(e?.message ?? e).slice(0, 200) });
    }
  });
}
