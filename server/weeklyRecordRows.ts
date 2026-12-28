// server/weeklyRecordRows.ts
//
// Reads the records the terminal already keeps into the one weekly row shape (shared/weeklyRecord.ts). Read-only: no
// table is written, no price is asked for, and no grade is worked out a second time:
//   - a stored grade is read as stored;
//   - where a record stores a result and grades it when read (Into the close, the Outlook windows, the morning option
//     levels), that record's own function is called on the row.
// Each source is its own try: one that cannot be read is named with the reason and leaves the others. The database is
// passed in, so the tests run it on an in-memory one.
import { fullDate } from "../shared/fullDate";
import { planWallNames } from "../shared/gamePlan";
import { etDate, sessionCloseMs, sessionOpenMs } from "../shared/exchangeCalendar";
import { AREA_RECORD_RULES } from "../shared/areaRecord";
import { ENGINE_RULES_VERSION } from "../shared/engineTypes";
import { CLOSE_MAGNET_NAME, INTO_CLOSE_NEAR_FRACTION, INTO_CLOSE_RULES, intoCloseRecord } from "../shared/intoClose";
import { levelCalcShort, levelLabel } from "../shared/levelPlainName";
import { MOC_RULES_VERSION } from "../shared/mocPlay";
import { optionSessionTouches, planOfRow, OPTION_LEVEL_KINDS, type OptionSessionTouches } from "../shared/optionLevelRecord";
import { closeness, recordLevelName, whyText } from "../shared/outlookWindowRecord";
import { PROJECTION_RECORD_RULES } from "../shared/projectionRecord";
import { sessionsOf } from "../shared/protocolReplay";
import type { LevelOutcome, LevelRow, RangeOutcome, RangeRow, RecordRow } from "../shared/weeklyRecord";
import type { RecordDb } from "./modelsRecord";
import { readMorningRows } from "./morningReads";

const NAME = (s: string) => levelLabel(s.toUpperCase()).toLowerCase();
const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);
const json = (s: unknown): any => { try { return typeof s === "string" ? JSON.parse(s) : null; } catch { return null; } };
const bare = (s: string) => s.replace(/^\$/, "");

interface Source { source: string; read: (db: RecordDb, nowMs: number) => RecordRow[] | Promise<RecordRow[]> }

const outlook: Source = {
  source: "Outlook windows and nearest levels",
  read: (db) => {
    const weeks = new Map((db.prepare("SELECT week, day, saved_ms FROM outlook_weeks").all() as any[]).map((w) => [w.week, w]));
    const base = (week: string) => { const w = weeks.get(week); return w ? { tab: "Outlook" as const, symbol: "SPX", savedMs: w.saved_ms, savedDay: w.day } : null; };
    const out: RecordRow[] = [];
    for (const r of db.prepare("SELECT * FROM outlook_week_windows ORDER BY week, expiry").all() as any[]) {
      const b = base(r.week);
      if (b) out.push({ ...b, kind: "range", set: "windows ahead", name: `range to ${fullDate(r.expiry)}`, lo: r.lo, hi: r.hi, forDay: r.expiry, outcome: r.graded_close == null ? null : closeness(r, r.graded_close).inside ? "inside" : "outside" });
    }
    for (const r of db.prepare("SELECT * FROM outlook_week_levels ORDER BY week, value DESC").all() as any[]) {
      const b = base(r.week);
      if (b) out.push({ ...b, kind: "level", set: "nearest levels", name: recordLevelName({ name: r.name, expiry: r.expiry ?? null }), value: r.value, outcome: r.outcome, reachedDay: r.reached_day, maybe: r.why === "save-day-touch", why: r.why ? whyText(r.why, r.side) : null });
    }
    return out;
  },
};

