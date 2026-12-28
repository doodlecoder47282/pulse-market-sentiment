// server/tickerOutlook.ts
//
// Single-name Outlook. Joins the pivot levels (price structure) with the ticker's news, chatter and option
// facts into one rule-based card:
//   - a lean on a -100..100 scale from headline tone and chatter tone; it needs a scored headline and 25
//     either way (hand-set, no record yet). Option positioning is shown as facts and is not scored
//     (outlookVerdictMath.ts, POSITIONING_NOT_SCORED).
//   - the nearest mapped level each way; no level means null, never an invented percentage.
//   - bull / base / bear weights that are hand-set and labelled so, not probabilities.
//   - no position size: there is no fitted win probability for single names.
// No language model writes any of it (audit 2026-11-30).

import { getTickerAlpha, type TickerAlpha } from "./tickerAlpha";
import { buildPivotProjection, type PivotProjectionResponse } from "./pivotProjection";
import { getPriceHistory, getQuotes } from "./schwab";
import { noOutlookSizing, LEAN_LINE, pctTo, outlookSchwabSymbol, outlookTicker, POSITIONING_NOT_SCORED } from "./outlookVerdictMath";

import { gradeAndSummarizeLean, leanRecordKey, needsLeanRead, recordLean } from "./outlookRecordStore";
import type { LeanRecordView } from "../shared/outlookRecord";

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
  provider: "deterministic";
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
  /** The lean's measured record for this ticker, or the reason there is none. */
  leanRecord: LeanRecordView;
}

// ---- Bar fetch (shared with pivot endpoint) ----

const _barsCache = new Map<string, { ts: number; bars: any[]; dataMs: number }>();
const BARS_TTL_MS = 30 * 60 * 1000;

/**
 * When Schwab answered with these bars: the response's own time, not the time this function ran. The request
 * layer can serve a copy that is minutes (or, after a failure, hours) old, and a copy taken in session can
 * hold a running bar. No time on the response: 0, which grades nothing.
 */
function barsDataMs(resp: { asOfMs?: number | null } | null | undefined): number {
  const ms = resp?.asOfMs;
  return typeof ms === "number" && Number.isFinite(ms) && ms > 0 ? ms : 0;
}

/** The data time of the bars last returned for a symbol (0: unknown). A grade needs bars from after the close settled. */
const _barsFetchedAt = new Map<string, number>();

