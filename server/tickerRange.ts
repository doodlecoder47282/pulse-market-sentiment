// server/tickerRange.ts
//
// TR1: where the options market prices a ticker to finish at the last expiry of this week, read from the
// option chain the one-ticker desk already loads (the same 45-day ladder, so the desk makes no extra chain
// request), and the record of that pricing. Rules and wording: shared/impliedRange.ts.
//
// Saved: the first read of a ticker and expiry made in a regular session from a recent chain. Graded: at
// that expiry day's close, from daily bars read after the close settled. Off in the demo edition (its
// prices are made up). Read-only: no message, no order.

import { sqlite } from "./storage";
import { editionFromEnv } from "../shared/edition";
import { etDate, isTradingDay, sessionCloseMs, sessionOpenMs } from "../shared/exchangeCalendar";
import { movePrice, moveSpan, type MovePrice } from "../shared/movePrice";
import { settledDailyHistory } from "./settledHistory";
import { barDay } from "../shared/outlookRecord";
import { tickerSpelling, hasListedOptions } from "../shared/tickerFlow";
import { contractStyle, expiryOfKey } from "./chainClock";
import { timeToExpiry } from "./timeToExpiry";
import { pickExpiryKey } from "./odteForward";
import { getOptionChain, getOptionChainLadder, getPriceHistory } from "./schwab";
import { chainLadderSegments } from "./schwabDataPolicy";
import { schwabNum } from "./schwabChainRows";
import type { StrikeQuote } from "../shared/impliedClose";
import {
  expiryLabel, impliedForChain, liveRangeRead, rangeOf, sessionsUntil, settleDue, settleToGrade, straddleOf,
  summarizeRangeRecord, RANGE_BASIS, type RangeBucket, type RangeRecordSummary, type RangeRow,
} from "../shared/impliedRange";

sqlite.exec(`
  CREATE TABLE IF NOT EXISTS implied_ranges (
    ticker TEXT NOT NULL,
    expiry TEXT NOT NULL,
    taken_day TEXT NOT NULL,
    read_ms INTEGER NOT NULL,
    spot REAL NOT NULL,
    q10 REAL, q25 REAL, q50 REAL, q75 REAL, q90 REAL,
    step REAL,
    rough REAL,
    settle REAL,
    graded_ms INTEGER,
    PRIMARY KEY (ticker, expiry)
  );
`);

// Added 2026-12-02: how rough the quotes were when the range was saved, so the record can later be split.
try { sqlite.exec("ALTER TABLE implied_ranges ADD COLUMN rough REAL"); } catch { /* already there */ }

const KEY_OK = /^\$?[A-Z][A-Z0-9.\/]{0,9}$/;
const CHAIN_DTE = 45;

export interface TickerRangeResponse {
  state: "ok" | "demo" | "unsupported" | "unavailable";
  symbol: string;
  reason: string | null;
  spot: number | null;
  expiry: string | null;
  expiryLabel: string | null;
  sessionsLeft: number | null;
  implied: { state: "ok" | "unavailable"; reason: string | null; step: number | null; strikes: number; buckets: RangeBucket[]; series?: string | null; rough?: number | null };
  /** What the chain held for this expiry: every strike it returned, the ones with a two-sided quote, and how the request was sized. For seeing why a range stops short. */
  strikesSeen: { all: number; lo: number | null; hi: number | null; quoted: number; quotedLo: number | null; quotedHi: number | null; plan: string | null; sent: number | null } | null;
  straddle: number | null;
  /** The priced move set beside the ticker's own past year of moves; null when the builder did not get that far. */
  movePrice?: MovePrice | null;
  chain: { asOfMs: number | null; stale: boolean; staleReason: string | null; lastSession: boolean } | null;
  /** The range saved for this expiry at its first in-session read, when there is one. */
  saved: { takenDay: string; readMs: number; spot: number; q10: number | null; q25: number | null; q75: number | null; q90: number | null } | null;
  record: { ticker: RangeRecordSummary; all: RangeRecordSummary } | null;
  basis: string;
}

