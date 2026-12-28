// server/physicsEngine.ts
//
// The price physics engine for the Models tab, SPX first (docs/PHYSICS_ENGINE_SPEC.md; owner's decisions,
// 2026-12-07, 9:18 PM ET: the option-priced ranges stay the main ranges until the engine beats its
// baseline on history; the engine shows next to them, "in testing", with its score).
//
// What runs where:
//   - In the background (never on a request): the daily bars are brought to the last settled session
//     (server/engineHistory.ts), and when a new bar arrives the whole history replay runs again
//     (shared/replayGate.ts), yielding between steps so other reads are not held up. Its summary is saved
//     to the store with its run time.
//   - On a request (GET /api/models/engine?symbol=SPX): the stored bars, the saved replay and the Models
//     tab's current levels (read with peek, so no build is started) are put together (shared/engineLive.ts)
//     and held for a minute.
//   - The record: one row per session per horizon, saved from the settled close the ranges start from, and
//     graded from the stored bars when the horizon's last close is in (shared/engineRecord.ts).
// Schwab data only. Off in the demo edition. Read-only: no message, no order.

import { sqlite } from "./storage";
import { editionFromEnv } from "../shared/edition";
import { addDays, etDate, isRegularSessionOpen, nextTradingDay, sessionCloseMs, sessionOpenMs } from "../shared/exchangeCalendar";
import { inQuietWindow } from "../shared/engineSchedule";
import { replaySteps } from "../shared/replayGate";
import { buildEngineView, type LevelsByHorizon, type RecordByHorizon, type ReplayStatus } from "../shared/engineLive";
import { engineRowsToSave, gradeEngineRow, ENGINE_RECORD_GIVE_UP_DAYS, type EngineRecordRow } from "../shared/engineRecord";
import { ENGINE_RULES_VERSION, type EngineBar, type EngineView, type ReplaySummary } from "../shared/engineTypes";
import { ENGINE_SYMBOL, ENGINE_VOLUME_SYMBOL, engineBars, historyNote, refreshEngineHistory } from "./engineHistory";

const SYMBOL_LABEL = "SPX";
const TICK_MS = 15 * 60_000;
const FIRST_TICK_MS = 90_000;
const VIEW_CACHE_MS = 60_000;

