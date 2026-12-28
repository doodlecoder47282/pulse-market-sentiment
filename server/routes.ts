import { EXPOSURE_MAP_DTE } from "../shared/tickerHeatmap";
import { levelCalcWord } from "../shared/levelPlainName";
import { eventsOnEtDate, releaseCalendarNote } from "../shared/playbookEvents";
import { levelsSourceFor, INDEX_NOT_WIRED_REASON } from "../shared/chartLevels";
import { EMPTY_RETRY_CAP_MS, EMPTY_RETRY_SESSION_CAP_MS, emptyRetryDelayMs, modelsCacheGate, modelsPeekReason } from "./modelsBackoff";
import { briefForPrompt, sanitizeBrief, renderBriefMarkdown } from "../shared/alphaBrief";
import { getCryptoContext } from "./cryptoContext";
import { COINS, isCoin } from "../shared/coinProjection";
import { createTradeBriefService, registerTradeBriefRoutes } from "./tradeBrief";
import { registerTradeBriefAiRoutes } from "./tradeBriefAi";
import { openEvidenceLedger, type EvidenceLedger } from "./evidenceLedger";
import { registerEvidenceLedgerRoutes } from "./evidenceLedgerRoutes";
import { registerInsiderRoutes } from "./insiderRoute";
import { registerActiveFlowRoutes } from "./activeFlow";
import { onScreenMiddleware, registerBigOrdersRoutes, startBigOrdersScan } from "./bigOrders";
import { registerLongFlowRoutes } from "./longFlow";
import { registerLevelAlertRoutes } from "./levelAlertRoutes";
import { registerNetPremiumRoutes } from "./netPremium";
import { registerLevelHorizonRoutes } from "./levelHorizons";
import { registerWatchlistRoutes } from "./watchlistStore";
import { spyProjectionRoute } from "./spyProjection";
import { widgetLayoutStore } from "./widgetLayouts";
import { registerWorkspaceRoutes } from "./workspaceBoards";
import { checkWidgetLayout, isTabKey } from "../shared/workspacePanels";
import { buildTradeEnvironment, startTradeEnvironmentWatch } from "./tradeEnvironment";
import type { Express, Request as ExRequest, Response as ExResponse } from "express";
import { internalRoute, callInternal, internalJson, internalFetch, isInProcessCall } from "./internalApi";
import type { Server } from "node:http";
import { storage } from "./storage";
import {
  getAuthUrl, exchangeCodeForTokens, getSchwabStatus, clearTokens,
  getQuotes as schwabGetQuotes, getPriceHistory as schwabGetPriceHistory,
  getOptionChain as schwabGetOptionChain, computeGEXFromChain,
  startTokenRefreshCycle,
} from "./schwab";
import {
  getQuote, buildGammaStructure, cnnFearGreed,
  gatherSocial, fetchHeadlines,
} from "./sources";
import { computeComposite } from "./composite";
import { formatDecisionBlock } from "./decisionSupport";
import { fetchAllVoices, factCheckItem, listVoices, computeVoicesBias } from "./voices";
import { xEnabled } from "./x";
import { fetchIntraday, fetchPrevDayOHLC } from "./quotes";
import { buildPivotBundle } from "./pivots";
import { buildGammaMap, computeSqueezeIndicator, buildDailyPlaybook } from "./playbook";
import { buildRegimeSnapshot, buildWashoutRead, readSpyWeek, type WindowKey } from "./regime";
import { hedgeTrendOf, marketState, termOf } from "../shared/marketState";
import { stripRead } from "../shared/stripRead";
import { buildSectorWeb } from "./sector-web";
import { buildWefThemes } from "./wef-themes";
import { buildMacroSnapshot, type MacroResponse } from "./macro";
import { fetchOHLC, type OHLCResponse, type Timeframe, type Interval } from "./ohlc";
import { snapshotHorizon, gradeOutcomes, empiricalStats, masterAlphaStats } from "./mmPredictions";
import { startMmScheduler } from "./mmScheduler";
import { startDiscordScheduler } from "./discordScheduler";
import { fireTestCard, postDailyModelCard } from "./discord";
import { postBatcaveDailyCard } from "./discordBatcaveCard";
import { postCalibrationCard } from "./calibrationCard";
import { rollingBrier, settleDay, recentForecastProbs, CALIBRATION_CARD_DAYS } from "./calibration";
import { resolutionScore, gradeResolution } from "./stats";
import { watchdogStatus } from "./cusumWatchdog";
import { shieldStatus } from "./quoteShield";
import { computeRND, type CallStrike } from "./breedenLitzenberger";
import { sessionLengthAt } from "../shared/exchangeCalendar";
import { briefReadLine, derivedTouchNote, flagPastMove, noSpreadLine, pastMoveText, playWindowLine, spreadGate, stopText, targetsInMove, verticalSpread } from "../shared/mocBrief";
import { enhancerBrief, EOD_SYSTEM_PROMPT } from "./eodEnhancer";
import { moveReadAt, timeLeftGate, triggerGate, type MocPlay, type TimeLeftGate } from "../shared/mocPlay";
import { gradeMocPlays, mocRecord, saveMocPlay } from "./mocPlayRecord";
import { dividendYieldFor, dollarGexPerPct, flipInputs, FLIP_DIV_YIELD, FLIP_RATE, repricedFlipFromChain, type FlipWeight } from "./gammaProfile";
import { schwabNum } from "./schwabChainRows";
import { buildOiBasis, chainReadMs, gammaWeighting, HYBRID_VOLUME_WEIGHT, killboxWeightMode } from "../shared/gammaBasis";

/** Flip weight label for the killbox / thermal weight modes. */
function flipWeightOf(mode: string): FlipWeight {
  return mode === "oi" ? "open_interest" : mode === "volume" ? "volume" : "oi_plus_quarter_volume";
}
/** Every expiry key a chain response carries (flip universe label). */
function chainExpiryKeys(chain: any): string[] {
  return Array.from(new Set([...Object.keys(chain?.callExpDateMap ?? {}), ...Object.keys(chain?.putExpDateMap ?? {})]));
}
import { contractYears, expiryOfKey, ivForClock } from "./chainClock";
import { chainPricingClock } from "./pricingClock";
import { timeToExpiry } from "./timeToExpiry";
import { etDate, intradayTapeState, isRegularSessionOpen, REGULAR_OPEN_MIN, sessionCloseMinutes, sessionCloseMs } from "./exchangeCalendar";
import { gamma as bsGammaOurClock } from "./greeks";
import { charmTiltNorm, contractExposure } from "./greekExposure";
import { buildThermalHeatmap, THERMAL_GREEKS, type ThermalGreek } from "./thermalHeatmap";
import { pickEarningsExpiry } from "./impliedScenario";
import { fitOUBand, shouldShowOUBand } from "./ouBand";
import { flagTailEvent } from "./stableTail";
import { fetchDailyCloses } from "./quotes";
import {
  initParticles,
  stepFilter,
  directionalProbFromPosterior,
  type Particle,
} from "./particleFilterDFI";
import * as fs from "fs";
import * as path from "path";
import { buildMag7Snapshot, type Mag7Response } from "./mag7";
import { buildFlowSnapshot, buildIntradayFlowSnapshot, startPcrRecorder, type FlowResponse } from "./flow";
import { buildExposuresSnapshot, type ExposuresResponse } from "./exposures";
import type { UnusualFlowResponse } from "./unusualFlow";
import { CASH_INDEX_TO_SCHWAB } from "./schwabSymbols";
import { buildNewsSnapshot, type NewsResponse } from "./news";
import { getAlphaEventsForTicker, getAlphaVerdict } from "./alphaNews";
import { buildTickerOutlook } from "./tickerOutlook";
import { buildTickerRange } from "./tickerRange";
import { buildDipStudy } from "./dipStudy";
import { buildTickerContext } from "./tickerContext";
import { buildPlayRecord } from "./tickerPlayRecord";
import { buildTickerLean } from "./tickerLean";
import { gatherPositioningForTicker } from "./tickerAlpha";
import { buildEconWeek, type EconWeek } from "./econWeek";
import { buildModelsSnapshot, type ModelsResponse, type Horizon } from "./models";
import type { Snapshot_Public } from "@shared/schema";
import { readCacheEntry, writeCache, rthSessionKey } from "./sessionCache";
import { upgradeLegacyPaths } from "../shared/modelPathEnds";
import { dropStandIns } from "../shared/modelStandIns";
import { lastSettledCloseMs, maxServeAgeMs, modelsFallbackDecision, oldestChainAsOf, strikeSpacingFor } from "./schwabDataPolicy";
import { buildSeasonalitySnapshot, fetchBars, computeSeasonality, generateAnalysisText } from "./seasonality";
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { buildJPMCollarSnapshot, getCachedSpxCloses } from "./jpmCollar";
import { buildVolCalendar, getTodayEventContext } from "./volCalendar";
import { computeOfiTrend } from "./leeReadyOfi";
import { buildGammaLevelsEnhanced } from "./gammaLevels";
import { assembleSnapshot, snapshotFailureResponse, tradeDeskDegraded, liveMetricsFromSnapshot, factCheckMetrics } from "./snapshotDegrade";
import { classifyRouteError, isUpstreamUnavailable, UpstreamUnavailableError } from "@shared/unavailable";
import { waitFor } from "@shared/waitFor";
import { runBackfill, getBacktestSummary } from "./backtest";
import { deriveTargets, deriveBothSides, type CandidateLevel } from "./targetDerivation";
import { startCryptoEngines, getCryptoFeed, getCryptoHealth, getCryptoSignals, getCryptoReplay, runCryptoAutopsy, readTapeForOpen } from "./cryptoEngine";
import { startCommunityEngine, getCommunityWatch, addCommunityToken, removeCommunityToken } from "./cryptoCommunity";
import { startSetupEngine, getSetupLog } from "./setupEngine";
import { scanTicker, validScanSymbol } from "./tickerScan";
import { startResearchStore, getSnapshotIndex, getEventReplay } from "./researchStore";
import { buildChainAudit } from "./chainAudit";
import { pairedSpxOverSpy } from "../shared/indexRatio";
import { buildHeatseeker } from "./heatseeker";
import {
  insertGreekSnapshot,
  fetchGradient,
  pruneOldSnapshots,
  getGradientStats,
  type GreekSnapshotRow,
} from "./greekGradientDb";

import { masterAlphaRoute } from "./masterAlpha";
import {
  buildCosmosSnapshot,
  fetchNoaaKp,
  taxonomyLiveStates,
  TAXONOMY,
  BOOKS,
  ACADEMIC_PAPERS,
  EDGE_RULES,
  HONEST_EDGE_ASSESSMENT,
  buildWeeklyOutlook,
  buildMonthlyOutlook,
  OUTLOOK_SYSTEM_PROMPT,
  filterTradeInstructions,
} from "./cosmos";
import {
  startOdteTracker, getOdteSnapshot, armPosition, disarmPosition,
  getSparkline, getTracked, getContractChart,
} from "./odteTracker";
import { editionFromEnv, featureAllowed } from "../shared/edition";

/** Open-interest-only comparison levels per map view, kept while the option data is unchanged (master list X15). */
const _oiOnlyCache = new Map<string, { fp: string; levels: { ceiling: number | null; floor: number | null; turningPoint: number | null; atSpot: string | null } | null }>();
import { buildDeterministicAlphaBrief } from "./alphaEngine";
import { buildFusionContext, fusionContextToPromptBlock, type FusionContext } from "./alphaFusion";
import { composeAlphaEmail } from "./alphaEmailComposer";
import { getEarnings } from "./earnings";

let inflight: Promise<Snapshot_Public> | null = null;
let lastResult: { at: number; data: Snapshot_Public } | null = null;
const CACHE_MS = 60_000; // refresh at most once per minute
const regimeLogThrottle = new Map<string, number>(); // key -> last log epoch ms

// Shared voices cache (used by both /api/voices and composite)
let voicesCache: { at: number; data: any } | null = null;
const VOICES_CACHE_MS = 15 * 60_000; // 15 min keeps us well under X 10k/mo quota

// ─── VIX cache for term-structure EM rescaling ───────────────────────────────
// Fetched once per 60s to avoid hammering Yahoo on every /api/models call.
let vixTermCache: {
  at: number;
  vix: number | null;
  vix9d: number | null;
  vix3m: number | null;
} | null = null;
const VIX_TERM_CACHE_MS = 60_000;

async function fetchVixTermData(): Promise<{ vix: number | null; vix9d: number | null; vix3m: number | null }> {
  if (vixTermCache && Date.now() - vixTermCache.at < VIX_TERM_CACHE_MS) {
    return { vix: vixTermCache.vix, vix9d: vixTermCache.vix9d, vix3m: vixTermCache.vix3m };
  }
  try {
    const [vixQ, vix9dQ, vix3mQ] = await Promise.all([
      getQuote("^VIX"),
      getQuote("^VIX9D"),
      getQuote("^VIX3M"),
    ]);
    const data = { vix: vixQ.last, vix9d: vix9dQ.last, vix3m: vix3mQ.last };
    vixTermCache = { at: Date.now(), ...data };
    return data;
  } catch {
    return { vix: null, vix9d: null, vix3m: null };
  }
}

async function buildSnapshot(): Promise<Snapshot_Public> {
  const warnings: string[] = [];

  const [vix, vvix, vix9d, vix3m, skew, spy, chainResp, fg, social, headlines] = await Promise.all([
    getQuote("^VIX"),
    getQuote("^VVIX"),
    getQuote("^VIX9D"),
    getQuote("^VIX3M"),
    getQuote("^SKEW"),
    getQuote("SPY"),
    // Schwab SPY chain, 0-45 DTE (was the CBOE delayed SPY chain).
    schwabGetOptionChain("SPY", 45),
    cnnFearGreed(),
    gatherSocial().catch((e) => { warnings.push(`Social: ${e.message}`); return { score: null, bullish: 0, bearish: 0, neutral: 0, posts: [], status: "unavailable" as const, sources: [], asOf: Date.now() }; }),
    fetchHeadlines(),
  ]);

  // Pure assembly (server/snapshotDegrade.ts): a missing or unusable Schwab
  // chain throws UpstreamUnavailableError carrying the partial body (quotes,
  // social, F&G, headlines) instead of a bare Error that became a 500.
  const partial = assembleSnapshot(
    { vix, vvix, vix9d, vix3m, skew, spy, chain: chainResp, fearGreed: fg, social, headlines, warnings, nowMs: Date.now() },
    buildGammaStructure,
  );

  // Pull a cheap voicesBias if we have a warm cache. Never force-fetch here
  // — keeping snapshot + voices refreshes independent protects our X quota.
  let voicesBias: { score: number; sampleSize: number } | null = null;
  if (voicesCache?.data?.items) {
    voicesBias = computeVoicesBias(voicesCache.data.items);
  }
  // Block weights estimated from stored gauge history once the sample gate passes (else hand-set, labelled).
  const { getEstimatedGaugeWeights } = await import("./compositeWeights");
  const composite = computeComposite(partial, voicesBias, getEstimatedGaugeWeights());
  const full: Snapshot_Public = { ...partial, composite };
  await storage.saveSnapshot({
    capturedAt: full.capturedAt,
    payload: JSON.stringify(full),
  });
  return full;
}

/**
 * Route catch blocks of Schwab-dependent routes: a missing upstream answers
 * 503 {dataState:"unavailable", reason} (shared/unavailable.ts); only a real
 * bug answers 500, and that is logged so CI's server log shows it.
 */
function sendRouteError(res: ExResponse, e: unknown, fallback: string, key: "message" | "error" = "message") {
  let schwabConnected: boolean | null = null;
  try { schwabConnected = getSchwabStatus().connected; } catch { schwabConnected = null; }
  const out = classifyRouteError(e, fallback, { schwabConnected, key });
  if (out.kind === "bug") console.error(`[route] 500: ${fallback}:`, (e as any)?.stack ?? e);
  return res.status(out.status).json(out.body);
}

/** Sweep helper for Schwab-dependent routes that keep their own 500 body:
 *  answers 503 {dataState:"unavailable", reason} and returns true when the
 *  error is a missing upstream; otherwise returns false and the route's
 *  original 500 path runs (a real bug). */
function sendIfUnavailable(res: ExResponse, e: unknown): boolean {
  let schwabConnected: boolean | null = null;
  try { schwabConnected = getSchwabStatus().connected; } catch { schwabConnected = null; }
  const out = classifyRouteError(e, "upstream unavailable", { schwabConnected });
  if (out.kind !== "unavailable") {
    console.error("[route] 500:", (e as any)?.stack ?? e);
    return false;
  }
  res.status(503).json(out.body);
  return true;
}

// Last partial (Schwab-unavailable) snapshot body: re-assembled at most every
// 30 s so a polling client does not refetch every context source per request.
let lastPartialSnapshot: { at: number; status: number; body: unknown } | null = null;
const PARTIAL_CACHE_MS = 30_000;

// A rebuild that hangs (an upstream that never answers) must not hold every
// client on the loading state: each waiter gives up after BUILD_WAIT_MS and
// takes the stored-snapshot / unavailable path below; the build itself keeps
// running so the next request can pick up its result.
const BUILD_WAIT_MS = 20_000;
let inflightSince = 0;

/** After a failed (or overdue) rebuild: the last stored snapshot is served
 *  only within min(quote, chain) max age (2 min in the session, 15 min
 *  outside), marked stale with its capturedAt. Past that the snapshot is
 *  unavailable with the reason. */
async function storedSnapshotOrThrow(e: any): Promise<Snapshot_Public> {
  const last = await storage.getLatestSnapshot();
  if (last) {
    const snap = JSON.parse(last.payload) as Snapshot_Public;
    const ageMs = Date.now() - snap.capturedAt * 1000;
    // The snapshot carries quotes and a chain: the tighter max age applies.
    const maxAge = Math.min(maxServeAgeMs("quotes"), maxServeAgeMs("chains"));
    if (ageMs <= maxAge) {
      return {
        ...snap,
        stale: true,
        staleReason: `rebuild failed (${e?.message ?? "error"}); stored snapshot from ${Math.round(ageMs / 1000)} s ago`,
        warnings: [...(snap.warnings ?? []), `Stale snapshot: captured ${Math.round(ageMs / 1000)} s ago; live rebuild failed.`],
      };
    }
    const msg = `Snapshot unavailable: ${e?.message ?? "rebuild failed"}; last stored snapshot is ${Math.round(ageMs / 60_000)} min old (max ${Math.round(maxAge / 60_000)} min)`;
    // An upstream failure stays an upstream failure (503 / partial), with its partial context.
    if (isUpstreamUnavailable(e)) throw new UpstreamUnavailableError(msg, { upstream: e.upstream, partial: e.partial });
    throw new Error(msg);
  }
  throw e;
}

async function getOrBuild(force = false): Promise<Snapshot_Public> {
  if (!force && lastResult && Date.now() - lastResult.at < CACHE_MS) return lastResult.data;
  if (!inflight) {
    inflightSince = Date.now();
    inflight = buildSnapshot()
      .then((d) => { lastResult = { at: Date.now(), data: d }; inflight = null; return d; })
      .catch(async (e) => { inflight = null; return storedSnapshotOrThrow(e); });
  }
  try {
    return await waitFor(inflight, BUILD_WAIT_MS, "snapshot build");
  } catch (e: any) {
    if (e?.name !== "WaitTimeoutError") throw e;
    const runningS = Math.round((Date.now() - inflightSince) / 1000);
    console.warn(`[snapshot] build still running after ${runningS} s; answering from the stored snapshot or unavailable`);
    return storedSnapshotOrThrow(new UpstreamUnavailableError(`snapshot build still running after ${runningS} s (an upstream has not answered)`));
  }
}

/**
 * The live $SPX / SPY price ratio from one quotes call, the two prices paired at the same instant
 * (shared/indexRatio.ts). Null when it cannot be read: callers then show no converted level.
 */
async function liveSpxOverSpy(): Promise<number | null> {
  const qs: any[] = await schwabGetQuotes(["$SPX", "SPY"]).catch(() => []);
  const spxQ = qs.find((x) => x?.symbol === "$SPX"), spyQ = qs.find((x) => x?.symbol === "SPY");
  return pairedSpxOverSpy({ spxLast: spxQ?.last ?? null, spyLast: spyQ?.last ?? null, spyRegularLast: spyQ?.regularMarketLast ?? null, regularSessionOpen: isRegularSessionOpen() });
}

export async function registerRoutes(httpServer: Server, app: Express): Promise<Server> {
  // Tickers a screen asks for are read first by the Big orders scanner (server/bigOrders.ts); before every other route.
  app.use("/api", onScreenMiddleware);
  // Bounded read-only stock/ETF research; stays inside the existing API boundary.
  let evidenceLedger: EvidenceLedger | undefined;
  const getEvidenceLedger = () => evidenceLedger ??= openEvidenceLedger();
  const tradeBriefService = createTradeBriefService(undefined, brief => getEvidenceLedger().capture(brief));
  registerTradeBriefRoutes(app, tradeBriefService);
  registerTradeBriefAiRoutes(app, id => tradeBriefService.getSnapshot(id));
  registerEvidenceLedgerRoutes(app, getEvidenceLedger);
  // Insider filings (SEC Form 4) for the Chart tab: the one source outside Schwab the owner approved for equities
  // (2026-12-12, insider filings only). No request to SEC without SEC_USER_AGENT.
  registerInsiderRoutes(app);
  // Active Flow on the Chart tab (owner, 2026-12-13): whales still open, inferred spreads, inferred dark pool levels.
  registerActiveFlowRoutes(app);
  registerBigOrdersRoutes(app);
  registerLongFlowRoutes(app);
  // Level alerts with iPhone push (owner, 2026-12-12): the Alerts sheet's rules, alerts sent and held back, device
  // tokens and a test push; the loop that watches the Signals card's levels in the session. Behind the /api gate.
  registerLevelAlertRoutes(app);
  // Workspace boards (docs/HMDI_FRAMEWORK.md section 6): named boards of panels, saved on the server. Behind the /api gate.
  registerWorkspaceRoutes(app);
  // Net premium, Flow Tide and the Contract chart (HMDI-2): sums over the stored five-minute contract record only.
  registerNetPremiumRoutes(app);
  registerLevelHorizonRoutes(app);
  // The Chart tab's watchlist, saved on the server, with Schwab quotes per symbol (HMDI-2).
  registerWatchlistRoutes(app);
  // ── Widget layout persistence (customizable dashboard stacks) ──
  // The tab must be a known tab and every widget a key a fixed tab's stack may hold (shared/workspacePanels.ts);
  // any other tab string used to be accepted and stored.
  // The stored set also holds the collapsed cards (server/widgetLayouts.ts adds the column to an older table).
  app.get("/api/layout/:tab", async (req, res) => {
    if (!isTabKey(String(req.params.tab))) return res.status(400).json({ message: "unknown tab" });
    try {
      res.json((await widgetLayoutStore()).get(String(req.params.tab)) ?? null);
    } catch (e: any) {
      res.status(500).json({ message: e?.message ?? "layout read failed" });
    }
  });
  app.put("/api/layout/:tab", async (req, res) => {
    try {
      const c = checkWidgetLayout(String(req.params.tab), req.body);
      if (!c.ok) return res.status(400).json({ message: c.error });
      (await widgetLayoutStore()).save(String(req.params.tab), c.layout);
      res.json({ ok: true });
    } catch (e: any) {
      res.status(500).json({ message: e?.message ?? "layout save failed" });
    }
  });
  app.delete("/api/layout/:tab", async (req, res) => {
    if (!isTabKey(String(req.params.tab))) return res.status(400).json({ message: "unknown tab" });
    try {
      (await widgetLayoutStore()).reset(String(req.params.tab));
      res.json({ ok: true });
    } catch (e: any) {
      res.status(500).json({ message: e?.message ?? "layout reset failed" });
    }
  });

  // Full snapshot: dataState "ok" (or "stale" when a stored snapshot within
  // its max age is served). Schwab unavailable: 200 dataState "partial" with
  // the Schwab sections null and the context sections filled, or 503
  // {dataState:"unavailable", reason} when nothing useful remains.
  const sendSnapshot = async (res: ExResponse, force: boolean, fallback: string) => {
    try {
      if (!force && lastPartialSnapshot && Date.now() - lastPartialSnapshot.at < PARTIAL_CACHE_MS
          && !(lastResult && Date.now() - lastResult.at < CACHE_MS)) {
        return res.status(lastPartialSnapshot.status).json(lastPartialSnapshot.body);
      }
      const data = await getOrBuild(force);
      lastPartialSnapshot = null;
      res.json({ ...data, dataState: data.stale ? "stale" : "ok", dataStateReason: data.stale ? (data.staleReason ?? null) : null });
    } catch (e: any) {
      const degraded = snapshotFailureResponse(e);
      if (degraded) {
        lastPartialSnapshot = { at: Date.now(), status: degraded.status, body: degraded.body };
        return res.status(degraded.status).json(degraded.body);
      }
      sendRouteError(res, e, fallback);
    }
  };
  app.get("/api/snapshot", (_req, res) => sendSnapshot(res, false, "Failed to build snapshot"));
  app.post("/api/snapshot/refresh", (_req, res) => sendSnapshot(res, true, "Failed to refresh"));

  // Voices — curated analyst feed with data-relevance ranking + live fact-check
  app.get("/api/voices", async (_req, res) => {
    try {
      if (voicesCache && Date.now() - voicesCache.at < VOICES_CACHE_MS) {
        return res.json(voicesCache.data);
      }
      // Voices are non-Schwab context: a missing snapshot only leaves the
      // fact-check metrics null ("unverified"), never 0 and never a 500.
      let snapReason: string | null = null;
      const [{ voices, items }, snap] = await Promise.all([
        fetchAllVoices(),
        getOrBuild(false).catch((e: any) => { snapReason = e?.message ?? "snapshot unavailable"; return null; }),
      ]);
      const liveMetrics = liveMetricsFromSnapshot(snap);
      for (const it of items) factCheckItem(it, factCheckMetrics(liveMetrics));
      const bias = computeVoicesBias(items);
      const payload = {
        voices, items, liveMetrics,
        liveMetricsState: snap ? "ok" : "unavailable",
        liveMetricsReason: snapReason,
        xEnabled: xEnabled(),
        voicesBias: bias,
        capturedAt: Math.floor(Date.now() / 1000),
      };
      voicesCache = { at: Date.now(), data: payload };
      res.json(payload);
    } catch (e: any) {
      res.status(500).json({ message: e?.message ?? "Failed to fetch voices" });
    }
  });

  app.get("/api/voices/list", (_req, res) => {
    res.json({ voices: listVoices() });
  });

  // Trade Desk — SPX/SPY/VIX intraday + pivots + gamma map + squeeze + playbook
  let tradeCache: { at: number; range: "1d" | "5d"; data: any } | null = null;
  const TRADE_CACHE_MS = 30_000;

  app.get("/api/trade-desk", async (req, res) => {
    try {
      const range = (req.query.range === "5d" ? "5d" : "1d") as "1d" | "5d";
      const interval = range === "5d" ? "5m" : "1m";
      if (tradeCache && tradeCache.range === range && Date.now() - tradeCache.at < TRADE_CACHE_MS) {
        return res.json(tradeCache.data);
      }

      // Fetch the three intraday series + prior-day OHLC for each (for pivots),
      // plus the main snapshot (for gamma, term, vix, composite, voices bias).
      let snapErr: unknown = null;
      const [spx, spy, vix, spxPrev, spyPrev, vixPrev, snap, voicesData] = await Promise.all([
        fetchIntraday("^GSPC", range, interval).catch((e) => { console.warn("[trade-desk] SPX:", e.message); return null; }),
        fetchIntraday("SPY",   range, interval).catch((e) => { console.warn("[trade-desk] SPY:", e.message); return null; }),
        fetchIntraday("^VIX",  range, interval).catch((e) => { console.warn("[trade-desk] VIX:", e.message); return null; }),
        fetchPrevDayOHLC("^GSPC").catch(() => null),
        fetchPrevDayOHLC("SPY").catch(() => null),
        fetchPrevDayOHLC("^VIX").catch(() => null),
        getOrBuild(false).catch((e) => { snapErr = e; return null; }),
        Promise.resolve(voicesCache?.data ?? null),
      ]);

      const spxPivots = spxPrev ? buildPivotBundle("^GSPC", spxPrev) : null;
      const spyPivots = spyPrev ? buildPivotBundle("SPY",   spyPrev) : null;
      const vixPivots = vixPrev ? buildPivotBundle("^VIX",  vixPrev) : null;

      // Snapshot unavailable (Schwab chain/quotes missing): quotes and pivots
      // still render; gamma map, squeeze, playbook and composite are null with
      // the reason (200 partial), or 503 when no quote came back either. A
      // snapshot failure that is a code bug still answers 500.
      if (!snap) {
        let connected: boolean | null = null;
        try { connected = getSchwabStatus().connected; } catch { connected = null; }
        const cls = classifyRouteError(snapErr, "snapshot unavailable", { schwabConnected: connected });
        if (cls.kind === "bug") throw snapErr;
        const out = tradeDeskDegraded({
          range, interval,
          quotes: { spx, spy, vix },
          pivots: { spx: spxPivots, spy: spyPivots, vix: vixPivots },
          reason: cls.body.reason,
          voicesBias: voicesData?.voicesBias ?? null,
          nowMs: Date.now(),
        });
        return res.status(out.status).json(out.body);
      }

      // Gamma map is SPY-based (that's our options-chain source).
      const spyLast = spy?.price ?? snap.spy.price;
      const baseGammaMap = buildGammaMap(snap.gamma, spyLast);
      // Pass through the Perfiliev gamma profile + legacy crossover strike so the
      // Trade Desk UI can render the full curve.
      const gammaMap = {
        ...baseGammaMap,
        gammaProfile: snap.gamma.gammaProfile,
        gexCrossoverStrike: snap.gamma.gexCrossoverStrike,
        // sources.buildGammaStructure: SPY chain rows 0-45 DTE, OI-weighted
        flipInputs: flipInputs({ weight: "open_interest", universe: "all-expiries-in-request", expiryKeys: [], dteRange: [0, 45] }),
      };

      const squeeze = computeSqueezeIndicator({
        spot: spyLast,
        gamma: snap.gamma,
        term: snap.term,
        vix: snap.vol.vix,
        vvix: snap.vol.vvix,
        skew: snap.vol.skew,
      });

      // Pull today's catalyst events for news-aware playbook (best-effort)
      let todaysEvents: Array<{ kind: string; label: string; timeLabel?: string }> = [];
      let releaseSources: Array<{ id: string; state: string }> | null = null; // null until the news snapshot is read
      try {
        const { buildNewsSnapshot } = await import("./news");
        const news = await buildNewsSnapshot();
        // Events on New York's date. A calendar event carries epoch seconds, not a date string.
        todaysEvents = eventsOnEtDate(news.calendar, etDate(Date.now()));
        releaseSources = news.sources;
      } catch (e) {
        // non-fatal
      }

      const playbook = buildDailyPlaybook({
        spot: spyLast,
        gamma: snap.gamma,
        pivots: spyPivots,
        term: snap.term,
        vix: snap.vol.vix,
        marketScore: snap.composite.marketScore ?? null,
        squeeze,
        todaysEvents,
      });

      const payload = {
        capturedAt: Math.floor(Date.now() / 1000),
        range,
        interval,
        quotes: { spx, spy, vix },
        pivots: { spx: spxPivots, spy: spyPivots, vix: vixPivots },
        gammaMap,
        // Gamma map provenance: Schwab SPY chain time (epoch s) and stale flag.
        gammaAsOf: snap.gammaAsOf ?? null,
        gammaStale: !!(snap.gammaStale || snap.stale),
        gammaMaxAgeMs: maxServeAgeMs("chains"),
        squeeze,
        playbook,
        // Why the releases list may be empty without the day being empty (null: the calendar was read).
        releaseCalendarNote: todaysEvents.length === 0 ? releaseCalendarNote(releaseSources) : null,
        dataState: snap.stale ? "stale" : "ok",
        composite: { score: snap.composite.score, label: snap.composite.label },
        voicesBias: voicesData?.voicesBias ?? null,
      };
      tradeCache = { at: Date.now(), range, data: payload };
      res.json(payload);
    } catch (e: any) {
      sendRouteError(res, e, "Failed to build trade desk");
    }
  });

  // Regime Rotation Tracker — 4-axis emerging-theme engine with 30-min cache
  let regimeCache: Map<WindowKey, { at: number; data: any }> = new Map();
  const REGIME_CACHE_MS = 30 * 60_000;

  // Macro carousel — cross-asset quotes grouped by category for ticker tape + carousel.
  // A rebuild is one batched Schwab quote request; daily history is re-read
  // only when a completed session is missing (server/macroCore.ts).
  let macroCache: { at: number; data: MacroResponse } | null = null;
  // 15 s in the regular session; 5 min otherwise (regular-session prices do not move).
  const macroCacheMs = () => (isRegularSessionOpen() ? 15_000 : 5 * 60_000);
  app.get("/api/macro", async (_req, res) => {
    try {
      // A snapshot built on the other side of the open or close is rebuilt:
      // its session state (and the tape's Live/closed label) would be wrong.
      if (macroCache && Date.now() - macroCache.at < macroCacheMs()
          && (macroCache.data.sessionOpen === undefined || macroCache.data.sessionOpen === isRegularSessionOpen())) {
        return res.json(macroCache.data);
      }
      const data = await buildMacroSnapshot();
      macroCache = { at: Date.now(), data };
      res.json(data);
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to build macro snapshot" });
    }
  });

  // OHLC candlestick endpoint — 30s cache per (symbol, timeframe) pair.
  // Real-time on the client via polling.
  const ohlcCache = new Map<string, { at: number; data: OHLCResponse }>();
  const OHLC_CACHE_MS = 15_000; // 15s cache — keeps candles near-realtime within the Schwab request budget
  app.get("/api/ohlc", internalRoute("/api/ohlc", async (req, res) => {
    try {
      const symbol = String(req.query.symbol || "").trim().toUpperCase();
      const tf = (String(req.query.tf || "1D").toUpperCase() as Timeframe);
      const rawInterval = String(req.query.interval || "").trim().toLowerCase();
      const validTfs: Timeframe[] = ["1D", "5D", "1M", "3M", "1Y", "5Y"];
      const validIntervals: Interval[] = ["1m", "2m", "5m", "15m", "30m", "60m", "1h", "1d", "1wk", "1mo"];
      if (!symbol) return res.status(400).json({ message: "symbol required" });
      if (!validTfs.includes(tf)) return res.status(400).json({ message: "invalid tf" });
      const interval = (rawInterval && validIntervals.includes(rawInterval as Interval))
        ? (rawInterval as Interval) : undefined;
      const key = `${symbol}::${tf}::${interval ?? "auto"}`;
      const hit = ohlcCache.get(key);
      if (hit && Date.now() - hit.at < OHLC_CACHE_MS) {
        return res.json(hit.data);
      }
      const data = await fetchOHLC(symbol, tf, interval);
      ohlcCache.set(key, { at: Date.now(), data });
      res.json(data);
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to fetch OHLC" });
    }
  }));

  // Put/Call flow ratio — index + Mag 7 aggregate, intraday ring buffer.
  let flowCache: { at: number; data: FlowResponse } | null = null;
  const FLOW_CACHE_MS = 10_000;
  app.get("/api/flow", async (_req, res) => {
    try {
      if (flowCache && Date.now() - flowCache.at < FLOW_CACHE_MS) {
        return res.json(flowCache.data);
      }
      const data = await buildFlowSnapshot();
      flowCache = { at: Date.now(), data };
      res.json(data);
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to build flow snapshot" });
    }
  });

  // Intraday call/put volume time-series — rolling sampler per ticker.
  // Resets daily. Returns real data once 2+ samples accumulated, else synthesized.
  let intradayFlowCache: { at: number; data: any } | null = null;
  const INTRADAY_FLOW_CACHE_MS = 60_000; // 1 min cache
  app.get("/api/flow-intraday", async (_req, res) => {
    try {
      if (intradayFlowCache && Date.now() - intradayFlowCache.at < INTRADAY_FLOW_CACHE_MS) {
        return res.json(intradayFlowCache.data);
      }
      const data = await buildIntradayFlowSnapshot();
      intradayFlowCache = { at: Date.now(), data };
      res.json(data);
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to build intraday flow" });
    }
  });

  // Forward-model engine — Daily / Weekly / Monthly projected price paths.
  // Cached 5 minutes in-memory; persisted to disk on every successful build so
  // the app can serve last-close snapshots after hours.
  const modelsCache = new Map<string, { at: number; data: ModelsResponse }>();
  // In-flight build deduplication. When the cache is cold and N concurrent
  // requests arrive, we only run the expensive Schwab chain pull + dealer-map
  // computation ONCE; the rest await the same promise. Prevents cache
  // stampedes that would otherwise rate-limit our upstream feeds.
  const modelsInFlight = new Map<string, Promise<ModelsResponse>>();
  // 30-min refresh cadence — model rebuilds every half hour during RTH so the
  // BULL / BASE / BEAR scenarios stay near-real-time without thrashing the
  // options chain (Schwab is rate-limited).
  const MODELS_CACHE_MS = 30 * 60_000;

  // An empty build (Schwab refused or could not supply the chain) is held for
  // a growing interval (server/modelsBackoff.ts: 20 s, 40 s, ... 5 min), so
  // pollers cannot turn a throttled chain into a retry storm.
  const modelsEmptyStreak = new Map<string, number>();
  const modelsBuildEmpty = (d: ModelsResponse | null | undefined): boolean =>
    !d?.horizons || Object.values(d.horizons as Record<string, unknown>).every((h) => !h);
  /**
   * One cache rule for the building read and the peek read
   * (server/modelsBackoff.ts modelsCacheGate). The 30-min cadence never
   * serves chain-derived numbers past the chain max age (3 min in the
   * session); with the market closed, a build made after the last session
   * settled is current. An empty build (Schwab refused the chain) is held for
   * the backoff interval (20 s doubling, capped at 2 min in the session and
   * 5 min outside it), not the full cadence, and not retried on every poll.
   */
  function modelsGateFor(cacheKey: string) {
    const nowMs = Date.now();
    const cached = modelsCache.get(cacheKey);
    const entry = cached ? { at: cached.at, empty: modelsBuildEmpty(cached.data), chainAsOfMs: oldestChainAsOf(cached.data.horizons as any) } : null;
    const marketOpen = isRegularSessionOpen(nowMs);
    const args = {
      nowMs,
      holdMs: entry?.empty ? emptyRetryDelayMs(modelsEmptyStreak.get(cacheKey) ?? 1, marketOpen ? EMPTY_RETRY_SESSION_CAP_MS : EMPTY_RETRY_CAP_MS) : MODELS_CACHE_MS,
      chainMaxAgeMs: maxServeAgeMs("chains", nowMs),
      marketOpen,
      settledCloseMs: lastSettledCloseMs(nowMs),
    };
    return { cached, entry, args, gate: modelsCacheGate(entry, args) };
  }
  /** The session flag is decided when a build is made; a cached "live" build served after the close is the last session's. */
  const atServeSession = (d: ModelsResponse): ModelsResponse =>
    d.session === "live" && !isRegularSessionOpen(Date.now()) ? { ...d, session: "last-close" } : d;
  /**
   * Read-only: the cached build when it would be served, else the reason
   * there is none. Never starts or joins a build, and makes no Schwab
   * request (tab headlines read the regime this way).
   */
  function peekModelsForKey(symbol: "SPY" | "^GSPC", experimental: boolean): { data: ModelsResponse; reason: null } | { data: null; reason: string } {
    const cacheKey = `${symbol}${experimental ? ":exp" : ""}`;
    const { cached, entry, args, gate } = modelsGateFor(cacheKey);
    if (gate.serve && cached) return { data: atServeSession(cached.data), reason: null };
    return { data: null, reason: modelsPeekReason({ inFlight: modelsInFlight.has(cacheKey), entry, miss: gate.serve ? null : gate.miss }, args) };
  }
  /** Build (or serve) the models snapshot. */
  async function buildModelsForKey(symbol: "SPY" | "^GSPC", experimental: boolean): Promise<ModelsResponse> {
    const cacheKey = `${symbol}${experimental ? ":exp" : ""}`;
    const { cached, gate } = modelsGateFor(cacheKey);
    if (gate.serve && cached) return atServeSession(cached.data);
    // Existing build in flight
    const pending = modelsInFlight.get(cacheKey);
    if (pending) return pending;
    // Start a new build
    const buildPromise = (async () => {
      const snap = await getOrBuild(false).catch(() => null);
      const data = await buildModelsSnapshot({
        vix: snap?.vol.vix.value ?? null,
        vixPrev: snap?.vol.vix.prev ?? null,
        vix3m: snap?.vol.vix3m.value ?? null,
        vix9d: snap?.vol.vix9d?.value ?? null,
        symbols: [symbol],
        experimental,
      });
      // Never overwrite the last good session snapshot with an empty build.
      if (!modelsBuildEmpty(data)) await writeCache(`models-${symbol}${experimental ? "-exp" : ""}-${rthSessionKey()}`, data);
      modelsEmptyStreak.set(cacheKey, modelsBuildEmpty(data) ? (modelsEmptyStreak.get(cacheKey) ?? 0) + 1 : 0);
      modelsCache.set(cacheKey, { at: Date.now(), data });
      return data;
    })().finally(() => {
      // Always clear the in-flight slot so the NEXT cold miss can run
      modelsInFlight.delete(cacheKey);
    });
    modelsInFlight.set(cacheKey, buildPromise);
    return buildPromise;
  }
  // In-process callers use this same handler (internalApi.ts).
  app.get("/api/models", internalRoute("/api/models", async (req: ExRequest, res: ExResponse) => {
    try {
      const symbol = (String(req.query.symbol ?? "^GSPC").toUpperCase() === "SPY" ? "SPY" : "^GSPC") as "SPY" | "^GSPC";
      // Dealer-map kinds (vanna flip, zomma bridge, charm target, neg-γ
      // entry, upper/lower vomma) are now always on — they're core levels,
      // not experimental. ?experimental=0 can still disable them explicitly.
      const experimental = String(req.query.experimental ?? "1") !== "0";
      // peek=1: read-only (no build started, no post-processing reads).
      if (String(req.query.peek ?? "") === "1") {
        const p = peekModelsForKey(symbol, experimental);
        if (!p.data) return res.status(503).json({ dataState: "unavailable", error: "not_built", reason: p.reason });
        return res.json(p.data);
      }
      const data = await buildModelsForKey(symbol, experimental);
      // Post-process pipeline (order matters):
      //   1. Audit enrichment: vommaPockets, realizedSigma20d, intradayPivot, wickZones
      //   2. Quarterly weekly trajectory: 13-week bull/base/bear cone w/ anchors
      // (The weekly/monthly/quarterly scenario targets are built on their own
      // horizon's expected move inside models.ts buildAudit, together with the
      // odds; the old term-structure rescale that re-cut them here after the
      // odds were read is gone.)
      const vixData = await fetchVixTermData().catch(() => ({ vix: null, vix9d: null, vix3m: null }));
      const { enrichAudit } = await import("./auditEnrich");
      // A horizon with shared levels keeps the model's own audit for graded alerts (server/sharedLevels.ts). The
      // enrichment below is added to the shared audit only, so the own audit is rebuilt on top of the enriched one.
      const auditsAsBuilt: Record<string, any> = {};
      for (const [hk, h] of Object.entries((data as any).horizons ?? {})) if ((h as any)?.own?.audit) auditsAsBuilt[hk] = { ...(h as any).audit };
      const enriched = await enrichAudit(data, vixData);
      if (Object.keys(auditsAsBuilt).length) {
        const { ownAuditOver } = await import("./sharedLevels");
        for (const [hk, before] of Object.entries(auditsAsBuilt)) {
          const h = (enriched as any).horizons?.[hk];
          if (h?.own?.audit && h.audit) h.own.audit = ownAuditOver(h.audit, before, h.own.audit);
        }
        // The intraday pivot and wick zones are built from the turning point: the model's own for the alerts.
        const { ownPivotFields } = await import("./auditEnrich");
        const d = (enriched as any).horizons?.daily;
        const pv = d ? ownPivotFields(d, vixData) : null;
        if (pv) d.own.audit = { ...d.own.audit, ...pv };
      }

      // Attach 13-week trajectory to the quarterly horizon (additive only).
      try {
        const q = enriched.horizons?.quarterly as any;
        if (q && q.spot) {
          const snap = await getOrBuild(false);
          // A missing crossing is unknown, not a zero-price anchor. Omit this
          // optional trajectory rather than inventing a flip for its drift math.
          const zeroGamma = snap.gamma.zeroGamma;
          if (zeroGamma == null || !Number.isFinite(zeroGamma) || zeroGamma <= 0) {
            throw new Error(`Quarterly trajectory unavailable: no valid ${levelCalcWord("net-zero")}`);
          }
          // Market-data blocks only (rule 2: no social/F&G in a price path). When
          // unavailable the drift tilt is skipped (50 = zero tilt) and labelled below.
          const marketScore = snap.composite?.marketScore;
          const compositeAvailable = marketScore != null && Number.isFinite(marketScore);
          const composite = compositeAvailable ? (marketScore as number) : 50;
          // Scale-aware level mapping:
          //  snap.gamma.* are SPY-scale (Schwab SPY chain).
          //  JPM collar strikes are SPX-scale.
          //  q.spot is whichever the caller asked for.
          // SPY <-> SPX uses the real Schwab $SPX / SPY ratio (was a fixed x10).
          // Missing ratio, VIX or flip leave the trajectory unavailable rather
          // than defaulted (VIX 16 before); a missing composite skips the tilt.
          const isSPX = symbol === "^GSPC";
          // Both prices from one quotes call, paired at the same instant: the snapshot's SPY price can be an
          // extended-hours print while the index stands at its close.
          const ratio = await liveSpxOverSpy();
          // A missing market-data composite skips the drift tilt (labelled
          // below); ratio, VIX and flip are required inputs.
          const missing = [
            ratio == null ? "SPX/SPY ratio" : null,
            vixData.vix == null ? "VIX" : null,
            snap.gamma.zeroGamma == null ? levelCalcWord("net-zero") : null,
          ].filter(Boolean);
          if (missing.length) throw new Error(`inputs unavailable: ${missing.join(", ")}`);
          const gammaScale = isSPX ? (ratio as number) : 1;       // SPY -> SPX
          const jpmScale   = isSPX ? 1 : 1 / (ratio as number);   // SPX strikes -> SPY

          let jpmStrikes: { shortPut: number; longPut: number; shortCall: number } | null = null;
          try {
            const { buildJPMCollarSnapshot } = await import("./jpmCollar");
            const jpm = await buildJPMCollarSnapshot();
            // Expired strikes are history, not live structure.
            if (!jpm.current.expired) jpmStrikes = {
              shortPut: jpm.current.shortPut * jpmScale,
              longPut: jpm.current.longPut * jpmScale,
              shortCall: jpm.current.shortCall * jpmScale,
            };
          } catch { /* JPM optional */ }

          // v2 precision inputs:
          //   - skew: Cboe SKEW index (100-150, Schwab $SKEW quote) from snap, drives skew-adjusted drift
          //   - realizedVol20d: 20D realized vol from daily horizon audit, drives VRP scaling
          const skewVal = snap.vol?.skew?.value ?? null;
          const dailyAudit = (enriched.horizons?.daily as any)?.audit;
          const realizedVol20d: number | null = dailyAudit?.realizedSigma20d ?? null;

          // Cone width (round 4): Schwab $SPX ATM implied-vol term structure,
          // expiries to ~5 weeks past the 13-week horizon (ATM strikes only).
          // No chain -> the builder falls back to labelled 20d realized vol.
          let spxIvTerm: import("./tickerConeMath").AtmIvPoint[] = [];
          try {
            const { atmIvTermFromChain } = await import("./tickerConeMath");
            const coneNow = Date.now();
            const spxChain = await schwabGetOptionChain("$SPX", 13 * 7 + 35, { coverage: "atm" });
            const spxLast = "error" in spxChain ? null : spxChain.underlying?.last ?? null;
            if (!("error" in spxChain) && spxLast != null && spxLast > 0) {
              spxIvTerm = atmIvTermFromChain(spxChain, spxLast, (k, c) => contractYears(k, c, coneNow));
            }
          } catch { /* realized-vol fallback below, labelled */ }

          const { buildQuarterlyTrajectory } = await import("./quarterlyTrajectory");
          const traj = buildQuarterlyTrajectory({
            ivTerm: spxIvTerm,
            spot: q.spot,
            vix: vixData.vix as number,
            vix9d: vixData.vix9d,
            vix3m: vixData.vix3m,
            callWall: snap.gamma.callWall * gammaScale,
            putWall: snap.gamma.putWall * gammaScale,
            gammaFlip: zeroGamma * gammaScale,
            maxPain: snap.gamma.maxPain == null ? null : snap.gamma.maxPain * gammaScale,
            totalGex: snap.gamma.totalGex,
            composite: composite as number,
            jpmStrikes,
            skew: skewVal,
            realizedVol20d,
          });
          if (!compositeAvailable) {
            (traj as any).compositeTiltNote = "unavailable: no market-data composite (implied-vol / positioning); composite drift tilt skipped";
            if ((traj as any).inputs) (traj as any).inputs.composite = null;
          }
          // When the SPY chain behind the four levels was read: the chip under the chart says this, not the build's time.
          (traj as any).levelsReadAtMs = snap.gammaAsOf != null ? snap.gammaAsOf * 1000 : null;
          q.weeklyTrajectory = traj;
        }
      } catch (err: any) {
        // Trajectory is purely additive; failure must not break /api/models.
        // Say why it is missing instead of leaving it silently absent.
        const qh = enriched.horizons?.quarterly as any;
        if (qh) qh.weeklyTrajectoryUnavailable = `13-week trajectory unavailable: ${err?.message ?? err}`;
        console.warn("[models] quarterly trajectory build failed:", err?.message ?? err);
      }

      res.json(enriched);
    } catch (e: any) {
      // On failure — serve last persisted session snapshot for today, tagged.
      try {
        const symbol = (String(req.query.symbol ?? "^GSPC").toUpperCase() === "SPY" ? "SPY" : "^GSPC") as "SPY" | "^GSPC";
        // Same default as the live path above (experimental unless ?experimental=0),
        // so the fallback reads the disk key the build actually wrote.
        const experimental = String(req.query.experimental ?? "1") !== "0";
        const entry = await readCacheEntry<ModelsResponse>(`models-${symbol}${experimental ? "-exp" : ""}-${rthSessionKey()}`);
        if (entry) {
          // A copy stored before 2026-12-07 has paths that end on levels. Redraw them on the current rule from
          // the targets and odds the copy already holds, so its lines and its odds are about the same prices.
          for (const k of Object.keys(entry.data.horizons ?? {}) as Horizon[]) {
            const h = entry.data.horizons[k];
            if (h) entry.data.horizons[k] = upgradeLegacyPaths(h as any) as any;
            // And with nothing on it that was not read (shared/modelStandIns.ts).
            if (h) entry.data.horizons[k] = dropStandIns(entry.data.horizons[k] as any) as any;
          }
          // "last-close" only for a copy built at or after its session close,
          // served outside the session; otherwise only within the chain max
          // age, flagged stale with its real chain time; else 503.
          const chainAsOfMs = oldestChainAsOf(entry.data.horizons as any);
          const d = modelsFallbackDecision({
            savedAtMs: entry.at,
            sessionCloseMs: sessionCloseMs(etDate(entry.at)),
            chainAsOfMs,
          });
          if (d.serve) {
            const out: ModelsResponse = {
              ...entry.data,
              session: d.label === "last-close" ? "last-close" : entry.data.session,
              stale: d.label === "stale",
              chainAsOfMs: chainAsOfMs ?? entry.at,
              warnings: [...(entry.data.warnings ?? []), d.label === "last-close"
                ? `Live build failed: ${e?.message ?? e} — serving the copy built after the last close.`
                : `Live build failed: ${e?.message ?? e} — serving a stored build (${d.reason}).`],
            };
            return res.json(out);
          }
          return res.status(503).json({ dataState: "unavailable", message: `${e?.message ?? "Failed to build models"}; ${d.reason}` });
        }
      } catch {}
      res.status(503).json({ dataState: "unavailable", message: e?.message ?? "Failed to build models" });
    }
  }));

  // PHYSICS ENGINE (server/physicsEngine.ts; docs/PHYSICS_ENGINE_SPEC.md): fat-tail ranges, touch odds for the
  // Models tab's levels, the swing-size alarm and the history test, SPX only, in testing beside the option-priced
  // ranges. Served from the stored bars and the saved history test; nothing heavy runs on the request.
  app.get("/api/models/engine", async (req, res) => {
    const sym = String(req.query.symbol ?? "SPX").toUpperCase().replace(/^\^GSPC$|^\$SPX$/, "SPX");
    if (sym !== "SPX") return res.status(400).json({ error: "spx_only", reason: "The physics engine covers SPX only in this first version." });
    try {
      const { getEngineView } = await import("./physicsEngine");
      res.json(await getEngineView());
    } catch (e: any) {
      res.status(503).json({ state: "unavailable", dataState: "unavailable", reason: e?.message ?? String(e) });
    }
  });

  // ───── MM-matrix prediction logger ─────
  // POST /api/mm-snapshot — capture current cell probabilities for each horizon.
  // Reuses the /api/models cache if fresh to avoid rebuilding. Its rows are graded, so only the server's own schedule
  // (server/mmScheduler.ts, in-process) adds them: a call by hand would add one more at a time of the caller's choosing.
  app.post("/api/mm-snapshot", internalRoute("/api/mm-snapshot", async (req, res) => {
    if (!isInProcessCall(req)) return res.status(409).json({ ok: false, snapshots: [], message: "Nothing was saved: these rows are graded and are taken by the server's own schedule only." });
    try {
      const symbol = (String(req.body?.symbol ?? "^GSPC").toUpperCase() === "SPY" ? "SPY" : "^GSPC") as "SPY" | "^GSPC";
      const requested: string[] = Array.isArray(req.body?.horizons) ? req.body.horizons : ["daily", "weekly"];

      // Reuse the shared cache + in-flight dedup helper
      const models = await buildModelsForKey(symbol, true);

      const snaps: any[] = [];
      for (const h of requested) {
        const horizon = (models.horizons as any)[h];
        if (!horizon) continue;
        const row = await snapshotHorizon(horizon, h);
        if (row) snaps.push(row);
      }
      res.json({ ok: true, snapshots: snaps });
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "snapshot failed" });
    }
  }));

  // POST /api/mm-grade — fill forward outcomes for any ungraded snapshots whose
  // session has closed. Pulls daily ^GSPC closes from Yahoo via fetchOHLC.
  app.post("/api/mm-grade", internalRoute("/api/mm-grade", async (_req, res) => {
    try {
      const daily = await fetchOHLC("^GSPC", "1Y", "1d");
      const closeByDate = new Map<string, number>();
      for (const bar of daily.candles ?? []) {
        const d = new Date(bar.t * 1000);
        const nyDate = new Intl.DateTimeFormat("en-CA", {
          timeZone: "America/New_York",
          year: "numeric", month: "2-digit", day: "2-digit",
        }).format(d);
        closeByDate.set(nyDate, bar.c);
      }
      const result = await gradeOutcomes(async (sessionDate) => closeByDate.get(sessionDate) ?? null);
      res.json({ ok: true, ...result, coveredDates: closeByDate.size });
    } catch (e: any) {
      res.status(500).json({ message: e?.message ?? "grade failed" });
    }
  }));

  // GET /api/mm-stats — empirical (regime, zone) stats vs priors
  app.get("/api/mm-stats", internalRoute("/api/mm-stats", async (_req, res) => {
    try {
      const stats = await empiricalStats();
      res.json(stats);
    } catch (e: any) {
      res.status(500).json({ message: e?.message ?? "stats failed" });
    }
  }));

  // GET /api/master-alpha-stats — backtest aggregates of masterAlpha signals vs realized moves
  app.get("/api/master-alpha-stats", async (_req, res) => {
    try {
      const stats = await masterAlphaStats();
      res.json(stats);
    } catch (e: any) {
      res.status(500).json({ message: e?.message ?? "master-alpha stats failed" });
    }
  });

  // Master Alpha — unified formula r̂ = TW · regimeMult · Σ wᵢ·rᵢ
  // Integrates charm (BLW β·z·sd), vanna amplifier, GEX regime, GTBR, overnight drift.
  // Calibrated per horizon (daily/weekly/monthly/quarterly) against user's pivot bundle.
  app.post("/api/master-alpha", masterAlphaRoute);
  app.get("/api/master-alpha", masterAlphaRoute);

  // Dealer exposure profiles — DEX / GEX / VEX / Charm across ±10% spot band.
  // Per-symbol cache with 5-minute TTL (exposures are structural, not tick-level),
  // never past the chain max age. On a Schwab failure the last build is served
  // only within that max age (schwabDataPolicy), flagged stale with its chain
  // asOf; past it, 503.
  const exposuresCache = new Map<string, { at: number; data: ExposuresResponse }>();
  const EXPOSURES_CACHE_MS = 5 * 60_000;
  app.get("/api/exposures", internalRoute("/api/exposures", async (req, res) => {
    const symbol = String(req.query.symbol ?? "SPY").toUpperCase();
    const cached = exposuresCache.get(symbol);
    if (cached && Date.now() - cached.at < EXPOSURES_CACHE_MS
        && Date.now() - cached.data.meta.chainAsOfMs <= maxServeAgeMs("chains")) {
      return res.json(cached.data);
    }
    try {
      const data = await buildExposuresSnapshot(symbol);
      exposuresCache.set(symbol, { at: Date.now(), data });
      res.json(data);
    } catch (e: any) {
      // Stale fallback: the last build, only while its chain is within max age.
      if (cached) {
        const chainAgeMs = Date.now() - cached.data.meta.chainAsOfMs;
        if (chainAgeMs <= maxServeAgeMs("chains")) {
          const stale = {
            ...cached.data,
            meta: {
              ...cached.data.meta,
              chainAgeMs,
              chainStale: true,
              warnings: [...cached.data.meta.warnings, `Schwab unavailable (${e?.message ?? "error"}); showing the chain from ${Math.round(chainAgeMs / 1000)} s ago.`],
            },
          };
          return res.json(stale);
        }
      }
      res.status(503).json({ dataState: "unavailable", reason: e?.message ?? `Failed to build exposures for ${symbol}`, message: e?.message ?? `Failed to build exposures for ${symbol}` });
    }
  }));

  // Unusual options flow — Schwab option chain only (schwabFlow.buildSchwabFlow).
  // When Schwab cannot answer: 200 with dataState "unavailable", an empty
  // list, null summary figures and a note (never a $0 / "no flow" read). A
  // cached result is re-served only within the chain max age, flagged stale.
  const unusualFlowCache = new Map<string, { at: number; data: UnusualFlowResponse & { note?: string } }>();
  const UNUSUAL_FLOW_CACHE_MS = 60_000;

  // Normalize SchwabFlowResponse into the UnusualFlowResponse shape the UI expects.
  function schwabToUnusual(
    schwab: any,
    symbol: string,
  ): UnusualFlowResponse {
    const contracts = (schwab.contracts ?? []).map((c: any) => ({
      occ: c.occ,
      type: c.type,
      strike: c.strike,
      expiration: c.expiration,
      dte: c.dte,
      volume: c.volume,
      openInterest: c.openInterest,
      volOiRatio: c.volOiRatio === 999 ? 0 : c.volOiRatio,
      isNewStrike: c.isNewStrike,
      bid: c.bid,
      ask: c.ask,
      last: c.last,
      mid: c.mid,
      notional: c.notional,
      iv: c.iv,
      tag: c.tag,
      sideKnown: c.sideKnown !== false,
      sentiment: c.sentiment,
      // The last trade's time (Schwab tradeTimeInLong) and the chain's delta at this read: the Options flow TIME column.
      tradeTimeMs: c.tradeTimeMs ?? null,
    }));
    const callNotional = contracts.filter((c: any) => c.type === "C").reduce((a: number, b: any) => a + b.notional, 0);
    const putNotional = contracts.filter((c: any) => c.type === "P").reduce((a: number, b: any) => a + b.notional, 0);
    const aboveAskNotional = contracts.filter((c: any) => c.tag === "ABOVE_ASK" || c.tag === "AT_ASK").reduce((a: number, b: any) => a + b.notional, 0);
    const belowBidNotional = contracts.filter((c: any) => c.tag === "BELOW_BID" || c.tag === "AT_BID").reduce((a: number, b: any) => a + b.notional, 0);
    // Sentiment-weighted notional: bullish minus bearish, all sources combined.
    let bullishNotional = 0, bearishNotional = 0;
    for (const c of contracts) {
      if (c.sentiment === "BULLISH") bullishNotional += c.notional;
      else if (c.sentiment === "BEARISH") bearishNotional += c.notional;
    }
    const tagCounts: Record<string, number> = {};
    for (const c of contracts) tagCounts[c.tag] = (tagCounts[c.tag] ?? 0) + 1;
    const topTag = (Object.entries(tagCounts).sort((a, b) => b[1] - a[1])[0]?.[0] as any) ?? null;
    return {
      provider: "schwab",
      symbol,
      spot: schwab.spot ?? null,
      contracts,
      summary: {
        flaggedCount: contracts.length,
        callNotional,
        putNotional,
        callPutNotionalRatio: putNotional > 0 ? callNotional / putNotional : null,
        aboveAskNotional,
        belowBidNotional,
        netSentimentNotional: bullishNotional - bearishNotional,
        topTag,
      },
      // Epoch seconds of the Schwab chain time (schwabFlow returns ms).
      asOf: schwab.asOf ? Math.floor(schwab.asOf / 1000) : Math.floor(Date.now() / 1000),
      dataState: schwab.stale ? "stale" : "ok",
      ...(schwab.stale ? { note: "Schwab chain re-served after a failed refresh (within its max age)." } : {}),
      ...(schwab.skippedMissingFields ? { skippedMissingFields: schwab.skippedMissingFields } : {}),
      ...(schwab.skippedOiNotPosted ? { skippedOiNotPosted: schwab.skippedOiNotPosted } : {}),
      ...(schwab.gates ? { gates: schwab.gates } : {}),
      ...(Array.isArray(schwab.expiries) ? { expiries: schwab.expiries } : {}),
    };
  }

  app.get("/api/flow/unusual", async (req, res) => {
    const symbolRaw = String(req.query.symbol ?? "SPY").toUpperCase();
    // Schwab class-share format: BRK-B / BRK.B -> BRK/B.
    const symbol = symbolRaw.replace(/[-.]/g, "/");
    const cacheKey = symbol;
    const cached = unusualFlowCache.get(cacheKey);
    if (cached && Date.now() - cached.at < UNUSUAL_FLOW_CACHE_MS) {
      return res.json(cached.data);
    }
    const unavailable = (note: string, dataState: "unavailable" | "delayed" = "unavailable") => ({
      provider: "schwab" as const,
      symbol,
      spot: null,
      contracts: [],
      // Not observed: null, not 0.
      summary: {
        flaggedCount: null, callNotional: null, putNotional: null,
        callPutNotionalRatio: null, aboveAskNotional: null, belowBidNotional: null,
        netSentimentNotional: null, topTag: null,
      },
      asOf: Math.floor(Date.now() / 1000),
      dataState,
      note,
    });
    const staleCached = () => {
      if (!cached) return null;
      const ageMs = Date.now() - cached.data.asOf * 1000;
      if (ageMs > maxServeAgeMs("chains")) return null;
      return { ...cached.data, note: `Schwab unavailable; showing the scan from ${Math.round(ageMs / 1000)} s ago.` };
    };
    try {
      const { heldSchwabFlow } = await import("./schwabFlow");
      const schwabSym = CASH_INDEX_TO_SCHWAB[symbol] ?? symbol;
      const sf = await heldSchwabFlow(schwabSym, UNUSUAL_FLOW_CACHE_MS);
      if ("error" in sf) {
        const st = staleCached();
        if (st) return res.json(st);
        if (sf.error === "schwab_delayed") {
          return res.json(unavailable(`Schwab returned a DELAYED chain for ${symbol}: not current, not scanned.`, "delayed"));
        }
        return res.json(unavailable(`Schwab chain unavailable for ${symbol}: ${sf.error}`));
      }
      const data = schwabToUnusual(sf, symbol);
      unusualFlowCache.set(cacheKey, { at: Date.now(), data });
      return res.json(data);
    } catch (e: any) {
      const st = staleCached();
      if (st) return res.json(st);
      return res.json(unavailable(`Schwab chain request failed for ${symbol}: ${e?.message ?? e}`));
    }
  });

  // News snapshot — RSS headlines + econ calendar merged.
  let newsCache: { at: number; data: NewsResponse } | null = null;
  const NEWS_CACHE_MS = 25_000;
  app.get("/api/news", internalRoute("/api/news", async (_req, res) => {
    try {
      if (newsCache && Date.now() - newsCache.at < NEWS_CACHE_MS) {
        return res.json(newsCache.data);
      }
      const data = await buildNewsSnapshot();
      newsCache = { at: Date.now(), data };
      res.json(data);
    } catch (e: any) {
      if (newsCache) return res.json(newsCache.data);
      res.status(503).json({ dataState: "unavailable", reason: e?.message ?? "Failed to build news snapshot", message: e?.message ?? "Failed to build news snapshot" });
    }
  }));

  // Alpha news indicator — ticker-scoped, tier-1/2/sentiment-shift filter, AI verdict.
  // GET /api/alpha-news?ticker=NVDA — returns ranked alpha events for the ticker.
  // POST /api/alpha-news/verdict { eventId, ticker, context? } — returns AI positioning verdict.
  // Events cached 2 min per ticker to avoid hammering RSS feeds.
  const alphaEventsCache = new Map<string, { at: number; data: any }>();
  const ALPHA_EVENTS_TTL_MS = 20_000;
  app.get("/api/alpha-news", async (req, res) => {
    try {
      const ticker = typeof req.query.ticker === "string" && req.query.ticker.trim()
        ? req.query.ticker.trim().toUpperCase()
        : "SPY";
      const cached = alphaEventsCache.get(ticker);
      if (cached && Date.now() - cached.at < ALPHA_EVENTS_TTL_MS) {
        return res.json(cached.data);
      }
      const data = await getAlphaEventsForTicker(ticker);
      alphaEventsCache.set(ticker, { at: Date.now(), data });
      res.json(data);
    } catch (e: any) {
      res.status(503).json({ dataState: "unavailable", reason: e?.message ?? "Failed to fetch alpha news", message: e?.message ?? "Failed to fetch alpha news" });
    }
  });

  app.post("/api/alpha-news/verdict", async (req, res) => {
    try {
      const body = req.body ?? {};
      const eventId = String(body.eventId ?? "");
      const ticker = String(body.ticker ?? "").toUpperCase();
      if (!eventId || !ticker) {
        return res.status(400).json({ message: "eventId and ticker are required" });
      }
      // Re-fetch the event list to pin the event object (cache prevents re-cost)
      const list = await getAlphaEventsForTicker(ticker);
      const event = list.events.find((e: any) => e.id === eventId);
      if (!event) {
        return res.status(404).json({ message: "Event not found for this ticker. The news flow may have rolled over \u2014 reload the chart." });
      }
      const context = body.context && typeof body.context === "object" ? body.context : undefined;
      const verdict = await getAlphaVerdict(event, context, !!body.force);
      res.json({ event, verdict });
    } catch (e: any) {
      res.status(503).json({ dataState: "unavailable", reason: e?.message ?? "Failed to generate alpha verdict", message: e?.message ?? "Failed to generate alpha verdict" });
    }
  });

  // Per-week macro + earnings event grid for the Models chart's top event band.
  // Cached 5 min — events don't move often.
  const econWeekCache = new Map<string, { at: number; data: EconWeek }>();
  const ECON_WEEK_CACHE_MS = 5 * 60_000;
  app.get("/api/econ-week", internalRoute("/api/econ-week", async (req, res) => {
    try {
      const monParam = typeof req.query.from === "string" ? req.query.from : undefined;
      const cacheKey = monParam ?? "auto";
      const cached = econWeekCache.get(cacheKey);
      if (cached && Date.now() - cached.at < ECON_WEEK_CACHE_MS) {
        return res.json(cached.data);
      }
      const data = await buildEconWeek(monParam);
      econWeekCache.set(cacheKey, { at: Date.now(), data });
      res.json(data);
    } catch (e: any) {
      res.status(503).json({ dataState: "unavailable", reason: e?.message ?? "Failed to build econ week", message: e?.message ?? "Failed to build econ week" });
    }
  }));

  // Lee-Ready order-flow imbalance — 1-min session-cumulative SPX trend.
  // Returns last 60 bars for histogram rendering on Chart + Trade Desk.
  app.get("/api/ofi", async (_req, res) => {
    try {
      const trend = await computeOfiTrend();
      // Last 60 bars plus dataState, reason and per-bar volumeMissing
      // (ofiPayload.ts): failed or partial tape is never drawn as zero flow.
      const { ofiApiPayload } = await import("./ofiPayload");
      res.json(ofiApiPayload(trend, Date.now()));
    } catch (e: any) {
      res.status(503).json({ dataState: "unavailable", reason: e?.message ?? "Failed to compute OFI", message: e?.message ?? "Failed to compute OFI" });
    }
  });

  // Mag 7 indicator — equal-weight basket vs SPY with breadth + 4W return.
  let mag7Cache: { at: number; data: Mag7Response } | null = null;
  const MAG7_CACHE_MS = 15_000;
  app.get("/api/mag7", async (_req, res) => {
    try {
      if (mag7Cache && Date.now() - mag7Cache.at < MAG7_CACHE_MS) {
        return res.json(mag7Cache.data);
      }
      const data = await buildMag7Snapshot();
      mag7Cache = { at: Date.now(), data };
      res.json(data);
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to build Mag7 snapshot" });
    }
  });

  // Gamma levels extractor — SPY/SPX uses the live snapshot, all other optionable
  // tickers fall through to the per-ticker Schwab chain builder via tickerAlpha.
  app.get("/api/gamma-levels", internalRoute("/api/gamma-levels", async (req: ExRequest, res: ExResponse) => {
    try {
      const symbol = String(req.query.symbol || "SPY").trim().toUpperCase();
      // shared/chartLevels.ts: the S&P 500 index is not answered with SPY-scale
      // levels (they would be drawn at about a tenth of the index price).
      const source = levelsSourceFor(symbol);
      if (source === "index_not_wired") {
        return res.json({ symbol, supported: false, spot: null, levels: null, reason: INDEX_NOT_WIRED_REASON, asOf: null });
      }
      if (source === "spy_snapshot") {
        const snap = await getOrBuild(false);
        const g = snap.gamma;
        return res.json({
          symbol: "SPY",
          supported: true,
          spot: snap.spy.price ?? g.spot,
          levels: {
            callWall: g.callWall,
            callWallGex: g.callWallGex,
            putWall: g.putWall,
            putWallGex: g.putWallGex,
            zeroGamma: g.zeroGamma,
            flip: g.zeroGamma,
            maxPain: g.maxPain,
            maxPainScope: "nearest", maxPainExpiry: g.maxPainExpiry ?? null,
            totalGex: g.totalGex,
            // The snapshot's own regime (neutral inside +-$50M net GEX), the same value the Signals tile shows.
            regime: g.regime,
            profile: g.profile,
          },
          // The chain's data time, like the per-ticker branch below; the snapshot's capture time is not the chain's.
          asOf: snap.gammaAsOf ?? null,
          chainStale: !!(snap.gammaStale || snap.stale),
        });
      }
      // Per-ticker path — builds gamma from Schwab callExpDateMap/putExpDateMap
      const pos = await gatherPositioningForTicker(symbol);
      const supported = !!(pos.spot && (pos.callWall || pos.putWall || typeof pos.totalGex === "number"));
      res.json({
        symbol,
        supported,
        spot: pos.spot ?? null,
        levels: supported
          ? {
              callWall: pos.callWall ?? null,
              callWallGex: pos.callWallGex ?? null,
              putWall: pos.putWall ?? null,
              putWallGex: pos.putWallGex ?? null,
              zeroGamma: pos.gammaFlip ?? null,
              flip: pos.gammaFlip ?? null,
              maxPain: pos.maxPain ?? null,
              maxPainScope: "pooled",
              totalGex: pos.totalGex ?? null,
              regime: pos.regime ?? "unknown",
              profile: pos.profile ?? [],
            }
          : null,
        warnings: pos.warnings ?? [],
        // Epoch seconds, like the SPY branch above: the chain's own data time, never the response time
        // (the positioning snapshot is cached up to 5 min). No chain read: null, and the banner shows no time.
        asOf: pos.chainAsOfMs != null ? Math.floor(pos.chainAsOfMs / 1000) : null,
        chainStale: pos.chainStale === true,
      });
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to fetch gamma levels" });
    }
  }));

  // THE LEVEL BOOK (server/levelBook.ts, shared/levelBook.ts; owner review 2026-12-20, R-X1): every named level once,
  // with its plain name, its basis, its set and the time the set was taken. It computes nothing: each set is the reply
  // a tab already reads. A set that cannot be read is "not read" with the reason, so the route answers 200.
  app.get("/api/level-book", async (req, res) => {
    try {
      const { buildLevelBook, levelBookSymbol } = await import("./levelBook");
      const symbol = levelBookSymbol(req.query.symbol ?? "$SPX");
      if (!symbol) return res.status(400).json({ message: "symbol must be 1 to 10 characters: letters, digits, dot or dash" });
      res.setHeader("Cache-Control", "no-store");
      res.json(await buildLevelBook(symbol, Date.now(), {
        vix: async () => {
          const snap = await getOrBuild(false);
          return { data: { vix: snap.vol?.vix?.value ?? null, vvix: snap.vol?.vvix?.value ?? null, stale: snap.vol?.vix?.stale === true || snap.vol?.vvix?.stale === true, readAtMs: snap.capturedAt ?? null }, reason: null };
        },
      }));
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to build the level book" });
    }
  });

  // Single-name Outlook — fuses news + social + positioning + pivots into a verdict card.
  // Surfaces in the Chart tab's bottom card on ticker selection.
  app.get("/api/ticker-outlook", async (req, res) => {
    try {
      const symbol = String(req.query.symbol || "").trim().toUpperCase();
      if (!symbol) {
        return res.status(400).json({ message: "symbol required" });
      }
      const force = String(req.query.force || "") === "1";
      const data = await buildTickerOutlook(symbol, { forceVerdict: force });
      res.json(data);
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to build ticker outlook" });
    }
  });

  // Where the options market prices a ticker to finish at this week's last expiry, and that pricing's record.
  app.get("/api/ticker-range", async (req, res) => {
    try {
      const symbol = String(req.query.symbol || "").trim().toUpperCase();
      if (!symbol) return res.status(400).json({ message: "symbol required" });
      res.json(await buildTickerRange(symbol));
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to read the ticker's priced range" });
    }
  });

  // The nested-horizon Models chart (server/modelFractal.ts): daily and intraday bars, every expiry's priced
  // move, each view's implied CDF grid and the unusual-volume areas. Each part says when it could not be read.
  app.get("/api/models/fractal", async (req, res) => {
    try {
      const symbol = String(req.query.symbol ?? "^GSPC").toUpperCase() === "SPY" ? "SPY" : "^GSPC";
      const { buildModelFractal } = await import("./modelFractal");
      res.json(await buildModelFractal(symbol));
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to read the chart's data" });
    }
  });
  // The 0DTE opening re-read (server/openingRead.ts): SPX's 0DTE map read at 9:35 to 10:00 AM ET every 5 minutes,
  // locked at 10:00, with supply-and-demand flags and the VIX and 10-year as context. The card's state and reads.
  // ?demoState=<state> (demo edition only): a fixed example of that state on sample data, for CI's layout check.
  app.get("/api/models/opening-read", async (req, res) => {
    try {
      const { getOpeningView, getOpeningFixture } = await import("./openingRead");
      res.setHeader("Cache-Control", "no-store");
      if (req.query.demoState != null) {
        const fx = await getOpeningFixture(String(req.query.demoState));
        if (!fx) return res.status(404).json({ message: "demoState is a demo-edition example only, for a known state" });
        return res.json(fx);
      }
      res.json(await getOpeningView());
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to read the opening re-read" });
    }
  });
  // The Game plan card (server/gamePlan.ts, shared/gamePlan.ts): one per Models view, laid out like an outside weekly
  // plan from what the tab already computes. ?demoState=<state> (demo edition only): a fixed example of that state.
  app.get("/api/models/game-plan", async (req, res) => {
    try {
      const { PLAN_VIEWS } = await import("../shared/gamePlanRules");
      const view = String(req.query.view ?? "weekly");
      if (!(PLAN_VIEWS as readonly string[]).includes(view)) return res.status(400).json({ message: "view must be daily, weekly, monthly or quarterly" });
      const { getGamePlan, getGamePlanFixture } = await import("./gamePlan");
      res.setHeader("Cache-Control", "no-store");
      if (req.query.demoState != null) {
        const fx = await getGamePlanFixture(view as any, String(req.query.demoState));
        if (!fx) return res.status(404).json({ message: "demoState is a demo-edition example only, for a known state" });
        return res.json({ ...fx, actions: null, fixture: String(req.query.demoState) });
      }
      const plan = await getGamePlan(view as any);
      // The rule labels on levels (server/levelActions.ts): personal edition only; null in the investor and demo editions.
      const { levelActionsFor } = await import("./levelActions");
      res.json({ ...plan, actions: await levelActionsFor(view, plan) });
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to build the game plan" });
    }
  });
  // The week board (server/weekBoard.ts, shared/weekBoard.ts): the cards beside and under the model on the Week view
  // and the share image's content, assembled from what the desk already computes. Each part says when it was not read.
  app.get("/api/models/week-board", async (_req, res) => {
    try {
      const { getWeekBoard } = await import("./weekBoard");
      res.setHeader("Cache-Control", "no-store");
      res.json(await getWeekBoard());
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to build the week board" });
    }
  });
  // The horizon boards (server/horizonBoard.ts, shared/horizonBoard.ts): the cards beside and under the model on the 0DTE,
  // Month and 3 Months views and each share image's content, assembled from what the desk already computes.
  app.get("/api/models/horizon-board", async (req, res) => {
    try {
      const view = String(req.query.view ?? "");
      if (!["daily", "monthly", "quarterly"].includes(view)) return res.status(400).json({ message: "view must be daily, monthly or quarterly (the Week view has /api/models/week-board)" });
      const { getHorizonBoard } = await import("./horizonBoard");
      res.setHeader("Cache-Control", "no-store");
      res.json(await getHorizonBoard(view as "daily" | "monthly" | "quarterly"));
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: "Failed to build the board" });
    }
  });
  // The plan scorecard (server/gamePlan.ts, shared/planScorecard.ts): ours beside every pasted plan, graded by the
  // same rules once each window has closed. ?demoState=sample (demo edition only): the sample scorecard.
  app.get("/api/models/plan-scorecard", async (req, res) => {
    try {
      const { PLAN_VIEWS } = await import("../shared/gamePlanRules");
      const view = String(req.query.view ?? "weekly");
      if (!(PLAN_VIEWS as readonly string[]).includes(view)) return res.status(400).json({ message: "view must be daily, weekly, monthly or quarterly" });
      const { getPlanScorecard, getScorecardFixture } = await import("./gamePlan");
      res.setHeader("Cache-Control", "no-store");
      if (req.query.demoState != null) {
        const fx = String(req.query.demoState) === "sample" ? await getScorecardFixture(view as any) : null;
        if (!fx) return res.status(404).json({ message: "demoState=sample is a demo-edition example only" });
        return res.json(fx);
      }
      res.json(await getPlanScorecard(view as any));
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to read the plan scorecard" });
    }
  });
  // Outside plans he pastes (shared/planParser.ts). The text is untrusted data: parsed as plain text, kept as given,
  // never rendered as HTML, never sent anywhere, never copied for AI. Preview parses only (nothing saved).
  app.post("/api/models/outside-plans/preview", async (req, res) => {
    try {
      const { previewOutside } = await import("./gamePlan");
      res.json(await previewOutside(req.body ?? {}));
    } catch (e: any) {
      res.status(500).json({ message: e?.message ?? "Failed to read the plan" });
    }
  });
  app.post("/api/models/outside-plans", async (req, res) => {
    try {
      const { saveOutside } = await import("./gamePlan");
      const r = await saveOutside(req.body ?? {});
      res.status(r.ok ? 200 : 400).json(r);
    } catch (e: any) {
      res.status(500).json({ message: e?.message ?? "Failed to save the plan" });
    }
  });
  app.get("/api/models/outside-plans/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: "bad id" });
      res.setHeader("Cache-Control", "no-store");
      const { getOutside } = await import("./gamePlan");
      const { editionFromEnv } = await import("../shared/edition");
      const got = await getOutside(id);
      if (got) return res.json(got);
      // The demo edition's sample scorecard lists made-up pasted plans: their text is the owner's example.
      if (editionFromEnv() === "demo" && id >= 900 && id <= 904) {
        const { SPECTR_EXAMPLE } = await import("../shared/gamePlanFixture");
        return res.json({ id, source: "SPECTR", view: "weekly", text: SPECTR_EXAMPLE, sample: true });
      }
      res.status(404).json({ message: "no such pasted plan" });
    } catch (e: any) {
      res.status(500).json({ message: e?.message ?? "Failed to read the plan" });
    }
  });
  app.put("/api/models/outside-plans/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: "bad id" });
      const { saveOutside } = await import("./gamePlan");
      const r = await saveOutside(req.body ?? {}, Date.now(), id);
      res.status(r.ok ? 200 : r.reason === "no such pasted plan" ? 404 : 400).json(r);
    } catch (e: any) {
      res.status(500).json({ message: e?.message ?? "Failed to save the plan" });
    }
  });
  app.delete("/api/models/outside-plans/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: "bad id" });
      const { deleteOutside } = await import("./gamePlan");
      const ok = await deleteOutside(id);
      res.status(ok ? 200 : 404).json({ ok });
    } catch (e: any) {
      res.status(500).json({ message: e?.message ?? "Failed to delete the plan" });
    }
  });
  // The day-of-week timing test (server/dowTiming.ts, shared/dowTiming.ts): every group's numbers, with n and p.
  app.get("/api/models/dow-timing", async (_req, res) => {
    try {
      const { getTimingResult } = await import("./dowTiming");
      const { timingLine } = await import("../shared/dowTiming");
      const r = await getTimingResult();
      res.json({ ...r, line: timingLine(r.result, r.reason) });
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to run the timing test" });
    }
  });
  // The Models chart's outermost zoom: daily closes as far back as Schwab's 20-year window reaches.
  app.get("/api/models/history", async (req, res) => {
    try {
      const symbol = String(req.query.symbol ?? "^GSPC").toUpperCase() === "SPY" ? "SPY" : "^GSPC";
      const { buildModelHistory } = await import("./modelFractal");
      res.json(await buildModelHistory(symbol));
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to read the daily history" });
    }
  });

  // Unusual-volume price areas for a ticker (shared/volumeAreas.ts): where volume far above its usual traded.
  app.get("/api/volume-areas", async (req, res) => {
    try {
      const symbol = String(req.query.symbol || "").trim().toUpperCase();
      if (!symbol) return res.status(400).json({ message: "symbol required" });
      const { buildVolumeAreas } = await import("./volumeAreas");
      res.json(await buildVolumeAreas(symbol));
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to work out the unusual-volume areas" });
    }
  });

  // The direction call for a ticker: votes, score, grade, and its saved-and-graded record.
  app.get("/api/ticker-lean", async (req, res) => {
    try {
      const symbol = String(req.query.symbol || "").trim().toUpperCase();
      if (!symbol) return res.status(400).json({ message: "symbol required" });
      res.json(await buildTickerLean(symbol));
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to read the ticker's lean" });
    }
  });

  // How often each lean has been the saved one: up, down, none and not made, by ticker, with n. Reads only.
  app.get("/api/ticker-lean/counts", async (_req, res) => {
    try { const { leanCounts } = await import("./tickerLean"); res.json(leanCounts()); }
    catch (e: any) { res.status(500).json({ message: `lean counts not read: ${String(e?.message ?? e).slice(0, 160)}` }); }
  });

  // A ticker's projection for the Models tab: its own priced bands, the market link, the gamma map's levels.
  app.get("/api/stock-projection", async (req, res) => {
    try {
      const symbol = String(req.query.symbol || "").trim().toUpperCase();
      if (!symbol) return res.status(400).json({ message: "symbol required" });
      const { buildStockProjection } = await import("./stockProjection");
      res.json(await buildStockProjection(symbol));
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to build the projection" });
    }
  });

  // Upper, Base and Lower paths from option prices for SPX, SPY, QQQ, IWM, NDX and VIX (server/pricedPaths.ts).
  app.get("/api/priced-paths", async (_req, res) => {
    try {
      const { buildPricedPaths } = await import("./pricedPaths");
      const paths = await buildPricedPaths();
      res.json(paths);
      // The morning's first current read is kept for the weekly record (server/weeklyRecord.ts); it asks for nothing more.
      void import("./weeklyRecord").then((m) => m.recordPaths(paths)).catch(() => { /* never into the read */ });
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to read the priced paths" });
    }
  });

  // The play card's record: saves the first in-session plan of the day and grades it after the close.
  app.get("/api/ticker-play-record", async (req, res) => {
    try {
      const symbol = String(req.query.symbol || "").trim().toUpperCase();
      if (!symbol) return res.status(400).json({ message: "symbol required" });
      res.json(await buildPlayRecord(symbol));
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to read the play record" });
    }
  });

  // The chart side of the ticker read: prior-session and 20-session levels, and the ticker against SPY.
  app.get("/api/ticker-context", async (req, res) => {
    try {
      const symbol = String(req.query.symbol || "").trim().toUpperCase();
      if (!symbol) return res.status(400).json({ message: "symbol required" });
      res.json(await buildTickerContext(symbol));
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to read the ticker's chart levels" });
    }
  });

  // What followed past moves like today's for a ticker: counts over its daily closes.
  app.get("/api/dip-study", async (req, res) => {
    try {
      const symbol = String(req.query.symbol || "").trim().toUpperCase();
      if (!symbol) return res.status(400).json({ message: "symbol required" });
      res.json(await buildDipStudy(symbol));
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to count the ticker's past moves" });
    }
  });

  // Recompute the rule-based verdict (no language model writes it) (skips verdict cache). Body or query supports symbol.
  app.post("/api/ticker-outlook/synthesis", async (req, res) => {
    try {
      const symbol = String((req.body?.symbol || req.query.symbol || "")).trim().toUpperCase();
      if (!symbol) {
        return res.status(400).json({ message: "symbol required" });
      }
      const data = await buildTickerOutlook(symbol, { forceVerdict: true });
      res.json(data);
    } catch (e: any) {
      res.status(500).json({ message: e?.message ?? "Failed to force synthesis" });
    }
  });

  // Single-name forward projection — realized vol cone, N sessions out.
  // Default 60 sessions. Returns q10/q25/q50/q75/q90 bands for the Outlook chart.
  // HONEST: this is NOT a trained ML model. See honestyNote in the response.
  app.get("/api/ticker-projection", async (req, res) => {
    try {
      const symbol = String(req.query.symbol || "").trim().toUpperCase();
      if (!symbol) return res.status(400).json({ message: "symbol required" });
      const sessions = Math.max(5, Math.min(120, Number(req.query.days ?? 60)));
      const { buildTickerProjection } = await import("./tickerProjection");
      const data = await buildTickerProjection(symbol, sessions);
      res.json(data);
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to build ticker projection" });
    }
  });

  // Single-name catalyst calendar — next earnings (date/timing/EPS est) + closest
  // macro events. Cross-mounts into the Outlook card so users see catalysts up top.
  app.get("/api/ticker-calendar", async (req, res) => {
    try {
      const symbol = String(req.query.symbol || "").trim().toUpperCase();
      if (!symbol) return res.status(400).json({ message: "symbol required" });
      const { buildTickerCalendar } = await import("./tickerCalendar");
      const data = await buildTickerCalendar(symbol);
      res.json(data);
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to build ticker calendar" });
    }
  });

  app.get("/api/regime", internalRoute("/api/regime", async (req, res) => {
    try {
      const w = (req.query.window === "w13" ? "w13" : req.query.window === "w52" ? "w52" : "w4") as WindowKey;
      const hit = regimeCache.get(w);
      if (hit && Date.now() - hit.at < REGIME_CACHE_MS) {
        return res.json(hit.data);
      }
      const data = await buildRegimeSnapshot(w);
      regimeCache.set(w, { at: Date.now(), data });
      res.json(data);
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to build regime snapshot" });
    }
  }));

  // The washout read: sector RSI extremes, SPY against its averages, and what followed earlier ones (shared/washout.ts).
  app.get("/api/regime/washout", async (_req, res) => {
    try {
      res.json(await buildWashoutRead());
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: "internal", message: e?.message ?? "Washout read failed" });
    }
  });

  // Reactive sector web — 11 GICS sectors + leader satellites + correlation edges.
  // Serves both the force-graph and the deep heatmap grid below it. 10-min cache.
  app.get("/api/sector-web", async (_req, res) => {
    try {
      const data = await buildSectorWeb();
      res.json(data);
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to build sector web" });
    }
  });

  // Prime Underperformer Watcher — today's biggest pullback candidates,
  // filtered for mean-reversion bounce setups (not falling knives).
  // Reuses the daily bars already cached by sector-web → essentially free.
  app.get("/api/underperformers", async (req, res) => {
    try {
      const { getCachedDaily } = await import("./sector-web");
      const { buildUnderperformers } = await import("./underperformers");
      const mode = (String(req.query.mode ?? "bounce") as "bounce" | "all");
      const maxRows = Math.max(5, Math.min(50, Number(req.query.limit ?? 25)));
      const daily = await getCachedDaily();
      const data = buildUnderperformers(daily, { mode, maxRows });
      res.json(data);
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to build underperformers" });
    }
  });

  // In-memory cache for pivot bars — prevents Models tab refresh from hitting
  // Schwab pricehistory N times in parallel (one per panel). 5min TTL is more
  // than enough for daily-bar pivots; intraday spot is fetched separately.
  const _pivotBarsCache = new Map<string, { ts: number; bars: any[]; stale: boolean }>();
  const PIVOT_BARS_TTL_MS = 5 * 60 * 1000;

  // Pivot Point Projection — monthly classic + quarterly fib pivots, layered
  // with gamma walls, SMAs, volume nodes. Confluence scoring + pattern tags.
  // 1-2 month directional outlook with named setup recognition.
  app.get("/api/pivot-projection", internalRoute("/api/pivot-projection", async (req: ExRequest, res: ExResponse) => {
    try {
      const rawSymbol = String(req.query.symbol ?? "SPY").toUpperCase();
      // Schwab uses $SPX for the S&P 500 cash index, not ^GSPC (Yahoo's symbol).
      // Map up-front so Models tab's ^GSPC default doesn't 503.
      // Cash indices need Schwab's "$" prefix; bare "SPX" returned zero bars.
      const INDEX_SYMS: Record<string, string> = { "^GSPC": "$SPX", SPX: "$SPX", "^SPX": "$SPX", NDX: "$NDX", "^NDX": "$NDX", RUT: "$RUT", "^RUT": "$RUT", VIX: "$VIX", "^VIX": "$VIX" };
      const symbol = INDEX_SYMS[rawSymbol] ?? rawSymbol;
      const { getPriceHistory } = await import("./schwab");
      const { buildPivotProjection } = await import("./pivotProjection");

      // Use cached bars if fresh; else fetch from Schwab; on failure, fall back
      // to stale cache so a transient throttle doesn't blank the panel.
      let bars: any[];
      /** The daily bars are a copy kept after a failed read. */
      let barsStale = false;
      const cached = _pivotBarsCache.get(symbol);
      if (cached && Date.now() - cached.ts < PIVOT_BARS_TTL_MS) {
        bars = cached.bars; barsStale = cached.stale;
      } else {
        try {
          const resp = await getPriceHistory(symbol, "month", 6, "daily", 1);
          barsStale = resp.stale === true;
          bars = (resp.candles || [])
            .filter((c: any) => c.close != null && isFinite(c.close))
            .map((c: any) => ({
              t: Math.floor(c.datetime / 1000),
              open: c.open,
              high: c.high,
              low: c.low,
              close: c.close,
              volume: c.volume,
            }));
          if (bars.length >= 30) {
            _pivotBarsCache.set(symbol, { ts: Date.now(), bars, stale: barsStale });
          }
        } catch (fetchErr: any) {
          if (cached) {
            console.log(`[pivot] Schwab fetch failed for ${symbol}, using stale cache (${cached.bars.length} bars)`);
            bars = cached.bars; barsStale = true;
          } else {
            return res.status(503).json({ dataState: "unavailable", reason: `Schwab fetch failed for ${symbol}: ${fetchErr?.message ?? fetchErr}`, message: `Schwab fetch failed for ${symbol}: ${fetchErr?.message ?? fetchErr}` });
          }
        }
      }

      if (bars.length < 30) {
        // Last-resort fallback to any stale cache before giving up
        if (cached && cached.bars.length >= 30) {
          bars = cached.bars; barsStale = true;
        } else {
          return res.status(503).json({ dataState: "unavailable", reason: `Insufficient bars for ${symbol} (${bars.length})`, message: `Insufficient bars for ${symbol} (${bars.length})` });
        }
      }
      const spot = bars[bars.length - 1].close;
      // Try to fetch gamma walls — pivots still work without them.
      // The walls are read from the SPY chain. For $SPX they are converted at the live $SPX / SPY price
      // ratio (it was a fixed x10: the ratio is not 10, and it moves with dividends and the day). With no
      // ratio the $SPX chart carries no option levels rather than approximate ones.
      let gammaWalls: any = null;
      // Why the chart carries no 45-day option levels, when it does not (a missing state is stated, not silent).
      let gammaWallsReason: string | null = null;
      /** When the SPY chain behind those levels was read, for the set chip. */
      let gammaWallsAtMs: number | null = null, chainStale = false;
      const isIndex = symbol === "$SPX";
      if (symbol !== "SPY" && !isIndex) gammaWallsReason = `45-day option levels are read for SPY and SPX only, not ${rawSymbol}`;
      if (symbol === "SPY" || isIndex) {
        try {
          const r = await internalFetch("/api/gamma-levels-enhanced");
          let scale: number | null = 1;
          if (r.ok && isIndex) {
            scale = await liveSpxOverSpy();
          }
          if (r.ok && scale != null) {
            // Endpoint shape is { symbol, supported, enhanced: { callWall, ... } }
            const reply = await r.json(), g = reply?.enhanced;
            gammaWallsAtMs = typeof reply?.chainAsOf === "number" && reply.chainAsOf > 0 ? (reply.chainAsOf < 1e12 ? reply.chainAsOf * 1000 : reply.chainAsOf) : null;
            chainStale = reply?.chainStale === true;
            const cw = g?.callWall?.value;
            const pw = g?.putWall?.value;
            const gf = g?.gammaFlip?.value;
            gammaWalls = {
              callWall: cw != null ? cw * scale : null,
              putWall: pw != null ? pw * scale : null,
              gammaFlip: gf != null ? gf * scale : null,
              // Not a second measure: this route has one turning point. Passing it twice drew one price under
              // two names and listed the copy in "stacked with" (the agreement count itself counts other
              // sources only, so it was not inflated).
              zeroGamma: null,
            };
            if (cw == null && pw == null && gf == null) { gammaWalls = null; gammaWallsReason = `the SPY option snapshot holds no ${levelCalcWord("call-side-above")}, ${levelCalcWord("put-side-below")} or ${levelCalcWord("net-zero")} right now`; }
          } else {
            gammaWallsReason = !r.ok ? "the SPY option levels could not be read"
              : "no SPX-to-SPY price ratio could be read, so the SPY levels are not converted to SPX points";
          }
        } catch { gammaWalls = null; gammaWallsReason = "the SPY option levels could not be read"; }
      }
      // Echo the user-requested symbol on the response so the UI label stays consistent
      const projection = buildPivotProjection({ symbol: rawSymbol, spot, bars, gammaWalls });
      // Also return a thin recent-bars window for the chart
      const chartBars = bars.slice(-90).map((b) => ({
        t: b.t,
        o: b.open,
        h: b.high,
        l: b.low,
        c: b.close,
      }));
      res.json({ ...projection, chartBars, gammaWallsReason, gammaWallsAtMs: gammaWalls ? gammaWallsAtMs : null, chainStale: gammaWalls ? chainStale : false, barsStale });
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to build pivot projection" });
    }
  }));

  // WEF theme mapper — scans weforum.org content, maps themes to ticker baskets,
  // filters each basket by 1M relative strength vs SPY to surface "stocks
  // following the narrative." 2-hour cache.
  app.get("/api/wef-themes", async (_req, res) => {
    try {
      const web = await buildSectorWeb();
      // Feed WEF mapper a ticker→r1m map built from the sector web's nodes.
      const r1m = new Map<string, number>();
      for (const n of web.sectors) r1m.set(n.symbol, n.r1m);
      for (const l of web.leaders) r1m.set(l.symbol, l.r1m);
      r1m.set("SPY", web.spy.r1m);
      const data = await buildWefThemes({ r1m, spy1m: web.spy.r1m });
      res.json(data);
    } catch (e: any) {
      res.status(500).json({ message: e?.message ?? "Failed to build WEF themes" });
    }
  });

  // Lightweight live quotes endpoint — SPY + VIX, 5s poll-friendly.
  // Reuses lastResult cache so it never triggers a full snapshot rebuild.
  let quotesCache: { at: number; data: { spy: { price: number | null; changePct: number | null }; vix: { price: number | null; changePct: number | null }; timestamp: number } } | null = null;
  const QUOTES_CACHE_MS = 4_000; // 4s so 5s client poll always gets fresh data
  // In-process callers use this same handler (internalApi.ts).
  app.get("/api/quotes", internalRoute("/api/quotes", async (_req: ExRequest, res: ExResponse) => {
    try {
      if (quotesCache && Date.now() - quotesCache.at < QUOTES_CACHE_MS) {
        return res.json(quotesCache.data);
      }
      // Parallel Schwab quote fetches — fast, ~100ms each
      const [spy, vix] = await Promise.all([
        getQuote("SPY"),
        getQuote("^VIX"),
      ]);
      const spyChangePct = spy.last && spy.prev ? ((spy.last - spy.prev) / spy.prev) * 100 : null;
      const vixChangePct = vix.last && vix.prev ? ((vix.last - vix.prev) / vix.prev) * 100 : null;
      // stale: Schwab quote older than 2 min during the regular session (null = age unknown).
      const data = {
        // regularLast and sessionOpen let the header say when the price is a trade from outside the regular session.
        spy: { price: spy.last, changePct: spyChangePct, stale: spy.stale ?? null, ageSec: spy.ageMs != null ? Math.round(spy.ageMs / 1000) : null, regularLast: spy.regularLast ?? null },
        vix: { price: vix.last, changePct: vixChangePct, stale: vix.stale ?? null, ageSec: vix.ageMs != null ? Math.round(vix.ageMs / 1000) : null },
        sessionOpen: isRegularSessionOpen(),
        timestamp: Date.now(),
      };
      quotesCache = { at: Date.now(), data };
      res.json(data);
    } catch (e: any) {
      // Fallback to the snapshot's quotes: not live, flagged stale with their
      // age, and only within the quote max age (schwabDataPolicy).
      if (lastResult && Date.now() - lastResult.at <= maxServeAgeMs("quotes")) {
        const s = lastResult.data;
        const ageSec = Math.round((Date.now() - lastResult.at) / 1000);
        return res.json({
          spy: { price: s.spy.price, changePct: s.spy.changePct, stale: true, ageSec },
          vix: { price: s.vol.vix.value, changePct: s.vol.vix.changePct, stale: true, ageSec },
          timestamp: lastResult.at,
        });
      }
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to fetch quotes" });
    }
  }));

  // ---- Seasonality: 20-year monthly + weekly avg return patterns ----
  // 24-hour cache (historical data doesn't change intraday). Heavy fetch.
  app.get("/api/seasonality", async (req, res) => {
    try {
      const lookbackParam = req.query.lookback;
      const lookback = lookbackParam ? Number(lookbackParam) : undefined;
      const validLookback = lookback && [5, 10, 20].includes(lookback) ? lookback : undefined;
      const data = await buildSeasonalitySnapshot(validLookback);
      res.json(data);
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to build seasonality" });
    }
  });

  // ---- Seasonality: per-symbol ticker lookup (any Yahoo symbol) ----
  // In-memory cache: symbol -> { at, data }, 24hr TTL.
  const symbolSeasonalityCache = new Map<string, { at: number; data: any }>();
  const SYMBOL_SEASON_TTL = 24 * 60 * 60 * 1000;

  app.get("/api/seasonality/:symbol", async (req, res) => {
    try {
      const rawSymbol = String(req.params.symbol ?? "").toUpperCase().trim();
      // Allow: letters, digits, ^, -, ., =
      if (!rawSymbol || rawSymbol.length > 20 || !/^[A-Z0-9^\-.=]+$/.test(rawSymbol)) {
        return res.status(400).json({ message: "Invalid symbol" });
      }
      const lookbackParam = Number(req.query.lookback ?? 20);
      const lookback = [5, 10, 20].includes(lookbackParam) ? lookbackParam : 20;
      const cacheKey = `${rawSymbol}:${lookback}`;

      // Check cache
      const cached = symbolSeasonalityCache.get(cacheKey);
      if (cached && Date.now() - cached.at < SYMBOL_SEASON_TTL) {
        return res.json(cached.data);
      }

      // Fetch + compute
      const bars = await fetchBars(rawSymbol);
      if (bars.length < 50) {
        return res.status(404).json({ message: `No historical data found for ${rawSymbol}` });
      }

      const computed = computeSeasonality(bars, lookback);
      const yearly = { ...computed.yearly };
      yearly.analysisText = generateAnalysisText(
        rawSymbol,
        yearly.optimalWindow,
        { fullYearAvg: yearly.fullYearAvg, fullYearWinRate: yearly.fullYearWinRate, presidentialCycleYear: yearly.presidentialCycleYear, presidentialCycleAvg: yearly.presidentialCycleAvg, lookbackYears: computed.lookbackYears } as any,
        computed.lookbackYears,
      );

      const ticker = { symbol: rawSymbol, displayName: rawSymbol, ...computed, yearly };
      const response = { tickers: [ticker], asOf: new Date().toISOString() };

      symbolSeasonalityCache.set(cacheKey, { at: Date.now(), data: response });
      res.json(response);
    } catch (e: any) {
      console.error("[seasonality/:symbol]", e?.message);
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to compute seasonality" });
    }
  });

  // ---- EOD Setup: deterministic brief (always) + optional LLM enhancers ----
  //
  // DESIGN:
  //   1. Deterministic brief is ALWAYS computed from live dealer-gamma inputs
  //      (same data the rest of the app uses). No external API calls, no keys,
  //      no 500s. This is the source of truth — "strongest power of financial
  //      calcs" principle: trust the numbers we already compute.
  //   2. LLM paths (Claude / GPT) are OPTIONAL enhancers. They only run when
  //      their respective env keys are present. Missing keys = null output,
  //      never a 500.
  //   3. Response shape: { deterministic, claude, gpt, errors } so the UI can
  //      show all three side-by-side or fall back to deterministic alone.

  // --- Deterministic brief builder ---
  // Pure function of the inputs — NO network, NO keys, NO randomness.
  // Produces the same markdown structure the LLMs are prompted to emit,
  // so the UI doesn't have to switch layouts based on which engine ran.
  function buildDeterministicEodBrief(input: {
    spx: number; vix: number; iv: number; qscore: number;
    gex: number; callWall: number; putWall: number;
    zeroGamma: number; hvl: number; gammaFlip: number;
    upside: number; downside: number; t2up: number; t2down: number;
    mopex: number; vanna: number; zomma: number; charm: number;
    negGamma: number; upperVomma: number; lowerVomma: number;
    pcRatio: number; opex: boolean;
    regime?: string; notes?: string;
    /** The move options price for the time left (the at-the-money call and put for today, together); null with the reason when not read. */
    pricedMove: { move: number | null; why: string | null; readMs?: number | null };
    nowMs: number;
  }): string {
    const {
      spx, vix, iv, qscore, gex, callWall, putWall, zeroGamma, hvl, gammaFlip,
      upside, downside, t2up, t2down, mopex, vanna, zomma, charm,
      negGamma, upperVomma, lowerVomma, pcRatio, opex, notes,
    } = input;
    const whole = (n: number) => Math.round(n).toLocaleString("en-US");
    // The move options still price for the time left. Targets and spread strikes are held inside it
    // (shared/mocBrief.ts targetsInMove, spreadInMove); null when not read, and the play is then withheld anyway.
    const mv = input.pricedMove.move;

    const qBucket = qscore < 30 ? "PINNED" : qscore < 60 ? "MIXED" : "FRAGILE";
    // 1-day expected move: SPX x the ONE-DAY IV, in percent. The form sends a one-day figure (its field is
    // "1D IV %": the VIX as at-the-money vol, already divided by sqrt(252)), and this line divided by sqrt(252)
    // a second time, so the brief printed "1D EM" at about a sixteenth of its size (about 5 points on the S&P
    // 500) and every "near" test below fell to its floor (8 points for a wall, 5 for the pin). Fixed 2026-12-07.
    const oneDayEm = spx > 0 && iv > 0 ? spx * (iv / 100) : 0;
    const emUpper = spx + oneDayEm;
    const emLower = spx - oneDayEm;

    // GEX regime classification
    const gexRegime = gex > 0 ? "POSITIVE (pinned/mean-reverting)" : gex < 0 ? "NEGATIVE (fragile/trending)" : "FLAT";

    // Directional bias from zero-gamma relationship
    const aboveZg = spx > zeroGamma;
    const zgDist = spx - zeroGamma;
    const bias = qBucket === "PINNED"
      ? `mean-reversion toward HVL/${hvl.toFixed(0)}`
      : aboveZg
        ? `long-bias while above zero-\u03b3 ${zeroGamma.toFixed(0)}, momentum accelerates on break below`
        : `short-bias while below zero-\u03b3 ${zeroGamma.toFixed(0)}, covering risk on break above`;

    // Pick the PRIMARY setup from the 4 archetypes using the gamma regime + distances
    const distToCallWall = callWall - spx;
    const distToPutWall = spx - putWall;
    const distToZg = Math.abs(zgDist);

    type Setup = {
      type: string; direction: string; structure: string;
      trigger: string; target: string; stop: string; size: string; horizon: string;
      /** The level an alternate is built on, so it can be checked against the time left like the primary. */
      level?: number;
      /** False when the structure is a vertical spread with no listed strike pair inside the move still priced; absent when it is not a spread. */
      fits?: boolean;
    };

    let primary: Setup;
    const alternates: Setup[] = [];
    // The same play as numbers, when its trigger is a price level (shared/mocPlay.ts); null otherwise.
    let gradable: MocPlay | null = null;

    // A vertical spread as its structure and whether it fits. Both strikes sit on the listed strike grid (SPX lists
    // 5-point strikes near the money: server/schwabDataPolicy.ts strikeSpacingFor; a credit spread's short strike rounds
    // away from the price, so never through the wall the play fades, a debit spread's long strike toward it), the far
    // strike is held inside the move still priced and the brief says so when it moved it, and the fit is judged on the
    // rounded strikes. A play
    // whose spread has no listed pair inside the move is withheld (shared/mocBrief.ts spreadStrikes, spreadGate).
    const strikeStep = strikeSpacingFor("SPX", spx);
    const vertical = (kind: "debit" | "credit", near: number, far: number, side: "call" | "put") => {
      const v = verticalSpread(kind, near, far, side, spx, mv, strikeStep);
      return { structure: v.text, fits: v.fits };
    };
    const verticalBuy = (long: number, short: number, side: "call" | "put") => vertical("debit", long, short, side);
    const verticalSell = (short: number, long: number, side: "call" | "put") => vertical("credit", short, long, side);
    const fits = (p: Setup) => p.fits !== false;
    const tgt = (entry: number, dir: "long" | "short", levels: Array<{ name: string; price: number }>) => targetsInMove(entry, dir, levels, spx, mv);
    // A stop says how far past the move still priced it lies when it does (shared/mocBrief.ts stopText).
    const stopAt = (side: "above" | "below", price: number, what: string | null = null) => stopText(side, price, what, spx, mv);
    // The mean-reversion plays trigger at the one-day expected move's edge, a full-day figure. Late in the day that
    // edge lies past the move still priced; those plays are then not printed (re-review of 2026-12-07).
    const emOut = mv != null && oneDayEm > mv;
    let mrTrigger: { name: string; price: number } | null = null, mrStop: { name: string; price: number } | null = null;

    if (qBucket === "PINNED" && distToZg <= Math.max(5, oneDayEm * 0.4)) {
      // GAMMA PIN — price is inside the dealer-pin zone
      primary = {
        type: "GAMMA PIN",
        direction: aboveZg ? "short fade" : "long fade",
        ...(aboveZg
          ? verticalSell(Math.round(spx + 5), Math.round(spx + 15), "call")
          : verticalSell(Math.round(spx - 5), Math.round(spx - 15), "put")),
        trigger: `price rotates away from zero-\u03b3 ${zeroGamma.toFixed(0)} by \u2265 3 pts then stalls`,
        target: tgt(spx, aboveZg ? "short" : "long", [{ name: "zero-\u03b3", price: zeroGamma }, { name: "HVL", price: hvl }]).text,
        stop: aboveZg
          ? stopAt("above", Math.round(spx + 20), "invalidates pin")
          : stopAt("below", Math.round(spx - 20), "invalidates pin"),
        size: opex ? "0.5-1% (OPEX haircut)" : vix > 25 ? "1% (VIX>25 haircut)" : "2% max",
        horizon: "enter 2:30-3:00 ET, close by 3:55 ET",
      };
      if (!emOut) alternates.push({
        type: "MEAN REVERSION",
        direction: aboveZg ? "short" : "long",
        structure: `fade to ${hvl.toFixed(0)} via same-side credit spread`,
        trigger: `1D EM ${aboveZg ? "upper" : "lower"} ${whole(aboveZg ? emUpper : emLower)} tagged`, target: tgt(spx, aboveZg ? "short" : "long", [{ name: "HVL", price: hvl }]).text,
        stop: `a close beyond the 1D EM band (${emLower.toFixed(0)} / ${emUpper.toFixed(0)})`, size: "1%", horizon: "intraday", level: hvl,
      });
    } else if (distToCallWall > 0 && distToCallWall < Math.max(8, oneDayEm * 0.6) && qBucket !== "FRAGILE") {
      // WALL REJECTION @ call wall — approaching from below
      primary = {
        type: "WALL REJECTION",
        direction: "short",
        ...verticalSell(Math.round(callWall), Math.round(callWall + 15), "call"),
        trigger: `tag of call wall ${callWall.toFixed(0)} with fail to close above`,
        target: tgt(callWall, "short", [{ name: "zero-\u03b3", price: zeroGamma }, { name: "put wall", price: putWall }, { name: "HVL", price: hvl }]).text,
        stop: stopAt("above", Math.round(callWall + 5)),
        size: opex ? "1% (OPEX)" : vix > 25 ? "1% (VIX>25)" : "2%",
        horizon: "enter on rejection wick, exit by 3:55",
      };
      gradable = { type: "WALL REJECTION", direction: "short", kind: "touch", entry: callWall, stop: Math.round(callWall + 5), target: tgt(callWall, "short", [{ name: "zero-\u03b3", price: zeroGamma }, { name: "put wall", price: putWall }, { name: "HVL", price: hvl }]).first };
      alternates.push({
        type: "FLIP BREAKOUT", direction: "long",
        ...verticalBuy(Math.round(callWall), Math.round(callWall + 20), "call"),
        trigger: `break + hold above ${callWall.toFixed(0)}`,
        target: Number.isFinite(t2up) ? tgt(callWall, "long", [{ name: "T2 UP", price: t2up }]).text : "T2 UP (unset)", stop: stopAt("below", Math.round(callWall - 3)),
        size: "1%", horizon: "intraday runner", level: callWall,
      });
    } else if (distToPutWall > 0 && distToPutWall < Math.max(8, oneDayEm * 0.6) && qBucket !== "FRAGILE") {
      // WALL REJECTION @ put wall — approaching from above
      primary = {
        type: "WALL REJECTION",
        direction: "long",
        ...verticalSell(Math.round(putWall), Math.round(putWall - 15), "put"),
        trigger: `tag of put wall ${putWall.toFixed(0)} with fail to close below`,
        target: tgt(putWall, "long", [{ name: "zero-\u03b3", price: zeroGamma }, { name: "call wall", price: callWall }, { name: "HVL", price: hvl }]).text,
        stop: stopAt("below", Math.round(putWall - 5)),
        size: opex ? "1% (OPEX)" : vix > 25 ? "1% (VIX>25)" : "2%",
        horizon: "enter on rejection wick, exit by 3:55",
      };
      gradable = { type: "WALL REJECTION", direction: "long", kind: "touch", entry: putWall, stop: Math.round(putWall - 5), target: tgt(putWall, "long", [{ name: "zero-\u03b3", price: zeroGamma }, { name: "call wall", price: callWall }, { name: "HVL", price: hvl }]).first };
      alternates.push({
        type: "FLIP BREAKOUT", direction: "short",
        ...verticalBuy(Math.round(putWall), Math.round(putWall - 20), "put"),
        trigger: `break + hold below ${putWall.toFixed(0)}`,
        target: Number.isFinite(t2down) ? tgt(putWall, "short", [{ name: "T2 DOWN", price: t2down }]).text : "T2 DOWN (unset)", stop: stopAt("above", Math.round(putWall + 3)),
        size: "1%", horizon: "intraday runner", level: putWall,
      });
    } else if (qBucket === "FRAGILE" || gex < 0) {
      // FLIP BREAKOUT — negative or fragile gamma = momentum regime
      primary = {
        type: "FLIP BREAKOUT",
        direction: aboveZg ? "long" : "short",
        ...(aboveZg
          ? verticalBuy(Math.round(spx), Math.round(callWall), "call")
          : verticalBuy(Math.round(spx), Math.round(putWall), "put")),
        trigger: aboveZg
          ? `break + hold above gamma-flip ${gammaFlip.toFixed(0)}`
          : `break + hold below gamma-flip ${gammaFlip.toFixed(0)}`,
        target: tgt(gammaFlip, aboveZg ? "long" : "short", [aboveZg ? { name: "call wall", price: callWall } : { name: "put wall", price: putWall }]).text,
        stop: `close back through gamma-flip ${gammaFlip.toFixed(0)}`,
        size: opex ? "0.5% (fragile + OPEX)" : vix > 25 ? "1% (fragile + VIX>25)" : "1.5%",
        horizon: "enter 2:00-3:00, hard exit 3:55",
      };
      // A 5-minute close beyond the flip enters; a close back through it stops. The wall is the target when it lies beyond
      // the flip inside the move still priced; when it lies beyond the flip but past the move, the edge of the move is the
      // target; when no wall lies beyond the flip, there is none (shared/mocBrief.ts targetsInMove).
      gradable = { type: "FLIP BREAKOUT", direction: aboveZg ? "long" : "short", kind: "close-through", entry: gammaFlip, stop: gammaFlip, target: tgt(gammaFlip, aboveZg ? "long" : "short", [aboveZg ? { name: "call wall", price: callWall } : { name: "put wall", price: putWall }]).first };
      if (!emOut) alternates.push({
        type: "MEAN REVERSION", direction: aboveZg ? "short" : "long",
        structure: `fade any extension past 1D EM (${emLower.toFixed(0)} / ${emUpper.toFixed(0)})`,
        trigger: "EM-band tag + stall", target: tgt(spx, aboveZg ? "short" : "long", [{ name: "HVL", price: hvl }]).text,
        stop: "continuation through EM", size: "0.5%", horizon: "quick scalp", level: hvl,
      });
    } else {
      // MIXED regime default — mean reversion back to HVL
      primary = {
        type: "MEAN REVERSION",
        direction: spx > hvl ? "short fade" : "long fade",
        ...(spx > hvl
          ? verticalSell(Math.round(spx + 5), Math.round(spx + 20), "call")
          : verticalSell(Math.round(spx - 5), Math.round(spx - 20), "put")),
        trigger: `SPX at or past ${(spx > hvl ? hvl + oneDayEm : hvl - oneDayEm).toFixed(0)} (HVL ${hvl.toFixed(0)} ${spx > hvl ? "plus" : "minus"} the 1D EM)`,
        target: tgt(spx, spx > hvl ? "short" : "long", [{ name: "HVL", price: hvl }, { name: "zero-\u03b3", price: zeroGamma }]).text,
        stop: spx > hvl ? stopAt("above", Math.round(emUpper), "1D EM upper") : stopAt("below", Math.round(emLower), "1D EM lower"),
        size: opex ? "1% (OPEX)" : vix > 25 ? "1% (VIX>25)" : "2%",
        horizon: "enter 2:30-3:00 ET, manage into close",
      };
      // Held to the move still priced like the level it is built on: the trigger and the stop (triggerGate below).
      mrTrigger = { name: `HVL ${spx > hvl ? "plus" : "minus"} the 1D EM`, price: spx > hvl ? hvl + oneDayEm : hvl - oneDayEm };
      mrStop = { name: spx > hvl ? "1D EM upper" : "1D EM lower", price: spx > hvl ? emUpper : emLower };
      alternates.push({
        type: "WALL REJECTION",
        direction: distToCallWall < distToPutWall ? "short" : "long",
        ...(distToCallWall < distToPutWall
          ? verticalSell(Math.round(callWall), Math.round(callWall + 15), "call")
          : verticalSell(Math.round(putWall), Math.round(putWall - 15), "put")),
        trigger: "nearest wall tag",
        target: distToCallWall < distToPutWall ? tgt(callWall, "short", [{ name: "HVL", price: hvl }]).text : tgt(putWall, "long", [{ name: "HVL", price: hvl }]).text, stop: "close through the wall",
        size: "1%", horizon: "intraday", level: distToCallWall < distToPutWall ? callWall : putWall,
      });
    }

    // The time-left gate (shared/mocPlay.ts, rules 2). Seen live 2026-12-07 between 3:42 and 3:53 PM ET: a play
    // built on levels the index was nowhere near. The picker's last two branches (flip breakout, mean
    // reversion) test no distance at all, so when no wall was near it named a flip or an HVL however far away;
    // and its wall and pin tests measure "near" against the full-day move at every hour. The level each
    // play is built on must now sit inside the move options still price for the time left; otherwise the play
    // is not printed and not saved.
    const playLevel = primary.type === "GAMMA PIN" ? { name: "zero-\u03b3", price: zeroGamma }
      : primary.type === "WALL REJECTION" ? (primary.direction === "short" ? { name: "call wall", price: callWall } : { name: "put wall", price: putWall })
      : primary.type === "FLIP BREAKOUT" ? { name: "gamma flip", price: gammaFlip }
      : { name: "HVL", price: hvl };
    let gate = timeLeftGate({
      spot: spx, level: playLevel, nowMs: input.nowMs, move: input.pricedMove.move, moveWhy: input.pricedMove.why, moveReadMs: input.pricedMove.readMs,
      others: [{ name: "call wall", price: callWall }, { name: "put wall", price: putWall }, { name: "zero-\u03b3", price: zeroGamma }, { name: "gamma flip", price: gammaFlip }, { name: "HVL", price: hvl }],
    });
    // The mean-reversion primary is also held to its trigger and its stop, both set by the full-day 1D EM.
    if (mrTrigger) gate = triggerGate(gate, mrTrigger, spx, input.nowMs, input.pricedMove.readMs, "trigger");
    if (mrStop) gate = triggerGate(gate, mrStop, spx, input.nowMs, input.pricedMove.readMs, "stop");
    // And to its structure: a play whose spread has no strike pair inside the move is not printed and not saved.
    const readAt = moveReadAt(input.pricedMove.readMs, input.nowMs);
    gate = spreadGate(gate, fits(primary), readAt);
    _lastMocGate = gate;
    const pricedMove = gate.move;
    // An alternate is held to the same checks as the primary: its level, then its structure.
    const altsInReach = alternates.filter((a) => a.level == null || gate.move == null || Math.abs(a.level - spx) <= gate.move);
    const pricedLine = gate.move != null
      ? ` Options price about \u00b1${whole(gate.move)} points for the time left (the at-the-money call and put for today, together); the 1D EM is a full-day figure.`
      : "";

    // Confidence: tighter when regime is clear, looser when mixed or late
    const confidence =
      qBucket === "PINNED" && distToZg <= 5 ? "HIGH" :
      qBucket === "FRAGILE" ? "MEDIUM" :
      qBucket === "MIXED" ? "MEDIUM" :
      "MEDIUM";
    const confidenceReason =
      qBucket === "PINNED" ? `dealer positioning pins spot inside the gamma zone (Q ${qscore})` :
      qBucket === "FRAGILE" ? `fragile regime (Q ${qscore}) \u2014 direction-of-break matters more than level` :
      `mixed regime (Q ${qscore}) \u2014 scale position accordingly`;

    // Build the KEY LEVELS table. Only include weekly targets within ~1.5x EM of spot.
    const bandRange = Math.max(40, oneDayEm * 1.5);
    const weeklyTargets: Array<{ name: string; strike: number; role: string }> = [
      { name: "UPSIDE T1", strike: upside, role: "weekly upper target" },
      { name: "DOWNSIDE T1", strike: downside, role: "weekly lower target" },
      { name: "T2 UP", strike: t2up, role: "secondary upper" },
      { name: "T2 DOWN", strike: t2down, role: "secondary lower" },
      { name: "MOPEX", strike: mopex, role: "monthly OPEX pin" },
      { name: "VANNA", strike: vanna, role: "vanna level" },
      { name: "ZOMMA", strike: zomma, role: "zomma level" },
      { name: "CHARM", strike: charm, role: "charm pin" },
      { name: "NEG \u03b3", strike: negGamma, role: "neg-gamma threshold" },
      { name: "UPPER VOMMA", strike: upperVomma, role: "upper vomma" },
      { name: "LOWER VOMMA", strike: lowerVomma, role: "lower vomma" },
    ].filter((t) => Math.abs(t.strike - spx) <= bandRange)
      .sort((a, b) => Math.abs(a.strike - spx) - Math.abs(b.strike - spx));

    // A level past the move still priced is marked with how far past, as the enhancers are asked to (shared/mocBrief.ts pastMoveText).
    const levelRow = (name: string, price: number, shown: string, role: string) => {
      const past = pastMoveText(name, price, spx, mv);
      return `| ${name} | ${shown} | ${role} | ${(price - spx).toFixed(1)}${past ? `; ${past}` : ""} |`;
    };
    const levelRows: string[] = [
      levelRow("Call Wall", callWall, callWall.toFixed(0), "dealer call-side wall"),
      levelRow("Put Wall", putWall, putWall.toFixed(0), "dealer put-side wall"),
      levelRow("Zero Gamma", zeroGamma, zeroGamma.toFixed(1), "dealer gamma flip"),
      levelRow("HVL", hvl, hvl.toFixed(0), "highest gamma-vol strike"),
      levelRow("Gamma Flip", gammaFlip, gammaFlip.toFixed(1), "sign-change threshold"),
      ...weeklyTargets.map((t) => levelRow(t.name, t.strike, t.strike.toFixed(0), t.role)),
    ];

    // Compose the markdown brief matching the LLM OUTPUT FORMAT contract.
    const brief = [
      `## REGIME SUMMARY`,
      `SPX ${spx.toFixed(2)} \u00b7 VIX ${vix.toFixed(2)} \u00b7 1D IV ${iv.toFixed(2)}% \u00b7 1D EM \u00b1${oneDayEm.toFixed(1)} (${emLower.toFixed(0)}\u2013${emUpper.toFixed(0)}). Dealer GEX ${gex > 0 ? "+" : ""}${gex.toFixed(2)}B \u2014 ${gexRegime}. Q-Score ${qscore} (${qBucket}). Spot is ${aboveZg ? "above" : "below"} zero-\u03b3 by ${Math.abs(zgDist).toFixed(1)} pts. Bias: ${bias}. Intraday P/C ${pcRatio.toFixed(2)}${opex ? " \u2014 OPEX today, size down 30-50%" : ""}${vix > 25 ? " \u2014 VIX>25, size down 50%" : ""}.${pricedLine}`,
      ``,
      `## KEY LEVELS`,
      `| Level | Strike | Role | Distance |`,
      `|---|---|---|---|`,
      ...levelRows,
      ``,
      `## PRIMARY SETUP`,
      ...(gate.state !== "play" ? [
        `- ${gate.line}`,
        `- No type, structure, trigger, target, stop or size is printed for a play that does not pass this check, and none is saved to the record.`,
      ] : [
      `- In reach: ${gate.line}`,
      `- Type: ${primary.type}`,
      `- Direction: ${primary.direction}`,
      `- Structure: ${primary.structure}`,
      `- Entry trigger: ${primary.trigger}`,
      `- Target: ${primary.target}`,
      `- Stop: ${primary.stop}`,
      `- Size: ${primary.size}`,
      `- Time window: ${playWindowLine(input.nowMs) ?? "the regular session has not opened yet"}`,
      ``,
      `## INVALIDATION`,
      `- Close beyond the stop level above.`,
      `- Past the last entry time this brief prints no new play.`,
      `- Regime flip (Q-Score crosses ${qBucket === "PINNED" ? "above 30 into MIXED" : qBucket === "MIXED" ? "below 30 (PINNED) or above 60 (FRAGILE)" : "below 60 into MIXED"}).`,
      gex > 0
        ? `- Total GEX flips negative intraday (positive \u2192 fragile regime).`
        : `- Total GEX flips positive intraday (fragile \u2192 pinned).`,
      `- VIX spike above 25 \u2192 cut size 50%.`,
      ``,
      `## CONFIDENCE`,
      `${confidence} \u2014 ${confidenceReason}.`,
      ``,
      `## ALTERNATE SETUPS`,
      ...(altsInReach.length
        // An alternate whose spread does not fit inside the move prints the reason only: no trigger, target, stop or size.
        ? altsInReach.map((a, i) => fits(a) || pricedMove == null
          ? `${i + 1}. ${a.type} (${a.direction}): ${a.structure}. Trigger: ${a.trigger}. Target: ${a.target}. Stop: ${a.stop}. Size: ${a.size}.`
          : `${i + 1}. ${a.type} (${a.direction}): ${noSpreadLine(pricedMove, readAt)}`)
        : [`None: no alternate is built on a level inside the move options price for the time left.`]),
      ]),
      notes && notes.trim() ? `\n_Trader notes: ${notes.trim()}_` : "",
    ].join("\n").trim();

    // A play that is not printed is not saved either.
    _lastMocPlay = gate.state === "play" ? { label: { type: primary.type, direction: primary.direction }, play: gradable, spot: spx, move: gate.move } : null;
    return brief;
  }
  let _lastMocGate: TimeLeftGate | null = null;
  // Set by the builder above for the request that just ran it (the builder is synchronous).
  let _lastMocPlay: { label: { type: string; direction: string }; play: MocPlay | null; spot: number; move: number | null } | null = null;

  // EOD_SYSTEM_PROMPT and the enhancers' message (enhancerBrief) live in server/eodEnhancer.ts, with the move still priced and the rule.

  /**
   * Third-order greek strikes computed LIVE from the Schwab chain.
   * Replaces the old hardcoded literals (vanna 7089 / zomma 7070 / charm 7128 /
   * vomma 7265-6960) which were frozen from a ~7000 SPX regime and had drifted
   * ~700 points stale. Returns null on any failure so callers fall back cleanly.
   */
  async function computeThirdOrderStrikes(symbol = "$SPX"): Promise<{
    vanna: number | null; zomma: number | null; charm: number | null;
    upperVomma: number | null; lowerVomma: number | null;
    negGamma: number | null; spot: number | null; asOf: string;
  } | null> {
    try {
      const { getOptionChain } = await import("./schwab");
      const chain = await getOptionChain(symbol, 3);
      if ("error" in chain) return null;
      const u = chain.underlying;
      const spot = u.last ?? (u.bid && u.ask ? (u.bid + u.ask) / 2 : null);
      if (!spot || spot <= 0) return null;
      const audit = buildChainAudit(chain as any, spot);
      if (audit.dataQuality === "minimal") return null;

      const peak = (prof: any[], key: string): number | null => {
        let best: number | null = null, bv = 0;
        for (const p of prof || []) {
          const v = Math.abs(Number(p?.[key]));
          if (!Number.isFinite(v) || v <= bv) continue;
          if (Math.abs(p.strike - spot) / spot > 0.06) continue; // ignore far tails
          bv = v; best = p.strike;
        }
        return best;
      };
      // vomma pockets: strongest above and strongest below spot
      const sidePeak = (prof: any[], key: string, above: boolean): number | null => {
        let best: number | null = null, bv = 0;
        for (const p of prof || []) {
          const v = Math.abs(Number(p?.[key]));
          if (!Number.isFinite(v) || v <= bv) continue;
          if (above ? p.strike <= spot : p.strike >= spot) continue;
          if (Math.abs(p.strike - spot) / spot > 0.08) continue;
          bv = v; best = p.strike;
        }
        return best;
      };
      // charm zero-crossing beats charm peak — it is where pinning pressure flips
      const charmZero = (prof: any[]): number | null => {
        const s = [...(prof || [])].sort((a, b) => a.strike - b.strike);
        for (let i = 1; i < s.length; i++) {
          const a = Number(s[i - 1]?.charmExposure), b = Number(s[i]?.charmExposure);
          if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
          if (a === 0) return s[i - 1].strike;
          if (a * b < 0) {
            const t = Math.abs(a) / (Math.abs(a) + Math.abs(b));
            return +(s[i - 1].strike + t * (s[i].strike - s[i - 1].strike)).toFixed(0);
          }
        }
        return null;
      };

      return {
        vanna: peak(audit.vanna?.profile as any, "vannaExposure"),
        zomma: peak(audit.zomma?.profile as any, "zommaExposure"),
        charm: charmZero(audit.charm?.profile as any) ?? peak(audit.charm?.profile as any, "charmExposure"),
        upperVomma: sidePeak(audit.vomma?.profile as any, "vommaExposure", true),
        lowerVomma: sidePeak(audit.vomma?.profile as any, "vommaExposure", false),
        // negGamma = the gamma flip: below it dealers are short gamma and amplify moves
        negGamma:
          (audit as any).gexDecay?.combined?.zeroGamma ??
          (audit as any).gexDecay?.zerodte?.zeroGamma ??
          (audit as any).zeroGamma ?? null,
        spot, asOf: new Date().toISOString(),
      };
    } catch (e: any) {
      console.warn("[thirdOrder] compute failed:", e?.message ?? e);
      return null;
    }
  }

  // Expose the computed third-order map so the killbox UI can read it directly.
  app.get("/api/killbox/third-order", async (req, res) => {
    const symbol = String(req.query.symbol || "$SPX").trim().toUpperCase() || "$SPX";
    const t = await computeThirdOrderStrikes(symbol);
    if (!t) return res.status(503).json({ dataState: "unavailable", reason: "chain or greeks unavailable", error: "unavailable", message: "chain or greeks unavailable" });
    res.json({ symbol, source: "computed", ...t });
  });

  app.post("/api/eod-setup", async (req, res) => {
    // Trade setups (entries, stops, size) exist only in the personal edition.
    if (!featureAllowed("eod-trade-setup", editionFromEnv())) {
      return res.status(403).json({
        dataState: "unavailable",
        reason: `Trade setups are not part of the ${editionFromEnv()} edition. Levels, flow and context remain available.`,
      });
    }
    try {
      // Compute live third-order strikes; body values still win if explicitly passed.
      const to = await computeThirdOrderStrikes(String(req.body?.symbol || "$SPX"));
      // Weekly targets come from the user's saved level store (Heatseeker
      // levels editor); third-order strikes from the live Schwab chain. A level
      // that is neither sent, saved nor computed stays unset (null), never a
      // hard-coded number from an old week.
      const { userTargets } = await import("./gammaLevels");
      const ut = userTargets();
      const {
        spx, vix, iv, qscore,
        gex, callWall, putWall, zeroGamma, hvl, gammaFlip,
        upside = ut.upside, downside = ut.downside, t2up = ut.t2Up, t2down = ut.t2Down,
        mopex = ut.mopex,
        vanna = to?.vanna ?? ut.vanna,
        zomma = to?.zomma ?? ut.zomma,
        charm = to?.charm ?? ut.charm,
        negGamma = to?.negGamma ?? ut.negGamma,
        upperVomma = to?.upperVomma ?? ut.vommaUpper,
        lowerVomma = to?.lowerVomma ?? ut.vommaLower,
        pcRatio, opex = false,
        regime,
        notes = "",
      } = req.body;

      const qBucket = Number(qscore) < 30 ? "PINNED" : Number(qscore) < 60 ? "MIXED" : "FRAGILE";

      // Missing live inputs must not become 0 (a 0 flip or wall turns into a
      // "spot is 6,600 points above zero gamma" brief). Refuse and say which.
      const requiredEod: Record<string, unknown> = { spx, vix, iv, gex, callWall, putWall, zeroGamma, hvl, gammaFlip, pcRatio };
      const missingEod = Object.entries(requiredEod)
        .filter(([, v]) => v == null || v === "" || !Number.isFinite(Number(v)))
        .map(([k]) => k);
      if (missingEod.length) {
        return res.status(400).json({ error: "missing_inputs", missing: missingEod, message: `EOD brief needs live values for: ${missingEod.join(", ")}` });
      }

      // Optional user levels: unset stays NaN (printed "unset"), never 0.
      const lvl = (v: unknown): number => (v == null || v === "" ? NaN : Number(v));

      // ---- DETERMINISTIC BRIEF (always runs, always returns) ----
      // This is the source of truth. Built from the exact same dealer-gamma
      // inputs the rest of the app uses. No external API, no key, no failure mode.
      // The move options price for the time left, from today's expiry (server/intoCloseRecord.ts): the number the
      // Signals card's SNIPR gate uses. Null with the reason when it cannot be trusted; the play is then withheld.
      const eodNowMs = Date.now();
      const { pricedMoveNow } = await import("./intoCloseRecord");
      const pm = await pricedMoveNow(eodNowMs);
      const deterministicBody = buildDeterministicEodBrief({
        pricedMove: { move: pm.move, why: pm.why, readMs: pm.readMs }, nowMs: eodNowMs,
        spx: Number(spx) || 0,
        vix: Number(vix) || 0,
        iv: Number(iv) || 0,
        qscore: Number(qscore) || 0,
        gex: Number(gex) || 0,
        callWall: Number(callWall) || 0,
        putWall: Number(putWall) || 0,
        zeroGamma: Number(zeroGamma) || 0,
        hvl: Number(hvl) || 0,
        gammaFlip: Number(gammaFlip) || 0,
        upside: lvl(upside), downside: lvl(downside),
        t2up: lvl(t2up), t2down: lvl(t2down),
        mopex: lvl(mopex), vanna: lvl(vanna),
        zomma: lvl(zomma), charm: lvl(charm),
        negGamma: lvl(negGamma),
        upperVomma: lvl(upperVomma), lowerVomma: lvl(lowerVomma),
        pcRatio: Number(pcRatio) || 0,
        opex: Boolean(opex),
        regime,
        notes,
      });
      // The play is saved once a session (before the cutoff) and graded after the close; the record leads the reader to what these plays have done.
      if (_lastMocPlay) saveMocPlay(_lastMocPlay.label, _lastMocPlay.play, _lastMocPlay.spot, eodNowMs, _lastMocPlay.move);
      // The enhancers are asked for a play too, so they are not called when the gate withholds one.
      const withheld = _lastMocGate && _lastMocGate.state !== "play" ? _lastMocGate.line : null;
      // When they are called, they are sent the move still priced, its read time and the rule (server/eodEnhancer.ts).
      const userBrief = enhancerBrief({
        nowMs: eodNowMs, qBucket, pricedMove: { move: pm.move, readMs: pm.readMs, why: pm.why },
        spx, vix, iv, qscore, gex, callWall, putWall, zeroGamma, hvl, gammaFlip,
        upside, downside, t2up, t2down, mopex, vanna, zomma, charm, negGamma, upperVomma, lowerVomma,
        pcRatio, opex: Boolean(opex), notes,
      });
      void gradeMocPlays();
      const deterministic = `${deterministicBody}\n\n## RECORD\n${mocRecord().line}`;

      // ---- OPTIONAL LLM ENHANCERS ----
      // Only run when keys are present. Never throw — swallow errors into the
      // `errors` field so the client still gets the deterministic brief.
      //
      // To enable these, set OPENAI_API_KEY and/or ANTHROPIC_API_KEY in the
      // server environment. Neither is required for EOD setup to work.
      const hasAnthropicKey = !!process.env.ANTHROPIC_API_KEY;
      const hasOpenAiKey = !!process.env.OPENAI_API_KEY;

      const claudePromise = withheld ? Promise.reject(new Error(`not asked: ${withheld}`)) : hasAnthropicKey
        ? (async () => {
            try {
              const anthropic = new Anthropic();
              const msg = await anthropic.messages.create({
                model: "claude_sonnet_4_6",
                max_tokens: 4096,
                system: EOD_SYSTEM_PROMPT,
                messages: [{ role: "user", content: userBrief }],
              });
              const block = msg.content.find((b) => b.type === "text");
              return (block as any)?.text ?? "";
            } catch (e: any) {
              throw new Error(e?.message ?? "claude call failed");
            }
          })()
        : Promise.reject(new Error("ANTHROPIC_API_KEY not configured"));

      const gptPromise = withheld ? Promise.reject(new Error(`not asked: ${withheld}`)) : hasOpenAiKey
        ? (async () => {
            try {
              const openai = new OpenAI();
              const r: any = await (openai.responses as any).create({
                model: "gpt_5_1",
                input: `${EOD_SYSTEM_PROMPT}\n\n---\n\n${userBrief}`,
              });
              return r.output_text ?? "";
            } catch (e: any) {
              throw new Error(e?.message ?? "gpt call failed");
            }
          })()
        : Promise.reject(new Error("OPENAI_API_KEY not configured"));

      const [claudeResult, gptResult] = await Promise.allSettled([claudePromise, gptPromise]);

      // ---- T1/T2 AUTO-DERIVATION (walk-forward touch rates) ----
      // Derive principled targets from the same level stack the brief uses.
      // Never throws; failures land in caveats. This is what makes eod-setup
      // fires gradeable — audit rows persist a real t1_target instead of 0.
      let derivedTargets: ReturnType<typeof deriveBothSides> | null = null;
      try {
        const lvls: CandidateLevel[] = [
          { kind: "callWall", name: "Call Wall", price: Number(callWall) || 0 },
          { kind: "putWall", name: "Put Wall", price: Number(putWall) || 0 },
          { kind: "zeroGamma", name: "Zero Gamma", price: Number(zeroGamma) || 0 },
          { kind: "gammaFlip", name: "Gamma Flip", price: Number(gammaFlip) || 0 },
          { kind: "hvl", name: "HVL", price: Number(hvl) || 0 },
          { kind: "upside", name: "Weekly Upside", price: Number(upside) || 0 },
          { kind: "downside", name: "Weekly Downside", price: Number(downside) || 0 },
          { kind: "t2up", name: "T2 Up", price: Number(t2up) || 0 },
          { kind: "t2down", name: "T2 Down", price: Number(t2down) || 0 },
          { kind: "mopex", name: "MOPEX Max Pain", price: Number(mopex) || 0 },
          { kind: "upperVomma", name: "Upper Vomma", price: Number(upperVomma) || 0 },
          { kind: "lowerVomma", name: "Lower Vomma", price: Number(lowerVomma) || 0 },
          // third-order strikes intentionally passed too — derivation excludes
          // kinds without walk-forward stats and reports them honestly
          { kind: "vanna", name: "Vanna", price: Number(vanna) || 0 },
          { kind: "zomma", name: "Zomma", price: Number(zomma) || 0 },
          { kind: "charm", name: "Charm", price: Number(charm) || 0 },
        ];
        derivedTargets = deriveBothSides(Number(spx) || 0, lvls);
      } catch (e: any) {
        console.warn(`[eod-setup] target derivation failed: ${e?.message ?? e}`);
      }

      // The derived targets carry a full-day touch figure from the walk-forward table, a rule of thumb, and can name
      // levels far past the move still priced. When the play is withheld they are not shown at all; otherwise each
      // figure is said as a rule of thumb with its n, and a level past the move says how far past (shared/mocBrief.ts).
      const spotN = Number(spx) || 0;
      const dt = derivedTargets;
      const shownTargets = withheld || !dt ? null : (() => {
        const note = (t: any) => (t ? { ...t, note: derivedTouchNote(t, spotN, pm.move, dt.dealerLevelsTested) } : null);
        const side = (d: any) => ({ ...d, t1: note(d.t1), t2: note(d.t2) });
        return { up: side(dt.up), down: side(dt.down), dealerLevelsTested: dt.dealerLevelsTested };
      })();
      const fmtTgt = (t: any) => (t ? `${t.name} ${t.price.toFixed(0)}: ${t.note}` : "none viable");
      const derivedBlock = shownTargets
        ? `\n\nDERIVED TARGETS (each touch figure is a full-day rule of thumb, not a count for the time left)\nUP   T1: ${fmtTgt(shownTargets.up.t1)}\nUP   T2: ${fmtTgt(shownTargets.up.t2)}\nDOWN T1: ${fmtTgt(shownTargets.down.t1)}\nDOWN T2: ${fmtTgt(shownTargets.down.t2)}\nmethod: ${shownTargets.up.method}`
        : "";

      res.json({
        deterministic: deterministic + derivedBlock,
        derivedTargets: shownTargets,
        // A light check before display: any price in the enhancer's text past the move still priced gets a note (shared/mocBrief.ts flagPastMove).
        claude: claudeResult.status === "fulfilled" ? flagPastMove(claudeResult.value, spotN, pm.move) : null,
        gpt: gptResult.status === "fulfilled" ? flagPastMove(gptResult.value, spotN, pm.move) : null,
        errors: {
          claude: claudeResult.status === "rejected" ? String((claudeResult as any).reason?.message ?? claudeResult.reason) : null,
          gpt: gptResult.status === "rejected" ? String((gptResult as any).reason?.message ?? gptResult.reason) : null,
        },
        meta: {
          llmEnhancersEnabled: { claude: hasAnthropicKey, gpt: hasOpenAiKey },
          generatedAt: new Date(eodNowMs).toISOString(),
          /** The brief's build time in words, for the card ("Read at 3:30 PM Eastern on Monday, December 7, 2026. ..."). */
          readLine: briefReadLine(eodNowMs),
          withheld,
        },
      });
    } catch (e: any) {
      console.error("[eod-setup]", e?.message);
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "EOD setup failed" });
    }
  });

  // ---- JPM Collar: hardcoded quarterly strikes + live SPX distance ----
  // 1-hour in-memory cache (see jpmCollar.ts)
  app.get("/api/jpm-collar", async (_req, res) => {
    try {
      const [collar, spxCloses] = await Promise.all([
        buildJPMCollarSnapshot(),
        getCachedSpxCloses(),
      ]);
      res.json({ ...collar, spxCloses });
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to build JPM collar" });
    }
  });

  // ---- Vol Event Calendar: OPEX, VIX exp, quad witching, FOMC, CPI, NFP ----
  // Computed per request (pure date math, no external calls).
  app.get("/api/vol-calendar", (_req, res) => {
    try {
      const data = buildVolCalendar();
      res.json(data);
    } catch (e: any) {
      res.status(500).json({ message: e?.message ?? "Failed to build vol calendar" });
    }
  });

  // ---- ALPHA: AI market-intelligence agent ----
  // POST /api/alpha-brief — sifts news feed + web search, ranks by market impact.
  // Uses Claude Opus with web_search tool (falls back to knowledge-only if tool unavailable).
  // FUSION prompt — demands STRUCTURED JSON output the cron email composer
  // and the UI can both parse. Includes Batcave internal state + cross-asset +
  // positioning + ML state + historical analogs as fused context.
  // Descriptive brief (shared/alphaBrief.ts): the model describes what the provided inputs say.
  // No probabilities, confidence scores, targets or trades: the desk states none it cannot compute.
  const ALPHA_FUSION_SYSTEM = `You are a markets analyst writing a short, descriptive brief for an experienced reader. Voice: direct and plain, no filler.

You are given:
1. A ranked news feed (deterministic baseline already scored by impact)
2. The desk's own market read: its one market-state label, today's and the week's option levels, the path, and the record
3. Cross-asset tape
4. Options positioning (GEX, DEX, IV vs RV, skew)
5. How many of the model's saved calls have been graded
6. Historical analogs (matched precedents with realized SPY 1d/5d/20d)

Your job: describe what these inputs say together, where they agree and where they conflict. Do not forecast.

OUTPUT FORMAT: RETURN ONLY VALID JSON (no markdown fences, no prose preamble). Schema:

{
  "summary": "<2-3 sentences: what the news and the tape say right now, and the main tension between them>",
  "drivers": ["<the 2-4 news items doing the most work, one line each>"],
  "tapeCheck": ["<2-3 lines: where the cross-asset tape agrees or disagrees with the news, with the provided numbers>"],
  "positioning": ["<2-3 lines from the provided positioning numbers only>"],
  "levelsToWatch": [{ "level": "<a level that appears in the provided levels, with its name>", "why": "<what it marks, from the inputs>" }],
  "whatWouldChange": ["<observable developments that would change this read>"],
  "counterpoints": ["<the strongest opposing reading of the same inputs>"],
  "dataGaps": ["<inputs that were missing, stale or partial, from the warnings>"]
}

RULES:
- Use the given market-state label word for word. Do not give the market a second label or direction of your own.
- Do not state probabilities, percentages of likelihood, confidence scores, odds or expected values.
- Do not propose trades, structures, position sizes, entries, exits or price targets; do not say buy, sell, long or short as advice.
- Use only levels and numbers that appear in the inputs; never invent prices or moves.
- Analog returns are history, not base rates for today: describe them as what happened then.
- List every missing, stale or partial input in dataGaps; do not write around a gap.
- JSON ONLY. No \`\`\`json fences. No commentary.`;

  app.post("/api/alpha-brief", internalRoute("/api/alpha-brief", async (req, res) => {
    try {
      const { newsItems = [] } = req.body || {};
      const items = Array.isArray(newsItems) ? newsItems : [];

      // 1) Deterministic brief — ALWAYS runs, always returns content.
      const deterministic = buildDeterministicAlphaBrief(items);

      // 1b) Build fusion context — regime + cross-asset + positioning + ML + analogs.
      //     Never throws — returns graceful nulls + warnings.
      const fusionCtx = await buildFusionContext(items).catch(() => null);

      // 2) LLM enhancers — opt-in based on env keys. Never throw. Three providers:
      //    Claude (Anthropic) with web_search, GPT (OpenAI), and Sonar-Pro (Perplexity
      //    via OpenAI-compatible API). Whichever returns valid JSON first wins.
      const hasAnthropicKey = !!process.env.ANTHROPIC_API_KEY;
      const hasOpenAiKey = !!process.env.OPENAI_API_KEY;
      const hasPerplexityKey = !!process.env.PERPLEXITY_API_KEY;

      const now = new Date().toLocaleString("en-US", { timeZone: "America/New_York" });
      const itemLines = (items as Array<{ title: string; source?: string; time?: string; summary?: string; url?: string }>)
        .slice(0, 30)
        .map((n, i) => `${i + 1}. [${n.source ?? "?"}, ${n.time ?? "?"}] ${n.title}${n.summary ? " — " + n.summary : ""}`)
        .join("\n");

      const fusionBlock = fusionCtx ? fusionContextToPromptBlock(fusionCtx) : "(fusion context unavailable)";

      const userBrief = `CURRENT TIME: ${now} ET

NEWS FEED (${items.length} items, ranked by deterministic impact):
${itemLines || "(empty)"}

DETERMINISTIC BASELINE BRIEF (rules engine: keyword scores and counts):
${briefForPrompt(deterministic)}

${fusionBlock}

TASK
Describe the above in the JSON schema specified in the system prompt: what the news says, where the tape and positioning agree or conflict, the levels from the inputs worth watching, and what is missing. No probabilities, targets or trades. Return JSON ONLY: no markdown, no preamble.`;

      // Strip ```json fences if a model adds them, then attempt parse.
      const tryParseJson = (raw: string): any | null => {
        if (!raw) return null;
        let s = raw.trim();
        // Strip code fences
        if (s.startsWith("```")) {
          s = s.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
        }
        // Find first { and last } as a fallback
        const first = s.indexOf("{");
        const last = s.lastIndexOf("}");
        if (first >= 0 && last > first) s = s.slice(first, last + 1);
        try { return JSON.parse(s); } catch { return null; }
      };

      const claudePromise = hasAnthropicKey
        ? (async () => {
            try {
              const anthropic = new Anthropic();
              let response: Awaited<ReturnType<typeof anthropic.messages.create>>;
              let mode: "with_search" | "knowledge_only" = "with_search";
              try {
                response = await anthropic.messages.create({
                  model: "claude_opus_4_7",
                  max_tokens: 4096,
                  tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 6 }] as any,
                  system: ALPHA_FUSION_SYSTEM,
                  messages: [{ role: "user", content: userBrief }],
                });
              } catch {
                mode = "knowledge_only";
                response = await anthropic.messages.create({
                  model: "claude_opus_4_7",
                  max_tokens: 4096,
                  system: ALPHA_FUSION_SYSTEM,
                  messages: [{ role: "user", content: userBrief + "\n\n(Note: live web search unavailable.)" }],
                });
              }
              const text = response.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n\n");
              return { text, mode, structured: tryParseJson(text) };
            } catch (e: any) {
              throw new Error(e?.message ?? "claude call failed");
            }
          })()
        : Promise.reject(new Error("ANTHROPIC_API_KEY not configured"));

      const gptPromise = hasOpenAiKey
        ? (async () => {
            try {
              const openai = new OpenAI();
              const r: any = await openai.chat.completions.create({
                model: "gpt-4o",
                messages: [
                  { role: "system", content: ALPHA_FUSION_SYSTEM },
                  { role: "user", content: userBrief },
                ],
                response_format: { type: "json_object" },
                temperature: 0.4,
              });
              const text = r.choices?.[0]?.message?.content ?? "";
              return { text, structured: tryParseJson(text) };
            } catch (e: any) {
              throw new Error(e?.message ?? "gpt call failed");
            }
          })()
        : Promise.reject(new Error("OPENAI_API_KEY not configured"));

      const sonarPromise = hasPerplexityKey
        ? (async () => {
            try {
              // Perplexity Sonar is OpenAI-compatible. Use the OpenAI client pointed at api.perplexity.ai.
              const sonar = new OpenAI({
                apiKey: process.env.PERPLEXITY_API_KEY!,
                baseURL: "https://api.perplexity.ai",
              });
              const r: any = await sonar.chat.completions.create({
                model: "sonar-pro",
                messages: [
                  { role: "system", content: ALPHA_FUSION_SYSTEM },
                  { role: "user", content: userBrief },
                ],
                temperature: 0.4,
              });
              const text = r.choices?.[0]?.message?.content ?? "";
              return { text, structured: tryParseJson(text) };
            } catch (e: any) {
              throw new Error(e?.message ?? "sonar call failed");
            }
          })()
        : Promise.reject(new Error("PERPLEXITY_API_KEY not configured"));

      const [claudeResult, gptResult, sonarResult] = await Promise.allSettled([claudePromise, gptPromise, sonarPromise]);

      // Pick the first provider whose answer yields a USABLE descriptive brief (sanitizeBrief non-null),
      // not merely parseable JSON: provider and mode then always describe the text on the card.
      // Priority: Claude (best reasoning + web search) → Sonar (built-in grounding) → GPT.
      // None usable: the rules-based brief, labelled deterministic with provider "none".
      const picks: Array<{ provider: "claude" | "sonar" | "gpt"; r: PromiseSettledResult<any>; mode: (v: any) => "with_search" | "knowledge_only" }> = [
        { provider: "claude", r: claudeResult, mode: (v) => v.mode },
        { provider: "sonar", r: sonarResult, mode: () => "with_search" }, // Sonar is grounded by default
        { provider: "gpt", r: gptResult, mode: () => "knowledge_only" },
      ];
      let provider: "claude" | "gpt" | "sonar" | "none" = "none";
      let mode: "with_search" | "knowledge_only" | "deterministic" = "deterministic";
      let descriptive: ReturnType<typeof sanitizeBrief> = null;
      for (const p of picks) {
        if (p.r.status !== "fulfilled") continue;
        const d = sanitizeBrief(p.r.value.structured);
        if (!d) continue;
        descriptive = d; provider = p.provider; mode = p.mode(p.r.value);
        break;
      }
      res.json({
        brief: descriptive ? renderBriefMarkdown(descriptive) : deterministic,
        mode,
        deterministic,
        // NEW fields — the upgraded fusion engine output
        provider,
        structured: descriptive,         // descriptive fields only (shared/alphaBrief.ts); null when no LLM returned usable JSON
        fusion: fusionCtx,               // raw fusion context (for the email composer + UI)
        market: fusionCtx?.market ?? null, // the desk's one label, today's and the week's levels, path and record (shared/alphaMarket.ts)
        llmEnhancersEnabled: { claude: hasAnthropicKey, gpt: hasOpenAiKey, sonar: hasPerplexityKey },
        // Diagnostics
        claude: claudeResult.status === "fulfilled" ? claudeResult.value.text : null,
        gpt: gptResult.status === "fulfilled" ? gptResult.value.text : null,
        sonar: sonarResult.status === "fulfilled" ? sonarResult.value.text : null,
        errors: {
          claude: claudeResult.status === "rejected" ? String((claudeResult as any).reason?.message ?? claudeResult.reason) : null,
          gpt: gptResult.status === "rejected" ? String((gptResult as any).reason?.message ?? gptResult.reason) : null,
          sonar: sonarResult.status === "rejected" ? String((sonarResult as any).reason?.message ?? sonarResult.reason) : null,
        },
      });
    } catch (err: any) {
      console.error("[alpha-brief]", err?.message);
      res.status(500).json({ error: err?.message ?? "ALPHA brief failed" });
    }
  }));

  // ---- /api/alpha-brief/email — returns rendered email body + subject ----
  // Convenience for the cron: one HTTP call that does the full pipeline (deterministic
  // + fusion + LLM + email render). The cron sends the body directly via send_notification.
  app.post("/api/alpha-brief/email", async (req, res) => {
    try {
      const { newsItems = [] } = req.body || {};
      const items = Array.isArray(newsItems) ? newsItems : [];

      const deterministic = buildDeterministicAlphaBrief(items);
      const fusionCtx = await buildFusionContext(items).catch(() => null);

      // Reuse the same LLM dispatch logic by POSTing to ourselves via local fetch.
      // Cheaper to inline, but this preserves the single source of truth.
      const r = await internalFetch("/api/alpha-brief", {
        method: "POST",
        body: { newsItems: items },
      });
      const payload = r.ok ? await r.json() : { deterministic, fusion: fusionCtx, structured: null, provider: "none" };

      const { subject, body } = composeAlphaEmail(payload);
      res.json({ subject, body, provider: payload.provider, hasLLM: payload.provider !== "none", warnings: fusionCtx?.warnings ?? [] });
    } catch (err: any) {
      console.error("[alpha-brief/email]", err?.message);
      res.status(500).json({ error: err?.message ?? "alpha brief email failed" });
    }
  });

  // ---- Earnings calendar — weekly + monthly ----
  app.get("/api/earnings", async (req, res) => {
    try {
      const horizon = String(req.query.horizon ?? "weekly").toLowerCase() === "monthly" ? "monthly" : "weekly";
      const out = await getEarnings(horizon);
      res.json(out);
    } catch (err: any) {
      console.error("[earnings]", err?.message);
      res.status(500).json({ error: err?.message ?? "earnings fetch failed" });
    }
  });

  // ---- Heatseeker user-editable sticky levels (server-persisted, NO localStorage) ----
  app.get("/api/heatseeker/levels", internalRoute("/api/heatseeker/levels", async (_req, res) => {
    try {
      const { readLevels } = await import("./heatseekerLevels");
      const out = await readLevels();
      res.json(out);
    } catch (e: any) {
      res.status(500).json({ error: e?.message ?? "failed to read heatseeker levels" });
    }
  }));
  app.post("/api/heatseeker/levels", async (req, res) => {
    try {
      const { writeLevels, sanitizeLevels } = await import("./heatseekerLevels");
      const body = req.body;
      const list = Array.isArray(body) ? body : (body?.levels ?? []);
      const sanitized = sanitizeLevels(list);
      const out = await writeLevels(sanitized);
      res.json(out);
    } catch (e: any) {
      res.status(500).json({ error: e?.message ?? "failed to save heatseeker levels" });
    }
  });

  // ---- Earnings IV implied move (ATM straddle pricing) ----
  // Returns ±$ expected move and percent for next post-earnings expiry.
  // Cached 10 min per ticker. NEVER blocks earnings render — UI calls this lazily per row.
  const _ivMoveCache = new Map<string, { ts: number; data: any }>();
  app.get("/api/earnings-iv", async (req, res) => {
    const ticker = String(req.query.ticker ?? "").trim().toUpperCase();
    if (!ticker || !/^[A-Z.\-]{1,8}$/.test(ticker)) {
      return res.status(400).json({ error: "invalid ticker" });
    }
    // Optional earnings date + timing: the straddle must be on an expiry that
    // settles after the market reacts (impliedScenario.pickEarningsExpiry).
    // Without them the old rule (earliest expiry) is kept and labelled.
    const afterRaw = String(req.query.after ?? "").trim();
    const after = /^\d{4}-\d{2}-\d{2}$/.test(afterRaw) ? afterRaw : null;
    const timing = String(req.query.timing ?? "").trim().toUpperCase().slice(0, 4);
    const cacheKey = `${ticker}|${after ?? ""}|${timing}`;
    const cached = _ivMoveCache.get(cacheKey);
    const now = Date.now();
    if (cached && (now - cached.ts) < 10 * 60_000) {
      return res.json(cached.data);
    }
    try {
      // Chain window long enough to list the first post-earnings expiry.
      const daysToEvent = after ? Math.ceil((Date.parse(after + "T00:00:00Z") - now) / 86_400_000) : 0;
      const windowDays = Math.min(60, Math.max(14, daysToEvent + 10));
      const chain: any = await schwabGetOptionChain(ticker, windowDays);
      if (!chain || chain.error || (!chain.callExpDateMap && !chain.putExpDateMap)) {
        const out = { ticker, impliedMove: null, impliedMovePct: null, expiry: null, source: null };
        _ivMoveCache.set(cacheKey, { ts: now, data: out });
        return res.json(out);
      }
      const spot = chain.underlying?.last ?? chain.underlying?.bid ?? null;
      if (!spot || spot <= 0) {
        const out = { ticker, impliedMove: null, impliedMovePct: null, expiry: null, source: chain.source ?? null };
        _ivMoveCache.set(cacheKey, { ts: now, data: out });
        return res.json(out);
      }
      // Find earliest expiry with valid ATM quotes
      const callMap = chain.callExpDateMap ?? {};
      const putMap = chain.putExpDateMap ?? {};
      let expiryKeys = Array.from(new Set([...Object.keys(callMap), ...Object.keys(putMap)])).sort();
      if (after) {
        // Only expiries that include the earnings reaction, earliest first.
        const first = pickEarningsExpiry(expiryKeys, after, timing);
        expiryKeys = first ? expiryKeys.filter((k) => k.slice(0, 10) >= first) : [];
      }
      let pickedExpiry: string | null = null;
      let straddle: number | null = null;
      for (const expKey of expiryKeys) {
        const calls = callMap[expKey] ?? {};
        const puts = putMap[expKey] ?? {};
        const strikes = Array.from(new Set([...Object.keys(calls), ...Object.keys(puts)]))
          .map((s) => Number(s))
          .filter((n) => Number.isFinite(n) && n > 0)
          .sort((a, b) => Math.abs(a - spot) - Math.abs(b - spot));
        if (!strikes.length) continue;
        const atm = strikes[0];
        const callArr = calls[String(atm)] ?? calls[atm.toFixed(1)] ?? [];
        const putArr = puts[String(atm)] ?? puts[atm.toFixed(1)] ?? [];
        const c = callArr[0];
        const p = putArr[0];
        const cMid = c ? (typeof c.mark === "number" ? c.mark : ((c.bid ?? 0) + (c.ask ?? 0)) / 2) : null;
        const pMid = p ? (typeof p.mark === "number" ? p.mark : ((p.bid ?? 0) + (p.ask ?? 0)) / 2) : null;
        if (cMid != null && pMid != null && cMid > 0 && pMid > 0) {
          straddle = cMid + pMid;
          pickedExpiry = expKey.split(":")[0]; // strip DTE suffix
          break;
        }
      }
      const out = straddle != null && pickedExpiry
        ? {
            ticker,
            // $ per share: ATM call mid + put mid on that expiry (the
            // straddle ~ expected absolute move to expiry, ~0.8 sigma).
            impliedMove: Number(straddle.toFixed(2)),
            impliedMovePct: Number(((straddle / spot) * 100).toFixed(2)),
            expiry: pickedExpiry,
            source: chain.source ?? null,
            earningsDate: after,
            expiryRule: after ? "first expiry after the earnings reaction" : "earliest expiry (no earnings date given)",
          }
        : { ticker, impliedMove: null, impliedMovePct: null, expiry: null, source: chain.source ?? null, earningsDate: after };
      _ivMoveCache.set(cacheKey, { ts: now, data: out });
      res.json(out);
    } catch (err: any) {
      console.error("[earnings-iv]", ticker, err?.message);
      if (sendIfUnavailable(res, err)) return;
      res.status(500).json({ error: err?.message ?? "earnings iv fetch failed" });
    }
  });

  // ===== Tier-1/2 advancement modules =====

  // ---- CLV Tracker ----
  app.get("/api/clv/trades", async (req, res) => {
    try {
      const { listTrades } = await import("./clvTracker");
      const limit = Math.min(parseInt(String(req.query.limit ?? "100"), 10) || 100, 500);
      const symbol = req.query.symbol ? String(req.query.symbol) : undefined;
      const gradedOnly = String(req.query.gradedOnly ?? "") === "1";
      res.json({ trades: listTrades({ limit, symbol, gradedOnly }) });
    } catch (e: any) {
      res.status(500).json({ error: e?.message ?? "clv list failed" });
    }
  });
  app.post("/api/clv/trades", async (req, res) => {
    try {
      const { logTrade } = await import("./clvTracker");
      const body = req.body ?? {};
      const required = ["symbol", "side", "instrument", "qty", "entryPrice"];
      for (const k of required) {
        if (body[k] == null || body[k] === "") {
          return res.status(400).json({ error: `missing field: ${k}` });
        }
      }
      const trade = logTrade({
        symbol: String(body.symbol).toUpperCase(),
        side: body.side === "SELL" ? "SELL" : "BUY",
        instrument: body.instrument === "OPTION" ? "OPTION" : "EQUITY",
        qty: Number(body.qty),
        entryPrice: Number(body.entryPrice),
        occ: body.occ ? String(body.occ) : undefined,
        strike: body.strike != null ? Number(body.strike) : undefined,
        optType: body.optType === "P" ? "P" : body.optType === "C" ? "C" : undefined,
        expiry: body.expiry ? String(body.expiry) : undefined,
        midAtEntry: body.midAtEntry != null ? Number(body.midAtEntry) : undefined,
        signalSource: body.signalSource ? String(body.signalSource) : undefined,
        notes: body.notes ? String(body.notes) : undefined,
      });
      res.json({ trade });
    } catch (e: any) {
      res.status(500).json({ error: e?.message ?? "clv log failed" });
    }
  });
  app.delete("/api/clv/trades/:id", async (req, res) => {
    try {
      const { deleteTrade } = await import("./clvTracker");
      const ok = deleteTrade(String(req.params.id));
      res.json({ ok });
    } catch (e: any) {
      res.status(500).json({ error: e?.message ?? "clv delete failed" });
    }
  });
  app.post("/api/clv/trades/:id/exit", async (req, res) => {
    try {
      const { logExit } = await import("./clvTracker");
      const exitPrice = Number(req.body?.exitPrice);
      if (!Number.isFinite(exitPrice)) return res.status(400).json({ error: "exitPrice required" });
      const trade = logExit(String(req.params.id), exitPrice);
      res.json({ trade });
    } catch (e: any) {
      res.status(500).json({ error: e?.message ?? "clv exit failed" });
    }
  });
  app.post("/api/clv/trades/:id/grade", async (req, res) => {
    try {
      const { gradeTrade } = await import("./clvTracker");
      const trade = await gradeTrade(String(req.params.id));
      res.json({ trade });
    } catch (e: any) {
      res.status(500).json({ error: e?.message ?? "clv grade failed" });
    }
  });
  app.post("/api/clv/grade-all", async (_req, res) => {
    try {
      const { gradePending } = await import("./clvTracker");
      const out = await gradePending();
      res.json(out);
    } catch (e: any) {
      res.status(500).json({ error: e?.message ?? "clv grade-all failed" });
    }
  });
  app.get("/api/clv/summary", async (_req, res) => {
    try {
      const { getClvSummary } = await import("./clvTracker");
      res.json(getClvSummary());
    } catch (e: any) {
      res.status(500).json({ error: e?.message ?? "clv summary failed" });
    }
  });

  // ---- IV/RV ----
  app.get("/api/iv-rv", internalRoute("/api/iv-rv", async (req, res) => {
    try {
      const { computeIvRvSnapshot } = await import("./ivRv");
      const sym = String(req.query.symbol ?? "SPY").toUpperCase();
      const snap = await computeIvRvSnapshot(sym);
      res.json(snap);
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: e?.message ?? "iv-rv failed" });
    }
  }));

  // ---- Full gamma curve ----
  app.get("/api/gamma-curve", internalRoute("/api/gamma-curve", async (req, res) => {
    try {
      const { buildGammaCurve } = await import("./gammaCurve");
      const sym = String(req.query.symbol ?? "SPY").toUpperCase();
      const out = await buildGammaCurve(sym);
      res.json(out);
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: e?.message ?? "gamma-curve failed" });
    }
  }));

  // ---- Cross-asset confirmation matrix ----
  // Unusual volume per contract with its five-minute build (Signals flow alerts).
  app.get("/api/flow/contract-alerts", async (req, res) => {
    try {
      const raw = String(req.query.symbol ?? "$SPX").toUpperCase();
      const INDEX: Record<string, string> = { SPX: "$SPX", "^GSPC": "$SPX", "^SPX": "$SPX", NDX: "$NDX", RUT: "$RUT", VIX: "$VIX" };
      const { contractAlerts } = await import("./contractVolume");
      res.json(contractAlerts(INDEX[raw] ?? raw));
    } catch (e: any) {
      res.status(500).json({ error: e?.message ?? "contract alerts failed" });
    }
  });

  // What last session's busy contracts did to open interest by the next morning (Chart tab).
  app.get("/api/flow/oi-follow", async (req, res) => {
    try {
      const raw = String(req.query.symbol ?? "SPY").toUpperCase();
      const INDEX: Record<string, string> = { SPX: "$SPX", "^GSPC": "$SPX", "^SPX": "$SPX", NDX: "$NDX", RUT: "$RUT", VIX: "$VIX" };
      const { oiFollowThrough } = await import("./contractVolume");
      res.json(oiFollowThrough(INDEX[raw] ?? raw));
    } catch (e: any) {
      res.status(500).json({ error: e?.message ?? "open interest follow-through failed" });
    }
  });

  app.get("/api/cross-asset", internalRoute("/api/cross-asset", async (_req, res) => {
    try {
      const { buildCrossAssetMatrix } = await import("./crossAsset");
      res.json(buildCrossAssetMatrix());
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: e?.message ?? "cross-asset failed" });
    }
  }));

  // ---- Skew engine ----
  app.get("/api/skew", internalRoute("/api/skew", async (req, res) => {
    try {
      const { computeSkew } = await import("./skewEngine");
      const sym = String(req.query.symbol ?? "SPY").toUpperCase();
      const out = await computeSkew(sym);
      res.json(out);
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: e?.message ?? "skew failed" });
    }
  }));

  // ---- FRED macro ----
  app.get("/api/fred", async (_req, res) => {
    try {
      const { getFredSnapshot } = await import("./fredClient");
      res.json({ series: getFredSnapshot() });
    } catch (e: any) {
      res.status(500).json({ error: e?.message ?? "fred failed" });
    }
  });
  app.post("/api/fred/refresh", async (_req, res) => {
    try {
      const { refreshAll } = await import("./fredClient");
      res.json(await refreshAll());
    } catch (e: any) {
      res.status(500).json({ error: e?.message ?? "fred refresh failed" });
    }
  });

  // ---- COT ----
  app.get("/api/cot", async (_req, res) => {
    try {
      const { getCotSnapshot } = await import("./cotClient");
      res.json({ markets: getCotSnapshot() });
    } catch (e: any) {
      res.status(500).json({ error: e?.message ?? "cot failed" });
    }
  });
  app.post("/api/cot/refresh", async (_req, res) => {
    try {
      const { refreshAllCot } = await import("./cotClient");
      res.json(await refreshAllCot());
    } catch (e: any) {
      res.status(500).json({ error: e?.message ?? "cot refresh failed" });
    }
  });

  // ---- Anomaly + drift ----
  app.get("/api/anomaly", async (_req, res) => {
    try {
      const { scoreAnomalyToday, computeDrift } = await import("./anomalyDetector");
      res.json({ anomaly: scoreAnomalyToday(), drift: computeDrift() });
    } catch (e: any) {
      res.status(500).json({ error: e?.message ?? "anomaly failed" });
    }
  });

  // ---- Signal backtest ----
  app.post("/api/backtest/run", async (req, res) => {
    try {
      const { runSignal } = await import("./signalBacktest");
      const spec = req.body?.spec;
      if (!spec || !spec.kind || !spec.symbol) {
        return res.status(400).json({ error: "spec.kind and spec.symbol required" });
      }
      const costBps = Number(req.body?.costBps);
      const out = runSignal(spec, Number.isFinite(costBps) && costBps >= 0 ? costBps : undefined);
      res.json(out);
    } catch (e: any) {
      res.status(500).json({ error: e?.message ?? "backtest failed" });
    }
  });
  app.get("/api/backtest/symbols", async (_req, res) => {
    try {
      const { listAvailableSymbols } = await import("./signalBacktest");
      res.json({ symbols: listAvailableSymbols() });
    } catch (e: any) {
      res.status(500).json({ error: e?.message ?? "symbols failed" });
    }
  });

  // ---- Edge Lab AI brief ----
  // GET /api/edgelab/brief?panel=<name>[&symbol=SPY]
  // POST /api/edgelab/brief (body: { panel, symbol?, extra? }) for backtest run context
  const briefHandler = async (req: any, res: any) => {
    try {
      const { generateEdgeBrief } = await import("./edgeLabBrief");
      const panel = String(req.query.panel || req.body?.panel || "").toLowerCase();
      const symbol = req.query.symbol ? String(req.query.symbol).toUpperCase() : (req.body?.symbol ?? null);
      const extra = req.body?.extra ?? null;
      const valid = ["clv", "iv-rv", "gamma-curve", "cross-asset", "skew", "macro-flow", "anomaly", "backtest", "edge-synthesis"];
      if (!valid.includes(panel)) {
        return res.status(400).json({ error: `panel must be one of ${valid.join(", ")}` });
      }
      const brief = await generateEdgeBrief(panel as any, symbol, extra);
      res.json(brief);
    } catch (e: any) {
      res.status(500).json({ error: e?.message ?? "brief failed" });
    }
  };
  app.get("/api/edgelab/brief", briefHandler);
  app.post("/api/edgelab/brief", briefHandler);

  // ---- Edge briefing: fused daily/weekly preview across regime, cross-asset, playbook, news, models, levels ----
  app.get("/api/edgelab/briefing", internalRoute("/api/edgelab/briefing", async (req, res) => {
    try {
      const symbol = String(req.query.symbol ?? "SPY").toUpperCase();
      const { buildBriefing } = await import("./edgeBriefing");
      const payload = await buildBriefing(symbol);
      res.json(payload);
    } catch (e: any) {
      res.status(500).json({ error: e?.message ?? "briefing failed" });
    }
  }));

  // ---- Enhanced gamma levels: computed + user weekly targets ----
  // Augments the existing /api/gamma-levels with vanna/charm/vomma/zomma user targets.
  app.get("/api/gamma-levels-enhanced", internalRoute("/api/gamma-levels-enhanced", async (req, res) => {
    try {
      const symbol = String(req.query.symbol || "SPY").trim().toUpperCase();
      if (symbol !== "SPY" && symbol !== "^GSPC" && symbol !== "SPX") {
        return res.json({ symbol, supported: false, levels: null });
      }
      const snap = await getOrBuild(false);
      const g = snap.gamma;
      const spxNow = snap.spy.price ?? g.spot; // Use SPY price units to match computed chain levels
      const enhanced = buildGammaLevelsEnhanced(g, spxNow, { chainAsOf: snap.gammaAsOf ?? null, stale: !!(snap.gammaStale || snap.stale) });
      res.json({ symbol: "SPY", supported: true, enhanced, asOf: snap.capturedAt, chainAsOf: snap.gammaAsOf ?? null, chainStale: !!(snap.gammaStale || snap.stale), chainMaxAgeMs: maxServeAgeMs("chains") });
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to build enhanced gamma levels" });
    }
  }));

  // Background refresh cadence for voices (X-aware).
  // 10 handles × ~10 tweets per refresh ≈ up to 10 reads/handle + 10 user lookups
  // (cached 14d). With 15-min cache = 4/hr * 24 * 30 = 2880 refreshes/month.
  // But since_id incremental + empty windows keep actual read count well below
  // the 10k/mo limit on Basic. Warm the cache on boot.
  (async () => {
    try {
      const [{ voices, items }, snap] = await Promise.all([
        fetchAllVoices(),
        getOrBuild(false).catch(() => null),
      ]);
      const liveMetrics = liveMetricsFromSnapshot(snap);
      for (const it of items) factCheckItem(it, factCheckMetrics(liveMetrics));
      voicesCache = {
        at: Date.now(),
        data: {
          voices, items, liveMetrics,
          liveMetricsState: snap ? "ok" : "unavailable",
          xEnabled: xEnabled(),
          voicesBias: computeVoicesBias(items),
          capturedAt: Math.floor(Date.now() / 1000),
        },
      };
      console.log(`[voices] warmed cache: ${items.length} items, X ${xEnabled() ? "enabled" : "disabled"}`);
    } catch (e: any) {
      console.warn("[voices] warmup failed:", e?.message || e);
    }
  })();


  // ─── Schwab OAuth endpoints ───────────────────────────────────────────────

  // ─── Plain-English headlines (per-tab synthesis) ────────────────────────

  const headlineCache = new Map<string, { at: number; value: unknown }>();
  app.get("/api/headline", async (req, res) => {
    try {
      const tab = String(req.query.tab || "global").toLowerCase();
      const allowed = ["signals", "chart", "models", "heatseeker", "tradedesk", "regime", "cosmos", "news", "voices", "takefive", "global"];
      if (!allowed.includes(tab)) {
        return res.status(400).json({ error: `tab must be one of: ${allowed.join(", ")}` });
      }
      // One build per tab per 20 s: every open phone polls this, and Chart and
      // Heatseeker compose the option-chain map for it.
      const hit = headlineCache.get(tab);
      if (hit && Date.now() - hit.at < 20_000) return res.json(hit.value);
      const { buildHeadline } = await import("./headline");
      const port = Number(process.env.PORT || 5000);
      const headline = await buildHeadline({ tab: tab as any, port });
      headlineCache.set(tab, { at: Date.now(), value: headline });
      res.json(headline);
    } catch (e: any) {
      res.status(500).json({ error: String(e?.message || e) });
    }
  });

  // ─── Daily Playbook ────────────────────────────────────────────────────────

  // Server-synthesized 3-path scenario plan for SPY/SPX, additive to ML projection.
  // Locked at 9:00 ET; drift overlay shows live deviation from morning lock.
  app.get("/api/playbook/daily", internalRoute("/api/playbook/daily", async (req, res) => {
    try {
      const symbol = (String(req.query.symbol || "SPY").toUpperCase() === "SPX" ? "SPX" : "SPY") as "SPY" | "SPX";
      const { buildDailyPlaybook } = await import("./dailyPlaybook");
      const pb = await buildDailyPlaybook(symbol);
      res.json(pb);
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: String(e?.message || e) });
    }
  }));

  // The 9:00 ET locked playbook (immutable for the day; null until first lock fires)
  app.get("/api/playbook/daily/locked", async (_req, res) => {
    try {
      const { getLockedPlaybook } = await import("./dailyPlaybook");
      res.json(getLockedPlaybook() ?? { hasLock: false });
    } catch (e: any) {
      res.status(500).json({ error: String(e?.message || e) });
    }
  });

  // Force a lock now (manual override, useful before 9:00 ET on weekends/dev)
  app.post("/api/playbook/daily/lock", async (req, res) => {
    try {
      const symbol = (String(req.body?.symbol || "SPY").toUpperCase() === "SPX" ? "SPX" : "SPY") as "SPY" | "SPX";
      const { lockPlaybookAtOpen } = await import("./dailyPlaybook");
      const pb = await lockPlaybookAtOpen(symbol);
      res.json(pb);
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: String(e?.message || e) });
    }
  });

  // Live drift vs the morning lock (probability shifts, trigger hits, vol expansion)
  app.get("/api/playbook/daily/drift", async (req, res) => {
    try {
      const symbol = (String(req.query.symbol || "SPY").toUpperCase() === "SPX" ? "SPX" : "SPY") as "SPY" | "SPX";
      const { getDriftFromLocked } = await import("./dailyPlaybook");
      const drift = await getDriftFromLocked(symbol);
      res.json(drift);
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: String(e?.message || e) });
    }
  });

  // Schwab diagnostics: cache size, request budget, active cooldowns
  app.get("/api/schwab/diag", async (_req, res) => {
    try {
      const { getSchwabDiagnostics, getAccessToken } = await import("./schwab");
      const tokenOk = !!(await getAccessToken());
      const diag = getSchwabDiagnostics();
      res.json({ tokenOk, ...diag, asOf: Math.floor(Date.now() / 1000) });
    } catch (e: any) {
      res.status(500).json({ error: String(e?.message || e) });
    }
  });

  // Read-only futures probe (docs/ES_FUTURES.md): what Schwab answers for /ES quotes, price history and chains.
  // Run by hand only; behind the /api access gate like every route. Its fetch path is its own
  // (server/schwabFuturesProbe.ts): it reads the cooldown and writes no cooldown, streak or cache.
  app.get("/api/schwab/futures-probe", async (req, res) => {
    try {
      const { runFuturesProbe } = await import("./schwabFuturesProbeLive");
      const reply = await runFuturesProbe(req.query.root);
      res.setHeader("Cache-Control", "no-store");
      res.status(reply.httpStatus).json(reply.body);
    } catch {
      res.status(500).json({ error: "The futures probe could not complete." });
    }
  });

  // Live check of each Schwab API with plain-language results (Settings panel).
  app.get("/api/schwab/selftest", async (_req, res) => {
    try {
      const { schwabSelfTest } = await import("./schwab");
      res.setHeader("Cache-Control", "no-store");
      res.json(await schwabSelfTest());
    } catch {
      res.status(503).json({ error: "Validation could not complete. No market-data approval was issued." });
    }
  });

  // ?return=app: the iOS app asked; the automatic callback then returns to
  // the app's URL scheme (server/index.ts) instead of the website.
  app.get("/api/schwab/auth-url", async (req, res) => {
    if (editionFromEnv() === "demo") {
      return res.status(403).json({ dataState: "unavailable", reason: "This demo runs on simulated sample data; Schwab sign-in is turned off." });
    }
    try {
      const { schwabConfigProblem, isAutomaticCallback, parseReturnTo, schwabRedirectUri } = await import("./schwabOAuth");
      const problem = schwabConfigProblem();
      if (problem) return res.status(503).json({ dataState: "unavailable", reason: problem });
      const { tokenStoreStatus } = await import("./schwabTokenStore");
      if (tokenStoreStatus().mode === "locked") {
        return res.status(503).json({ dataState: "unavailable", reason: "Token storage is locked. Configure protected token encryption before starting Schwab sign-in." });
      }
      const returnTo = parseReturnTo(req.query.return);
      const url = getAuthUrl(returnTo);
      res.setHeader("Cache-Control", "no-store");
      res.json({ url, automatic: isAutomaticCallback(schwabRedirectUri()), returnTo });
    } catch (e: any) {
      res.status(500).json({ message: e?.message ?? "Failed to build auth URL" });
    }
  });

  app.post("/api/schwab/callback", async (req, res) => {
    if (editionFromEnv() === "demo") return res.status(403).json({ message: "Schwab sign-in is disabled in this sample-data preview." });
    try {
      const { redirectedUrl, state } = req.body ?? {};
      const { parseSchwabCallback } = await import("../shared/schwabCallback");
      const { consumeOAuthState, isAutomaticCallback, schwabRedirectUri } = await import("./schwabOAuth");
      if (isAutomaticCallback(schwabRedirectUri())) {
        return res.status(400).json({ message: "This server uses automatic sign-in. Return from Schwab and check connection; do not paste a saved code." });
      }
      if (typeof redirectedUrl !== "string" || typeof state !== "string") {
        return res.status(400).json({ message: "Start a new Schwab sign-in and use its fresh callback." });
      }
      let parsed: { code: string; state: string };
      try {
        parsed = parseSchwabCallback(redirectedUrl, state, schwabRedirectUri());
      } catch {
        return res.status(400).json({ message: "Callback does not match this sign-in. Use the fresh callback from the latest login link." });
      }
      // Consume before awaiting: duplicate taps cannot exchange the code twice.
      if (!consumeOAuthState(parsed.state)) {
        return res.status(400).json({ message: "This sign-in has expired or was already submitted. Start a new Schwab sign-in." });
      }
      const result = await exchangeCodeForTokens(parsed.code);
      if (!result.ok) return res.status(400).json({ message: "Schwab did not complete the exchange. Start a fresh sign-in; if it repeats, check server callback and app configuration." });
      res.setHeader("Cache-Control", "no-store");
      res.json({ ok: true, status: getSchwabStatus() });
    } catch {
      res.status(500).json({ message: "Connection could not be completed. Check connection status before starting a fresh sign-in." });
    }
  });

  app.get("/api/schwab/status", (_req, res) => {
    try {
      res.json(getSchwabStatus());
    } catch (e: any) {
      res.status(500).json({ message: e?.message ?? "Status check failed" });
    }
  });

  app.post("/api/schwab/disconnect", (_req, res) => {
    if (editionFromEnv() === "demo") return res.status(403).json({ message: "Brokerage changes are disabled in this sample-data preview." });
    try {
      clearTokens();
      res.json({ ok: true });
    } catch (e: any) {
      res.status(500).json({ message: e?.message ?? "Disconnect failed" });
    }
  });

  // ─── Market data endpoints (Schwab-only) ───────────────

  app.get("/api/market/quotes", async (req, res) => {
    try {
      const symbolsParam = String(req.query.symbols || "SPY,VIX");
      const symbols = symbolsParam.split(",").map((s) => s.trim()).filter(Boolean);
      const quotes = await schwabGetQuotes(symbols);
      const source = quotes.length > 0 ? quotes[0].source : "schwab";
      res.json({ quotes, source, asOf: Date.now() });
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Quotes fetch failed" });
    }
  });

  app.get("/api/market/price-history/:symbol", async (req, res) => {
    try {
      const symbol = String(req.params.symbol).toUpperCase();
      const periodType = (req.query.periodType as any) || "year";
      const period = parseInt(String(req.query.period || "1"));
      const frequencyType = (req.query.frequencyType as any) || "daily";
      const frequency = parseInt(String(req.query.frequency || "1"));
      const data = await schwabGetPriceHistory(symbol, periodType, period, frequencyType, frequency);
      res.json(data);
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Price history failed" });
    }
  });

  const _optionChainLastGood = new Map<string, { at: number; data: any }>();
  app.get("/api/market/option-chain/:symbol", async (req, res) => {
    try {
      const rawParam = String(req.params.symbol).toUpperCase();
      // Schwab expects "$SPX" (not "SPX" or "$SPX.X") for the cash index option chain.
      const symbol =
        rawParam === "SPX" || rawParam === "^GSPC" || rawParam === "$SPX.X"
          ? "$SPX"
          : rawParam;
      const dte = req.query.dte !== undefined ? parseInt(String(req.query.dte)) : undefined;
      // A multi-day $SPX chain in one request is too large and Schwab answers 502
      // (shown as "not connected" downstream). The ladder splits it by expiry.
      const { getOptionChainLadder } = await import("./schwab");
      let chain = dte !== undefined && dte > 2 && symbol.startsWith("$")
        ? await getOptionChainLadder(symbol, dte)
        : await schwabGetOptionChain(symbol, dte);
      if ("error" in chain && dte !== undefined && dte > 2) chain = await schwabGetOptionChain(symbol, 2);
      const key = `${symbol}:${dte ?? "all"}`;
      if ("error" in chain) {
        const last = _optionChainLastGood.get(key);
        if (last) {
          return res.json({ ...last.data, stale: true, staleReason: `${chain.reason ?? chain.error}; last good chain ${Math.round((Date.now() - last.at) / 60000)} min old` });
        }
        return res.status(503).json({ ...chain, dataState: chain.dataState ?? "unavailable", reason: chain.reason ?? chain.error });
      }
      // Augment with computed GEX levels
      const gex = computeGEXFromChain(chain);
      const body = { ...chain, gex };
      _optionChainLastGood.set(key, { at: Date.now(), data: body });
      res.json(body);
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Option chain fetch failed" });
    }
  });

  // ─── Chain Audit: 10 institutional computations ─────────────────────────────
  // In-memory 30-second cache keyed by "symbol-dte"
  const chainAuditCache = new Map<string, { at: number; data: any }>();
  const CHAIN_AUDIT_CACHE_MS = 30_000;

  // In-process callers (the Game plan's max pain, server/gamePlan.ts) use this same handler (internalApi.ts).
  app.get("/api/chain-audit", internalRoute("/api/chain-audit", async (req: ExRequest, res: ExResponse) => {
    try {
      const rawSymbol = String(req.query.symbol || "$SPX").trim();
      const dte = req.query.dte !== undefined ? parseInt(String(req.query.dte)) : 60;
      const symbol = rawSymbol.toUpperCase();
      const cacheKey = `${symbol}-${dte}`;

      // Serve from cache if fresh
      const cached = chainAuditCache.get(cacheKey);
      if (cached && Date.now() - cached.at < CHAIN_AUDIT_CACHE_MS) {
        return res.json(cached.data);
      }

      // Fetch chain — Schwab only. No SPY substitute for SPX (a different
      // instrument, scale and multiplier): unavailable instead.
      // A 60-DTE $SPX chain in one request is ~600 KB+ and Schwab answers 502;
      // the ladder splits it into expiry segments and merges them.
      const { getOptionChainLadder } = await import("./schwab");
      let chain = dte > 14 ? await getOptionChainLadder(symbol, dte) : await schwabGetOptionChain(symbol, dte);
      // How many days of expiries were actually read: the ladder's, or the shorter single chain it fell back to.
      let dteRead = dte;
      if ("error" in chain && dte > 14) { chain = await schwabGetOptionChain(symbol, Math.min(dte, 14)); dteRead = Math.min(dte, 14); }
      const usedSymbol = symbol;

      if ("error" in chain) {
        // Last good audit beats a blank panel; it is labeled with its real age.
        if (cached) {
          return res.json({ ...cached.data, stale: true, staleAgeSec: Math.round((Date.now() - cached.at) / 1000), staleReason: chain.reason ?? chain.error });
        }
        return res.status(503).json({
          error: chain.error,
          dataState: chain.dataState ?? "unavailable",
          message: chain.error === "schwab_required"
            ? "Schwab connection required for chain audit. Please connect Schwab in Settings."
            : `Schwab chain unavailable for ${symbol}: ${chain.reason ?? "no answer"}`,
        });
      }

      const spot = chain.underlying.last ??
        (chain.underlying.bid && chain.underlying.ask
          ? (chain.underlying.bid + chain.underlying.ask) / 2
          : null);

      if (!spot || spot <= 0) {
        return res.status(503).json({
          dataState: "no_spot",
          reason: "Unable to determine underlying spot price from chain data.",
          error: "no_spot",
          message: "Unable to determine underlying spot price from chain data.",
        });
      }

      const audit: any = buildChainAudit(chain, spot);
      // Chain provenance for the age chip (additive fields).
      audit.chainSource = "schwab";
      audit.chainAsOfMs = chain.asOfMs;
      audit.chainStale = chain.stale;
      (audit as any).oiState = chain.oiState ?? null;
      audit.dteRead = dteRead;
      audit.chainCoverage = chain.strikeCoverage
        ? { belowPct: chain.strikeCoverage.belowPct, abovePct: chain.strikeCoverage.abovePct, complete: chain.strikeCoverage.complete }
        : null;

      // KILLBOX snapshot write — fire-and-forget. Persist per-strike greek
      // exposure so the time-series gradient heatmap has history to render.
      // Never let a DB failure (or empty chain) break the audit response.
      try {
        // History rows only from a chain fetched for this call (never a re-served one).
        // No OI-weighted history from an all-zero-OI chain (Schwab weekends).
        if (audit.dataQuality !== "minimal" && !chain.stale && chain.oiState?.source !== "none") {
          const ts = Date.now();
          const rows: GreekSnapshotRow[] = [];
          for (const p of audit.vanna.profile) {
            if (Number.isFinite(p.vannaExposure)) rows.push({ symbol: usedSymbol, spot, strike: p.strike, greekType: "vanna", exposure: p.vannaExposure });
          }
          for (const p of audit.charm.profile) {
            if (Number.isFinite(p.charmExposure)) rows.push({ symbol: usedSymbol, spot, strike: p.strike, greekType: "charm", exposure: p.charmExposure });
          }
          for (const p of audit.vomma.profile) {
            if (Number.isFinite(p.vommaExposure)) rows.push({ symbol: usedSymbol, spot, strike: p.strike, greekType: "vomma", exposure: p.vommaExposure });
          }
          for (const p of audit.zomma.profile) {
            if (Number.isFinite(p.zommaExposure)) rows.push({ symbol: usedSymbol, spot, strike: p.strike, greekType: "zomma", exposure: p.zommaExposure });
          }
          // Per-strike net GEX (separate compute — not part of the audit shape).
          const gexProfile = computeGEXFromChain(chain).profile;
          for (const p of gexProfile) {
            if (Number.isFinite(p.netGex)) rows.push({ symbol: usedSymbol, spot, strike: p.strike, greekType: "gex", exposure: p.netGex });
          }
          if (rows.length > 0) insertGreekSnapshot(ts, rows);
        }
      } catch (e: any) {
        console.warn(`[killbox] snapshot write failed: ${e?.message ?? e}`);
      }

      const payload = {
        symbol: usedSymbol,
        requestedSymbol: symbol,
        spot,
        // Data time: when Schwab produced the chain (was the time of this call).
        asOf: chain.asOfMs,
        chainAsOfMs: chain.asOfMs,
        chainStale: chain.stale,
        chainLastSession: chain.lastSession === true,
        chainMaxAgeMs: chain.maxAgeMs,
        chainSource: "schwab" as const,
        audit,
      };

      chainAuditCache.set(cacheKey, { at: Date.now(), data: payload });
      res.json(payload);
    } catch (e: any) {
      console.error("[chain-audit]", e?.message);
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: "internal", message: e?.message ?? "Chain audit failed" });
    }
  }));

  // ─── KILLBOX: time-series greek-gradient heatmap ────────────────────────────
  // Reads the rolling snapshot table written by the chain-audit route above.
  app.get("/api/killbox/gradient", (req, res) => {
    try {
      const symbol = String(req.query.symbol || "SPY").trim().toUpperCase() || "SPY";
      const greekRaw = String(req.query.greek || "charm").trim().toLowerCase();
      const allowed = ["vanna", "charm", "vomma", "zomma", "gex"] as const;
      const greek = (allowed as readonly string[]).includes(greekRaw)
        ? (greekRaw as (typeof allowed)[number])
        : "charm";
      const hoursReq = Number(req.query.hours);
      const hours = Number.isFinite(hoursReq) ? Math.min(Math.max(hoursReq, 0.25), 6) : 2;
      const sinceMs = Date.now() - hours * 60 * 60 * 1000;

      const points = fetchGradient(symbol, greek, sinceMs);
      const stats = {
        count: points.length,
        oldestTs: points.length > 0 ? points[0].ts : null,
        newestTs: points.length > 0 ? points[points.length - 1].ts : null,
      };
      res.json({ symbol, greek, hours, points, stats });
    } catch (e: any) {
      console.error("[killbox/gradient]", e?.message);
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: "internal", message: e?.message ?? "Killbox gradient failed" });
    }
  });

  // ─── REGIME HEADLINE: one-sentence read on current market state ─────────────
  // Pulls VIX term structure ($VIX9D, $VIX, $VIX3M) + live Net GEX via Schwab.
  // Computes:
  //   - termSlope = (VIX3M - VIX9D) / VIX  → contango (+) vs backwardation (−)
  //   - netGexShare = current Net GEX / total |GEX|  → dealer regime intensity
  //   - gexTrend24h = slope of last-N GEX snapshots (sign + magnitude)
  //   - week = SPY over its last five completed sessions
  // The state comes from the rules in shared/marketState.ts; every tab prints the label of this one reply.
  app.get("/api/regime/headline", internalRoute("/api/regime/headline", async (_req: ExRequest, res: ExResponse) => {
    try {
      const { getOptionChainLadder } = await import("./schwab");
      const { getQuote } = await import("./sources");

      // 1) VIX term structure — Schwab cash indexes via getQuote (returns {last, prev})
      const [v9d, v, v3m, vv] = await Promise.all([
        getQuote("^VIX9D"),
        getQuote("^VIX"),
        getQuote("^VIX3M"),
        getQuote("^VVIX"),
      ]);
      const vix9d = v9d.last;
      const vix = v.last;
      const vix3m = v3m.last;
      const vvix = vv.last;
      const vixChg = (v.last != null && v.prev != null && v.prev > 0)
        ? ((v.last - v.prev) / v.prev) * 100
        : null;

      // 2) Term-structure slope: (VIX3M - VIX9D) / VIX
      const term = termOf(vix9d, vix, vix3m);
      const termSlope = term.slope, termState = term.state;

      // 3) Live Net GEX — compute directly from chain (matches /api/killbox/forward)
      let netGex = 0;
      let totalAbsGex = 0;
      let gexRegime: "long_gamma" | "short_gamma" | "unknown" = "unknown";
      let gexShare = 0;
      let spot: number | null = null;
      let weightMode: "oi" | "volume" | "hybrid" = "oi";
      try {
        // 0-30 DTE from the shared chain ladder ([0-2] [3-7] [8-30]), the
        // same cached segments the Models horizons use (round 3, N1-1).
        const chain = await getOptionChainLadder("$SPX", 30);
        if (!("error" in chain)) {
          spot = chain.underlying.last ?? null;
          const pricedAtMs = chainPricingClock(chain.receivedAtMs); // one clock on every tab (server/pricingClock.ts)
          let totalOI = 0, totalVol = 0;
          const sides: Array<{ side: "C" | "P"; map: any }> = [
            { side: "C", map: chain.callExpDateMap },
            { side: "P", map: chain.putExpDateMap },
          ];
          for (const { map } of sides) {
            for (const ek of Object.keys(map || {})) {
              for (const sk of Object.keys(map[ek] || {})) {
                for (const c of map[ek][sk] || []) {
                  totalOI += (c.openInterest || 0);
                  totalVol += (c.totalVolume || 0);
                }
              }
            }
          }
          const useVolume = totalOI < 1000 && totalVol > 1000;
          weightMode = useVolume ? "volume" : (totalOI > 0 && totalVol > totalOI * 5 ? "hybrid" : "oi");
          if (spot && spot > 0) {
            for (const { side, map } of sides) {
              for (const ek of Object.keys(map || {})) {
                for (const sk of Object.keys(map[ek] || {})) {
                  for (const c of map[ek][sk] || []) {
                    const oi = c.openInterest || 0;
                    const vol = c.totalVolume || 0;
                    if (oi === 0 && vol === 0) continue;
                    // Same gamma basis as /api/killbox/forward: our clock T,
                    // sigma valid for it, Black-Scholes gamma; vendor gamma only
                    // when no sigma and only inside (0, 1] (Schwab sends -999
                    // sentinels when the market is closed). Settled -> skip.
                    const T = contractYears(ek, c, pricedAtMs);
                    if (!(T > 0)) continue;
                    const ivPct = c.volatility || 0;
                    const sigma = ivForClock({
                      vendorIv: ivPct > 0 && ivPct < 500 ? ivPct / 100 : 0,
                      bid: Number(c.bid), ask: Number(c.ask), spot, strike: parseFloat(sk), T, type: side, r: FLIP_RATE, q: FLIP_DIV_YIELD,
                    });
                    const rawGamma = Number(c.gamma);
                    const gamma = sigma > 0
                      ? bsGammaOurClock(spot, parseFloat(sk), sigma, T, FLIP_RATE, FLIP_DIV_YIELD)
                      : (rawGamma > 0 && rawGamma <= 1 ? rawGamma : 0);
                    if (!(gamma > 0) || !Number.isFinite(gamma)) continue;
                    let w = 0;
                    if (weightMode === "oi") w = oi;
                    else if (weightMode === "volume") w = vol;
                    else w = oi + vol * 0.25;
                    if (w <= 0) continue;
                    const sign = side === "C" ? 1 : -1;
                    // $ per 1% move: gamma x contracts x 100 x S^2 x 0.01 (the x100
                    // contract multiplier was missing: 100x too small).
                    const contrib = sign * dollarGexPerPct(gamma, w, spot);
                    netGex += contrib;
                    totalAbsGex += Math.abs(contrib);
                  }
                }
              }
            }
          }
          // No priced contract (closed-market sentinels, empty chain) is
          // unknown, not short gamma.
          gexRegime = totalAbsGex > 0 ? (netGex > 0 ? "long_gamma" : "short_gamma") : "unknown";
          gexShare = totalAbsGex > 0 ? netGex / totalAbsGex : 0; // -1..+1
        }
      } catch (e: any) {
        console.warn("[regime/headline] gex fetch failed:", e?.message);
      }

      // 4) GEX trend: last 24h slope from greek_gradient db
      let gexTrend: "rising" | "falling" | "flat" | "unknown" = "unknown";
      let gexTrendPct: number | null = null;
      try {
        const sinceMs = Date.now() - 24 * 60 * 60 * 1000;
        const pts = fetchGradient("$SPX", "gex", sinceMs);
        // Aggregate to per-snapshot net gex
        const byTs = new Map<number, number>();
        for (const p of pts) byTs.set(p.ts, (byTs.get(p.ts) || 0) + p.exposure);
        const series = Array.from(byTs.entries()).sort((a, b) => a[0] - b[0]);
        const t = hedgeTrendOf(series.map((x) => x[1]));
        gexTrend = t.state;
        gexTrendPct = t.change;
      } catch (e: any) {
        console.warn("[regime/headline] gex trend failed:", e?.message);
      }

      // 5) SPY over its last five completed sessions, from the settled daily closes.
      const week = await readSpyWeek().catch((e: any) => ({ pct: null, through: null, why: `SPY's daily closes could not be read (${String(e?.message ?? e).slice(0, 60)})` }));

      // 6) The state: one set of rules for every tab (shared/marketState.ts). Missing inputs are "unavailable" with the
      // reason, never "neutral".
      const inputs = {
        vix9d, vix, vix3m, vvix, vixChangePct: vixChg,
        termSlope, termState,
        netGex, totalAbsGex, gexShare, gexRegime,
        gexTrend, gexTrendPct, week,
        spot, weightMode,
      };
      const state = marketState(inputs);
      const face = stripRead(state.key, inputs);

      res.json({
        regime: state.key,
        label: face.label,
        headline: face.sentence,
        missing: state.missing,
        tier: state.tier,
        asOf: Date.now(),
        inputs,
      });
    } catch (e: any) {
      console.error("[regime/headline]", e?.message, e?.stack);
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: "internal", message: e?.message ?? "Regime headline failed" });
    }
  }));

  // ─── KILLBOX FORWARD: live dealer positioning by strike ─────────────────────
  // Builds the forward dealer map directly from the LIVE option chain.
  //   exposure(strike) = sum over contracts of greek × weight × sign × scale
  //   weight = openInterest when fresh; falls back to totalVolume when OI is
  //   stale (after-hours OCC lag). sign: call = +, put = − for gamma/gex;
  //   higher-order greeks use institutional formulas matching chainAudit.ts.
  // Returns: per-greek profile + callWall/putWall/gammaFlip + 0..1 stability.
  app.get("/api/heatmap/thermal", internalRoute("/api/heatmap/thermal", async (req: ExRequest, res: ExResponse) => {
    try {
      const symbol = String(req.query.symbol || "$SPX").trim().toUpperCase() || "$SPX";
      const dte = req.query.dte ? Math.max(1, parseInt(String(req.query.dte), 10) || EXPOSURE_MAP_DTE) : EXPOSURE_MAP_DTE;
      const greekRaw = String(req.query.greek || "gex").toLowerCase();
      const greek = (THERMAL_GREEKS as readonly string[]).includes(greekRaw) ? (greekRaw as ThermalGreek) : "gex";

      const { getOptionChain, getOptionChainLadder } = await import("./schwab");
      // One 45-DTE $SPX request is too large (Schwab 502); the ladder splits it.
      const chain = dte > 14 ? await getOptionChainLadder(symbol, dte) : await getOptionChain(symbol, dte);
      if ("error" in chain) {
        return res.status(503).json({ error: chain.error, dataState: chain.dataState ?? "unavailable", message: `Option chain unavailable: ${chain.reason ?? chain.error}` });
      }
      const spot = chain.underlying.last ?? null;
      if (!spot || spot <= 0) {
        return res.status(503).json({ dataState: "no_spot", reason: "Spot price unavailable", error: "no_spot", message: "Spot price unavailable" });
      }
      // Method, units and assumptions: server/thermalHeatmap.ts (pure, tested).
      const out = buildThermalHeatmap(chain, symbol, spot, greek);
      res.json({
        ...out,
        asOf: chain.asOfMs ?? out.asOf,
        chain: { asOfMs: chain.asOfMs, ageMs: chain.ageMs, servedFromCache: chain.servedFromCache, stale: chain.stale, staleReason: chain.staleReason ?? null, lastSession: chain.lastSession === true, maxAgeMs: chain.maxAgeMs ?? null },
        oiState: chain.oiState ?? null,
      });
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: "server_error", message: e?.message || String(e) });
    }
  }));


  // ── 0DTE Forward — same-day sigma cone + 0DTE-only GEX levels + charm drift ──
  // Method: nearest-expiry chain only. ATM IV → minute-scaled sigma bands to the close
  // (sqrt(t/98280), 252d × 390min). Median path = spot + pin gravity (long gamma only,
  // capped) + charm tilt. Deterministic, no Monte Carlo — same philosophy as killbox 13w.
  app.get("/api/odte/forward", async (req, res) => {
    try {
      const symbol = String(req.query.symbol || "$SPX").trim().toUpperCase() || "$SPX";
      const { buildOdteForward } = await import("./odteForward");
      const out = await buildOdteForward(symbol);
      res.status(out.status).json(out.body);
    } catch (e: any) {
      console.error("[odte/forward]", e?.message);
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: "internal", message: e?.message });
    }
  });

  // 0DTE MAP — the day's plan composed from the forward (shared/odteMap.ts):
  // gap, straddle range, labelled strikes in $ per 1% and per point, the
  // long-gamma band, ladders; zones only in the personal edition. The first
  // map of the session is kept as the morning plan and settled after the
  // close (server/odteMapLedger.ts).
  app.get("/api/odte/map", internalRoute("/api/odte/map", async (req: ExRequest, res: ExResponse) => {
    try {
      const symbol = String(req.query.symbol || "$SPX").trim().toUpperCase() || "$SPX";
      const { buildOdteForward } = await import("./odteForward");
      const { composeAndRemember } = await import("./odteMapLedger");
      const { holdWhileUnchanged } = await import("./odteMapHold");
      // ?expiry=week: the same map for the last expiry of the week (the Signals card's "this week" levels).
      // It is composed with the same rules and is not kept in the ledger, which records the nearest expiry.
      // The served levels count open interest alone (master list X15). Beside them, by name: the same map with a
      // quarter of the session's volume added, which is where today's trading shows up before tomorrow's open
      // interest does. Read from the chain already in the cache; it changes nothing the served levels say.
      // Computed once per read of the option data (keyed by the hold's fingerprint of the served forward), so a
      // 60-second poll does not re-price the chain twice and the line does not drift overnight while the
      // served levels are held.
      const { dataFingerprint } = await import("./odteMapHold");
      const oiOnlyLevels = async (pick: "nearest" | "week", served: any) => {
        const key = `${symbol}|${pick}`;
        const fp = dataFingerprint(served);
        const hit = _oiOnlyCache.get(key);
        if (hit && hit.fp === fp) return hit.levels;
        const levels = await oiOnlyBuild(pick);
        _oiOnlyCache.set(key, { fp, levels });
        return levels;
      };
      // The inputs behind the levels, so a level that moves can be traced to the input that moved (seen live
      // 2026-11-25: ceiling 7,200 -> 7,300 with the market closed and the read time unchanged; cause not found).
      const dataFacts = (b: any, heldSinceMs: number | null = null) => ({
        // Set when the levels shown are a kept copy: the figures below are then the latest read's, not the one
        // the levels were built on, and the card says so.
        levelsHeldSinceMs: heldSinceMs,
        intraday: b?.session?.state === "intraday",
        readAtMs: b?.chainAsOfMs ?? null,
        fetchedAtMs: b?.chainReceivedAtMs ?? null,
        indexQuoteTime: b?.chainAsOfIsIndexQuote === true,
        pricedAsOfMs: b?.pricedAsOfMs ?? null,
        contractsPriced: b?.gexContracts?.priced ?? null,
        contractsUnpriced: b?.gexContracts?.unpriced ?? null,
        openInterest: b?.weightTotals?.oi ?? null,
        volume: b?.weightTotals?.volume ?? null,
      });
      const oiOnlyBuild = async (pick: "nearest" | "week") => {
        try {
          const f = await buildOdteForward(symbol, Date.now(), undefined, pick, "hybrid");
          if (f.status !== 200) return null;
          const { composeOdteMap } = await import("../shared/odteMap");
          const m: any = composeOdteMap(f.body as any, { edition: editionFromEnv() });
          if (m.dataState === "no_gex") return null;
          return { ceiling: m.landmarks.wallAbove ?? null, floor: m.landmarks.magnetBelow ?? null, turningPoint: m.landmarks.flip ?? null, atSpot: m.band?.atSpot ?? null };
        } catch { return null; }
      };
      if (String(req.query.expiry || "") === "week") {
        const wk = await buildOdteForward(symbol, Date.now(), undefined, "week");
        if (wk.status !== 200) return res.status(wk.status).json(wk.body);
        const { composeOdteMap } = await import("../shared/odteMap");
        const b: any = wk.body;
        // Outside the session the map is held while the option data is unchanged (server/odteMapHold.ts).
        const wkHeld = holdWhileUnchanged(`${symbol}|week`, b, composeOdteMap(b, { edition: editionFromEnv() }), Date.now());
        return res.json({ ...wkHeld.body, withVolume: await oiOnlyLevels("week", b), weightFallback: (b as any).weightFallback ?? null, dataFacts: dataFacts(b, wkHeld.heldSinceMs ?? null), heldSinceMs: wkHeld.heldSinceMs, expiryPick: "week", weekEnd: b.weekEnd ?? null, sameAsNearest: b.sameAsNearest === true, forwardAsOf: b.asOf, source: b.source ?? "schwab" });
      }
      const fwd = await buildOdteForward(symbol);
      if (fwd.status !== 200) return res.status(fwd.status).json(fwd.body);
      const out = composeAndRemember(fwd.body, editionFromEnv());
      const nearHeld = holdWhileUnchanged(`${symbol}|nearest`, fwd.body as any, out.map, Date.now());
      // The morning sheet (shared/morningSheet.ts): today's first levels as they were taken, and today's 5-minute
      // bars so far. Added beside the map, never inside it, so the hold above cannot keep an old copy of either.
      const { morningLevelsOf } = await import("./odteMapLedger");
      let morning: ReturnType<typeof morningLevelsOf> | { state: "unavailable"; levels: null };
      try { morning = morningLevelsOf(symbol); } catch { morning = { state: "unavailable", levels: null }; }
      const todaySoFar = Array.isArray((fwd.body as any).todayPath) ? { spot: (fwd.body as any).spot, path: (fwd.body as any).todayPath } : null;
      res.json({ ...nearHeld.body, morning, todaySoFar, withVolume: await oiOnlyLevels("nearest", fwd.body), weightFallback: (fwd.body as any).weightFallback ?? null, dataFacts: dataFacts(fwd.body, nearHeld.heldSinceMs ?? null), heldSinceMs: nearHeld.heldSinceMs, ledger: { kept: out.kept, why: out.why }, forwardAsOf: fwd.body.asOf, source: fwd.body.source ?? "schwab" });
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: "internal", message: e?.message });
    }
  }));
  // SETUP EVENT LOG (server/setupEngine.ts): the rule book, why nothing fires now, the log and its graded summary. Descriptive; no grade below the sample gate.
  // SCAN ANY TICKER (server/tickerScan.ts): instrument, quote, volume read, per-name structure, most active contracts; each section with its own state.
  app.get("/api/scan", async (req, res) => {
    const symbol = validScanSymbol(req.query.symbol);
    if (!symbol) return res.status(400).json({ error: "bad_symbol", message: "symbol must be 1-10 characters: letters, digits, dot or dash" });
    try { res.json(await scanTicker(symbol)); }
    catch (e: any) {
      if (e?.status === 429) { res.setHeader("Retry-After", String(e.retryAfterSec ?? 3)); return res.status(429).json({ error: "rate_limited", dataState: "unavailable", message: e.message, retryAfterSec: e.retryAfterSec ?? 3 }); }
      res.status(500).json({ error: "scan_failed", message: e?.message ?? String(e) });
    }
  });
  // RESEARCH FOUNDATION (server/researchStore.ts): stored chains and the event replay.
  app.get("/api/research/snapshots", (_req, res) => {
    try { res.json(getSnapshotIndex()); }
    catch (e: any) { res.status(500).json({ error: "snapshots_failed", message: e?.message ?? String(e) }); }
  });
  app.get("/api/research/events", async (req, res) => {
    try { res.json(await getEventReplay(String(req.query.symbol || "$SPX").trim().toUpperCase() || "$SPX")); }
    catch (e: any) { res.status(/must be 1-10/.test(String(e?.message)) ? 400 : 500).json({ error: "event_replay_failed", message: e?.message ?? String(e) }); }
  });
  // LEVEL BOARD (server/deskBoard.ts): SPX, SPY, QQQ, VIX and index futures with hand-marked chart levels, the index's option landmarks, and two descriptive cases. No forecast, no odds.
  app.get("/api/desk/board", async (_req, res) => {
    try {
      const { buildDeskBoard } = await import("./deskBoard");
      res.json(await buildDeskBoard());
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: "desk_board_failed", message: e?.message ?? String(e) });
    }
  });
  // LEVEL RECORD (server/levelRecord.ts): what the index did at the first touch of each level kind over stored past sessions, counts only.
  app.get("/api/desk/level-record", async (_req, res) => {
    try {
      const { getLevelRecord } = await import("./levelRecord");
      res.json(await getLevelRecord());
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: "level_record_failed", message: e?.message ?? String(e) });
    }
  });
  // OPTION-LEVEL RECORD (server/optionLevelRecord.ts): what the index did at the first touch of each morning's
  // ceiling, floor and turning point, scored by the level record's rule. Counts only.
  // OFF-EXCHANGE LEVELS (server/offExchangeStore.ts): where the off-exchange trades the desk sampled were
  // priced, by dollars. A sample of the tape (one trade per quote read), with the counts it rests on.
  app.get("/api/offexchange/levels", async (req, res) => {
    try {
      const { getOffExchangeView } = await import("./offExchangeStore");
      const symbol = String(req.query.symbol ?? "").slice(0, 12);
      const days = Number(req.query.days ?? 30);
      const view = getOffExchangeView(symbol, Number.isFinite(days) ? days : 30);
      // Reading the quote now adds this ticker's latest trade to the sample; the answer does not wait for it.
      if (view.state === "ok") schwabGetQuotes([view.symbol], { restOnly: true }).catch(() => {});
      res.json(view);
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: "off_exchange_levels_failed", message: e?.message ?? String(e) });
    }
  });
  app.get("/api/odte/level-record", async (_req, res) => {
    try {
      const { getOptionLevelRecord } = await import("./optionLevelRecord");
      res.json(await getOptionLevelRecord());
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: "option_level_record_failed", message: e?.message ?? String(e) });
    }
  });
  // OUTLOOK WEEK RECORD (server/outlookWindowRecord.ts): each week's saved priced ranges and nearest levels, and how
  // they were graded from settled daily bars. Counts only. A due save and a due grading pass start from this read.
  app.get("/api/outlook/window-record", async (_req, res) => {
    try {
      const { getOutlookRecord } = await import("./outlookWindowRecord");
      res.json(await getOutlookRecord());
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: "outlook_record_failed", message: e?.message ?? String(e) });
    }
  });
  // THE STRETCH READ (server/stretchRead.ts): washout, VIX curve and the week's expiry, each with what followed.
  app.get("/api/outlook/stretch", async (_req, res) => {
    try {
      const { buildStretchRead } = await import("./stretchRead");
      res.json(await buildStretchRead());
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: "stretch_failed", message: String(e?.message ?? e).slice(0, 200) });
    }
  });
  // MORNING READS (server/morningReads.ts): the count behind the Details of the Chart banner, the 12-expiry map, the
  // Heatseeker strike map and the pivot card, or "none yet" and since when. The same rows are in the weekly record.
  app.get("/api/weekly-record/mornings", async (_req, res) => {
    try {
      const { getMorningReads } = await import("./morningReads");
      res.json(await getMorningReads());
    } catch (e: any) {
      res.status(500).json({ error: "morning_reads_failed", message: String(e?.message ?? e).slice(0, 200) });
    }
  });
  // WEEKLY RECORD (server/weeklyRecord.ts): what each tab's saved levels and ranges did, week by week, and whether a
  // trained forecast may show. Reads the records above; counts first, a percentage only past one gate.
  app.get("/api/weekly-record", async (_req, res) => {
    try {
      const { getWeeklyRecord } = await import("./weeklyRecord");
      res.json(await getWeeklyRecord());
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: "weekly_record_failed", message: e?.message ?? String(e) });
    }
  });
  // SCOREBOARD (server/scoreboard.ts): every graded record the desk keeps, side by side, counts only.
  app.get("/api/scoreboard", async (_req, res) => {
    try {
      const { getScoreboard } = await import("./scoreboard");
      res.json(await getScoreboard());
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: "scoreboard_failed", message: e?.message ?? String(e) });
    }
  });
  // PROTOCOL LOG (server/protocolEngine.ts): the if-then book for the index, which conditions are met now, the counts-only record, and the level-hit log.
  app.get("/api/desk/protocols", async (_req, res) => {
    try {
      const { getProtocolLog } = await import("./protocolEngine");
      res.json(await getProtocolLog());
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: "protocols_failed", message: e?.message ?? String(e) });
    }
  });
  // ALERT FEED (shared/alerts.ts): the desk's own logs (rule arms, board levels crossed) as one newest-first list for the bell. Nothing to configure.
  app.get("/api/alerts", async (_req, res) => {
    try {
      // The stored logs only: no rule evaluation and no market read, so polling the bell costs no Schwab request.
      const { getLoggedEvents } = await import("./protocolEngine");
      const { buildAlerts } = await import("../shared/alerts");
      const log = getLoggedEvents();
      const items = buildAlerts({
        arms: log.recent.map((r) => ({ id: r.id, protocol: r.protocol, armedAt: r.armedAt, entry: r.entry, levelLabel: r.levelLabel, levelPrice: r.levelPrice, status: r.status })),
        hits: log.hits,
        names: log.names,
      });
      res.json({
        asOfMs: Date.now(), items,
        watching: log.running, sessionOpen: log.sessionOpen, evaluatedAt: log.evaluatedAt, lastTickError: log.lastTickError,
        note: "Each alert is a row the desk logged while watching the level board once a minute in the regular session: a board level a ticker crossed, or one of the hand-set rules arming. They say what happened, not what follows. Outside the session nothing is watched.",
      });
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: "alerts_failed", message: e?.message ?? String(e) });
    }
  });
  // PROTOCOL REPLAY (server/protocolReplay.ts): the price-only rule run over stored past sessions, counts only, kept apart from the live record.
  app.get("/api/desk/protocols/replay", async (_req, res) => {
    try {
      const { getProtocolReplay } = await import("./protocolReplay");
      res.json(await getProtocolReplay());
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: "protocol_replay_failed", message: e?.message ?? String(e) });
    }
  });
  app.get("/api/setups", (_req, res) => {
    try { res.json(getSetupLog()); }
    catch (e: any) { res.status(500).json({ error: "setups_failed", message: e?.message ?? String(e) }); }
  });
  // LIVE VERIFICATION (server/liveVerify.ts): with Schwab connected, reach every panel route and recompute the key numbers from the raw inputs. Reports states; never counts stale or unavailable as a pass.
  app.get("/api/verify/live", async (_req, res) => {
    try {
      const { runLiveVerify } = await import("./liveVerify");
      res.setHeader("Cache-Control", "no-store");
      res.json(await runLiveVerify());
    } catch (e: any) {
      res.status(500).json({ error: "verify_failed", message: e?.message ?? String(e) });
    }
  });
  // INTO THE CLOSE (server/intoCloseRecord.ts): today's saved row (magnet, price, priced move), the last graded
  // session and the record. The card's live numbers come from /api/odte/map; this is the stored side only.
  app.get("/api/odte/into-close", async (_req, res) => {
    try {
      const { intoCloseView, gradeIntoClose } = await import("./intoCloseRecord");
      void gradeIntoClose();
      res.json(intoCloseView());
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: "into_close_failed", message: e?.message ?? String(e) });
    }
  });
  app.get("/api/odte/map/ledger", async (req, res) => {
    try {
      const symbol = String(req.query.symbol || "$SPX").trim().toUpperCase() || "$SPX";
      const { ledgerSummary } = await import("./odteMapLedger");
      res.json(ledgerSummary(symbol));
    } catch (e: any) {
      res.status(500).json({ error: "internal", message: e?.message });
    }
  });
  // Compare another map's levels with ours (report only; personal edition).
  // Body: { symbol?, levels: [{ level, value }], tolerancePts? }
  app.post("/api/odte/map/compare", async (req, res) => {
    try {
      if (!featureAllowed("eod-trade-setup", editionFromEnv())) return res.status(403).json({ error: "personal_edition_only" });
      const symbol = String(req.body?.symbol || "$SPX").trim().toUpperCase() || "$SPX";
      const levels = Array.isArray(req.body?.levels) ? req.body.levels.map((x: any) => ({ level: Number(x?.level), value: Number(x?.value) })).filter((x: any) => Number.isFinite(x.level) && Number.isFinite(x.value)) : [];
      if (!levels.length) return res.status(400).json({ error: "no_levels", message: "levels: [{ level, value }]" });
      const tol = Math.max(0, Math.min(50, Number(req.body?.tolerancePts) || 5));
      const { buildOdteForward } = await import("./odteForward");
      const { compareMaps, composeOdteMap } = await import("../shared/odteMap");
      const fwd = await buildOdteForward(symbol);
      if (fwd.status !== 200) return res.status(fwd.status).json(fwd.body);
      const map = composeOdteMap(fwd.body, { edition: "personal" });
      const comparison = compareMaps(map.strikes.map((s) => ({ strike: s.strike, value: s.gexPct })), levels, tol);
      res.json({ symbol, asOf: map.asOf, spot: map.spot, comparison, ourUnits: "$ per 1% move (per point = per 1% / (S/100))" });
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: "internal", message: e?.message });
    }
  });

  app.get("/api/killbox/forward", async (req, res) => {
    try {
      const symbol = String(req.query.symbol || "$SPX").trim().toUpperCase() || "$SPX";
      const dte = req.query.dte ? Math.max(1, parseInt(String(req.query.dte), 10) || 30) : 30;

      const { getOptionChain } = await import("./schwab");
      const chain = await getOptionChain(symbol, dte);
      if ("error" in chain) {
        return res.status(503).json({ error: chain.error, dataState: chain.dataState ?? "unavailable", message: `Option chain unavailable: ${chain.reason ?? chain.error}` });
      }
      const spot = chain.underlying.last ?? null;
      if (!spot || spot <= 0) {
        return res.status(503).json({ dataState: "no_spot", reason: "Spot price unavailable", error: "no_spot", message: "Spot price unavailable" });
      }

      type StrikeAgg = {
        strike: number;
        gex: number; vanna: number; charm: number; vomma: number; zomma: number;
        callOI: number; putOI: number; callVol: number; putVol: number;
      };
      const agg = new Map<number, StrikeAgg>();
      const getRow = (k: number): StrikeAgg => {
        let r = agg.get(k);
        if (!r) { r = { strike: k, gex: 0, vanna: 0, charm: 0, vomma: 0, zomma: 0, callOI: 0, putOI: 0, callVol: 0, putVol: 0 }; agg.set(k, r); }
        return r;
      };

      // First pass: totals to decide weighting mode.
      let totalOI = 0, totalVol = 0;
      const passes: Array<{ side: "C" | "P"; map: any }> = [
        { side: "C", map: chain.callExpDateMap },
        { side: "P", map: chain.putExpDateMap },
      ];
      for (const { map } of passes) {
        for (const ek of Object.keys(map || {})) {
          for (const sk of Object.keys(map[ek] || {})) {
            for (const c of map[ek][sk] || []) {
              totalOI += (c.openInterest || 0);
              totalVol += (c.totalVolume || 0);
            }
          }
        }
      }
      // Same rule as before, named in shared/gammaBasis.ts so the screen's weighting label reads the same constants.
      const weightMode: "oi" | "volume" | "hybrid" = killboxWeightMode(totalOI, totalVol);

      const SQRT_2PI = Math.sqrt(2 * Math.PI);
      const phi = (x: number) => Math.exp(-0.5 * x * x) / SQRT_2PI;
      // Acklam inverse normal CDF for recovering d1 from delta
      const invN = (p: number): number => {
        const a = [-39.6968302866538, 220.946098424521, -275.928510446969, 138.357751867269, -30.6647980661472, 2.50662827745924];
        const b = [-54.4760987982241, 161.585836858041, -155.698979859887, 66.8013118877197, -13.2806815528857];
        const c = [-0.00778489400243029, -0.322396458041136, -2.40075827716184, -2.54973253934373, 4.37466414146497, 2.93816398269878];
        const d = [0.00778469570904146, 0.32246712907004, 2.445134137143, 3.75440866190742];
        const plow = 0.02425, phigh = 1 - plow;
        let q: number, r: number;
        const clamped = Math.max(1e-6, Math.min(1 - 1e-6, p));
        if (clamped < plow) { q = Math.sqrt(-2 * Math.log(clamped)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
        if (clamped > phigh) { q = Math.sqrt(-2 * Math.log(1 - clamped)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
        q = clamped - 0.5; r = q * q;
        return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
      };

      // Second pass: per-strike across all expiries.
      const nowMs = Date.now();
      const pricedAtMs = chainPricingClock(chain.receivedAtMs, nowMs); // one clock on every tab (server/pricingClock.ts)
      let contractsPriced = 0, contractsUnpriced = 0;
      for (const { side, map } of passes) {
        for (const ek of Object.keys(map || {})) {
          const dteStr = ek.split(":")[1] || "30";
          const dteDays = Math.max(1 / 365, parseFloat(dteStr) || 30);
          // T per contract below: one clock (timeToExpiry via chainClock)
          for (const sk of Object.keys(map[ek] || {})) {
            const strike = parseFloat(sk);
            if (!isFinite(strike)) continue;
            const row = getRow(strike);
            for (const c of map[ek][sk] || []) {
              // schwabNum drops Schwab's -999 sentinels; missing is 0 weight here.
              const oi = Math.max(0, schwabNum(c.openInterest) ?? 0);
              const vol = Math.max(0, schwabNum(c.totalVolume) ?? 0);
              if (oi === 0 && vol === 0) continue;
              // One clock: calendar minutes to the real settlement instant
              // (AM SPX vs PM SPXW, half days) / 525,600; settled -> skip.
              const T = contractYears(ek, c, pricedAtMs);
              if (!(T > 0)) continue;
              const sqrtT = Math.sqrt(T);
              const ivPct = schwabNum(c.volatility) ?? 0;
              // sigma valid for our T (re-solved from the mid inside 3 days)
              const sigma = ivForClock({
                vendorIv: ivPct > 0 && ivPct < 500 ? ivPct / 100 : 0,
                bid: Number(c.bid), ask: Number(c.ask), spot, strike, T, type: side, r: FLIP_RATE, q: dividendYieldFor(symbol, spot),
              });
              // Gamma on the same basis as the flip (Black-Scholes, our T).
              // Without a usable sigma the contract is counted as unpriced and
              // skipped: the old fallback `c.gamma ?? 0` accepted Schwab's -999
              // sentinel (finite, non-zero) after the close and put ~-4e13 of
              // exposure on one strike, which set the walls, stability and
              // regime. A vendor gamma is used only when it is in (0, 1].
              const rawGamma = schwabNum(c.gamma);
              const gamma = sigma > 0 ? bsGammaOurClock(spot, strike, sigma, T, FLIP_RATE, dividendYieldFor(symbol, spot))
                : rawGamma != null && rawGamma > 0 && rawGamma <= 1 ? rawGamma : 0;
              if (side === "C") { row.callOI += oi; row.callVol += vol; }
              else { row.putOI += oi; row.putVol += vol; }
              if (!(gamma > 0)) { contractsUnpriced++; continue; }
              contractsPriced++;

              let weight = 0;
              if (weightMode === "oi") weight = oi;
              else if (weightMode === "volume") weight = vol;
              else weight = oi + vol * HYBRID_VOLUME_WEIGHT;
              if (weight <= 0) continue;

              const sign = side === "C" ? 1 : -1;
              // GEX in $ per 1% move: gamma x contracts x 100 x S^2 x 0.01.
              // (The comment always said x100; the code had dropped it.)
              row.gex += sign * dollarGexPerPct(gamma, weight, spot);

              if (sigma > 0) {
                // Dollar exposures in the units the Killbox lenses print
                // ($/1%vol, $/day): server/greekExposure.ts, same as chainAudit.
                const x = contractExposure({ spot, strike, sigma, T, contracts: weight, r: FLIP_RATE, q: dividendYieldFor(symbol, spot), type: side }); // the carry sigma was solved with
                row.vanna += sign * x.vannaPerVolPt;
                row.charm += sign * x.charmPerDay;
                row.vomma += sign * x.vommaPerVolPt;
                row.zomma += sign * x.zommaPerVolPt;
              }
            }
          }
        }
      }

      const allStrikes = Array.from(agg.values()).sort((a, b) => a.strike - b.strike);

      const profile = (key: "gex" | "vanna" | "charm" | "vomma" | "zomma") =>
        allStrikes.filter(r => Math.abs(r[key]) > 1e-9).map(r => ({ strike: r.strike, exposure: r[key] }));

      const profiles = {
        gex: profile("gex"),
        vanna: profile("vanna"),
        charm: profile("charm"),
        vomma: profile("vomma"),
        zomma: profile("zomma"),
      };

      const gexProfile = profiles.gex;
      let callWall: number | null = null, callWallValue = 0;
      let putWall: number | null = null, putWallValue = 0;
      let gammaFlip: number | null = null;

      if (gexProfile.length > 0) {
        for (const p of gexProfile) {
          if (p.strike >= spot && p.exposure > callWallValue) { callWallValue = p.exposure; callWall = p.strike; }
          if (p.strike <= spot && p.exposure < putWallValue) { putWallValue = p.exposure; putWall = p.strike; }
        }
        // Gamma flip: app-wide re-priced definition (gammaProfile.ts), same
        // weighting as the profile. The old cumulative loop fired on the first
        // strike (cum starts at 0), so it always returned the lowest strike.
        gammaFlip = repricedFlipFromChain(chain, spot, {
          nowMs: pricedAtMs,
          r: FLIP_RATE,
          q: dividendYieldFor(symbol, spot),
          weight: (c: any) => weightMode === "oi" ? (Number(c?.openInterest) || 0)
            : weightMode === "volume" ? (Number(c?.totalVolume) || 0)
            : (Number(c?.openInterest) || 0) + (Number(c?.totalVolume) || 0) * HYBRID_VOLUME_WEIGHT,
        }).zeroGamma;
      }

      let stability = 0.5;
      if (gexProfile.length > 0) {
        const totalAbs = gexProfile.reduce((s, p) => s + Math.abs(p.exposure), 0);
        if (totalAbs > 0) {
          const band = spot * 0.02;
          const netNear = gexProfile.filter(p => Math.abs(p.strike - spot) <= band).reduce((s, p) => s + p.exposure, 0);
          stability = Math.max(0, Math.min(1, 0.5 + netNear / (totalAbs * 2)));
        }
      }

      const totalNetGex = gexProfile.reduce((s, p) => s + p.exposure, 0);
      // No priced contract: nothing to call a regime; the client says "cannot be priced".
      const regime: "long_gamma" | "short_gamma" | "indeterminate" = contractsPriced === 0 || gexProfile.length === 0 ? "indeterminate" : totalNetGex > 0 ? "long_gamma" : "short_gamma";

      res.json({
        symbol,
        asOf: nowMs,
        dataState: contractsPriced > 0 ? "ok" : "no_iv",
        reason: contractsPriced > 0 ? null : "no contract could be priced (no usable implied volatility or vendor gamma; typical after the close)",
        contracts: { priced: contractsPriced, unpriced: contractsUnpriced },
        // When Schwab produced the chain (asOf above is the computation time).
        chainAsOfMs: chain.asOfMs,
        chainStale: chain.stale,
        chainLastSession: chain.lastSession === true,
        chainMaxAgeMs: chain.maxAgeMs,
        chainSource: "schwab",
        spot,
        weightMode,
        // Which session's open interest, and the weighting rule with the mode this read used (shared/gammaBasis.ts).
        oiBasis: buildOiBasis(chainReadMs(chain), chain.oiState),
        weighting: gammaWeighting("killbox_adaptive", weightMode),
        totalOI,
        totalVolume: totalVol,
        profiles,
        levels: { callWall, callWallValue, putWall, putWallValue, gammaFlip },
        flipInputs: flipInputs({ weight: flipWeightOf(weightMode), universe: "all-expiries-in-request", expiryKeys: chainExpiryKeys(chain) }),
        stability,
        regime,
        strikeCount: allStrikes.length,
        source: chain.source,
      });
    } catch (e: any) {
      console.error("[killbox/forward]", e?.message, e?.stack);
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: "internal", message: e?.message ?? "Killbox forward failed" });
    }
  });

  app.get("/api/killbox/stats", (req, res) => {
    try {
      const symbol = String(req.query.symbol || "SPY").trim().toUpperCase() || "SPY";
      res.json(getGradientStats(symbol));
    } catch (e: any) {
      console.error("[killbox/stats]", e?.message);
      res.status(500).json({ error: "internal", message: e?.message ?? "Killbox stats failed" });
    }
  });

  // ─── Heatseeker: 0DTE live Greeks + sticky zones ────────────────────────────
  // 5-second cache — matches frontend polling cadence
  const heatseekerCache = new Map<string, { at: number; data: any }>();
  const HEATSEEKER_CACHE_MS = 5_000;
  const sharedTurningPointCache = new Map<string, { at: number; value: any }>();
  const SHARED_TURNING_POINT_MS = 60_000;

  // Trade environment — fused no-trade/chop/normal/loaded/strike classifier
  app.get("/api/trade-environment", async (_req, res) => {
    try {
      const env = await buildTradeEnvironment();
      res.json(env);
    } catch (e: any) {
      res.status(503).json({ dataState: "unavailable", reason: e?.message ?? "Failed to build trade environment", message: e?.message ?? "Failed to build trade environment" });
    }
  });

  // In-process callers use this same handler (internalApi.ts).
  app.get("/api/heatseeker", internalRoute("/api/heatseeker", async (req: ExRequest, res: ExResponse) => {
    try {
      const rawSymbol = String(req.query.symbol || "$SPX").trim();
      const symbol = rawSymbol.toUpperCase();
      // Forward-looking expiry slice: caller passes ?expiry=YYYY-MM-DD
      // Empty/missing → nearest expiry (legacy 0DTE behavior).
      const rawExpiry = String(req.query.expiry || "").trim();
      const targetExpiry = /^\d{4}-\d{2}-\d{2}$/.test(rawExpiry) ? rawExpiry : null;
      const cacheKey = `${symbol}|${targetExpiry ?? ""}`;

      const cached = heatseekerCache.get(cacheKey);
      if (cached && Date.now() - cached.at < HEATSEEKER_CACHE_MS) {
        return res.json(cached.data);
      }

      // DTE window: enough days to include the requested expiry. Schwab's toDate
      // can be exclusive in practice, so we add a 7-day buffer past the target.
      // Default 5 days: after the close today's key has settled and the next expiry can be
      // four calendar days out (Friday evening before a Monday holiday; Thursday evening
      // before Good Friday). Two days left the chain holding only the settled key.
      let chainDteWindow = 5;
      if (targetExpiry) {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const tgt = new Date(targetExpiry + "T00:00:00");
        const days = Math.ceil((tgt.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
        chainDteWindow = Math.max(2, Math.min(days + 7, 180)); // cap at 180 days
      }

      // Schwab chain for the requested symbol only. The old fallbacks (SPY
      // chain rescaled x10 to SPX, then the CBOE cache) mixed SPY open
      // interest and $ multipliers into SPX levels; now Schwab-or-unavailable.
      const chain: any = await schwabGetOptionChain(symbol, chainDteWindow);
      const usedSymbol = symbol;
      if ("error" in chain) {
        return res.status(503).json({
          error: "data_unavailable",
          dataState: chain.dataState ?? "unavailable",
          message: `Schwab options chain unavailable for ${symbol}: ${chain.reason ?? chain.error}`,
        });
      }

      const spot = chain.underlying.last ??
        (chain.underlying.bid && chain.underlying.ask
          ? (chain.underlying.bid + chain.underlying.ask) / 2
          : null);

      if (!spot || spot <= 0) {
        return res.status(503).json({
          dataState: "no_spot",
          reason: "Unable to determine underlying spot price.",
          error: "no_spot",
          message: "Unable to determine underlying spot price.",
        });
      }

      const result: any = buildHeatseeker(chain, usedSymbol, spot, targetExpiry);
      // Chain provenance for the age chip (additive fields).
      result.chainSource = "schwab";
      result.chainAsOfMs = chain.asOfMs;
      result.chainStale = chain.stale;
      result.chainMaxAgeMs = chain.maxAgeMs;
      // Read by the Heatseeker chip: a closed-market chain is the last session's, not stale and not live.
      result.chainLastSession = chain.lastSession === true;
      result.oiState = chain.oiState ?? null;
      // Which session's open interest the map uses, and the weight (open interest only; shared/gammaBasis.ts).
      result.oiBasis = buildOiBasis(chainReadMs(chain), chain.oiState);
      result.weighting = gammaWeighting("oi");
      result.chainCoverage = chain.strikeCoverage
        ? { belowPct: chain.strikeCoverage.belowPct, abovePct: chain.strikeCoverage.abovePct, complete: chain.strikeCoverage.complete }
        : null;
      // One turning point across tabs (docs/OPERATING_FRAMEWORK.md section 7): when this map's expiry is the
      // one behind the Signals card ("Today" or "This week"), the header shows that card's turning point.
      // The map's own figure stays in totals.zeroGamma (the trade environment reads it) and is named as this
      // tab's own in the details row. Expiries further out than a week are never the card's, so are not asked.
      result.sharedTurningPoint = null;
      if (usedSymbol === "$SPX" && typeof result.dte === "number" && result.dte <= 8) {
        // Kept a minute per expiry: this route is polled every 5 seconds, and each ask re-prices the whole
        // shared map and, with only this tab open, costs Schwab requests of its own.
        const kept = sharedTurningPointCache.get(result.expiry);
        if (kept && Date.now() - kept.at < SHARED_TURNING_POINT_MS) {
          result.sharedTurningPoint = kept.value;
        } else {
          try {
            const { sharedLevels, sharedTurningPointFor } = await import("./sharedLevels");
            result.sharedTurningPoint = await sharedTurningPointFor(result.expiry, (view) => sharedLevels("$SPX", view));
          } catch { result.sharedTurningPoint = null; }
          if (sharedTurningPointCache.size > 32) sharedTurningPointCache.clear();
          sharedTurningPointCache.set(result.expiry, { at: Date.now(), value: result.sharedTurningPoint });
        }
      }
      heatseekerCache.set(cacheKey, { at: Date.now(), data: result });
      res.json(result);
    } catch (e: any) {
      console.error("[heatseeker]", e?.message);
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: "internal", message: e?.message ?? "Heatseeker failed" });
    }
  }));

  // ─── Backtest accuracy overlay ────────────────────────────────────────────
  app.get("/api/backtest/levels", async (_req, res) => {
    try {
      const summary = getBacktestSummary();
      res.json(summary);
    } catch (e: any) {
      res.status(500).json({ error: "backtest_read_failed", message: e?.message || String(e) });
    }
  });

  app.post("/api/backtest/rebuild", async (req, res) => {
    try {
      const years = Math.max(1, Math.min(10, Number(req.query.years) || 5));
      const result = await runBackfill(years);
      res.json(result);
    } catch (e: any) {
      res.status(500).json({ error: "backtest_rebuild_failed", message: e?.message || String(e) });
    }
  });

  // Kick off backfill in background on boot (non-blocking).
  // Rebuild when empty OR stale (>7 days old) — the summary card was showing
  // "computed Jun 23" months later because it only ever ran on an empty table.
  setTimeout(() => {
    const s = getBacktestSummary();
    const empty = !s.byLevel || Object.keys(s.byLevel).length === 0;
    const staleMs = 7 * 24 * 60 * 60 * 1000;
    const stale = s.computedAt != null && Date.now() - s.computedAt * 1000 > staleMs;
    if (empty || stale) {
      console.log(`[backtest] boot rebuild (${empty ? "empty" : "stale"})…`);
      // Retry every 10 min (up to 2 h) when Schwab is disconnected or throttled
      // at boot; one failed attempt used to leave the backtest stale for days.
      const attempt = (n: number) => runBackfill(5).then(r => console.log("[backtest] boot backfill:", r))
        .catch(e => {
          console.error(`[backtest] boot backfill failed (attempt ${n}):`, e?.message || e);
          if (n < 12) setTimeout(() => attempt(n + 1), 10 * 60_000).unref?.();
        });
      attempt(1);
    }
  }, 8_000);

  // ─── 0DTE live tracker ────────────────────────────────────────────────────
  // In-process callers use this same handler (internalApi.ts).
  app.get("/api/odte-tracker", internalRoute("/api/odte-tracker", (_req: ExRequest, res: ExResponse) => {
    try {
      res.json(getOdteSnapshot());
    } catch (e: any) {
      res.status(500).json({ error: "odte_tracker_failed", message: e?.message });
    }
  }));

  app.get("/api/odte-tracker/sparkline", (req, res) => {
    try {
      const key = String(req.query.key || "");
      const size = Math.max(1, Math.min(50, Number(req.query.size) || 5));
      if (!key) return res.status(400).json({ error: "missing_key" });
      res.json({ key, size, bars: getSparkline(key, size) });
    } catch (e: any) {
      res.status(500).json({ error: "spark_failed", message: e?.message });
    }
  });

  app.post("/api/odte-tracker/arm", (req, res) => {
    try {
      const { contractKey, minNotional } = req.body ?? {};
      if (!contractKey) return res.status(400).json({ error: "missing_contractKey" });
      const result = armPosition({
        contractKey: String(contractKey),
        minNotional: typeof minNotional === "number" ? minNotional : undefined,
      });
      if (!result.ok) return res.status(400).json(result);
      res.json(result);
    } catch (e: any) {
      res.status(500).json({ error: "arm_failed", message: e?.message });
    }
  });

  app.post("/api/odte-tracker/disarm", (req, res) => {
    try {
      const { id } = req.body ?? {};
      if (!id) return res.status(400).json({ error: "missing_id" });
      const ok = disarmPosition(String(id));
      res.json({ ok });
    } catch (e: any) {
      res.status(500).json({ error: "disarm_failed", message: e?.message });
    }
  });

  app.get("/api/odte-tracker/tracked", (_req, res) => {
    res.json({ tracked: getTracked() });
  });

  // ─── Wire 9: jump regime diagnose — returns current jumpRegime state ───────────────
  // Quick health-check endpoint to verify Wire 9 fields are populated.
  app.get("/api/odte/diagnose", async (_req, res) => {
    try {
      // In-process /api/models (internalApi.ts): same handler, cache and dedup.
      const models: any = await internalJson("/api/models?symbol=^GSPC&experimental=1");
      const daily = models?.horizons?.daily;
      const audit = daily?.audit ?? {};
      const { getSpotHistoryInfo, getChopRegime } = await import("./odteAlertEngine");
      const spotInfo = getSpotHistoryInfo();
      const chopResult = getChopRegime();
      res.json({
        asOf: Date.now(),
        spot: daily?.spot ?? null,
        spotHistoryLength: spotInfo.length,
        // Wire 9 fields
        jumpRegime: audit.jumpRegime ?? null,
        jumpScore: audit.jumpScore ?? null,
        jumpFeatures: audit.jumpFeatures ?? null,
        // Wire 10 fields
        chopRegime: audit.chopRegime ?? chopResult.isChop,
        chopFailedBreakCount: audit.chopFailedBreakCount ?? chopResult.failedBreakCount60min,
        chopPivotReclaimCount: audit.chopPivotReclaimCount ?? chopResult.pivotReclaimCount60min,
        // Wire 11 fields (Paper L re-engineered: VIX/SPX correlation breakdown)
        vixPctChange5m: audit.vixPctChange5m ?? null,
        spxPctChange5m: audit.spxPctChange5m ?? null,
        correlationBreakdown: audit.correlationBreakdown ?? false,
        correlationBreakdownDirection: audit.correlationBreakdownDirection ?? null,
        // Additional audit context
        gex: audit.gex ?? null,
        vwapProfile: audit.vwapProfile ? {
          vwap: audit.vwapProfile.vwap,
          poc: audit.vwapProfile.poc,
        } : null,
        wire9Present: audit.jumpRegime !== undefined,
        wire10Present: true,
        wire11Present: audit.correlationBreakdown !== undefined,
        // Wire 12 S/D zones fields
        sdZonesCount: Array.isArray(audit.sdZones) ? audit.sdZones.length : 0,
        wire12SdZoneBoost: audit.wire12SdZoneBoost ?? null,
        wire12SdZoneInfo: audit.wire12SdZoneInfo ?? null,
        wire12Present: true,
        // Wire 13 Lee-Ready OFI trend fields
        ofiTrend: audit.ofiTrend ?? null,
        wire13OfiBoost: audit.wire13OfiBoost ?? null,
        wire13OfiPenalty: audit.wire13OfiPenalty ?? null,
        wire13Present: true,
        // Wire 14 T_high/T_low timing inference fields
        wickTiming: audit.wickTiming ?? null,
        wire14WickTimingBoost: audit.wire14WickTimingBoost ?? null,
        wire14WickTimingPenalty: audit.wire14WickTimingPenalty ?? null,
        wire14Present: true,
        // Paper H GTBR gate inputs
        sessionOpen: audit.sessionOpen ?? null,
        atmIV: audit.atmIV ?? null,
        gtbrEligible: (audit.sessionOpen != null && audit.atmIV != null),
        // Wire 15 contract gate fields
        contractStrike: audit.contractStrike ?? null,
        contractDelta: audit.contractDelta ?? null,
        contractMidPrice: audit.contractMidPrice ?? null,
        projReturnPctT1: audit.projReturnPctT1 ?? null,
        projReturnPctT2: audit.projReturnPctT2 ?? null,
        rv5d: audit.rv5d ?? null,
        ivRichRatio: audit.ivRichRatio ?? null,
        ivRichDegrade: audit.ivRichDegrade ?? null,
        gammaSlope5m: audit.gammaSlope5m ?? null,
        envVetoReason: audit.envVetoReason ?? null,
        gateRejectReason: audit.gateRejectReason ?? null,
        wire15Present: true,
        // Wire 16 fields
        contractBid: audit.contractBid ?? null,
        contractAsk: audit.contractAsk ?? null,
        contractEntryPrice: audit.contractEntryPrice ?? null,
        contractSpreadPct: audit.contractSpreadPct ?? null,
        absGex: audit.absGex ?? null,
        gexTier: audit.gexTier ?? null,
        gexLightDegrade: audit.gexLightDegrade ?? false,
        gexLightOverride: audit.gexLightOverride ?? false,
        realized15mMove: audit.realized15mMove ?? null,
        distanceToT1: audit.distanceToT1 ?? null,
        chaseRatio: audit.chaseRatio ?? null,
        chaseOverride: audit.chaseOverride ?? false,
        projTier: audit.projTier ?? null,
        coldBootProjOverride: audit.coldBootProjOverride ?? false,
        wire16Present: true,
        // Full audit for deeper inspection
        audit,
      });
    } catch (e: any) {
      res.status(500).json({ error: "odte_diagnose_failed", message: e?.message ?? String(e) });
    }
  });

  // 0DTE spotHistory audit — returns current in-memory spotHistory metadata
  // Used for deployment verification (seed worked?) and ops diagnostics.
  app.get("/api/odte/audit", async (_req, res) => {
    try {
      const { getSpotHistoryInfo } = await import("./odteAlertEngine");
      const info = getSpotHistoryInfo();
      res.json({
        spotHistoryLength: info.length,
        oldestTs: info.oldestTs,
        newestTs: info.newestTs,
        warm: info.length >= 5,
        asOf: Date.now(),
      });
    } catch (e: any) {
      res.status(500).json({ error: "odte_audit_failed", message: e?.message });
    }
  });

  // 0DTE audit row reader — returns recent rows from odte_alert_audit table.
  // ?limit=N (default 50, max 500). ?tier=REJECTED filters to rejects only.
  // Used for postmortem analysis of why trades did/didn't fire.
  app.get("/api/odte/audit-rows", async (req, res) => {
    try {
      const { sqlite } = await import("./storage");
      const limit = Math.min(Math.max(1, parseInt(String(req.query.limit ?? "50"), 10) || 50), 500);
      const tier = req.query.tier ? String(req.query.tier) : null;
      let sql = "SELECT alert_id, detected_at, score, tier, setup, side, t1_target, entry_price, features_json FROM odte_alert_audit";
      const params: any[] = [];
      if (tier) { sql += " WHERE tier = ?"; params.push(tier); }
      sql += " ORDER BY detected_at DESC LIMIT ?";
      params.push(limit);
      const rows = (sqlite as any).prepare(sql).all(...params);
      // Tally reject reasons for quick visibility
      const rejectReasonCounts: Record<string, number> = {};
      for (const r of rows) {
        if (r.tier === "REJECTED") {
          try {
            const f = JSON.parse(r.features_json);
            const k = f.rejectReason || "unknown";
            rejectReasonCounts[k] = (rejectReasonCounts[k] || 0) + 1;
          } catch {}
        }
      }
      res.json({ count: rows.length, rows, rejectReasonCounts });
    } catch (e: any) {
      res.status(500).json({ error: "odte_audit_rows_failed", message: e?.message });
    }
  });

  // Wire 21 (Bug Fix Night 6/3): 0DTE evaluation log reader.
  // Captures every engine invocation — even cold-boot bails. Answers the
  // "why no alerts?" question with structured telemetry instead of guessing.
  // ?limit=N (default 100, max 1000). ?hours=N to restrict window.
  app.get("/api/odte/evaluation-log", async (req, res) => {
    try {
      const { sqlite } = await import("./storage");
      const limit = Math.min(Math.max(1, parseInt(String(req.query.limit ?? "100"), 10) || 100), 1000);
      const hours = req.query.hours ? parseInt(String(req.query.hours), 10) : null;
      let sql = `SELECT id, ts, spot, spot_history_len, candidates_seen, fireable_count,
                        rejected_count, bail_reason, reject_breakdown_json,
                        near_miss_top_score, near_miss_setup, near_miss_side,
                        gex, regime, pcr_oi
                 FROM odte_evaluation_log`;
      const params: any[] = [];
      if (hours && hours > 0) {
        sql += " WHERE ts >= ?";
        params.push(Date.now() - hours * 60 * 60 * 1000);
      }
      sql += " ORDER BY ts DESC LIMIT ?";
      params.push(limit);
      const rows = (sqlite as any).prepare(sql).all(...params);
      // Roll up by bail reason for quick visibility
      const bailReasonCounts: Record<string, number> = {};
      let totalEvaluations = 0;
      let totalCandidates = 0;
      let totalFires = 0;
      let totalRejects = 0;
      let topNearMissScore = 0;
      for (const r of rows) {
        totalEvaluations++;
        totalCandidates += r.candidates_seen || 0;
        totalFires += r.fireable_count || 0;
        totalRejects += r.rejected_count || 0;
        if (r.bail_reason) {
          bailReasonCounts[r.bail_reason] = (bailReasonCounts[r.bail_reason] || 0) + 1;
        }
        if (r.near_miss_top_score > topNearMissScore) topNearMissScore = r.near_miss_top_score;
      }
      res.json({
        count: rows.length,
        summary: { totalEvaluations, totalCandidates, totalFires, totalRejects, topNearMissScore, bailReasonCounts },
        rows,
      });
    } catch (e: any) {
      res.status(500).json({ error: "odte_eval_log_failed", message: e?.message });
    }
  });

  // 0DTE manual tick — force-runs the scheduler's pollOdteBangerAlerts logic
  // synchronously so you can verify gates without waiting 60s. Read-only diagnostic.
  app.post("/api/odte/manual-tick", async (_req, res) => {
    try {
      const { diagnoseOdte } = await import("./odteAlertEngine");
      // In-process route calls (internalApi.ts); Response-shaped so the
      // status checks below are unchanged.
      const [modelsResp, odteResp] = await Promise.all([
        internalFetch("/api/models?symbol=^GSPC&experimental=1"),
        internalFetch("/api/odte-tracker"),
      ]);
      if (!modelsResp.ok || !odteResp.ok) {
        return res.status(503).json({ dataState: "unavailable", reason: `upstream unavailable: /api/models ${modelsResp.status}, /api/odte/forward ${odteResp.status}`, error: "upstream_unavailable", models: modelsResp.status, odte: odteResp.status });
      }
      const models: any = await modelsResp.json();
      const odte: any = await odteResp.json();
      const daily = models.horizons?.daily;
      if (!daily) return res.status(503).json({ dataState: "unavailable", reason: "no daily horizon from /api/models (Schwab chain or spot unavailable)", error: "models_no_daily" });
      const audit = daily.audit ?? {};
      const spot = odte.spot ?? daily.spot ?? 0;
      const oneDayEM = daily.expectedMove ?? daily.oneDayEM ?? audit?.scenarioTargets?.oneDayEM ?? audit?.oneDayEM ?? 0;
      const now = new Date();
      const etParts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(now);
      const hh = parseInt(etParts.find((p) => p.type === "hour")?.value ?? "12", 10);
      const mm = parseInt(etParts.find((p) => p.type === "minute")?.value ?? "0", 10);
      const { eventDayKind, eventGateActions } = getTodayEventContext();
      const args: any = {
        spot, asOf: Date.now(), hourET: hh, minuteET: mm,
        audit: {
          slope: audit.slope, dfi: audit.dfi, gammaZone: audit.gammaZone,
          vannaBias: audit.vannaBias, mainPivot: audit.mainPivot, charmZero: audit.charmZero,
          vannaM: audit.vannaM, vommaPockets: audit.vommaPockets,
          realizedSigma20d: audit.realizedSigma20d, intradayPivot: audit.intradayPivot,
          wickZones: audit.wickZones, gex: audit.gex ?? null,
          sessionOpen: audit.sessionOpen ?? null, atmIV: audit.atmIV ?? null,
          vwapProfile: audit.vwapProfile ?? null,
          jumpRegime: audit.jumpRegime ?? null, jumpScore: audit.jumpScore ?? null,
          jumpFeatures: audit.jumpFeatures ?? null,
        },
        levels: (daily.levels ?? []).map((l: any) => ({ name: l.name, kind: l.kind, price: l.price, side: l.side, status: l.status, tag: l.tag })),
        contracts: (odte.contracts ?? []).map((c: any) => ({
          key: c.key, strike: c.strike, side: c.side,
          bid: c.bid, ask: c.ask, mid: c.mid, last: c.last,
          volume: c.volume, openInterest: c.openInterest, expiry: c.expiry,
          iv: c.iv ?? c.impliedVolatility ?? null,
        })),
        oneDayEM: typeof oneDayEM === "number" ? oneDayEM : 0,
        expiry: odte.expiry ?? null,
        eventDayKind, eventGateActions,
      };
      // readOnly: a manual HTTP tick must not push into the engine's spotHistory /
      // detectionHistory (it skewed the chop regime and transition detectors).
      const diag = await diagnoseOdte(args, { readOnly: true });
      // Nothing is saved: the scheduler keeps its own rejects each minute, and those rows are graded. A tick by hand
      // added a second copy of each one.
      res.json({
        spot, expiry: odte.expiry, levelsCount: args.levels.length, contractsCount: args.contracts.length,
        fireableCount: diag.fireable.length,
        rejectedCount: diag.rejected.length,
        rejected: diag.rejected.slice(0, 20).map((r: any) => ({ setup: r.alert.setup, side: r.alert.side, score: r.alert.grade.score, grade: r.alert.grade.letter, t1Pct: r.alert.t1?.estPctGain, reason: r.reason })),
        fireable: diag.fireable.slice(0, 5).map((a: any) => ({ setup: a.setup, side: a.side, score: a.grade.score, grade: a.grade.letter, t1Pct: a.t1?.estPctGain })),
      });
    } catch (e: any) {
      res.status(500).json({ error: "manual_tick_failed", message: e?.message, stack: e?.stack?.split("\n").slice(0, 3) });
    }
  });

  // 0DTE banger preview — evaluates the engine against current snapshots
  // and returns ALL candidate setups (gated and ungated) so the user can see
  // what the model is watching. Read-only: never posts to Discord.
  app.get("/api/odte-alert/preview", async (_req, res) => {
    try {
      const { evaluateOdte, formatOdteAlert, diagnoseOdte, FIRE_GATE, BANGER_MIN_PCT } = await import("./odteAlertEngine");
      const { getOdteSnapshot } = await import("./odteTracker");

      // Snapshot models via local /api/models (re-uses cache + in-flight dedup)
      const models: any = await internalJson("/api/models?symbol=^GSPC&experimental=1");
      const odte = getOdteSnapshot();
      if (!models?.horizons?.daily) {
        return res.status(503).json({ dataState: "unavailable", reason: "/api/models unavailable (Schwab chain or spot unavailable)", error: "models_unavailable" });
      }
      const daily = models.horizons.daily;
      const audit = daily.audit ?? {};
      const levels = (daily.levels ?? []).map((l: any) => ({
        name: l.name, kind: l.kind, price: l.price, side: l.side,
        status: l.status, tag: l.tag,
      }));
      const spot = odte.spot ?? daily.spot ?? 0;
      const oneDayEM =
        daily.expectedMove ??
        daily.oneDayEM ??
        daily.audit?.scenarioTargets?.oneDayEM ??
        daily.audit?.oneDayEM ??
        0;

      const now = new Date();
      const etParts = new Intl.DateTimeFormat("en-US", {
        timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hour12: false,
      }).formatToParts(now);
      const hh = parseInt(etParts.find((p) => p.type === "hour")?.value ?? "12", 10);
      const mm = parseInt(etParts.find((p) => p.type === "minute")?.value ?? "0", 10);

      const { eventDayKind, eventGateActions, expectedMoveBps: evtMoveBps } = getTodayEventContext();

      const args = {
        spot, asOf: Date.now(), hourET: hh, minuteET: mm,
        audit: {
          slope: audit.slope, dfi: audit.dfi, gammaZone: audit.gammaZone,
          vannaBias: audit.vannaBias, mainPivot: audit.mainPivot, charmZero: audit.charmZero,
          // 5-wire engine inputs (was being stripped, now forwarded):
          vannaM: audit.vannaM,
          vommaPockets: audit.vommaPockets,
          realizedSigma20d: audit.realizedSigma20d,
          intradayPivot: audit.intradayPivot,
          wickZones: audit.wickZones,
          // Papers G+H+K fields:
          gex: audit.gex ?? null,
          sessionOpen: audit.sessionOpen ?? null,
          atmIV: audit.atmIV ?? null,
          // Paper F+O Wire 7:
          vwapProfile: audit.vwapProfile ?? null,
          // Wire 9 — Paper M jump regime:
          jumpRegime: audit.jumpRegime ?? null,
          jumpScore: audit.jumpScore ?? null,
          jumpFeatures: audit.jumpFeatures ?? null,
        },
        levels,
        contracts: (odte.contracts ?? []).map((c: any) => ({
          key: c.key, strike: c.strike, side: c.side,
          bid: c.bid, ask: c.ask, mid: c.mid, last: c.last,
          volume: c.volume, openInterest: c.openInterest, expiry: c.expiry,
          iv: c.iv ?? c.impliedVolatility ?? null,
        })),
        oneDayEM: typeof oneDayEM === "number" ? oneDayEM : 0,
        expiry: odte.expiry ?? null,
        // Papers I+J: event-day gate
        eventDayKind,
        eventGateActions,
      };

      // readOnly: the preview endpoint is polled by the UI and must not mutate engine state.
      const diag = await diagnoseOdte(args, { readOnly: true });
      const { gradeEvidenceFor, odtePlanContracts } = await import("./odteGrader");
      const previews = diag.fireable.map((a) => ({
        ...a,
        formatted: formatOdteAlert(a, gradeEvidenceFor(a.grade.score), odtePlanContracts()).content,
      }));
      const rejectedSummary = diag.rejected.map(({ alert, reason }) => ({
        setup: alert.setup,
        side: alert.side,
        score: alert.grade.score,
        grade: alert.grade.letter,
        t1EstPct: alert.t1?.estPctGain ?? 0,
        t2EstPct: alert.t2?.estPctGain ?? 0,
        reason,
      }));
      res.json({
        fireGate: FIRE_GATE,
        bangerMinPct: BANGER_MIN_PCT,
        spot, oneDayEM,
        eventDayKind,
        eventGateActions,
        expectedMoveBps: evtMoveBps,
        audit: args.audit,
        fireable: previews,
        rejected: rejectedSummary,
        note: "Read-only preview. Shows ALL candidates with reject reasons. No alerts posted to Discord.",
      });
    } catch (e: any) {
      res.status(500).json({ error: "odte_preview_failed", message: e?.message ?? String(e), stack: String(e?.stack ?? "").split("\n").slice(0, 6) });
    }
  });

  // ─── Multi-timeframe SMA/EMA stack — for the Exit Brain ─────────────
  // GET /api/mtf-stack?symbol=$SPX (default)
  // Returns 6 timeframes (1m/5m/15m/30m/1h/4h) with 13EMA + 15/20/21 SMAs,
  // alignment, slope, health-for-long, health-for-short, and a composite
  // score weighted toward shorter TFs for 0DTE. Read-only.
  app.get("/api/mtf-stack", async (req, res) => {
    try {
      const { getMtfStack } = await import("./mtfStack");
      const symbol = String(req.query.symbol || "$SPX");
      const stack = await getMtfStack(symbol);
      res.json(stack);
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: "mtf_stack_failed", message: e?.message ?? String(e), stack: String(e?.stack ?? "").split("\n").slice(0, 6) });
    }
  });

  // ─── Reversion vs Extension classifier — for the Exit Brain ──────────
  // GET /api/rev-ext?symbol=$SPX (default)
  // Returns session VWAP + std-dev bands, RSI(2) on 1m & 5m, tape-state
  // classifier (EXTENDED_HIGH/LOW, MEAN_REVERTING_*, TRENDING_*, CHOP),
  // and reversionRisk-for-long / for-short scores 0..100. Read-only.
  app.get("/api/rev-ext", async (req, res) => {
    try {
      const { getRevExtSnapshot } = await import("./revExtClassifier");
      const symbol = String(req.query.symbol || "$SPX");
      const snap = await getRevExtSnapshot(symbol);
      res.json(snap);
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: "rev_ext_failed", message: e?.message ?? String(e), stack: String(e?.stack ?? "").split("\n").slice(0, 6) });
    }
  });

  // ─── Real-time CLOSE TARGETS compression ────────────────────────────
  // GET /api/realtime-targets?symbol=^GSPC
  // Blends sqrt-time decay, spot reanchor, and range-aware (HOD/LOD) methods,
  // weighted by regime (TREND vs CHOP via the gamma zone, STRONG vs WEAK via the flip distance). Read-only.
  app.get("/api/realtime-targets", async (req, res) => {
    try {
      const { computeRealtimeTargets } = await import("./realtimeTargets");
      const symbol = String(req.query.symbol || "^GSPC");
      // Pull live SPX models from local endpoint
      // In-process /api/models (internalApi.ts). Body read regardless of
      // status, as before; a missing daily horizon answers 503 below.
      const data: any = (await callInternal(`/api/models?symbol=${encodeURIComponent(symbol)}&experimental=1`)).body;
      const daily = data?.horizons?.daily;
      if (!daily) return res.status(503).json({ dataState: "unavailable", reason: "no daily horizon from /api/models (Schwab chain or spot unavailable)", error: "no_daily_horizon" });
      // No expected move, no close levels: the price itself does not stand in for them.
      if (!daily.audit?.scenarioTargets) return res.status(503).json({ dataState: "unavailable", reason: `expected move not read: ${daily.audit?.moveNotRead ?? "no reason given"}`, error: "move_not_read" });
      const out = await computeRealtimeTargets({
        spot: daily.spot,
        scenarioTargets: daily.audit.scenarioTargets,
        audit: daily.audit ?? {},
        symbol,
      });
      // Side-effect: feed raw regime into predictor history (fail-soft)
      try {
        const { recordRawRegime } = await import("./regimePredictor");
        recordRawRegime(out.diag.regimeRaw as any);
      } catch {}
      res.json(out);
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: "realtime_targets_failed", message: e?.message ?? String(e) });
    }
  });

  // GET /api/edge/stats?windowDays=30
  // Closed-loop edge tracking: rolling hit-rates, calibration, threshold suggestions.
  app.get("/api/edge/stats", async (req, res) => {
    try {
      const { computeEdgeStats } = await import("./edgeStats");
      const windowDays = Math.max(7, Math.min(730, Number(req.query.windowDays) || 30));
      const stats = computeEdgeStats(windowDays);
      res.json(stats);
    } catch (e: any) {
      res.status(500).json({ error: "edge_stats_failed", message: e?.message ?? String(e) });
    }
  });

  // POST /api/edge/grade-now
  // Manually trigger the grader (debug / on-demand). Idempotent.
  app.post("/api/edge/grade-now", async (_req, res) => {
    try {
      const { runGrader } = await import("./outcomeLogger");
      const summary = await runGrader(Date.now());
      const { gradeOdteAlerts } = await import("./odteGrader");
      const odte = await gradeOdteAlerts(Date.now());
      res.json({ ...summary, odte });
    } catch (e: any) {
      res.status(500).json({ error: "grade_failed", message: e?.message ?? String(e) });
    }
  });

  // POST /api/position-sizer — risk-first contract sizing (the UI card existed
  // but this route was never registered; sizePosition only ran inside the alert
  // engine). Wired as part of MISSION FIX #2.
  app.post("/api/position-sizer", async (req, res) => {
    try {
      const { sizePosition } = await import("./positionSizer");
      const b = req.body ?? {};
      const accountSize = Number(b.accountSize), entryPrice = Number(b.entryPrice), stopPrice = Number(b.stopPrice), gradeScore = Number(b.gradeScore);
      if (!isFinite(accountSize) || accountSize <= 0 || !isFinite(entryPrice) || entryPrice <= 0 || !isFinite(stopPrice) || !isFinite(gradeScore)) {
        return res.status(400).json({ error: "bad_input", message: "accountSize, entryPrice, stopPrice, gradeScore required (positive numbers)" });
      }
      res.json(sizePosition({
        accountSize, entryPrice, stopPrice, gradeScore,
        maxRiskPct: b.maxRiskPct != null ? Number(b.maxRiskPct) : undefined,
        targetPct: b.targetPct != null ? Number(b.targetPct) : undefined,
        kellyFraction: b.kellyFraction != null ? Number(b.kellyFraction) : undefined,
        feePerContract: b.feePerContract != null ? Number(b.feePerContract) : undefined,
        stopSlippage: b.stopSlippage != null ? Number(b.stopSlippage) : undefined,
        product: typeof b.product === "string" ? b.product : undefined,
        maxGapLossPct: b.maxGapLossPct != null ? Number(b.maxGapLossPct) : undefined,
      }));
    } catch (e: any) {
      res.status(500).json({ error: "sizer_failed", message: e?.message ?? String(e) });
    }
  });

  // TIER 4 — POST /api/edge/hazard
  // 0DTE hazard engine: p(target before stop) + conditional survival curve,
  // fitted on synthetic entries over real SPX minute candles.
  // body: { entryPrice, delta?, strike?, spot?, side ("call"|"put"), targetPct?, stopPct?, entryTimeET? ("HH:MM"), minutesHeld? }
  app.post("/api/edge/hazard", async (req, res) => {
    try {
      const hz = await import("./hazardEngine");
      const b = req.body ?? {};
      const entryPrice = Number(b.entryPrice);
      const side = b.side === "put" ? "put" : "call";
      const targetPct = Number.isFinite(Number(b.targetPct)) ? Number(b.targetPct) : 50;
      const stopPct = Number.isFinite(Number(b.stopPct)) ? Number(b.stopPct) : 20;
      const minutesHeld = Math.max(0, Number(b.minutesHeld) || 0);
      if (!Number.isFinite(entryPrice) || entryPrice <= 0) {
        return res.status(400).json({ error: "bad_input", message: "entryPrice (positive number) required" });
      }
      // Entry minute-of-day: explicit HH:MM ET, else now minus minutesHeld
      let entryMod: number;
      if (typeof b.entryTimeET === "string" && /^\d{1,2}:\d{2}$/.test(b.entryTimeET)) {
        const [hh, mm] = b.entryTimeET.split(":").map(Number);
        entryMod = (hh - 9) * 60 + mm - 30;
      } else {
        const nowET = new Date().toLocaleString("en-US", { timeZone: "America/New_York", hour12: false, hour: "2-digit", minute: "2-digit" });
        const [hh, mm] = nowET.split(":").map(Number);
        entryMod = (hh - 9) * 60 + mm - 30 - minutesHeld;
      }
      entryMod = Math.max(0, Math.min(374, entryMod));
      // Delta: explicit, or estimated from strike+spot
      let absDelta = Number(b.delta);
      if (!Number.isFinite(absDelta) || absDelta <= 0) {
        const strike = Number(b.strike), spot = Number(b.spot);
        // No delta is assumed: without one the option's targets cannot be turned into index points.
        if (!(strike > 0 && spot > 0)) return res.status(400).json({ error: "bad_input", message: "delta not read: send the option's delta, or its strike and the index price" });
        const dayUnitPts = hz.currentDayUnit();
        if (dayUnitPts == null) return res.status(422).json({ error: "delta not read: no whole session of minute bars is on file to estimate it from", sampleSize: 0 });
        absDelta = hz.estimateOdteDelta({ spot, strike, side: side === "call" ? "C" : "P", minutesRemaining: Math.max(1, sessionLengthAt(Date.now()) - entryMod - minutesHeld), dayUnitPts });
      }
      absDelta = Math.min(0.9, Math.max(0.1, Math.abs(absDelta)));
      const targetPts = hz.optionPctToPoints(targetPct, entryPrice, absDelta);
      const stopPts = hz.optionPctToPoints(stopPct, entryPrice, absDelta);
      const result = hz.computeHazard({ entryMod, minutesLeft: sessionLengthAt(Date.now()) - entryMod, targetPts, stopPts, direction: side === "call" ? "up" : "down" });
      if ("error" in result) return res.status(422).json(result);
      const breakevenP = stopPct / (targetPct + stopPct) + 0.04; // + friction pad
      const step = result.curve.reduce((best, p) => (Math.abs(p.minute - minutesHeld) < Math.abs(best.minute - minutesHeld) ? p : best), result.curve[0]);
      const condPWin = step?.condPWin ?? null;
      res.json({
        ...result,
        breakevenP,
        inputs: { entryPrice, side, targetPct, stopPct, absDelta: Number(absDelta.toFixed(2)), targetPts: Number(targetPts.toFixed(1)), stopPts: Number(stopPts.toFixed(1)), entryMod, minutesHeld },
        now: { minutesHeld, condPWin, verdict: condPWin == null ? "INSUFFICIENT" : condPWin >= breakevenP ? "HOLD" : "EXIT" },
      });
    } catch (e: any) {
      res.status(500).json({ error: "hazard_failed", message: e?.message ?? String(e) });
    }
  });

  // TIER 4 — GET /api/edge/hazard/status — coverage + empirical refit readiness
  app.get("/api/edge/hazard/status", async (_req, res) => {
    try {
      const hz = await import("./hazardEngine");
      res.json(hz.hazardStatus());
    } catch (e: any) {
      res.status(500).json({ error: "hazard_status_failed", message: e?.message ?? String(e) });
    }
  });

  // MISSION FIX #1 — GET /api/edge/calibration
  // Empirical grade->win-probability calibration (isotonic fit + Wilson CIs).
  app.get("/api/edge/calibration", async (_req, res) => {
    try {
      const { getCalibrationReport } = await import("./gradeCalibration");
      res.json(getCalibrationReport());
    } catch (e: any) {
      res.status(500).json({ error: "calibration_failed", message: e?.message ?? String(e) });
    }
  });

  // GET /api/record/signals: one read-only record of what each signal source has logged and graded, each on
  // its own basis (server/signalRecord.ts). Never pooled into one figure. Behind the /api access gate like its neighbours.
  app.get("/api/record/signals", async (_req, res) => {
    try {
      const { getSignalRecord } = await import("./signalRecord");
      res.setHeader("Cache-Control", "no-store");
      res.json(await getSignalRecord());
    } catch (e: any) {
      res.status(500).json({ error: "signal_record_failed", message: e?.message ?? String(e) });
    }
  });

  // MISSION FIX #2 — POST /api/edge/survival
  // Does the edge survive costs? Evidence = the realized option ledger the
  // sizer uses (net of the fee); theta repriced when contract inputs are sent.
  // body: { gradeScore, bid, ask, targetPct, stopPct, expectedHoldMin?, feePerContract?, product?,
  //         spot?, strike?, type? ("C"|"P"), expiry? (YYYY-MM-DD), symbol?, iv? }
  app.post("/api/edge/survival", async (req, res) => {
    try {
      const { computeEdgeSurvival } = await import("./edgeSurvival");
      const { resolveFeePerContract } = await import("./sizingMath");
      const { loadOptionLedgerBucket } = await import("./odteGrader");
      const b = req.body ?? {};
      const gradeScore = Number(b.gradeScore);
      const bid = Number(b.bid), ask = Number(b.ask);
      const targetPct = Number(b.targetPct), stopPct = Number(b.stopPct);
      if (!isFinite(gradeScore) || !isFinite(bid) || !isFinite(ask) || !isFinite(targetPct) || !isFinite(stopPct)) {
        return res.status(400).json({ error: "bad_input", message: "gradeScore, bid, ask, targetPct, stopPct required (numbers)" });
      }
      const num = (v: any) => (v != null && v !== "" && isFinite(Number(v)) ? Number(v) : null);
      // Same fee rule as the sizer: explicit fee, else $0.65 for equity/ETF
      // options, else (index root, no fee) not counted and labelled.
      const fee = resolveFeePerContract(num(b.feePerContract), typeof b.product === "string" ? b.product : null);
      let bucket = null;
      try { bucket = loadOptionLedgerBucket(gradeScore, Date.now(), fee ?? 0); } catch { bucket = null; }
      res.json(computeEdgeSurvival({
        gradeScore, bid, ask, targetPct, stopPct,
        theta: num(b.theta),
        expectedHoldMin: num(b.expectedHoldMin) ?? undefined,
        feePerContract: fee,
        spot: num(b.spot), strike: num(b.strike),
        type: b.type === "C" || b.type === "P" ? b.type : null,
        expiry: typeof b.expiry === "string" ? b.expiry.slice(0, 10) : null,
        symbol: typeof b.symbol === "string" ? b.symbol : null,
        iv: num(b.iv),
      }, bucket));
    } catch (e: any) {
      res.status(500).json({ error: "survival_failed", message: e?.message ?? String(e) });
    }
  });

  // CRYPTO DEGEN DESK — feed / health / signals
  app.get("/api/crypto/context", async (_req, res) => {
    try {
      const context = await getCryptoContext();
      res.json(context);
    }
    catch { res.status(503).json({ error: "crypto_context_unavailable", message: "Context is unavailable; no missing value is treated as zero." }); }
  });
  app.get("/api/crypto/feed", (_req, res) => {
    try { res.json(getCryptoFeed()); }
    catch (e: any) { res.status(500).json({ error: "crypto_feed_failed", message: e?.message ?? String(e) }); }
  });
  // One coin's 1-minute tape, read because a person opened it; inside GeckoTerminal's allowance (shared/geckoBudget.ts).
  app.get("/api/crypto/candles/:pair", async (req, res) => {
    try { res.json(await readTapeForOpen(String(req.params.pair))); }
    catch (e: any) { res.status(500).json({ error: "crypto_candles_failed", message: e?.message ?? String(e) }); }
  });
  app.get("/api/crypto/health", (_req, res) => {
    try { res.json(getCryptoHealth()); }
    catch (e: any) { res.status(500).json({ error: "crypto_health_failed", message: e?.message ?? String(e) }); }
  });
  app.get("/api/crypto/signals", (_req, res) => {
    try { res.json(getCryptoSignals()); }
    catch (e: any) { res.status(500).json({ error: "crypto_signals_failed", message: e?.message ?? String(e) }); }
  });
  // MAJORS MODEL (server/coinProjection.ts, shared/coinProjection.ts): BTC, ETH, SOL or LTC at 1, 7, 30 and 90 days, sized from the coin's own daily swings; its link to Bitcoin (BTC: to QQQ); dated macro context. Read-only, nothing saved.
  app.get("/api/crypto/majors-model", async (req, res) => {
    try {
      const coin = String(req.query.coin ?? "").trim().toUpperCase();
      if (!isCoin(coin)) return res.status(400).json({ error: "unknown_coin", message: `coin must be one of ${COINS.join(", ")}`, allowed: [...COINS] });
      const { buildCoinProjection } = await import("./coinProjection");
      res.setHeader("Cache-Control", "no-store");
      res.json(await buildCoinProjection(coin));
    } catch (e: any) { res.status(500).json({ error: "crypto_majors_model_failed", message: e?.message ?? String(e) }); }
  });
  // REPLAY (shared/cryptoReplay.ts): the logged record re-read under the current rule book; timing, cap bands, features vs outcome, in/out-of-sample. Descriptive.
  app.get("/api/crypto/replay", (_req, res) => {
    try { res.setHeader("Cache-Control", "no-store"); res.json(getCryptoReplay()); }
    catch (e: any) { res.status(500).json({ error: "crypto_replay_failed", message: e?.message ?? String(e) }); }
  });

  // CONTRACT AUTOPSY (server/cryptoEngine.ts runCryptoAutopsy): one fresh read of a pasted Solana token address, every desk rule laid out gate by gate, plus a holder-dump stress test. Never stored, never graded.
  app.get("/api/crypto/autopsy", async (req, res) => {
    try {
      res.setHeader("Cache-Control", "no-store");
      const out = await runCryptoAutopsy(req.query.mint);
      res.json(out); // the payload carries its own dataState: invalid_input, not_found, rate_limited, source_failed, ok
    } catch (e: any) { res.status(500).json({ error: "crypto_autopsy_failed", message: e?.message ?? String(e) }); }
  });

  // COMMUNITY WATCH — settled tokens: range position, survival counts and
  // execution cost (server/cryptoCommunity.ts). Writes are personal-edition only.
  app.get("/api/crypto/community", (_req, res) => {
    try { res.json(getCommunityWatch()); }
    catch (e: any) { res.status(500).json({ error: "crypto_community_failed", message: e?.message ?? String(e) }); }
  });
  app.post("/api/crypto/community", (req, res) => {
    if (!featureAllowed("community-watchlist", editionFromEnv())) {
      return res.status(403).json({ error: "personal_edition_only", message: "the watchlist is edited by the owner in the personal edition" });
    }
    const out = addCommunityToken(String(req.body?.tokenAddress ?? ""), req.body?.label ?? null);
    if (!out.ok) return res.status(400).json({ error: "invalid_token", message: out.error });
    res.json({ ok: true, entry: out.entry });
  });
  app.delete("/api/crypto/community/:tokenAddress", (req, res) => {
    if (!featureAllowed("community-watchlist", editionFromEnv())) {
      return res.status(403).json({ error: "personal_edition_only", message: "the watchlist is edited by the owner in the personal edition" });
    }
    res.json({ ok: true, removed: removeCommunityToken(String(req.params.tokenAddress ?? "")) });
  });

  // T1/T2 AUTO-DERIVATION — POST /api/edge/targets
  // Body: { spot: number, side?: "call"|"put", levels: [{kind, name, price}] }
  // Omit side to get both directions. Same engine the eod-setup brief uses.
  app.post("/api/edge/targets", async (req, res) => {
    try {
      const spot = Number(req.body?.spot);
      const levels = Array.isArray(req.body?.levels) ? req.body.levels : [];
      if (!Number.isFinite(spot) || spot <= 0) {
        return res.status(400).json({ error: "bad_request", message: "spot (number > 0) required" });
      }
      if (levels.length === 0) {
        return res.status(400).json({ error: "bad_request", message: "levels array required: [{kind, name, price}]" });
      }
      const side = req.body?.side;
      if (side === "call" || side === "put") {
        return res.json(deriveTargets({ spot, side, levels }));
      }
      res.json(deriveBothSides(spot, levels));
    } catch (e: any) {
      res.status(500).json({ error: "targets_failed", message: e?.message ?? String(e) });
    }
  });

  // MISSION FIX #4 — GET /api/edge/walkforward
  // Non-overlapping stride-sampled backtest aggregates + baseline comparison.
  app.get("/api/edge/walkforward", async (_req, res) => {
    try {
      const { getWalkForwardSummary } = await import("./backtest");
      res.json(getWalkForwardSummary());
    } catch (e: any) {
      res.status(500).json({ error: "walkforward_failed", message: e?.message ?? String(e) });
    }
  });

  // MISSION FIX #7 — GET /api/edge/orthogonality
  // Which whale-gate features carry independent information (v1 marginal lift).
  app.get("/api/edge/orthogonality", async (_req, res) => {
    try {
      const { getOrthogonalityReport } = await import("./orthogonality");
      res.json(getOrthogonalityReport());
    } catch (e: any) {
      res.status(500).json({ error: "orthogonality_failed", message: e?.message ?? String(e) });
    }
  });

  // MISSION FIX #6 — GET /api/breadth
  // Sampled participation breadth from the Schwab daily-bars cache.
  app.get("/api/breadth", async (_req, res) => {
    try {
      const { getBreadthSnapshot } = await import("./breadth");
      res.json(getBreadthSnapshot());
    } catch (e: any) {
      res.status(500).json({ error: "breadth_failed", message: e?.message ?? String(e) });
    }
  });

  // GET /api/edge/backups
  // List local DB backup snapshots with sizes + capture timestamps.
  app.get("/api/edge/backups", async (_req, res) => {
    try {
      const { listBackups } = await import("./dbBackup");
      res.json({ backups: listBackups() });
    } catch (e: any) {
      res.status(500).json({ error: "backups_list_failed", message: e?.message ?? String(e) });
    }
  });

  // POST /api/edge/backup-now
  // Force an immediate DB snapshot (admin/debug).
  app.post("/api/edge/backup-now", async (_req, res) => {
    try {
      const { runBackup } = await import("./dbBackup");
      res.json(await runBackup());
    } catch (e: any) {
      res.status(500).json({ error: "backup_failed", message: e?.message ?? String(e) });
    }
  });

  // POST /api/backtest/whale-alerts
  // Replays past whale_alerts from SQLite against underlying price history
  // to estimate hypothetical P&L. Body: { from, to, symbol?, type?, notional?, maxDte? }
  app.post("/api/backtest/whale-alerts", async (req, res) => {
    try {
      const { runBacktest } = await import("./whaleBacktest");
      const params = (req.body ?? {}) as any;
      const summary = await runBacktest({
        from: params.from,
        to: params.to,
        symbol: params.symbol,
        type: params.type,
        notional: params.notional,
        maxDte: params.maxDte,
        feePerContract: params.feePerContract != null ? Number(params.feePerContract) : undefined,
      });
      // A failed alert-history read is an error with its reason, not "no trades".
      res.status(summary.dataState === "error" ? 503 : 200).json(summary);
    } catch (e: any) {
      res.status(500).json({ error: "backtest_failed", message: e?.message ?? String(e) });
    }
  });

  // GET /api/regime/predict?symbol=^GSPC&horizonMinutes=20
  // The regime as read now, with a hand-set heuristic score per bucket (not a
  // forecast: the top bucket is always the current regime). Pulls live audit from
  // /api/models, scores regimes via the current gamma regime + IV term + gamma
  // flip proximity + session time + recent flip frequency. Read-only.
  app.get("/api/regime/predict", internalRoute("/api/regime/predict", async (req, res) => {
    try {
      const { predictTransition } = await import("./regimePredictor");
      const symbol = String(req.query.symbol || "^GSPC");
      const horizonMinutes = Math.max(5, Math.min(120, Number(req.query.horizonMinutes) || 20));
      // In-process /api/models (internalApi.ts). Body read regardless of
      // status, as before; a missing daily horizon answers 503 below.
      // peek=1 (tab headlines): read the current models build, never start one.
      const peek = String(req.query.peek ?? "") === "1";
      // A peek reads the raw cached build: predictTransition uses only build
      // fields (gamma zone, gamma flip, slope, term DoD, spot, pivot, EM, vanna,
      // charm zero), none of /api/models' post-processing, so no Schwab read.
      let data: any;
      if (peek) {
        const p = peekModelsForKey(String(symbol).toUpperCase() === "SPY" ? "SPY" : "^GSPC", true);
        if (!p.data) return res.status(503).json({ dataState: "unavailable", reason: p.reason, error: "not_built" });
        data = p.data;
      } else {
        data = (await callInternal(`/api/models?symbol=${encodeURIComponent(symbol)}&experimental=1`)).body;
      }
      const daily = data?.horizons?.daily;
      if (!daily) return res.status(503).json({ dataState: "unavailable", reason: "no daily horizon from /api/models (Schwab chain or spot unavailable)", error: "no_daily_horizon" });

      // Macro snapshot — fail-soft
      let macro: { vixTermRatio: number | null; dxyDelta: number | null; tnxDelta: number | null } | null = null;
      try {
        const v = await fetchVixTermData();
        const ratio = v.vix9d != null && v.vix != null && v.vix > 0 ? v.vix9d / v.vix : null;
        macro = { vixTermRatio: ratio, dxyDelta: null, tnxDelta: null };
      } catch { macro = null; }

      // Whale pressure last 30min — net signed premium normalized
      let whalePressure: number | null = null;
      try {
        const { getWhaleAlertHistory } = await import("./whalePersistence");
        const cutoff = Date.now() - 30 * 60_000;
        const recent = getWhaleAlertHistory({ days: 1, symbol: "SPY", limit: 100 })
          .filter((w: any) => w.detectedAt >= cutoff);
        if (recent.length >= 3) {
          let netSigned = 0;
          let totalAbs = 0;
          for (const w of recent) {
            const sign = w.type === "C" ? 1 : -1;
            netSigned += sign * w.premium;
            totalAbs += w.premium;
          }
          whalePressure = totalAbs > 0 ? Math.max(-1, Math.min(1, netSigned / totalAbs)) : 0;
        }
      } catch { whalePressure = null; }

      const out = predictTransition({
        audit: daily.audit ?? {},
        spot: daily.spot,
        horizonMinutes,
        macro,
        whalePressure,
      });
      // Side-effect: feed predictor's rolling history so it exits "warming" within
      // a few polls. Without this, the panel stays at 0/5 samples forever.
      try {
        const { recordRawRegime } = await import("./regimePredictor");
        const rawNow = (out as any).currentRegime;
        if (rawNow) recordRawRegime(rawNow);
      } catch {}
      // Closed-loop edge tracking (throttled).
      try {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const { logRegimeCallPrediction } = require("./outcomeLogger");
        const key = `${symbol}|${horizonMinutes}`;
        const last = regimeLogThrottle.get(key) ?? 0;
        const now = Date.now();
        const top = (out as any)?.candidates?.[0];
        // Always refresh the in-memory regime cache so flow alerts can decorate.
        if (top) {
          try {
            // eslint-disable-next-line @typescript-eslint/no-var-requires
            const { setRegimeSnapshot } = require("./regimeStateCache");
            setRegimeSnapshot({
              symbol,
              topCandidate: top.regime,
              topProbability: top.probability,
              currentRegime: (out as any).currentRegime ?? null,
              confidence: (out as any).confidence ?? 0,
              capturedAt: now,
            });
          } catch {}
        }
        if (now - last >= 5 * 60 * 1000) {
          regimeLogThrottle.set(key, now);
          if (top) {
            logRegimeCallPrediction({
              symbol,
              currentRegime: (out as any).currentRegime,
              topCandidate: top.regime,
              topProbability: top.probability,
              confidence: (out as any).confidence ?? 0,
              drivers: (out as any).drivers ?? [],
              horizonMinutes,
              capturedAt: now,
            });
          }
        }
      } catch {
        // never block route on logging
      }
      res.json({ symbol, ...out });
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ error: "regime_predict_failed", message: e?.message ?? String(e) });
    }
  }));

  // ToS-style 5-min intraday chart for a single contract (key = contractKey)
  app.get("/api/odte-tracker/chart", (req, res) => {
    try {
      const key = String(req.query.key || "");
      const bucketMs = Math.max(15_000, Math.min(60 * 60_000, Number(req.query.bucketMs) || 5 * 60_000));
      if (!key) return res.status(400).json({ error: "missing_key" });
      res.json(getContractChart(key, bucketMs));
    } catch (e: any) {
      res.status(500).json({ error: "chart_failed", message: e?.message });
    }
  });

  // ─── Cosmos: astrology/astronomy intel brief + live engine ────────────────
  type CosmosLlmResult = Array<{ text: string | null; error: string | null; dropped: number }>;
  const cosmosLlmCache = new Map<string, { at: number; ttlMs: number; data: CosmosLlmResult }>();
  const cosmosLlmInflight = new Map<string, Promise<CosmosLlmResult>>();
  // GET /api/cosmos/outlook — weekly (7d) + monthly (30d) forward astro
  // outlook. Deterministic baseline always returned. If ANTHROPIC_API_KEY /
  // OPENAI_API_KEY are set, LLM-enhanced narrative returned alongside.
  app.get("/api/cosmos/outlook", async (req, res) => {
    try {
      const dateParam = typeof req.query.date === "string" ? new Date(req.query.date) : new Date();
      const date = isNaN(dateParam.getTime()) ? new Date() : dateParam;
      const weekly = buildWeeklyOutlook(date);
      const monthly = buildMonthlyOutlook(date);

      const hasAnthropicKey = !!process.env.ANTHROPIC_API_KEY;
      const hasOpenAiKey = !!process.env.OPENAI_API_KEY;

      async function enhanceWithClaude(markdown: string): Promise<string> {
        if (!hasAnthropicKey) throw new Error("ANTHROPIC_API_KEY not configured");
        const anthropic = new Anthropic();
        const msg = await anthropic.messages.create({
          model: "claude_sonnet_4_6",
          max_tokens: 1800,
          system: OUTLOOK_SYSTEM_PROMPT,
          messages: [{ role: "user", content: markdown }],
        });
        const block = msg.content.find((b) => b.type === "text");
        return (block as any)?.text ?? "";
      }

      async function enhanceWithGpt(markdown: string): Promise<string> {
        if (!hasOpenAiKey) throw new Error("OPENAI_API_KEY not configured");
        const openai = new OpenAI();
        const r: any = await (openai.responses as any).create({
          model: "gpt_5_1",
          input: `${OUTLOOK_SYSTEM_PROMPT}\n\n---\n\n${markdown}`,
        });
        return r.output_text ?? "";
      }

      // The four LLM calls are cached per day (ET date of the request) for
      // 6 h, or 15 min after any failure, with in-flight de-duplication, so
      // they do not run on every request. Their text passes the
      // deterministic trade-instruction filter before it is served.
      const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(date);
      const cacheKey = `${dayKey}:${hasAnthropicKey ? 1 : 0}${hasOpenAiKey ? 1 : 0}`;
      const hit = cosmosLlmCache.get(cacheKey);
      let llm: CosmosLlmResult;
      if (hit && Date.now() - hit.at < hit.ttlMs) {
        llm = hit.data;
      } else {
        let pending = cosmosLlmInflight.get(cacheKey);
        if (!pending) {
          pending = Promise.allSettled([
            enhanceWithClaude(weekly.markdown),
            enhanceWithGpt(weekly.markdown),
            enhanceWithClaude(monthly.markdown),
            enhanceWithGpt(monthly.markdown),
          ]).then((settled) => {
            const data = settled.map((r) => {
              if (r.status === "rejected") return { text: null, error: String((r as any).reason?.message ?? r.reason), dropped: 0 };
              const f = filterTradeInstructions(r.value);
              return { text: f.text, error: null, dropped: f.dropped };
            }) as CosmosLlmResult;
            const anyFailed = data.some((d) => d.error != null);
            cosmosLlmCache.set(cacheKey, { at: Date.now(), ttlMs: anyFailed ? 15 * 60_000 : 6 * 3600_000, data });
            if (cosmosLlmCache.size > 31) cosmosLlmCache.delete(cosmosLlmCache.keys().next().value as string);
            return data;
          }).finally(() => { cosmosLlmInflight.delete(cacheKey); });
          cosmosLlmInflight.set(cacheKey, pending);
        }
        llm = await pending;
      }
      const cachedAt = cosmosLlmCache.get(cacheKey)?.at ?? Date.now();
      const [wC, wG, mC, mG] = llm;

      res.json({
        weekly: {
          ...weekly,
          claude: wC.text,
          gpt: wG.text,
          errors: { claude: wC.error, gpt: wG.error },
          filteredSentences: { claude: wC.dropped, gpt: wG.dropped },
        },
        monthly: {
          ...monthly,
          claude: mC.text,
          gpt: mG.text,
          errors: { claude: mC.error, gpt: mG.error },
          filteredSentences: { claude: mC.dropped, gpt: mG.dropped },
        },
        meta: {
          llmEnhancersEnabled: { claude: hasAnthropicKey, gpt: hasOpenAiKey },
          generatedAt: new Date().toISOString(),
          llmCachedAt: new Date(cachedAt).toISOString(),
          llmFilter: "sentences with trade, size, hedge, options or direction instructions are removed deterministically",
        },
      });
    } catch (e) {
      res.status(500).json({ error: (e as Error).message });
    }
  });

  // GET /api/cosmos — unified snapshot (positions, aspects, phase, natal
  // transits, daily brief) + NOAA Kp live + taxonomy + live-lit taxonomy states
  // + books + academic papers + edge rules. All pure/deterministic except Kp.
  app.get("/api/cosmos", async (req, res) => {
    try {
      const dateParam = typeof req.query.date === "string" ? new Date(req.query.date) : new Date();
      const date = isNaN(dateParam.getTime()) ? new Date() : dateParam;
      const snapshot = buildCosmosSnapshot(date);
      let kp = null as Awaited<ReturnType<typeof fetchNoaaKp>> | null;
      try {
        kp = await fetchNoaaKp();
      } catch (e) {
        kp = null;
      }
      const live = taxonomyLiveStates(snapshot, kp);
      res.json({
        snapshot,
        kp,
        taxonomy: TAXONOMY,
        taxonomyLive: live,
        books: BOOKS,
        papers: ACADEMIC_PAPERS,
        rules: EDGE_RULES,
        honestEdge: HONEST_EDGE_ASSESSMENT,
      });
    } catch (e) {
      res.status(500).json({ error: (e as Error).message });
    }
  });

  // Kick off tracker poller
  startOdteTracker(4_000);
  // Crypto degen desk — GeckoTerminal/DexScreener/RSS engines + watchdog.
  // Free public APIs, no keys, independent of the Schwab data path.
  try { startCryptoEngines(); } catch (e: any) { console.warn(`[crypto] failed to start: ${e?.message ?? e}`); }
  // The Majors model's first read of each coin, so the Crypto tab's first open does not wait on the exchange.
  void import("./coinProjection").then((m) => m.warmCoinProjections()).catch((e: any) => console.warn(`[majorsModel] not warmed: ${e?.message ?? e}`));
  try { startPcrRecorder(); } catch (e: any) { console.warn(`[flow] P/C recorder failed to start: ${e?.message ?? e}`); }
  // Volume per option contract in five-minute steps, from every fresh chain already being read.
  // The same chains also keep the posted open interest of the whale contracts being followed (Active Flow's %LEFT).
  void Promise.all([import("./schwab"), import("./contractVolume"), import("./activeFlowOi")])
    .then(([sch, cv, wo]) => sch.setChainObserver((symbol, chain, asOfMs, oiPosted, meta) => {
      cv.recordChainVolumes(symbol, chain, asOfMs, oiPosted, meta);
      try { wo.recordWhaleOi(symbol, chain, asOfMs, oiPosted); } catch { /* the volume record is unaffected */ }
    }))
    .catch((e: any) => console.warn(`[contractVolume] not started: ${e?.message ?? e}`));
  // The full chain of SPY, SPX and QQQ on a five-minute clock, so that record reaches every expiration.
  // The stock projections of a short list, built once each morning so their coverage record grows.
  void Promise.all([import("./projectionRecordStore"), import("./stockProjection")]).then(([r, p]) => r.startProjectionRecord((s) => p.buildStockProjection(s))).catch((e: any) => console.warn(`[projectionRecord] not started: ${e?.message ?? e}`));
  // The unusual-volume areas of a short list, built once after each close so their record grows.
  void Promise.all([import("./volumeAreaRecord"), import("./volumeAreas")]).then(([r, a]) => r.startAreaRecord((s) => a.buildVolumeAreas(s))).catch((e: any) => console.warn(`[volumeAreaRecord] not started: ${e?.message ?? e}`));
  // Big orders: every expiry of a wide list on a third of the request budget, on-screen tickers first.
  try { startBigOrdersScan(); } catch (e: any) { console.warn(`[bigOrders] not started: ${e?.message ?? e}`); }
  // One read a morning of the four cards no record kept, graded after the close (shared/morningReads.ts).
  void import("./morningReads").then((m) => m.startMorningReads()).catch((e: any) => console.warn(`[morningReads] not started: ${e?.message ?? e}`));
  void import("./outlookWindowRecord").then((m) => m.startOutlookWeekRecorder()).catch((e: any) => console.warn(`[outlookWeekRecord] not started: ${e?.message ?? e}`));
  void import("./flowCollector").then((m) => m.startFlowCollector()).catch((e: any) => console.warn(`[flowCollector] not started: ${e?.message ?? e}`));
  // FINRA's free daily off-exchange files for the Chart tab's dark pool levels (owner approval 2026-12-13); not in the demo edition.
  if (editionFromEnv() !== "demo") void import("./finraOffExchange").then((m) => m.startFinraDaily()).catch((e: any) => console.warn(`[finra] not started: ${e?.message ?? e}`));
  try { startCommunityEngine(); } catch (e: any) { console.warn(`[community] failed to start: ${e?.message ?? e}`); }
  try { startSetupEngine(); } catch (e: any) { console.warn(`[setups] failed to start: ${e?.message ?? e}`); }
  try { const { startProtocolEngine } = await import("./protocolEngine"); startProtocolEngine(); } catch (e: any) { console.warn(`[protocols] failed to start: ${e?.message ?? e}`); }
  try { startResearchStore(); } catch (e: any) { console.warn(`[research] failed to start: ${e?.message ?? e}`); }
  // The price physics engine (server/physicsEngine.ts): SPX daily bars, the history test after each new bar, and its record.
  void import("./physicsEngine").then((m) => m.startPhysicsEngine()).catch((e: any) => console.warn(`[engine] not started: ${e?.message ?? e}`));
  // Into the close (server/intoCloseRecord.ts): one row a session, 30 minutes before the close, graded after it.
  void import("./intoCloseRecord").then((m) => m.startIntoCloseRecord()).catch((e: any) => console.warn(`[intoClose] not started: ${e?.message ?? e}`));
  try { import("./odteMapLedger").then((m) => m.startOdteMapLedger()).catch((e: any) => console.warn(`[odte-map] failed to start: ${e?.message ?? e}`)); } catch (e: any) { console.warn(`[odte-map] failed to start: ${e?.message ?? e}`); }
  // The 0DTE opening re-read (server/openingRead.ts): pre-market map, six marks from 9:35 to 10:00 AM ET, the lock.
  void import("./openingRead").then((m) => m.startOpeningReads()).catch((e: any) => console.warn(`[opening-read] not started: ${e?.message ?? e}`));
  // The Game plan: our plan saved at the start of each window, every plan graded once its window has closed (server/gamePlan.ts).
  void import("./gamePlan").then((m) => m.startGamePlans()).catch((e: any) => console.warn(`[game-plan] not started: ${e?.message ?? e}`));

  // Kick off MM-matrix scheduler (10/13/15:30 ET snapshots, 16:30 grading)
  startMmScheduler();
  startDiscordScheduler();
  startTradeEnvironmentWatch();

  // Kick off closed-loop edge grader (30-min cadence, idempotent)
  try {
    const { startGraderScheduler } = await import("./outcomeLogger");
    startGraderScheduler();
  } catch (e: any) {
    console.warn(`[outcomeGrader] failed to start: ${e?.message ?? e}`);
  }

  // Kick off DB backup cron (nightly snapshot, keep last 7)
  try {
    const { startDbBackup } = await import("./dbBackup");
    startDbBackup();
  } catch (e: any) {
    console.warn(`[dbBackup] failed to start: ${e?.message ?? e}`);
  }

  // Kick off Daily Playbook scheduler (9:00 ET lock + 5min drift refresh)
  try {
    const { setSnapshotProvider } = await import("./dailyPlaybook");
    // Snapshot + Schwab $SPX last (the SPX playbook maps SPY-chain levels by
    // the real SPX/SPY ratio; null -> SPX playbook unavailable).
    setSnapshotProvider(async () => {
      const snap = await getOrBuild(false);
      const spx = await getQuote("^GSPC").catch(() => ({ last: null }));
      return { ...snap, spxSpot: spx.last ?? null, spxOverSpy: await liveSpxOverSpy() } as any;
    });
    const { startPlaybookScheduler } = await import("./playbookScheduler");
    startPlaybookScheduler();
  } catch (e: any) {
    console.warn(`[playbookScheduler] failed to start: ${e?.message ?? e}`);
  }

  // Regime history ticker — keeps /api/regime/predict warm so the panel never
  // sits at "0/5 samples needed" when the UI hasn't been polling.
  try {
    const { startRegimeHistoryTicker } = await import("./regimeHistoryTicker");
    startRegimeHistoryTicker();
  } catch (e: any) {
    console.warn(`[regimeHistoryTicker] failed to start: ${e?.message ?? e}`);
  }

  // ML service autostart — spawns FastAPI on port 5001 if not already running.
  // Without this, /api/ml/projection-spy returns status=UNAVAILABLE and the
  // Models tab forward projection chart can't render its bands.
  try {
    const { startMlService } = await import("./mlServiceManager");
    await startMlService();
  } catch (e: any) {
    console.warn(`[ml-service] autostart failed: ${e?.message ?? e}`);
  }

  // Kick off stock daily-bars refresher (15 min passes; a pass with nothing due makes no request). Extends daily_bars beyond
  // the regime ETF universe so the closed-loop grader can score whale alerts on
  // individual names (TSLA/NVDA/AAPL/META/GOOGL/etc.).
  try {
    const { startStockBarsRefresher } = await import("./stockBarsCache");
    startStockBarsRefresher();
  } catch (e: any) {
    console.warn(`[stockBars] failed to start: ${e?.message ?? e}`);
  }

  // Hazard engine minute-bar backfiller (SPX 1-min, ~6 months, 6h freshness)
  try {
    const { startHazardBackfill } = await import("./hazardEngine");
    startHazardBackfill();
  } catch (e: any) {
    console.warn(`[hazard] failed to start: ${e?.message ?? e}`);
  }

  // Commodity/cross-asset canary module — z-scored divergence detection with
  // Discord alerts. Read-only consumer of quotes + daily_bars; never touches
  // the locked engines.
  app.get("/api/canary", async (_req, res) => {
    try {
      const { buildCanarySnapshot } = await import("./canary");
      res.json(await buildCanarySnapshot());
    } catch (e: any) {
      res.status(500).json({ error: e?.message ?? "canary snapshot failed" });
    }
  });
  try {
    const { startCanaryWatch } = await import("./canary");
    startCanaryWatch();
  } catch (e: any) {
    console.warn(`[canary] failed to start: ${e?.message ?? e}`);
  }

  // Last-session option-chain capture: keeps the weekend/holiday OI hold full (server/oiCapture.ts).
  try {
    const { startOiCapture } = await import("./oiCapture");
    startOiCapture();
  } catch (e: any) {
    console.warn(`[oiCapture] failed to start: ${e?.message ?? e}`);
  }
  app.get("/api/oi-hold/status", async (_req, res) => {
    const { oiCaptureStatus } = await import("./oiCapture");
    res.json(oiCaptureStatus());
  });

  // FRED macro refresher (6h cadence)
  try {
    const { startFredRefresher } = await import("./fredClient");
    startFredRefresher();
  } catch (e: any) {
    console.warn(`[fred] failed to start: ${e?.message ?? e}`);
  }

  // COT refresher (24h cadence — reports drop weekly)
  try {
    const { startCotRefresher } = await import("./cotClient");
    startCotRefresher();
  } catch (e: any) {
    console.warn(`[cot] failed to start: ${e?.message ?? e}`);
  }

  // CLV grader (every 6h; gradePending itself only grades after 16:15 ET or prior-day rows)
  try {
    const { gradePending } = await import("./clvTracker");
    // Log failures instead of swallowing them with .catch(() => {}).
    setInterval(() => { gradePending().catch((e: any) => console.warn(`[clv] gradePending failed: ${e?.message ?? e}`)); }, 6 * 60 * 60 * 1000);
  } catch (e: any) {
    console.warn(`[clv] grader start failed: ${e?.message ?? e}`);
  }

  // KILLBOX greek-gradient pruner — keep the snapshot table to a 6h rolling window.
  setInterval(() => {
    try { pruneOldSnapshots(); } catch (e: any) { console.warn(`[killbox] prune failed: ${e?.message ?? e}`); }
  }, 30 * 60 * 1000);

  // KILLBOX auto-seeder — keeps the gradient table populated even when no UI is open.
  // Fires chain-audit for $SPX every 5 minutes during US market hours (9:30am-4:00pm ET).
  // The chain-audit endpoint already writes per-strike vanna/charm/vomma/zomma/gex into
  // greek_gradient on every call (lines ~2978-3003), so we just invoke it.
  async function killboxAutoSeed() {
    try {
      // Time gate — only during regular US market hours.
      // Exchange calendar: holidays and the 13:00 half-day close respected.
      if (!isRegularSessionOpen()) return;

      // Mimic the chain-audit handler inline — write directly into the table.
      // Through the shared DTE ladder (schwab.getOptionChainLadder): the
      // Models build and the OI capture fetch the same $SPX segments, so this
      // tick is a cache hit when they ran recently instead of its own 0-60 DTE
      // chain request every 5 minutes.
      const symbol = "$SPX";
      const dte = 60;
      const { getOptionChainLadder } = await import("./schwab");
      const chain = await getOptionChainLadder(symbol, dte);
      const usedSymbol = symbol;
      if ("error" in chain) {
        // No SPY substitute: an SPX gradient row must come from the SPX chain.
        console.warn(`[killbox-seed] schwab unavailable (${chain.reason ?? chain.error}), skipping tick`);
        return;
      }
      if (chain.stale) return; // never seed history from a re-served chain
      const spot = chain.underlying.last ??
        (chain.underlying.bid && chain.underlying.ask
          ? (chain.underlying.bid + chain.underlying.ask) / 2
          : null);
      if (!spot || spot <= 0) return;

      const audit = buildChainAudit(chain, spot);
      if (audit.dataQuality === "minimal") return;

      const ts = Date.now();
      const rows: GreekSnapshotRow[] = [];
      for (const p of audit.vanna.profile) {
        if (Number.isFinite(p.vannaExposure)) rows.push({ symbol: usedSymbol, spot, strike: p.strike, greekType: "vanna", exposure: p.vannaExposure });
      }
      for (const p of audit.charm.profile) {
        if (Number.isFinite(p.charmExposure)) rows.push({ symbol: usedSymbol, spot, strike: p.strike, greekType: "charm", exposure: p.charmExposure });
      }
      for (const p of audit.vomma.profile) {
        if (Number.isFinite(p.vommaExposure)) rows.push({ symbol: usedSymbol, spot, strike: p.strike, greekType: "vomma", exposure: p.vommaExposure });
      }
      for (const p of audit.zomma.profile) {
        if (Number.isFinite(p.zommaExposure)) rows.push({ symbol: usedSymbol, spot, strike: p.strike, greekType: "zomma", exposure: p.zommaExposure });
      }
      try {
        const gexProfile = computeGEXFromChain(chain).profile;
        for (const p of gexProfile) {
          if (Number.isFinite(p.netGex)) rows.push({ symbol: usedSymbol, spot, strike: p.strike, greekType: "gex", exposure: p.netGex });
        }
      } catch {}
      if (rows.length > 0) {
        insertGreekSnapshot(ts, rows);
        console.log(`[killbox-seed] ${usedSymbol} +${rows.length} rows @ ${new Date(ts).toISOString()}`);
      }
    } catch (e: any) {
      console.warn(`[killbox-seed] failed: ${e?.message ?? e}`);
    }
  }
  // Fire once 10s after boot, then every 5 minutes
  // Log failures instead of swallowing them with .catch(() => {}).
  const onSeedErr = (e: any) => console.warn(`[killbox-seed] failed: ${e?.message ?? e}`);
  setTimeout(() => { killboxAutoSeed().catch(onSeedErr); }, 10_000);
  setInterval(() => { killboxAutoSeed().catch(onSeedErr); }, 5 * 60 * 1000);

  // Off-exchange sample: one batched REST quote read for the watched tickers every 30 s in the regular session.
  import("./offExchangeStore").then((m) => m.startOffExchangeSampler(isRegularSessionOpen, schwabGetQuotes)).catch((e: any) => console.warn(`[off-exchange] sampler start failed: ${e?.message ?? e}`));

  // Tracked signals: marks, peaks and expiry kept current on the server, not by whichever page is open.
  import("./signalTracker").then((m) => m.startTrackedSignalRefresh(isRegularSessionOpen)).catch((e: any) => console.warn(`[signals] refresh start failed: ${e?.message ?? e}`));

  // Kick off Exit Brain (30s confluence eval over tracked 0DTE positions)
  try {
    const { startExitBrain, getExitBrainSnapshot, evaluateOnce } = await import("./exitBrain");
    startExitBrain();
    app.get("/api/exit-brain/snapshot", (_req, res) => {
      try { res.json(getExitBrainSnapshot()); }
      catch (e: any) { res.status(500).json({ error: "exit_brain_snapshot_failed", message: e?.message ?? String(e) }); }
    });
    app.get("/api/exit-brain/eval/:id", async (req, res) => {
      try {
        const out = await evaluateOnce(String(req.params.id));
        if (!out) return res.status(404).json({ error: "position_not_found_or_inactive" });
        res.json(out);
      } catch (e: any) {
        res.status(500).json({ error: "exit_brain_eval_failed", message: e?.message ?? String(e) });
      }
    });
  } catch (e: any) {
    console.warn(`[exitBrain] failed to start: ${e?.message ?? e}`);
  }

  // Position sizer endpoint REMOVED per 0DTE bot rules: no sizing math anywhere.

  // Kick off WHALE-ONLY flow alerts (30s eval, 60s coalesce, $1M+/10x OI/ABOVE_ASK)
  try {
    const { startFlowAlerts, getFlowSnapshot, previewFlow } = await import("./flowAlertEngine");
    // Hydrate any in-flight whale follow-through state from SQLite before tracker starts ticking.
    try {
      const { hydrateFromDb } = await import("./whaleFollowThrough");
      const { loaded } = hydrateFromDb();
      if (loaded > 0) console.log(`[whaleFollowThrough] hydrated ${loaded} positions from db`);
    } catch (e: any) {
      console.warn(`[whaleFollowThrough] hydration skipped: ${e?.message ?? e}`);
    }
    startFlowAlerts();
    app.get("/api/flow/snapshot", (_req, res) => {
      try { res.json(getFlowSnapshot()); }
      catch (e: any) { res.status(500).json({ error: "flow_snapshot_failed", message: e?.message ?? String(e) }); }
    });
    app.get("/api/flow/preview", async (_req, res) => {
      try { res.json(await previewFlow()); }
      catch (e: any) { res.status(500).json({ error: "flow_preview_failed", message: e?.message ?? String(e) }); }
    });
    // UOA scanner — separate from whale engine. Returns clustered prints across
    // any-ticker/any-DTE with thresholds by company size (server/companySize.ts). State is fed from
    // whale eval cycles (no extra Schwab calls).
    app.get("/api/uoa/preview", async (_req, res) => {
      try {
        const { getUoaSnapshot } = await import("./uoaScanner");
        res.json(getUoaSnapshot());
      } catch (e: any) {
        res.status(500).json({ error: "uoa_preview_failed", message: e?.message ?? String(e) });
      }
    });
    // Runtime flow config — watchlist, thresholds, delta floor
    app.get("/api/flow/config", async (_req, res) => {
      try {
        const { getFlowConfig } = await import("./flowConfig");
        res.json({ ok: true, config: getFlowConfig() });
      } catch (e: any) {
        res.status(500).json({ ok: false, error: e?.message ?? String(e) });
      }
    });
    app.patch("/api/flow/config", async (req, res) => {
      try {
        const { setFlowConfig } = await import("./flowConfig");
        const body = req.body ?? {};
        const result = setFlowConfig(body);
        if (!result.ok) return res.status(400).json(result);
        res.json(result);
      } catch (e: any) {
        res.status(500).json({ ok: false, error: e?.message ?? String(e) });
      }
    });
    app.post("/api/flow/config/reset", async (_req, res) => {
      try {
        const { resetFlowConfig } = await import("./flowConfig");
        res.json({ ok: true, config: resetFlowConfig() });
      } catch (e: any) {
        res.status(500).json({ ok: false, error: e?.message ?? String(e) });
      }
    });
    // Whale follow-through tracker — see closing positions, peak P&L, status
    app.get("/api/flow/followups", async (req, res) => {
      try {
        const { getFollowSnapshot } = await import("./whaleFollowThrough");
        const status = req.query.status ? String(req.query.status).toUpperCase() : undefined;
        const symbol = req.query.symbol ? String(req.query.symbol).toUpperCase() : undefined;
        const includeExpired = String(req.query.includeExpired ?? "").toLowerCase() === "true";
        const validStatuses = new Set(["OPEN", "TRIMMING", "CLOSING", "CLOSED", "EXPIRED", "ACTIVE", "TERMINAL"]);
        const filter: any = { includeExpired };
        if (status && validStatuses.has(status)) filter.status = status;
        if (symbol) filter.symbol = symbol;
        res.json(getFollowSnapshot(filter));
      } catch (e: any) {
        res.status(500).json({ error: "followups_failed", message: e?.message ?? String(e) });
      }
    });
    // ── Performance rollup ── W/L by source over a rolling window (default 7d).
    // Aggregates: whale follow positions (whaleFollowThrough) + manual tracked signals (signalTracker).
    app.get("/api/whales/performance", async (req, res) => {
      try {
        const windowRaw = String(req.query.window ?? "7d");
        const m = windowRaw.match(/^(\d+)d$/i);
        const windowDays = m ? Math.max(1, Math.min(90, parseInt(m[1], 10))) : 7;
        const cutoff = Date.now() - windowDays * 24 * 60 * 60_000;

        const { getPerformanceSnapshot } = await import("./whaleFollowThrough");
        const whaleSnap = getPerformanceSnapshot({ windowDays });

        // Pull tracked signals for non-whale sources (flow-alert, unusual-flow, manual)
        const { getTerminalSince } = await import("./signalTracker");
        const trackedTerminals = getTerminalSince(cutoff);

        // Group tracked terminals by source
        const trackedBySource = new Map<string, any[]>();
        for (const s of trackedTerminals) {
          if (s.source === "whale") continue; // whale source already covered by whaleSnap
          if (!trackedBySource.has(s.source)) trackedBySource.set(s.source, []);
          trackedBySource.get(s.source)!.push(s);
        }

        // Tracked signals (signalTracker) only log marks, so their rows stay
        // MID TO MID and say so; they are listed but never mixed into the
        // overall row, which uses the whale ask-in / bid-out net-of-fee basis.
        const buildTrackedRow = (source: string, list: any[]) => {
          let wins = 0, losses = 0, burns = 0, noMark = 0;
          let sumPct = 0, sumPeak = 0;
          let bestPct = -Infinity, worstPct = Infinity;
          for (const s of list) {
            // A signal that never got a mark is not graded: missing is not 0%, and not a loss.
            if (typeof s.live?.pctChange !== "number" || !Number.isFinite(s.live.pctChange)) { noMark++; continue; }
            const pct = s.live.pctChange as number;
            const peakPct = (s.live?.peakPctChange ?? pct) as number;
            if (pct > 0) wins++; else losses++;
            if (peakPct >= 0.5 && pct <= 0) burns++;
            sumPct += pct;
            sumPeak += peakPct;
            if (pct > bestPct) bestPct = pct;
            if (pct < worstPct) worstPct = pct;
          }
          const decided = wins + losses;
          return {
            source,
            count: decided, // scored only; the unmarked ones are listed as unscored
            wins, losses, burns,
            burnsEvaluated: decided,
            // Empty groups are null, never 0% (N-3).
            winRate: decided > 0 ? wins / decided : null,
            avgPct: decided > 0 ? sumPct / decided : null,
            totalPnLPct: sumPct,
            avgPeakPct: decided > 0 ? sumPeak / decided : null,
            bestPct: bestPct === -Infinity ? null : bestPct,
            worstPct: worstPct === Infinity ? null : worstPct,
            excludedNoQuote: noMark,
            excludedNoFee: 0,
            priceBasis: "mid_to_mid",
          };
        };

        const bySource: any[] = [...whaleSnap.bySource];
        for (const [src, list] of trackedBySource) bySource.push(buildTrackedRow(src, list));
        bySource.sort((a, b) => b.count - a.count);

        res.json({
          asOf: Date.now(),
          windowDays,
          totalTerminal: whaleSnap.totalTerminal + Array.from(trackedBySource.values()).reduce((a, l) => a + l.length, 0),
          bySource,
          // Overall = whale positions only, on the ask-in / bid-out net-of-fee
          // basis; mid-to-mid tracked rows are not mixed into it.
          overall: whaleSnap.overall,
          // Whale positions only, the same ones as the overall row, by the day each was flagged.
          daySpread: whaleSnap.daySpread,
          overallBasis: "ask_in_bid_out_net_fees",
          priceBasisNote: whaleSnap.priceBasisNote,
          midToMidNote: "tracked-signal rows (flow alerts, UOA, manual) are mid to mid with no fees: they overstate a tradable result by the round-trip spread",
        });
      } catch (e: any) {
        res.status(500).json({ error: "performance_failed", message: e?.message ?? String(e) });
      }
    });
    // ─── Manual signal tracker — for any flow alert / unusual activity ─────
    // GET /api/signals/tracked?source=&status=  → grouped by ticker
    // POST /api/signals/track  body: { source, symbol, type?, strike?, expiration?, side?, entry?, label?, meta? }
    // POST /api/signals/close  body: { id }
    // POST /api/signals/untrack  body: { id }
    app.get("/api/signals/tracked", async (req, res) => {
      try {
        const { getGroupedByTicker, refreshLiveMarks } = await import("./signalTracker");
        const source = req.query.source ? String(req.query.source) as any : undefined;
        const status = req.query.status ? String(req.query.status).toUpperCase() as any : undefined;
        // Refresh live marks on read so UI sees fresh data
        await refreshLiveMarks().catch(() => {});
        const filter: any = {};
        if (source) filter.source = source;
        if (status) filter.status = status;
        res.json({ asOf: Date.now(), ...getGroupedByTicker(filter) });
      } catch (e: any) {
        res.status(500).json({ error: "signals_tracked_failed", message: e?.message ?? String(e) });
      }
    });
    app.post("/api/signals/track", async (req, res) => {
      try {
        const { track } = await import("./signalTracker");
        const body = req.body ?? {};
        if (!body.source || !body.symbol) {
          return res.status(400).json({ error: "missing_fields", message: "source and symbol are required" });
        }
        const validSources = ["flow-alert", "unusual-flow", "whale", "manual"];
        if (!validSources.includes(body.source)) {
          return res.status(400).json({ error: "invalid_source", message: `source must be one of ${validSources.join(", ")}` });
        }
        const sig = track({
          source: body.source,
          symbol: String(body.symbol).toUpperCase(),
          type: body.type,
          strike: body.strike != null ? Number(body.strike) : undefined,
          expiration: body.expiration,
          side: body.side,
          label: body.label,
          entry: body.entry ?? { at: Date.now() },
          meta: body.meta,
        });
        res.json({ ok: true, signal: sig });
      } catch (e: any) {
        res.status(500).json({ error: "track_failed", message: e?.message ?? String(e) });
      }
    });
    app.post("/api/signals/close", async (req, res) => {
      try {
        const { close } = await import("./signalTracker");
        const id = String(req.body?.id ?? "");
        if (!id) return res.status(400).json({ error: "missing_id" });
        const sig = close(id);
        if (!sig) return res.status(404).json({ error: "not_found" });
        res.json({ ok: true, signal: sig });
      } catch (e: any) {
        res.status(500).json({ error: "close_failed", message: e?.message ?? String(e) });
      }
    });
    app.post("/api/signals/untrack", async (req, res) => {
      try {
        const { untrack } = await import("./signalTracker");
        const id = String(req.body?.id ?? "");
        if (!id) return res.status(400).json({ error: "missing_id" });
        const removed = untrack(id);
        if (!removed) return res.status(404).json({ error: "not_found" });
        res.json({ ok: true });
      } catch (e: any) {
        res.status(500).json({ error: "untrack_failed", message: e?.message ?? String(e) });
      }
    });

    // Whale alert history (durable audit log of every detection)
    app.get("/api/flow/history", async (req, res) => {
      try {
        const { getWhaleAlertHistory, getWhaleAlertDailyStats } = await import("./whalePersistence");
        const days = req.query.days ? Math.max(1, Math.min(parseInt(String(req.query.days), 10) || 7, 90)) : 7;
        const limit = req.query.limit ? Math.max(1, Math.min(parseInt(String(req.query.limit), 10) || 500, 5000)) : 500;
        const symbol = req.query.symbol ? String(req.query.symbol).toUpperCase() : undefined;
        const alerts = getWhaleAlertHistory({ days, symbol, limit });
        const daily = getWhaleAlertDailyStats(days);
        res.json({ asOf: Date.now(), days, count: alerts.length, alerts, daily });
      } catch (e: any) {
        res.status(500).json({ error: "history_failed", message: e?.message ?? String(e) });
      }
    });
    // Manual fire to test webhook formatting end-to-end
    app.post("/api/flow/test-fire", async (req, res) => {
      try {
        const symbol = String(req.query.symbol ?? "SPY").toUpperCase();
        const { previewFlow: pf } = await import("./flowAlertEngine");
        const { postWhaleFlowAlert } = await import("./discordFlowCard");
        const data = await pf();
        const bucket = data.byTicker[symbol];
        if (!bucket || bucket.whales.length === 0) {
          return res.json({ ok: false, note: `no whales found for ${symbol} right now` });
        }
        const ok = await postWhaleFlowAlert(symbol, bucket.whales);
        res.json({ ok, fired: bucket.whales.length });
      } catch (e: any) {
        res.status(500).json({ ok: false, note: e?.message ?? "failed" });
      }
    });
  } catch (e: any) {
    console.warn(`[flowAlerts] failed to start: ${e?.message ?? e}`);
  }

  // Manual test endpoint for Discord webhook
  app.post("/api/discord/test", async (_req, res) => {
    try {
      const r = await fireTestCard();
      res.json(r);
    } catch (e: any) {
      res.status(500).json({ ok: false, note: e?.message ?? "failed" });
    }
  });

  // Manual fire daily card (used by `curl` while wiring + verifying)
  app.post("/api/discord/daily", async (_req, res) => {
    try {
      const ok = await postDailyModelCard();
      res.json({ ok });
    } catch (e: any) {
      res.status(500).json({ ok: false, note: e?.message ?? "failed" });
    }
  });

  // Manual fire Batcave-format card
  app.post("/api/discord/batcave", async (req, res) => {
    try {
      const dryRun = String(req.query.dryRun ?? "") === "1";
      const r = await postBatcaveDailyCard({ dryRun });
      res.json(r);
    } catch (e: any) {
      res.status(500).json({ ok: false, note: e?.message ?? "failed" });
    }
  });

  // Read-only preview of the SPX Daily Model card — same data, no Discord post.
  app.get("/api/discord/batcave/preview", async (_req, res) => {
    try {
      const r = await postBatcaveDailyCard({ dryRun: true });
      res.json(r);
    } catch (e: any) {
      res.status(500).json({ ok: false, note: e?.message ?? "failed" });
    }
  });

  // ─── Calibration endpoints (read-only observer of pulse predictions) ─────
  // Manual fire weekly calibration card
  app.post("/api/discord/calibration", async (req, res) => {
    try {
      const days = Number(req.query.days ?? CALIBRATION_CARD_DAYS);
      const r = await postCalibrationCard(isFinite(days) && days > 0 ? days : CALIBRATION_CARD_DAYS);
      res.json(r);
    } catch (e: any) {
      res.status(500).json({ ok: false, note: e?.message ?? "failed" });
    }
  });

  // Inspect rolling Brier without posting to Discord
  app.get("/api/calibration/rolling", (req, res) => {
    try {
      const days = Number(req.query.days ?? 30);
      const r = rollingBrier(isFinite(days) && days > 0 ? days : 30);
      res.json(r ?? { n: 0, note: "no settled days yet" });
    } catch (e: any) {
      res.status(500).json({ note: e?.message ?? "failed" });
    }
  });

  // ─── Tier 3 experiments (Brier-gated shadow forecasters) ─────────────
  // Each is read-only and never alters the existing scenario calc. They emit
  // their own probabilities so we can score them against actuals over 30+
  // days and decide whether they earn promotion to the live ladder.

  // Tier 3.1: Breeden-Litzenberger implied PDF from the live Schwab $SPX chain.
  // Was a static file (data/cboe/SPY.json, CBOE delayed SPY calls). Now:
  //   - $SPX: SPXW options are European and PM-settled, which is what
  //     Breeden & Litzenberger (1978) assumes; SPY options are American, so
  //     their prices carry an early-exercise premium the density would absorb.
  //   - calls AND puts per strike (OTM puts carry the left wing; the SVI fit in
  //     breedenLitzenberger.computeRND uses both via put-call parity).
  //   - band: the ATM straddle 1-sigma move of the same expiry (index points),
  //     not the Models daily EM scaled by 10.
  app.get("/api/experimental/bl-pdf", async (_req, res) => {
    try {
      const chain = await schwabGetOptionChain("$SPX", 7);
      if ("error" in chain) {
        return res.status(503).json({ dataState: "unavailable", note: `Schwab $SPX chain unavailable: ${chain.reason ?? chain.error}` });
      }
      const spot = chain.underlying.last;
      if (spot == null || !(spot > 0)) return res.status(503).json({ dataState: "unavailable", note: "no $SPX spot in the Schwab chain" });
      const { quotesFromSchwabExpiry, straddleExpectedMove } = await import("./impliedScenario");
      const keys = Array.from(new Set([...Object.keys(chain.callExpDateMap), ...Object.keys(chain.putExpDateMap)])).sort();
      const nowMs = Date.now();
      // Nearest expiry that has not settled and has >= 15 strikes with a call mid.
      let picked: { key: string; quotes: ReturnType<typeof quotesFromSchwabExpiry>; T: number } | null = null;
      for (const key of keys) {
        const T = timeToExpiry(key.slice(0, 10), { nowMs, style: "PM" }).years;
        if (!(T > 0)) continue;
        const quotes = quotesFromSchwabExpiry(chain.callExpDateMap, chain.putExpDateMap, key);
        if (quotes.filter((q) => q.callMid != null).length < 15) continue;
        picked = { key, quotes, T };
        break;
      }
      if (!picked) return res.status(503).json({ dataState: "unavailable", note: "no unsettled $SPX expiry with >= 15 quoted call strikes" });
      const r = FLIP_RATE; // the one rate every panel uses (server/gammaProfile.ts); discounting only
      const strikes: CallStrike[] = picked.quotes
        .filter((q) => q.callMid != null && (q.callMid as number) > 0)
        .map((q) => ({ strike: q.strike, callMid: q.callMid as number, putMid: q.putMid ?? null }));
      const straddle = straddleExpectedMove(picked.quotes, spot, Math.exp(-r * picked.T));
      const em = straddle?.oneSigmaMove ?? null;
      if (em == null || !(em > 0)) return res.status(503).json({ dataState: "unavailable", note: "no ATM straddle quote for the expected-move band" });
      const out = computeRND(strikes, spot, r, picked.T, em);
      res.json({
        expiry: picked.key.slice(0, 10),
        T_years: picked.T,
        spot,
        strikes: strikes.length,
        putsQuoted: picked.quotes.filter((q) => q.putMid != null).length,
        emBand: { points: em, source: "ATM straddle 1-sigma move to this expiry (same chain)" },
        chainSource: "schwab",
        chainSymbol: "$SPX",
        chainAsOfMs: chain.asOfMs,
        chainStale: chain.stale,
        chainLastSession: chain.lastSession === true,
        ...out,
      });
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ note: e?.message ?? "failed" });
    }
  });

  // Tier 3.2: OU mean-reversion band on SPX daily closes (regime-gated).
  app.get("/api/experimental/ou-band", async (_req, res) => {
    try {
      const bars = await fetchDailyCloses("^GSPC", 120);
      const closes: number[] = (bars ?? [])
        .map((b: any) => b.close ?? b.c)
        .filter((c: any) => typeof c === "number" && isFinite(c));
      // Compute realized 20d sigma from same series
      let sigma20d: number | null = null;
      if (closes.length >= 21) {
        const recent = closes.slice(-21);
        const rets: number[] = [];
        for (let i = 1; i < recent.length; i++) {
          rets.push(Math.log(recent[i] / recent[i - 1]));
        }
        const mean = rets.reduce((s, x) => s + x, 0) / rets.length;
        const v = rets.reduce((s, x) => s + (x - mean) * (x - mean), 0) / rets.length;
        sigma20d = Math.sqrt(v) * Math.sqrt(252);
      }
      const fit = fitOUBand(closes);
      const showByRegime = sigma20d != null ? shouldShowOUBand(sigma20d) : false;
      res.json({
        ...fit,
        regimeGate: {
          realizedSigma20d: sigma20d,
          showBand: fit.ok && showByRegime,
          gate: "σ_20d ≤ 18% required",
        },
      });
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ note: e?.message ?? "failed" });
    }
  });

  // Tier 3.3: Stable-distribution tail z-score on today's return.
  app.get("/api/experimental/tail-z", async (_req, res) => {
    try {
      const bars = await fetchDailyCloses("^GSPC", 120);
      const closes: number[] = (bars ?? [])
        .map((b: any) => b.close ?? b.c)
        .filter((c: any) => typeof c === "number" && isFinite(c));
      if (closes.length < 31) {
        return res.status(503).json({ dataState: "unavailable", reason: "need ≥31 daily closes", note: "need ≥31 daily closes" });
      }
      const returns: number[] = [];
      for (let i = 1; i < closes.length; i++) {
        returns.push((closes[i] - closes[i - 1]) / closes[i - 1]);
      }
      const todayReturn = returns[returns.length - 1];
      const recent = returns.slice(0, -1);
      const flag = flagTailEvent(todayReturn, recent);
      res.json({ todayReturn, ...flag });
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ note: e?.message ?? "failed" });
    }
  });

  // Tier 3.4: Particle filter on the legacy `dfi` field — stateful shadow
  // forecaster, not used in any live calc. From 2026-11-17 that field is the
  // SIGN of the DEX slope (+1 / -1 / 0), so the observation is a sign, not a
  // magnitude; the filter is left reading it for the owner to keep or retire.
  let dfiCloud: Particle[] = initParticles(200);
  app.get("/api/experimental/particle-dfi", async (_req, res) => {
    try {
      const m: any = await internalJson("/api/models?symbol=SPX"); // in-process (internalApi.ts)
      const dfiRaw = m?.horizons?.daily?.audit?.dfi;
      if (typeof dfiRaw !== "number" || !isFinite(dfiRaw)) {
        return res.status(503).json({ dataState: "unavailable", reason: "no live DEX slope sign", note: "no live DEX slope sign" });
      }
      const stepped = stepFilter(dfiCloud, dfiRaw);
      dfiCloud = stepped.particles;
      const probs = directionalProbFromPosterior(stepped.step.posteriorMean);
      res.json({
        observation: dfiRaw,
        posterior: stepped.step,
        shadowProbs: {
          bull: probs.pUp,
          base: probs.pBase,
          bear: probs.pDown,
        },
        note: "shadow forecaster — not used in live calc; the observation is the sign of the DEX slope (+1 / -1 / 0), not a magnitude; promote only after Brier-better-than-trivial across 30+ days",
      });
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ note: e?.message ?? "failed" });
    }
  });

  // Quote-shield diagnostics — read-only flag history per symbol.
  app.get("/api/quote-shield", (_req, res) => {
    try {
      res.json({ symbols: shieldStatus() });
    } catch (e: any) {
      res.status(500).json({ note: e?.message ?? "failed" });
    }
  });

  // Calibration watchdog — CUSUM on edge-vs-trivial. Read-only observer.
  app.get("/api/calibration/watchdog", (req, res) => {
    try {
      const days = Number(req.query.days ?? 60);
      const w = watchdogStatus(isFinite(days) && days > 0 ? days : 60);
      res.json(w);
    } catch (e: any) {
      res.status(500).json({ note: e?.message ?? "failed" });
    }
  });

  // Resolution score per scenario — variance of forecast probabilities over
  // the last N settled days. Pure read of pulse_outcomes ⋈ pulse_predictions.
  app.get("/api/calibration/resolution", (req, res) => {
    try {
      const days = Number(req.query.days ?? 30);
      const fp = recentForecastProbs(isFinite(days) && days > 0 ? days : 30);
      const bull = resolutionScore(fp.bull);
      const base = resolutionScore(fp.base);
      const bear = resolutionScore(fp.bear);
      res.json({
        n: fp.bull.length,
        bull: { score: bull, grade: gradeResolution(bull) },
        base: { score: base, grade: gradeResolution(base) },
        bear: { score: bear, grade: gradeResolution(bear) },
      });
    } catch (e: any) {
      res.status(500).json({ note: e?.message ?? "failed" });
    }
  });

  // On-demand decision-support block preview. With no params, auto-pulls
  // from /api/models (same source the daily card uses) so the React Trade
  // Desk panel can display the same Tier-1 numbers without duplicating logic.
  // GET /api/decision-support  → auto-pulls live SPX values
  // GET /api/decision-support?spot=5800&probBull=0.4&...  → manual override
  app.get("/api/decision-support", async (req, res) => {
    try {
      const num = (k: string) => {
        const v = Number(req.query[k]);
        return isFinite(v) ? v : undefined;
      };
      let spot = num("spot");
      let probBull = num("probBull");
      let probBase = num("probBase");
      let probBear = num("probBear");
      let oneDayEM = num("oneDayEM");
      let realizedSigma20d = num("realizedSigma20d");

      // Auto-pull from /api/models when params absent.
      if (
        spot == null || probBull == null || probBase == null ||
        probBear == null || oneDayEM == null
      ) {
        try {
          const m: any = await internalJson("/api/models?symbol=SPX"); // in-process (internalApi.ts)
          const d = m?.horizons?.daily;
          if (d) {
            const { viewOdds } = await import("../shared/viewOdds");
            const sp = viewOdds(d.audit).probs; // odds the site does not show are missing here too
            const st = d.audit?.scenarioTargets ?? null;
            if (spot == null) spot = d.spot ?? undefined;
            // Missing odds stay missing (400 below), never read as 0%.
            if (probBull == null && sp?.bull != null) probBull = sp.bull / 100;
            if (probBase == null && sp?.base != null) probBase = sp.base / 100;
            if (probBear == null && sp?.bear != null) probBear = sp.bear / 100;
            if (oneDayEM == null && st) oneDayEM = st.oneDayEM ?? undefined;
            if (realizedSigma20d == null && d.audit?.realizedSigma20d != null) {
              realizedSigma20d = d.audit.realizedSigma20d;
            }
          }
        } catch { /* fall through to error below */ }
      }

      if (
        spot == null || probBull == null || probBase == null ||
        probBear == null || oneDayEM == null
      ) {
        return res.status(400).json({
          note: "need ?spot, ?probBull, ?probBase, ?probBear, ?oneDayEM (and optional ?realizedSigma20d) — or wait for /api/models to return live values",
        });
      }
      const block = formatDecisionBlock({
        spot, probBull, probBase, probBear, oneDayEM, realizedSigma20d,
      });
      res.json({
        block,
        lines: block.split("\n"),
        inputs: { spot, probBull, probBase, probBear, oneDayEM, realizedSigma20d },
      });
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ note: e?.message ?? "failed" });
    }
  });

  // Manual settle (for testing or replay) — idempotent.
  // POST /api/calibration/settle  body { date: "YYYY-MM-DD", close: number }
  app.post("/api/calibration/settle", async (req, res) => {
    try {
      const { date, close } = req.body ?? {};
      if (!date || typeof close !== "number") {
        return res.status(400).json({ ok: false, note: "need {date, close}" });
      }
      // The result is a graded row: a session that has not closed has no close to grade on.
      const closedAt = /^\d{4}-\d{2}-\d{2}$/.test(String(date)) ? sessionCloseMs(String(date)) : null;
      if (closedAt == null || Date.now() < closedAt || !(close > 0)) {
        return res.status(400).json({ ok: false, note: "that session has not closed, or the date or close is not valid; nothing was saved" });
      }
      const r = settleDay(String(date), Number(close), "typed");
      if (r && "kept" in r) return res.json({ ok: true, graded: false, note: `That day is already graded on the close ${r.kept}, read by the server. The typed close ${Number(close)} was kept beside it as a note.` });
      res.json(r ?? { ok: false, note: "no morning card was recorded for that date, so it is not graded" });
    } catch (e: any) {
      res.status(500).json({ ok: false, note: e?.message ?? "failed" });
    }
  });

  // ─── ML quantile projection (ML Lab) ───────────────────────────────────
  // Live inputs for the feature builder (feature schema v3, R2-F item 1),
  // all from Schwab and all on $SPX: the VIX quote (a stale quote is
  // missing, not used) and the $SPX option chain the dealer levels are
  // computed from (mlFeatureMath.dealerLevelsFromChain). The Signals snapshot
  // gamma is NOT used: it was the CBOE SPY chain in SPY points, measured
  // against SPX spot. Chain cached 60 s; the feature dict is cached 30 s.
  let mlChainCache: { at: number; chain: any; reason: string | null } | null = null;
  const resolveMlFeatureInputs = async () => {
    let vix: number | null = null;
    let vixPrev: number | null = null;
    let vixAtMs: number | null = null;
    try {
      const qs = await schwabGetQuotes(["$VIX"]);
      const vq = qs.find((q) => q.symbol === "$VIX");
      // Only quotes known to be fresh: stale null (no quote time, age unknown) is missing too.
      if (vq && vq.stale === false && vq.last != null && vq.last > 0) { vix = vq.last; vixPrev = vq.prevClose ?? null; vixAtMs = Date.now(); }
    } catch { /* missing, not zero */ }
    if (!mlChainCache || Date.now() - mlChainCache.at > 60_000) {
      const at = Date.now();
      try {
        const ch = await schwabGetOptionChain("$SPX", 45);
        if ("error" in ch) mlChainCache = { at, chain: null, reason: `chain_${ch.error}` };
        else if ((ch as { source?: string }).source !== "schwab") mlChainCache = { at, chain: null, reason: `chain_source_${(ch as { source?: string }).source}_refused` };
        // The guard reads the chain's own symbol when the fetch layer reports one.
        else mlChainCache = { at, chain: { ...ch, symbol: (ch as any).symbol ?? "$SPX" }, reason: null };
      } catch {
        mlChainCache = { at, chain: null, reason: "chain_fetch_failed" };
      }
    }
    return {
      spotUnderlying: "$SPX", vix, vixPrev, vixAtMs,
      spxChain: mlChainCache.chain, chainFetchedAtMs: mlChainCache.at, chainReason: mlChainCache.reason,
    };
  };

  // F9.1 / F9.3 — deterministic real-data logger for the quantile forecaster
  // (features + served bands every 5 min in RTH, Schwab SPX minute bars after
  // the close) and live 10-90% coverage scoring. Disable: PULSE_ML_DATALOG=0.
  import("./mlDataLog").then((m) => m.startMlDataLogger(resolveMlFeatureInputs))
    .catch((e) => console.warn("[ml:datalog] not started:", e?.message ?? e));

  // GET /api/ml/coverage?days=30[&model=&version=] — live coverage of the
  // drawn 10-90% band (default: the most recently scored served band).
  app.get("/api/ml/coverage", async (req, res) => {
    try {
      const { getCoverageReport } = await import("./mlDataLog");
      const days = Math.max(1, Math.min(365, Number(req.query.days) || 30));
      const version = typeof req.query.version === "string" && req.query.version ? req.query.version : undefined;
      const model = typeof req.query.model === "string" && req.query.model ? req.query.model : undefined;
      res.json(getCoverageReport(days, Date.now(), version, model));
    } catch (e: any) {
      res.status(500).json({ error: "coverage_failed", message: e?.message ?? String(e) });
    }
  });

  // GET /api/odte/option-ledger — realized option-P&L ledger by grade bucket (feeds the sizer).
  app.get("/api/odte/option-ledger", async (req, res) => {
    try {
      const { getOptionLedgerSummary } = await import("./odteGrader");
      const { wilsonInterval } = await import("./validationMath");
      const fee = Math.max(0, Number(req.query.fee) || 0); // $ per contract per side; 0 = gross
      res.json({
        asOf: Date.now(),
        feePerContract: fee,
        note: "Replay of the published plan (5-min close stop or -20% on the bid; half at T1, runner to T2; PM settlement at intrinsic) of fired 0DTE alerts on logged Schwab marks: ask in, bid out. Return per graded position = (sale proceeds - premium paid - fees) / premium paid, premium paid = entry ask x 100 x contracts (see positionContracts). Grades are heuristic scores until a bucket has labelStatus 'ledger_backed'. " +
          (fee > 0 ? `Returns net of $${fee.toFixed(2)} per contract per side.` : "Returns before fees (pass ?fee= for net).") +
          " Fires without marks are ungraded and excluded.",
        buckets: getOptionLedgerSummary(Date.now(), fee).map(({ returns: _r, ...b }) => {
          const w = wilsonInterval(b.wins, b.n);
          return { ...b, winRate: b.n > 0 ? b.wins / b.n : null, wilsonLo: b.n > 0 ? w.lo : null, wilsonHi: b.n > 0 ? w.hi : null };
        }),
      });
    } catch (e: any) {
      res.status(500).json({ error: "ledger_failed", message: e?.message ?? String(e) });
    }
  });

  app.post("/api/ml/projection", async (req, res) => {
    const { mlQuantileOverlay } = await import("./mlBridge");
    const { buildMlFeatures } = await import("./mlGreekFeatures");
    const clientFeatures = (req.body?.features ?? {}) as Record<string, number>;
    const horizons = (req.body?.horizons ?? [5, 15, 30, 60]) as number[];

    // If client sent a sparse / empty feature dict, build from server state.
    // If client sent features, MERGE — server features as base, client overrides.
    // This preserves the Discord card path where Discord supplies its own features.
    let features = clientFeatures;
    const isSparse = !clientFeatures || Object.keys(clientFeatures).length < 3;
    if (isSparse) {
      try {
        features = await buildMlFeatures(resolveMlFeatureInputs);
      } catch { features = clientFeatures; }
    } else {
      try {
        const serverFeatures = await buildMlFeatures(resolveMlFeatureInputs);
        features = { ...serverFeatures, ...clientFeatures };
      } catch { /* keep client features */ }
    }

    // UI route — user tolerates latency. 2500ms covers FastAPI cold-start; hot-path Discord still 100ms.
    const result = await mlQuantileOverlay(features, horizons, { timeoutMs: 2500 });
    // The sidecar serves only a promoted real-data model: no bands = none
    // passed the gate, or the sidecar is not running (GET /api/ml/health says which).
    if (!result) return res.status(503).json({ ok: false, error: "no promoted quantile model, or ML sidecar unreachable (see /api/ml/health)" });
    res.json({ ok: true, ...result });
  });

  // ─── ML Lab unified SPX endpoint ───────────────────────────────────────
  // Candles + dealer levels + the SERVED band (mlServing: a promoted real-data
  // model, else the labeled baseline cone) + the feature dict behind it.
  app.get("/api/ml/projection-spx", async (_req, res) => {
    try {
      const { buildMlFeatures, getLastMlFeatureProvenance } = await import("./mlGreekFeatures");
      const { buildServedProjection } = await import("./mlServing");
      const { fetchOHLC } = await import("./ohlc");
      const { userTargets } = await import("./gammaLevels");
      const { mlLabLevels } = await import("./mlFeatureMath");

      const features = await buildMlFeatures(resolveMlFeatureInputs);
      const sp = await buildServedProjection(features);

      // Today's RTH SPX 5min bars
      let candles: any[] = [];
      let spot: number | null = null;
      let prevClose: number | null = null;
      try {
        const ohlc = await fetchOHLC("^SPX", "1D", "5m");
        candles = ohlc?.candles ?? [];
        spot = ohlc?.price ?? null;
        prevClose = ohlc?.prevClose ?? null;
      } catch { /* empty */ }

      // Levels: the dealer levels the features were built from (Schwab $SPX
      // chain, same index as the candles), never the Signals snapshot gamma.
      const prov = getLastMlFeatureProvenance();
      let targets: any = {};
      try { targets = userTargets(); } catch { targets = {}; }
      const levels = mlLabLevels(prov?.dealer ?? null, prov?.dealerReason ?? "features_not_built", { scale: 1, display: "$SPX", targets });

      res.json({
        ok: true,
        candles,
        spot,
        prevClose,
        levels,
        projection: sp.served.bands
          ? { bands: sp.served.bands, status: sp.served.learned ? "PROMOTED" : "BASELINE", version: sp.served.coverageVersion }
          : { bands: null, status: "UNAVAILABLE", version: "-" },
        served: sp.served,
        features,
        featureMissing: prov ? { schemaVersion: prov.schemaVersion, missing: prov.missing, reasons: prov.reasons, dealerAsOfMs: prov.dealerAsOfMs } : null,
        asOf: new Date().toISOString(),
      });
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ ok: false, error: e?.message ?? "projection-spx failed" });
    }
  });

  // ─── ML Lab unified SPY endpoint ───────────────────────────────────────
  // SPY 5min candles + dealer levels ($SPX chain x live SPY/SPX ratio) +
  // the served forward-return band drawn on SPY. The band is the same one the
  // coverage logger scores (mlServing.buildServedProjection): a promoted
  // real-data quantile model, else the baseline volatility cone, with the
  // morning-anchor model blended in only if it too passed the gate. `served`
  // names every component of the drawn band. An empty tape is dataState
  // "no_data" (no candles are generated).
  app.get("/api/ml/projection-spy", async (_req, res) => {
    try {
      const { buildMlFeatures, getLastMlFeatureProvenance } = await import("./mlGreekFeatures");
      const { buildServedProjection } = await import("./mlServing");
      const { fetchOHLC } = await import("./ohlc");
      const { userTargets } = await import("./gammaLevels");
      const { mlLabLevels, spyPerSpxRatio } = await import("./mlFeatureMath");

      const features = await buildMlFeatures(resolveMlFeatureInputs);
      const sp = await buildServedProjection(features);
      const served = sp.served;

      // Today's RTH SPY 5min bars
      let candles: any[] = [];
      let spot: number | null = null;
      let prevClose: number | null = null;
      let tapeReason: string | null = null;
      try {
        const ohlc = await fetchOHLC("SPY", "1D", "5m");
        candles = (ohlc?.candles ?? []).map((c: any) => ({ ...c, synthetic: false }));
        spot = ohlc?.price ?? null;
        prevClose = ohlc?.prevClose ?? null;
        tapeReason = ohlc?.dataReason ?? null;
      } catch (e: any) { tapeReason = e?.message ? String(e.message).slice(0, 160) : "the SPY price history request failed"; }

      // Snapshot fallback for spot/prevClose only (no candles are generated).
      try {
        const snap = await getOrBuild(false);
        if (spot == null) spot = snap.spy?.price ?? null;
        if (prevClose == null) prevClose = snap.spy?.prevClose ?? null;
      } catch { /* leave nulls */ }

      // Levels: the $SPX-chain dealer levels behind the features, drawn on SPY
      // through the live Schwab SPY/SPX quote ratio (not a fixed /10, and
      // never the Signals snapshot gamma, which was CBOE SPY points). No fresh
      // ratio -> levels unavailable with the reason.
      let ratio: { ratio: number | null; reason: string | null } = { ratio: null, reason: "quotes_unavailable" };
      try {
        const qs = await schwabGetQuotes(["$SPX", "SPY"]);
        ratio = spyPerSpxRatio(qs.find((q) => q.symbol === "$SPX"), qs.find((q) => q.symbol === "SPY"));
      } catch { /* ratio stays unavailable */ }
      let targets: any = {};
      try { targets = userTargets(); } catch { targets = {}; }
      const provL = getLastMlFeatureProvenance();
      const levels = mlLabLevels(provL?.dealer ?? null, provL?.dealerReason ?? "features_not_built",
        { scale: ratio.ratio, scaleReason: ratio.reason, display: "SPY", targets });

      const synthetic = false;
      const tape = intradayTapeState(candles.length, Date.now(), tapeReason);
      const fp = sp.morning?.fingerprint ?? null;
      const morningComp = served.components.find((c) => c.name === "morning_anchor") ?? null;
      const prov = getLastMlFeatureProvenance();

      res.json({
        ok: true,
        candles,
        spot,
        prevClose,
        levels,
        // Raw overlay as the sidecar answered (bands only when promoted).
        projection: sp.overlay
          ? { bands: sp.overlay.bands, status: sp.overlay.status, version: sp.overlay.version }
          : { bands: null, status: "UNAVAILABLE", version: "-" },
        morning: {
          ready: !!fp?.ready,
          reason: fp?.reason ?? null,
          anchorClose: fp?.anchor_close ?? null,
          anchorTimeEt: fp?.anchor_time_et ?? null,
          barsSinceAnchor: fp?.bars_since_anchor ?? 0,
          fingerprint: fp?.ready
            ? {
                orb_range_atr: fp.morn_orb_range_atr,
                orb_hi_pct: fp.morn_orb_hi_pct,
                orb_lo_pct: fp.morn_orb_lo_pct,
                open_drive_atr: fp.morn_open_drive_atr,
                opening_vol_z: fp.morn_opening_vol_z,
                gap_atr: fp.morn_gap_atr,
                vwap_dev_atr: fp.morn_vwap_dev_atr,
              }
            : null,
          projection: sp.morning?.projection
            ? { bands: sp.morning.projection.bands, status: sp.morning.projection.status, version: sp.morning.projection.version }
            : null,
          // Blended only when promoted on real data (never so far).
          inBlend: !!morningComp,
        },
        // Kept for older readers: bands = the served (drawn) band.
        blend: {
          weight: morningComp?.weight ?? 0,
          activeModel: !morningComp ? "v3" : morningComp.weight >= 0.5 ? "morning" : "blend",
          bands: served.bands,
        },
        served,
        features,
        featureMissing: prov ? { schemaVersion: prov.schemaVersion, missing: prov.missing, reasons: prov.reasons, dealerAsOfMs: prov.dealerAsOfMs } : null,
        synthetic,
        syntheticReason: null,
        dataState: tape.dataState,
        dataStateReason: tape.reason,
        // Today's close, minutes after 09:30 ET (210 on a 13:00 half day); null = no session.
        sessionCloseMin: (() => { const c = sessionCloseMinutes(etDate()); return c == null ? null : c - REGULAR_OPEN_MIN; })(),
        asOf: new Date().toISOString(),
      });
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ ok: false, error: e?.message ?? "projection-spy failed" });
    }
  });

  // Local real-observation SPY pipeline (research-only, forecasts disabled), kept under its own path.
  app.get("/api/ml/spy-real-observation", spyProjectionRoute);

  // ─── ML service health (Wires 17–20) ────────────────────────────────────
  // 503 with an explicit reason when the sidecar is not installed on this
  // host (no Python or missing packages) versus installed but not answering.
  app.get("/api/ml/health", async (_req, res) => {
    const { mlHealth } = await import("./mlBridge");
    const { sidecarInstallStatus } = await import("./mlSidecarStatus");
    // UI route — longer timeout for dashboard consumption.
    const health = await mlHealth({ timeoutMs: 2500 });
    if (!health) {
      const inst = sidecarInstallStatus();
      return res.status(503).json({
        ok: false,
        error: inst.installed ? "ML sidecar unreachable" : "ML sidecar not installed",
        sidecar: inst,
        served: "baseline volatility cone (computed in the server; no sidecar needed)",
      });
    }
    res.json({ ok: true, ...health });
  });

  // ─── Multi-day forward vol cone — honest, NOT a trained ML model ────────
  // Realized vol cone with regime adjustment. 10 forward sessions, quantile
  // bands at q10/q25/q50/q75/q90, drift dampened 0.5x, VIX/realized blowup.
  app.get("/api/projection/multiday", async (req, res) => {
    try {
      const rawSym = String(req.query.symbol ?? "^GSPC").toUpperCase();
      const symbol = rawSym === "SPX" ? "$SPX" : rawSym; // bare SPX has no Schwab history
      const { buildMultiDayCone } = await import("./multiDayProjection");
      const cone = await buildMultiDayCone(symbol);
      res.json(cone);
    } catch (e: any) {
      if (sendIfUnavailable(res, e)) return;
      res.status(500).json({ message: e?.message ?? "Failed to build multi-day cone" });
    }
  });

  // ─── ML accuracy history — "is the agent getting better" ────────────────
  // Grades every entry in predictions.jsonl against realized SPX/SPY closes,
  // returns rolling hit-rate, Brier score, calibration deciles, and a
  // sparkline-friendly trail. Powers the MLAccuracyCard in Models tab.
  app.get("/api/ml/accuracy-history", async (req, res) => {
    try {
      const symbol = String(req.query.symbol ?? "^GSPC").toUpperCase();
      const { buildAccuracySummary } = await import("./mlAccuracy");
      const summary = await buildAccuracySummary(symbol);
      res.json(summary);
    } catch (e: any) {
      res.status(500).json({ message: e?.message ?? "Failed to build ML accuracy summary" });
    }
  });

  // ─── Start background token refresh cycle ─────────────────────────────────
  startTokenRefreshCycle();

  return httpServer;
}
