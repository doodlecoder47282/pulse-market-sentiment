import { SlowNote } from "@/components/ui/panel-skeleton";
import { etTimeLabel } from "@shared/etTime";
import { labelLanes } from "@shared/chartLabels";
import EdgeInfo from "@/components/EdgeInfo";
/**
 * Heatseeker.tsx — 0DTE live Greeks heatseeker view.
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

import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import LivenessBadge from "@/components/LivenessBadge";
import DataAgeChip from "@/components/DataAgeChip";
import GammaBasisStamp from "@/components/GammaBasisStamp";
import Killbox from "@/components/Killbox";
import { useMemo, useState, useEffect, useRef } from "react";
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
import { Activity, AlertTriangle, Crosshair, Flame, Target, TrendingDown, TrendingUp } from "lucide-react";
import LiveOdteTracker from "./LiveOdteTracker";
import DepthSkewFlow from "./DepthSkewFlow";
import UnavailablePanel from "./UnavailablePanel";
import OdteContractChart from "./OdteContractChart";
import { friendlyError } from "@/lib/friendlyError";
import PlainRead from "@/components/PlainRead";
import QuickDetails from "@/components/QuickDetails";
import { READ_HEATSEEKER } from "@shared/plainReads";

import { livePoll } from "@/lib/pollInterval";
// Contract snapshot shape from /api/odte-tracker (used to enrich drill-down meta)
interface OdteContract {
  key: string;
  symbol: string;
  strike: number;
  side: "call" | "put";
  expiry: string;
  bid: number | null;
  ask: number | null;
  mid: number | null;
  last: number | null;
  volume: number;
  deltaVol: number;
  openInterest: number;
  notional: number;
  classification: "buy" | "sell" | "neutral";
  distance: number;
  lastTradeTime?: number | null;
}

// ─── User's SPX weekly targets ─────────────────────────────────────────────
// No hard-coded fallback levels: the user's saved levels (server store) are the
// only source; with none saved, no reference lines are drawn.
const LOCKED_LEVELS: Array<{ value: number; label: string; kind: "upside" | "downside" | "pin" | "vomma" }> = [];

// ─── Types matching /api/heatseeker ────────────────────────────────────────
interface Strike {
  strike: number;
  distancePct: number;
  netGex: number;
  callGex: number;
  putGex: number;
  /** null = no usable delta at this strike (missing, not 0). */
  netDex: number | null;
  netVanna: number;
  netCharm: number;
  callOI: number;
  putOI: number;
  totalOI: number;
  callVol: number;
  putVol: number;
  totalVol: number;
  callIV: number | null;
  putIV: number | null;
}

interface StickyZone {
  strike: number;
  distancePct: number;
  score: number;
  rank: number;
  components: { gexContribution: number; oiContribution: number; charmContribution: number };
  interpretation: string;
}

interface HeatseekerData {
  symbol: string;
  spot: number;
  expiry: string;
  dte: number;
  asOf: number;
  strikes: Strike[];
  stickyZones: StickyZone[];
  pivotBands?: PivotBand[];
  /** "unavailable": no chain or expiry; totals are null (render "—", never 0). */
  dataState?: "ok" | "unavailable";
  reason?: string | null;
  totals: {
    netGex: number | null;
    netDex: number | null;
    /** Server heatseeker.ts: "partial" = netDex covers only contracts with a delta. */
    dexState?: "ok" | "partial" | "unavailable";
    dexCoverage?: { contractsWithDelta: number; contractsMissingDelta: number; oiMissingShare: number | null; basis: string };
    netVanna: number | null;
    netCharm: number | null;
    callWall: number | null;
    putWall: number | null;
    zeroGamma: number | null;
    /** Secondary, legacy: cumulative-by-strike sign change (not a flip level). */
    zeroGammaCumulative?: number | null;
    zeroGammaMethod?: "repriced-profile";
    /** Net GEX over the displayed strike window (netGex is the full expiry). */
    netGexWindow?: number | null;
    netGexScope?: "full-expiry-repriced";
    gexAtSpotRepriced?: number | null;
    gexSignAtSpot?: 1 | -1 | null;
    zeroGammaInValley?: boolean;
    exposureConvention?: string;
  };
  /** What the flip was computed from (weight, expiry universe, dealer convention). */
  flipInputs?: { weight: string; universe: string; expiries: string[]; label: string };
  /** Net GEX and flip under alternative dealer-positioning assumptions. */
  dealerSensitivity?: {
    assumption: string;
    conventions: { id: string; label: string; gexAtSpot: number | null; gexSign?: 1 | -1 | null; zeroGamma: number | null }[];
    regimeSignRobust: boolean | null;
    note: string;
  };
  availableExpiries?: { date: string; dte: number }[];
  /** The Signals card's turning point for this expiry, when this expiry is the one behind "Today" or "This week". */
  sharedTurningPoint?: { view: "today" | "week"; value: number; readAtMs: number | null } | null;
  requestedExpiry?: string | null;
  /** Nearest expiry that has not settled; null when the chain read holds none. */
  nearestLiveExpiry?: string | null;
}

