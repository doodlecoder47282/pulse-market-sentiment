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

/** "light" holds the light theme's numbers, which are also the stylesheet's base values. The light theme itself stays solid
 *  (ThemeContext sets data-glass="solid" there, index.css holds --bc-glass at 1). */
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

/**
 * Tinted boxes (bg-amber-500/20 and the like, Badges and Buttons with a tint included) add light under their text,
 * so under each one sits exactly what was under it before the glass: the card colour inside a card, the page colour
 * elsewhere (index.css, "Tinted boxes"). This is that layer's alpha at Clear: opaque, so a tinted box reads exactly
 * as it did at Solid. TINT_MAX is the strongest tint the app uses on a box that holds text.
 */
export const TINT_UNDERLAY_FLOOR: Record<GlassTheme, number> = { dark: 1, light: 1 };
export const TINT_MAX = 0.2;
/**
 * A box in a dark surface colour (bg-muted/20, bg-card/40, bg-black/30) that holds no card gets a plate under it
 * (index.css, "--bc-a-well"): at the card alpha in the dark themes, opaque in the light theme, where the pools are
 * darker than the page and those colours were made for the dark themes.
 */
export const WELL_UNDERLAY_FLOOR: Record<GlassTheme, number> = { dark: 0.55, light: 1 };
export function tintUnderlayAlpha(value: number, theme: GlassTheme = "dark"): number {
  const f = TINT_UNDERLAY_FLOOR[theme];
  return f + (1 - f) * clampGlass(value);
}

/** The Models path chart keeps the ground its dimmed label colours were checked against (#030712). */
export const MODEL_CHART_GROUND: { color: Rgb; floor: number } = { color: [3, 7, 18], floor: 0.92 };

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

/** Each pool is drawn once on a canvas this many pixels square and stretched by CSS (128 x 128 x 4 bytes = 64 KB). */
export const BACKDROP_POOL_PX = 128;

/**
 * Three pools per mood: a faint wash, not a light (owner, 2026-12-07, on his iPhone: "the liquid glass has to be clean
 * like APPLE", "subtle tint": mostly neutral dark glass with a faint warm or cool wash that follows the read).
 * About a quarter to a third of the first palette's colour strength (the shift a pool makes on the page, red minus blue,
 * tests/quant/liquid-glass.test.ts), at lower saturation: amber at 55 to 59% saturation rather than a pure ember, a
 * slate blue rather than a pure deep blue. Warm stays amber (never red), calm stays blue and teal; the near-black page
 * dominates. No text sits straight on the backdrop (index.css, "loose text"), and the test stacks all three pools at full
 * strength (which the soft edges never reach) under every surface to prove the text contrast.
 * Neutral (side not read) is the warm palette at half strength.
 */
export const BACKDROP_POOLS: Record<GlassTheme, Record<GlassMood, readonly [BackdropPool, BackdropPool, BackdropPool]>> = {
  dark: {
    warm: [{ color: [206, 142, 70], opacity: 0.24 }, { color: [214, 160, 96], opacity: 0.08 }, { color: [200, 132, 66], opacity: 0.09 }],
    calm: [{ color: [64, 112, 210], opacity: 0.26 }, { color: [48, 140, 150], opacity: 0.08 }, { color: [72, 124, 214], opacity: 0.09 }],
    neutral: [{ color: [206, 142, 70], opacity: 0.12 }, { color: [214, 160, 96], opacity: 0.04 }, { color: [200, 132, 66], opacity: 0.045 }],
  },
  light: {
    warm: [{ color: [255, 150, 40], opacity: 0.32 }, { color: [255, 120, 50], opacity: 0.12 }, { color: [255, 190, 90], opacity: 0.16 }],
    calm: [{ color: [70, 140, 255], opacity: 0.24 }, { color: [40, 190, 180], opacity: 0.14 }, { color: [120, 175, 255], opacity: 0.14 }],
    neutral: [{ color: [255, 150, 40], opacity: 0.18 }, { color: [255, 120, 50], opacity: 0.08 }, { color: [255, 190, 90], opacity: 0.1 }],
  },
};

