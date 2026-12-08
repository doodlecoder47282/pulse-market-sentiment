// Liquid glass, every text-on-translucent-background pair in the app (tests/quant/liquid-glass-pairs.test.ts).
//
// The scan: every string literal under client/src that holds a translucent background class (bg-amber-500/20,
// bg-card/40, bg-muted/10, bg-black/30, bg-[#00ff88]/15, or the stops of a bg-gradient-*) is one box. Its text
// colours are the text-* classes in the same string, plus the theme's body and grey label text (what a child
// without a colour of its own inherits or sets). Its element is read from the JSX tag the string is written on
// (Card, Badge, Button, a plain element); a string kept in a constant is tried as each of the three.
//
// The layering is read from client/src/index.css, not restated here: the selectors of the tinted-box underlay,
// the underlay under a shared card that carries its own background, and the plate under a loose block with its
// own background are parsed and matched against the element's real class attribute (the component's own
// classes plus the string). Then, for each box, each text colour and each place it can sit (in a card, in a
// card inside a card, loose on the page, in a dialog), the colour under the text is built layer by layer the
// way the browser paints it, over every backdrop the pools can make (all subsets and orders, both moods and
// the neutral one, each dark background style and the light theme, the navy glow) at every slider step from
// 0 to 1 by 0.01, and compared with the same box in the same place at Solid (the look before the glass).
import { readFileSync, readdirSync } from "node:fs";
import {
  BACKDROP_POOLS, GLASS_FLOORS, TINT_UNDERLAY_FLOOR, WELL_UNDERLAY_FLOOR, NAVY_ACCENT_LIFT_PCT, GRAPHITE_ACCENT_LIFT_PCT, LIGHT_ACCENT_DROP_PCT,
  hslTokenToRgb, over, type GlassMood, type Rgb,
} from "../../shared/glass";

const root = (p: string) => new URL(`../../${p}`, import.meta.url);
const read = (p: string) => readFileSync(root(p), "utf8");
export const css = read("client/src/index.css");
export const glassCss = css.slice(css.indexOf("Batcave liquid glass"));

// ── Colours ─────────────────────────────────────────────────────────────────────────────────────────────
const PALETTE: Record<string, Record<string, string>> = JSON.parse(read("tests/quant/tailwind-v3-palette.json"));
const hex = (h: string): Rgb => { const s = h.replace("#", ""); const f = s.length === 3 ? s.split("").map((c) => c + c).join("") : s; return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16)) as unknown as Rgb; };

const block = (from: string, within = css) => { const a = within.indexOf(from); if (a < 0) throw new Error(from); return within.slice(a, within.indexOf("\n}", a)); };
const tokenMap = (b: string) => new Map([...b.matchAll(/^\s+(--[a-z0-9-]+): ([^;]+);/gm)].map((m) => [m[1], m[2]] as [string, string]));
const lightTok = tokenMap(block("\n:root {"));
const darkTok = tokenMap(block("\n.dark {"));
const NAVY_SEL = '\n.dark[data-bg="navy"], .dark[data-bg="navy-glow"] {';
const GRAPHITE_SEL = '\n.dark[data-bg="graphite"] {';

export type ThemeName = "black" | "navy" | "navy-glow" | "graphite" | "light";
export const THEMES: ThemeName[] = ["black", "navy", "navy-glow", "graphite", "light"];
export interface Theme { name: ThemeName; kind: "dark" | "light"; tok: (k: string) => Rgb; page: Rgb; card: Rgb; body: Rgb; muted: Rgb; glow: boolean; primaryAt: (v: number) => Rgb }
function theme(name: ThemeName): Theme {
  const own = name === "navy" || name === "navy-glow" ? tokenMap(block(NAVY_SEL)) : name === "graphite" ? tokenMap(block(GRAPHITE_SEL)) : new Map<string, string>();
  const base = name === "light" ? lightTok : darkTok;
  const tok = (k: string) => { const t = own.get(`--${k}`) ?? base.get(`--${k}`); if (!t || t.startsWith("hsl")) throw new Error(`${name}: no --${k}`); return hslTokenToRgb(t); };
  // The accent moves with the slider (index.css): lifted in navy and graphite, darkened in the light theme.
  const primaryAt = (v: number): Rgb =>
    name === "navy" || name === "navy-glow" ? hslTokenToRgb(`217 100% ${68 + NAVY_ACCENT_LIFT_PCT * (1 - v)}%`)
      : name === "graphite" ? hslTokenToRgb(`216 100% ${72 + GRAPHITE_ACCENT_LIFT_PCT * (1 - v)}%`)
        : name === "light" ? hslTokenToRgb(`38 92% ${50 - LIGHT_ACCENT_DROP_PCT * (1 - v)}%`) : tok("primary");
  return { name, kind: name === "light" ? "light" : "dark", tok, page: tok("background"), card: tok("card"), body: tok("foreground"), muted: tok("muted-foreground"), glow: name === "navy-glow", primaryAt };
}
export const THEME: Record<ThemeName, Theme> = Object.fromEntries(THEMES.map((n) => [n, theme(n)])) as Record<ThemeName, Theme>;

