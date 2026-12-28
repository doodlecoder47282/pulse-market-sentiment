// server/morningReads.ts
//
// The store and timer of the morning reads (rules: shared/morningReads.ts). Once a trading day at 9:45 AM ET it asks the
// cards' own routes, in process, for the replies they draw and saves their levels; later it grades them from the stored
// 1-minute bars. Costs a morning: the four replies (an option chain is asked for only when no fresh one is held); the levels by horizon
// and the dark pool levels come from copies already held; when finished daily bars of SPY are not, one daily-bar request. Then
// after a close with ungraded rows one 1-minute-bar request a symbol. Read-only data: no message, no order. Off in the
// sample edition. The store takes the database it is given, so the tests run it in memory.
import { editionFromEnv } from "../shared/edition";
import { etDate, sessionCloseMs, sessionOpenMs } from "../shared/exchangeCalendar";
import type { IntraBar } from "../shared/levelBoard";
import { SETTLE_MARGIN_MS } from "../shared/outlookWindowRecord";
import {
  MORNING_CARDS, MORNING_RULE, firstMorning, gradeMorning, morningCard, morningCardView, morningRow, morningSaveOf, morningWindow, nextMorningLookMs,
  darkNeedsBars, type HeldDark, type MorningCard, type MorningCardId, type MorningReply, type StoredMorning,
} from "../shared/morningReads";
import type { LevelRow } from "../shared/weeklyRecord";
import { WEEKS_RULE } from "../shared/modelsRecord";
import type { RecordDb } from "./modelsRecord";

const DDL = `
  CREATE TABLE IF NOT EXISTS morning_reads_start (id INTEGER PRIMARY KEY CHECK (id = 1), since TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS morning_reads (
    day TEXT NOT NULL,             -- the session it was saved in (New York date)
    card TEXT NOT NULL,            -- a MorningCardId (shared/morningReads.ts)
    saved_ms INTEGER NOT NULL,
    data_ms INTEGER NOT NULL,      -- when the option data behind it was produced
    spot REAL NOT NULL,
    PRIMARY KEY (day, card)
  );
  CREATE TABLE IF NOT EXISTS morning_read_levels (
    day TEXT NOT NULL, card TEXT NOT NULL,
    level TEXT NOT NULL,           -- the calculation's id, or the pivot card's code; its name is looked up when read
    price REAL NOT NULL,
    outcome TEXT, touched_ms INTEGER, maybe INTEGER NOT NULL DEFAULT 0, why TEXT,
    PRIMARY KEY (day, card, level)
  );
  CREATE TABLE IF NOT EXISTS morning_card_start (card TEXT PRIMARY KEY, since TEXT NOT NULL);
`;
/** The cards recorded since the first start; one added later starts on its own first morning, so the earlier ones are not misses. */
const FIRST_CARDS: readonly MorningCardId[] = ["banner", "map12", "heat", "pivot"];

/** Every saved level in the weekly record's shape (server/weeklyRecordRows.ts reads it too). */
export function readMorningRows(db: RecordDb, card?: MorningCardId): LevelRow[] {
  const rows = db.prepare(`SELECT l.day, l.card, r.saved_ms AS savedMs, l.level AS key, l.price, l.outcome, l.maybe, l.why
    FROM morning_read_levels l JOIN morning_reads r ON r.day = l.day AND r.card = l.card ${card ? "WHERE l.card = ?" : ""} ORDER BY l.day, l.card, l.price DESC`).all(...(card ? [card] : [])) as any[];
  return rows.map((r) => morningRow({ ...r, maybe: r.maybe === 1 } as StoredMorning));
}

