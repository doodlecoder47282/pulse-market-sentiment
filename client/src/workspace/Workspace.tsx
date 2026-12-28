// client/src/workspace/Workspace.tsx
//
// The Workspace tab (docs/HMDI_FRAMEWORK.md sections 4 to 8): named boards of panels the user builds, drags, resizes
// and auto-arranges, saved on the server so the iPhone and the Mac show the same boards.
//
//   Header   board switcher (new, rename, delete with a confirm, reset to the preset), the board's ticker box, Add
//            panel (a searchable list from the one registry), Auto-arrange, Fit to screen height (desktop and wide),
//            the save state, Copy for AI, and the board's Details.
//   Panels   a glass card with an Anton header: the header drags the panel, the corner resizes it, a pin keeps the
//            panel on its own ticker (shown as a chip), and a close button removes it.
//   Keyboard on a panel's header: Enter picks it up, arrows move it, Shift with arrows resizes it, Enter drops it,
//            Escape puts it back.
//   Phone    (under 600 px) one column; "Arrange" shows 44 px up and down buttons on each panel; no long-press drag,
//            and the tab swipe is off while arranging.
//
// The board ticker never changes the Chart tab's ticker (TickerContext's activeChart): panels get it as a prop.
// Panels off screen are not mounted (their polling stops; react-query keeps their last answer), and react-query does
// not poll while the browser tab is hidden. A board reads at most 8 option chains (shared/workspacePanels.ts).
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as RKeyboardEvent, type PointerEvent as RPointerEvent, type ReactNode, type RefObject } from "react";
import { ArrowDown, ArrowUp, Check, ChevronsUp, LayoutGrid, Maximize2, MoreHorizontal, Pin, PinOff, Plus, RotateCcw, Search, X } from "lucide-react";
import ErrorBoundary from "@/components/ErrorBoundary";
import CardDetails from "@/components/CardDetails";
import { AiCardScope, AiCardTrack, AiContextButton, AiContextProvider, aiTrackText, type AiCardTrackMap } from "@/components/AiContext";
import { CardImageButton, CardImageMenu, type CardImageEntry } from "@/components/CardImageButton";

// Copy image: each panel's Copy for AI entries (its picture's text fallback), by panel id, for the panel's own button
// and the board's Image list.
const PANEL_TRACKS = new Map<string, AiCardTrackMap>();
function panelTrack(id: string): AiCardTrackMap { let t = PANEL_TRACKS.get(id); if (!t) { t = new Map(); PANEL_TRACKS.set(id, t); } return t; }
const panelNodes = (id: string): HTMLElement[] => { const b = document.querySelector(`[data-testid="ws-panel-body-${CSS.escape(id)}"]`); return b ? (Array.from(b.children) as HTMLElement[]) : []; };
/** A panel off screen is paused (it draws "Paused off screen"): brought on screen and given a moment to draw first. */
async function panelOnScreen(id: string): Promise<void> {
  const el = document.querySelector<HTMLElement>(`[data-panel-id="${CSS.escape(id)}"]`);
  if (!el) return;
  const drawn = () => el.getAttribute("data-on-screen") === "1" && !el.querySelector('[data-testid="ws-panel-paused"]');
  if (drawn()) return;
  el.scrollIntoView({ block: "center" });
  for (let i = 0; i < 40 && !drawn(); i++) await new Promise((r) => setTimeout(r, 100));
  // Its first read: the panel's own requests answer within a moment on a warm page.
  await new Promise((r) => setTimeout(r, 1200));
}
import {
  CLASS_COLS, FIT_GAP_PX, GAP_PX, ROW_PX, autoArrange, classForWidth, closeGap, columnStep, firstFit, fitRows, nudge, moveItem, phoneMove, phoneOrder, readingOrder,
  nextGridBox, placeNew, rectPx, resizeItem, snapCells, totalRows, type GridBox, type Item, type ScreenClass,
} from "@shared/workspaceLayout";
import {
  MAX_BOARDS, MAX_CHAIN_TICKERS, MAX_NAME, MAX_PANELS, PANELS, boardLayout, usableSize, chainBudgetProblem, chainTickers, cleanName, newPanelId, normalizeTicker,
  panelMeta, panelTicker, presetBoard, checkPanelView, type Board, type BoardPanel, type PanelView,
} from "@shared/workspacePanels";
import { REGISTRY } from "./registry";
import { useBoards, type SaveState } from "./useBoards";
import { ACTIVE_BOARD_KEY, takeRequestedBoard } from "./handoff";
import { FlowActionsProvider, type BoardFlowActions } from "@/components/FlowRowMenu";
import { requestContract, sameTicker, scrollWhenReady } from "@/lib/contractIntent";
import { boardTickerOf } from "@shared/flowRowTicker";

const ACTIVE_KEY = ACTIVE_BOARD_KEY;
const FIT_KEY = "batcave:workspace:fit";
const readPref = (k: string) => { try { return window.localStorage.getItem(k); } catch { return null; } };
const writePref = (k: string, v: string) => { try { window.localStorage.setItem(k, v); } catch { /* per-device convenience only */ } };

/** Controls: 44 px under 1024 px; text 13 px from 1024 px. */
const BTN = "inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-md border border-border/60 px-2.5 text-[13px] text-muted-foreground transition hover:border-border hover:text-foreground disabled:opacity-40 lg:min-h-[34px] lg:min-w-[34px]";
const ICON_BTN = "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground transition hover:bg-muted/30 hover:text-foreground lg:h-8 lg:w-8";
const HEADER_PX = { phone: 44, tablet: 44, desktop: 36, wide: 36 } as const;

const SAVE_TEXT: Record<SaveState, string> = {
  loading: "reading boards",
  saved: "saved",
  saving: "saving",
  retrying: "not saved, retrying",
  demo: "demo: not saved",
  notread: "boards not read, retrying",
  refused: "not saved",
};
const SAVE_TONE: Record<SaveState, string> = {
  loading: "border-border/60 text-muted-foreground",
  saved: "border-emerald-500/40 text-emerald-300",
  saving: "border-sky-500/40 text-sky-300",
  retrying: "border-amber-500/50 text-amber-300",
  demo: "border-border/60 text-muted-foreground",
  notread: "border-amber-500/50 text-amber-300",
  refused: "border-rose-500/50 text-rose-300",
};

