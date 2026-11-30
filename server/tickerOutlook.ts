// server/tickerOutlook.ts
//
// Single-name Outlook orchestrator. Fuses the pivot projection (price
// structure + magnets) with the ticker alpha block (news + social + positioning)
// and produces a peer-to-peer verdict card per the user's playbook:
//   • base / bull / bear with heuristic scenario weights summing to 100
//     (hand-set or LLM-written; not calibrated probabilities)
//   • R:R (min 2:1), invalidation level. NO position size: Kelly needs a win
//     probability and payoff ratio fitted on graded outcomes (Kelly 1956);
//     single-name outlooks have none, so sizing.available is false and the
//     legacy kellyFrac field is always 0.
//   • edge type identification, counterargument
//   • plain-English setup tags
//
// LLM-augmented when ANTHROPIC_API_KEY or OPENAI_API_KEY is set; otherwise a
// deterministic baseline derived from the rollup composite, gamma walls and
// pivot magnets.

import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { getTickerAlpha, type TickerAlpha } from "./tickerAlpha";
import { buildPivotProjection, type PivotProjectionResponse } from "./pivotProjection";
import { getPriceHistory } from "./schwab";
import { noOutlookSizing, LEAN_LINE, pctTo, outlookSchwabSymbol, POSITIONING_NOT_SCORED } from "./outlookVerdictMath";

export type Direction = "BULL" | "BEAR" | "NEUTRAL";

export interface OutlookVerdict {
  direction: Direction;
  /** 0-100 */
  confidence: number;
  /** Expected price target (mid). null if no edge. */
  targetPrice: number | null;
  /** Expected move % (signed, vs spot). */
  expectedMovePct: number | null;
  /** Risk/reward ratio (reward/risk). */
  rr: number | null;
  /** Deprecated, always 0. Kept for older clients. No size is computed: there is
   *  no fitted win probability for single-name outlooks (see `sizing`). */
  kellyFrac: number;
  /** Position sizing status. available=false until a fitted win-probability
   *  path exists for single names (as gradeCalibration does for 0DTE). */
  sizing: { available: boolean; reason: string };
  /** Specific invalidation level — where the thesis dies */
  invalidation: number | null;
  /** Edge type tag */
  edgeType: "informational" | "analytical" | "behavioral" | "environmental" | "none";
  /** Strongest counterargument */
  counterargument: string;
  /** One-line plain-English thesis */
  thesis: string;
  /** Why option positioning is shown as facts and is not part of the lean. */
  positioningNote?: string;
  /** Three-path scenarios — sum to 100 */
  scenarios: {
    bull: { prob: number; targetPct: number | null; thesis: string };
    base: { prob: number; targetPct: number | null; thesis: string };
    bear: { prob: number; targetPct: number | null; thesis: string };
  };
  /** What to watch for confirmation/invalidation */
  triggers: string[];
  /** Which engine produced this verdict */
  provider: "anthropic" | "openai" | "deterministic";
}

// NO_SIZE_REASON, the sizing state and scenario-weight normalization live in
// the pure module outlookVerdictMath.ts (unit-tested).
export { NO_SIZE_REASON } from "./outlookVerdictMath";

export interface TickerOutlookResponse {
  ticker: string;
  asOf: string;
  spot: number | null;
  verdict: OutlookVerdict;
  alpha: TickerAlpha;
  pivots: PivotProjectionResponse;
  warnings: string[];
}

// ---- Bar fetch (shared with pivot endpoint) ----

const _barsCache = new Map<string, { ts: number; bars: any[] }>();
const BARS_TTL_MS = 30 * 60 * 1000;

async function getBarsFor(symbol: string): Promise<any[]> {
  const cached = _barsCache.get(symbol);
  if (cached && Date.now() - cached.ts < BARS_TTL_MS) return cached.bars;
  try {
    const resp = await getPriceHistory(symbol, "month", 6, "daily", 1);
    const bars = (resp.candles || [])
      .filter((c: any) => c.close != null && isFinite(c.close))
      .map((c: any) => ({
        t: Math.floor(c.datetime / 1000),
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
      }));
    if (bars.length >= 30) _barsCache.set(symbol, { ts: Date.now(), bars });
    return bars;
  } catch {
    return cached?.bars ?? [];
  }
}

