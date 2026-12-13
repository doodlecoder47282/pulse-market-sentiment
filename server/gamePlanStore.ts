// server/gamePlanStore.ts
//
// The saved plans behind the plan scorecard (shared/planGrading.ts): our Game plan for each view and window, saved
// at the start of the window (or rebuilt from rows stored at the time, 0DTE only), and the plans he pastes. Each
// row keeps the plan as saved, its grade once the window has closed, and the outcome it was graded on. The database
// is passed in, so the shape is tested on an in-memory database; the demo edition keeps everything in memory
// (memoryPlanStore) and writes nothing to disk.
//
// The pasted text is kept as given (it is his record of what was sent), but it is untrusted data: it is never
// rendered as HTML, never sent anywhere and never copied for AI. Only the parsed fields are shown.

import type { PlanView } from "../shared/gamePlanRules";
import type { PlanGrade, PlanSpec, WindowOutcome } from "../shared/planGrading";
import type { OutsidePlanParsed } from "../shared/planParser";

export const PLAN_STORE_DDL = `
  CREATE TABLE IF NOT EXISTS game_plans (
    view TEXT NOT NULL,            -- daily | weekly | monthly | quarterly
    window_key TEXT NOT NULL,      -- one plan per view and window ("weekly:2026-12-14")
    start_iso TEXT NOT NULL,       -- first session of the window (New York date)
    end_iso TEXT NOT NULL,         -- last session of the window
    label TEXT NOT NULL,           -- "week of Dec 14–18, 2026"
    saved_at INTEGER NOT NULL,     -- epoch ms the plan was saved (rebuilt: the time its last input was stored)
    kind TEXT NOT NULL,            -- saved | rebuilt
    plan_json TEXT,                -- the Game plan as built (saved plans)
    spec_json TEXT NOT NULL,       -- what is graded (shared/planGrading.ts PlanSpec)
    note TEXT,                     -- rebuilt: what was left out and why
    rules_version TEXT NOT NULL,
    grade_json TEXT,
    outcome_json TEXT,
    graded_at INTEGER,
    PRIMARY KEY (view, window_key)
  );
  CREATE TABLE IF NOT EXISTS outside_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source TEXT NOT NULL,          -- the name as he typed it
    view TEXT NOT NULL,
    window_key TEXT NOT NULL,
    start_iso TEXT NOT NULL,
    end_iso TEXT NOT NULL,
    label TEXT NOT NULL,
    raw_text TEXT NOT NULL,        -- as pasted; untrusted, never rendered or sent
    parsed_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    rules_version TEXT NOT NULL,
    grade_json TEXT,
    outcome_json TEXT,
    graded_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_outside_plans_view_window ON outside_plans(view, window_key);
`;

export interface WindowRef { view: PlanView; key: string; startIso: string; endIso: string; label: string }
export interface OurPlanRow extends WindowRef {
  savedAtMs: number;
  kind: "saved" | "rebuilt";
  plan: any | null;
  spec: PlanSpec;
  note: string | null;
  rulesVersion: string;
  grade: PlanGrade | null;
  outcome: WindowOutcome | null;
  gradedAtMs: number | null;
}
export interface OutsidePlanRow extends WindowRef {
  id: number;
  source: string;
  rawText: string;
  parsed: OutsidePlanParsed;
  createdAtMs: number;
  updatedAtMs: number;
  rulesVersion: string;
  grade: PlanGrade | null;
  outcome: WindowOutcome | null;
  gradedAtMs: number | null;
}

export interface PlanStore {
  keptIn: "database" | "memory";
  ours(view?: PlanView): OurPlanRow[];
  ourPlan(view: PlanView, key: string): OurPlanRow | null;
  putOurs(row: Omit<OurPlanRow, "grade" | "outcome" | "gradedAtMs">): boolean;
  gradeOurs(view: PlanView, key: string, grade: PlanGrade, outcome: WindowOutcome, atMs: number): void;
  outside(view?: PlanView): OutsidePlanRow[];
  outsideById(id: number): OutsidePlanRow | null;
  addOutside(row: Omit<OutsidePlanRow, "id" | "grade" | "outcome" | "gradedAtMs">): number;
  updateOutside(id: number, patch: Pick<OutsidePlanRow, "source" | "view" | "key" | "startIso" | "endIso" | "label" | "rawText" | "parsed" | "updatedAtMs" | "rulesVersion">): boolean;
  deleteOutside(id: number): boolean;
  gradeOutside(id: number, grade: PlanGrade, outcome: WindowOutcome, atMs: number): void;
}

const parse = <T>(s: unknown, d: T): T => { if (typeof s !== "string" || !s) return d; try { return JSON.parse(s) as T; } catch { return d; } };

function ourOfRow(r: any): OurPlanRow {
  return {
    view: r.view, key: r.window_key, startIso: r.start_iso, endIso: r.end_iso, label: r.label, savedAtMs: Number(r.saved_at), kind: r.kind === "rebuilt" ? "rebuilt" : "saved",
    plan: parse(r.plan_json, null), spec: parse(r.spec_json, null as any), note: r.note ?? null, rulesVersion: r.rules_version,
    grade: parse(r.grade_json, null), outcome: parse(r.outcome_json, null), gradedAtMs: r.graded_at == null ? null : Number(r.graded_at),
  };
}
function outsideOfRow(r: any): OutsidePlanRow {
  return {
    id: Number(r.id), source: r.source, view: r.view, key: r.window_key, startIso: r.start_iso, endIso: r.end_iso, label: r.label, rawText: r.raw_text,
    parsed: parse(r.parsed_json, null as any), createdAtMs: Number(r.created_at), updatedAtMs: Number(r.updated_at), rulesVersion: r.rules_version,
    grade: parse(r.grade_json, null), outcome: parse(r.outcome_json, null), gradedAtMs: r.graded_at == null ? null : Number(r.graded_at),
  };
}

