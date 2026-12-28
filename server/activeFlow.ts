// server/activeFlow.ts
//
// GET /api/active-flow?symbol=NVDA: the Chart tab's Active Flow section (owner, 2026-12-13) for the ticker on the
// chart. Gathers what the terminal already keeps and hands it to the one assembler (shared/activeFlowAssemble.ts):
//   - whale alerts (whale_alerts) and the follow-through tracker's positions (whaleFollowThrough.ts), Schwab only;
//   - posted open interest per whale contract (activeFlowOi.ts) and the next-session figures (contractVolume.ts);
//   - the chain reads for inferred structures: per-read rows (chainReads.ts) and five-minute steps (contractVolume.ts);
//   - FINRA's free off-exchange volume (finraOffExchange.ts; approved 2026-12-13 for this section only) and Schwab's
//     daily bars for the dark pool levels.
// No request to Schwab beyond one daily-bar read (cached by the Schwab layer); no FINRA request on this path except the
// keyed weekly read, and only when the owner has set the key.
//
// Sample edition (BATCAVE_EDITION=demo): server/activeFlowSample.ts, labelled as sample; ?demoState= gives each state.
import type { Express } from "express";
import { editionFromEnv } from "../shared/edition";
import { etDate, isRegularSessionOpen } from "../shared/exchangeCalendar";
import type { HeldDark } from "../shared/morningReads";
import { barDay, gateShort, expectedFinraDay, isIndexSymbol, ALERT_READ_CAP, WINDOW_DAYS, type ActiveFlowResponse } from "../shared/activeFlow";
import { assembleStructures, LEG_MIN_CONTRACTS, spreadSet, type SpreadSet, type StructuresView } from "../shared/structures";
import { assembleActiveFlow, darkPoolView, type AssembleInput, type RawAlert, type RawFollow } from "../shared/activeFlowAssemble";
import { gateSentence } from "../shared/whaleWords";
import { alertsSince, WHALE_SINCE_MAX_ROWS, type WhaleSinceReply } from "../shared/chartOverlays";
import { coverage } from "../shared/scanCoverage";

const SYMBOL_RE = /^[A-Z0-9.$^\/-]{1,15}$/;
export const whaleSymbol = (s: string) => s.replace(/^[$^]/, "").toUpperCase();

/** A raw error for Details only: one line, capped. The face shows a short class. */
const detailOf = (e: unknown) => String((e as Error)?.message ?? e).replace(/\s+/g, " ").slice(0, 160);

const held = new Map<string, { at: number; r: ActiveFlowResponse }>();
const HOLD_MS = 20_000;

