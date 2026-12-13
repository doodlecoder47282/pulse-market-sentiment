// client/src/lib/stackReveal.ts
//
// "Show me this card" for a fixed tab's Customize stack (HMDI-3 part 2, review of #373): a flow row's action opens a
// card on the Chart tab (Active Flow, the chart, Net premium, the Contract chart) that may be collapsed or hidden there.
// The ask is kept here, by tab, until that tab's stack has read its saved layout and takes it: a collapsed card is
// expanded (saved like any Customize change), a hidden one is left hidden and the tab says so in a line, since only
// the user turns a card back on. Also the notice line itself, kept per tab until it is closed or 15 seconds pass.
// Nothing is stored beyond the page.
import { useSyncExternalStore } from "react";

export interface RevealAsk {
  /** The stack key of the card (the registry key). */
  id: string;
  /** Where to scroll once it is drawn, first match wins (scrollWhenReady). */
  targets: string[];
  at: number;
}
export interface StackNotice { text: string; at: number }

const asks = new Map<string, RevealAsk>();
const notices = new Map<string, StackNotice>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };

/** Ask the tab's stack to show the card `id` (a later ask for the same tab replaces it). */
export function requestReveal(tab: string, id: string, targets: string[]): void {
  asks.set(tab, { id, targets, at: Date.now() });
  notices.delete(tab);
  emit();
}
/** The stack took the ask: drop it (only that one, so a newer ask made meanwhile stays). */
export function takeReveal(tab: string, at: number): void {
  if (asks.get(tab)?.at === at) { asks.delete(tab); emit(); }
}
export function useRevealAsk(tab: string): RevealAsk | null {
  return useSyncExternalStore(subscribe, () => asks.get(tab) ?? null, () => null);
}

export const NOTICE_MS = 15_000;
export function setStackNotice(tab: string, text: string | null): void {
  if (text) notices.set(tab, { text, at: Date.now() }); else notices.delete(tab);
  emit();
}
export function useStackNotice(tab: string): StackNotice | null {
  return useSyncExternalStore(subscribe, () => notices.get(tab) ?? null, () => null);
}

// The rules (what to do with an ask, the hidden line) are pure, in shared/widgetStack.ts, so they are unit tested.
export { hiddenNotice, revealAction } from "@shared/widgetStack";
