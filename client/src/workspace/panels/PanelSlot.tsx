// A labelled slot for a panel whose component has not merged yet (docs/HMDI_FRAMEWORK.md section 8: "Flow Tide, Net
// premium and the Contract chart show a labelled slot until their panels merge. No preset is ever empty."). It reads
// nothing: the state is "none", said in words, never drawn as an empty chart or a zero.
import { useAiCard } from "@/components/AiContext";
import CardDetails from "@/components/CardDetails";
import { panelMeta } from "@shared/workspacePanels";
import type { PanelProps } from "../registry";

/** What each slot's panel shows when it arrives, and from what (section 9), for Details and Copy for AI. */
const PLANNED: Record<string, { shows: string; data: string; head?: string }> = {
  "mag7-net-premium": {
    head: "Net premium for the Mag 7 arrives in the next update",
    shows: "Net call and net put premium through the session for NVDA, AAPL, MSFT, GOOGL, AMZN, META and TSLA, one panel each, largest market value first, with Flow Tide beside them.",
    data: "The same estimate as the Net premium panel (server/flow.ts side estimate on the stored option-volume steps); the board's seven panels replace this slot when it merges.",
  },
  "net-premium": {
    shows: "Net call premium and net put premium through the session, with the price line, for 1 day and 5 days.",
    data: "Estimated from the option-volume steps the desk stores (server/flow.ts side estimate): premium at the ask minus premium at the bid, with the classified share and its n.",
  },
  "flow-tide": {
    shows: "The same net premium summed over the index and mega-cap set the desk reads, through the session.",
    data: "Same estimate as Net premium; market-wide steps are about 10 minutes apart when nobody is viewing.",
  },
  "contract-chart": {
    shows: "One option contract: volume per step at the ask, at the bid and between, its price line, open interest and premium.",
    data: "Extends the 0DTE contract chart from SPX same-day contracts to any stored contract.",
  },
  watchlist: {
    shows: "Your symbols with last price, change and whether each quote is live or stale, saved on the server.",
    data: "The Chart tab watchlist, saved on the server, with Schwab quotes.",
  },
};

export default function PanelSlot({ ticker, instanceId, slotKey }: PanelProps & { slotKey: string }) {
  const m = panelMeta(slotKey);
  const plan: { shows: string; data: string; head?: string } = PLANNED[slotKey] ?? { shows: m?.blurb ?? "", data: "" };
  const head = plan.head ?? "Panel arrives in the next update";
  const title = m?.title ?? slotKey;
  const lines = [plan.shows, plan.data, "Nothing is read or drawn until the panel arrives, so there is no number here to mistake for a zero."];
  useAiCard({ id: `${slotKey}-slot`, title, read: `${title}: ${head.charAt(0).toLowerCase()}${head.slice(1)}${ticker ? ` (set for ${ticker})` : ""}`, states: ["not built yet"], details: lines });
  return (
    // Phone: as tall as its words. From 600 px the slot fills its grid cell, the words centred in it.
    <div className="flex flex-col gap-2 p-3 sm:h-full sm:justify-center" data-testid="ws-slot" data-slot={slotKey} data-state="none" data-card={`${instanceId}-slot`}>
      <p className="text-[14px] font-medium text-foreground lg:text-[15px]">{head}</p>
      <p className="text-[13px] text-muted-foreground">{m?.blurb ?? ""}{ticker ? ` · ${ticker}` : ""}</p>
      <CardDetails id={`${instanceId}-slot-details`} lines={lines} />
    </div>
  );
}