let ready = false;
try {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS engine_replay (
      symbol TEXT NOT NULL,
      rules TEXT NOT NULL,
      through TEXT NOT NULL,        -- the newest bar the replay saw
      summary TEXT NOT NULL,        -- shared/engineTypes.ts ReplaySummary, JSON
      ran_ms INTEGER NOT NULL,
      runtime_ms INTEGER NOT NULL,  -- processor time of the replay's own steps
      wall_ms INTEGER NOT NULL,     -- start to finish, other work included
      PRIMARY KEY (symbol, rules)
    );
    CREATE TABLE IF NOT EXISTS engine_forecast_log (
      anchor_date TEXT NOT NULL,    -- the settled close the range starts from (New York date)
      symbol TEXT NOT NULL,
      horizon INTEGER NOT NULL,     -- sessions: 1, 5, 21, 63
      rules TEXT NOT NULL,
      target_date TEXT NOT NULL,
      anchor_close REAL NOT NULL,
      q10 REAL NOT NULL, q25 REAL NOT NULL, q75 REAL NOT NULL, q90 REAL NOT NULL,
      b10 REAL NOT NULL, b90 REAL NOT NULL,
      up_level REAL, up_odds REAL, dn_level REAL, dn_odds REAL, method TEXT,
      saved_ms INTEGER NOT NULL,
      close REAL, in80 INTEGER, in50 INTEGER, below10 INTEGER, above90 INTEGER, base_in80 INTEGER,
      is80 REAL, base_is80 REAL, up_touched INTEGER, dn_touched INTEGER,
      graded_ms INTEGER,
      PRIMARY KEY (anchor_date, symbol, horizon, rules)
    );
  `);
  ready = true;
} catch (e) {
  console.warn("[engine] store init failed:", (e as Error).message);
}

let replay: ReplaySummary | null = null;
let replayRunning = false;
let lastReplayError: string | null = null;
let lastSkip: string | null = null;
let barsCache: { key: string; bars: EngineBar[] } | null = null;
let viewCache: { at: number; view: EngineView } | null = null;
let viewInFlight: Promise<EngineView> | null = null;

function loadBars(): EngineBar[] {
  const bars = engineBars();
  const key = `${bars.length}|${bars[bars.length - 1]?.date ?? ""}|${bars.filter((b) => b.volume != null).length}`;
  if (barsCache && barsCache.key === key) return barsCache.bars;
  barsCache = { key, bars };
  return bars;
}

function savedReplay(): ReplaySummary | null {
  if (replay) return replay;
  if (!ready) return null;
  try {
    const row = sqlite.prepare("SELECT summary FROM engine_replay WHERE symbol = ? AND rules = ?").get(SYMBOL_LABEL, ENGINE_RULES_VERSION) as { summary: string } | undefined;
    if (row) replay = JSON.parse(row.summary) as ReplaySummary;
  } catch { /* none */ }
  return replay;
}

/** The replay over every stored bar, yielding to other work between steps. Never throws. */
async function runReplayInBackground(bars: EngineBar[], nowMs: number): Promise<void> {
  if (replayRunning) return;
  replayRunning = true;
  lastReplayError = null;
  viewCache = null;
  const wall0 = performance.now();
  let cpu = 0;
  try {
    const it = replaySteps(bars, { symbol: SYMBOL_LABEL, nowMs });
    let res: ReplaySummary | null = null;
    for (;;) {
      const t0 = performance.now();
      const s = it.next();
      cpu += performance.now() - t0;
      if (s.done) { res = s.value; break; }
      await new Promise<void>((r) => setImmediate(r));
    }
    if (!res) throw new Error("the replay returned nothing");
    const wall = performance.now() - wall0;
    res.runtimeMs = Math.round(cpu);
    replay = res;
    lastReplayError = null;
    viewCache = null;
    if (ready) {
      sqlite.prepare("INSERT OR REPLACE INTO engine_replay (symbol, rules, through, summary, ran_ms, runtime_ms, wall_ms) VALUES (?,?,?,?,?,?,?)")
        .run(SYMBOL_LABEL, ENGINE_RULES_VERSION, res.lastDate, JSON.stringify(res), nowMs, Math.round(cpu), Math.round(wall));
    }
    console.log(`[engine] replay ${res.firstDate} to ${res.lastDate} (${res.bars} bars): ${Math.round(cpu)} ms of work, ${Math.round(wall)} ms start to finish; pass: ${res.horizons.map((h) => `${h.h}d ${h.gate.passes ? "yes" : "no"}`).join(", ")}; terrain eta ${res.terrain.etaKept}`);
  } catch (e: any) {
    lastReplayError = String(e?.message ?? e).slice(0, 160);
    console.warn(`[engine] replay failed: ${lastReplayError}`);
  } finally {
    replayRunning = false;
  }
}

async function readLevels(): Promise<{ levels: LevelsByHorizon; note: string | null }> {
  try {
    const { internalJson } = await import("./internalApi");
    // peek=1: read the Models build already made; never starts one.
    const m: any = await internalJson("/api/models?symbol=^GSPC&peek=1", { timeoutMs: 5_000 });
    if (!m?.horizons) return { levels: {}, note: "The Models tab's levels are not built yet, so no level has odds." };
    const map: Record<number, string> = { 1: "daily", 5: "weekly", 21: "monthly", 63: "quarterly" };
    const levels: LevelsByHorizon = {};
    for (const [h, key] of Object.entries(map)) {
      const hz = m.horizons[key];
      if (hz?.levels) levels[Number(h)] = (hz.levels as any[]).map((l) => ({ kind: String(l.kind), price: Number(l.price), source: hz.levelSource ?? null }));
    }
    return { levels, note: null };
  } catch (e: any) {
    return { levels: {}, note: `The Models tab's levels could not be read (${String(e?.message ?? e).slice(0, 60)}).` };
  }
}

function recordByHorizon(): RecordByHorizon {
  if (!ready) return {};
  try {
    const rows = sqlite.prepare("SELECT horizon, COUNT(*) AS n, SUM(in80) AS k FROM engine_forecast_log WHERE symbol = ? AND rules = ? AND in80 IS NOT NULL GROUP BY horizon").all(SYMBOL_LABEL, ENGINE_RULES_VERSION) as Array<{ horizon: number; n: number; k: number }>;
    const out: RecordByHorizon = {};
    for (const r of rows) out[r.horizon] = { graded: r.n, in80: r.k ?? 0 };
    return out;
  } catch { return {}; }
}

