// Five-minute volume per option contract, kept from every fresh option chain the terminal reads.
//
// No extra requests: schwab.ts hands each fresh chain to the observer registered here. The pure logic is
// shared/contractBuild.ts; this file keeps the day's running volumes in memory and the steps in SQLite.
// Fail-soft: a storage error is logged and the chain read is unaffected.

import { followThrough, type FollowThrough, type OiNextRow } from "../shared/oiFollowThrough";
import { sqlite } from "./storage";
import { etDate, isTradingDay, prevTradingDay, sessionCloseMs, sessionOpenMs } from "./exchangeCalendar";
import { chainSpot, flattenSchwabChain } from "./schwabChainRows";
import { initChainReads, pruneInChunks, readsFor, readsStats, recordReads, READ_KEEP_TRADING_DAYS, type Db } from "./chainReads";
import { getFlowConfig } from "./flowConfig";
import { applyRead, burstOf, describeBuild, isUnusual, stepStart, UNUSUAL_MIN_VOLUME, type BuildRead, type Burst, type BuildStep } from "../shared/contractBuild";
import { etTime } from "../shared/etTime";
import { observeBigOrders, onScreen } from "./bigOrders";
import { observeLongFlow } from "./longFlow";
import { foldGaps, noteGaps, pruneVolInChunks, recordPolicy, restoreSeenInChunks } from "./volRecord";

/** Reads are recorded until this long after the close. */
export const AFTER_CLOSE_MS = 30 * 60_000;
// When each symbol's chain was last recorded (this process).
const lastReadMs = new Map<string, number>();
/** Sessions of history kept. */
export const KEEP_DAYS = 10;
/** When this process last recorded a fresh chain of `symbol` (epoch ms), or null: a read with no volume added stores no row. */
export function lastRecordedReadMs(symbol: string): number | null { return lastReadMs.get(symbol) ?? null; }

let ready = false;
try {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS contract_vol_5m (
      day TEXT NOT NULL,          -- New York session date
      occ TEXT NOT NULL,          -- one contract
      step INTEGER NOT NULL,      -- start of the five-minute step, epoch ms
      symbol TEXT NOT NULL,       -- underlying as requested from Schwab
      expiry TEXT NOT NULL,
      strike REAL NOT NULL,
      side TEXT NOT NULL,
      vol INTEGER NOT NULL,       -- contracts added in this step
      cum INTEGER NOT NULL,       -- running day volume at the last read in this step
      baseline INTEGER NOT NULL,  -- volume already traded when first read today (timing unknown)
      oi INTEGER,
      last REAL,
      prem REAL NOT NULL,         -- sum of (contracts added x last price x 100) in this step
      PRIMARY KEY (day, occ, step)
    );
    CREATE INDEX IF NOT EXISTS idx_contract_vol_day_symbol ON contract_vol_5m(day, symbol);
  `);
  // The quote at the last read of each step (added 2026-12-06): where the last trade sat against it.
  // The last trade's time at the step's last read (added 2026-12-13): Active Flow pairs inferred spreads by minute.
  // poi (2026-12-13): the open interest Schwab posted for the session, only from a chain judged posted and never a
  // carried-over figure (oiHold.ts), so Active Flow's spread legs are compared on posted figures alone.
  // delta and spot (2026-12-14): the chain's delta and the underlying at the step's last read, for the structures
  // reader's net delta and its "at the price" rule (shared/structures.ts). Adding a column is instant in SQLite.
  for (const col of ["bid REAL", "ask REAL", "trade_ms INTEGER", "poi INTEGER", "delta REAL", "spot REAL"]) {
    try { sqlite.exec(`ALTER TABLE contract_vol_5m ADD COLUMN ${col}`); } catch { /* already there */ }
  }
  // The next session's open interest for every contract that was busy the session before, whether or not it
  // trades again. Volume that opened positions shows up as open interest the next morning; volume that
  // closed them or traded intraday does not. Kept longer than the steps: it is small.
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS contract_oi_next (
      day TEXT NOT NULL,          -- the session the open interest was read in
      occ TEXT NOT NULL,
      symbol TEXT NOT NULL,
      expiry TEXT NOT NULL,
      strike REAL NOT NULL,
      side TEXT NOT NULL,
      prev_day TEXT NOT NULL,     -- the busy session
      prev_vol INTEGER NOT NULL,  -- contracts traded that session
      prev_oi INTEGER,            -- open interest during that session (null: not known)
      oi INTEGER NOT NULL,        -- open interest at the latest read of 'day'
      read_ms INTEGER NOT NULL,
      PRIMARY KEY (day, occ)
    );
  `);
  ready = true;
} catch (e) {
  console.warn("[contractVolume] init failed:", (e as Error).message);
}
// One row per chain read for the flow-scan tickers (server/chainReads.ts): created with its indexes while empty.
const readsReady = ready && initChainReads(sqlite as unknown as Db);
let lastReadsPruneDay = "";
/** The flow-scan tickers (whale scan list), as Schwab is asked for them: "$SPX" is "SPX" there. */
function onFlowScan(symbol: string): boolean {
  try {
    const cfg = getFlowConfig();
    const s = symbol.replace(/^[$^]/, "").toUpperCase();
    return cfg.priority.some((x) => x.toUpperCase() === s) || cfg.watchlist.some((x) => x.toUpperCase() === s);
  } catch { return false; }
}
/** Per-read rows kept: from the open of the session READ_KEEP_TRADING_DAYS sessions back. */
export function readsCutoffMs(day: string): number {
  let d = day;
  for (let i = 1; i < READ_KEEP_TRADING_DAYS; i++) d = prevTradingDay(d);
  return Date.parse(`${d}T00:00:00Z`);
}
function pruneReadsWhenQuiet(day: string): void {
  if (!readsReady || lastReadsPruneDay === day) return;
  lastReadsPruneDay = day;
  const run = () => {
    if (!premiumIndexQuietTime(Date.now())) { setTimeout(run, 10 * 60_000).unref?.(); return; }
    const t0 = Date.now();
    pruneInChunks(sqlite as unknown as Db, readsCutoffMs(day), (n) => { if (n) console.log(`[chainReads] pruned ${n} rows in ${Date.now() - t0} ms (chunked)`); });
  };
  setTimeout(run, 60_000).unref?.();
}

