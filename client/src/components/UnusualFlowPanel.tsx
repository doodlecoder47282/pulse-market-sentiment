// UnusualFlowPanel.tsx
// Unusual options flow (Schwab option chain) for the active chart symbol.
// Mounted as a sub-view of the Chart tab (ViewMode: "flow").
//
// Features:
//   - Summary cards: flagged count, call/put $, net sentiment, top tag
//   - Expiry filter pills: ALL / 0DTE / THIS WEEK / NEXT WEEK / MONTHLY / QUARTERLY / LEAPS
//   - Sort controls: Notional / Expiry asc / Expiry desc / Strike asc / Volume / Vol/OI / %chg-mark
//   - Group by expiry toggle: collapsible sections per expiry date with subtotals
//   - Math transparency tooltips on column headers
//   - Next-day open interest change once posted (/api/flow/oi-follow), else "new strike" for zero open interest
//   - One contract chip per row (flow/FlowBits.tsx), the last trade's time in Eastern, the side as "call at ask"
//   - Phones: the summary on one line and each row a stacked card, so rows fill the screen (owner, 2026-12-13)

import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ChevronDown, ChevronRight, Flame, HelpCircle, ArrowDown, ArrowUp, ChevronsUpDown, Clock, Activity, Layers } from "lucide-react";
import TrackButton from "@/components/signals/TrackButton";
import { etTimeLabel } from "@shared/etTime";
import { fullDate } from "@shared/fullDate";
import { whenText } from "@shared/activeFlow";
import { FlowRowMenu, IsolatedNote, type FlowRow } from "@/components/FlowRowMenu";
import { ContractChip, QuietTag, SideTag, SizeBar, useWatched } from "@/components/flow/FlowBits";
import { heavySteps, largestKeys, lastTradeText, repeatTag, sideOfTag, sidesSummary, sideTypeLabel, SIDE_LABEL, type SideWord } from "@shared/flowRead";
import { etDate } from "@shared/exchangeCalendar";
import { emptyReason, gateRule, type FlowExpiry, type FlowGates } from "@shared/flowGates";

// ─── Types ───────────────────────────────────────────────────────────────────

type FlowTag = "ABOVE_ASK" | "AT_ASK" | "AT_BID" | "BELOW_BID" | "MID";
type FlowSentiment = "BULLISH" | "BEARISH" | "NEUTRAL";

interface UnusualContract {
  occ: string;
  type: "C" | "P";
  strike: number;
  expiration: string;
  dte: number;
  volume: number;
  openInterest: number;
  volOiRatio: number;
  isNewStrike?: boolean;
  bid: number;
  ask: number;
  last: number;
  mid: number;
  notional: number;
  iv: number;
  tag: FlowTag;
  sideKnown?: boolean;
  sentiment: FlowSentiment;
  /** The last trade's time (Schwab tradeTimeInLong, epoch ms). */
  tradeTimeMs?: number | null;
}

/** /api/flow/oi-follow: what last session's busy contracts did to open interest the next morning. */
interface OiFollow { busyDay: string | null; readDay: string | null; lines: Array<{ expiry: string; strike: number; side: "C" | "P"; change: number | null }> }

interface UnusualResponse {
  provider: "schwab";
  /** "unavailable" = Schwab did not answer: summary figures are null, not zero. */
  dataState?: "ok" | "stale" | "unavailable" | "delayed";
  symbol: string;
  spot: number | null;
  contracts: UnusualContract[];
  /** Optional human-readable note (e.g. why the scan is unavailable or stale). */
  note?: string;
  /** Each gate's count over the chain read: an empty list says which gate emptied it. */
  gates?: FlowGates;
  /** Every expiry the chain read held (to the scan's last day), with its contracts read and flagged. */
  expiries?: FlowExpiry[];
  summary: {
    flaggedCount: number;
    callNotional: number;
    putNotional: number;
    callPutNotionalRatio: number | null;
    aboveAskNotional: number;
    belowBidNotional: number;
    netSentimentNotional: number;
    topTag: FlowTag | null;
  };
  asOf: number;
}

// ─── Sort & Filter types ─────────────────────────────────────────────────────

type SortKey = "notional" | "expiryAsc" | "expiryDesc" | "strikeAsc" | "strikeDesc" | "volume" | "volOiRatio" | "midPct" | "lastDesc" | "ivDesc" | "sideAsc" | "typeAsc";
/** Every expiry, a span of days, or one expiry (`exp:YYYY-MM-DD`): the owner asked for every expiry listed (Dec 20, 2026, R-W4). */
type ExpiryFilter = "ALL" | "0DTE" | "WEEK" | "MONTH" | "QUARTER" | `exp:${string}`;

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "notional",   label: "Notional (default)" },
  { value: "expiryAsc",  label: "Expiry ↑ nearest first" },
  { value: "expiryDesc", label: "Expiry ↓ farthest first" },
  { value: "strikeAsc",  label: "Strike ascending" },
  { value: "volume",     label: "Volume" },
  { value: "volOiRatio", label: "Volume to open interest" },
  { value: "midPct",     label: "% chg / mark" },
];

/** The sort in a word on the closed control (the list keeps the full wording). */
const SORT_SHORT: Partial<Record<SortKey, string>> = { notional: "Notional", expiryAsc: "Nearest", expiryDesc: "Farthest", strikeAsc: "Strike", volume: "Volume", volOiRatio: "Volume / open", midPct: "% chg" };

const EXPIRY_SPANS: { value: ExpiryFilter; label: string; desc: string }[] = [
  { value: "0DTE",    label: "Today (0DTE)",       desc: "expires today" },
  { value: "WEEK",    label: "Within 7 days",      desc: "0 to 7 days to expiry" },
  { value: "MONTH",   label: "Within 31 days",     desc: "0 to 31 days to expiry" },
  { value: "QUARTER", label: "32 to 90 days",      desc: "32 to 90 days to expiry" },
];
/** The filter in words, for the count line and the empty state. */
function filterText(f: ExpiryFilter): string {
  if (f === "ALL") return "every expiry";
  if (f.startsWith("exp:")) return `the ${fullDate(f.slice(4))} expiry`;
  return EXPIRY_SPANS.find((x) => x.value === f)?.desc ?? "the filter";
}

// ─── Formatting helpers ───────────────────────────────────────────────────────

