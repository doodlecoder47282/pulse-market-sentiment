// server/intoCloseRecord.ts
//
// "Into the close" (rules: shared/intoClose.ts). Two jobs:
//   1. The move options price for the time left, read from today's expiry, for the Trade Desk brief's gate
//      (shared/mocPlay.ts timeLeftGate). The same number the Signals card's SNIPR uses: the map's
//      range.straddle, which is the forward's expectedMove.straddle.
//   2. One row a session: 30 minutes before the close the magnet (today's pin level), the price and the
//      priced move are saved; after the close the row gets the session's close from the index's 5-minute
//      bars. The card prints counts from these rows and no rate until there are 30 sessions.
// Schwab data only. Off in the demo edition. Read-only: no message, no order.

import { sqlite } from "./storage";
import { editionFromEnv } from "../shared/edition";
import { etDate } from "../shared/exchangeCalendar";
import { playGradeDue, playTooOld } from "../shared/playRecord";
import { PREOPEN_FRESH_MS } from "../shared/todayPlan";
import { composeOdteMap } from "../shared/odteMap";
import { closeFromBars, intoCloseRecord, intoCloseRowFrom, intoCloseSaveDue, INTO_CLOSE_RULES, type IntoCloseRecord, type IntoCloseRow } from "../shared/intoClose";

