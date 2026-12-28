/**
 * QuickDetails.tsx
 *
 * "Answer first, proof one tap away." Wraps the supporting panels of a tab.
 * On phones (under 1024 px) it starts closed, so a tab shows its answer and
 * nothing else until the reader asks for more; on wider screens it starts
 * open. The reader's own choice is remembered per section on this device.
 * `startClosed` starts a section closed at every width: used where a tab ran
 * to many screens (Trade Desk: 4,973 words over 9.4 screens on 2026-11-30).
 *
 * Closed sections do not mount their children, so their rendering (and any
 * requests made by the panels themselves) wait until opened. Data the parent
 * page already fetched is not affected.
 */

import { useEffect, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

const KEY = (id: string) => `batcave:quick:${id}`;

function initialOpen(id: string, startClosed = false): boolean {
  try {
    const saved = window.localStorage.getItem(KEY(id));
    if (saved === "1") return true;
    if (saved === "0") return false;
  } catch { /* storage blocked: fall through to the width default */ }
  if (startClosed) return false;
  return typeof window !== "undefined" && window.innerWidth >= 1024;
}

/**
 * Open a section from elsewhere (a link that promises what the section holds: "full ladder on the Trade
 * Desk"). Saves the choice, so a section that mounts afterwards starts open, and tells one already mounted.
 */
export function openQuickDetails(id: string): void {
  try { window.localStorage.setItem(KEY(id), "1"); } catch { /* storage blocked: the event below still reaches a mounted section */ }
  try { window.dispatchEvent(new CustomEvent("batcave:quick-open", { detail: id })); } catch { /* no window */ }
}

interface Props {
  id: string;
  /** What is inside, in plain words: "Breadth, sentiment gauges, gamma and term structure". */
  label: string;
  children: ReactNode;
  /** Start closed at every width (a long tab's supporting sections); the reader's own choice still wins once made. */
  startClosed?: boolean;
  /** Where it shares a row of the wide tier (screens.css "bc-wide-grid"): the row is shared while closed, and its own while open. */
  ownRowOpen?: boolean;
  /** Added to the open body's classes. */
  bodyClassName?: string;
}

export interface QuickOpen { open: boolean; toggle: () => void }

/**
 * A section's open or closed state on its own: the saved choice, the width default, and the "open it" event. For a
 * section whose toggle and panels are drawn by different components (the Heatseeker tab's Customize stack, where two
 * cards share one section while they sit together: QuickDetailsFrame below).
 */
export function useQuickOpen(id: string, startClosed?: boolean): QuickOpen {
  const [state, setState] = useState(() => ({ id, open: initialOpen(id, startClosed) }));
  // The id can change under a mounted section (a Customize stack's section split in two, HMDI-3 part 5): the state is
  // then the new id's own saved choice, read again, never the old id's carried over.
  let cur = state;
  if (cur.id !== id) { cur = { id, open: initialOpen(id, startClosed) }; setState(cur); }
  const open = cur.open;
  const setOpen = (next: boolean) => setState({ id, open: next });
  useEffect(() => {
    const on = (e: Event) => { if ((e as CustomEvent).detail === id) setOpen(true); };
    window.addEventListener("batcave:quick-open", on);
    return () => window.removeEventListener("batcave:quick-open", on);
  }, [id]);
  const toggle = () => {
    const next = !open;
    setOpen(next);
    try { window.localStorage.setItem(KEY(id), next ? "1" : "0"); } catch { /* per-device convenience only */ }
  };
  return { open, toggle };
}

export default function QuickDetails({ id, label, children, startClosed, ownRowOpen = false, bodyClassName = "" }: Props) {
  const { open, toggle } = useQuickOpen(id, startClosed);
  return (
    <div data-testid={`quick-details-${id}`} data-open={open ? "1" : "0"} className={`bc-section space-y-6${ownRowOpen && open ? " bc-wide-own" : ""}`}>
      <button
        type="button"
        onClick={toggle}
        data-ws-fold="" aria-expanded={open}
        aria-controls={`quick-details-body-${id}`}
        data-testid={`quick-details-toggle-${id}`}
        className="bc-quick-toggle flex min-h-[44px] w-full items-center gap-2 rounded-lg border border-border/50 px-3 py-2 text-left text-sm text-muted-foreground transition hover:border-foreground/30 hover:text-foreground"
      >
        <span className="min-w-0 flex-1 break-words">
          <span className="font-medium text-foreground">{open ? "Hide detail" : "More detail"}</span>
          <span className="text-muted-foreground"> · {label}</span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      <div id={`quick-details-body-${id}`} className={`space-y-6${open && bodyClassName ? ` ${bodyClassName}` : ""}`} hidden={!open}>{open && children}</div>
    </div>
  );
}

/**
 * The same section with its state held by the caller (useQuickOpen), and its children always given: the caller's
 * cards decide what to draw while it is closed (the Heatseeker stack keeps each card's Customize marker there, and
 * mounts no panel). `bodyShown` shows the body while the section is closed (Customize, for those markers).
 */
export function QuickDetailsFrame({ id, label, open, toggle, bodyShown = open, className = "", bodyClassName = "", children }: {
  id: string; label: string; open: boolean; toggle: () => void; bodyShown?: boolean; className?: string; /** Added to the body's classes (the wide tier's rows, screens.css "bc-wide-grid"). */ bodyClassName?: string; children: ReactNode;
}) {
  return (
    <div data-testid={`quick-details-${id}`} data-open={open ? "1" : "0"} className={`bc-section space-y-6 ${className}`.trim()}>
      <button
        type="button"
        onClick={toggle}
        data-ws-fold="" aria-expanded={open}
        aria-controls={`quick-details-body-${id}`}
        data-testid={`quick-details-toggle-${id}`}
        className="bc-quick-toggle flex min-h-[44px] w-full items-center gap-2 rounded-lg border border-border/50 px-3 py-2 text-left text-sm text-muted-foreground transition hover:border-foreground/30 hover:text-foreground"
      >
        <span className="min-w-0 flex-1 break-words">
          <span className="font-medium text-foreground">{open ? "Hide detail" : "More detail"}</span>
          <span className="text-muted-foreground"> · {label}</span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      <div id={`quick-details-body-${id}`} className={`space-y-6 ${bodyClassName}`.trim()} hidden={!bodyShown}>{children}</div>
    </div>
  );
}