// Two indexes for the premium panels (server/premiumRecord.ts, server/netPremium.ts): (symbol, day, step) lets a
// request read only today's newest steps of one ticker, (occ, day) finds a contract's latest session. Building them on
// a table of about 4.5M rows took 4.6 s and 3.3 s (benchmark in PR #369), and better-sqlite3 blocks while it builds, so
// they are not built at boot: a timer builds them once at a quiet time (outside the session, not within 15 minutes
// before the open or 40 minutes after the close). Until then the reads use the (day, symbol) index above.
export const PREMIUM_INDEX_SQL = [
  "CREATE INDEX IF NOT EXISTS idx_contract_vol_symbol_day_step ON contract_vol_5m(symbol, day, step)",
  "CREATE INDEX IF NOT EXISTS idx_contract_vol_occ_day ON contract_vol_5m(occ, day)",
];
export function premiumIndexQuietTime(nowMs: number): boolean {
  const d = etDate(nowMs);
  if (!isTradingDay(d)) return true;
  const open = sessionOpenMs(d), close = sessionCloseMs(d);
  if (open == null || close == null) return true;
  return nowMs < open - 15 * 60_000 || nowMs > close + 40 * 60_000;
}
function premiumIndexesMissing(): boolean {
  try {
    const have = new Set((sqlite.prepare(`SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'contract_vol_5m'`).all() as Array<{ name: string }>).map((r) => r.name));
    return !have.has("idx_contract_vol_symbol_day_step") || !have.has("idx_contract_vol_occ_day");
  } catch { return false; }
}
if (ready && premiumIndexesMissing()) {
  const tick = () => {
    if (!premiumIndexQuietTime(Date.now())) { setTimeout(tick, 10 * 60_000).unref?.(); return; }
    const t0 = Date.now();
    try {
      for (const q of PREMIUM_INDEX_SQL) sqlite.exec(q);
      console.log(`[contractVolume] premium indexes built in ${Date.now() - t0} ms`);
    } catch (e) { console.warn("[contractVolume] premium indexes not built:", (e as Error).message); }
  };
  setTimeout(tick, 2 * 60_000).unref?.();
}

// Running day volume per contract, for the current session only.
let seenDay = "";
const seen = new Map<string, number>();
let lastPruneDay = "";

