// Big orders (Workspace panel): unusual option activity on every expiry of every ticker the scanner reads, ranked by
// premium (shared/bigOrders.ts, /api/flow/big-orders). A market panel: it lists every ticker, and a ticker typed into
// it is read now on every expiry. It reads no option chain from the screen; the server's scanner does, on its own
// request budget.
import { useState } from "react";
import { BigOrdersBody, useBigOrders } from "@/components/flow/BigOrders";
import { Chip, PanelFrame, usePanelVisible, type PanelProps } from "./panelKit";

export default function BigOrdersPanel({ instanceId, size }: PanelProps) {
  const [ref, visible] = usePanelVisible<HTMLElement>();
  const [search, setSearch] = useState<string | null>(null);
  const q = useBigOrders(search, { enabled: visible, scan: !!search });
  const cardId = `${instanceId}-big-orders`;
  const title = search ? `Big orders · ${search}` : "Big orders";
  return (
    <PanelFrame instanceId={instanceId} cardId={cardId} title={title} aiTab="Workspace" state={q.data?.state ?? (q.isLoading ? "loading" : "not_read")} testId="big-orders-panel" frameRef={ref} size={size}
      sub={<div className="flex flex-wrap items-center gap-1">
        <Chip tone="quiet" testId="big-orders-every-expiry">every expiry</Chip>
        {q.data?.sample && <Chip tone="sample" testId="big-orders-sample">sample</Chip>}
      </div>}>
      {q.data ? (
        <BigOrdersBody data={q.data} cardId={cardId} face={6} title={title} showSymbol={!search} search={{ value: search ?? "", onSearch: setSearch }} />
      ) : (
        <p className="text-[13px] text-muted-foreground" data-testid="big-orders-state-text">{q.isLoading ? "Reading the big orders." : `Not read (${String((q.error as Error)?.message ?? "no reply").slice(0, 120)}).`}</p>
      )}
    </PanelFrame>
  );
}
