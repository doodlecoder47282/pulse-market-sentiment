// Flow summary (Workspace panel; owner review, Dec 20, 2026, R-W9: "a map of flow: where to find it, which kinds,
// grouped into one summary for the ticker in view"). Six kinds of flow the terminal reads for the board ticker, one
// tile each: the count, its dollars with the call and put split where the kind has sides, and a jump to the panel
// that shows it. The words and the rule are in shared/flowSummary.ts. It makes no request of its own kind: the three
// reads are the ones Active flow, Big orders and Net premium make, under the same query keys, so a board that holds
// those panels fetches each once. No option chain is read here.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { livePoll } from "@/lib/pollInterval";
import CardDetails from "@/components/CardDetails";
import ErrorBoundary from "@/components/ErrorBoundary";
import { useActiveFlow } from "@/components/ActiveFlowSection";
import { useBigOrders } from "@/components/flow/BigOrders";
import { scrollWhenReady } from "@/lib/contractIntent";
import { etTimeLabel } from "@shared/etTime";
import { fullDate } from "@shared/fullDate";
import { etDate } from "@shared/exchangeCalendar";
import { FLOW_KIND_PANEL, flowSummary, flowSummaryLines, missingLine, type FlowSummaryRow } from "@shared/flowSummary";
import type { NetPremiumResponse } from "@shared/netPremium";
import { Chip, PanelFrame, PanelImageButton, usePanelVisible, type PanelProps } from "./panelKit";

/** Where a tile jumps: the kind's section inside a panel on this board, else its own panel, else the panel that also shows it. */
function targetsOf(r: FlowSummaryRow): string[] {
  const p = FLOW_KIND_PANEL[r.kind];
  const panel = (key: string) => `[data-testid="ws-panel"][data-panel-key="${key}"]`;
  const out: string[] = [];
  if (p.section) out.push(`[data-testid="ws-panel"] [data-testid="${p.section}"]`);
  out.push(panel(p.key));
  if (p.alt) out.push(panel(p.alt));
  // On a fixed tab (no board): the section itself where the page has it.
  if (p.section) out.push(`[data-testid="${p.section}"]`);
  return out;
}

const SIDE_INK: Record<string, string> = { calls: "rgb(var(--bc-call))", puts: "rgb(var(--bc-put))", even: "hsl(var(--muted-foreground))" };

function Tile({ r, id, onMissing }: { r: FlowSummaryRow; id: string; onMissing: (r: FlowSummaryRow) => void }) {
  const quiet = r.state !== "ok";
  const go = () => {
    const found = targetsOf(r).some((s) => !!document.querySelector(s));
    if (found) scrollWhenReady(targetsOf(r), 2000, true); else onMissing(r);
  };
  return (
    <button type="button" onClick={go} data-testid={`${id}-tile-${r.kind}`} data-state={r.state} data-side={r.side ?? ""}
      aria-label={`${r.name}: ${r.figure}${r.note ? `, ${r.note}` : ""}. Open ${r.panelTitle}.`}
      className="group relative flex h-[110px] min-w-0 flex-col lg:h-[124px] items-start gap-0.5 3xl:gap-0 overflow-hidden rounded-lg border border-border/50 bg-background/40 px-3 py-1.5 text-left transition hover:border-foreground/30 hover:bg-foreground/[0.04] focus:outline-none focus-visible:ring-1 focus-visible:ring-foreground/50">
      {/* The side that holds more premium, as a hairline in the call or put ink; the note says it in words. */}
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[3px]" style={{ background: r.side ? SIDE_INK[r.side] : "transparent", opacity: 0.85 }} />
      <span className="flex w-full items-center justify-between gap-2">
        <span className="whitespace-nowrap text-[13px] font-medium leading-5 text-muted-foreground">{r.name}</span>
        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60 transition group-hover:text-foreground" aria-hidden="true" />
      </span>
      <span className={`whitespace-nowrap font-mono tabular-nums leading-6 ${quiet ? "text-[14px] text-muted-foreground" : "text-[20px] font-semibold text-foreground"}`}>{r.figure}</span>
      {/* Up to three short lines, one under the other, so every tile is the same height at every width. */}
      <span className="flex flex-col text-[13px] leading-4 text-muted-foreground">
        {r.noteLines.map((l, i) => <span key={i} className="whitespace-nowrap">{l}</span>)}
      </span>
    </button>
  );
}