/** A contract's next-session open interest is kept when it traded at least this many the session before. */
export const OI_NEXT_MIN_VOLUME = 1000;
export const OI_NEXT_KEEP_DAYS = 120;
type Wanted = { symbol: string; expiry: string; strike: number; side: string; prevDay: string; prevVol: number; prevOi: number | null };
const oiWanted = new Map<string, Wanted>();
const oiToday = new Map<string, number>();

/**
 * The busy contracts of the session just before `day`, to have their open interest read today. Only the
 * session immediately before: after a day with no record, an older session's volume is not what today's
 * open interest answers.
 */
function loadOiWanted(day: string): void {
  oiWanted.clear(); oiToday.clear();
  try {
    const prev = prevTradingDay(day);
    // The open interest at the busy session's last step that had one (as the chain carried it then).
    const rows = sqlite.prepare(
      `SELECT a.occ, a.symbol, a.expiry, a.strike, a.side, MAX(a.cum) AS vol,
              (SELECT b.oi FROM contract_vol_5m b WHERE b.day = a.day AND b.occ = a.occ AND b.oi IS NOT NULL ORDER BY b.step DESC LIMIT 1) AS oi
       FROM contract_vol_5m a WHERE a.day = ? AND a.expiry > ? GROUP BY a.occ HAVING MAX(a.cum) >= ?`,
    ).all(prev, day, OI_NEXT_MIN_VOLUME) as Array<{ occ: string; symbol: string; expiry: string; strike: number; side: string; vol: number; oi: number | null }>;
    for (const r of rows) oiWanted.set(r.occ, { symbol: r.symbol, expiry: r.expiry, strike: r.strike, side: r.side, prevDay: prev, prevVol: r.vol, prevOi: r.oi });
    sqlite.prepare(`DELETE FROM contract_oi_next WHERE day < ?`).run(new Date(Date.parse(`${day}T12:00:00Z`) - OI_NEXT_KEEP_DAYS * 86_400_000).toISOString().slice(0, 10));
  } catch { /* nothing wanted: the steps are unaffected */ }
}

/** What the terminal's chain reads have covered for a symbol today (this process): shown, so a gap is visible. */
export interface Watched { contracts: number; expiries: number; farthestExpiry: string | null; lowStrike: number | null; highStrike: number | null; sinceMs: number }
const watched = new Map<string, { day: string; occs: Set<string>; expiries: Set<string>; low: number; high: number; sinceMs: number }>();
function noteWatched(symbol: string, day: string, rows: ReadonlyArray<{ occ: string; expiry: string; strike: number }>): void {
  let w = watched.get(symbol);
  if (!w || w.day !== day) { w = { day, occs: new Set(), expiries: new Set(), low: Infinity, high: -Infinity, sinceMs: Date.now() }; watched.set(symbol, w); }
  for (const r of rows) {
    w.occs.add(r.occ); w.expiries.add(r.expiry);
    if (r.strike < w.low) w.low = r.strike;
    if (r.strike > w.high) w.high = r.strike;
  }
}
export function watchedToday(symbol: string, day: string): Watched | null {
  const w = watched.get(symbol);
  if (!w || w.day !== day || !w.occs.size) return null;
  let far: string | null = null;
  for (const e of w.expiries) if (far == null || e > far) far = e;
  return { contracts: w.occs.size, expiries: w.expiries.size, farthestExpiry: far, lowStrike: Number.isFinite(w.low) ? w.low : null, highStrike: Number.isFinite(w.high) ? w.high : null, sinceMs: w.sinceMs };
}

/**
 * Load the day's last running volumes after a restart, so a redeploy does not re-base every contract. In chunks by
 * contract, one turn of the event loop each (server/volRecord.ts), so the first read after a restart is not held by a
 * whole-day GROUP BY. Reads that arrive while it loads are not recorded (`restoring`): the next read after the load
 * counts what traded meanwhile as a step, so nothing is counted twice.
 */
