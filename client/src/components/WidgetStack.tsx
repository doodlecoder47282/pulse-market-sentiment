/**
 * WidgetStack — a fixed tab's "Customize" stack (docs/HMDI_FRAMEWORK.md section 4).
 * Every card on the tab is a registered panel (client/src/workspace/registry.tsx, the one registry): move it up or
 * down, hide it, collapse it to its header, add any stack panel from anywhere on the site, reset the tab, or put the
 * card on a Workspace board ("Add to a board").
 * - One order for every screen class, so the iPhone and the Mac show the same stack.
 * - Saved on the server (/api/layout/:tab, table widget_layouts, with the collapsed set) after 800 ms of stillness;
 *   a failed save says so and retries; the demo keeps changes on screen only (widgetLayoutStore.ts).
 * - Controls are 44 px under 1024 px, text 13 px from 1024 px; the tab swipe is off while customizing.
 * - A collapsed card draws only its header (its panel is not mounted, so it does not poll) with an Expand button.
 * - `pairs`: two cards that share a row from 1024 px while they sit next to each other (Outlook's levels and expiries);
 *   a third entry gives the row its own grid classes (the Chart tab's Net premium and Contract chart, side by side from
 *   1280 px as before).
 * - `frames`: cards drawn inside one box while they sit together, so a tab split into cards keeps its shape (the Chart
 *   tab's watchlist rail beside its chart column; shared/widgetStack.ts stackBlocks).
 * - `bare`: while not customizing, a card that is not collapsed is drawn with no box of its own; a hidden marker keeps its
 *   id and place (data-widget). The page's glass plates are given by structure (client/src/index.css, "Loose text"), so
 *   a tab split into cards keeps the elements it had, and with them the look it had (the Chart tab).
 * - `local`: the components of cards whose module the tab has already loaded (the tab's own cards, by key). The registry's
 *   components are lazy, and a lazy component suspends once even when its module is in memory: sixteen cards from one
 *   loaded module were sixteen suspensions on every tab mount (the Trade Desk). A card named here is drawn at once from
 *   the component given; the keys, titles and rules are still the registry's, and every other card is its lazy one.
 * - `wide`: from 1920 px the stack lays its cards on twelve columns (client/src/screens.css, "The wide tier"): a card
 *   named here takes that many of them (and, with a second number, that many from 2560 px), so cards sit two or three
 *   across in the stack's own order where each stretched over a row; every other card keeps the whole row. Not while
 *   customizing: the stack is one column then, each card under its controls.
 * - `head`: drawn under the toolbar and above the cards, in the stack's own spacing; never moved or hidden (the Models
 *   tab's rotation chip and Copy for AI, its control bar and the build's state, which every card below follows).
 * - Copy image (owner, 2026-12-13; CardImageButton.tsx): the toolbar's "Image" lists every card drawn (and the named
 *   cards inside each) and copies the one picked as a picture; each card's Customize row has its own button. Nothing
 *   on the page moves: the button sits in the toolbar's row, and the capture is loaded only when pressed.
 */
