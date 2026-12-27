/**
 * CardDetails.tsx — the one "Details" disclosure a card gets under the straight-alpha rule (owner, 2026-12-08;
 * docs/MASTER_FIX_LIST.md). The card shows its read, its key numbers and levels, the read time and any honest
 * data-state chip; the method, definitions, caveats, inputs and diagnostics go here, closed by default.
 *
 * - Closed by default at every width; the reader's own choice is remembered per card on this device
 *   (localStorage "batcave:details:<id>", the same convenience as QuickDetails).
 * - `lines` are plain sentences. Pass the same array to useAiCard (AiContext.tsx) so the copied AI context and
 *   this disclosure carry the same words; `children` is for anything that is not a sentence (a stamp, a table).
 * - Closed content is not mounted, except `kept`: blocks other parts of the page or the tests find by id (the Today
 *   card's morning sheet, owner 2026-12-12), mounted always and shown only while the Details is open, first in it.
 * - `ai` (optional) registers the card's context for the tab's "Copy for AI" button in the same place: the card's
 *   read, read time, state chips, figures and rules, with these same `lines` (plus `aiExtra`) as its details. A card
 *   whose panel may be unmounted (inside a closed section) registers from its parent with useAiCard instead.
 *
 * Reuse on any tab: wrap the tab in <AiContextProvider>, give each card one <CardDetails id lines ai />, put one
 * <AiContextButton /> on the tab. Outside a provider the `ai` prop does nothing.
 */
import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { useAiCard } from "@/components/AiContext";
import type { AiCardContext } from "@shared/aiContext";

const KEY = (id: string) => `batcave:details:${id}`;

function initialOpen(id: string): boolean {
  try { return window.localStorage.getItem(KEY(id)) === "1"; } catch { return false; }
}

export default function CardDetails({
  id, lines, children, label = "Details", className = "", ai, aiExtra, kept, extra,
}: {
  id: string;
  lines?: Array<string | null | undefined | false>;
  children?: ReactNode;
  /** The card's context for "Copy for AI" (everything but the details, which are `lines` + `aiExtra`). */
  ai?: Omit<AiCardContext, "id" | "details">;
  /** Text for the AI that the disclosure shows as `children` (a stamp, a list) rather than as `lines`. */
  aiExtra?: string[];
  /** Kept mounted while closed (hidden), drawn first when open: for blocks whose ids must stay in the page. */
  kept?: ReactNode;
  /** A control at the right end of the Details row, inside the row's own height (the HMDI-2 cards' Copy image). It sits
   *  over the row's empty right side, so the row and the card keep their size. */
  extra?: ReactNode;
  /** The disclosure's own words: "Details" unless a card needs to say what kind ("Method and inputs"). */
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(() => initialOpen(id));
  const items = (lines ?? []).filter((l): l is string => typeof l === "string" && l.trim().length > 0);
  useAiCard(ai ? { ...ai, id, details: [...items, ...(aiExtra ?? [])] } : null);
  if (!items.length && !children && kept == null) return null;
  const toggle = () => {
    const next = !open;
    setOpen(next);
    try { window.localStorage.setItem(KEY(id), next ? "1" : "0"); } catch { /* per-device convenience only */ }
  };
  return (
    <div className={`bc-section border-t border-border/30 pt-1 ${className}`} data-testid={`card-details-${id}`} data-open={open ? "1" : "0"}>
      <button
        type="button"
        data-bc-image-skip=""
        onClick={toggle}
        data-ws-fold="" aria-expanded={open}
        aria-controls={`card-details-body-${id}`}
        data-testid={`card-details-toggle-${id}`}
        className="flex min-h-[32px] w-full items-center gap-1.5 text-left text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ChevronDown className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
        <span>{open ? `Hide ${label.toLowerCase()}` : label}</span>
      </button>
      {/* A line of no height under the toggle: the control hangs from it over the row's right end, at the row's height. */}
      {extra ? <div className="relative h-0" data-bc-image-skip=""><span className="absolute bottom-0 right-0 z-10 flex">{extra}</span></div> : null}
      {kept != null && <div hidden={!open} className="space-y-1.5 pt-1" data-testid={`card-details-kept-${id}`}>{kept}</div>}
      {open && (
        <div id={`card-details-body-${id}`} className="space-y-1.5 pb-1 pt-1 text-[12px] leading-snug text-muted-foreground" data-testid={`card-details-body-${id}`}>
          {items.length > 0 && (
            <ul className="space-y-1">
              {items.map((l, i) => <li key={i} className="break-words">{l}</li>)}
            </ul>
          )}
          {children}
        </div>
      )}
    </div>
  );
}
