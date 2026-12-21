import EdgeInfo from "@/components/EdgeInfo";
import { etTimeLabel } from "@shared/etTime";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Flame, Activity, AlertTriangle } from "lucide-react";

import DataStateChip from "@/components/DataStateChip";
import ThermalSurface from "@/components/ThermalSurface";
// three.js is fetched only when the 3D view opens.
const ThermalSurface3D = lazy(() => import("@/components/ThermalSurface3D"));
function canWebGL(): boolean {
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; }
}

type Cell = {
  expIdx: number; strikeIdx: number;
  expiry: string; dte: number; strike: number;
  exposure: number;
  gex: number; vanna: number; charm: number; vomma: number; zomma: number;
  callOI: number; putOI: number;
  callVolume?: number; putVolume?: number;
  /** Per-side split of the selected greek (newer servers). exposure = callExposure + putExposure
   *  when both priced; null = that side had open interest but no usable IV (unknown, not zero). */
  callExposure?: number | null; putExposure?: number | null; callUnpricedOI?: number; putUnpricedOI?: number;
};
type ThermalResp = {
  symbol: string;
  asOf: number;
  spot: number;
  greek: "gex" | "vanna" | "charm" | "vomma" | "zomma";
  weightMode: string;
  strikes: number[];
  expiries: Array<{ label: string; dte: number; maxAbs?: number }>;
  cells: Cell[];
  maxAbs: number;
  strikeTotals: Array<{ strike: number; total: number; totalAbs: number }>;
  levels: { callWall: number | null; putWall: number | null; gammaFlip: number | null };
  /** Method and assumptions (server/thermalHeatmap.ts). Older servers omit it. */
  method?: {
    position: string;
    positionAsOf: string;
    dealerSignNote: string;
    r: number;
    q: number;
    units: Record<string, string>;
    contractsUsed: number;
    contractsWithoutOI: number;
    contractsSettled: number;
    contractsNoSigma: number;
  };
  dataState?: "ok" | "no_iv" | "empty";
  reason?: string | null;
  chain?: { asOfMs: number | null; ageMs: number | null; servedFromCache: boolean; stale: boolean; staleReason: string | null; lastSession?: boolean; maxAgeMs?: number | null };
  /** live = Schwab OI; held = last trading day's saved OI (Schwab posts 0 SPX OI on weekends). */
  oiState?: { source: "live" | "held" | "none"; sessionDate: string | null; contractsWithOi: number; note: string | null } | null;
  source: string;
};

type Greek = "gex" | "vanna" | "charm" | "vomma" | "zomma";
const GREEKS: Array<{ key: Greek; label: string; desc: string; unit: string }> = [
  { key: "gex", label: "GEX", desc: "Dealer gamma: $ of delta hedge per 1% move", unit: "$ delta hedge per 1% spot move" },
  { key: "vanna", label: "Vanna", desc: "Dealer delta change per +1 vol point", unit: "$ delta hedge per +1 vol point" },
  { key: "charm", label: "Charm", desc: "Dealer delta change over one day", unit: "$ delta hedge over 1 day" },
  { key: "vomma", label: "Vomma", desc: "Dealer vega change per +1 vol point", unit: "$ vega per +1 vol point" },
  { key: "zomma", label: "Zomma", desc: "GEX change per +1 vol point", unit: "$ GEX per +1 vol point" },
];

// Diverging colour: positive = emerald, negative = rose. The fill stops at half strength so the white number in
// every cell keeps at least 4.5:1 against it on the dark ground (the old full-strength cells measured 2.3:1).
function colorFor(exposure: number, maxAbs: number): string {
  if (!maxAbs || Math.abs(exposure) < 1e-9) return "rgba(148,163,184,0.06)";
  const t = Math.min(1, Math.abs(exposure) / maxAbs);
  // eased so mid values still show
  const alpha = 0.1 + Math.pow(t, 0.55) * 0.4;
  return exposure >= 0 ? `rgba(16, 185, 129, ${alpha})` : `rgba(244, 63, 94, ${alpha})`;
}

