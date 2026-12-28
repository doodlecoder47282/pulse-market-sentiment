// client/src/components/chartOverlays.tsx
//
// The price chart's overlays (HMDI-4): whale alert markers from the whale alert record and off-exchange levels by source,
// each with its own toggle, for the Chart tab's chart (ChartPanel) and the Workspace's price chart panels. The rules
// and every sentence are in shared/chartOverlays.ts. The data is what the terminal already reads:
//   - /api/active-flow (whale alerts and FINRA's inferred levels), the same query the Active Flow section uses, so one
//     fetch serves both;
//   - /api/offexchange/levels (the Schwab sample), the same query the off-exchange card uses.
// A switched-off overlay makes no request. The toggles are kept in this browser (localStorage, every read and write in
// try/catch); a browser that refuses storage gets the defaults (all on) each time.
import { useMemo, useRef, useSyncExternalStore, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useActiveFlow } from "./ActiveFlowSection";
import { isIndexSymbol, WINDOW_DAYS } from "@shared/activeFlow";
import {
  DEFAULT_OVERLAY_PREFS, FLOW_MARKER_HOW, LEVEL_HOW, OVERLAY_KEYS, OVERLAY_NAMES, OVERLAY_PREFS_KEY, finraLines, flowMarkerLine, flowMarkerRule, parseOverlayPrefs,
  schwabLines, selectFlowMarkers, mergeFlowAlerts, sinceCursor, WHALE_SINCE_POLL_MS,
  type FlowAlertIn, type WhaleSinceReply, type FlowMarker, type FlowMarkerSelection, type LevelLine, type OffExchangeViewLike, type OverlayKey, type OverlayPrefs, type SourceState,
} from "@shared/chartOverlays";
import type { OverlayReport } from "./LightweightCandlestick";

// ── The toggles, one store for every chart on the page ──────────────────────────────────────────────────────────
let prefs: OverlayPrefs | null = null;
const listeners = new Set<() => void>();
function readPrefs(): OverlayPrefs {
  if (prefs) return prefs;
  let raw: string | null = null;
  try { raw = window.localStorage.getItem(OVERLAY_PREFS_KEY); } catch { raw = null; }
  prefs = parseOverlayPrefs(raw);
  return prefs;
}
function writePrefs(next: OverlayPrefs) {
  prefs = next;
  try { window.localStorage.setItem(OVERLAY_PREFS_KEY, JSON.stringify(next)); } catch { /* kept for this page only */ }
  listeners.forEach((l) => l());
}
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };
const serverPrefs = () => DEFAULT_OVERLAY_PREFS as OverlayPrefs;

export function useOverlayPrefs(): [OverlayPrefs, (k: OverlayKey) => void] {
  const p = useSyncExternalStore(subscribe, readPrefs, serverPrefs);
  return [p, (k: OverlayKey) => { const cur = readPrefs(); writePrefs({ ...cur, [k]: !cur[k] }); }];
}

export interface ChartOverlays {
  prefs: OverlayPrefs;
  toggle: (k: OverlayKey) => void;
  /** What the chart draws (empty for an overlay that is off). */
  markers: FlowMarker[];
  lines: LevelLine[];
  sel: FlowMarkerSelection;
  states: Record<OverlayKey, SourceState>;
  sample: boolean;
  /** Every Details and Copy-for-AI sentence about the overlays. */
  details: (symbol: string, rep: OverlayReport | null) => string[];
  /** One line for Copy for AI's read. */
  summary: string;
}

const OFF: SourceState = { kind: "none", chip: null, text: "" };

/**
 * The overlays for `symbol` on a chart of these candles. `active`: the chart is drawn (the lightweight engine, the
 * price view, on screen); when false nothing is fetched.
 */