const intoClose: Source = {
  source: "Into the close",
  read: (db) => (db.prepare("SELECT * FROM into_close_log WHERE rules = ? ORDER BY day").all(INTO_CLOSE_RULES) as any[]).map((r): RangeRow => {
    // The record's own line for this one row: how it counts it is how it is counted here.
    const g = intoCloseRecord([{ day: r.day, savedMs: r.saved_ms, price: r.price, pin: r.pin, move: r.move, close: r.close, gradedMs: r.graded_ms ?? null }]);
    const near = r.price * INTO_CLOSE_NEAR_FRACTION;
    return {
      kind: "range", tab: "Signals", set: "into the close", symbol: "SPX", name: `close near the ${NAME(CLOSE_MAGNET_NAME)}`, savedMs: r.saved_ms, savedDay: r.day, forDay: r.day,
      lo: r.pin == null ? null : r.pin - near, hi: r.pin == null ? null : r.pin + near,
      outcome: g.waiting ? null : g.sessions ? (g.near ? "inside" : "outside") : "not graded",
      why: g.ungraded ? "no close was found in the index's bars" : g.noMagnet ? `no ${levelCalcShort("pin-near-price").toLowerCase()} inside the priced move that day` : null,
    };
  }),
};

const morningRange: Source = {
  source: "0DTE morning range",
  read: (db, nowMs) => (db.prepare("SELECT date_et, first_at, first_json, settle_json FROM odte_map_days WHERE symbol = '$SPX' AND first_at IS NOT NULL ORDER BY date_et").all() as any[]).flatMap((r): RangeRow[] => {
    const m = json(r.first_json), lo = num(m?.range?.low), hi = num(m?.range?.high);
    if (lo == null || hi == null) return [];
    const inside = json(r.settle_json)?.settleInStraddle;
    const known = inside === true || inside === false, over = r.date_et < etDate(nowMs);
    return [{ kind: "range", tab: "Signals", set: "morning priced range", symbol: "SPX", name: "today's priced range", savedMs: r.first_at, savedDay: r.date_et, forDay: r.date_et, lo, hi, outcome: known ? (inside ? "inside" : "outside") : over ? "not graded" : null, why: known || !over ? null : "the settle was not recorded that day" }];
  }),
};

// The morning option levels: their record stores no grade, it grades from the stored minute bars at each read. A finished
// session's answer is kept once it cannot change (every minute is stored, or it is past the time bars are still added), so
// a read loads only the sessions with no kept answer, one at a time, and lets other requests in between.
const optionMemo = new WeakMap<RecordDb, Map<string, { g: OptionSessionTouches; full: boolean }>>();
const BARS_SETTLED_MS = 20 * 86_400_000;
const pause = () => new Promise<void>((r) => { setImmediate(r); });
const optionLevels: Source = {
  source: "Morning ceiling, floor and turning point",
  read: async (db, nowMs) => {
    const memo = optionMemo.get(db) ?? optionMemo.set(db, new Map()).get(db)!;
    const days = (db.prepare("SELECT date_et, first_at, first_json FROM odte_map_days WHERE symbol = '$SPX' AND first_json IS NOT NULL ORDER BY date_et").all() as any[])
      // Only the measure the card uses now: its record never adds the earlier one's days in.
      .map(planOfRow).filter((p): p is NonNullable<ReturnType<typeof planOfRow>> => !!p && p.kind === "oi");
    const load = db.prepare("SELECT t, o, h, l, c FROM index_minute_bars WHERE symbol = '$SPX' AND t >= ? AND t < ? ORDER BY t");
    const out: LevelRow[] = [];
    for (const d of days) {
      const key = `${d.dateEt}|${JSON.stringify(d.plan)}`;
      let kept = memo.get(key);
      if (!kept) {
        const open = sessionOpenMs(d.dateEt) ?? 0, close = sessionCloseMs(d.dateEt) ?? 0;
        const b = sessionsOf((load.all(open, close) as any[]).map((r) => ({ t: r.t, open: r.o, high: r.h, low: r.l, close: r.c }))).get(d.dateEt) ?? [];
        kept = { g: optionSessionTouches(d.dateEt, b, d.plan, nowMs), full: b.length >= (close - open) / 60_000 };
        if (nowMs >= close && (kept.full || nowMs - close > BARS_SETTLED_MS)) memo.set(key, kept);
        await pause();
      }
      const { g, full } = kept;
      for (const k of OPTION_LEVEL_KINDS) {
        const value = k.of(d.plan);
        if (value == null) continue;
        const row = (outcome: LevelOutcome | null, x: Partial<LevelRow> = {}): LevelRow => ({ kind: "level", tab: "Signals", set: "morning levels", symbol: "SPX", name: NAME(k.label), value, savedMs: d.plan.takenAtMs, savedDay: d.dateEt, outcome, reachedDay: null, ...x });
        const t = g.touches?.find((x) => x.keys.includes(k.key));
        if (g.skipped === "session still in progress") out.push(row(null));
        else if (g.skipped != null) out.push(row("not graded", { why: g.skipped.replace(/^\d+ of \d+ /, "too few ") }));
        else if (g.nearKeys?.includes(k.key)) out.push(row("not graded", { why: "at the price when saved" }));
        else if (t) out.push(row(t.outcome === "held" ? "held" : t.outcome === "broke" ? "broke" : "reached", { reachedDay: d.dateEt }));
        // No touch seen: the bars prove it only when every minute is there.
        else out.push(full ? row("not reached") : row("not graded", { maybe: true, why: "some minutes of that session are missing, and it may have been reached in one" }));
      }
    }
    return out;
  },
};