const off = (symbol: string, state: TickerRangeResponse["state"], reason: string): TickerRangeResponse => ({
  state, symbol, reason, spot: null, expiry: null, expiryLabel: null, sessionsLeft: null,
  implied: { state: "unavailable", reason, step: null, strikes: 0, buckets: [] }, strikesSeen: null, straddle: null, chain: null, saved: null, record: null, basis: RANGE_BASIS,
});

type DbRow = { ticker: string; expiry: string; taken_day: string; read_ms: number; spot: number; q10: number | null; q25: number | null; q75: number | null; q90: number | null; settle: number | null };
const toRow = (r: DbRow): RangeRow => ({ ticker: r.ticker, expiry: r.expiry, takenDay: r.taken_day, readMs: r.read_ms, spot: r.spot, q10: r.q10, q25: r.q25, q75: r.q75, q90: r.q90, settle: r.settle });

function rowsFor(key: string | null): RangeRow[] {
  const cols = "ticker, expiry, taken_day, read_ms, spot, q10, q25, q75, q90, settle";
  const rows = key == null
    ? sqlite.prepare(`SELECT ${cols} FROM implied_ranges ORDER BY expiry`).all()
    : sqlite.prepare(`SELECT ${cols} FROM implied_ranges WHERE ticker = ? ORDER BY expiry`).all(key);
  return (rows as DbRow[]).map(toRow);
}

/** Grades this ticker's saved ranges whose expiry close has settled. One daily-bars request, only when a row is due. */
async function gradeDue(key: string, nowMs: number): Promise<void> {
  const open = (sqlite.prepare("SELECT expiry FROM implied_ranges WHERE ticker = ? AND settle IS NULL").all(key) as { expiry: string }[])
    .filter((r) => settleDue(r.expiry, nowMs));
  if (!open.length) return;
  const resp: any = await getPriceHistory(key, "month", 1, "daily", 1);
  const dataMs = typeof resp?.asOfMs === "number" && Number.isFinite(resp.asOfMs) ? resp.asOfMs : 0;
  const bars = (resp?.candles ?? []).map((c: any) => ({ t: Math.floor(Number(c.datetime) / 1000), close: Number(c.close) }));
  const grade = sqlite.prepare("UPDATE implied_ranges SET settle = ?, graded_ms = ? WHERE ticker = ? AND expiry = ? AND settle IS NULL");
  for (const o of open) {
    const settle = settleToGrade(o.expiry, bars, dataMs);
    if (settle != null) grade.run(settle, nowMs, key, o.expiry);
  }
}

/**
 * A ticker read once and not opened again would never be graded. Each read also grades up to two other
 * tickers whose expiry has settled, at most once every ten minutes: a bounded number of daily-bar requests.
 */
let _lastSweepMs = 0;
async function sweepOthers(except: string, nowMs: number): Promise<void> {
  if (nowMs - _lastSweepMs < 10 * 60_000) return;
  _lastSweepMs = nowMs;
  try {
    const due = (sqlite.prepare("SELECT DISTINCT ticker, expiry FROM implied_ranges WHERE settle IS NULL AND ticker != ? ORDER BY expiry").all(except) as { ticker: string; expiry: string }[])
      .filter((r) => settleDue(r.expiry, nowMs));
    for (const t of Array.from(new Set(due.map((r) => r.ticker))).slice(0, 2)) {
      try { await gradeDue(t, nowMs); } catch { /* next sweep */ }
    }
  } catch { /* never into the read */ }
}

// One answer per ticker a minute, shared by every caller (the range card, the read card, the play record):
// the chain underneath is itself held for a minute, so a second build inside it would only repeat the work.
const RANGE_TTL_MS = 55_000;
const _held = new Map<string, { at: number; body: TickerRangeResponse }>();
const _flying = new Map<string, Promise<TickerRangeResponse>>();

export async function buildTickerRange(raw: string, nowMs: number = Date.now()): Promise<TickerRangeResponse> {
  const k = tickerSpelling(raw);
  const hit = _held.get(k);
  if (hit && nowMs - hit.at < RANGE_TTL_MS) return hit.body;
  const going = _flying.get(k);
  if (going) return going;
  const p = buildTickerRangeNow(raw, nowMs).then((body) => {
    if (body.state === "ok") { _held.set(k, { at: nowMs, body }); if (_held.size > 300) _held.delete(_held.keys().next().value as string); }
    return body;
  }).finally(() => { _flying.delete(k); });
  _flying.set(k, p);
  return p;
}