/** While the regular session trades: today's high and low so far from a Schwab quote (null when not read or stale). */
async function sessionRange(nowMs: number): Promise<{ open: boolean; dayHigh: number | null; dayLow: number | null } | null> {
  if (!isRegularSessionOpen(nowMs)) return null;
  try {
    const { getQuotes } = await import("./schwab");
    const q = (await getQuotes([ENGINE_SYMBOL], { restOnly: true }))[0];
    const ok = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x > 0;
    if (!q || q.stale || !ok(q.dayHigh) || !ok(q.dayLow)) return { open: true, dayHigh: null, dayLow: null };
    const last = ok(q.last) ? q.last : null;
    return { open: true, dayHigh: Math.max(q.dayHigh, last ?? q.dayHigh), dayLow: Math.min(q.dayLow, last ?? q.dayLow) };
  } catch {
    return { open: true, dayHigh: null, dayLow: null };
  }
}

async function compose(nowMs: number): Promise<EngineView> {
  const bars = loadBars();
  const rp = savedReplay();
  const { levels, note } = await readLevels();
  const replayStatus: ReplayStatus = rp ? { state: "done", reason: null }
    : replayRunning ? { state: "running", reason: null }
    : lastReplayError ? { state: "failed", reason: lastReplayError }
    : { state: "not_started", reason: lastSkip };
  const view = buildEngineView({ bars, replay: rp, levels, levelsNote: note, record: recordByHorizon(), nowMs, replayStatus, session: await sessionRange(nowMs) });
  if (view.state === "unavailable") {
    const h = historyNote(ENGINE_SYMBOL);
    view.reason = [view.reason, h ? `bars: ${h}` : null, lastReplayError ? `last history test failed: ${lastReplayError}` : null].filter(Boolean).join("; ");
  }
  return view;
}

/** The live answer, held for a minute. */
export async function getEngineView(nowMs: number = Date.now()): Promise<EngineView> {
  if (editionFromEnv() === "demo") {
    return { state: "unavailable", reason: "off in the demo edition: its bars are simulated", symbol: "SPX", rules: ENGINE_RULES_VERSION, readAtMs: nowMs, anchorDate: null, anchorClose: null, dataSpan: null, regime: null, horizons: [], terrainLine: null, replay: null, replayStatus: { state: "not_started", reason: "off in the demo edition" }, limits: [] };
  }
  // A held answer is dropped early when a horizon's last close has come since it was put together (that
  // horizon is over from 4:00 PM Eastern, 1:00 PM on an early close, not up to a minute later).
  const crossed = (c: { at: number; view: EngineView }) => c.view.horizons.some((h) => { const ms = sessionCloseMs(h.targetDate); return !h.ended && ms != null && nowMs >= ms; });
  if (viewCache && nowMs - viewCache.at < VIEW_CACHE_MS && !crossed(viewCache)) return viewCache.view;
  if (viewInFlight) return viewInFlight;
  viewInFlight = compose(nowMs).then((view) => { viewCache = { at: nowMs, view }; return view; }).finally(() => { viewInFlight = null; });
  return viewInFlight;
}

/**
 * Save the rows for the last settled close once, between that close (the bars hold it only once it has
 * settled) and the next session's open: never mid-session, when live levels and the day's path so far would
 * mix with odds stated from the close. A night the server is down is simply missing. Never throws.
 */
