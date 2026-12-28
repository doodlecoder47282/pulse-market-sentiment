// Active Flow on the Chart tab, under the chart, for the ticker on the chart (owner, 2026-12-13: "for charts tab i
// would like it to be more specific and defined visual like this, not exact but use this as a guide, make it batcave
// style"). Four glass cards, each on the straight-alpha rule (at most 40 words on its face, tables counted as data):
// the latest whale alerts, the whales still open, the inferred structures (shared/structures.ts), and the inferred dark
// pool levels. Every contract is the one contract chip (flow/FlowBits.tsx); where a trade sat is teal (at ask) or violet
// (at bid), never a call or put colour.
// Every rule and sentence comes from shared/activeFlow.ts; the server assembles the reply (server/activeFlow.ts).
// Calls are blue and puts amber (the insider markers' colours), closed rows grey; never red and green alone.
// No buy, sell, take, will, target or bias: "closed", "at ask" and "at bid" are the words.
import { readState } from "@/lib/readState";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card } from "@/components/ui/card";
import CardDetails from "@/components/CardDetails";
import { useMorningRecord } from "@/components/useMorningRecord";
import { readAtChip } from "@shared/signalsCompact";
import { fullDate } from "@shared/fullDate";
import { etTimeLabel } from "@shared/etTime";
import { FlowRowMenu, IsolatedNote, type FlowRow } from "@/components/FlowRowMenu";
import {
  ageText, alertLine, closedText, compactUsd, darkBasisLine, darkStateChip, detailLines, headerLine, leftCell, levelDays, markCell,
  oiCell, pnlCell, price2, ruleLine, sideText,
  darkStateText, weeklyChip, whaleLine, whaleStateLine, whalesCardChips, whenText, DARK_AI_TITLE, DARK_FACE_NOTE, DARK_LEVELS, DARK_WINDOW_DAYS,
  FACE_ROWS, LEGEND_FACE, levelDistance, WHALE_LEGEND_FACE, spikesLine, DARK_YEAR_NOT_READ,
  type DarkDaily, type ActiveFlowResponse, type AlertRow, type OptType, type WhaleRow,
} from "@shared/activeFlow";
import { structureLine, structuresStateLine, STRUCTURE_RULES } from "@shared/structures";
import { largestKeys, repeatCounts, repeatTag } from "@shared/flowRead";
import { etDate } from "@shared/exchangeCalendar";
import { ContractChip, QuietTag, SideTag, SizeBar, useWatched } from "@/components/flow/FlowBits";
import { StructuresByHorizon, StructuresList } from "@/components/flow/StructuresList";
import { BigOrdersBody, useBigOrders } from "@/components/flow/BigOrders";

/** The Active Flow reply for a ticker; the chart's overlays read the same one (same key, one fetch). */
export function useActiveFlow(symbol: string, opts: { enabled?: boolean } = {}) {
  return useQuery<ActiveFlowResponse>({
    queryKey: ["/api/active-flow", symbol],
    queryFn: async () => (await apiRequest("GET", `/api/active-flow?symbol=${encodeURIComponent(symbol)}`)).json(),
    enabled: !!symbol && (opts.enabled ?? true),
    staleTime: 30_000,
    refetchInterval: (q) => ((q.state.data as ActiveFlowResponse | undefined)?.sessionOpen ? 60_000 : 10 * 60_000),
    refetchOnWindowFocus: false,
    retry: 1,
  });
}

const CHIP = "inline-flex min-h-[24px] items-center rounded border px-1.5 py-0.5 text-[11px]";
const QUIET = "border-border/50 text-muted-foreground";
const WARN = "border-amber-500/40 text-amber-700 dark:text-amber-300";
const TH = "whitespace-nowrap px-2 py-1.5 text-left text-[11px] font-medium uppercase tracking-wider text-muted-foreground";
const TD = "whitespace-nowrap px-2 py-1.5 align-middle";
const STICKY = "sticky left-0 z-10 bg-card";
const NUM = "font-mono tabular-nums";

function Title({ children, tone = "plain", testId }: { children: ReactNode; tone?: "plain" | "amber"; testId?: string }) {
  return (
    <h3 className={`bc-poster text-[1.35rem] sm:text-[1.6rem] ${tone === "amber" ? "text-amber-700 dark:text-amber-400" : "text-foreground"}`} data-testid={testId}>
      {children}
    </h3>
  );
}

/**
 * Off-exchange volume by day over the window, the days that stand out in amber (owner review, Dec 20, 2026, R-C9), and
 * a one-year switch that says plainly why a year is not read. Bars are data; the words are one short line.
 */
