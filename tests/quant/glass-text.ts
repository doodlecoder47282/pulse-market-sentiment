// Liquid glass, coloured text on glass surfaces (tests/quant/liquid-glass-text.test.ts; the CSS it checks is written by
// script/glass-text-lifts.ts into client/src/index.css between the "glass text lifts" markers).
//
// A glass surface lets the pools through, so text written straight on it (a plain shared card, a plate, a strip, a chart
// plate, the header, a sheet, a box in a dark surface colour at its underlay strength, a card with its own background, and
// child text inside any of these) sits on a lighter (dark themes) or darker (light theme) ground than at Solid. Grey and
// body text are held by the floors; coloured text (rose-400, red-500, emerald-400/80, ...) is held here: on glass each
// colour class the app uses is drawn a little lighter in the dark themes and a little darker in the light theme, the same
// hue and saturation, by the smallest step that keeps every pair at min(4.5, the same pair at Solid) at every slider step
// over every backdrop. At Solid nothing changes.
import { readFileSync } from "node:fs";
import {
  BACKDROP_POOLS, GLASS_FLOORS, SECTION_PLATE, TINT_UNDERLAY_FLOOR, WELL_UNDERLAY_FLOOR, hslTokenToRgb, over, type Rgb,
} from "../../shared/glass";
import {
  AA, STEPS, THEME, THEMES, backdrops, colourOf, cr, css, lin, listFiles, literals, lum, stripComments, BEGIN, END, esc, scopeOf,
  type ThemeName, type Theme,
} from "./glass-pairs";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

