// server/openingRead.ts
//
// Takes and keeps the 0DTE opening re-read (shared/openingRead.ts, rules in shared/openingReadRules.ts):
//   - the pre-market map every 5 minutes from 9:00 to 9:29 AM ET;
//   - the map at 9:35, 9:40, 9:45, 9:50, 9:55 and 10:00 AM ET, the 10:00 one locked for the day;
//   - after the lock, the map every 5 minutes to the close, shown as moved only past the wall-move threshold.
// Each read is the 0DTE map exactly as /api/odte/map composes it (server/odteForward.ts, shared/odteMap.ts: no
// second gamma calculation), plus volume and premium at strikes since the open from the same cached chain, plus
// Schwab's $VIX and $TNX quotes. Schwab is the only source. Every read is kept (server/openingReadStore.ts):
// the app's database in the personal edition, memory in the demo edition. Read-only toward the market: no order,
// no message.

import { etDate, isTradingDay } from "./exchangeCalendar";
import { editionFromEnv } from "../shared/edition";
import { composeOdteMap } from "../shared/odteMap";
import { fullDate } from "../shared/fullDate";
import {
  buildOpeningView, dueRead, flagsFor, flowInputsOf, quoteInputOf, staleAtRead, strikeFlowOf, strikeStepOf,
  type FlowInputs, type OpeningLevels, type OpeningRead, type OpeningRecordSummary, type OpeningView, type ReadKind, type RegimeInputs,
} from "../shared/openingRead";
import { LOCK_MIN, OPENING_READ_RULES_VERSION } from "../shared/openingReadRules";
import { memoryOpeningStore, sqliteOpeningStore, type OpeningStore } from "./openingReadStore";

export const OPENING_SYMBOL = "$SPX";
/** The 10-year yield: Schwab's index symbol, written the way the VIX is ("$VIX", no ".X"). */
export const TEN_YEAR_SYMBOL = "$TNX";
export const VIX_SYMBOL = "$VIX";

type QuoteLike = { symbol: string; last: number | null; prevClose?: number | null; quoteTimeMs?: number | null; stale?: boolean | null };

export interface OpeningReadDeps {
  /** The 0DTE forward (server/odteForward.ts buildOdteForward, nearest expiry). */
  forward: (symbol: string, nowMs: number) => Promise<{ status: number; body: any }>;
  /** The option chain the forward read (cached 60 s in server/schwab.ts, so this is no extra request). */
  chain: (symbol: string, dte: number) => Promise<any>;
  quotes: (symbols: string[]) => Promise<QuoteLike[]>;
  /** Optional: the map hold the route and the shared levels use (server/odteMapHold.ts). */
  hold?: (slot: string, forward: any, map: any, nowMs: number) => { body: any };
  edition?: "personal" | "investor" | "demo";
}

async function defaultDeps(): Promise<OpeningReadDeps> {
  const [{ buildOdteForward }, schwab, { holdWhileUnchanged }] = await Promise.all([import("./odteForward"), import("./schwab"), import("./odteMapHold")]);
  return {
    forward: (s, n) => buildOdteForward(s, n),
    chain: (s, d) => schwab.getOptionChain(s, d),
    quotes: (syms) => schwab.getQuotes(syms) as Promise<QuoteLike[]>,
    hold: (slot, f, m, n) => holdWhileUnchanged(slot, f, m, n),
  };
}

const notRead = (reason: string): FlowInputs => ({ state: "not_read", reason, atCeiling: null, atFloor: null, top: null, bandPrem: 0, strikes: 0 });