// ---- Deterministic verdict fallback ----

function deterministicVerdict(
  alpha: TickerAlpha,
  pivots: PivotProjectionResponse | null,
  spot: number,
): OutlookVerdict {
  const c = alpha.rollup.composite; // -100..100: headline tone and chatter tone (positioning is not scored)
  let direction: Direction = "NEUTRAL";
  if (c >= LEAN_LINE) direction = "BULL";
  else if (c <= -LEAN_LINE) direction = "BEAR";

  // The nearest mapped level each way, measured from the live spot (the pivot engine tags sides from its own
  // bar close). A level two or more kinds agree on is preferred. No level: null, never an invented percentage
  // (the old fallback was spot +4% / -2%).
  let levelAbove: number | null = null;
  let levelBelow: number | null = null;
  if (pivots && pivots.levels?.length > 0 && spot > 0) {
    const above = pivots.levels.filter((l) => l.price > spot).sort((a, b) => a.price - b.price);
    const below = pivots.levels.filter((l) => l.price < spot).sort((a, b) => b.price - a.price);
    levelAbove = (above.find((l) => l.confluence >= 2) ?? above[0])?.price ?? null;
    levelBelow = (below.find((l) => l.confluence >= 2) ?? below[0])?.price ?? null;
  }
  const target = direction === "BULL" ? levelAbove : direction === "BEAR" ? levelBelow : null;
  const invalidation = direction === "BULL" ? levelBelow : direction === "BEAR" ? levelAbove : null;

  // Without a spot (no Schwab) the move is undefined: null, never NaN (NaN
  // serialises as null and crashed the card's toFixed).
  const expectedMovePct = target != null && spot > 0 ? ((target - spot) / spot) * 100 : null;
  let rr: number | null = null;
  if (target != null && invalidation != null) {
    const reward = Math.abs(target - spot);
    const risk = Math.abs(spot - invalidation);
    rr = risk > 0 ? Number((reward / risk).toFixed(2)) : null;
  }

  // Scenario weights: hand-set, not probabilities (the card says so).
  const bullProb = direction === "BULL" ? 50 : direction === "BEAR" ? 20 : 30;
  const bearProb = direction === "BEAR" ? 50 : direction === "BULL" ? 20 : 30;
  const baseProb = 100 - bullProb - bearProb;

  const confidence = Math.min(70, Math.max(25, Math.abs(c) * 0.6 + 30));
  // No position size. The former "quarter-Kelly" was |composite|/100 x 0.25,
  // which has no win probability or payoff in it, so it was not Kelly.

  const px = (n: number | null) => (n != null ? n.toFixed(2) : "none mapped");
  const social = alpha.rollup.socialBias;
  // Sentences state what was computed. The old text asserted conditions nobody checked (crowded longs, a
  // tailwind from positioning) in the same words on every ticker.
  const counter =
    direction === "NEUTRAL"
      ? "Nothing in the inputs leans either way."
      : "This lean comes from headline tone and chatter tone only. Neither has a measured record on this card, and option positioning is not part of it.";

  return {
    direction,
    confidence: Math.round(confidence),
    targetPrice: target,
    expectedMovePct: expectedMovePct != null ? Number(expectedMovePct.toFixed(2)) : null,
    rr,
    kellyFrac: 0,
    sizing: noOutlookSizing(),
    invalidation,
    edgeType: alpha.rollup.edgeType,
    counterargument: counter,
    thesis:
      direction === "NEUTRAL"
        ? `No lean. Headline tone ${alpha.rollup.newsBias} and chatter tone ${social ?? "not available"} net to ${c} on a scale of -100 to 100; a lean needs ${LEAN_LINE} either way.`
        : `Leans ${direction === "BULL" ? "up" : "down"}: headline tone ${alpha.rollup.newsBias}, chatter tone ${social ?? "not available"}, net ${c}. Nearest mapped level that way ${px(target)}; the other way ${px(invalidation)}.`,
    positioningNote: POSITIONING_NOT_SCORED,
    scenarios: {
      bull: {
        prob: bullProb,
        targetPct: pctTo(levelAbove, spot),
        thesis: levelAbove != null ? `Up to the nearest mapped level above, ${levelAbove.toFixed(2)}.` : "No mapped level above.",
      },
      base: {
        prob: baseProb,
        targetPct: 0,
        thesis: "Stays between the nearest mapped levels.",
      },
      bear: {
        prob: bearProb,
        targetPct: pctTo(levelBelow, spot),
        thesis: levelBelow != null ? `Down to the nearest mapped level below, ${levelBelow.toFixed(2)}.` : "No mapped level below.",
      },
    },
    triggers: [
      target != null ? `Nearest mapped level in the direction of the lean: ${target.toFixed(2)}` : "No lean, so no level to watch for it",
      invalidation != null ? `Nearest mapped level against the lean: ${invalidation.toFixed(2)}` : "No level against a lean",
      alpha.social.volumeZ >= 2
        ? `Chatter volume is unusual (z ${alpha.social.volumeZ.toFixed(1)})`
        : "Chatter volume normal",
    ],
    provider: "deterministic",
  };
}

