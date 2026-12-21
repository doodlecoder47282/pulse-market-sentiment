// "Copy image" on any card (owner, Sunday, December 13, 2026: Flow Tide's text pasted into Discord arrived as a .txt
// file, and "models tab needs to be able to be copied into a pic to paste"). The picture is the card as it is drawn on
// the page, captured from the page with no library (none can be added here: no install, no lockfile change):
//
//   1. the card's node is cloned with every computed style written onto the clone (only what differs from the browser's
//      own default for that tag, or from the parent, so inheritance still holds); its ::before and ::after are made
//      real elements; typed values are kept on inputs;
//   2. each <canvas> (the lightweight-charts price charts) becomes an <img> of its pixels; SVG charts (recharts) stay as
//      they are, with their styles written on; an image from another site is not fetched (it would taint the canvas):
//      a box the same size says it was left out; same-site images and CSS backgrounds are written in as data URLs;
//   3. glass (backdrop-filter) does not draw inside an SVG image, so a glass box gets its colour laid on the card's
//      solid colour instead;
//   4. a box that scrolls inside the card and hides a little is opened (shared/cardImage.ts cardImageOpens), so the
//      whole card shows; a box that hides a lot (the thermal map's strike grid, a wide table on a phone) is drawn as it
//      stands on the screen, at its own scroll position; a closed <details> keeps only its summary; the picture stops
//      at cardImageMaxH (about three and a half card widths, so it reads about 550 px wide in a chat), or earlier at
//      the card's own end of its key part (an element marked data-bc-image-key-end), and says the card continues in
//      the app;
//   5. the fonts the card uses are fetched (the page's own style sheets, and the Google Fonts sheet the page links,
//      whose files are served to any site) and written in as data URLs; one that cannot be fetched is left to the
//      fallbacks in its font list after a bounded wait for the page's fonts;
//   6. the clone is put in an SVG <foreignObject> and drawn onto a canvas at 2x or more, on a polished frame (see "The
//      picture" below): its name, ticker pill and the time in Eastern with the full date and year above it, the
//      wordmark, the source and the notice under it; dark like the terminal in both themes;
//   7. the PNG is kept under Discord's 8 MB limit by drawing it smaller until it fits.
// When any step fails (a browser that will not draw the SVG, a tainted canvas, an empty picture), the card's Copy for AI
// text is drawn into a picture instead, so a picture always comes out.
//
// Nothing outside the card is read: only the card's own node (never the page header, the account or the access key).
// This module is loaded only when a Copy image button is pressed (client/src/components/CardImageButton.tsx).
//
// The last picture's facts are left on window.__bcCardImage for the layout scan (tests/ux/phone-layout-scan.mjs Part
// W9): its size, bytes, whether it was the text fallback or cut, the words drawn around the card, and the captured
// node's own text, to check that the picture holds the card that was asked for.
import {
  CARD_IMAGE_AS_TEXT, CARD_IMAGE_COLORS as C, CARD_IMAGE_CUT, CARD_IMAGE_DRAW_W, CARD_IMAGE_MARK, CARD_IMAGE_MAX_BYTES, CARD_IMAGE_MAX_H, CARD_IMAGE_MAX_W, CARD_IMAGE_SAMPLE,
  cardImageAsOf, cardImageFile, cardImageFooter, cardImageMaxH, cardImageOpens, cardImageScale, cardImageSmaller, cardImageTextLines,
} from "@shared/cardImage";
import { releaseCanvas, toBlob, type ShareOutcome } from "@/lib/imageHandOff";

const XHTML = "http://www.w3.org/1999/xhtml";
const SANS = '"DM Sans", Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace';
const POSTER = 'Anton, "Bebas Neue", Impact, "Arial Narrow", sans-serif';
/** The narrowest picture, in layout px. */
const MIN_W = 400;
/** How long the page's fonts and the font files are waited on. */
const FONT_WAIT_MS = 1500, FONT_FETCH_MS = 4000;

/** A card to picture: its node (or nodes, drawn one under the other), its name, and its Copy for AI text. */
export interface CardTarget {
  nodes: HTMLElement[];
  title: string;
  ticker?: string | null;
  /** The card's Copy for AI text, drawn when the capture does not work; the node's own text when there is none. */
  aiText?: (() => string) | null;
  /** The card's registry key (names the card's data source in the footer, shared/cardImage.ts cardImageSource). */
  key?: string | null;
  /** The tab the card was listed from when it has no key (a tab with no Customize stack: its source). */
  tab?: string | null;
  /** Taken on the demo edition: the picture carries a "Sample data" ribbon and says so in the footer. */
  sample?: boolean;
}

export interface CardImage {
  blob: Blob; file: string; width: number; height: number; scale: number;
  /** The card's own size in layout px, as captured. */
  cardWidth: number; cardHeight: number;
  /** True when the picture is the card's text (the capture did not work), with why. */
  fallback: boolean; reason: string | null;
  /** True when the card was taller than the cap and the picture says it continues in the app. */
  cut: boolean;
  /** The words drawn around the card (header and footer), or the text drawn in a fallback. */
  texts: string[];
  /** Fonts written into the picture, and those that could not be. */
  fonts: { embedded: string[]; missing: string[] };
  /** Images left out because they come from another site. */
  skipped: number;
  ms: number;
}

/** What the layout scan reads back. */
export interface CardImageHook {
  last: (Omit<CardImage, "blob"> & { title: string; ticker: string | null; bytes: number; type: string; nodeText: string; nodes: string[]; outcome: ShareOutcome | null }) | null;
  count: number;
}
declare global { interface Window { __bcCardImage?: CardImageHook } }

// ── Small helpers ─────────────────────────────────────────────────────────────────────────────────────────────────