// ─── Expiry picker helpers ─────────────────────────────────────────────────
// All math in ET. We don't need second-level precision — these are calendar
// dates used to filter the chain.
function toYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function nextWeekday(from: Date, targetDow: number): Date {
  // targetDow: 0=Sun..6=Sat. Returns the next occurrence on/after `from`.
  const d = new Date(from);
  const cur = d.getDay();
  let delta = (targetDow - cur + 7) % 7;
  if (delta === 0) delta = 0; // include today if it matches
  d.setDate(d.getDate() + delta);
  return d;
}

function monthlyOpex(year: number, month: number): Date {
  // 3rd Friday of (year, month) — month is 0-indexed.
  const first = new Date(year, month, 1);
  const firstFridayOffset = (5 - first.getDay() + 7) % 7;
  return new Date(year, month, 1 + firstFridayOffset + 14);
}

function buildExpiryQuickPicks(today: Date): { label: string; date: string; tag?: string }[] {
  const out: { label: string; date: string; tag?: string }[] = [];
  const t = new Date(today);
  t.setHours(0, 0, 0, 0);

  // 0DTE if today is Mon-Fri
  const dow = t.getDay();
  if (dow >= 1 && dow <= 5) out.push({ label: "Today (0DTE)", date: toYMD(t), tag: "0DTE" });

  // This Friday (skip if today is Friday — already covered as 0DTE)
  const thisFri = nextWeekday(t, 5);
  if (toYMD(thisFri) !== toYMD(t)) out.push({ label: "This Friday", date: toYMD(thisFri) });

  // Next Friday
  const nextFri = new Date(thisFri);
  nextFri.setDate(nextFri.getDate() + 7);
  out.push({ label: "Next Friday", date: toYMD(nextFri) });

  // Monthly OPEX (3rd Fri of current or next month)
  const opexThis = monthlyOpex(t.getFullYear(), t.getMonth());
  if (opexThis.getTime() >= t.getTime()) {
    out.push({ label: `Monthly OPEX · ${opexThis.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`, date: toYMD(opexThis), tag: "OPEX" });
  } else {
    const opexNext = monthlyOpex(t.getFullYear(), t.getMonth() + 1);
    out.push({ label: `Monthly OPEX · ${opexNext.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`, date: toYMD(opexNext), tag: "OPEX" });
  }

  // Dedupe by date
  const seen = new Set<string>();
  return out.filter((e) => (seen.has(e.date) ? false : (seen.add(e.date), true)));
}

