// client/src/components/models/CardGhost.tsx
//
// A Models card while it reads: the card's frame and its "reading" line, over an unseen copy of the card in the state it
// will most likely draw (shared/modelsStandIn.ts), so it already has that state's height at every width and nothing
// below it jumps when the read lands. The copy is inert, hidden from sight and from screen readers, holds none of the
// card's ids and says nothing to Copy for AI. Its words are the fixed examples', so each line wraps where a real one does.
import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AiContextNone } from "@/components/AiContext";
import { Card, CardContent } from "@/components/ui/card";
import { modelLead } from "@shared/modelLead";
import ModelLeadBanner from "./ModelLeadBanner";
import { SHAPES_KEY, parseShapes, phaseOf, type ShapeIn } from "@shared/modelsStandIn";

const stored = (): string | null => { try { return window.localStorage.getItem(SHAPES_KEY); } catch { return null; } };

/** What the stand-ins are chosen from, read once when the loading card mounts. */
export function useShapeIn(): ShapeIn {
  const qc = useQueryClient();
  return useMemo(() => {
    const st = qc.getQueryData<{ connected?: boolean }>(["/api/schwab/status"]);
    return { memory: parseShapes(stored()), nowMs: Date.now(), connected: typeof st?.connected === "boolean" ? st.connected : null };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}
/** Keeps the state a card drew, for its next loading (this device only). */
export function useKeepShape(id: string, shape: string | null): void {
  useEffect(() => {
    if (!shape) return;
    try { window.localStorage.setItem(SHAPES_KEY, JSON.stringify({ ...parseShapes(stored()), [id]: { s: shape, d: phaseOf(Date.now()) } })); } catch { /* a convenience only */ }
  }, [id, shape]);
}

/** `children` laid out for its size only: unseen, inert, with no ids and no test names. */
export function Unseen({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.setAttribute("inert", "");
    for (const n of Array.from(el.querySelectorAll("*"))) for (const a of Array.from(n.attributes)) if (/^(data-|id$|title$|aria-label$|aria-controls$)/.test(a.name)) n.removeAttribute(a.name);
  }, []);
  return <AiContextNone><div ref={ref} aria-hidden="true" className="pointer-events-none invisible">{children}</div></AiContextNone>;
}

export default function CardGhost({ card, title, words, shape, children }: { card: string; title: string; words: string; /** The state laid out, for the layout check. */ shape: string; children: ReactNode }) {
  return (
    <div className="relative" data-card={card} data-testid={card} data-state="loading" data-shape={shape}>
      <Unseen>{children}</Unseen>
      <Card className="absolute inset-0">
        <CardContent className="p-3 text-[12px] text-muted-foreground sm:p-4"><span className="font-semibold text-foreground">{title}</span> {words}</CardContent>
      </Card>
    </div>
  );
}

/** The room of the nearest-level banner, with an example level, while the model reads (ModelsPanel.tsx ModelsStatus). */
const LEAD_EXAMPLE = modelLead(7061, [{ kind: "zeroGamma", price: 7055 }, { kind: "callWall", price: 7110 }]);
export function LeadRoom({ symbolLabel, viewLabel, nowMs }: { symbolLabel: string; viewLabel: string; nowMs: number }) {
  return (
    <Unseen>
      <ModelLeadBanner symbolLabel={symbolLabel} viewLabel={viewLabel} lead={LEAD_EXAMPLE} status={{ session: "live", stale: false, chainStale: null, levelsAtMs: nowMs, priceAtMs: nowMs, priceFrom: "model", nowMs }} />
    </Unseen>
  );
}