/**
 * The glass material on the outermost cards, in the dark themes on glass (index.css, "The material"). Nothing here sits
 * under text: the hairline is the border, the rim is a 1 px inset line along the top edge (inside the border, above the
 * card's padding), and the shadow falls outside the card. So the text contrast is the card fill's alone, as proved above.
 * - hairline: the border, white at this alpha (the card's own grey border at Solid).
 * - rim: the inner top highlight, white at this alpha, brightest along the top and fading round the corners.
 * - radiusPx: the corner radius of an outer shared card (12 px at Solid). Nested cards keep 12 px.
 * Real blur (backdrop-filter) stays off the cards: see index.css.
 */
export const GLASS_MATERIAL = { hairline: 0.08, rim: 0.07, radiusPx: 16 } as const;

/**
 * The blue accent text of the navy and graphite themes (--primary, 68% and 72% lightness) is dimmer than
 * their grey label text, so on glass it is lifted by up to this many points of lightness: none at Solid,
 * all of it at Clear.
 */
export const NAVY_ACCENT_LIFT_PCT = 6;
export const GRAPHITE_ACCENT_LIFT_PCT = 4;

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

// ── Opened sections and the edge light ──────────────────────────────────────────────────────────────────
// Owner, 2026-12-08: "the sides of tabs when open make it batcave spiffy", "clean like APPLE". An opened section (a "More
// detail" section, QuickDetails.tsx; a card's "Details", CardDetails.tsx; any <details> in the page) takes a smoked steel
// plate and a thin edge light along its sides, lit brighter along the top, so it shows where it starts and ends. Closed
// rows stay quiet. The section the reader is in (focus inside it) warms a little. A section inside an open section takes
// a lighter edge and no plate, so open sections never stack into muddy layers. Dark themes only (the light theme stays
// solid and plain). index.css, "Opened sections", repeats these numbers; tests/quant/liquid-glass-sections.test.ts
// fails if the two drift apart and proves the text contrast from them.

/**
 * The plate: dark steel at a fixed strength over whatever is already under the section (a card's fill, a plate, the page).
 * It only darkens: the steel is no lighter, in any channel, than any dark ground it can sit on (every dark theme's page,
 * card and backdrop, and the near-black Signals card, rgb(7 7 8)), so text that held 4.5:1 there still does. It is a
 * layer over the glass, so the slider drives it through what is under it: at Clear the wash shows through it. Glass only:
 * at Solid (and in the light theme) a section looks as it did before the glass.
 */
export const SECTION_PLATE = { steel: [5, 6, 8] as Rgb, smoke: 0.3 } as const;

/**
 * The edge light, as alphas of the edge colour at Subtle (the default strength): 1 px lines inside the section's edge.
 * Strength scales every one of them: 0 at Off, 1x at Subtle, 2x at Bold. `warm` is the factor for the section the reader
 * is in. `inner` is a section inside an open section: a quieter edge, no plate.
 * Nothing moves when a section opens: the edge goes `outsetPx` out to each side and the bottom gets `bottomPx` of room;
 * nothing is added above the toggle. None of it is under text, and none of it changes a text colour.
 */
export const SECTION_EDGE = {
  top: 0.36, side: 0.18, bottom: 0.12, warm: 1.5,
  inner: { top: 0.16, side: 0.1 },
  radiusPx: 12, innerRadiusPx: 10, outsetPx: 8, bottomPx: 8,
} as const;

export const EDGE_COLOUR_KEY = "batcave:edge-colour";
export const EDGE_STRENGTH_KEY = "batcave:edge-strength";
/** The backdrop's last mood, kept so "Follow the read" paints the right colour before the read loads. */
export const GLASS_MOOD_KEY = "batcave:glass-mood";