// Batcave's amber (--primary, 38 92% 55%): the marker for the cells and levels that matter most.
const AMBER = "rgb(246, 168, 35)";
const AMBER_INK = "rgb(23, 16, 4)";
const MAP_FONT = "13px ui-monospace, monospace";
const TAG_FONT = "600 13px ui-sans-serif, system-ui, sans-serif";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-12-18" reads "Dec 18"; anything else is shown as it came. */
function expiryLabel(label: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(label);
  if (!m) return label;
  const month = MONTHS[Number(m[2]) - 1];
  return month ? `${month} ${Number(m[3])}` : label;
}
/** Strikes and walls keep a half-dollar strike as it is (612.5); the turning point is a whole number. */
function fmtLevel(n: number, digits = 2): string {
  return n.toLocaleString("en-US", { maximumFractionDigits: digits });
}
function tile(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  if (typeof (ctx as any).roundRect === "function") (ctx as any).roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

// Compact in-cell dollar label: +$15.1M / -$530.9K / -$1.2B
function fmtCell(n: number): string {
  const abs = Math.abs(n);
  const sign = n >= 0 ? "+" : "-";
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(0)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}

function fmtNum(n: number): string {
  // Dollar-prefixed like the cells (fmtCell) so the tooltip reads in the same unit.
  const sign = n < 0 ? "-" : "";
  const abs = Math.abs(n);
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}k`;
  return `${sign}$${abs.toFixed(1)}`;
}

export default function ThermalHeatmap() {
  const [greek, setGreek] = useState<Greek>("gex");
  const [symbol, setSymbol] = useState("$SPX");
  // Weekend/holiday: Schwab posts 0 $SPX open interest, so every SPX cell is $0
  // and the map draws flat. Show SPY (its OI is posted) and say so; once the
  // user taps back to $SPX, stay there.
  const [spxPinned, setSpxPinned] = useState(false);
  const [autoSwitched, setAutoSwitched] = useState(false);
  // per-date: each expiry column normalizes to its own max, so every date lights
  // up green at its hottest strike and shades out from there. global: one scale
  // across the whole grid (near-dated OI dominates and far dates look dead).
  const [scaleMode, setScaleMode] = useState<"per-date" | "global">("per-date");
  // grid: the strike x expiry table with the dollar in every cell; surface: the
  // same numbers as a 3D height field on one scale (ThermalSurface.tsx).
  const [viewMode, setViewMode] = useState<"grid" | "3d" | "surface">("grid");
  const webgl = useMemo(() => canWebGL(), []);
  const [hover, setHover] = useState<Cell | null>(null);
  const [showTable, setShowTable] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // apiRequest, NOT raw fetch — raw fetch bypasses the deploy proxy and 404s on the hosted app
  const fetchThermal = async (g: Greek): Promise<ThermalResp> => {
    const r = await apiRequest("GET", `/api/heatmap/thermal?symbol=${encodeURIComponent(symbol)}&greek=${g}`);
    return r.json();
  };
  const { data: raw, isLoading, error } = useQuery<ThermalResp>({
    queryKey: ["/api/heatmap/thermal", symbol, greek],
    queryFn: () => fetchThermal(greek),
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
  // The calming level above, the swing level below and the turning point are read from the gamma map (the server sends them with GEX only). On any
  // other Greek the same three are drawn from the gamma read of the same symbol, so the levels do not vanish.
  const { data: gexRaw, isError: gexFailed } = useQuery<ThermalResp>({
    queryKey: ["/api/heatmap/thermal", symbol, "gex"],
    queryFn: () => fetchThermal("gex"),
    enabled: greek !== "gex",
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
  // A failed gamma read drops the levels (and the legend says so) instead of leaving old ones on a fresh map.
  const levels = greek === "gex" ? raw?.levels ?? null : gexRaw && raw && !gexFailed && gexRaw.symbol === raw.symbol ? gexRaw.levels : null;
  const levelsMissing = greek !== "gex" && !!raw && !levels;

  // Layout constants: every cell carries its dollar value in 13 px text (the framework's floor), so the map reads
  // without a hover. The right margin holds the level tags.
  const rowH = 26;
  const marginTop = 58;
  const marginLeft = 64;
  const marginRight = 172;
  const marginBottom = 24;

  // Drop strikes where every expiry is dead (far-OTM zero rows were 60% of
  // the grid — all signal lives near spot). Keep a small context window
  // around spot regardless so the price line always has a home.
  const view = useMemo(() => {
    if (!raw) return null;
    const rowHasSignal = new Array<boolean>(raw.strikes.length).fill(false);
    for (const c of raw.cells) {
      if (Math.abs(c.exposure) > 1e-9) rowHasSignal[c.strikeIdx] = true;
    }
    const spotIdx = raw.strikes.findIndex((s) => s >= raw.spot);
    const keep: number[] = [];
    for (let i = 0; i < raw.strikes.length; i++) {
      const nearSpot = spotIdx >= 0 && Math.abs(i - spotIdx) <= 2;
      if (rowHasSignal[i] || nearSpot) keep.push(i);
    }
    if (keep.length === 0 || keep.length === raw.strikes.length) return raw;
    const remap = new Map<number, number>();
    keep.forEach((oldIdx, newIdx) => remap.set(oldIdx, newIdx));
    return {
      ...raw,
      strikes: keep.map((i) => raw.strikes[i]),
      cells: raw.cells
        .filter((c) => remap.has(c.strikeIdx))
        .map((c) => ({ ...c, strikeIdx: remap.get(c.strikeIdx)! })),
    };
  }, [raw]);
  const data = view;
  const canPlot = !!data && !error && data.dataState === "ok" && data.cells.length > 0 && data.maxAbs > 0;
  // All-$0 map: an "ok" chain with no exposure, or the server's "empty" (no OI) state.
  const allZero = !!data && !error && (data.dataState === "ok" || data.dataState === "empty" || !data.dataState) && !(data.maxAbs > 0);
  useEffect(() => {
    if (symbol === "$SPX" && !spxPinned && raw?.oiState?.source === "none") {
      setSymbol("SPY");
      setAutoSwitched(true);
    }
  }, [raw, symbol, spxPinned]);
  useEffect(() => { setHover(null); }, [raw, greek]);

  // Max |exposure| per expiry column — drives per-date shading
  const colMax = useMemo(() => {
    if (!data) return [] as number[];
    const m = new Array<number>(data.expiries.length).fill(0);
    for (const c of data.cells) {
      const a = Math.abs(c.exposure);
      if (a > m[c.expIdx]) m[c.expIdx] = a;
    }
    return m;
  }, [data]);

  // Signed total per expiry column, printed under its date.
  const colNet = useMemo(() => {
    if (!data) return [] as Array<number | null>;
    // null = no priced cell in that expiry (unknown, not zero): the header says "not priced", never "+$0".
    const m = new Array<number | null>(data.expiries.length).fill(null);
    for (const c of data.cells) m[c.expIdx] = (m[c.expIdx] ?? 0) + c.exposure;
    return m;
  }, [data]);

  const grid = useMemo(() => {
    if (!data) return null;
    const nStrikes = data.strikes.length;
    const nExps = data.expiries.length;
    if (!nStrikes || !nExps) return null;
    const height = marginTop + nStrikes * rowH + marginBottom;
    const cellW = 84;
    const width = marginLeft + nExps * cellW + marginRight;
    return { height, width, cellW, nStrikes, nExps };
  }, [data]);

  // Open the scroll box on the current price (strikes run high to low down the canvas).
  const boxRef = useRef<HTMLDivElement | null>(null);
  const centredFor = useRef<string | null>(null);
  useEffect(() => {
    const box = boxRef.current;
    if (!box || !data || !grid || viewMode !== "grid") return;
    const key = `${data.symbol ?? ""}|${grid.nStrikes}`;
    if (centredFor.current === key) return; // once per symbol and strike set: never fight the reader's own scrolling
    const spotIdx = data.strikes.findIndex((k) => k >= data.spot);
    if (spotIdx < 0) return;
    const y = marginTop + (grid.nStrikes - 1 - spotIdx) * rowH + rowH / 2;
    // After the canvas has been sized by the drawing effect below.
    const id = requestAnimationFrame(() => { box.scrollTop = Math.max(0, y - box.clientHeight / 2); centredFor.current = key; });
    return () => cancelAnimationFrame(id);
  }, [data, grid, viewMode]);

  useEffect(() => {
    if (!data || !grid || viewMode !== "grid") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = grid.width * dpr;
    canvas.height = grid.height * dpr;
    canvas.style.width = grid.width + "px";
    canvas.style.height = grid.height + "px";
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, grid.width, grid.height);

    const gridRight = marginLeft + grid.nExps * grid.cellW;

    // The largest cell on the map, and the largest in each expiry: the two markers that replace a colour hunt.
    let extreme: Cell | null = null;
    const colTop = new Array<Cell | null>(grid.nExps).fill(null);
    for (const c of data.cells) {
      if (Math.abs(c.exposure) < 1e-9) continue;
      if (!extreme || Math.abs(c.exposure) > Math.abs(extreme.exposure)) extreme = c;
      const top = colTop[c.expIdx];
      if (!top || Math.abs(c.exposure) > Math.abs(top.exposure)) colTop[c.expIdx] = c;
    }

    // Cells: a tile per strike and expiry with its dollar value inside
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const c of data.cells) {
      const x = marginLeft + c.expIdx * grid.cellW;
      // strikes are ascending low→high; flip so high strikes on top
      const yIdx = grid.nStrikes - 1 - c.strikeIdx;
      const y = marginTop + yIdx * rowH;
      const norm = scaleMode === "per-date" ? (colMax[c.expIdx] || data.maxAbs) : data.maxAbs;
      const isExtreme = extreme != null && c === extreme;
      const isColTop = !isExtreme && colTop[c.expIdx] === c;
      tile(ctx, x + 1.5, y + 1.5, grid.cellW - 3, rowH - 3, 5);
      ctx.fillStyle = isExtreme ? AMBER : colorFor(c.exposure, norm);
      ctx.fill();
      if (isColTop) {
        tile(ctx, x + 2.25, y + 2.25, grid.cellW - 4.5, rowH - 4.5, 4.5);
        ctx.strokeStyle = AMBER;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      // In-cell value — the number IS the map on touch devices (no hover)
      if (Math.abs(c.exposure) >= 1e-9) {
        ctx.font = isExtreme || isColTop ? `bold ${MAP_FONT}` : MAP_FONT;
        ctx.fillStyle = isExtreme ? AMBER_INK : "rgba(255,255,255,0.96)";
        ctx.fillText(fmtCell(c.exposure), x + grid.cellW / 2, y + rowH / 2 + 0.5);
      }
    }

    // Rows run high strike (top) to low strike (bottom); a level between two
    // strikes is drawn between their rows, not snapped to the next strike.
    const yOfLevel = (level: number): number | null => {
      const ks = data.strikes;
      if (!ks.length || level < ks[0] || level > ks[ks.length - 1]) return null;
      let i = 0;
      while (i < ks.length - 1 && ks[i + 1] < level) i++;
      const lo = ks[i], hi = ks[Math.min(i + 1, ks.length - 1)];
      const f = hi > lo ? (level - lo) / (hi - lo) : 0;
      const rowCenter = (idx: number) => marginTop + (grid.nStrikes - 1 - idx) * rowH + rowH / 2;
      return rowCenter(i) + f * (rowCenter(Math.min(i + 1, ks.length - 1)) - rowCenter(i));
    };

    // Levels: a line across the map at the level's own height and a plain-words tag beside it. Amber for the three
    // read from the gamma map, white dashes for the price. The names are Heatseeker's, not the Signals card's: this
    // map's lower level is the strike with the most negative total (moves grow there), the opposite kind of level
    // from the Signals floor (shared/levelGlossary.ts, "LARGEST BIGGER-SWING LEVEL BELOW"), so it is never called
    // a floor here.
    type Tag = { y: number; text: string; kind: "edge" | "key" | "price" };
    const tags: Tag[] = [];
    // edge: a wall is always a strike, so its line sits on that row's outer edge (the upper level above its row, the lower
    // below it) and never runs through the row's own numbers.
    const addLevel = (level: number | null | undefined, name: string, kind: Tag["kind"], edge = 0, digits = 2) => {
      if (level == null || !Number.isFinite(level)) return;
      const at = yOfLevel(level);
      if (at == null) return;
      const y = at + edge * (rowH / 2);
      ctx.strokeStyle = kind === "price" ? "rgba(255,255,255,0.85)" : AMBER;
      ctx.lineWidth = kind === "key" ? 2 : 1.5;
      ctx.setLineDash(kind === "price" ? [5, 4] : []);
      ctx.beginPath();
      ctx.moveTo(marginLeft, y);
      ctx.lineTo(gridRight, y);
      ctx.stroke();
      ctx.setLineDash([]);
      tags.push({ y, text: `${name} ${fmtLevel(level, digits)}`, kind });
    };
    addLevel(levels?.callWall, "Calming above", "edge", -1);
    addLevel(levels?.gammaFlip, "Turning point", "key", 0, 0);
    addLevel(levels?.putWall, "Swing below", "edge", 1);
    addLevel(data.spot, "Price", "price", 0, 0);
    // Tags that would sit on top of each other are spread apart; each line stays at its true height.
    tags.sort((a, b) => a.y - b.y);
    const tagH = 22;
    const tagYs = tags.map((t) => t.y);
    for (let i = 1; i < tagYs.length; i++) if (tagYs[i] - tagYs[i - 1] < tagH + 2) tagYs[i] = tagYs[i - 1] + tagH + 2;
    // ...and kept inside the canvas: a cluster in the lowest rows is pushed back up from the bottom edge.
    let floorY = grid.height - tagH / 2 - 1;
    for (let i = tagYs.length - 1; i >= 0; i--) { if (tagYs[i] > floorY) tagYs[i] = floorY; floorY = tagYs[i] - (tagH + 2); }
    ctx.font = TAG_FONT;
    ctx.textAlign = "left";
    tags.forEach((t, i) => {
      const w = Math.min(marginRight - 12, ctx.measureText(t.text).width + 18);
      const x = gridRight + 8, y = tagYs[i] - tagH / 2;
      tile(ctx, x, y, w, tagH, tagH / 2);
      if (t.kind === "edge") {
        ctx.fillStyle = "rgba(246, 168, 35, 0.12)";
        ctx.fill();
        ctx.strokeStyle = AMBER;
        ctx.lineWidth = 1;
        ctx.stroke();
      } else {
        ctx.fillStyle = t.kind === "key" ? AMBER : "rgba(255,255,255,0.95)";
        ctx.fill();
      }
      ctx.fillStyle = t.kind === "edge" ? AMBER : AMBER_INK;
      ctx.fillText(t.text, x + 9, tagYs[i] + 0.5, marginRight - 30);
    });

    // Strike labels (Y axis — every row; every 2nd beyond 40 strikes)
    const strikeStep = grid.nStrikes > 40 ? 2 : 1;
    ctx.fillStyle = "rgba(226,232,240,0.9)";
    ctx.font = MAP_FONT;
    ctx.textAlign = "right";
    for (let i = 0; i < grid.nStrikes; i++) {
      if (i % strikeStep !== 0) continue;
      const strike = data.strikes[i];
      const yIdx = grid.nStrikes - 1 - i;
      const y = marginTop + yIdx * rowH + rowH / 2 + 0.5;
      ctx.fillText(fmtLevel(strike), marginLeft - 8, y);
    }

    // Expiry headers (X axis): the date, and under it the column's signed total.
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    for (let j = 0; j < grid.nExps; j++) {
      const exp = data.expiries[j];
      const x = marginLeft + j * grid.cellW + grid.cellW / 2;
      ctx.font = `bold ${MAP_FONT}`;
      ctx.fillStyle = "rgba(241,245,249,0.95)";
      ctx.fillText(expiryLabel(exp.label), x, marginTop - 26);
      const net = colNet[j];
      ctx.font = MAP_FONT;
      ctx.fillStyle = net == null ? "rgba(203,213,225,0.9)" : net >= 0 ? "rgb(110, 231, 183)" : "rgb(253, 164, 175)";
      ctx.fillText(net == null ? "not priced" : fmtCell(net), x, marginTop - 9, grid.cellW - 4);
    }

    // Title band
    ctx.fillStyle = "rgba(203,213,225,0.9)";
    ctx.font = MAP_FONT;
    ctx.textAlign = "left";
    ctx.fillText(`${greek.toUpperCase()} by strike and expiry · ${scaleMode === "per-date" ? "each date shaded to its own max" : "one scale"} · open interest only`, marginLeft, marginTop - 44);
  }, [data, grid, greek, scaleMode, colMax, colNet, levels, viewMode]);

  // Hover handler
  function onMove(ev: React.MouseEvent<HTMLCanvasElement>) {
    if (!data || !grid) return;
    const rect = ev.currentTarget.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;
    if (x < marginLeft || x > marginLeft + grid.nExps * grid.cellW || y < marginTop || y > marginTop + grid.nStrikes * rowH) {
      setHover(null); return;
    }
    const ei = Math.floor((x - marginLeft) / grid.cellW);
    const yIdx = Math.floor((y - marginTop) / rowH);
    const si = grid.nStrikes - 1 - yIdx;
    const cell = data.cells.find(c => c.expIdx === ei && c.strikeIdx === si);
    setHover(cell || null);
  }

  return (
    <div data-testid="thermal-heatmap" className="relative rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <Flame className="w-4 h-4 text-amber-400" />
          <div className="text-foreground font-semibold text-sm tracking-wide">Thermal · dealer exposure map</div>
          <EdgeInfo id="thermal-heatmap" />
        </div>
        <div className="flex flex-wrap items-center gap-1" data-testid="thermal-greek-selector">
          {(["grid", "3d", "surface"] as const).map(m => (
            <button
              key={m}
              data-testid={`thermal-view-${m}`}
              aria-pressed={viewMode === m}
              onClick={() => setViewMode(m)}
              className={`min-h-[44px] px-2 py-0.5 text-xs rounded font-mono uppercase tracking-wider transition text-foreground ${
                viewMode === m
                  ? "bg-primary/15 border border-primary"
                  : "border border-border"
              }`}
              disabled={m === "3d" && !webgl}
              title={m === "grid" ? "Strike x expiry table with the dollar value in every cell" : m === "3d" ? (webgl ? "Interactive 3D: drag to rotate, pinch to zoom, call/put/net layers" : "WebGL is not available on this device; use 2.5D") : "Projected surface with rotate/tilt sliders (works without WebGL)"}
            >
              {m === "grid" ? "grid" : m === "3d" ? "3D" : "2.5D"}
            </button>
          ))}
          <span className="mx-1 h-3 w-px bg-slate-700" />
          {(["per-date", "global"] as const).map(m => (
            <button
              key={m}
              data-testid={`thermal-scale-${m}`}
              aria-pressed={scaleMode === m}
              disabled={viewMode !== "grid"}
              onClick={() => setScaleMode(m)}
              className={`min-h-[44px] px-2 py-0.5 text-xs rounded font-mono uppercase tracking-wider transition text-foreground disabled:opacity-50 ${
                scaleMode === m
                  ? "bg-primary/15 border border-primary"
                  : "border border-border"
              }`}
              title={m === "per-date" ? "Each expiry date normalizes to its own max — hottest strike lights up green, shading out within that date" : "One scale across the whole grid"}
            >
              {m}
            </button>
          ))}
          <span className="mx-1 h-3 w-px bg-slate-700" />
          {GREEKS.map(g => (
            <button
              key={g.key}
              data-testid={`thermal-greek-${g.key}`}
              aria-pressed={greek === g.key}
              onClick={() => setGreek(g.key)}
              className={`min-h-[44px] px-2 py-0.5 text-xs rounded font-mono uppercase tracking-wider transition text-foreground ${
                greek === g.key
                  ? "bg-primary/15 border border-primary"
                  : "border border-border"
              }`}
              title={g.desc}
            >
              {g.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading && (
        <div data-testid="thermal-heatmap-loading" className="text-slate-400 text-xs py-8 text-center">loading chain…</div>
      )}
      {error && (
        <div data-testid="thermal-heatmap-error" className="text-rose-300 text-xs py-4 flex items-center gap-2">
          <AlertTriangle className="w-3.5 h-3.5" /> heatmap unavailable — {String((error as Error).message)}
        </div>
      )}
      {symbol !== "$SPX" ? (
        <div role="status" data-testid="thermal-symbol-note" className="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-xs text-amber-200">
          <span className="font-semibold">Showing {symbol}</span>
          <span>{autoSwitched ? "Schwab has no $SPX open interest until the next session posts it, so the $SPX map would be flat." : "Chosen by you."}</span>
          <button type="button" onClick={() => { setSpxPinned(true); setAutoSwitched(false); setSymbol("$SPX"); }} className="min-h-[36px] rounded-md border border-slate-500 px-3 text-slate-100 hover:bg-slate-700/40" data-testid="thermal-back-spx">Back to $SPX</button>
        </div>
      ) : null}
      {data?.oiState && data.oiState.source === "held" ? (
        <div role="status" data-testid="thermal-oi-state" className="mb-3 rounded-md border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-xs text-amber-200">
          <span className="font-semibold">Open interest held from {data.oiState.sessionDate}</span>
          {data.oiState.note ? <span> · {data.oiState.note}</span> : null}
        </div>
      ) : null}
      {allZero ? (
        <div role="status" data-testid="thermal-oi-state" className="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-slate-600/60 px-3 py-3 text-xs text-slate-300">
          <span className="font-semibold">Every {symbol} cell is $0: no open interest from Schwab.</span>
          <span>{data?.oiState?.note ?? "Exposure is open-interest weighted; with zero open interest there is nothing to draw."}</span>
          {symbol === "$SPX" ? (
            <button type="button" onClick={() => setSymbol("SPY")} className="min-h-[36px] rounded-md border border-slate-500 px-3 text-slate-100 hover:bg-slate-700/40" data-testid="thermal-switch-spy">View SPY (OI posted)</button>
          ) : null}
        </div>
      ) : null}
      {data?.method && data.method.contractsNoSigma > 0 && canPlot && (
        <p role="status" className="mb-3 text-sm text-foreground" data-testid="thermal-partial-coverage">
          Partial exposure: {data.method.contractsNoSigma} contracts have no usable implied volatility and are excluded.
          Missing-only cells are omitted, not priced at zero. Totals cover priced contracts only.
        </p>
      )}
      {canPlot && data && grid && viewMode === "surface" && (
        <ThermalSurface data={data} greek={greek} />
      )}
      {canPlot && data && grid && viewMode === "3d" && (
        <Suspense fallback={<div className="py-8 text-center text-xs text-slate-400" data-testid="thermal-surface3d-loading">loading 3D view…</div>}>
          <ThermalSurface3D data={data} greek={greek} unit={GREEKS.find(g => g.key === greek)?.unit} />
        </Suspense>
      )}
      {canPlot && data && grid && viewMode === "grid" && (
        // Seen live 2026-11-30: this grid was 6,010 px tall (one 20 px row per strike). It now scrolls inside a box
        // that opens on the current price; the tap readout names the date and strike of any cell.
        <div className="relative">
        <div ref={boxRef} className="hscroll-contain max-h-[70vh] overflow-y-auto rounded-md bg-slate-950" data-testid="thermal-heatmap-box">
          <canvas
            ref={canvasRef}
            onMouseMove={onMove}
            onClick={onMove}
            onMouseLeave={() => setHover(null)}
            data-testid="thermal-heatmap-canvas"
            role="img"
            aria-label={`${greek.toUpperCase()} exposure grid by strike and expiry, with the price${levels ? ", the calming level above, the turning point and the swing level below" : ""} marked. Exact values are available in the data table below.`}
            className="cursor-crosshair"
          />
        </div>
          {/* Outside the scroll box, so the readout stays at the top right of the visible grid however far it is scrolled. */}
          {hover && (
            <div
              data-testid="thermal-heatmap-tooltip"
              className="absolute top-2 right-2 bg-slate-950/95 border border-slate-700 rounded px-3 py-2 text-xs font-mono text-slate-200 pointer-events-none min-w-[180px]"
            >
              <div className="text-slate-400 text-[11px] mb-1">{hover.expiry} · {hover.dte}d</div>
              <div className="text-slate-100 font-semibold">strike {hover.strike}</div>
              <div className={`mt-1 ${hover.exposure >= 0 ? "text-emerald-300" : "text-rose-300"}`}>
                {greek}: {fmtNum(hover.exposure)}
              </div>
              {colMax[hover.expIdx] > 0 && (
                <div className="text-[11px] text-slate-400">
                  {((Math.abs(hover.exposure) / colMax[hover.expIdx]) * 100).toFixed(0)}% of this date's max
                </div>
              )}
              <div className="text-[11px] text-slate-500 mt-1">OI c/{hover.callOI} p/{hover.putOI}</div>
              {(hover.callVolume != null || hover.putVolume != null) && (
                <div className="text-[11px] text-slate-500">traded today c/{hover.callVolume ?? "n/a"} p/{hover.putVolume ?? "n/a"} (not in exposure)</div>
              )}
            </div>
          )}
        </div>
      )}

      {data && data.dataState && data.dataState !== "ok" && !allZero && (
        <div role="status" className="mt-2 flex items-center gap-2 text-sm text-foreground" data-testid="thermal-heatmap-state">
          <AlertTriangle className="w-3.5 h-3.5" />
          {data.dataState === "no_iv" ? "Exposure cannot be priced: " : "Nothing to show: "}{data.reason ?? data.dataState}
        </div>
      )}

      {canPlot && data && (
        <details className="mt-3 text-xs text-foreground" onToggle={e => setShowTable(e.currentTarget.open)} data-testid="thermal-data-table">
          <summary className="cursor-pointer min-h-[44px] py-3">Read exact {greek.toUpperCase()} values</summary>
          {showTable && <div className="max-h-80 overflow-auto">
            <table className="w-full text-left tabular-nums">
              <caption className="text-left pb-2">{GREEKS.find(g => g.key === greek)?.unit}. Signed model exposure, not observed dealer inventory.</caption>
              <thead><tr><th scope="col">Expiry</th><th scope="col">Strike</th><th scope="col">Exposure ($)</th><th scope="col">Call OI</th><th scope="col">Put OI</th></tr></thead>
              <tbody>{data.cells.map(c => <tr key={`${c.expIdx}-${c.strikeIdx}`} className="border-t border-border">
                <td className="py-2 pr-2">{c.expiry}</td><td className="pr-2">{c.strike}</td>
                <td className="pr-2">{c.exposure.toLocaleString(undefined, { maximumFractionDigits: 2 })}</td><td className="pr-2">{c.callOI}</td><td>{c.putOI}</td>
              </tr>)}</tbody>
            </table>
          </div>}
        </details>
      )}

      {data && (
        <div className="mt-3 space-y-1.5 text-xs leading-relaxed font-mono text-muted-foreground" data-testid="thermal-heatmap-legend">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-emerald-500/70" /> positive {greek.toUpperCase()} exposure (model)</span>
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-rose-500/70" /> negative {greek.toUpperCase()} exposure (model)</span>
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm border-2 border-primary" /> largest in each date</span>
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-primary" /> largest on the map</span>
              <span>total under each date</span>
              {levels?.callWall != null && <span className="text-primary">calming above {fmtLevel(levels.callWall)}</span>}
              {levels?.gammaFlip != null && <span className="text-primary">turning point {fmtLevel(levels.gammaFlip, 0)}</span>}
              {levels?.putWall != null && <span className="text-primary">swing below {fmtLevel(levels.putWall)}</span>}
              {levels ? <span data-testid="thermal-levels-basis">this map's own levels (its 12 nearest expiries{greek !== "gex" ? ", read from the gamma view" : ""}); other tabs name their own view</span> : null}
              {levelsMissing ? <span role="status" data-testid="thermal-levels-missing">levels not read: the gamma view did not answer</span> : null}
            </div>
            <div className="flex items-center gap-2">
              {data.chain && data.chain.asOfMs != null ? (
                <DataStateChip state={data.chain.lastSession ? "last_session" : data.chain.stale ? "stale" : "ok"} reason={data.chain.staleReason} asOf={data.chain.asOfMs} source="Schwab" showAge testId="thermal-chain-age" />
              ) : (
                <span className="flex items-center gap-1"><Activity className="w-3 h-3" /> {etTimeLabel(data.asOf)}</span>
              )}
            </div>
          </div>
          <div data-testid="thermal-heatmap-method">
            {GREEKS.find((g) => g.key === greek)?.unit} · reported open interest, not intraday inventory, marked with the supplied spot and volatility
            {data.method ? ` · assumed r ${(data.method.r * 100).toFixed(1)}% q ${(data.method.q * 100).toFixed(1)}% · ${data.method.contractsUsed} contracts priced` : ""}
            {data.method && data.method.contractsNoSigma > 0 ? `, ${data.method.contractsNoSigma} without an implied vol` : ""}
          </div>
          <div>
            Dealer side is assumed (long every call, short every put), not observed. A heuristic read of positioning, not a forecast or advice.
          </div>
        </div>
      )}
    </div>
  );
}
