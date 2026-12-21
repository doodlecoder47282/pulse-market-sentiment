// Net premium, Flow Tide and the Contract chart for any stored contract (docs/HMDI_FRAMEWORK.md section 9).
//
// One source: the contract_vol_5m record (server/contractVolume.ts), read here and summed by shared/netPremium.ts
// with the one side rule (shared/printSide.ts, also behind server/flow.ts classifyAggressor). No Schwab request
// is made here: the record is filled by the chain reads the terminal already makes. The demo edition sums made-up
// rows of the same shape (server/netPremiumSample.ts) and says sample.
//
//   GET /api/net-premium?symbol=SPY&range=1D|5D       one ticker
//   GET /api/flow-tide?range=1D|5D                     the put/call recorder's set (server/flow.ts FLOW_TIDE_SYMBOLS)
//   GET /api/net-premium/contracts?symbol=SPY          the stored contracts of the latest session, by premium
//   GET /api/net-premium/contract?occ=...&bucketMs=    one stored contract's chart bars
// Every query is parameterized; symbols and contract names are checked before any read.

import type { Express } from "express";
import { sqlite } from "./storage";
import { editionFromEnv } from "../shared/edition";
import { etDate, isRegularSessionOpen } from "./exchangeCalendar";
import { etTime } from "../shared/etTime";
import { tickerSpelling } from "../shared/tickerFlow";
import {
  askShareOf, contractBars, partsFromRows, rollupFromAggs, sessionsHeld, RANGE_SESSIONS, TIDE_MAX_DTE, withinDte,
  type CoveragePart, type NetPremiumResponse, type PremiumAgg, type PremiumFreshness, type PremiumRange, type PremiumRow, type PremiumState, type StoredChartResponse, type StoredContract, type StoredContractsResponse,
} from "../shared/netPremium";
import { lastRecordedReadMs } from "./contractVolume";
import { FLOW_TIDE_SYMBOLS, MAG7_TIDE_SYMBOLS } from "./flow";
import { sampleRows } from "./netPremiumSample";
import { createPremiumReader, type SqlDb } from "./premiumRecord";
import { historyView, isHistoryRange, type HistoryRange, type PremiumDay, type PremiumHistoryView } from "../shared/premiumHistory";
import { initPremiumDaily, readPremiumDays, savePremiumDays, setCloses, type HistoryDb } from "./premiumHistory";
import { sessionCloseMs } from "../shared/exchangeCalendar";

/** A read older than this in the session is stale: the put/call recorder reads its set every 10 minutes. */
export const LIVE_MAX_AGE_MS = 15 * 60_000;
const SYMBOL_RE = /^\$?[A-Z][A-Z0-9./]{0,9}$/;
const OCC_RE = /^[A-Z]{1,6}\d{6}[CP]\d{8}$/;



/** "SPY", "spx", "^GSPC" to the stored spelling ("SPY", "$SPX"); null when it is not a ticker. */
export function storedSymbol(raw: unknown): string | null {
  const s = tickerSpelling(String(raw ?? ""));
  return s && SYMBOL_RE.test(s) ? s : null;
}

const isDemo = () => editionFromEnv() === "demo";

// The record, read through the grouped and cached reader (server/premiumRecord.ts): a finished session is read
// once, a request reads only today's newest steps.
const reader = createPremiumReader(sqlite as unknown as SqlDb);