export function useChartOverlays(symbol: string, candles: ReadonlyArray<{ t: number }>, active: boolean): ChartOverlays {
  const [p, toggle] = useOverlayPrefs();
  const index = isIndexSymbol(symbol);
  const af = useActiveFlow(symbol, { enabled: active && (p.flow || p.finra) });
  const off = useQuery<OffExchangeViewLike>({
    queryKey: ["/api/offexchange/levels", symbol],
    queryFn: async () => (await apiRequest("GET", `/api/offexchange/levels?symbol=${encodeURIComponent(symbol)}&days=30`)).json(),
    enabled: active && p.schwab && !!symbol && !index,
    refetchInterval: 60_000,
    staleTime: 15_000,
    retry: false,
  });
  const times = useMemo(() => candles.map((c) => c.t), [candles]);
  const r = af.data;
  const baseAlerts = useMemo<FlowAlertIn[]>(() => (r?.whales.alerts ?? []).map((a) => ({ id: a.id, occ: a.occ, type: a.type, strike: a.strike, expiry: a.expiry, detectedAt: a.detectedAt, premium: a.premium })), [r]);
  // Alerts newer than that read, from the alert record alone (R-W11: a marker within a minute of the scan that flags
  // it). Asked only while the session is open, the markers are on and the ticker is scanned; never on the sample edition.
  const cursor = useRef(0);
  cursor.current = r ? sinceCursor(baseAlerts, r.readAtMs) : 0;
  const since = useQuery<WhaleSinceReply>({
    queryKey: ["/api/whales/since", symbol],
    queryFn: async () => (await apiRequest("GET", `/api/whales/since?symbol=${encodeURIComponent(symbol)}&after=${cursor.current}`)).json(),
    enabled: active && p.flow && !!symbol && !!r && r.sessionOpen && !r.sample && r.whales.state !== "not_scanned" && r.whales.state !== "not_read",
    refetchInterval: WHALE_SINCE_POLL_MS,
    staleTime: 5_000,
    retry: false,
  });
  const newer = r && r.sessionOpen && !r.sample ? since.data?.alerts : null;
  const sel = useMemo(() => selectFlowMarkers(mergeFlowAlerts(baseAlerts, newer), times, undefined, { capped: !!r?.whales.capped }), [baseAlerts, newer, r, times]);

  const flowState: SourceState = !r
    ? af.isError ? { kind: "not_read", chip: "not read", text: `${OVERLAY_NAMES.flow}: not read (the request to this server failed).` } : { kind: "reading", chip: "reading", text: `${OVERLAY_NAMES.flow}: reading.` }
    : r.whales.state === "not_read" ? { kind: "not_read", chip: "not read", text: `${OVERLAY_NAMES.flow}: not read (${r.whales.reason ?? "no reason given"}).` }
    : r.whales.state === "not_scanned" ? { kind: "not_scanned", chip: "not scanned", text: `${OVERLAY_NAMES.flow}: not read; ${r.symbol} is not on the whale scan list.` }
    : sel.inWindow === 0 ? { kind: "none", chip: "none", text: `${OVERLAY_NAMES.flow}: none in this chart's window (n=${sel.total} whale alerts in the last ${WINDOW_DAYS} days).` }
    : { kind: "drawn", chip: null, text: flowMarkerRule(sel, WINDOW_DAYS) };
  const finra = index ? { lines: [], state: { kind: "not_applicable", chip: "not for an index", text: `${OVERLAY_NAMES.finra}: not drawn; an index has no share volume.` } as SourceState } : finraLines(r?.darkPool, { failed: af.isError });
  const schwab = index ? { lines: [], state: { kind: "not_applicable", chip: "not for an index", text: `${OVERLAY_NAMES.schwab}: not drawn; an index has no off-exchange stock trades.` } as SourceState } : schwabLines(off.data, { failed: off.isError });
  const states: Record<OverlayKey, SourceState> = { flow: p.flow ? flowState : OFF, finra: p.finra ? finra.state : OFF, schwab: p.schwab ? schwab.state : OFF };
  const markers = p.flow ? sel.shown : [];
  const lines = useMemo(() => [...(p.finra ? finra.lines : []), ...(p.schwab ? schwab.lines : [])],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [p.finra, p.schwab, r, off.data, index]);
  const sample = !!r?.sample;

  const details = (sym: string, rep: OverlayReport | null): string[] => {
    const out: string[] = [];
    // A marker named in Details carries its expiry with the year (the chart label's "Dec 14" is written out).
    const labelOf = new Map<string, string>([...sel.shown.map((m) => [m.key, flowMarkerLine(m)] as const), ...lines.map((l) => [l.key, l.label] as const)]);
    if (sample) out.push("Sample data: the whale alerts and FINRA levels here are the sample edition's, made up around its own prices. Not real trades.");
    for (const k of OVERLAY_KEYS) out.push(p[k] ? states[k].text : `${OVERLAY_NAMES[k]}: switched off.`);
    if (p.flow) { out.push(FLOW_MARKER_HOW); for (const m of markers) out.push(`${sym} ${flowMarkerLine(m)}.`); }
    if (p.finra || p.schwab) { out.push(...LEVEL_HOW); for (const l of lines) out.push(l.note); }
    if (rep?.droppedMarkerLabels.length) out.push(`Marker labels with no room on the chart (the markers are drawn): ${rep.droppedMarkerLabels.map((k) => labelOf.get(k) ?? k).join("; ")}.`);
    if (rep?.droppedLevelLabels.length) out.push(`Level labels with no room on the chart (the lines are drawn): ${rep.droppedLevelLabels.map((k) => labelOf.get(k) ?? k).join("; ")}.`);
    if (rep?.offChart.length) out.push(`Outside this chart's price range, not drawn: ${rep.offChart.map((k) => labelOf.get(k) ?? k).join("; ")}.`);
    out.push("Each overlay has its own switch; the switches are kept in this browser.");
    return out;
  };
  const summary = [p.flow ? `${markers.length} whale alert marker${markers.length === 1 ? "" : "s"} drawn of ${sel.inWindow}${sel.complete ? "" : " read"} in the window` : null,
    p.finra ? `${finra.lines.length} FINRA off-exchange volume level${finra.lines.length === 1 ? "" : "s"}` : null,
    p.schwab ? `${schwab.lines.length} Schwab off-exchange trades level${schwab.lines.length === 1 ? "" : "s"}` : null].filter(Boolean).join("; ") || "every overlay switched off";
  return { prefs: p, toggle, markers, lines, sel, states, sample, details, summary };
}