/** VIX and the 10-year as read now, each with its own state and reason. */
export async function readRegime(deps: Pick<OpeningReadDeps, "quotes">, nowMs: number): Promise<RegimeInputs> {
  let qs: QuoteLike[] = [];
  let failed: string | null = null;
  try { qs = await deps.quotes([VIX_SYMBOL, TEN_YEAR_SYMBOL]); } catch (e: any) { failed = `the Schwab quote request failed (${String(e?.message ?? e).slice(0, 80)})`; }
  const q = (s: string) => qs.find((x) => x.symbol === s) ?? null;
  const why = (s: string) => failed ?? (qs.length ? `Schwab returned no ${s} quote` : "Schwab returned no quotes (not connected or refused)");
  return { vix: quoteInputOf(q(VIX_SYMBOL), nowMs, "vix", why(VIX_SYMBOL)), tenYear: quoteInputOf(q(TEN_YEAR_SYMBOL), nowMs, "tnx", why(TEN_YEAR_SYMBOL)) };
}

/** The map as /api/odte/map composes and holds it, as the re-read's levels; or why it could not be read. */
export async function mapLevelsNow(nowMs: number, deps: OpeningReadDeps, symbol = OPENING_SYMBOL): Promise<{ levels: OpeningLevels } | { error: string }> {
  let fwd: { status: number; body: any };
  try { fwd = await deps.forward(symbol, nowMs); } catch (e: any) { return { error: `the chain read failed (${String(e?.message ?? e).slice(0, 100)})` }; }
  if (fwd.status !== 200 || !fwd.body) return { error: String(fwd.body?.reason ?? fwd.body?.message ?? fwd.body?.error ?? `the chain answered ${fwd.status}`) };
  const edition = deps.edition ?? editionFromEnv();
  const composed = composeOdteMap(fwd.body, { edition });
  const map = deps.hold ? deps.hold(`${symbol}|nearest`, fwd.body, composed, nowMs).body : composed;
  if (map.dataState === "no_gex") return { error: map.reason ?? "no dealer gamma could be priced from the chain" };
  const lm = map.landmarks ?? {};
  const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);
  const spot = num(map.spot);
  return {
    levels: {
      spot, expiry: map.expiry ?? null,
      ceiling: num(lm.wallAbove), floor: num(lm.magnetBelow), turningPoint: num(lm.flip), magnet: num(lm.pin),
      chainAsOfMs: num(map.chainAsOfMs), chainStale: map.chainStale === true || map.dataState === "stale" || map.dataState === "stale_session",
      strikeStep: strikeStepOf((map.strikes ?? []).map((s: any) => s.strike), spot),
    },
  };
}

/** One read now: the map as /api/odte/map composes it, supply and demand at its strikes, VIX and the 10-year. */
export async function takeOpeningRead(kind: ReadKind, markMin: number, nowMs: number, deps: OpeningReadDeps, symbol = OPENING_SYMBOL): Promise<OpeningRead> {
  const dateEt = etDate(nowMs);
  const regime = await readRegime(deps, nowMs);
  const base = { dateEt, symbol, kind, markMin, readAtMs: nowMs, stale: false, staleWhy: null as string | null, flags: [] as OpeningRead["flags"] };
  const failed = (reason: string): OpeningRead => ({ ...base, state: "chain_not_read", reason, levels: null, inputs: { flow: notRead("the chain was not read"), regime, rulesVersion: OPENING_READ_RULES_VERSION } });
  const got = await mapLevelsNow(nowMs, deps, symbol);
  if ("error" in got) return failed(got.error);
  const levels = got.levels;
  if (levels.expiry !== dateEt) return failed(`no expiry dated today in the chain (the nearest is ${fullDate(String(levels.expiry))})`);
  let flow: FlowInputs;
  if (kind === "premarket") flow = notRead("before the open: no volume since the open yet");
  else {
    try {
      const { chainDteWindow } = await import("./odteForward");
      const { flattenSchwabChain } = await import("./schwabChainRows");
      const chain = await deps.chain(symbol, chainDteWindow(nowMs));
      if (!chain || "error" in chain) flow = notRead("the chain for volume and premium was not read");
      else flow = flowInputsOf(strikeFlowOf(flattenSchwabChain(chain), dateEt), levels);
    } catch (e: any) { flow = notRead(`volume and premium were not read (${String(e?.message ?? e).slice(0, 80)})`); }
  }
  const staleWhy = staleAtRead(levels, nowMs);
  return { ...base, state: "ok", reason: null, stale: !!staleWhy, staleWhy, levels, flags: flagsFor(levels, flow, regime), inputs: { flow, regime, rulesVersion: OPENING_READ_RULES_VERSION } };
}

