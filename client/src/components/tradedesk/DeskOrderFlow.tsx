// client/src/components/tradedesk/DeskOrderFlow.tsx
//
// Signed tick volume ("order-flow") as the one registry draws it (client/src/workspace/registry.tsx). The panel is the
// one Regime has always shown; the Trade Desk's charts section shows the same panel between its SPY and VIX charts
// (HMDI-3 part 5), so on the Trade Desk tab the card keeps the key it already had:
//   - on the Trade Desk tab: the plain panel, as the tab drew it. Nothing while its section is closed (a closed
//     section mounts no panel, so it asks for nothing). While it sits with a feed card, it is drawn once the desk feed
//     has answered, as before the split (the feed's skeleton stands for the whole section until then);
//   - anywhere else (Regime, a Workspace board, another tab's stack): the card of its own it always was there.
// Kept apart from TradeDesk.tsx so Regime and a board load only this panel.
import type { ReactNode } from "react";
import OfiHistogram from "@/components/OfiHistogram";
import { useDeskFeed, useDeskSection, useDeskTab, type DeskRange } from "./deskData";

/** Drawn once the desk feed has a reply (the same cache entry the feed cards read; this adds no request of its own). */
function AfterFeed({ range, children }: { range: DeskRange; children: ReactNode }) {
  const { data } = useDeskFeed(range);
  return data ? <>{children}</> : null;
}

export function DeskOrderFlowCard() {
  const tab = useDeskTab();
  const sec = useDeskSection();
  if (!tab?.whole) return <OfiHistogram glass />;
  if (sec && !sec.open) return null;
  return sec?.feed ? <AfterFeed range={tab.range}><OfiHistogram /></AfterFeed> : <OfiHistogram />;
}