const sleep = (ms: number) => new Promise<void>((res) => setTimeout(res, ms));
function race<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([p.catch(() => fallback), new Promise<T>((res) => setTimeout(() => res(fallback), ms))]);
}
function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
}
const sameOrigin = (url: string): boolean => { try { return new URL(url, location.href).origin === location.origin; } catch { return false; } };
const isData = (url: string) => /^data:/i.test(url);
const isApi = (url: string) => { try { const u = new URL(url, location.href); return u.origin === location.origin && u.pathname.startsWith("/api/"); } catch { return true; } };
const dataCache = new Map<string, Promise<string | null>>();
/** A same-site file (or one served to any site, for fonts) as a data URL; null when it cannot be fetched. */
function fetchData(url: string, cors = false): Promise<string | null> {
  const abs = new URL(url, location.href).href;
  // Static files only (fonts and images): the API is never asked from here, and nothing carries the access key.
  if (isApi(abs)) return Promise.resolve(null);
  let p = dataCache.get(abs);
  if (!p) {
    p = fetch(abs, cors ? { mode: "cors", credentials: "omit" } : { credentials: "same-origin" })
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status))))).then(blobToDataUrl).catch(() => null);
    dataCache.set(abs, p);
  }
  return p;
}

/** "rgba(13, 20, 34, 0.6)" as numbers; null for anything else (a keyword, a colour function it does not read). */
function rgba(v: string): [number, number, number, number] | null {
  const m = /^rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(v.trim());
  if (!m) return null;
  const a = m[4] == null ? 1 : m[4].endsWith("%") ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
  return [Number(m[1]), Number(m[2]), Number(m[3]), a];
}
const hex = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
/** A colour laid on the card's solid colour (what glass shows over the dark page, without the blur). */
function onPanel(v: string): string {
  const c = rgba(v);
  const p = hex(C.panel);
  if (!c) return C.panel;
  const a = Math.max(0, Math.min(1, c[3]));
  const mix = (i: number) => Math.round(c[i] * a + p[i] * (1 - a));
  return `rgb(${mix(0)}, ${mix(1)}, ${mix(2)})`;
}

// ── The browser's own defaults, per tag ───────────────────────────────────────────────────────────────────────────

/** Properties never written on the clone: motion, interaction and the page's own variables. */
const SKIP = /^(--|transition|animation|cursor|pointer-events|user-select|-webkit-user-select|will-change|caret-color|scroll-|overscroll|touch-action|-webkit-tap-highlight-color|backdrop-filter|-webkit-backdrop-filter|view-transition|content-visibility|contain-intrinsic)/;

class Defaults {
  private frame: HTMLIFrameElement;
  private doc: Document;
  private cache = new Map<string, Map<string, string>>();
  constructor() {
    this.frame = document.createElement("iframe");
    this.frame.setAttribute("aria-hidden", "true");
    this.frame.tabIndex = -1;
    this.frame.style.cssText = "position:fixed;left:-10000px;top:0;width:20px;height:20px;border:0;visibility:hidden;pointer-events:none";
    document.body.appendChild(this.frame);
    this.doc = this.frame.contentDocument as Document;
    this.doc.open(); this.doc.write("<!doctype html><html><head></head><body><svg></svg></body></html>"); this.doc.close();
  }
  get(el: Element): Map<string, string> {
    const svg = el instanceof SVGElement;
    const key = `${svg ? "svg:" : ""}${el.localName}`;
    let m = this.cache.get(key);
    if (m) return m;
    m = new Map();
    try {
      const host = svg ? (this.doc.querySelector("svg") as Element) : this.doc.body;
      const d = svg ? this.doc.createElementNS("http://www.w3.org/2000/svg", el.localName) : this.doc.createElement(el.localName);
      host.appendChild(d);
      const cs = (this.frame.contentWindow as Window).getComputedStyle(d);
      for (let i = 0; i < cs.length; i++) { const n = cs[i]; m.set(n, cs.getPropertyValue(n)); }
      d.remove();
    } catch { /* an empty map: every property is written */ }
    this.cache.set(key, m);
    return m;
  }
  close(): void { this.frame.remove(); }
}

// ── The clone ─────────────────────────────────────────────────────────────────────────────────────────────────────

interface CloneState {
  defaults: Defaults;
  families: Set<string>;
  italic: boolean;
  /** Boxes that scroll: opened to their full height or width. */
  openY: HTMLElement[];
  openX: Array<{ el: HTMLElement; extra: number }>;
  canvases: number;
  skipped: number;
  /** True when a box was drawn as it stands (it hides more than the picture opens): the card continues in the app. */
  held: boolean;
  /** The clone's mark where the card's key part ends (data-bc-image-key-end), when it has one. */
  keyEnd: HTMLElement | null;
  /** How many elements were written (the scan reports it). */
  count: number;
}

/** Logical twins of the physical properties (the cards are written left to right, so the physical ones say it all). */
const LOGICAL = /^(border-(block|inline)|(margin|padding|inset|scroll-margin|scroll-padding)-(block|inline)|(min-|max-)?(block|inline)-size|contain-intrinsic-(block|inline))/;
/** Always written: a width read as 0 beside a style of "none" in the defaults would come back as "medium" (3 px) once
 *  the page's style (every border solid, Tailwind's preflight) is written beside it. */
const ALWAYS = /^(border-(top|right|bottom|left)-width|outline-width|column-rule-width)$/;

/** The style text for `el`: every computed property that differs from the tag's default or from the parent's. */
function styleText(cs: CSSStyleDeclaration, def: Map<string, string>, parent: CSSStyleDeclaration | null, over: Record<string, string> = {}): string {
  const out: string[] = [];
  for (let i = 0; i < cs.length; i++) {
    const n = cs[i];
    if (SKIP.test(n) || LOGICAL.test(n) || n in over) continue;
    const v = cs.getPropertyValue(n);
    if (!ALWAYS.test(n) && v === def.get(n) && (!parent || v === parent.getPropertyValue(n))) continue;
    out.push(`${n}:${v}`);
  }
  for (const [n, v] of Object.entries(over)) out.push(`${n}:${v}`);
  return out.join(";");
}

/** The glass and fixed-position fixes for one element. */
function overrides(cs: CSSStyleDeclaration): Record<string, string> {
  const o: Record<string, string> = {};
  const bf = cs.getPropertyValue("backdrop-filter") || cs.getPropertyValue("-webkit-backdrop-filter");
  if (bf && bf !== "none") o["background-color"] = onPanel(cs.backgroundColor);
  if (cs.position === "fixed") o.position = "absolute";
  return o;
}