function FlowSummaryInner({ ticker, instanceId, size, aiTab = "Workspace" }: PanelProps & { aiTab?: string }) {
  const symbol = (ticker || "SPY").toUpperCase();
  const [frameRef, visible] = usePanelVisible<HTMLElement>();
  const active = useActiveFlow(symbol, { enabled: visible });
  const big = useBigOrders(symbol, { enabled: visible });
  const net = useQuery<NetPremiumResponse>({
    queryKey: ["/api/net-premium", symbol, "1D"],
    queryFn: async () => (await apiRequest("GET", `/api/net-premium?symbol=${encodeURIComponent(symbol)}&range=1D`)).json(),
    refetchInterval: visible ? livePoll(60_000) : false,
    staleTime: 30_000,
    retry: 1,
  });
  // A reply as read; undefined while its request is in flight; null when it failed.
  const s = flowSummary({
    symbol,
    active: active.data ?? (active.isError ? null : undefined),
    big: big.data ?? (big.isError ? null : undefined),
    net: net.data ?? (net.isError ? null : undefined),
  });
  const [missing, setMissing] = useState<FlowSummaryRow | null>(null);
  // Tiles across, from the panel's own width on the board (grid units of its screen class): six in a row on a full
  // desktop or wide board, three by two on a tablet or a half-width panel, two across on a phone or a narrow panel.
  // Every tile is one fixed height, so the card's height depends only on this count.
  const cols = !size ? null : size.cls === "phone" ? 2 : size.cls === "tablet" ? (size.w >= 5 ? 3 : 2) : size.cls === "desktop" ? (size.w >= 10 ? 6 : size.w >= 5 ? 3 : 2) : size.w >= 20 ? 6 : size.w >= 10 ? 3 : 2;
  const id = `${instanceId}-flow-summary`;
  const readMs = active.data?.readAtMs ?? null;
  const readAt = readMs ? `${fullDate(etDate(readMs))}, ${etTimeLabel(readMs)}` : null;
  const sample = !!(active.data?.sample || big.data?.sample || net.data?.sample);
  const state = s.rows.every((r) => r.state === "loading") ? "loading" : s.rows.every((r) => r.state === "not_read") ? "not_read" : "ok";
  return (
    <PanelFrame instanceId={instanceId} cardId={id} title="Flow summary" aiTab={`${aiTab} · Flow summary ${symbol}`} state={state} testId={`panel-${id}`} frameRef={frameRef} size={size}
      sub={size ? undefined : <span className="font-mono text-[13px] text-muted-foreground" data-word-budget="data">{symbol}</span>}>
      <div className="grid gap-2" style={{ gridTemplateColumns: cols ? `repeat(${cols}, minmax(0, 1fr))` : "repeat(auto-fit, minmax(150px, 1fr))" }} data-testid={`${id}-tiles`} data-cols={cols ?? ""}>
        {s.rows.map((r) => <Tile key={r.kind} r={r} id={id} onMissing={setMissing} />)}
      </div>
      {/* The closing line with the read's chips at its right: one row, so the card's height does not depend on them. */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        {/* A tile whose panel is not on the board says so here, in the closing line's place (the card keeps its height). */}
        {missing
          ? <p className="text-[13px] leading-snug text-amber-300" role="status" data-testid={`${id}-missing`}>{missingLine(missing)}</p>
          : <p className="text-[13px] leading-snug text-foreground" data-testid={`${id}-closing`} data-sided={s.sided}>{s.closing}</p>}
        <span className="flex flex-wrap items-center gap-1.5">
          {sample && <Chip tone="sample" testId={`${id}-sample`}>sample</Chip>}
          {readMs != null && <Chip tone="quiet" testId={`${id}-read`}><span title="when the flow record was read">{etTimeLabel(readMs)}</span></Chip>}
        </span>
      </div>
      <CardDetails id={id} lines={flowSummaryLines(s, readAt)} className="[&>button]:min-h-[44px] lg:[&>button]:min-h-[32px]"
        extra={size ? null : <PanelImageButton title="Flow summary" ticker={symbol} panelKey="flow-summary" testId={`card-image-${id}`} />}
        ai={{ title: `Flow summary · ${symbol}`, read: s.closing, readAt, states: [sample ? "sample data" : null, "counts of what was read, not a score"].filter((x): x is string => !!x),
          figures: s.rows.map((r) => ({ label: r.name, value: r.note ? `${r.figure} (${r.note})` : r.figure, ...(r.n ? { n: r.n } : {}) })) }} />
    </PanelFrame>
  );
}

/** The panel in its own error boundary: a fault in it shows a small error card here and never takes down the board. */
export default function FlowSummaryPanel(props: PanelProps & { aiTab?: string }) {
  return <ErrorBoundary compact label="Flow summary"><FlowSummaryInner {...props} /></ErrorBoundary>;
}
