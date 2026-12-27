/**
 * AiContext.tsx — "Copy for AI", one button per tab (straight-alpha rule, owner 2026-12-08).
 *
 * Each card on a tab registers its full context (its straight read plus every line it tucks into Details,
 * figures with their n, rules, read times) with useAiCard. AiContextButton writes all of them out with
 * shared/aiContext.ts formatAiContext and copies the text to the clipboard, for the owner to paste into their own
 * AI. The desk calls no AI and sends nothing anywhere: the text is built in the browser and copied, nothing else.
 *
 *   <AiContextProvider tab="Heatseeker" expected={[{ id, title, why }]}>  ...cards...  </AiContextProvider>
 *   useAiCard({ id: "heat-header", title: "Map header", read, readAt, figures, details });
 *   <AiContextButton />
 *
 * `expected` names cards whose panels may not be mounted (a closed section): when one has not registered, the
 * copied text says it was not read on this screen instead of leaving it out silently.
 */
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { formatAiContext, type AiCardContext, type AiCardNotLoaded } from "@shared/aiContext";
import { etDate } from "@shared/exchangeCalendar";
import { etTimeLabel } from "@shared/etTime";
import { defineLevel } from "@shared/levelGlossary";

/** The glossary's definition of each named level, as lines for a card's AI context (what DefineLevel opens on tap). */
export function definitionLines(labels: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const l of labels) {
    const d = defineLevel(l);
    if (!d || seen.has(d.name)) continue;
    seen.add(d.name);
    out.push(`Definition, ${d.name.toLowerCase()}: ${d.means} Where the number comes from: ${d.from} What it is not: ${d.not}`);
  }
  return out;
}

interface Registry {
  tab: string;
  cards: Map<string, AiCardContext>;
  expected: AiCardNotLoaded[];
}

const Ctx = createContext<Registry | null>(null);

export function AiContextProvider({ tab, expected = [], children }: { tab: string; expected?: AiCardNotLoaded[]; children: ReactNode }) {
  const reg = useRef<Registry>({ tab, cards: new Map(), expected });
  reg.current.tab = tab;
  reg.current.expected = expected;
  return <Ctx.Provider value={reg.current}>{children}</Ctx.Provider>;
}

/** Cards inside say nothing to Copy for AI: a card laid out only for its size (models/CardGhost.tsx). */
export function AiContextNone({ children }: { children: ReactNode }) {
  return <Ctx.Provider value={null}>{children}</Ctx.Provider>;
}

/**
 * A panel's cards on a Workspace board (docs/HMDI_FRAMEWORK.md section 5.3): every card registered inside is filed
 * under `prefix:` its own id, with the panel's label before its title, so two copies of one card on a board (two
 * heat maps, two charts) do not overwrite each other in Copy for AI.
 */
const ScopeCtx = createContext<{ prefix: string; label: string } | null>(null);
export function AiCardScope({ prefix, label, children }: { prefix: string; label: string; children: ReactNode }) {
  const v = useMemo(() => ({ prefix, label }), [prefix, label]);
  return <ScopeCtx.Provider value={v}>{children}</ScopeCtx.Provider>;
}

/**
 * The cards registered inside one card of a stack or a board (Copy image, client/src/components/CardImageButton.tsx):
 * kept beside the tab's registry, by card id, so a picture that cannot be captured can be drawn from that card's own
 * Copy for AI text. It changes nothing in what Copy for AI copies.
 */
export type AiCardTrackMap = Map<string, AiCardContext>;
const TrackCtx = createContext<AiCardTrackMap | null>(null);
export function AiCardTrack({ track, children }: { track: AiCardTrackMap; children: ReactNode }) {
  return <TrackCtx.Provider value={track}>{children}</TrackCtx.Provider>;
}
/** The text of the cards a track holds, as Copy for AI writes them (empty when it holds none). */
export function aiTrackText(track: AiCardTrackMap | null | undefined, tab: string, only?: (id: string) => boolean): string {
  const cards = [...(track?.values() ?? [])].filter((c) => !only || only(c.id));
  if (!cards.length) return "";
  const now = Date.now();
  return formatAiContext({ tab, copiedAt: `${etTimeLabel(now)} on ${etDate()}`, cards, notLoaded: [] });
}

