// The liquid glass without :has() (client/src/index.css, client/src/lib/glassCardMarks.ts).
// A :has() in the glass rules made Chrome restyle all of <main> for every node added or removed anywhere in the page
// (scan Part H). The rules now read the attribute data-bc-holds, which one observer keeps on every element that holds
// a card. These tests fail if a :has() comes back into client/src, and check the observer's bookkeeping on a small
// stand-in for the page (scan Part X checks it in the browser, on every tab).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { GLASS_CARD_SELECTOR, GLASS_HOLDS_ATTR, applyGlassCardRecords, markAllGlassCards, syncGlassCardMarks, type MarkEl, type MarkRecord } from "../../client/src/lib/glassCardMarks";

const ROOT = new URL("../../", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, ROOT), "utf8");
function listFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(new URL(dir + "/", ROOT))) {
    const p = `${dir}/${name}`;
    if (statSync(new URL(p, ROOT)).isDirectory()) out.push(...listFiles(p));
    else if (/\.(css|tsx?|jsx?|html)$/.test(name)) out.push(p);
  }
  return out;
}
/** Block comments and whole-line // comments taken out (their line breaks kept, so line numbers hold). */
const stripComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " ")).replace(/^[ \t]*\/\/.*$/gm, "");

// Every place in client/src that may still say :has( or has-[ in code. Neither is a selector the browser matches
// against the page: both are the one-time test "does this browser know :has()", which keeps the glass off on a
// browser that does not, exactly as before the rewrite.
const ALLOWED: { file: string; line: string; why: string }[] = [
  { file: "client/src/index.css", line: "@supports not selector(:has(*)) {", why: "a feature test: an old browser stays Solid, as before" },
  { file: "client/src/components/ThemeContext.tsx", line: 'if (!window.CSS?.supports?.("selector(:has(*))")) return "unsupported";', why: "the same feature test, for the note in Settings" },
];

test("no :has() selector and no Tailwind has-[...] variant in client/src outside the allow-list", () => {
  const found: string[] = [];
  const used = new Set<number>();
  for (const file of listFiles("client/src")) {
    const lines = stripComments(read(file)).split("\n");
    lines.forEach((text, i) => {
      // :has( in a stylesheet or a class string; has-[ covers has-[...], group-has-[...] and peer-has-[...].
      if (!/:has\(|has-\[/.test(text)) return;
      const k = ALLOWED.findIndex((a) => a.file === file && text.trim() === a.line);
      if (k >= 0) { used.add(k); return; }
      found.push(`${file}:${i + 1}: ${text.trim().slice(0, 140)}`);
    });
  }
  assert.deepEqual(found, [], "a :has() makes the browser restyle large parts of the page on every DOM change (scan Part H); set a class or a data attribute from the component that owns the state, or read data-bc-holds (lib/glassCardMarks.ts)");
  assert.equal(used.size, ALLOWED.length, "every allow-list entry is still in the source (take out the ones that are gone)");
});

test("the glass rules read data-bc-holds where they read :has(), and the observer starts before the app draws", () => {
  const css = read("client/src/index.css");
  const glass = stripComments(css.slice(css.indexOf("Batcave liquid glass")));
  assert.equal(GLASS_HOLDS_ATTR, "data-bc-holds");
  assert.equal(GLASS_CARD_SELECTOR, ".bc-glass-card, .bg-card, .bc-surface");
  // The loose-text rules: a block that holds a card is a wrapper, and what holds none takes the plate.
  assert.equal([...glass.matchAll(/:is\(main, main > \*, main \[data-bc-holds\]\)/g)].length, 6, "the six loose-text rules");
  assert.equal([...glass.matchAll(/\):not\(\[data-bc-holds\]\):not\(:is\(\.bc-glass-card, \.bg-card, \.bc-surface\) \*\)/g)].length, 6);
  assert.ok(glass.includes(':where(html:not([data-glass="solid"]) .batcave-shell main [role="tabpanel"]:not([data-bc-holds])) {'), "a tab with no card is plated whole");
  // The dark surface boxes: one that holds a card is a wrapper and gets no underlay.
  assert.equal([...glass.matchAll(/, \.bc-glass-card, \[data-bc-holds\]\)\)/g)].length, 6, "the dark surface box in its six rules");
  // The same list of what a card is, in the stylesheet and in the observer.
  assert.ok(glass.includes(`:not(:is(${GLASS_CARD_SELECTOR}) *)`));
  const main = read("client/src/main.tsx");
  assert.ok(main.includes('import { installGlassCardMarks } from "./lib/glassCardMarks";'));
  assert.ok(main.indexOf("installGlassCardMarks();") > 0 && main.indexOf("installGlassCardMarks();") < main.indexOf("createRoot("), "started before the first draw");
  const src = read("client/src/lib/glassCardMarks.ts");
  assert.ok(src.includes('observer.observe(doc.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"], attributeOldValue: true });'));
  // The shared table's cell (components/ui/table.tsx) asks for the checkbox padding by an attribute, not by looking inside.
  assert.equal([...read("client/src/components/ui/table.tsx").matchAll(/\[&\[data-checkbox-cell\]\]:pr-0/g)].length, 2);
});