// ── The text classes in use ─────────────────────────────────────────────────────────────────────────────
export interface TextToken { cls: string; body: string; darkOnly: boolean; files: Set<string> }
const NOT_COLOUR = /^(?:xs|sm|base|lg|[2-9]?xl|left|right|center|justify|start|end|wrap|nowrap|balance|pretty|ellipsis|clip|current|inherit|transparent|primary|primary-foreground|\[\d|\[length|\[var|\[hsl|\[rgb|\[color)/;
/** Every text-* colour class written in client/src (and its dark: form), with the files it is used in. */
export function textTokens(): TextToken[] {
  const out = new Map<string, TextToken>();
  for (const file of listFiles("client/src")) {
    if (!/\.tsx?$/.test(file)) continue;
    const src = stripComments(read(file));
    for (const { text } of literals(src)) for (const raw of text.split(/\s+/)) {
      const m = raw.match(/^(dark:)?text-(.+)$/);
      if (!m || NOT_COLOUR.test(m[2])) continue;
      if (!colourOf(m[2], THEME.black)) continue;
      const cls = `${m[1] ?? ""}text-${m[2]}`;
      const t = out.get(cls) ?? { cls, body: m[2], darkOnly: !!m[1], files: new Set<string>() };
      t.files.add(file);
      out.set(cls, t);
    }
  }
  return [...out.values()].sort((a, b) => a.cls.localeCompare(b.cls));
}

// ── The surfaces text can sit on ────────────────────────────────────────────────────────────────────────
export interface Ground { name: string; glass: (t: Theme, peak: Rgb, v: number) => Rgb; solid: (t: Theme) => Rgb }
const a = (t: Theme, k: "surface" | "chart" | "sheet" | "chrome", v: number) => GLASS_FLOORS[t.kind][k] + (1 - GLASS_FLOORS[t.kind][k]) * v;
const well = (t: Theme, v: number) => WELL_UNDERLAY_FLOOR[t.kind] + (1 - WELL_UNDERLAY_FLOOR[t.kind]) * v;
const tintA = (t: Theme, v: number) => TINT_UNDERLAY_FLOOR[t.kind] + (1 - TINT_UNDERLAY_FLOOR[t.kind]) * v;
const dimmed = (t: Theme): Rgb => over([0, 0, 0], 0.8, t.kind === "dark" ? [255, 255, 255] : [0, 0, 0]);
const NAVY_GLOW: [Rgb, number][] = [[hslTokenToRgb("217 70% 22%"), 0.55], [hslTokenToRgb("205 70% 20%"), 0.3]];
const solidPage = (t: Theme) => (t.glow ? NAVY_GLOW.reduce<Rgb>((u, [g, x]) => over(g, x, u), t.page) : t.page);
const PLAIN: Ground[] = [
  { name: "a plain card", glass: (t, p, v) => over(t.card, a(t, "surface", v), p), solid: (t) => t.card },
  { name: "a card inside a card", glass: (t, p, v) => over(t.page, 0.3, over(t.card, a(t, "surface", v), p)), solid: (t) => t.card },
  { name: "a plate or a strip", glass: (t, p, v) => over(t.page, a(t, "surface", v), p), solid: (t) => solidPage(t) },
  { name: "a chart plate", glass: (t, p, v) => over(t.card, a(t, "chart", v), p), solid: (t) => t.card },
  { name: "the header", glass: (t, p, v) => over(t.page, a(t, "chrome", v), p), solid: (t) => t.page },
  { name: "the desktop tab row", glass: (t, p, v) => over(t.tok("muted"), a(t, "chrome", v), p), solid: (t) => t.tok("muted") },
  { name: "a sheet", glass: (t, _p, v) => over(t.page, a(t, "sheet", v), dimmed(t)), solid: (t) => t.page },
];
/** An opened section (index.css, "Opened sections"): the smoked steel plate over what is under it, in a card, loose (over a
 *  plate) and in the Signals card, and a card inside an opened section (the card's fill over the plate). The plate is
 *  glass only, so at Solid each is the ground it had before the glass. A section inside an open section has no plate of
 *  its own, so it adds no ground. */
const smoke = (c: Rgb): Rgb => over(SECTION_PLATE.steel, SECTION_PLATE.smoke, c);
export const SECTION_GROUNDS: Ground[] = [
  { name: "an open section in a card", glass: (t, p, v) => smoke(over(t.card, a(t, "surface", v), p)), solid: (t) => t.card },
  { name: "an open section loose (over a plate)", glass: (t, p, v) => smoke(over(t.page, a(t, "surface", v), p)), solid: (t) => solidPage(t) },
  { name: "an open section in the Signals card", glass: (t, p, v) => smoke(over([7, 7, 8], a(t, "surface", v), p)), solid: () => [7, 7, 8] },
  { name: "a card inside an open section", glass: (t, p, v) => over(t.card, a(t, "surface", v), smoke(p)), solid: (t) => t.card },
];
/** Inside the near-black Signals card (.bc-surface, rgba(7, 7, 8) at the card alpha in the dark themes). */
export const SIGNALS_CARD: Ground = { name: "inside the Signals card", glass: (t, p, v) => over([7, 7, 8], a(t, "surface", v), p), solid: () => [7, 7, 8] };
const SURFACE = /^(?:card|muted|black|background|popover|secondary|accent)\//;
/** The boxes with a fill of their own that text can sit inside: each dark surface colour in use at its underlay strength
 *  (in a card, loose, and as a card's own background), and each light tint (up to 30%) in use, which reads as at Solid. */
export function boxGrounds(): Ground[] {
  const surf = new Set<string>(), tint = new Set<string>();
  for (const file of listFiles("client/src")) {
    if (!/\.tsx?$/.test(file)) continue;
    for (const { text } of literals(stripComments(read(file)))) for (const raw of text.split(/\s+/)) {
      const m = raw.match(/^(?:dark:)?bg-(.+\/(?:\d+|\[[\d.]+\]))$/);
      if (!m) continue;
      if (/^(?:muted-foreground|border)\//.test(m[1])) continue; // bars, dots and dividers: no text sits in them
      if (SURFACE.test(m[1])) surf.add(m[1]);
      else { const c = colourOf(m[1], THEME.black); if (c && c.rgb && c.alpha <= 0.3) tint.add(m[1]); }
    }
  }
  const out: Ground[] = [];
  const col = (body: string, t: Theme) => { const c = colourOf(body, t)!; return { rgb: c.rgb!, alpha: c.alpha }; };
  for (const body of [...surf].sort()) {
    out.push({ name: `a bg-${body} box in a card`, glass: (t, p, v) => { const c = col(body, t); return over(c.rgb, c.alpha, over(t.card, a(t, "surface", v), over(t.card, well(t, v), p))); }, solid: (t) => { const c = col(body, t); return over(c.rgb, c.alpha, t.card); } });
    out.push({ name: `a bg-${body} box loose`, glass: (t, p, v) => { const c = col(body, t); return over(c.rgb, c.alpha, over(t.page, well(t, v), p)); }, solid: (t) => { const c = col(body, t); return over(c.rgb, c.alpha, solidPage(t)); } });
    if (/^(?:card|muted|background)\//.test(body)) out.push({ name: `a card with bg-${body}`, glass: (t, p, v) => { const c = col(body, t); return over(c.rgb, c.alpha, over(t.page, well(t, v), p)); }, solid: (t) => { const c = col(body, t); return over(c.rgb, c.alpha, solidPage(t)); } });
  }
  for (const body of [...tint].sort()) {
    out.push({ name: `a bg-${body} box in a card`, glass: (t, p, v) => { const c = col(body, t); return over(c.rgb, c.alpha, over(t.card, tintA(t, v), p)); }, solid: (t) => { const c = col(body, t); return over(c.rgb, c.alpha, t.card); } });
    out.push({ name: `a bg-${body} box loose`, glass: (t, p, v) => { const c = col(body, t); return over(c.rgb, c.alpha, over(t.page, tintA(t, v), p)); }, solid: (t) => { const c = col(body, t); return over(c.rgb, c.alpha, t.page); } });
  }
  return out;
}

// For each ground, theme and step, the two backdrops that make it lightest and darkest. Contrast depends only on the two
// luminances, so for an opaque text colour these two are the worst case exactly; a translucent one is checked on both.
interface Extremes { v: number; lo: Rgb; hi: Rgb; loWhere: string; hiWhere: string }
const extremeCache = new Map<string, Extremes[]>();
function extremes(g: Ground, t: Theme): Extremes[] {
  const key = `${g.name}|${t.name}`;
  let e = extremeCache.get(key);
  if (e) return e;
  e = [];
  const bs = backdrops(t);
  for (const v of STEPS) {
    let lo: Rgb | null = null, hi: Rgb | null = null, lL = Infinity, hL = -Infinity, loWhere = "", hiWhere = "";
    for (const b of bs) {
      const c = g.glass(t, b.c, v); const L = lum(c);
      if (L < lL) { lL = L; lo = c; loWhere = `${b.mood} ${b.desc}`; }
      if (L > hL) { hL = L; hi = c; hiWhere = `${b.mood} ${b.desc}`; }
    }
    e.push({ v, lo: lo!, hi: hi!, loWhere, hiWhere });
  }
  extremeCache.set(key, e);
  return e;
}

// Every backdrop at every step, for a translucent text colour: there the contrast also depends on the ground's hue, so
// the lightest and darkest backdrops are not enough and all of them are checked.
interface Full { rgb: Float64Array; lum: Float64Array; n: number; per: number }
const fullCache = new Map<string, Full>();
function full(g: Ground, t: Theme): Full {
  const key = `${g.name}|${t.name}`;
  let f = fullCache.get(key);
  if (f) return f;
  const bs = backdrops(t), n = STEPS.length * bs.length;
  f = { rgb: new Float64Array(n * 3), lum: new Float64Array(n), n, per: bs.length };
  let i = 0;
  for (const v of STEPS) for (const b of bs) { const c = g.glass(t, b.c, v); f.rgb[i * 3] = c[0]; f.rgb[i * 3 + 1] = c[1]; f.rgb[i * 3 + 2] = c[2]; f.lum[i] = lum(c); i++; }
  fullCache.set(key, f);
  return f;
}
const whereOf = (t: Theme, f: Full, i: number) => { const b = backdrops(t)[i % f.per]; return { v: STEPS[Math.floor(i / f.per)], where: `${b.mood} ${b.desc}` }; };

// ── HSL, to change lightness only ───────────────────────────────────────────────────────────────────────
export function rgbToHsl([r, g, b]: Rgb): [number, number, number] {
  const R = r / 255, G = g / 255, B = b / 255, mx = Math.max(R, G, B), mn = Math.min(R, G, B), l = (mx + mn) / 2, d = mx - mn;
  if (d === 0) return [0, 0, l * 100];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === R ? ((G - B) / d) % 6 : mx === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [(h * 60 + 360) % 360, s * 100, l * 100];
}
export const withLightness = (c: Rgb, l: number): Rgb => { const [h, s] = rgbToHsl(c); return hslTokenToRgb(`${h} ${s}% ${Math.max(0, Math.min(100, l))}%`).map(Math.round) as unknown as Rgb; };

const eff = (text: Rgb, alpha: number, g: Rgb): Rgb => (alpha < 1 ? over(text, alpha, g) : text);
const ratio = (text: Rgb, alpha: number, g: Rgb) => cr(lum(eff(text, alpha, g)), lum(g));

/** The Solid contrast under which a colour DARKER than a surface is taken as not written on it. */
export const PLACED = 3;
/** Under this at Solid a colour is the surface's own colour, not text on it. */
export const UNREADABLE = 2;
export interface Check { token: string; theme: ThemeName; ground: string; v: number; where: string; glass: number; solid: number }
/** The worst pair for one text colour on glass (drawn as `glassText`) against the same colour at Solid, over all grounds. */
export function worstFor(orig: Rgb, glassText: Rgb, alpha: number, t: Theme, grounds: Ground[], stopBelowRule = false, glassAlpha = alpha, brute = true): Check | null {
  let worst: Check | null = null, worstMargin = Infinity;
  for (const g of grounds) {
    const solid = ratio(orig, alpha, g.solid(t));
    // Not written there: a colour that is the surface's own (under 2:1 at Solid: text-background, text-border on a dark
    // card), and a colour darker than the surface under 3:1 (text-black, gray-900: they sit on a bright fill of their own).
    // Every other pair counts, however low its figure at Solid.
    if (solid < UNREADABLE || (solid < PLACED && lum(eff(orig, alpha, g.solid(t))) < lum(g.solid(t)))) continue;
    const need = Math.min(AA, solid);
    // Opaque text: contrast depends on the two luminances only, so the lightest and darkest backdrop are the worst exactly.
    for (const e of extremes(g, t)) for (const [G, where] of [[e.lo, e.loWhere], [e.hi, e.hiWhere]] as [Rgb, string][]) {
      const r = ratio(glassText, glassAlpha, G);
      if (r - need < worstMargin) {
        worstMargin = r - need;
        worst = { token: "", theme: t.name, ground: g.name, v: e.v, where, glass: r, solid };
        if (stopBelowRule && worstMargin < -1e-9) return worst;
      }
    }
    if (glassAlpha >= 1 || !brute) continue;
    // Translucent text: every backdrop at every step.
    const f = full(g, t), [tr, tg, tb] = glassText, a = glassAlpha, b = 1 - a;
    for (let i = 0; i < f.n; i++) {
      const R = tr * a + f.rgb[i * 3] * b, Gc = tg * a + f.rgb[i * 3 + 1] * b, B = tb * a + f.rgb[i * 3 + 2] * b;
      const r = cr(0.2126 * lin(R) + 0.7152 * lin(Gc) + 0.0722 * lin(B), f.lum[i]);
      if (r - need < worstMargin) {
        worstMargin = r - need;
        const w = whereOf(t, f, i);
        worst = { token: "", theme: t.name, ground: g.name, v: w.v, where: w.where, glass: r, solid };
        if (stopBelowRule && worstMargin < -1e-9) return worst;
      }
    }
  }
  return worst;
}

// ── The lifts ───────────────────────────────────────────────────────────────────────────────────────────
export type Group = "dark";
export const GROUP_THEMES: Record<Group, ThemeName[]> = { dark: ["black", "navy", "navy-glow", "graphite"] };
export interface Lift { token: TextToken; group: Group; theme: ThemeName | null; orig: Rgb; glass: Rgb; alpha: number; glassAlpha: number; dL: number; worst: Check }
const STEP = 0.5;
/** No lift takes a colour above this HSL lightness (it would read as off-white); past it a translucent colour is made more
 *  opaque instead. A colour already lighter than this keeps its lightness. */
export const MAX_LIFT_L = 85;
/** The smallest lightness step up that holds every ground, up to MAX_LIFT_L; for a translucent colour, at each opacity
 *  from its own up to 1 in steps of 0.05 (lightness first, then opacity). Null if nothing does. */
function liftOne(orig: Rgb, alpha: number, themes: Theme[], grounds: Ground[]): { glass: Rgb; glassAlpha: number; dL: number; worst: Check } | null {
  const [, , l0] = rgbToHsl(orig);
  const cap = Math.max(MAX_LIFT_L, l0);
  const alphas = [alpha];
  for (let x = alpha + 0.05; alpha < 1 && x < 1 + 1e-9; x += 0.05) alphas.push(Math.min(1, Number(x.toFixed(2))));
  for (const ga of alphas) {
    // First the two extreme backdrops only (fast), then, for a translucent colour, every backdrop from there on.
    for (let dL = 0, brute = false; l0 + dL <= cap + 1e-9; ) {
      const glass = dL === 0 ? (orig.map(Math.round) as unknown as Rgb) : withLightness(orig, l0 + dL);
      let ok = true, worst: Check | null = null;
      for (const t of themes) {
        const w = worstFor(orig, glass, alpha, t, grounds, true, ga, brute);
        if (!w) continue;
        if (w.glass < Math.min(AA, w.solid) - 1e-9) { ok = false; break; }
        if (!worst || w.glass - Math.min(AA, w.solid) < worst.glass - Math.min(AA, worst.solid)) worst = w;
      }
      if (ok && !brute && ga < 1) { brute = true; continue; }
      if (ok) return { glass, glassAlpha: ga, dL, worst: worst ?? { token: "", theme: themes[0].name, ground: "none", v: 0, where: "", glass: 0, solid: 0 } };
      dL += STEP;
    }
  }
  return null;
}
/** The grounds a text class is checked on (the dark themes; the light theme stays solid). */
export function groundsFor(_group: Group = "dark"): Ground[] { return [...PLAIN, ...SECTION_GROUNDS, SIGNALS_CARD, ...boxGrounds()]; }
/** Every text colour in use: its glass colour in the dark themes (the same where no lift is needed). Palette colours are the
 *  same in all dark themes, so they get one lift (the largest the four need); theme colours (foreground/80) one per theme. */
export function computeLifts(): { lifts: Lift[]; impossible: { token: string; group: Group; theme: ThemeName | null }[] } {
  const lifts: Lift[] = [], impossible: { token: string; group: Group; theme: ThemeName | null }[] = [];
  const grounds = groundsFor();
  for (const token of textTokens()) {
    const themeDependent = !/^(?:[a-z]+-\d{2,3}|white|black|\[#[0-9a-fA-F]{3,6}\])(?:\/|$)/.test(token.body);
    // Navy and navy glow share one selector, so a theme colour is lifted for the two together.
    const sets: (ThemeName | null)[] = themeDependent ? GROUP_THEMES.dark.filter((n) => n !== "navy-glow") : [null];
    for (const one of sets) {
      const themes = (one === "navy" ? ["navy", "navy-glow"] as ThemeName[] : one ? [one] : GROUP_THEMES.dark).map((n) => THEME[n]);
      const c = colourOf(token.body, themes[0])!;
      const r = liftOne(c.rgb!, c.alpha, themes, grounds);
      if (!r) { impossible.push({ token: token.cls, group: "dark", theme: one }); continue; }
      lifts.push({ token, group: "dark", theme: one, orig: c.rgb!, glass: r.glass, alpha: c.alpha, glassAlpha: r.glassAlpha, dL: r.dL, worst: { ...r.worst, token: token.cls } });
    }
  }
  return { lifts, impossible };
}

// ── The stylesheet block (selectors and parsing in glass-pairs.ts) ──────────────────────────────────────
export function cssBlock(lifts: Lift[]): string {
  const lines: string[] = [];
  const seen = new Set<string>();
  for (const l of lifts.filter((x) => x.dL !== 0 || x.glassAlpha !== x.alpha).sort((x, y) => (x.group + x.token.cls + x.theme).localeCompare(y.group + y.token.cls + y.theme))) {
    const sel = `${scopeOf(l.theme)} .${esc(l.token.cls)}${l.token.darkOnly ? ":is(.dark *)" : ""}`;
    if (seen.has(sel)) continue;
    seen.add(sel);
    const [r, g, b] = l.glass;
    const alpha = l.glassAlpha < 1 ? String(Number(l.glassAlpha.toFixed(3))) : l.alpha < 1 ? "1" : "var(--tw-text-opacity, 1)";
    lines.push(`${sel} { color: rgb(${r} ${g} ${b} / ${alpha}); }`);
  }
  return `${BEGIN}\n${lines.join("\n")}\n${END}`;
}
export { BEGIN, END, currentBlock, liftedFromCss } from "./glass-pairs";
export { PLAIN, BACKDROP_POOLS };