// ── The store and the clock ─────────────────────────────────────────────────

let _store: OpeningStore | null = null;
export async function openingStore(): Promise<OpeningStore> {
  if (_store) return _store;
  if (editionFromEnv() === "demo") _store = memoryOpeningStore();
  else { const { sqlite } = await import("./storage"); _store = sqliteOpeningStore(sqlite); }
  return _store;
}

let ticking: Promise<OpeningRead | null> | null = null;

/** Take the read due now, if any, and keep it. A check after the lock that moves a wall is flagged as it is kept. */
export async function openingTick(nowMs: number = Date.now(), depsIn?: OpeningReadDeps, store?: OpeningStore): Promise<OpeningRead | null> {
  if (ticking) return ticking;
  ticking = (async () => {
    const st = store ?? (await openingStore());
    const date = etDate(nowMs);
    // A mark counts as taken only once it was read; a failed attempt is tried again within the mark's grace.
    const due = dueRead(nowMs, (k, m) => st.has(date, OPENING_SYMBOL, k, m, k === "mark"));
    if (!due) return null;
    const deps = depsIn ?? (await defaultDeps());
    const read = await takeOpeningRead(due.kind, due.markMin, nowMs, deps);
    if (read.kind === "watch" && read.state === "ok") {
      const view = buildOpeningView([...st.day(date, OPENING_SYMBOL), read], nowMs);
      if (view.lock) read.inputs.thresholdPts = view.lock.thresholdPts;
      if (view.moved?.atMs === read.readAtMs) read.flags = [...read.flags, { id: "after-lock", text: "Wall moved after lock" }];
    }
    if (read.kind === "mark" && read.markMin === LOCK_MIN && read.state === "ok") {
      const view = buildOpeningView([...st.day(date, OPENING_SYMBOL), read], nowMs);
      if (view.lock) read.inputs.thresholdPts = view.lock.thresholdPts;
    }
    st.put(read);
    console.log(`[opening-read] ${read.kind} ${read.markMin} ${date}: ${read.state}${read.reason ? ` (${read.reason})` : ""}`);
    return read;
  })().catch((e: any) => { console.warn(`[opening-read] tick failed: ${e?.message ?? e}`); return null; }).finally(() => { ticking = null; });
  return ticking;
}

let timer: NodeJS.Timeout | null = null;
/** Every 30 seconds on trading days. Runs in the demo edition too (reads kept in memory only). */
export function startOpeningReads(): void {
  if (timer) return;
  timer = setInterval(() => { if (isTradingDay(etDate())) void openingTick(); }, 30_000);
  (timer as any).unref?.();
}

// ── The record: how the locked levels held ──────────────────────────────────

let recordCache: { at: number; summary: OpeningRecordSummary | null; note: string | null } | null = null;
const RECORD_CACHE_MS = 30 * 60_000;
const RECORD_FAIL_CACHE_MS = 60_000;

/**
 * The locked map of each kept day (the 10:00 read, else the last good mark), graded by the option-level record's
 * touch rule against the stored 1-minute bars. With no summary, `note` says why: the demo edition keeps no bars, or
 * the record could not be read (and the error).
 */