let restoring = false;
function restoreSeen(day: string): void {
  seen.clear(); gaps.clear();
  restoring = true;
  const t0 = Date.now();
  try {
    restoreSeenInChunks(sqlite as unknown as Db, day, seen, (n) => {
      restoring = false;
      if (n < 0) { seen.clear(); console.warn("[contractVolume] running volumes not restored: re-based (safe)"); }
      else if (n > 0) console.log(`[contractVolume] restored ${n} running volumes in ${Date.now() - t0} ms (chunked)`);
    });
  } catch { restoring = false; seen.clear(); /* an empty map re-bases, which is safe */ }
}
/** Volume moved by scan-only reads that were not written, per contract (server/volRecord.ts noteGaps). */
const gaps = new Map<string, number>();
/** The daily prune of the five-minute steps: once a day, at a quiet time, in chunks, then a WAL checkpoint. */
function pruneStepsWhenQuiet(day: string): void {
  if (lastPruneDay === day) return;
  lastPruneDay = day;
  const cutoff = new Date(Date.parse(`${day}T12:00:00Z`) - KEEP_DAYS * 2 * 86_400_000).toISOString().slice(0, 10);
  const run = () => {
    if (!premiumIndexQuietTime(Date.now())) { setTimeout(run, 10 * 60_000).unref?.(); return; }
    const t0 = Date.now();
    pruneVolInChunks(sqlite as unknown as Db, cutoff, (n) => { if (n) console.log(`[contractVolume] pruned ${n} rows in ${Date.now() - t0} ms (chunked, WAL checkpointed)`); });
  };
  setTimeout(run, 60_000).unref?.();
}

/**
 * Record one fresh chain. `asOfMs` is when Schwab produced it. Only during or after a regular session on a
 * trading day: before the open the chain's day volume still belongs to the prior session.
 */
export function recordChainVolumes(symbol: string, chain: unknown, asOfMs: number, oiPosted: boolean = false, meta?: { scanOnly?: boolean }): number {
  if (!ready || !Number.isFinite(asOfMs)) return 0;
  const day = etDate(asOfMs);
  if (!isTradingDay(day)) return 0;
  const open = sessionOpenMs(day), close = sessionCloseMs(day);
  // Regular session plus half an hour for the final totals. Later reads are not recorded: for an index with
  // an overnight session the chain's volume may already belong to the next trade date (not verified).
  if (open == null || close == null || asOfMs < open || asOfMs > close + AFTER_CLOSE_MS) return 0;
  if (day !== seenDay) { seenDay = day; restoreSeen(day); loadOiWanted(day); pruneStepsWhenQuiet(day); }
  if (restoring) return 0;
  // A read the Big orders scanner made alone writes no step and no per-read row unless its ticker is on screen or on
  // the flow scan (server/volRecord.ts recordPolicy); its flags are kept either way.
  const write = recordPolicy({ scanOnly: meta?.scanOnly === true, onScreen: onScreen().includes(symbol.replace(/^[$^]/, "").toUpperCase()), onFlowScan: onFlowScan(symbol) });
  if (write) lastReadMs.set(symbol, asOfMs);
  let steps;
  let spot: number | null = null;
  let flatRows: ReturnType<typeof flattenSchwabChain> = [];
  try {
    try { spot = chainSpot(chain as any); } catch { spot = null; }
    const flat = flattenSchwabChain(chain as any);
    flatRows = flat;
    const rows = flat.map((c) => ({ occ: c.occ, side: c.side, expiry: c.expiry, strike: c.strike, volume: c.volume, 
      // Open interest of 0 is "not posted" or truly none: either way there is nothing to compare volume with.
      openInterest: c.openInterest != null && c.openInterest > 0 ? c.openInterest : null, last: c.last, bid: c.bid, ask: c.ask, tradeMs: c.tradeTimeMs, delta: c.delta,
      poi: oiPosted && !c.oiHeld && c.openInterest != null && c.openInterest >= 0 ? Math.round(c.openInterest) : null }));
    noteWatched(symbol, day, rows);
    if (oiPosted) recordOiNext(day, flat, asOfMs);
    steps = applyRead(seen, rows, asOfMs);
  } catch (e) {
    console.warn("[contractVolume] read failed:", (e as Error).message);
    return 0;
  }
  // Big orders (server/bigOrders.ts): this read's flags on every expiry, from the same steps. Never affects the record.
  try { observeBigOrders(symbol, asOfMs, steps, flatRows, spot, oiPosted); } catch (e) { console.warn("[bigOrders] read failed:", (e as Error).message); }
  // Long-dated positions (server/longFlow.ts): the followed contracts' open interest and price at this read. Same chain.
  try { observeLongFlow(symbol, asOfMs, flatRows, spot, oiPosted); } catch (e) { console.warn("[longFlow] read failed:", (e as Error).message); }
  if (!write) { noteGaps(steps, gaps); if (gaps.size > 200_000) gaps.clear(); return 0; }
  foldGaps(steps, gaps);
  if (!steps.length) return 0;
  try {
    const stmt = sqlite.prepare(
      `INSERT INTO contract_vol_5m (day, occ, step, symbol, expiry, strike, side, vol, cum, baseline, oi, last, prem, bid, ask, trade_ms, poi, delta, spot)
       VALUES (@day, @occ, @step, @symbol, @expiry, @strike, @side, @vol, @cum, @baseline, @oi, @last, @prem, @bid, @ask, @trade_ms, @poi, @delta, @spot)
       ON CONFLICT(day, occ, step) DO UPDATE SET
         vol = vol + excluded.vol, cum = excluded.cum, baseline = baseline + excluded.baseline, oi = COALESCE(excluded.oi, oi),
         last = COALESCE(excluded.last, last), prem = prem + excluded.prem,
         bid = COALESCE(excluded.bid, bid), ask = COALESCE(excluded.ask, ask), trade_ms = COALESCE(excluded.trade_ms, trade_ms), poi = COALESCE(excluded.poi, poi),
         delta = COALESCE(excluded.delta, delta), spot = COALESCE(excluded.spot, spot)`,
    );
    const tx = sqlite.transaction(() => {
      for (const s of steps) {
        stmt.run({ day, occ: s.occ, step: s.step, symbol, expiry: s.expiry, strike: s.strike, side: s.side, vol: s.volume, cum: s.cum,
          baseline: s.baseline, oi: s.openInterest, last: s.last, prem: s.last != null ? s.volume * s.last * 100 : 0, bid: s.bid, ask: s.ask, trade_ms: s.tradeMs, poi: s.poi, delta: s.delta ?? null, spot });
      }
    });
    tx();
  } catch (e) {
    console.warn("[contractVolume] store failed:", (e as Error).message);
    return 0;
  }
  // Every read, for the flow-scan tickers: the contracts whose running volume rose in this read (one transaction).
  if (readsReady && onFlowScan(symbol)) {
    try {
      recordReads(sqlite as unknown as Db, symbol, asOfMs, spot, steps.filter((x) => x.volume > 0).map((x) => ({ occ: x.occ, added: x.volume, cum: x.cum, last: x.last, bid: x.bid, ask: x.ask, tradeMs: x.tradeMs, delta: x.delta ?? null })));
    } catch (e) { console.warn("[chainReads] store failed:", (e as Error).message); }
    pruneReadsWhenQuiet(day);
  }
  return steps.length;
}

