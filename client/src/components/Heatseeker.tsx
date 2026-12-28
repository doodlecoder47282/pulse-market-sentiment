import { SlowNote } from "@/components/ui/panel-skeleton";
import LevelSetChip from "@/components/levels/LevelSetChip";
import { levelSetChip, BANDS_PIN_NOTE, BANDS_RECALC, type LevelSetState } from "@shared/levelBook";
import { expiryQuickPicks } from "@shared/opexDay";
import { etDate } from "@shared/exchangeCalendar";
import { etTimeLabel } from "@shared/etTime";
import { savedOn } from "@shared/savedLevels";
import { shortDate } from "@shared/barDates";
import { fullDate } from "@shared/fullDate";
import { strikeText } from "@shared/flowRead";
import { labelLanes } from "@shared/chartLabels";
import { BAND_GAP_PCT, bandRangeText, groupBands } from "@shared/bandGroups";
import EdgeInfo, { edgeInfoLines } from "@/components/EdgeInfo";
import CardDetails from "@/components/CardDetails";
import { useMorningRecord } from "@/components/useMorningRecord";
import { AiContextButton, definitionLines, useAiCard } from "@/components/AiContext";
import { cleanLines } from "@shared/aiContext";
import { pricingInputsLine } from "@shared/pricingInputs";
import { oiStampText } from "@shared/gammaBasis";
/**
 * Heatseeker.tsx — 0DTE live Greeks heatseeker view.
 *
 * Customize (HMDI-3 part 4, docs/HMDI_FRAMEWORK.md section 4): every section of the tab is a registered card in the
 * one registry (client/src/workspace/registry.tsx), drawn by the tab's WidgetStack in the order the tab always drew
 * them (lib/heatStack.ts HEAT_CARDS), so the tab can move, hide, collapse and reset them and put any of them on a
 * Workspace board. The reads and what the cards share are in heatseeker/heatData.tsx (one request per key); each
 * card's own numbers stay with the card, below. The cards draw no box of their own while not customizing ("bare"),
 * so the tab keeps the elements, and with them the look, it had. A collapsed or hidden card is not mounted.
 *
 * Layout (stacked):
 *   1. Header: spot price, expiry, DTE, totals strip, sticky-zone rank top-3
 *   2. Heatmap grid: strikes (rows) × metric (cols: GEX, DEX, Vanna, Charm)
 *      Cell color = signed intensity. Spot row highlighted.
 *      Locked SPX weekly levels overlaid as dashed horizontal guides.
 *   3. Greek profile lines: GEX + DEX + Vanna + Charm across strike axis
 *   4. Sticky-zone cards: top 5 with score breakdown + interpretation
 *
 * Polls /api/heatseeker every 5 s in the regular session (slower when the market is closed: lib/pollInterval). Respects SchwabGate — shows setup prompt if
 * unconnected.
 */

import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import LivenessBadge, { useLiveness } from "@/components/LivenessBadge";
import DataAgeChip, { dataAgeChipText } from "@/components/DataAgeChip";
import GammaBasisStamp, { oiReason } from "@/components/GammaBasisStamp";
import Killbox from "@/components/Killbox";
import { createContext, memo, useCallback, useContext, useMemo, useState, useEffect, useLayoutEffect, useRef, type ComponentType, type ReactNode } from "react";
import {
  ComposedChart,
  Line,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
  Legend,
} from "recharts";
import { Activity, AlertTriangle, Crosshair, Flame, Pencil, Target, TrendingDown, TrendingUp } from "lucide-react";
import UnavailablePanel from "./UnavailablePanel";
import OdteContractChart from "./OdteContractChart";
import { friendlyError } from "@/lib/friendlyError";
import QuickDetails from "@/components/QuickDetails";
import DefineLevel from "@/components/DefineLevel";
import { READ_HEATSEEKER } from "@shared/plainReads";

import { useHeldWhileHidden, useSeenOnce } from "@/hooks/useOnScreen";
import WidgetStack, { type StackFrameView } from "@/components/WidgetStack";
import { useWidgetLayout } from "@/components/widgetLayoutStore";
import StackNoticeLine from "@/components/StackNoticeLine";
import { useStackReveal } from "@/lib/useStackReveal";
import { QuickDetailsFrame, openQuickDetails } from "@/components/QuickDetails";
import type { PanelProps } from "@/workspace/registry";
import { plainLevelNames, type PlainSide, levelCalcName, levelSetLabel, type LevelCalcId } from "@shared/levelPlainName";
import { HEAT_CARDS, HEAT_SECTIONS, heatScopeWords, heatSection, type HeatCard, type HeatSectionKey } from "@/lib/heatStack";
import { HeatDsfCard, HeatTrackerCard } from "@/components/heatseeker/HeatLiveCards";
import { HeatOverview } from "@/components/heatseeker/HeatOverview";
import {
  HeatDataProvider, LOCKED_LEVELS, useHeat, useHeatMaybe, useOdteSnapshot,
  type HeatMap, type LockedLevel, type PivotBand, type ServerLevel, type StickyZone, type Strike,
} from "@/components/heatseeker/heatData";

