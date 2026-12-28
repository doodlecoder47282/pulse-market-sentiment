// TickerOutlookCard.tsx
//
// The outlook for the chart's ticker in the approved layout (owner, V3 and V17): the verdict in one sentence, three
// option levels over the expiries the reader picks, one bar for the priced range a month out, and the rest in Details.
//
//   - The verdict is the ticker's one direction call (useTickerLean.ts), the same answer the read card draws. This card
//     makes no call of its own (owner review, December 20, 2026, R-C18: two cards on one ticker leaned different ways).
//   - Details holds what the card used to lead with: the range by date on a price chart, the option figures, news and
//     chatter with their tone and its record, pivots and stacked levels. Its read (/api/ticker-outlook) is asked only
//     when Details is open.
//   - Shown nowhere any more: the tone's own direction and score as a headline, "level that way", scenario weights that
//     followed the tone, and a position size that was always "none".
//
// Locked rules: no localStorage, no emojis, peer-to-peer voice, no "scrape".
// TanStack v5 object form + array query keys + apiRequest.

import LevelSetChip from "@/components/levels/LevelSetChip";
import { flipNear } from "@shared/flipNear";
import { asOfToMs } from "@shared/asOfTime";
import { levelCalcName } from "@shared/levelPlainName";
import DefineLevel from "@/components/DefineLevel";
import { useMemo, useState } from "react";
import CardDetails from "@/components/CardDetails";
import RangeBar from "@/components/RangeBar";
import { useNow, useTickerLean } from "@/components/useTickerLean";
import { headlineTone, oneCall, outlookFace, rangeBar, rangeBarLine, rangeBarWords, toneLine, toneRecordLine, RANGE_NOT_READ, type BarLevel, type CallKind } from "@shared/tickerOutlookFace";
import { tickerSpelling } from "@shared/tickerFlow";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import RangeChart, { RANGE_BOX } from "@/components/RangeChart";
import { buildRangeChart, pillGap } from "@shared/rangeChart";
import { rangeByDateInput, rangeEndLine, rangeMethodLines, rangeMoney, rangeTitle, rangeWords } from "@shared/rangeByDate";
import { etDate } from "@shared/exchangeCalendar";
import { fullDate } from "@shared/fullDate";
import { signedDollars } from "@shared/modelPlainWords";

import AsOfNote from "@/components/AsOfNote";
import { pivotName } from "@shared/pivotNames";
import { leanRead, LEAN_HOW } from "@shared/leanRead";
import LevelHorizons, { type ShownLevels } from "@/components/LevelHorizons";
type Direction = "BULL" | "BEAR" | "NEUTRAL";

interface OutlookVerdict {
  direction: Direction;
  confidence: number;
  targetPrice: number | null;
  expectedMovePct: number | null;
  rr: number | null;
  /** Deprecated: always 0 on current servers. Not displayed. */
  kellyFrac: number;
  /** Optional for older servers. available=false: no size is shown. */
  sizing?: { available: boolean; reason: string };
  invalidation: number | null;
  edgeType: "informational" | "analytical" | "behavioral" | "environmental" | "none";
  counterargument: string;
  /** Why option positioning is shown as facts and is not part of the lean. */
  positioningNote?: string;
  thesis: string;
  scenarios: {
    bull: { prob: number; targetPct: number | null; thesis: string };
    base: { prob: number; targetPct: number | null; thesis: string };
    bear: { prob: number; targetPct: number | null; thesis: string };
  };
  triggers: string[];
  provider?: "deterministic";
}

interface PivotLevel {
  label: string;
  source: string;
  price: number;
  confluence: number;
  stackedWith: string[];
  distPct: number;
  side: "above" | "below";
  /** As the server sends it (server/pivotProjection.ts): a magnet or key level is highlighted, a minor one is not. */
  tier: "magnet" | "key" | "minor";
}

interface AlphaEvent {
  id: string;
  ts: number;
  title: string;
  source: string;
  url: string;
  tier: "TIER_1" | "TIER_2" | "SENTIMENT_SHIFT";
  alphaScore: number;
  initialBias: "BULL" | "BEAR" | "NEUTRAL";
}

interface SocialPost {
  source: "stocktwits" | "reddit" | "x" | string;
  text: string;
  url?: string;
  tone: "bullish" | "bearish" | "neutral";
  ts: number;
}