const plays: Source = {
  source: "Play cards",
  read: (db) => (db.prepare("SELECT * FROM play_plans WHERE rules = 1 ORDER BY day, ticker").all() as any[]).map((r): LevelRow => ({
    kind: "level", tab: "Chart", set: "play card triggers", symbol: bare(r.ticker), name: `trigger ${r.side === "up" ? "above" : "below"} the price`, value: r.trigger_px, savedMs: r.read_ms, savedDay: r.day,
    outcome: r.outcome == null ? null : r.outcome === "not graded" ? "not graded" : r.outcome === "not fired" ? "not reached" : "reached",
    reachedDay: r.outcome && r.outcome !== "not graded" && r.outcome !== "not fired" ? r.day : null, why: r.outcome === "not graded" ? "its bars were no longer served when it was graded" : null,
  })),
};

const AREA: Record<string, LevelOutcome> = { through: "broke", "turned back": "held", stayed: "reached", "not reached": "not reached", "not graded": "not graded" };
const areas: Source = {
  source: "Unusual-volume areas",
  read: (db) => (db.prepare("SELECT * FROM volume_area_log WHERE rules = ? ORDER BY day, symbol, low").all(AREA_RECORD_RULES) as any[]).map((r): LevelRow => ({
    kind: "level", tab: "Chart", set: "unusual-volume areas", symbol: bare(r.symbol), name: `area ${r.side} the price, middle`, value: (r.low + r.high) / 2, savedMs: r.saved_ms, savedDay: r.day,
    outcome: r.final === 1 ? AREA[r.outcome] ?? null : null, reachedDay: r.final === 1 && r.touch_ms ? etDate(r.touch_ms) : null, why: r.outcome === "not graded" ? "its bars were no longer served when it was graded" : null,
  })),
};

const PLAN_SET: Record<string, string> = { daily: "Today game plan", weekly: "Week game plan", monthly: "Month game plan", quarterly: "3 Months game plan" };
const gamePlans: Source = {
  source: "Game plans",
  // Plans saved ahead of their window only: one rebuilt later from stored rows is on the plan card, and not here.
  read: (db) => (db.prepare("SELECT view, start_iso, end_iso, label, saved_at, spec_json, grade_json, CASE WHEN json_valid(plan_json) THEN json_extract(plan_json, '$.levelsFrom') END AS plan_from FROM game_plans WHERE kind = 'saved' ORDER BY end_iso").all() as any[]).flatMap((r): RecordRow[] => {
    const s = json(r.spec_json), g = json(r.grade_json);
    // The week a plan belongs to is its first session's, not the evening it was saved on.
    const b = { tab: "Models" as const, set: PLAN_SET[r.view] ?? r.view, symbol: "SPX", savedMs: r.saved_at, savedDay: r.start_iso };
    const out: RecordRow[] = [];
    // Named by where the plan read them; an earlier plan kept that only in the plan itself. With neither, no calculation is named.
    const from = s?.levelsFrom ?? r.plan_from, W = typeof from === "string" && from ? planWallNames({ levelsFrom: from }) : null;
    for (const [id, name] of [["breakout", W ? NAME(W.up) : "level above"], ["breakdown", W ? NAME(W.down) : "level below"]] as const) {
      const value = num(s?.[id]?.level);
      if (value == null) continue;
      const mark = g?.[id]?.mark;
      out.push({ ...b, kind: "level", name, value, reachedDay: null, outcome: !g ? null : mark === true ? "reached" : mark === false ? "not reached" : "not graded", why: g && mark == null ? g?.[id]?.why ?? "not graded by its own record" : null });
    }
    for (const [id, key, name] of [["inner", "close_inner", "inner range"], ["outer", "close_outer", "outer range"]] as const) {
      const lo = num(s?.[id]?.lo), hi = num(s?.[id]?.hi);
      if (lo == null || hi == null) continue;
      const mark = g?.[key]?.mark;
      // The two ranges are priced to hold different shares of closes: two sources, never one rate.
      out.push({ ...b, set: `${b.set}, ${name}`, kind: "range", name, lo, hi, forDay: r.end_iso, outcome: !g ? null : mark === true ? "inside" : mark === false ? "outside" : "not graded", why: g && mark == null ? "not graded by its own record" : null });
    }
    return out;
  }),
};