/**
 * Today's open interest for the contracts that were busy last session, from Schwab's own figures only.
 * Called only for a chain the open-interest hold judged posted for today (oiHold.ts `posted`: enough
 * of the chain carries Schwab's own figures). Before that the chain carries the prior session's numbers,
 * and they would be stored as today's. Carried-forward values are skipped contract by contract as well.
 * In a posted chain a contract at 0 is a real 0 (every position closed), which is the case this table
 * exists to catch. Latest read wins.
 */
function recordOiNext(day: string, rows: ReadonlyArray<{ occ: string; openInterest: number | null; oiHeld: boolean }>, asOfMs: number): void {
  if (!oiWanted.size) return;
  try {
    const stmt = sqlite.prepare(
      `INSERT INTO contract_oi_next (day, occ, symbol, expiry, strike, side, prev_day, prev_vol, prev_oi, oi, read_ms) VALUES (?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(day, occ) DO UPDATE SET oi = excluded.oi, read_ms = excluded.read_ms`);
    for (const r of rows) {
      const w = oiWanted.get(r.occ);
      if (!w || r.oiHeld || r.openInterest == null || r.openInterest < 0 || oiToday.get(r.occ) === r.openInterest) continue;
      stmt.run(day, r.occ, w.symbol, w.expiry, w.strike, w.side, w.prevDay, w.prevVol, w.prevOi, r.openInterest, asOfMs);
      oiToday.set(r.occ, r.openInterest);
    }
  } catch (e) {
    console.warn("[contractVolume] open-interest follow-up failed:", (e as Error).message);
  }
}