interface TickerOutlookResponse {
  ticker: string;
  asOf: string;
  spot: number | null;
  /** The lean's measured record (shared/outlookRecord.ts); null when it could not be read. */
  leanRecord?: { state: string; sentence: string; basis: string } | null;
  verdict: OutlookVerdict;
  alpha: {
    ticker: string;
    asOf: string;
    news: { events: AlphaEvent[]; warnings: string[] };
    social: {
      score: number | null;
      scoreReason?: string | null;
      messageCount: number;
      volumeZ: number;
      /** null = source not read (failed / not configured / removed), not 0 posts */
      bySource?: { stocktwits: number | null; reddit: number | null; x: number | null };
      topPosts: SocialPost[];
    };
    positioning: {
      spot: number | null;
      totalGex: number | null;
      regime: "positive" | "negative" | "unknown";
      callWall: number | null;
      putWall: number | null;
      gammaFlip: number | null;
      pcrOi: number | null;
      pcrVol: number | null;
      ivSkew25d: number | null;
      atmIv: number | null;
      distToCallWallPct: number | null;
      distToPutWallPct: number | null;
    };
    rollup: {
      newsBias: number;
      socialBias: number | null;
      positioningBias: number;
      composite: number;
      scored?: number;
      headlines?: number;
      edgeType: OutlookVerdict["edgeType"];
    };
  };
  pivots: { spot: number; levels: PivotLevel[]; notRead?: Array<{ family: "monthly" | "quarterly"; reason: string }> } | null;
  warnings: string[];
}

interface TickerCalendarResponse {
  ticker: string;
  asOf: string;
  nextEarnings: {
    date: string;
    daysOut: number;
    timing: string;
    timingLabel: string;
    fiscalQuarter: string;
    epsForecast: number | null;
    lastYearEps: number | null;
    numEstimates: number | null;
    importance: "HIGH" | "MED" | "LOW";
    isMag7: boolean;
  } | null;
  macro: Array<{
    date: string;
    daysOut: number;
    label: string;
    importance: "HIGH" | "MED" | "LOW";
    category: "macro" | "fed" | "opex" | "earnings_macro";
  }>;
  warnings: string[];
}

interface TickerProjectionResponse {
  symbol: string;
  spot: number;
  sessionsForward: number;
  sigmaDaily: number;
  sigmaAnnualizedPct: number;
  driftDaily: number;
  volBlowupFactor: number;
  /** "atm_iv_term": the stock's own Schwab ATM IV term structure; "realized_30d": fallback, no chain. */
  sigmaSource?: "atm_iv_term" | "realized_30d";
  source?: "implied_vol_cone" | "realized_vol_cone";
  bands: Array<{
    day: number;
    date: string;
    q10: number;
    q25: number;
    q50: number;
    q75: number;
    q90: number;
  }>;
  /** Finished daily bars for the candles (server/tickerProjection.ts); empty with the reason when not read. */
  past?: Array<{ date: string; open: number; high: number; low: number; close: number }>;
  pastReason?: string | null;
  asOfTs?: number;
  honestyNote: string;
}

// /api/earnings-iv response (server/routes.ts). The card used to read
// expectedMovePct, a field the server never sends, so the IV move never showed.
interface EarningsIvResponse {
  ticker: string;
  impliedMove: number | null;     // ATM straddle, $ per share
  impliedMovePct: number | null;  // straddle / spot x 100
  expiry: string | null;
  source?: string | null;
}

// ────────────────────── helpers ──────────────────────


/** Post count for one social source; null or missing reads "not available", never 0. */
function srcCount(v: number | null | undefined): string {
  return v == null ? "not available" : String(v);
}

function tierBadge(tier: AlphaEvent["tier"]): string {
  if (tier === "TIER_1") return "bg-cyan-500/20 text-cyan-300 border-cyan-500/40";
  if (tier === "TIER_2") return "bg-violet-500/20 text-violet-300 border-violet-500/40";
  return "bg-amber-500/20 text-amber-300 border-amber-500/40";
}

function importanceColor(i: "HIGH" | "MED" | "LOW"): string {
  if (i === "HIGH") return "border-rose-500/50 bg-rose-500/15 text-rose-200";
  if (i === "MED") return "border-amber-500/40 bg-amber-500/10 text-amber-200";
  return "border-border/60 bg-muted/30 text-muted-foreground";
}

