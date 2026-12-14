// Active Flow on the Chart tab, under the chart, for the ticker on the chart (owner, 2026-12-13: "for charts tab i
// would like it to be more specific and defined visual like this, not exact but use this as a guide, make it batcave
// style"). Four glass cards, each on the straight-alpha rule (at most 40 words on its face, tables counted as data):
// the latest whale alerts, the whales still open, the inferred spreads still open, and the inferred dark pool levels.
// Every rule and sentence comes from shared/activeFlow.ts; the server assembles the reply (server/activeFlow.ts).
// Calls are blue and puts amber (the insider markers' colours), closed rows grey; never red and green alone.
// No buy, sell, take or will: "closed", "ask side" and "bid side" are the words.
import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card } from "@/components/ui/card";
import CardDetails from "@/components/CardDetails";
import { readAtChip } from "@shared/signalsCompact";
import { fullDate } from "@shared/fullDate";
import { FlowRowMenu, IsolatedNote, type FlowRow } from "@/components/FlowRowMenu";
import {
  ageText, alertLine, compactNum, compactUsd, darkStateChip, detailLines, expiryParts, headerLine, leftCell, legText, markCell,
  oiCell, pnlCell, price2, ruleLine, sideText, spreadKindText, spreadLabel, spreadLine, spreadOiText, spreadOnFace, spreadStateLine, strikeLabel,
  darkStateText, weeklyChip, whaleLine, whaleStateLine, whalesCardChips, whenText, DARK_AI_TITLE, DARK_FACE_NOTE, DARK_LEVELS, DARK_WINDOW_DAYS,
  FACE_ROWS, LEGEND_FACE, WHALE_LEGEND_FACE,
  type ActiveFlowResponse, type AlertRow, type OptType, type SpreadRow, type WhaleRow,
} from "@shared/activeFlow";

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
// The terminal's call and put tokens (client/src/index.css --bc-call, --bc-put): the same blue and amber as before.
const typeInk = (t: OptType, closed = false) => (closed ? "text-muted-foreground" : t === "C" ? "text-[rgb(var(--bc-call))]" : "text-[rgb(var(--bc-put))]");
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

function Chip({ children, warn = false, testId }: { children: ReactNode; warn?: boolean; testId?: string }) {
  return <span className={`${CHIP} ${warn ? WARN : QUIET}`} data-testid={testId}>{children}</span>;
}

