// server/levelActions.ts
//
// The rule labels on levels (shared/levelActionRules.ts), attached beside the Game plan's reply in the PERSONAL edition
// only: the investor and demo editions get null, read nothing for them and store nothing. This file also keeps each
// label's own counts: the first labels read in the window's save slot (Today 9:35 to 10:00 AM ET; the Week from
// Saturday to its first open, the Game plan's own slots) are saved once and never changed, and are counted after the
// window has closed, on settled bars that all came after the save. Read-only toward the market: no order, no message.

import { editionFromEnv } from "../shared/edition";
import { sessionCloseMs, sessionOpenMs } from "../shared/exchangeCalendar";
import type { GamePlan } from "../shared/gamePlan";
import { MINUTE_COVERAGE_MIN } from "../shared/gamePlanRules";
import {
  actionRecordText, buildLevelActions, gradeAction, LEVEL_ACTION_RULES_VERSION,
  type ActionCounts, type ActionGrade, type ActionView, type LevelActions, type LevelActionsReply,
} from "../shared/levelActionRules";
import type { OdteMap } from "../shared/odteMap";
import { defaultGradeDeps, getGamePlan, saveSlotOpen, sessionsIn, type GradeDeps } from "./gamePlan";

const SYMBOL = "$SPX";
const VIEWS: ActionView[] = ["daily", "weekly"];

/**
 * Personal edition only. The edition rule (shared/edition.ts) reads an unset or misspelled BATCAVE_EDITION as personal;
 * for the labels a value that is set but not known counts as not personal, so a typo on a shared copy shows none.
 */
export function levelActionsAllowed(env: Record<string, string | undefined> = process.env): boolean {
  const raw = (env.BATCAVE_EDITION ?? "").trim().toLowerCase();
  return editionFromEnv(env) === "personal" && (raw === "" || raw === "personal");
}

// ── The store ───────────────────────────────────────────────────────────────