// ── The observer's bookkeeping, on a stand-in for the page ──────────────────────────────────────────────
class El implements MarkEl {
  nodeType = 1;
  parentElement: El | null = null;
  children: El[] = [];
  attrs = new Map<string, string>();
  constructor(public cls = "") {}
  get isConnected(): boolean { for (let p: El | null = this; p; p = p.parentElement) if (p === body) return true; return false; }
  private one(sel: string): boolean {
    const s = sel.trim();
    if (s.startsWith(".")) { matchCalls++; return this.cls.split(/[ \t\n\f\r]+/).includes(s.slice(1)); }
    const m = s.match(/^\[([\w-]+)\]$/);
    if (m) return this.attrs.has(m[1]);
    throw new Error(`selector not understood: ${s}`);
  }
  matches(sel: string) { return sel.split(",").some((s) => this.one(s)); }
  querySelectorAll(sel: string): El[] { const out: El[] = []; const walk = (e: El) => { for (const c of e.children) { if (c.matches(sel)) out.push(c); walk(c); } }; walk(this); return out; }
  hasAttribute(n: string) { return this.attrs.has(n); }
  setAttribute(n: string, v: string) { this.attrs.set(n, v); }
  removeAttribute(n: string) { this.attrs.delete(n); }
}
let matchCalls = 0;
let body = new El();
const records: MarkRecord[] = [];
const text = { nodeType: 3 };
function append(parent: El, child: El) { if (child.parentElement) remove(child); child.parentElement = parent; parent.children.push(child); records.push({ type: "childList", target: parent, addedNodes: [child], removedNodes: [] }); }
function remove(child: El) { const p = child.parentElement!; p.children.splice(p.children.indexOf(child), 1); child.parentElement = null; records.push({ type: "childList", target: p, addedNodes: [], removedNodes: [child] }); }
function setClass(el: El, cls: string) { const old = el.cls; el.cls = cls; records.push({ type: "attributes", target: el, oldValue: old }); }
const flush = () => applyGlassCardRecords(body, records.splice(0));
const all = (root: El): El[] => [root, ...root.children.flatMap(all)];
const holdsCard = (el: El): boolean => el.children.some((c) => c.matches(GLASS_CARD_SELECTOR) || holdsCard(c));
function check(what: string) {
  for (const el of all(body)) {
    if (el === body) continue;
    assert.equal(el.hasAttribute(GLASS_HOLDS_ATTR), holdsCard(el), `${what}: <${el.cls || "div"}> holds a card ${holdsCard(el)}`);
  }
}