/** Strike drawn large in Anton, coloured by call or put, grey when closed; the row menu (HMDI-4) before it. */
function StrikeCell({ type, strike, closed = false, sub, menu }: { type: OptType; strike: number; closed?: boolean; sub?: string; menu?: ReactNode }) {
  return (
    <td className={`${TD} ${STICKY}`} data-col="strike">
      <div className="flex items-center gap-2">
        {menu}
        <div>
          <div className={`bc-poster text-[1.3rem] leading-none ${typeInk(type, closed)}`} data-testid="flow-strike">{strikeLabel(type, strike)}</div>
          {sub && <div className="mt-0.5 text-[11px] text-muted-foreground">{sub}</div>}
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
function ExpiryCell({ iso, closed = false }: { iso: string; closed?: boolean }) {
  const e = expiryParts(iso);
  return (
    <td className={TD} data-col="expiry">
      <span className={`bc-poster text-[1.1rem] leading-none ${closed ? "text-muted-foreground" : "text-foreground"}`} data-testid="flow-expiry">{e.md}</span>
      <span className="ml-1 text-[11px] text-muted-foreground">{e.y}</span>
    </td>
  );
}

/** A table that scrolls inside its own box, first column sticky; counted as data, not words. */
function DataTable({ testId, heads, children }: { testId: string; heads: string[]; children: ReactNode }) {
  return (
    <div className="hscroll-contain -mx-1 max-w-full rounded-md border border-border/40" data-testid={`${testId}-box`} data-word-budget="data">
      <table className="w-max min-w-full border-collapse text-[13px]" data-testid={testId}>
        <thead>
          <tr>{heads.map((h, i) => <th key={h} className={`${TH} ${i === 0 ? STICKY : ""}`}>{h}</th>)}</tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function AlertRows({ rows, nowMs, symbol, iso }: { rows: AlertRow[]; nowMs: number; symbol: string; iso: Isolate }) {
  return (
    <>
      {rows.map((a) => (
        <tr key={`${a.id}`} className="border-t border-border/30" data-testid="flow-alert-row" data-type={a.type} data-oi={a.oi.state} data-occ={a.occ}>
          <StrikeCell type={a.type} strike={a.strike} closed={a.oi.state === "closed"}
            menu={<FlowRowMenu row={alertRow(symbol, a, nowMs)} isolated={iso.occ === a.occ} onIsolate={() => iso.toggle(a.occ)} />} />
          <ExpiryCell iso={a.expiry} closed={a.oi.state === "closed"} />
          <td className={TD}><span className={`inline-flex min-h-[24px] items-center rounded-full border px-2 ${NUM} text-[12px] ${a.type === "C" ? "border-blue-500/40 bg-blue-500/10" : "border-amber-500/40 bg-amber-500/10"}`} data-testid="flow-premium-pill">{compactUsd(a.premium)}</span></td>
          <td className={`${TD} ${NUM} text-[12px]`}>{sideText(a.side, a.sidePct)}</td>
          <td className={`${TD} text-[12px] ${a.oi.state === "pending" || a.oi.state === "not_read" ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground"}`}>{oiCell(a.oi)}</td>
          <td className={TD}><div className={`${NUM} text-[12px]`}>{whenText(a.detectedAt)}</div><div className="text-[11px] text-muted-foreground">{ageText(a.detectedAt, nowMs)}</div></td>
        </tr>
      ))}
    </>
  );
}
const ALERT_HEADS = ["Strike", "Exp", "Prem", "Side", "OI", "Time"];

function WhaleRows({ rows, symbol, iso, nowMs }: { rows: WhaleRow[]; symbol: string; iso: Isolate; nowMs: number }) {
  return (
    <>
      {rows.map((w) => {
        const closed = w.status === "closed";
        return (
          <tr key={w.occ} className={`border-t border-border/30 ${closed ? "opacity-80" : ""}`} data-testid="flow-whale-row" data-status={w.status} data-proven={w.proven ? "1" : "0"} data-occ={w.occ}>
            <StrikeCell type={w.type} strike={w.strike} closed={closed} sub={fullDate(w.day)}
              menu={<FlowRowMenu row={whaleRow(symbol, w, nowMs)} isolated={iso.occ === w.occ} onIsolate={() => iso.toggle(w.occ)} />} />
            <ExpiryCell iso={w.expiry} closed={closed} />
            <td className={`${TD} ${NUM} ${w.oi.state === "pending" || w.oi.state === "not_read" ? "text-amber-700 dark:text-amber-300" : closed ? "text-muted-foreground" : ""}`} data-testid="flow-left">{leftCell(w.oi)}</td>
            <td className={`${TD} ${NUM} ${w.proven ? "" : "text-muted-foreground"}`} data-testid="flow-pnl">{pnlCell(w)}</td>
            <td className={`${TD} ${NUM}`}>{price2(w.entry)}</td>
            <td className={`${TD} ${NUM} ${w.mark.stale ? "text-amber-700 dark:text-amber-300" : ""}`} title={w.mark.approx ? "last trade: no two-sided quote" : "mid of the latest quote"}>{markCell(w.mark)}{w.mark.stale ? <span className="ml-1 font-sans text-[11px]">stale</span> : null}</td>
            <td className={`${TD} ${NUM}`}>{compactUsd(w.premium)}</td>
          </tr>
        );
      })}
    </>
  );
}
const WHALE_HEADS = ["Strike", "Exp", "%Left", "P&L", "Entry", "Mark", "Prem"];

function SpreadRows({ rows }: { rows: SpreadRow[] }) {
  return (
    <>
      {rows.map((s) => (
        <tr key={`${s.lower.occ}|${s.upper.occ}|${s.tradeMs}`} className="border-t border-border/30 align-top" data-testid="flow-spread-row" data-kind={s.kind}>
          <td className={`${TD} ${STICKY}`} data-col="strike">
            <div className={`bc-poster text-[1.2rem] leading-none ${typeInk(s.type)}`} data-testid="flow-strike">{spreadLabel(s)}</div>
            <div className="mt-1 text-[11px] text-muted-foreground" data-testid="flow-spread-legs">{legText(s.lower, s.type)}</div>
            <div className="text-[11px] text-muted-foreground">{legText(s.upper, s.type)}</div>
          </td>
          <ExpiryCell iso={s.expiry} />
          <td className={`${TD} ${NUM}`}>{compactNum(s.size)}</td>
          <td className={`${TD} ${NUM}`}>{s.net != null ? `${price2(Math.abs(s.net))} ${s.kind}` : "n/a"}</td>
          <td className={`${TD} text-[12px] ${s.oiState === "pending" ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground"}`}>{spreadOiText(s)}</td>
          <td className={TD}><div className={`${NUM} text-[12px]`}>{whenText(s.tradeMs)}</div><div className="text-[11px] text-muted-foreground">{spreadKindText(s)}</div></td>
        </tr>
      ))}
    </>
  );
}
const SPREAD_HEADS = ["Spread", "Exp", "Size", "Net", "OI", "Time"];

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
    spreads: { state: "not_read", reason, detail, rows: [], stepsRead: 0 },
    darkPool: { state: "not_read", reason, detail, levels: [], through: null, expected: null, daysUsed: 0, windowDays: DARK_WINDOW_DAYS, lastShare: null, weekly },
  };
}

export default function ActiveFlowSection({ symbol }: { symbol: string }) {
  const q = useActiveFlow(symbol);
  const r = activeFlowView(symbol, q.data, q.error, q.isLoading);
  // The row menus' "show only this contract", one per table.
  const isoAlerts = useIsolate(symbol), isoWhales = useIsolate(symbol);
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
  // A contract the table was isolated to that is gone from the reply shows every row again.
  const alerts = isoAlerts.occ && allAlerts.some((a) => a.occ === isoAlerts.occ) ? allAlerts.filter((a) => a.occ === isoAlerts.occ) : allAlerts;
  const whales = isoWhales.occ && allWhales.some((w) => w.occ === isoWhales.occ) ? allWhales.filter((w) => w.occ === isoWhales.occ) : allWhales;
  const isoAlertRow = alerts !== allAlerts ? alerts[0] : null, isoWhaleRow = whales !== allWhales ? whales[0] : null;
  // Spreads still open: both legs' open interest rose, or the next session has not posted yet. The rest are in Details.
  const spreads = r.spreads.rows.filter(spreadOnFace);
  const fullAt = `${whenText(r.readAtMs)} (when the flow record was read)`;
  const wChips = whalesCardChips(r);
  const spreadText = spreadStateLine(r);
  const d = r.darkPool;
  const sampleChip = r.sample ? <Chip testId="flow-sample-chip">sample</Chip> : null;
  const darkRead = d.state === "ok" || d.state === "lagged";
  return (
    <div className="space-y-3 wide:grid wide:grid-cols-2 wide:items-start wide:gap-3 wide:space-y-0 wide:[&>*]:min-w-0" data-wide-rows="" data-section="chart-active-flow" data-testid="active-flow" data-whales={r.whales.state} data-spreads={r.spreads.state} data-dark={d.state}>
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
            <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Latest alerts</div>
            <IsolatedNote row={isoAlertRow ? { ...isoAlertRow, symbol: r.symbol } : null} onClear={isoAlerts.clear} testId="flow-alerts-isolated" />
            <DataTable testId="flow-alerts-table" heads={ALERT_HEADS}><AlertRows rows={alerts.slice(0, FACE_ROWS)} nowMs={nowMs} symbol={r.symbol} iso={isoAlerts} /></DataTable>
          </>
        )}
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
          aiExtra={allAlerts.map((a) => `Alert: ${alertLine(a, nowMs)}`)}
        >
          {alerts.length > FACE_ROWS && (
            <DataTable testId="flow-alerts-more" heads={ALERT_HEADS}><AlertRows rows={alerts.slice(FACE_ROWS)} nowMs={nowMs} symbol={r.symbol} iso={isoAlerts} /></DataTable>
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
            <DataTable testId="flow-whales-table" heads={WHALE_HEADS}><WhaleRows rows={whales.slice(0, FACE_ROWS)} symbol={r.symbol} iso={isoWhales} nowMs={nowMs} /></DataTable>
          </>
        )}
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
          aiExtra={allWhales.map((w) => `Whale: ${whaleLine(w)}`)}
        >
          {whales.length > FACE_ROWS && (
            <DataTable testId="flow-whales-more" heads={WHALE_HEADS}><WhaleRows rows={whales.slice(FACE_ROWS)} symbol={r.symbol} iso={isoWhales} nowMs={nowMs} /></DataTable>
          )}
        </CardDetails>
      </Card>

      <div className="grid gap-3 2xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] wide:col-span-2">
        {/* Inferred spreads */}
        <Card className="min-w-0 space-y-2 p-3" data-card="chart-flow-spreads" data-testid="flow-spreads-card" data-state={r.spreads.state}>
          <Title testId="flow-spreads-title">Spreads still open</Title>
          <div className="flex flex-wrap items-center gap-1.5">
            <Chip testId="flow-inferred-chip">inferred spread</Chip>
            {sampleChip}
            {r.spreads.state === "not_read" && <Chip warn testId="flow-spreads-state">not read</Chip>}
          </div>
          {spreadText ? (
            <p className="text-[13px] leading-snug text-foreground/90" data-testid="flow-spreads-state-text">{spreadText}</p>
          ) : (
            <DataTable testId="flow-spreads-table" heads={SPREAD_HEADS}><SpreadRows rows={spreads.slice(0, FACE_ROWS)} /></DataTable>
          )}
          <CardDetails
            id="chart-flow-spreads"
            className="[&>button]:min-h-[44px]"
            lines={lines.spreads}
            ai={{
              title: `Active flow · inferred spreads still open · ${r.symbol}`, order: 42,
              read: spreadText ?? `${spreads.length} inferred spread${spreads.length === 1 ? "" : "s"} still open`,
              readAt: fullAt,
              states: [r.sample ? "sample data" : null, "inferred, not confirmed orders", r.spreads.state !== "ok" ? r.spreads.state.replace("_", " ") : null].filter((x): x is string => !!x),
              rules: ["SPREAD_MIN_CONTRACTS", "SPREAD_SIZE_TOLERANCE", "SPREAD_TIME_TOL_MS", "SPREAD_MAX_WIDTH_PCT"].map(ruleLine).filter((x): x is string => !!x),
            }}
            aiExtra={r.spreads.rows.map((s) => `Spread${spreadOnFace(s) ? "" : " (not open)"}: ${spreadLine(s)}`)}
          >
            {spreads.length > FACE_ROWS && (
              <DataTable testId="flow-spreads-more" heads={SPREAD_HEADS}><SpreadRows rows={spreads.slice(FACE_ROWS)} /></DataTable>
            )}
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
              <p className="text-[12px] leading-snug text-muted-foreground" data-testid="flow-dark-note">{DARK_FACE_NOTE}</p>
              <div className="grid grid-cols-3 gap-2" data-word-budget="data" data-testid="flow-dark-levels">
                {d.levels.map((l, i) => (
                  <div key={i} className="min-w-0 rounded-lg border border-border/50 bg-background/40 px-2 py-2 text-center" data-testid="flow-dark-level">
                    <div className="bc-poster truncate text-[1.25rem] leading-none text-foreground sm:text-[1.5rem]">{price2(l.price)}</div>
                    <div className={`mt-1 ${NUM} text-[12px] text-muted-foreground`}>{compactUsd(l.dollars)}</div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="text-[13px] leading-snug text-foreground/90" data-testid="flow-dark-state-text">{darkStateText(r)}</p>
          )}
          <CardDetails
            id="chart-flow-darkpool"
            className="[&>button]:min-h-[44px]"
            lines={lines.dark}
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
