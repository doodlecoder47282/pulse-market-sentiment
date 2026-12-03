// server/tickerLean.ts
//
// The direction call for one ticker, composed on the server so that what is shown and what is saved for the
// record are the same thing (rules, weights and wording: shared/tickerLean.ts). Inputs come from builders
// the Chart tab already runs: the chart context (settled closes, today's change, SPY), the gamma map, this
// week's priced range, one quote each for the ticker's volume and the fear gauge. Option flow does not vote
// yet: its scan is the largest request a ticker view makes and is cached only inside its own route.
// The first call of a regular session (from 9:45 AM ET, price under five minutes old) is saved and graded
// against the next session's close. Off in the demo edition. Read-only: no order, no message.

import { sqlite } from "./storage";
import { editionFromEnv } from "../shared/edition";
import { etDate, isRegularSessionOpen, nextTradingDay, sessionCloseMs, sessionOpenMs } from "../shared/exchangeCalendar";
import { tickerSpelling, hasListedOptions } from "../shared/tickerFlow";
import { barDay } from "../shared/outlookRecord";
import { livePlayRead, playGradeDue } from "../shared/playRecord";
import { gradeLean, summarizeLeans, tickerLean, LEAN_GIVE_UP_DAYS, type Lean, type LeanInput, type LeanOutcome } from "../shared/tickerLean";
import { historyRead, pastCalls, type HistoryRead, type PastCall } from "../shared/leanHistory";
import { getOptionChainLadder, getPriceHistory, getQuotes } from "./schwab";
import { settledDailyHistory } from "./settledHistory";
import { buildThermalHeatmap } from "./thermalHeatmap";
import { buildTickerContext } from "./tickerContext";

sqlite.exec(`
  CREATE TABLE IF NOT EXISTS lean_calls (
    ticker TEXT NOT NULL,
    day TEXT NOT NULL,
    read_ms INTEGER NOT NULL,
    spot REAL NOT NULL,
    score INTEGER NOT NULL,
    direction TEXT NOT NULL,
    grade TEXT,
    rules INTEGER NOT NULL DEFAULT 1,
    next_close REAL,
    outcome TEXT,
    PRIMARY KEY (ticker, day)
  );
`);
/** Bumped when the rules or weights change, so a record is never read across two rule sets. */
export const LEAN_RULES_VERSION = 1;
const KEY_OK = /^\$?[A-Z][A-Z0-9.\/]{0,9}$/;
const TTL_MS = 60_000;
const _cache = new Map<string, { ts: number; body: TickerLeanResponse }>();

export interface TickerLeanResponse {
  state: "ok" | "demo" | "unavailable";
  symbol: string; reason: string | null;
  spot: number | null; priceTimeMs: number | null;
  lean: Lean | null;
  saved: { readMs: number; spot: number; score: number; direction: string; grade: string | null; outcome: LeanOutcome | null } | null;
  record: { ticker: string; all: string } | null;
  /** What the price-based part of the call has done on this ticker's past sessions; null when the history could not be read. */
  history: (HistoryRead & { priceScore: number; priceDirection: "up" | "down" | "none" }) | null;
}

// Past calls per ticker, held for the New York day: ten years of closes do not change during a session.
const _past = new Map<string, { day: string; calls: PastCall[]; years: number }>();
async function pastFor(key: string, today: string, nowMs: number): Promise<{ calls: PastCall[]; years: number } | null> {
  const hit = _past.get(key);
  if (hit && hit.day === today) return hit;
  const series = async (sym: string) => {
    const h: any = await settledDailyHistory(sym, "year", 10, nowMs);
    const out: Array<{ day: string; close: number }> = [];
    for (const c of h?.candles ?? []) { const cl = Number(c?.close), t = Number(c?.datetime); if (cl > 0 && Number.isFinite(t)) { const day = barDay(Math.floor(t / 1000)); if (day < today) out.push({ day, close: cl }); } }
    return out;
  };
  const mine = await series(key);
  if (mine.length < 300) return null;
  const toMap = (xs: Array<{ day: string; close: number }>) => Object.fromEntries(xs.map((x) => [x.day, x.close]));
  const spy = key === "SPY" ? toMap(mine) : toMap(await series("SPY"));
  const vix = toMap(await series("$VIX"));
  const v = { day: today, calls: pastCalls(mine, spy, vix, key === "SPY" || key === "QQQ" || key === "$SPX"), years: mine.length / 252 };
  _past.set(key, v);
  if (_past.size > 150) _past.delete(_past.keys().next().value as string);
  return v;
}

