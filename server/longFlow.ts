// server/longFlow.ts
//
// Long-dated positions followed from day to day (shared/longFlow.ts holds the rules). Fed by the chain observer
// (server/contractVolume.ts) with every fresh chain the terminal reads, whoever asked for it: the Big orders scanner
// reads every expiry of its list, the flow collector SPY, SPX and QQQ to their last. No Schwab request of its own.
//
// Kept in SQLite: one row per position (long_flow), one small row per leg per session (long_flow_days). At most
// MAX_FOLLOWED positions at once, so about 600 to 1,200 day rows a session. A position is written when its open interest
// changes or it is new, else at most every WRITE_EVERY_MS, in one transaction in a later turn of the event loop.
// Fail-soft: a storage error is logged and the chain read is unaffected.

import type { Express } from "express";
import { sqlite } from "./storage";
import { editionFromEnv } from "../shared/edition";
import { etDate } from "../shared/exchangeCalendar";
import { bare } from "../shared/bigOrders";
import { longResponse, newLongBook, observeLong, rangeKey, settleLong, type LongBook, type LongFlowResponse, type LongItem, type LongRow } from "../shared/longFlow";
import { longRange } from "./longRange";
import { initLongFlow, loadLong, loadRanges, pruneLong, saveLong, saveRange, type KeptRange, type LongDb } from "./longFlowStore";
import type { SettlementStyle } from "./timeToExpiry";

export const WRITE_EVERY_MS = 10 * 60_000;

let ready = false;
try { initLongFlow(sqlite as unknown as LongDb); ready = true; } catch (e) { console.warn("[longFlow] init failed:", (e as Error).message); }

let book: LongBook | null = null;
let bookDay = "";
function theBook(day: string, nowMs: number): LongBook {
  if (!book) { try { book = ready ? loadLong(sqlite as unknown as LongDb, day) : newLongBook(); } catch (e) { console.warn("[longFlow] load failed:", (e as Error).message); book = newLongBook(); ready = false; } }
  if (bookDay !== day) {
    const running = bookDay !== "";
    bookDay = day;
    queue(settleLong(book, day, nowMs), true);
    for (const id of Array.from(written.keys())) if (!book.items.has(id)) written.delete(id);
    if (running && ready) { try { pruneLong(sqlite as unknown as LongDb, day); } catch (e) { console.warn("[longFlow] prune failed:", (e as Error).message); } }
  }
  return book;
}

// Writes wait for a later turn of the event loop, in one transaction.
const pending = new Set<LongItem>();
const written = new Map<string, { ms: number; oi: string }>();
let timer: ReturnType<typeof setImmediate> | null = null;
const oiKey = (it: LongItem) => `${it.done ?? ""}|${it.splits.length}|${it.splitCheck?.day ?? ""}|${it.legs.map((l) => `${l.days[l.days.length - 1]?.day}:${l.days[l.days.length - 1]?.oi}:${l.events.length}`).join("|")}`;
function queue(items: readonly LongItem[], now = false): void {
  if (!ready) return;
  const ms = Date.now();
  for (const it of items) { const w = written.get(it.id); if (now || !w || w.oi !== oiKey(it) || ms - w.ms > WRITE_EVERY_MS) pending.add(it); }
  if (pending.size && !timer) timer = setImmediate(flushLong);
}
/** Write what is waiting. Returns the positions written. */
export function flushLong(): number {
  timer = null;
  const items = Array.from(pending); pending.clear();
  if (!items.length || !ready) return 0;
  try { saveLong(sqlite as unknown as LongDb, items); const ms = Date.now(); for (const it of items) written.set(it.id, { ms, oi: oiKey(it) }); return items.length; }
  catch (e) { console.warn("[longFlow] not kept:", (e as Error).message); return 0; }
}

export interface LongObserved { occ: string; side: "C" | "P"; strike: number; expiry: string; volume: number | null; openInterest: number | null; oiHeld: boolean; bid: number | null; ask: number | null; last: number | null; tradeTimeMs: number | null; style?: SettlementStyle }

