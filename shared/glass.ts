// Liquid glass: one number says how solid the app's surfaces are, and this file is the only place that turns
// that number into alphas. The CSS (client/src/index.css, "Batcave liquid glass") repeats the same floors as
// custom properties and derives the same alphas with calc(); tests/quant/liquid-glass.test.ts fails if the two
// drift apart, and proves the worst-case text contrast from the numbers here (computed, not judged by eye).
//
// The value: 1 = Solid (today's opaque panels), 0 = Clear (as see-through as the floors allow).
// Nothing here reads the DOM or storage, so it runs in the server tests as well as in the browser.

export const GLASS_STORAGE_KEY = "batcave:glass";

/** Frosted. Used when nothing is saved, when storage is blocked and when a saved value is not a number. */
export const GLASS_DEFAULT = 0.5;

export type GlassPresetId = "solid" | "frosted" | "clear";
export const GLASS_PRESETS: ReadonlyArray<{ id: GlassPresetId; label: string; value: number }> = [
  { id: "solid", label: "Solid", value: 1 },
  { id: "frosted", label: "Frosted", value: GLASS_DEFAULT },
  { id: "clear", label: "Clear", value: 0 },
];

export type GlassTheme = "dark" | "light";

/**
 * How clear each kind of surface may get (its alpha at Clear). Every kind is fully opaque at Solid.
 * - surface: cards and strips in the page flow. Only the backdrop is ever behind them.
 * - chart: a plot area. A little more solid than the card it sits in, so thin lines and small labels keep a quiet ground.
 * - sheet: dialogs and bottom sheets, which sit on the dimmed page.
 * - chrome: the pinned header, the regime strip and the phone tab bar, which the page scrolls under.
 * The light theme holds sheets and chrome at 0.90: the near-black Signals card can pass under a white header,
 * and a dimmed page is dark under a white sheet; at less than about 0.89 the grey label text drops under 4.5:1.
 */
export const GLASS_FLOORS: Record<GlassTheme, { surface: number; chart: number; sheet: number; chrome: number }> = {
  dark: { surface: 0.55, chart: 0.68, sheet: 0.72, chrome: 0.82 },
  light: { surface: 0.55, chart: 0.68, sheet: 0.9, chrome: 0.9 },
};

/** Blur behind pinned surfaces, in px: wider the clearer the glass. */
export const GLASS_BLUR_PX = { solid: 12, clear: 26 } as const;

/** A saved or typed value as a number from 0 to 1; anything else is the default. */
export function clampGlass(x: unknown): number {
  const n = typeof x === "number" ? x : typeof x === "string" && x.trim() !== "" ? Number(x) : NaN;
  if (!Number.isFinite(n)) return GLASS_DEFAULT;
  return Math.min(1, Math.max(0, n));
}

export interface GlassAlphas { surface: number; chart: number; sheet: number; chrome: number; blurPx: number }

/** The alphas for a slider value. Straight lines from the floor (at 0) to 1 (at 1). */
export function glassAlphas(value: number, theme: GlassTheme = "dark"): GlassAlphas {
  const v = clampGlass(value);
  const f = GLASS_FLOORS[theme];
  const at = (floor: number) => floor + (1 - floor) * v;
  return {
    surface: at(f.surface), chart: at(f.chart), sheet: at(f.sheet), chrome: at(f.chrome),
    blurPx: GLASS_BLUR_PX.clear + (GLASS_BLUR_PX.solid - GLASS_BLUR_PX.clear) * v,
  };
}

/**
 * A chart sits inside a card, so its plate is drawn over the card's own fill. This is the plate's alpha that
 * makes the two together equal the chart alpha. Both lines reach 1 at Solid, so the answer does not depend on
 * the slider: 1 - (1 - chart floor) / (1 - surface floor).
 */
export function chartPlateAlpha(theme: GlassTheme = "dark"): number {
  const f = GLASS_FLOORS[theme];
  return 1 - (1 - f.chart) / (1 - f.surface);
}

/** The name shown beside the number in Settings. */
export function glassLevelName(value: number): "Solid" | "Frosted" | "Clear" {
  const v = clampGlass(value);
  return v >= 0.75 ? "Solid" : v >= 0.25 ? "Frosted" : "Clear";
}