// ─── Formatters ────────────────────────────────────────────────────────────
const fmtM = (n: number) => {
  const abs = Math.abs(n);
  if (abs >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return n.toFixed(0);
};
const fmtStrike = (n: number) => n.toFixed(0);

// Map a signed value to a background color. Positive = emerald, negative = rose.
function cellColor(value: number, max: number): string {
  if (max === 0 || !isFinite(value)) return "rgba(100,116,139,0.08)";
  const intensity = Math.min(Math.abs(value) / max, 1);
  const alpha = 0.08 + intensity * 0.75;
  if (value >= 0) return `rgba(16,185,129,${alpha.toFixed(3)})`;
  return `rgba(244,63,94,${alpha.toFixed(3)})`;
}

// ─── Main component ────────────────────────────────────────────────────────

// Preset tickers. SPX/NDX/RUT = cash index (Schwab wants `$SPX` style),
// SPY/QQQ/IWM = the tradeable ETF equivalents. Users can type anything else.
const PRESETS = ["$SPX", "SPY", "QQQ", "IWM", "NDX", "RUT"] as const;

type OiState = { source: "live" | "held" | "none"; sessionDate: string | null; contractsWithOi: number; note: string | null };

// Where the open interest behind every GEX/OI number came from. Schwab posts 0
// SPX OI on weekends; the server holds the last trading day's OI instead.
function OiStateBanner({ oiState, symbol, onSwitch }: { oiState: OiState | null; symbol: string; onSwitch: (s: string) => void }) {
  if (!oiState || oiState.source === "live") return null;
  const held = oiState.source === "held";
  return (
    <div
      role="status"
      data-testid="heatseeker-oi-state"
      className={`flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-xs ${held ? "border-amber-500/40 bg-amber-500/5 text-amber-200" : "border-border/60 bg-muted/20 text-muted-foreground"}`}
    >
      <span className="font-semibold">{held ? `Open interest held from ${oiState.sessionDate}` : "No open interest from Schwab"}</span>
      {oiState.note ? <span>{oiState.note}</span> : null}
      {!held && symbol === "$SPX" ? (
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
  );
}

export default function Heatseeker() {
  const [symbol, setSymbol] = useState("$SPX");
  const [draft, setDraft] = useState("");
  // null = nearest expiry (0DTE behavior). Otherwise YYYY-MM-DD.
  const [pickedExpiry, setPickedExpiry] = useState<string | null>(null);
  const [view, setView] = useState<"live" | "killbox">("live");

  const commitDraft = () => {
    const cleaned = draft.trim().toUpperCase();
    if (!cleaned) return;
    setSymbol(cleaned);
    setDraft("");
  };

  const quickPicks = useMemo(() => buildExpiryQuickPicks(new Date()), []);

  const { data, isLoading, error } = useQuery<HeatseekerData>({
    queryKey: ["/api/heatseeker", symbol, pickedExpiry ?? "nearest"],
    queryFn: async () => {
      const qs = new URLSearchParams({ symbol });
      if (pickedExpiry) qs.set("expiry", pickedExpiry);
      const res = await apiRequest("GET", `/api/heatseeker?${qs.toString()}`);
      return res.json();
    },
    refetchInterval: livePoll(5_000), // 5-second live tick in the session; 5 min when the market is closed
    refetchIntervalInBackground: false,
    staleTime: 4_000,
  });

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

  const viewToggle = (
    <div className="inline-flex rounded-lg border border-border/40 bg-card/40 overflow-hidden">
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

  const header = (
    <div className="flex flex-wrap items-center gap-2">
      {picker}
      {view === "live" && expiryPicker}
      <div className="ml-auto">{viewToggle}</div>
    </div>
  );

  if (view === "killbox") {
    return (
      <div className="space-y-4">
        {header}
        <Killbox symbol={symbol} />
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        {header}
        <SlowNote waitingOn="the Schwab option chain" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-96 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (error || !data || (data as any).error) {
    const msg = friendlyError((data as any)?.message ?? error, "Heatseeker needs the Schwab option chain. Connect Schwab in Settings.");
    return (
      <div className="space-y-4">
        {header}
        <Card className="border-amber-500/30 bg-amber-500/5">
          <CardContent className="flex items-center gap-3 pt-6">
            <AlertTriangle className="h-5 w-5 text-amber-500" />
            <div>
              <div className="font-semibold text-amber-400">Schwab connection needed</div>
              <div className="text-sm text-muted-foreground">{msg}</div>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Server heatseeker.ts: dataState "unavailable" (no chain / no expiry) ships
  // empty strikes and null totals with a reason. Say why instead of drawing an
  // empty grid.
  if (data.dataState === "unavailable" || (data.strikes?.length ?? 0) === 0) {
    return (
      <div className="space-y-4">
        {header}
        <UnavailablePanel
          title={`Heatseeker · ${symbol}`}
          state={data.dataState ?? "no_data"}
          reason={data.reason ?? `no strikes returned for ${symbol}${data.expiry ? ` ${data.expiry}` : ""}`}
          testId="heatseeker-unavailable"
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {header}
      <OiStateBanner oiState={(data as any).oiState ?? null} symbol={symbol} onSwitch={(sym) => setSymbol(sym)} />
      <HeatseekerView data={data} />
    </div>
  );
}

// ─── View (data guaranteed) ────────────────────────────────────────────────
interface ServerLevel {
  id: string;
  value: number;
  label: string;
  kind: "upside" | "downside" | "pin" | "vomma";
  updatedAt: number;
}
interface ServerLevelsResp {
  version: number;
  updatedAt: number;
  levels: ServerLevel[];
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
    setDraft((d) => d.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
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

type PivotBand = {
  center: number;
  low: number;
  high: number;
  role: "pin" | "exhaust-high" | "exhaust-low" | "accelerant" | "flip";
  strength: number;
  freshness: number;
  side: "above" | "below" | "at";
  distancePct: number;
  read: string;
};

const BAND_STYLE: Record<PivotBand["role"], { chip: string; label: string; bar: string }> = {
  "pin":          { chip: "bg-amber-950/60 text-amber-400 border-amber-900",   label: "PIN",       bar: "bg-amber-500" },
  "exhaust-high": { chip: "bg-rose-950/60 text-rose-400 border-rose-900",      label: "EXHAUST",   bar: "bg-rose-500" },
  "exhaust-low":  { chip: "bg-emerald-950/60 text-emerald-400 border-emerald-900", label: "EXHAUST", bar: "bg-emerald-500" },
  "accelerant":   { chip: "bg-fuchsia-950/60 text-fuchsia-400 border-fuchsia-900", label: "ACCEL",  bar: "bg-fuchsia-500" },
  "flip":         { chip: "bg-sky-950/60 text-sky-400 border-sky-900",         label: "FLIP",      bar: "bg-sky-500" },
};

function PivotBandsLadder({ bands, spot, expiry, dte, degraded }: { bands: PivotBand[]; spot: number; expiry: string; dte: number; degraded?: boolean }) {
  if (!bands.length) return null;
  // Insert the spot marker between the bands above and below current price.
  const rows: Array<{ type: "band"; band: PivotBand } | { type: "spot" }> = [];
  let spotInserted = false;
  for (const b of bands) {
    if (!spotInserted && b.center < spot) {
      rows.push({ type: "spot" });
      spotInserted = true;
    }
    rows.push({ type: "band", band: b });
  }
  if (!spotInserted) rows.push({ type: "spot" });

  return (
    <Card data-testid="pivot-bands-card">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Crosshair className="h-4 w-4 text-primary" />
              Pivot Bands · defined levels
              <EdgeInfo id="pivot-bands" />
            </CardTitle>
            <div className="mt-1 text-xs text-muted-foreground">
              {dte === 0 ? "0DTE" : `${dte}DTE`} · {expiry} — weighted centers of gamma, volume, OI and charm. Tight zones, not wide ranges.
            </div>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-1.5">
        {degraded && (
          <div className="rounded border border-amber-900/60 bg-amber-950/30 px-2 py-1.5 text-[11px] text-amber-300/90" data-testid="pivot-bands-degraded">
            greeks and OI are offline (feed idle) — these bands are volume-only estimates. full precision returns when the chain is live.
          </div>
        )}
        {rows.map((r, i) =>
          r.type === "spot" ? (
            <div key={`spot-${i}`} className="flex items-center gap-2 py-0.5" data-testid="pivot-bands-spot">
              <div className="h-px flex-1 bg-primary/40" />
              <span className="font-mono text-[11px] font-bold tracking-widest text-primary">
                SPOT {spot.toFixed(1)}
              </span>
              <div className="h-px flex-1 bg-primary/40" />
            </div>
          ) : (
            <div
              key={r.band.center}
              className="rounded-md border border-border/50 bg-card/60 px-2.5 py-2"
              data-testid={`pivot-band-${r.band.center}`}
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[11px] font-bold tracking-widest ${BAND_STYLE[r.band.role].chip}`}>
                  {BAND_STYLE[r.band.role].label}
                </span>
                <span className="font-mono text-sm font-bold">
                  {r.band.center.toFixed(1)}
                  <span className="ml-2 text-[11px] font-normal text-muted-foreground">
                    {r.band.low.toFixed(1)} – {r.band.high.toFixed(1)}
                  </span>
                </span>
                <span className={`font-mono text-[11px] ${r.band.distancePct > 0 ? "text-emerald-400" : r.band.distancePct < 0 ? "text-rose-400" : "text-muted-foreground"}`}>
                  {r.band.distancePct > 0 ? "+" : ""}{r.band.distancePct.toFixed(2)}%
                </span>
                <span className="ml-auto flex shrink-0 items-center gap-2">
                  <span className="h-1.5 w-12 overflow-hidden rounded-full bg-slate-800" title={`strength ${r.band.strength}/100`}>
                    <span className={`block h-full ${BAND_STYLE[r.band.role].bar}`} style={{ width: `${r.band.strength}%` }} />
                  </span>
                  <span className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                    fresh {r.band.freshness}
                  </span>
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-snug text-slate-400">{r.band.read}</p>
            </div>
          ),
        )}
      </CardContent>
    </Card>
  );
}

function HeatseekerView({ data }: { data: HeatseekerData }) {
  const { strikes, stickyZones, totals, spot, expiry, dte, symbol, asOf } = data;
  const pivotBands = data.pivotBands ?? [];
  // The live 0DTE tracker covers $SPX's nearest expiry only (ATM ±20 strikes).
  const isNearestExpiry = (data.nearestLiveExpiry ?? data.availableExpiries?.[0]?.date ?? expiry) === expiry;

  // Dead-chain guard: overnight (or feed-down) the fresh 0DTE expiry has zero
  // OI and zero volume everywhere, so every exposure and sticky score is 0.
  // Ranking #1-#5 off all-zero inputs is noise dressed as edge — flag it.
  const chainDead = strikes.length > 0 && strikes.every(
    (s) => !s.netGex && !s.totalOI && !s.netCharm && !s.netDex,
  );

  // Drill-down selection: which strike + which side are we viewing as a contract chart?
  const [selected, setSelected] = useState<{ strike: number; side: "call" | "put" } | null>(null);

  // Hide strikes with zero session volume by default — keeps the heatmap focused
  // on strikes that actually traded today. Toggle lets user bring them back.
  const [hideZeroVol, setHideZeroVol] = useState(true);

  // Server-persisted user-editable sticky levels; none saved = none drawn.
  const [editOpen, setEditOpen] = useState(false);
  const { data: serverLevels } = useQuery<ServerLevelsResp>({
    queryKey: ["/api/heatseeker/levels"],
    queryFn: async () => {
      const r = await apiRequest("GET", "/api/heatseeker/levels");
      return r.json();
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  const effectiveLevels = useMemo(() => {
    if (serverLevels?.levels?.length) {
      return serverLevels.levels.map((l) => ({ value: l.value, label: l.label, kind: l.kind }));
    }
    return LOCKED_LEVELS;
  }, [serverLevels]);

  // Snapshot of the live odte-tracker — provides bid/ask/volume/OI/notional per contract key.
  // Separate 4s poll (matches tracker poll cadence). Paused while nothing is selected.
  const { data: odteSnap } = useQuery<{ contracts: OdteContract[]; expiry?: string | null }>({
    queryKey: ["/api/odte-tracker"],
    queryFn: async () => {
      const r = await apiRequest("GET", "/api/odte-tracker");
      return r.json();
    },
    refetchInterval: selected ? 4_000 : false,
    enabled: !!selected,
    staleTime: 3_500,
  });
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
      const isLockedLevel = effectiveLevels.some((l) => Math.abs(l.value - s.strike) < 2.5);
      return hasVolume || isSpotRow || isLockedLevel;
    });
  }, [strikes, hideZeroVol, atmStrike, effectiveLevels]);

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

  const tickTime = etTimeLabel(asOf);

  // Filter locked levels to those visible in the strike window.
  // Locked weekly targets are SPX-specific — skip them for any other symbol.
  const minStrike = Math.min(...strikes.map((s) => s.strike));
  const maxStrike = Math.max(...strikes.map((s) => s.strike));
  const upper = symbol.toUpperCase();
  const isSpx = upper === "$SPX" || upper === "SPX" || upper === "SPXW";
  const visibleLevels = isSpx
    ? effectiveLevels.filter((l) => l.value >= minStrike && l.value <= maxStrike)
    : [];
  // Level names along the top of the Greek profile: names closer than about a label's width share no lane,
  // so "DOWNSIDE" and "DN VOMMA" are stacked instead of printed over each other. The price label is one of them.
  const topLanes = (() => {
    const span = maxStrike - minStrike;
    // The gap is a label's width in strike points: about 80px of text over the plot's width in pixels. The
    // plot is roughly the window less the page gutters and the two axes, so a phone gets a wider gap than a desk.
    const plotPx = Math.max(240, Math.min(typeof window !== "undefined" ? window.innerWidth : 1200, 1500) - 150);
    const lanes = labelLanes([spot, ...visibleLevels.map((l) => l.value)], span > 0 ? span * (80 / plotPx) : 1);
    return { spot: lanes[0] ?? 0, levels: lanes.slice(1), rows: Math.max(0, ...lanes) };
  })();

  return (
    <div className="space-y-5">
      {/* ── Header strip ──────────────────────────────────────────────── */}
      <Card className="border-primary/20 bg-gradient-to-br from-background to-primary/5">
        <CardContent className="pt-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <Flame className="h-7 w-7 text-orange-500" />
              <div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <LivenessBadge feedName="heatseeker" value={spot} stale={(data as any).chainStale ?? null} lastSession={(data as any).chainLastSession ?? null} asOfMs={(data as any).chainAsOfMs ?? null} />
                  <DataAgeChip asOfMs={(data as any).chainAsOfMs ?? null} stale={(data as any).chainStale ?? null} lastSession={(data as any).chainLastSession ?? null} maxAgeMs={(data as any).chainMaxAgeMs ?? null} label="chain" />
                  HEATSEEKER · {symbol} · {dte}DTE · exp {expiry}
                  <EdgeInfo id="heatseeker-map" className="h-6 w-6" />
                </div>
                <GammaBasisStamp oiBasis={(data as any).oiBasis ?? null} weighting={(data as any).weighting ?? null} testId="heatseeker-gamma-basis" className="mt-1" />
                <div className="mt-0.5 font-mono text-2xl font-bold tabular-nums">
                  {Number.isFinite(spot) && spot > 0 ? spot.toFixed(2) : "—"}
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              <Stat
                label={totals.gexSignAtSpot === null && totals.netGex != null ? "Net GEX (full expiry, $ per 1%) · no material γ at spot" : "Net GEX (full expiry, $ per 1%)"}
                value={totals.netGex != null ? fmtM(totals.netGex) : "—"}
                positive={totals.netGex != null ? totals.netGex >= 0 : null}
              />
              <Stat
                label={dexStatLabel(totals.dexState, totals.dexCoverage)}
                value={totals.netDex != null && totals.dexState !== "unavailable" ? fmtM(totals.netDex) : "—"}
                positive={totals.netDex != null && totals.dexState !== "unavailable" ? totals.netDex >= 0 : null}
              />
              <Stat label="Net Vanna ($ per vol pt, ±window)" value={totals.netVanna != null ? fmtM(totals.netVanna) : "—"} positive={totals.netVanna != null ? totals.netVanna >= 0 : null} />
              <Stat label="Net Charm ($ per day, ±window)" value={totals.netCharm != null ? fmtM(totals.netCharm) : "—"} positive={totals.netCharm != null ? totals.netCharm >= 0 : null} />
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {totals.callWall !== null && (
                <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/5 text-emerald-400">
                  {/* Not the Signals "ceiling": this is the largest calming strike at or above the price on open interest, with no distance limit. */}
                  Largest calming level above {totals.callWall.toFixed(0)}
                </Badge>
              )}
              {totals.putWall !== null && (
                <Badge variant="outline" className="border-rose-500/40 bg-rose-500/5 text-rose-400">
                  {/* Not the Signals "floor" (a calming level): this is the strike with the most move-adding positioning at or below the price. */}
                  Largest bigger-swing level below {totals.putWall.toFixed(0)}
                </Badge>
              )}
              {data.sharedTurningPoint ? (
                <Badge
                  variant="outline"
                  className="border-amber-500/40 bg-amber-500/5 text-amber-400"
                  title="The price where dealer hedging switches from calming moves to adding to them, for this expiry. This is the figure the Signals card shows, taken from the same source, so the two tabs give one number."
                  data-testid="heatseeker-shared-turning-point"
                >
                  Turning point {data.sharedTurningPoint.value.toFixed(0)} · same as the Signals card ({data.sharedTurningPoint.view === "week" ? "This week" : "Today"})
                </Badge>
              ) : totals.zeroGamma !== null && (
                <Badge
                  variant="outline"
                  className="border-amber-500/40 bg-amber-500/5 text-amber-400"
                  title="Gamma flip: spot level where net dealer gamma changes sign, with every contract of this expiry re-priced at each hypothetical spot (same definition as the Signals panel)."
                >
                  Turning point on this map {totals.zeroGamma.toFixed(0)}{totals.zeroGammaInValley ? " (flat zone, level approximate)" : ""}
                </Badge>
              )}
              {totals.zeroGammaCumulative != null && (
                <Badge
                  variant="outline"
                  className="border-border/40 text-muted-foreground"
                  title="Secondary reference only: first strike where cumulative per-strike GEX at today's spot changes sign. Not the gamma flip."
                >
                  cum-strike {totals.zeroGammaCumulative.toFixed(0)}
                </Badge>
              )}
              <Badge variant="outline" className="font-mono">last {tickTime}</Badge>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-11 px-3 text-[11px] font-mono uppercase tracking-wider sm:h-6 sm:px-2"
                onClick={() => setEditOpen(true)}
                data-testid="button-edit-levels"
              >
                Edit levels
              </Button>
            </div>
          </div>
          {(data.flipInputs || data.dealerSensitivity) && (
            <div className="mt-3 space-y-1 border-t border-border/30 pt-2 text-[11px] text-muted-foreground" data-testid="heatseeker-flip-inputs">
              {data.flipInputs && (
                <div>
                  Flip and Net GEX inputs: {data.flipInputs.label}. Net GEX covers every strike of this expiry
                  {totals.netGexWindow != null ? ` (displayed window: ${fmtM(totals.netGexWindow)})` : ""}.
                  The dealer gamma structure panel on Signals and the 45-day turning point on the Models pivot chart use every expiry out to 45 days, so theirs is a different level.
                </div>
              )}
              {data.sharedTurningPoint && totals.zeroGamma != null && Math.round(totals.zeroGamma) !== Math.round(data.sharedTurningPoint.value) && (
                <div data-testid="heatseeker-own-turning-point">
                  The header shows the Signals card's turning point. This tab's own separate read of the same expiry works out to {totals.zeroGamma.toFixed(0)}{totals.zeroGammaInValley ? " (flat zone, level approximate)" : ""}.
                </div>
              )}
              {data.dealerSensitivity && data.dealerSensitivity.conventions.length > 0 && (
                <div>
                  Dealer-positioning assumption (Schwab has no open/close or customer-type data):{" "}
                  {data.dealerSensitivity.conventions.map((c, i) => (
                    <span key={c.id}>
                      {i > 0 ? " | " : ""}
                      {c.label}: net GEX {c.gexAtSpot != null ? `${fmtM(c.gexAtSpot)}${c.gexSign == null ? " (no material γ)" : ""}` : "n/a"}, flip {c.zeroGamma != null ? c.zeroGamma.toFixed(0) : "none in range"}
                    </span>
                  ))}
                  .{" "}
                  <span className={data.dealerSensitivity.regimeSignRobust === false ? "text-amber-400" : ""}>
                    {data.dealerSensitivity.note}
                  </span>
                </div>
              )}
            </div>
          )}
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


      {/* ── Heatmap grid ─────────────────────────────────────────────── */}
      {/* what the grid below is, in ordinary words: live view only (the Killbox draws something else) */}
      <PlainRead read={READ_HEATSEEKER} testId="heatseeker-plain" />
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Target className="h-4 w-4 text-primary" />
                Greek Heatmap · strike × metric
              </CardTitle>
              <div className="mt-1 text-xs text-muted-foreground">
                Tap any strike to open the contract chart. Hover GEX cells for call/put split.
              </div>
            </div>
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
              title={hideZeroVol ? "Showing only strikes with session volume" : "Showing all strikes"}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${hideZeroVol ? "bg-emerald-400" : "bg-muted-foreground/50"}`} />
              {hideZeroVol
                ? `traded only${hiddenCount > 0 ? ` · ${hiddenCount} hidden` : ""}`
                : "all strikes"}
            </button>
          </div>
        </CardHeader>
        <CardContent>
          {/* Seen live 2026-11-30: one row per strike made this card 4,900 px tall. It scrolls inside a box that
              opens on the row at the price; the header row stays in view. */}
          <div ref={gridBoxRef} className="relative hscroll-contain hscroll-hint max-h-[70vh] overflow-y-auto" data-testid="heatseeker-grid-box">
            <div className="min-w-[640px]">
              {/* Header row */}
              <div className="sticky top-0 z-20 grid grid-cols-[92px_repeat(4,1fr)_96px] gap-px border-b bg-card pb-1 text-[11px] font-mono uppercase tracking-wider text-muted-foreground">
                <div className="sticky left-0 z-10 bg-card pr-1">Strike</div>
                <div className="text-center">
                  <span className="text-emerald-400">call</span>
                  <span className="mx-1">GEX</span>
                  <span className="text-rose-400">put</span>
                </div>
                <div className="text-center">DEX</div>
                <div className="text-center">Vanna</div>
                <div className="text-center">Charm</div>
                <div className="text-right">OI · Vol</div>
              </div>
              {rows.map((s) => {
                const isSpotRow = s.strike === atmStrike;
                const lockedHit = visibleLevels.find((l) => Math.abs(l.value - s.strike) < 2.5);
                const isSelectedRow = selected != null && selected.strike === s.strike;
                // Default drill-down side: above spot → call, below spot → put
                const defaultSide: "call" | "put" = s.strike >= spot ? "call" : "put";
                const handleRowClick = () => {
                  // Toggle: click same row again to close. Otherwise open with the default side.
                  if (selected && selected.strike === s.strike) setSelected(null);
                  else setSelected({ strike: s.strike, side: defaultSide });
                };
                return (
                  <div
                    key={s.strike}
                    onClick={handleRowClick}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); handleRowClick(); } }}
                    data-testid={`row-heatmap-${s.strike}`}
                    data-spot-row={isSpotRow ? "1" : undefined}
                    className={`grid cursor-pointer grid-cols-[92px_repeat(4,1fr)_96px] gap-px border-b border-border/30 py-1 transition-colors hover:bg-sky-500/10 ${
                      isSelectedRow ? "bg-sky-500/15 ring-1 ring-sky-500/40" : isSpotRow ? "bg-primary/10 ring-1 ring-primary/30" : ""
                    }`}
                  >
                    <div className="sticky left-0 z-10 flex items-center gap-1.5 bg-card pr-1 font-mono text-sm tabular-nums">
                      <span className={isSpotRow ? "font-bold text-primary" : ""}>{fmtStrike(s.strike)}</span>
                      {lockedHit && (
                        <span
                          className={`rounded-sm px-1 text-[11px] font-semibold ${
                            lockedHit.kind === "upside"
                              ? "bg-emerald-500/20 text-emerald-400"
                              : lockedHit.kind === "downside"
                                ? "bg-rose-500/20 text-rose-400"
                                : lockedHit.kind === "vomma"
                                  ? "bg-violet-500/20 text-violet-400"
                                  : "bg-amber-500/20 text-amber-400"
                          }`}
                        >
                          {lockedHit.label}
                        </span>
                      )}
                    </div>
                    <GexCell callGex={s.callGex} putGex={s.putGex} max={maxAbsGex} symbol={symbol} strike={s.strike} expiry={expiry} />
                    {s.netDex != null ? <HeatCell value={s.netDex} max={maxAbsDex} /> : <div className="flex items-center justify-center font-mono text-[11px] text-muted-foreground" title="no usable delta at this strike">—</div>}
                    <HeatCell value={s.netVanna} max={maxAbsVanna} />
                    <HeatCell value={s.netCharm} max={maxAbsCharm} />
                    <div className="text-right font-mono text-[11px] text-muted-foreground tabular-nums">
                      {fmtM(s.totalOI)} · {fmtM(s.totalVol)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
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
              <div className="rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-400">
                {trackerCovers
                  ? <>Strike {selected.strike.toFixed(0)} is outside the tracker’s ATM ±20 window — live tick history
                    will begin collecting once price drifts into range. Quote snapshot still reflects the current chain.</>
                  : <>Strike {selected.strike.toFixed(0)} is not in the 0DTE tracker (it covers $SPX nearest expiry only). Quote snapshot still reflects the current chain.</>}
              </div>
            )}
          </div>
        );
      })()}

      {/* Below the strike map everything is one tap away (closed sections do not mount, so their own requests
          wait until opened). */}
      {pivotBands.length > 0 && (
        <QuickDetails id="heat-levels" startClosed label="level bands for this expiry">
          <PivotBandsLadder bands={pivotBands} spot={spot} expiry={expiry} dte={dte} degraded={chainDead} />
        </QuickDetails>
      )}

      <QuickDetails id="heat-live" startClosed label="depth, skew and flow by strike, and the contract tracker">
        {/* ── Depth · Skew · Flow — 3 synchronized real-time views ─────── */}
        <DepthSkewFlow symbol={symbol} expiry={isNearestExpiry ? null : expiry} />

        {/* ── Live 0DTE tracker ───────── */}
        <LiveOdteTracker />
      </QuickDetails>

      <QuickDetails id="heat-profiles" startClosed label="exposure curves across price, and the strikes ranked by how strongly they hold">
      {/* ── Greek profile curves ──────────────────────────────────────── */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Activity className="h-4 w-4 text-primary" />
            Greek Profile · exposures across strikes
            <EdgeInfo id="greek-profile" />
          </CardTitle>
          <div className="text-xs text-muted-foreground">
            GEX bars (left, $ per 1% move) · DEX/Vanna/Charm (right). Dashed = locked targets · solid = spot.
          </div>
        </CardHeader>
        <CardContent>
          {chainDead ? (
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-xs text-muted-foreground" data-testid="greek-profile-empty">
              <Activity className="h-5 w-5 opacity-60" />
              <div className="font-mono text-amber-400/90">chain empty — no OI or volume posted for {expiry} yet</div>
              <div>exposures populate once today's session prints · nothing to read overnight</div>
            </div>
          ) : (
          <div className="h-[300px] w-full sm:h-[380px]">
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
                  label={{ value: `SPOT ${spot.toFixed(0)}`, fill: "hsl(var(--primary))", fontSize: 11, fontWeight: 600, position: "top", offset: 4 + topLanes.spot * 13 }}
                />
                {visibleLevels.map((l, li) => (
                  <ReferenceLine
                    key={l.value}
                    x={l.value}
                    yAxisId="left"
                    stroke={
                      l.kind === "upside"
                        ? "rgba(16,185,129,0.45)"
                        : l.kind === "downside"
                          ? "rgba(244,63,94,0.45)"
                          : l.kind === "vomma"
                            ? "rgba(139,92,246,0.45)"
                            : "rgba(245,158,11,0.45)"
                    }
                    strokeDasharray="4 3"
                    label={{ value: l.label, fontSize: 11, fill: "rgba(203,213,225,0.95)", position: "top", offset: 4 + (topLanes.levels[li] ?? 0) * 13 }}
                  />
                ))}
                <Bar
                  yAxisId="left"
                  dataKey="gex"
                  name="GEX"
                  fill="rgba(16,185,129,0.5)"
                  radius={[2, 2, 0, 0]}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="dex"
                  name="DEX"
                  stroke="#38bdf8"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="vanna"
                  name="Vanna"
                  stroke="#c084fc"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="charm"
                  name="Charm"
                  stroke="#fbbf24"
                  strokeWidth={2}
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          )}
        </CardContent>
      </Card>

      {/* ── Sticky zone leaderboard ───────────────────────────────────── */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Flame className="h-4 w-4 text-orange-500" />
            Sticky Zones · top 5 ranked by composite score
            <EdgeInfo id="sticky-zones" />
          </CardTitle>
          <div className="text-xs text-muted-foreground">
            Score = 50% |GEX| + 30% OI density + 20% charm acceleration.
            Higher rank = largest exposure concentration.
          </div>
        </CardHeader>
        <CardContent>
          {chainDead ? (
            <div className="flex flex-col items-center justify-center gap-2 py-10 text-xs text-muted-foreground" data-testid="sticky-zones-empty">
              <Flame className="h-5 w-5 opacity-60" />
              <div className="font-mono text-amber-400/90">no rankable zones — chain has zero GEX, OI, and charm right now</div>
              <div>scores return when {expiry} posts OI (morning) or live volume · a rank built on zeros is not edge</div>
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {stickyZones.map((z) => (
                <StickyCard key={z.strike} zone={z} spot={spot} />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      </QuickDetails>
    </div>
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

function Stat({ label, value, positive }: { label: string; value: string; positive: boolean | null }) {
  // positive === null: missing value, rendered neutral (no up/down colour or arrow).
  return (
    <div>
      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</div>
      <div
        className={`flex items-center gap-1 font-mono text-lg font-semibold tabular-nums ${
          positive == null ? "text-muted-foreground" : positive ? "text-emerald-400" : "text-rose-400"
        }`}
      >
        {positive == null ? null : positive ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
        {value}
      </div>
    </div>
  );
}

function HeatCell({ value, max }: { value: number; max: number }) {
  const bg = cellColor(value, max);
  return (
    <div
      className="flex items-center justify-center rounded-sm px-2 py-1 font-mono text-[11px] tabular-nums"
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
export function getOrSeedBaseline(symbol: string, strike: number, currentNet: number, expiry: string | null | undefined, nowMs: number = Date.now()): { net: number; atMs: number } {
  const k = `${sessionDateKey()}|${symbol}|${expiry ?? "nearest"}|${strike}`;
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
function GexCell({ callGex, putGex, max, symbol, strike, expiry }: { callGex: number; putGex: number; max: number; symbol?: string; strike?: number; expiry?: string | null }) {
  const net = callGex - putGex;
  const callPct = max > 0 ? Math.min((callGex / max) * 100, 100) : 0;
  const putPct = max > 0 ? Math.min((putGex / max) * 100, 100) : 0;
  const labelColor = net >= 0 ? "text-emerald-300" : "text-rose-300";

  // Session baseline (only when we have symbol + strike context)
  let arrow: { dir: "up" | "down" | "flat"; pct: number; since: string } | null = null;
  if (symbol && strike != null) {
    const base = getOrSeedBaseline(symbol, strike, net, expiry);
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
      className="relative flex h-7 items-center justify-center overflow-hidden rounded-sm bg-slate-500/5 font-mono text-[11px] tabular-nums"
      title={`calls +${fmtM(callGex)} · puts -${fmtM(putGex)} · net ${fmtM(net)}${arrow && arrow.dir !== "flat" ? ` · Δ ${arrow.dir === "up" ? "+" : "-"}${arrow.pct.toFixed(0)}% since first view ${arrow.since}` : ""}`}
      data-testid={symbol && strike != null ? `gex-cell-${strike}` : undefined}
    >
      <div
        className="absolute right-1/2 top-0 h-full bg-emerald-500/55"
        style={{ width: `${callPct / 2}%` }}
      />
      <div
        className="absolute left-1/2 top-0 h-full bg-rose-500/55"
        style={{ width: `${putPct / 2}%` }}
      />
      <div className="absolute left-1/2 top-0 h-full w-px bg-border/60" />
      <span className={`relative z-10 ${labelColor}`}>{fmtM(net)}</span>
      {arrow && arrow.dir !== "flat" && (
        <span
          className={`absolute right-1 top-1/2 z-10 -translate-y-1/2 text-[11px] font-semibold ${
            arrow.dir === "up" ? "text-emerald-400" : "text-rose-400"
          }`}
          aria-label={`gex ${arrow.dir} ${arrow.pct.toFixed(0)} percent since first view ${arrow.since}`}
        >
          {arrow.dir === "up" ? "▲" : "▼"}{arrow.pct.toFixed(0)}
        </span>
      )}
    </div>
  );
}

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
            <span className="font-mono text-xl font-bold tabular-nums">{zone.strike.toFixed(0)}</span>
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            {above ? "above" : "below"} spot · {zone.distancePct >= 0 ? "+" : ""}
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
      <p className="mt-3 text-xs leading-relaxed text-foreground/80">{zone.interpretation}</p>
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
