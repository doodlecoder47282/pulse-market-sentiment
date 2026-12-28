// Big orders (UOA on every expiry): the flags of shared/bigOrders.ts on every fresh chain the terminal reads, plus a
// scanner that reads a wide list of tickers on a request budget, on-screen tickers first.
//
// Reuse first: the chain observer (server/contractVolume.ts recordChainVolumes) hands each fresh chain's added volume
// here, whoever asked for the chain (a panel, the whale scan, the flow collector or this scanner), so a chain is read
// from Schwab once and flagged once. The scanner only fills the gaps, at SCAN_BUDGET_PER_MIN (about a third of the
// desk's 100 a minute) and never while the whole desk is near its limit. Flags are kept in SQLite (big_orders), one
// row per contract per read, so a restart keeps the day and the next session can add the open interest. The whale rule
// (server/flowAlertEngine.ts) and its alerts are not touched. Read-only: no message, no order.

import { printSide } from "../shared/printSide";
import type { Express, Request } from "express";
import { sqlite } from "./storage";
import { editionFromEnv } from "../shared/edition";
import { etDate, isRegularSessionOpen, prevTradingDay } from "../shared/exchangeCalendar";
import {
  BIG_UNIVERSE, bare, bucketOf, DROP_AFTER_INVALID, flagRead, isInvalidSymbolAnswer, noteSymbolAnswer, RENAMED, newMemory, nextRead, ON_SCREEN_EVERY_MS, ON_SCREEN_MAX, ON_SCREEN_TTL_MS, rankOrders, rotationEveryMin, scanRateNow, achievedPerMin, ACHIEVED_WINDOW_MS, yieldAtFor, coversEveryExpiry, searchAllowed, SEARCH_PER_MIN, viewingTicker, fitsBudget, searchPlan, searchSymbolOk,
  SCAN_BUDGET_PER_MIN, STRIKES_TEXT, type BigMemory, type BigOrder, type BigOrdersResponse, type BigRow, type ChainShape, type ReadPlan, type ScanState,
} from "../shared/bigOrders";
import { readStructures, type LegPrint, type OiRecord } from "../shared/structures";

const KEEP_DAYS = 10;
const MAX_FLAGS = 5000;
const MAX_LEGS = 4000;
const INDEX_WIRE = new Set(["SPX", "NDX", "RUT", "VIX", "XSP", "DJX"]);
const wire = (s: string) => (INDEX_WIRE.has(bare(s)) ? `$${bare(s)}` : bare(s));