test("data-bc-holds is on exactly the elements that hold a card: mount, add, remove, move, class change", () => {
  body = new El(); records.length = 0;
  const main = new El("main"), wrap = new El("space-y-4"), card = new El("shadcn-card bc-glass-card"), note = new El("text-xs"), inner = new El("flex");
  append(body, main); append(main, wrap); append(wrap, card); append(wrap, note); append(card, inner);
  markAllGlassCards(body); records.length = 0;
  check("first draw");
  assert.ok(main.hasAttribute(GLASS_HOLDS_ATTR) && wrap.hasAttribute(GLASS_HOLDS_ATTR));
  assert.ok(!card.hasAttribute(GLASS_HOLDS_ATTR) && !note.hasAttribute(GLASS_HOLDS_ATTR), "a card is not marked for being one; a loose line is not marked");
  assert.ok(!body.hasAttribute(GLASS_HOLDS_ATTR), "never on <body>");
  // A text node added or removed (a chart label, a number changing) touches nothing.
  const before = all(body).map((e) => [...e.attrs.keys()].join(","));
  applyGlassCardRecords(body, [{ type: "childList", target: note, addedNodes: [text], removedNodes: [text] }]);
  assert.deepEqual(all(body).map((e) => [...e.attrs.keys()].join(",")), before);
  // A card inside a card: the outer one now holds one.
  const nested = new El("bg-card"); append(inner, nested); flush(); check("a card inside a card");
  assert.ok(card.hasAttribute(GLASS_HOLDS_ATTR) && inner.hasAttribute(GLASS_HOLDS_ATTR));
  remove(nested); flush(); check("the inner card gone");
  assert.ok(!card.hasAttribute(GLASS_HOLDS_ATTR) && wrap.hasAttribute(GLASS_HOLDS_ATTR));
  // The last card under a wrapper leaves (a collapsed card is not mounted): the wrapper is a loose block again.
  remove(card); flush(); check("the only card gone");
  assert.ok(!wrap.hasAttribute(GLASS_HOLDS_ATTR) && !main.hasAttribute(GLASS_HOLDS_ATTR));
  // It comes back with what it held (a subtree put back may carry old marks: they are set from nothing).
  inner.setAttribute(GLASS_HOLDS_ATTR, ""); append(wrap, card); flush(); check("the card back");
  // An element becomes a card by its class, and stops being one.
  setClass(note, "text-xs bc-surface"); flush(); check("a class makes a card");
  setClass(card, "shadcn-card"); flush(); check("a class unmakes a card");
  assert.ok(wrap.hasAttribute(GLASS_HOLDS_ATTR), "the note is the card now");
  setClass(note, "text-xs"); flush(); check("no card left");
  assert.ok(!main.hasAttribute(GLASS_HOLDS_ATTR));
  // A class change that has nothing to do with cards changes nothing ("bg-card/40" is not .bg-card).
  setClass(note, "text-xs bg-card/40"); flush(); check("bg-card/40 is not a card");
  assert.ok(!wrap.hasAttribute(GLASS_HOLDS_ATTR));
  // A dialog outside the shell (portalled to <body>) is kept too.
  const dialog = new El("dialog"), sheetCard = new El("bg-card"), row = new El("row");
  append(row, sheetCard); append(dialog, row); append(body, dialog); flush(); check("a dialog");
  assert.ok(dialog.hasAttribute(GLASS_HOLDS_ATTR) && row.hasAttribute(GLASS_HOLDS_ATTR));
});