function saveRecord(view: EngineView, nowMs: number): number {
  if (!ready || view.state !== "ok" || !view.anchorDate) return 0;
  try {
    const nextOpen = sessionOpenMs(nextTradingDay(view.anchorDate));
    if (nextOpen == null || nowMs >= nextOpen || isRegularSessionOpen(nowMs)) return 0;
    const ins = sqlite.prepare(`INSERT OR IGNORE INTO engine_forecast_log (anchor_date, symbol, horizon, rules, target_date, anchor_close, q10, q25, q75, q90, b10, b90, up_level, up_odds, dn_level, dn_odds, method, saved_ms) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    let n = 0;
    sqlite.transaction(() => {
      for (const r of engineRowsToSave(view)) {
        const res = ins.run(r.anchorDate, SYMBOL_LABEL, r.h, ENGINE_RULES_VERSION, r.targetDate, r.anchorClose, r.q10, r.q25, r.q75, r.q90, r.b10, r.b90, r.upLevel, r.upOdds, r.dnLevel, r.dnOdds, r.method, nowMs);
        n += res.changes;
      }
    })();
    return n;
  } catch (e) {
    console.warn("[engine] record save failed:", (e as Error).message);
    return 0;
  }
}

/** Grade every row whose target close is in the stored bars. Never throws. */
function gradeRecord(bars: EngineBar[], nowMs: number): number {
  if (!ready || !bars.length) return 0;
  try {
    const last = bars[bars.length - 1].date;
    const due = sqlite.prepare("SELECT * FROM engine_forecast_log WHERE symbol = ? AND graded_ms IS NULL").all(SYMBOL_LABEL) as any[];
    const set = sqlite.prepare(`UPDATE engine_forecast_log SET close = ?, in80 = ?, in50 = ?, below10 = ?, above90 = ?, base_in80 = ?, is80 = ?, base_is80 = ?, up_touched = ?, dn_touched = ?, graded_ms = ? WHERE anchor_date = ? AND symbol = ? AND horizon = ? AND rules = ?`);
    const b01 = (x: boolean | null) => (x == null ? null : x ? 1 : 0);
    let n = 0;
    for (const d of due) {
      if (d.target_date > last) continue;
      const row: EngineRecordRow = {
        anchorDate: d.anchor_date, h: d.horizon, targetDate: d.target_date, anchorClose: d.anchor_close, q10: d.q10, q25: d.q25, q75: d.q75, q90: d.q90,
        b10: d.b10, b90: d.b90, upLevel: d.up_level, upOdds: d.up_odds, dnLevel: d.dn_level, dnOdds: d.dn_odds, method: d.method,
      };
      const g = gradeEngineRow(row, bars);
      if (g) {
        set.run(g.close, b01(g.in80), b01(g.in50), b01(g.below10), b01(g.above90), b01(g.baseIn80), g.is80, g.baseIs80, b01(g.upTouched), b01(g.dnTouched), nowMs, d.anchor_date, SYMBOL_LABEL, d.horizon, d.rules);
        n++;
      } else if (addDays(d.target_date, ENGINE_RECORD_GIVE_UP_DAYS) < etDate(nowMs)) {
        // No bar for the target close: closed, never counted.
        set.run(null, null, null, null, null, null, null, null, null, null, nowMs, d.anchor_date, SYMBOL_LABEL, d.horizon, d.rules);
      }
    }
    return n;
  } catch (e) {
    console.warn("[engine] record grade failed:", (e as Error).message);
    return 0;
  }
}

let tickRunning = false;
async function tick(nowMs: number = Date.now()): Promise<void> {
  if (tickRunning) return;
  // 9:15 to 10:00 AM Eastern on a trading day: no history asked and no history test run (the first tick
  // after a restart included); grading and saving need neither, and wait for the next tick.
  if (inQuietWindow(nowMs)) { lastSkip = "held during the 9:15 to 10:00 AM Eastern quiet window"; return; }
  lastSkip = null;
  tickRunning = true;
  try {
    await refreshEngineHistory(ENGINE_SYMBOL, nowMs);
    await refreshEngineHistory(ENGINE_VOLUME_SYMBOL, nowMs);
    const bars = loadBars();
    if (bars.length < 400) return;
    const rp = savedReplay();
    if (!rp || rp.lastDate < bars[bars.length - 1].date || rp.bars !== bars.length) await runReplayInBackground(bars, nowMs);
    gradeRecord(bars, nowMs);
    viewCache = null;
    const view = await getEngineView(nowMs);
    const saved = saveRecord(view, nowMs);
    if (saved) console.log(`[engine] record: ${saved} rows saved from the ${view.anchorDate} close`);
  } catch (e: any) {
    console.warn(`[engine] tick failed: ${e?.message ?? e}`);
  } finally {
    tickRunning = false;
  }
}

let timer: ReturnType<typeof setInterval> | null = null;
/** Start the background work: first pass 90 seconds after start (Schwab sign-in loads first), then every 15 minutes. */
export function startPhysicsEngine(): void {
  if (timer || !ready || editionFromEnv() === "demo") return;
  const first = setTimeout(() => void tick(), FIRST_TICK_MS);
  first.unref?.();
  timer = setInterval(() => void tick(), TICK_MS);
  timer.unref?.();
}