let ready = false;
try {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS big_orders (
      day TEXT NOT NULL,          -- New York session date
      id TEXT NOT NULL,           -- occ|read_ms
      read_ms INTEGER NOT NULL,
      symbol TEXT NOT NULL,
      premium REAL NOT NULL,
      body TEXT NOT NULL,         -- the BigOrder as JSON
      PRIMARY KEY (day, id)
    );
  `);
  ready = true;
} catch (e) {
  console.warn("[bigOrders] init failed:", (e as Error).message);
}

// ── Today's state ──────────────────────────────────────────────────────────────────────────────────────────────
let day = "";
const mem = new Map<string, BigMemory>();
let flags: BigOrder[] = [];
let legs: LegPrint[] = [];
const posted = new Map<string, OiRecord[]>();
/** Per ticker, per expiry: contracts in the latest read of that expiry. */
const seenExp = new Map<string, Map<string, number>>();
/** The last session's flags, with the next-day open interest as it is read. */
let lastDay: { day: string; rows: BigOrder[]; byOcc: Map<string, BigOrder[]> } | null = null;
/** Worst time spent flagging one read today (event loop), ms. */
let worstFlagMs = 0;
/**
 * Each ticker's chain shape (contracts per expiry), kept across days so the scanner can size its requests
 * (shared/bigOrders.ts packWindows). Within a day the largest count an expiry showed; a new day's first read replaces it.
 */
const shapes = new Map<string, Map<string, { n: number; day: string }>>();
export function shapeOf(symbol: string, today = day || etDate(Date.now())): ChainShape | null {
  const m = shapes.get(bare(symbol));
  if (!m || !m.size) return null;
  const t = Date.parse(`${today}T12:00:00Z`);
  const out: Array<{ dte: number; contracts: number }> = [];
  for (const [e, v] of m) {
    const dte = Math.round((Date.parse(`${e}T12:00:00Z`) - t) / 86_400_000);
    if (Number.isFinite(dte) && dte >= 0) out.push({ dte, contracts: v.n });
  }
  return out.length ? out.sort((a, b) => a.dte - b.dte) : null;
}

function load(d: string): void {
  day = d; mem.clear(); flags = []; legs = []; posted.clear(); seenExp.clear(); worstFlagMs = 0;
  readsToday.clear(); fullReadToday.clear();
  if (!ready) return;
  try {
    const prev = prevTradingDay(d);
    const rows = sqlite.prepare(`SELECT day, body FROM big_orders WHERE day IN (?, ?)`).all(d, prev) as Array<{ day: string; body: string }>;
    const prevRows: BigOrder[] = [];
    for (const r of rows) {
      const o = JSON.parse(r.body) as BigOrder;
      o.side = printSide({ bid: o.bid, ask: o.ask, last: o.price }); // from the kept quote: rows kept before Dec 27, 2026 carry the old side rule
      o.bucket = bucketOf(o.dte); // rows kept before the ranges changed (Dec 20, 2026) carry the old bucket names
      if (r.day === d) {
        flags.push(o);
        const m = memFor(o.symbol);
        m.hits.set(o.occ, Math.max(m.hits.get(o.occ) ?? 0, o.hits));
        for (const h of o.rules) if (h.id === "vol_oi" || h.id === "new_strike") m.fired.add(`${o.occ}|${h.id}`);
      } else prevRows.push(o);
    }
    const byOcc = new Map<string, BigOrder[]>();
    for (const o of prevRows) { const g = byOcc.get(o.occ) ?? []; g.push(o); byOcc.set(o.occ, g); }
    lastDay = prevRows.length ? { day: prev, rows: prevRows, byOcc } : null;
    const cutoff = new Date(Date.parse(`${d}T12:00:00Z`) - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);
    sqlite.prepare(`DELETE FROM big_orders WHERE day < ?`).run(cutoff);
  } catch (e) {
    console.warn("[bigOrders] load failed:", (e as Error).message);
  }
}
function memFor(symbol: string): BigMemory {
  let m = mem.get(symbol);
  if (!m) { m = newMemory(); mem.set(symbol, m); }
  return m;
}

// The next-day open interest of the last session's flags: queued by the observer, written in one transaction in a later
// turn of the event loop (never one autocommit UPDATE per flag inside the observer's loop).
const oiNextQueue = new Map<string, { day: string; o: BigOrder }>();
let oiNextTimer: ReturnType<typeof setImmediate> | null = null;
function queueOiNextWrite(dayOf: string, o: BigOrder): void {
  oiNextQueue.set(`${dayOf}|${o.id}`, { day: dayOf, o });
  if (!oiNextTimer) oiNextTimer = setImmediate(flushOiNextWrites);
}
/** Write the queued next-day figures, one transaction. Returns the rows written. */
export function flushOiNextWrites(): number {
  oiNextTimer = null;
  if (!oiNextQueue.size || !ready) { oiNextQueue.clear(); return 0; }
  const items = Array.from(oiNextQueue.values());
  oiNextQueue.clear();
  try {
    const st = sqlite.prepare(`UPDATE big_orders SET body = ? WHERE day = ? AND id = ?`);
    sqlite.transaction(() => { for (const x of items) st.run(JSON.stringify(x.o), x.day, x.o.id); })();
    return items.length;
  } catch (e) { console.warn("[bigOrders] next-day open interest not kept:", (e as Error).message); return 0; }
}

/** One step row as recordChainVolumes has it (shared/contractBuild.ts StepDelta) and the chain row's raw open interest. */
export interface ObservedStep {
  occ: string; side: "C" | "P"; expiry: string; strike: number; volume: number; cum: number; baseline: number;
  last: number | null; bid: number | null; ask: number | null; tradeMs: number | null; delta?: number | null;
}
export interface ObservedContract { occ: string; expiry: string; openInterest: number | null; oiHeld: boolean }

/**
 * One fresh chain, from the chain observer. `steps` is what the read added (applyRead), `flat` every contract in the
 * chain. One pass over each; the flags of the read are stored in one transaction.
 */
export function observeBigOrders(symbol: string, asOfMs: number, steps: readonly ObservedStep[], flat: readonly ObservedContract[], spot: number | null, oiPosted: boolean): number {
  const t0 = performance.now();
  const d = etDate(asOfMs);
  if (d !== day) load(d);
  const sym = bare(symbol);
  // Coverage: contracts per expiry in this read.
  const perExp = new Map<string, number>();
  const oiOf = new Map<string, number | null>();
  for (const c of flat) {
    perExp.set(c.expiry, (perExp.get(c.expiry) ?? 0) + 1);
    // Before today's figures are posted a 0 is "not posted yet", not an empty strike (flagRead's oiPosted).
    oiOf.set(c.occ, c.oiHeld || c.openInterest == null || c.openInterest < 0 || (!oiPosted && c.openInterest === 0) ? null : c.openInterest);
    // The last session's flags: the open interest posted today is their next-day figure (written later, in one transaction).
    if (oiPosted && lastDay && !c.oiHeld && c.openInterest != null && c.openInterest >= 0) {
      const g = lastDay.byOcc.get(c.occ);
      if (g) for (const o of g) {
        if (o.oiNext?.oi === c.openInterest) continue;
        o.oiNext = { day: d, oi: c.openInterest, change: o.oi != null ? c.openInterest - o.oi : null };
        queueOiNextWrite(lastDay.day, o);
      }
    }
  }
  const se = seenExp.get(sym) ?? new Map<string, number>();
  for (const [e, n] of perExp) se.set(e, n);
  seenExp.set(sym, se);
  const sh = shapes.get(sym) ?? new Map<string, { n: number; day: string }>();
  for (const [e, n] of perExp) { const o = sh.get(e); sh.set(e, { n: o && o.day === d ? Math.max(o.n, n) : n, day: d }); }
  for (const e of Array.from(sh.keys())) if (e < d) sh.delete(e);
  shapes.set(sym, sh);
  if (shapes.size > 600) shapes.delete(shapes.keys().next().value as string);
  const rows: BigRow[] = steps.map((s) => ({
    occ: s.occ, type: s.side, strike: s.strike, expiry: s.expiry, added: s.volume, cum: s.cum, first: s.baseline > 0 && s.volume === 0,
    oi: oiOf.get(s.occ) ?? null, last: s.last, bid: s.bid, ask: s.ask, tradeMs: s.tradeMs, delta: s.delta ?? null,
  }));
  const newLegs: LegPrint[] = [];
  const out = flagRead({ symbol: sym, day: d, readMs: asOfMs, spot, rows, mem: memFor(sym), legs: newLegs, posted, oiPosted });
  legs.push(...newLegs);
  if (legs.length > MAX_LEGS) legs = legs.slice(legs.length - MAX_LEGS);
  if (out.length) {
    flags.push(...out);
    if (flags.length > MAX_FLAGS) flags = flags.sort(rankOrders).slice(0, MAX_FLAGS);
    if (ready) {
      try {
        const st = sqlite.prepare(`INSERT OR IGNORE INTO big_orders (day, id, read_ms, symbol, premium, body) VALUES (?, ?, ?, ?, ?, ?)`);
        sqlite.transaction(() => { for (const o of out) st.run(d, o.id, o.readMs, o.symbol, o.premium, JSON.stringify(o)); })();
      } catch (e) { console.warn("[bigOrders] store failed:", (e as Error).message); }
    }
  }
  const ms = performance.now() - t0;
  if (ms > worstFlagMs) worstFlagMs = ms;
  return out.length;
}

// ── On-screen tickers ──────────────────────────────────────────────────────────────────────────────────────────
const onScreenAt = new Map<string, number>();
const TICKER_RE = /^[$^]?[A-Z][A-Z0-9.]{0,9}$/;
/** Note a ticker a screen asked for (the symbol, ticker or symbols of an /api GET). */
export function noteOnScreen(raw: string, nowMs = Date.now()): void {
  const s = String(raw ?? "").trim().toUpperCase();
  if (!TICKER_RE.test(s)) return;
  onScreenAt.set(bare(s), nowMs);
  if (onScreenAt.size > 200) onScreenAt.delete(onScreenAt.keys().next().value as string);
}
export function onScreen(nowMs = Date.now()): string[] {
  return Array.from(onScreenAt.entries()).filter(([, t]) => nowMs - t < ON_SCREEN_TTL_MS).sort((a, b) => b[1] - a[1]).map(([s]) => s).slice(0, ON_SCREEN_MAX);
}
/** Express middleware: a viewing route's GET (VIEWING_ROUTES) naming a valid ticker marks it on screen. Never blocks the request. */
export function onScreenMiddleware(req: Request, _res: unknown, next: () => void): void {
  try {
    if (req.method === "GET") {
      const path = `${req.baseUrl ?? ""}${req.path ?? ""}`.replace(/\/+$/, "");
      const q = req.query as Record<string, unknown>;
      for (const k of ["symbol", "ticker"]) { const t = viewingTicker(path, q[k]); if (t) noteOnScreen(t); }
    }
  } catch { /* never blocks */ }
  next();
}

// ── The scanner ────────────────────────────────────────────────────────────────────────────────────────────────
const scan: ScanState = { sent: [], lastRead: new Map(), cursor: 0 };
const readsToday = new Map<string, number>();
/** List tickers read on every expiry today by the scanner (the coverage line's count). */
const fullReadToday = new Set<string>();
const LIST = new Set(BIG_UNIVERSE.map(bare));
let passStartedMs: number | null = null;
let lastFullPassMs: number | null = null;
let passDone = 0;
let scanTimer: ReturnType<typeof setInterval> | null = null;
let scanning = false;

async function appRequestsLastMinute(): Promise<number | null> {
  try { const m = await import("./schwab"); return m.requestsLastMinute(); } catch { return null; }
}
async function sinceBoot(): Promise<number | null> {
  try { const m = await import("./schwab"); return m.msSinceBoot(); } catch { return null; }
}
async function enginesBusy(): Promise<boolean> {
  try { return (await import("./enginePasses")).enginesInPass().length > 0; } catch { return false; }
}

/** Read one ticker now: its plan's chain windows, one after another. The chains reach observeBigOrders through the observer. */
export async function readTicker(plan: ReadPlan, nowMs = Date.now()): Promise<{ ok: boolean; error: string | null }> {
  const { getOptionChain } = await import("./schwab");
  scan.lastRead.set(plan.symbol, nowMs);
  readsToday.set(plan.symbol, (readsToday.get(plan.symbol) ?? 0) + 1);
  let error: string | null = null;
  for (const w of plan.windows) {
    scan.sent.push(Date.now()); sentLog.push(Date.now());
    // scanOnly: the chain observer keeps this read's flags but not the five-minute or per-read record, unless the
    // ticker is on screen or on the flow scan (server/volRecord.ts recordPolicy).
    const r = w.toDte == null && w.fromDte === 0 ? await getOptionChain(wire(plan.symbol), undefined, { scanOnly: true })
      : await getOptionChain(wire(plan.symbol), w.toDte ?? 1100, { fromDte: w.fromDte, scanOnly: true });
    if ("error" in r) error = r.reason ?? r.error;
    if (w === plan.windows[0]) noteAnswer(plan.symbol, r);
  }
  while (scan.sent.length && Date.now() - scan.sent[0] > 120_000) scan.sent.shift();
  // The coverage line counts a list ticker once a read of it reached every expiry without an error (coversEveryExpiry).
  if (error == null && LIST.has(plan.symbol) && coversEveryExpiry(plan)) fullReadToday.add(plan.symbol);
  return { ok: error == null, error };
}

// Tickers Schwab answers as unknown (renamed or delisted): dropped from the rotation after DROP_AFTER_INVALID in a row.
const invalidStreak = new Map<string, number>();
const droppedTickers = new Set<string>();
function noteAnswer(symbol: string, r: Awaited<ReturnType<typeof import("./schwab")["getOptionChain"]>>): void {
  let contracts = 0, spot: number | null = null;
  if (!("error" in r)) {
    for (const m of [r.callExpDateMap, r.putExpDateMap]) for (const e of Object.keys(m ?? {})) contracts += Object.keys(m[e] ?? {}).length;
    spot = r.underlying?.last ?? null;
  } else if (r.error === "schwab_required") return; // not connected says nothing about the symbol
  const invalid = isInvalidSymbolAnswer("error" in r ? { error: r.error, reason: r.reason ?? null } : { contracts, spot });
  if (noteSymbolAnswer(invalidStreak, droppedTickers, symbol, invalid)) {
    console.warn(`[bigOrders] ${symbol} dropped from the rotation: ${DROP_AFTER_INVALID} invalid-symbol answers in a row (renamed or delisted?)`);
  }
}
/** The rotation without the tickers dropped as invalid. */
export function liveUniverse(): readonly string[] {
  return droppedTickers.size ? BIG_UNIVERSE.filter((s) => !droppedTickers.has(bare(s))) : BIG_UNIVERSE;
}

/** Every request the scanner sent in the last 10 minutes (the rate it achieved), and when it started this session. */
const sentLog: number[] = [];
let scanSinceMs: number | null = null;
async function tick(): Promise<void> {
  if (!isRegularSessionOpen(Date.now())) { scanSinceMs = null; return; }
  if (scanSinceMs == null) scanSinceMs = Date.now();
  while (sentLog.length && Date.now() - sentLog[0] > ACHIEVED_WINDOW_MS) sentLog.shift();
  if (scanning) return;
  scanning = true;
  try {
    const now = Date.now();
    if (etDate(now) !== day) load(etDate(now));
    const screen = onScreen(now);
    const before = scan.cursor;
    const plan = nextRead(scan, { nowMs: now, universe: liveUniverse(), onScreen: screen, appLastMin: await appRequestsLastMinute(), readsToday: (s) => readsToday.get(s) ?? 0, shapeOf: (s) => shapeOf(s), sinceBootMs: await sinceBoot(), enginesBusy: await enginesBusy() });
    if (!plan) return;
    if (!screen.includes(plan.symbol)) {
      if (passStartedMs == null) passStartedMs = now;
      passDone++;
      if (scan.cursor <= before) { lastFullPassMs = Date.now(); passStartedMs = null; passDone = 0; }
    }
    await readTicker(plan, now);
  } catch (e) {
    console.warn("[bigOrders] scan failed:", (e as Error).message);
  } finally {
    scanning = false;
  }
}

export function startBigOrdersScan(): void {
  if (scanTimer || editionFromEnv() === "demo") return;
  scanTimer = setInterval(() => { void tick(); }, 2_000);
  scanTimer.unref?.();
  console.log(`[bigOrders] scanner on: ${BIG_UNIVERSE.length} tickers, every expiry, ${SCAN_BUDGET_PER_MIN} requests a minute at most`);
}

const structCache = new Map<string, ReturnType<typeof readStructures>["rows"]>();

// ── The view ───────────────────────────────────────────────────────────────────────────────────────────────────
export async function buildBigOrders(symbol: string | null, nowMs = Date.now()): Promise<BigOrdersResponse> {
  const d = etDate(nowMs);
  if (d !== day) load(d);
  const sym = symbol ? bare(symbol) : null;
  const screen = onScreen(nowMs);
  const universe = new Set([...BIG_UNIVERSE.map(bare), ...screen]);
  let contracts = 0, expiries = 0;
  for (const m of seenExp.values()) { expiries += m.size; for (const n of m.values()) contracts += n; }
  const rows = flags.filter((o) => !sym || o.symbol === sym).sort(rankOrders).slice(0, 200);
  const lastRows = lastDay ? lastDay.rows.filter((o) => !sym || o.symbol === sym).sort(rankOrders).slice(0, 100) : [];
  // The pairs are worked out once per new leg count and ticker, not on every request.
  const key = `${sym ?? "*"}|${legs.length}|${d}`;
  let structures = structCache.get(key);
  if (!structures) {
    const l = legs.filter((p) => !sym || p.symbol === sym);
    structures = readStructures({ prints: l, posted, today: d }).rows.slice(0, 40);
    if (structCache.size > 50) structCache.clear();
    structCache.set(key, structures);
  }
  const app = await appRequestsLastMinute();
  const own = scan.sent.filter((t) => nowMs - t < 60_000).length;
  const rate = scanRateNow(app, own, SCAN_BUDGET_PER_MIN, yieldAtFor(await sinceBoot()));
  const achieved = achievedPerMin(sentLog, scanSinceMs, nowMs, scanTimer != null && isRegularSessionOpen(nowMs));
  return {
    state: rows.length ? "ok" : "none", reason: rows.length ? null : sym ? `no flag on ${sym} today` : "no flag today", asOfMs: nowMs, day: d, symbol: sym,
    rows, last: lastDay && lastRows.length ? { day: lastDay.day, rows: lastRows } : null, structures,
    coverage: {
      tickers: BIG_UNIVERSE.length, readToday: fullReadToday.size, onScreen: screen,
      // The pass time from what the scanner achieved (pauses for the whale scan and the collector included), not the budget.
      rotationEveryMin: achieved != null && achieved > 0 ? rotationEveryMin(liveUniverse(), screen, achieved, (x) => shapeOf(x, d)) : null,
      achievedPerMin: achieved, day: d, onScreenEveryMin: ON_SCREEN_EVERY_MS / 60_000,
      lastFullPassMs, passDone, contracts, expiries,
      requestsLastMin: own, budgetPerMin: SCAN_BUDGET_PER_MIN, appRequestsLastMin: app, rateNow: rate,
      strikes: STRIKES_TEXT,
    },
  };
}

export async function bigOrdersStats(): Promise<{ worstFlagMs: number; flags: number; legs: number; tickers: number; sized: number; chainBlocks: unknown }> {
  let chainBlocks: unknown = null;
  try { chainBlocks = (await import("./schwab")).chainBlockStats(); } catch { /* not read */ }
  return { worstFlagMs: Math.round(worstFlagMs * 10) / 10, flags: flags.length, legs: legs.length, tickers: seenExp.size, sized: shapes.size, chainBlocks };
}

const SEARCH_RE = /^[$^]?[A-Z][A-Z0-9.]{0,9}$/;
const searchLog = new Map<string, number[]>();
export function registerBigOrdersRoutes(app: Express): void {
  app.get("/api/flow/big-orders", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const typed = req.query.symbol != null ? String(req.query.symbol).trim().toUpperCase() : "";
    if (typed && !SEARCH_RE.test(typed)) return res.status(400).json({ message: "symbol: letters and digits, up to 10" });
    const raw = typed ? (RENAMED[bare(typed)] ?? typed) : "";
    try {
      if (editionFromEnv() === "demo") {
        const { sampleBigOrders } = await import("./bigOrdersSample");
        return res.json(sampleBigOrders(raw || null));
      }
      // A ticker typed into the card: read it now on every expiry, unless it was read in the last minute. Only an
      // equity, ETF or index ticker (searchSymbolOk), only when the read fits the scanner's budget, at most
      // SEARCH_PER_MIN a minute per client, and a ticker never read before is read on its next 60 days first
      // (searchPlan: one request; every expiry from its next read, sized by what this one saw).
      let searchNote: string | null = null;
      if (raw && req.query.scan === "1" && isRegularSessionOpen(Date.now())) {
        const s = bare(raw), last = scan.lastRead.get(s);
        if (!searchSymbolOk(raw)) searchNote = `${s} is not an equity, ETF or index ticker: not read`;
        else if (last == null || Date.now() - last > ON_SCREEN_EVERY_MS) {
          const plan = searchPlan(s, readsToday.get(s) ?? 0, shapeOf(s));
          const used = scan.sent.filter((t) => Date.now() - t < 60_000).length;
          const ok = fitsBudget(plan.windows.length, { used, appLastMin: await appRequestsLastMinute(), sinceBootMs: await sinceBoot(), enginesBusy: await enginesBusy() });
          if (!ok) searchNote = `${s} not read now: the request budget is in use; it is read on the next free minute`;
          else if (!searchAllowed(String(req.ip ?? "?"), Date.now(), searchLog)) searchNote = `${s} not read now: at most ${SEARCH_PER_MIN} searches a minute`;
          else await Promise.race([readTicker(plan), new Promise((r) => setTimeout(r, 20_000))]);
          if (searchNote) noteOnScreen(s);
        }
      }
      if (searchNote) return res.json({ ...(await buildBigOrders(raw)), searchNote });
      res.json(await buildBigOrders(raw || null));
    } catch (e: any) {
      console.warn("[bigOrders] read failed:", String(e?.message ?? e).slice(0, 200));
      res.status(500).json({ message: "big orders read failed" });
    }
  });
  app.get("/api/flow/big-orders-stats", async (_req, res) => { res.setHeader("Cache-Control", "no-store"); res.json(await bigOrdersStats()); });
}
