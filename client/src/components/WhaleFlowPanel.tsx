import EdgeInfo from "@/components/EdgeInfo";
// WhaleFlowPanel — surgical whale prints + UOA clusters, all collapsible.
// Ticker rows roll up by default; click to expand for full contract context.
// Backend gate is the source of truth — NO adjusters in this panel.

import { etDayTimeLabel } from "@shared/etTime";
import PlainRead from "@/components/PlainRead";
import { readWhalePerformance } from "@shared/plainReads";
import { daySpreadAnswer, type DaySpread } from "@shared/whaleDays";
import { whaleWords, INDEX_FEE_NOTE, INDEX_FEE_GLOSSARY, INDEX_FEE_SHORT, gateSentence, isIndexFeeReason, RECORD_TERMS, notScoredChip } from "@shared/whaleWords";
import CardDetails from "@/components/CardDetails";
import { useState } from "react";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import DataStateChip from "@/components/DataStateChip";
import { Activity, TrendingUp, TrendingDown, Target, ChevronDown, ChevronRight, Zap, BarChart3, Archive, HelpCircle } from "lucide-react";

// ─── Types ───────────────────────────────────────────────────────────────────

// CONFLUX context: keys present in BOTH whale list AND UOA list at the same time.
// Format: `${symbol}-${type}-${strike}-${expiration}`.
// The convergence is the highest-conviction setup the system can produce.
import { createContext, useContext } from "react";
import { FlowRowMenu, IsolatedNote, type FlowRow } from "@/components/FlowRowMenu";
import { fullDate } from "@shared/fullDate";
import { whenText } from "@shared/activeFlow";
import { ContractChip, QuietTag, SideTag, useWatched, useWhaleAlertsToday } from "@/components/flow/FlowBits";
import { largestKeys } from "@shared/flowRead";
import { repeatTag, type SideWord } from "@shared/flowRead";

/** Where the flagged trade sat, from the scanner's lean (calls at the ask and puts at the bid were filed one way, calls
 *  at the bid and puts at the ask the other): said as "call at ask", "put at bid", never as a lean word. */
function sideOfLean(type: string, lean: string): SideWord {
  const u = String(lean ?? "").toUpperCase();
  if (u !== "BULLISH" && u !== "BEARISH") return "between";
  const call = String(type).toUpperCase().startsWith("C");
  return (u === "BULLISH") === call ? "ask" : "bid";
}
function LeanTag({ type, lean, testId }: { type: string; lean: string; testId?: string }) {
  const side = sideOfLean(type, lean);
  const t = String(type).toUpperCase().startsWith("C") ? "call" : "put";
  return <SideTag side={side} label={side === "between" ? `${t} between` : `${t} at ${side}`} testId={testId} />;
}
/** Whale hits on one contract on one day, for the "×N today" tag; and the three largest by premium. */
const WhaleSizeContext = createContext<{ reps: Map<string, number>; largest: Set<string>; watched: Set<string> }>({ reps: new Map(), largest: new Set(), watched: new Set() });
const hitDayKey = (h: { occ: string }) => String(h.occ ?? "").replace(/\s+/g, "");
const ConfluxContext = createContext<Set<string>>(new Set());
// The row menus' "show only this contract" (HMDI-4) for the fresh whales list.
const IsoContext = createContext<{ occ: string | null; toggle: (occ: string) => void }>({ occ: null, toggle: () => {} });
const confluxKey = (s: string, t: string, k: number, e: string) => `${s}-${t}-${k}-${e}`;

interface WhaleHit {
  symbol: string;
  occ: string;
  type: "C" | "P";
  strike: number;
  expiration: string;
  dte: number;
  volume: number;
  openInterest: number;
  volOiRatio: number;
  isNewStrike: boolean;
  premium: number;
  tag: string;
  sentiment: string;
  delta: number;
  detectedAt: string;
  reason: string;
  // extended
  bid?: number;
  ask?: number;
  mid?: number;
  spreadPct?: number;
  iv?: number;
  gamma?: number;
  theta?: number;
  vega?: number;
  spot?: number | null;
  distFromSpotPct?: number;
  breakeven?: number;
  breakevenPct?: number;
  // flow attribution (server/flowAttribution.ts): what the premium and side rest on
  premiumBasis?: "observed-prices" | "volume-x-mid";
  premiumPreScan?: number;
  burstPremium5m?: number | null;
  burstSide?: string | null;
  askShare?: number | null;
  attributedCoverage?: number | null;
  sideBasis?: string;
  sideDetail?: string;
  lastPrintAgeMs?: number | null;
}

interface PreviewByTicker {
  whales: WhaleHit[];
  rejected: { occ: string; reason: string }[];
}

interface FlowPreview {
  source: string;
  byTicker: Record<string, PreviewByTicker>;
  totalWhales: number;
  /** Round 4: scan coverage (all / some / no tickers failed); absent on older servers. */
  dataState?: string;
  dataStateReason?: string | null;
  asOfMs?: number;
  config: {
    premiumFloor: number;
    volOiRatio: number;
    minDte: number;
    maxDte: number;
    requiredTag: string;
    deltaMin?: number;
    deltaMax?: number;
  };
}

interface UoaCluster {
  key: string;
  symbol: string;
  type: "C" | "P";
  strike: number;
  expiration: string;
  dte: number;
  size: { basis: "index" | "read" | "not_read"; bucket: "MEGA" | "LARGE" | "MID" | "SMALL" | "MICRO" | null };
  flag: "flagged" | "flagged_size_not_read" | "depends_on_size" | "not_flagged";
  sizeNote: string;
  hitCount: number;
  totalPremium: number;
  totalVolume: number;
  avgVolOiRatio: number;
  avgDelta: number;
  avgIv: number;
  bid: number;
  ask: number;
  mid: number;
  spreadPct: number;
  spot: number | null;
  distFromSpotPct?: number;
  breakeven: number;
  breakevenPct?: number;
  sentiment: string;
  fired: boolean;
  firstSeenAt: number;
  lastSeenAt: number;
  firedAt?: number;
  reason: string;
}

interface UoaSnapshot {
  asOf: number;
  totalClusters: number;
  firedClusters: number;
  byTicker: Record<string, UoaCluster[]>;
}

interface FollowLive {
  mark: number;
  pctChange: number;
  peakMark: number;
  peakPctChange: number;
  troughMark: number;
  volume: number;
  volumeSinceEntry: number;
  lastUpdateAt: string;
  fadeStreak: number;
  drawdownStreak: number;
  lastVolumeBumpAt: string;
}

interface FollowEntry {
  mark: number;
  premium: number;
  delta: number;
  volume: number;
  openInterest: number;
  detectedAt: string;
  ask?: number | null;
  bid?: number | null;
}

interface ClosingPrint {
  mark: number;
  pctChange: number;      // mid to mid, FRACTION (0.12 = +12%)
  peakPctChange: number;  // mid to mid, FRACTION
  closedAt: string;
  reason: string;
  bid?: number | null;
}

// Tradable-price read from the server (whaleScoreboard.ts): bought at the
// logged ask, sold at the bid, $0.65 per contract per side. netReturn is a
// FRACTION. Terminal = final; active = what selling at the current bid nets.
/** Rows a tracked group shows when opened, before "show all". */
const TRACKED_ROWS_SHOWN = 8;

interface FollowScore {
  basis: string;
  netReturn: number | null;
  pnlPerContract: number | null;
  win: boolean | null;
  final: boolean;
  reason: string | null;
}

interface FollowPosition {
  occ: string;
  symbol: string;
  type: string;
  strike: number;
  expiration: string;
  side: "BULLISH" | "BEARISH" | "NEUTRAL";
  entry: FollowEntry;
  live: FollowLive;
  status: string;
  statusAt: string;
  closingPrint?: ClosingPrint;
  score?: FollowScore;
}

interface FollowupsResponse {
  asOf: string;
  total: number;
  byStatus: Record<string, number>;
  positions: FollowPosition[];
}

// ─── Formatters ──────────────────────────────────────────────────────────────

