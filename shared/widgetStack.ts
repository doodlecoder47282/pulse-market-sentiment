// shared/widgetStack.ts
//
// The fixed tabs' "Customize" stacks (client/src/components/WidgetStack.tsx; docs/HMDI_FRAMEWORK.md sections 4 and 6),
// as pure functions so every case is tested (tests/quant/widget-stack.test.ts):
//   - the layout a tab shows: the saved order, hidden and collapsed sets with unknown keys left out, and defaults
//     shipped after the save still shown;
//   - move, hide, add, collapse and expand;
//   - the rows a stack draws: two cards named as a pair sit side by side (from 1024 px) while they are next to each
//     other in the order, as Outlook's levels and expiries cards always have; and the frames a tab's cards sit in while
//     they are together (the Chart tab's watchlist rail beside its chart column, and its One ticker column);
//   - "Add to a board": a stack card put on a Workspace board, under the board's own rules (at most 40 panels, the
//     8-chain Schwab budget), at the first free place on the desktop grid and at the bottom of the phone stack.
// One order for every screen class: the iPhone and the Mac show the same stack (section 5.1).
import { CLASS_COLS, firstFit, totalRows } from "./workspaceLayout";
import { DEFAULT_TICKER, MAX_BOARDS, MAX_PANELS, STACK_KEYS, boardLayout, chainBudgetProblem, cleanName, newPanelId, panelMeta, type Board, type BoardPanel } from "./workspacePanels";

export interface StackLayout { order: string[]; hidden: string[]; collapsed: string[] }

const isStackKey = (k: unknown): k is string => typeof k === "string" && STACK_KEYS.includes(k);

/**
 * The layout a tab shows. No save: the defaults, none hidden or collapsed. A save: its order with unknown keys left
 * out, with any default shipped after it that it neither holds nor hides placed where the defaults put it; collapsed
 * only for cards in the order.
 */
export function effectiveLayout(saved: Partial<StackLayout> | null | undefined, defaults: readonly string[], known: (k: string) => boolean = isStackKey): StackLayout {
  const list = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((k): k is string => typeof k === "string" && known(k)))] : []);
  if (!saved || typeof saved !== "object" || !Array.isArray(saved.order)) return { order: defaults.filter(known), hidden: [], collapsed: [] };
  const order = list(saved.order);
  const hidden = list(saved.hidden).filter((k) => !order.includes(k));
  // A default the save does not know (shipped after it) goes where the defaults put it: straight after the nearest
  // default before it that the save shows, else straight before the nearest one after it, else at the end. (It used
  // to go to the bottom, so a card made to sit beside another, like the Models week board, arrived far from it.)
  defaults.forEach((d, i) => {
    if (!known(d) || order.includes(d) || hidden.includes(d)) return;
    for (let j = i - 1; j >= 0; j--) { const at = order.indexOf(defaults[j]); if (at >= 0) { order.splice(at + 1, 0, d); return; } }
    for (let j = i + 1; j < defaults.length; j++) { const at = order.indexOf(defaults[j]); if (at >= 0) { order.splice(at, 0, d); return; } }
    order.push(d);
  });
  const collapsed = list(saved.collapsed).filter((k) => order.includes(k));
  return { order, hidden, collapsed };
}

/** The same layout as given, as a fresh value. */
const copy = (l: StackLayout): StackLayout => ({ order: [...l.order], hidden: [...l.hidden], collapsed: [...l.collapsed] });

/** One place up (-1) or down (+1). Out of range or not in the order: unchanged. */
export function moveWidget(l: StackLayout, id: string, dir: -1 | 1): StackLayout {
  const out = copy(l);
  const i = out.order.indexOf(id), j = i + dir;
  if (i < 0 || j < 0 || j >= out.order.length) return out;
  [out.order[i], out.order[j]] = [out.order[j], out.order[i]];
  return out;
}

/** Off the tab: out of the order (and the collapsed set), into hidden. */
export function hideWidget(l: StackLayout, id: string): StackLayout {
  if (!l.order.includes(id)) return copy(l);
  return { order: l.order.filter((x) => x !== id), hidden: [...l.hidden.filter((x) => x !== id), id], collapsed: l.collapsed.filter((x) => x !== id) };
}

/** Onto the tab, at the end of the order. Already there: unchanged. */
export function addWidget(l: StackLayout, id: string): StackLayout {
  if (l.order.includes(id)) return copy(l);
  return { order: [...l.order, id], hidden: l.hidden.filter((x) => x !== id), collapsed: [...l.collapsed] };
}

/** Collapsed to its header (true) or expanded (false). Only a card in the order can be collapsed. */
export function setCollapsed(l: StackLayout, id: string, on: boolean): StackLayout {
  const out = copy(l);
  if (!out.order.includes(id)) return out;
  out.collapsed = on ? [...out.collapsed.filter((x) => x !== id), id] : out.collapsed.filter((x) => x !== id);
  return out;
}

/** The same layout: order, hidden and collapsed equal (collapsed and hidden compared as sets). */
export function sameLayout(a: StackLayout, b: StackLayout): boolean {
  const set = (x: string[]) => [...x].sort().join("|");
  return a.order.join("|") === b.order.join("|") && set(a.hidden) === set(b.hidden) && set(a.collapsed) === set(b.collapsed);
}

/** Two cards that share a row while they sit first then second; an optional third entry is the row's grid classes. */
export type StackPair = readonly [string, string, string?];

/** The rows a stack draws: each pair [a, b] that sits a then b in the order shares a row; every other card has its own. */
export function stackRows(order: readonly string[], pairs: ReadonlyArray<StackPair> = []): string[][] {
  const rows: string[][] = [];
  for (let i = 0; i < order.length; i++) {
    const a = order[i], b = order[i + 1];
    if (b != null && pairs.some(([x, y]) => x === a && y === b)) { rows.push([a, b]); i++; }
    else rows.push([a]);
  }
  return rows;
}

