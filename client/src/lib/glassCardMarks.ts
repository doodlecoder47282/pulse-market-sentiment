// client/src/lib/glassCardMarks.ts
//
// The liquid glass rules in index.css need to know one thing about an element that CSS can only learn by looking
// down the tree: does it hold a card (.bc-glass-card, .bg-card, .bc-surface)? A block that holds one is a wrapper,
// and its loose lines get a plate; a box that holds none gets the plate itself. Asked in CSS, that question is a
// relational selector, and Chrome answers every node added or removed anywhere in the page by restyling everything
// in <main> (tests/ux/phone-layout-scan.mjs Part H; docs/MASTER_FIX_LIST.md, 2026-12-13).
//
// So the answer is kept on the elements instead: every element that holds a card carries the attribute
// `data-bc-holds`, and the stylesheet reads the attribute. One observer on <body> keeps it true. It runs in the
// microtask after each DOM change, before the browser draws, so no frame is drawn with a stale answer. Its work is
// small: a text node costs nothing, an added element costs one lookup inside itself, and an attribute changes only
// when the first card arrives under an element or the last one leaves it.
//
// Scan Part X checks, on every tab at three widths and in every state it visits, that the attribute is on exactly
// the elements that hold a card, and that every glass plate is drawn where and how the build before this file drew it.

/** What counts as a card: the same list the stylesheet used. */
export const GLASS_CARD_SELECTOR = ".bc-glass-card, .bg-card, .bc-surface";
/** On every element that holds a card (never on the card for being one). */
export const GLASS_HOLDS_ATTR = "data-bc-holds";
// Class names are split on HTML's own whitespace (space, tab, line feed, form feed, carriage return), as the browser
// splits them; not on \s, which also takes a no-break space and others the browser keeps inside a name.
const CARD_CLASS = /(?:^|[ \t\n\f\r])(?:bc-glass-card|bg-card|bc-surface)(?:[ \t\n\f\r]|$)/;

/** The part of an element this file uses (the browser's Element; a small stand-in in tests/quant). */
export interface MarkEl {
  readonly nodeType: number;
  readonly parentElement: MarkEl | null;
  readonly children: ArrayLike<MarkEl>;
  readonly isConnected: boolean;
  matches(selector: string): boolean;
  querySelectorAll(selector: string): ArrayLike<MarkEl>;
  hasAttribute(name: string): boolean;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
}
export interface MarkRecord {
  type: string;
  target: unknown;
  addedNodes?: ArrayLike<unknown>;
  removedNodes?: ArrayLike<unknown>;
  oldValue?: string | null;
}

const isEl = (n: unknown): n is MarkEl => !!n && (n as MarkEl).nodeType === 1;
const inside = (root: MarkEl, el: MarkEl): boolean => {
  for (let p: MarkEl | null = el; p; p = p.parentElement) if (p === root) return true;
  return false;
};

/** Marks `from` and each element above it, up to the root (not the root itself) or the first one already marked. */
function markUp(root: MarkEl, from: MarkEl | null): void {
  for (let p = from; p && p !== root && !p.hasAttribute(GLASS_HOLDS_ATTR); p = p.parentElement) p.setAttribute(GLASS_HOLDS_ATTR, "");
}
/** Takes the mark off `from` and each element above it that no longer has a card, or a holder of one, as a child. */
function recheckUp(root: MarkEl, from: MarkEl | null): void {
  for (let p = from; p && p !== root && p.hasAttribute(GLASS_HOLDS_ATTR); p = p.parentElement) {
    const kids = p.children;
    for (let i = 0; i < kids.length; i++) if (kids[i].hasAttribute(GLASS_HOLDS_ATTR) || kids[i].matches(GLASS_CARD_SELECTOR)) return;
    p.removeAttribute(GLASS_HOLDS_ATTR);
  }
}
/** Sets the marks inside `node` from nothing (a subtree that was just put in the page may carry old ones), then
 *  carries the answer up from it. */