function fmtPrem(d: number): string {
  if (d >= 1_000_000) return `$${(d / 1_000_000).toFixed(2)}M`;
  return `$${(d / 1_000).toFixed(0)}K`;
}
function fmtPct(p: number): string {
  const sign = p >= 0 ? "+" : "";
  return `${sign}${p.toFixed(1)}%`;
}
function sentimentColor(s: string): string {
  const u = s.toUpperCase();
  if (u === "BULLISH") return "text-emerald-400";
  if (u === "BEARISH") return "text-red-400";
  return "text-muted-foreground";
}
function pctColor(p: number): string {
  return p >= 0 ? "text-emerald-400" : "text-red-400";
}
function statusBadgeClass(status: string): string {
  if (status === "OPEN") return "border-muted-foreground/40 bg-muted/30 text-muted-foreground";
  if (status === "TRIMMING") return "border-amber-500/50 bg-amber-500/10 text-amber-400";
  if (status === "CLOSING") return "border-orange-500/50 bg-orange-500/10 text-orange-400";
  return "border-muted-foreground/40 bg-muted/30 text-muted-foreground";
}
// ─── Sub-components ──────────────────────────────────────────────────────────

function SectionHeader({ icon, label, count }: { icon: React.ReactNode; label: string; count?: number }) {
  return (
    <div className="flex items-center gap-2 border-b border-border/40 pb-2 mb-3">
      <span className="text-amber-500">{icon}</span>
      <span className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">{label}</span>
      {count !== undefined && (
        <Badge variant="outline" className="ml-auto text-[11px] border-muted-foreground/40 text-muted-foreground" data-testid={`section-count-${label.toLowerCase().replace(/\s+/g, "-")}`}>
          {count}
        </Badge>
      )}
    </div>
  );
}

/** A whale for its row menu: one line for Copy for AI, in plain words. */
function whaleFlowRow(hit: WhaleHit): FlowRow {
  return {
    symbol: hit.symbol, occ: hit.occ, type: hit.type, strike: hit.strike, expiry: hit.expiration, source: "Whale flow",
    read: `${hit.symbol} ${hit.strike} ${hit.type === "C" ? "call" : "put"} expiring ${fullDate(hit.expiration)}: premium ${fmtPrem(hit.premium)}${hit.premiumBasis === "observed-prices" ? " (at observed prices)" : hit.premiumBasis === "volume-x-mid" ? " (day volume x mid)" : ""}, ${hit.volume.toLocaleString("en-US")} contracts against ${hit.openInterest.toLocaleString("en-US")} open interest${hit.isNewStrike ? " (a new strike)" : ` (${hit.volOiRatio.toFixed(1)}x)`}, flagged ${Number.isFinite(Date.parse(hit.detectedAt)) ? whenText(Date.parse(hit.detectedAt)) : "at a time not given"}`,
    details: [`Scanner's note: ${hit.reason}`],
  };
}

// Whale row — compact summary line + expandable detail
function WhaleRow({ hit }: { hit: WhaleHit }) {
  const [open, setOpen] = useState(false);
  const iso = useContext(IsoContext);
  const conflux = useContext(ConfluxContext);
  const isConflux = conflux.has(confluxKey(hit.symbol, hit.type, hit.strike, hit.expiration));
  const size = useContext(WhaleSizeContext);
  return (
    <div
      className={`rounded-md border text-xs ${isConflux ? "border-fuchsia-500/60 bg-fuchsia-500/10 ring-1 ring-fuchsia-500/30" : "border-border/30 bg-card/40"}`}
      data-testid={`whale-row-${hit.occ}`}
      data-conflux={isConflux ? "true" : "false"}
    >
      <div className="flex items-center gap-1 pr-1">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="min-w-0 flex-1 flex flex-wrap items-center gap-2 px-3 py-2 text-left hover:bg-muted/20 transition-colors"
        data-testid={`whale-toggle-${hit.occ}`} data-ws-fold="" aria-expanded={open}
      >
        {open ? <ChevronDown className="h-3 w-3 text-muted-foreground shrink-0" /> : <ChevronRight className="h-3 w-3 text-muted-foreground shrink-0" />}
        <span className="font-bold text-foreground text-sm" data-testid={`whale-ticker-${hit.occ}`}>{hit.symbol}</span>
        <span data-testid={`whale-contract-${hit.occ}`}>
          <ContractChip symbol={hit.symbol} type={hit.type} strike={hit.strike} expiry={hit.expiration} spot={hit.spot ?? null} watched={size.watched} />
        </span>
        <LeanTag type={hit.type} lean={hit.sentiment} testId={`whale-sentiment-${hit.occ}`} />
        {size.largest.has(hit.occ) && <QuietTag testId="whale-largest">largest</QuietTag>}
        {repeatTag(size.reps.get(hitDayKey(hit))) && <QuietTag testId="whale-repeat">{repeatTag(size.reps.get(hitDayKey(hit)))}</QuietTag>}
        {isConflux && (
          <Badge variant="outline" className="border-fuchsia-500/60 bg-fuchsia-500/15 text-fuchsia-300 text-[11px] font-bold" data-testid={`whale-conflux-${hit.occ}`}>
            CONFLUX
          </Badge>
        )}
        {hit.isNewStrike ? (
          <QuietTag testId={`whale-newstrike-${hit.occ}`}>new strike</QuietTag>
        ) : (
          <span className="font-mono text-muted-foreground" data-testid={`whale-voioi-${hit.occ}`}>
            vol/OI {hit.volOiRatio.toFixed(1)}x
          </span>
        )}
        <span className="ml-auto font-mono font-semibold tabular-nums text-foreground" data-testid={`whale-premium-${hit.occ}`}>
          {fmtPrem(hit.premium)}
        </span>
      </button>
      <FlowRowMenu row={whaleFlowRow(hit)} isolated={iso.occ === hit.occ} onIsolate={() => iso.toggle(hit.occ)} aiTab="Signals" />
      </div>

      {open && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1.5 border-t border-border/30 px-3 py-2 font-mono text-[11px] text-muted-foreground" data-testid={`whale-detail-${hit.occ}`}>
          <div><span className="text-muted-foreground">vol/OI</span> <span className="text-foreground">{hit.volume.toLocaleString()}/{hit.openInterest.toLocaleString()}</span></div>
          <div><span className="text-muted-foreground">bid/ask</span> <span className="text-foreground">{hit.bid?.toFixed(2) ?? "—"}/{hit.ask?.toFixed(2) ?? "—"}</span></div>
          <div><span className="text-muted-foreground">mid</span> <span className="text-foreground">${hit.mid?.toFixed(2) ?? "—"}</span></div>
          <div><span className="text-muted-foreground">spread</span> <span className="text-foreground">{hit.spreadPct?.toFixed(1) ?? "—"}%</span></div>
          <div><span className="text-muted-foreground">IV</span> <span className="text-foreground">{hit.iv !== undefined ? `${hit.iv.toFixed(1)}%` : "—"}</span></div>
          <div><span className="text-muted-foreground">spot</span> <span className="text-foreground">{hit.spot ? hit.spot.toFixed(2) : "—"}</span></div>
          <div><span className="text-muted-foreground">Δ</span> <span className="text-foreground">{hit.delta.toFixed(2)}</span></div>
          <div><span className="text-muted-foreground">γ</span> <span className="text-foreground">{hit.gamma !== undefined ? hit.gamma.toFixed(4) : "—"}</span></div>
          <div><span className="text-muted-foreground">θ</span> <span className="text-foreground">{hit.theta !== undefined ? hit.theta.toFixed(2) : "—"}</span></div>
          <div><span className="text-muted-foreground">vega</span> <span className="text-foreground">{hit.vega !== undefined ? hit.vega.toFixed(2) : "—"}</span></div>
          <div><span className="text-muted-foreground">strike vs spot</span> <span className={hit.distFromSpotPct !== undefined ? pctColor(hit.distFromSpotPct) : ""}>{hit.distFromSpotPct !== undefined ? fmtPct(hit.distFromSpotPct) : "—"}</span></div>
          <div><span className="text-muted-foreground">breakeven</span> <span className="text-foreground">{hit.breakeven?.toFixed(2) ?? "—"}{hit.breakevenPct !== undefined ? ` (${fmtPct(hit.breakevenPct)})` : ""}</span></div>
          <div><span className="text-muted-foreground">premium basis</span> <span className="text-foreground">{hit.premiumBasis === "observed-prices" ? "observed prices" : hit.premiumBasis === "volume-x-mid" ? "day volume x mid" : "—"}</span></div>
          <div><span className="text-muted-foreground">ask share</span> <span className="text-foreground">{hit.askShare != null ? `${Math.round(hit.askShare * 100)}%` : "—"}{hit.attributedCoverage != null ? ` (${Math.round(hit.attributedCoverage * 100)}% labelled)` : ""}</span></div>
          <div><span className="text-muted-foreground">5m burst</span> <span className="text-foreground">{hit.burstPremium5m != null && hit.burstPremium5m > 0 ? `${fmtPrem(hit.burstPremium5m)}${hit.burstSide ? ` ${hit.burstSide}` : ""}` : "—"}</span></div>
          <div><span className="text-muted-foreground">last print</span> <span className="text-foreground">{hit.tag}{hit.lastPrintAgeMs != null ? ` ${Math.round(hit.lastPrintAgeMs / 1000)}s ago` : ""}</span></div>
          {hit.sideDetail && <div className="col-span-2 sm:col-span-3 text-muted-foreground/90" data-testid={`whale-side-${hit.occ}`}>side: {hit.sideDetail}</div>}
          <div className="col-span-2 sm:col-span-3 italic text-muted-foreground/80" data-testid={`whale-reason-${hit.occ}`}>{hit.reason}</div>
        </div>
      )}
    </div>
  );
}