// The range options price to each followed expiry (server/longRange.ts), from the same chains. Kept until read again.
let ranges: Map<string, KeptRange> | null = null;
const rangedAt = new Map<string, number>();
function theRanges(day: string): Map<string, KeptRange> {
  if (!ranges) { try { ranges = ready ? loadRanges(sqlite as unknown as LongDb, day) : new Map(); } catch (e) { console.warn("[longFlow] ranges not loaded:", (e as Error).message); ranges = new Map(); } }
  return ranges;
}
/** Prices the expiries of the followed positions this chain holds, at most every WRITE_EVERY_MS each. Returns how many. */
function observeRanges(b: LongBook, symbol: string, asOfMs: number, flat: readonly LongObserved[], spot: number | null): number {
  const sym = bare(symbol), want = new Set<string>(), held = theRanges(etDate(asOfMs));
  for (const it of b.items.values()) if (it.symbol === sym && !it.done) want.add(it.legs.reduce((m, l) => (l.expiry > m ? l.expiry : m), ""));
  let n = 0;
  for (const expiry of want) {
    const k = rangeKey(sym, expiry);
    if (asOfMs - (rangedAt.get(k) ?? 0) < WRITE_EVERY_MS) continue;
    const rows = flat.filter((c) => c.expiry === expiry);
    if (!rows.length) continue; // this chain does not reach that expiry
    rangedAt.set(k, asOfMs);
    const t = longRange(expiry, rows, spot, asOfMs, Date.now());
    if (!t.ok && held.get(k)?.range) continue;
    const kept: KeptRange = t.ok ? { range: t.range, why: null } : { range: null, why: t.why };
    held.set(k, kept); n++;
    if (ready) { try { saveRange(sqlite as unknown as LongDb, sym, expiry, kept, asOfMs); } catch (e) { console.warn("[longFlow] range not kept:", (e as Error).message); } }
  }
  return n;
}

let worstMs = 0;
/** One fresh chain, from the chain observer (trading days, the regular session and half an hour after). */
export function observeLongFlow(symbol: string, asOfMs: number, flat: readonly LongObserved[], spot: number | null, oiPosted: boolean): number {
  const t0 = performance.now(), day = etDate(asOfMs);
  const b = theBook(day, asOfMs);
  const rows: LongRow[] = flat.map((c) => ({ occ: c.occ, type: c.side, strike: c.strike, expiry: c.expiry, volume: c.volume, oi: c.oiHeld || c.openInterest == null || c.openInterest < 0 ? null : c.openInterest, bid: c.bid, ask: c.ask, last: c.last, tradeMs: c.tradeTimeMs }));
  const changed = observeLong(b, { symbol, day, readMs: asOfMs, spot, oiPosted, rows });
  queue(changed);
  try { observeRanges(b, symbol, asOfMs, flat, spot); } catch (e) { console.warn("[longFlow] ranges not read:", (e as Error).message); }
  worstMs = Math.max(worstMs, performance.now() - t0);
  return changed.length;
}

export function buildLongFlow(symbol: string | null, nowMs = Date.now()): LongFlowResponse {
  const day = etDate(nowMs), b = theBook(day, nowMs);
  if (!ready) return { ...longResponse(b, { symbol, day, nowMs }), state: "not_read", reason: "the record could not be opened on this server" };
  let since: string | null = null;
  try { since = (sqlite.prepare(`SELECT MIN(seen_day) AS d FROM long_flow`).get() as { d: string | null } | undefined)?.d ?? null; } catch { /* said as nothing followed */ }
  return longResponse(b, { symbol, day, nowMs, since, ranges: theRanges(day) });
}

export function registerLongFlowRoutes(app: Express): void {
  app.get("/api/flow/long-dated", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const typed = req.query.symbol != null ? String(req.query.symbol).trim().toUpperCase() : "";
    if (typed && !/^[$^]?[A-Z][A-Z0-9.]{0,9}$/.test(typed)) return res.status(400).json({ message: "symbol: letters and digits, up to 10" });
    try {
      if (editionFromEnv() === "demo") { const { sampleLongFlow } = await import("./longFlowSample"); return res.json(sampleLongFlow(typed || null)); }
      res.json(buildLongFlow(typed || null));
    } catch (e: any) {
      console.warn("[longFlow] read failed:", String(e?.message ?? e).slice(0, 200));
      res.status(500).json({ message: "long-dated positions read failed" });
    }
  });
  app.get("/api/flow/long-dated-stats", (_req, res) => { res.setHeader("Cache-Control", "no-store"); res.json({ worstMs: Math.round(worstMs * 10) / 10, followed: book ? Array.from(book.items.values()).filter((i) => !i.done).length : 0 }); });
}