/** The app's database (personal edition). */
export function sqlitePlanStore(db: any): PlanStore {
  db.exec(PLAN_STORE_DDL);
  return {
    keptIn: "database",
    ours: (view) => (view ? db.prepare(`SELECT * FROM game_plans WHERE view = ? ORDER BY end_iso DESC`).all(view) : db.prepare(`SELECT * FROM game_plans ORDER BY end_iso DESC`).all()).map(ourOfRow),
    ourPlan: (view, key) => { const r = db.prepare(`SELECT * FROM game_plans WHERE view = ? AND window_key = ?`).get(view, key); return r ? ourOfRow(r) : null; },
    putOurs: (x) => {
      const res = db.prepare(`INSERT OR IGNORE INTO game_plans (view, window_key, start_iso, end_iso, label, saved_at, kind, plan_json, spec_json, note, rules_version) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(x.view, x.key, x.startIso, x.endIso, x.label, x.savedAtMs, x.kind, x.plan ? JSON.stringify(x.plan) : null, JSON.stringify(x.spec), x.note, x.rulesVersion);
      return res.changes > 0;
    },
    gradeOurs: (view, key, grade, outcome, atMs) => { db.prepare(`UPDATE game_plans SET grade_json = ?, outcome_json = ?, graded_at = ? WHERE view = ? AND window_key = ?`).run(JSON.stringify(grade), JSON.stringify(outcome), atMs, view, key); },
    outside: (view) => (view ? db.prepare(`SELECT * FROM outside_plans WHERE view = ? ORDER BY end_iso DESC, id DESC`).all(view) : db.prepare(`SELECT * FROM outside_plans ORDER BY end_iso DESC, id DESC`).all()).map(outsideOfRow),
    outsideById: (id) => { const r = db.prepare(`SELECT * FROM outside_plans WHERE id = ?`).get(id); return r ? outsideOfRow(r) : null; },
    addOutside: (x) => Number(db.prepare(`INSERT INTO outside_plans (source, view, window_key, start_iso, end_iso, label, raw_text, parsed_json, created_at, updated_at, rules_version) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(x.source, x.view, x.key, x.startIso, x.endIso, x.label, x.rawText, JSON.stringify(x.parsed), x.createdAtMs, x.updatedAtMs, x.rulesVersion).lastInsertRowid),
    // An edit clears the grade: it is graded again, by the same rules, once its window has closed.
    updateOutside: (id, p) => db.prepare(`UPDATE outside_plans SET source = ?, view = ?, window_key = ?, start_iso = ?, end_iso = ?, label = ?, raw_text = ?, parsed_json = ?, updated_at = ?, rules_version = ?, grade_json = NULL, outcome_json = NULL, graded_at = NULL WHERE id = ?`)
      .run(p.source, p.view, p.key, p.startIso, p.endIso, p.label, p.rawText, JSON.stringify(p.parsed), p.updatedAtMs, p.rulesVersion, id).changes > 0,
    deleteOutside: (id) => db.prepare(`DELETE FROM outside_plans WHERE id = ?`).run(id).changes > 0,
    gradeOutside: (id, grade, outcome, atMs) => { db.prepare(`UPDATE outside_plans SET grade_json = ?, outcome_json = ?, graded_at = ? WHERE id = ?`).run(JSON.stringify(grade), JSON.stringify(outcome), atMs, id); },
  };
}

/** The demo edition: everything in memory, nothing on disk. */
export function memoryPlanStore(): PlanStore {
  const ours = new Map<string, OurPlanRow>();
  const outside = new Map<number, OutsidePlanRow>();
  let nextId = 1;
  const k = (v: string, key: string) => `${v}|${key}`;
  const byEnd = <T extends { endIso: string }>(a: T, b: T) => (a.endIso < b.endIso ? 1 : a.endIso > b.endIso ? -1 : 0);
  return {
    keptIn: "memory",
    ours: (view) => [...ours.values()].filter((r) => !view || r.view === view).sort(byEnd),
    ourPlan: (view, key) => ours.get(k(view, key)) ?? null,
    putOurs: (x) => { if (ours.has(k(x.view, x.key))) return false; ours.set(k(x.view, x.key), { ...x, grade: null, outcome: null, gradedAtMs: null }); return true; },
    gradeOurs: (view, key, grade, outcome, atMs) => { const r = ours.get(k(view, key)); if (r) Object.assign(r, { grade, outcome, gradedAtMs: atMs }); },
    outside: (view) => [...outside.values()].filter((r) => !view || r.view === view).sort((a, b) => byEnd(a, b) || b.id - a.id),
    outsideById: (id) => outside.get(id) ?? null,
    addOutside: (x) => { const id = nextId++; outside.set(id, { ...x, id, grade: null, outcome: null, gradedAtMs: null }); return id; },
    updateOutside: (id, p) => { const r = outside.get(id); if (!r) return false; Object.assign(r, p, { grade: null, outcome: null, gradedAtMs: null }); return true; },
    deleteOutside: (id) => outside.delete(id),
    gradeOutside: (id, grade, outcome, atMs) => { const r = outside.get(id); if (r) Object.assign(r, { grade, outcome, gradedAtMs: atMs }); },
  };
}