type Row = { ticker: string; day: string; read_ms: number; spot: number; score: number; direction: "up" | "down" | "none"; grade: string | null; outcome: LeanOutcome | null };
const rows = (key: string | null): Row[] => (key == null
  ? sqlite.prepare("SELECT * FROM lean_calls WHERE rules = ? ORDER BY day").all(LEAN_RULES_VERSION)
  : sqlite.prepare("SELECT * FROM lean_calls WHERE rules = ? AND ticker = ? ORDER BY day").all(LEAN_RULES_VERSION, key)) as Row[];

/** Grades this ticker's calls whose next session has closed, from daily bars read after that close settled. */
async function gradeDue(key: string, nowMs: number): Promise<void> {
  const open = (sqlite.prepare("SELECT * FROM lean_calls WHERE ticker = ? AND outcome IS NULL AND direction != 'none'").all(key) as Row[])
    .filter((r) => playGradeDue(nextTradingDay(r.day), nowMs));
  if (!open.length) return;
  const resp: any = await getPriceHistory(key, "month", 1, "daily", 1);
  const dataMs = typeof resp?.asOfMs === "number" ? resp.asOfMs : 0;
  const byDay = new Map<string, number>();
  for (const c of resp?.candles ?? []) { const cl = Number(c?.close), t = Number(c?.datetime); if (cl > 0 && Number.isFinite(t)) byDay.set(barDay(Math.floor(t / 1000)), cl); }
  const set = sqlite.prepare("UPDATE lean_calls SET next_close = ?, outcome = ? WHERE ticker = ? AND day = ? AND outcome IS NULL");
  for (const r of open) {
    const nd = nextTradingDay(r.day), close = byDay.get(nd);
    // The bars must have been read after that session settled; a running bar is never a grade.
    if (close == null || !playGradeDue(nd, dataMs)) {
      // Past the window the bars are asked for: said as that, never left waiting.
      if (nowMs - r.read_ms > LEAN_GIVE_UP_DAYS * 86_400_000) set.run(null, "not graded", key, r.day);
      continue;
    }
    set.run(close, gradeLean(r.direction as "up" | "down", r.spot, close), key, r.day);
  }
}

/** A ticker opened once would never be graded: each read also grades up to two other tickers with a call due, at most once every ten minutes. */
let _lastSweepMs = 0;
async function sweepOthers(except: string, nowMs: number): Promise<void> {
  if (nowMs - _lastSweepMs < 10 * 60_000) return;
  _lastSweepMs = nowMs;
  try {
    const due = (sqlite.prepare("SELECT DISTINCT ticker, day FROM lean_calls WHERE outcome IS NULL AND direction != 'none' AND ticker != ? ORDER BY day").all(except) as { ticker: string; day: string }[]).filter((r) => playGradeDue(nextTradingDay(r.day), nowMs));
    for (const t of Array.from(new Set(due.map((r) => r.ticker))).slice(0, 2)) { try { await gradeDue(t, nowMs); } catch { /* next sweep */ } }
  } catch { /* never into the read */ }
}