export function createMorningReads(db: RecordDb) {
  db.exec(DDL);
  // Added after the table's first form, in place: the trade date of FINRA's file, for the dark pool levels.
  if (!(db.prepare("PRAGMA table_info(morning_reads)").all() as Array<{ name: string }>).some((c) => c.name === "file_day")) db.exec("ALTER TABLE morning_reads ADD COLUMN file_day TEXT");
  const once = <T>(work: () => T): T => { db.exec("BEGIN"); try { const x = work(); db.exec("COMMIT"); return x; } catch (e) { db.exec("ROLLBACK"); throw e; } };

  /** Keeps the first morning this record could save; a later start never moves it. */
  const begin = (nowMs: number): void => { db.prepare("INSERT OR IGNORE INTO morning_reads_start (id, since) VALUES (1, ?)").run(firstMorning(nowMs));
    const old = (db.prepare("SELECT since FROM morning_reads_start WHERE id = 1").get() as { since: string }).since;
    for (const c of MORNING_CARDS) db.prepare("INSERT OR IGNORE INTO morning_card_start (card, since) VALUES (?, ?)").run(c.id, FIRST_CARDS.includes(c.id) ? old : firstMorning(nowMs));
  };
  const since = (card: MorningCardId): string | null => (db.prepare("SELECT since FROM morning_card_start WHERE card = ?").get(card) as { since: string } | undefined)?.since ?? null;

  /** The cards still to save this morning; none outside the save time. */
  function due(nowMs: number): MorningCard[] {
    if (morningWindow(nowMs) !== "open") return [];
    const have = new Set((db.prepare("SELECT card FROM morning_reads WHERE day = ?").all(etDate(nowMs)) as Array<{ card: string }>).map((r) => r.card));
    return MORNING_CARDS.filter((c) => !have.has(c.id));
  }

  /** Saves one card's reply, once a day. `nowMs` is the clock with the reply in hand. Returns why nothing was saved, or null. */
  function save(id: MorningCardId, reply: unknown, nowMs: number): string | null {
    const t = morningSaveOf(id, reply, nowMs);
    if (!t.ok) return t.why;
    const day = etDate(nowMs);
    return once(() => {
      const r = db.prepare("INSERT OR IGNORE INTO morning_reads (day, card, saved_ms, data_ms, spot, file_day) VALUES (?,?,?,?,?,?)").run(day, id, nowMs, t.save.dataMs, t.save.spot, t.save.fileDay ?? null);
      if (!Number(r.changes)) return "already saved this morning";
      const ins = db.prepare("INSERT OR IGNORE INTO morning_read_levels (day, card, level, price) VALUES (?,?,?,?)");
      for (const l of t.save.levels) ins.run(day, id, l.key, l.price);
      return null;
    });
  }

  const openMornings = () => db.prepare("SELECT DISTINCT r.day, r.card, r.saved_ms AS savedMs FROM morning_reads r JOIN morning_read_levels l ON l.day = r.day AND l.card = r.card WHERE l.outcome IS NULL ORDER BY r.day").all() as Array<{ day: string; card: MorningCardId; savedMs: number }>;
  /** The bar symbols with a morning whose session has closed and settled, and is not graded. */
  const gradeDue = (nowMs: number): string[] => [...new Set(openMornings().filter((m) => nowMs >= (sessionCloseMs(m.day) ?? Infinity) + SETTLE_MARGIN_MS).map((m) => morningCard(m.card).bars))];

  /** Grades every open morning its stored bars can answer for. A grade is final. Returns the levels graded. */
  function grade(nowMs: number): number {
    let n = 0;
    for (const m of openMornings()) {
      const open = sessionOpenMs(m.day), close = sessionCloseMs(m.day);
      if (open == null || close == null || nowMs < close + SETTLE_MARGIN_MS) continue;
      const bars = (db.prepare("SELECT t, o, h, l, c FROM index_minute_bars WHERE symbol = ? AND t >= ? AND t < ? ORDER BY t").all(morningCard(m.card).bars, open, close) as any[])
        .map((b): IntraBar => ({ t: b.t, open: b.o, high: b.h, low: b.l, close: b.c }));
      const levels = db.prepare("SELECT level AS key, price FROM morning_read_levels WHERE day = ? AND card = ?").all(m.day, m.card) as Array<{ key: string; price: number }>;
      const g = gradeMorning(m.day, m.savedMs, levels, bars, nowMs);
      if (!g) continue;
      n += once(() => {
        const up = db.prepare("UPDATE morning_read_levels SET outcome = ?, touched_ms = ?, maybe = ?, why = ? WHERE day = ? AND card = ? AND level = ? AND outcome IS NULL");
        let k = 0;
        for (const [key, x] of g) k += Number(up.run(x.outcome, x.touchedMs, x.maybe ? 1 : 0, x.why, m.day, m.card, key).changes);
        return k;
      });
    }
    return n;
  }

  const latest = (id: MorningCardId) => (db.prepare("SELECT saved_ms AS savedMs, data_ms AS dataMs, file_day AS fileDay FROM morning_reads WHERE card = ? ORDER BY day DESC LIMIT 1").get(id) as { savedMs: number; dataMs: number; fileDay: string | null } | undefined) ?? null;
  /** What the cards' Details say. */
  function reply(nowMs: number): MorningReply {
    return { state: "ok", reason: null, rule: MORNING_RULE, cards: Object.fromEntries(MORNING_CARDS.map((c) => [c.id, morningCardView(c.id, readMorningRows(db, c.id), { since: since(c.id), nowMs, latest: latest(c.id) })])) };
  }
  return { begin, since, due, save, gradeDue, grade, reply };
}
export type MorningReads = ReturnType<typeof createMorningReads>;

/** One pass over the cards still due, one after another. `clock` is read after each reply: the save's own time. */
export async function takeMorning(store: Pick<MorningReads, "due" | "save">, ask: (path: string) => Promise<unknown>, clock: () => number, say: (line: string) => void = () => {}): Promise<number> {
  let saved = 0;
  for (const c of store.due(clock())) {
    let got: unknown = null;
    try { got = await ask(c.path); } catch { /* said below as no answer */ }
    const why = store.save(c.id, got, clock());
    if (why == null) saved++; else say(`${c.set}: ${why}`);
  }
  return saved;
}

