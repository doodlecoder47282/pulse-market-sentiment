// client/src/components/heatseeker/HeatAiProvider.tsx
//
// The Heatseeker tab's "Copy for AI" scope (HMDI-3 part 4). The page wraps the tab's headline and its Customize stack
// in it, so it is kept apart from the tab's own (lazy) module. Every card drawn adds its own live read; a card hidden
// or collapsed in Customize, and a drawn card whose section is closed, is named under "Not read on this screen"
// (lib/heatStack.ts heatAiExpected).
import { useMemo, type ReactNode } from "react";
import { AiContextProvider } from "@/components/AiContext";
import { useWidgetLayout } from "@/components/widgetLayoutStore";
import { HEAT_CARDS, heatAiExpected } from "@/lib/heatStack";

const DEFAULTS: string[] = [...HEAT_CARDS];

export default function HeatAiProvider({ children }: { children: ReactNode }) {
  const { layout } = useWidgetLayout("heatseeker", DEFAULTS);
  const expected = useMemo(() => heatAiExpected(layout), [layout]);
  return <AiContextProvider tab="Heatseeker" expected={expected}>{children}</AiContextProvider>;
}