// A finished session is read once per process; at about 4.5M rows that first read of Flow Tide 5D took 2.7 s in
// one go (benchmark in PR #369). So after boot, and every 30 minutes after, the finished sessions of the panels'
// usual reads are read one symbol and session at a time, with a pause between, so no single read holds the server
// long (the longest, SPY's busiest session, about 0.25 s) and a request finds them read.
const WARM_TICKERS = ["SPY", "$SPX", "QQQ"];
let warming = false;
async function warmFinishedSessions(): Promise<void> {
  if (warming || isDemo()) return;
  warming = true;
  try {
    const now = () => Date.now();
    const jobs: Array<[string, number | null]> = [...FLOW_TIDE_SYMBOLS.map((s) => [s, TIDE_MAX_DTE] as [string, number | null]), ...WARM_TICKERS.map((s) => [s, null] as [string, number | null])];
    for (const [sym, dte] of jobs) {
      for (const day of reader.heldDays(sym, now()).slice(0, RANGE_SESSIONS["5D"])) {
        if (day >= etDate(now())) continue;
        try { reader.dayPart(sym, day, dte, now()); } catch { /* a failed read is tried again on the next pass or request */ }
        await new Promise((r) => setTimeout(r, 250));
      }
    }
    // Keep each finished session's sums for the longer views (R-C16), so the history grows with no one looking.
    if (historyReady) for (const sym of new Set([...WARM_TICKERS, ...FLOW_TIDE_SYMBOLS])) {
      try { savePremiumDays(sqlite as unknown as HistoryDb, sym, finishedPremiumDays(sym, now()), now()); } catch { /* tried again on the next pass */ }
      await new Promise((r) => setTimeout(r, 100));
    }
  } finally { warming = false; }
}

function freshnessOf(latestDay: string | null, lastReadMs: number | null, nowMs: number): PremiumFreshness | null {
  if (!latestDay) return null;
  if (!isRegularSessionOpen(nowMs)) return "closed";
  if (latestDay !== etDate(nowMs)) return "earlier_session";
  return lastReadMs != null && nowMs - lastReadMs <= LIVE_MAX_AGE_MS ? "live" : "stale";
}

function build(kind: "ticker" | "tide", symbol: string | null, symbols: readonly string[], range: PremiumRange, nowMs: number, tidePrice = "SPY"): NetPremiumResponse {
  const maxDte = kind === "tide" ? TIDE_MAX_DTE : null;
  const priceSymbol = kind === "tide" ? tidePrice : symbol!;
  const base = { kind, symbol, symbols: [...symbols], range, asOfMs: nowMs, maxDte, priceSymbol };
  const sample = isDemo();
  let held: string[];
  let byDay: Map<string, { aggs: PremiumAgg[]; coverage: CoveragePart }>;
  let present: Map<string, Set<string>>;
  if (sample) {
    let rows = symbols.flatMap((s) => sampleRows(s, nowMs, RANGE_SESSIONS[range]));
    if (maxDte != null) rows = withinDte(rows, maxDte);
    held = sessionsHeld(rows);
    byDay = partsFromRows(rows);
    present = new Map(held.map((d) => [d, new Set(rows.filter((r) => r.day === d).map((r) => r.symbol))]));
  } else {
    ({ held, byDay, present } = reader.read(symbols, RANGE_SESSIONS[range], maxDte, nowMs));
  }
  if (!held.length) {
    return { ...base, state: "not_read", freshness: null, sample, lastReadMs: null, lastReadKind: null, rollup: null, missing: kind === "tide" ? [...symbols] : [],
      reason: kind === "tide"
        ? "no contract record for any ticker of the set in the last ten sessions: their chains were not read"
        : `no contract record for ${symbol} in the last ten sessions: its option chain was not read while the market was open` };
  }
  const rollup = rollupFromAggs(held, byDay, range);
  const latest = rollup.sessions[rollup.sessions.length - 1];
  const latestDay = latest?.day ?? null;
  // The latest chain read this process recorded; after a restart (or a read that added nothing) only the start of
  // the newest step is known, and the reply says which it is.
  let lastReadMs: number | null = null;
  if (!sample) for (const s of symbols) { const m = lastRecordedReadMs(s); if (m != null && etDate(m) === latestDay && (lastReadMs == null || m > lastReadMs)) lastReadMs = m; }
  const lastReadKind: "read" | "step_start" | null = lastReadMs != null ? "read" : latest?.lastStepMs != null ? "step_start" : null;
  if (lastReadMs == null) lastReadMs = latest?.lastStepMs ?? null;
  const inLatest = latestDay ? present.get(latestDay) ?? new Set<string>() : new Set<string>();
  const missing = kind === "tide" ? symbols.filter((s) => !inLatest.has(s)) : [];
  const state: PremiumState = rollup.steps > 0 ? "ok" : "none";
  // Flow Tide: each ticker's own net call and net put over the same sessions, so the card shows which names drive the
  // tide. The per-symbol parts come from the same cached reader (a finished session is read once).
  let bySymbol: NetPremiumResponse["bySymbol"];
  if (kind === "tide") {
    bySymbol = [];
    for (const s of symbols) {
      try {
        let part: ReturnType<typeof rollupFromAggs> | null = null;
        if (sample) {
          let rows = sampleRows(s, nowMs, RANGE_SESSIONS[range]);
          if (maxDte != null) rows = withinDte(rows, maxDte);
          const h = sessionsHeld(rows).filter((d) => held.includes(d));
          if (h.length) part = rollupFromAggs(h, partsFromRows(rows), range);
        } else {
          const one = reader.read([s], RANGE_SESSIONS[range], maxDte, nowMs);
          const h = one.held.filter((d) => held.includes(d));
          if (h.length) part = rollupFromAggs(h, one.byDay, range);
        }
        if (part) bySymbol.push({ symbol: s, netCall: part.netCall, netPut: part.netPut, total: part.total });
      } catch { /* that ticker is left out of the bars; the tide's own sums are unaffected */ }
    }
    bySymbol.sort((a, b) => Math.abs(b.netCall - b.netPut) - Math.abs(a.netCall - a.netPut));
  }
  return { ...base, state, freshness: freshnessOf(latestDay, lastReadMs, nowMs), sample, lastReadMs, lastReadKind, rollup, missing, bySymbol,
    reason: state === "none" ? "contracts were recorded, but no volume was added after their first read" : null };
}