const isDemo = () => editionFromEnv() === "demo";
export const MORNING_OFF = "the sample edition saves nothing";
let made: MorningReads | null = null;
async function store(): Promise<MorningReads> {
  if (made) return made;
  const { sqlite } = await import("./storage");
  made = createMorningReads(sqlite as any);
  made.begin(Date.now());
  return made;
}

const GRADE_EVERY_MS = 3 * 3_600_000;
let lastGrade = 0, grading: Promise<void> | null = null;
/** Asks for the bars of the symbols due, at most every three hours, then grades. */
function gradeWhenDue(s: MorningReads, nowMs: number): void {
  if (grading || nowMs - lastGrade < GRADE_EVERY_MS) return;
  const symbols = s.gradeDue(nowMs);
  if (!symbols.length) return;
  lastGrade = nowMs;
  grading = (async () => {
    const { schwabRequestContext } = await import("./schwab");
    const { storeMinuteBars } = await import("./protocolReplay");
    await schwabRequestContext.run({ interactive: false, route: "morning-reads" }, async () => {
      for (const x of symbols) { const note = await storeMinuteBars(x, nowMs); if (note) console.warn(`[morningReads] ${x}: ${note}`); }
    });
    s.grade(Date.now());
  })().catch((e: any) => console.warn(`[morningReads] not graded: ${e?.message ?? e}`)).finally(() => { grading = null; });
}

export async function getMorningReads(nowMs: number = Date.now()): Promise<MorningReply> {
  if (isDemo()) return { state: "off", reason: MORNING_OFF, rule: MORNING_RULE, cards: Object.fromEntries(MORNING_CARDS.map((c) => [c.id, morningCardView(c.id, [], { since: null, nowMs, off: MORNING_OFF })])), weeks13: { line: `Record of this path: not kept, because ${MORNING_OFF}.`, rule: WEEKS_RULE } };
  const s = await store();
  try { gradeWhenDue(s, nowMs); } catch { /* graded at a later look */ }
  const out = s.reply(nowMs);
  try { const { weeksRecord } = await import("./weeklyRecord"); out.weeks13 = weeksRecord(nowMs); } catch (e: any) { console.warn(`[morningReads] 13-week path: ${e?.message ?? e}`); }
  return out;
}

/**
 * The dark pool levels from what is held, asking for SPY's daily bars when they are the one thing missing: at most one
 * request a day. `asked` holds the day it was made, whatever came back.
 */
export async function darkMorning(read: () => Promise<HeldDark>, askBars: () => Promise<unknown>, asked: { day: string }, clock: () => number): Promise<HeldDark> {
  const first = await read(), now = clock(), day = etDate(now);
  if (asked.day === day || !darkNeedsBars(first, now)) return first;
  asked.day = day;
  try { await askBars(); } catch { /* the reason is said by the read below */ }
  return read();
}
const barsAsked = { day: "" };

/** What a card saves from: its own route, or copies already held. The dark pool levels may ask for one daily-bar reply. */
async function askFor(path: string): Promise<unknown> {
  if (path === "held:dark") {
    const { heldDark } = await import("./activeFlow");
    // Runs inside the recorder's background context, so it waits behind the screens and is counted under this caller
    // (/api/schwab/diag requestsByCaller).
    return darkMorning(heldDark, async function morningDarkBars() {
      console.log("[morningReads] SPY daily bars were not held: asked for once");
      return (await import("./schwab")).getPriceHistory("SPY", "month", 2, "daily", 1);
    }, barsAsked, Date.now);
  }
  if (path.startsWith("held:")) return (await import("./levelHorizons")).heldHorizon(path.slice(5) as "day" | "week" | "year");
  return (await import("./internalApi")).internalJson(path, { timeoutMs: 60_000 });
}

let timer: ReturnType<typeof setTimeout> | null = null;
let logged = "";
async function look(): Promise<number> {
  const s = await store();
  if (s.due(Date.now()).length) {
    const { schwabRequestContext } = await import("./schwab");
    await schwabRequestContext.run({ interactive: false, route: "morning-reads" }, () => takeMorning(s, askFor, Date.now, (line) => {
      const k = `${etDate()}|${line}`;
      if (logged !== k) { logged = k; console.log(`[morningReads] ${line}`); }
    }));
  } else gradeWhenDue(s, Date.now());
  // The 13-week path, once a week, out of the Models build already made: never starts one.
  try { await (await import("./weeklyRecord")).saveWeeks(Date.now()); } catch { /* a later look this week saves it */ }
  return nextMorningLookMs(Date.now(), s.due(Date.now()).length > 0);
}
/** Runs with the server, so a morning is saved with no screen open. */
export function startMorningReads(): void {
  if (timer || isDemo()) return;
  const next = (ms: number) => { timer = setTimeout(() => { look().catch((e: any) => { console.warn(`[morningReads] ${e?.message ?? e}`); return 60_000; }).then(next); }, ms); timer.unref?.(); };
  next(5_000);
}