// ─── Formatters ────────────────────────────────────────────────────────────
const fmtM = (n: number) => {
  const abs = Math.abs(n);
  if (abs >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return n.toFixed(0);
};
const fmtStrike = (n: number) => n.toFixed(0);

// Map a signed value to a cell's fill: green above zero, red below, stronger for more. The two colours and the figures' ink
// are per theme (screens.css, "The strike grid's colours"): the ink keeps 4.5 to 1 on them at any strength, glass or solid.
function cellColor(value: number, max: number): string {
  if (max === 0 || !isFinite(value)) return "rgba(100,116,139,0.08)";
  return `rgb(var(--bc-heat-${value >= 0 ? "up" : "down"}) / ${(0.1 + Math.min(Math.abs(value) / max, 1) * 0.85).toFixed(3)})`;
}

// ─── Main component ────────────────────────────────────────────────────────

// Preset tickers. SPX/NDX/RUT = cash index (Schwab wants `$SPX` style),
// SPY/QQQ/IWM = the tradeable ETF equivalents. Users can type anything else.
const PRESETS = ["$SPX", "SPY", "QQQ", "IWM", "NDX", "RUT"] as const;

type OiState = { source: "live" | "held" | "none"; sessionDate: string | null; contractsWithOi: number; note: string | null };

// Where the open interest behind every GEX/OI number came from. Schwab posts 0
// SPX OI on weekends; the server holds the last trading day's OI instead.
function OiStateBanner({ oiState, symbol, onSwitch, className = "" }: { oiState: OiState | null; symbol: string; /** Absent when the ticker is set from outside (a Workspace panel). */ onSwitch?: (s: string) => void; className?: string }) {
  const held = oiState?.source === "held";
  // The state stays on screen as a chip; the server's note is the chip's Details and goes into the tab's AI text.
  useAiCard(oiState && oiState.source !== "live" ? {
    id: "heat-oi-state", order: 5, title: "Open interest state",
    read: held ? `Open interest held from ${oiState.sessionDate}` : "No open interest from Schwab",
    states: [held ? `OI held from ${oiState.sessionDate}` : "no OI"],
    details: cleanLines([oiState.note]),
  } : null);
  if (!oiState || oiState.source === "live") return null;
  return (
    <div
      role="status"
      data-testid="heatseeker-oi-state"
      data-card="heat-oi-state"
      className={`rounded-md border px-3 py-2 text-xs ${held ? "border-amber-500/40 bg-amber-500/5 text-amber-200" : "border-border/60 bg-muted/20 text-muted-foreground"}${className}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{held ? `OI held from ${oiState.sessionDate}` : "No open interest from Schwab"}</span>
        {!held && symbol === "$SPX" && onSwitch ? (
          <button
            type="button"
            onClick={() => onSwitch("SPY")}
            className="min-h-[36px] rounded-md border border-border px-3 text-foreground hover:bg-muted/40"
            data-testid="heatseeker-switch-spy"
          >
            View SPY (OI posted)
          </button>
        ) : null}
      </div>
      <CardDetails id="heat-oi-state" lines={[oiState.note]} className="mt-1" />
    </div>
  );
}

type CardProps = Partial<PanelProps>;

/** True where the map stands over its header card (a board's panel): the map's title row then says what is not normal. */
const MapFirst = createContext(false);

/** What is not normal about a map's read, worst first, in the header card's own words; empty when all is well. */
function mapWarnings(data: any, now: number): string[] {
  const oi: OiState | null = data.oiState ?? null, basis = data.oiBasis ?? null;
  const old = data.chainAsOfMs != null && data.chainMaxAgeMs != null && now - data.chainAsOfMs > data.chainMaxAgeMs;
  return [
    data.chainLastSession ? "Last session" : data.chainStale || old ? "Chain stale" : null,
    oi?.source === "none" ? "No open interest" : oi?.source === "held" ? `OI held from ${oi.sessionDate ? fullDate(oi.sessionDate) : "a past day"}`
      : !basis?.sessionDate ? "OI date unknown" : basis.postingPending ? "OI posting pending" : null,
  ].filter((x): x is string => !!x);
}
function MapWarning({ data }: { data: unknown }) {
  const w = mapWarnings(data, Date.now());
  if (!useContext(MapFirst) || !w.length) return null;
  return (
    <span role="status" title={w.join("; ")} data-testid="heat-map-warning" data-warnings={w.join("|")}
      className="inline-flex min-h-[26px] items-center whitespace-nowrap rounded-full border border-amber-400/40 bg-amber-400/[0.08] px-2.5 py-0.5 text-[13px] font-medium leading-tight text-amber-200">{w.join(" · ")}</span>
  );
}

/**
 * The map read where it is not drawn: waiting, failed, or no chain (the tab's own early returns, as they were).
 * `gap`: in the tab's stack, the 16 px each always had under the row before it (the stack's own gap is 20 px).
 */
function HeatStatusBlock({ gap = "" }: { gap?: string }) {
  const { status, data, error, symbol } = useHeat();
  if (status === "loading") {
    return (
      <>
        <div className={`empty:hidden${gap}`}><SlowNote waitingOn="the Schwab option chain" /></div>
        <Skeleton className={`h-24 w-full${gap}`} />
        <Skeleton className={`h-96 w-full${gap}`} />
        <Skeleton className={`h-64 w-full${gap}`} />
      </>
    );
  }

  if (status === "error") {
    const msg = friendlyError((data as any)?.message ?? error, "Heatseeker needs the Schwab option chain. Connect Schwab in Settings.");
    return (
        <Card className={`border-amber-500/30 bg-amber-500/5${gap}`}>
          <CardContent className="flex items-center gap-3 pt-6">
            <AlertTriangle className="h-5 w-5 text-amber-500" />
            <div>
              <div className="font-semibold text-amber-400">Schwab connection needed</div>
              <div className="text-sm text-muted-foreground">{msg}</div>
            </div>
          </CardContent>
        </Card>
    );
  }

  // Server heatseeker.ts: dataState "unavailable" (no chain / no expiry) ships
  // empty strikes and null totals with a reason. Say why instead of drawing an
  // empty grid.
  if (status === "unavailable" && data) {
    const panel = (
        <UnavailablePanel
          title={`Heatseeker · ${symbol}`}
          state={data.dataState ?? "no_data"}
          reason={data.reason ?? `no strikes returned for ${symbol}${data.expiry ? ` ${data.expiry}` : ""}`}
          testId="heatseeker-unavailable"
        />
    );
    return gap ? <div className={gap.trim()}>{panel}</div> : panel;
  }
  return null;
}

/**
 * The tab's head, above the cards: the ticker and expiry pickers, "Copy for AI" and the Live or Killbox switch, then
 * the map read's state (or the Killbox view) and the open-interest state. Every map card below follows these picks.
 * `symbol` given from outside (a Workspace panel): no ticker picker. `embedded`: the board's header holds the one
 * "Copy for AI". `inStack`: drawn as the stack's head, where each row keeps the 16 px the tab always had.
 */
function HeatHead({ embedded = false, inStack = false, compact = false, oiBelow = false }: { embedded?: boolean; inStack?: boolean; /** A narrow panel: one line, the expiries in one menu. */ compact?: boolean; /** The open-interest state is drawn under the map. */ oiBelow?: boolean }) {
  const h = useHeat();
  const { symbol, setSymbol, controlled, pickedExpiry, setPickedExpiry, view, setView, data, status } = h;
  const [draft, setDraft] = useState("");

  const commitDraft = () => {
    const cleaned = draft.trim().toUpperCase();
    if (!cleaned) return;
    setSymbol(cleaned);
    setDraft("");
  };

  // The exchange's day (Eastern), not the browser's, and aware of days the exchange is closed (shared/opexDay.ts).
  const quickPicks = useMemo(() => expiryQuickPicks(etDate()), []);

  const picker = (
    <div
      className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border/40 bg-card/40 px-2 py-1.5"
      data-testid="heatseeker-ticker-picker"
    >
      <span className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">ticker</span>
      <div className="flex gap-1">
        {PRESETS.map((p) => (
          <Button
            key={p}
            variant={symbol === p ? "default" : "ghost"}
            size="sm"
            className="h-11 px-3 text-[11px] font-mono lg:h-6 lg:px-2"
            onClick={() => setSymbol(p)}
            data-testid={`btn-heatseeker-symbol-${p}`}
          >
            {p}
          </Button>
        ))}
      </div>
      <Input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") commitDraft();
        }}
        onBlur={commitDraft}
        placeholder="custom…"
        className="h-11 w-24 px-2 font-mono text-[11px] uppercase placeholder:normal-case lg:h-6"
        data-testid="input-heatseeker-symbol"
      />
      {!PRESETS.includes(symbol as any) && (
        <Badge variant="outline" className="border-cyan-500/40 font-mono text-[11px] text-cyan-400">
          custom · {symbol}
        </Badge>
      )}
    </div>
  );

  // Expiry picker: quick picks (Today/This Fri/Next Fri/Monthly OPEX) + dropdown
  // of every expiry actually present in the chain. "Auto" = nearest expiry (legacy).
  const availableExpiries = data?.availableExpiries ?? [];
  const expiryPicker = (
    <div
      className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border/40 bg-card/40 px-2 py-1.5"
      data-testid="heatseeker-expiry-picker"
    >
      <span className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">expiry</span>
      <div className="flex flex-wrap gap-1">
        <Button
          variant={pickedExpiry === null ? "default" : "ghost"}
          size="sm"
          className="h-11 px-3 text-[11px] font-mono lg:h-6 lg:px-2"
          onClick={() => setPickedExpiry(null)}
          data-testid="btn-expiry-auto"
          title="Nearest expiry (0DTE if available today)"
        >
          auto
        </Button>
        {quickPicks.map((q) => (
          <Button
            key={q.date}
            variant={pickedExpiry === q.date ? "default" : "ghost"}
            size="sm"
            className="h-11 px-3 text-[11px] font-mono lg:h-6 lg:px-2"
            onClick={() => setPickedExpiry(q.date)}
            data-testid={`btn-expiry-${q.date}`}
            title={q.date}
          >
            {q.label}
            {q.tag && (
              <span className="ml-1 rounded-sm bg-amber-500/20 px-1 text-[11px] text-amber-400">{q.tag}</span>
            )}
          </Button>
        ))}
      </div>
      {availableExpiries.length > 0 && (
        <select
          value={pickedExpiry ?? ""}
          onChange={(e) => setPickedExpiry(e.target.value || null)}
          data-testid="select-expiry-custom"
          className="h-11 rounded-md border border-border/60 bg-background px-2 font-mono text-[11px] text-foreground lg:h-6"
          title="Pick any expiry from the chain"
        >
          <option value="">custom…</option>
          {availableExpiries.map((e) => (
            <option key={e.date} value={e.date}>
              {e.date} · {e.dte}DTE
            </option>
          ))}
        </select>
      )}
    </div>
  );

  // The same choices in one menu: the quick picks first, then the chain's other expiries, each with its full date.
  const nearest: string | null = (data as any)?.nearestLiveExpiry ?? (pickedExpiry === null ? data?.expiry ?? null : null);
  const others = availableExpiries.filter((e) => !quickPicks.some((q) => q.date === e.date));
  const known = pickedExpiry === null || quickPicks.some((q) => q.date === pickedExpiry) || others.some((e) => e.date === pickedExpiry);
  const expiryMenu = (
    <select value={pickedExpiry ?? ""} onChange={(e) => setPickedExpiry(e.target.value || null)} aria-label="Expiry" data-testid="select-expiry-menu" data-word-budget="data"
      className="h-11 min-w-0 flex-1 truncate rounded-lg border border-border/60 bg-background px-2 text-[16px] text-foreground">
      {/* The date first: a phone's menu may cut the end of a choice, never its date. */}
      <option value="">{nearest ? `${fullDate(nearest)} · nearest` : "Nearest expiry"}</option>
      {quickPicks.map((q) => <option key={q.date} value={q.date}>{`${fullDate(q.date)} · ${q.label.replace(` · ${fullDate(q.date)}`, "")}`}</option>)}
      {others.map((e) => <option key={e.date} value={e.date}>{fullDate(e.date)} · {e.dte}DTE</option>)}
      {!known && <option value={pickedExpiry!}>{fullDate(pickedExpiry!)}</option>}
    </select>
  );

  const viewToggle = (
    <div className="inline-flex shrink-0 rounded-lg border border-border/40 bg-card/40 overflow-hidden">
      <button
        data-testid="heatseeker-view-live"
        onClick={() => setView("live")}
        className={`inline-flex min-h-[44px] items-center px-3 py-1.5 text-[11px] font-mono uppercase tracking-widest transition-colors lg:min-h-0 ${
          view === "live" ? "bg-foreground/10 text-foreground" : "text-muted-foreground hover:text-foreground"
        }`}
      >
        live
      </button>
      <button
        data-testid="heatseeker-view-killbox"
        onClick={() => setView("killbox")}
        className={`inline-flex min-h-[44px] items-center px-3 py-1.5 text-[11px] font-mono uppercase tracking-widest transition-colors lg:min-h-0 ${
          view === "killbox" ? "bg-foreground/10 text-foreground" : "text-muted-foreground hover:text-foreground"
        }`}
      >
        killbox
      </button>
    </div>
  );

  const oiState: OiState | null = h.map ? (h.map.data as any).oiState ?? null : null;
  const banner = oiState != null && oiState.source !== "live";
  // In the stack: 16 px between the head's rows, and 16 px (not the stack's 20) from its last row to the first card.
  // Both are marked important: the stack's own spacing rule sets a row's top and bottom margins and is the more specific.
  const gap = inStack ? " !mt-4" : "";
  const tail = inStack && h.map ? " !-mb-1" : "";

  const header = compact ? (
    <div className="flex items-center gap-2 px-2 pt-2" data-testid="heat-head-line">
      {view === "live" && expiryMenu}
      <div className="ml-auto">{viewToggle}</div>
    </div>
  ) : (
    <div className={`flex flex-wrap items-center gap-2${banner ? "" : tail}`}>
      {!controlled && picker}
      {view === "live" && expiryPicker}
      {/* One "Copy for AI" per tab: every card's read and Details as text for the owner's own AI (AiContext.tsx). */}
      <div className="ml-auto flex items-center gap-2">
        {!embedded && <AiContextButton testId="ai-context-copy-heatseeker" />}
        {viewToggle}
      </div>
    </div>
  );

  return (
    <>
      {header}
      {status !== "killbox" ? <HeatStatusBlock gap={gap} /> : inStack ? <div className="!mt-4"><Killbox symbol={symbol} /></div> : <Killbox symbol={symbol} />}
      {h.map && !oiBelow && <OiStateBanner oiState={oiState} symbol={symbol} onSwitch={!controlled ? (sym) => setSymbol(sym) : undefined} className={`${gap}${tail}`} />}
    </>
  );
}

/**
 * A map card's frame. Under the tab's provider (or the whole map's on a board): the card as the tab draws it.
 * Elsewhere (a Workspace board, another tab's stack): its own reads for this card alone, on the board's ticker or
 * $SPX, the nearest expiry; a line says so, and the read's state is shown here since no head is drawn.
 */
function HeatCardShell({ card, ticker, onBoard, children }: { card: HeatCard; ticker: string | null; onBoard: boolean; children: ReactNode }) {
  const shared = useHeatMaybe();
  if (shared?.whole) return <>{children}</>;
  return (
    <HeatDataProvider symbol={ticker ?? "$SPX"} drawn={[card]} whole={false}>
      <HeatOffTab card={card} onBoard={onBoard}>{children}</HeatOffTab>
    </HeatDataProvider>
  );
}
function HeatOffTab({ card, onBoard, children }: { card: HeatCard; onBoard: boolean; children: ReactNode }) {
  const h = useHeat();
  return (
    <div className="space-y-3" data-testid={`heat-card-off-tab-${card}`}>
      <p className="px-1 text-[13px] text-muted-foreground" data-testid="heat-card-scope">{heatScopeWords(h.symbol, onBoard)}</p>
      <HeatStatusBlock />
      {h.map && <OiStateBanner oiState={(h.map.data as any).oiState ?? null} symbol={h.symbol} />}
      {children}
    </div>
  );
}


// ─── Edit dialog: add/edit/delete sticky levels (server-persisted) ─────────
function LevelsEditor({
  open,
  onOpenChange,
  initial,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  initial: ServerLevel[];
}) {
  const [draft, setDraft] = useState<ServerLevel[]>(initial);
  // Reset draft when dialog opens with fresh data
  useEffect(() => {
    if (open) setDraft(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const save = useMutation({
    mutationFn: async (levels: ServerLevel[]) => {
      const r = await apiRequest("POST", "/api/heatseeker/levels", { levels });
      return r.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/heatseeker/levels"] });
      onOpenChange(false);
    },
  });

  const updateRow = (idx: number, patch: Partial<ServerLevel>) => {
    setDraft((d) => d.map((r, i) => (i === idx ? { ...r, ...patch, updatedAt: Date.now() } : r)));
  };
  const removeRow = (idx: number) => setDraft((d) => d.filter((_, i) => i !== idx));
  const addRow = () => {
    setDraft((d) => [
      ...d,
      {
        id: `lvl-new-${Math.random().toString(36).slice(2, 7)}`,
        value: 0,
        label: "NEW",
        kind: "pin",
        updatedAt: Date.now(),
      },
    ]);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl" data-testid="dialog-levels-editor">
        <DialogHeader>
          <DialogTitle>Edit sticky levels</DialogTitle>
        </DialogHeader>
        <div className="max-h-[60vh] overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="pb-2 text-left">Label</th>
                <th className="pb-2 text-right">Strike</th>
                <th className="pb-2 text-left pl-3">Kind</th>
                <th className="pb-2 text-right"> </th>
              </tr>
            </thead>
            <tbody>
              {draft.map((r, idx) => (
                <tr key={r.id} className="border-t border-border/40">
                  <td className="py-1 pr-2">
                    <Input
                      value={r.label}
                      onChange={(e) => updateRow(idx, { label: e.target.value })}
                      className="h-7 font-mono"
                      data-testid={`input-level-label-${idx}`}
                    />
                  </td>
                  <td className="py-1 pr-2 text-right">
                    <Input
                      type="number"
                      step="0.5"
                      value={r.value}
                      onChange={(e) => updateRow(idx, { value: Number(e.target.value) })}
                      className="h-7 text-right font-mono"
                      data-testid={`input-level-value-${idx}`}
                    />
                  </td>
                  <td className="py-1 pr-2 pl-3">
                    <select
                      value={r.kind}
                      onChange={(e) => updateRow(idx, { kind: e.target.value as ServerLevel["kind"] })}
                      className="h-7 rounded border border-border bg-background px-2 text-[11px] font-mono"
                      data-testid={`select-level-kind-${idx}`}
                    >
                      <option value="upside">upside</option>
                      <option value="downside">downside</option>
                      <option value="pin">pin</option>
                      <option value="vomma">vomma</option>
                    </select>
                  </td>
                  <td className="py-1 text-right">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => removeRow(idx)}
                      className="h-7 px-2 text-rose-400 hover:text-rose-300"
                      data-testid={`button-level-remove-${idx}`}
                    >
                      remove
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-3">
            <Button type="button" size="sm" variant="outline" onClick={addRow} data-testid="button-level-add">
              + Add level
            </Button>
          </div>
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange(false)}
            data-testid="button-levels-cancel"
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => save.mutate(draft)}
            disabled={save.isPending}
            data-testid="button-levels-save"
          >
            {save.isPending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A band's chip: the table's name without the word "band" (shared/levelPlainName.ts; the four words are LEVEL_NAME_CHOICES.bands). */
const bandWord = (calc: LevelCalcId): string => levelCalcName(calc).replace(/ band$/i, "");
const BAND_STYLE: Record<PivotBand["role"], { chip: string; label: string; bar: string }> = {
  "pin":          { chip: "bg-amber-950/60 text-amber-400 border-amber-900",   label: bandWord("band-pin"),       bar: "bg-amber-500" },
  "exhaust-high": { chip: "bg-rose-950/60 text-rose-400 border-rose-900",      label: bandWord("band-exhaust"),   bar: "bg-rose-500" },
  "exhaust-low":  { chip: "bg-emerald-950/60 text-emerald-400 border-emerald-900", label: bandWord("band-exhaust"), bar: "bg-emerald-500" },
  "accelerant":   { chip: "bg-fuchsia-950/60 text-fuchsia-400 border-fuchsia-900", label: bandWord("band-accel"),  bar: "bg-fuchsia-500" },
  "flip":         { chip: "bg-sky-950/60 text-sky-400 border-sky-900",         label: bandWord("band-flip"),      bar: "bg-sky-500" },
};

/** The bands' explanations, one source for the card's Details and the tab's AI text (wording only). */
function pivotBandDetails(bands: PivotBand[], expiry: string, dte: number, degraded?: boolean, takenAtMs?: number | null): string[] {
  return cleanLines([
    // When the pin was set and how often the bands are worked out (owner review, December 20, 2026, R-W13).
    `${levelSetChip("expiryMap", takenAtMs, takenAtMs != null ? "ok" : "not_read")}. ${BANDS_RECALC}`,
    bands.some((b) => b.role === "pin") && BANDS_PIN_NOTE,
    `${dte === 0 ? "0DTE" : `${dte}DTE`} · ${expiry} — weighted centers of gamma, volume, OI and charm. Tight zones, not wide ranges.`,
    degraded && "greeks and OI are offline (feed idle) — these bands are volume-only estimates. full precision returns when the chain is live.",
    `Bands of one kind in a row, on one side of the price and no more than ${BAND_GAP_PCT}% apart, are one line: the number is the one nearest the price, then how many there are and the lowest and highest centre; the bar is the strongest one's strength. Every band is listed here on its own.`,
    "Each band below: its kind, its centre, its low to high edge, its distance from the price, its strength out of 100 and its freshness.",
    ...bands.map((b) => `${BAND_STYLE[b.role].label} ${b.center.toFixed(1)} (${b.low.toFixed(1)} – ${b.high.toFixed(1)}, ${b.distancePct > 0 ? "+" : ""}${b.distancePct.toFixed(2)}%, strength ${b.strength}/100, fresh ${b.freshness}): ${b.read}`),
  ]);
}

function PivotBandsLadder({ bands, spot, expiry, dte, degraded, takenAtMs, state }: { bands: PivotBand[]; spot: number; expiry: string; dte: number; degraded?: boolean; takenAtMs?: number | null; state?: LevelSetState }) {
  if (!bands.length) return null;
  // Bands of one kind in a row are one line (shared/bandGroups.ts); the price's line stands between those above and below.
  const groups = groupBands(bands, spot, { center: (b) => b.center, kind: (b) => BAND_STYLE[b.role].label });
  const under = groups.findIndex((g) => g.side === "below");
  const rows: Array<(typeof groups)[number] | null> = under < 0 ? [...groups, null] : [...groups.slice(0, under), null, ...groups.slice(under)];

  return (
    <Card data-testid="pivot-bands-card" data-card="heat-bands">
      <CardHeader className="pb-3">
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <Crosshair className="h-4 w-4 text-primary" />
          Level bands
          <span className="font-mono text-[12px] font-normal text-muted-foreground" title={`expiry ${fullDate(expiry)}`}>{`${dte === 0 ? "0DTE" : `${dte}DTE`} · exp ${shortDate(expiry)}`}</span>
          {degraded && (
            <span className="rounded border border-amber-500/40 px-1.5 py-0.5 font-mono text-[11px] font-normal text-amber-300" data-testid="pivot-bands-degraded">volume-only</span>
          )}
          <EdgeInfo id="pivot-bands" />
          {/* Which set these bands belong to and when it was taken (owner review 2026-12-20, R-X1 and R-W13). */}
          <LevelSetChip set="expiryMap" takenAtMs={takenAtMs} state={state} expiry={expiry} className="font-sans" testId="pivot-bands-set-chip" />
        </CardTitle>
      </CardHeader>
      {/* From 1920 px the bands are tiles three across (four from 2560 px), read left to right from the highest, with
          the price's line across the whole card between those above it and those below. */}
      <CardContent className="space-y-1.5 wide:grid wide:grid-cols-3 wide:gap-2 wide:space-y-0 ultra:grid-cols-4">
        {rows.map((g) => {
          if (!g) {
            return (
              <div key="price" className="flex items-center gap-2 py-0.5 wide:col-span-full" data-testid="pivot-bands-spot">
                <div className="h-px flex-1 bg-primary/40" />
                <span className="font-mono text-[12px] font-bold tabular-nums tracking-widest text-primary">PRICE {spot.toFixed(1)}</span>
                <div className="h-px flex-1 bg-primary/40" />
              </div>
            );
          }
          // The group's own number is its band nearest the price; its strength is the strongest band's.
          const n = g.nearest, style = BAND_STYLE[n.role], strength = Math.max(...g.members.map((b) => b.strength)), range = bandRangeText(g);
          return (
            <div key={n.center} className="rounded-md border border-border/50 bg-card/60 px-2.5 py-2" data-testid={`pivot-band-${n.center}`} data-bands={g.members.length}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[11px] font-bold tracking-widest ${style.chip}`}>
                  {/* Tap the band's kind for what it is. The tap box reaches 3 px past the chip, inside the 4 px gap to the text under it. */}
                  <DefineLevel label={`${style.label} band`} value={n.center.toFixed(1)}>{style.label}</DefineLevel>
                </span>
                <span className="font-mono text-base font-bold tabular-nums">{n.center.toFixed(1)}</span>
                <span className={`font-mono text-[12px] tabular-nums ${n.distancePct > 0 ? "text-emerald-400" : n.distancePct < 0 ? "text-rose-400" : "text-muted-foreground"}`}>
                  {n.distancePct > 0 ? "+" : ""}{n.distancePct.toFixed(2)}%
                </span>
                {range && <span className="font-mono text-[12px] tabular-nums text-muted-foreground" data-testid="pivot-band-range">{range}</span>}
                <span className="ml-auto h-1.5 w-12 shrink-0 overflow-hidden rounded-full bg-slate-800" title={`strength ${strength}/100${g.members.length > 1 ? " (the strongest of them)" : ""}`}>
                  <span className={`block h-full ${style.bar}`} style={{ width: `${strength}%` }} />
                </span>
              </div>
            </div>
          );
        })}
        <CardDetails id="heat-bands" lines={pivotBandDetails(bands, expiry, dte, degraded, takenAtMs)} className="pt-2 wide:col-span-full" />
      </CardContent>
    </Card>
  );
}

// ─── The cards (data guaranteed inside each body) ──────────────────────────

/** The header strip: the price, the three levels, the four net totals and the read time. */
function HeaderBody({ m }: { m: HeatMap }) {
  const { data, totals, spot, expiry, dte, symbol, tickTime, serverLevels, savedNote } = m;
  const [editOpen, setEditOpen] = useState(false);

  // ── Straight alpha (owner, 2026-12-08). The header shows the price, the three levels, the four totals and the read
  //    time; every explanation that was printed here is in its Details and in the tab's "Copy for AI" text. Same
  //    numbers and the same sources as before: wording and layout only.
  const oiBasis = (data as any).oiBasis ?? null;
  const weighting = (data as any).weighting ?? null;
  const gexFlat = totals.gexSignAtSpot === null && totals.netGex != null;
  const gexLabel = gexFlat ? "Net GEX (full expiry, $ per 1%) · no material γ at the price" : "Net GEX (full expiry, $ per 1%)";
  const dexUsable = totals.netDex != null && totals.dexState !== "unavailable";
  const dexTag = totals.dexState === "partial" ? "partial" : totals.dexState === "unavailable" ? "no delta" : null;
  const gexValue = totals.netGex != null ? fmtM(totals.netGex) : "—";
  const dexValue = dexUsable ? fmtM(totals.netDex!) : "—";
  const vannaValue = totals.netVanna != null ? fmtM(totals.netVanna) : "—";
  const charmValue = totals.netCharm != null ? fmtM(totals.netCharm) : "—";
  // One turning point per view (master list H1): the Signals card's figure for this expiry when there is one.
  const turning = data.sharedTurningPoint
    ? { value: data.sharedTurningPoint.value, tag: "same as Signals", chip: "from Signals", approx: false,
        line: `${levelCalcName("net-zero")} ${data.sharedTurningPoint.value.toFixed(0)} · same as the Signals card (${data.sharedTurningPoint.view === "week" ? "This week" : "Today"}). The price where dealer hedging switches from calming moves to adding to them, for this expiry. This is the figure the Signals card shows, taken from the same source, so the two tabs give one number.` }
    : totals.zeroGamma !== null
      ? { value: totals.zeroGamma, tag: totals.zeroGammaInValley ? "this map · approx" : "this map", chip: "this map", approx: !!totals.zeroGammaInValley,
          line: `${levelCalcName("net-zero")} on this map ${totals.zeroGamma.toFixed(0)}${totals.zeroGammaInValley ? " (flat zone, level approximate)" : ""}. Turning point: the price where net dealer gamma changes sign, with every contract of this expiry re-priced at each hypothetical price (same definition as the Signals panel).` }
      : null;
  const oiFlag = !oiBasis?.sessionDate ? "OI date unknown" : oiBasis.postingPending ? "OI posting pending" : null;
  // The same state in fewer words on the phone (word budget, Part C); the AI text keeps oiFlag.
  const oiChip = !oiBasis?.sessionDate ? "OI date unknown" : oiBasis.postingPending ? "OI pending" : null;
  const signFragile = data.dealerSensitivity?.regimeSignRobust === false;
  const record = useMorningRecord("heat", symbol);
  const headerDetails = cleanLines([
    `${gexLabel}: ${gexValue}.`,
    `${dexStatLabel(totals.dexState, totals.dexCoverage)}: ${dexValue}.`,
    `Net Vanna ($ per vol pt, ±window): ${vannaValue}. Net Charm ($ per day, ±window): ${charmValue}.`,
    `Expiry ${fullDate(expiry)} (${dte}DTE).`,
    // Checked against server/heatseeker.ts (buildHeatseeker, "Totals, walls, zero gamma"): each wall is read from
    // the strike's net GEX (call minus put gamma exposure on open interest, $ per 1% move), only among the strikes
    // kept in the display window, and only on its side of zero; none when no strike qualifies.
    totals.callWall !== null && `${levelCalcName("map-calming-above")} ${totals.callWall.toFixed(0)}: the strike at or above the price with the largest net GEX above zero (call minus put gamma exposure on open interest, $ per 1% move), among strikes within 5% of the price for an expiry today or tomorrow, 7% up to two weeks out and 10% beyond. None is named when no strike there is above zero. Not the Signals ceiling.`,
    totals.putWall !== null && `${levelCalcName("map-swing-below")} ${totals.putWall.toFixed(0)}: the strike at or below the price with the most negative net GEX, among the same strikes. None is named when no strike there is below zero. Not the Signals floor.`,
    turning?.line,
    savedNote && `${savedNote} The pencil on this card adds your own; none is filled in for you.`,
    data.sharedTurningPoint && totals.zeroGamma != null && Math.round(totals.zeroGamma) !== Math.round(data.sharedTurningPoint.value) &&
      `The header shows the Signals card's turning point. This tab's own separate read of the same expiry works out to ${totals.zeroGamma.toFixed(0)}${totals.zeroGammaInValley ? " (flat zone, level approximate)" : ""}.`,
    totals.zeroGammaCumulative != null && `cum-strike ${totals.zeroGammaCumulative.toFixed(0)}: secondary reference only: first strike where cumulative per-strike GEX at today's price changes sign. Not the turning point.`,
    data.flipInputs && `Flip and Net GEX inputs: ${data.flipInputs.label}. Net GEX covers every strike of this expiry${totals.netGexWindow != null ? ` (displayed window: ${fmtM(totals.netGexWindow)})` : ""}. The dealer gamma structure panel on Signals and the turning point on the Models pivot chart (its ${levelSetLabel("month45")}) use every expiry out to 45 days, so theirs is a different level.`,
    pricingInputsLine(data.symbol, Date.now(), data.spot),
    data.dealerSensitivity && data.dealerSensitivity.conventions.length > 0 &&
      `Dealer-positioning assumption (Schwab has no open/close or customer-type data): ${data.dealerSensitivity.conventions.map((c) => `${c.label}: net GEX ${c.gexAtSpot != null ? `${fmtM(c.gexAtSpot)}${c.gexSign == null ? " (no material γ)" : ""}` : "n/a"}, flip ${c.zeroGamma != null ? c.zeroGamma.toFixed(0) : "none in range"}`).join(" | ")}. ${data.dealerSensitivity.note}`,
    ...record,
  ]);
  // What the stamp in the Details says, as text for the AI (the stamp itself is drawn in the Details).
  const basisLines = cleanLines([
    `${oiStampText(oiBasis)}: ${oiReason(oiBasis)}.`,
    weighting?.label && `Gamma weighting on this tab: ${weighting.label}.`,
  ]);
  // The badge and the chain chip as drawn above the price, written into the AI states in the same words.
  const chainAsOfMs: number | null = (data as any).chainAsOfMs ?? null;
  const liveness = useLiveness({ value: spot, stale: (data as any).chainStale ?? null, lastSession: (data as any).chainLastSession ?? null });
  const chainChip = dataAgeChipText({ asOfMs: chainAsOfMs, stale: (data as any).chainStale ?? null, lastSession: (data as any).chainLastSession ?? null, maxAgeMs: (data as any).chainMaxAgeMs ?? null, label: "chain" }, Date.now());
  const chainReadAt = chainAsOfMs != null ? `${etTimeLabel(chainAsOfMs)}${etDate(chainAsOfMs) !== etDate() ? ` on ${fullDate(etDate(chainAsOfMs))}` : ""}` : "";
  useAiCard({
    id: "heat-header", order: 10, title: `Map header · ${symbol} · ${dte}DTE · exp ${fullDate(expiry)}`,
    read: `${symbol} ${Number.isFinite(spot) && spot > 0 ? spot.toFixed(2) : "price not read"}. Calming above ${totals.callWall ?? "n/a"}; turning point ${turning ? `${turning.value.toFixed(0)} (${turning.tag})` : "n/a"}; bigger-swing below ${totals.putWall ?? "n/a"}.`,
    readAt: tickTime,
    states: cleanLines([`badge: ${liveness.label}`, `chain chip: ${chainChip} at ${etTimeLabel(Date.now())}${chainAsOfMs != null ? ` (chain read ${chainReadAt})` : ""}`, (data as any).chainStale ? "chain stale" : null, (data as any).chainLastSession ? "last session's chain" : null, oiFlag, signFragile ? "sign depends on the dealer assumption" : null, dexTag ? `net DEX ${dexTag}` : null, gexFlat ? "net GEX flat at the price" : null]),
    figures: [
      { label: "Price", value: Number.isFinite(spot) && spot > 0 ? spot.toFixed(2) : "—" },
      { label: levelCalcName("map-calming-above"), value: totals.callWall != null ? totals.callWall.toFixed(0) : "n/a" },
      { label: levelCalcName("net-zero"), value: turning ? turning.value.toFixed(0) : "n/a", tag: turning?.tag ?? null },
      { label: levelCalcName("map-swing-below"), value: totals.putWall != null ? totals.putWall.toFixed(0) : "n/a" },
      { label: gexLabel, value: gexValue },
      { label: dexStatLabel(totals.dexState, totals.dexCoverage), value: dexValue },
      { label: "Net Vanna ($ per vol pt, ±window)", value: vannaValue },
      { label: "Net Charm ($ per day, ±window)", value: charmValue },
    ],
    details: [...headerDetails, ...basisLines, ...edgeInfoLines("heatseeker-map"), ...definitionLines([levelCalcName("map-calming-above"), levelCalcName("net-zero"), levelCalcName("map-swing-below")])],
  });

  return (
    <>
      {/* ── Header strip: the straight read ───────────────────────────── */}
      <Card className="border-primary/20 bg-gradient-to-br from-background to-primary/5" data-card="heat-header" data-testid="heatseeker-header">
        <CardContent className="space-y-4 pt-6">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <LivenessBadge feedName="heatseeker" value={spot} stale={(data as any).chainStale ?? null} lastSession={(data as any).chainLastSession ?? null} asOfMs={(data as any).chainAsOfMs ?? null} />
            <DataAgeChip asOfMs={(data as any).chainAsOfMs ?? null} stale={(data as any).chainStale ?? null} lastSession={(data as any).chainLastSession ?? null} maxAgeMs={(data as any).chainMaxAgeMs ?? null} label="chain" />
            <span className="font-mono" title={`expiry ${fullDate(expiry)}`} data-testid="heatseeker-expiry">{`${symbol} · ${dte}DTE · exp ${shortDate(expiry)}`}</span>
            {oiChip && <span className="rounded border border-amber-500/40 px-1.5 py-0.5 font-mono text-[11px] text-amber-300" data-testid="heatseeker-oi-flag" title={oiFlag ?? undefined}>{oiChip}</span>}
            {signFragile && <span className="rounded border border-amber-500/40 px-1.5 py-0.5 font-mono text-[11px] text-amber-300" data-testid="heatseeker-sign-fragile" title="The sign of net GEX at the price changes under another dealer-positioning assumption; the readings under each are in Details.">sign assumption-dependent</span>}
            <EdgeInfo id="heatseeker-map" className="ml-auto h-6 w-6" />
          </div>
          <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
            <Flame className="mb-1 h-6 w-6 text-orange-500" aria-hidden="true" />
            <div className="font-mono text-4xl font-bold tabular-nums leading-none" data-testid="heatseeker-price">
              {Number.isFinite(spot) && spot > 0 ? spot.toFixed(2) : "—"}
            </div>
            <span className="font-mono text-[12px] text-muted-foreground" data-testid="heatseeker-read-time" title="when this map was read">{tickTime}</span>
            {/* On the price's own line: the set the three levels under it belong to. */}
            <span className="ml-auto inline-flex"><LevelSetChip set="expiryMap" takenAtMs={(data as any).chainAsOfMs ?? null} state={(data as any).chainLastSession ? "last_session" : (data as any).chainStale ? "stale" : "ok"} expiry={expiry} nameOnly testId="heatseeker-set-chip" /></span>
          </div>
          {/* The three levels: the read. Each name opens its definition. */}
          <div className="grid grid-cols-3 gap-2" data-testid="heatseeker-levels">
            <LevelTile tone="emerald" testId="heatseeker-calming-above" value={totals.callWall != null ? totals.callWall.toFixed(0) : "n/a"}>
              <DefineLevel label={levelCalcName("map-calming-above")} value={totals.callWall?.toFixed(0)} />
            </LevelTile>
            <LevelTile tone="amber" testId={data.sharedTurningPoint ? "heatseeker-shared-turning-point" : "heatseeker-turning-point"} value={turning ? `${turning.approx ? "≈" : ""}${turning.value.toFixed(0)}` : "n/a"} tag={turning?.chip}>
              <DefineLevel label={levelCalcName("net-zero")} value={turning?.value.toFixed(0)} />
            </LevelTile>
            <LevelTile tone="rose" testId="heatseeker-swing-below" value={totals.putWall != null ? totals.putWall.toFixed(0) : "n/a"}>
              <DefineLevel label={levelCalcName("map-swing-below")} value={totals.putWall?.toFixed(0)} />
            </LevelTile>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="heatseeker-totals">
            {/* "GEX" and "DEX" as "Vanna" and "Charm": all four are net totals (word budget, Part C); Details and the
                AI text name them in full ("Net GEX (full expiry, $ per 1%)"). */}
            <Stat label="GEX" value={gexValue} positive={totals.netGex != null ? totals.netGex >= 0 : null} tag={gexFlat ? "flat at price" : null} />
            <Stat label="DEX" value={dexValue} positive={dexUsable ? totals.netDex! >= 0 : null} tag={dexTag} />
            <Stat label="Vanna" value={vannaValue} positive={totals.netVanna != null ? totals.netVanna >= 0 : null} />
            <Stat label="Charm" value={charmValue} positive={totals.netCharm != null ? totals.netCharm >= 0 : null} />
          </div>
          {/* 16 px between Details and the pencil: an open section's edge reaches 8 px past its box (index.css, "Opened
              sections"), so 8 px would put the edge on the button. */}
          <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
            <CardDetails id="heat-header" lines={headerDetails} className="min-w-0 flex-1">
              <GammaBasisStamp oiBasis={(data as any).oiBasis ?? null} weighting={(data as any).weighting ?? null} testId="heatseeker-gamma-basis" />
            </CardDetails>
            {/* A control, not a read: an icon with its name for screen readers and on hover. */}
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-11 w-11 p-0 sm:h-8 sm:w-8"
              onClick={() => setEditOpen(true)}
              aria-label="Edit levels"
              title="Edit levels"
              data-testid="button-edit-levels"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </CardContent>
      </Card>

      <LevelsEditor
        open={editOpen}
        onOpenChange={setEditOpen}
        initial={
          serverLevels?.levels?.length
            ? serverLevels.levels
            : LOCKED_LEVELS.map((l, i) => ({
                id: `seed-${i}`,
                value: l.value,
                label: l.label,
                kind: l.kind,
                updatedAt: 0,
              }))
        }
      />
    </>
  );
}
export function HeatHeaderCard({ ticker = null, size = null }: CardProps) {
  return <HeatCardShell card="heat-header" ticker={ticker} onBoard={size != null}><HeatGate Body={HeaderBody} /></HeatCardShell>;
}

/** A card's body once the map is read (hooks run only then, as in the tab's one view before the split). */
function HeatGate({ Body }: { Body: ComponentType<{ m: HeatMap }> }) {
  const { map } = useHeat();
  return map ? <Body m={map} /> : null;
}

/** The Greek heatmap: one row per strike, and the contract drill-down a row opens. */
function GridBody({ m }: { m: HeatMap }) {
  const { strikes, spot, expiry, dte, symbol, tickTime, isNearestExpiry, effectiveLevels, visibleLevels, savedNote } = m;
  // Saved levels in plain words (R-W12): upside pivot, downside pivot, pin; the saved label is the technical name, on tap.
  const namedLevels = useMemo(() => plainLevelNames(visibleLevels, spot), [visibleLevels, spot]);
  // The header's three levels, named on the strike nearest each (R-W12): the same numbers and names the header prints.
  const { callWall, putWall, zeroGamma } = m.totals;
  const turningAt = m.data.sharedTurningPoint?.value ?? zeroGamma;
  const marks = useMemo(() => {
    const out = new Map<number, RowMark[]>();
    const put = (strike: number, m: RowMark) => { const at = out.get(strike); if (at) at.push(m); else out.set(strike, [m]); };
    const add = (value: number | null | undefined, calc: LevelCalcId, side: PlainSide) => {
      if (value == null || !Number.isFinite(value) || strikes.length === 0) return;
      const near = strikes.reduce((b, x) => (Math.abs(x.strike - value) < Math.abs(b - value) ? x.strike : b), strikes[0].strike);
      put(near, { value, plain: levelCalcName(calc), side, technical: null });
    };
    add(callWall, "map-calming-above", "up");
    add(turningAt, "net-zero", "pin");
    add(putWall, "map-swing-below", "down");
    for (const st of strikes) for (const l of namedLevels) if (Math.abs(l.value - st.strike) < 2.5) put(st.strike, { value: l.value, plain: l.plain, side: l.side, technical: l.label });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callWall, putWall, turningAt, namedLevels, strikes.length, strikes[0]?.strike, strikes[strikes.length - 1]?.strike]);
  // How wide the Strike column is drawn: for a strike alone, for one name beside it, or for two.
  const nameRoom = Math.min(2, Math.max(0, ...[...marks.values()].map((m) => m.length))) as 0 | 1 | 2;
  // Drill-down selection: which strike + which side are we viewing as a contract chart?
  const [selected, setSelected] = useState<{ strike: number; side: "call" | "put" } | null>(null);
  // A row tap toggles: the same row again closes the drill-down, another row opens it on its default side (above
  // the price the call, below it the put). One function for every row, so a memoized row keeps its props.
  const pickRow = useCallback((strike: number, side: "call" | "put") => {
    setSelected((cur) => (cur && cur.strike === strike ? null : { strike, side }));
  }, []);
  // The session date for the GEX cells' "since first view" baselines: read once per draw, not once per cell (each
  // read builds a New York date formatter; 4 to 8 ms a poll over the grid on a phone).
  const dayKey = sessionDateKey();

  // Hide strikes with zero session volume by default — keeps the heatmap focused
  // on strikes that actually traded today. Toggle lets user bring them back.
  const [hideZeroVol, setHideZeroVol] = useState(true);
  // The whole map at once (master list H7): off, the rows scroll in a box with every strike drawn small beside it; on,
  // every row is on the page and nothing scrolls inside the card.
  const [wholeMap, setWholeMap] = useState(false);
  // A narrow card has room for four figures: the Greeks, or net gamma with open interest and volume (heat grid CSS).
  const [cols, setCols] = useState<"greeks" | "size">("greeks");

  // Snapshot of the live odte-tracker — provides bid/ask/volume/OI/notional per contract key (heatData.tsx).
  const { data: odteSnap } = useOdteSnapshot(!!selected);
  // The tracker holds one expiry (today's, in session). After the close the nearest unsettled expiry is a later one it has no ticks for.
  const trackerCovers = symbol === "$SPX" && isNearestExpiry && odteSnap?.expiry === expiry;

  // Max absolute values for heatmap normalization
  const maxAbsGex = useMemo(() => Math.max(...strikes.map((s) => Math.abs(s.netGex)), 1), [strikes]);
  const maxAbsDex = useMemo(() => Math.max(...strikes.map((s) => Math.abs(s.netDex ?? 0)), 1), [strikes]);
  const maxAbsVanna = useMemo(() => Math.max(...strikes.map((s) => Math.abs(s.netVanna)), 1), [strikes]);
  const maxAbsCharm = useMemo(() => Math.max(...strikes.map((s) => Math.abs(s.netCharm)), 1), [strikes]);

  // Strikes sorted descending so higher strikes appear at top of heatmap (price chart convention).
  // The single ATM strike — closest row to spot. Used for spot-row highlight
  // across every ticker (SPX has 5-wide strikes, TSLA/AAPL have 1-wide, so a
  // fixed dollar window over-matches on dollar-wide chains).
  const atmStrike = useMemo(() => {
    if (strikes.length === 0) return spot;
    return strikes.reduce((best, s) =>
      Math.abs(s.strike - spot) < Math.abs(best - spot) ? s.strike : best,
      strikes[0].strike,
    );
  }, [strikes, spot]);

  // Optionally drop rows with zero session volume on both sides (no activity today).
  // We always keep the spot row + any locked-level row so the spatial reference stays intact.
  const rows = useMemo(() => {
    const base = [...strikes].sort((a, b) => b.strike - a.strike);
    if (!hideZeroVol) return base;
    return base.filter((s) => {
      const hasVolume = (s.callVol ?? 0) + (s.putVol ?? 0) > 0 || (s.totalVol ?? 0) > 0;
      const isSpotRow = s.strike === atmStrike;
      const isLockedLevel = marks.has(s.strike) || effectiveLevels.some((l) => Math.abs(l.value - s.strike) < 2.5);
      return hasVolume || isSpotRow || isLockedLevel;
    });
  }, [strikes, hideZeroVol, atmStrike, effectiveLevels, marks]);

  // Open the strike box on the row at the price: once per symbol and expiry, never fighting the reader's scroll.
  const gridBoxRef = useRef<HTMLDivElement | null>(null);
  const centredFor = useRef<string | null>(null);
  useEffect(() => {
    const box = gridBoxRef.current;
    const key = `${symbol}|${expiry}|${rows.length > 0 ? 1 : 0}`;
    if (!box || rows.length === 0 || centredFor.current === key) return;
    const row = box.querySelector<HTMLElement>('[data-spot-row="1"]');
    if (!row) return;
    box.scrollTop = Math.max(0, row.offsetTop - box.clientHeight / 2 + row.offsetHeight / 2);
    centredFor.current = key;
  }, [symbol, expiry, rows]);
  const hiddenCount = strikes.length - rows.length;

  // Two passes when the tab opens (the click back to Heatseeker, Part H: mounting all 150 rows at once kept the click
  // waiting 3.3 to 3.6 s at CPU 4x). First the rows around the price, the screenful the box opens on, with spacers of
  // the rest's height; the rest when the browser is next idle. The row at the price stays where it was when they come.
  const [allRows, setAllRows] = useState(false);
  useEffect(() => {
    if (allRows) return;
    const w = window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    if (w.requestIdleCallback) { const id = w.requestIdleCallback(() => setAllRows(true), { timeout: 1500 }); return () => w.cancelIdleCallback?.(id); }
    const id = window.setTimeout(() => setAllRows(true), 200);
    return () => window.clearTimeout(id);
  }, [allRows]);
  const atmIdx = Math.max(0, rows.findIndex((r) => r.strike === atmStrike));
  const [pass] = useState(firstPassRows);
  const firstLo = allRows ? 0 : Math.max(0, atmIdx - pass);
  const firstHi = allRows ? rows.length : Math.min(rows.length, atmIdx + pass + 1);
  const spotTopBefore = useRef<number | null>(null);
  useLayoutEffect(() => {
    const row = gridBoxRef.current?.querySelector<HTMLElement>('[data-spot-row="1"]');
    if (!allRows) { spotTopBefore.current = row ? row.offsetTop : null; return; }
    const box = gridBoxRef.current;
    if (box && row && spotTopBefore.current != null) box.scrollTop += row.offsetTop - spotTopBefore.current;
    spotTopBefore.current = null;
  }, [allRows]);

  // The strike grid: its plain-words read and how to use it are its Details; the AI text carries every row shown.
  const record = useMorningRecord("heat", m.symbol);
  const gridDetails = cleanLines([
    `In plain words: ${READ_HEATSEEKER.answer}`,
    READ_HEATSEEKER.detail,
    "Tap any strike to open the contract chart. Hover GEX cells for call/put split.",
    "A small arrow and number in a GEX cell is the change in that strike's net GEX since this browser first saw it this session (since first view, not since the open); under 5% is not marked.",
    hideZeroVol ? `Traded only: strikes with no session volume are hidden (${hiddenCount} now); the row at the price and any level named on a row are always kept.` : "All strikes shown, including those with no session volume.",
    "Columns: GEX (calls left in green, puts right in red, net printed), DEX, Vanna, Charm, open interest and volume. On a narrow card \"OI · Vol\" swaps DEX, Vanna and Charm for open interest and volume.",
    "The strip beside the strikes is the whole map in small: one line for each strike shown, longer for more net GEX, green above zero and red below; the bright line is the price and the frame is what the box shows now. Tap the strip to go there. \"Whole map\" puts every strike on the page, with nothing to scroll.",
    (callWall ?? putWall ?? turningAt) != null && `Named on the strike nearest each, the header's levels: ${[[callWall, "map-calming-above"], [turningAt, "net-zero"], [putWall, "map-swing-below"]].filter((x): x is [number, LevelCalcId] => x[0] != null).map(([v, c]) => `${levelCalcName(c)} ${v.toFixed(0)}`).join("; ")}. Tap a name for what it is.`,
    namedLevels.length > 0 && `Saved levels on their strikes, in plain words (tap a name for its technical name): ${namedLevels.map((l) => `${l.plain} ${fmtStrike(l.value)} (${l.label}${savedOn(l.updatedAt)})`).join("; ")}. An upside pivot is a saved level above the price, a downside pivot one at or below it, a pin a strike where large open interest or dealer hedging tends to hold the price; numbered from the price out.`,
    savedNote,
    ...record,
  ]);
  useAiCard({
    id: "heat-grid", order: 20, title: `Greek heatmap · ${symbol} · exp ${fullDate(expiry)}`,
    read: `${rows.length} strikes shown${hiddenCount > 0 ? `, ${hiddenCount} hidden (no session volume)` : ""}; the row at ${atmStrike.toFixed(0)} is nearest the price.`,
    readAt: tickTime,
    figures: rows.map((r) => ({
      label: `Strike ${fmtStrike(r.strike)}${r.strike === atmStrike ? " (at the price)" : ""}`,
      value: `net GEX ${fmtM(r.netGex)} (calls ${fmtM(r.callGex)}, puts ${fmtM(r.putGex)}) · DEX ${r.netDex != null ? fmtM(r.netDex) : "n/a, no usable delta"} · Vanna ${fmtM(r.netVanna)} · Charm ${fmtM(r.netCharm)} · OI ${fmtM(r.totalOI)} · Vol ${fmtM(r.totalVol)}`,
    })),
    details: gridDetails,
  });

  return (
    <>
      {/* ── Heatmap grid ─────────────────────────────────────────────── */}
      {/* What the grid is, in ordinary words (READ_HEATSEEKER), is the first thing in its Details. */}
      <Card data-card="heat-grid" data-testid="heatseeker-grid-card" className="bc-heat-host">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex flex-wrap items-center gap-2 text-base">
              <Target className="h-4 w-4 text-primary" />
              Greek heatmap
              <LevelSetChip set="expiryMap" takenAtMs={(m.data as any).chainAsOfMs ?? null} state={(m.data as any).chainLastSession ? "last_session" : (m.data as any).chainStale ? "stale" : "ok"} expiry={expiry} nameOnly className="font-normal" testId="heat-grid-set-chip" />
              <MapWarning data={m.data} />
            </CardTitle>
            <div className="flex items-center gap-1.5">
              {/* Zero-volume filter toggle — hides strikes with no session prints
                  so the grid stays focused on strikes that actually traded today. */}
              <button
                type="button"
                onClick={() => setHideZeroVol((v) => !v)}
                data-testid="toggle-hide-zero-vol"
                className={`flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-mono transition-colors ${
                  hideZeroVol
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                    : "border-border text-muted-foreground hover:bg-muted/40"
                }`}
                title={hideZeroVol ? `Showing only strikes with session volume${hiddenCount > 0 ? ` (${hiddenCount} hidden)` : ""}` : "Showing all strikes"}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${hideZeroVol ? "bg-emerald-400" : "bg-muted-foreground/50"}`} />
                {hideZeroVol
                  ? <>traded only{hiddenCount > 0 && <span className="bc-heat-count">{` · ${hiddenCount} hidden`}</span>}</>
                  : "all strikes"}
              </button>
              <span className="contents" data-bc-image-controls="">
              <button type="button" aria-pressed={wholeMap} onClick={() => setWholeMap((v) => !v)} data-testid="heat-whole-map"
                title={wholeMap ? "Put the strikes back in a box that scrolls" : "Show every strike on the page, with no box to scroll"}
                className={`min-h-[44px] rounded-md border px-3 text-[13px] transition-colors lg:min-h-[28px] lg:px-2 ${wholeMap ? "border-foreground/40 bg-foreground/10 text-foreground" : "border-border text-muted-foreground hover:text-foreground"}`}>
                Whole map
              </button>
              <button type="button" aria-pressed={cols === "size"} onClick={() => setCols((c) => (c === "size" ? "greeks" : "size"))} data-testid="heat-cols"
                title="Swap DEX, Vanna and Charm for open interest and volume"
                className={`bc-heat-swap min-h-[44px] rounded-md border px-3 text-[13px] transition-colors ${cols === "size" ? "border-foreground/40 bg-foreground/10 text-foreground" : "border-border text-muted-foreground hover:text-foreground"}`}>
                OI · Vol
              </button>
              </span>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {/* Seen live 2026-11-30: one row per strike made this card 4,900 px tall. It scrolls inside a box that
              opens on the row at the price; the header row stays in view. Beside the box every strike is drawn small, so the
              whole map is seen at once (HeatOverview); "Whole map" puts every row on the page instead (master list H7). */}
          <div className="flex gap-2" data-word-budget="data">
          <div ref={gridBoxRef} className={`relative min-w-0 flex-1 ${wholeMap ? "" : "bc-heat-box hscroll-contain max-h-[70vh] overflow-y-auto"}`} data-testid="heatseeker-grid-box" data-whole={wholeMap ? "1" : "0"} data-word-budget="data">
            {/* The columns go by the card's own width (screens.css, "bc-heat-grid"), not the screen's: under 640 px four
                figures beside the strike and nothing scrolls sideways; from 640 px all of them. The Strike column is
                150 px only when a saved level's name sits on a strike row (so the name stays on one line), else 92 px. */}
            <div className="bc-heat-grid" data-wide-strike={nameRoom ? "1" : "0"} data-cols={cols}>
              {/* Header row. Layers, bottom to top: the GEX cell's figures (z-10), the rows' pinned Strike cells (z-20),
                  this row (z-30) with its Strike corner on top (z-40). Seen in review: scrolled sideways on a phone, the
                  GEX figures (z-10, later in the page) were drawn over the Strike cells (z-10 too). */}
              <div className={`bc-heat-row sticky top-0 z-30 grid ${HEAT_COLS_BY_NAMES[nameRoom]} gap-px border-b bg-card pb-1 text-[11px] font-mono uppercase tracking-wider text-muted-foreground`}>
                <div className="sticky left-0 z-40 bg-card pr-1">Strike</div>
                <div className="text-center">
                  <span className="bc-heat-side text-emerald-400">call</span>
                  <span className="mx-1">GEX</span>
                  <span className="bc-heat-side text-rose-400">put</span>
                </div>
                <div className="bc-heat-greek text-center">DEX</div>
                <div className="bc-heat-greek text-center">Vanna</div>
                <div className="bc-heat-greek text-center">Charm</div>
                <div className="bc-heat-size text-right">OI · Vol</div>
              </div>
              {/* One memoized row per strike (HeatRow): a poll that leaves a strike's figures, the column scales and its
                  marks as they were does not draw that row again (react-query keeps unchanged rows the same objects). */}
              {firstLo > 0 && <div style={{ height: firstLo * HEAT_ROW_PX }} aria-hidden="true" data-testid="heatseeker-rows-pending" />}
              {rows.slice(firstLo, firstHi).map((s) => (
                <HeatRow
                  key={s.strike}
                  s={s}
                  isSpotRow={s.strike === atmStrike}
                  names={marks.get(s.strike) ?? null}
                  nameRoom={nameRoom}
                  isSelectedRow={selected != null && selected.strike === s.strike}
                  defaultSide={s.strike >= spot ? "call" : "put"}
                  maxAbsGex={maxAbsGex}
                  maxAbsDex={maxAbsDex}
                  maxAbsVanna={maxAbsVanna}
                  maxAbsCharm={maxAbsCharm}
                  symbol={symbol}
                  expiry={expiry}
                  dayKey={dayKey}
                  onPick={pickRow}
                />
              ))}
              {firstHi < rows.length && <div style={{ height: (rows.length - firstHi) * HEAT_ROW_PX }} aria-hidden="true" data-testid="heatseeker-rows-pending" />}
            </div>
          </div>
          {!wholeMap && <HeatOverview rows={rows} max={maxAbsGex} price={spot} box={gridBoxRef} />}
          </div>
          <CardDetails id="heat-grid" lines={gridDetails} className="mt-3" />
        </CardContent>
      </Card>

      {/* ── Contract drill-down — appears when a heatmap row is selected ──── */}
      {selected && (() => {
        const contractKey = `${symbol}_${selected.strike.toFixed(0)}${selected.side === "call" ? "C" : "P"}_${expiry}`;
        const c = odteSnap?.contracts.find((x) => x.key === contractKey);
        return (
          <div className="space-y-2">
            {/* Call/Put tab toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Target className="h-3.5 w-3.5 text-sky-400" />
                Drill-down — strike {selected.strike.toFixed(0)} · {dte}DTE · exp {expiry}
              </div>
              <div className="flex overflow-hidden rounded-md border" role="tablist" aria-label="Contract side">
                <button
                  type="button"
                  role="tab"
                  aria-selected={selected.side === "call"}
                  onClick={() => setSelected({ strike: selected.strike, side: "call" })}
                  className={`h-7 px-3 font-mono text-[11px] font-semibold transition-colors ${
                    selected.side === "call"
                      ? "bg-emerald-500/20 text-emerald-400"
                      : "text-muted-foreground hover:bg-muted/50"
                  }`}
                  data-testid="tab-call"
                >
                  {selected.strike.toFixed(0)}C
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={selected.side === "put"}
                  onClick={() => setSelected({ strike: selected.strike, side: "put" })}
                  className={`h-7 px-3 font-mono text-[11px] font-semibold transition-colors ${
                    selected.side === "put"
                      ? "bg-rose-500/20 text-rose-400"
                      : "text-muted-foreground hover:bg-muted/50"
                  }`}
                  data-testid="tab-put"
                >
                  {selected.strike.toFixed(0)}P
                </button>
              </div>
            </div>

            <OdteContractChart
              key={contractKey}
              meta={{
                key: contractKey,
                label: `${selected.strike.toFixed(0)}${selected.side === "call" ? "C" : "P"} · ${symbol}`,
                strike: selected.strike,
                side: selected.side,
                expiry,
                last: c?.last ?? null,
                spot,
                bid: c?.bid ?? null,
                ask: c?.ask ?? null,
                mid: c?.mid ?? null,
                volume: c?.volume,
                openInterest: c?.openInterest,
                deltaVol: c?.deltaVol,
                notional: c?.notional,
                classification: c?.classification,
                distance: c?.distance,
                lastTradeTime: c?.lastTradeTime ?? null,
              }}
              onClose={() => setSelected(null)}
            />
            {!c && (
              <div className="rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-400" data-testid="heatseeker-drill-untracked">
                <span className="font-semibold">no tick history for this strike</span>
                <CardDetails id="heat-drill" className="mt-1" lines={[trackerCovers
                  ? `Strike ${selected.strike.toFixed(0)} is outside the tracker’s ATM ±20 window — live tick history begins collecting once price drifts into range. Quote snapshot still reflects the current chain.`
                  : `Strike ${selected.strike.toFixed(0)} is not in the 0DTE tracker (it covers $SPX nearest expiry only). Quote snapshot still reflects the current chain.`]} />
              </div>
            )}
          </div>
        );
      })()}
    </>
  );
}
export function HeatGridCard({ ticker = null, size = null }: CardProps) {
  return <HeatCardShell card="heat-grid" ticker={ticker} onBoard={size != null}><HeatGate Body={GridBody} /></HeatCardShell>;
}

/** The level bands. On the tab they are one tap away (a closed section does not mount); its AI card registers either way. */
function BandsBody({ m }: { m: HeatMap }) {
  const { pivotBands, spot, expiry, dte, symbol, tickTime, chainDead } = m;
  const { whole } = useHeat();
  // The cards in the closed sections register from their own bodies, so the AI text has them even while closed.
  const takenAtMs: number | null = (m.data as any).chainAsOfMs ?? null;
  const setState: LevelSetState = (m.data as any).chainLastSession ? "last_session" : (m.data as any).chainStale ? "stale" : "ok";
  const bandDetails = pivotBands.length ? pivotBandDetails(pivotBands, expiry, dte, chainDead, takenAtMs) : [];
  // The ladder lists bands from the highest down (it puts the price marker at the first band under the price).
  const bandName = (b: PivotBand | undefined) => (b ? `${BAND_STYLE[b.role].label} ${b.center.toFixed(1)}` : "none");
  useAiCard(pivotBands.length ? {
    id: "heat-bands", order: 40, title: `Level bands · ${symbol} · exp ${fullDate(expiry)}`,
    read: `${pivotBands.length} bands; nearest at or above the price ${bandName(pivotBands.filter((b) => b.center >= spot).pop())}, nearest below ${bandName(pivotBands.find((b) => b.center < spot))}.`,
    readAt: tickTime,
    states: chainDead ? ["volume-only (greeks and OI offline)"] : [],
    details: [...bandDetails, ...edgeInfoLines("pivot-bands"), ...definitionLines(pivotBands.map((b) => `${BAND_STYLE[b.role].label} band`))],
  } : null);

  if (!whole) {
    return pivotBands.length > 0
      ? <PivotBandsLadder bands={pivotBands} spot={spot} expiry={expiry} dte={dte} degraded={chainDead} takenAtMs={takenAtMs} state={setState} />
      : <p className="px-1 text-[13px] text-muted-foreground" data-testid="heat-bands-none">No level bands on this read.</p>;
  }
  return (
    <>
      {pivotBands.length > 0 && (
        <QuickDetails id="heat-levels" startClosed label="level bands">
          <PivotBandsLadder bands={pivotBands} spot={spot} expiry={expiry} dte={dte} degraded={chainDead} takenAtMs={takenAtMs} state={setState} />
        </QuickDetails>
      )}
    </>
  );
}
export function HeatBandsCard({ ticker = null, size = null }: CardProps) {
  return <HeatCardShell card="heat-bands" ticker={ticker} onBoard={size != null}><HeatGate Body={BandsBody} /></HeatCardShell>;
}

/** The Greek profile curves. On the tab it sits in the "exposure curves and sticky zones" section. */
function ProfileBody({ m }: { m: HeatMap }) {
  const { strikes, spot, expiry, symbol, tickTime, chainDead, minStrike, maxStrike, visibleLevels, savedNote } = m;
  const h = useHeat();
  // Chart data — ascending for x-axis
  const chartData = useMemo(
    () => [...strikes].sort((a, b) => a.strike - b.strike).map((s) => ({
      strike: s.strike,
      gex: s.netGex,
      dex: s.netDex,
      vanna: s.netVanna,
      charm: s.netCharm,
    })),
    [strikes],
  );

  // Level names along the top of the Greek profile: names closer than about a label's width share no lane,
  // so "DOWNSIDE" and "DN VOMMA" are stacked instead of printed over each other. The price label is one of them.
  const topLanes = (() => {
    const span = maxStrike - minStrike;
    // The gap is a label's width in strike points: about 80px of text over the plot's width in pixels. The
    // plot is roughly the window less the page gutters and the two axes, so a phone gets a wider gap than a desk.
    const plotPx = Math.max(240, Math.min(typeof window !== "undefined" ? window.innerWidth : 1200, 1500) - 150);
    const lanes = labelLanes([spot, ...visibleLevels.map((l) => l.value)], span > 0 ? span * (110 / plotPx) : 1);
    return { spot: lanes[0] ?? 0, levels: lanes.slice(1), rows: Math.max(0, ...lanes) };
  })();

  // The Greek profile is drawn from the first time its box comes near the screen, and only while it is there; off
  // screen it keeps its last drawing (useSeenOnce). The box keeps its height either way.
  const [profileRef, profileSeen, profileOnScreen] = useSeenOnce<HTMLDivElement>();
  const namedProfileLevels = useMemo(() => plainLevelNames(visibleLevels, spot), [visibleLevels, spot]);
  const profileShown = useHeldWhileHidden<ProfileProps>({ chartData, spot, visibleLevels: namedProfileLevels, topLanes }, profileOnScreen);

  const profileDetails = cleanLines([
    "GEX bars (left, $ per 1% move) · DEX/Vanna/Charm (right). Dashed = your saved levels · solid = the price.",
    chainDead && "exposures populate once today's session prints · nothing to read overnight",
    namedProfileLevels.length > 0 && `Saved levels drawn as dashed lines, in plain words with the technical name in brackets: ${namedProfileLevels.map((l) => `${l.plain} ${l.value} (${l.label}${savedOn(l.updatedAt)})`).join("; ")}.`,
    savedNote,
  ]);
  useAiCard({
    id: "heat-profile", order: 50, title: `Greek profile · ${symbol} · exp ${fullDate(expiry)}`,
    read: chainDead ? `chain empty — no OI or volume posted for ${expiry} yet` : `Exposure curves across ${strikes.length} strikes, price ${spot.toFixed(0)}.`,
    readAt: tickTime,
    states: chainDead ? ["chain empty"] : [],
    details: [...profileDetails, ...edgeInfoLines("greek-profile")],
  });

  // ── Greek profile curves ────────────────────────────────────────
  if (h.whole && !h.sections.profiles.open) return null;
  return (
      <Card data-card="heat-profile" data-testid="greek-profile-card">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Activity className="h-4 w-4 text-primary" />
            Greek profile
            <EdgeInfo id="greek-profile" />
          </CardTitle>
        </CardHeader>
        <CardContent>
          {chainDead ? (
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-xs text-muted-foreground" data-testid="greek-profile-empty">
              <Activity className="h-5 w-5 opacity-60" />
              <div className="font-mono text-amber-400/90">chain empty — no OI or volume posted for {expiry} yet</div>
            </div>
          ) : (
          <div ref={profileRef} className="h-[300px] w-full sm:h-[380px]" data-word-budget="data">
            {/* Drawn once its box has come near the screen; off screen it keeps the last map drawn (useSeenOnce). */}
            {profileSeen && <GreekProfileChart p={profileShown} />}
          </div>
          )}
          {savedNote && <p className="mt-2 text-[13px] text-muted-foreground" data-testid="saved-levels-not-read">{savedNote}</p>}
          <CardDetails id="heat-profile" lines={profileDetails} className="mt-3" />
        </CardContent>
      </Card>
  );
}
export function HeatProfileCard({ ticker = null, size = null }: CardProps) {
  return <HeatCardShell card="heat-profile" ticker={ticker} onBoard={size != null}><HeatGate Body={ProfileBody} /></HeatCardShell>;
}

/** The sticky zone leaderboard, in the same section on the tab. */
function StickyBody({ m }: { m: HeatMap }) {
  const { stickyZones, spot, expiry, symbol, tickTime, chainDead } = m;
  const h = useHeat();
  const stickyDetails = cleanLines([
    "Score = 50% |GEX| + 30% OI density + 20% charm acceleration. Higher rank = largest exposure concentration.",
    "Each zone: its rank, strike, side of the price and distance, its score, and the three parts of the score (GEX, OI, charm, each out of 100).",
    chainDead && `scores return when ${expiry} posts OI (morning) or live volume · a rank built on zeros is not edge`,
    ...(chainDead ? [] : stickyZones.map((z) => `#${z.rank} ${z.strike.toFixed(0)}${Math.abs(z.distancePct) <= STICKY_AT_PRICE_PCT ? " (at the price)" : ""}: ${z.interpretation}`)),
  ]);
  useAiCard({
    id: "heat-sticky", order: 60, title: `Sticky zones · top 5 · ${symbol} · exp ${fullDate(expiry)}`,
    read: chainDead ? "no rankable zones — chain has zero GEX, OI, and charm right now" : stickyZones.map((z) => `#${z.rank} ${z.strike.toFixed(0)} (score ${z.score.toFixed(0)})`).join(", "),
    readAt: tickTime,
    states: chainDead ? ["chain empty"] : [],
    figures: chainDead ? [] : stickyZones.map((z) => ({ label: `#${z.rank} ${z.strike.toFixed(0)}`, value: `${z.strike > spot ? "above" : "below"} the price ${z.distancePct >= 0 ? "+" : ""}${z.distancePct.toFixed(2)}%, score ${z.score.toFixed(0)} (GEX ${z.components.gexContribution.toFixed(0)}, OI ${z.components.oiContribution.toFixed(0)}, charm ${z.components.charmContribution.toFixed(0)})` })),
    rules: ["Score = 50% |GEX| + 30% OI density + 20% charm acceleration."],
    details: [...stickyDetails, ...edgeInfoLines("sticky-zones")],
  });

  // ── Sticky zone leaderboard ─────────────────────────────────────
  if (h.whole && !h.sections.profiles.open) return null;
  return (
      <Card data-card="heat-sticky" data-testid="sticky-zones-card">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Flame className="h-4 w-4 text-orange-500" />
            Sticky zones · top 5
            <EdgeInfo id="sticky-zones" />
          </CardTitle>
        </CardHeader>
        <CardContent>
          {chainDead ? (
            <div className="flex flex-col items-center justify-center gap-2 py-10 text-xs text-muted-foreground" data-testid="sticky-zones-empty">
              <Flame className="h-5 w-5 opacity-60" />
              <div className="font-mono text-amber-400/90">no rankable zones — chain has zero GEX, OI, and charm right now</div>
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {stickyZones.map((z) => (
                <StickyCard key={z.strike} zone={z} spot={spot} />
              ))}
            </div>
          )}
          <CardDetails id="heat-sticky" lines={stickyDetails} className="mt-3" />
        </CardContent>
      </Card>
  );
}
export function HeatStickyCard({ ticker = null, size = null }: CardProps) {
  return <HeatCardShell card="heat-sticky" ticker={ticker} onBoard={size != null}><HeatGate Body={StickyBody} /></HeatCardShell>;
}

// ─── Sections, the stack and the tab ───────────────────────────────────────

/**
 * A "More detail" section that holds two cards while they sit together (Depth · Skew · Flow with the tracker; the
 * Greek profile with the sticky zones), as the tab always had them. Below the strike map everything is one tap away:
 * while the section is closed its cards' panels are not mounted, so their own requests wait until it is opened. The
 * cards' places stay under it in every mode, so opening Customize never draws a panel again; while customizing, or
 * while one of its cards is collapsed to its header, the body shows so those controls can be reached.
 */
function HeatSection({ group, ids, children }: { group: HeatSectionKey; ids: readonly string[]; children: ReactNode }) {
  const h = useHeat();
  const s = h.sections[group];
  const { id, label } = heatSection(group, ids);
  const reach = h.editing || ids.some((x) => !h.drawn.has(x));
  if (!ids.some(h.shows)) return <div className={reach ? "space-y-6" : undefined} hidden={!reach}>{children}</div>;
  return <QuickDetailsFrame id={id} label={label} open={s.open} toggle={s.toggle} bodyShown={s.open || reach} bodyClassName="bc-wide-grid">{children}</QuickDetailsFrame>;
}

const DEFAULTS: string[] = [...HEAT_CARDS];
// From 1920 px the exposure curves and the sticky zones sit side by side (WidgetStack `wide`, twelve columns; screens.css
// "bc-wide-grid"). The tracker is a wide table and keeps its row, and with it its sideways scroll over Customize.
const WIDE = { "heat-profile": 6, "heat-sticky": 6 } as const;
const FRAMES: ReadonlyArray<StackFrameView> = (Object.keys(HEAT_SECTIONS) as HeatSectionKey[]).map((group): StackFrameView => ({
  id: HEAT_SECTIONS[group].id, ids: HEAT_SECTIONS[group].cards,
  render: ({ rows }) => <HeatSection group={group} ids={([] as string[]).concat(...rows.map((r) => r.ids))}>{rows.map((r) => r.node)}</HeatSection>,
}));
/** The whole map on a Workspace board ("greek-map"): every map card, in the tab's order. */
const WHOLE: string[] = DEFAULTS.filter((id) => id !== "odte-forward");

/** The tab: the head, then every card in the Customize stack. */
function HeatseekerTab({ onCustomizingChange }: { onCustomizingChange?: (on: boolean) => void }) {
  const { layout, ready, set } = useWidgetLayout("heatseeker", DEFAULTS);
  // A link on another tab asked for a card here (the Signals "path" link asks for the path to the close; review of
  // #377): a collapsed card is expanded and scrolled to; a hidden one stays hidden and a line says how to turn it on.
  const notice = useStackReveal("heatseeker", "Heatseeker", layout, ready, set, (id) => { if (id === "odte-forward") openQuickDetails("heat-forward"); });
  // The cards drawn now: the reads only a hidden or collapsed card needs are not asked.
  const drawn = useMemo(() => layout.order.filter((id) => !layout.collapsed.includes(id)), [layout]);
  const [editing, setEditing] = useState(false);
  const onEditing = useCallback((on: boolean) => { setEditing(on); onCustomizingChange?.(on); }, [onCustomizingChange]);
  return (
    <HeatDataProvider drawn={drawn} whole editing={editing}>
      <StackNoticeLine tab="heatseeker" notice={notice} />
      <WidgetStack tab="heatseeker" defaults={DEFAULTS} frames={FRAMES} bare wide={WIDE} spacing="space-y-5" head={<HeatHead inStack />} onEditingChange={onEditing} />
    </HeatDataProvider>
  );
}

/**
 * The whole map as one panel, in the tab's order with no stack (a Workspace board's "0DTE Greek map"). On a board at
 * least 1,100 px wide (owner review 2026-12-20, R-W12: "too wide; stack it so more levels show at once") the price, its
 * three levels and the totals stack in a column on the left, with the level bands under them, and the strike grid
 * takes the rest beside them, so a screenful holds more strikes and their levels; the live and profile sections follow.
 * In a narrower panel: the map first, so the row at the price shows when the panel opens, with a chip in its title row
 * when something about the read is not normal; the header card follows it. Under 900 px the controls are one line.
 */
function HeatWhole({ embedded }: { embedded: boolean }) {
  const { map, symbol } = useHeat();
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [split, setSplit] = useState(false);
  const [narrow, setNarrow] = useState(false);
  // The panel is measured before its map is drawn (in the same frame): the map centres on the price once, in its final box.
  const [measured, setMeasured] = useState(false);
  useLayoutEffect(() => {
    const el = boxRef.current;
    setMeasured(true);
    if (!el || !embedded || typeof ResizeObserver === "undefined") return;
    const measure = () => { const w = el.clientWidth; if (w > 0) { setSplit(w >= 1100); setNarrow(w < 900); } };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [embedded]);
  // With only a few traded strikes the grid is a few rows tall beside a tall column (review of #380: about 350 px of
  // dead board under a three-row grid at 1440 and 1920 px): the map stays stacked then.
  const traded = (map?.strikes ?? []).filter((st) => (st.callVol ?? 0) + (st.putVol ?? 0) > 0 || (st.totalVol ?? 0) > 0).length;
  const useSplit = split && traded >= 10;
  return (
    <div ref={boxRef} className="space-y-4" data-heat-whole={useSplit ? "split" : narrow ? "narrow" : "stack"}>
      <HeatHead embedded={embedded} compact={narrow} oiBelow={!useSplit} />
      {map && measured && useSplit && (
        <div className="space-y-5">
          <div className="grid grid-cols-[minmax(300px,360px)_minmax(0,1fr)] items-start gap-4" data-heat-split="1" data-testid="heat-whole-split">
            <div className="min-w-0 space-y-4">
              <HeatHeaderCard />
              <HeatBandsCard />
            </div>
            <div className="min-w-0">
              <HeatGridCard />
            </div>
          </div>
          <HeatSection group="live" ids={HEAT_SECTIONS.live.cards}>
            <HeatDsfCard />
            <HeatTrackerCard />
          </HeatSection>
          <HeatSection group="profiles" ids={HEAT_SECTIONS.profiles.cards}>
            <HeatProfileCard />
            <HeatStickyCard />
          </HeatSection>
        </div>
      )}
      {map && measured && !useSplit && (
        <div className="space-y-5">
          <MapFirst.Provider value={embedded}><HeatGridCard /></MapFirst.Provider>
          <OiStateBanner oiState={(map.data as any).oiState ?? null} symbol={symbol} />
          <HeatHeaderCard />
          <HeatBandsCard />
          <HeatSection group="live" ids={HEAT_SECTIONS.live.cards}>
            <HeatDsfCard />
            <HeatTrackerCard />
          </HeatSection>
          <HeatSection group="profiles" ids={HEAT_SECTIONS.profiles.cards}>
            <HeatProfileCard />
            <HeatStickyCard />
          </HeatSection>
        </div>
      )}
    </div>
  );
}

/**
 * `symbol`: when given (a Workspace panel, docs/HMDI_FRAMEWORK.md section 7), the map shows that ticker and has no
 * picker of its own. `embedded`: drawn inside a Workspace board, whose header holds the one "Copy for AI". With
 * neither, this is the Heatseeker tab: its cards in the Customize stack.
 */
export default function Heatseeker({ symbol: controlled, embedded = false, onCustomizingChange }: {
  symbol?: string; embedded?: boolean;
  /** The page turns the tab swipe off while customizing. */
  onCustomizingChange?: (on: boolean) => void;
} = {}) {
  if (controlled == null && !embedded) return <HeatseekerTab onCustomizingChange={onCustomizingChange} />;
  return (
    <HeatDataProvider symbol={controlled} drawn={WHOLE} whole>
      <HeatWhole embedded={embedded} />
    </HeatDataProvider>
  );
}


// ─── Sub-components ────────────────────────────────────────────────────────
/** Net DEX label: says when the total covers only part of the open interest. */
function dexStatLabel(
  state: "ok" | "partial" | "unavailable" | undefined,
  cov: { contractsWithDelta: number; contractsMissingDelta: number; oiMissingShare: number | null } | undefined,
): string {
  if (state === "unavailable") return "Net DEX · unavailable (no delta)";
  if (state === "partial" && cov) {
    const share = cov.oiMissingShare != null ? `, ${(cov.oiMissingShare * 100).toFixed(0)}% of OI` : "";
    return `Net DEX · partial (${cov.contractsMissingDelta} of ${cov.contractsWithDelta + cov.contractsMissingDelta} contracts no delta${share})`;
  }
  if (state === "partial") return "Net DEX · partial";
  return "Net DEX";
}

function Stat({ label, value, positive, tag }: { label: string; value: string; positive: boolean | null; tag?: string | null }) {
  // positive === null: missing value, rendered neutral (no up/down colour or arrow). A tag is a short data state
  // ("partial", "no delta", "flat at price"); the sentence behind it is in the card's Details.
  return (
    <div className="min-w-0">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</div>
      <div
        className={`flex items-center gap-1 font-mono text-lg font-semibold tabular-nums ${
          positive == null ? "text-muted-foreground" : positive ? "text-emerald-400" : "text-rose-400"
        }`}
      >
        {positive == null ? null : positive ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
        {value}
      </div>
      {tag ? <div className="font-mono text-[11px] text-amber-300">{tag}</div> : null}
    </div>
  );
}

/** One of the header's three levels: the name (tap for its definition), the price large, and a short source tag. */
function LevelTile({ tone, value, tag, testId, children }: { tone: "emerald" | "amber" | "rose"; value: string; tag?: string | null; testId: string; children: ReactNode }) {
  const cls = tone === "emerald" ? "border-emerald-500/40 text-emerald-400" : tone === "rose" ? "border-rose-500/40 text-rose-400" : "border-amber-500/40 text-amber-400";
  return (
    <div className={`min-w-0 rounded-lg border px-2.5 py-2 ${cls}`} data-testid={testId}>
      <div className="text-[11px] font-semibold uppercase tracking-wider">{children}</div>
      <div className="font-mono text-2xl font-bold tabular-nums text-foreground">{value}</div>
      {tag ? <div className="font-mono text-[11px] text-muted-foreground">{tag}</div> : null}
    </div>
  );
}

// The grid's first pass: the rows the box can show either side of the row at the price, and two more (a phone's box shows
// about 20 rows, so 12 each side; 31 rows were drawn before the rows were made shorter). The spacers for the rest are a
// row's height each (2 px around a 24 px cell, and a 1 px rule).
const firstPassRows = () => Math.min(24, Math.ceil(((typeof window === "undefined" ? 844 : window.innerHeight) * 0.7) / HEAT_ROW_PX / 2) + 2);
const HEAT_ROW_PX = 29;
// The Greek profile chart (GEX bars, DEX, Vanna and Charm lines across strikes). Memoized: while its card is off
// screen it is handed the same props and is not drawn again.
type ProfileProps = { chartData: Array<{ strike: number; gex: number; dex: number | null | undefined; vanna: number; charm: number }>; spot: number; visibleLevels: Array<LockedLevel & { plain: string; side: PlainSide }>; topLanes: { spot: number; levels: number[]; rows: number } };
const GreekProfileChart = memo(function GreekProfileChart({ p }: { p: ProfileProps }) {
  const { chartData, spot, visibleLevels, topLanes } = p;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={chartData} margin={{ top: 14 + topLanes.rows * 13, right: 20, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
        <XAxis
          dataKey="strike"
          type="number"
          domain={["dataMin", "dataMax"]}
          tick={{ fontSize: 11 }}
          tickFormatter={(v) => v.toFixed(0)}
        />
        <YAxis
          yAxisId="left"
          tick={{ fontSize: 10 }}
          tickFormatter={(v) => fmtM(v)}
        />
        <YAxis
          yAxisId="right"
          orientation="right"
          tick={{ fontSize: 10 }}
          tickFormatter={(v) => fmtM(v)}
        />
        <Tooltip
          contentStyle={{
            background: "rgba(15,23,42,0.95)",
            border: "1px solid rgba(148,163,184,0.3)",
            borderRadius: 8,
            fontSize: 12,
          }}
          formatter={(value: any, name) => [fmtM(Number(value)), String(name).toUpperCase()]}
          labelFormatter={(v) => `Strike ${v}`}
        />
        <Legend wrapperStyle={{ fontSize: 11, paddingTop: 4 }} />
        <ReferenceLine
          x={spot}
          yAxisId="left"
          stroke="hsl(var(--primary))"
          strokeWidth={2}
          label={{ value: `PRICE ${spot.toFixed(0)}`, fill: "hsl(var(--primary))", fontSize: 11, fontWeight: 600, position: "top", offset: 4 + topLanes.spot * 13 }}
        />
        {visibleLevels.map((l, li) => (
          <ReferenceLine
            key={l.value}
            x={l.value}
            yAxisId="left"
            stroke={l.side === "up" ? "rgba(16,185,129,0.45)" : l.side === "down" ? "rgba(244,63,94,0.45)" : "rgba(245,158,11,0.45)"}
            strokeDasharray="4 3"
            label={{ value: l.plain, fontSize: 11, fill: "rgba(203,213,225,0.95)", position: "top", offset: 4 + (topLanes.levels[li] ?? 0) * 13 }}
          />
        ))}
        <Bar
          yAxisId="left"
          dataKey="gex"
          name="GEX"
          fill="rgba(16,185,129,0.5)"
          radius={[2, 2, 0, 0]}
          isAnimationActive={false}
        />
        <Line
          yAxisId="right"
          type="monotone"
          dataKey="dex"
          name="DEX"
          stroke="#38bdf8"
          strokeWidth={2}
          dot={false}
          isAnimationActive={false}
        />
        <Line
          yAxisId="right"
          type="monotone"
          dataKey="vanna"
          name="Vanna"
          stroke="#c084fc"
          strokeWidth={2}
          dot={false}
          isAnimationActive={false}
        />
        <Line
          yAxisId="right"
          type="monotone"
          dataKey="charm"
          name="Charm"
          stroke="#fbbf24"
          strokeWidth={2}
          dot={false}
          isAnimationActive={false}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
});

// One strike's row of the Greek heatmap. Memoized: every prop is a value or an object react-query keeps the same
// while it is unchanged (the strike, the saved level), so a draw that changes nothing for this strike skips it.
/** A saved level's name on its strike row (R-W12): the plain name; a tap shows the technical (saved) name in its place,
 *  and a second tap the plain name again. The tap does not open the row's contract chart. */
const LEVEL_CHIP_TONE: Record<PlainSide, string> = {
  up: "bg-emerald-500/20 text-emerald-300",
  down: "bg-rose-500/20 text-rose-300",
  pin: "bg-amber-500/20 text-amber-300",
};
function LevelChip({ plain, technical, side }: { plain: string; technical: string; side: PlainSide }) {
  const [tech, setTech] = useState(false);
  return (
    // Under 1024 px the chip is a 44 px tap target (padding taken back by an equal negative margin, so the row does not
    // grow); a tap on it changes the name and never opens the strike's contract chart (the row's own tap).
    <button
      type="button"
      data-testid="heat-level-chip"
      data-plain={plain}
      data-technical={technical}
      aria-pressed={tech}
      aria-label={tech ? `${technical}, the technical name of ${plain}; tap for the plain name` : `${plain}; tap for its technical name, ${technical}`}
      title={tech ? plain : `Technical name: ${technical}`}
      onClick={(e) => { e.stopPropagation(); setTech((v) => !v); }}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      className="whitespace-nowrap bg-transparent max-lg:relative max-lg:z-[1] max-lg:min-w-[44px] text-left text-[11px] font-semibold leading-[16px] max-lg:-my-[14px] max-lg:py-[14px] [@media(pointer:coarse)]:-my-[14px] [@media(pointer:coarse)]:py-[14px]"
    >
      {/* Only the 16 px label is painted: the tap area round it is clear, so it never covers the strike's own figures. */}
      <span className={`block rounded-sm px-1 underline decoration-dotted underline-offset-2 ${LEVEL_CHIP_TONE[side]}`}>{tech ? technical : plain}</span>
    </button>
  );
}
/** One of the header's levels on its strike: a tap opens what the level is, and never the strike's contract chart. */
function MapLevelChip({ plain, value, side }: { plain: string; value: number; side: PlainSide }) {
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
  return (
    <span onClick={stop} onPointerDown={stop} onKeyDown={stop} className={`inline-block rounded-sm px-1 text-[11px] font-semibold leading-[16px] ${LEVEL_CHIP_TONE[side]}`} data-testid="heat-map-level" data-plain={plain}>
      <DefineLevel label={plain} value={value.toFixed(0)} />
    </span>
  );
}

// The strike grid's columns: Strike, GEX, DEX, Vanna, Charm, OI · Vol. The wide Strike column holds a level's name.
// 92 px only from 768 to 1023 px (an iPad), where the grid now fits its card; elsewhere as before, 150 px.
// Under 640 px of the card's own width screens.css sets the columns instead ("bc-heat-row").
const HEAT_COLS = "grid-cols-[92px_repeat(4,1fr)_96px] lg:grid-cols-[150px_repeat(4,1fr)_112px]";
const HEAT_COLS_WIDE = "grid-cols-[150px_repeat(4,1fr)_96px] lg:grid-cols-[150px_repeat(4,1fr)_112px]";
const HEAT_COLS_TWO = "grid-cols-[240px_repeat(4,1fr)_96px] lg:grid-cols-[272px_repeat(4,1fr)_112px]";
const HEAT_COLS_BY_NAMES = [HEAT_COLS, HEAT_COLS_WIDE, HEAT_COLS_TWO] as const;
/** A level named on its strike row: the header's three (a tap opens what the level is), or a saved level (`technical`: its
 *  saved name, on a tap). Two on one strike are both named. */
type RowMark = { value: number; plain: string; side: PlainSide; technical: string | null };
const HeatRow = memo(function HeatRow({
  s, isSpotRow, names, nameRoom, isSelectedRow, defaultSide, maxAbsGex, maxAbsDex, maxAbsVanna, maxAbsCharm, symbol, expiry, dayKey, onPick,
}: {
  s: Strike; isSpotRow: boolean; nameRoom: 0 | 1 | 2; names: readonly RowMark[] | null; isSelectedRow: boolean; defaultSide: "call" | "put";
  maxAbsGex: number; maxAbsDex: number; maxAbsVanna: number; maxAbsCharm: number;
  symbol: string; expiry: string; dayKey: string; onPick: (strike: number, side: "call" | "put") => void;
}) {
  const handleRowClick = () => onPick(s.strike, defaultSide);
  return (
    <div
      onClick={handleRowClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); handleRowClick(); } }}
      // 29 px on a phone too, not the 44 px the site gives a button there: a strike is one line of a map, the lines touch,
      // and the point is to see many (owner review 2026-12-20, R-W12). The strike opened is named above its chart.
      data-tap-exempt=""
      data-testid={`row-heatmap-${s.strike}`}
      data-spot-row={isSpotRow ? "1" : undefined}
      className={`bc-heat-row grid cursor-pointer ${HEAT_COLS_BY_NAMES[nameRoom]} gap-px border-b border-border/30 py-[2px] transition-colors hover:bg-sky-500/10 ${
        isSelectedRow ? "bg-sky-500/15 ring-1 ring-sky-500/40" : isSpotRow ? "bg-primary/10 ring-1 ring-primary/30" : ""
      }`}
    >
      <div className="bc-heat-strike sticky left-0 z-20 flex items-center gap-1.5 bg-card pr-1 font-mono text-sm leading-[24px] tabular-nums">
        <span className={isSpotRow ? "font-bold text-primary" : ""}>{fmtStrike(s.strike)}</span>
        {/* The at-price mark (the contract chip's dot): a mark, not a word, so the 92 px strike column keeps its height. */}
        {isSpotRow && <span role="img" aria-label="at the price" title="the strike nearest the price" className="h-1.5 w-1.5 shrink-0 rounded-full bg-foreground/80" data-testid="heat-at-price" />}
        {names && (
          <span className="bc-heat-names inline-flex gap-1 whitespace-nowrap" data-testid="heat-row-names">
            {names.map((l) => (l.technical != null ? <LevelChip key={`${l.plain}-${l.value}`} plain={l.plain} technical={l.technical} side={l.side} /> : <MapLevelChip key={l.plain} plain={l.plain} value={l.value} side={l.side} />))}
          </span>
        )}
      </div>
      <GexCell callGex={s.callGex} putGex={s.putGex} max={maxAbsGex} symbol={symbol} strike={s.strike} expiry={expiry} dayKey={dayKey} />
      {s.netDex != null ? <HeatCell value={s.netDex} max={maxAbsDex} /> : <div className="bc-heat-greek flex items-center justify-center font-mono text-[11px] text-muted-foreground" title="no usable delta at this strike">—</div>}
      <HeatCell value={s.netVanna} max={maxAbsVanna} />
      <HeatCell value={s.netCharm} max={maxAbsCharm} />
      <div className="bc-heat-size flex h-[24px] items-center justify-end whitespace-nowrap font-mono text-[11px] text-muted-foreground tabular-nums">
        {fmtM(s.totalOI)} · {fmtM(s.totalVol)}
      </div>
    </div>
  );
});

function HeatCell({ value, max }: { value: number; max: number }) {
  const bg = cellColor(value, max);
  return (
    <div
      className="bc-heat-greek bc-heat-ink flex h-[24px] items-center justify-center rounded-sm font-mono text-[11px] tabular-nums"
      style={{ background: bg }}
      title={fmtM(value)}
    >
      {fmtM(value)}
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// GEX session-baseline tracker (TIER A #4 — intraday GEX delta arrows)
// Captures the first-observed netGex per (symbol, strike, dateKey) and exposes
// a tiny arrow + magnitude readout next to the GEX cell. Module-level so it
// persists across re-renders without needing localStorage (sandbox rule).
// ────────────────────────────────────────────────────────────────────────────
type BaselineKey = string; // `${dateKey}|${symbol}|${expiry}|${strike}`
const gexBaselines = new Map<BaselineKey, { net: number; atMs: number }>();
const BASELINE_MAX = 4000;

function sessionDateKey(): string {
  // ET session date — New York time, YYYY-MM-DD
  const d = new Date();
  // toLocaleDateString with en-CA gives ISO YYYY-MM-DD
  return d.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
}

/** First net GEX this browser saw for (session date, symbol, expiry, strike), with
 *  when it saw it. Per expiry: the same strike on two expiries is two books. The
 *  anchor is "since first view", not the open, unless the app was open at 09:30. */
export function getOrSeedBaseline(symbol: string, strike: number, currentNet: number, expiry: string | null | undefined, nowMs: number = Date.now(), dayKey: string = sessionDateKey()): { net: number; atMs: number } {
  const k = `${dayKey}|${symbol}|${expiry ?? "nearest"}|${strike}`;
  const existing = gexBaselines.get(k);
  if (existing) return existing;
  if (gexBaselines.size >= BASELINE_MAX) gexBaselines.delete(gexBaselines.keys().next().value as string);
  const seeded = { net: currentNet, atMs: nowMs };
  gexBaselines.set(k, seeded);
  return seeded;
}

// GEX cell — GEXbot style split bar: call GEX (green) left of center,
// put GEX (red) right of center, both scaled to the global max absolute GEX.
// Net value printed in the middle so the numeric readout stays glanceable.
// Delta arrow on the right shows session change (TIER A #4).
function GexCell({ callGex, putGex, max, symbol, strike, expiry, dayKey }: { callGex: number; putGex: number; max: number; symbol?: string; strike?: number; expiry?: string | null; dayKey?: string }) {
  const net = callGex - putGex;
  const callPct = max > 0 ? Math.min((callGex / max) * 100, 100) : 0;
  const putPct = max > 0 ? Math.min((putGex / max) * 100, 100) : 0;
  const labelColor = net >= 0 ? "bc-heat-ink-up" : "bc-heat-ink-down";

  // Session baseline (only when we have symbol + strike context)
  let arrow: { dir: "up" | "down" | "flat"; pct: number; since: string } | null = null;
  if (symbol && strike != null) {
    const base = getOrSeedBaseline(symbol, strike, net, expiry, Date.now(), dayKey ?? sessionDateKey());
    const baseline = base.net;
    const since = etTimeLabel(base.atMs);
    const delta = net - baseline;
    const refMag = Math.max(Math.abs(baseline), Math.abs(net), 1);
    const pct = (Math.abs(delta) / refMag) * 100;
    if (pct >= 5) {
      arrow = { dir: delta > 0 ? "up" : "down", pct, since };
    } else {
      arrow = { dir: "flat", pct, since };
    }
  }

  return (
    <div
      className="relative flex h-[24px] items-center justify-center overflow-hidden rounded-sm bg-slate-500/5 font-mono text-[11px] tabular-nums"
      title={`calls +${fmtM(callGex)} · puts -${fmtM(putGex)} · net ${fmtM(net)}${arrow && arrow.dir !== "flat" ? ` · Δ ${arrow.dir === "up" ? "+" : "-"}${arrow.pct.toFixed(0)}% since first view ${arrow.since}` : ""}`}
      data-testid={symbol && strike != null ? `gex-cell-${strike}` : undefined}
    >
      <div
        className="bc-heat-bar-up absolute right-1/2 top-0 h-full"
        style={{ width: `${callPct / 2}%` }}
      />
      <div
        className="bc-heat-bar-down absolute left-1/2 top-0 h-full"
        style={{ width: `${putPct / 2}%` }}
      />
      <div className="absolute left-1/2 top-0 h-full w-px bg-border/60" />
      <span className={`relative z-10 ${labelColor}`}>{fmtM(net)}</span>
      {arrow && arrow.dir !== "flat" && (
        <span
          className={`bc-heat-delta absolute right-1 top-1/2 z-10 -translate-y-1/2 text-[11px] font-semibold ${
            arrow.dir === "up" ? "bc-heat-ink-up" : "bc-heat-ink-down"
          }`}
          aria-label={`gex ${arrow.dir} ${arrow.pct.toFixed(0)} percent since first view ${arrow.since}`}
        >
          {arrow.dir === "up" ? "▲" : "▼"}{arrow.pct.toFixed(0)}
        </span>
      )}
    </div>
  );
}

/** A sticky zone within this many percent of the price is marked "at the price". */
const STICKY_AT_PRICE_PCT = 0.1;
function StickyCard({ zone, spot }: { zone: StickyZone; spot: number }) {
  const above = zone.strike > spot;
  const rankColor =
    zone.rank === 1
      ? "border-orange-500/50 bg-orange-500/10"
      : zone.rank === 2
        ? "border-amber-500/40 bg-amber-500/5"
        : "border-border/50 bg-muted/30";
  return (
    <div className={`rounded-lg border p-4 ${rankColor}`}>
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Badge className="h-6 bg-orange-500/20 font-mono text-sm text-orange-400 hover:bg-orange-500/30">
              #{zone.rank}
            </Badge>
            <span className="font-mono text-xl font-bold tabular-nums">{strikeText(zone.strike)}</span>
            {Math.abs(zone.distancePct) <= STICKY_AT_PRICE_PCT && (
              // A mark, not words (the strike grid's at-price dot): five zones fill the card face's 40 words, and the
              // three words "at the price" took it to 43 whenever a zone sat at the price (pre-market). The words are in
              // the mark's label and title, the zone's line in Details and Copy for AI.
              <span role="img" aria-label="at the price" className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-foreground/10" data-testid="sticky-at-price" title="at the price: within 0.1% of it">
                <span className="h-1.5 w-1.5 rounded-full bg-foreground/75" aria-hidden="true" />
              </span>
            )}
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            {above ? "above" : "below"} price · {zone.distancePct >= 0 ? "+" : ""}
            {zone.distancePct.toFixed(2)}%
          </div>
        </div>
        <div className="text-right">
          <div className="font-mono text-2xl font-bold tabular-nums text-orange-400">
            {zone.score.toFixed(0)}
          </div>
          <div className="text-[11px] text-muted-foreground">SCORE</div>
        </div>
      </div>
      {/* The zone's one-sentence interpretation is in the card's Details (stickyDetails) and the AI text. */}
      <div className="mt-3 space-y-1.5">
        <ScoreBar label="GEX" value={zone.components.gexContribution} color="emerald" />
        <ScoreBar label="OI" value={zone.components.oiContribution} color="sky" />
        <ScoreBar label="Charm" value={zone.components.charmContribution} color="amber" />
      </div>
    </div>
  );
}

function ScoreBar({ label, value, color }: { label: string; value: number; color: "emerald" | "sky" | "amber" }) {
  const bg = color === "emerald" ? "bg-emerald-500" : color === "sky" ? "bg-sky-500" : "bg-amber-500";
  return (
    <div className="flex items-center gap-2 text-[11px]">
      <div className="w-10 font-mono uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
        <div
          className={`absolute inset-y-0 left-0 ${bg}`}
          style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
        />
      </div>
      <div className="w-8 text-right font-mono tabular-nums">{value.toFixed(0)}</div>
    </div>
  );
}