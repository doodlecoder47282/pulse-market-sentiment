// Outlook.tsx
// One page for "what sits between here and the next few weeks", built from numbers the terminal already has
// (shared/outlook.ts): every mapped level with its name and distance from the price, each option expiry with
// its share of open interest and max pain, the range option prices imply to each expiry, and the scheduled
// events, on one time axis. It reads four existing endpoints and asks for nothing from the user. Nothing on
// it is a forecast, and the page says so where a reader could take it for one.
//
// Straight alpha (owner, 2026-12-08: "users want a clean effortless screen with straight alpha"): each card shows
// its read, its key numbers and levels, the read time and honest state chips; the rest (the subtitle, the legend,
// the full level list, the expiry table, each window's lines and every note) is in the card's one closed Details,
// word for word, and in the tab's "Copy for AI" text (CardDetails, AiContext; compact forms in shared/outlookCompact.ts).
//
// Customize (HMDI-3, docs/HMDI_FRAMEWORK.md section 4): the five cards are registered panels (outlook/OutlookCards.tsx,
// the one registry) in the tab's WidgetStack, in the order the tab always drew them, with the levels and expiries
// cards side by side from 1024 px as before. Every number is computed once (outlook/outlookData.tsx).
import { useMemo } from "react";
import { AiContextButton, AiContextProvider } from "@/components/AiContext";
import WidgetStack from "@/components/WidgetStack";
import { useWidgetLayout } from "@/components/widgetLayoutStore";
import { OutlookDataProvider } from "@/components/outlook/outlookData";
import { OUTLOOK_CARDS } from "@/components/outlook/OutlookCards";

// Cards that can be missing from the screen while the reads are out: the copied text says so instead of leaving them out.
const OUTLOOK_AI_EXPECTED = [
  { id: "outlook-header", title: "Outlook header", why: "not drawn on this screen yet" },
  { id: "outlook-chart", title: "Price and time", why: "not drawn on this screen yet" },
  { id: "outlook-levels", title: "Every mapped level, highest first", why: "not drawn on this screen yet" },
  { id: "outlook-expiries", title: "Option expiries ahead", why: "not drawn on this screen yet" },
  { id: "outlook-windows", title: "Windows ahead", why: "not drawn on this screen yet (no window with an event or an expiry, and the event calendar not settled)" },
];
const DEFAULTS: string[] = [...OUTLOOK_CARDS];
// The levels and the expiries share a row from 768 px (an iPad in portrait), as they always have from 1024 px.
const PAIRS = [["outlook-levels", "outlook-expiries", "grid gap-4 md:grid-cols-2"]] as const;
// From 1920 px the levels, the expiries and the windows ahead sit three across (WidgetStack `wide`, twelve columns).
const WIDE = { "outlook-levels": 4, "outlook-expiries": 4, "outlook-windows": 4 } as const;

export default function Outlook({ active = true, onCustomizingChange }: { active?: boolean; /** The page turns the tab swipe off while customizing. */ onCustomizingChange?: (on: boolean) => void }) {
  const { layout } = useWidgetLayout("outlook", DEFAULTS);
  // A card hidden or collapsed in Customize is said so in the copied text, not "not drawn yet".
  const expected = useMemo(() => OUTLOOK_AI_EXPECTED.map((e) => (
    !layout.order.includes(e.id) ? { ...e, why: "hidden in Customize on this tab" }
      : layout.collapsed.includes(e.id) ? { ...e, why: "collapsed to its header in Customize on this tab" } : e
  )), [layout]);
  // "Copy for AI" sits in the header card; with that card hidden or collapsed it moves to the stack's toolbar.
  const headerShown = layout.order.includes("outlook-header") && !layout.collapsed.includes("outlook-header");
  return (
    <AiContextProvider tab="Outlook" expected={expected}>
      <OutlookDataProvider active={active} onTab>
        <div data-testid="outlook">
          <WidgetStack tab="outlook" defaults={DEFAULTS} pairs={PAIRS} wide={WIDE} spacing="space-y-4"
            lead={headerShown ? undefined : <AiContextButton testId="ai-context-copy-outlook" />}
            onEditingChange={onCustomizingChange} />
        </div>
      </OutlookDataProvider>
    </AiContextProvider>
  );
}
