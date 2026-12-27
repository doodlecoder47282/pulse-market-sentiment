// Structures (Workspace panel): the board ticker's two-leg structures inferred from the terminal's stored chain reads
// (shared/structures.ts, the reader Active Flow uses): verticals, calendars and diagonals, straddles and strangles, risk
// reversals and rolls, each "inferred" with a tier. Reads /api/flow/structures (the stored record and posted open
// interest; no option chain of its own). Details say what can and cannot be known and the caveat for each kind.
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import CardDetails from "@/components/CardDetails";
import { fullDate } from "@shared/fullDate";
import { etDate } from "@shared/exchangeCalendar";
import { etTimeLabel } from "@shared/etTime";
import { structureDetailLines, structureLine, structuresStateLine, STRUCTURE_RULES, type StructuresView } from "@shared/structures";
import { StructuresByHorizon, StructuresList } from "@/components/flow/StructuresList";
import { Chip, PanelFrame, usePanelVisible, type PanelProps } from "./panelKit";

const FACE = 5;

export default function StructuresPanel({ ticker, instanceId, size }: PanelProps) {
  const symbol = (ticker ?? "SPY").toUpperCase();
  const [ref, visible] = usePanelVisible<HTMLElement>();
  const q = useQuery<StructuresView>({
    queryKey: ["/api/flow/structures", symbol],
    queryFn: async () => (await apiRequest("GET", `/api/flow/structures?symbol=${encodeURIComponent(symbol)}`)).json(),
    enabled: visible,
    staleTime: 30_000,
    refetchInterval: visible ? 2 * 60_000 : false,
    refetchOnWindowFocus: false,
    retry: 1,
  });
  const v: StructuresView | null = q.data ?? (q.isLoading ? null : { symbol, state: "not_read", reason: "request failed", detail: String((q.error as Error)?.message ?? "no reply").slice(0, 160), rows: [], readsRead: 0, stepsRead: 0, windowDays: 7, readAtMs: Date.now() });
  const face = v ? v.rows.filter((r) => r.face) : [];
  const off = v ? v.rows.filter((r) => !r.face) : [];
  const stateLine = v ? structuresStateLine(v) : null;
  const cardId = `${instanceId}-structures`;
  return (
    <PanelFrame instanceId={instanceId} cardId={cardId} title={`Structures · ${symbol}`} aiTab="Workspace" state={v?.state ?? "loading"} testId="structures-panel" frameRef={ref} size={size}
      sub={<div className="flex flex-wrap items-center gap-1">
        <Chip tone="quiet" testId="structures-inferred">inferred</Chip>
        {v?.sample && <Chip tone="sample" testId="structures-sample">sample</Chip>}
        {v?.state === "not_read" && <Chip tone="stale" testId="structures-not-read">not read</Chip>}
        {v && <span className="text-[12px] text-muted-foreground" data-testid="structures-sub">{symbol} · {fullDate(etDate(v.readAtMs))}, {etTimeLabel(v.readAtMs)}</span>}
      </div>}>
      {!v ? (
        <p className="text-[13px] text-muted-foreground">Reading the stored chain reads.</p>
      ) : stateLine ? (
        <p className="text-[13px] leading-snug text-foreground/90" data-testid="structures-state-text">{stateLine}</p>
      ) : (
        <StructuresByHorizon rows={face} per={3} testId="structures-panel-list" />
      )}
      {v && (
        <CardDetails
          id={`${cardId}-details`}
          className="[&>button]:min-h-[44px] lg:[&>button]:min-h-[32px]"
          lines={structureDetailLines(v)}
          ai={{
            title: `Structures · ${symbol}`, order: 50,
            read: stateLine ?? `${face.length} inferred structure${face.length === 1 ? "" : "s"} on the face`,
            readAt: `${fullDate(etDate(v.readAtMs))}, ${etTimeLabel(v.readAtMs)} (when the stored chain reads were read)`,
            states: [v.sample ? "sample data" : null, "inferred, not confirmed orders", v.state !== "ok" ? v.state.replace("_", " ") : null].filter((x): x is string => !!x),
            rules: STRUCTURE_RULES.map((x) => `${x.name} (${x.value}): ${x.text}`),
          }}
          aiExtra={v.rows.map((x) => `Structure${x.face ? "" : " (Details only)"}: ${structureLine(x)}`)}
        >
          {face.length > 0 && <StructuresList rows={face} testId="structures-panel-more" />}
          {off.length > 0 && <StructuresList rows={off} testId="structures-panel-off" />}
        </CardDetails>
      )}
    </PanelFrame>
  );
}