const SPLIT = "a split or a bad bar on its date";
const projections: Source = {
  source: "Ticker projection bands",
  read: (db) => (db.prepare("SELECT * FROM stock_projection_log WHERE rules = ? ORDER BY day, symbol, horizon").all(PROJECTION_RECORD_RULES) as any[]).map((r): RangeRow => ({
    kind: "range", tab: "Models", set: "ticker bands, middle half", symbol: bare(r.symbol), name: `middle half, ${fullDate(r.target_date)}`, savedMs: r.saved_ms, savedDay: r.day, forDay: r.target_date, lo: r.q25, hi: r.q75,
    outcome: r.graded_ms == null ? null : r.in50 == null ? "not graded" : r.in50 ? "inside" : "outside", why: r.graded_ms != null && r.in50 == null ? SPLIT : null,
  })),
};
const engine: Source = {
  source: "Physics engine ranges",
  read: (db) => (db.prepare("SELECT * FROM engine_forecast_log WHERE rules = ? ORDER BY anchor_date, horizon").all(ENGINE_RULES_VERSION) as any[]).map((r): RangeRow => ({
    kind: "range", tab: "Models", set: "physics engine, middle 80%", symbol: bare(r.symbol), name: `middle 80%, ${fullDate(r.target_date)}`, savedMs: r.saved_ms, savedDay: r.anchor_date, forDay: r.target_date, lo: r.q10, hi: r.q90,
    outcome: r.graded_ms == null ? null : r.in80 == null ? "not graded" : r.in80 ? "inside" : "outside", why: r.graded_ms != null && r.in80 == null ? "not graded by its own record" : null,
  })),
};

const picker: Source = {
  source: "Trade Desk picker",
  read: (db) => (db.prepare("SELECT * FROM moc_plays WHERE rules = ? ORDER BY day").all(MOC_RULES_VERSION) as any[]).map((r): LevelRow => {
    const none = r.outcome === "not gradable" || r.outcome === "not graded";
    return {
      kind: "level", tab: "Trade Desk", set: "picker triggers", symbol: "SPX", name: "picker trigger", value: r.entry, savedMs: r.saved_ms, savedDay: r.day,
      outcome: r.outcome == null ? null : none ? "not graded" : r.outcome === "not triggered" ? "not reached" : "reached", reachedDay: r.outcome && !none && r.outcome !== "not triggered" ? r.day : null,
      why: r.outcome === "not gradable" ? "its trigger was not a price ahead of the market" : none ? "no bars for that session" : null,
    };
  }),
};

const mornings: Source = { source: "Morning reads of the banner, the maps and the pivot card", read: (db) => readMorningRows(db) };

export const SOURCES: readonly Source[] = [optionLevels, morningRange, intoClose, outlook, plays, areas, gamePlans, projections, engine, picker, mornings];

export async function readRecordRows(db: RecordDb, nowMs: number): Promise<{ rows: RecordRow[]; unread: Array<{ source: string; why: string }> }> {
  const rows: RecordRow[] = [], unread: Array<{ source: string; why: string }> = [];
  for (const s of SOURCES) {
    try { for (const r of await s.read(db, nowMs)) rows.push(r); }
    catch (e: any) {
      const m = String(e?.message ?? e);
      unread.push({ source: s.source, why: /no such table/i.test(m) ? "its table has not been made yet" : m.slice(0, 80) });
    }
  }
  return { rows, unread };
}
