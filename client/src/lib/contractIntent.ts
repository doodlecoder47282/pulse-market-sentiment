// client/src/lib/contractIntent.ts
//
// "Open the contract chart for this row" (HMDI-4 flow row actions): a flow row asks a Contract chart panel to show one
// contract. The ask is kept here, by the panel's instance id ("desk-contract" under the Chart tab's flow cards, or a
// Workspace panel's id), until that panel is mounted and takes it, so it survives the tab switch and a panel that is
// mounted only once it is scrolled on screen. Nothing is stored beyond the page.
import { useSyncExternalStore } from "react";

export interface ContractIntent {
  /** The ticker the row is about (the panel shows the contract only when it shows this ticker). */
  symbol: string;
  occ: string | null;
  type: "C" | "P";
  strike: number;
  /** YYYY-MM-DD */
  expiry: string;
  /** When it was asked (a later ask for the same panel replaces it). */
  at: number;
}

const intents = new Map<string, ContractIntent>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function requestContract(target: string, intent: Omit<ContractIntent, "at">): void {
  intents.set(target, { ...intent, at: Date.now() });
  emit();
}
/** The panel took the ask: drop it (only that one, so a newer ask made meanwhile stays). */
export function takeContract(target: string, at: number): void {
  if (intents.get(target)?.at === at) { intents.delete(target); emit(); }
}
export function useContractIntent(target: string): ContractIntent | null {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; },
    () => intents.get(target) ?? null,
    () => null,
  );
}

/** Tickers compared the way the stores write them: "$SPX", "^SPX" and "SPX" are one; case and spaces ignored. */
export const sameTicker = (a: string | null | undefined, b: string | null | undefined) =>
  String(a ?? "").trim().toUpperCase().replace(/^[$^]/, "") === String(b ?? "").trim().toUpperCase().replace(/^[$^]/, "");
/** Option symbols compared without the padding spaces Schwab puts after the root. */
export const sameOcc = (a: string | null | undefined, b: string | null | undefined) =>
  !!a && !!b && a.replace(/\s+/g, "").toUpperCase() === b.replace(/\s+/g, "").toUpperCase();

/**
 * Scrolls to the first element matching `selector` (or the first of several, in order) once it is in the page (a tab switch or a lazily mounted panel can
 * take a moment), trying for up to `ms`. Optionally focuses it for keyboard users.
 */
export function scrollWhenReady(selector: string | readonly string[], ms = 4000, focus = false): void {
  if (typeof document === "undefined") return;
  const until = Date.now() + ms;
  // Several selectors: the first that matches wins (a card's own element, then its place in a Customize stack).
  const list = typeof selector === "string" ? [selector] : selector;
  const tick = () => {
    let el: HTMLElement | null = null;
    for (const s of list) { el = document.querySelector(s) as HTMLElement | null; if (el) break; }
    if (el) {
      el.scrollIntoView({ block: "start", behavior: "smooth" });
      if (focus) { if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1"); el.focus({ preventScroll: true }); }
      return;
    }
    if (Date.now() < until) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