function ago(ts: number): string {
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

function fmtMoney(n: number | null | undefined, decimals = 2): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return n.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

/** Puts for each call, to two places; "not read", never 0, when it was not. */
const fmtRatio = (n: number | null | undefined): string => (n == null || !Number.isFinite(n) ? "not read" : n.toFixed(2));

// ────────────────────── component ──────────────────────

const calUrl = (t: string) => `/api/ticker-calendar?symbol=${encodeURIComponent(t)}`;
const projUrl = (t: string) => `/api/ticker-projection?symbol=${encodeURIComponent(t)}&days=60`;
const useCalendar = (ticker: string) => useQuery<TickerCalendarResponse>({
  queryKey: ["/api/ticker-calendar", ticker], queryFn: async () => (await apiRequest("GET", calUrl(ticker))).json(), staleTime: 5 * 60_000, refetchInterval: 10 * 60_000,
});
const useProjection = (ticker: string) => useQuery<TickerProjectionResponse>({
  queryKey: ["/api/ticker-projection", ticker, 60], queryFn: async () => (await apiRequest("GET", projUrl(ticker))).json(), staleTime: 5 * 60_000, refetchInterval: 15 * 60_000,
});

const INK: Record<CallKind, { dot: string; edge: string }> = {
  up: { dot: "bg-emerald-300", edge: "from-emerald-400/[0.10]" }, down: { dot: "bg-rose-300", edge: "from-rose-400/[0.10]" },
  none: { dot: "bg-foreground/60", edge: "from-foreground/[0.05]" }, no_call: { dot: "border border-foreground/50", edge: "from-foreground/[0.03]" },
  not_read: { dot: "border border-amber-300/70", edge: "from-amber-400/[0.05]" }, reading: { dot: "bg-foreground/30", edge: "from-foreground/[0.03]" },
};

export default function TickerOutlookCard({ ticker }: { ticker: string }) {
  if (!ticker?.trim()) return null;
  return <OutlookFaceCard ticker={ticker.trim()} />;
}

function OutlookFaceCard({ ticker }: { ticker: string }) {
  const now = useNow(15_000);
  const symbol = tickerSpelling(ticker) || ticker, name = symbol.replace(/^\$/, "");
  const { lean, leanWhen } = useTickerLean(symbol, now);
  const cal = useCalendar(ticker), proj = useProjection(ticker);
  const [shown, setShown] = useState<ShownLevels | null>(null);
  const call = oneCall({ name, lean: lean.data?.lean ?? null, when: leanWhen, loading: lean.isLoading, reason: lean.data?.reason ?? (lean.isError ? "the request failed" : null) });
  const p = proj.data, spot = shown?.spot ?? p?.spot ?? null;
  const levels: BarLevel[] = [
    ...(shown?.below != null ? [{ key: "below" as const, name: levelCalcName("put-side-below"), price: shown.below }] : []),
    ...(shown?.turn != null ? [{ key: "turn" as const, name: levelCalcName("net-zero"), price: shown.turn }] : []),
    ...(shown?.above != null ? [{ key: "above" as const, name: levelCalcName("call-side-above"), price: shown.above }] : []),
  ];
  const bar = p?.bands?.length ? rangeBar({ spot, today: etDate(p.asOfTs ?? now), bands: p.bands, levels }) : null;
  const face = outlookFace({ name, call, earnings: cal.data?.nextEarnings ?? null, rangeLine: bar ? rangeBarLine(bar.iso, p?.sigmaSource) : proj.isLoading ? "Reading the range." : RANGE_NOT_READ, levelWords: shown?.words });
  const ink = INK[call.kind];
  return (
    <section
      className={`rounded-2xl border border-border/60 bg-gradient-to-b ${ink.edge} to-transparent p-4 shadow-[inset_0_1px_0_rgb(255_255_255/0.06)] sm:p-5`}
      data-testid="card-ticker-outlook" data-call={call.kind} aria-label={`${name} outlook`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[13px] font-medium text-muted-foreground">{face.title}{spot != null && <span className="ml-2 font-mono tabular-nums text-foreground/80">{rangeMoney(spot)}</span>}</span>
        {face.event && <span className="rounded-full border border-amber-400/40 px-2.5 py-0.5 text-[12px] text-amber-200" data-testid="outlook-event">{face.event}</span>}
      </div>
      <h3 className="mt-2 flex items-start gap-2.5 text-[1.3rem] font-semibold leading-snug tracking-tight text-foreground sm:text-2xl" data-testid="text-headline-direction">
        <span className={`mt-[0.5em] h-2.5 w-2.5 shrink-0 rounded-full ${ink.dot}`} aria-hidden="true" /><span className="min-w-0">{face.call.line}</span>
      </h3>
      {face.call.change && <p className="mt-1 pl-5 text-[14px] leading-snug text-muted-foreground" data-testid="outlook-call-change">{face.call.change}</p>}

      <div className="mt-4"><LevelHorizons ticker={ticker} onShown={setShown} /></div>

      <div className="mt-3 border-t border-border/40 pt-3" data-testid="outlook-range">
        {face.rangeLine && <p className="mb-1 text-[13px] text-muted-foreground" data-testid="outlook-range-line">{face.rangeLine}</p>}
        {bar && <RangeBar bar={bar} px={rangeMoney} label={rangeBarWords(bar, rangeMoney)} />}
      </div>

      <CardDetails id="ticker-outlook" className="mt-3" lines={[
        call.line !== face.call.line ? call.line : null,
        call.why,
        call.change && !face.call.change ? call.change : null,
        "The direction call is one score for this ticker, the same on every card. What is behind it, what is against it and its record are in the read, below the chart.",
        bar ? rangeBarWords(bar, rangeMoney) : null,
        bar ? `Darker band: half of closes; ${rangeWords(p?.sigmaSource).ungraded}.` : null,
      ]}>
        <OutlookDetail ticker={ticker} />
      </CardDetails>
    </section>
  );
}

/** Everything behind the tap. Mounted, and its news and option read asked for, only while Details is open. */
function OutlookDetail({ ticker }: { ticker: string }) {
  const q = useQuery<TickerOutlookResponse>({
    queryKey: ["/api/ticker-outlook", ticker],
    queryFn: async () => {
      const r = await apiRequest("GET", `/api/ticker-outlook?symbol=${encodeURIComponent(ticker)}`);
      return r.json();
    },
    staleTime: 90_000,
    refetchInterval: 120_000,
  });

  const cal = useCalendar(ticker), proj = useProjection(ticker);

  // IV expected move — lazy, only fires if there's an upcoming earnings
  const hasEarnings = !!cal.data?.nextEarnings;
  const ivMove = useQuery<EarningsIvResponse>({
    queryKey: ["/api/earnings-iv", ticker, cal.data?.nextEarnings?.date, cal.data?.nextEarnings?.timing],
    queryFn: async () => {
      const ne = cal.data?.nextEarnings;
      const q = ne ? `&after=${encodeURIComponent(ne.date)}&timing=${encodeURIComponent(ne.timing)}` : "";
      const r = await apiRequest("GET", `/api/earnings-iv?ticker=${encodeURIComponent(ticker)}${q}`);
      return r.json();
    },
    enabled: hasEarnings,
    staleTime: 10 * 60_000,
  });

  const sortedPivots = useMemo(() => {
    if (!q.data?.pivots) return [];
    return [...q.data.pivots.levels]
      .sort((a, b) => b.confluence - a.confluence || Math.abs(a.distPct) - Math.abs(b.distPct))
      .slice(0, 6);
  }, [q.data]);

  // The range by date as the shared picture draws it (shared/rangeByDate.ts): the nearest pivot levels are the named lines.
  const rangePicture = useMemo(() => {
    const p = proj.data;
    if (!p?.bands?.length || !(p.spot > 0)) return null;
    const named = sortedPivots.map((l) => ({ name: pivotName(l.label, l.side), price: l.price }));
    const input = rangeByDateInput({ spot: p.spot, today: etDate(p.asOfTs ?? Date.now()), bands: p.bands, past: p.past ?? [], levels: named });
    const wide = buildRangeChart({ ...input, labelGap: pillGap(RANGE_BOX.wide) });
    const narrow = buildRangeChart({ ...input, narrow: true, labelGap: pillGap(RANGE_BOX.narrow, true) });
    return wide && narrow ? { wide, narrow } : null;
  }, [proj.data, sortedPivots]);
  const rangeEnd = proj.data?.bands?.length ? rangeEndLine(proj.data.bands, (n) => fmtMoney(n), proj.data.sigmaSource) : null;
  const words = rangeWords(proj.data?.sigmaSource);

  const v = q.data?.verdict;
  const roll = q.data?.alpha.rollup;
  const tone = v && roll ? leanRead({ ticker, composite: roll.composite, scored: roll.scored, headlines: roll.headlines ?? q.data?.alpha.news.events.length, newsRead: !(q.data!.alpha.news.events.length === 0 && q.data!.alpha.news.warnings.length > 0) }) : null;
  // The server's notes that name a level by the tone's side are left out: the tone sets no side (R-C18).
  const triggers = (v?.triggers ?? []).filter((t) => !/lean/i.test(t));
  const ern = cal.data?.nextEarnings ?? null;

  return (
        <div className="space-y-3 pt-1" data-testid="outlook-detail">
          <AsOfNote asOf={q.data?.asOf} />
          {/* What is coming: earnings, then the market-wide releases. */}
          {(ern || (cal.data?.macro?.length ?? 0) > 0) && (
            <div className="flex flex-wrap items-center gap-2">
              {ern && (
                <span className={`rounded-md border px-2.5 py-1.5 text-[12px] ${importanceColor(ern.importance)}`} data-testid="catalyst-earnings">
                  Earnings {fullDate(ern.date)}, {ern.timingLabel.toLowerCase()}, in {ern.daysOut} {ern.daysOut === 1 ? "day" : "days"}
                  {ern.epsForecast != null && <> · {ern.epsForecast.toFixed(2)} a share expected{ern.numEstimates != null ? ` (n=${ern.numEstimates} estimates)` : ""}</>}
                  {ivMove.data?.impliedMovePct != null && <span title={`The at-the-money straddle, ${ivMove.data.impliedMove?.toFixed(2) ?? "not read"} a share, expiry ${ivMove.data.expiry ? fullDate(ivMove.data.expiry) : "not read"}`}> · options price a move of ±{ivMove.data.impliedMovePct.toFixed(1)}%</span>}
                </span>
              )}
              {cal.data?.macro?.map((m) => (
                <span key={m.date + m.label} className={`rounded-md border px-2 py-1 text-[12px] ${importanceColor(m.importance)}`} data-testid={`catalyst-macro-${m.label}`}>{m.label} {fullDate(m.date)}</span>
              ))}
            </div>
          )}
          {tone && (
            <details className="max-w-3xl text-xs text-muted-foreground" data-testid="text-lean-how">
              <summary className="bc-sum flex min-h-[44px] cursor-pointer items-center lg:min-h-[24px]"><span data-testid="outlook-tone" data-lean-kind={tone.kind}>{toneLine(tone, ticker)}</span></summary>
              {/* The record of this score sits here too, word for word (R-X3): one tap away, off the face. */}
              <div className="mt-1 space-y-1">{LEAN_HOW.map((l) => <p key={l}>{l}</p>)}
                <p data-testid="text-lean-record">{q.data?.leanRecord?.sentence ? toneRecordLine(q.data.leanRecord.sentence) : "Tone record: could not be read just now."}</p>
                {q.data?.leanRecord?.basis && <p>{q.data.leanRecord.basis}</p>}
              </div>
            </details>
          )}
              {/* Range by date (R-C5): daily candles, the two bands ahead with dated marks, a line out to each named level */}
              <div className="rounded-lg border border-border/40 bg-muted/10 p-2 sm:p-3" data-testid="chart-range-by-date">
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {rangeTitle(proj.data?.sigmaSource)}
                  </span>
                  {rangeEnd && <span className="font-mono text-[11px] text-foreground" data-testid="chart-range-end">{rangeEnd}</span>}
                </div>
                {proj.isLoading && (
                  <div className="flex h-32 items-center justify-center text-xs text-muted-foreground">
                    reading the range…
                  </div>
                )}
                {proj.isError && (
                  <div className="text-[11px] text-amber-300/80">
                    range not read: {(proj.error as any)?.message ?? "the request failed"}
                  </div>
                )}
                {proj.data && rangePicture && (
                  <RangeChart chart={rangePicture.wide} narrow={rangePicture.narrow} px={rangeMoney} testId="chart-projection"
                    ariaLabel={`${ticker}: daily candles, then the range by date for the next ${proj.data.sessionsForward} sessions, with lines to ${rangePicture.wide.levels.length} named levels`} />
                )}
                {proj.data && rangePicture && !rangePicture.wide.levels.length && (
                  <p className="text-[12px] text-muted-foreground" data-testid="chart-range-levels" data-state={q.isLoading ? "reading" : q.isError || !q.data?.pivots || (!q.data.pivots.levels.length && !!q.data.pivots.notRead?.length) ? "not_read" : "none"}>{q.isLoading ? "Reading levels." : q.isError || !q.data?.pivots ? "Levels not read." : !q.data.pivots.levels.length && q.data.pivots.notRead?.length ? "Levels not read: daily bars missing." : "No level near the price."}</p>
                )}
                {proj.data && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <span className="inline-block h-2 w-3 rounded-sm bg-sky-400/50" />
                      {words.inner}
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="inline-block h-2 w-3 rounded-sm bg-sky-400/20" />
                      {words.outer}
                    </span>
                    <span>{words.middle}</span>
                    <span className="rounded border border-border/50 px-1.5 py-0.5 leading-tight" data-testid="chart-range-ungraded">{words.ungraded}</span>
                  </div>
                )}
                {proj.data && (
                  <details className="mt-1 text-[11px] text-muted-foreground" data-testid="chart-range-method">
                    <summary className="flex min-h-[32px] cursor-pointer items-center">{words.method}</summary>
                    <ul className="space-y-1 pb-1">
                      {rangeMethodLines(proj.data).map((ln) => <li key={ln}>{ln}</li>)}
                      {proj.data.pastReason && <li>Daily candles not read: {proj.data.pastReason}.</li>}
                    </ul>
                  </details>
                )}
              </div>

          {q.isLoading && !q.data && <p className="text-xs text-muted-foreground">Reading news, chatter and options.</p>}
          {q.isError && <p className="rounded border border-rose-500/40 bg-rose-500/5 p-2 text-xs text-rose-300">News, chatter and options for {ticker} were not read. {(q.error as any)?.message ?? ""}</p>}

          {q.data && v && (
            <>
              {/* Positioning row */}
              <div className="rounded border border-border/40 bg-muted/10 p-2">
                <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Options now, as facts</div>
                <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
                  <KV label="hedging, by the model" value={q.data.alpha.positioning.regime === "positive" ? "calms moves" : q.data.alpha.positioning.regime === "negative" ? "adds to moves" : "not read"} />
                  <KV label="net gamma, dollars for a 1% move" title="The model's total over every expiry inside 45 days: how much stock dealers would need to trade if the price moved 1%. A model figure from open interest, not a flow measure." value={signedDollars(q.data.alpha.positioning.totalGex == null ? null : q.data.alpha.positioning.totalGex / 1e6, "M")} />
                  <KV label="open puts for each open call" value={fmtRatio(q.data.alpha.positioning.pcrOi)} />
                  <KV label="puts traded for each call" value={fmtRatio(q.data.alpha.positioning.pcrVol)} />
                  <KV label="volatility near the price"
                    title="The mean of the four option quotes nearest the price across every expiry inside 45 days. It mixes expiries, same-day ones included; it is not a 30-day figure."
                    value={q.data.alpha.positioning.atmIv != null ? `${(q.data.alpha.positioning.atmIv * 100).toFixed(1)}%` : "not read"} />
                  <KV label="puts dearer than calls, 8% out"
                    title="Implied volatility at the put about 8% under the price minus the call about 8% over it, each from the earliest expiry that lists that strike. The two can be different expiries."
                    value={q.data.alpha.positioning.ivSkew25d != null ? `${(q.data.alpha.positioning.ivSkew25d * 100).toFixed(1)} points` : "not read"} />
                </div>
                {(q.data.alpha.positioning.regime === "positive" || q.data.alpha.positioning.regime === "negative") && (
                  <p className="mt-2 text-[12px] tabular-nums text-muted-foreground" data-testid="outlook-flip-near">Hedging {q.data.alpha.positioning.regime === "positive" ? "calms moves" : "adds to moves"} here; {flipNear(q.data.alpha.positioning.spot, q.data.alpha.positioning.gammaFlip)}.</p>
                )}
                {v.positioningNote && (
                  <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground" data-testid="outlook-positioning-note">None of these is part of the direction call or of the tone. The hedging side says how large moves tend to be, not which way; puts outnumber calls on an index fund every day.</p>
                )}
              </div>

              {/* News + Social */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {/* News */}
                <div className="rounded border border-border/40 bg-muted/10 p-2">
                  <div className="mb-1.5 flex items-center justify-between">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      headlines ({q.data.alpha.news.events.length})
                    </div>
                    <div className="font-mono text-[11px] text-muted-foreground">
                      tone {tone?.kind === "no_read" ? "none scored" : `${q.data.alpha.rollup.newsBias > 0 ? "+" : ""}${q.data.alpha.rollup.newsBias}`}
                    </div>
                  </div>
                  {q.data.alpha.news.events.length === 0 && (
                    <div className="text-xs text-muted-foreground">
                      No headline in this window.
                    </div>
                  )}
                  <ul className="space-y-1.5">
                    {q.data.alpha.news.events.slice(0, 5).map((e) => (
                      <li key={e.id} className="text-xs" data-testid={`news-event-${e.id}`}>
                        <div className="flex items-start gap-1.5">
                          <span
                            className={`mt-0.5 shrink-0 rounded border px-1 py-0 font-mono text-[11px] uppercase tracking-wider ${tierBadge(e.tier)}`}
                          >
                            {e.tier === "SENTIMENT_SHIFT" ? "shift" : e.tier.replace("TIER_", "T")}
                          </span>
                          <a
                            href={e.url}
                            target="_blank"
                            rel="noreferrer"
                            className="line-clamp-2 min-h-[24px] min-w-0 flex-1 py-1 [overflow-wrap:anywhere] text-foreground hover:text-cyan-300"
                          >
                            {e.title}
                          </a>
                        </div>
                        <div className="mt-0.5 ml-1 flex items-center gap-2 text-[11px] text-muted-foreground">
                          <span>{e.source}</span>
                          <span>· {ago(e.ts * 1000)} ago</span>
                          <span>· score {e.alphaScore}</span>
                          <span
                            className={
                              e.initialBias === "BULL"
                                ? "text-emerald-300"
                                : e.initialBias === "BEAR"
                                ? "text-rose-300"
                                : ""
                            }
                          >
                            · {headlineTone(e.initialBias)}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Social */}
                <div className="rounded border border-border/40 bg-muted/10 p-2">
                  <div className="mb-1.5 flex items-center justify-between">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      chatter
                    </div>
                    <div className="flex items-center gap-2 font-mono text-[11px] text-muted-foreground">
                      <span title={q.data.alpha.social.scoreReason ?? undefined}>
                        tone {q.data.alpha.social.score == null
                          ? "not scored"
                          : `${q.data.alpha.social.score > 0 ? "+" : ""}${q.data.alpha.social.score}`}
                      </span>
                      <span>· {q.data.alpha.social.messageCount} posts</span>
                      {q.data.alpha.social.volumeZ >= 1 && (
                        <span className="text-amber-300">
                          · more posts than usual
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="mb-1.5 grid grid-cols-3 gap-1 text-[11px] text-muted-foreground">
                    <KV label="stocktwits" value={srcCount(q.data.alpha.social.bySource?.stocktwits)} />
                    <KV label="reddit" value={srcCount(q.data.alpha.social.bySource?.reddit)} />
                    <KV label="x" value={srcCount(q.data.alpha.social.bySource?.x)} />
                  </div>
                  <ul className="space-y-1">
                    {q.data.alpha.social.topPosts.slice(0, 3).map((p, i) => (
                      <li key={i} className="text-xs 3xl:max-w-[600px]" data-testid={`social-post-${i}`}>
                        <div className="flex items-start gap-1.5">
                          <span
                            className={`shrink-0 rounded border border-border/40 px-1 py-0 font-mono text-[11px] uppercase tracking-wider ${
                              p.tone === "bullish"
                                ? "text-emerald-300"
                                : p.tone === "bearish"
                                ? "text-rose-300"
                                : "text-muted-foreground"
                            }`}
                          >
                            {p.source}
                          </span>
                          <span className="line-clamp-2 min-w-0 [overflow-wrap:anywhere] text-foreground/90 3xl:max-w-[560px]">{p.text}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Pivot magnet ladder, and the triggers beside it from 1920 px (review of #380: across the whole card a
                  level's figure stood about 1,000 px from its name; the ladder keeps 640 px). */}
              {(q.data?.pivots?.notRead ?? []).map((x) => (
                <p key={x.family} className="text-[12px] text-amber-300" data-testid={`pivot-not-read-${x.family}`}>{x.family === "monthly" ? "Monthly" : "Quarterly"} levels not read: {x.reason}.</p>
              ))}
              <div className="space-y-3 3xl:grid 3xl:grid-cols-2 3xl:items-start 3xl:gap-3 3xl:space-y-0">
              {sortedPivots.length > 0 && (
                <div className="rounded border border-border/40 bg-muted/10 p-2">
                  <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    pivots and stacked levels · top {sortedPivots.length}
                  </div>
                  {/* The option levels in this list are the 45-day set, the Chart banner's own (R-X1, R-C6). */}
                  {sortedPivots.some((l) => /Wall$|Flip$|zeroGamma/.test(l.label)) && <div className="mb-1.5" data-testid="pivot-set"><LevelSetChip set="month45" takenAtMs={asOfToMs((q.data as any)?.alpha?.positioning?.chainAsOfMs ?? null)} replyAtMs={asOfToMs((q.data as any)?.alpha?.asOf ?? null)} testId="pivot-set-chip" /></div>}
                  <div className="space-y-1 3xl:max-w-[640px]">
                    {sortedPivots.map((l, i) => (
                      <div
                        key={`${l.label}-${i}`}
                        // Phone: the name and the price on one line, the levels stacked with it under them at full width
                        // (they were a 71 px column between the two, three and four lines deep). From 640 px, one line.
                        className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs"
                        data-testid={`pivot-${l.label}`}
                      >
                        <div className="order-1 flex min-w-0 items-center gap-2">
                          <span
                            className={`rounded border px-1 py-0 font-mono text-[11px] uppercase tracking-wider ${
                              // Magnet (three or more sources agree) is the strong mark; key (two) is a faint one.
                              l.tier === "magnet"
                                ? "border-cyan-500/40 bg-cyan-500/15 text-cyan-300"
                                : l.tier === "key"
                                  ? "border-cyan-500/20 bg-transparent text-cyan-300/80"
                                  : "border-border/60 bg-muted/30 text-muted-foreground"
                            }`}
                          >
                            {pivotName(l.label, l.side)}
                          </span>
                          {l.confluence > 1 && (
                            <span className="font-mono text-[11px] text-amber-300">
                              <DefineLevel label={levelCalcName(l.tier === "magnet" ? "stacked-readings" : "paired-readings")}>x{l.confluence}</DefineLevel>
                            </span>
                          )}
                        </div>
                        {l.stackedWith.length > 0 && (
                          <span className="order-3 min-w-0 basis-full text-[11px] text-muted-foreground sm:order-2 sm:flex-1 sm:basis-0" data-testid={`pivot-stacked-${l.label}`}>
                            + {l.stackedWith.map((c) => pivotName(c, q.data?.pivots?.levels.find((x) => x.label === c)?.side)).join(", ")}
                          </span>
                        )}
                        <div className="order-2 ml-auto flex items-center gap-2 font-mono tabular-nums sm:order-3">
                          <span className="text-foreground">{fmtMoney(l.price)}</span>
                          <span
                            className={
                              l.distPct >= 0 ? "text-emerald-300/80" : "text-rose-300/80"
                            }
                          >
                            {l.distPct >= 0 ? "+" : ""}
                            {l.distPct.toFixed(2)}%
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Triggers */}
              {triggers.length > 0 && (
                <div className="rounded border border-border/40 bg-muted/10 p-2">
                  <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    also noted
                  </div>
                  <ul className="space-y-0.5 text-xs text-foreground/90">
                    {triggers.map((t, i) => (
                      <li key={i} className="flex items-start gap-1.5" data-testid={`trigger-${i}`}>
                        <span className="mt-0.5 text-muted-foreground">›</span>
                        <span>{t}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              </div>

              {q.data.warnings.length > 0 && (
                <div className="text-[11px] text-amber-300/80">
                  Not read: {q.data.warnings.join(" · ")}
                </div>
              )}
            </>
          )}
        </div>
  );
}

function KV({
  label,
  value,
  hint,
  valueClass,
  title,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  valueClass?: string;
  title?: string;
}) {
  return (
    <div title={title}>
      <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={`font-mono text-sm tabular-nums ${valueClass ?? ""}`}>{value}</div>
      {hint && <div className="text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}