export const LEVEL_ACTION_DDL = `
  CREATE TABLE IF NOT EXISTS level_action_labels (
    view TEXT NOT NULL,            -- daily | weekly
    window_key TEXT NOT NULL,      -- the Game plan's window ("weekly:2026-12-14")
    rule_id TEXT NOT NULL,         -- "weekly:watch:hold"
    start_iso TEXT NOT NULL,
    end_iso TEXT NOT NULL,
    saved_at INTEGER NOT NULL,     -- epoch ms; only bars after it are counted
    read_at INTEGER,               -- when the levels were read
    spot REAL,
    label_json TEXT NOT NULL,      -- the label as read
    rules_version TEXT NOT NULL,
    reached INTEGER,               -- null until counted
    held INTEGER,                  -- null when not reached
    graded_at INTEGER,
    PRIMARY KEY (view, window_key, rule_id)
  );
`;
export interface SavedLabel {
  view: ActionView; key: string; ruleId: string; startIso: string; endIso: string; savedAtMs: number; grade: ActionGrade | null; rulesVersion: string;
  reached: boolean | null; held: boolean | null;
}
export interface ActionStore {
  has(view: ActionView, key: string): boolean;
  /** Saves a window's labels once; false when that window has them already. */
  save(a: LevelActions, window: { startIso: string; endIso: string }, savedAtMs: number): boolean;
  rows(): SavedLabel[];
  grade(r: Pick<SavedLabel, "view" | "key" | "ruleId">, g: { reached: boolean; held: boolean | null }, atMs: number): void;
}
export function sqliteActionStore(db: any): ActionStore {
  db.exec(LEVEL_ACTION_DDL);
  const has = (view: ActionView, key: string) => !!db.prepare("SELECT 1 AS x FROM level_action_labels WHERE view = ? AND window_key = ? LIMIT 1").get(view, key);
  return {
    has,
    save: (a, w, at) => {
      if (!a.rows.length || has(a.view, a.windowKey)) return false;
      const put = db.prepare("INSERT OR IGNORE INTO level_action_labels (view, window_key, rule_id, start_iso, end_iso, saved_at, read_at, spot, label_json, rules_version) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
      // All of a window's labels or none of them.
      db.exec("BEGIN");
      try {
        for (const r of a.rows) put.run(a.view, a.windowKey, r.ruleId, w.startIso, w.endIso, at, a.readAtMs, a.spot, JSON.stringify(r), a.version);
        db.exec("COMMIT");
      } catch (e) { db.exec("ROLLBACK"); throw e; }
      return true;
    },
    rows: () => (db.prepare("SELECT * FROM level_action_labels ORDER BY saved_at ASC").all() as any[]).map((r) => {
      let grade: ActionGrade | null = null;
      try { grade = JSON.parse(r.label_json)?.grade ?? null; } catch { /* an unreadable row is not counted */ }
      return {
        view: r.view, key: r.window_key, ruleId: r.rule_id, startIso: r.start_iso, endIso: r.end_iso, savedAtMs: Number(r.saved_at), grade, rulesVersion: r.rules_version,
        reached: r.reached == null ? null : !!r.reached, held: r.held == null ? null : !!r.held,
      };
    }),
    grade: (r, g, at) => {
      db.prepare("UPDATE level_action_labels SET reached = ?, held = ?, graded_at = ? WHERE view = ? AND window_key = ? AND rule_id = ? AND graded_at IS NULL")
        .run(g.reached ? 1 : 0, g.held == null ? null : g.held ? 1 : 0, at, r.view, r.key, r.ruleId);
    },
  };
}

/** Each rule's counts under its own view's version in force; counts of an earlier version are never added in. */
export function actionCounts(rows: readonly SavedLabel[], version?: string): Map<string, ActionCounts> {
  const out = new Map<string, ActionCounts>();
  for (const r of rows) {
    if (r.rulesVersion !== (version ?? LEVEL_ACTION_RULES_VERSION[r.view])) continue;
    const c = out.get(r.ruleId) ?? { saved: 0, settled: 0, reached: 0, held: 0, notCounted: 0, waiting: 0 };
    c.saved++;
    if (r.reached != null) { c.settled++; if (r.reached) c.reached++; if (r.held) c.held++; }
    else if (!r.grade) c.notCounted++;
    else c.waiting++;
    out.set(r.ruleId, c);
  }
  return out;
}

// ── Reading ─────────────────────────────────────────────────────────────────

export interface LevelActionDeps {
  plan: (view: ActionView, nowMs: number) => Promise<GamePlan>;
  /** The 0DTE map as /api/odte/map serves it, zones included. */
  map: (nowMs: number) => Promise<{ map: OdteMap | null; reason: string | null }>;
  store: () => Promise<ActionStore>;
  bars: () => Promise<GradeDeps>;
  /** Other counts the desk already keeps on the same level, by rule id. */
  related: (plan: GamePlan) => Promise<Record<string, string>>;
}
let _store: ActionStore | null = null;
const defaults: LevelActionDeps = {
  plan: (view, nowMs) => getGamePlan(view, nowMs),
  map: async (nowMs) => {
    // Composed and held as the route does (as server/openingRead.ts reads it); nothing is added to the map ledger here.
    const [{ buildOdteForward }, { composeOdteMap }, { holdWhileUnchanged }] = await Promise.all([import("./odteForward"), import("../shared/odteMap"), import("./odteMapHold")]);
    const fwd = await buildOdteForward(SYMBOL, nowMs);
    if (fwd.status !== 200 || !fwd.body) return { map: null, reason: "0DTE map not read" };
    const map = holdWhileUnchanged(`${SYMBOL}|nearest`, fwd.body, composeOdteMap(fwd.body, { edition: "personal" }), nowMs).body as OdteMap;
    return { map, reason: null };
  },
  store: async () => {
    if (!_store) { const { sqlite } = await import("./storage"); _store = sqliteActionStore(sqlite); }
    return _store;
  },
  bars: async () => {
    // The replay owns the refresh of the stored minute bars (as server/optionLevelRecord.ts asks it).
    try { await (await import("./protocolReplay")).getProtocolReplay(); } catch { /* the stored bars are read as they are */ }
    return defaultGradeDeps();
  },
  related: async (plan) => {
    if (plan.view !== "daily") return {};
    const out: Record<string, string> = {};
    const { ledgerSummary } = await import("./odteMapLedger");
    const t = ledgerSummary(SYMBOL, "personal").tally;
    const line = (c: { yes: number; of: number }) => `The 0DTE map's own count, any dealer sign: reached on ${c.of} settled day${c.of === 1 ? "" : "s"}, held on ${c.yes}.`;
    if (t.dipTouchedAndHeld.of) out["daily:buy:floor"] = line(t.dipTouchedAndHeld);
    if (t.fadeTouchedAndHeld.of) out["daily:sell:ceiling"] = line(t.fadeTouchedAndHeld);
    const h = plan.hold?.kind === "turning point" ? plan.hold.record : null;
    if (h) out["daily:watch:hold"] = `The option-level record's own count: reached ${h.of} time${h.of === 1 ? "" : "s"}, held ${h.held}, broke ${h.broke}.`;
    return out;
  },
};

async function readActions(view: ActionView, plan: GamePlan, nowMs: number, deps: LevelActionDeps): Promise<LevelActions | null> {
  const got = view === "daily" ? await deps.map(nowMs).catch(() => ({ map: null, reason: "0DTE map not read" })) : { map: null, reason: null };
  return buildLevelActions({ symbol: SYMBOL, view, plan, map: got.map, mapReason: got.reason, nowMs });
}

/** The labels for the Game plan's reply, each with its record; null outside the personal edition and on other views. */
export async function levelActionsFor(view: string, plan: GamePlan, nowMs: number = Date.now(), d: Partial<LevelActionDeps> = {}, env: Record<string, string | undefined> = process.env): Promise<LevelActionsReply | null> {
  if (!levelActionsAllowed(env) || (view !== "daily" && view !== "weekly")) return null;
  const deps = { ...defaults, ...d };
  try {
    const a = await readActions(view, plan, nowMs, deps);
    if (!a) return null;
    if (!a.rows.length) return { ...a, rows: [] };
    let counts: Map<string, ActionCounts> | null = null;
    try { counts = actionCounts((await deps.store()).rows()); } catch (e: any) { console.warn(`[level-actions] record not read: ${e?.message ?? e}`); }
    const related = await deps.related(plan).catch(() => ({} as Record<string, string>));
    return { ...a, rows: a.rows.map((r) => ({ ...r, record: counts ? actionRecordText(counts.get(r.ruleId) ?? null, a.view) : "Record not read.", related: related[r.ruleId] ?? null })) };
  } catch (e: any) {
    // The labels never cost the reader the plan.
    console.warn(`[level-actions] ${view} not read: ${e?.message ?? e}`);
    return null;
  }
}

// ── Saving and counting ─────────────────────────────────────────────────────

/** Save the first labels read in each open slot. Returns the windows saved. */
export async function saveDueActions(nowMs: number, deps: Pick<LevelActionDeps, "plan" | "map" | "store">): Promise<string[]> {
  const saved: string[] = [];
  const store = await deps.store();
  for (const view of VIEWS) {
    if (!saveSlotOpen(view, nowMs)) continue;
    const plan = await deps.plan(view, nowMs);
    if (store.has(view, plan.window.key)) continue;
    const a = await readActions(view, plan, nowMs, { ...defaults, ...deps });
    if (!a || a.state !== "ok") continue;
    if (store.save(a, plan.window, nowMs)) saved.push(plan.window.key);
  }
  return saved;
}

const SETTLE_WAIT_MS = 30 * 60_000;
const closeOf = (iso: string) => sessionCloseMs(iso) ?? Number.POSITIVE_INFINITY;
/**
 * Count every saved label whose window has settled (30 minutes after its last close). Today: the stored 1-minute bars
 * from the minute after the save, at least 95% of them and up to the last five minutes. The Week: Schwab's daily bar of
 * every session. A window whose bars are not all in is left waiting, never counted on part of them.
 */
export async function gradeDueActions(nowMs: number, store: ActionStore, bars: () => Promise<GradeDeps>): Promise<number> {
  const due = store.rows().filter((r) => r.reached == null && r.grade && nowMs >= closeOf(r.endIso) + SETTLE_WAIT_MS);
  if (!due.length) return 0;
  const deps = await bars();
  let daily: Awaited<ReturnType<GradeDeps["dailyBars"]>> | null = null;
  const windows = new Map<string, Array<{ high: number; low: number; close: number }> | null>();
  const settled = async (r: SavedLabel) => {
    if (r.view === "weekly") {
      daily ??= await deps.dailyBars().catch(() => []);
      // Only sessions that opened after the save.
      if (r.savedAtMs >= (sessionOpenMs(r.startIso) ?? 0)) return null;
      const want = sessionsIn(r.startIso, r.endIso);
      const got = want.map((d) => daily!.find((b) => b.date === d));
      return want.length && got.every((b) => !!b) ? got.map((b) => ({ high: b!.high, low: b!.low, close: b!.close })) : null;
    }
    const from = Math.floor(r.savedAtMs / 60_000) * 60_000 + 60_000, close = closeOf(r.endIso);
    const mins = (await deps.minuteBars(r.endIso).catch(() => [])).filter((b) => b.t >= from && b.t < close).sort((a, b) => a.t - b.t);
    const expected = Math.max(1, Math.round((close - from) / 60_000));
    if (mins.length < expected * MINUTE_COVERAGE_MIN || mins[mins.length - 1].t < close - 5 * 60_000) return null;
    return mins.map((b) => ({ high: b.high, low: b.low, close: b.close }));
  };
  let n = 0;
  for (const r of due) {
    const k = `${r.view}|${r.key}`;
    if (!windows.has(k)) windows.set(k, await settled(r));
    const got = windows.get(k);
    if (!got || !r.grade) continue;
    store.grade(r, gradeAction(r.grade, got), nowMs); n++;
  }
  return n;
}

let lastGradeTry = 0;
/** Every minute from the Game plan's clock (server/gamePlan.ts); does nothing outside the personal edition. */
export async function levelActionTick(nowMs: number = Date.now(), d: Partial<LevelActionDeps> = {}, env: Record<string, string | undefined> = process.env): Promise<void> {
  if (!levelActionsAllowed(env)) return;
  const deps = { ...defaults, ...d };
  const saved = await saveDueActions(nowMs, deps).catch((e: any) => { console.warn(`[level-actions] save failed: ${e?.message ?? e}`); return [] as string[]; });
  if (saved.length) console.log(`[level-actions] saved ${saved.join(", ")}`);
  if (nowMs - lastGradeTry < 10 * 60_000) return;
  lastGradeTry = nowMs;
  const n = await gradeDueActions(nowMs, await deps.store(), deps.bars);
  if (n) console.log(`[level-actions] counted ${n} label${n === 1 ? "" : "s"}`);
}
