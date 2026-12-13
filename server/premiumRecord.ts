// Reads the five-minute contract record (contract_vol_5m) for the Net premium and Flow Tide sums without blocking the
// server: the sums are grouped in SQL (shared/netPremium.ts PREMIUM_AGG_SQL, whose side rule is the same as
// shared/printSide.ts, pinned by a test), and the groups of finished steps are kept, so a request reads only the newest
// steps of today. A finished session's groups never change: they are read once. A day's steps older than
// FINAL_LAG_MS are finished too (a step is written only while it is the current five minutes).
//
// Takes any SQLite handle with prepare().all/get (better-sqlite3 on the server, node:sqlite in the tests and the
// benchmark), so the same code is what the tests measure. Imports no server module.

import { etDate, isTradingDay, prevTradingDay, sessionCloseMs } from "../shared/exchangeCalendar";
import { addToCoverage, emptyCoverage, mergeCoverage, PREMIUM_AGG_SQL, SESSIONS_KEPT, type CoveragePart, type PremiumAgg } from "../shared/netPremium";

export interface SqlDb { prepare(sql: string): { all(...params: unknown[]): unknown[]; get(...params: unknown[]): unknown } }

/** Steps older than this are finished: a step's rows are written only while it is the current five minutes. */
export const FINAL_LAG_MS = 15 * 60_000;
/** Trading days looked back for sessions: the record is pruned at 20 calendar days (server/contractVolume.ts). */
const LOOKBACK_SESSIONS = 20;
/** The record stops 30 minutes after the close (server/contractVolume.ts AFTER_CLOSE_MS); a little more for the last write. */
const DAY_FINAL_AFTER_CLOSE_MS = 35 * 60_000;

type Part = { aggs: PremiumAgg[]; coverage: CoveragePart };
type Cached = Part & { doneBefore: number };

export function createPremiumReader(db: SqlDb, opts: { maxEntries?: number } = {}) {
  const maxEntries = opts.maxEntries ?? 600;
  const days = new Map<string, Cached>();
  const held = new Map<string, { at: number; days: string[] }>();
  const dteSql = " AND expiry >= day AND expiry <= date(day, '+' || ? || ' days')";
  const q = {
    // One seek per trading day on the (day, symbol) index the table has always had.
    hasDay: db.prepare(`SELECT 1 AS x FROM contract_vol_5m WHERE day = ? AND symbol = ? LIMIT 1`),
    aggs: db.prepare(`SELECT ${PREMIUM_AGG_SQL} FROM contract_vol_5m WHERE symbol = ? AND day = ? AND step >= ? GROUP BY step, side, ps`),
    aggsDte: db.prepare(`SELECT ${PREMIUM_AGG_SQL} FROM contract_vol_5m WHERE symbol = ? AND day = ? AND step >= ?${dteSql} GROUP BY step, side, ps`),
    cov: db.prepare(`SELECT occ, expiry, MIN(strike) AS strike, MIN(step) AS first FROM contract_vol_5m WHERE symbol = ? AND day = ? AND step >= ? GROUP BY occ`),
    covDte: db.prepare(`SELECT occ, expiry, MIN(strike) AS strike, MIN(step) AS first FROM contract_vol_5m WHERE symbol = ? AND day = ? AND step >= ?${dteSql} GROUP BY occ`),
  };

  /**
   * The newest sessions the record holds for `symbol`, newest first, at most SESSIONS_KEPT: one index seek per trading
   * day, back at most LOOKBACK_SESSIONS (the record is pruned at 20 calendar days).
   */
  function heldDays(symbol: string, nowMs: number): string[] {
    const h = held.get(symbol);
    if (h && nowMs - h.at < 60_000) return h.days;
    const out: string[] = [];
    let d = etDate(nowMs);
    if (!isTradingDay(d)) d = prevTradingDay(d);
    for (let i = 0; i < LOOKBACK_SESSIONS && out.length < SESSIONS_KEPT; i++, d = prevTradingDay(d)) {
      if (q.hasDay.get(d, symbol)) out.push(d);
    }
    held.set(symbol, { at: nowMs, days: out });
    return out;
  }

  /** One symbol's groups and coverage for one session: finished steps from the cache, the newest read now. */
  function dayPart(symbol: string, day: string, maxDte: number | null, nowMs: number): Part {
    const key = `${symbol}|${day}|${maxDte ?? "all"}`;
    let c = days.get(key);
    if (!c) {
      if (days.size >= maxEntries) days.delete(days.keys().next().value as string);
      c = { aggs: [], coverage: emptyCoverage(), doneBefore: 0 };
      days.set(key, c);
    }
    if (c.doneBefore === Infinity) return c;
    const close = sessionCloseMs(day);
    const finished = day < etDate(nowMs) || (close != null && nowMs > close + DAY_FINAL_AFTER_CLOSE_MS);
    const cutoff = finished ? Infinity : Math.floor((nowMs - FINAL_LAG_MS) / 300_000) * 300_000;
    const args: unknown[] = [symbol, day, c.doneBefore, ...(maxDte != null ? [maxDte] : [])];
    const aggs = (maxDte != null ? q.aggsDte : q.aggs).all(...args) as PremiumAgg[];
    const cov = (maxDte != null ? q.covDte : q.cov).all(...args) as Array<{ occ: string; expiry: string; strike: number; first: number }>;
    const tail: Part = { aggs: [], coverage: emptyCoverage() };
    for (const a of aggs) (a.step < cutoff ? c.aggs : tail.aggs).push({ ...a, day });
    for (const r of cov) addToCoverage(r.first < cutoff ? c.coverage : tail.coverage, { ...r, symbol });
    c.doneBefore = cutoff;
    if (!tail.aggs.length && !tail.coverage.occs.size) return c;
    return { aggs: [...c.aggs, ...tail.aggs], coverage: mergeCoverage([c.coverage, tail.coverage]) };
  }

  /**
   * The groups for `symbols` over the newest `sessions` sessions any of them holds. `held` is the union of their
   * sessions (newest first, at most SESSIONS_KEPT); `present` names, per session, the symbols that have a record.
   */
  function read(symbols: readonly string[], sessions: number, maxDte: number | null, nowMs: number) {
    const all = new Set<string>();
    const perSymbol = new Map<string, string[]>();
    for (const s of symbols) { const d = heldDays(s, nowMs); perSymbol.set(s, d); for (const x of d) all.add(x); }
    const heldAll = [...all].sort().reverse().slice(0, SESSIONS_KEPT);
    const want = heldAll.slice(0, sessions);
    const byDay = new Map<string, Part>();
    const present = new Map<string, Set<string>>();
    for (const day of want) {
      const parts: Part[] = [];
      const here = new Set<string>();
      for (const s of symbols) {
        if (!perSymbol.get(s)!.includes(day)) continue;
        const p = dayPart(s, day, maxDte, nowMs);
        if (p.aggs.length) here.add(s);
        parts.push(p);
      }
      byDay.set(day, { aggs: parts.flatMap((p) => p.aggs), coverage: mergeCoverage(parts.map((p) => p.coverage)) });
      present.set(day, here);
    }
    return { held: heldAll, byDay, present };
  }

  return { read, heldDays, dayPart, clear: () => { days.clear(); held.clear(); } };
}