export interface ContractAlert {
  occ: string; symbol: string; expiry: string; strike: number; side: "C" | "P";
  volume: number; openInterest: number | null; multiple: number | null;
  /** Dollars: contracts added since the first read x the last price at each read x 100. Excludes the baseline. */
  premium: number;
  steps: BuildStep[];
  build: BuildRead;
  /** Expires on the session day: volume against open interest is not a signal for it. */
  sameDay: boolean;
  /** Same-day contracts only: the one five-minute step that stood far above the contract's usual step. */
  burst: Burst | null;
}

export interface ContractAlertsResponse {
  symbol: string; day: string;
  /** The last chain read recorded for this symbol (this process), else the newest step with a change. */
  asOfMs: number | null;
  /** Contracts with 500 or more traded whose open interest is not known, so the rule could not be applied. */
  oiUnknown: number;
  /** When the terminal first recorded this symbol's chain today: the build cannot start earlier. */
  watchingSinceMs: number | null;
  /** What today's chain reads have covered for this symbol since the server last started; null: nothing yet. */
  watched: Watched | null;
  rule: string;
  alerts: ContractAlert[];
  /** Contracts that expire today, busiest first by dollars: activity, not a claim that anything is unusual. */
  todayMostActive: ContractAlert[];
  todayRule: string;
  note: string;
}

/** What last session's busy contracts on `symbol` did to open interest, from the latest session it was read in (shared/oiFollowThrough.ts). */
export function oiFollowThrough(symbol: string): FollowThrough {
  const name = symbol.replace(/^\$/, "");
  if (!ready) return followThrough(name, [], null);
  try {
    const day = (sqlite.prepare(`SELECT MAX(day) AS d FROM contract_oi_next WHERE symbol = ?`).get(symbol) as { d: string | null } | undefined)?.d ?? null;
    if (!day) return followThrough(name, [], null);
    const rows = sqlite.prepare(
      `SELECT expiry, strike, side, prev_day AS prevDay, prev_vol AS prevVol, prev_oi AS prevOi, oi FROM contract_oi_next WHERE symbol = ? AND day = ?`,
    ).all(symbol, day) as OiNextRow[];
    return followThrough(name, rows, day);
  } catch { return followThrough(name, [], null); }
}

/** Today's contracts on `symbol` that meet the unusual-volume rule on their own numbers, with their build. */
export function contractAlerts(symbol: string, nowMs: number = Date.now(), limit = 40): ContractAlertsResponse {
  const day = etDate(nowMs);
  const rule = "a contract that expires after today has traded at least 3 times its own open interest and at least 500 contracts; a contract that expires today is listed only for a burst: one five-minute step at least 5 times its usual step and at least 1,000 contracts";
  const todayRule = "expires today, busiest first by dollars since the first read. Heavy trading in a same-day contract is normal, so this is a list of where the activity is, not of anything unusual";
  const note = "Built from the terminal's own chain reads: a step is as fine as the gap between two reads, volume before the first read has no timing, and a chain total does not say which side started each trade.";
  const empty: ContractAlertsResponse = { symbol, day, asOfMs: null, oiUnknown: 0, watchingSinceMs: null, watched: watchedToday(symbol, day), rule, alerts: [], todayMostActive: [], todayRule, note };
  if (!ready) return empty;
  let rows: Array<{ occ: string; step: number; expiry: string; strike: number; side: "C" | "P"; vol: number; cum: number; baseline: number; oi: number | null; last: number | null; prem: number }>;
  try {
    rows = sqlite.prepare(
      `SELECT occ, step, expiry, strike, side, vol, cum, baseline, oi, last, prem FROM contract_vol_5m WHERE day = ? AND symbol = ? ORDER BY occ, step`,
    ).all(day, symbol) as typeof rows;
  } catch { return empty; }
  if (!rows.length) return empty;
  const byOcc = new Map<string, typeof rows>();
  let asOf = 0, since = Infinity;
  for (const r of rows) {
    const a = byOcc.get(r.occ) ?? [];
    a.push(r); byOcc.set(r.occ, a);
    if (r.step > asOf) asOf = r.step;
    if (r.step < since) since = r.step;
  }
  const alerts: ContractAlert[] = [];
  const today: ContractAlert[] = [];
  const openMs = sessionOpenMs(day);
  const openStep = openMs != null ? stepStart(openMs) : null;
  let oiUnknown = 0;
  for (const [occ, rs] of byOcc) {
    const lastRow = rs[rs.length - 1];
    const volume = lastRow.cum;
    const oi = rs.reduce<number | null>((v, r) => (r.oi != null ? r.oi : v), null);
    const sameDay = lastRow.expiry === day;
    if (!sameDay && oi == null && volume >= UNUSUAL_MIN_VOLUME) oiUnknown++;
    const baseline = rs.reduce((n, r) => n + r.baseline, 0);
    const steps = rs.filter((r) => r.vol > 0).map((r) => ({ step: r.step, volume: r.vol }));
    const burst = sameDay ? burstOf(steps, openStep) : null;
    const unusual = sameDay ? burst != null : isUnusual(volume, oi);
    if (!unusual && !(sameDay && volume >= UNUSUAL_MIN_VOLUME)) continue;
    (unusual ? alerts : today).push({
      sameDay, burst,
      occ, symbol, expiry: lastRow.expiry, strike: lastRow.strike, side: lastRow.side,
      volume, openInterest: oi, multiple: oi != null && oi > 0 ? volume / oi : null,
      premium: rs.reduce((n, r) => n + r.prem, 0),
      steps, build: describeBuild(steps, baseline, Math.max(nowMs, asOf), (ms) => etTime(ms)),
    });
  }
  alerts.sort((a, b) => b.premium - a.premium || b.volume - a.volume);
  today.sort((a, b) => b.premium - a.premium || b.volume - a.volume);
  const readMs = lastReadMs.get(symbol);
  return { symbol, day, asOfMs: readMs != null && etDate(readMs) === day ? readMs : asOf || null, oiUnknown, watchingSinceMs: Number.isFinite(since) ? stepStart(since) : null, watched: watchedToday(symbol, day), rule, alerts: alerts.slice(0, limit), todayMostActive: today.slice(0, 8), todayRule, note };
}