function DarkByDay({ daily }: { daily: DarkDaily[] }) {
  const [view, setView] = useState<"30 days" | "1 year">("30 days");
  const max = daily.reduce((m, d) => Math.max(m, d.offExVolume), 0);
  return (
    <div className="space-y-1.5" data-testid="flow-dark-byday" data-view={view}>
      <div className="flex items-center justify-end gap-2">
        <div className="flex overflow-hidden rounded-md border border-border/50" role="group" aria-label="Off-exchange volume by day: window" data-bc-image-controls="">
          {(["30 days", "1 year"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} data-testid={`flow-dark-view-${v === "1 year" ? "year" : "month"}`}
              className={`min-h-[44px] whitespace-nowrap px-2.5 text-[12px] font-semibold lg:min-h-[28px] ${view === v ? "bg-foreground/15 text-foreground" : "text-muted-foreground hover:text-foreground"}`}><span data-word-budget="data">{v}</span></button>
          ))}
        </div>
      </div>
      {view === "1 year" ? (
        <p className="text-[13px] leading-snug text-foreground/90" data-testid="flow-dark-year">{DARK_YEAR_NOT_READ} <span className="text-muted-foreground">Why is in Details.</span></p>
      ) : (
        <>
          <div className="flex h-10 items-end gap-px rounded-md bg-background/40 px-1 pt-1" role="img" aria-label={spikesLine(daily)} data-word-budget="data" data-testid="flow-dark-bars">
            {daily.map((d) => (
              <div key={d.day} title={`${fullDate(d.day)}: ${d.offExVolume.toLocaleString("en-US")} shares${d.multiple != null ? `, ${d.multiple.toFixed(1)}x usual` : ""}`} data-spike={d.spike ? "1" : undefined}
                className={`min-w-0 flex-1 rounded-t-sm ${d.spike ? "bg-amber-400/90" : "bg-[rgb(var(--bc-call)/0.45)]"}`} style={{ height: `${max > 0 ? Math.max(6, (d.offExVolume / max) * 100) : 0}%` }} />
            ))}
          </div>
          <p className="text-[12px] leading-snug text-muted-foreground tabular-nums" data-testid="flow-dark-spikes">{spikesLine(daily)}</p>
        </>
      )}
    </div>
  );
}

function Chip({ children, warn = false, testId }: { children: ReactNode; warn?: boolean; testId?: string }) {
  return <span className={`${CHIP} ${warn ? WARN : QUIET}`} data-testid={testId}>{children}</span>;
}