// ---- LLM synthesis ----

const SYNTHESIS_SYSTEM_PROMPT = `You are a senior quant + risk manager + advantage player producing a single-name outlook verdict.

You receive a JSON payload with: ticker, spot price, ranked alpha news events (tier 1/2/sentiment-shift), social exposure (StockTwits and, when configured, X tone & volume; a null score means not available, not neutral), positioning (gamma walls, P/C ratios, IV skew), and a pivot projection (key levels + confluence + magnets).

Speak peer-to-peer with no filler. Identify the edge type. Stress-test the strongest counterargument. If no edge exists, return direction NEUTRAL with confidence < 35 and edgeType "none". Passing is professional.

Output ONLY a single JSON object with this exact schema. No prose, no markdown, no fences.

{
  "direction": "BULL" | "BEAR" | "NEUTRAL",
  "confidence": <0-100>,
  "targetPrice": <number or null>,
  "expectedMovePct": <signed number or null>,
  "rr": <number or null>,
  "invalidation": <number or null>,
  "edgeType": "informational" | "analytical" | "behavioral" | "environmental" | "none",
  "counterargument": "<one sentence: strongest argument AGAINST your call>",
  "thesis": "<one sentence: the trade in plain English>",
  "scenarios": {
    "bull": { "prob": <0-100>, "targetPct": <signed>, "thesis": "<one sentence>" },
    "base": { "prob": <0-100>, "targetPct": <signed>, "thesis": "<one sentence>" },
    "bear": { "prob": <0-100>, "targetPct": <signed>, "thesis": "<one sentence>" }
  },
  "triggers": ["<3-5 plain-English watch items: confirms, stops, social/news flags>"]
}

Rules:
- bull.prob + base.prob + bear.prob MUST equal exactly 100.
- targetPrice + invalidation must use real magnet levels from the pivot projection where possible. Quote them in $.
- rr = |target - spot| / |invalidation - spot|. Min 2:1 to recommend a directional trade; otherwise NEUTRAL.
- Do not output any position size, Kelly fraction or allocation. Sizing is not part of this verdict.
- Weight news > positioning > social. Sentiment cluster events without hard catalysts get behavioral edge tag.
- If gamma is "negative regime" (negative total GEX), bias trades toward momentum direction; if "positive", bias toward mean-reversion to nearest stacked magnet.
- If P/C OI > 1.5, fading the crowd by going long is contrarian behavioral edge — flag it.
- Speak in probabilities. Never absolutes.
- If counterargument is stronger than the thesis, return NEUTRAL with thesis "Counter is stronger — pass."`;