// Replies are kept briefly: in the session the record grows every few minutes; outside it, it does not change.
const cache = new Map<string, { at: number; data: NetPremiumResponse }>();
const CACHE_MAX = 200;
function cached(key: string, nowMs: number, make: () => NetPremiumResponse): NetPremiumResponse {
  const ttl = isRegularSessionOpen(nowMs) ? 30_000 : 5 * 60_000;
  const hit = cache.get(key);
  if (hit && nowMs - hit.at < ttl) return hit.data;
  const data = make();
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
  cache.set(key, { at: nowMs, data });
  return data;
}

export function netPremium(symbol: string, range: PremiumRange, nowMs = Date.now()): NetPremiumResponse {
  return cached(`t|${symbol}|${range}`, nowMs, () => build("ticker", symbol, [symbol], range, nowMs));
}

export function flowTide(range: PremiumRange, nowMs = Date.now(), set: "market" | "mag7" = "market"): NetPremiumResponse {
  if (set === "mag7") return cached(`tide-mag7|${range}`, nowMs, () => ({ ...build("tide", null, MAG7_TIDE_SYMBOLS, range, nowMs, "QQQ"), set: "mag7" as const }));
  return cached(`tide|${range}`, nowMs, () => build("tide", null, FLOW_TIDE_SYMBOLS, range, nowMs));
}


function expiryCounts(list: readonly StoredContract[]): Array<{ expiry: string; contracts: number }> {
  const m = new Map<string, number>();
  for (const c of list) m.set(c.expiry, (m.get(c.expiry) ?? 0) + 1);
  return [...m].map(([expiry, contracts]) => ({ expiry, contracts })).sort((a, b) => a.expiry.localeCompare(b.expiry));
}