function fmtMoney(v: number): string {
  if (!Number.isFinite(v)) return "—";
  if (Math.abs(v) >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (Math.abs(v) >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
  if (Math.abs(v) >= 1e3) return `$${(v / 1e3).toFixed(0)}K`;
  return `$${v.toFixed(0)}`;
}

/** A tile's dollars: three significant figures at most ($152M, $1.23B, $48.2K), so two figures fit one tile at 1024 px. */
function fmtTile(v: number): string {
  if (!Number.isFinite(v)) return "—";
  const a = Math.abs(v), sg = v < 0 ? "-" : "";
  const f = (x: number, u: string) => `${sg}$${x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(1) : x.toFixed(2)}${u}`;
  if (a >= 1e9) return f(a / 1e9, "B");
  if (a >= 1e6) return f(a / 1e6, "M");
  if (a >= 1e3) return f(a / 1e3, "K");
  return `${sg}$${a.toFixed(0)}`;
}
const signedTile = (v: number) => (Number.isFinite(v) && v > 0 ? `+${fmtTile(v)}` : v < 0 ? `−${fmtTile(-v)}` : fmtTile(v));

function fmtNum(v: number): string {
  if (!Number.isFinite(v)) return "—";
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(1)}K`;
  return `${v.toFixed(0)}`;
}

// Format expiry for group header: "May 16, 2026"
function fmtExpiryLong(expiration: string): string {
  const [y, mo, d] = expiration.split("-").map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

// Format expiry for table: "05/16"
function fmtExpiryShort(expiration: string): string {
  return expiration.slice(5);
}

// ─── Style helpers ────────────────────────────────────────────────────────────

/** Where the last trade sat: teal at the ask, violet at the bid, grey between (flow/flow.css), never a call or put colour. */
function tagSide(tag: FlowTag, known = true): SideWord { return sideOfTag(tag, known); }
function tagStyle(tag: FlowTag): { label: string; side: SideWord } {
  const side = tagSide(tag);
  return { side, label: tag === "ABOVE_ASK" ? "above ask" : tag === "BELOW_BID" ? "below bid" : SIDE_LABEL[side] };
}

/** One-line figure, signed, in neutral ink: green and red are kept for changes. */
const signed = (v: number) => `${v >= 0 ? "+" : "-"}${fmtMoney(Math.abs(v))}`;

/** "OI +6.7K next day" for a contract that was busy last session, once its next-morning figure is posted. */
function oiNextText(f: OiFollow | undefined, c: { type: "C" | "P"; strike: number; expiration: string }): { text: string; title: string } | null {
  const l = f?.lines?.find((x) => x.side === c.type && x.strike === c.strike && x.expiry === c.expiration);
  if (!l || l.change == null || !f?.busyDay) return null;
  const n = Math.abs(l.change);
  const v = n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(n);
  return { text: `OI ${l.change >= 0 ? "+" : "-"}${v} next day`, title: `Open interest ${l.change >= 0 ? "rose" : "fell"} by ${n.toLocaleString("en-US")} from ${fullDate(f.busyDay)} to ${f.readDay ? fullDate(f.readDay) : "the next session"}` };
}

// ─── Filtering ────────────────────────────────────────────────────────────────

/**
 * Business-day approximation: each calendar day after weekday = 1 bday.
 * For a simple DTE-based filter this is accurate enough.
 */
function dteToBdays(dte: number): number {
  // Rough: 5/7 of calendar days are business days
  return Math.round(dte * (5 / 7));
}

function filterByExpiry(contracts: UnusualContract[], filter: ExpiryFilter): UnusualContract[] {
  if (filter === "ALL") return contracts;
  if (filter.startsWith("exp:")) { const e = filter.slice(4); return contracts.filter((c) => c.expiration === e); }
  return contracts.filter((c) => {
    switch (filter) {
      case "0DTE":    return c.dte === 0;
      case "WEEK":    return c.dte <= 7;
      case "MONTH":   return c.dte <= 31;
      case "QUARTER": return c.dte >= 32 && c.dte <= 90;
      default:        return true;
    }
  });
}

// ─── Sorting ──────────────────────────────────────────────────────────────────

function sortContracts(contracts: UnusualContract[], key: SortKey): UnusualContract[] {
  const arr = [...contracts];
  switch (key) {
    case "notional":    return arr.sort((a, b) => b.notional - a.notional);
    case "expiryAsc":   return arr.sort((a, b) => a.expiration.localeCompare(b.expiration) || a.strike - b.strike);
    case "expiryDesc":  return arr.sort((a, b) => b.expiration.localeCompare(a.expiration) || a.strike - b.strike);
    case "strikeAsc":   return arr.sort((a, b) => a.strike - b.strike);
    case "strikeDesc":  return arr.sort((a, b) => b.strike - a.strike);
    case "volume":      return arr.sort((a, b) => b.volume - a.volume);
    case "lastDesc":    return arr.sort((a, b) => (b.last ?? 0) - (a.last ?? 0));
    case "ivDesc":      return arr.sort((a, b) => (b.iv ?? 0) - (a.iv ?? 0));
    case "sideAsc":     return arr.sort((a, b) => a.tag.localeCompare(b.tag));
    case "typeAsc":     return arr.sort((a, b) => a.type.localeCompare(b.type) || b.notional - a.notional);
    case "volOiRatio":  return arr.sort((a, b) => {
      // isNewStrike (OI=0) sorts highest — they are definitively high ratio
      const aNew = a.isNewStrike ? 1 : 0;
      const bNew = b.isNewStrike ? 1 : 0;
      if (bNew !== aNew) return bNew - aNew;
      return b.volOiRatio - a.volOiRatio;
    });
    case "midPct":      return arr.sort((a, b) => {
      // % above/below theoretical mid as proxy for "aggressiveness"
      const pctA = a.bid > 0 ? (a.last - a.mid) / a.mid : 0;
      const pctB = b.bid > 0 ? (b.last - b.mid) / b.mid : 0;
      return Math.abs(pctB) - Math.abs(pctA);
    });
    default:            return arr;
  }
}

// ─── Build view: aggregate by strike + side ──────────────────────────────────
//
// Groups individual prints into a cumulative picture of where size is loading.
// Each row is a unique (strike, type, expiration) bucket showing:
//   - total premium $ across all prints
//   - total volume
//   - number of prints
//   - average fill price
//   - dominant tape side (most frequent tag weighted by premium)
//   - net sentiment (bullish $ − bearish $ within the bucket)
//
// Sorted by total premium descending so the heaviest accumulation floats to top.
// Eye tracking: rows don't jump around — the same 7140C row stays in roughly
// the same place, just with updated numbers.

interface BuildRow {
  key: string;          // `${strike}-${type}-${expiration}`
  strike: number;
  type: "C" | "P";
  expiration: string;
  dte: number;
  totalPremium: number;
  totalVolume: number;
  printCount: number;
  avgPrice: number;
  openInterest: number;
  volOiRatio: number;
  isNewStrike: boolean;
  dominantTag: FlowTag;
  netSentiment: number; // bullish $ − bearish $ in this bucket
}

function aggregateByStrike(contracts: UnusualContract[]): BuildRow[] {
  const map = new Map<string, {
    strike: number; type: "C" | "P"; expiration: string; dte: number;
    premiumSum: number; volumeSum: number; priceWeightSum: number; printCount: number;
    openInterest: number; volOiRatio: number; isNewStrike: boolean;
    tagPremium: Record<FlowTag, number>;
    bullPremium: number; bearPremium: number;
  }>();

  for (const c of contracts) {
    const key = `${c.strike}-${c.type}-${c.expiration}`;
    let b = map.get(key);
    if (!b) {
      b = {
        strike: c.strike, type: c.type, expiration: c.expiration, dte: c.dte,
        premiumSum: 0, volumeSum: 0, priceWeightSum: 0, printCount: 0,
        openInterest: c.openInterest, volOiRatio: c.volOiRatio, isNewStrike: !!c.isNewStrike,
        tagPremium: { ABOVE_ASK: 0, AT_ASK: 0, AT_BID: 0, BELOW_BID: 0, MID: 0 },
        bullPremium: 0, bearPremium: 0,
      };
      map.set(key, b);
    }
    b.premiumSum += c.notional;
    b.volumeSum += c.volume;
    b.priceWeightSum += (c.last > 0 ? c.last : c.mid) * c.volume;
    b.printCount += 1;
    b.tagPremium[c.tag] += c.notional;
    if (c.sentiment === "BULLISH") b.bullPremium += c.notional;
    else if (c.sentiment === "BEARISH") b.bearPremium += c.notional;
    // Prefer the latest OI snapshot (contracts are same-key so usually identical)
    b.openInterest = c.openInterest;
    b.volOiRatio = c.volOiRatio;
    b.isNewStrike = !!c.isNewStrike;
  }

  return Array.from(map.entries()).map(([key, b]) => {
    // Premium-weighted dominant tape side
    let dominantTag: FlowTag = "MID";
    let dominantPremium = 0;
    for (const [tag, prem] of Object.entries(b.tagPremium) as [FlowTag, number][]) {
      if (prem > dominantPremium) { dominantPremium = prem; dominantTag = tag; }
    }
    const avgPrice = b.volumeSum > 0 ? b.priceWeightSum / b.volumeSum : 0;
    return {
      key,
      strike: b.strike,
      type: b.type,
      expiration: b.expiration,
      dte: b.dte,
      totalPremium: b.premiumSum,
      totalVolume: b.volumeSum,
      printCount: b.printCount,
      avgPrice,
      openInterest: b.openInterest,
      volOiRatio: b.volOiRatio,
      isNewStrike: b.isNewStrike,
      dominantTag,
      netSentiment: b.bullPremium - b.bearPremium,
    };
  }).sort((a, b) => b.totalPremium - a.totalPremium);
}

function BuildTable({ rows, onRowClick, symbol, spot }: {
  rows: BuildRow[];
  onRowClick: (row: BuildRow) => void;
  symbol: string;
  spot: number | null;
}) {
  const maxPremium = rows.length > 0 ? rows[0].totalPremium : 0;
  const watched = useWatched();
  return (
    <div className="hscroll-contain rounded-md border border-border/40">
      <table className="w-full text-[13px]">
        <thead className="border-b border-border/40 bg-muted/20 sticky top-0 z-10">
          <tr className="text-left text-[12px] uppercase tracking-wider text-muted-foreground">
            <th className="px-1.5 py-1.5">Contract</th>
            <th className="px-1.5 py-1.5 text-right">
              <MathTip content="Dollars on this contract in the latest chain read: volume x mid x 100. Where size is loading.">Built $</MathTip>
            </th>
            <th className="px-1.5 py-1.5 text-right">Vol</th>
            <th className="px-1.5 py-1.5 text-right">OI</th>
            <th className="px-1.5 py-1.5 text-right">Volume / open</th>
            <th className="px-1.5 py-1.5">
              <MathTip content="Where the last trade sat against the quote at the read: at ask, at bid or between. One trade standing for the day, not a count.">Side</MathTip>
            </th>
            <th className="px-1.5 py-1.5 text-right">
              <MathTip content="Calls at the ask and puts at the bid, less calls at the bid and puts at the ask, in dollars. A tally of sides, not a forecast.">Net of sides</MathTip>
            </th>
          </tr>
        </thead>
        <tbody className="font-mono tabular-nums">
          {rows.map((row) => {
            const ts = tagStyle(row.dominantTag);
            return (
              <tr
                key={row.key}
                onClick={() => onRowClick(row)}
                className="relative border-b border-border/20 last:border-b-0 hover:bg-muted/30 cursor-pointer"
                data-testid={`build-row-${row.key}`}
              >
                <td className="px-2 py-2 font-sans"><ContractChip symbol={symbol} type={row.type} strike={row.strike} expiry={row.expiration} spot={spot} watched={watched} shortOnPhone /></td>
                <td className="px-2 py-2 text-right font-semibold">
                  {fmtMoney(row.totalPremium)}
                  <SizeBar value={row.totalPremium} max={maxPremium} type={row.type} className="ml-auto mt-1 w-16" />
                </td>
                <td className="px-2 py-2 text-right">{fmtNum(row.totalVolume)}</td>
                <td className="px-2 py-2 text-right text-muted-foreground">{fmtNum(row.openInterest)}</td>
                <td className="px-2 py-2 text-right text-muted-foreground">{row.isNewStrike ? "new strike" : `${row.volOiRatio.toFixed(1)}×`}</td>
                <td className="px-2 py-2 font-sans"><SideTag side={ts.side} label={sideTypeLabel(row.type, ts.side)} /></td>
                <td className="px-2 py-2 text-right text-foreground/90">{row.netSentiment === 0 ? "—" : signed(row.netSentiment)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ─── Group by expiry ──────────────────────────────────────────────────────────

interface ExpiryGroup {
  expiration: string;
  dte: number;
  contracts: UnusualContract[];
  totalNotional: number;
  callNotional: number;
  putNotional: number;
}

function groupByExpiry(contracts: UnusualContract[]): ExpiryGroup[] {
  const map = new Map<string, ExpiryGroup>();
  for (const c of contracts) {
    let g = map.get(c.expiration);
    if (!g) {
      g = { expiration: c.expiration, dte: c.dte, contracts: [], totalNotional: 0, callNotional: 0, putNotional: 0 };
      map.set(c.expiration, g);
    }
    g.contracts.push(c);
    g.totalNotional += c.notional;
    if (c.type === "C") g.callNotional += c.notional;
    else g.putNotional += c.notional;
  }
  // Sort groups chronologically
  return Array.from(map.values()).sort((a, b) => a.expiration.localeCompare(b.expiration));
}

// ─── Math tooltip helper ──────────────────────────────────────────────────────

function MathTip({ content, children }: { content: string; children: React.ReactNode }) {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-flex cursor-help items-center gap-0.5">
            {children}
            <HelpCircle className="h-2.5 w-2.5 text-muted-foreground" />
          </span>
        </TooltipTrigger>
        <TooltipContent side="top" className="max-w-xs text-[11px] leading-relaxed">
          {content}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

// ─── Contract row (shared) ────────────────────────────────────────────────────

const TAG_WORDS: Record<FlowTag, string> = { ABOVE_ASK: "above the ask", AT_ASK: "at the ask", AT_BID: "at the bid", BELOW_BID: "below the bid", MID: "between the bid and the ask" };
/** Row context the table computes once: the three largest by notional, the watched contracts, the next-day OI, the read. */
interface RowCtx { largest: Set<string>; maxNotional: number; watched: Set<string>; oiFollow?: OiFollow; spot: number | null; readMs: number; /** Hits today per contract (spaces removed): five-minute steps of 1,000 or more (/api/flow/contract-alerts). */ hits: Map<string, number> }
/** The row for its menu (HMDI-4): one line for Copy for AI, in the house words. */
function flowRowOf(symbol: string, c: UnusualContract, asOf: number | null): FlowRow {
  return {
    symbol, occ: c.occ, type: c.type, strike: c.strike, expiry: c.expiration, source: "Unusual option activity",
    read: `${symbol.toUpperCase()} ${c.strike} ${c.type === "C" ? "call" : "put"} expiring ${fullDate(c.expiration)}: ${c.volume.toLocaleString("en-US")} contracts traded against ${c.openInterest.toLocaleString("en-US")} open interest${c.isNewStrike ? " (a new strike)" : ` (${c.volOiRatio.toFixed(1)}x)`}, last ${c.last > 0 ? c.last.toFixed(2) : "n/a"}${c.tradeTimeMs ? ` at ${lastTradeText(c.tradeTimeMs, (asOf ?? 0) * 1000)} ET` : ""}, bid ${c.bid.toFixed(2)} by ask ${c.ask.toFixed(2)}, notional about ${fmtMoney(c.notional)}, last trade ${TAG_WORDS[c.tag] ?? "side n/a"}`,
    readAt: asOf ? `${whenText(asOf * 1000)} (Schwab option chain read)` : null,
    details: ["Notional is volume x mid x 100; the side compares the last trade with the bid and ask at the read. Flagged at volume 100 or more, volume at least twice open interest (or a new strike), 90 days or less to expiry."],
  };
}
/** The menu's "show only this contract" for a table: the option symbol, or none. */
export interface RowIsolate { occ: string | null; toggle: (occ: string) => void }

function ContractRow({ c, onClick, symbol, trackedIds, iso, asOf, ctx }: { c: UnusualContract; onClick?: (c: UnusualContract) => void; symbol: string; trackedIds: Set<string>; iso?: RowIsolate; asOf?: number | null; ctx: RowCtx }) {
  const ts = tagStyle(c.tag);
  const side = tagSide(c.tag, c.sideKnown !== false);
  // Tracking id matches server signalTracker.makeId format
  const trackId = `unusual-flow:${symbol.toUpperCase()}:${c.type}:${c.strike}:${c.expiration}`;
  const isTracked = trackedIds.has(trackId);
  const sideForTrack: "BULLISH" | "BEARISH" | "NEUTRAL" = c.sentiment;
  const oiNext = oiNextText(ctx.oiFollow, c);
  return (
    <tr
      key={c.occ}
      onClick={onClick ? () => onClick(c) : undefined}
      className={`border-b border-border/20 last:border-b-0 hover:bg-muted/30 ${onClick ? "cursor-pointer" : ""}`}
      data-testid={`flow-row-${c.occ}`}
      data-flow-row="1"
    >
      {iso && (
        <td className="px-1 py-2">
          <FlowRowMenu row={flowRowOf(symbol, c, asOf ?? null)} isolated={iso.occ === c.occ} onIsolate={() => iso.toggle(c.occ)} />
        </td>
      )}
      {/* The last trade's time from the chain (tradeTimeInLong), Eastern: one trade, not a tape. */}
      <td className="px-1.5 py-2 text-[12px] text-muted-foreground font-mono whitespace-nowrap" data-testid="flow-last-trade">
        {lastTradeText(c.tradeTimeMs, ctx.readMs)}
      </td>
      <td className="px-1.5 py-2 font-sans">
        <div className="flex items-center gap-1.5">
          <ContractChip symbol={symbol} type={c.type} strike={c.strike} expiry={c.expiration} spot={ctx.spot} watched={ctx.watched} />
          {ctx.largest.has(c.occ) && <QuietTag testId="flow-largest">largest</QuietTag>}
          {repeatTag(ctx.hits.get(c.occ.replace(/\s+/g, ""))) && <QuietTag testId="flow-repeat">{repeatTag(ctx.hits.get(c.occ.replace(/\s+/g, "")))}</QuietTag>}
        </div>
      </td>
      <td className="px-1.5 py-2 font-sans">
        <SideTag side={side} label={c.tag === "ABOVE_ASK" || c.tag === "BELOW_BID" ? `${c.type === "C" ? "call" : "put"} ${ts.label}` : sideTypeLabel(c.type, side)} />
      </td>
      <td className="px-1.5 py-2 text-right font-mono tabular-nums">{fmtNum(c.volume)}</td>
      <td className="px-1.5 py-2 text-right text-muted-foreground font-mono tabular-nums">{fmtNum(c.openInterest)}</td>
      <td className="px-1.5 py-2 text-right text-muted-foreground font-mono tabular-nums whitespace-nowrap" data-testid="flow-voloi">
        {oiNext ? <span title={oiNext.title} data-testid="flow-oi-next">{oiNext.text}</span> : c.isNewStrike ? "new strike" : `${c.volOiRatio.toFixed(1)}×`}
      </td>
      <td className="whitespace-nowrap px-1.5 py-2 text-right text-muted-foreground font-mono tabular-nums text-[12px]">
        {c.bid.toFixed(2)} × {c.ask.toFixed(2)}
      </td>
      <td className="px-1.5 py-2 text-right font-mono tabular-nums">{c.last > 0 ? c.last.toFixed(2) : "—"}</td>
      <td className="px-1.5 py-2 text-right text-muted-foreground font-mono tabular-nums">
        {c.iv > 0 ? `${c.iv.toFixed(0)}%` : "—"}
      </td>
      <td className="px-1.5 py-2 text-right font-semibold text-foreground font-mono tabular-nums">
        {fmtMoney(c.notional)}
        <SizeBar value={c.notional} max={ctx.maxNotional} type={c.type} className="ml-auto mt-1 w-16" />
      </td>
      {/* Track button — stops row click via onClick stopPropagation inside TrackButton */}
      <td className="px-1.5 py-2" onClick={(e) => e.stopPropagation()}>
        <TrackButton
          source="unusual-flow"
          symbol={symbol}
          type={c.type}
          strike={c.strike}
          expiration={c.expiration}
          side={sideForTrack}
          label={`${symbol} ${c.strike}${c.type} ${c.expiration}`}
          entry={{ mark: c.mid, premium: c.notional, iv: c.iv }}
          isTracked={isTracked}
          trackedId={trackId}
          size="xs"
        />
      </td>
    </tr>
  );
}

/** A phone row: the contract chip and the dollars on the first line, side, volume and the last trade under it. */
function ContractCard({ c, onClick, symbol, iso, asOf, ctx }: { c: UnusualContract; onClick?: (c: UnusualContract) => void; symbol: string; iso?: RowIsolate; asOf?: number | null; ctx: RowCtx }) {
  const side = tagSide(c.tag, c.sideKnown !== false);
  const oiNext = oiNextText(ctx.oiFollow, c);
  return (
    <li className="px-2.5 py-1" data-testid={`flow-card-${c.occ}`} data-flow-row="1">
      <div className="flex items-center gap-1.5">
        {iso && <FlowRowMenu row={flowRowOf(symbol, c, asOf ?? null)} isolated={iso.occ === c.occ} onIsolate={() => iso.toggle(c.occ)} />}
        <button type="button" onClick={onClick ? () => onClick(c) : undefined} className="flex min-h-[44px] min-w-0 flex-1 flex-col justify-center gap-0.5 text-left">
          <span className="flex w-full items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5">
              <ContractChip symbol={symbol} type={c.type} strike={c.strike} expiry={c.expiration} spot={ctx.spot} watched={ctx.watched} short />
              {repeatTag(ctx.hits.get(c.occ.replace(/\s+/g, ""))) && <QuietTag testId="flow-repeat">{repeatTag(ctx.hits.get(c.occ.replace(/\s+/g, "")))}</QuietTag>}
            </span>
            <span className="flex-none pl-2 font-mono text-[13px] font-semibold tabular-nums text-foreground">{fmtMoney(c.notional)}</span>
          </span>
          <span className="flex w-full items-center justify-between gap-2 text-[12px] text-muted-foreground">
            <span className="flex min-w-0 items-center gap-2 overflow-hidden">
              <SideTag side={side} label={sideTypeLabel(c.type, side)} />
              <span className="truncate whitespace-nowrap font-mono tabular-nums">{fmtNum(c.volume)} · {oiNext ? oiNext.text : c.isNewStrike ? "new" : `${c.volOiRatio.toFixed(1)}×`}</span>
            </span>
            <span className="flex-none whitespace-nowrap font-mono tabular-nums" data-testid="flow-last-trade">{lastTradeText(c.tradeTimeMs, ctx.readMs)}</span>
          </span>
          <SizeBar value={c.notional} max={ctx.maxNotional} type={c.type} className="w-full opacity-80" />
        </button>
      </div>
    </li>
  );
}

// ─── Table headers ────────────────────────────────────────────────────────────

// Map a header column to its asc/desc pair so successive clicks toggle.
function cycleSort(current: SortKey, asc: SortKey, desc: SortKey): SortKey {
  if (current === desc) return asc;
  if (current === asc) return desc;
  return desc;
}

function SortIcon({ active, asc }: { active: boolean; asc: boolean }) {
  if (!active) return <ChevronsUpDown className="h-3 w-3 shrink-0 opacity-40" />;
  return asc ? <ArrowUp className="h-3 w-3 shrink-0" /> : <ArrowDown className="h-3 w-3 shrink-0" />;
}

interface FlowTableHeadProps {
  sortKey: SortKey;
  onSort: (k: SortKey) => void;
  /** A first column for the row menus. */
  menus?: boolean;
}

function TableHead({ sortKey, onSort, menus = false }: FlowTableHeadProps) {
  const clickable = (label: React.ReactNode, asc: SortKey, desc: SortKey, align: "left" | "right" = "left", testId?: string) => {
    const active = sortKey === asc || sortKey === desc;
    const isAsc = sortKey === asc;
    const alignCls = align === "right" ? "justify-end" : "justify-start";
    return (
      <button
        type="button"
        onClick={() => onSort(cycleSort(sortKey, asc, desc))}
        className={`inline-flex w-full items-center gap-1 ${alignCls} transition-colors hover:text-foreground ${active ? "text-foreground" : ""} select-none`}
        data-testid={testId}
      >
        <span>{label}</span>
        <SortIcon active={active} asc={isAsc} />
      </button>
    );
  };
  return (
    <thead className="border-b border-border/40 bg-muted/20 sticky top-0 z-10">
      <tr className="text-left text-[12px] uppercase tracking-wider text-muted-foreground">
        {menus && <th className="px-1 py-1.5" aria-label="Row actions" />}
        <th className="px-2 py-1.5 whitespace-nowrap">
          <MathTip content="The time of the contract's last trade, Eastern, from Schwab's chain at the read. One trade, not a tape: Schwab gives no option trade-by-trade record.">Last trade</MathTip>
        </th>
        <th className="px-2 py-1.5">
          {clickable(<MathTip content="The contract: strike (blue call, amber put), expiry with its year, days to expiry. A dot: strike within 0.5% of the price. A ring: expires today. Dashed: followed in Tracked signals.">Contract</MathTip>, "strikeAsc", "strikeDesc", "left", "sort-flow-strike")}
        </th>
        <th className="px-2 py-1.5">{clickable("Side", "sideAsc", "sideAsc", "left", "sort-flow-side")}</th>
        <th className="px-2 py-1.5 text-right">{clickable("Vol", "volume", "volume", "right", "sort-flow-vol")}</th>
        <th className="px-2 py-1.5 text-right">OI</th>
        <th className="px-2 py-1.5 text-right">
          {clickable(
            <MathTip content="Volume divided by open interest; 2x or more is flagged. Once the next morning's open interest is posted for a contract busy last session, its change is shown instead. New strike: no open interest before today.">Volume / open</MathTip>,
            "volOiRatio", "volOiRatio", "right", "sort-flow-voloi",
          )}
        </th>
        <th className="px-2 py-1.5 text-right">
          <MathTip content="Bid × ask at the read.">Bid × Ask</MathTip>
        </th>
        <th className="px-2 py-1.5 text-right">{clickable("Last", "lastDesc", "lastDesc", "right", "sort-flow-last")}</th>
        <th className="px-2 py-1.5 text-right">{clickable("IV", "ivDesc", "ivDesc", "right", "sort-flow-iv")}</th>
        <th className="px-2 py-1.5 text-right">
          {clickable(
            <MathTip content="Notional = Volume × Mid Price × 100. The bar is this row against the largest; the three largest are tagged.">Notional</MathTip>,
            "notional", "notional", "right", "sort-flow-notional",
          )}
        </th>
        <th className="px-2 py-1.5">Track</th>
      </tr>
    </thead>
  );
}

// ─── Grouped view ─────────────────────────────────────────────────────────────

function GroupedTable({ groups, sortKey, onSort, onRowClick, symbol, trackedIds, iso, asOf, ctx }: { groups: ExpiryGroup[]; sortKey: SortKey; onSort: (k: SortKey) => void; onRowClick: (c: UnusualContract) => void; symbol: string; trackedIds: Set<string>; iso: RowIsolate; asOf: number | null; ctx: RowCtx }) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const toggle = useCallback((exp: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(exp)) next.delete(exp);
      else next.add(exp);
      return next;
    });
  }, []);

  return (
    <div className="hscroll-contain rounded-md border border-border/40">
      <table className="w-full text-[13px]">
        <TableHead sortKey={sortKey} onSort={onSort} menus />
        <tbody className="font-mono tabular-nums">
          {groups.map((g) => {
            const isOpen = !collapsed.has(g.expiration);
            const sorted = sortContracts(g.contracts, sortKey);
            return (
              <>
                {/* Group header row */}
                <tr
                  key={`grp-${g.expiration}`}
                  className="cursor-pointer border-b border-border/40 hover:bg-muted/50 [&>*]:bg-muted/30"
                  onClick={() => toggle(g.expiration)}
                  data-testid={`expiry-group-${g.expiration}`}
                >
                  <td colSpan={12} className="px-2 py-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        {isOpen ? (
                          <ChevronDown className="h-3 w-3 text-muted-foreground" />
                        ) : (
                          <ChevronRight className="h-3 w-3 text-muted-foreground" />
                        )}
                        <span className="font-semibold text-foreground text-[13px]">
                          {fmtExpiryLong(g.expiration)}
                        </span>
                        <span className="inline-block rounded bg-muted/60 px-1.5 py-0.5 text-[13px] text-muted-foreground">
                          {g.dte}d
                        </span>
                        <span className="text-[13px] text-muted-foreground">
                          {g.contracts.length} contract{g.contracts.length !== 1 ? "s" : ""}
                        </span>
                      </div>
                      <div className="flex items-center gap-4 text-[13px]">
                        <span className="text-muted-foreground">
                          Total <span className="font-semibold text-foreground">{fmtMoney(g.totalNotional)}</span>
                        </span>
                        <span className="text-[rgb(var(--bc-call))]">C {fmtMoney(g.callNotional)}</span>
                        <span className="text-[rgb(var(--bc-put))]">P {fmtMoney(g.putNotional)}</span>
                      </div>
                    </div>
                  </td>
                </tr>
                {/* Contract rows */}
                {isOpen && sorted.map((c) => <ContractRow key={c.occ} c={c} onClick={onRowClick} symbol={symbol} trackedIds={trackedIds} iso={iso} asOf={asOf} ctx={ctx} />)}
              </>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ─── Flat table view ──────────────────────────────────────────────────────────

/** True while the element is narrower than `px` (a board panel can be narrow on a wide screen): the rows become cards. */
function useNarrow(px: number): [React.RefObject<HTMLDivElement>, boolean] {
  const ref = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(() => typeof window !== "undefined" && window.innerWidth < px);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => { for (const e of entries) setNarrow(e.contentRect.width < px); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [px]);
  return [ref, narrow];
}

function FlatTable({ contracts, sortKey, onSort, onRowClick, symbol, trackedIds, iso, asOf, ctx }: { contracts: UnusualContract[]; sortKey: SortKey; onSort: (k: SortKey) => void; onRowClick: (c: UnusualContract) => void; symbol: string; trackedIds: Set<string>; iso: RowIsolate; asOf: number | null; ctx: RowCtx }) {
  // Under 640 px of panel (a phone, or a narrow board panel): one stacked card a row, so the rows fill the screen
  // (owner, 2026-12-13: at 390 px the rows were cut off under the tiles and filters). Only one form is drawn.
  const [ref, narrow] = useNarrow(640);
  return (
    <div ref={ref} className="min-w-0">
      {narrow ? (
        <ul className="divide-y divide-border/30 rounded-md border border-border/40" data-testid="flow-cards">
          {contracts.map((c) => <ContractCard key={c.occ} c={c} onClick={onRowClick} symbol={symbol} iso={iso} asOf={asOf} ctx={ctx} />)}
        </ul>
      ) : (
        <div className="hscroll-contain rounded-md border border-border/40" data-testid="flow-table">
          <table className="w-full text-[13px]">
            <TableHead sortKey={sortKey} onSort={onSort} menus />
            <tbody className="font-mono tabular-nums">
              {contracts.map((c) => <ContractRow key={c.occ} c={c} onClick={onRowClick} symbol={symbol} trackedIds={trackedIds} iso={iso} asOf={asOf} ctx={ctx} />)}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ─── Unusual flow detail modal ───────────────────────────────────────────────

function UnusualFlowModal({
  clicked, allContracts, asOf, symbol, spot, onClose, onRowClick,
}: {
  clicked: UnusualContract | null;
  allContracts: UnusualContract[];
  asOf: number;
  symbol: string;
  spot: number | null;
  onClose: () => void;
  onRowClick: (c: UnusualContract) => void;
}) {
  const open = clicked !== null;
  // API returns asOf in epoch seconds (some older payloads in ms) — detect and normalize
  const asOfMs = asOf < 1e12 ? asOf * 1000 : asOf;
  const tsFmt = `${new Date(asOfMs).toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" })}, ${etTimeLabel(asOfMs, { seconds: true })}`;

  // Totals across the full visible flow list
  const totalNotional = allContracts.reduce((s, c) => s + c.notional, 0);
  const callNotional = allContracts.filter((c) => c.type === "C").reduce((s, c) => s + c.notional, 0);
  const putNotional = allContracts.filter((c) => c.type === "P").reduce((s, c) => s + c.notional, 0);
  const watched = useWatched();

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-w-5xl p-0 overflow-hidden" data-testid="flow-detail-modal">
        <DialogHeader className="px-4 pt-4 pb-2 border-b border-border/40">
          <DialogTitle className="flex items-center gap-2 text-base">
            <Flame className="h-4 w-4 text-amber-400" />
            Unusual Flow · {symbol}
            {clicked && (
              <span className="ml-2 inline-flex items-center gap-1.5 rounded border border-border/60 bg-muted/40 px-2 py-0.5 text-[11px] font-mono tabular-nums">
                <ContractChip symbol={symbol} type={clicked.type} strike={clicked.strike} expiry={clicked.expiration} spot={spot} watched={watched} />
              </span>
            )}
          </DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-3 pt-1 text-[11px]">
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              <Clock className="h-3 w-3" />
              {tsFmt}
            </span>
            {spot != null && (
              <span className="text-muted-foreground">Spot <span className="font-mono tabular-nums text-foreground">{spot.toFixed(2)}</span></span>
            )}
            <span className="text-muted-foreground">Total <span className="font-mono tabular-nums text-foreground">{fmtMoney(totalNotional)}</span></span>
            <span className="text-[rgb(var(--bc-call))]">Calls {fmtMoney(callNotional)}</span>
            <span className="text-[rgb(var(--bc-put))]">Puts {fmtMoney(putNotional)}</span>
            <span className="ml-auto text-[11px] text-muted-foreground/80">{allContracts.length} contracts in view</span>
          </DialogDescription>
        </DialogHeader>
        <ScrollArea className="max-h-[70vh]">
          <div className="hscroll-contain"><table className="w-full text-[13px]">
            <thead className="sticky top-0 z-10 bg-background/95 backdrop-blur border-b border-border/40">
              <tr className="text-left text-[12px] uppercase tracking-wider text-muted-foreground">
                <th className="px-3 py-1.5">Last trade</th>
                <th className="px-2 py-1.5">Contract</th>
                <th className="px-2 py-1.5">Side</th>
                <th className="px-2 py-1.5 text-right">Vol</th>
                <th className="px-2 py-1.5 text-right">Volume / open</th>
                <th className="px-2 py-1.5 text-right">Last</th>
                <th className="px-2 py-1.5 text-right">Premium $</th>
              </tr>
            </thead>
            <tbody className="font-mono tabular-nums">
              {allContracts.map((c) => {
                const side = tagSide(c.tag, c.sideKnown !== false);
                const isClicked = clicked && c.occ === clicked.occ;
                return (
                  <tr
                    key={c.occ}
                    onClick={() => onRowClick(c)}
                    className={`cursor-pointer border-b border-border/20 hover:bg-muted/30 ${isClicked ? "[&>*]:bg-foreground/[0.06] ring-1 ring-inset ring-foreground/20" : ""}`}
                    data-testid={`flow-modal-row-${c.occ}`}
                  >
                    <td className="px-3 py-1.5 text-[13px] text-muted-foreground whitespace-nowrap">{lastTradeText(c.tradeTimeMs, asOfMs)}</td>
                    <td className="px-2 py-1.5 font-sans"><ContractChip symbol={symbol} type={c.type} strike={c.strike} expiry={c.expiration} spot={spot} watched={watched} /></td>
                    <td className="px-2 py-1.5 font-sans"><SideTag side={side} label={sideTypeLabel(c.type, side)} /></td>
                    <td className="px-2 py-1.5 text-right">{fmtNum(c.volume)}</td>
                    <td className="px-2 py-1.5 text-right text-muted-foreground">{c.isNewStrike ? "new strike" : `${c.volOiRatio.toFixed(1)}×`}</td>
                    <td className="px-2 py-1.5 text-right">{c.last > 0 ? c.last.toFixed(2) : "—"}</td>
                    <td className="px-2 py-1.5 text-right font-semibold text-foreground">{fmtMoney(c.notional)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        </ScrollArea>
        <div className="border-t border-border/40 px-4 py-2 text-[11px] text-muted-foreground">
          click a row to see that contract · premium = volume × mid × 100 · last trade: Schwab's chain at the read, Eastern
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Props & main export ──────────────────────────────────────────────

interface Props {
  symbol: string;
}

export default function UnusualFlowPanel({ symbol }: Props) {
  const sym = symbol.toUpperCase();

  // Controls
  const [sortKey, setSortKey] = useState<SortKey>("notional");
  const [expiryFilter, setExpiryFilter] = useState<ExpiryFilter>("ALL");
  const [groupByExp, setGroupByExp] = useState(false);
  const [openModalFor, setOpenModalFor] = useState<UnusualContract | null>(null);
  // View mode: 'live' = streaming per-print list (tape view), 'build' = cumulative by strike+side
  const [viewMode, setViewMode] = useState<"live" | "build">("live");
  // When user selects 0DTE for the first time, default to Build view (where-size-loads).
  // After that, respect whatever they've picked.
  const [viewModeTouched, setViewModeTouched] = useState(false);

  // Tracked signal ids (so rows can show their current track state)
  const trackedQ = useQuery<any>({
    queryKey: ["/api/signals/tracked"],
    queryFn: async () => {
      const r = await apiRequest("GET", "/api/signals/tracked");
      return r.json();
    },
    refetchInterval: 30_000,
    staleTime: 25_000,
  });
  const trackedIds = useMemo(() => {
    const s = new Set<string>();
    ((trackedQ.data?.groups ?? []) as any[]).forEach((g: any) => {
      (g.items ?? []).forEach((i: any) => {
        if (i?.id && i?.status === "OPEN") s.add(i.id);
      });
    });
    return s;
  }, [trackedQ.data]);

  const { data, isLoading, isError } = useQuery<UnusualResponse>({
    queryKey: ["/api/flow/unusual", sym],
    queryFn: async () => {
      const r = await apiRequest("GET", `/api/flow/unusual?symbol=${encodeURIComponent(sym)}`);
      return r.json();
    },
    refetchInterval: 60_000,
    staleTime: 50_000,
  });

  // The row menu's "show only this contract" (HMDI-4); a new ticker shows every contract again.
  const [isoOcc, setIsoOcc] = useState<string | null>(null);
  const [isoFor, setIsoFor] = useState(sym);
  if (isoFor !== sym) { setIsoFor(sym); setIsoOcc(null); }
  const iso: RowIsolate = useMemo(() => ({ occ: isoOcc, toggle: (o: string) => setIsoOcc((cur) => (cur === o ? null : o)) }), [isoOcc]);

  // Filtered + sorted contracts
  const processedContracts = useMemo(() => {
    if (!data?.contracts) return [];
    // Isolated to one contract that is still in the scan: that row only, whatever the expiry filter.
    if (isoOcc && data.contracts.some((c) => c.occ === isoOcc)) return data.contracts.filter((c) => c.occ === isoOcc);
    const filtered = filterByExpiry(data.contracts, expiryFilter);
    return sortContracts(filtered, sortKey);
  }, [data, expiryFilter, sortKey, isoOcc]);
  const isoRow = isoOcc ? data?.contracts?.find((c) => c.occ === isoOcc) ?? null : null;

  const expGroups = useMemo(() => groupByExpiry(processedContracts), [processedContracts]);
  // Every expiry the chain read held (the server's list), or the flagged contracts' expiries from an older server.
  const expiryList: FlowExpiry[] = useMemo(() => {
    if (data?.expiries?.length) return data.expiries;
    const m = new Map<string, FlowExpiry>();
    for (const c of data?.contracts ?? []) { const e = m.get(c.expiration) ?? { expiration: c.expiration, dte: c.dte, contracts: 0, flagged: 0 }; e.flagged++; m.set(c.expiration, e); }
    return Array.from(m.values()).sort((a, b) => a.expiration.localeCompare(b.expiration));
  }, [data]);

  // Next-morning open interest of last session's busy contracts (shown in place of the volume ratio once posted).
  const oiFollowQ = useQuery<OiFollow>({
    queryKey: ["/api/flow/oi-follow", sym],
    queryFn: async () => (await apiRequest("GET", `/api/flow/oi-follow?symbol=${encodeURIComponent(sym)}`)).json(),
    staleTime: 10 * 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const watched = useWatched();
  // Repeat hits: the contract's five-minute steps today that added 1,000 or more (the stored contract record).
  const buildQ = useQuery<{ alerts?: Array<{ occ: string; steps: Array<{ volume: number }> }>; todayMostActive?: Array<{ occ: string; steps: Array<{ volume: number }> }> }>({
    queryKey: ["/api/flow/contract-alerts", sym],
    queryFn: async () => (await apiRequest("GET", `/api/flow/contract-alerts?symbol=${encodeURIComponent(sym)}`)).json(),
    staleTime: 60_000,
    refetchInterval: 2 * 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const hits = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of [...(buildQ.data?.alerts ?? []), ...(buildQ.data?.todayMostActive ?? [])]) m.set(String(a.occ).replace(/\s+/g, ""), heavySteps(a.steps));
    return m;
  }, [buildQ.data]);
  // Size emphasis: the three largest by notional among the rows shown, and the bar's scale.
  const ctx: RowCtx = useMemo(() => ({
    largest: largestKeys(processedContracts, (c) => c.occ, (c) => c.notional, 3),
    maxNotional: Math.max(0, ...processedContracts.map((c) => c.notional)),
    watched, oiFollow: oiFollowQ.data, spot: data?.spot ?? null, readMs: (data?.asOf ?? 0) * 1000, hits,
  }), [processedContracts, watched, oiFollowQ.data, data?.spot, data?.asOf, hits]);

  // Build-view rows: aggregate by strike+type+expiration across the filtered set
  const buildRows = useMemo(() => aggregateByStrike(processedContracts), [processedContracts]);

  // Auto-default to Build view the first time the user selects 0DTE.
  // Doesn't override manual toggles afterwards.
  const handleExpiryFilter = useCallback((f: ExpiryFilter) => {
    setExpiryFilter(f);
    if (!viewModeTouched && f === "0DTE") {
      setViewMode("build");
    }
  }, [viewModeTouched]);

  const handleViewModeChange = useCallback((m: "live" | "build") => {
    setViewMode(m);
    setViewModeTouched(true);
  }, []);

  // Clicking a Build row opens the modal filtered to that strike-side-expiration
  const handleBuildRowClick = useCallback((row: BuildRow) => {
    // Find the first matching contract to seed the modal with a representative print
    const match = processedContracts.find((c) =>
      c.strike === row.strike && c.type === row.type && c.expiration === row.expiration,
    );
    if (match) setOpenModalFor(match);
  }, [processedContracts]);

  if (isLoading && !data) {
    return (
      <Card data-testid="unusual-flow-panel-loading">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Flame className="h-4 w-4 text-amber-400" aria-hidden="true" /> Options flow · {sym}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Skeleton className="h-64 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (isError || !data) {
    return (
      <Card data-testid="unusual-flow-panel-error">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Flame className="h-4 w-4 text-amber-400" aria-hidden="true" /> Options flow · {sym}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-4 text-sm text-muted-foreground">
          Chain temporarily unavailable for {sym}. Retrying in the background — the panel will refresh automatically.
        </CardContent>
      </Card>
    );
  }

  if (data.dataState === "unavailable" || data.dataState === "delayed") {
    return (
      <Card data-testid="unusual-flow-panel">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Flame className="h-4 w-4 text-amber-400" aria-hidden="true" /> Options flow · {sym}
            <Badge variant="outline" className="ml-1 border-rose-500/40 text-[11px] text-rose-300">SCHWAB · {data.dataState === "delayed" ? "delayed (not used)" : "unavailable"}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border border-rose-500/30 bg-rose-500/5 px-3 py-2 text-[11px] text-rose-300" data-testid="unusual-flow-unavailable">
            {data.note ?? "Schwab did not return an option chain. No flow figures are shown (not zero: not observed)."}
          </div>
        </CardContent>
      </Card>
    );
  }

  const s = data.summary;
  // The side tiles come from the rows shown, never a separate total (they must agree with the rows).
  const sides = sidesSummary(data.contracts);
  // Puts over calls in dollars, from the two totals shown beside it (the server's callPutNotionalRatio is calls over puts).
  const callPutRatio = s.callNotional > 0 ? s.putNotional / s.callNotional : null;
  const readMs = data.asOf * 1000;
  const sub = `${data.spot != null ? `${sym} ${data.spot.toFixed(2)} · ` : ""}read ${fullDate(etDate(readMs))}, ${etTimeLabel(readMs)}`;

  return (
    <Card data-testid="unusual-flow-panel">
      <CardHeader className="space-y-1 pb-2">
        {/* In a Workspace panel the panel's own header already names the card and the ticker: the title is not repeated. */}
        <CardTitle className="bc-panel-dup flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <Flame className="h-4 w-4 text-amber-400" aria-hidden="true" /> Options flow · {sym}
          <Badge variant="outline" className="border-border/60 text-[11px] font-normal text-muted-foreground">Schwab chain</Badge>
        </CardTitle>
        {/* The card's sub-line carries the year: the phone rows' chips show the month and day. */}
        <p className="text-[12px] text-muted-foreground tabular-nums" data-testid="unusual-flow-sub">{sub}</p>
      </CardHeader>
      <CardContent className="space-y-3">
        {data.note && (
          <div className="rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-300" data-testid="unusual-flow-note">
            {data.note}
          </div>
        )}
        {data.contracts.length === 0 && (
          <div className="rounded-md border border-dashed border-border/40 bg-card/20 px-3 py-4 text-[13px] leading-snug text-muted-foreground" data-testid="unusual-flow-empty">
            {emptyReason(sym, data.gates) ?? `None flagged on ${sym}: the chain loaded and no contract cleared the gate.`}
            <span className="mt-1 block text-[12px]">{gateRule(data.gates ?? { minVolume: 100, minVolOi: 2, maxDte: 90 })} Size past 90 days: Big orders reads every expiry.</span>
          </div>
        )}
        {/* Summary: one line on a phone, four quiet tiles from 768 px. */}
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-[12px] tabular-nums md:hidden" data-testid="unusual-flow-summary-line">
          <span><span className="font-semibold text-foreground">{s.flaggedCount}</span> <span className="text-muted-foreground">flagged</span></span>
          <span className="text-[rgb(var(--bc-call))]">calls {fmtMoney(s.callNotional)}</span>
          <span className="text-[rgb(var(--bc-put))]">puts {fmtMoney(s.putNotional)}</span>
          <span className="text-muted-foreground">P/C {callPutRatio != null ? callPutRatio.toFixed(2) : "—"}</span>
        </p>
        <div className="hidden grid-cols-4 gap-2 md:grid" data-testid="unusual-flow-tiles">
          <div className="min-w-0 overflow-hidden rounded-lg border border-border/40 bg-card/40 px-3 py-2">
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Flagged</div>
            <div className="mt-0.5 font-mono text-[15px] font-semibold tabular-nums">{s.flaggedCount}</div>
            <div className="text-[11px] leading-snug text-muted-foreground">volume 100 or more, twice open interest</div>
          </div>
          <div className="min-w-0 overflow-hidden rounded-lg border border-border/40 bg-card/40 px-3 py-2">
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Calls / puts $</div>
            <div className="mt-0.5 flex min-w-0 flex-wrap items-baseline gap-x-1.5 font-mono text-[15px] font-semibold tabular-nums">
              <span className="text-[rgb(var(--bc-call))]">{fmtTile(s.callNotional)}</span>
              <span className="text-muted-foreground">/</span>
              <span className="text-[rgb(var(--bc-put))]">{fmtTile(s.putNotional)}</span>
            </div>
            <div className="text-[11px] leading-snug text-muted-foreground">P/C $ ratio {callPutRatio != null ? callPutRatio.toFixed(2) : "—"}</div>
          </div>
          <div className="min-w-0 overflow-hidden rounded-lg border border-border/40 bg-card/40 px-3 py-2">
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Net of sides $</div>
            <div className="mt-0.5 font-mono text-[15px] font-semibold tabular-nums text-foreground">{signedTile(sides.net)}</div>
            <div className="text-[11px] leading-snug text-muted-foreground">calls at ask and puts at bid, less the reverse</div>
          </div>
          <div className="min-w-0 overflow-hidden rounded-lg border border-border/40 bg-card/40 px-3 py-2">
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground">At ask / at bid $</div>
            <div className="mt-0.5 flex min-w-0 flex-wrap items-baseline gap-x-1.5 font-mono text-[15px] font-semibold tabular-nums">
              <span className="bc-ask-ink">{fmtTile(sides.atAsk)}</span>
              <span className="text-muted-foreground">/</span>
              <span className="bc-bid-ink">{fmtTile(sides.atBid)}</span>
            </div>
            <div className="text-[11px] leading-snug text-muted-foreground">most rows: {s.topTag ? tagStyle(s.topTag).label : "—"}</div>
          </div>
        </div>

        {/* ── Controls row: one line on a phone ─────────────────────────────── */}
        <div className="flex flex-nowrap items-center gap-2 sm:flex-wrap sm:gap-3">
          {/* Every expiry the chain read held (owner, Dec 20, 2026: "list every expiry"), with spans of days above them. */}
          <label className="flex min-w-0 flex-1 items-center gap-1.5 sm:flex-none">
            <span className="hidden text-[11px] text-muted-foreground sm:inline">Expiry</span>
            <select
              value={expiryFilter}
              onChange={(e) => handleExpiryFilter(e.target.value as ExpiryFilter)}
              className="h-[44px] min-w-0 flex-1 rounded-md border border-border/50 bg-background/60 px-2 text-[13px] tabular-nums text-foreground sm:w-64 sm:flex-none lg:h-8 lg:text-[12px]"
              aria-label="Expiry"
              data-testid="flow-expiry-select"
            >
              <option value="ALL">Every expiry ({expiryList.length})</option>
              <optgroup label="Spans">
                {EXPIRY_SPANS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
              </optgroup>
              <optgroup label="One expiry">
                {expiryList.map((e) => (
                  <option key={e.expiration} value={`exp:${e.expiration}`}>{fullDate(e.expiration)} · {e.dte}d · {e.flagged ? `${e.flagged} flagged` : "none flagged"}</option>
                ))}
              </optgroup>
            </select>
          </label>

          {/* View-mode toggle: Live (streaming prints) vs Build (cumulative by strike) */}
          <div
            className="flex items-center rounded-md border border-border/40 bg-muted/10 p-0.5"
            role="tablist"
            aria-label="Flow view mode"
            data-testid="view-mode-toggle"
          >
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    role="tab"
                    aria-selected={viewMode === "live"}
                    onClick={() => handleViewModeChange("live")}
                    className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                      viewMode === "live"
                        ? "bg-primary/20 text-primary"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                    data-testid="view-mode-live"
                    aria-label="Live"
                  >
                    <Activity className="h-3 w-3" aria-hidden="true" />
                    <span className="hidden sm:inline">Live</span>
                  </button>
                </TooltipTrigger>
                <TooltipContent side="top" className="text-[11px]">
                  One row per contract from the latest chain read.
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    role="tab"
                    aria-selected={viewMode === "build"}
                    onClick={() => handleViewModeChange("build")}
                    className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                      viewMode === "build"
                        ? "bg-primary/20 text-primary"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                    data-testid="view-mode-build"
                    aria-label="Build"
                  >
                    <Layers className="h-3 w-3" aria-hidden="true" />
                    <span className="hidden sm:inline">Build</span>
                  </button>
                </TooltipTrigger>
                <TooltipContent side="top" className="text-[11px]">
                  Grouped by contract, largest dollars first: where size is loading.
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>

          {/* Sort dropdown — collapses cleanly on mobile */}
          <div className="flex shrink-0 items-center gap-2 sm:ml-auto">
            <span className="text-[11px] text-muted-foreground hidden sm:inline">Sort</span>
            <Select
              value={sortKey}
              onValueChange={(v) => setSortKey(v as SortKey)}
            >
              <SelectTrigger
                className="h-[44px] w-[6.75rem] text-[12px] sm:w-44 lg:h-7 lg:text-[11px]"
                data-testid="sort-select"
                aria-label="Sort"
              >
                <SelectValue>{SORT_SHORT[sortKey] ?? "Sort"}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {SORT_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value} className="text-[11px]">
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Group by expiry toggle — only meaningful in Live view; from 640 px (a phone shows stacked cards). */}
            {viewMode === "live" && (
              <div className="hidden items-center gap-1.5 rounded-md border border-border/40 bg-muted/10 px-2.5 py-1 sm:flex">
                <Checkbox
                  id="group-by-exp"
                  checked={groupByExp}
                  onCheckedChange={(v) => setGroupByExp(!!v)}
                  className="h-3.5 w-3.5"
                  data-testid="checkbox-group-by-expiry"
                />
                <Label htmlFor="group-by-exp" className="cursor-pointer text-[11px] text-muted-foreground">
                  Group by expiry
                </Label>
              </div>
            )}
          </div>
        </div>

        {/* Filtered count note */}
        {expiryFilter !== "ALL" && (
          <div className="text-[12px] text-muted-foreground tabular-nums" data-testid="flow-filter-count">
            {processedContracts.length} of {data.contracts.length} flagged contracts · {filterText(expiryFilter)}
          </div>
        )}

        <IsolatedNote row={isoRow ? { symbol: sym, type: isoRow.type, strike: isoRow.strike, expiry: isoRow.expiration } : null} onClear={() => setIsoOcc(null)} testId="unusual-flow-isolated" />
        {/* Contracts table */}
        {processedContracts.length === 0 ? (
          data.contracts.length > 0 ? (
          <div className="rounded-md border border-border/40 bg-muted/10 p-3 text-[13px] text-muted-foreground" data-testid="flow-filter-empty">
            None flagged in {filterText(expiryFilter)} on {sym}; the expiry filter hides the other {data.contracts.length}. Choose Every expiry to see them.
          </div>
          ) : null
        ) : viewMode === "build" ? (
          <>
            <div className="text-[11px] text-muted-foreground">
              Build view: {buildRows.length} unique strike-side bucket{buildRows.length !== 1 ? "s" : ""} · sorted by total premium
            </div>
            <BuildTable rows={buildRows} onRowClick={handleBuildRowClick} symbol={sym} spot={data.spot} />
          </>
        ) : groupByExp ? (
          <GroupedTable groups={expGroups} sortKey={sortKey} onSort={setSortKey} onRowClick={setOpenModalFor} symbol={symbol} trackedIds={trackedIds} iso={iso} asOf={data.asOf ?? null} ctx={ctx} />
        ) : (
          <FlatTable contracts={processedContracts} sortKey={sortKey} onSort={setSortKey} onRowClick={setOpenModalFor} symbol={symbol} trackedIds={trackedIds} iso={iso} asOf={data.asOf ?? null} ctx={ctx} />
        )}

        <UnusualFlowModal
          clicked={openModalFor}
          allContracts={processedContracts}
          asOf={data.asOf}
          symbol={sym}
          spot={data.spot}
          onClose={() => setOpenModalFor(null)}
          onRowClick={setOpenModalFor}
        />

        <div className="text-[11px] text-muted-foreground space-y-0.5">
          <div>
            Flagged when volume ≥ 100 and (volume/OI ≥ 2× or no open interest before today) and 90 days or less to expiry.
            Largest: the three biggest rows by notional. ×N today: the contract added 1,000 or more in N five-minute steps today (the terminal's own chain reads). Side: the last trade against the quote at the read. Last trade: Schwab's chain at the read (no trade-by-trade record), Eastern. Open or close is known only from the next morning's open interest.
          </div>
          <div>
            Mid price = last-trade if it falls inside the bid-ask spread, else (bid+ask)/2.
            Notional = volume × mid × 100 (OCC contract multiplier).
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