export async function openingRecord(nowMs: number = Date.now()): Promise<{ summary: OpeningRecordSummary | null; note: string | null }> {
  if (editionFromEnv() === "demo") return { summary: null, note: "the demo edition keeps no bars or record" };
  if (recordCache && nowMs - recordCache.at < (recordCache.summary ? RECORD_CACHE_MS : RECORD_FAIL_CACHE_MS)) return { summary: recordCache.summary, note: recordCache.note };
  try {
    const st = await openingStore();
    const { sqlite } = await import("./storage");
    const { sessionsOf } = await import("../shared/protocolReplay");
    const { optionLevelPart } = await import("../shared/optionLevelRecord");
    const plans = st.lockedDays(OPENING_SYMBOL).map((d) => {
      const ok = d.reads.filter((r) => r.state === "ok" && r.levels && !r.stale);
      const lock = ok.find((r) => r.markMin === LOCK_MIN) ?? ok[ok.length - 1];
      return lock?.levels ? { dateEt: d.dateEt, kind: "oi", plan: { takenAtMs: lock.readAtMs, ceiling: lock.levels.ceiling, floor: lock.levels.floor, turningPoint: lock.levels.turningPoint } } : null;
    }).filter((p): p is NonNullable<typeof p> => !!p).reverse();
    const minute = (sqlite.prepare(`SELECT t, o, h, l, c FROM index_minute_bars WHERE symbol = ? ORDER BY t ASC`).all(OPENING_SYMBOL) as any[])
      .map((r) => ({ t: r.t, open: r.o, high: r.h, low: r.l, close: r.c }));
    const part = optionLevelPart("opening re-read, locked map", plans, sessionsOf(minute), nowMs);
    const r: any = part.record;
    const summary: OpeningRecordSummary = { sessions: Number(r?.sessions ?? 0), touches: Number(r?.total?.touches ?? 0), held: Number(r?.total?.held ?? 0), broke: Number(r?.total?.broke ?? 0), rows: part.rows ?? [], firstSession: r?.firstSession ?? null };
    recordCache = { at: nowMs, summary, note: null };
    return { summary, note: null };
  } catch (e: any) {
    const note = `the record could not be read (${String(e?.message ?? e).slice(0, 120)})`;
    console.warn(`[opening-read] ${note}`);
    recordCache = { at: nowMs, summary: null, note };
    return { summary: null, note };
  }
}

let mapNowCache: { at: number; value: OpeningView["mapNow"] } | null = null;
const MAP_NOW_CACHE_MS = 60_000;

/**
 * The demo edition's fixed example of one state (shared/openingReadFixture.ts), around the sample map's levels, so
 * the card can be seen in every state at any hour. Null outside the demo edition or for an unknown state.
 */
export async function getOpeningFixture(state: string, nowMs: number = Date.now()): Promise<OpeningView | null> {
  if (editionFromEnv() !== "demo") return null;
  const { FIXTURE_STATES, fixtureDate, openingFixture } = await import("../shared/openingReadFixture");
  if (!(FIXTURE_STATES as readonly string[]).includes(state)) return null;
  const got = await mapLevelsNow(nowMs, await defaultDeps()).catch(() => ({ error: "not read" }));
  return openingFixture(state as (typeof FIXTURE_STATES)[number], fixtureDate(etDate(nowMs)), "levels" in got ? got.levels : null);
}

/** The card's view now. Before 9:35 AM ET and when closed it carries the pre-market map as the route serves it now. */
export async function getOpeningView(nowMs: number = Date.now()): Promise<OpeningView> {
  const st = await openingStore();
  void openingTick(nowMs);
  const rec = await openingRecord(nowMs);
  const v = buildOpeningView(st.day(etDate(nowMs), OPENING_SYMBOL), nowMs, { symbol: OPENING_SYMBOL, record: rec.summary, recordNote: rec.note, keptIn: st.keptIn });
  if (v.state !== "closed" && v.state !== "before" && !(v.state === "chain_not_read" && !v.shown)) return v;
  if (!mapNowCache || nowMs - mapNowCache.at > MAP_NOW_CACHE_MS) {
    const got = await mapLevelsNow(nowMs, await defaultDeps()).catch((e: any) => ({ error: String(e?.message ?? e) }));
    mapNowCache = { at: nowMs, value: "error" in got ? { levels: null, readAtMs: nowMs, reason: got.error } : { levels: got.levels, readAtMs: nowMs, reason: null } };
  }
  return { ...v, mapNow: mapNowCache.value };
}