/** The contract chip (strike in the call or put colour, the expiry and DTE muted), grey when closed; the row menu (HMDI-4) before it. */
function ContractCell({ symbol, type, strike, expiry, closed = false, sub, menu, watched, tags, note, phoneLine }: { symbol: string; type: OptType; strike: number; expiry: string; closed?: boolean; sub?: string; menu?: ReactNode; watched: Set<string>; tags?: ReactNode; note?: ReactNode; phoneLine?: ReactNode }) {
  return (
    <td className={`${TD} ${STICKY}`} data-col="strike">
      <div className="flex items-center gap-2">
        {menu}
        <div className={closed ? "opacity-60 grayscale" : ""}>
          <ContractChip symbol={symbol} type={type} strike={strike} expiry={expiry} watched={watched} shortOnPhone />
          {(sub || tags) && <div className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">{sub}{tags}</div>}
          {/* A note that wraps inside the sticky column (an expiry today or tomorrow, closed or rolled): never wider than it. */}
          {note && <div className="mt-0.5 max-w-[11.5rem] whitespace-normal text-[11px] leading-snug text-muted-foreground">{note}</div>}
          {/* On a phone the columns hidden there (premium, side, open interest, time) read here, under the chip. */}
          {phoneLine && <div className="bc-ph-line mt-1 max-w-[13.5rem] flex-wrap items-center gap-x-1.5 gap-y-0.5 whitespace-normal text-[12px] text-muted-foreground" data-testid="flow-phone-line">{phoneLine}</div>}
        </div>
      </div>
    </td>
  );
}

/** One table's "show only this contract" (the row menu's isolate contract): the contract's option symbol, or none. */
function useIsolate(symbol: string) {
  const [occ, setOcc] = useState<string | null>(null);
  useEffect(() => { setOcc(null); }, [symbol]);
  return { occ, toggle: (o: string) => setOcc((cur) => (cur === o ? null : o)), clear: () => setOcc(null) };
}
type Isolate = ReturnType<typeof useIsolate>;
const alertRow = (symbol: string, a: AlertRow, nowMs: number): FlowRow => ({ symbol, occ: a.occ, type: a.type, strike: a.strike, expiry: a.expiry, source: "Active flow · whale alert", read: alertLine(a, nowMs), readAt: `${whenText(nowMs)} (when the flow record was read)` });
const whaleRow = (symbol: string, w: WhaleRow, nowMs: number): FlowRow => ({ symbol, occ: w.occ, type: w.type, strike: w.strike, expiry: w.expiry, source: "Active flow · whale still open", read: whaleLine(w), readAt: `${whenText(nowMs)} (when the flow record was read)` });
/**
 * A table that scrolls inside its own box, first column sticky; counted as data, not words. `phoneHide` heads (by index)
 * are not drawn under 640 px: their figures sit under the contract chip there, so the table fits a phone. While more
 * columns sit off to the right a soft fade marks the edge (no column is cut off without a sign that the table scrolls).
 */
function DataTable({ testId, heads, children, phoneHide = [] }: { testId: string; heads: string[]; children: ReactNode; phoneHide?: number[] }) {
  const box = useRef<HTMLDivElement | null>(null);
  const table = useRef<HTMLTableElement | null>(null);
  const [more, setMore] = useState(false);
  // Compact (a table with phoneHide columns only): under 640 px always (flow.css), and at any width where the full table
  // would not fit its box (re-check of PR #384: the alerts' time column was cut at 1024 px). The full width is measured
  // while the table is full, so the choice does not flip back and forth.
  const [compact, setCompact] = useState(false);
  const fullW = useRef(0);
  const compactRef = useRef(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const check = () => {
      if (phoneHide.length && table.current) {
        if (!compactRef.current) fullW.current = table.current.offsetWidth;
        const next = fullW.current > el.clientWidth + 1;
        if (next !== compactRef.current) { compactRef.current = next; setCompact(next); }
      }
      setMore(el.scrollWidth - el.clientWidth - el.scrollLeft > 2);
    };
    check();
    el.addEventListener("scroll", check, { passive: true });
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(check) : null;
    ro?.observe(el);
    return () => { el.removeEventListener("scroll", check); ro?.disconnect(); };
  }, [phoneHide.length]);
  return (
    <div className="relative">
      <div ref={box} className="hscroll-contain -mx-1 max-w-full rounded-md border border-border/40" data-testid={`${testId}-box`} data-word-budget="data" data-more={more ? "1" : "0"} data-compact={compact ? "1" : "0"}>
        <table ref={table} className="w-max min-w-full border-collapse text-[13px]" data-testid={testId}>
          <thead>
            <tr>{heads.map((h, i) => <th key={h} className={`${TH} ${i === 0 ? STICKY : ""} ${phoneHide.includes(i) ? "bc-ph-cell" : ""}`}>{h}</th>)}</tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      </div>
      {more && <div aria-hidden="true" className="pointer-events-none absolute inset-y-px right-[-3px] w-8 rounded-r-md bg-gradient-to-l from-card to-transparent" data-testid={`${testId}-fade`} />}
    </div>
  );
}

function AlertRows({ rows, nowMs, symbol, iso, all }: { rows: AlertRow[]; nowMs: number; symbol: string; iso: Isolate; all: AlertRow[] }) {
  const watched = useWatched();
  // Size: the three largest by premium, and a contract hit more than once on its day.
  const top = largestKeys(all, (a) => String(a.id), (a) => a.premium, 3);
  const reps = repeatCounts(all, (a) => `${a.occ}|${etDate(a.detectedAt)}`);
  const max = Math.max(0, ...all.map((a) => a.premium));
  return (
    <>
      {rows.map((a) => {
        const closed = a.oi.state === "closed";
        const rep = repeatTag(reps.get(`${a.occ}|${etDate(a.detectedAt)}`));
        return (
          <tr key={`${a.id}`} className="border-t border-border/30" data-testid="flow-alert-row" data-type={a.type} data-oi={a.oi.state} data-occ={a.occ}>
            <ContractCell symbol={symbol} type={a.type} strike={a.strike} expiry={a.expiry} closed={closed} watched={watched}
              tags={<>{top.has(String(a.id)) && <QuietTag testId="flow-largest">largest</QuietTag>}{rep && <QuietTag testId="flow-repeat">{rep}</QuietTag>}</>}
              phoneLine={<><span className={`${NUM} text-[13px] font-semibold text-foreground`} data-testid="flow-premium-phone">{compactUsd(a.premium)}</span><SideTag side={a.side} label={sideText(a.side, a.sidePct)} /><span className={a.oi.state === "pending" || a.oi.state === "not_read" ? "text-amber-700 dark:text-amber-300" : ""}>{oiCell(a.oi)}</span><span className={NUM}>{fullDate(etDate(a.detectedAt))}, {etTimeLabel(a.detectedAt)}</span></>}
              menu={<FlowRowMenu row={alertRow(symbol, a, nowMs)} isolated={iso.occ === a.occ} onIsolate={() => iso.toggle(a.occ)} />} />
            <td className={`${TD} bc-ph-cell text-right`}>
              <div className={`${NUM} text-[13px] font-semibold`} data-testid="flow-premium-pill">{compactUsd(a.premium)}</div>
              <SizeBar value={a.premium} max={max} type={a.type} className="mt-1 ml-auto w-16" />
            </td>
            <td className={`${TD} bc-ph-cell`}><SideTag side={a.side} label={sideText(a.side, a.sidePct)} /></td>
            <td className={`${TD} bc-ph-cell text-[12px] ${a.oi.state === "pending" || a.oi.state === "not_read" ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground"}`}>{oiCell(a.oi)}</td>
            <td className={`${TD} bc-ph-cell`}><div className={`${NUM} text-[12px]`}>{fullDate(etDate(a.detectedAt))}</div><div className="text-[11px] text-muted-foreground">{etTimeLabel(a.detectedAt)} · {ageText(a.detectedAt, nowMs)}</div></td>
          </tr>
        );
      })}
    </>
  );
}
const ALERT_HEADS = ["Contract", "Prem", "Side", "OI", "Time"];