/** The number shown in Settings: how see-through, 0 (Solid) to 100 (Clear). */
export function glassSeeThroughPct(value: number): number {
  return Math.round((1 - clampGlass(value)) * 100);
}

// ── The backdrop ────────────────────────────────────────────────────────────────────────────────────────
// Slow colour pools behind the whole app. The mood follows the read the strip above every tab already has
// (/api/regime/headline, inputs.gexRegime; shared/stripRead.ts): dealer hedging leaning with moves is the
// "bigger swings" side, leaning against them the calmer side. Red is kept for falling prices and warnings,
// so warm is amber and ember, calm is blue and teal.

export type GlassMood = "warm" | "calm" | "neutral";

export function glassMood(gexRegime: string | null | undefined): GlassMood {
  return gexRegime === "short_gamma" ? "warm" : gexRegime === "long_gamma" ? "calm" : "neutral";
}

export type Rgb = readonly [number, number, number];
export interface BackdropPool { color: Rgb; opacity: number }

/**
 * Three pools per mood. The opacities are low on purpose: some text sits straight on the page with no card
 * under it, so the backdrop itself has to hold 4.5:1 for the grey label text even where all three pools
 * meet (the test stacks all three at full strength, which the blurred edges never reach). The tightest case
 * is the navy theme's blue accent text, which is dimmer than its grey label text.
 * Neutral (side not read) is the same amber and ember, dimmer.
 */
export const BACKDROP_POOLS: Record<GlassTheme, Record<GlassMood, readonly [BackdropPool, BackdropPool, BackdropPool]>> = {
  dark: {
    warm: [{ color: [255, 162, 0], opacity: 0.09 }, { color: [214, 84, 10], opacity: 0.16 }, { color: [255, 196, 60], opacity: 0.03 }],
    calm: [{ color: [47, 123, 255], opacity: 0.13 }, { color: [18, 181, 165], opacity: 0.09 }, { color: [110, 168, 255], opacity: 0.04 }],
    neutral: [{ color: [255, 162, 0], opacity: 0.06 }, { color: [214, 84, 10], opacity: 0.1 }, { color: [255, 196, 60], opacity: 0.02 }],
  },
  light: {
    warm: [{ color: [255, 162, 0], opacity: 0.14 }, { color: [214, 84, 10], opacity: 0.06 }, { color: [255, 196, 60], opacity: 0.08 }],
    calm: [{ color: [47, 123, 255], opacity: 0.08 }, { color: [18, 181, 165], opacity: 0.07 }, { color: [110, 168, 255], opacity: 0.07 }],
    neutral: [{ color: [255, 162, 0], opacity: 0.09 }, { color: [214, 84, 10], opacity: 0.04 }, { color: [255, 196, 60], opacity: 0.05 }],
  },
};

// ── Contrast, computed ──────────────────────────────────────────────────────────────────────────────────
// WCAG 2.x relative luminance and contrast ratio; "over" is ordinary source-over blending in sRGB, which is
// what the browser does with a translucent background.

export function relLuminance([r, g, b]: Rgb): number {
  const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function contrastRatio(a: Rgb, b: Rgb): number {
  const x = relLuminance(a), y = relLuminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

export function over(top: Rgb, alpha: number, under: Rgb): Rgb {
  return [top[0] * alpha + under[0] * (1 - alpha), top[1] * alpha + under[1] * (1 - alpha), top[2] * alpha + under[2] * (1 - alpha)];
}

/** "219 57% 9%" (the form the theme tokens are written in) as 0-255 channels. */
export function hslTokenToRgb(token: string): Rgb {
  const m = token.trim().match(/^(-?[\d.]+)\s+([\d.]+)%\s+([\d.]+)%$/);
  if (!m) throw new Error(`not an "h s% l%" token: ${token}`);
  const h = Number(m[1]), s = Number(m[2]) / 100, l = Number(m[3]) / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

/** The strongest colour the backdrop can show on a page of this colour: all three pools stacked at full strength. */
export function backdropPeak(page: Rgb, theme: GlassTheme, mood: GlassMood): Rgb {
  let c: Rgb = page;
  for (const p of BACKDROP_POOLS[theme][mood]) c = over(p.color, p.opacity, c);
  return c;
}

export const rgbCss = (c: Rgb) => `rgb(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])})`;