function useViewport() {
  const get = () => ({ w: typeof window === "undefined" ? 1280 : window.innerWidth, h: typeof window === "undefined" ? 800 : window.innerHeight });
  const [vp, setVp] = useState(get);
  useEffect(() => {
    const on = () => setVp(get());
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return vp;
}

/** True while the element is within a screen of the viewport. Off screen, the panel is unmounted (its polling stops). */
function useOnScreen(ref: RefObject<HTMLElement | null>): boolean | null {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") { setOn(true); return; }
    const io = new IntersectionObserver((es) => setOn(es.some((e) => e.isIntersecting)), { rootMargin: "300px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return on;
}

export default function Workspace({ onArrangingChange }: { /** Phone: the tab swipe is off while arranging. */ onArrangingChange?: (on: boolean) => void }) {
  const { boards, state: syncState, error: syncError, notice: syncNotice, clearNotice, refused, demo, readOnly, canCreate, update, create, remove } = useBoards();
  const vp = useViewport();
  const cls: ScreenClass = classForWidth(vp.w);
  const cols = CLASS_COLS[cls];
  // A board asked for by another tab ("Add to a board" on a Customize card) opens first.
  const [activeId, setActiveId] = useState<string | null>(() => takeRequestedBoard() ?? readPref(ACTIVE_KEY));
  const board = useMemo(() => boards?.find((b) => b.id === activeId) ?? boards?.[0] ?? null, [boards, activeId]);
  useEffect(() => { if (board && board.id !== activeId) setActiveId(board.id); }, [board, activeId]);
  const pick = (id: string) => { setActiveId(id); writePref(ACTIVE_KEY, id); };
  // A save the server refused for good (a 4xx) is this board's state until the board changes again.
  const refusedWhy = board ? refused[board.id] ?? null : null;
  const state: SaveState = refusedWhy && syncState !== "demo" ? "refused" : syncState;
  const error = refusedWhy ?? syncError;

  const [fit, setFit] = useState(() => readPref(FIT_KEY) === "1");
  const [arranging, setArranging] = useState(false);
  useEffect(() => { onArrangingChange?.(cls === "phone" && arranging); }, [arranging, cls, onArrangingChange]);
  useEffect(() => () => onArrangingChange?.(false), [onArrangingChange]);
  const [menu, setMenu] = useState<null | "board" | "add">(null);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(null), 8_000); return () => clearTimeout(t); }, [notice]);

  const layout = useMemo(() => (board ? boardLayout(board, cls) : []), [board, cls]);
  const [preview, setPreview] = useState<Item[] | null>(null);
  const items = preview ?? layout;

  // Fit to screen height (desktop and wide): rows stretch so the board fills the screen with no page scroll.
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [gridBox, setGridBox] = useState<GridBox>({ w: 0, top: 0 });
  // The grid's box is measured when its size changes (the observer) and after every render (its top moves when the
  // header wraps a chip or a notice). State is set only when the box differs from the last one asked for, which is
  // kept in a ref, and with a plain value. It used to be set from the layout effect on every render with an updater
  // that made a fresh object: when the window was resized, the observer's own update (lower priority) could sit in
  // the queue ahead of it, React replayed the updater on each synchronous render, got a new object each time, ran the
  // layout effect again, and the tab fell over with "Maximum update depth exceeded" (React error 185; found by scan
  // Part W4 when a full-page picture resized the window, and the same on a real resize or an iPad turned on its side).
  const askedBox = useRef<GridBox>(gridBox);
  const measureGrid = useCallback(() => {
    const el = gridRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const next = nextGridBox(askedBox.current, r.width, r.top + window.scrollY);
    if (next === askedBox.current) return;
    askedBox.current = next;
    setGridBox(next);
  }, []);
  useEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    measureGrid();
    const ro = new ResizeObserver(measureGrid);
    ro.observe(el);
    return () => ro.disconnect();
  }, [board?.id, cls, measureGrid]);
  useLayoutEffect(measureGrid);
  const fitOn = fit && (cls === "desktop" || cls === "wide");
  const rows = totalRows(items);
  const gap = fitOn ? FIT_GAP_PX : GAP_PX;
  // Fit never squeezes a panel under its readable height (shared/workspacePanels.ts minPx); when the board cannot fit
  // at those heights the page scrolls and the header says so.
  const fitted = useMemo(() => fitOn && board
    ? fitRows(items.map((it) => ({ ...it, minPx: panelMeta(board.panels.find((p) => p.id === it.id)?.key ?? "")?.minPx ?? 140 })), vp.h - gridBox.top - 24, gap)
    : null, [fitOn, board, items, vp.h, gridBox.top, gap]);
  const rowPx = fitted ? fitted.rowPx : ROW_PX;

  const commit = useCallback((next: Item[]) => {
    if (!board) return;
    update(board.id, (b) => ({
      ...b,
      panels: b.panels.map((p) => {
        const it = next.find((i) => i.id === p.id);
        return it ? { ...p, pos: { ...p.pos, [cls]: { x: it.x, y: it.y, w: it.w, h: it.h } } } : p;
      }),
    }));
  }, [board, cls, update]);

  const minOf = (id: string) => {
    const p = board?.panels.find((x) => x.id === id);
    return panelMeta(p?.key ?? "")?.min[cls] ?? { w: 1, h: 1 };
  };

  // ── Pointer: drag the header to move, the corner to resize ──
  const drag = useRef<{ id: string; mode: "move" | "resize"; sx: number; sy: number; base: Item[]; orig: Item; moved: boolean; cell?: string; want?: [number, number]; done?: [number, number]; raf?: number; result?: Item[] } | null>(null);
  const onDown = (e: RPointerEvent, id: string, mode: "move" | "resize", drawnRows?: number) => {
    if (cls === "phone" || readOnly || e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button,input,a,select")) return;
    let orig = layout.find((i) => i.id === id);
    if (!orig) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    // R-W1: a card drawn to its content is resized from the rows it is drawn at (the handle sits there), not from its
    // place, so it does not jump on the first move and dragging up works at once. That height becomes its place.
    let base = layout;
    if (mode === "resize" && drawnRows != null && drawnRows < orig.h) {
      const h = Math.max(minOf(id).h, drawnRows);
      orig = { ...orig, h };
      base = layout.map((i) => (i.id === id ? { ...i, h } : i));
    }
    drag.current = { id, mode, sx: e.clientX, sy: e.clientY, base, orig, moved: false };
  };
  const onMove = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = snapCells(e.clientX - d.sx, columnStep(gridBox.w, cols, gap));
    const dy = snapCells(e.clientY - d.sy, rowPx + gap);
    if (!d.moved && dx === 0 && dy === 0) return;
    d.moved = true;
    // The layout is worked out once per animation frame, for the latest cell the pointer reached (not on every pointer
    // event, nor for cells it passed over within a frame).
    const cell = `${dx},${dy}`;
    if (d.cell === cell) return;
    d.cell = cell;
    d.want = [dx, dy];
    if (!d.raf) d.raf = requestAnimationFrame(() => { if (drag.current === d) settleDrag(d); });
  };
  const settleDrag = (d: NonNullable<typeof drag.current>): Item[] | null => {
    d.raf = 0;
    if (!d.want) return null;
    const [dx, dy] = d.want;
    const min = minOf(d.id);
    const next = d.mode === "move" ? moveItem(d.base, d.id, d.orig.x + dx, d.orig.y + dy, min, cols, minOf) : resizeItem(d.base, d.id, d.orig.w + dx, d.orig.h + dy, min, cols, minOf);
    d.done = d.want;
    d.result = next;
    setPreview(next);
    return next;
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.raf) cancelAnimationFrame(d.raf);
    // A cell reached in the last frame is worked out now, so the drop is where the pointer was let go.
    const last = d?.moved ? (d.want && d.want !== d.done ? settleDrag(d) : d.result ?? null) : null;
    if (last) commit(last);
    setPreview(null);
  };

  // ── Keyboard: Enter picks up, arrows move, Shift+arrows resize, Enter drops, Escape cancels ──
  const [grab, setGrab] = useState<string | null>(null);
  const [live, setLive] = useState("");
  useEffect(() => { if (!live) return; const t = setTimeout(() => setLive(""), 6_000); return () => clearTimeout(t); }, [live]);
  const onKey = (e: RKeyboardEvent, id: string, title: string) => {
    if (readOnly) return;
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (grab !== id) { setGrab(id); setPreview(layout); setLive(`${title} picked up. Arrows move it, Shift and arrows resize it, Enter drops it, Escape puts it back.`); }
      else { if (preview) commit(preview); setGrab(null); setPreview(null); setLive(`${title} dropped.`); }
      return;
    }
    if (e.key === "Escape" && grab === id) {
      e.preventDefault(); e.stopPropagation();
      setGrab(null); setPreview(null); setLive(`${title} put back.`);
      return;
    }
    const a = arrows[e.key];
    if (a && grab === id) {
      e.preventDefault(); e.stopPropagation();
      const base = preview ?? layout;
      if (cls === "phone") { if (a[1] !== 0) setPreview(phoneMove(base, id, a[1] as -1 | 1)); return; }
      setPreview(nudge(base, id, a[0], a[1], e.shiftKey, minOf(id), cols, minOf));
    }
  };

  // ── Board edits ──
  const tryUpdate = (fn: (b: Board) => Board, again?: (b: Board) => Board | null): boolean => {
    if (!board || readOnly) return false;
    const next = fn(board);
    const problem = chainBudgetProblem(next);
    if (problem) { setNotice(problem); return false; }
    update(board.id, () => next, again);
    return true;
  };
  const setTicker = (raw: string) => {
    const t = normalizeTicker(raw);
    if (!t) { setNotice(`"${raw.slice(0, 12)}" is not a ticker.`); return false; }
    return tryUpdate((b) => ({ ...b, ticker: t }));
  };
  // A new panel's place (R-W7, owner review 2026-12-20: "a new panel does not land where wanted"): the first free spot
  // within the first screen of rows, at its default size or the largest size down to its minimum that fits there; else
  // on top, with the board moved down under it whole (shared/workspaceLayout.ts placeNew). On a phone, on top of the
  // stack. Either way the page scrolls to it.
  // A panel opened from a flow row (openPanel) keeps the earlier rule, the first free spot on the board or else its end
  // (on a phone, the end of the stack): the reader is working in the row's panel, and the row's own panel stays where
  // it is while the new one is scrolled to.
  const placeNewPanel = (b: Board, key: string, pin: string | null, near: "top" | "first-free" = "top"): { board: Board; id: string } | null => {
    const m = panelMeta(key);
    if (!m) return null;
    const id = newPanelId(b, key);
    // The board given (on a refused save, the copy adopted from the server), not the one on screen.
    const layout = boardLayout(b, cls);
    if (near === "first-free") {
      const at = cls === "phone" ? { x: 0, y: totalRows(layout) } : firstFit(layout, m.def[cls], cols);
      const p: BoardPanel = { id, key, pin, pos: { [cls]: { x: at.x, y: at.y, w: Math.min(cols, m.def[cls].w), h: m.def[cls].h } } };
      return { board: { ...b, panels: [...b.panels, p] }, id };
    }
    const nearRows = cls === "phone" ? 1 : Math.max(6, Math.ceil(vp.h / (rowPx + gap)));
    const placed = placeNew(layout, m.def[cls], m.min[cls], cols, nearRows, usableSize(key, cls));
    const moved = new Map(placed.items.filter((it, i) => it.y !== layout[i]?.y).map((it) => [it.id, it]));
    const panels = b.panels.map((x) => {
      const it = moved.get(x.id);
      return it ? { ...x, pos: { ...x.pos, [cls]: { x: it.x, y: it.y, w: it.w, h: it.h } } } : x;
    });
    const p: BoardPanel = { id, key, pin, pos: { [cls]: placed.at } };
    return { board: { ...b, panels: [...panels, p] }, id };
  };
  const addPanel = (key: string) => {
    if (!board) return;
    if (board.panels.length >= MAX_PANELS) { setNotice(`A board holds at most ${MAX_PANELS} panels.`); return; }
    const m = panelMeta(key);
    const next = placeNewPanel(board, key, null);
    if (!m || !next) return;
    // Refused because the board changed on another device (409): the add is made again, once, on the adopted copy.
    const again = (b: Board): Board | null => {
      if (b.panels.length >= MAX_PANELS || b.panels.some((p) => p.id === next.id)) return null;
      const r = placeNewPanel(b, key, null);
      return r && !chainBudgetProblem(r.board) ? r.board : null;
    };
    if (tryUpdate(() => next.board, again)) { setMenu(null); setNotice(`${m.title} added.`); scrollWhenReady(`[data-panel-id="${next.id}"]`); }
  };
  const closePanel = (id: string) => tryUpdate((b) => ({ ...b, panels: b.panels.filter((p) => p.id !== id) }));

  // ── Flow row menus on this board (HMDI-4, docs/HMDI_FRAMEWORK.md section 7) ──
  // A panel of `key` that shows the ticker already (pinned to it, or following a board ticker that is it), else one
  // added: pinned to the ticker unless it is the board's. Scrolled to either way; its id, or null when none could be.
  // "Open on the Chart tab" is the menu's own (it moves the Chart tab only when the reader asks it to); the board
  // ticker never does.
  const boardTicker = boardTickerOf;
  const READ_ONLY_NOTE = "This board is read-only right now.";
  const openPanel = (key: string, raw: string): string | null => {
    if (!board) return null;
    if (readOnly) { setNotice(READ_ONLY_NOTE); return null; }
    const t = boardTicker(raw);
    const m = panelMeta(key);
    if (!t || !m) { setNotice(`"${raw.slice(0, 12)}" is not a ticker.`); return null; }
    const have = board.panels.find((p) => p.key === key && sameTicker(panelTicker(board, p), t));
    if (have) { scrollWhenReady(`[data-panel-id="${have.id}"]`); return have.id; }
    if (board.panels.length >= MAX_PANELS) { setNotice(`A board holds at most ${MAX_PANELS} panels.`); return null; }
    const next = placeNewPanel(board, key, sameTicker(t, board.ticker) ? null : t, "first-free");
    if (!next) return null;
    const id = next.id;
    if (!tryUpdate(() => next.board)) return null;
    setNotice(`${m.title} added for ${t}.`);
    scrollWhenReady(`[data-panel-id="${id}"]`);
    return id;
  };
  const flowHost: BoardFlowActions = {
    where: "workspace",
    isolateTicker: (raw) => { if (readOnly) { setNotice(READ_ONLY_NOTE); return; } const t = boardTicker(raw); if (!t) { setNotice(`"${raw.slice(0, 12)}" is not a ticker.`); return; } if (setTicker(t)) setNotice(`Board ticker set to ${t}.`); },
    openNetPremium: (raw) => { openPanel("net-premium", raw); },
    openContractChart: (r) => {
      const id = openPanel("contract-chart", r.symbol);
      if (id) requestContract(id, { symbol: boardTicker(r.symbol) ?? r.symbol, occ: r.occ, type: r.type, strike: r.strike, expiry: r.expiry });
    },
  };
  // A panel's own view (the price chart's window and candle size, R-W11), kept on the panel; a view it does not offer is not kept.
  const setView = (id: string, view: PanelView) => tryUpdate((b) => ({ ...b, panels: b.panels.map((p) => { if (p.id !== id) return p; const v = checkPanelView(p.key, view); return v ? { ...p, view: v } : p; }) }));
  const setPin = (id: string, pin: string | null) => tryUpdate((b) => ({ ...b, panels: b.panels.map((p) => (p.id === id ? { ...p, pin } : p)) }));
  const arrange = () => {
    if (!board) return;
    const order = new Map(readingOrder(layout).map((it, i) => [it.id, i]));
    const next = autoArrange(layout.map((it) => {
      const m = panelMeta(board.panels.find((p) => p.id === it.id)?.key ?? "");
      return { id: it.id, priority: m?.priority ?? 0, size: { w: it.w, h: it.h }, min: m?.min[cls] ?? { w: 1, h: 1 }, order: order.get(it.id) ?? 0 };
    }), cols);
    commit(next);
    setNotice("Panels arranged.");
  };

  const chains = board ? chainTickers(board) : [];
  const ordered = useMemo(() => (cls === "phone" ? phoneOrder(items) : readingOrder(items).map((i) => i.id)), [items, cls]);

  const detailsLines = board ? [
    `${board.name}: ${board.panels.length} panel${board.panels.length === 1 ? "" : "s"}, board ticker ${board.ticker}. ${chains.length} of at most ${MAX_CHAIN_TICKERS} option chains read${chains.length ? ` (${chains.join(", ")})` : ""}.`,
    ...board.panels.map((p) => {
      const m = panelMeta(p.key);
      if (!m) return null;
      if (m.slot) return `${m.title}: panel arrives in the next update.`;
      if (m.ticker === "market") return `${m.title}: reads the whole market and does not follow the board ticker.`;
      if (m.ticker === "fixed") return `${m.title}: keeps its own list.`;
      return `${m.title}: ${p.pin ? `pinned to ${p.pin}` : `follows the board ticker (${board.ticker})`}.`;
    }),
    demo ? "Demo: the boards are the four presets on sample data; changes stay on this screen and are never saved." : "Saved on the server after 800 ms without a change, so every device shows the same boards. A failed save says so and tries again.",
    "Keyboard: Enter on a panel's header picks it up, arrows move it, Shift with arrows resizes it, Enter drops it, Escape puts it back.",
    "Panels off screen pause until scrolled back; nothing polls while the browser tab is hidden. The board ticker never changes the Chart tab's ticker.",
  ] : [];

  if (!boards || !board) {
    return <p className="text-[13px] text-muted-foreground" data-testid="ws-loading">Reading boards…</p>;
  }
  const answer = `${board.name}: ${board.panels.length} panel${board.panels.length === 1 ? "" : "s"} on ${board.ticker}, ${chains.length} of ${MAX_CHAIN_TICKERS} chains.`;
  // Every panel is expected in Copy for AI: one off screen when copied (not mounted, its reads paused) is named, not left out.
  const expected = board.panels.flatMap((p) => {
    const m = panelMeta(p.key);
    return m && !m.slot ? [{ id: p.id, title: `${m.title}${p.pin ? ` (${p.pin})` : ""}`, why: "off screen when copied, so its reads were paused; scroll to it and copy again to include it" }] : [];
  });

  return (
    <AiContextProvider tab="Workspace" expected={expected}>
      <div
        data-testid="ws-root" data-cls={cls} data-cols={cols} data-board-id={board.id} data-preset={board.preset ?? ""} data-ticker={board.ticker}
        data-save-state={state} data-arranging={arranging ? "1" : "0"} data-fit={fitOn ? "1" : "0"} data-fit-taller={fitted?.taller ? "1" : "0"} data-row-px={rowPx}
        data-no-swipe={cls === "phone" && arranging ? "" : undefined}
        className="min-w-0 space-y-3"
      >
        <BoardHeader
          boards={boards} board={board} state={state} error={error} demo={demo} readOnly={readOnly} canCreate={canCreate} cls={cls} fitOn={fitOn} fitTaller={!!fitted?.taller} arranging={arranging}
          answer={answer} menu={menu} setMenu={setMenu} pick={pick} onTicker={setTicker} onArrange={arrange}
          onFit={() => { const v = !fit; setFit(v); writePref(FIT_KEY, v ? "1" : "0"); }}
          onArranging={() => setArranging((v) => !v)}
          onCreate={(name) => { const b: Board = { id: `b${Date.now().toString(36)}`, name, preset: null, ticker: board.ticker, panels: [], version: 0, updatedAt: 0 }; create(b); pick(b.id); setMenu(null); }}
          onRename={(name) => { update(board.id, (b) => ({ ...b, name })); setMenu(null); }}
          onDelete={() => { remove(board.id); const next = boards.find((b) => b.id !== board.id); if (next) pick(next.id); setMenu(null); }}
          onReset={() => { const p = board.preset ? presetBoard(board.preset, board.id, board.name) : null; if (p) update(board.id, (b) => ({ ...b, ticker: p.ticker, panels: p.panels })); setMenu(null); setNotice("Board reset to its preset."); }}
          onAdd={addPanel}
          details={<CardDetails id={`ws-board-${board.id}`} lines={detailsLines} ai={{ title: `Workspace board ${board.name}`, read: answer, states: [SAVE_TEXT[state]] }} />}
        />
        {syncNotice && <p role="status" className="flex items-center gap-2 rounded-md border border-amber-500/40 px-3 py-2 text-[13px] text-amber-200" data-testid="ws-sync-notice"><span className="flex-1">{syncNotice}</span><button type="button" className={ICON_BTN} aria-label="Dismiss" onClick={clearNotice}><X className="h-4 w-4" aria-hidden="true" /></button></p>}
        {notice && <p role="status" className="rounded-md border border-amber-500/40 px-3 py-2 text-[13px] text-amber-200" data-testid="ws-notice">{notice}</p>}
        {/* Screen-reader announcements for the keyboard move (visually hidden; empty until a panel is picked up). */}
        <p className="sr-only" aria-live="assertive" data-testid="ws-live">{live}</p>
        {board.panels.length === 0 && <p className="text-[13px] text-muted-foreground" data-testid="ws-empty">No panels on this board yet. Add panel puts one here.</p>}

        <FlowActionsProvider host={flowHost}>
        <div
          ref={gridRef}
          data-testid="ws-grid"
          className={cls === "phone" ? "flex flex-col gap-3" : "relative grid"}
          style={cls === "phone" ? undefined : { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${Math.max(rows, 1)}, ${rowPx}px)`, gap: `${gap}px` }}
          onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => { drag.current = null; setPreview(null); }}
        >
          {ordered.map((id, idx) => {
            const it = items.find((i) => i.id === id)!;
            const p = board.panels.find((x) => x.id === id);
            // A key this build does not know (saved by another build) is left out rather than breaking the board.
            if (!p || !it || !REGISTRY[p.key]) return null;
            return (
              <PanelCard
                key={id} board={board} panel={p} item={it} cls={cls} rowPx={rowPx} gap={gap} grabbed={grab === id} dragging={!!preview && (drag.current?.id === id)}
                arranging={arranging} readOnly={readOnly} first={idx === 0} last={idx === ordered.length - 1}
                onDown={onDown} onKey={onKey} onClose={() => closePanel(id)} onPin={(pin) => setPin(id, pin)}
                onView={(view) => setView(id, view)} onCloseGap={(rows) => { commit(closeGap(layout, id, rows, minOf(id).h)); setNotice("Gap closed: the panels below moved up."); }}
                onPhoneMove={(dir) => commit(phoneMove(layout, id, dir))}
              />
            );
          })}
        </div>
        </FlowActionsProvider>
      </div>
    </AiContextProvider>
  );
}

function BoardHeader(props: {
  boards: Board[]; board: Board; state: SaveState; error: string | null; demo: boolean; readOnly: boolean; canCreate: boolean; cls: ScreenClass; fitOn: boolean; fitTaller: boolean; arranging: boolean;
  answer: string; menu: null | "board" | "add"; setMenu: (m: null | "board" | "add") => void; pick: (id: string) => void;
  onTicker: (t: string) => boolean; onArrange: () => void; onFit: () => void; onArranging: () => void;
  onCreate: (name: string) => void; onRename: (name: string) => void; onDelete: () => void; onReset: () => void; onAdd: (key: string) => void;
  details: ReactNode;
}) {
  const { boards, board, state, error, readOnly, cls, menu, setMenu } = props;
  const [typed, setTyped] = useState(board.ticker);
  useEffect(() => setTyped(board.ticker), [board.ticker, board.id]);
  return (
    <div className="bc-glass-card space-y-2 rounded-xl border border-border/60 p-2 sm:p-3" data-testid="ws-header" data-card="ws-header">
      <div className="flex flex-wrap items-center gap-2">
        <select
          id="ws-board-select" aria-label="Board" data-testid="ws-board-select" value={board.id} onChange={(e) => props.pick(e.target.value)}
          className="bc-poster min-h-[44px] max-w-[60vw] rounded-md border border-border/60 bg-background px-2 text-[16px] tracking-wide text-foreground lg:min-h-[34px] lg:max-w-[260px]"
        >
          {boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <button type="button" className={BTN} aria-label="Board actions" aria-expanded={menu === "board"} onClick={() => setMenu(menu === "board" ? null : "board")} data-testid="ws-board-menu">
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        </button>
        <form className="flex items-center gap-1" onSubmit={(e) => { e.preventDefault(); if (!props.onTicker(typed)) setTyped(board.ticker); }}>
          <input
            id="ws-ticker" aria-label="Board ticker" data-testid="ws-ticker-input" value={typed} maxLength={11} disabled={readOnly}
            onChange={(e) => setTyped(e.target.value.toUpperCase())}
            className="h-11 w-24 rounded-md border border-border/60 bg-background px-2 font-mono text-[16px] uppercase text-foreground lg:h-[34px] lg:text-[14px]"
          />
          <button type="submit" className={BTN} disabled={readOnly} data-testid="ws-ticker-go">Set</button>
        </form>
        <button type="button" className={BTN} disabled={readOnly} aria-expanded={menu === "add"} onClick={() => setMenu(menu === "add" ? null : "add")} data-testid="ws-add">
          <Plus className="h-4 w-4" aria-hidden="true" /> Add panel
        </button>
        {cls !== "phone" && (
          <button type="button" className={BTN} disabled={readOnly} onClick={props.onArrange} data-testid="ws-autoarrange">
            <LayoutGrid className="h-4 w-4" aria-hidden="true" /> Auto-arrange
          </button>
        )}
        {cls === "phone" && (
          <button type="button" className={BTN} disabled={readOnly} aria-pressed={props.arranging} onClick={props.onArranging} data-testid="ws-arrange-phone">
            {props.arranging ? <Check className="h-4 w-4" aria-hidden="true" /> : <ArrowDown className="h-4 w-4" aria-hidden="true" />} {props.arranging ? "Done" : "Arrange"}
          </button>
        )}
        {(cls === "desktop" || cls === "wide") && (
          <button type="button" className={BTN} aria-pressed={props.fitOn} onClick={props.onFit} data-testid="ws-fit">
            <Maximize2 className="h-4 w-4" aria-hidden="true" /> Fit height
          </button>
        )}
        {props.fitOn && props.fitTaller && <span className="inline-flex min-h-[28px] items-center rounded border border-border/60 px-2 text-[13px] text-muted-foreground" data-testid="ws-fit-taller">Fit: board taller than screen</span>}
        <span className="ml-auto flex items-center gap-2">
          <span className={`inline-flex min-h-[28px] items-center rounded border px-2 text-[13px] ${SAVE_TONE[state]}`} data-testid="ws-save-state" data-state={state} title={error ?? undefined}>{SAVE_TEXT[state]}</span>
          <CardImageMenu tab="workspace" toolClass={BTN} entries={(): CardImageEntry[] => props.board.panels.flatMap((pn) => {
            const meta = panelMeta(pn.key);
            if (!meta || !panelNodes(pn.id).length) return [];
            const ticker = meta.ticker === "board" ? panelTicker(props.board, pn) : null;
            return [{ id: pn.id, title: `${meta.title}${ticker ? ` (${ticker})` : ""}`, inner: false,
              source: { title: meta.title, ticker, key: pn.key, nodes: () => panelNodes(pn.id), aiText: () => aiTrackText(PANEL_TRACKS.get(pn.id), "Workspace"), prepare: () => panelOnScreen(pn.id) } }];
          })} />
          <AiContextButton testId="ai-context-copy-workspace" className="min-h-[44px] lg:min-h-[34px]" />
        </span>
      </div>
      <p className="text-[13px] text-muted-foreground" data-answer-tab="workspace" data-ready="1" data-testid="ws-answer">{props.answer}</p>
      {(state === "retrying" || state === "notread" || state === "refused") && error && <p className={`text-[13px] ${state === "refused" ? "text-rose-300" : "text-amber-300"}`} data-testid="ws-save-error">{state === "notread" ? "Read-only until the boards are read" : state === "refused" ? "Not saved, the server refused it" : "Last save failed"}: {error}</p>}
      {menu === "board" && <BoardMenu {...props} />}
      {menu === "add" && <AddPanel board={board} onAdd={props.onAdd} onClose={() => setMenu(null)} />}
      {props.details}
    </div>
  );
}

function BoardMenu(props: { boards: Board[]; board: Board; readOnly: boolean; canCreate: boolean; onCreate: (n: string) => void; onRename: (n: string) => void; onDelete: () => void; onReset: () => void; setMenu: (m: null) => void }) {
  const { boards, board, readOnly } = props;
  const [mode, setMode] = useState<null | "new" | "rename" | "delete" | "reset">(null);
  const [name, setName] = useState("");
  const [bad, setBad] = useState(false);
  const submit = () => {
    const n = cleanName(name);
    if (!n) { setBad(true); return; }
    if (mode === "new") props.onCreate(n); else props.onRename(n);
  };
  return (
    <div className="space-y-2 rounded-md border border-border/50 p-2" data-testid="ws-board-actions">
      {mode == null && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={BTN} disabled={readOnly || !props.canCreate} onClick={() => { setMode("new"); setName(""); }} data-testid="ws-board-new"><Plus className="h-4 w-4" aria-hidden="true" /> New board</button>
          <button type="button" className={BTN} disabled={readOnly} onClick={() => { setMode("rename"); setName(board.name); }} data-testid="ws-board-rename">Rename</button>
          {board.preset && <button type="button" className={BTN} disabled={readOnly} onClick={() => setMode("reset")} data-testid="ws-board-reset"><RotateCcw className="h-4 w-4" aria-hidden="true" /> Reset to preset</button>}
          <button type="button" className={BTN} disabled={readOnly || boards.length <= 1} onClick={() => setMode("delete")} data-testid="ws-board-delete">Delete</button>
          {!props.canCreate && <span className="self-center text-[13px] text-muted-foreground">{MAX_BOARDS} boards is the most.</span>}
        </div>
      )}
      {(mode === "new" || mode === "rename") && (
        <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <label className="text-[13px] text-muted-foreground" htmlFor="ws-name">{mode === "new" ? "New board name" : "Board name"}</label>
          <input id="ws-name" data-testid="ws-name-input" autoFocus value={name} maxLength={MAX_NAME + 10} onChange={(e) => { setName(e.target.value); setBad(false); }}
            className="h-11 min-w-0 flex-1 rounded-md border border-border/60 bg-background px-2 text-[16px] text-foreground lg:h-[34px] lg:text-[14px]" />
          <button type="submit" className={BTN} data-testid="ws-name-save">Save</button>
          <button type="button" className={BTN} onClick={() => setMode(null)}>Cancel</button>
          {bad && <span className="basis-full text-[13px] text-amber-300" data-testid="ws-name-bad">A name is 1 to {MAX_NAME} characters.</span>}
        </form>
      )}
      {mode === "delete" && (
        <div className="flex flex-wrap items-center gap-2" role="alertdialog" aria-label="Delete board">
          <span className="text-[13px] text-foreground">Delete {board.name}? This cannot be undone.</span>
          <button type="button" className={`${BTN} border-rose-500/50 text-rose-300`} onClick={props.onDelete} data-testid="ws-board-delete-confirm">Delete</button>
          <button type="button" className={BTN} onClick={() => setMode(null)}>Cancel</button>
        </div>
      )}
      {mode === "reset" && (
        <div className="flex flex-wrap items-center gap-2" role="alertdialog" aria-label="Reset board">
          <span className="text-[13px] text-foreground">Put {board.name} back to its preset panels and places?</span>
          <button type="button" className={BTN} onClick={props.onReset} data-testid="ws-board-reset-confirm">Reset</button>
          <button type="button" className={BTN} onClick={() => setMode(null)}>Cancel</button>
        </div>
      )}
    </div>
  );
}

/** The Add panel list's groups (R-W7, owner review 2026-12-20: "the list needs colour"): one per home tab, in the tab
 *  row's order, each with its own colour on the group's name and on each entry's left edge. */
const HOME_GROUPS: readonly { home: string; dot: string; edge: string; text: string }[] = [
  { home: "Signals", dot: "bg-emerald-400", edge: "border-l-emerald-400/70", text: "text-emerald-300" },
  { home: "Outlook", dot: "bg-amber-400", edge: "border-l-amber-400/70", text: "text-amber-300" },
  { home: "Chart", dot: "bg-sky-400", edge: "border-l-sky-400/70", text: "text-sky-300" },
  { home: "Models", dot: "bg-violet-400", edge: "border-l-violet-400/70", text: "text-violet-300" },
  { home: "Heatseeker", dot: "bg-orange-400", edge: "border-l-orange-400/70", text: "text-orange-300" },
  { home: "Trade Desk", dot: "bg-cyan-400", edge: "border-l-cyan-400/70", text: "text-cyan-300" },
  { home: "Regime", dot: "bg-fuchsia-400", edge: "border-l-fuchsia-400/70", text: "text-fuchsia-300" },
];
const OTHER_GROUP = { home: "Other", dot: "bg-slate-400", edge: "border-l-slate-400/70", text: "text-slate-300" };

function AddPanel({ board, onAdd, onClose }: { board: Board; onAdd: (key: string) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const groups = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = [...PANELS].sort((a, b) => b.priority - a.priority || a.title.localeCompare(b.title))
      .filter((p) => !s || `${p.title} ${p.blurb} ${p.home}`.toLowerCase().includes(s));
    const known = new Set(HOME_GROUPS.map((g) => g.home));
    return [...HOME_GROUPS, OTHER_GROUP]
      .map((g) => ({ ...g, panels: list.filter((p) => (g === OTHER_GROUP ? !known.has(p.home) : p.home === g.home)) }))
      .filter((g) => g.panels.length > 0);
  }, [q]);
  const onBoard = new Set(board.panels.map((p) => p.key));
  return (
    <div className="space-y-2 rounded-md border border-border/50 p-2" data-testid="ws-add-list">
      <div className="flex items-center gap-2">
        <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <input id="ws-add-search" aria-label="Search panels" data-testid="ws-add-search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search panels"
          className="h-11 min-w-0 flex-1 rounded-md border border-border/60 bg-background px-2 text-[16px] text-foreground lg:h-[34px] lg:text-[14px]" />
        <button type="button" className={ICON_BTN} aria-label="Close the panel list" onClick={onClose} data-testid="ws-add-close"><X className="h-4 w-4" aria-hidden="true" /></button>
      </div>
      <div className="max-h-[55vh] space-y-3 overflow-y-auto pr-1" data-testid="ws-addlist-groups">
        {groups.map((g) => (
          <section key={g.home} aria-label={`Panels from ${g.home}`} data-testid="ws-addlist-group" data-home={g.home}>
            <h4 className={`mb-1 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider ${g.text}`}>
              <span className={`h-2 w-2 rounded-full ${g.dot}`} aria-hidden="true" />
              {g.home}
              <span className="font-normal normal-case tracking-normal text-muted-foreground">{g.panels.length} panel{g.panels.length === 1 ? "" : "s"}</span>
            </h4>
            <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2 xl:grid-cols-3">
              {g.panels.map((p) => (
                <li key={p.key}>
                  <button type="button" onClick={() => onAdd(p.key)} data-testid={`ws-add-${p.key}`} data-home={g.home}
                    className={`flex min-h-[44px] w-full flex-col items-start rounded-md border border-l-[3px] border-border/40 ${g.edge} bg-background/30 px-2 py-1.5 text-left transition hover:border-border hover:bg-muted/20 lg:min-h-[40px]`}>
                    <span className="text-[14px] font-medium text-foreground">
                      {p.title}
                      {p.slot ? <span className="ml-2 text-[13px] font-normal text-muted-foreground">next update</span> : null}
                      {onBoard.has(p.key) ? <span className="ml-2 text-[12px] font-normal text-muted-foreground">on this board</span> : null}
                    </span>
                    <span className="text-[13px] text-muted-foreground">{p.blurb}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {groups.length === 0 && <p className="text-[13px] text-muted-foreground">No panel matches.</p>}
      </div>
      <p className="text-[13px] text-muted-foreground">{board.panels.length} of {MAX_PANELS} panels on this board. A new panel goes in the first free spot near the top.</p>
    </div>
  );
}

// A panel still waiting for its data keeps its whole place (no pop when the data lands or the ticker changes): a
// marked placeholder (data-ws-placeholder: the board's own, the shared skeletons), a busy region, a skeleton block
// (a pulsing box larger than a live dot), or a short body whose line says it is loading or reading.
const LOADING_LINE = /^(loading|reading|building|working out|waiting for|replaying|fetching)\b.{0,90}(\u2026|\.\.\.)$/i;
function isLoadingBody(body: HTMLElement): boolean {
  if (body.querySelector('[data-ws-placeholder], [aria-busy="true"]')) return true;
  // A skeleton block: an HTML box that pulses, holds no text and is larger than a live dot (a pulsing chart line or a
  // banner with words is not one).
  for (const el of Array.from(body.querySelectorAll("div.animate-pulse, span.animate-pulse")) as HTMLElement[]) {
    const r = el.getBoundingClientRect();
    if (r.width > 24 && r.height > 12 && !(el.textContent || "").trim()) return true;
  }
  const text = (body.innerText || "").trim();
  if (text.length > 400) return false;
  return text.split("\n").some((l) => LOADING_LINE.test(l.trim()));
}

function PanelCard(props: {
  board: Board; panel: BoardPanel; item: Item; cls: ScreenClass; rowPx: number; gap: number; grabbed: boolean; dragging: boolean; arranging: boolean; readOnly: boolean;
  first: boolean; last: boolean;
  onDown: (e: RPointerEvent, id: string, mode: "move" | "resize", drawnRows?: number) => void; onKey: (e: RKeyboardEvent, id: string, title: string) => void;
  onClose: () => void; onPin: (pin: string | null) => void; onPhoneMove: (dir: -1 | 1) => void;
  onView: (view: PanelView) => void;
  /** "Close the gap": the panel's place becomes `rows` tall and the panels under it move up. */
  onCloseGap: (rows: number) => void;
}) {
  const { board, panel, item, cls, rowPx, readOnly } = props;
  const entry = REGISTRY[panel.key];
  const meta = panelMeta(panel.key)!;
  const ticker = panelTicker(board, panel);
  const phone = cls === "phone";
  const heightPx = rectPx(item.h, rowPx, props.gap);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  // Copy image: this panel's Copy for AI entries (the text fallback).
  const aiTrack = useRef<AiCardTrackMap>(panelTrack(panel.id));
  // The board's Image list reads it by id while the panel is drawn; a panel taken off the board (or a board switched
  // away) is forgotten, so the map never keeps a removed panel's entries.
  useEffect(() => {
    const id = panel.id, t = aiTrack.current;
    PANEL_TRACKS.set(id, t);
    return () => { if (PANEL_TRACKS.get(id) === t) PANEL_TRACKS.delete(id); };
  }, [panel.id]);
  const onScreen = useOnScreen(bodyRef);
  const [editPin, setEditPin] = useState(false);
  const [pinText, setPinText] = useState(panel.pin ?? "");
  const Panel = entry.component;
  // Phone: the panel is as tall as what it holds (a long table stops at 80% of the screen and scrolls inside), so a
  // short card leaves no empty box. Off screen it keeps the height it last had, so nothing above the reader jumps.
  const sectionRef = useRef<HTMLElement | null>(null);
  const [lastH, setLastH] = useState<number | null>(null);
  useEffect(() => {
    const el = sectionRef.current;
    if (!phone || !onScreen || !el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => { const h = el.getBoundingClientRect().height; if (h > 60) setLastH(h); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [phone, onScreen]);
  // Tablet and up (R-W1, owner review 2026-12-20: "some panels do not minimise cleanly and leave an empty backdrop"): a
  // panel whose content is shorter than its place by more than 48 px (a section minimised inside it, the 0DTE tracker
  // or Flow alerts folded, a short list) draws its card only as tall as the content; the place on the grid is kept, so
  // no other panel moves, and the space under it is the board's own. Not while it is picked up, dragged or resized
  // (the card shows the whole place then), and not while it shows a placeholder (loading, paused off screen).
  const [fitPx, setFitPx] = useState<number | null>(null);
  // The rows a card `px` tall takes on the grid.
  const rowsFor = (px: number) => Math.max(1, Math.ceil((px + props.gap) / (rowPx + props.gap)));
  const canFit = !phone && onScreen === true && !props.grabbed && !props.dragging;
  const bodyMax = heightPx - HEADER_PX[cls];
  useEffect(() => {
    const body = bodyRef.current;
    if (!canFit || !body || typeof ResizeObserver === "undefined") { setFitPx(null); return; }
    let raf = 0;
    let watched: Element[] = [];
    const ro = new ResizeObserver(() => schedule());
    // The content's foot: the lowest bottom of the body's children, looking through a wrapper that fills the body (a
    // card or a boundary drawn at full height holds the real content one level down, or more).
    const measure = () => {
      raf = 0;
      if (isLoadingBody(body)) { setFitPx(null); return; }
      const top = body.getBoundingClientRect().top - body.scrollTop;
      let host: HTMLElement = body;
      for (let k = 0; k < 6; k++) {
        const kids = Array.from(host.children).filter((c) => (c as HTMLElement).getBoundingClientRect().height > 0) as HTMLElement[];
        if (kids.length !== 1 || kids[0].getBoundingClientRect().bottom < body.getBoundingClientRect().bottom - 1) break;
        host = kids[0];
      }
      let bottom = 0;
      const seen: Element[] = [body];
      for (const c of Array.from(host.children) as HTMLElement[]) {
        const r = c.getBoundingClientRect();
        if (r.height <= 0 && r.width <= 0) continue;
        seen.push(c);
        bottom = Math.max(bottom, r.bottom - top + (parseFloat(getComputedStyle(c).marginBottom) || 0));
      }
      // Observed again only when the set changes: observing an element calls back at once, so doing it on every
      // measure would measure every frame.
      if (seen.length !== watched.length || seen.some((e, i) => e !== watched[i])) {
        ro.disconnect();
        for (const e of seen) ro.observe(e);
        watched = seen;
      }
      if (host !== body) {
        // The wrapper's own padding and border under its last child.
        const cs = getComputedStyle(host);
        bottom += (parseFloat(cs.paddingBottom) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
      }
      const content = Math.ceil(bottom);
      const next = content > 0 && content < bodyMax - 48 ? content : null;
      // 2 px either way is the same: the measure through a wrapper and around it can differ by a margin.
      setFitPx((cur) => (cur != null && next != null && Math.abs(cur - next) <= 2 ? cur : next));
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(measure); };
    measure();
    const mo = new MutationObserver(schedule);
    mo.observe(body, { childList: true, subtree: true });
    return () => { ro.disconnect(); mo.disconnect(); if (raf) cancelAnimationFrame(raf); };
  }, [canFit, bodyMax]);
  const style = phone
    ? { maxHeight: "80vh", ...(onScreen ? {} : { height: lastH ?? Math.min(heightPx, 480) }) }
    : {
        gridColumn: `${item.x + 1} / span ${item.w}`,
        gridRow: `${item.y + 1} / span ${item.h}`,
        ...(fitPx != null && canFit ? { alignSelf: "start" as const, height: fitPx + HEADER_PX[cls] + 2 } : {}),
      };
  const min = meta.min[cls];
  // Review of #380: "folded cards leave a hole". A card drawn at least two rows shorter than its place offers to close
  // the gap: its place shrinks to the card's height and the panels under it move up (shared/workspaceLayout.ts closeGap).
  // Offered, never done by itself: content that grows back would otherwise push the board around while it is read.
  const drawnRows = fitPx != null && canFit ? Math.max(min.h, rowsFor(fitPx + HEADER_PX[cls] + 2)) : null;
  const gapRows = drawnRows != null ? item.h - drawnRows : 0;
  return (
    <section
      ref={sectionRef}
      data-testid="ws-panel" data-panel-id={panel.id} data-panel-key={panel.key} data-ticker={ticker ?? ""} data-pinned={panel.pin ? "1" : "0"}
      data-x={item.x} data-y={item.y} data-w={item.w} data-h={item.h} data-min-w={min.w} data-min-h={min.h} data-min-px={meta.minPx} data-row-px={rowPx} data-gap={props.gap}
      data-on-screen={onScreen ? "1" : "0"} data-grabbed={props.grabbed ? "1" : "0"} data-fit-content={fitPx != null && canFit ? "1" : "0"}
      aria-label={`${meta.title}${ticker ? `, ${ticker}` : ""}`}
      className={`bc-glass-card relative flex min-w-0 flex-col overflow-hidden rounded-xl border ${props.grabbed || props.dragging ? "border-emerald-400/70 ring-2 ring-emerald-400/40" : "border-border/60"}`}
      style={style}
    >
      <header className="flex min-h-[44px] shrink-0 items-center gap-1 border-b border-border/40 pl-2 pr-1 lg:min-h-[36px]">
        <div
          role="button" tabIndex={0} aria-roledescription="movable panel" aria-pressed={props.grabbed}
          aria-label={`${meta.title}. Enter to pick up and move with the arrow keys.`}
          data-testid={`ws-panel-handle-${panel.id}`}
          className={`bc-poster flex min-w-0 flex-1 select-none items-center self-stretch text-[15px] uppercase tracking-wide text-foreground outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 lg:text-[16px] ${phone || readOnly ? "" : "cursor-grab touch-none active:cursor-grabbing"}`}
          onPointerDown={(e) => props.onDown(e, panel.id, "move")}
          onKeyDown={(e) => props.onKey(e, panel.id, meta.title)}
        >
          {/* In the middle of the row, in line with the buttons: the handle is as tall as they are (44 px on a phone). */}
          <span className="min-w-0 truncate py-1">{meta.title}</span>
        </div>
        {meta.ticker === "board" && (
          editPin ? (
            <form className="flex items-center gap-1" onSubmit={(e) => { e.preventDefault(); const t = normalizeTicker(pinText); if (t) { props.onPin(t); setEditPin(false); } }}>
              <input id={`ws-pin-${panel.id}`} aria-label="Pinned ticker" autoFocus value={pinText} maxLength={11} onChange={(e) => setPinText(e.target.value.toUpperCase())} onBlur={() => setEditPin(false)}
                className="h-11 w-20 rounded border border-border/60 bg-background px-1 font-mono text-[16px] lg:h-8 lg:text-[13px]" data-testid={`ws-panel-pin-input-${panel.id}`} />
            </form>
          ) : (
            <>
              <button type="button" disabled={readOnly || !panel.pin} onClick={() => { setPinText(panel.pin ?? ticker ?? ""); setEditPin(true); }}
                className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded px-1.5 font-mono text-[13px] tabular-nums lg:min-h-[28px] ${panel.pin ? "border border-amber-400/60 text-amber-200" : "text-muted-foreground"}`}
                aria-label={panel.pin ? `Pinned to ${panel.pin}; change the pinned ticker` : `Follows the board ticker, ${ticker}`}
                data-testid={`ws-panel-chip-${panel.id}`}>
                {ticker}
              </button>
              <button type="button" className={ICON_BTN} disabled={readOnly} aria-pressed={!!panel.pin}
                aria-label={panel.pin ? `Unpin ${meta.title}: follow the board ticker` : `Pin ${meta.title} to ${ticker}`}
                onClick={() => props.onPin(panel.pin ? null : ticker)} data-testid={`ws-panel-pin-${panel.id}`}>
                {panel.pin ? <PinOff className="h-4 w-4" aria-hidden="true" /> : <Pin className="h-4 w-4" aria-hidden="true" />}
              </button>
            </>
          )
        )}
        {phone && props.arranging && (
          <>
            <button type="button" className={ICON_BTN} aria-label={`Move ${meta.title} up`} disabled={props.first} onClick={() => props.onPhoneMove(-1)} data-testid={`ws-panel-up-${panel.id}`}><ArrowUp className="h-4 w-4" aria-hidden="true" /></button>
            <button type="button" className={ICON_BTN} aria-label={`Move ${meta.title} down`} disabled={props.last} onClick={() => props.onPhoneMove(1)} data-testid={`ws-panel-down-${panel.id}`}><ArrowDown className="h-4 w-4" aria-hidden="true" /></button>
          </>
        )}
        {/* A panel three columns wide or less keeps its header's room for its name: the board's Image list has it. */}
        {(phone || item.w >= 4) && (
          <CardImageButton testId={`ws-panel-image-${panel.id}`} size="h-11 w-11 lg:h-8 lg:w-8"
            source={{ title: meta.title, ticker: meta.ticker === "board" ? ticker : null, key: panel.key, aiText: () => aiTrackText(aiTrack.current, "Workspace"),
              nodes: () => (bodyRef.current ? (Array.from(bodyRef.current.children) as HTMLElement[]) : []) }} />
        )}
        {!readOnly && gapRows >= 2 && item.w >= 4 && (
          <button type="button" className={ICON_BTN} title="Close the gap under this card" aria-label={`Close the gap under ${meta.title}: its place shrinks to the card's height and the panels below move up`}
            onClick={() => props.onCloseGap(drawnRows!)} data-testid={`ws-panel-close-gap-${panel.id}`} data-gap-rows={gapRows}>
            <ChevronsUp className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
        <button type="button" className={ICON_BTN} disabled={readOnly} aria-label={`Remove ${meta.title} from the board`} onClick={props.onClose} data-testid={`ws-panel-close-${panel.id}`}><X className="h-4 w-4" aria-hidden="true" /></button>
      </header>
      <div ref={bodyRef} className="min-h-0 flex-1 overflow-auto" data-testid={`ws-panel-body-${panel.id}`}>
        {onScreen === false ? (
          <p className="p-3 text-[13px] text-muted-foreground" data-testid="ws-panel-paused" data-ws-placeholder="">Paused off screen</p>
        ) : onScreen ? (
          <ErrorBoundary compact label={meta.title}>
            <Suspense fallback={<p className="p-3 text-[13px] text-muted-foreground" data-ws-placeholder="">Loading {meta.title}…</p>}>
              <AiCardScope prefix={panel.id} label={`${meta.title}${ticker ? ` (${ticker})` : ""}`}>
                <AiCardTrack track={aiTrack.current}><Panel ticker={ticker} instanceId={panel.id} size={{ w: item.w, h: item.h, cls, heightPx: heightPx - HEADER_PX[cls] }} view={panel.view ?? null} onView={readOnly ? undefined : props.onView} /></AiCardTrack>
              </AiCardScope>
            </Suspense>
          </ErrorBoundary>
        ) : null}
      </div>
      {!phone && !readOnly && (
        <div
          role="presentation" aria-hidden="true" data-testid={`ws-panel-resize-${panel.id}`}
          className="absolute bottom-0 right-0 z-10 flex h-11 w-11 cursor-se-resize touch-none items-end justify-end p-1 lg:h-6 lg:w-6 lg:p-0.5"
          onPointerDown={(e) => props.onDown(e, panel.id, "resize", fitPx != null && canFit ? rowsFor(fitPx + HEADER_PX[cls] + 2) : undefined)}
        >
          <svg viewBox="0 0 10 10" className="h-3 w-3 text-muted-foreground" aria-hidden="true"><path d="M9 1 L1 9 M9 5 L5 9" stroke="currentColor" strokeWidth="1.5" fill="none" /></svg>
        </div>
      )}
    </section>
  );
}