function remark(root: MarkEl, node: MarkEl): void {
  if (node.hasAttribute(GLASS_HOLDS_ATTR)) node.removeAttribute(GLASS_HOLDS_ATTR);
  const found = node.querySelectorAll(`${GLASS_CARD_SELECTOR}, [${GLASS_HOLDS_ATTR}]`);
  const cards: MarkEl[] = [];
  for (let i = 0; i < found.length; i++) {
    const el = found[i];
    if (el.hasAttribute(GLASS_HOLDS_ATTR)) el.removeAttribute(GLASS_HOLDS_ATTR);
    if (el.matches(GLASS_CARD_SELECTOR)) cards.push(el);
  }
  for (const card of cards) {
    for (let p = card.parentElement; p && p !== root && !p.hasAttribute(GLASS_HOLDS_ATTR); p = p.parentElement) {
      p.setAttribute(GLASS_HOLDS_ATTR, "");
      if (p === node) break;
    }
  }
  if (node !== root && (node.hasAttribute(GLASS_HOLDS_ATTR) || node.matches(GLASS_CARD_SELECTOR))) markUp(root, node.parentElement);
}

/** Every mark under `root` set from nothing. */
export function markAllGlassCards(root: MarkEl): void {
  remark(root, root);
}

/** Brings the marks under `root` up to date with a batch of changes (a MutationObserver's records: child lists, and
 *  the class attribute with its old value). */
export function applyGlassCardRecords(root: MarkEl, records: ArrayLike<MarkRecord>): void {
  const added = new Set<MarkEl>();
  const recheck = new Set<MarkEl>();
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (!isEl(r.target)) continue;
    if (r.type === "childList") {
      const a = r.addedNodes, d = r.removedNodes;
      if (a) for (let j = 0; j < a.length; j++) { const n = a[j]; if (isEl(n)) added.add(n); }
      if (d) for (let j = 0; j < d.length; j++) if (isEl(d[j])) { recheck.add(r.target); break; }
    } else if (r.type === "attributes") {
      const was = CARD_CLASS.test(r.oldValue ?? "");
      const is = r.target.matches(GLASS_CARD_SELECTOR);
      if (was === is) continue;
      const parent = r.target.parentElement;
      if (!parent) continue;
      if (is) added.add(r.target); else recheck.add(parent);
    }
  }
  for (const node of added) {
    if (node === root || !node.isConnected || !inside(root, node)) continue;
    // One that sits inside another added node is set by that one's pass (a tree mounted piece by piece, top down,
    // would otherwise be walked once per piece).
    let covered = false;
    for (let p = node.parentElement; p && p !== root; p = p.parentElement) if (added.has(p)) { covered = true; break; }
    if (!covered) remark(root, node);
  }
  for (const el of recheck) if (el.isConnected && inside(root, el)) recheckUp(root, el);
}

let failureLogged = false;
/** What the observer calls: the batch applied; if that throws, every mark is set again from nothing, so one bad
 *  record cannot leave the page with stale marks (said once in the console). */
export function syncGlassCardMarks(root: MarkEl, records: ArrayLike<MarkRecord>): void {
  try { applyGlassCardRecords(root, records); }
  catch (e) {
    if (!failureLogged) { failureLogged = true; console.error("[glass] card marks: a change could not be applied, all marks set again", e); }
    try { markAllGlassCards(root); } catch { /* nothing more to try; the next change sets them again */ }
  }
}

let installed = false;
/** Starts keeping the marks on the page (once). Called before the app draws (main.tsx). */
export function installGlassCardMarks(doc: Document | undefined = typeof document !== "undefined" ? document : undefined): boolean {
  if (installed || !doc || !doc.body || typeof MutationObserver === "undefined") return installed;
  const root = doc.body as unknown as MarkEl;
  markAllGlassCards(root);
  const observer = new MutationObserver((records) => syncGlassCardMarks(root, records as unknown as MarkRecord[]));
  observer.observe(doc.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"], attributeOldValue: true });
  installed = true;
  return true;
}