/** Register (and keep current) one card's full context. A null card registers nothing. */
export function useAiCard(given: AiCardContext | null): void {
  const reg = useContext(Ctx);
  const scope = useContext(ScopeCtx);
  const track = useContext(TrackCtx);
  const card = given && scope ? { ...given, id: `${scope.prefix}:${given.id}`, title: `${scope.label}: ${given.title}` } : given;
  const key = card ? JSON.stringify(card) : "";
  const idRef = useRef<string | null>(null);
  // The entry this hook wrote: it removes only its own, so a parent that stops registering a card in the same
  // render a child starts registering it (child effects run first) does not delete the child's entry.
  const mine = useRef<AiCardContext | null>(null);
  useEffect(() => {
    if (!reg) return;
    if (idRef.current && (!card || idRef.current !== card.id) && reg.cards.get(idRef.current) === mine.current) reg.cards.delete(idRef.current);
    if (card) { reg.cards.set(card.id, card); idRef.current = card.id; mine.current = card; } else { idRef.current = null; mine.current = null; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reg, key]);
  useEffect(() => () => { if (reg && idRef.current && reg.cards.get(idRef.current) === mine.current) reg.cards.delete(idRef.current); }, [reg]);
  // The same card in its stack card's or board panel's track (Copy image's text fallback), its own entry only.
  useEffect(() => {
    if (!track || !card) return;
    track.set(card.id, card);
    return () => { if (track.get(card.id) === card) track.delete(card.id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track, key]);
}

/** The name of the tab whose Copy for AI a card is under (null outside every provider). */
export function useAiContextTab(): string | null {
  return useContext(Ctx)?.tab ?? null;
}

/** The tab's text as it would be copied now (also used by the copy button). */
export function useAiContextText(): () => string {
  const reg = useContext(Ctx);
  return useMemo(() => () => {
    if (!reg) return "";
    const now = Date.now();
    return formatAiContext({ tab: reg.tab, copiedAt: `${etTimeLabel(now)} on ${etDate()}`, cards: [...reg.cards.values()], notLoaded: reg.expected });
  }, [reg]);
}

/** How the text reached the clipboard: the Clipboard API (secure pages: https, localhost), the older copy command
 *  (plain-http pages, where the browser does not offer navigator.clipboard), or neither. */
export type CopyPath = "clipboard" | "copy-command" | "none";

export async function copyText(text: string): Promise<CopyPath> {
  try { await navigator.clipboard.writeText(text); return "clipboard"; } catch { /* fall through */ }
  try {
    const ta = document.createElement("textarea");
    // iOS Safari: a readonly textarea needs an explicit selection range, and a font under 16px makes it zoom the page.
    ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0"; ta.style.fontSize = "16px";
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, ta.value.length); const ok = document.execCommand("copy"); ta.remove(); return ok ? "copy-command" : "none";
  } catch { return "none"; }
}

/**
 * The button also keeps the last text it copied on itself (data-ai-copied) and how it copied it (data-ai-path).
 * A page served over plain http (the CI sample edition on the runner's address, or the app on a home network)
 * is not a secure context, so the browser offers no navigator.clipboard there: the copy goes through the older
 * copy command, and a script cannot read the clipboard back. The phone scan reads the copied text from here.
 */
export function AiContextButton({ testId, className = "", compact = false }: { testId: string; className?: string; /** On the phone's folded strip line: "AI" beside the copy mark, the full name as its accessible name. */ compact?: boolean }) {
  const build = useAiContextText();
  const [state, setState] = useState<"ok" | "fail" | null>(null);
  const [copied, setCopied] = useState<{ text: string; path: CopyPath } | null>(null);
  useEffect(() => {
    if (!state) return;
    const t = setTimeout(() => setState(null), 4000);
    return () => clearTimeout(t);
  }, [state]);
  const onCopy = async () => {
    const text = build();
    const path = await copyText(text);
    setCopied({ text, path });
    setState(path !== "none" ? "ok" : "fail");
  };
  return (
    <button
      type="button"
      onClick={onCopy}
      data-bc-image-skip=""
      data-testid={testId}
      data-ai-chars={copied ? copied.text.length : undefined}
      data-ai-path={copied?.path}
      data-ai-copied={copied?.text}
      title="Copies every card on this tab, with what its Details hold, as text for your own AI. The desk calls no AI."
      aria-label={compact && !state ? "Copy for AI" : undefined}
      className={`inline-flex ${compact ? "min-h-[44px]" : "min-h-[32px]"} items-center gap-1.5 rounded-lg border border-border/40 bg-card/40 px-3 text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground ${className}`}
    >
      {state === "ok" ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
      {state === "ok" ? "Copied" : state === "fail" ? "Copy blocked" : compact ? "AI" : "Copy for AI"}
    </button>
  );
}