export type EdgeColourId = "amber" | "steel" | "blue" | "teal" | "read";
/**
 * The edge colours (Settings > Edge colour). Never red. "read" follows the backdrop's mood: amber on the warm side and when
 * the side is not read, blue-teal on the calm side. Each one is checked in tests/quant/liquid-glass-sections.test.ts: the
 * edge is visible on the plate at Subtle, never bright at Bold, and text and tinted chips next to it hold 4.5:1.
 * The same colour lights every glass rim: the opened sections, the outer cards' top edge and the phone tab bar.
 */
export const EDGE_COLOURS: ReadonlyArray<{ id: EdgeColourId; label: string; rgb: Rgb | null }> = [
  { id: "amber", label: "Amber", rgb: [255, 176, 64] },
  { id: "steel", label: "Steel", rgb: [200, 208, 220] },
  { id: "blue", label: "Blue", rgb: [96, 156, 255] },
  { id: "teal", label: "Teal", rgb: [64, 200, 190] },
  { id: "read", label: "Follow the read", rgb: null },
];
/** "Follow the read": the colour for each backdrop mood. */
export const EDGE_READ_COLOURS: Record<GlassMood, Rgb> = { warm: [255, 176, 64], neutral: [255, 176, 64], calm: [80, 168, 230] };
export const EDGE_COLOUR_DEFAULT: EdgeColourId = "amber";

/** Edge strength, 0 (Off) to 1 (Bold); Subtle is the default. */
export const EDGE_STRENGTH_DEFAULT = 0.5;
export const EDGE_STRENGTH_PRESETS: ReadonlyArray<{ id: "off" | "subtle" | "bold"; label: string; value: number }> = [
  { id: "off", label: "Off", value: 0 },
  { id: "subtle", label: "Subtle", value: EDGE_STRENGTH_DEFAULT },
  { id: "bold", label: "Bold", value: 1 },
];

/** A saved or typed edge colour; anything else is the default. */
export function clampEdgeColour(x: unknown): EdgeColourId {
  return typeof x === "string" && EDGE_COLOURS.some((c) => c.id === x) ? (x as EdgeColourId) : EDGE_COLOUR_DEFAULT;
}
/** A saved or typed strength as a number from 0 to 1; anything else is the default. */
export function clampEdgeStrength(x: unknown): number {
  const n = typeof x === "number" ? x : typeof x === "string" && x.trim() !== "" ? Number(x) : NaN;
  if (!Number.isFinite(n)) return EDGE_STRENGTH_DEFAULT;
  return Math.min(1, Math.max(0, n));
}
/**
 * Below this strength the edge is Off, the one threshold everywhere: Settings names it "Off", no rim is drawn (index.css:
 * html[data-edge-off] sets --bc-rim-k to 0) and a card's Details keeps its grey top line. ThemeContext and the script in
 * client/index.html set data-edge-off below it.
 */
export const EDGE_OFF_BELOW = 0.125;
/** True where the edge is Off (a saved or typed strength below EDGE_OFF_BELOW). */
export const edgeIsOff = (strength: number) => clampEdgeStrength(strength) < EDGE_OFF_BELOW;
/** The factor every edge alpha is multiplied by: 0 at Off, 1 at Subtle, 2 at Bold (index.css, --bc-rim-k). */
export const edgeFactor = (strength: number) => (edgeIsOff(strength) ? 0 : 2 * clampEdgeStrength(strength));
/** The name shown beside the strength slider. */
export function edgeStrengthName(strength: number): "Off" | "Subtle" | "Bold" {
  const s = clampEdgeStrength(strength);
  return edgeIsOff(s) ? "Off" : s < 0.75 ? "Subtle" : "Bold";
}
/** The colour an edge choice draws in a mood. */
export function edgeRgb(id: EdgeColourId, mood: GlassMood = "neutral"): Rgb {
  return EDGE_COLOURS.find((c) => c.id === id)?.rgb ?? EDGE_READ_COLOURS[mood];
}