function Swatch({ k, on }: { k: OverlayKey; on: boolean }) {
  const dim = on ? "" : "opacity-40 grayscale";
  if (k === "flow") {
    return (
      <span className={`inline-flex items-center gap-0.5 ${dim}`} aria-hidden="true">
        <span className="h-2 w-2 rotate-45 border border-[#0b1220] bg-[rgb(var(--bc-call))]" />
        <span className="h-2 w-2 rotate-45 border border-[#0b1220] bg-[rgb(var(--bc-put))]" />
      </span>
    );
  }
  return <span className={`inline-block w-4 border-t-2 ${k === "finra" ? "border-dashed border-[#cbd5e1]" : "border-dotted border-[#f0abfc]"} ${dim}`} aria-hidden="true" />;
}

/**
 * One switch per overlay, each with its swatch, so the row is the legend too. 44 px under 1024 px. A switched-on
 * overlay with nothing drawn says why in a short chip (none, not read, too few, reading, not for an index).
 */
/** Short switch names for a narrow board panel, so the three sit on one row (the full name is the switch's title and spoken name). */
const SHORT_NAMES: Record<OverlayKey, string> = { flow: "Whales", finra: "FINRA", schwab: "Schwab" };

export function OverlayToggles({ ov, testId, compact = null, extra = null }: { /** One more switch, for a chart that has it (the Workspace's level bands). */ extra?: ReactNode;  ov: ChartOverlays; testId: string; /** A board panel under 1024 px: short names so the three switches sit on one row and the chart keeps its height; a tablet has room for each one's state too, and a phone still says "not read" (a failed read never looks like a good one). Nothing scrolls sideways: on a very narrow panel they wrap. */ compact?: "phone" | "tablet" | null }) {
  return (
    <div role="group" aria-label="Chart overlays" className={`flex flex-wrap items-center ${compact === "phone" ? "gap-1" : "gap-1.5"}`} data-testid={testId} data-overlay-legend="1" data-bc-image-controls="">
      {OVERLAY_KEYS.map((k) => {
        const on = ov.prefs[k], st = ov.states[k];
        return (
          <button
            key={k} type="button" aria-pressed={on} onClick={() => ov.toggle(k)}
            data-testid={`overlay-toggle-${k}`} data-on={on ? "1" : "0"} data-state={on ? st.kind : "off"}
            title={on ? st.text : `${OVERLAY_NAMES[k]}: switched off`}
            aria-label={compact ? `${OVERLAY_NAMES[k]}${!on ? ", off" : st.chip ? `, ${st.chip}` : ""}` : undefined}
            className={`inline-flex min-h-[44px] max-w-full ${compact === "phone" ? "!px-2" : ""} items-center gap-1.5 rounded-md border px-2.5 text-left text-[13px] transition lg:min-h-[32px] ${on ? "border-border/70 bg-background/40 text-foreground" : "border-border/40 text-muted-foreground"}`}
          >
            <Swatch k={k} on={on} />
            {/* One text, so a narrow panel wraps it as a line rather than squeezing a chip. */}
            <span className="min-w-0" data-testid={`overlay-label-${k}`}>{`${compact ? SHORT_NAMES[k] : OVERLAY_NAMES[k]}${!on ? " · off" : st.chip && (compact !== "phone" || st.kind === "not_read") ? ` · ${st.chip}` : ""}`}</span>
          </button>
        );
      })}
      {extra}
    </div>
  );
}