function WhaleRows({ rows, symbol, iso, nowMs }: { rows: WhaleRow[]; symbol: string; iso: Isolate; nowMs: number }) {
  const watched = useWatched();
  return (
    <>
      {rows.map((w) => {
        const closed = w.status === "closed";
        const outcome = closedText(w);
        return (
          <tr key={w.occ} className={`border-t border-border/30 ${closed ? "opacity-80" : ""}`} data-testid="flow-whale-row" data-status={w.status} data-proven={w.proven ? "1" : "0"} data-occ={w.occ} data-expiry-note={w.expiryNote ?? ""} data-rolled={w.rolledTo ? "1" : "0"}>
            <ContractCell symbol={symbol} type={w.type} strike={w.strike} expiry={w.expiry} closed={closed} sub={`flagged ${fullDate(w.day)}`} watched={watched}
              note={w.expiryNote || outcome ? <>{w.expiryNote && <span className="text-foreground/85" data-testid="flow-expiry-note">{w.expiryNote}</span>}{w.expiryNote && outcome ? " · " : ""}{outcome && <span data-testid="flow-whale-outcome">{outcome}</span>}</> : undefined}
              menu={<FlowRowMenu row={whaleRow(symbol, w, nowMs)} isolated={iso.occ === w.occ} onIsolate={() => iso.toggle(w.occ)} />}
              phoneLine={<>
                <span className={`${NUM} ${w.oi.state === "pending" || w.oi.state === "not_read" ? "text-amber-700 dark:text-amber-300" : "text-foreground"}`} data-testid="flow-left-phone">{/^\d/.test(leftCell(w.oi)) ? `${leftCell(w.oi)} left` : leftCell(w.oi) === "OI pend" ? "OI pending" : leftCell(w.oi)}</span>
                <span className={NUM}>P&amp;L {pnlCell(w)}</span>
                <span className={NUM}>{price2(w.entry)} → {markCell(w.mark)}{w.mark.stale ? " stale" : ""}</span>
                <span className={`${NUM} font-semibold text-foreground`}>{compactUsd(w.premium)}</span>
              </>} />
            <td className={`${TD} ${NUM} bc-ph-cell ${w.oi.state === "pending" || w.oi.state === "not_read" ? "text-amber-700 dark:text-amber-300" : closed ? "text-muted-foreground" : ""}`} data-testid="flow-left">{leftCell(w.oi)}</td>
            <td className={`${TD} ${NUM} bc-ph-cell ${w.proven ? "" : "text-muted-foreground"}`} data-testid="flow-pnl">{pnlCell(w)}</td>
            <td className={`${TD} ${NUM} bc-ph-cell`}>{price2(w.entry)}</td>
            <td className={`${TD} ${NUM} bc-ph-cell ${w.mark.stale ? "text-amber-700 dark:text-amber-300" : ""}`} title={w.mark.approx ? "last trade: no two-sided quote" : "mid of the latest quote"}>{markCell(w.mark)}{w.mark.stale ? <span className="ml-1 font-sans text-[11px]">stale</span> : null}</td>
            <td className={`${TD} ${NUM} bc-ph-cell`}>{compactUsd(w.premium)}</td>
          </tr>
        );
      })}
    </>
  );
}
const WHALE_HEADS = ["Contract", "%Left", "P&L", "Entry", "Mark", "Prem"];

/**
 * The expired group (owner review, Dec 20, 2026, R-C7): contracts in the window that expired before today, out of the
 * live list, folded under one quiet line that opens them greyed.
 */