/**
 * A frame: cards drawn inside one box while they sit next to each other in the order, so a tab split into cards keeps
 * the shape it had (the Chart tab: the watchlist rail beside the chart column, and the One ticker reading column).
 *   ids   the cards the frame holds (any of them, in the stack's own order);
 *   rail  a card drawn beside the frame's cards (from 1024 px) while it comes straight before them; never one of `ids`.
 */
export interface StackFrame { id: string; ids: readonly string[]; rail?: string }
/** A block of the stack: one row outside any frame, or a frame's run of cards with its rail (null when not leading it). */
export interface StackBlock { frame: string | null; rail: string | null; rows: string[][] }

/**
 * The blocks a stack draws. A frame takes the longest run of its cards that sit together in the order, led by its rail
 * when the rail comes straight before them; a rail with none of its frame's cards after it is a plain card. Pairs apply
 * inside a frame's run and between two cards outside every frame, never across a frame's edge.
 */
export function stackBlocks(order: readonly string[], pairs: ReadonlyArray<StackPair> = [], frames: ReadonlyArray<StackFrame> = []): StackBlock[] {
  const frameOf = (id: string) => frames.find((f) => f.rail === id || f.ids.includes(id)) ?? null;
  const blocks: StackBlock[] = [];
  let i = 0;
  while (i < order.length) {
    const a = order[i];
    const f = frameOf(a);
    if (!f) {
      const b = order[i + 1];
      if (b != null && !frameOf(b) && pairs.some(([x, y]) => x === a && y === b)) { blocks.push({ frame: null, rail: null, rows: [[a, b]] }); i += 2; }
      else { blocks.push({ frame: null, rail: null, rows: [[a]] }); i += 1; }
      continue;
    }
    const rail = f.rail === a ? a : null;
    let j = rail ? i + 1 : i;
    const run: string[] = [];
    while (j < order.length && f.ids.includes(order[j])) run.push(order[j++]);
    if (rail && run.length === 0) blocks.push({ frame: null, rail: null, rows: [[rail]] });
    else blocks.push({ frame: f.id, rail, rows: stackRows(run, pairs) });
    i = j;
  }
  return blocks;
}

// ── Showing a card a flow row asks for (client/src/lib/stackReveal.ts) ─────────────

/** The line for a card that is hidden on a tab: what is hidden, where, and how to bring it back. */
export function hiddenNotice(title: string, tabName: string): string {
  return `${title} is hidden on the ${tabName} tab. Turn it on in Customize.`;
}

/**
 * What the stack does with an ask, from its layout: "expand" a collapsed card, "hidden" when the card is not in the
 * order (it says so), "shown" when it is drawn already.
 */
export function revealAction(layout: { order: readonly string[]; collapsed: readonly string[] }, id: string): "expand" | "hidden" | "shown" {
  if (!layout.order.includes(id)) return "hidden";
  return layout.collapsed.includes(id) ? "expand" : "shown";
}

// ── Add to a board ─────────────────────────────────────────────────────────

export type AddResult = { ok: true; board: Board; panelId: string } | { ok: false; error: string };

/**
 * The board with the panel `key` added: desktop at the first free place for its default size, phone at the bottom of
 * the stack; tablet and wide are built from those (shared/workspaceLayout.ts layoutFor). Refused past MAX_PANELS, for
 * an unknown or slot panel, or when it would break the chain budget. The version is kept: the save names it.
 */
export function addPanelToBoard(board: Board, key: string): AddResult {
  const m = panelMeta(key);
  if (!m) return { ok: false, error: "That card is not a panel a board can hold." };
  if (m.slot) return { ok: false, error: `${m.title} arrives in the next update.` };
  if (board.panels.length >= MAX_PANELS) return { ok: false, error: `${board.name} holds ${MAX_PANELS} panels, the most a board can.` };
  const id = newPanelId(board, key);
  const desk = boardLayout(board, "desktop");
  const def = m.def.desktop;
  const at = firstFit(desk, def, CLASS_COLS.desktop);
  const phoneY = totalRows(boardLayout(board, "phone"));
  const p: BoardPanel = {
    id, key, pin: null,
    pos: { desktop: { x: at.x, y: at.y, w: Math.min(CLASS_COLS.desktop, def.w), h: def.h }, phone: { x: 0, y: phoneY, w: 1, h: m.def.phone.h } },
  };
  const next: Board = { ...board, panels: [...board.panels, p] };
  const budget = chainBudgetProblem(next);
  if (budget) return { ok: false, error: budget };
  return { ok: true, board: next, panelId: id };
}

/** A new board for one card: "New board", or "New board 2" and on when the name is taken. Refused past MAX_BOARDS. */
export function newBoardWith(boards: readonly Board[], key: string, nowMs: number, ticker = DEFAULT_TICKER): AddResult {
  if (boards.length >= MAX_BOARDS) return { ok: false, error: `${MAX_BOARDS} boards is the most; add the card to one of them.` };
  const names = new Set(boards.map((b) => b.name));
  let name = "New board";
  for (let n = 2; names.has(name); n++) name = cleanName(`New board ${n}`) ?? `Board ${n}`;
  const ids = new Set(boards.map((b) => b.id));
  let id = `b${nowMs.toString(36)}`;
  for (let n = 2; ids.has(id); n++) id = `b${nowMs.toString(36)}-${n}`;
  return addPanelToBoard({ id, name, preset: null, ticker, panels: [], version: 0, updatedAt: 0 }, key);
}