export async function buildActiveFlow(rawSymbol: string, nowMs: number = Date.now()): Promise<ActiveFlowResponse> {
  const symbol = whaleSymbol(rawSymbol);
  const today = etDate(nowMs);
  const sessionOpen = isRegularSessionOpen(nowMs);
  const isIndex = isIndexSymbol(rawSymbol);

  // ── Whales ──
  const whales: AssembleInput["whales"] = { state: "ok", reason: null, gate: null, scanner: null, alerts: [], follows: [], oi: new Map() };
  try {
    const { getFlowConfig } = await import("./flowConfig");
    const cfg = getFlowConfig();
    whales.gate = gateSentence(cfg).replace(/^A contract is listed here only when all of these hold: /, "");
    const universe: Set<string> = new Set([...cfg.priority, ...cfg.watchlist].map((s) => s.toUpperCase()));
    whales.gateShort = gateShort(cfg, universe.size);
    try {
      const { getFlowSnapshot } = await import("./flowAlertEngine");
      const snap = getFlowSnapshot();
      const c = coverage(snap.scan, snap.running, nowMs);
      whales.scanner = c.state === "fresh" ? "reading" : c.state === "closed" ? "market closed, not reading" : c.state === "not_running" ? "not running" : c.state === "partial" ? "partly reading (some tickers failed)" : c.state === "failed" ? "its last reads failed" : c.state === "stale" ? "no read in the last few minutes" : null;
    } catch { /* the scanner's state is optional */ }
    if (!universe.has(symbol)) { whales.state = "not_scanned"; whales.reason = "not on the whale scan list"; whales.detail = `The whale scan list: ${[...universe].join(", ")}.`; }
    else {
      const { getWhaleAlertHistoryOrNull } = await import("./whalePersistence");
      // One more than the cap is asked for, so a capped read is known as capped (the chart's marker rule says so).
      const raw = getWhaleAlertHistoryOrNull({ days: WINDOW_DAYS, symbol, limit: ALERT_READ_CAP + 1 });
      const hist = raw ? raw.slice(0, ALERT_READ_CAP) : null;
      whales.capped = !!raw && raw.length > ALERT_READ_CAP;
      if (hist == null) { whales.state = "not_read"; whales.reason = "database read failed"; whales.detail = "the whale alert history could not be read from the database"; }
      else {
        whales.alerts = hist.map((h): RawAlert => ({ id: h.id, occ: h.occ, type: h.type, strike: h.strike, expiration: h.expiration, detectedAt: h.detectedAt, premium: h.premium, tag: h.tag, reason: h.reason }));
        const { getFollowSnapshot } = await import("./whaleFollowThrough");
        whales.follows = getFollowSnapshot({ symbol, includeExpired: true }).positions.map((p): RawFollow => ({
          occ: p.occ, type: p.type, strike: p.strike, expiration: p.expiration, status: p.status,
          entry: { premium: p.entry.premium, volume: p.entry.volume, openInterest: p.entry.openInterest, detectedAt: p.entry.detectedAt, avgTraded: p.entry.avgTraded ?? null },
          live: { bid: p.live.bid ?? null, ask: p.live.ask ?? null, last: p.live.last ?? null, lastAt: p.live.lastAt ?? null, quoteAt: p.live.quoteAt ?? null, volume: p.live.volume, volumeDay: p.live.volumeDay, lastUpdateAt: p.live.lastUpdateAt },
        }));
        const { oiRecordsFor } = await import("./activeFlowOi");
        whales.oi = oiRecordsFor([...whales.alerts.map((a) => a.occ), ...whales.follows.map((f) => f.occ)]);
      }
    }
  } catch (e) {
    whales.state = "not_read"; whales.reason = "read failed"; whales.detail = detailOf(e);
  }

  // ── Structures ──
  const structures = await readStructuresInput(rawSymbol, nowMs);

  // ── Dark pool ──
  const expected = expectedFinraDay(nowMs);
  const { weeklyFor, offExchangeFor } = await import("./finraOffExchange");
  const dark: AssembleInput["dark"] = { applicable: !isIndex, expected, offEx: null, bars: null, weekly: isIndex ? { state: "not_read", reason: "an index has no share volume", weekOf: null, atsShares: null, otcShares: null, atsShare: null, tier: null } : weeklyFor(symbol, nowMs) };
  if (!isIndex) {
    // FINRA writes class shares with its own separator; both sides are compared with a dot (shared/activeFlow.ts finraSymbol).
    dark.offEx = offExchangeFor(symbol, nowMs);
    if (dark.offEx && dark.offEx.days.length) {
      try {
        const { getPriceHistory } = await import("./schwab");
        const h = await getPriceHistory(symbol, "month", 2, "daily", 1);
        if (h.candles?.length) dark.bars = h.candles.map((c) => ({ day: barDay(c.datetime), high: c.high, low: c.low, close: c.close, volume: Number.isFinite(c.volume) ? c.volume : null }));
        else dark.barsReason = detailOf((h as any).reason ?? h.dataState ?? "no bars");
      } catch (e) { dark.barsReason = detailOf(e); }
    }
  }

  return assembleActiveFlow({ symbol, nowMs, sessionOpen, whales, structures, dark });
}

/**
 * What the structures reader needs for a ticker over the window: the five-minute steps and per-read rows with at least
 * LEG_MIN_CONTRACTS, each print's contract history that session (burst multiple), and the legs' posted open interest.
 * Database reads only; no Schwab request.
 */
export async function readStructuresInput(rawSymbol: string, nowMs: number): Promise<AssembleInput["structures"]> {
  const symbol = whaleSymbol(rawSymbol);
  const today = etDate(nowMs);
  const out: AssembleInput["structures"] = { state: "ok", reason: null, stepsRead: 0, readsRead: 0, steps: [], reads: [], posted: new Map() };
  try {
    const { spreadStepsFor, postedOiFor, stepHistoryFor, chainReadsFor } = await import("./contractVolume");
    const from = new Date(Date.parse(`${today}T12:00:00Z`) - WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10);
    const fromMs = Date.parse(`${from}T00:00:00Z`);
    const names = isIndexSymbol(rawSymbol) ? [`$${symbol}`, symbol] : [symbol];
    for (const n of names) {
      const r = spreadStepsFor(n, from, today, LEG_MIN_CONTRACTS);
      const rd = chainReadsFor(n, fromMs, LEG_MIN_CONTRACTS);
      if (!r || !rd) { out.state = "not_read"; out.reason = "database read failed"; out.detail = "the chain-read record could not be read from the database"; return out; }
      out.stepsRead += r.stepsRead; out.steps.push(...r.steps);
      out.readsRead += rd.readsRead; out.reads.push(...rd.reads);
    }
    // Each print's contract history that session, for its burst multiple.
    const keys = [...out.steps.map((x) => ({ occ: x.occ, day: etDate(x.step) })), ...out.reads.map((x) => ({ occ: x.occ, day: etDate(x.read_ms) }))];
    out.history = stepHistoryFor(keys) ?? undefined;
    out.posted = postedOiFor([...out.steps.map((x) => x.occ), ...out.reads.map((x) => x.occ)]);
  } catch (e) {
    out.state = "not_read"; out.reason = "read failed"; out.detail = detailOf(e);
  }
  return out;
}