function ExpiredGroup({ testId, count, last, children }: { testId: string; count: number; last: string | null; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  if (!count) return null;
  return (
    <div className="space-y-1.5" data-testid={testId} data-count={count}>
      <button type="button" className="inline-flex min-h-[44px] items-center gap-1.5 text-[12px] text-muted-foreground hover:text-foreground lg:min-h-[32px]" onClick={() => setOpen((v) => !v)} aria-expanded={open} data-testid={`${testId}-toggle`}>
        <span className="rounded border border-border/50 px-1.5 py-0.5 text-[11px] uppercase tracking-wider">Expired</span>
        <span className="tabular-nums">{count} contract{count === 1 ? "" : "s"}{last ? `, last expiry ${fullDate(last)}` : ""}</span>
        <span aria-hidden="true">{open ? "−" : "+"}</span>
      </button>
      {open && <div className="opacity-70 grayscale">{children}</div>}
    </div>
  );
}

/** The reply the section draws: the server's, or "not read" from a failed request (never folded into "none"). */
export function activeFlowView(symbol: string, data: ActiveFlowResponse | undefined, error: unknown, loading: boolean): ActiveFlowResponse | null {
  if (data) return data;
  if (loading) return null;
  // The face says only "request failed"; the raw message, one line and capped, is in Details.
  const detail = error ? `the request to this server failed: ${String((error as Error)?.message ?? error).replace(/\s+/g, " ").slice(0, 160)}` : "no reply from this server";
  const reason = "request failed";
  const weekly = { state: "not_read" as const, reason, weekOf: null, atsShares: null, otcShares: null, atsShare: null, tier: null };
  return {
    symbol, readAtMs: Date.now(), sessionOpen: false, windowDays: 7,
    whales: { state: "not_read", reason, detail, gate: null, alerts: [], rows: [], scanner: null },
    structures: { symbol, state: "not_read", reason, detail, rows: [], readsRead: 0, stepsRead: 0, windowDays: 7, readAtMs: Date.now() },
    darkPool: { state: "not_read", reason, detail, levels: [], through: null, expected: null, daysUsed: 0, windowDays: DARK_WINDOW_DAYS, lastShare: null, weekly },
  };
}

export default function ActiveFlowSection({ symbol }: { symbol: string }) {
  const q = useActiveFlow(symbol);
  const r = activeFlowView(symbol, q.data, q.error, q.isLoading);
  // The row menus' "show only this contract", one per table.
  const isoAlerts = useIsolate(symbol), isoWhales = useIsolate(symbol);
  // Big orders on every expiry for the chart ticker (shared/bigOrders.ts): the server's scan, not the whale rule.
  const big = useBigOrders(symbol), darkRecord = useMorningRecord("dark", symbol);
  if (!r) {
    return (
      <Card className="p-3" data-card="chart-flow-alerts" data-testid="active-flow" data-state="loading">
        <Title>{symbol} active flow</Title>
        <p className="text-[13px] text-muted-foreground">Reading the flow record.</p>
      </Card>
    );
  }
  const nowMs = r.readAtMs;
  const lines = detailLines(r);
  const at = readAtChip(r.readAtMs);
  const ws = whaleStateLine(r);
  const allAlerts = r.whales.alerts, allWhales = r.whales.rows;
  const expAlerts = r.whales.expired?.alerts ?? [], expWhales = r.whales.expired?.whales ?? [];
  // A contract the table was isolated to that is gone from the reply shows every row again.
  const alerts = isoAlerts.occ && allAlerts.some((a) => a.occ === isoAlerts.occ) ? allAlerts.filter((a) => a.occ === isoAlerts.occ) : allAlerts;
  const whales = isoWhales.occ && allWhales.some((w) => w.occ === isoWhales.occ) ? allWhales.filter((w) => w.occ === isoWhales.occ) : allWhales;
  const isoAlertRow = alerts !== allAlerts ? alerts[0] : null, isoWhaleRow = whales !== allWhales ? whales[0] : null;
  // Structures on the face: clear sides, open interest that rose or is not posted yet (a roll once it confirms). The rest are in Details.
  const structs = r.structures.rows.filter((x) => x.face);
  const fullAt = `${whenText(r.readAtMs)} (when the flow record was read)`;
  const wChips = whalesCardChips(r);
  const structText = structuresStateLine(r.structures);
  const d = r.darkPool;
  const sampleChip = r.sample ? <Chip testId="flow-sample-chip">sample</Chip> : null;
  const darkRead = d.state === "ok" || d.state === "lagged";
  return (
    <div className="space-y-3 wide:grid wide:grid-cols-2 wide:items-start wide:gap-3 wide:space-y-0 wide:[&>*]:min-w-0" data-wide-rows="" data-section="chart-active-flow" data-testid="active-flow" data-whales={r.whales.state} data-structures={r.structures.state} data-dark={d.state}>
      {/* Header and the latest alerts */}
      <Card className="space-y-2 p-3" data-card="chart-flow-alerts" data-testid="flow-alerts-card" data-state={r.whales.state}>
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="bc-poster text-[2rem] leading-none text-foreground sm:text-[2.4rem]" data-testid="flow-ticker">{r.symbol}</span>
          <span className="bc-poster text-[1.35rem] leading-none text-muted-foreground sm:text-[1.6rem]">Active flow</span>
        </div>
        <p className={`text-[12px] text-muted-foreground ${NUM}`} data-testid="flow-header-line">{headerLine(r)}</p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]" data-testid="flow-legend" aria-label={LEGEND_FACE}>
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[rgb(var(--bc-call))]" aria-hidden="true" />Blue = call</span>
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[rgb(var(--bc-put))]" aria-hidden="true" />Amber = put</span>
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-muted-foreground/60" aria-hidden="true" />Grey = closed</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5" data-testid="flow-alert-chips">
          {sampleChip}
          {r.whales.state !== "ok" && <Chip warn={ws.tone === "warn"} testId="flow-whale-state">{ws.chip}</Chip>}
        </div>
        {ws.text ? (
          <p className="text-[13px] leading-snug text-foreground/90" data-testid="flow-whale-state-text">{ws.text}</p>
        ) : (
          <>
            <div className="flex flex-wrap items-baseline gap-x-2"><span className="text-[13px] font-medium text-foreground/90">Latest alerts</span>{r.whales.gateShort && <span className="text-[12px] tabular-nums text-muted-foreground" data-testid="flow-alerts-gate">{r.whales.gateShort}</span>}</div>
            <IsolatedNote row={isoAlertRow ? { ...isoAlertRow, symbol: r.symbol } : null} onClear={isoAlerts.clear} testId="flow-alerts-isolated" />
            {alerts.length > 0
              ? <DataTable testId="flow-alerts-table" heads={ALERT_HEADS} phoneHide={[1, 2, 3, 4]}><AlertRows rows={alerts.slice(0, FACE_ROWS)} nowMs={nowMs} symbol={r.symbol} iso={isoAlerts} all={allAlerts} /></DataTable>
              : <p className="text-[13px] leading-snug text-foreground/90" data-testid="flow-alerts-none-live">None live: the alerts of the last {r.windowDays} days are on contracts that have expired.</p>}
          </>
        )}
        <ExpiredGroup testId="flow-alerts-expired" count={expAlerts.length} last={expAlerts.map((a) => a.expiry).sort().pop() ?? null}>
          <DataTable testId="flow-alerts-expired-table" heads={ALERT_HEADS} phoneHide={[1, 2, 3, 4]}><AlertRows rows={expAlerts} nowMs={nowMs} symbol={r.symbol} iso={isoAlerts} all={expAlerts} /></DataTable>
        </ExpiredGroup>
        <CardDetails
          id="chart-flow-alerts"
          className="[&>button]:min-h-[44px]"
          lines={[...lines.alerts, r.whales.reason ? `State: ${r.whales.reason}.` : null]}
          ai={{
            title: `Active flow · latest whale alerts · ${r.symbol}`, order: 40,
            read: ws.text ?? `${allAlerts.length} whale alert${allAlerts.length === 1 ? "" : "s"} on ${r.symbol} in the last ${r.windowDays} days`,
            readAt: fullAt,
            states: [r.sample ? "sample data" : null, r.whales.state !== "ok" ? ws.chip : null].filter((x): x is string => !!x),
            figures: allAlerts.length ? [{ label: "Alerts in the window", value: String(allAlerts.length), n: allAlerts.length }] : [],
          }}
          aiExtra={[...allAlerts.map((a) => `Alert: ${alertLine(a, nowMs)}`), ...expAlerts.map((a) => `Expired alert: ${alertLine(a, nowMs)}`)]}
        >
          {alerts.length > FACE_ROWS && (
            <DataTable testId="flow-alerts-more" heads={ALERT_HEADS} phoneHide={[1, 2, 3, 4]}><AlertRows rows={alerts.slice(FACE_ROWS)} nowMs={nowMs} symbol={r.symbol} iso={isoAlerts} all={allAlerts} /></DataTable>
          )}
        </CardDetails>
      </Card>

      {/* Whales still open */}
      <Card className="space-y-2 p-3" data-card="chart-flow-whales" data-testid="flow-whales-card" data-state={r.whales.state}>
        <Title tone="amber" testId="flow-whales-title">Whales still open</Title>
        {whales.length > 0 && <p className="text-[12px] leading-snug text-muted-foreground" data-testid="flow-whale-legend">{WHALE_LEGEND_FACE}</p>}
        <div className="flex flex-wrap items-center gap-1.5" data-testid="flow-whale-chips">
          {/* A chip, never squeezed: "read 4:17 AM ET" measured 79 px as bare text at 390 px (a starved line by the phone rule). */}
          {at && <span className={`${CHIP} ${QUIET} whitespace-nowrap`} data-testid="flow-read-at">{at}</span>}
          {sampleChip}
          {wChips.map((c) => <Chip key={c} warn testId="flow-whale-chip">{c}</Chip>)}
        </div>
        {r.whales.state !== "ok" ? (
          <p className="text-[13px] leading-snug text-foreground/90" data-testid="flow-whales-state-text">{ws.text}</p>
        ) : whales.length === 0 ? (
          <p className="text-[13px] leading-snug text-foreground/90" data-testid="flow-whales-state-text">None still open: every whale in the window has expired.</p>
        ) : (
          <>
            <IsolatedNote row={isoWhaleRow ? { ...isoWhaleRow, symbol: r.symbol } : null} onClear={isoWhales.clear} testId="flow-whales-isolated" />
            <DataTable testId="flow-whales-table" heads={WHALE_HEADS} phoneHide={[1, 2, 3, 4, 5]}><WhaleRows rows={whales.slice(0, FACE_ROWS)} symbol={r.symbol} iso={isoWhales} nowMs={nowMs} /></DataTable>
          </>
        )}
        <ExpiredGroup testId="flow-whales-expired" count={expWhales.length} last={expWhales[0]?.expiry ?? null}>
          <DataTable testId="flow-whales-expired-table" heads={WHALE_HEADS} phoneHide={[1, 2, 3, 4, 5]}><WhaleRows rows={expWhales} symbol={r.symbol} iso={isoWhales} nowMs={nowMs} /></DataTable>
        </ExpiredGroup>
        <CardDetails
          id="chart-flow-whales"
          className="[&>button]:min-h-[44px]"
          lines={lines.whales}
          ai={{
            title: `Active flow · whales still open · ${r.symbol}`, order: 41,
            read: r.whales.state !== "ok" ? ws.text : `${allWhales.filter((w) => w.status === "open").length} open, ${allWhales.filter((w) => w.status === "pending").length} with open interest pending, ${allWhales.filter((w) => w.status === "closed").length} closed`,
            readAt: `${whenText(r.readAtMs)} (marks: Schwab quotes held by the follow-through tracker)`,
            states: [r.sample ? "sample data" : null, ...wChips].filter((x): x is string => !!x),
            figures: allWhales.length ? [{ label: "Whales still open or followed", value: String(allWhales.length), n: allWhales.length }] : [],
            rules: ["WINDOW_DAYS", "OPENING_SHARE_MIN", "STALE_QUOTE_MS"].map(ruleLine).filter((x): x is string => !!x),
          }}
          aiExtra={[...allWhales.map((w) => `Whale: ${whaleLine(w)}`), ...expWhales.map((w) => `Expired whale: ${whaleLine(w)}`)]}
        >
          {whales.length > FACE_ROWS && (
            <DataTable testId="flow-whales-more" heads={WHALE_HEADS} phoneHide={[1, 2, 3, 4, 5]}><WhaleRows rows={whales.slice(FACE_ROWS)} symbol={r.symbol} iso={isoWhales} nowMs={nowMs} /></DataTable>
          )}
        </CardDetails>
      </Card>

      {/* Big orders on every expiry (UOA), ranked by premium, with spreads across expiries */}
      <Card className="min-w-0 space-y-2 p-3 wide:col-span-2" data-card="chart-flow-big-orders" data-testid="flow-big-orders-card" data-state={readState(big)}>
        <Title testId="flow-big-orders-title">Big orders</Title>
        <div className="flex flex-wrap items-center gap-1.5">
          <Chip testId="flow-big-orders-every-expiry">every expiry</Chip>
          {big.data?.sample && <Chip testId="flow-big-orders-sample">sample</Chip>}
        </div>
        {big.data ? (
          <BigOrdersBody data={big.data} cardId="chart-flow-big-orders" face={5} title={`Active flow · big orders · ${symbol}`} showSymbol={false} />
        ) : (
          <p className="text-[13px] text-muted-foreground" data-testid="flow-big-orders-state">{big.isLoading ? "Reading the big orders." : "Big orders not read."}</p>
        )}
      </Card>

      <div className="grid gap-3 2xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] wide:col-span-2">
        {/* Inferred structures (shared/structures.ts): replaces "Spreads still open" */}
        <Card className="min-w-0 space-y-2 p-3" data-card="chart-flow-structures" data-testid="flow-structures-card" data-state={r.structures.state}>
          <Title testId="flow-structures-title">Structures</Title>
          <div className="flex flex-wrap items-center gap-1.5">
            <Chip testId="flow-inferred-chip">inferred</Chip>
            {sampleChip}
            {r.structures.state === "not_read" && <Chip warn testId="flow-structures-state">not read</Chip>}
          </div>
          {structText ? (
            <p className="text-[13px] leading-snug text-foreground/90" data-testid="flow-structures-state-text">{structText}</p>
          ) : (
            <StructuresByHorizon rows={structs} per={2} day={etDate(r.readAtMs)} testId="flow-structures-list" />
          )}
          <CardDetails
            id="chart-flow-structures"
            className="[&>button]:min-h-[44px]"
            lines={lines.structures}
            ai={{
              title: `Active flow · inferred structures · ${r.symbol}`, order: 42,
              read: structText ?? `${structs.length} inferred structure${structs.length === 1 ? "" : "s"} on the face`,
              readAt: fullAt,
              states: [r.sample ? "sample data" : null, "inferred, not confirmed orders", r.structures.state !== "ok" ? r.structures.state.replace("_", " ") : null].filter((x): x is string => !!x),
              rules: STRUCTURE_RULES.map((x) => `${x.name} (${x.value}): ${x.text}`),
            }}
            aiExtra={r.structures.rows.map((x) => `Structure${x.face ? "" : " (Details only)"}: ${structureLine(x)}`)}
          >
            {structs.length > 0 && <StructuresList rows={structs} testId="flow-structures-more" />}
            {r.structures.rows.some((x) => !x.face) && <StructuresList rows={r.structures.rows.filter((x) => !x.face)} testId="flow-structures-off" />}
          </CardDetails>
        </Card>

        {/* Dark pool levels (inferred) */}
        <Card className="min-w-0 space-y-2 p-3" data-card="chart-flow-darkpool" data-testid="flow-dark-card" data-state={d.state}>
          <Title testId="flow-dark-title">Top {DARK_LEVELS} dark pool levels</Title>
          <div className="flex flex-wrap items-center gap-1.5" data-testid="flow-dark-chips">
            <Chip testId="flow-dark-inferred">inferred</Chip>
            {sampleChip}
            <Chip warn={(!darkRead && d.state !== "none") || d.state === "lagged"} testId="flow-dark-state">{darkStateChip(d)}</Chip>
            <Chip warn={d.weekly.state === "not_read"} testId="flow-dark-weekly">{weeklyChip(d.weekly)}</Chip>
          </div>
          {darkRead && d.levels.length > 0 ? (
            <>
              <p className="text-[12px] leading-snug text-muted-foreground tabular-nums" data-testid="flow-dark-note">{darkBasisLine(d) ?? DARK_FACE_NOTE}</p>
              <div className="grid grid-cols-3 gap-2" data-word-budget="data" data-testid="flow-dark-levels">
                {d.levels.map((l, i) => { const away = levelDistance(l.price, d.lastClose); return (
                  <div key={i} className={`min-w-0 rounded-lg border border-border/50 bg-background/40 px-2 py-2 text-center ${away?.far ? "opacity-60" : ""}`} data-testid="flow-dark-level" data-far={away?.far ? "1" : "0"}>
                    <div className="bc-poster truncate text-[1.25rem] leading-none text-foreground sm:text-[1.5rem]">{price2(l.price)}</div>
                    <div className={`mt-1 ${NUM} text-[12px] text-muted-foreground`}>{compactUsd(l.dollars)}</div>
                    <div className="mt-0.5 text-[11px] leading-tight text-muted-foreground tabular-nums" data-testid="flow-dark-level-days" title={levelDays(l)}>{l.days.length} day{l.days.length === 1 ? "" : "s"}, last {fullDate(l.days.slice().sort().pop()!)}</div>
                    {away && <div className="mt-0.5 text-[11px] leading-tight text-muted-foreground tabular-nums" data-testid="flow-dark-level-away">{away.text}{away.far ? ", old" : ""}</div>}
                  </div>
                ); })}
              </div>
              {d.daily && d.daily.length > 1 && <DarkByDay daily={d.daily} />}
            </>
          ) : (
            <p className="text-[13px] leading-snug text-foreground/90" data-testid="flow-dark-state-text">{darkStateText(r)}</p>
          )}
          <CardDetails
            id="chart-flow-darkpool"
            className="[&>button]:min-h-[44px]"
            lines={[...lines.dark, ...darkRecord]}
            ai={{
              title: `Active flow · ${DARK_AI_TITLE} · ${r.symbol}`, order: 43,
              read: darkRead && d.levels.length ? d.levels.map((l) => `${price2(l.price)} (${compactUsd(l.dollars)})`).join(", ") : darkStateText(r),
              readAt: `${whenText(r.readAtMs)}${d.through ? `; FINRA daily file through ${fullDate(d.through)}` : ""}`,
              states: [r.sample ? "sample data" : null, "inferred, not trade prints", darkStateChip(d), weeklyChip(d.weekly)].filter((x): x is string => !!x),
              rules: ["DARK_GROUP_PCT"].map(ruleLine).filter((x): x is string => !!x),
            }}
          />
        </Card>
      </div>
    </div>
  );
}
