// client/src/components/tradedesk/DeskAiProvider.tsx
//
// The Trade Desk tab's "Copy for AI" scope (HMDI-3 part 5). The page wraps the tab's headline and its Customize stack
// in it, so it is kept apart from the tab's own (lazy) module. Every card drawn adds its own live read; a card hidden
// or collapsed in Customize, and a drawn card whose section is closed, is named under "Not read on this screen"
// (lib/deskStack.ts deskAiExpected).
import { useMemo, type ReactNode } from "react";
import { AiContextProvider } from "@/components/AiContext";
import { useWidgetLayout } from "@/components/widgetLayoutStore";
import { DESK_CARDS, deskAiExpected } from "@/lib/deskStack";

const DEFAULTS: string[] = [...DESK_CARDS];

export default function DeskAiProvider({ children }: { children: ReactNode }) {
  const { layout } = useWidgetLayout("tradedesk", DEFAULTS);
  const expected = useMemo(() => deskAiExpected(layout), [layout]);
  return <AiContextProvider tab="Trade Desk" expected={expected}>{children}</AiContextProvider>;
}