/**
 * SPY's dark pool levels for the morning record, from FINRA's stored files and daily bars already held. Asks neither
 * Schwab nor FINRA for anything. `fileReadMs`: when the newest file was read here; `barsReadMs`: when the bars were fetched.
 */
export async function heldDark(nowMs: number = Date.now()): Promise<HeldDark> {
  const { offExchangeFor, finraFileReadMs } = await import("./finraOffExchange");
  const { heldDailyBars } = await import("./schwab");
  const offEx = offExchangeFor("SPY", nowMs), first = offEx?.days[0]?.day;
  const h = first ? heldDailyBars("SPY", Date.parse(`${first}T23:59:59Z`)) : null;
  const bars = h ? h.candles.map((c: any) => ({ day: barDay(c.datetime), high: c.high, low: c.low, close: c.close, volume: Number.isFinite(c.volume) ? c.volume : null })) : null;
  const view = darkPoolView({ applicable: true, expected: expectedFinraDay(nowMs), offEx, bars, barsReason: "no daily bars of SPY are held", weekly: { state: "not_read", reason: null, weekOf: null, atsShares: null, otcShares: null, atsShare: null, tier: null } });
  return { view, filed: offEx?.days.length ?? 0, fileReadMs: view.through ? finraFileReadMs(view.through) : null, barsReadMs: h?.fetchedAtMs ?? null };
}

const heldStructures = new Map<string, { at: number; r: StructuresView }>();
/** One ticker's structures from the stored chain reads, held a few seconds. Database reads only. */
async function structuresOf(symbol: string): Promise<StructuresView> {
  const key = whaleSymbol(symbol), hit = heldStructures.get(key);
  if (hit && Date.now() - hit.at < HOLD_MS) return hit.r;
  const nowMs = Date.now(), input = await readStructuresInput(symbol, nowMs);
  const r = assembleStructures({ symbol: key, nowMs, windowDays: WINDOW_DAYS, ...input });
  heldStructures.set(key, { at: Date.now(), r });
  if (heldStructures.size > 200) heldStructures.delete(heldStructures.keys().next().value as string);
  return r;
}

/** The set held a minute: the record grows every five, and the seven are read one after another. */
const SET_HOLD_MS = 60_000;
let heldSet: { at: number; r: SpreadSet } | null = null, setFlying: Promise<SpreadSet> | null = null;
async function mag7Spreads(): Promise<SpreadSet> {
  if (heldSet && Date.now() - heldSet.at < SET_HOLD_MS) return heldSet.r;
  return (setFlying ??= (async () => {
    const { MAG7_TIDE_SYMBOLS } = await import("./flow");
    const views: StructuresView[] = [];
    for (const s of MAG7_TIDE_SYMBOLS) { views.push(await structuresOf(s)); await new Promise<void>((f) => { setImmediate(f); }); }
    const r = spreadSet(views, Date.now());
    heldSet = { at: Date.now(), r };
    return r;
  })().finally(() => { setFlying = null; }));
}