import { Fragment, Suspense, useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { REGISTRY, type PanelEntry } from "@/workspace/registry";
import type { PanelProps } from "@/workspace/registry";
import ErrorBoundary from "@/components/ErrorBoundary";
import { PanelSkeleton } from "@/components/ui/panel-skeleton";
import AddToBoard from "@/workspace/AddToBoard";
import { AiCardTrack, aiTrackText, useAiContextTab, type AiCardTrackMap } from "@/components/AiContext";
import { CardImageButton, CardImageMenu, discoveredEntries, innerCardTitle, innerCards, type CardImageEntry, type CardImageSource } from "@/components/CardImageButton";
import { addWidget, hideWidget, moveWidget, setCollapsed, stackBlocks, type StackFrame, type StackPair } from "@shared/widgetStack";
import { STACK_SAVE_TEXT, useWidgetLayout } from "@/components/widgetLayoutStore";
import {
  SlidersHorizontal,
  Check,
  ChevronUp,
  ChevronDown,
  Minimize2,
  Maximize2,
  EyeOff,
  LayoutGrid,
  Plus,
  RotateCcw,
  X,
} from "lucide-react";

// The one panel registry (client/src/workspace/registry.tsx, shared with the Workspace boards). A stack offers the
// panels that may sit on a fixed tab (an entry with tabs), keys and labels unchanged so saved stacks still load.
const WIDGET_REGISTRY: Record<string, PanelEntry> = Object.fromEntries(Object.values(REGISTRY).filter((e) => e.tabs.length > 0).map((e) => [e.key, e]));

/** Toolbar buttons: 44 px under 1024 px, 13 px text from 1024 px. */
const TOOL = "inline-flex min-h-[44px] items-center gap-1.5 rounded-md border px-3 text-[12px] font-mono uppercase tracking-wider transition disabled:opacity-50 lg:min-h-[36px] lg:text-[13px]";
const ICON = "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-border/60 text-muted-foreground transition enabled:hover:text-foreground disabled:opacity-30 lg:h-9 lg:w-9";
const SAVE_TONE: Record<string, string> = {
  saving: "border-sky-500/40 text-sky-300",
  retrying: "border-amber-500/50 text-amber-300",
  refused: "border-rose-500/50 text-rose-300",
  demo: "border-border/60 text-muted-foreground",
};

/** A frame as a tab draws it: `rail` is the rail card (or null), `rows` each row of the frame's run as drawn. */
export type StackFrameView = StackFrame & { render: (p: { rail: ReactNode | null; rows: Array<{ ids: string[]; node: ReactNode }> }) => ReactNode };

export default function WidgetStack({ tab, defaults, lead, head, pairs, frames, local, bare = false, wide, spacing = "space-y-4 sm:space-y-6", onEditingChange, imageLabel, drawOrder, headFirst = false, toolsHidden = false }: {
  /** The order drawn while not customizing (the phone's Models tab puts its chart first); the saved order is untouched. */
  drawOrder?: (order: readonly string[]) => string[];
  /** The head above the toolbar: the tab's own bar then opens and closes the toolbar. */
  headFirst?: boolean;
  /** The toolbar put away (never while customizing, saving or after a failed save: those are said there). */
  toolsHidden?: boolean;
  /** The word on the toolbar's image button ("One card" where the tab has a picture of its own). */
  imageLabel?: string;
  tab: string;
  defaults: string[];
  /** Drawn at the left of the toolbar row (the tab's "Copy for AI"), so it takes no row of its own. */
  lead?: ReactNode;
  /** Drawn under the toolbar, above the cards: the tab's own controls that every card follows (not a card). */
  head?: ReactNode;
  /** Cards that share a row from 1024 px while they sit next to each other, first then second (and the row's classes). */
  pairs?: ReadonlyArray<StackPair>;
  /** Cards drawn inside one box while they sit together (shared/widgetStack.ts stackBlocks). */
  frames?: ReadonlyArray<StackFrameView>;
  /** Components already loaded with the tab, by card key: drawn in place of the registry's lazy one (same card). */
  local?: Readonly<Record<string, ComponentType<PanelProps>>>;
  /** Cards drawn with no box of their own while not customizing (a hidden marker holds the id). */
  bare?: boolean;
  /** From 1920 px: the columns of twelve a card takes (and from 2560 px, when a second number is given). */
  wide?: Readonly<Record<string, number | readonly [number, number]>>;
  /** The gap between rows (Outlook keeps its own). */
  spacing?: string;
  /** Told when customizing starts and stops (the page turns the tab swipe off meanwhile). */
  onEditingChange?: (on: boolean) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [boardFor, setBoardFor] = useState<string | null>(null);
  const { layout, state, error, changed, ready, readFailed, retryRead, set, reset } = useWidgetLayout(tab, defaults);
  // Copy image (CardImageButton.tsx): the stack's element, and each card's Copy for AI entries for the text fallback.
  const rootRef = useRef<HTMLDivElement | null>(null);
  const tracks = useRef(new Map<string, AiCardTrackMap>());
  const track = (id: string) => { let t = tracks.current.get(id); if (!t) { t = new Map(); tracks.current.set(id, t); } return t; };
  const aiTab = useAiContextTab() ?? tab;
  // Customize opens only once the saved layout has been read: a change built on the defaults would overwrite the
  // layout saved on another device.
  useEffect(() => { if (!ready) setEditing(false); }, [ready]);

  useEffect(() => { onEditingChange?.(editing); }, [editing, onEditingChange]);
  useEffect(() => () => onEditingChange?.(false), [onEditingChange]);

  const move = (id: string, dir: -1 | 1) => set(moveWidget(layout, id, dir));
  const hide = (id: string) => { set(hideWidget(layout, id)); if (boardFor === id) setBoardFor(null); };
  const collapse = (id: string, on: boolean) => set(setCollapsed(layout, id, on));
  const add = (id: string) => { set(addWidget(layout, id)); setAddOpen(false); };

  // widgets not currently in this stack — from anywhere on the site
  const addable = Object.keys(WIDGET_REGISTRY).filter((id) => !layout.order.includes(id));
  // The save state while customizing, and after it while a change is not saved (the demo: only once a change is made).
  const showState = editing || (state !== "saved" && (state !== "demo" || changed));

  // A card's own elements as drawn: in a bare stack what lies between its marker and its hidden end mark; otherwise what
  // its wrapper holds besides the Customize row. Read at the click, so it follows moves, frames and slots.
  const cardNodes = (id: string): HTMLElement[] => {
    const root = rootRef.current;
    if (!root) return [];
    const mark = Array.from(root.querySelectorAll<HTMLElement>("[data-widget]")).find((el) => el.getAttribute("data-widget") === id && el.closest(`[data-testid="widgets-${tab}"]`) === root);
    if (!mark || mark.getAttribute("data-collapsed") === "1") return [];
    const out: HTMLElement[] = [];
    if (bare) for (let n = mark.nextElementSibling as HTMLElement | null; n && n.getAttribute("data-widget-end") !== id && !n.hasAttribute("data-widget"); n = n.nextElementSibling as HTMLElement | null) out.push(n);
    else for (const k of Array.from(mark.children) as HTMLElement[]) if (!k.matches('[data-testid^="widget-controls-"]')) out.push(k);
    return out.filter((n) => n.getClientRects().length > 0);
  };
  const imageSource = (id: string): CardImageSource => ({
    title: WIDGET_REGISTRY[id]?.title ?? id, key: id, nodes: () => cardNodes(id), aiText: () => aiTrackText(tracks.current.get(id), aiTab),
  });
  // The list the toolbar's Image button offers: each card drawn, then the cards inside it that carry their own name.
  const imageEntries = (self: HTMLElement | null): CardImageEntry[] => {
    const out: CardImageEntry[] = [];
    for (const id of layout.order) {
      if (!WIDGET_REGISTRY[id] || layout.collapsed.includes(id)) continue;
      const nodes = cardNodes(id);
      if (!nodes.length) continue;
      out.push({ id, title: WIDGET_REGISTRY[id].title, inner: false, source: imageSource(id) });
      for (const el of innerCards(nodes)) {
        const sub = el.getAttribute("data-card") ?? "";
        const title = innerCardTitle(el);
        out.push({ id: `${id}--${sub}`, title, inner: true, source: { title, key: id, nodes: () => (el.isConnected ? [el] : []), aiText: () => aiTrackText(tracks.current.get(id), aiTab, (x) => x === sub || x.endsWith(`:${sub}`)) || aiTrackText(tracks.current.get(id), aiTab) } });
      }
    }
    // Then the tab's other cards, outside the stack (Signals' Today card and Flow Tide, a tab's head), read the same way.
    const root = rootRef.current;
    const panel = (self?.closest("[role='tabpanel']") as HTMLElement | null) ?? null;
    if (root && panel) out.push(...discoveredEntries(panel, (el) => root.contains(el) || el.contains(root)));
    return out;
  };

  const item = (id: string, idx: number, inPair: boolean) => {
    const w = WIDGET_REGISTRY[id];
    if (!w) return null;
    const Panel = (local?.[id] ?? w.component) as ComponentType<PanelProps>;
    const collapsed = layout.collapsed.includes(id);
    // The card's share of the wide tier's twelve columns: on its own box, or on the marker before a card with no box.
    // A card collapsed to its header has none: the header takes a row, and its neighbour fills its own.
    const share = collapsed ? undefined : wide?.[id];
    const w3 = share == null ? undefined : typeof share === "number" ? share : share[0];
    const w4 = share == null || typeof share === "number" ? undefined : share[1];
    const panel = (
      <ErrorBoundary compact label={w.title}>
        <Suspense fallback={<PanelSkeleton variant="chart" />}><AiCardTrack track={track(id)}><Panel ticker={null} instanceId={id} size={null} /></AiCardTrack></Suspense>
      </ErrorBoundary>
    );
    const controls = editing ? (
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-1" data-testid={`widget-controls-${id}`}>
            <span className="min-w-0 flex-[1_1_140px] break-words">
              <span className="bc-poster text-[15px] uppercase tracking-wide text-emerald-200 lg:text-[16px]">{w.title}</span>
              <span className="ml-2 text-[13px] text-muted-foreground">from {w.home}{collapsed ? ", collapsed" : ""}</span>
            </span>
            <span className="flex flex-wrap items-center gap-1">
              <button type="button" aria-label={`Move ${w.title} up`} disabled={idx === 0} onClick={() => move(id, -1)} data-testid={`widget-up-${id}`} className={ICON}>
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              </button>
              <button type="button" aria-label={`Move ${w.title} down`} disabled={idx === layout.order.length - 1} onClick={() => move(id, 1)} data-testid={`widget-down-${id}`} className={ICON}>
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              </button>
              <button type="button" aria-label={collapsed ? `Expand ${w.title}` : `Collapse ${w.title} to its header`} aria-pressed={collapsed} onClick={() => collapse(id, !collapsed)} data-testid={`widget-collapse-${id}`} className={ICON}>
                {collapsed ? <Maximize2 className="h-4 w-4" aria-hidden="true" /> : <Minimize2 className="h-4 w-4" aria-hidden="true" />}
              </button>
              <button type="button" aria-label={`Hide ${w.title}`} onClick={() => hide(id)} data-testid={`widget-hide-${id}`} className={`${ICON} hover:border-rose-500/50 hover:text-rose-400`}>
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              </button>
              <CardImageButton source={imageSource(id)} testId={`widget-image-${id}`} size="h-11 w-11 rounded-md border border-border/60 lg:h-9 lg:w-9" />
              <button type="button" aria-label={`Add ${w.title} to a Workspace board`} aria-haspopup="menu" aria-expanded={boardFor === id} onClick={() => setBoardFor((cur) => (cur === id ? null : id))} data-testid={`widget-board-${id}`} className={ICON}>
                <LayoutGrid className="h-4 w-4" aria-hidden="true" />
              </button>
            </span>
            {boardFor === id && <div className="basis-full"><AddToBoard panelKey={id} onClose={() => setBoardFor(null)} /></div>}
          </div>
    ) : null;
    const header = !editing && collapsed ? (
            <div className="bc-glass-card flex min-h-[44px] items-center gap-2 rounded-xl border border-border/60 pl-3 pr-1 lg:min-h-[40px]" data-testid={`widget-collapsed-${id}`}>
              <span className="bc-poster min-w-0 flex-1 break-words text-[15px] uppercase tracking-wide text-foreground lg:text-[16px]">{w.title}</span>
              <button type="button" aria-expanded={false} aria-label={`Expand ${w.title}`} onClick={() => collapse(id, false)} data-testid={`widget-expand-${id}`}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md px-3 text-[13px] text-muted-foreground transition hover:text-foreground lg:min-h-[36px]">
                <Maximize2 className="h-4 w-4" aria-hidden="true" /> Expand
              </button>
            </div>
    ) : null;
    if (bare) {
      // The panel keeps one place under one parent in every mode (customizing or not), so turning Customize on and off
      // never draws it again: its view, picks and typed text stay. The marker before it holds the id, and the controls
      // while customizing or the header while collapsed; otherwise it is hidden and the card has no box of its own.
      const marker = (
        <div data-widget={id} data-collapsed={collapsed ? "1" : "0"} hidden={!controls && !header} data-w3n={inPair ? undefined : w3} data-w4n={inPair ? undefined : w4}
          className={editing ? "rounded-lg border border-dashed border-emerald-500/40 p-1.5 sm:p-2" : undefined}>
          {controls}
          {header}
        </div>
      );
      // In a pair the two sit in a stable one-column grid, so the card still fills the row's height as it did.
      // A hidden end mark after the panel (display none: no box, no gap) tells Copy image where the card's own elements end.
      const end = collapsed ? null : <span hidden data-widget-end={id} />;
      if (inPair) return <div key={id} data-w3={w3} data-w4={w4} className={`grid min-w-0 grid-cols-[minmax(0,1fr)]${editing ? " content-start gap-2" : ""}`}>{marker}{collapsed ? null : panel}{end}</div>;
      return <Fragment key={id}>{marker}{collapsed ? null : panel}{end}</Fragment>;
    }
    return (
      <div
        key={id}
        data-widget={id}
        data-collapsed={collapsed ? "1" : "0"}
        data-w3={w3}
        data-w4={w4}
        className={`${inPair ? "min-w-0 " : ""}${editing ? "rounded-lg border border-dashed border-emerald-500/40 p-1.5 sm:p-2" : ""}`.trim() || undefined}
      >
        {controls}
        {collapsed ? header : panel}
      </div>
    );
  };

  const row = (ids: string[]) => {
    if (ids.length !== 2) return item(ids[0], layout.order.indexOf(ids[0]), false);
    const cls = pairs?.find(([x, y]) => x === ids[0] && y === ids[1])?.[2] ?? "grid gap-4 lg:grid-cols-2";
    // On the wide tier a pair whose two cards have a share of their own joins the stack's columns.
    const flat = wide?.[ids[0]] != null && wide?.[ids[1]] != null ? " bc-wide-flat" : "";
    return (
      <div key={ids.join("+")} className={cls + flat} data-widget-pair={ids.join("+")}>
        {ids.map((id) => item(id, layout.order.indexOf(id), true))}
      </div>
    );
  };

  return (
    <div ref={rootRef} className={wide ? `${spacing} bc-wide-grid` : spacing} data-testid={`widgets-${tab}`} data-editing={editing ? "1" : "0"} data-save-state={state} data-no-swipe={editing ? "" : undefined}>
      {headFirst && head}
      {/* Toolbar */}
      <div className={toolsHidden && !showState ? "hidden" : headFirst ? "flex flex-wrap items-center gap-2 rounded-xl border border-border/60 bg-card/40 p-2 [&>button]:flex-1 [&>button]:justify-center [&>[data-widgets-lead]]:w-full" : "flex flex-wrap items-center justify-end gap-2"} data-testid={`widgets-toolbar-${tab}`}>
        {lead ? <div className="mr-auto" data-widgets-lead="">{lead}</div> : null}
        {showState && (
          <span className={`inline-flex min-h-[28px] items-center rounded border px-2 text-[13px] ${SAVE_TONE[state] ?? "border-emerald-500/40 text-emerald-300"}`} data-testid={`widgets-save-${tab}`} role="status" title={error ?? undefined}>
            {STACK_SAVE_TEXT[state]}
          </span>
        )}
        {editing && (
          <button
            type="button"
            onClick={() => { reset(); setBoardFor(null); }}
            data-testid={`widgets-reset-${tab}`}
            className={`${TOOL} border-border/60 text-muted-foreground hover:border-border hover:text-foreground`}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Reset
          </button>
        )}
        <CardImageMenu tab={tab} entries={imageEntries} toolClass={TOOL} label={imageLabel} />
        <button
          type="button"
          onClick={() => { if (!ready) return; setEditing((v) => !v); setAddOpen(false); setBoardFor(null); }}
          disabled={!ready}
          title={ready ? undefined : readFailed ? "The saved layout has not been read yet" : "Reading the saved layout"}
          aria-pressed={editing}
          data-testid={`widgets-toggle-${tab}`}
          className={`${TOOL} ${
            editing
              ? "border-emerald-500/60 bg-emerald-500/10 text-emerald-300"
              : "border-border/60 text-muted-foreground hover:border-border hover:text-foreground"
          }`}
        >
          {editing ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />}
          {editing ? "Done" : "Customize"}
        </button>
      </div>
      {readFailed && (
        <p role="status" className="flex flex-wrap items-center justify-end gap-2 text-[13px] text-amber-200" data-testid={`widgets-read-${tab}`}>
          <span>Layout not loaded, retrying.</span>
          <button type="button" onClick={retryRead} data-testid={`widgets-read-retry-${tab}`}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border border-amber-500/50 px-3 text-[13px] text-amber-200 transition hover:text-foreground lg:min-h-[36px]">
            Try again
          </button>
        </p>
      )}
      {error && (state === "retrying" || state === "refused") && (
        <p className="text-[13px] text-amber-200" data-testid={`widgets-save-error-${tab}`}>Last save failed: {error}</p>
      )}
      {!headFirst && head}

      {/* Widgets, one row each, or two side by side for a pair; a frame's cards inside its box */}
      {stackBlocks(drawOrder && !editing ? drawOrder(layout.order) : layout.order, pairs, frames).map((block, i, all) => {
        const rows = block.rows.map((ids) => ({ ids, node: row(ids) }));
        const f = block.frame ? frames?.find((x) => x.id === block.frame) : null;
        if (!f) return rows[0].node;
        // Keyed by the frame and its place among that frame's blocks, so a move inside it reorders its cards rather than
        // drawing them again.
        const nth = all.slice(0, i).filter((x) => x.frame === block.frame).length;
        return (
          <Fragment key={`frame:${f.id}:${nth}`}>
            {f.render({ rail: block.rail ? item(block.rail, layout.order.indexOf(block.rail), false) : null, rows })}
          </Fragment>
        );
      })}

      {/* Add widget — pull any panel from anywhere on the site */}
      {editing && (
        <div className="rounded-lg border border-dashed border-border/60 p-3" data-testid={`widgets-addbox-${tab}`}>
          {!addOpen ? (
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              disabled={addable.length === 0}
              data-testid={`widgets-add-${tab}`}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-md text-[12px] font-mono uppercase tracking-wider text-muted-foreground transition hover:text-foreground disabled:opacity-40 lg:min-h-[36px] lg:text-[13px]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {addable.length === 0 ? "All widgets placed" : "Add widget from anywhere"}
            </button>
          ) : (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[13px] text-muted-foreground">Add a widget</span>
                <button type="button" aria-label="Close" onClick={() => setAddOpen(false)} className="inline-flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground hover:text-foreground lg:h-8 lg:w-8">
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {addable.map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => add(id)}
                    data-testid={`widget-add-${id}`}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-border/60 px-3 text-[13px] text-foreground/90 transition hover:border-emerald-500/50 hover:text-emerald-300 lg:min-h-[36px]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    {WIDGET_REGISTRY[id].title}
                    <span className="text-[13px] text-muted-foreground">{WIDGET_REGISTRY[id].home}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