/**
 * The five-minute steps of `symbol` since `fromDay` whose contracts expire on or after `minExpiry`, with at least
 * `minVol` contracts added in the step: the prints Active Flow pairs into inferred spreads (shared/activeFlow.ts
 * pairSpreads). Also how many steps were read for the symbol in that span (so "none inferred" is told apart from
 * "nothing read"). Null when the read failed.
 */
export type StoredStep = { occ: string; step: number; expiry: string; strike: number; side: "C" | "P"; vol: number; last: number | null; bid: number | null; ask: number | null; trade_ms: number | null; delta: number | null; spot: number | null };
export function spreadStepsFor(symbol: string, fromDay: string, minExpiry: string, minVol: number): { steps: StoredStep[]; stepsRead: number } | null {
  if (!ready) return null;
  try {
    // Distinct five-minute steps (not contract rows): how many reads of the ticker's chain changed anything.
    const stepsRead = (sqlite.prepare(`SELECT COUNT(*) AS n FROM (SELECT DISTINCT day, step FROM contract_vol_5m WHERE symbol = ? AND day >= ?)`).get(symbol, fromDay) as { n: number }).n;
    const steps = sqlite.prepare(
      `SELECT occ, step, expiry, strike, side, vol, last, bid, ask, trade_ms, delta, spot FROM contract_vol_5m
       WHERE symbol = ? AND day >= ? AND expiry >= ? AND vol >= ? ORDER BY step DESC LIMIT 5000`,
    ).all(symbol, fromDay, minExpiry, minVol) as StoredStep[];
    return { steps, stepsRead };
  } catch (e) {
    console.warn("[contractVolume] spread steps read failed:", (e as Error).message);
    return null;
  }
}

/**
 * Each contract's steps with volume on each session asked for ("occ|day" -> steps), for the structures reader's burst
 * multiple (a step against the contract's usual step that session). Uses the (occ, day) index once it is built, the
 * primary key's day prefix before that. Null when the read failed.
 */
export function stepHistoryFor(keys: ReadonlyArray<{ occ: string; day: string }>): Map<string, Array<{ step: number; vol: number }>> | null {
  const out = new Map<string, Array<{ step: number; vol: number }>>();
  if (!ready) return null;
  const uniq = Array.from(new Map(keys.map((k) => [`${k.occ}|${k.day}`, k])).values()).slice(0, 1200);
  try {
    const q = sqlite.prepare(`SELECT step, vol FROM contract_vol_5m WHERE day = ? AND occ = ? AND vol > 0 ORDER BY step`);
    for (const k of uniq) out.set(`${k.occ.replace(/\s+/g, "")}|${k.day}`, q.all(k.day, k.occ) as Array<{ step: number; vol: number }>);
    return out;
  } catch (e) {
    console.warn("[contractVolume] step history read failed:", (e as Error).message);
    return null;
  }
}