/** The stored contracts of `symbol` in the latest session it has, busiest first by premium (at most `limit`). */
export function storedContracts(symbol: string, nowMs = Date.now(), limit = 40, expiry: string | null = null): StoredContractsResponse {
  // Every expiry the session's record holds, so one beyond the busiest 40 contracts can be picked (R-C15).
  const pick = (day: string | null, list: StoredContract[], total: number, sample: boolean, expiries: Array<{ expiry: string; contracts: number }> = []): StoredContractsResponse =>
    ({ symbol, day, state: day ? "ok" : "not_read", sample, contracts: list.slice(0, limit), total, expiries, expiry, reason: day ? null : `no contract record for ${symbol} in the last ten sessions` });
  if (isDemo()) {
    const rows = sampleRows(symbol, nowMs, 1);
    const day = rows[0]?.day ?? null;
    const by = new Map<string, StoredContract>();
    const rowsBy = new Map<string, typeof rows>();
    for (const r of rows) {
      const c = by.get(r.occ) ?? { occ: r.occ, expiry: r.expiry, strike: r.strike, side: r.side, volume: 0, baseline: 0, premium: 0, lastStepMs: 0, oi: null };
      c.volume += r.vol; c.baseline += r.baseline; c.premium += r.prem; c.lastStepMs = Math.max(c.lastStepMs, r.step);
      if (r.oi != null) c.oi = r.oi;
      by.set(r.occ, c);
      const a = rowsBy.get(r.occ) ?? []; a.push(r); rowsBy.set(r.occ, a);
    }
    for (const c of by.values()) Object.assign(c, askShareOf(rowsBy.get(c.occ) ?? []));
    const all = [...by.values()].sort((a, b) => b.premium - a.premium || a.occ.localeCompare(b.occ));
    const list = expiry ? all.filter((c) => c.expiry === expiry) : all;
    return pick(day, list, list.length, true, expiryCounts(all));
  }
  const day = (sqlite.prepare(`SELECT MAX(day) AS d FROM contract_vol_5m WHERE symbol = ?`).get(symbol) as { d: string | null } | undefined)?.d ?? null;
  if (!day) return pick(null, [], 0, false);
  const list = (expiry
    ? sqlite.prepare(
      `SELECT occ, expiry, strike, side, SUM(vol) AS volume, SUM(baseline) AS baseline, SUM(prem) AS premium, MAX(step) AS lastStepMs
       FROM contract_vol_5m WHERE day = ? AND symbol = ? AND expiry = ? GROUP BY occ ORDER BY premium DESC, occ LIMIT ?`).all(day, symbol, expiry, limit)
    : sqlite.prepare(
      `SELECT occ, expiry, strike, side, SUM(vol) AS volume, SUM(baseline) AS baseline, SUM(prem) AS premium, MAX(step) AS lastStepMs
       FROM contract_vol_5m WHERE day = ? AND symbol = ? GROUP BY occ ORDER BY premium DESC, occ LIMIT ?`).all(day, symbol, limit)) as StoredContract[];
  // For the picker: each listed contract's open interest at its last read that carried one, and its at-ask share.
  try {
    const q = sqlite.prepare(`SELECT vol, last, bid, ask, oi FROM contract_vol_5m WHERE day = ? AND occ = ? ORDER BY step`);
    for (const c of list) {
      const rs = q.all(day, c.occ) as Array<{ vol: number; last: number | null; bid: number | null; ask: number | null; oi: number | null }>;
      let oi: number | null = null;
      for (const r of rs) if (r.oi != null) oi = r.oi;
      Object.assign(c, { oi }, askShareOf(rs));
    }
  } catch { /* the picker shows "n/a" for these */ }
  const expiries = sqlite.prepare(`SELECT expiry, COUNT(DISTINCT occ) AS contracts FROM contract_vol_5m WHERE day = ? AND symbol = ? GROUP BY expiry ORDER BY expiry`).all(day, symbol) as Array<{ expiry: string; contracts: number }>;
  const total = expiries.reduce((a, e) => a + e.contracts, 0);
  return pick(day, list, expiry ? expiries.find((e) => e.expiry === expiry)?.contracts ?? 0 : total, false, expiries);
}