/** A ::before or ::after drawn by CSS, as a real span (null when there is none). */
function pseudo(orig: Element, which: "::before" | "::after", st: CloneState, parentCs: CSSStyleDeclaration): HTMLElement | null {
  const cs = getComputedStyle(orig, which);
  const content = cs.getPropertyValue("content");
  if (!content || content === "none" || content === "normal" || cs.display === "none") return null;
  const span = document.createElement("span");
  const m = /^"((?:[^"\\]|\\.)*)"$/.exec(content);
  if (m) span.textContent = m[1].replace(/\\([0-9a-fA-F]{1,6})\s?/g, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/\\(.)/g, "$1");
  const o = overrides(cs);
  // An overlay pinned to all four sides keeps to them when the card is opened up (its size is not fixed).
  if (cs.position === "absolute" && cs.left !== "auto" && cs.right !== "auto" && cs.top !== "auto" && cs.bottom !== "auto") { o.width = "auto"; o.height = "auto"; }
  span.setAttribute("style", styleText(cs, st.defaults.get(span), parentCs, o));
  return span;
}

function cloneTree(orig: Node, st: CloneState, parentCs: CSSStyleDeclaration | null): Node | null {
  if (orig.nodeType === Node.TEXT_NODE) return orig.cloneNode(false);
  if (orig.nodeType !== Node.ELEMENT_NODE) return null;
  const el = orig as Element;
  const tag = el.localName;
  if (tag === "script" || tag === "style" || tag === "noscript" || tag === "template" || tag === "link" || tag === "iframe") return null;
  // The picture's own buttons and status lines are not part of the card.
  if (el.hasAttribute("data-bc-image-skip")) return null;
  // Where the card's key part ends (hidden on the page): a mark of no size in the clone, measured once it is laid out.
  if (el.hasAttribute("data-bc-image-key-end")) {
    if (st.keyEnd) return null;
    const m = document.createElement("div");
    m.setAttribute("style", "display:block;width:0;height:0;margin:0;padding:0;border:0");
    st.keyEnd = m;
    return m;
  }
  const cs = getComputedStyle(el);
  if (cs.display === "none") return null;
  st.count++;
  const def = st.defaults.get(el);
  for (const f of cs.fontFamily.split(",")) { const n = f.trim().replace(/^["']|["']$/g, ""); if (n) st.families.add(n.toLowerCase()); }
  if (cs.fontStyle !== "normal") st.italic = true;

  if (tag === "canvas") {
    const c = el as HTMLCanvasElement;
    let url: string | null = null;
    try { url = c.width > 0 && c.height > 0 ? c.toDataURL("image/png") : null; } catch { url = null; }
    const style = styleText(cs, def, parentCs, overrides(cs));
    if (!url) return placeholder(style, "Chart not copied", st);
    const img = document.createElement("img");
    img.setAttribute("src", url);
    img.setAttribute("alt", "");
    img.setAttribute("style", style);
    st.canvases++;
    return img;
  }

  const copy = el.cloneNode(false) as Element;
  // The page's classes and data attributes are not needed (every style is written on) and would let the page's own
  // rules reach the clone while it is measured.
  for (const a of Array.from(copy.attributes)) {
    if (a.name === "class" || a.name === "style" || a.name.startsWith("data-") || a.name === "srcset" || a.name === "loading" || a.name === "autofocus" || a.name === "contenteditable" || a.name === "tabindex") copy.removeAttribute(a.name);
  }
  const o = overrides(cs);
  // A box that scrolls inside the card: opened when it hides a little, so the whole card shows; otherwise drawn as it
  // stands on the screen (its content moved by its own scroll position), and the card continues in the app.
  const oy = cs.overflowY, ox = cs.overflowX;
  const he = el as HTMLElement;
  const scrollsY = (oy === "auto" || oy === "scroll") && he.scrollHeight > he.clientHeight + 2;
  const scrollsX = (ox === "auto" || ox === "scroll") && he.scrollWidth > he.clientWidth + 2;
  const openY = scrollsY && cardImageOpens("y", he.clientHeight, he.scrollHeight);
  const openX = scrollsX && cardImageOpens("x", he.clientWidth, he.scrollWidth);
  const holdY = scrollsY && !openY, holdX = scrollsX && !openX;
  if (holdY || holdX) { o["overflow-x"] = "hidden"; o["overflow-y"] = "hidden"; st.held = true; }
  else if (scrollsY || scrollsX) { o["overflow-x"] = "visible"; o["overflow-y"] = "visible"; }
  if (openY) { o.height = "auto"; o["max-height"] = "none"; st.openY.push(copy as HTMLElement); }
  if (openX) st.openX.push({ el: copy as HTMLElement, extra: he.scrollWidth - he.clientWidth });
  const dx = holdX ? he.scrollLeft : 0, dy = holdY ? he.scrollTop : 0;
  copy.setAttribute("style", styleText(cs, def, parentCs, o));

  // What the person typed or picked, which the attributes do not hold.
  if (tag === "input") {
    const i = el as HTMLInputElement;
    if (i.type === "checkbox" || i.type === "radio") { if (i.checked) copy.setAttribute("checked", ""); else copy.removeAttribute("checked"); }
    else copy.setAttribute("value", i.value);
  } else if (tag === "textarea") {
    copy.textContent = (el as HTMLTextAreaElement).value;
    return copy;
  } else if (tag === "option") {
    if ((el as HTMLOptionElement).selected) copy.setAttribute("selected", ""); else copy.removeAttribute("selected");
  }

  const before = pseudo(el, "::before", st, cs);
  if (before) copy.appendChild(before);
  // A closed <details> draws only its summary: what it holds is not on the screen (and would widen the card).
  const shut = tag === "details" && !(el as HTMLDetailsElement).open;
  for (const ch of Array.from(el.childNodes)) {
    if (shut && !(ch.nodeType === Node.ELEMENT_NODE && (ch as Element).localName === "summary")) continue;
    const c = cloneTree(ch, st, cs);
    if (!c) continue;
    if ((dx || dy) && c.nodeType === Node.ELEMENT_NODE && ch.nodeType === Node.ELEMENT_NODE) scrolled(c as HTMLElement, ch as Element, dx, dy);
    copy.appendChild(c);
  }
  const after = pseudo(el, "::after", st, cs);
  if (after) copy.appendChild(after);
  return copy;
}

/** One small draw of the card's image, so the browser lays out its fonts and images before the real draw. */
function wake(img: HTMLImageElement): void {
  try { const t = document.createElement("canvas"); t.width = 8; t.height = 8; t.getContext("2d")?.drawImage(img, 0, 0, 8, 8); releaseCanvas(t); } catch { /* the real draw says */ }
}

/** A child of a box drawn as it stands: moved by the box's scroll position, as the screen shows it. */
function scrolled(c: HTMLElement, orig: Element, dx: number, dy: number): void {
  const cs = getComputedStyle(orig);
  // A sticky child stays where the screen shows it (a header row at the top), above the rows that pass under it.
  if (cs.position === "sticky") { c.setAttribute("style", `${c.getAttribute("style") || ""};position:relative;z-index:1`); return; }
  const left = cs.position === "static" ? 0 : parseFloat(cs.left) || 0, top = cs.position === "static" ? 0 : parseFloat(cs.top) || 0;
  const pos = cs.position === "static" ? "relative" : cs.position === "fixed" ? "absolute" : cs.position;
  c.setAttribute("style", `${c.getAttribute("style") || ""};position:${pos};left:${left - dx}px;top:${top - dy}px;right:auto;bottom:auto`);
}

/** A box the size of what was left out, saying so. */
function placeholder(style: string, words: string, st: CloneState): HTMLElement {
  st.skipped++;
  const d = document.createElement("div");
  d.setAttribute("style", `${style};display:flex;align-items:center;justify-content:center;overflow:hidden;border:1px dashed ${C.line};color:${C.faint};font:12px ${SANS};background:transparent`);
  // Said in words where the box has room for them.
  if (!(parseFloat(/(?:^|;)width:([\d.]+)px/.exec(style)?.[1] ?? "0") < 110)) d.textContent = words;
  return d;
}

/** Same-site images and CSS backgrounds written in as data URLs; others left out (they would taint the canvas). */
async function inlineResources(root: HTMLElement, st: CloneState): Promise<void> {
  const jobs: Array<Promise<void>> = [];
  for (const img of Array.from(root.querySelectorAll("img"))) {
    const src = img.getAttribute("src") || "";
    if (!src || isData(src)) continue;
    if (!sameOrigin(src)) { img.replaceWith(placeholder(img.getAttribute("style") || "", "Image not copied", st)); continue; }
    jobs.push(fetchData(src).then((d) => { if (d) img.setAttribute("src", d); else img.replaceWith(placeholder(img.getAttribute("style") || "", "Image not copied", st)); }));
  }
  for (const im of Array.from(root.querySelectorAll("image"))) {
    const href = im.getAttribute("href") || im.getAttribute("xlink:href") || "";
    if (!href || isData(href)) continue;
    if (!sameOrigin(href)) { im.remove(); st.skipped++; continue; }
    jobs.push(fetchData(href).then((d) => { if (d) im.setAttribute("href", d); else im.remove(); }));
  }
  for (const el of Array.from(root.querySelectorAll<HTMLElement>("[style*='url(']"))) {
    const style = el.getAttribute("style") || "";
    const urls = Array.from(style.matchAll(/url\((["']?)([^"')]+)\1\)/g)).map((m) => m[2]).filter((u) => !isData(u) && !u.startsWith("#"));
    if (!urls.length) continue;
    jobs.push((async () => {
      let s = style;
      for (const u of urls) {
        const d = sameOrigin(u) ? await fetchData(u) : null;
        if (!d) st.skipped++;
        s = s.split(u).join(d ?? "");
      }
      // A background whose file was left out draws nothing rather than a broken reference.
      el.setAttribute("style", s.replace(/url\((["']?)\1\)/g, "none"));
    })());
  }
  await Promise.all(jobs);
}

// ── Fonts ─────────────────────────────────────────────────────────────────────────────────────────────────────────

interface Face { family: string; style: string; block: string; urls: Array<{ raw: string; abs: string }> }
const sheetCache = new Map<string, Promise<string | null>>();
/** Every @font-face the page has: its own style sheets' rules, and the text of a sheet it cannot read in place. */
async function pageFaces(): Promise<Face[]> {
  const faces: Face[] = [];
  const add = (text: string, base: string) => {
    for (const m of text.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
      const body = m[1];
      const fam = /font-family:\s*([^;]+);?/.exec(body)?.[1]?.trim().replace(/^["']|["']$/g, "");
      if (!fam) continue;
      const range = /unicode-range:\s*([^;]+);?/.exec(body)?.[1] ?? "";
      // The Latin set only (Google splits each face by script): the cards are written in English.
      if (range && !/U\+0+-0*FF\b/i.test(range) && !/U\+0+-/i.test(range)) continue;
      const style = /font-style:\s*([^;]+);?/.exec(body)?.[1]?.trim() ?? "normal";
      const urls = Array.from(body.matchAll(/url\((["']?)([^"')]+)\1\)/g)).filter((u) => !isData(u[2])).map((u) => ({ raw: u[2], abs: new URL(u[2], base).href }));
      faces.push({ family: fam, style, block: body, urls });
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList | null = null;
    try { rules = sheet.cssRules; } catch { rules = null; }
    const base = sheet.href || location.href;
    if (rules) {
      let text = "";
      for (const r of Array.from(rules)) if (r.type === CSSRule.FONT_FACE_RULE) text += r.cssText + "\n";
      if (text) add(text, base);
    } else if (sheet.href) {
      let p = sheetCache.get(sheet.href);
      if (!p) { p = fetch(sheet.href, { mode: "cors", credentials: "omit" }).then((r) => (r.ok ? r.text() : null)).catch(() => null); sheetCache.set(sheet.href, p); }
      const text = await p;
      if (text) add(text, sheet.href);
    }
  }
  return faces;
}

/** The @font-face rules for the families the card uses, with their files written in; and the families left out. */
async function embedFonts(families: Set<string>, italic: boolean): Promise<{ css: string; embedded: string[]; missing: string[] }> {
  const faces = (await race(pageFaces(), FONT_FETCH_MS, [] as Face[])).filter((f) => families.has(f.family.toLowerCase()) && (italic || f.style === "normal"));
  const done = await Promise.all(faces.map(async (f) => {
    let block = f.block;
    for (const u of f.urls) {
      const d = await race(fetchData(u.abs, !sameOrigin(u.abs)), FONT_FETCH_MS, null);
      if (!d) return { f, css: null };
      block = block.split(u.raw).join(d);
    }
    return { f, css: `@font-face{${block}}` };
  }));
  const embedded = new Set<string>(), missing = new Set<string>();
  for (const x of done) (x.css ? embedded : missing).add(x.f.family);
  for (const x of done) if (x.css && missing.has(x.f.family)) missing.delete(x.f.family);
  return { css: done.map((x) => x.css).filter(Boolean).join("\n"), embedded: [...embedded], missing: [...missing] };
}

/** The page's fonts, waited on for a bounded time (the header and footer are drawn in them; never fatal). */
async function pageFontsReady(): Promise<void> {
  try {
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    if (!fonts) return;
    await race(Promise.all([fonts.ready, fonts.load(`26px ${POSTER}`), fonts.load(`13px ${SANS}`)]).then(() => undefined), FONT_WAIT_MS, undefined);
  } catch { /* drawn with the fallbacks */ }
}

// ── The capture ───────────────────────────────────────────────────────────────────────────────────────────────────

interface Captured { img: HTMLImageElement; width: number; height: number; cut: boolean; fonts: { embedded: string[]; missing: string[] }; skipped: number }

async function capture(nodes: HTMLElement[]): Promise<Captured> {
  const shown = nodes.filter((n) => n.isConnected && n.getClientRects().length > 0);
  if (!shown.length) throw new Error("the card is not on the page");
  const rects = shown.map((n) => n.getBoundingClientRect());
  const W0 = Math.ceil(Math.max(...rects.map((r) => r.width)));
  const defaults = new Defaults();
  const st: CloneState = { defaults, families: new Set(), italic: false, openY: [], openX: [], canvases: 0, skipped: 0, count: 0, held: false, keyEnd: null };
  let root: HTMLElement;
  try {
    const parts = shown.map((n) => {
      const c = cloneTree(n, st, null) as HTMLElement | null;
      if (!c) return null;
      // The card at the top left of the picture, wherever it sat on the page.
      c.style.margin = "0"; c.style.transform = "none"; c.style.left = "auto"; c.style.top = "auto"; c.style.right = "auto"; c.style.bottom = "auto";
      if (/^(absolute|fixed|sticky)$/.test(getComputedStyle(n).position)) c.style.position = "relative";
      return c;
    }).filter((c): c is HTMLElement => !!c);
    if (!parts.length) throw new Error("nothing to draw");
    if (parts.length === 1) root = parts[0];
    else {
      root = document.createElement("div");
      const gap = rects.length > 1 ? Math.max(0, Math.round(rects[1].top - rects[0].bottom)) : 0;
      root.setAttribute("style", `display:flex;flex-direction:column;gap:${Math.min(gap, 24)}px;width:${W0}px`);
      for (const p of parts) root.appendChild(p);
    }
  } finally { defaults.close(); }

  // Opened boxes: every box between them and the card grows with them.
  const grow = (el: HTMLElement | null, f: (x: HTMLElement) => void) => { for (let p = el; p; p = p.parentElement) { f(p); if (p === root) break; } };
  for (const el of st.openY) grow(el.parentElement, (p) => { p.style.height = "auto"; p.style.maxHeight = "none"; });
  let extraW = 0;
  const wide = new Map<HTMLElement, number>();
  for (const { el, extra } of st.openX) grow(el, (p) => wide.set(p, Math.max(wide.get(p) ?? 0, extra)));
  for (const [p, extra] of wide) {
    const w = parseFloat(p.style.width);
    if (Number.isFinite(w)) p.style.width = `${Math.min(w + extra, CARD_IMAGE_MAX_W)}px`;
    if (p === root) extraW = extra;
  }
  if (st.openY.length) root.style.height = "auto";
  const W = Math.min(CARD_IMAGE_MAX_W, W0 + extraW);
  root.style.width = `${W}px`;
  root.style.boxSizing = "border-box";

  await inlineResources(root, st);
  const fonts = await embedFonts(st.families, st.italic);

  // Measured off screen, as it will be drawn.
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.setAttribute("data-bc-image-skip", "");
  host.style.cssText = `position:absolute;left:-200000px;top:0;width:${W}px;pointer-events:none;opacity:0`;
  host.appendChild(root);
  document.body.appendChild(host);
  let H: number, keyAt: number | null = null;
  try {
    const top = root.getBoundingClientRect().top;
    H = Math.ceil(root.getBoundingClientRect().height);
    if (st.keyEnd) keyAt = Math.round(st.keyEnd.getBoundingClientRect().top - top);
  } finally { host.remove(); }
  if (!(H > 0)) throw new Error("the card has no height");
  // A long card shows its top: up to its key part's end where it marks one, else up to the height for its width.
  const maxH = cardImageMaxH(W);
  let cutAt: number | null = null;
  // A marked key part is kept whole up to the tallest picture (CARD_IMAGE_MAX_H), even past the height for its width;
  // one longer still (a phone's chart notes) is shown as far as that.
  if (H > maxH) cutAt = keyAt != null && keyAt >= 240 ? Math.min(keyAt, CARD_IMAGE_MAX_H) : maxH;
  const cut = cutAt != null || st.held;
  if (cutAt != null) { H = cutAt; root.style.height = `${H}px`; root.style.overflow = "hidden"; }

  const style = fonts.css ? `<style>${fonts.css.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</style>` : "";
  const body = new XMLSerializer().serializeToString(root);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><foreignObject x="0" y="0" width="${W}" height="${H}"><div xmlns="${XHTML}" style="width:${W}px;height:${H}px;overflow:hidden">${style}${body}</div></foreignObject></svg>`;
  const img = new Image();
  img.decoding = "sync";
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error("the browser did not draw the card")); });
  try { await img.decode(); } catch { /* loaded: drawn as it is */ }
  // A browser draws an SVG image's fonts and images a moment after it says it has loaded (WebKit always; Chromium for
  // a card of text alone, whose letters are its embedded fonts): one small draw to wake it, then wait.
  wake(img);
  await sleep(/AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Edg\//.test(navigator.userAgent) ? 250 : 60);
  return { img, width: W, height: H, cut, fonts: { embedded: fonts.embedded, missing: fonts.missing }, skipped: st.skipped };
}

// ── The picture ───────────────────────────────────────────────────────────────────────────────────────────────────
//
// The frame (owner, Monday, December 14, 2026, 12:08 AM ET: "make this look like the million dollar app it is"): a deep
// near-black ground with 24 layout px (48 device px) around everything; above the card its name in a clean sans, its
// ticker as a pill, the time in Eastern with the full date and year in muted text, and a "Sample data" ribbon on the
// demo edition; the card on a solid panel with rounded corners and a soft shadow (no glass); under it the wordmark at
// the left and the source with the notice at the right.

/**
 * The frame's sizes for a card `bw` layout px wide. A chat shows the picture about 550 px wide, so the header and the
 * footer grow with a wide card (u, from 1 at a phone card's width) and stay as readable there as on a phone card.
 */
interface Metrics { u: number; out: number; left: number; title: number; head: number; foot: number; cutRow: number; radius: number }
function metrics(bw: number): Metrics {
  const u = Math.max(1, Math.min(2.2, (bw + 48) / 560));
  const out = Math.round(24 * u), title = Math.round(19 * u * 10) / 10;
  // A card narrower than the narrowest picture sits in the middle, with the header and the footer lined up on it.
  const left = Math.max(out, (MIN_W - bw) / 2);
  return { u, out, left, title, head: out + Math.round(50 * u) + Math.round(14 * u), foot: Math.round(18 * u) + Math.round(22 * u) + out, cutRow: Math.round(34 * u), radius: Math.round(14 * Math.min(u, 1.4)) };
}

/** The card panel's corner: the frame's radius, at most a third of a short card's height (a one-line card). */
const cornerFor = (m: Metrics, bh: number): number => Math.max(4, Math.min(m.radius, bh / 3));

interface Frame { title: string; ticker: string | null; asOf: string; cut: boolean; sample: boolean; footer: string }

function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

/** The frame around a card drawn `bw` by `bh` layout px; `draw` paints the card inside its rounded panel at (0, 0). */
function frame(fr: Frame, bw: number, bh: number, scale: number, draw: (ctx: CanvasRenderingContext2D) => void): { canvas: HTMLCanvasElement; texts: string[]; W: number; H: number } {
  const m = metrics(bw), u = m.u, OUT = m.left, TOP = m.out;
  const W = Math.max(MIN_W, Math.ceil(bw + m.out * 2));
  const H = Math.ceil(m.head + bh + (fr.cut ? m.cutRow : 0) + m.foot);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(W * scale); canvas.height = Math.round(H * scale);
  const ctx = canvas.getContext("2d");
  // A browser short of memory hands back no context for a canvas this size: the caller tries smaller.
  if (!ctx) throw new Error("no canvas context");
  ctx.scale(scale, scale);
  ctx.textBaseline = "alphabetic";
  const texts: string[] = [];
  const text = (s: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = "left", maxW?: number): number => {
    ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(s, x, y, maxW); texts.push(s);
    return Math.min(ctx.measureText(s).width, maxW ?? Infinity);
  };
  const measure = (s: string, font: string) => { ctx.font = font; return ctx.measureText(s).width; };
  const px = (n: number) => Math.round(n * u * 10) / 10;

  // The ground: near-black, a faint glow of the house blue at the top left and of amber at the bottom right.
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.12, 0, 0, W * 0.12, 0, Math.max(W, 420) * 0.9);
  glow.addColorStop(0, "rgba(96,165,250,0.13)"); glow.addColorStop(1, "rgba(96,165,250,0)");
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
  const warm = ctx.createRadialGradient(W, H, 0, W, H, Math.max(W, 420) * 0.7);
  warm.addColorStop(0, "rgba(252,211,77,0.05)"); warm.addColorStop(1, "rgba(252,211,77,0)");
  ctx.fillStyle = warm; ctx.fillRect(0, 0, W, H);

  // Header: an accent bar, the name, the ticker pill, the ribbon; the time under them.
  const fPill = `600 ${px(12.5)}px ${MONO}`, fSmall = `500 ${px(13)}px ${SANS}`, fRibbon = `700 ${px(11)}px ${SANS}`;
  const pillH = px(23), bar = px(4), tx = OUT + bar + px(10);
  const ribbonW = fr.sample ? measure(CARD_IMAGE_SAMPLE.toUpperCase(), fRibbon) + px(20) : 0;
  const pillW = fr.ticker ? measure(fr.ticker, fPill) + px(18) : 0;
  const titleMax = W - tx - OUT - (ribbonW ? ribbonW + px(12) : 0) - (pillW ? pillW + px(10) : 0);
  const accent = ctx.createLinearGradient(0, TOP, 0, TOP + px(46));
  accent.addColorStop(0, C.call); accent.addColorStop(1, "rgba(96,165,250,0.25)");
  ctx.fillStyle = accent; rounded(ctx, OUT, TOP + px(1), bar, px(44), bar / 2); ctx.fill();
  // A long name steps down in size (to 72%) before it is narrowed to fit.
  let tSize = m.title;
  while (tSize > m.title * 0.72 && measure(fr.title, `700 ${tSize}px ${SANS}`) > titleMax) tSize = Math.round((tSize - 0.5) * 10) / 10;
  const tw = text(fr.title, tx, TOP + m.title, `700 ${tSize}px ${SANS}`, C.text, "left", Math.max(80, titleMax));
  if (fr.ticker) {
    const x0 = tx + tw + px(10), y0 = TOP + m.title - pillH + px(5);
    ctx.fillStyle = "rgba(96,165,250,0.14)"; rounded(ctx, x0, y0, pillW, pillH, pillH / 2); ctx.fill();
    ctx.strokeStyle = "rgba(96,165,250,0.55)"; ctx.lineWidth = Math.max(1, u * 0.8); ctx.stroke();
    text(fr.ticker, x0 + pillW / 2, y0 + pillH / 2 + px(4.5), fPill, C.call, "center");
  }
  if (fr.sample) {
    const rx = W - OUT - ribbonW, ry = TOP + m.title - pillH + px(5);
    ctx.fillStyle = "rgba(252,211,77,0.14)"; rounded(ctx, rx, ry, ribbonW, pillH, px(6)); ctx.fill();
    ctx.strokeStyle = "rgba(252,211,77,0.6)"; ctx.lineWidth = Math.max(1, u * 0.8); ctx.stroke();
    text(CARD_IMAGE_SAMPLE.toUpperCase(), rx + ribbonW / 2, ry + pillH / 2 + px(4), fRibbon, C.put, "center");
  }
  text(fr.asOf, tx, TOP + m.title + px(24), fSmall, C.muted, "left", W - tx - OUT);

  // The card: a solid panel with rounded corners and a soft shadow, the capture clipped to it, a hairline edge.
  const x = OUT, y = m.head, R = cornerFor(m, bh);
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.65)"; ctx.shadowBlur = 30 * u; ctx.shadowOffsetY = 12 * u;
  ctx.fillStyle = C.panel; rounded(ctx, x, y, bw, bh, R); ctx.fill();
  ctx.restore();
  ctx.save();
  rounded(ctx, x, y, bw, bh, R); ctx.clip();
  ctx.translate(x, y);
  draw(ctx);
  // A card that continues in the app fades out at its foot, so the cut reads as a cut and not as a broken picture.
  if (fr.cut) {
    const fh = Math.min(px(64), bh / 4);
    const fade = ctx.createLinearGradient(0, bh - fh, 0, bh);
    fade.addColorStop(0, "rgba(13,20,34,0)"); fade.addColorStop(1, "rgba(13,20,34,0.96)");
    ctx.fillStyle = fade; ctx.fillRect(0, bh - fh, bw, fh);
  }
  ctx.restore();
  ctx.strokeStyle = "rgba(255,255,255,0.10)"; ctx.lineWidth = 1; rounded(ctx, x + 0.5, y + 0.5, bw - 1, bh - 1, R); ctx.stroke();

  let fy = m.head + bh;
  if (fr.cut) {
    // "Continues in the app" in an amber pill under the card's centre.
    const fCut = `600 ${px(12.5)}px ${SANS}`, cw = measure(CARD_IMAGE_CUT, fCut) + px(24), ch = px(24);
    const cx = x + bw / 2 - cw / 2, cy = fy + px(6);
    ctx.fillStyle = "rgba(252,211,77,0.10)"; rounded(ctx, cx, cy, cw, ch, ch / 2); ctx.fill();
    ctx.strokeStyle = "rgba(252,211,77,0.45)"; ctx.lineWidth = Math.max(1, u * 0.8); ctx.stroke();
    text(CARD_IMAGE_CUT, x + bw / 2, cy + ch / 2 + px(4.5), fCut, C.put, "center");
    fy += m.cutRow;
  }
  // Footer: a hairline, the wordmark at the left, the source and the notice at the right.
  const base = fy + px(18) + px(17);
  ctx.fillStyle = "rgba(255,255,255,0.07)"; ctx.fillRect(OUT, fy + px(10), W - OUT * 2, 1);
  const mw = text(CARD_IMAGE_MARK.toUpperCase(), OUT, base, `400 ${px(19)}px ${POSTER}`, C.put);
  ctx.font = `400 ${px(19)}px ${POSTER}`;
  text(fr.footer, W - OUT, base - px(1), `500 ${px(12.5)}px ${SANS}`, C.muted, "right", W - OUT * 2 - mw - px(16));
  return { canvas, texts, W, H };
}

/**
 * How much of the card's area is drawn (not the panel or the ground): a share of fine samples, and how many samples
 * were. A browser that drew nothing leaves the panel bare; a sparse card (a few lines of small text at night) still has
 * its letters, so it is judged by a fine grid (up to 240 by 240) and only a bare panel counts as nothing.
 */
function drawnShare(canvas: HTMLCanvasElement, scale: number, bw: number, bh: number): { share: number; lit: number } {
  const ctx = canvas.getContext("2d");
  if (!ctx) return { share: 0, lit: 0 };
  const m = metrics(bw);
  // Inside the rounded corners, and never more than a fifth of the card (a one-line card 25 px tall is read whole).
  const ix = Math.min(cornerFor(m, bh), bw / 5), iy = Math.min(cornerFor(m, bh), bh / 5);
  const x0 = Math.round((m.left + ix) * scale), y0 = Math.round((m.head + iy) * scale), w = Math.max(1, Math.round((bw - ix * 2) * scale)), h = Math.max(1, Math.round((bh - iy * 2) * scale));
  const bgs = [hex(C.bg), hex(C.panel)];
  let n = 0, lit = 0;
  const stepY = Math.max(1, Math.floor(h / 240)), stepX = Math.max(1, Math.floor(w / 240));
  for (let yy = y0; yy < y0 + h; yy += stepY) {
    const line = ctx.getImageData(x0, yy, w, 1).data;
    for (let xx = 0; xx < w; xx += stepX) {
      const i = xx * 4; n++;
      if (bgs.every((bg) => Math.abs(line[i] - bg[0]) + Math.abs(line[i + 1] - bg[1]) + Math.abs(line[i + 2] - bg[2]) > 18)) lit++;
    }
  }
  return { share: n ? lit / n : 0, lit };
}

/** Encoded under the byte limit: drawn again smaller until it fits. */
async function encode(make: (scale: number) => { canvas: HTMLCanvasElement; W: number; H: number; texts: string[] }, scale: number, check?: (c: HTMLCanvasElement, s: number) => void):
  Promise<{ blob: Blob; scale: number; W: number; H: number; texts: string[] }> {
  let s: number | null = scale;
  let last: unknown = null;
  while (s != null) {
    let f: ReturnType<typeof make> | null = null;
    try {
      f = make(s);
      if (check) check(f.canvas, s);
      const blob = await toBlob(f.canvas);
      if (blob.size <= CARD_IMAGE_MAX_BYTES || cardImageSmaller(s) == null) return { blob, scale: s, W: f.W, H: f.H, texts: f.texts };
      last = new Error(`the picture is ${blob.size} bytes`);
    } catch (e) {
      // A blank or tainted capture is not tried again smaller: it is the text fallback's turn.
      if ((e as Error)?.name === "SecurityError" || /drew nothing/.test(String((e as Error)?.message))) throw e;
      last = e;
    } finally { if (f) releaseCanvas(f.canvas); }
    s = cardImageSmaller(s);
  }
  throw last ?? new Error("no image");
}

/** The card's text in a picture: what comes out when the capture does not work. */
async function textPicture(t: CardTarget, fr0: Omit<Frame, "cut">, nodeText: string): Promise<{ blob: Blob; scale: number; W: number; H: number; texts: string[]; cut: boolean; bw: number; bh: number }> {
  let body = "";
  try { body = t.aiText?.() ?? ""; } catch { body = ""; }
  if (!body.trim()) body = nodeText;
  // The card's own section: the Copy for AI preamble (who copied it and from which tab) is not the card.
  const sec = body.search(/^## /m);
  if (sec > 0) body = body.slice(sec);
  const COLS = 72, LH = 21, BW = 700;
  const { lines, cut } = cardImageTextLines(body, COLS, Math.floor((CARD_IMAGE_MAX_H - 60) / LH));
  const bh = 44 + lines.length * LH + 16;
  const draw = (ctx: CanvasRenderingContext2D, log: string[]) => {
    ctx.textAlign = "left";
    ctx.font = `600 13px ${SANS}`; ctx.fillStyle = C.put; ctx.fillText(CARD_IMAGE_AS_TEXT, 18, 28); log.push(CARD_IMAGE_AS_TEXT);
    ctx.font = `400 13px ${MONO}`; ctx.fillStyle = C.text;
    lines.forEach((l, i) => { if (l) { ctx.fillText(l, 18, 44 + (i + 1) * LH - 5, BW - 36); log.push(l); } });
  };
  const fr: Frame = { ...fr0, cut };
  const m = metrics(BW);
  const scale = cardImageScale(BW + m.out * 2, m.head + bh + m.foot);
  const r = await encode((s) => { const log: string[] = []; const f = frame(fr, BW, bh, s, (ctx) => draw(ctx, log)); return { ...f, texts: [...f.texts, ...log] }; }, scale);
  return { ...r, cut, bw: BW, bh };
}

/** The picture of one card (or its text, when the capture does not work). */
export async function makeCardImage(t: CardTarget, now: number = Date.now()): Promise<CardImage> {
  const t0 = performance.now();
  const fr0 = { title: String(t.title || "Card").replace(/\s+/g, " ").trim(), ticker: t.ticker ? String(t.ticker).trim().toUpperCase() : null, asOf: cardImageAsOf(now),
    sample: !!t.sample, footer: cardImageFooter({ key: t.key, tab: t.tab, sample: t.sample }) };
  const nodeText = t.nodes.map((n) => n.innerText || n.textContent || "").join("\n").trim();
  await pageFontsReady();
  try {
    const cap = await capture(t.nodes);
    // A card wider than CARD_IMAGE_DRAW_W is drawn at that width, with more device px per layout px to keep its text.
    const k = Math.min(1, CARD_IMAGE_DRAW_W / cap.width);
    const bw = Math.round(cap.width * k), bh = Math.round(cap.height * k);
    const fr: Frame = { ...fr0, cut: cap.cut };
    const m = metrics(bw);
    const W = Math.max(MIN_W, bw + m.out * 2), H = m.head + bh + (cap.cut ? m.cutRow : 0) + m.foot;
    const scale = cardImageScale(W, H, 2 / k);
    const draw = () => encode((s) => frame(fr, bw, bh, s, (ctx) => ctx.drawImage(cap.img, 0, 0, bw, bh)), scale, (c, s) => {
      // getImageData throws on a tainted canvas (SecurityError): the text fallback then.
      const d = drawnShare(c, s, bw, bh);
      if (d.lit < 40 && d.share < 0.004) throw new Error("the browser drew nothing");
    });
    // A bare first draw (the image's fonts not laid out yet) is drawn once more after a pause, before the text fallback.
    const r = await draw().catch(async (e) => {
      if (!/drew nothing/.test(String((e as Error)?.message))) throw e;
      wake(cap.img);
      await sleep(400);
      return draw();
    });
    return { blob: r.blob, file: cardImageFile(t.title, now), width: Math.round(r.W * r.scale), height: Math.round(r.H * r.scale), scale: r.scale, cardWidth: cap.width, cardHeight: cap.height,
      fallback: false, reason: null, cut: cap.cut, texts: r.texts, fonts: cap.fonts, skipped: cap.skipped, ms: Math.round(performance.now() - t0) };
  } catch (e) {
    const reason = String((e as Error)?.message ?? e).slice(0, 160);
    const r = await textPicture(t, fr0, nodeText);
    return { blob: r.blob, file: cardImageFile(t.title, now), width: Math.round(r.W * r.scale), height: Math.round(r.H * r.scale), scale: r.scale, cardWidth: r.bw, cardHeight: r.bh,
      fallback: true, reason, cut: r.cut, texts: r.texts, fonts: { embedded: [], missing: [] }, skipped: 0, ms: Math.round(performance.now() - t0) };
  }
}

/**
 * Makes the picture for the hand-over (client/src/lib/imageHandOff.ts, started by the button in the click itself, so
 * Safari's clipboard write keeps the click) and leaves its facts on window.__bcCardImage for the layout scan.
 */
export async function madeForHandOver(t: CardTarget): Promise<{ blob: Blob; file: string }> {
  const hook: CardImageHook = window.__bcCardImage ?? { last: null, count: 0 };
  window.__bcCardImage = hook;
  const img = await makeCardImage(t);
  const { blob, ...rest } = img;
  hook.count++;
  hook.last = { ...rest, title: t.title, ticker: t.ticker ?? null, bytes: blob.size, type: blob.type, nodeText: t.nodes.map((n) => n.innerText || "").join("\n").slice(0, 60000), nodes: t.nodes.map((n) => `${n.tagName.toLowerCase()}${n.getAttribute("data-testid") ? `[${n.getAttribute("data-testid")}]` : ""} ${Math.round(n.getBoundingClientRect().width)}x${Math.round(n.getBoundingClientRect().height)}`), outcome: null };
  return { blob, file: img.file };
}