function buildSynthesisPayload(alpha: TickerAlpha, pivots: PivotProjectionResponse, spot: number): string {
  return JSON.stringify({
    ticker: alpha.ticker,
    spot,
    asOf: alpha.asOf,
    rollup: alpha.rollup,
    news: {
      events: (alpha.news.events ?? []).slice(0, 8).map((e: any) => ({
        tier: e.tier,
        category: e.category,
        title: e.title,
        publishedAgoMin: Math.max(0, Math.round((Date.now() / 1000 - e.published) / 60)),
        alphaScore: e.alphaScore,
        initialBias: e.initialBias,
        clusterZ: e.clusterZ ?? null,
      })),
      warnings: alpha.news.warnings,
    },
    social: {
      score: alpha.social.score,
      scoreReason: alpha.social.scoreReason,
      bullish: alpha.social.bullish,
      bearish: alpha.social.bearish,
      messageCount: alpha.social.messageCount,
      volumeZ: alpha.social.volumeZ,
      bySource: alpha.social.bySource,
      topPostsSample: alpha.social.topPosts.slice(0, 5).map((p) => ({
        src: p.source,
        text: p.text.slice(0, 200),
        tone: p.tone,
      })),
    },
    positioning: {
      regime: alpha.positioning.regime,
      totalGex: alpha.positioning.totalGex,
      callWall: alpha.positioning.callWall,
      putWall: alpha.positioning.putWall,
      gammaFlip: alpha.positioning.gammaFlip,
      distToCallWallPct: alpha.positioning.distToCallWallPct,
      distToPutWallPct: alpha.positioning.distToPutWallPct,
      pcrOi: alpha.positioning.pcrOi,
      pcrVol: alpha.positioning.pcrVol,
      ivSkew25d: alpha.positioning.ivSkew25d,
      atmIv: alpha.positioning.atmIv,
    },
    pivots: {
      monthlyPriorOhlc: pivots.monthlyPriorOhlc,
      quarterlyPriorOhlc: pivots.quarterlyPriorOhlc,
      // Send the levels sorted by closeness to spot, top 12
      levels: pivots.levels
        .slice()
        .sort((a, b) => Math.abs(a.distPct) - Math.abs(b.distPct))
        .slice(0, 12)
        .map((l) => ({
          label: l.label,
          price: l.price,
          source: l.source,
          confluence: l.confluence,
          stackedWith: l.stackedWith,
          distPct: l.distPct,
          side: l.side,
          tier: l.tier,
        })),
      patterns: pivots.patterns,
    },
  });
}

function safeJsonParse(s: string): any | null {
  try { return JSON.parse(s); } catch {}
  const m = s.match(/\{[\s\S]*\}/);
  if (m) {
    try { return JSON.parse(m[0]); } catch {}
  }
  return null;
}

async function callAnthropicSynthesis(payload: string): Promise<any | null> {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  try {
    const anthropic = new Anthropic();
    const msg = await anthropic.messages.create({
      model: "claude-sonnet-4-20250514",
      max_tokens: 1500,
      system: SYNTHESIS_SYSTEM_PROMPT,
      messages: [{ role: "user", content: payload }],
    });
    const block = msg.content.find((b: any) => b.type === "text");
    return safeJsonParse((block as any)?.text ?? "");
  } catch (e) {
    console.error("[tickerOutlook] claude failed:", (e as any)?.message);
    return null;
  }
}

async function callOpenAiSynthesis(payload: string): Promise<any | null> {
  if (!process.env.OPENAI_API_KEY) return null;
  try {
    const openai = new OpenAI();
    const msg = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      max_tokens: 1500,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYNTHESIS_SYSTEM_PROMPT },
        { role: "user", content: payload },
      ],
    });
    return safeJsonParse(msg.choices?.[0]?.message?.content ?? "");
  } catch (e) {
    console.error("[tickerOutlook] openai failed:", (e as any)?.message);
    return null;
  }
}

