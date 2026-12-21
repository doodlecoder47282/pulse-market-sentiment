// The panel contract and the frame every HMDI-2 panel shares (docs/HMDI_FRAMEWORK.md sections 3 and 5.3).
//
// A panel takes { ticker, instanceId, size } (client/src/workspace/registry.tsx, the one contract): `ticker` is null
// for a market panel; `instanceId` prefixes every card id and test id, so two copies of one panel on a board never
// overwrite each other; `size` is the panel's grid size and body height on a Workspace board (null on a fixed tab),
// used to size its chart. On a fixed tab the panel is its own Copy for AI scope (its own provider and button); on a
// board the board's Copy for AI holds it (its cards are filed under the panel by AiCardScope) and the board's panel
// header carries its title.
// Polling pauses while the panel is off screen or the page is hidden (usePanelVisible).
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { AiContextButton, AiContextProvider, useAiContextText } from "@/components/AiContext";
import { CardImageButton } from "@/components/CardImageButton";

import type { ScreenClass } from "@shared/workspaceLayout";
/** The registry's size (client/src/workspace/registry.tsx PanelSize, the same shape; not imported, so a fixed tab
 *  does not pull the whole registry into its import graph): grid units, the screen class and the body's height in px. */
export type PanelSize = { w: number; h: number; cls: ScreenClass; heightPx: number };
/** The registry's panel props (client/src/workspace/registry.tsx PanelProps); `size` may be left out on a fixed tab. */
export interface PanelProps { ticker: string | null; instanceId: string; size?: PanelSize | null }

/** True while the element is on screen (with a 200 px margin) and the page is visible. */
export function usePanelVisible<T extends Element>(): [RefObject<T>, boolean] {
  const ref = useRef<T>(null);
  const [onScreen, setOnScreen] = useState(true);
  const [pageShown, setPageShown] = useState(() => typeof document === "undefined" || document.visibilityState !== "hidden");
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => { for (const e of entries) setOnScreen(e.isIntersecting); }, { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    const on = () => setPageShown(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);
  return [ref, onScreen && pageShown];
}

export type ChipTone = "live" | "stale" | "quiet" | "bad" | "sample";
const TONE: Record<ChipTone, string> = {
  live: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  stale: "border-amber-500/40 bg-amber-500/10 text-amber-200",
  quiet: "border-border/60 bg-muted/20 text-muted-foreground",
  bad: "border-rose-500/40 bg-rose-500/10 text-rose-200",
  sample: "border-sky-500/40 bg-sky-500/10 text-sky-200",
};
export function Chip({ tone, children, testId }: { tone: ChipTone; children: ReactNode; testId?: string }) {
  return <span className={`inline-flex min-h-[24px] items-center rounded border px-1.5 py-0.5 text-[12px] leading-tight ${TONE[tone]}`} data-testid={testId} data-tone={tone}>{children}</span>;
}

/**
 * The card: board E glass, the panel name in Anton capitals, its own Copy for AI. `controls` sit at the right of the
 * header (44 px under 1024 px). `state` is written on the card for tests and screen readers.
 */
export function PanelFrame({ instanceId, cardId, title, sub, aiTab, state, controls, children, testId, frameRef, size }: {
  instanceId: string; cardId: string; title: string; sub?: ReactNode; aiTab: string; state: string; controls?: ReactNode; children: ReactNode; testId: string; frameRef?: RefObject<HTMLElement>;
  size?: PanelSize | null;
}) {
  if (size) {
    // On a board: no card of its own (the board's panel is the card), no title (its header has it), no copy button.
    return (
      <section ref={frameRef as RefObject<HTMLElement>} className="bc-min13 min-w-0 space-y-2 p-2" data-card={cardId} data-testid={testId} data-state={state} data-instance={instanceId} data-on-board="1">
        {(sub || controls) && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {sub}
            <div className="ml-auto flex flex-wrap items-center gap-1">{controls}</div>
          </div>
        )}
        {children}
      </section>
    );
  }
  return (
    <AiContextProvider tab={aiTab}>
      <section ref={frameRef as RefObject<HTMLElement>} className="bc-glass-card bc-min13 min-w-0 space-y-2 rounded-xl border border-border/60 p-3" data-card={cardId} data-testid={testId} data-state={state} data-instance={instanceId}>
        <header className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h3 className="bc-poster text-[20px] text-foreground">{title}</h3>
          {sub}
          <div className="ml-auto flex flex-wrap items-center gap-1">
            {controls}
            <AiContextButton testId={`ai-context-copy-${instanceId}`} compact className="lg:!min-h-[32px]" />
          </div>
        </header>
        {children}
      </section>
    </AiContextProvider>
  );
}

/** A two- or more-way switch with 44 px buttons under 1024 px. */
export function Segmented<T extends string>({ value, options, onChange, testId, label }: { value: T; options: readonly T[]; onChange: (v: T) => void; testId: string; label: string }) {
  return (
    <div className="flex overflow-hidden rounded-md border border-border/50" role="group" aria-label={label} data-testid={testId} data-bc-image-controls="">
      {options.map((o) => (
        <button key={o} type="button" onClick={() => onChange(o)} aria-pressed={value === o} data-testid={`${testId}-${o}`}
          className={`min-h-[44px] min-w-[44px] px-2 text-[12px] font-semibold lg:min-h-[30px] ${value === o ? "bg-foreground/15 text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
          {o}
        </button>
      ))}
    </div>
  );
}

/**
 * Copy image for a panel on a fixed tab (on a board the panel's header has it): at the right of its Details row, 44 px
 * under 1024 px as the row is (24 px tall from 1024, inside the row there), over the row's empty right side. It pictures the panel's own card
 * (the nearest [data-card] around it) and falls back to the panel's own Copy for AI text.
 */
export function PanelImageButton({ title, ticker, panelKey, testId }: { title: string; ticker?: string | null; panelKey: string; testId: string }) {
  const text = useAiContextText();
  return (
    <CardImageButton testId={testId} size="h-11 w-11 lg:h-6 lg:w-8"
      source={{ title, ticker: ticker ?? null, key: panelKey, aiText: text, nodes: (self) => { const c = self?.closest<HTMLElement>("[data-card]"); return c ? [c] : []; } }} />
  );
}