async function buildTickerRangeNow(raw: string, nowMs: number): Promise<TickerRangeResponse> {
  const key = tickerSpelling(raw);
  if (editionFromEnv() === "demo") return off(key, "demo", "the demo edition's prices are made up, so no range is read or saved");
  if (!KEY_OK.test(key) || !hasListedOptions(key)) return off(key, "unsupported", "no listed options to read a range from");

  const chain = await getOptionChainLadder(key, CHAIN_DTE);
  if ("error" in chain) return off(key, "unavailable", `option chain unavailable: ${chain.reason ?? chain.error}`);
  const last = schwabNum(chain.underlying?.last);
  const spot = last != null && last > 0 ? last : null;
  if (spot == null) return off(key, "unavailable", "no price for the ticker in the option chain");

  const dteOf = (k: string) => { const n = parseFloat(k.split(":")[1] ?? ""); return Number.isFinite(n) ? n : 999; };
  const keys = Array.from(new Set([...Object.keys(chain.callExpDateMap ?? {}), ...Object.keys(chain.putExpDateMap ?? {})]))
    .filter((k) => !timeToExpiry(expiryOfKey(k), { nowMs }).expired)
    .sort((a, b) => dteOf(a) - dteOf(b));
  if (!keys.length) return off(key, "unavailable", "the option chain has no expiry that has not settled");
  const expKey = pickExpiryKey(keys, "week").key;
  const expiry = expiryOfKey(expKey);

  // Two-sided mids per strike, one settlement style: an index date can hold contracts that settle at the open
  // beside ones that settle at the close, and a distribution needs a call and a put of the same settle. Only
  // close-settled contracts are read: "finish" here means the close. Adjusted (non-standard) contracts are left out.
  const byStrike = new Map<number, StrikeQuote>();
  let openSettled = 0;
  for (const [side, map] of [["C", chain.callExpDateMap], ["P", chain.putExpDateMap]] as const) {
    const strikes = map?.[expKey] ?? {};
    for (const sk of Object.keys(strikes)) {
      const strike = parseFloat(sk);
      if (!Number.isFinite(strike)) continue;
      for (const c of strikes[sk] ?? []) {
        if (c?.nonStandard === true) continue;
        if (String(contractStyle(c)) !== "PM") { openSettled++; continue; }
        const bid = schwabNum(c.bid), ask = schwabNum(c.ask);
        if (!(bid != null && ask != null && bid > 0 && ask >= bid)) continue;
        const q = byStrike.get(strike) ?? { strike, callMid: null, putMid: null };
        if (side === "C") q.callMid = (bid + ask) / 2; else q.putMid = (bid + ask) / 2;
        byStrike.set(strike, q);
      }
    }
  }
  const quotes = [...byStrike.values()];
  const allK = Array.from(new Set([...Object.keys(chain.callExpDateMap?.[expKey] ?? {}), ...Object.keys(chain.putExpDateMap?.[expKey] ?? {})].map(parseFloat).filter(Number.isFinite))).sort((a, b) => a - b);
  const qK = quotes.map((q) => q.strike).sort((a, b) => a - b);
  // The merged ladder carries the sizing of whichever request was read last. This expiry's own request is
  // the ladder segment its days-to-expiry falls in: asked for again by the same parameters, it is the cached
  // answer, not a new request to the feed.
  let plan: string | null = null, sent: number | null = null;
  try {
    const d = dteOf(expKey);
    const seg = chainLadderSegments(CHAIN_DTE).find((s) => d >= s.fromDte && d <= s.toDte);
    if (seg) {
      const own = await getOptionChain(key, seg.toDte, { fromDte: seg.fromDte });
      if (!("error" in own)) { plan = typeof own.strikePlan === "string" ? own.strikePlan : null; sent = Number.isFinite(own.strikeCount) ? own.strikeCount : null; }
    }
  } catch { /* the sizing note is left out */ }
  const strikesSeen = { all: allK.length, lo: allK[0] ?? null, hi: allK[allK.length - 1] ?? null, quoted: qK.length, quotedLo: qK[0] ?? null, quotedHi: qK[qK.length - 1] ?? null, plan, sent };
  const read = impliedForChain(spot, quotes);
  // Options that settle at the open (VIX, the monthly index contracts) say nothing about a close.
  const implied = !quotes.length && openSettled > 0
    ? { ...read, state: "unavailable" as const, reason: "this expiry's options settle at the open, not the close, so they are not read" }
    : read;
  const range = implied.state === "ok" ? rangeOf(implied.buckets) : null;

  const chainMeta = { asOfMs: Number.isFinite(chain.asOfMs) ? chain.asOfMs : null, stale: !!chain.stale, staleReason: chain.staleReason ?? null, lastSession: !!chain.lastSession };
  let saved: TickerRangeResponse["saved"] = null;
  let record: TickerRangeResponse["record"] = null;
  try {
    if (range && !chainMeta.stale && !chainMeta.lastSession && liveRangeRead(chainMeta.asOfMs, nowMs) && (range.q10 != null || range.q90 != null || (range.q25 != null && range.q75 != null))) {
      sqlite.prepare("INSERT OR IGNORE INTO implied_ranges (ticker, expiry, taken_day, read_ms, spot, q10, q25, q50, q75, q90, step, rough) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(key, expiry, etDate(nowMs), nowMs, spot, range.q10, range.q25, range.q50, range.q75, range.q90, implied.bucket, (implied as { rough?: number | null }).rough ?? null);
    }
    try { await gradeDue(key, nowMs); } catch { /* bars unavailable: graded at a later read */ }
    void sweepOthers(key, nowMs);
    const mine = rowsFor(key);
    const s = mine.find((r) => r.expiry === expiry);
    saved = s ? { takenDay: s.takenDay, readMs: s.readMs, spot: s.spot, q10: s.q10, q25: s.q25, q75: s.q75, q90: s.q90 } : null;
    record = { ticker: summarizeRangeRecord(mine, key.replace(/^\$/, "")), all: summarizeRangeRecord(rowsFor(null), "every ticker read") };
  } catch { /* the record never breaks the read */ }

  // The priced move beside the ticker's own past year. The ten-year daily series is the one the direction
  // call's history already holds for the hour, so this adds no request when both are read.
  const today = etDate(nowMs), sessionsLeft = sessionsUntil(today, expiry), straddle = straddleOf(spot, quotes);
  let priced: MovePrice | null = null;
  try {
    const span = moveSpan(sessionsLeft, { trading: isTradingDay(today), openMs: sessionOpenMs(today), closeMs: sessionCloseMs(today) }, nowMs);
    const h: any = await settledDailyHistory(key, "year", 10, nowMs);
    const closes: number[] = [];
    for (const c of h?.candles ?? []) { const cl = Number(c?.close), t = Number(c?.datetime); if (cl > 0 && Number.isFinite(t) && barDay(Math.floor(t / 1000)) < today) closes.push(cl); }
    priced = movePrice({ name: key.replace(/^\$/, ""), spot, straddle, sessions: span.sessions, closes, expiryLabel: expiryLabel(expiry), todayNote: span.note });
  } catch { priced = { state: "unavailable", reason: "the daily closes could not be read just now", pricedPct: null, sessions: null, windows: 0, beyond: 0, verdict: null, lines: [] }; }

  return {
    state: "ok", symbol: key, reason: null, spot, expiry, expiryLabel: expiryLabel(expiry), sessionsLeft, movePrice: priced,
    implied: { state: implied.state, reason: implied.reason, step: implied.bucket, strikes: implied.diagnostics.strikes, buckets: implied.buckets, series: (implied as { series?: string | null }).series ?? null, rough: (implied as { rough?: number | null }).rough ?? null },
    strikesSeen, straddle, chain: chainMeta, saved, record, basis: RANGE_BASIS,
  };
}