/** One stored contract's bars for its latest session (or `day`), `bucketMs` a multiple of five minutes. */
export function storedContractChart(occ: string, bucketMs: number, day: string | null, nowMs = Date.now()): StoredChartResponse {
  let rows: Array<PremiumRow & { oi: number | null }>;
  const sample = isDemo();
  if (sample) {
    const root = occ.replace(/\d{6}[CP]\d{8}$/, "");
    const sym = root === "SPXW" || root === "SPX" ? "$SPX" : root;
    const all = sampleRows(sym, nowMs, 5).filter((r) => r.occ === occ);
    const d = day ?? all.reduce<string | null>((x, r) => (x == null || r.day > x ? r.day : x), null);
    rows = all.filter((r) => r.day === d) as typeof rows;
  } else {
    const d = day ?? ((sqlite.prepare(`SELECT MAX(day) AS d FROM contract_vol_5m WHERE occ = ?`).get(occ) as { d: string | null } | undefined)?.d ?? null);
    rows = d ? sqlite.prepare(`SELECT day, occ, step, symbol, expiry, strike, side, vol, baseline, prem, last, bid, ask, oi FROM contract_vol_5m WHERE occ = ? AND day = ? ORDER BY step`).all(occ, d) as typeof rows : [];
  }
  const b = contractBars(rows, bucketMs, (ms) => etTime(ms));
  const lastRow = rows[rows.length - 1];
  const lastWith = <K extends "last" | "bid" | "ask" | "oi">(k: K) => { for (let i = rows.length - 1; i >= 0; i--) if (rows[i][k] != null) return rows[i][k] as number; return null; };
  return {
    key: occ, occ, symbol: lastRow?.symbol ?? null, expiry: lastRow?.expiry ?? null, strike: lastRow?.strike ?? null, side: lastRow?.side ?? null,
    day: lastRow?.day ?? day ?? null, bucketMs, bars: b.bars, firstTs: rows[0]?.step ?? null, lastTs: lastRow?.step ?? null,
    state: !rows.length ? "not_read" : b.steps > 0 ? "ok" : "none", sample, source: "stored",
    baseline: b.baseline, premium: b.premium, atAsk: b.atAsk, atBid: b.atBid, between: b.between, noQuote: b.noQuote, steps: b.steps,
    last: lastWith("last"), bid: lastWith("bid"), ask: lastWith("ask"), oi: lastWith("oi"),
    reason: !rows.length ? `no record for ${occ} in the last ten sessions` : b.steps > 0 ? null : "recorded, but no volume added after its first read",
  };
}

// ── Longer views (R-C16): each finished session's sums kept as one row, with the underlying's close ───────────────────

const historyReady = isDemo() ? false : initPremiumDaily(sqlite as unknown as HistoryDb);
const DAY_DONE_AFTER_CLOSE_MS = 35 * 60_000;
const dayFinished = (day: string, nowMs: number) => { const c = sessionCloseMs(day); return day < etDate(nowMs) || (c != null && nowMs > c + DAY_DONE_AFTER_CLOSE_MS); };

/** The finished sessions the five-minute record still holds for `symbol`, as day rows (no close yet). */
export function finishedPremiumDays(symbol: string, nowMs: number): PremiumDay[] {
  let held: string[];
  let byDay: Map<string, { aggs: PremiumAgg[]; coverage: CoveragePart }>;
  if (isDemo()) { const rows = sampleRows(symbol, nowMs, 10); held = sessionsHeld(rows); byDay = partsFromRows(rows); }
  else ({ held, byDay } = reader.read([symbol], 10, null, nowMs));
  const out: PremiumDay[] = [];
  for (const day of held) {
    if (!dayFinished(day, nowMs)) continue;
    const t = rollupFromAggs([day], byDay, "1D");
    out.push({ day, netCall: t.netCall, netPut: t.netPut, total: t.total, classifiedPct: t.classifiedPct, steps: t.steps, close: null });
  }
  return out.sort((a, b) => a.day.localeCompare(b.day));
}

const historyHeld = new Map<string, { at: number; v: PremiumHistoryView }>();
type Closes = (symbol: string) => Promise<Map<string, number>>;
const schwabCloses: Closes = async (symbol) => {
  const out = new Map<string, number>();
  try {
    const { getPriceHistory } = await import("./schwab");
    const h = await getPriceHistory(symbol, "year", 1, "daily", 1);
    for (const c of h.candles ?? []) if (Number.isFinite(c.close)) out.set(etDate(c.datetime + 12 * 3600_000), c.close);
  } catch { /* closes stay not read; the rows are still kept */ }
  return out;
};

/** The 1M, 3M or 1Y view: saves what the record holds, then reads every kept row. */
export async function premiumHistory(symbol: string, range: HistoryRange, nowMs = Date.now(), closesFor: Closes = schwabCloses): Promise<PremiumHistoryView> {
  const key = `${symbol}|${range}`;
  const hit = historyHeld.get(key);
  if (hit && nowMs - hit.at < 5 * 60_000) return hit.v;
  const fresh = finishedPremiumDays(symbol, nowMs);
  let days: PremiumDay[];
  if (isDemo()) days = fresh;
  else if (!historyReady) return historyView(symbol, range, [], false, "the history table could not be opened");
  else { savePremiumDays(sqlite as unknown as HistoryDb, symbol, fresh, nowMs); days = readPremiumDays(sqlite as unknown as HistoryDb, symbol); }
  if (days.some((d) => d.close == null)) {
    const closes = await closesFor(symbol);
    if (!isDemo() && closes.size) setCloses(sqlite as unknown as HistoryDb, symbol, closes);
    days = days.map((d) => (d.close == null && closes.has(d.day) ? { ...d, close: closes.get(d.day)! } : d));
  }
  const v = historyView(symbol, range, days, isDemo(), days.length ? null : `no finished session of ${symbol} is in the record: its option chain was not read while the market was open`);
  if (historyHeld.size > 200) historyHeld.clear();
  historyHeld.set(key, { at: nowMs, v });
  return v;
}