// Per-ticker collapsible dropdown — top-level shows ticker + count + total premium
function TickerGroup({ ticker, whales, defaultOpen }: { ticker: string; whales: WhaleHit[]; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const totalPrem = whales.reduce((s, w) => s + w.premium, 0);
  const calls = whales.filter((w) => w.type === "C").length;
  const puts = whales.length - calls;

  return (
    <div className="rounded-md border border-border/40 bg-card/30" data-testid={`ticker-group-${ticker}`}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="w-full flex min-h-[44px] items-center gap-3 px-3 py-2 text-left hover:bg-muted/20 transition-colors rounded-t-md"
        data-testid={`ticker-toggle-${ticker}`} data-ws-fold="" aria-expanded={open}
      >
        {open ? <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" /> : <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />}
        <span className="font-bold text-base text-foreground" data-testid={`ticker-name-${ticker}`}>{ticker}</span>
        <Badge variant="outline" className="text-[11px] border-border/60 text-muted-foreground" data-testid={`ticker-count-${ticker}`}>
          {whales.length} {whales.length === 1 ? "whale" : "whales"}
        </Badge>
        <span className="text-[11px] tabular-nums"><span className="text-[rgb(var(--bc-call))]">{calls} call{calls === 1 ? "" : "s"}</span> <span className="text-muted-foreground">·</span> <span className="text-[rgb(var(--bc-put))]">{puts} put{puts === 1 ? "" : "s"}</span></span>
        <span className="ml-auto font-mono font-semibold tabular-nums text-foreground text-sm" data-testid={`ticker-total-${ticker}`}>
          {fmtPrem(totalPrem)}
        </span>
      </button>
      {open && (
        <div className="space-y-1.5 px-2 pb-2 pt-1" data-testid={`ticker-list-${ticker}`}>
          {whales.map((hit) => <WhaleRow key={hit.occ} hit={hit} />)}
        </div>
      )}
    </div>
  );
}

// ─── Freshness / staleness classification ──────────────────────────────────
// Three tiers driven entirely by `lastVolumeBumpAt`, `fadeStreak`, and entry-vs-now
// premium delta. No backend changes required.
//   HOT   — last volume tick within 30 min, still being printed → fresh smart money
//   WARM  — bump within last 2 hours
//   STALE — no fresh prints for >2h
//   FADING — the mark has fallen for three reads in a row and is more than 25 points under its peak
// (house words: "fading", never a word for a trade the data cannot see).
type FreshnessTier = "HOT" | "WARM" | "STALE" | "FADING";
function freshnessTier(pos: FollowPosition): FreshnessTier {
  // Server sends fractions (0.30 = +30%); the thresholds below are in percent.
  const peakPct = (pos.live.peakPctChange ?? 0) * 100;
  const pct = (pos.live.pctChange ?? 0) * 100;
  const fadedFromPeak = peakPct > 30 && pct < peakPct - 25;
  if (pos.live.fadeStreak >= 3 && fadedFromPeak) return "FADING";
  const bumpMs = new Date(pos.live.lastVolumeBumpAt).getTime();
  if (!isFinite(bumpMs) || bumpMs <= 0) return "STALE";
  const ageMin = (Date.now() - bumpMs) / 60_000;
  if (ageMin <= 30) return "HOT";
  if (ageMin <= 120) return "WARM";
  return "STALE";
}
function freshnessBadgeClass(t: FreshnessTier): string {
  if (t === "HOT") return "border-foreground/40 text-foreground";
  if (t === "WARM") return "border-foreground/20 text-foreground/80";
  if (t === "FADING") return "border-muted-foreground/40 text-muted-foreground italic";
  return "border-muted-foreground/30 bg-muted/20 text-muted-foreground";
}
function freshnessLabel(t: FreshnessTier, pos: FollowPosition): string {
  if (t === "FADING") return `fading · ${pos.live.fadeStreak} reads down`;
  const bumpMs = new Date(pos.live.lastVolumeBumpAt).getTime();
  // Plain words (master list S14): "no new trades for 3 hours", and overnight "no new trades since Nov 24, 3:58 PM ET",
  // never "STALE · 11.3H".
  if (!isFinite(bumpMs) || bumpMs <= 0) return t === "STALE" ? "no new trades seen" : t.toLowerCase();
  const ageMin = (Date.now() - bumpMs) / 60_000;
  if (t !== "STALE") return ageMin < 60 ? `${t} · ${Math.max(1, Math.round(ageMin))} min ago` : `${t} · ${(ageMin / 60).toFixed(1)} hours ago`;
  return ageMin < 6 * 60 ? `no new trades for over ${Math.floor(ageMin / 60)} hours` : `no new trades since ${etDayTimeLabel(bumpMs)}`;
}

function TrackingRow({ pos }: { pos: FollowPosition }) {
  const fresh = freshnessTier(pos);
  return (
    <div className="rounded-md border border-border/30 bg-card/40 px-3 py-2 text-xs space-y-1" data-testid={`tracking-row-${pos.occ}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span data-testid={`tracking-contract-${pos.occ}`}>
          <ContractChip symbol={pos.symbol} type={pos.type === "C" ? "C" : "P"} strike={pos.strike} expiry={pos.expiration} />
        </span>
        <Badge variant="outline" className={`text-[11px] ${statusBadgeClass(pos.status)}`} data-testid={`tracking-status-${pos.occ}`}>
          {pos.status}
        </Badge>
        <LeanTag type={pos.type} lean={pos.side} testId={`tracking-side-${pos.occ}`} />
        <Badge variant="outline" className={`text-[11px] uppercase tracking-wider ${freshnessBadgeClass(fresh)}`} data-testid={`tracking-fresh-${pos.occ}`}>
          {freshnessLabel(fresh, pos)}
        </Badge>
      </div>
      <div className="flex flex-wrap items-center gap-3 font-mono">
        <span className="text-muted-foreground" data-testid={`tracking-entry-${pos.occ}`}>entry ${pos.entry.mark.toFixed(2)}</span>
        <span data-testid={`tracking-mark-${pos.occ}`}>mark ${pos.live.mark.toFixed(2)}</span>
        <span className={pctColor(pos.live.pctChange)} data-testid={`tracking-pct-${pos.occ}`} title="mark vs entry mark (mid to mid, no fees)">{fmtPct(pos.live.pctChange * 100)} mid</span>
        <span className="text-emerald-400/70" data-testid={`tracking-peak-${pos.occ}`}>peak +{(pos.live.peakPctChange * 100).toFixed(1)}% mid</span>
        {pos.score?.netReturn != null ? (
          <span className={pctColor(pos.score.netReturn)} data-testid={`tracking-net-${pos.occ}`} title="exit at the current bid, entry at the logged ask, fees $0.65 a contract each way">
            {fmtPct(pos.score.netReturn * 100)} at the bid now
          </span>
        ) : (
          <span className="text-muted-foreground" data-testid={`tracking-net-${pos.occ}`}>{isIndexFeeReason(pos.score?.reason) ? INDEX_FEE_SHORT : pos.score?.reason ?? "bid-exit n/a"}</span>
        )}
        <span className="text-muted-foreground" data-testid={`tracking-volse-${pos.occ}`} title="added up across the sessions the scanner read since the flag">volume since flagged {pos.live.volumeSinceEntry.toLocaleString()}</span>
      </div>
    </div>
  );
}

function ClosedRowGrouped({ pos }: { pos: FollowPosition }) {
  return <ClosedRow pos={pos} />;
}

// Per-ticker group of tracked positions. Collapsible. Header shows roll-up:
// position count, total combined %, hot count, fading count, calls and puts.
function TrackedTickerGroup({
  ticker,
  positions,
  defaultOpen,
}: {
  ticker: string;
  positions: FollowPosition[];
  defaultOpen: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [showAll, setShowAll] = useState(false);
  const hotCount = positions.filter((p) => freshnessTier(p) === "HOT").length;
  const fadingCount = positions.filter((p) => freshnessTier(p) === "FADING").length;
  // Sold rows sort last, so a long group can hide all of them: the button says how many are below.
  const hiddenFading = positions.slice(TRACKED_ROWS_SHOWN).filter((p) => freshnessTier(p) === "FADING").length;
  const calls = positions.filter((p) => p.type === "C").length;
  const puts = positions.length - calls;
  const avgPct = positions.length
    ? (positions.reduce((a, p) => a + (p.live.pctChange ?? 0), 0) / positions.length) * 100
    : 0;
  return (
    <div className="rounded-md border border-border/40 bg-card/30" data-testid={`tracked-group-${ticker}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-[44px] w-full flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-left rounded-t-md hover:bg-muted/20 transition-colors"
        data-testid={`tracked-toggle-${ticker}`} data-ws-fold="" aria-expanded={open}
      >
        {open ? <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" /> : <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />}
        <span className="font-bold text-base text-foreground">{ticker}</span>
        <Badge variant="outline" className="text-[11px] border-amber-500/40 bg-amber-500/10 text-amber-400">
          {positions.length} {positions.length === 1 ? "pos" : "posns"}
        </Badge>
        <span className="text-[11px] tabular-nums"><span className="text-[rgb(var(--bc-call))]">{calls}C</span> <span className="text-muted-foreground">·</span> <span className="text-[rgb(var(--bc-put))]">{puts}P</span></span>
        {hotCount > 0 && (
          <Badge variant="outline" className="text-[11px] border-foreground/30 text-foreground" data-testid={`tracked-hot-${ticker}`}>
            {hotCount} hot
          </Badge>
        )}
        {fadingCount > 0 && (
          <Badge variant="outline" className="text-[11px] border-muted-foreground/40 text-muted-foreground" data-testid={`tracked-fading-${ticker}`}>
            {fadingCount} fading
          </Badge>
        )}
        <span className={`ml-auto whitespace-nowrap font-mono text-sm tabular-nums ${pctColor(avgPct)}`}>{fmtPct(avgPct)} avg mid</span>
      </button>
      {open && (
        <div className="space-y-1.5 px-2 pb-2 pt-1">
          {/* said once for the group, not on every row */}
          {positions.some((p) => isIndexFeeReason(p.score?.reason)) && (
            <div className="rounded border border-border/40 px-2 py-1.5 text-[11px] leading-relaxed text-muted-foreground" data-testid={`tracked-fee-note-${ticker}`}>{INDEX_FEE_NOTE}</div>
          )}
          {/* A long group opens to its first rows; the rest are one tap away. Nothing is dropped, and the count is said. */}
          {(showAll ? positions : positions.slice(0, TRACKED_ROWS_SHOWN)).map((p) => <TrackingRow key={p.occ} pos={p} />)}
          {positions.length > TRACKED_ROWS_SHOWN && (
            <button type="button" onClick={() => setShowAll((v) => !v)} className="min-h-[44px] w-full rounded border border-border/40 px-2 text-xs text-muted-foreground hover:text-foreground lg:min-h-[32px]" data-testid={`tracked-show-all-${ticker}`}>
              {showAll ? `show the first ${TRACKED_ROWS_SHOWN} only` : `showing ${TRACKED_ROWS_SHOWN} of ${positions.length}${hiddenFading > 0 ? ` (${hiddenFading} fading row${hiddenFading === 1 ? " is" : "s are"} below)` : ""}: show all`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// Per-ticker group for closed positions — simpler, no freshness (closed already).
function ClosedTickerGroup({
  ticker,
  positions,
  defaultOpen,
}: {
  ticker: string;
  positions: FollowPosition[];
  defaultOpen: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  // Scored at ask in / bid out, net of fees; positions without both quotes
  // are counted separately, never as a 0% result.
  const scored = positions.filter((p) => p.score?.netReturn != null);
  const wins = scored.filter((p) => p.score!.win).length;
  const losses = scored.length - wins;
  const unscored = positions.length - scored.length;
  const avgPct = scored.length
    ? (scored.reduce((a, p) => a + (p.score!.netReturn as number), 0) / scored.length) * 100
    : 0;
  return (
    <div className="rounded-md border border-border/30 bg-card/20" data-testid={`closed-group-${ticker}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-[44px] w-full items-center gap-3 px-3 py-2 text-left rounded-t-md hover:bg-muted/20 transition-colors opacity-90"
        data-testid={`closed-toggle-${ticker}`} data-ws-fold="" aria-expanded={open}
      >
        {open ? <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" /> : <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />}
        <span className="font-bold text-sm text-foreground">{ticker}</span>
        <Badge variant="outline" className="text-[11px] border-muted-foreground/30 text-muted-foreground">
          {positions.length} closed or expired
        </Badge>
        {wins > 0 && (
          <span className="text-[11px] text-emerald-400/80">{wins} up</span>
        )}
        {losses > 0 && (
          <span className="text-[11px] text-rose-400/80">{losses} down</span>
        )}
        {unscored > 0 && (
          <span className="text-[11px] text-muted-foreground" title={RECORD_TERMS.noQuote.explain}>{notScoredChip(unscored)}</span>
        )}
        <span className={`ml-auto font-mono text-xs ${scored.length ? pctColor(avgPct) : "text-muted-foreground"}`}>
          {scored.length ? `${fmtPct(avgPct)} avg net` : "none scored"}
        </span>
      </button>
      {open && (
        <div className="space-y-1.5 px-2 pb-2 pt-1">
          {positions.map((p) => <ClosedRowGrouped key={p.occ} pos={p} />)}
        </div>
      )}
    </div>
  );
}

// Group an array of FollowPositions by symbol. Sort groups by FADING desc, HOT desc,
// then position count desc — so the most-actionable stuff floats to top.
function groupPositionsByTicker(
  positions: FollowPosition[],
  scoreForSort: "tracking" | "closed",
): Array<{ ticker: string; positions: FollowPosition[] }> {
  const map = new Map<string, FollowPosition[]>();
  for (const p of positions) {
    const arr = map.get(p.symbol) ?? [];
    arr.push(p);
    map.set(p.symbol, arr);
  }
  // Sort items within each group by freshness (HOT/WARM first, FADING last) then by entry recency desc
  const order: Record<FreshnessTier, number> = { HOT: 0, WARM: 1, STALE: 2, FADING: 3 };
  for (const arr of map.values()) {
    arr.sort((a, b) => {
      const ta = freshnessTier(a);
      const tb = freshnessTier(b);
      if (ta !== tb) return order[ta] - order[tb];
      const da = new Date(a.entry.detectedAt).getTime();
      const db = new Date(b.entry.detectedAt).getTime();
      return db - da;
    });
  }
  const groups = Array.from(map.entries()).map(([ticker, positions]) => ({ ticker, positions }));
  if (scoreForSort === "tracking") {
    groups.sort((a, b) => {
      const aHot = a.positions.filter((p) => freshnessTier(p) === "HOT").length;
      const bHot = b.positions.filter((p) => freshnessTier(p) === "HOT").length;
      if (aHot !== bHot) return bHot - aHot;
      return b.positions.length - a.positions.length;
    });
  } else {
    groups.sort((a, b) => b.positions.length - a.positions.length);
  }
  return groups;
}

function ClosedRow({ pos }: { pos: FollowPosition }) {
  const cp = pos.closingPrint;
  return (
    <div className="rounded-md border border-border/20 bg-card/20 px-3 py-2 text-xs space-y-1 opacity-80" data-testid={`closed-row-${pos.occ}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-bold text-foreground" data-testid={`closed-ticker-${pos.occ}`}>{pos.symbol}</span>
        <span data-testid={`closed-contract-${pos.occ}`}>
          <ContractChip symbol={pos.symbol} type={pos.type === "C" ? "C" : "P"} strike={pos.strike} expiry={pos.expiration} />
        </span>
        <LeanTag type={pos.type} lean={pos.side} testId={`closed-side-${pos.occ}`} />
        <Badge variant="outline" className="text-[11px] border-muted-foreground/30 text-muted-foreground" data-testid={`closed-status-${pos.occ}`}>
          {pos.status}
        </Badge>
      </div>
      {cp && (
        <div className="flex flex-wrap items-center gap-3 font-mono text-muted-foreground">
          {pos.score?.netReturn != null ? (
            <span className={pctColor(pos.score.netReturn)} data-testid={`closed-pct-${pos.occ}`} title="entry at the logged ask, exit at the bid, fees $0.65 a contract each way">
              {fmtPct(pos.score.netReturn * 100)} net
            </span>
          ) : (
            <span className="text-muted-foreground" data-testid={`closed-pct-${pos.occ}`}>{isIndexFeeReason(pos.score?.reason) ? INDEX_FEE_SHORT : pos.score?.reason ?? "not scored"}</span>
          )}
          <span className="text-muted-foreground" data-testid={`closed-peak-${pos.occ}`}>peak +{(cp.peakPctChange * 100).toFixed(1)}% mid</span>
          <span className="italic truncate flex-1 min-w-0" data-testid={`closed-reason-${pos.occ}`}>{cp.reason}</span>
        </div>
      )}
    </div>
  );
}

// UOA cluster row (similar shape, hit-count instead of single-print)
function UoaRow({ cl }: { cl: UoaCluster }) {
  const [open, setOpen] = useState(false);
  const conflux = useContext(ConfluxContext);
  const isConflux = conflux.has(confluxKey(cl.symbol, cl.type, cl.strike, cl.expiration));
  return (
    <div
      className={`rounded-md border text-xs ${isConflux ? "border-fuchsia-500/60 bg-fuchsia-500/10 ring-1 ring-fuchsia-500/30" : "border-border/30 bg-card/40"}`}
      data-testid={`uoa-row-${cl.key}`}
      data-conflux={isConflux ? "true" : "false"}
    >
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="w-full flex flex-wrap items-center gap-2 px-3 py-2 text-left hover:bg-muted/20 transition-colors"
        data-testid={`uoa-toggle-${cl.key}`} data-ws-fold="" aria-expanded={open}
      >
        {open ? <ChevronDown className="h-3 w-3 text-muted-foreground shrink-0" /> : <ChevronRight className="h-3 w-3 text-muted-foreground shrink-0" />}
        <span className="font-bold text-foreground text-sm" data-testid={`uoa-ticker-${cl.key}`}>{cl.symbol}</span>
        <span data-testid={`uoa-contract-${cl.key}`}>
          <ContractChip symbol={cl.symbol} type={cl.type} strike={cl.strike} expiry={cl.expiration} spot={cl.spot ?? null} />
        </span>
        <Badge variant="outline" className="border-muted-foreground/40 bg-muted/30 text-[11px] text-muted-foreground" title={cl.sizeNote} data-testid={`uoa-size-${cl.key}`}>
          {cl.size.basis === "index" ? "index or fund" : cl.size.bucket ? `${cl.size.bucket.toLowerCase()} cap` : "company size not read"}
        </Badge>
        <LeanTag type={cl.type} lean={cl.sentiment} testId={`uoa-sentiment-${cl.key}`} />
        <span className="font-mono text-muted-foreground/80" data-testid={`uoa-hits-${cl.key}`}>
          {cl.hitCount} hits
        </span>
        {cl.fired && (
          <Badge variant="outline" className="border-emerald-500/50 bg-emerald-500/10 text-emerald-400 text-[11px]" data-testid={`uoa-fired-${cl.key}`}>
            FIRED
          </Badge>
        )}
        {!cl.fired && cl.flag === "depends_on_size" && (
          <Badge variant="outline" className="border-amber-500/50 bg-amber-500/10 text-amber-300 text-[11px]" title={cl.sizeNote} data-testid={`uoa-depends-${cl.key}`}>
            flag depends on size
          </Badge>
        )}
        <span className="ml-auto font-mono font-semibold tabular-nums text-foreground" data-testid={`uoa-totalprem-${cl.key}`}>
          {fmtPrem(cl.totalPremium)}
        </span>
      </button>
      {open && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1.5 border-t border-border/30 px-3 py-2 font-mono text-[11px] text-muted-foreground" data-testid={`uoa-detail-${cl.key}`}>
          <div><span className="text-muted-foreground">total vol</span> <span className="text-foreground">{cl.totalVolume.toLocaleString()}</span></div>
          <div><span className="text-muted-foreground">avg vol/OI</span> <span className="text-foreground">{cl.avgVolOiRatio.toFixed(1)}x</span></div>
          <div><span className="text-muted-foreground">avg Δ</span> <span className="text-foreground">{cl.avgDelta.toFixed(2)}</span></div>
          <div><span className="text-muted-foreground">avg IV</span> <span className="text-foreground">{cl.avgIv.toFixed(1)}%</span></div>
          <div><span className="text-muted-foreground">bid/ask</span> <span className="text-foreground">{cl.bid.toFixed(2)}/{cl.ask.toFixed(2)}</span></div>
          <div><span className="text-muted-foreground">spread</span> <span className="text-foreground">{cl.spreadPct.toFixed(1)}%</span></div>
          <div><span className="text-muted-foreground">spot</span> <span className="text-foreground">{cl.spot ? cl.spot.toFixed(2) : "—"}</span></div>
          <div><span className="text-muted-foreground">strike vs spot</span> <span className={cl.distFromSpotPct !== undefined ? pctColor(cl.distFromSpotPct) : ""}>{cl.distFromSpotPct !== undefined ? fmtPct(cl.distFromSpotPct) : "—"}</span></div>
          <div><span className="text-muted-foreground">breakeven</span> <span className="text-foreground">{cl.breakeven.toFixed(2)}{cl.breakevenPct !== undefined ? ` (${fmtPct(cl.breakevenPct)})` : ""}</span></div>
          <div className="col-span-2 sm:col-span-3 italic text-muted-foreground/80" data-testid={`uoa-reason-${cl.key}`}>{cl.reason}</div>
        </div>
      )}
    </div>
  );
}

function UoaTickerGroup({ ticker, clusters }: { ticker: string; clusters: UoaCluster[] }) {
  const [open, setOpen] = useState(false);
  const total = clusters.reduce((s, c) => s + c.totalPremium, 0);
  const fired = clusters.filter(c => c.fired).length;
  const depends = clusters.filter(c => !c.fired && c.flag === "depends_on_size").length;
  return (
    <div className="rounded-md border border-border/40 bg-card/30" data-testid={`uoa-ticker-group-${ticker}`}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="w-full flex min-h-[44px] flex-wrap items-center gap-3 px-3 py-2 text-left hover:bg-muted/20 transition-colors rounded-t-md"
        data-testid={`uoa-ticker-toggle-${ticker}`} data-ws-fold="" aria-expanded={open}
      >
        {open ? <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" /> : <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />}
        <span className="font-bold text-base text-foreground" data-testid={`uoa-ticker-name-${ticker}`}>{ticker}</span>
        <Badge variant="outline" className="text-[11px] border-fuchsia-500/40 bg-fuchsia-500/10 text-fuchsia-300">
          {clusters.length} {clusters.length === 1 ? "cluster" : "clusters"}
        </Badge>
        {fired > 0 && (
          <Badge variant="outline" className="text-[11px] border-emerald-500/50 bg-emerald-500/10 text-emerald-400">
            {fired} FIRED
          </Badge>
        )}
        {depends > 0 && (
          <Badge variant="outline" className="border-amber-500/50 bg-amber-500/10 text-[11px] text-amber-300" data-testid={`uoa-ticker-depends-${ticker}`}>
            {depends} {depends === 1 ? "flag depends" : "flags depend"} on size
          </Badge>
        )}
        <span className="ml-auto font-mono font-semibold text-amber-400 text-sm">{fmtPrem(total)}</span>
      </button>
      {open && (
        <div className="space-y-1.5 px-2 pb-2 pt-1">
          {clusters.map((cl) => <UoaRow key={cl.key} cl={cl} />)}
        </div>
      )}
    </div>
  );
}

// ─── Performance Rollup Card ─────────────────────────────────────────────────

interface PerformanceRow {
  source: string;
  count: number;
  wins: number;
  losses: number;
  burns: number;
  winRate: number | null;     // null when nothing was scored
  avgPct: number | null;
  totalPnLPct: number;
  avgPeakPct: number | null;
  bestPct: number | null;
  worstPct: number | null;
  /** "ask_in_bid_out_net_fees" (whale) or "mid_to_mid" (tracked signals). */
  priceBasis?: string;
  excludedNoQuote?: number;
  /** Index-root positions not scored: no configured all-in index fee. */
  excludedNoFee?: number;
  burnsEvaluated?: number;
}
interface PerformanceSnapshot {
  asOf: number;
  windowDays: number;
  totalTerminal: number;
  bySource: PerformanceRow[];
  overall: PerformanceRow;
  overallBasis?: string;
  daySpread?: DaySpread | null;
  priceBasisNote?: string;
  midToMidNote?: string;
}

function sourceLabel(s: string): string {
  if (s === "flow-alert") return "Flow Alerts";
  if (s === "unusual-flow") return "UOA";
  if (s === "whale") return "Whale";
  if (s === "manual") return "Manual";
  if (s === "overall") return "Overall";
  return s;
}

function winRateColor(rate: number, count: number): string {
  if (count < 3) return "text-muted-foreground";
  if (rate >= 0.55) return "text-emerald-400";
  if (rate >= 0.45) return "text-amber-400";
  return "text-red-400";
}

function PerformanceCard() {
  const [windowDays, setWindowDays] = useState<7 | 30>(7);
  const perfQuery = useQuery<PerformanceSnapshot>({
    queryKey: ["/api/whales/performance", windowDays],
    queryFn: async () => {
      const r = await apiRequest("GET", `/api/whales/performance?window=${windowDays}d`);
      return r.json();
    },
    refetchInterval: 60_000,
    staleTime: 30_000,
    // Switching 7d / 30d keeps the last figures on screen until the new ones arrive, so the sections below do not jump.
    placeholderData: keepPreviousData,
  });

  const snap = perfQuery.data;
  const rows = snap?.bySource ?? [];
  const showRows = rows.filter((r) => r.count > 0 || (r.excludedNoQuote ?? 0) > 0 || (r.excludedNoFee ?? 0) > 0);
  // A tap on a header term opens its plain meaning under the header (R-S5); a second tap closes it.
  const [term, setTerm] = useState<keyof typeof RECORD_TERMS | null>(null);
  const termBtn = (k: keyof typeof RECORD_TERMS, align = "justify-end") => (
    <button type="button" onClick={() => setTerm((t) => (t === k ? null : k))} aria-expanded={term === k} aria-controls="perf-term"
      className={`inline-flex min-h-[32px] w-full items-center ${align} gap-1 uppercase tracking-wider underline decoration-dotted underline-offset-2 hover:text-foreground`} data-testid={`perf-term-${k}`}>
      {RECORD_TERMS[k].label}<HelpCircle className="h-3 w-3 opacity-60" aria-hidden="true" />
    </button>
  );

  const spreadText = snap && !perfQuery.isLoading && !perfQuery.isError ? daySpreadAnswer(snap.daySpread) : null;

  return (
    <section data-testid="section-performance">
      <div className="flex items-center justify-between border-b border-border/40 pb-2 mb-3">
        <div className="flex items-center gap-2">
          <span className="text-amber-500"><BarChart3 className="h-3.5 w-3.5" /></span>
          <span className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
            Performance
          </span>
          {snap && (
            <span className="text-[11px] text-muted-foreground font-mono">
              {snap.totalTerminal} closed · last {snap.windowDays}d
            </span>
          )}
        </div>
        <div className="flex items-center gap-1" data-testid="performance-window-toggle">
          {[7, 30].map((d) => (
            <button
              key={d}
              onClick={() => setWindowDays(d as 7 | 30)}
              className={`inline-flex min-h-[44px] items-center px-2.5 py-0.5 text-[11px] rounded border transition-colors lg:min-h-0 ${
                windowDays === d
                  ? "border-cyan-500/50 bg-cyan-500/10 text-cyan-300"
                  : "border-border/40 text-muted-foreground hover:text-foreground"
              }`}
              data-testid={`button-perf-window-${d}d`}
            >
              {d}d
            </button>
          ))}
        </div>
      </div>
      {/* the answer first: closed whale positions that made money after costs, in this window */}
      {snap && !perfQuery.isLoading && !perfQuery.isError && (
        <PlainRead read={readWhalePerformance(rows.find((r) => r.source === "whale") ?? snap.overall, snap.windowDays)} testId="performance-plain" className="mb-2" />
      )}
      {perfQuery.isLoading ? (
        <div className="space-y-1.5">
          <Skeleton className="h-7 w-full" />
          <Skeleton className="h-7 w-full" />
        </div>
      ) : perfQuery.isError ? (
        // A failed read is not an empty record.
        <div className="rounded-md border border-dashed border-amber-500/40 py-3 text-center text-xs text-amber-300" data-testid="performance-failed">
          the performance record could not be read (the request failed); this is not a record of no closed positions
        </div>
      ) : showRows.length === 0 ? (
        <div className="rounded-md border border-dashed border-border/30 py-3 text-center text-xs text-muted-foreground" data-testid="performance-empty">
          no closed positions in the last {windowDays}d — closes show up here after expiration or fade
        </div>
      ) : (
        <div className="rounded-md border border-border/40 overflow-hidden" data-testid="performance-table">
          <div className="grid grid-cols-5 sm:grid-cols-[1.4fr_0.5fr_0.9fr_0.7fr_0.8fr_0.5fr] gap-2 px-3 py-1.5 bg-muted/20 text-[11px] uppercase tracking-wider text-muted-foreground font-mono">
            <div className="col-span-5 sm:col-span-1">source</div>
            <div className="text-right">n</div>
            <div className="text-right">{termBtn("upDown")}</div>
            <div className="text-right">% up</div>
            <div className="text-right">avg net %</div>
            <div className="text-right">{termBtn("gaveBack")}</div>
          </div>
          {term && (
            <p id="perf-term" role="note" className="border-t border-border/30 bg-muted/10 px-3 py-2 text-[12px] leading-snug text-foreground/90" data-testid="perf-term-text">
              <span className="font-semibold">{RECORD_TERMS[term].label}:</span> {RECORD_TERMS[term].explain}
            </p>
          )}
          {showRows.map((r) => (
            <div
              key={r.source}
              className="grid grid-cols-5 sm:grid-cols-[1.4fr_0.5fr_0.9fr_0.7fr_0.8fr_0.5fr] gap-2 px-3 py-1.5 text-xs border-t border-border/30 items-center"
              data-testid={`row-perf-${r.source}`}
            >
              <div className="col-span-5 font-medium sm:col-span-1">
                {sourceLabel(r.source)}
                {r.priceBasis === "mid_to_mid" && <span className="ml-1 text-[11px] text-amber-400/80" title={snap?.midToMidNote}>mid to mid, no fees</span>}
                {!!r.excludedNoQuote && <button type="button" onClick={() => setTerm((t) => (t === "noQuote" ? null : "noQuote"))} className="ml-1 text-[11px] text-muted-foreground underline decoration-dotted underline-offset-2" data-testid="perf-no-quote">+{r.excludedNoQuote} {RECORD_TERMS.noQuote.label}</button>}
                {!!r.excludedNoFee && <button type="button" onClick={() => setTerm((t) => (t === "noIndexFee" ? null : "noIndexFee"))} aria-expanded={term === "noIndexFee"} aria-controls="perf-term" className="ml-1 text-[11px] text-muted-foreground underline decoration-dotted underline-offset-2" data-testid="perf-no-index-fee">+{r.excludedNoFee} {RECORD_TERMS.noIndexFee.label}</button>}
              </div>
              <div className="text-right font-mono text-muted-foreground">{r.count}</div>
              <div className="text-right font-mono">
                <span className="text-emerald-400">{r.wins}</span>
                <span className="text-muted-foreground"> / </span>
                <span className="text-red-400">{r.losses}</span>
              </div>
              <div className={`text-right font-mono font-semibold ${winRateColor(r.winRate ?? 0, r.count)}`}>
                {r.winRate != null ? `${(r.winRate * 100).toFixed(0)}%` : "—"}
              </div>
              <div className={`text-right font-mono ${r.avgPct != null ? pctColor(r.avgPct * 100) : "text-muted-foreground"}`}>
                {r.avgPct != null ? fmtPct(r.avgPct * 100) : "—"}
              </div>
              <div className="text-right font-mono">
                {r.burns > 0 ? <span className="text-amber-400">{r.burns}</span> : <span className="text-muted-foreground">0</span>}
              </div>
            </div>
          ))}
          {snap && snap.overall.count > 0 && showRows.length > 1 && snap.overallBasis == null && (
            <div
              className="grid grid-cols-5 sm:grid-cols-[1.4fr_0.5fr_0.9fr_0.7fr_0.8fr_0.5fr] gap-2 px-3 py-1.5 text-xs border-t-2 border-border/60 bg-muted/10 items-center"
              data-testid="row-perf-overall"
            >
              <div className="col-span-5 font-semibold text-foreground sm:col-span-1">Overall</div>
              <div className="text-right font-mono text-muted-foreground">{snap.overall.count}</div>
              <div className="text-right font-mono">
                <span className="text-emerald-400">{snap.overall.wins}</span>
                <span className="text-muted-foreground"> / </span>
                <span className="text-red-400">{snap.overall.losses}</span>
              </div>
              <div className={`text-right font-mono font-semibold ${winRateColor(snap.overall.winRate ?? 0, snap.overall.count)}`}>
                {snap.overall.winRate != null ? `${(snap.overall.winRate * 100).toFixed(0)}%` : "—"}
              </div>
              <div className={`text-right font-mono ${pctColor((snap.overall.avgPct ?? 0) * 100)}`}>
                {snap.overall.avgPct != null ? fmtPct(snap.overall.avgPct * 100) : "—"}
              </div>
              <div className="text-right font-mono">
                {snap.overall.burns > 0 ? <span className="text-amber-400">{snap.overall.burns}</span> : <span className="text-muted-foreground">0</span>}
              </div>
            </div>
          )}
        </div>
      )}
      {/* Straight alpha (owner review, December 20, 2026, R-X3): how the record is spread over days and what the rows are
          priced on are behind the section's Details, word for word. One chip stays when one day carries the record. */}
      {spreadText && (snap?.daySpread?.dayHoldsMostPositions || snap?.daySpread?.dayHoldsMostWins) && (
        <p className="mt-1.5"><span className="rounded border border-amber-500/40 px-1.5 py-0.5 text-[11px] text-amber-300" data-testid="performance-day-chip">one day carries most of this record</span></p>
      )}
      <CardDetails id="whale-performance" className="mt-2 3xl:max-w-[66ch]" lines={[spreadText, snap?.priceBasisNote ? `Whale rows: ${snap.priceBasisNote}.${snap.midToMidNote ? ` ${snap.midToMidNote}.` : ""}` : null]}>
        {spreadText && (snap?.daySpread?.byDay.length ?? 0) > 1 && (
          <div className="flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[11px] text-muted-foreground" data-testid="performance-day-spread">
            <span className="font-sans">made money, by day flagged:</span>
            {snap!.daySpread!.byDay.slice(0, 10).map((d) => <span key={d.day}>{fullDate(d.day)}: {d.wins} of {d.n}</span>)}
            {snap!.daySpread!.byDay.length > 10 && <span>and {snap!.daySpread!.byDay.length - 10} earlier days</span>}
          </div>
        )}
      </CardDetails>
    </section>
  );
}

// ─── Closed Archive (collapsed by default) ───────────────────────────────────────

function ClosedArchive({ positions }: { positions: FollowPosition[] }) {
  const [open, setOpen] = useState(false);
  const groups = groupPositionsByTicker(positions, "closed");
  return (
    <section data-testid="section-closed-archive">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex min-h-[44px] w-full items-center gap-2 border-b border-border/40 pb-2 mb-3 text-left hover:bg-muted/10 transition-colors rounded px-1"
        data-testid="button-toggle-archive"
      >
        <span className="text-amber-500"><Archive className="h-3.5 w-3.5" /></span>
        <span className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
          Closed Archive
        </span>
        <span className="text-[11px] text-muted-foreground font-mono">
          {positions.length}
        </span>
        <span className="ml-auto text-muted-foreground">
          {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        </span>
      </button>
      {open && (
        <div className="space-y-2" data-testid="closed-list">
          {groups.map((g) => (
            <ClosedTickerGroup
              key={g.ticker}
              ticker={g.ticker}
              positions={g.positions}
              defaultOpen={false}
            />
          ))}
        </div>
      )}
    </section>
  );
}

// ─── Main Panel ──────────────────────────────────────────────────────

export default function WhaleFlowPanel() {
  const previewQuery = useQuery<FlowPreview>({
    queryKey: ["/api/flow/preview"],
    queryFn: async () => { const r = await apiRequest("GET", "/api/flow/preview"); return r.json(); },
    refetchInterval: 30_000,
    staleTime: 15_000,
  });
  const activeQuery = useQuery<FollowupsResponse>({
    queryKey: ["/api/flow/followups", "ACTIVE"],
    queryFn: async () => { const r = await apiRequest("GET", "/api/flow/followups?status=ACTIVE"); return r.json(); },
    refetchInterval: 30_000,
    staleTime: 15_000,
  });
  const terminalQuery = useQuery<FollowupsResponse>({
    queryKey: ["/api/flow/followups", "TERMINAL"],
    queryFn: async () => { const r = await apiRequest("GET", "/api/flow/followups?status=TERMINAL&includeExpired=true"); return r.json(); },
    refetchInterval: 30_000,
    staleTime: 15_000,
  });
  const uoaQuery = useQuery<UoaSnapshot>({
    queryKey: ["/api/uoa/preview"],
    queryFn: async () => { const r = await apiRequest("GET", "/api/uoa/preview"); return r.json(); },
    refetchInterval: 30_000,
    staleTime: 15_000,
  });

  // The row menus' "show only this contract": that whale alone while it is in the list.
  const [isoOcc, setIsoOcc] = useState<string | null>(null);
  const iso = { occ: isoOcc, toggle: (o: string) => setIsoOcc((cur) => (cur === o ? null : o)) };
  // Build per-ticker whale groups, sorted by ticker total premium DESC
  let whaleGroups: Array<{ ticker: string; whales: WhaleHit[]; total: number }> = [];
  if (previewQuery.data?.byTicker) {
    for (const [ticker, data] of Object.entries(previewQuery.data.byTicker)) {
      if (!data.whales || data.whales.length === 0) continue;
      // Sort within ticker by premium DESC, then volume DESC
      const sorted = [...data.whales].sort((a, b) => (b.premium - a.premium) || (b.volume - a.volume));
      whaleGroups.push({ ticker, whales: sorted, total: sorted.reduce((s, w) => s + w.premium, 0) });
    }
    whaleGroups.sort((a, b) => b.total - a.total);
  }
  const isoHit = isoOcc ? whaleGroups.flatMap((g) => g.whales).find((w) => w.occ === isoOcc) ?? null : null;
  if (isoHit) whaleGroups = whaleGroups.map((g) => ({ ...g, whales: g.whales.filter((w) => w.occ === isoOcc) })).filter((g) => g.whales.length > 0);
  const totalWhales = whaleGroups.reduce((s, g) => s + g.whales.length, 0);

  // UOA groups
  const uoaGroups: Array<{ ticker: string; clusters: UoaCluster[]; total: number }> = [];
  if (uoaQuery.data?.byTicker) {
    for (const [ticker, list] of Object.entries(uoaQuery.data.byTicker)) {
      if (!list || list.length === 0) continue;
      uoaGroups.push({ ticker, clusters: list, total: list.reduce((s, c) => s + c.totalPremium, 0) });
    }
    uoaGroups.sort((a, b) => b.total - a.total);
  }

  const trackingPositions = activeQuery.data?.positions ?? [];
  // Closed AND expired. Expired rows used to be filtered out here (and not requested at all), so with a
  // 1-3 DTE gate, where nearly every position ends by expiring, the section could never fill.
  const closedPositions = (terminalQuery.data?.positions ?? []).filter(
    (p) => p.status === "CLOSED" || p.status === "EXPIRED",
  );
  const cfg = previewQuery.data?.config;

  // Compute CONFLUX set: contracts present in BOTH active whale fires AND active UOA clusters.
  // This is the highest-conviction signal the platform can surface.
  const confluxSet = (() => {
    const whaleKeys = new Set<string>();
    for (const g of whaleGroups) {
      for (const w of g.whales) whaleKeys.add(confluxKey(w.symbol, w.type, w.strike, w.expiration));
    }
    const intersection = new Set<string>();
    for (const g of uoaGroups) {
      for (const c of g.clusters) {
        const k = confluxKey(c.symbol, c.type, c.strike, c.expiration);
        if (whaleKeys.has(k)) intersection.add(k);
      }
    }
    return intersection;
  })();

  // Size: the three largest whales by premium, and how many whale alerts each contract fired today (whale_alerts).
  const whaleToday = useWhaleAlertsToday();
  const watchedSet = useWatched();
  const allHits = whaleGroups.flatMap((g) => g.whales);
  const sizeCtx = { reps: whaleToday.byOcc, largest: largestKeys(allHits, (h) => h.occ, (h) => h.premium, 3), watched: watchedSet };

  return (
    <WhaleSizeContext.Provider value={sizeCtx}>
    <ConfluxContext.Provider value={confluxSet}>
    <Card className="border-cyan-500/20 bg-gradient-to-br from-card to-cyan-950/5" data-testid="card-whale-flow">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center gap-3">
          <CardTitle className="flex items-center gap-2 text-sm font-semibold uppercase tracking-widest text-cyan-400" data-testid="header-whale-flow">
            <Activity className="h-4 w-4" />
            WHALE FLOW
            <EdgeInfo id="whale-flow" />
          </CardTitle>
          {/* State from the server's scan coverage (/api/flow/preview dataState:
              ok / partial / unavailable), never from HTTP success alone. A server
              that sends no state renders "unknown state"; a failed query is
              "request failed", never an empty list. */}
          <DataStateChip
            state={previewQuery.isError || uoaQuery.isError || activeQuery.isError ? "failed"
              : previewQuery.isLoading ? "loading" : (previewQuery.data?.dataState ?? "unknown")}
            reason={previewQuery.isError ? "whale preview request failed"
              : uoaQuery.isError ? "UOA request failed" : activeQuery.isError ? "follow-up request failed"
              : previewQuery.data?.dataState ? (previewQuery.data.dataStateReason ?? null)
              : "the flow endpoint sent no data state"}
            asOf={previewQuery.data?.asOfMs ?? null}
            source="flow scanner (Schwab chains)"
            testId="whale-flow-state-chip"
          />
          <span className="text-muted-foreground text-xs" data-testid="whale-flow-tracking-count">
            {trackingPositions.length} tracking
          </span>
          <span className="text-muted-foreground text-xs" data-testid="whale-flow-closed-count" title="Closed positions kept in the follow-through store (up to 90 days), not only today's">
            {closedPositions.length} closed or expired (stored)
          </span>
          {cfg && (
            <span className="text-muted-foreground text-[11px] font-mono ml-auto" data-testid="whale-flow-gate">
              gate: ${(cfg.premiumFloor / 1_000_000).toFixed(1)}M • {cfg.volOiRatio}x • {cfg.minDte}-{cfg.maxDte}DTE • {cfg.requiredTag}
            </span>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* The panel's vocabulary, once, for a reader new to options. Closed by default. */}
        <details className="rounded border border-border/40 px-3 py-2 text-xs" data-testid="whale-words">
          <summary className="flex min-h-[44px] cursor-pointer select-none items-center font-semibold text-foreground lg:min-h-[32px]">What the words on this panel mean</summary>
          {cfg && <p className="mt-2 leading-relaxed text-muted-foreground" data-testid="whale-gate-sentence">{gateSentence(cfg)}</p>}
          <p className="mt-2 leading-relaxed text-muted-foreground">{INDEX_FEE_GLOSSARY}</p>
          <dl className="mt-2 space-y-1.5 leading-relaxed">
            {whaleWords(cfg?.requiredTag).map((w) => (
              <div key={w.term}><dt className="inline font-mono text-foreground">{w.term}</dt><dd className="inline text-muted-foreground">: {w.meaning}</dd></div>
            ))}
          </dl>
        </details>
        {/* ── PERFORMANCE: the record of past alerts comes before the new ones ── */}
        <PerformanceCard />

        {/* ── FRESH WHALES ── */}
        {/* Closed by default (owner, 2026-11-30): when last counted, 1 of 5 of these finished ahead after costs,
            average -76%, all from one day. A list with that record is not put in front of the reader as a signal;
            it stays one click away, with the record said first, until a rule earns a better one. */}
        <details className="rounded border border-border/40 px-3 py-2" data-testid="fresh-whales-details">
        <summary className="cursor-pointer text-xs text-muted-foreground 3xl:max-w-[66ch]">Largest single option trades today ({totalWhales}). Not a signal: of the 5 positions from this list that had closed when last counted (Nov 24), 1 finished ahead after costs. Open to see them anyway.</summary>
        <section data-testid="section-fresh-whales" className="pt-2">
          <SectionHeader icon={<TrendingUp className="h-3.5 w-3.5" />} label="Fresh Whales" count={totalWhales} />
          {previewQuery.isLoading ? (
            <div className="space-y-2">
              {[1, 2, 3].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
            </div>
          ) : previewQuery.isError ? (
            <div className="rounded-md border border-amber-500/30 bg-amber-500/5 py-4 text-center text-xs text-amber-400" data-testid="fresh-whales-error">
              whale feed didn't load — couldn't reach the flow scanner
            </div>
          ) : whaleGroups.length === 0 && previewQuery.data?.dataState === "unavailable" ? (
            <div className="rounded-md border border-amber-500/30 bg-amber-500/5 py-4 text-center text-xs text-amber-400" data-testid="fresh-whales-unavailable">
              whale scan unavailable{previewQuery.data.dataStateReason ? `: ${previewQuery.data.dataStateReason}` : ""}; an empty list here is not "no whales"
            </div>
          ) : whaleGroups.length === 0 ? (
            <div className="rounded-md border border-dashed border-border/30 py-4 text-center text-xs text-muted-foreground" data-testid="fresh-whales-empty">
              {previewQuery.data?.dataState === "partial"
                ? `none found in the tickers that could be read; the scan is partial${previewQuery.data.dataStateReason ? ` (${previewQuery.data.dataStateReason})` : ""}`
                : "no whales pass the surgical gate right now — scan runs every 30s"}
            </div>
          ) : (
            <IsoContext.Provider value={iso}>
            <div className="space-y-2" data-testid="fresh-whales-list">
              <IsolatedNote row={isoHit ? { symbol: isoHit.symbol, type: isoHit.type, strike: isoHit.strike, expiry: isoHit.expiration } : null} onClear={() => setIsoOcc(null)} testId="whale-flow-isolated" />
              {whaleGroups.map(({ ticker, whales }, idx) => (
                <TickerGroup key={ticker} ticker={ticker} whales={whales} defaultOpen={idx === 0 || !!isoHit} />
              ))}
            </div>
            </IsoContext.Provider>
          )}
        </section>
        </details>

        {/* ── UOA CLUSTERS ── */}
        <section data-testid="section-uoa">
          <SectionHeader icon={<Zap className="h-3.5 w-3.5" />} label="UOA Clusters · any ticker" count={uoaQuery.data?.totalClusters ?? 0} />
          {uoaQuery.isLoading ? (
            <div className="space-y-2">
              {[1, 2].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
            </div>
          ) : uoaQuery.isError ? (
            <div className="rounded-md border border-amber-500/30 bg-amber-500/5 py-4 text-center text-xs text-amber-400" data-testid="uoa-error">
              UOA feed didn't load — couldn't reach the cluster scanner
            </div>
          ) : uoaGroups.length === 0 ? (
            <div className="rounded-md border border-dashed border-border/30 py-4 text-center text-xs text-muted-foreground" data-testid="uoa-empty">
              No unusual cluster is near a flag.
            </div>
          ) : (
            <div className="space-y-2" data-testid="uoa-list">
              {uoaGroups.map(({ ticker, clusters }) => (
                <UoaTickerGroup key={ticker} ticker={ticker} clusters={clusters} />
              ))}
            </div>
          )}
        </section>

        {/* ── TRACKING ── */}
        <section data-testid="section-tracking">
          <SectionHeader icon={<Target className="h-3.5 w-3.5" />} label="Tracking" count={trackingPositions.length} />
          {activeQuery.isLoading ? (
            <div className="space-y-2">
              {[1, 2].map((i) => <Skeleton key={i} className="h-14 w-full" />)}
            </div>
          ) : activeQuery.isError ? (
            <div className="rounded-md border border-amber-500/30 bg-amber-500/5 py-4 text-center text-xs text-amber-400" data-testid="tracking-error">
              tracking feed didn't load — couldn't reach the followups service
            </div>
          ) : trackingPositions.length === 0 ? (
            <div className="rounded-md border border-dashed border-border/30 py-4 text-center text-xs text-muted-foreground" data-testid="tracking-empty">
              no active positions tracked
            </div>
          ) : (
            <div className="space-y-2" data-testid="tracking-list">
              {groupPositionsByTicker(trackingPositions, "tracking").map((g, idx) => (
                <TrackedTickerGroup
                  key={g.ticker}
                  ticker={g.ticker}
                  positions={g.positions}
                  defaultOpen={idx === 0}
                />
              ))}
            </div>
          )}
        </section>

        {/* ── CLOSED ARCHIVE ── collapsed by default, hidden when empty */}
        {closedPositions.length > 0 && (
          <ClosedArchive positions={closedPositions} />
        )}
      </CardContent>
    </Card>
    </ConfluxContext.Provider>
    </WhaleSizeContext.Provider>
  );
}