/** How long a stats answer is kept: the count and dbstat walk the whole table, so they run at most once in this span. */
export const READS_STATS_TTL_MS = 5 * 60_000;
let readsStatsCache: { at: number; v: { rows: number; reads: number; bytes: number | null; asOfMs: number } } | null = null;
/**
 * How many per-read rows and reads the table holds, and its pages on disk (the report's growth figure); null when not
 * ready. Both are full scans (COUNT(DISTINCT read_ms) and dbstat), so the answer is kept READS_STATS_TTL_MS; `asOfMs` says when it was counted.
 */
export function chainReadsStats(nowMs = Date.now()): { rows: number; reads: number; bytes: number | null; asOfMs: number } | null {
  if (!readsReady) return null;
  if (readsStatsCache && nowMs - readsStatsCache.at < READS_STATS_TTL_MS) return readsStatsCache.v;
  const v = countReadsStats();
  if (v) readsStatsCache = { at: nowMs, v: { ...v, asOfMs: nowMs } };
  return v ? { ...v, asOfMs: nowMs } : null;
}
function countReadsStats(): { rows: number; reads: number; bytes: number | null } | null {
  try {
    const st = readsStats(sqlite as unknown as Db);
    let bytes: number | null = null;
    try { bytes = Number((sqlite.prepare("SELECT SUM(pgsize) AS b FROM dbstat WHERE name IN ('contract_reads', 'idx_contract_reads_occ_read', 'idx_contract_reads_symbol_read')").get() as { b: number | null }).b ?? 0); } catch { bytes = null; }
    return { ...st, bytes };
  } catch { return null; }
}

/** The per-read rows of `symbol` since `fromMs` adding at least `minAdded` (server/chainReads.ts); null when the read failed. */
export function chainReadsFor(symbol: string, fromMs: number, minAdded: number): ReturnType<typeof readsFor> | null {
  if (!readsReady) return { reads: [], readsRead: 0 };
  try { return readsFor(sqlite as unknown as Db, symbol, fromMs, minAdded); }
  catch (e) { console.warn("[chainReads] read failed:", (e as Error).message); return null; }
}

/**
 * Posted open interest by session for these contracts: the `poi` of their steps (a chain judged posted, never a
 * carried-over figure) and the next-session figures of contract_oi_next (also from posted chains only). Its `prev_oi`
 * is not used: it is what the chain carried during the busy session, which can be a held figure. Null when the read failed.
 */
export function postedOiFor(occs: readonly string[]): Map<string, Array<{ day: string; oi: number }>> | null {
  const out = new Map<string, Array<{ day: string; oi: number }>>();
  if (!ready) return null;
  const keys = Array.from(new Set(occs)).filter(Boolean);
  if (!keys.length) return out;
  const put = (occ: string, day: string, oi: number | null) => {
    if (oi == null || !Number.isFinite(oi)) return;
    const a = out.get(occ) ?? [];
    const i = a.findIndex((r) => r.day === day);
    if (i >= 0) a[i] = { day, oi }; else a.push({ day, oi });
    out.set(occ, a);
  };
  try {
    for (let i = 0; i < keys.length; i += 400) {
      const part = keys.slice(i, i + 400), qs = part.map(() => "?").join(",");
      // The latest posted figure read in each session.
      for (const r of sqlite.prepare(`SELECT occ, day, poi FROM contract_vol_5m WHERE occ IN (${qs}) AND poi IS NOT NULL ORDER BY step ASC`).all(...part) as Array<{ occ: string; day: string; poi: number }>) put(r.occ, r.day, r.poi);
      for (const r of sqlite.prepare(`SELECT occ, day, oi FROM contract_oi_next WHERE occ IN (${qs})`).all(...part) as Array<{ occ: string; day: string; oi: number }>) put(r.occ, r.day, r.oi);
    }
    return out;
  } catch (e) {
    console.warn("[contractVolume] posted open interest read failed:", (e as Error).message);
    return null;
  }
}