async function getBarsFor(symbol: string): Promise<any[]> {
  const cached = _barsCache.get(symbol);
  if (cached && Date.now() - cached.ts < BARS_TTL_MS) { _barsFetchedAt.set(symbol, cached.dataMs); return cached.bars; }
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
    if (bars.length >= 30) _barsCache.set(symbol, { ts: Date.now(), bars, dataMs: barsDataMs(resp) });
    _barsFetchedAt.set(symbol, barsDataMs(resp));
    return bars;
  } catch {
    _barsFetchedAt.set(symbol, cached?.dataMs ?? 0);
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
  // bar close). The nearest is the nearest (a level two kinds agree on used to be preferred, which could be
  // further out while the text said "nearest"). No level: null, never an invented percentage (the old
  // fallback was spot +4% / -2%).
  let levelAbove: number | null = null;
  let levelBelow: number | null = null;
  if (pivots && pivots.levels?.length > 0 && spot > 0) {
    const above = pivots.levels.filter((l) => l.price > spot).sort((a, b) => a.price - b.price);
    const below = pivots.levels.filter((l) => l.price < spot).sort((a, b) => b.price - a.price);
    levelAbove = above[0]?.price ?? null;
    levelBelow = below[0]?.price ?? null;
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
  // Headlines that were scored up or down: the ones that count toward a lean (tickerAlpha.ts, rollupBias).
  const headlines = (alpha.news.events ?? []).filter((e: any) => e.initialBias === "BULL" || e.initialBias === "BEAR").length;
  const headlineText = headlines > 0 ? `headline tone ${alpha.rollup.newsBias} (${headlines} scored up or down of ${alpha.news.events?.length ?? headlines} read)` : "no headline scored up or down";
  // The chatter figure the lean uses is halved under 20 posts; the sentence says so, so its numbers add up
  // with the social panel's raw figure.
  const halved = alpha.social.score != null && social != null && social !== alpha.social.score;
  const chatterText = alpha.social.score != null
    ? `chatter tone ${alpha.social.score} from ${alpha.social.messageCount} posts${halved ? ` (counted at half, ${social}, for fewer than 20 posts)` : ""}`
    : "chatter tone not available";
  // Sentences state what was computed. The old text asserted conditions nobody checked (crowded longs, a
  // tailwind from positioning) in the same words on every ticker.
  const counter =
    direction === "NEUTRAL"
      ? "Nothing in the inputs leans either way."
      : "This lean comes from headline tone and chatter tone only. Its record is the line under the read above, and option positioning is not part of it.";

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
        ? headlines > 0
          ? `No lean: ${headlineText} and ${chatterText} net to ${c} on a scale of -100 to 100; a lean needs ${LEAN_LINE} either way.`
          : `No lean: no headline for this ticker was scored up or down, and chatter alone does not set one (${chatterText}).`
        : `Leans ${direction === "BULL" ? "up" : "down"}: ${headlineText}, ${chatterText}, net ${c}. Nearest mapped level that way ${px(target)}; the other way ${px(invalidation)}.`,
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

// A language model no longer writes any part of this verdict (audit 2026-11-30). With an API key set it used
// to choose the direction, score, target, stop and scenario weights, under a prompt that told it to read
// negative gamma as momentum and a high put/call ratio as a contrarian long. Every figure and sentence on the
// card is now the rule-based one above.

export async function buildTickerOutlook(ticker: string, _opts?: { forceVerdict?: boolean }): Promise<TickerOutlookResponse> {
  // One name for the index before anything is asked: ^GSPC and SPXW used to reach the option read as "GSPC" /
  // "SPXW", which Schwab does not answer (no spot, walls, skew or put/call for the index on this card).
  const t = outlookTicker(ticker);
  const warnings: string[] = [];

  // Bars for pivot projection
  // Price history for the index is answered under "$SPX" (the old check compared against "^GSPC" after the
  // prefix had been stripped, so it never matched and the card had no pivot levels for SPX).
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
      monthlyPriorOhlc: null,
      quarterlyPriorOhlc: null,
      notRead: (["monthly", "quarterly"] as const).map((family) => ({ family, reason: bars.length < 30 ? `only ${bars.length} daily bars were read` : "no price was read" })),
      levels: [],
      historicalReactions: {},
      patterns: [],
    };
  }

  const verdict = deterministicVerdict(alpha, pivots, spot ?? 0);

  // The lean at the session's first read is kept with a live price, and graded against the next trading
  // day's close (shared/outlookRecord.ts). The card's own spot can be minutes old or a bar close, so the
  // price recorded is a fresh quote asked for once per ticker per session, and only if its own time is
  // inside the regular session.
  const leanKey = leanRecordKey(t);
  if (needsLeanRead(leanKey)) {
    try {
      const q = (await getQuotes([schwabSymbol]))?.[0];
      recordLean(leanKey, { direction: verdict.direction, score: alpha.rollup.composite, price: q?.last ?? null, quoteMs: q?.quoteTimeMs ?? null });
    } catch { /* no live price: nothing is recorded for this read */ }
  }
  const leanRecord = gradeAndSummarizeLean(leanKey, bars, _barsFetchedAt.get(schwabSymbol) ?? 0);

  return {
    ticker: t,
    asOf: new Date().toISOString(),
    spot,
    verdict,
    alpha,
    pivots,
    warnings,
    leanRecord,
  };
}
