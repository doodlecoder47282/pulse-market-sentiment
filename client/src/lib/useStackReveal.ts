// client/src/lib/useStackReveal.ts
//
// "Show me this card" taken by a fixed tab's Customize stack (lib/stackReveal.ts), as the Chart tab does it (review of
// #373), for the tabs a link on another tab points into (review of #377): the Signals "path" link opens the Heatseeker
// tab's path to the close, and the Signals "Trade Desk ladder" link the Trade Desk's 0DTE map. Once the tab's saved
// layout has been read: a collapsed card is expanded through the layout store (saved like any Customize change) and
// scrolled to; a hidden card stays hidden, since only the user turns a card back on, and the tab says so in a line
// that closes itself after 15 seconds. An ask is good for 10 seconds: if the layout is read later than that (a slow or
// retried read), the ask is dropped, so the tab does not scroll or change long after the click. `onShown` runs only
// for a card that is shown (never for a hidden one), before the scroll: a tab opens the card's own section there.
import { useEffect } from "react";
import { scrollWhenReady } from "@/lib/contractIntent";
import { NOTICE_MS, hiddenNotice, revealAction, setStackNotice, takeReveal, useRevealAsk, useStackNotice, type StackNotice } from "@/lib/stackReveal";
import { setCollapsed, type StackLayout } from "@shared/widgetStack";
import { panelMeta } from "@shared/workspacePanels";

/** How long an ask waits for the tab's layout before it is dropped. */
export const REVEAL_ASK_MS = 10_000;

export function useStackReveal(tab: string, tabName: string, layout: StackLayout, ready: boolean, set: (next: StackLayout) => void, onShown?: (id: string) => void): StackNotice | null {
  const ask = useRevealAsk(tab);
  useEffect(() => {
    if (!ask || !ready) return;
    takeReveal(tab, ask.at);
    if (Date.now() - ask.at > REVEAL_ASK_MS) return;
    const act = revealAction(layout, ask.id);
    if (act === "hidden") { setStackNotice(tab, hiddenNotice(panelMeta(ask.id)?.title ?? "That card", tabName)); return; }
    if (act === "expand") set(setCollapsed(layout, ask.id, false));
    onShown?.(ask.id);
    scrollWhenReady(ask.targets);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask, ready, layout, set, tab, tabName]);
  const notice = useStackNotice(tab);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setStackNotice(tab, null), Math.max(0, notice.at + NOTICE_MS - Date.now()));
    return () => clearTimeout(t);
  }, [notice, tab]);
  return notice;
}