function normalizeVerdict(raw: any, fallback: OutlookVerdict, provider: OutlookVerdict["provider"]): OutlookVerdict {
  if (!raw || typeof raw !== "object") return fallback;
  const sc = raw.scenarios || {};
  // A language model writes sentences here, nothing else. Direction, score, levels, percentages and scenario
  // weights are the rule-based ones: a number a narrative model wrote is not a calculation, and the card
  // would have shown it as one.
  const text = (x: unknown, fb: string) => (typeof x === "string" && x.trim() ? x : fb);
  return {
    ...fallback,
    kellyFrac: 0,
    sizing: noOutlookSizing(),
    counterargument: text(raw.counterargument, fallback.counterargument),
    thesis: text(raw.thesis, fallback.thesis),
    scenarios: {
      bull: { ...fallback.scenarios.bull, thesis: text(sc.bull?.thesis, fallback.scenarios.bull.thesis) },
      base: { ...fallback.scenarios.base, thesis: text(sc.base?.thesis, fallback.scenarios.base.thesis) },
      bear: { ...fallback.scenarios.bear, thesis: text(sc.bear?.thesis, fallback.scenarios.bear.thesis) },
    },
    triggers: Array.isArray(raw.triggers) && raw.triggers.length > 0
      ? raw.triggers.slice(0, 6).map(String) : fallback.triggers,
    provider,
  };
}

// ---- 10-min synthesis cache ----


const _verdictCache = new Map<string, { ts: number; verdict: OutlookVerdict }>();
const VERDICT_TTL_MS = 10 * 60 * 1000;

// ---- Main entry ----

export async function buildTickerOutlook(ticker: string, opts?: { forceVerdict?: boolean }): Promise<TickerOutlookResponse> {
  const t = ticker.toUpperCase().replace(/^[$^]/, "");
  const warnings: string[] = [];

  // Bars for pivot projection
  // The prefix is stripped above, so "^GSPC" never matched here and the index was asked for under a symbol
  // Schwab does not answer (no bars, so no pivot levels on this card for SPX).
  const schwabSymbol = outlookSchwabSymbol(t);
  const bars = await getBarsFor(schwabSymbol);
  if (bars.length < 30) warnings.push(`Insufficient bars for ${t} (${bars.length})`);

  // Run alpha + pivot in parallel
  const alpha = await getTickerAlpha(t);
  const spot = alpha.positioning.spot ?? (bars.length > 0 ? bars[bars.length - 1].close : null);

  let pivots: PivotProjectionResponse;
  if (bars.length >= 30 && spot != null) {
    pivots = buildPivotProjection({
      symbol: t,
      spot,
      bars,
      gammaWalls: {
        callWall: alpha.positioning.callWall,
        putWall: alpha.positioning.putWall,
        gammaFlip: alpha.positioning.gammaFlip,
        // The one turning point is passed once (it was passed again under a second key, which drew one price
        // under two names).
        zeroGamma: null,
      },
    });
  } else {
    pivots = {
      symbol: t,
      spot: spot ?? 0,
      asOf: new Date().toISOString(),
      monthlyPriorOhlc: { o: 0, h: 0, l: 0, c: 0 },
      quarterlyPriorOhlc: { o: 0, h: 0, l: 0, c: 0 },
      levels: [],
      historicalReactions: {},
      patterns: [],
    };
  }

  // Verdict — start deterministic, upgrade with LLM if available
  let verdict = deterministicVerdict(alpha, pivots, spot ?? 0);

  // Try LLM synthesis (cached)
  const cacheKey = `${t}-${pivots.levels.length}-${Math.round((spot ?? 0) * 100)}`;
  const cached = _verdictCache.get(cacheKey);
  if (cached && !opts?.forceVerdict && Date.now() - cached.ts < VERDICT_TTL_MS) {
    verdict = cached.verdict;
  } else if (spot != null && (process.env.ANTHROPIC_API_KEY || process.env.OPENAI_API_KEY)) {
    const payload = buildSynthesisPayload(alpha, pivots, spot);
    const ant = await callAnthropicSynthesis(payload);
    if (ant) {
      verdict = normalizeVerdict(ant, verdict, "anthropic");
    } else {
      const oa = await callOpenAiSynthesis(payload);
      if (oa) verdict = normalizeVerdict(oa, verdict, "openai");
    }
    _verdictCache.set(cacheKey, { ts: Date.now(), verdict });
  }

  return {
    ticker: t,
    asOf: new Date().toISOString(),
    spot,
    verdict,
    alpha,
    pivots,
    warnings,
  };
}
