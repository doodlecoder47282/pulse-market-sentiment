// Big orders (UOA on every expiry): the flags of shared/bigOrders.ts on every fresh chain the terminal reads, plus a
// scanner that reads a wide list of tickers on a request budget, on-screen tickers first.
//
// Reuse first: the chain observer (server/contractVolume.ts recordChainVolumes) hands each fresh chain's added volume
// here, whoever asked for the chain (a panel, the whale scan, the flow collector or this scanner), so a chain is read
// from Schwab once and flagged once. The scanner only fills the gaps, at SCAN_BUDGET_PER_MIN (about a third of the
// desk's 100 a minute) and never while the whole desk is near its limit. Flags are kept in SQLite (big_orders), one
// row per contract per read, so a restart keeps the day and the next session can add the open interest. The whale rule
// (server/flowAlertEngine.ts) and its alerts are not touched. Read-only: no message, no order.

import type { Express, Request } from "express";
import { sqlite } from "./storage";
import { editionFromEnv } from "../shared/edition";
import { etDate, isRegularSessionOpen, prevTradingDay } from "../shared/exchangeCalendar";
import {
  BIG_UNIVERSE, bare, flagRead, newMemory, nextRead, ON_SCREEN_EVERY_MS, ON_SCREEN_MAX, ON_SCREEN_TTL_MS, rankOrders, rotationEveryMin, scanRateNow,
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
  readsToday.clear();
  if (!ready) return;
  try {
    const prev = prevTradingDay(d);
    const rows = sqlite.prepare(`SELECT day, body FROM big_orders WHERE day IN (?, ?)`).all(d, prev) as Array<{ day: string; body: string }>;
    const prevRows: BigOrder[] = [];
    for (const r of rows) {
      const o = JSON.parse(r.body) as BigOrder;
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
    oiOf.set(c.occ, c.oiHeld || c.openInterest == null || c.openInterest < 0 ? null : c.openInterest);
    // The last session's flags: the open interest posted today is their next-day figure.
    if (oiPosted && lastDay && !c.oiHeld && c.openInterest != null && c.openInterest >= 0) {
      const g = lastDay.byOcc.get(c.occ);
      if (g) for (const o of g) {
        if (o.oiNext?.oi === c.openInterest) continue;
        o.oiNext = { day: d, oi: c.openInterest, change: o.oi != null ? c.openInterest - o.oi : null };
        try { sqlite.prepare(`UPDATE big_orders SET body = ? WHERE day = ? AND id = ?`).run(JSON.stringify(o), lastDay.day, o.id); } catch { /* shown, not kept */ }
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
  const out = flagRead({ symbol: sym, day: d, readMs: asOfMs, spot, rows, mem: memFor(sym), legs: newLegs, posted });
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
/** Express middleware: every interactive /api GET that names a ticker marks it on screen. Never blocks the request. */
export function onScreenMiddleware(req: Request, _res: unknown, next: () => void): void {
  try {
    if (req.method === "GET") {
      const q = req.query as Record<string, unknown>;
      for (const k of ["symbol", "ticker"]) if (typeof q[k] === "string") noteOnScreen(q[k] as string);
      if (typeof q.symbols === "string") for (const s of (q.symbols as string).split(",").slice(0, 20)) noteOnScreen(s);
    }
  } catch { /* never blocks */ }
  next();
}

// ── The scanner ────────────────────────────────────────────────────────────────────────────────────────────────
const scan: ScanState = { sent: [], lastRead: new Map(), cursor: 0 };
const readsToday = new Map<string, number>();
let passStartedMs: number | null = null;
let lastFullPassMs: number | null = null;
let passDone = 0;
let scanTimer: ReturnType<typeof setInterval> | null = null;
let scanning = false;

async function appRequestsLastMinute(): Promise<number | null> {
  try { const m = await import("./schwab"); return m.requestsLastMinute(); } catch { return null; }
}

/** Read one ticker now: its plan's chain windows, one after another. The chains reach observeBigOrders through the observer. */
export async function readTicker(plan: ReadPlan, nowMs = Date.now()): Promise<{ ok: boolean; error: string | null }> {
  const { getOptionChain } = await import("./schwab");
  scan.lastRead.set(plan.symbol, nowMs);
  readsToday.set(plan.symbol, (readsToday.get(plan.symbol) ?? 0) + 1);
  let error: string | null = null;
  for (const w of plan.windows) {
    scan.sent.push(Date.now());
    const r = w.toDte == null && w.fromDte === 0 ? await getOptionChain(wire(plan.symbol))
      : await getOptionChain(wire(plan.symbol), w.toDte ?? 1100, { fromDte: w.fromDte });
    if ("error" in r) error = r.reason ?? r.error;
  }
  while (scan.sent.length && Date.now() - scan.sent[0] > 120_000) scan.sent.shift();
  return { ok: error == null, error };
}

async function tick(): Promise<void> {
  if (scanning || !isRegularSessionOpen(Date.now())) return;
  scanning = true;
  try {
    const now = Date.now();
    if (etDate(now) !== day) load(etDate(now));
    const screen = onScreen(now);
    const before = scan.cursor;
    const plan = nextRead(scan, { nowMs: now, universe: BIG_UNIVERSE, onScreen: screen, appLastMin: await appRequestsLastMinute(), readsToday: (s) => readsToday.get(s) ?? 0, shapeOf: (s) => shapeOf(s) });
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
  const rate = scanRateNow(app, own);
  return {
    state: rows.length ? "ok" : "none", reason: rows.length ? null : sym ? `no flag on ${sym} today` : "no flag today", asOfMs: nowMs, day: d, symbol: sym,
    rows, last: lastDay && lastRows.length ? { day: lastDay.day, rows: lastRows } : null, structures,
    coverage: {
      tickers: universe.size, readToday: new Set([...seenExp.keys()]).size, onScreen: screen,
      rotationEveryMin: rotationEveryMin(BIG_UNIVERSE, screen, rate, (x) => shapeOf(x, d)), onScreenEveryMin: ON_SCREEN_EVERY_MS / 60_000,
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
export function registerBigOrdersRoutes(app: Express): void {
  app.get("/api/flow/big-orders", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const raw = req.query.symbol != null ? String(req.query.symbol).trim().toUpperCase() : "";
    if (raw && !SEARCH_RE.test(raw)) return res.status(400).json({ message: "symbol: letters and digits, up to 10" });
    try {
      if (editionFromEnv() === "demo") {
        const { sampleBigOrders } = await import("./bigOrdersSample");
        return res.json(sampleBigOrders(raw || null));
      }
      // A ticker typed into the card: read it now on every expiry, unless it was read in the last minute.
      if (raw && req.query.scan === "1" && isRegularSessionOpen(Date.now())) {
        const s = bare(raw), last = scan.lastRead.get(s);
        if (last == null || Date.now() - last > ON_SCREEN_EVERY_MS) {
          const { readPlan } = await import("../shared/bigOrders");
          await Promise.race([readTicker(readPlan(s, readsToday.get(s) ?? 0, shapeOf(s))), new Promise((r) => setTimeout(r, 20_000))]);
        }
      }
      res.json(await buildBigOrders(raw || null));
    } catch (e: any) {
      console.warn("[bigOrders] read failed:", String(e?.message ?? e).slice(0, 200));
      res.status(500).json({ message: "big orders read failed" });
    }
  });
  app.get("/api/flow/big-orders-stats", async (_req, res) => { res.setHeader("Cache-Control", "no-store"); res.json(await bigOrdersStats()); });
}
