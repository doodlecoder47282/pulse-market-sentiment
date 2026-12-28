// Long-dated positions (Signals tab and Workspace panel): the biggest orders and inferred spreads 60 days or more from
// expiry, followed from day to day by their open interest and price (shared/longFlow.ts, /api/flow/long-dated). A market
// panel; it reads the stored record, never an option chain.
import ErrorBoundary from "@/components/ErrorBoundary";
import { LongDatedBody, useLongFlow } from "@/components/flow/LongDated";
import { Chip, PanelFrame, PanelImageButton, usePanelVisible, type PanelProps } from "./panelKit";

export const LONG_TITLE = "Long-dated positions";

function LongDatedInner({ instanceId, size }: PanelProps) {
  const [ref, visible] = usePanelVisible<HTMLElement>();
  const q = useLongFlow(null, visible);
  const cardId = `${instanceId}-long-dated`;
  return (
    <PanelFrame instanceId={instanceId} cardId={cardId} title={LONG_TITLE} aiTab={size ? "Workspace" : "Signals"} state={q.data?.state ?? (q.isLoading ? "loading" : "not_read")} testId="long-dated-panel" frameRef={ref} size={size}
      sub={<div className="flex flex-wrap items-center gap-1"><Chip tone="quiet" testId="long-inferred">inferred</Chip>{q.data?.sample && <Chip tone="sample" testId="long-sample">sample</Chip>}</div>}>
      {q.data
        ? <LongDatedBody data={q.data} cardId={cardId} title={LONG_TITLE} showSymbol image={size ? null : <PanelImageButton title={LONG_TITLE} panelKey="flow-long-dated" testId={`card-image-${cardId}`} />} />
        : <p className="text-[14px] text-muted-foreground" data-testid="long-state-text">{q.isLoading ? "Reading the long-dated record." : `Not read (${String((q.error as Error)?.message ?? "no reply").slice(0, 120)}).`}</p>}
    </PanelFrame>
  );
}

/** In its own error boundary: a fault here never takes down the tab or the board. */
export default function LongDatedPanel(props: PanelProps) {
  return <ErrorBoundary compact label={LONG_TITLE}><LongDatedInner {...props} /></ErrorBoundary>;
}