const rangeOf = (v: unknown): PremiumRange | null => (v == null || v === "" ? "1D" : v === "1D" || v === "5D" ? v : null);

export function registerNetPremiumRoutes(app: Express): void {
  if (!isDemo()) {
    setTimeout(() => void warmFinishedSessions(), 45_000).unref?.();
    setInterval(() => void warmFinishedSessions(), 30 * 60_000).unref?.();
  }
  app.get("/api/net-premium", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const symbol = storedSymbol(req.query.symbol);
    const range = rangeOf(req.query.range);
    if (!symbol) return res.status(400).json({ error: "bad_symbol", message: "symbol must be a ticker such as SPY or SPX" });
    if (!range) return res.status(400).json({ error: "bad_range", message: "range must be 1D or 5D" });
    try { res.json(netPremium(symbol, range)); }
    catch (e: any) { res.status(500).json({ error: "net_premium_failed", message: String(e?.message ?? e).slice(0, 200) }); }
  });
  app.get("/api/net-premium/history", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const symbol = storedSymbol(req.query.symbol);
    if (!symbol) return res.status(400).json({ error: "bad_symbol", message: "symbol must be a ticker such as SPY or SPX" });
    if (!isHistoryRange(req.query.range)) return res.status(400).json({ error: "bad_range", message: "range must be 1M, 3M or 1Y" });
    try { res.json(await premiumHistory(symbol, req.query.range)); }
    catch (e: any) { res.status(500).json({ error: "premium_history_failed", message: String(e?.message ?? e).slice(0, 200) }); }
  });
  app.get("/api/flow-tide", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const range = rangeOf(req.query.range);
    if (!range) return res.status(400).json({ error: "bad_range", message: "range must be 1D or 5D" });
    const set = req.query.set == null || req.query.set === "" || req.query.set === "market" ? "market" : req.query.set === "mag7" ? "mag7" : null;
    if (!set) return res.status(400).json({ error: "bad_set", message: "set must be market or mag7" });
    try { res.json(flowTide(range, Date.now(), set)); }
    catch (e: any) { res.status(500).json({ error: "flow_tide_failed", message: String(e?.message ?? e).slice(0, 200) }); }
  });
  app.get("/api/net-premium/contracts", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const symbol = storedSymbol(req.query.symbol);
    if (!symbol) return res.status(400).json({ error: "bad_symbol", message: "symbol must be a ticker such as SPY or SPX" });
    const expiry = typeof req.query.expiry === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.query.expiry) ? req.query.expiry : null;
    try { res.json(storedContracts(symbol, Date.now(), 40, expiry)); }
    catch (e: any) { res.status(500).json({ error: "stored_contracts_failed", message: String(e?.message ?? e).slice(0, 200) }); }
  });
  app.get("/api/net-premium/contract", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const occ = String(req.query.occ ?? "").replace(/\s+/g, "").toUpperCase();
    if (!OCC_RE.test(occ)) return res.status(400).json({ error: "bad_contract", message: "occ must be an option symbol such as SPY261218C00685000" });
    const day = typeof req.query.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.query.day) ? req.query.day : null;
    const raw = Number(req.query.bucketMs);
    const bucketMs = [5, 15, 30].map((m) => m * 60_000).includes(raw) ? raw : 5 * 60_000;
    try { res.json(storedContractChart(occ, bucketMs, day)); }
    catch (e: any) { res.status(500).json({ error: "contract_chart_failed", message: String(e?.message ?? e).slice(0, 200) }); }
  });
}