// The navy-glow style's two soft blue lights. Under glass they are painted on the backdrop layer, under the pools and
// every underlay (index.css); at Solid on <body>, as before.
const NAVY_GLOW: [Rgb, number][] = [[hslTokenToRgb("217 70% 22%"), 0.55], [hslTokenToRgb("205 70% 20%"), 0.3]];
const withGlow = (c: Rgb) => NAVY_GLOW.reduce<Rgb>((u, [g, a]) => over(g, a, u), c);

/** A colour class (without its "bg-", "text-", "from-" ... prefix) as a colour that may depend on the slider. */
export type Col = { rgb?: Rgb; primary?: true; current?: true; page?: true; alpha: number; glassAlpha?: "surface" };
const NAMED: Record<string, string> = {
  card: "card", muted: "muted", background: "background", foreground: "foreground", popover: "popover", secondary: "secondary",
  accent: "accent", destructive: "destructive", border: "border", primary: "primary", "muted-foreground": "muted-foreground",
  "card-foreground": "card-foreground", "primary-foreground": "primary-foreground", "secondary-foreground": "secondary-foreground",
  "accent-foreground": "accent-foreground", "popover-foreground": "popover-foreground", "destructive-foreground": "destructive-foreground",
};
function parseAlpha(a: string | undefined): number { if (a == null) return 1; const m = a.match(/^\[([\d.]+)\]$/); return m ? Number(m[1]) : Number(a) / 100; }
export function colourOf(body: string, t: Theme): Col | null {
  const m = body.match(/^(.+?)(?:\/(\d+|\[[\d.]+\]))?$/);
  if (!m) return null;
  const [, name, a] = m; const alpha = parseAlpha(a);
  if (!Number.isFinite(alpha)) return null;
  if (name === "white") return { rgb: [255, 255, 255], alpha };
  if (name === "black") return { rgb: [0, 0, 0], alpha };
  if (name === "current") return { current: true, alpha };
  if (name === "primary") return { primary: true, alpha };
  if (NAMED[name]) return { rgb: t.tok(NAMED[name]), alpha };
  const hx = name.match(/^\[#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})\]$/);
  if (hx) return { rgb: hex(hx[1]), alpha };
  const fam = name.match(/^([a-z]+)-(\d{2,3})$/);
  if (fam && PALETTE[fam[1]]?.[fam[2]]) return { rgb: hex(PALETTE[fam[1]][fam[2]]), alpha };
  return null;
}

// ── The scan ────────────────────────────────────────────────────────────────────────────────────────────
export interface Literal { file: string; line: number; text: string; tag: string | null }
export function listFiles(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(root(dir), { withFileTypes: true })) {
    if (e.isDirectory()) listFiles(`${dir}/${e.name}`, out);
    else if (/\.(tsx|ts)$/.test(e.name)) out.push(`${dir}/${e.name}`);
  }
  return out;
}
/** Comments out, so a quote or a backtick in prose does not start a string. Lengths are kept (line numbers stay right). */
export function stripComments(src: string): string {
  const blank = (s: string) => s.replace(/[^\n]/g, " ");
  return src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, blank)
    .replace(/(^|[^:"'`\\])\/\*[\s\S]*?\*\//g, (m, p) => p + blank(m.slice(p.length)))
    .replace(/(^|[\s;{}(),])\/\/[^\n]*/g, (m, p) => p + blank(m.slice(p.length)));
}
/** Every string literal: "..." and '...' on one line, and the static text of a template literal (its ${...} parts scanned in turn). */
export function literals(src: string): { at: number; text: string }[] {
  const out: { at: number; text: string }[] = [];
  const scan = (s: string, offset: number) => {
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === '"' || c === "'") {
        const j = s.indexOf(c, i + 1); const nl = s.indexOf("\n", i + 1);
        if (j < 0 || (nl >= 0 && nl < j)) { i++; continue; }
        out.push({ at: offset + i, text: s.slice(i + 1, j) }); i = j + 1; continue;
      }
      if (c === "`") {
        let j = i + 1, stat = "";
        while (j < s.length && s[j] !== "`") {
          if (s[j] === "\\") { stat += s.slice(j, j + 2); j += 2; continue; }
          if (s[j] === "$" && s[j + 1] === "{") {
            let depth = 1, k = j + 2;
            while (k < s.length && depth > 0) { if (s[k] === "{") depth++; else if (s[k] === "}") depth--; k++; }
            scan(s.slice(j + 2, k - 1), offset + j + 2);
            stat += " "; j = k; continue;
          }
          stat += s[j]; j++;
        }
        out.push({ at: offset + i, text: stat }); i = j + 1; continue;
      }
      i++;
    }
  };
  scan(src, 0);
  return out;
}
/** The JSX tag a className string is written on, or null for a string kept elsewhere (a constant, a map of tones). */
function tagOf(src: string, at: number): string | null {
  const before = src.slice(Math.max(0, at - 1200), at);
  const cn = before.lastIndexOf("className=");
  if (cn < 0) return null;
  // The string must be inside that className expression: nothing that ends the attribute between them.
  const between = before.slice(cn);
  if (/\n\s*\n/.test(between) || /[;]\s*\n/.test(between)) return null;
  const head = before.slice(0, cn);
  const m = [...head.matchAll(/<([A-Za-z][\w.]*)\b/g)].pop();
  if (!m) return null;
  const attrs = head.slice(m.index! + m[0].length).replace(/"[^"\n]*"|'[^'\n]*'|`[^`]*`/g, '""').replace(/=>/g, "");
  if (/[^-=]>/.test(attrs) || /\/>/.test(attrs)) return null;
  return m[1];
}
export function scanLiterals(): Literal[] {
  const out: Literal[] = [];
  for (const file of listFiles("client/src")) {
    const raw = read(file);
    if (!/(?:bg|from|via|to)-[^\s"'`]+\/(?:\d|\[)/.test(raw)) continue;
    const src = stripComments(raw);
    for (const { at, text } of literals(src)) {
      if (!/(?:^|\s|:)(?:bg|from|via|to)-[^\s]+\/(?:\d|\[)/.test(text)) continue;
      out.push({ file, line: src.slice(0, at).split("\n").length, text, tag: tagOf(src, at) });
    }
  }
  return out;
}

// ── The element and the selectors that decide its layers ───────────────────────────────────────────────
export interface El { tag: string; role?: string; cls: string; disabled?: boolean; active?: boolean }
const tokensOf = (cls: string) => cls.split(/\s+/).filter(Boolean);

function splitTop(s: string, sep: string): string[] {
  const out: string[] = []; let depth = 0, q: string | null = null, cur = "";
  for (const c of s) {
    if (q) { cur += c; if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; cur += c; continue; }
    if (c === "(" || c === "[") depth++;
    if (c === ")" || c === "]") depth--;
    if (depth === 0 && c === sep) { out.push(cur.trim()); cur = ""; continue; }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
/** Matches one compound selector (no combinators) against an element. Structural parts (:has, a descendant
 *  selector inside :not) are taken as "no": the box holds no card and sits in no card where they are used. */
export function matches(sel: string, el: El): boolean {
  if (splitTop(sel, " ").length > 1) return false;
  const toks = tokensOf(el.cls);
  let i = 0;
  while (i < sel.length) {
    const c = sel[i];
    if (c === ".") {
      const m = sel.slice(i + 1).match(/^(?:\\.|[\w-])+/)!; const name = m[0].replace(/\\(.)/g, "$1");
      if (!toks.includes(name)) return false; i += 1 + m[0].length; continue;
    }
    if (c === "[") {
      let j = i, depth = 0, q: string | null = null;
      for (; j < sel.length; j++) { const d = sel[j]; if (q) { if (d === q) q = null; continue; } if (d === '"') q = d; else if (d === "[") depth++; else if (d === "]") { depth--; if (depth === 0) break; } }
      const body = sel.slice(i + 1, j);
      const m = body.match(/^([\w-]+)(?:([*^$]?=)"([^"]*)")?$/);
      if (!m) throw new Error(`attribute selector not understood: [${body}]`);
      const val = m[1] === "class" ? el.cls : m[1] === "role" ? el.role : undefined;
      if (!m[2]) { if (val == null) return false; }
      else if (val == null) return false;
      else if (m[2] === "*=" && !val.includes(m[3])) return false;
      else if (m[2] === "^=" && !val.startsWith(m[3])) return false;
      else if (m[2] === "$=" && !val.endsWith(m[3])) return false;
      else if (m[2] === "=" && val !== m[3]) return false;
      i = j + 1; continue;
    }
    if (c === ":") {
      const m = sel.slice(i + 1).match(/^[\w-]+/)!; const name = m[0]; i += 1 + name.length;
      let arg: string | null = null;
      if (sel[i] === "(") { let depth = 0, j = i; for (; j < sel.length; j++) { if (sel[j] === "(") depth++; else if (sel[j] === ")") { depth--; if (depth === 0) break; } } arg = sel.slice(i + 1, j); i = j + 1; }
      const list = arg != null ? splitTop(arg, ",") : [];
      let ok: boolean;
      if (name === "is" || name === "where") ok = list.some((s) => matches(s, el));
      else if (name === "not") ok = !list.some((s) => matches(s, el));
      else if (name === "has") ok = false;
      else if (name === "disabled") ok = !!el.disabled;
      else if (name === "active") ok = !!el.active;
      else if (name === "empty" || name === "hover") ok = false;
      else throw new Error(`pseudo-class not understood: :${name}`);
      if (!ok) return false; continue;
    }
    const m = sel.slice(i).match(/^[a-z][\w-]*/);
    if (m) { if (el.tag !== m[0]) return false; i += m[0].length; continue; }
    if (c === "*") { i++; continue; }
    throw new Error(`selector not understood at "${sel.slice(i, i + 30)}"`);
  }
  return true;
}
/** The element part of a rule in the glass block: the line that starts with `startsWith` and ends with `end`, from
 *  just after `after` to just before `end`. */
function ruleCompound(startsWith: string, after: string, end = ")::before {"): string {
  const line = glassCss.split("\n").find((l) => l.startsWith(startsWith) && l.endsWith(end) && !l.includes(":active)"));
  if (!line) throw new Error(`rule not found in the glass block: ${startsWith.slice(0, 90)}`);
  const a = line.indexOf(after);
  return line.slice(a + after.length, line.length - end.length);
}
const NS = ':where(html:not([data-glass="solid"]) .batcave-shell ';
const NSD = ':where(html:not([data-glass="solid"]) :is(.batcave-shell, [role="dialog"]) ';
const BOX = '[class*="bg-"][class*="/"]';
export const SEL = {
  /** A tinted box: an opaque underlay of what was under it at Solid. */
  tint: ruleCompound(`${NSD}${BOX}:is([class*=" bg-amber-"]`, NSD),
  /** A box in a dark surface colour that holds no card: the plate under it. */
  surface: ruleCompound(`${NSD}${BOX}:is([class*=" bg-card/"]`, NSD),
  /** The shared card carrying a background class of its own: the plate under it. */
  card: ruleCompound(`${NSD}.bc-glass-card:is(`, NSD),
  /** A loose block with a background of its own: the plate under it. */
  loose: ruleCompound(`${NS}:is(main, main > *, main :has(`, ") > "),
  /** A Badge or Button (hover-elevate) with one of the fills above is taken out of being a stacking context. */
  unstack: ruleCompound('html:not([data-glass="solid"]) :is(.batcave-shell, [role="dialog"]) :is(.hover-elevate', '[role="dialog"]) ', " {"),
};
/** Classes that make an element a stacking context in its normal state. (A hover:opacity-* or hover:scale-* makes one
 *  only while hovered: then the underlay covers the fill and the box shows the page colour, a hover look, with its text
 *  on the page colour. A pressed button is handled in the stylesheet: its underlay is hidden while it is pressed.) */
const STACKING = /^(?:isolate|sticky|fixed|transform(?:-gpu)?|filter|-?z-|opacity-(?!100)|-?scale-|-?rotate-|-?translate-|-?skew-|backdrop-|animate-(?!none)|blur|brightness-|contrast-|saturate-|grayscale|invert|sepia|drop-shadow|mix-blend-|will-change-|contain-)/;
export const stackingTokens = (cls: string) => tokensOf(cls).filter((t) => STACKING.test(t));
const HOVER_ELEVATE = /^(?:hover-elevate|hover-elevate-2|active-elevate|active-elevate-2)$/;

// The components' own classes, from their source.
function baseClasses(file: string, startsWith: string): string {
  const src = read(file);
  const a = src.indexOf(startsWith); if (a < 0) throw new Error(`${file}: ${startsWith}`);
  const end = src.indexOf(",\n", a);
  return [...src.slice(a, end).matchAll(/"([^"]*)"/g)].map((m) => m[1]).join(" ").replace(/\s+/g, " ").trim();
}
export const BASE = {
  Badge: baseClasses("client/src/components/ui/badge.tsx", '"whitespace-nowrap inline-flex'),
  Button: baseClasses("client/src/components/ui/button.tsx", '"inline-flex items-center justify-center gap-2'),
  Card: baseClasses("client/src/components/ui/card.tsx", '"shadcn-card bc-glass-card'),
};
export type Kind = "Card" | "Badge" | "Button" | "button" | "plain";
export function elementFor(kind: Kind, text: string): El {
  const cls = kind === "Badge" || kind === "Button" || kind === "Card" ? `${BASE[kind]} ${text}` : text;
  return { tag: kind === "Button" || kind === "button" ? "button" : "div", cls: cls.replace(/\s+/g, " ").trim() };
}
export function kindsFor(tag: string | null): Kind[] {
  if (tag === "Card") return ["Card"];
  if (tag === "Badge") return ["Badge"];
  if (tag === "Button") return ["Button"];
  if (tag === "button") return ["button"];
  if (tag && /^[a-z]/.test(tag)) return ["plain"];
  if (tag) return ["plain"];
  return ["plain", "Badge", "Button"];
}

// ── The colours a box and its text take in one theme ───────────────────────────────────────────────────
const RESPONSIVE = /^(?:(?:sm|md|lg|xl|2xl|max-sm|max-md|max-lg|max-xl):)+/;
/** The classes that apply in this theme at some screen width: no variant, a width variant, and dark: in the dark themes. */
function activeTokens(text: string, t: Theme): { tok: string; dark: boolean }[] {
  const out: { tok: string; dark: boolean }[] = [];
  for (const raw of tokensOf(text)) {
    let s = raw.replace(RESPONSIVE, "");
    let dark = false;
    if (s.startsWith("dark:")) { if (t.kind !== "dark") continue; dark = true; s = s.slice(5).replace(RESPONSIVE, ""); }
    if (s.includes(":")) continue;
    out.push({ tok: s, dark });
  }
  return out;
}
const pick = <T extends { dark: boolean }>(xs: T[]) => (xs.some((x) => x.dark) ? xs.filter((x) => x.dark) : xs);
const NOT_TEXT_COLOUR = /^(?:xs|sm|base|lg|[2-9]?xl|left|right|center|justify|start|end|wrap|nowrap|balance|pretty|ellipsis|clip|\[\d)/;
export interface Paint { layers: Col[]; texts: { name: string; col: Col; glass?: Col }[] }
/** Each background this string can paint in the theme (its own colour, or a gradient stop over it), and its text colours. */
/** A box that holds text: it sets a text colour, or has padding round content, or is a Badge, Button or Card.
 *  A bar, a dot, a legend swatch or a scrim (a size and a colour, no padding) holds none. */
export function holdsText(text: string, tag: string | null): boolean {
  if (tag === "Badge" || tag === "Button" || tag === "Card" || tag === "button") return true;
  return tokensOf(text).some((x) => /^(?:[a-z-]+:)*(?:p[xytblr]?-|text-(?!xs$|sm$|base$|lg$|[2-9]?xl$|left$|right$|center$|\[\d))/.test(x));
}
export function paintsOf(text: string, t: Theme, withDefaults = true): Paint[] {
  const act = activeTokens(text, t);
  const bgs = pick(act.filter((x) => x.tok.startsWith("bg-")).map((x) => ({ ...x, col: colourOf(x.tok.slice(3), t) })).filter((x) => x.col) as { tok: string; dark: boolean; col: Col }[]);
  const gradient = act.some((x) => x.tok.startsWith("bg-gradient-"));
  const stops = gradient ? pick(act.filter((x) => /^(?:from|via|to)-/.test(x.tok)).map((x) => ({ ...x, col: colourOf(x.tok.replace(/^(?:from|via|to)-/, ""), t) })).filter((x) => x.col && x.col.alpha < 1) as { tok: string; dark: boolean; col: Col }[]) : [];
  const own = pick(act.filter((x) => x.tok.startsWith("text-") && !NOT_TEXT_COLOUR.test(x.tok.slice(5))).map((x) => ({ ...x, col: colourOf(x.tok.slice(5), t) })).filter((x) => x.col && !x.col.current) as { tok: string; dark: boolean; col: Col }[]);
  const texts = [
    // On glass a text colour class is drawn in its lifted colour where the stylesheet has one (dark themes; in the
    // light theme the lift stays off boxes with a fill of their own, and every string here has one).
    ...own.map((x) => { const l = liftedFromCss(`${x.dark ? "dark:" : ""}${x.tok}`, t.name, true); return { name: x.tok, col: x.col, glass: l ? { rgb: l.rgb, alpha: l.alpha ?? x.col.alpha } : undefined }; }),
    ...(withDefaults && own.length === 0 ? [{ name: "body text", col: { rgb: t.body, alpha: 1 } }, { name: "grey label text", col: { rgb: t.muted, alpha: 1 } }] : []),
  ];
  // A strip in the page flow (.bc-glass-strip) has a fill of its own: the page colour at the card alpha.
  // In the light theme the strip is opaque (index.css).
  const strip: Col[] = tokensOf(text).includes("bc-glass-strip") ? [t.kind === "light" ? { page: true, alpha: 1 } : { page: true, alpha: 1, glassAlpha: "surface" }] : [];
  const bgCols = bgs.filter((b) => b.col.alpha < 1).map((b) => b.col);
  const out: Paint[] = [];
  for (const b of bgCols) out.push({ layers: [...strip, b], texts });
  for (const s of stops) {
    const under = bgs.length ? bgs.map((b) => b.col) : [null];
    for (const u of under) out.push({ layers: u ? [...strip, u, s.col] : [...strip, s.col], texts });
  }
  return out;
}

// ── Grounds ─────────────────────────────────────────────────────────────────────────────────────────────
export const STEPS = Array.from({ length: 101 }, (_, i) => i / 100);
const MOODS: GlassMood[] = ["warm", "calm", "neutral"];
function permutations<T>(xs: T[]): T[][] {
  const out: T[][] = [];
  const rec = (pre: T[], rest: T[]) => { if (pre.length) out.push(pre); rest.forEach((x, i) => rec([...pre, x], rest.filter((_, j) => j !== i))); };
  rec([], xs);
  return out;
}
/** Every backdrop colour the pools can make on this page: the page alone and every subset of pools at full strength, in every order. */
export function backdrops(t: Theme): { mood: GlassMood; desc: string; c: Rgb }[] {
  const out: { mood: GlassMood; desc: string; c: Rgb }[] = [];
  for (const mood of MOODS) {
    const pools = BACKDROP_POOLS[t.kind][mood];
    const floor = t.glow ? withGlow(t.page) : t.page;
    out.push({ mood, desc: "page only", c: floor });
    for (const order of permutations([0, 1, 2])) out.push({ mood, desc: `pools ${order.map((i) => "abc"[i]).join("+")}`, c: order.reduce<Rgb>((u, i) => over(pools[i].color, pools[i].opacity, u), floor) });
  }
  return out;
}

export type Place = "in a card" | "in a card inside a card" | "loose on the page" | "in a dialog" | "a card on the page" | "a card inside a card";
/** Where a box can sit. A box positioned absolute sits over its positioned parent (a card or a chart), never loose. */
export function placesFor(kind: Kind, text: string): Place[] {
  if (kind === "Card") return PLACES.Card;
  return tokensOf(text).includes("absolute") ? PLACES.other.filter((p) => p !== "loose on the page") : PLACES.other;
}
export const PLACES: Record<"Card" | "other", Place[]> = {
  Card: ["a card on the page", "a card inside a card"],
  other: ["in a card", "in a card inside a card", "loose on the page", "in a dialog"],
};
type Under = "tint" | "surface" | "card" | "plate" | null;
export interface Layering { underlay: Under; looseUnderlay: Under; coversTint: boolean; inside: boolean; opacity: number }
/** Which underlay the stylesheet puts under this element (the later rule wins where two match: tint over the others). */
export function layeringOf(el: El): Layering {
  // The surface rule comes last in the stylesheet, so it wins where a box matches both.
  const surface = matches(SEL.surface, el);
  const tint = !surface && matches(SEL.tint, el);
  const card = !tint && !surface && tokensOf(el.cls).includes("bc-glass-card") && matches(SEL.card, el);
  const loose = matches(SEL.loose, el);
  const own: Under = tint ? "tint" : surface ? "surface" : card ? "card" : null;
  // Still a stacking context with an underlay: the underlay would be painted over the box's own fill.
  const sc = stackingTokens(el.cls).length > 0 || (tokensOf(el.cls).some((x) => HOVER_ELEVATE.test(x)) && !matches(SEL.unstack, el));
  // An opacity class: the whole box (fill, underlay, text) is blended over what is under it.
  const op = tokensOf(el.cls).map((x) => x.match(/^opacity-(\d+)$/)).filter(Boolean).map((m) => Number(m![1]) / 100).pop() ?? 1;
  // Inside a stacking context the underlay is painted over the box's own fill, under its text. For a dark surface
  // colour that is harmless (the stylesheet allows it); for a tint it would hide the tint (the test fails on it).
  return { underlay: own, looseUnderlay: own ?? (loose ? "plate" : null), coversTint: own === "tint" && sc, inside: own != null && sc, opacity: op };
}

/** What is under the box (everything below its own background) under glass at slider value v, and the underlay
 *  the box paints inside itself when it is a stacking context. */
function groundUnder(place: Place, t: Theme, peak: Rgb, v: number, lay: Layering): { under: Rgb; uInside: Rgb | null; uA: number } {
  const f = GLASS_FLOORS[t.kind];
  const surface = f.surface + (1 - f.surface) * v;
  const sheet = f.sheet + (1 - f.sheet) * v;
  const tintA = TINT_UNDERLAY_FLOOR[t.kind] + (1 - TINT_UNDERLAY_FLOOR[t.kind]) * v;
  const well = WELL_UNDERLAY_FLOOR[t.kind] + (1 - WELL_UNDERLAY_FLOOR[t.kind]) * v;
  const uA = (u: Under) => (u === "tint" ? tintA : u === "surface" || u === "card" ? well : u ? surface : 0);
  // The underlay is a ::before at z-index -1 on a box that is no stacking context: it is painted straight over
  // the backdrop, under every fill between it and the page. A tinted box's underlay is the card colour inside a
  // card and the page colour elsewhere (index.css, "Tinted boxes").
  const inCard = place === "in a card" || place === "in a card inside a card" || place === "a card inside a card";
  const colour = (u: Under) => ((u === "tint" || u === "surface") && inCard ? t.card : t.page);
  const own = place === "loose on the page" ? lay.looseUnderlay : lay.underlay;
  const base = (u: Under) => (u && !lay.inside ? over(colour(u), uA(u), peak) : peak);
  const inside = lay.inside && own ? colour(own) : null;
  const out = (under: Rgb) => ({ under, uInside: inside, uA: uA(own) });
  switch (place) {
    case "in a card": return out(over(t.card, surface, base(lay.underlay)));
    case "in a card inside a card": return out(over(t.kind === "light" ? t.card : t.page, 0.3, over(t.card, surface, base(lay.underlay))));
    case "loose on the page": return out(base(lay.looseUnderlay));
    case "a card on the page": return out(base(lay.underlay));
    case "a card inside a card": return out(over(t.card, surface, base(lay.underlay)));
    case "in a dialog": {
      // A sheet is a stacking context: its fill over the dimmed page, then the underlay inside it.
      const dimmed = over([0, 0, 0], 0.8, t.kind === "dark" ? [255, 255, 255] : [0, 0, 0]);
      const fill = over(t.page, sheet, dimmed);
      return out(lay.underlay && !lay.inside ? over(colour(lay.underlay), uA(lay.underlay), fill) : fill);
    }
  }
}
function solidUnder(place: Place, t: Theme): Rgb {
  const page = t.glow ? withGlow(t.page) : t.page;
  switch (place) {
    // At Solid a card inside a card is the opaque card colour (the nested-card fill is a glass-only rule).
    case "in a card": case "a card inside a card": case "in a card inside a card": return t.card;
    case "loose on the page": case "a card on the page": return page;
    case "in a dialog": return t.page;
  }
}

export const lin = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
export const lum = (c: Rgb) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
export const cr = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
function resolve(c: Col, t: Theme, v: number, text: Rgb | null): Rgb {
  if (c.rgb) return c.rgb;
  if (c.page) return t.page;
  if (c.primary) return t.primaryAt(v);
  return text ?? t.body;
}
/** The text colour against the colour under it: the box's layers over the ground, and a translucent text colour over that. */
function ratio(p: Paint, text: Col, under: Rgb, t: Theme, v: number, lay: Layering | null, uInside: Rgb | null, uA: number): number {
  const tx = text.rgb ?? t.primaryAt(v);
  let g = under;
  const surfaceA = GLASS_FLOORS[t.kind].surface + (1 - GLASS_FLOORS[t.kind].surface) * v;
  for (const l of p.layers) g = over(resolve(l, t, v, tx), l.glassAlpha ? surfaceA : l.alpha, g);
  // The box is a stacking context: its underlay is painted over its own fill, under its text.
  if (lay?.inside && uInside) g = over(uInside, uA, g);
  let ft = text.alpha < 1 ? over(tx, text.alpha, g) : tx;
  const op = lay ? lay.opacity : 1;
  if (op < 1) { ft = over(ft, op, under); g = over(g, op, under); }
  return cr(lum(ft), lum(g));
}

export interface PairResult { glass: number; solid: number; where: string }
const groundCache = new Map<string, { under: Rgb; uInside: Rgb | null; uA: number; v: number; where: string }[]>();
function grounds(place: Place, t: Theme, lay: Layering) {
  const key = `${place}|${t.name}|${lay.underlay}|${lay.looseUnderlay}|${lay.inside}`;
  let g = groundCache.get(key);
  if (!g) {
    g = [];
    for (const b of backdrops(t)) for (const v of STEPS) g.push({ ...groundUnder(place, t, b.c, v, lay), v, where: `${b.mood} ${b.desc} at ${v.toFixed(2)}` });
    groundCache.set(key, g);
  }
  return g;
}
/** The worst ratio under glass for this text on this box in this place, and the ratio at Solid. */
export function worstPair(p: Paint, text: Col, place: Place, t: Theme, lay: Layering, glassText: Col = text): PairResult {
  let worst = Infinity, where = "";
  for (const g of grounds(place, t, lay)) {
    const r = ratio(p, glassText, g.under, t, g.v, lay, g.uInside, g.uA);
    if (r < worst) { worst = r; where = g.where; }
  }
  return { glass: worst, solid: ratio(p, text, solidUnder(place, t), t, 1, lay.opacity < 1 ? { ...lay, inside: false } : null, null, 0), where };
}
export const AA = 4.5;

// ── Every pair ──────────────────────────────────────────────────────────────────────────────────────────
export interface PairRow extends PairResult { theme: ThemeName; place: Place; text: string; layering: Layering; at: { file: string; line: number; kind: Kind; cls: string }[] }
/** Every (box, text colour, place, theme) in the app, deduplicated on what decides the figure. */
export function allPairs(): { literals: Literal[]; rows: PairRow[] } {
  const literals = scanLiterals();
  const seen = new Map<string, PairRow>();
  for (const lit of literals) for (const kind of kindsFor(lit.tag)) {
    const el = elementFor(kind, lit.text);
    const lay = layeringOf(el);
    for (const tn of THEMES) {
      const t = THEME[tn];
      for (const p of paintsOf(lit.text, t, holdsText(lit.text, lit.tag))) for (const tx of p.texts) for (const place of placesFor(kind, lit.text)) {
        const key = JSON.stringify([tn, place, lay, p.layers, tx.col, tx.glass ?? null]);
        let r = seen.get(key);
        if (!r) { r = { ...worstPair(p, tx.col, place, t, lay, tx.glass ?? tx.col), theme: tn, place, text: tx.name, layering: lay, at: [] }; seen.set(key, r); }
        r.at.push({ file: lit.file, line: lit.line, kind, cls: lit.text.trim() });
      }
    }
  }
  return { literals, rows: [...seen.values()] };
}
/** Glass may never make a pair worse than at Solid, and never below 4.5:1 where Solid was 4.5 or more. */
export const required = (r: PairResult) => Math.min(AA, r.solid) - 1e-6;

// ── Coloured text on glass: the lifted colours the stylesheet writes (see glass-text.ts) ────────────────────
export const BEGIN = "/* glass text lifts: generated by script/glass-text-lifts.ts from tests/quant/glass-text.ts; do not edit by hand */";
export const END = "/* end of glass text lifts */";
/** In the light theme the lift is not applied inside a box with a translucent fill of its own (it reads as at Solid there). */
export const OUTSIDE_BOXES = ':where(:not(:is([class*=" bg-"], [class^="bg-"])[class*="/"], :is([class*=" bg-"], [class^="bg-"])[class*="/"] *))';
export const esc = (cls: string) => cls.replace(/([:/\[\]#.])/g, "\\$1");
export const scopeOf = (group: "dark" | "light", theme: ThemeName | null) => {
  const html = group === "light" ? "html:not(.dark)" : theme === "black" ? 'html.dark[data-bg="black"]' : theme === "navy" || theme === "navy-glow" ? 'html.dark:is([data-bg="navy"], [data-bg="navy-glow"])' : theme === "graphite" ? 'html.dark[data-bg="graphite"]' : "html.dark";
  return `:where(${html}:not([data-glass="solid"]) :is(.batcave-shell, [role="dialog"]))`;
};
export function currentBlock(): string | null {
  const a0 = css.indexOf(BEGIN), b0 = css.indexOf(END);
  return a0 < 0 || b0 < 0 ? null : css.slice(a0, b0 + END.length);
}
/** The glass colour (and opacity) the stylesheet gives a text class in a theme, or null if it has none. In the light theme
 *  the lift is not applied on or inside a box with a translucent fill (inBox). */
export function liftedFromCss(cls: string, theme: ThemeName, inBox = false): { rgb: Rgb; alpha: number | null } | null {
  const block = currentBlock() ?? "";
  const group = theme === "light" ? "light" : "dark";
  if (group === "light" && inBox) return null;
  const scopes = group === "light" ? [scopeOf("light", null)] : [scopeOf("dark", theme === "navy-glow" ? "navy" : theme), scopeOf("dark", null)];
  for (const scope of scopes) for (const suffix of ["", ":is(.dark *)", OUTSIDE_BOXES]) {
    const sel = `${scope} .${esc(cls)}${suffix} { color: rgb(`;
    const i = block.indexOf(sel);
    if (i >= 0) { const m = block.slice(i + sel.length).match(/^(\d+) (\d+) (\d+) \/ ([\d.]+|var\(--tw-text-opacity, 1\))/)!; return { rgb: [Number(m[1]), Number(m[2]), Number(m[3])], alpha: m[4].startsWith("var") ? null : Number(m[4]) }; }
  }
  return null;
}