export function registerActiveFlowRoutes(app: Express): void {
  // The per-read record's size (server/chainReads.ts): rows, distinct reads and bytes on disk (null when SQLite has no
  // dbstat). Read by the scan (Part W11) to report the growth on the sample server; no figure about any trade.
  app.get("/api/flow/reads-stats", async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try { const { chainReadsStats } = await import("./contractVolume"); res.json({ stats: chainReadsStats() }); }
    catch (e: any) { res.status(500).json({ message: "reads stats failed" }); }
  });
  // The Workspace "Structures" panel: the same reader as Active Flow, for the board's ticker. Database reads only.
  app.get("/api/flow/structures", async (req, res) => {
    const symbol = String(req.query.symbol ?? "").trim().toUpperCase();
    if (!symbol || !SYMBOL_RE.test(symbol)) return res.status(400).json({ message: "symbol required (letters, digits, . - / $ ^; up to 15)" });
    res.setHeader("Cache-Control", "no-store");
    try {
      if (editionFromEnv() === "demo") {
        const { sampleActiveFlow, SAMPLE_STATES } = await import("./activeFlowSample");
        const st = req.query.demoState != null ? String(req.query.demoState) : "sample";
        if (!SAMPLE_STATES.includes(st as any)) return res.status(404).json({ message: `demoState is one of ${SAMPLE_STATES.join(", ")}` });
        return res.json(sampleActiveFlow(symbol, st as any).structures);
      }
      if (req.query.demoState != null) return res.status(404).json({ message: "demoState is a sample-edition example only" });
      res.json(await structuresOf(symbol));
    } catch (e: any) {
      console.warn("[structures] read failed:", String(e?.message ?? e).slice(0, 200));
      res.status(500).json({ message: "structures read failed" });
    }
  });
  // The Mag 7 panel's inferred spreads (R-W10): the same reader on each of the seven names' stored chain reads.
  app.get("/api/flow/structures/mag7", async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      if (editionFromEnv() === "demo") {
        const { sampleActiveFlow } = await import("./activeFlowSample");
        const { MAG7_TIDE_SYMBOLS } = await import("./flow");
        return res.json(spreadSet(MAG7_TIDE_SYMBOLS.map((s) => sampleActiveFlow(s).structures), Date.now()));
      }
      res.json(await mag7Spreads());
    } catch (e: any) {
      console.warn("[structures] mag 7 read failed:", String(e?.message ?? e).slice(0, 200));
      res.status(500).json({ message: "structures read failed" });
    }
  });

  // New whale alerts for a ticker since a time (R-W11): the alert record only, so a chart can ask every few seconds
  // between its Active Flow reads. No Schwab request, no FINRA request, nothing held. The sample edition has none.
  app.get("/api/whales/since", async (req, res) => {
    const symbol = String(req.query.symbol ?? "").trim().toUpperCase();
    if (!symbol || !SYMBOL_RE.test(symbol)) return res.status(400).json({ message: "symbol required (letters, digits, . - / $ ^; up to 15)" });
    const afterMs = Number(req.query.after);
    if (!Number.isFinite(afterMs) || afterMs < 0) return res.status(400).json({ message: "after must be a time in epoch milliseconds" });
    res.setHeader("Cache-Control", "no-store");
    const key = whaleSymbol(symbol), asOfMs = Date.now();
    try {
      if (editionFromEnv() === "demo") return res.json({ symbol: key, asOfMs, afterMs, state: "ok", alerts: [] } satisfies WhaleSinceReply);
      const { getWhaleAlertHistoryOrNull } = await import("./whalePersistence");
      const rows = getWhaleAlertHistoryOrNull({ days: 1, symbol: key, limit: WHALE_SINCE_MAX_ROWS });
      if (rows == null) return res.json({ symbol: key, asOfMs, afterMs, state: "not_read", alerts: [] } satisfies WhaleSinceReply);
      res.json({ symbol: key, asOfMs, afterMs, state: "ok", alerts: alertsSince(rows, afterMs) } satisfies WhaleSinceReply);
    } catch (e: any) {
      console.warn("[whalesSince] read failed:", String(e?.message ?? e).slice(0, 200));
      res.status(500).json({ message: "whale alerts read failed" });
    }
  });

  app.get("/api/active-flow", async (req, res) => {
    const symbol = String(req.query.symbol ?? "").trim().toUpperCase();
    if (!symbol || !SYMBOL_RE.test(symbol)) return res.status(400).json({ message: "symbol required (letters, digits, . - / $ ^; up to 15)" });
    res.setHeader("Cache-Control", "no-store");
    try {
      if (editionFromEnv() === "demo") {
        const { sampleActiveFlow, SAMPLE_STATES } = await import("./activeFlowSample");
        const st = req.query.demoState != null ? String(req.query.demoState) : "sample";
        if (!SAMPLE_STATES.includes(st as any)) return res.status(404).json({ message: `demoState is one of ${SAMPLE_STATES.join(", ")}` });
        return res.json(sampleActiveFlow(symbol, st as any));
      }
      if (req.query.demoState != null) return res.status(404).json({ message: "demoState is a sample-edition example only" });
      const key = whaleSymbol(symbol);
      const hit = held.get(key);
      if (hit && Date.now() - hit.at < HOLD_MS) return res.json(hit.r);
      const r = await buildActiveFlow(symbol);
      held.set(key, { at: Date.now(), r });
      if (held.size > 200) held.delete(held.keys().next().value as string);
      res.json(r);
    } catch (e: any) {
      console.warn("[activeFlow] read failed:", String(e?.message ?? e).slice(0, 200));
      res.status(500).json({ message: "active flow read failed" });
    }
  });
}