test("data-bc-holds stays exact through 3,000 random changes, in batches as an observer delivers them", () => {
  let seed = 20261213;
  const rnd = (n: number) => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed % n; };
  const CLASSES = ["", "flex gap-2", "bc-glass-card", "bg-card", "bc-surface", "bg-card/40 rounded", "text-xs"];
  body = new El(); records.length = 0;
  markAllGlassCards(body);
  const pool: El[] = [];
  const detached: El[] = [];
  for (let step = 0; step < 3000; step++) {
    const live = all(body);
    const op = rnd(10);
    if (op < 4 || live.length < 6) {
      // A new subtree of one to four elements, built off the page and put in whole (as React mounts).
      const top = new El(CLASSES[rnd(CLASSES.length)]);
      let at = top;
      for (let k = rnd(4); k > 0; k--) { const c = new El(CLASSES[rnd(CLASSES.length)]); c.parentElement = at; at.children.push(c); if (rnd(2)) at = c; }
      pool.push(top);
      append(live[rnd(live.length)], top);
    } else if (op < 6) {
      const el = live[1 + rnd(live.length - 1)]; remove(el); detached.push(el);
    } else if (op < 7 && detached.length) {
      // A subtree taken out earlier is changed off the page and put back somewhere else.
      const el = detached.splice(rnd(detached.length), 1)[0];
      if (rnd(2)) el.cls = CLASSES[rnd(CLASSES.length)];
      append(live[rnd(live.length)], el);
    } else if (op < 7) {
      // A tree mounted piece by piece, top down, in one batch: each piece is its own added record.
      let at = live[rnd(live.length)];
      for (let k = 2 + rnd(6); k > 0; k--) { const c = new El(CLASSES[rnd(CLASSES.length)]); append(at, c); at = c; }
    } else if (op < 8) {
      // A move inside the page: never into itself.
      const el = live[1 + rnd(live.length - 1)];
      const inside = new Set(all(el));
      const targets = live.filter((x) => !inside.has(x));
      append(targets[rnd(targets.length)], el);
    } else {
      setClass(live[1 + rnd(live.length - 1)], CLASSES[rnd(CLASSES.length)]);
    }
    if (rnd(3) === 0) { flush(); check(`step ${step}`); }
  }
  flush(); check("the end");
  assert.ok(all(body).length > 50 && pool.length > 500);
});

test("a tree mounted top down in one batch is walked once, not once per piece", () => {
  body = new El(); records.length = 0;
  markAllGlassCards(body);
  let at = body;
  for (let k = 0; k < 400; k++) { const c = new El(k === 399 ? "bg-card" : "flex"); append(at, c); at = c; }
  matchCalls = 0;
  flush();
  const calls = matchCalls;
  check("a 400-deep chain");
  // One pass over the chain is a few class tests per element; once per piece would be about 200 times that.
  assert.ok(calls < 400 * 12, `class tests for 400 elements: ${calls}`);
});

test("a batch that throws sets every mark again from nothing, and says so once", () => {
  body = new El(); records.length = 0;
  const wrap = new El("space-y-4"), card = new El("bg-card");
  append(body, wrap); append(wrap, card);
  // Nothing applied yet, and a stale mark left somewhere.
  const stale = new El("text-xs"); append(wrap, stale); stale.setAttribute(GLASS_HOLDS_ATTR, "");
  const broken = { nodeType: 1, get parentElement(): never { throw new Error("broken node"); }, matches() { return true; } };
  const logged: unknown[][] = [];
  const realError = console.error;
  console.error = (...a: unknown[]) => { logged.push(a); };
  try {
    syncGlassCardMarks(body, [...records.splice(0), { type: "attributes", target: broken, oldValue: "" }]);
    check("after the throw");
    syncGlassCardMarks(body, [{ type: "attributes", target: broken, oldValue: "" }]);
    check("after a second throw");
  } finally { console.error = realError; }
  assert.ok(wrap.hasAttribute(GLASS_HOLDS_ATTR) && !stale.hasAttribute(GLASS_HOLDS_ATTR));
  assert.equal(logged.length, 1, "logged once");
});

test("class names split as the browser splits them: HTML whitespace only", () => {
  body = new El(); records.length = 0;
  markAllGlassCards(body);
  const wrap = new El("p-2"), a = new El("flex"), b = new El("flex");
  append(body, wrap); append(wrap, a); append(wrap, b); flush();
  // A tab or a line break between names separates them; a no-break space does not (it is part of the name).
  setClass(a, "flex\tbg-card\nrounded"); flush(); check("tab and line feed");
  assert.ok(wrap.hasAttribute(GLASS_HOLDS_ATTR));
  setClass(a, "flex"); flush(); check("back");
  setClass(b, "flex\u00a0bg-card"); flush(); check("no-break space");
  assert.ok(!wrap.hasAttribute(GLASS_HOLDS_ATTR), "flex\\u00a0bg-card is one class name, not a card");
  // The old value is read the same way: "x\u00a0bg-card" was not a card, so becoming bg-card is a change.
  setClass(b, "bg-card"); flush(); check("now a card");
  assert.ok(wrap.hasAttribute(GLASS_HOLDS_ATTR));
});