const SYMBOL = "$SPX";
let ready = false;
try {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS into_close_log (
      day TEXT NOT NULL,            -- the session (New York date)
      rules INTEGER NOT NULL,
      saved_ms INTEGER NOT NULL,
      expiry TEXT,
      price REAL NOT NULL,          -- the index when saved
      pin REAL,                     -- today's pin level then; NULL when the map named none
      move REAL,                    -- the at-the-money call and put together then; NULL when not read
      close REAL,                   -- the session's close; NULL until graded
      graded_ms INTEGER,
      PRIMARY KEY (day, rules)
    );
  `);
  ready = true;
} catch (e) {
  console.warn("[intoClose] init failed:", (e as Error).message);
}

type DbRow = { day: string; saved_ms: number; price: number; pin: number | null; move: number | null; close: number | null; graded_ms: number | null };
// graded_ms is carried: a row with graded_ms set and no close was given up on (no close in the bars), not waiting.
const rowOf = (r: DbRow): IntoCloseRow => ({ day: r.day, savedMs: r.saved_ms, price: r.price, pin: r.pin, move: r.move, close: r.close, gradedMs: r.graded_ms ?? null });

export interface PricedMoveNow { move: number | null; why: string | null; price: number | null; pin: number | null; expiry: string | null; current: boolean; /** When the option data behind the move was read (epoch ms); null when the chain carried no receive time ("read time not known"). */ readMs: number | null }

/**
 * The move options price for the time left, from today's expiry, and the pin level beside it. `move` is null
 * with the reason when it cannot be trusted: option data unavailable, a held copy after a failed refresh,
 * the session closed, a pre-open read older than 30 minutes, an expiry that is not today's, or one leg unquoted.
 */
export async function pricedMoveNow(nowMs: number = Date.now()): Promise<PricedMoveNow> {
  const none = (why: string): PricedMoveNow => ({ move: null, why, price: null, pin: null, expiry: null, current: false, readMs: null });
  try {
    const { buildOdteForward } = await import("./odteForward");
    const f = await buildOdteForward(SYMBOL, nowMs);
    if (f.status !== 200) return none("the option data is unavailable");
    const b: any = f.body;
    // The pin is read from the composed map, so the saved row and the card can never name different strikes.
    const map = composeOdteMap(b, { edition: editionFromEnv() });
    const pin = map.dataState === "no_gex" ? null : map.landmarks.pin;
    const base = { price: Number.isFinite(b.spot) && b.spot > 0 ? b.spot : null, pin: typeof pin === "number" && Number.isFinite(pin) ? pin : null, expiry: b.expiry ?? null, readMs: Number.isFinite(b.chainReceivedAtMs) ? Number(b.chainReceivedAtMs) : null }; // null: the brief says "read time not known"
    const off = (why: string): PricedMoveNow => ({ ...base, move: null, why, current: false });
    if (b.chainStale === true) return off("the option data is a held copy after a failed refresh");
    if (b.session?.state === "closed") return off("the session has closed");
    if (b.session?.state === "preopen" && !(Number.isFinite(b.chainReceivedAtMs) && nowMs - b.chainReceivedAtMs <= PREOPEN_FRESH_MS)) return off("the pre-open option data is the last session's");
    if (b.expiry !== etDate(nowMs)) return off("the nearest expiry is not today's");
    const move = Number(map.range.straddle);
    if (!(Number.isFinite(move) && move > 0)) return { ...base, move: null, why: "the at-the-money call and put were not both quoted", current: true };
    return { ...base, move, why: null, current: true };
  } catch (e: any) {
    return none(`the option data could not be read${e?.message ? `: ${String(e.message).slice(0, 80)}` : ""}`);
  }
}

/** Save today's row, once, in the ten minutes from 30 minutes before the close. Never throws. */
export async function saveIntoClose(nowMs: number = Date.now()): Promise<{ ok: boolean; why: string }> {
  if (!ready || editionFromEnv() === "demo") return { ok: false, why: "not kept in this edition" };
  try {
    if (!intoCloseSaveDue(nowMs)) return { ok: false, why: "outside the save window" };
    const day = etDate(nowMs);
    if (sqlite.prepare("SELECT 1 FROM into_close_log WHERE day = ? AND rules = ?").get(day, INTO_CLOSE_RULES)) return { ok: false, why: "already saved" };
    const m = await pricedMoveNow(nowMs);
    // The pin is a gamma level: it needs the priced map. A read that is current but names no pin is still saved.
    const { row, why } = intoCloseRowFrom({ price: m.price, pin: m.pin, move: m.move, current: m.current, expiry: m.expiry }, nowMs);
    if (!row) return { ok: false, why };
    sqlite.prepare("INSERT OR IGNORE INTO into_close_log (day, rules, saved_ms, expiry, price, pin, move) VALUES (?,?,?,?,?,?,?)").run(row.day, INTO_CLOSE_RULES, row.savedMs, m.expiry, row.price, row.pin, row.move);
    return { ok: true, why: "saved" };
  } catch (e: any) {
    return { ok: false, why: String(e?.message ?? e) };
  }
}

let _lastGradeMs = 0;
/** Give each saved row its session's close once the session has settled. At most one bar request every ten minutes. Never throws. */
export async function gradeIntoClose(nowMs: number = Date.now()): Promise<void> {
  if (!ready) return;
  try {
    const due = (sqlite.prepare("SELECT * FROM into_close_log WHERE rules = ? AND graded_ms IS NULL ORDER BY day").all(INTO_CLOSE_RULES) as DbRow[]).filter((r) => playGradeDue(r.day, nowMs));
    if (!due.length || nowMs - _lastGradeMs < 10 * 60_000) return;
    _lastGradeMs = nowMs;
    const { getPriceHistory } = await import("./schwab");
    const resp: any = await getPriceHistory(SYMBOL, "day", 10, "minute", 5);
    const dataMs = typeof resp?.asOfMs === "number" ? resp.asOfMs : 0;
    const bars = (resp?.candles ?? []).map((c: any) => ({ t: Math.floor(Number(c.datetime) / 1000), close: Number(c.close) }));
    const set = sqlite.prepare("UPDATE into_close_log SET close = ?, graded_ms = ? WHERE day = ? AND rules = ? AND graded_ms IS NULL");
    for (const r of due) {
      if (!playGradeDue(r.day, dataMs)) continue; // the bars must have been read after that session settled
      const close = closeFromBars(bars, r.day);
      if (close != null) set.run(close, nowMs, r.day, INTO_CLOSE_RULES);
      else if (playTooOld(r.day, nowMs)) set.run(null, nowMs, r.day, INTO_CLOSE_RULES); // closed without a close: never counted
    }
  } catch { /* next time */ }
}

export interface IntoCloseView { today: IntoCloseRow | null; previous: IntoCloseRow | null; record: IntoCloseRecord; kept: boolean }

/** Today's row, the last graded row before today, and the record. The demo edition keeps none and says so. */
export function intoCloseView(nowMs: number = Date.now()): IntoCloseView {
  const empty: IntoCloseView = { today: null, previous: null, record: intoCloseRecord([]), kept: false };
  if (!ready || editionFromEnv() === "demo") return empty;
  try {
    const rows = (sqlite.prepare("SELECT * FROM into_close_log WHERE rules = ? ORDER BY day").all(INTO_CLOSE_RULES) as DbRow[]).map(rowOf);
    const day = etDate(nowMs);
    const earlier = rows.filter((r) => r.day < day && r.close != null);
    return { today: rows.find((r) => r.day === day) ?? null, previous: earlier.length ? earlier[earlier.length - 1] : null, record: intoCloseRecord(rows), kept: true };
  } catch { return { ...empty, kept: true }; }
}

let timer: ReturnType<typeof setInterval> | null = null;
/** Once a minute: save in the window, grade after the close. */
export function startIntoCloseRecord(): void {
  if (timer || !ready || editionFromEnv() === "demo") return;
  timer = setInterval(() => {
    const now = Date.now();
    if (intoCloseSaveDue(now)) void saveIntoClose(now).then((r) => { if (r.ok) console.log(`[intoClose] row saved ${etDate(now)}`); });
    void gradeIntoClose(now);
  }, 60_000);
  timer.unref?.();
}