export async function buildTickerLean(raw: string, nowMs: number = Date.now()): Promise<TickerLeanResponse> {
  const key = tickerSpelling(raw);
  const none = (state: TickerLeanResponse["state"], reason: string): TickerLeanResponse => ({ state, symbol: key, reason, spot: null, priceTimeMs: null, lean: null, saved: null, record: null, history: null });
  if (editionFromEnv() === "demo") return none("demo", "the demo edition's prices are made up");
  if (!KEY_OK.test(key)) return none("unavailable", "not a ticker this can read");
  const hit = _cache.get(key);
  if (hit && nowMs - hit.ts < TTL_MS) return hit.body;

  const ctx = await buildTickerContext(key, nowMs);
  if (ctx.state !== "ok" || ctx.spot == null) return none("unavailable", ctx.reason ?? "no price for the ticker just now");
  const spot = ctx.spot;

  // Settled closes and volumes (the held three-month history the context already asked for).
  const closes: number[] = [], vols: number[] = [];
  try {
    const h: any = await settledDailyHistory(key, "month", 3, nowMs);
    for (const c of h?.candles ?? []) {
      const cl = Number(c?.close), t = Number(c?.datetime);
      if (!(cl > 0) || !Number.isFinite(t) || barDay(Math.floor(t / 1000)) >= (ctx.priceDay ?? "9999")) continue;
      closes.push(cl); vols.push(Number(c?.volume) > 0 ? Number(c.volume) : NaN);
    }
  } catch { /* the votes that need closes say so */ }

  let volumeWhy: string | null = null;
  let todayPct: number | null = null, volumePace: number | null = null, marketPct: number | null = null, vixPct: number | null = null;
  try {
    const qs = await getQuotes([key, "SPY", "$VIX"]);
    const q = (k: string): any => qs.find((x: any) => tickerSpelling(String(x?.symbol ?? "")) === k);
    const mine = q(key);
    const prev = closes.length ? closes[closes.length - 1] : null;
    if (prev) todayPct = (spot / prev - 1) * 100;
    const today = etDate(nowMs);
    const open = sessionOpenMs(today), close = sessionCloseMs(today);
    const v20 = vols.slice(-20).filter(Number.isFinite);
    // Volume pace only for today's own session: the day's volume so far against the 20-session average scaled
    // to the share of the session elapsed (straight line; the open and close are busier, so this is rough).
    // Not before 10:30 AM ET: the opening half hour carries far more than a straight-line share of the day.
    if (ctx.priceDay === today && open != null && nowMs < open + 60 * 60_000 && nowMs >= open) volumeWhy = "not read before 10:30 AM ET (the open carries more than its share of the day's volume)";
    else if (ctx.priceDay === today && open != null && close != null && v20.length >= 10 && Number(mine?.volume) > 0 && nowMs > open) {
      const share = Math.min(1, Math.max(0.05, (nowMs - open) / (close - open)));
      volumePace = Number(mine.volume) / ((v20.reduce((s, x) => s + x, 0) / v20.length) * share);
    }
    const pctOf = (x: any) => (typeof x?.changePercent === "number" && Number.isFinite(x.changePercent) ? x.changePercent : null);
    marketPct = key === "SPY" ? null : pctOf(q("SPY"));
    vixPct = pctOf(q("$VIX"));
  } catch { /* those votes say they were not read */ }

  let ceiling: number | null = null, floor: number | null = null, ratio: number | null = null, pricedMiddle: number | null = null;
  if (hasListedOptions(key)) {
    try {
      const chain = await getOptionChainLadder(key, 45);
      if (!("error" in chain)) {
        const heat: any = buildThermalHeatmap(chain, key, spot, "gex");
        ceiling = heat?.levels?.callWall ?? null; floor = heat?.levels?.putWall ?? null;
        void heat;
      }
    } catch { /* gamma votes not read */ }

  }
  const s5 = ctx.strength.find((x) => x.label === "5 sessions");
  const input: LeanInput = {
    spot, closes, todayPct, volumePace, ceiling, floor, gammaBelowOverAbove: ratio, pricedMiddle,
    volumeWhy, marketIsSelf: key === "SPY" || key === "QQQ" || key === "$SPX",
    flowUp: null, flowDown: null, strength5: s5 && s5.ticker != null && s5.market != null ? s5.ticker - s5.market : null, marketPct, vixPct,
  };
  const lean = tickerLean(input);
  // The history counts the price-based inputs only, so today's figure for it is the call with the others left out.
  let history: TickerLeanResponse["history"] = null;
  try {
    const priceOnly = tickerLean({ ...input, volumePace: null, ceiling: null, floor: null });
    const past = await pastFor(key, etDate(nowMs), nowMs);
    if (past) history = { ...historyRead(past.calls, priceOnly.score, priceOnly.direction, key.replace(/^\$/, ""), past.years), priceScore: priceOnly.score, priceDirection: priceOnly.direction };
  } catch { /* the call stands without its history */ }

  let saved: TickerLeanResponse["saved"] = null, record: TickerLeanResponse["record"] = null;
  try {
    const today = etDate(nowMs);
    if (ctx.priceDay === today && isRegularSessionOpen(nowMs) && livePlayRead(ctx.priceTimeMs, nowMs) && lean.read >= 4) {
      sqlite.prepare("INSERT OR IGNORE INTO lean_calls (ticker, day, read_ms, spot, score, direction, grade, rules) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
        .run(key, today, nowMs, spot, lean.score, lean.direction, lean.grade, LEAN_RULES_VERSION);
    }
    try { await gradeDue(key, nowMs); } catch { /* graded at a later read */ }
    void sweepOthers(key, nowMs);
    const mine = rows(key);
    const s = mine.find((r) => r.day === today);
    saved = s ? { readMs: s.read_ms, spot: s.spot, score: s.score, direction: s.direction, grade: s.grade, outcome: s.outcome } : null;
    record = { ticker: summarizeLeans(mine, key.replace(/^\$/, "")), all: summarizeLeans(rows(null), "every ticker read") };
  } catch { /* the record never breaks the call */ }

  const body: TickerLeanResponse = { state: "ok", symbol: key, reason: null, spot, priceTimeMs: ctx.priceTimeMs, lean, saved, record, history };
  _cache.set(key, { ts: nowMs, body });
  if (_cache.size > 200) _cache.delete(_cache.keys().next().value as string);
  return body;
}
