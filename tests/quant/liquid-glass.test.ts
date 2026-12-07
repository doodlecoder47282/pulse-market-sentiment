// Liquid glass (shared/glass.ts and the "Batcave liquid glass" block in client/src/index.css): what must stay true.
// The contrast figures are computed from the theme tokens in index.css and the numbers in shared/glass.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  BACKDROP_POOLS, GLASS_BLUR_PX, GLASS_DEFAULT, GLASS_FLOORS, GLASS_PRESETS, GLASS_STORAGE_KEY,
  backdropPeak, chartPlateAlpha, clampGlass, contrastRatio, glassAlphas, glassLevelName, glassMood, glassSeeThroughPct,
  hslTokenToRgb, over, relLuminance, tintUnderlayAlpha, BACKDROP_POOL_PX, GRAPHITE_ACCENT_LIFT_PCT, MODEL_CHART_GROUND, NAVY_ACCENT_LIFT_PCT, LIGHT_ACCENT_DROP_PCT, TINT_MAX, TINT_UNDERLAY_FLOOR,
  type GlassMood, type Rgb,
} from "../../shared/glass";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const css = read("client/src/index.css");
const glassCss = css.slice(css.indexOf("Batcave liquid glass"));
const block = (from: string, within = css) => { const a = within.indexOf(from); assert.ok(a >= 0, from); return within.slice(a, within.indexOf("\n}", a)); };
const tokens = (b: string) => new Map([...b.matchAll(/^\s+(--[a-z0-9-]+): ([^;]+);/gm)].map((m) => [m[1], m[2]] as [string, string]));

const MOODS: GlassMood[] = ["warm", "calm", "neutral"];
const STEPS = Array.from({ length: 101 }, (_, i) => i / 100);
const AA = 4.5;

// The four background styles of the dark theme and the light theme, straight from the stylesheet.
const darkBase = tokens(block("\n.dark {"));
const themeTokens = (sel: string | null) => {
  const t = sel ? tokens(block(sel)) : new Map<string, string>();
  const get = (k: string) => hslTokenToRgb(t.get(k) ?? darkBase.get(k)!);
  return { page: get("--background"), card: get("--card"), body: get("--foreground"), muted: get("--muted-foreground"), primary: get("--primary") };
};
const DARK = {
  navy: themeTokens('\n.dark[data-bg="navy"], .dark[data-bg="navy-glow"] {'),
  graphite: themeTokens('\n.dark[data-bg="graphite"] {'),
  black: themeTokens(null),
};
const lightTok = tokens(block("\n:root {"));
const LIGHT = { page: hslTokenToRgb(lightTok.get("--background")!), card: hslTokenToRgb(lightTok.get("--card")!), body: hslTokenToRgb(lightTok.get("--foreground")!), muted: hslTokenToRgb(lightTok.get("--muted-foreground")!) };

// Amber text in the dark themes: Tailwind amber-500 (the dimmest amber the app sets as text) and the Signals amber.
const AMBER_500: Rgb = [245, 158, 11];
const SIGNALS_AMBER: Rgb = [255, 179, 0];
// What can pass under the pinned header: the brightest large block in the dark themes is the Signals amber bar
// (.bc-bar, #FFB300); the darkest in the light theme is the near-black Signals card (.bc-surface, #070708).
const AMBER_BAR: Rgb = [255, 179, 0];
const SIGNALS_CARD: Rgb = [7, 7, 8];
// Dialogs and sheets sit on the page dimmed by an 80% black scrim (ui/dialog.tsx, ui/sheet.tsx: bg-black/80).
const scrimmed = (c: Rgb) => over([0, 0, 0], 0.8, c);

test("the slider value: clamped, Frosted by default, three presets, a name and a number for the preview", () => {
  assert.equal(GLASS_STORAGE_KEY, "batcave:glass");
  assert.equal(GLASS_DEFAULT, 0.5);
  assert.deepEqual(GLASS_PRESETS.map((p) => [p.id, p.label, p.value]), [["solid", "Solid", 1], ["frosted", "Frosted", 0.5], ["clear", "Clear", 0]]);
  for (const junk of [null, undefined, "", "  ", "abc", NaN, Infinity, {}, []]) assert.equal(clampGlass(junk), GLASS_DEFAULT, String(junk));
  assert.equal(clampGlass("0.25"), 0.25);
  assert.equal(clampGlass(-3), 0);
  assert.equal(clampGlass(7), 1);
  assert.deepEqual(GLASS_PRESETS.map((p) => glassLevelName(p.value)), ["Solid", "Frosted", "Clear"]);
  assert.deepEqual(GLASS_PRESETS.map((p) => glassSeeThroughPct(p.value)), [0, 50, 100]);
});

test("alphas: every surface is opaque at Solid, at its floor at Clear, and never below the floor in between", () => {
  for (const theme of ["dark", "light"] as const) {
    const f = GLASS_FLOORS[theme];
    assert.deepEqual(glassAlphas(1, theme), { surface: 1, chart: 1, sheet: 1, chrome: 1, blurPx: GLASS_BLUR_PX.solid });
    const clear = glassAlphas(0, theme);
    assert.deepEqual([clear.surface, clear.chart, clear.sheet, clear.chrome, clear.blurPx], [f.surface, f.chart, f.sheet, f.chrome, GLASS_BLUR_PX.clear]);
    let prev = clear;
    for (const v of STEPS) {
      const a = glassAlphas(v, theme);
      for (const k of ["surface", "chart", "sheet", "chrome"] as const) {
        assert.ok(a[k] >= f[k] - 1e-12 && a[k] <= 1 + 1e-12, `${theme} ${k} at ${v}`);
        assert.ok(a[k] >= prev[k] - 1e-12, `${theme} ${k} rises with the value`);
      }
      assert.ok(a.chart >= a.surface, "a chart is never clearer than the card it sits in");
      // The chart plate over the card's fill is exactly the chart alpha.
      assert.ok(Math.abs(1 - (1 - a.surface) * (1 - chartPlateAlpha(theme)) - a.chart) < 1e-9, `plate at ${v}`);
      prev = a;
    }
    assert.ok(f.surface >= 0.55 && f.chart > f.surface, "no surface under 0.55; charts a little more solid");
  }
  assert.deepEqual(GLASS_FLOORS.dark, { surface: 0.55, chart: 0.68, sheet: 0.72, chrome: 0.82 });
  assert.deepEqual(GLASS_FLOORS.light, { surface: 0.55, chart: 0.68, sheet: 0.9, chrome: 0.9 });
  const frosted = glassAlphas(GLASS_DEFAULT, "dark");
  assert.deepEqual([frosted.surface, frosted.chart, frosted.sheet, frosted.chrome, frosted.blurPx].map((x) => x.toFixed(3)), ["0.775", "0.840", "0.860", "0.910", "19.000"]);
});

test("the stylesheet carries the same floors, default and formulas as shared/glass.ts", () => {
  const light = tokens(block("\n:root {\n  --bc-glass:", glassCss));
  const dark = tokens(block("\n.dark {\n  --bc-f-sheet", glassCss));
  assert.equal(Number(light.get("--bc-glass")), GLASS_DEFAULT);
  for (const k of ["surface", "chart", "sheet", "chrome"] as const) {
    assert.equal(Number(light.get(`--bc-f-${k}`)), GLASS_FLOORS.light[k], `light ${k}`);
    assert.equal(Number(dark.get(`--bc-f-${k}`) ?? light.get(`--bc-f-${k}`)), GLASS_FLOORS.dark[k], `dark ${k}`);
    assert.ok(glassCss.includes(`--bc-a-${k}: calc(var(--bc-f-${k}) + (1 - var(--bc-f-${k})) * var(--bc-glass));`), `formula ${k}`);
  }
  assert.ok(glassCss.includes("--bc-chart-plate: calc(1 - (1 - var(--bc-f-chart)) / (1 - var(--bc-f-surface)));"));
  assert.equal(Number(light.get("--bc-f-tint")), TINT_UNDERLAY_FLOOR.light);
  assert.equal(Number(dark.get("--bc-f-tint")), TINT_UNDERLAY_FLOOR.dark);
  assert.ok(glassCss.includes("--bc-a-tint: calc(var(--bc-f-tint) + (1 - var(--bc-f-tint)) * var(--bc-glass));"));
  assert.ok(glassCss.includes(`--bc-glass-blur: calc(${GLASS_BLUR_PX.clear}px - ${GLASS_BLUR_PX.clear - GLASS_BLUR_PX.solid}px * var(--bc-glass));`));
  assert.ok(glassCss.includes("--bc-glass-bg: hsl(var(--card) / var(--bc-a-surface));"));
  assert.match(glassCss, /--bc-glass-border: hsl\(var\(--foreground\) \/ 0\.1\);/);
});

// The navy-glow background style paints two soft blue lights on <body>, above the backdrop.
const NAVY_GLOW: [Rgb, number][] = [[hslTokenToRgb("217 70% 22%"), 0.55], [hslTokenToRgb("205 70% 20%"), 0.3]];
const withGlow = (c: Rgb) => NAVY_GLOW.reduce<Rgb>((u, [g, a]) => over(g, a, u), c);

// Tinted boxes: the strongest tint in use on a box that holds text is /20 (bg-amber-500/20, bg-rose-500/20;
// bg-emerald-500/15 is the commonest). Each tint with the text colours the app puts on it. Every pair below
// holds 4.5:1 on a plain opaque card (checked in the test), so a failure here is the glass, not the pairing.
const TINTS: { name: string; tint: Rgb; text: [string, Rgb][] }[] = [
  { name: "amber", tint: [245, 158, 11], text: [["amber-400", [251, 191, 36]], ["amber-500", [245, 158, 11]]] },
  { name: "emerald", tint: [16, 185, 129], text: [["emerald-400", [52, 211, 153]]] },
  { name: "rose", tint: [244, 63, 94], text: [["rose-400", [251, 113, 133]]] },
];
// A dimmed level name on the Models path chart (shared/modelLead.ts, dimLabelColor): the dimmest it can be is
// 4.7:1 against #030712. This is a grey of exactly that luminance.
const dimLabelLum = 4.7 * (relLuminance(MODEL_CHART_GROUND.color) + 0.05) - 0.05;
const ratioForLum = (textLum: number, bg: Rgb) => { const b = relLuminance(bg); return (Math.max(textLum, b) + 0.05) / (Math.min(textLum, b) + 0.05); };

test("dark themes: body, muted, accent and amber text hold 4.5:1 at every slider position, over the strongest backdrop, in every mood, tinted boxes included", () => {
  let worst = { ratio: Infinity, where: "" };
  let worstTint = { ratio: Infinity, where: "" };
  const check = (ratio: number, where: string, tinted = false) => {
    if (ratio < worst.ratio) worst = { ratio, where };
    if (tinted && ratio < worstTint.ratio) worstTint = { ratio, where };
    assert.ok(ratio >= AA, `${where}: ${ratio.toFixed(2)}`);
  };
  assert.ok(glassCss.includes(`--primary: 217 100% calc(68% + ${NAVY_ACCENT_LIFT_PCT}% * (1 - var(--bc-glass)));`), "the navy accent lift");
  assert.equal(TINT_MAX, 0.2);
  for (const [name, t] of Object.entries(DARK)) {
    const mutedBg = hslTokenToRgb((name === "black" ? darkBase : tokens(block(name === "navy" ? '\n.dark[data-bg="navy"], .dark[data-bg="navy-glow"] {' : '\n.dark[data-bg="graphite"] {'))).get("--muted")!);
    for (const tb of TINTS) for (const [tn, text] of [["muted", t.muted], ["body", t.body], ...tb.text] as [string, Rgb][]) {
      assert.ok(contrastRatio(text, over(tb.tint, TINT_MAX, t.card)) >= AA, `${name}: ${tn} on ${tb.name}/20 on an opaque card (the look before glass)`);
    }
    for (const mood of MOODS) {
      const peaks: [string, Rgb][] = [["", backdropPeak(t.page, "dark", mood)]];
      if (name === "navy") peaks.push([" (navy glow)", withGlow(peaks[0][1])], [" (navy glow, no pool)", withGlow(t.page)]);
      for (const [pn, peak] of peaks) for (const v of STEPS) {
        const a = glassAlphas(v, "dark");
        const primary = name === "navy" ? hslTokenToRgb(`217 100% ${68 + NAVY_ACCENT_LIFT_PCT * (1 - v)}%`) : name === "graphite" ? hslTokenToRgb(`216 100% ${72 + GRAPHITE_ACCENT_LIFT_PCT * (1 - v)}%`) : t.primary;
        const texts: [string, Rgb][] = [["body", t.body], ["muted", t.muted], ["amber-500", AMBER_500], ["signals amber", SIGNALS_AMBER], ["accent", primary]];
        for (const [tn, text] of texts) {
          const w = `${name} ${mood}${pn} ${tn}`;
          check(contrastRatio(text, over(t.card, a.surface, peak)), `${w} on a card at ${v}`);
          // A card inside a card: 30% of the page colour over the outer card.
          check(contrastRatio(text, over(t.page, 0.3, over(t.card, a.surface, peak))), `${w} on a card inside a card at ${v}`);
          // Loose text: a plate of the page colour at the card alpha (index.css, "Loose text").
          check(contrastRatio(text, over(t.page, a.surface, peak)), `${w} on a plate at ${v}`);
          check(contrastRatio(text, over(t.card, a.chart, peak)), `${w} on a chart at ${v}`);
          check(contrastRatio(text, over(mutedBg, a.chrome, peak)), `${w} on the desktop tab row at ${v}`);
          check(contrastRatio(text, over(t.page, a.chrome, peak)), `${w} on the header over the backdrop at ${v}`);
          check(contrastRatio(text, over(t.page, a.chrome, AMBER_BAR)), `${w} on the header over the amber bar at ${v}`);
          check(contrastRatio(text, over(t.page, a.sheet, scrimmed([255, 255, 255]))), `${w} on a sheet over a dimmed white page at ${v}`);
        }
        // Tinted boxes: the tint, over the card's fill (when in a card), over the underlay of the page colour, over the backdrop.
        const under = over(t.page, tintUnderlayAlpha(v, "dark"), peak);
        for (const tb of TINTS) for (const [tn, text] of [["muted", t.muted], ["body", t.body], ...tb.text] as [string, Rgb][]) {
          const w = `${name} ${mood}${pn} ${tn} on a ${tb.name}/20 box`;
          check(contrastRatio(text, over(tb.tint, TINT_MAX, over(t.card, a.surface, under))), `${w} inside a card at ${v}`, true);
          check(contrastRatio(text, over(tb.tint, TINT_MAX, under)), `${w} loose on the page at ${v}`, true);
          check(contrastRatio(text, over(tb.tint, TINT_MAX, over(t.page, a.sheet, scrimmed([255, 255, 255])))), `${w} in a dialog at ${v}`, true);
        }
        // The Models path chart keeps its own ground under the dimmed level names.
        const ground = over(MODEL_CHART_GROUND.color, MODEL_CHART_GROUND.floor + (1 - MODEL_CHART_GROUND.floor) * v, over(t.card, a.surface, peak));
        check(ratioForLum(dimLabelLum, ground), `${name} ${mood}${pn} a dimmed level name on the Models path chart at ${v}`);
      }
    }
  }
  // The figures quoted in docs/MASTER_FIX_LIST.md and the PR. Update both if the palette or a floor changes.
  assert.equal(`${worst.ratio.toFixed(2)} ${worst.where}`, "4.60 graphite calm a dimmed level name on the Models path chart at 0");
  assert.equal(`${worstTint.ratio.toFixed(2)} ${worstTint.where}`, "4.80 black warm muted on a amber/20 box in a dialog at 0");
  // The pools are strong: where all three meet, a card at Clear is visibly the mood's colour, not the card's.
  for (const [name, t] of Object.entries(DARK)) {
    const warm = over(t.card, GLASS_FLOORS.dark.surface, backdropPeak(t.page, "dark", "warm"));
    const calm = over(t.card, GLASS_FLOORS.dark.surface, backdropPeak(t.page, "dark", "calm"));
    assert.ok((warm[0] - warm[2]) - (t.card[0] - t.card[2]) >= 60, `${name}: a card at Clear is at least 60 warmer (red minus blue) than at Solid`);
    assert.ok((calm[2] - calm[0]) - (t.card[2] - t.card[0]) >= 35, `${name}: a card at Clear is at least 35 bluer than at Solid`);
  }
});

test("light theme: the same cases; grey, body and dark amber text hold 4.5:1, and the amber accent is never worse than it was on a solid white card", () => {
  let worst = { ratio: Infinity, where: "" };
  const check = (ratio: number, where: string) => {
    if (ratio < worst.ratio) worst = { ratio, where };
    assert.ok(ratio >= AA, `${where}: ${ratio.toFixed(2)}`);
  };
  // Light-theme amber text is amber-800 (index.css sets it on the strip; #92400e). The theme's own accent,
  // hsl(38 92% 50%), is about 2:1 on white before any glass: it cannot be held to 4.5, so it is held to what
  // it was on an opaque card (no step may lose more than 5% of that).
  const AMBER_800: Rgb = [146, 64, 14];
  const accent = hslTokenToRgb(lightTok.get("--primary")!);
  const accentSolid = contrastRatio(accent, LIGHT.card);
  assert.ok(accentSolid < AA, "the light accent is under 4.5:1 on an opaque card today");
  let accentWorst = Infinity;
  const lightTints: { name: string; tint: Rgb }[] = TINTS.map((t) => ({ name: t.name, tint: t.tint }));
  for (const mood of MOODS) {
    const peak = backdropPeak(LIGHT.page, "light", mood);
    for (const v of STEPS) {
      const a = glassAlphas(v, "light");
      const under = over(LIGHT.page, tintUnderlayAlpha(v, "light"), peak);
      const grounds: [string, Rgb][] = [
        ["on a card", over(LIGHT.card, a.surface, peak)],
        ["on a card inside a card", over(LIGHT.page, 0.3, over(LIGHT.card, a.surface, peak))],
        ["on a plate", over(LIGHT.page, a.surface, peak)],
        ["on a chart", over(LIGHT.card, a.chart, peak)],
        ["on the header over the backdrop", over(LIGHT.page, a.chrome, peak)],
        ["on the header over the near-black Signals card", over(LIGHT.page, a.chrome, SIGNALS_CARD)],
        ["on a sheet over a dimmed black page", over(LIGHT.page, a.sheet, scrimmed([0, 0, 0]))],
        ...lightTints.flatMap((tb): [string, Rgb][] => [
          [`on a ${tb.name}/20 box inside a card`, over(tb.tint, TINT_MAX, over(LIGHT.card, a.surface, under))],
          [`on a ${tb.name}/20 box loose on the page`, over(tb.tint, TINT_MAX, under)],
        ]),
      ];
      for (const [gn, bg] of grounds) {
        for (const [tn, text] of [["body", LIGHT.body], ["muted", LIGHT.muted], ["amber-800", AMBER_800]] as [string, Rgb][]) {
          // Grey text on a /20 tint is under 4.5:1 on an opaque white card already (the tint, not the glass);
          // there it is held to what it was.
          const solidRef = gn.includes("/20") ? contrastRatio(text, over(lightTints.find((x) => gn.includes(x.name))!.tint, TINT_MAX, LIGHT.card)) : Infinity;
          if (solidRef < AA) assert.ok(contrastRatio(text, bg) >= solidRef * 0.95, `${mood} ${tn} ${gn} at ${v}: ${contrastRatio(text, bg).toFixed(2)} against ${solidRef.toFixed(2)} on an opaque card`);
          else check(contrastRatio(text, bg), `${mood} ${tn} ${gn} at ${v}`);
        }
        // The accent is darkened on glass (LIGHT_ACCENT_DROP_PCT at Clear, nothing at Solid).
        const accentAt = hslTokenToRgb(`38 92% ${50 - LIGHT_ACCENT_DROP_PCT * (1 - v)}%`);
        if (!gn.includes("/20") && !gn.includes("Signals card") && !gn.includes("dimmed")) accentWorst = Math.min(accentWorst, contrastRatio(accentAt, bg));
      }
    }
  }
  assert.equal(lightTok.get("--primary"), "38 92% 50%");
  assert.ok(glassCss.includes(`html:not(.dark) {\n  --primary: 38 92% calc(50% - ${LIGHT_ACCENT_DROP_PCT}% * (1 - var(--bc-glass)));`), "the light accent drop");
  assert.ok(accentWorst >= accentSolid * 0.95, `the amber accent: ${accentWorst.toFixed(2)} at worst against ${accentSolid.toFixed(2)} on an opaque card`);
  assert.equal(`${worst.ratio.toFixed(2)} ${worst.where}`, "4.58 warm muted on a emerald/20 box inside a card at 1");
});

test("the backdrop follows the read: warm is amber and ember, calm is blue and teal, and red is never used", () => {
  assert.equal(glassMood("short_gamma"), "warm");
  assert.equal(glassMood("long_gamma"), "calm");
  for (const x of ["unknown", "", null, undefined, "neutral"]) assert.equal(glassMood(x), "neutral");
  const hue = ([r, g, b]: Rgb) => {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return (h * 60 + 360) % 360;
  };
  for (const theme of ["dark", "light"] as const) {
    for (const mood of ["warm", "neutral"] as const) for (const p of BACKDROP_POOLS[theme][mood]) {
      assert.ok(hue(p.color) >= 20 && hue(p.color) <= 50, `${theme} ${mood} hue ${hue(p.color).toFixed(0)} is amber to ember, not red`);
    }
    for (const p of BACKDROP_POOLS[theme].calm) assert.ok(hue(p.color) >= 160 && hue(p.color) <= 230, `${theme} calm hue ${hue(p.color).toFixed(0)} is teal to blue`);
    // Neutral (side not read) is the warm palette, dimmer.
    BACKDROP_POOLS[theme].neutral.forEach((p, i) => {
      assert.deepEqual(p.color, BACKDROP_POOLS[theme].warm[i].color);
      assert.ok(p.opacity < BACKDROP_POOLS[theme].warm[i].opacity);
    });
  }
  assert.ok(relLuminance(backdropPeak(DARK.navy.page, "dark", "warm")) > 10 * relLuminance(DARK.navy.page), "the pools are visible");
});

test("the backdrop is one fixed layer that takes no taps, drifts slowly on transform only, costs kilobytes, and stops when asked", () => {
  const b = block("\n.bc-backdrop {", glassCss);
  for (const d of ["position: fixed;", "inset: 0;", "z-index: -1;", "overflow: hidden;", "pointer-events: none;"]) assert.ok(b.includes(d), d);
  const drifts = [...glassCss.matchAll(/\.bc-backdrop-pool--[abc] \{[^}]*animation: bc-pool-[abc] (\d+)s ease-in-out infinite;/g)].map((m) => Number(m[1]));
  assert.equal(drifts.length, 3);
  for (const s of drifts) assert.ok(s >= 15, `${s}s per cycle`);
  const frames = [...glassCss.matchAll(/@keyframes bc-pool-[abc] \{(.*)\}/g)];
  assert.equal(frames.length, 3);
  for (const f of frames) {
    const props = [...f[1].matchAll(/\{\s*([a-z-]+):/g)].map((m) => m[1]);
    assert.ok(props.length > 0 && props.every((p) => p === "transform"), `only transform is animated: ${props.join(",")}`);
  }
  assert.match(glassCss, /\.bc-backdrop\[data-paused="true"\] \.bc-backdrop-pool \{ animation-play-state: paused; \}/);
  assert.match(glassCss, /@media \(prefers-reduced-motion: reduce\) \{\s*\.bc-backdrop-pool \{ animation: none; \}/);
  // Each pool is a small canvas stretched by CSS: 128 x 128 x 4 bytes, whatever the screen. No mask, no
  // filter and no permanent will-change on a screen-sized element.
  assert.equal(BACKDROP_POOL_PX, 128);
  assert.ok(3 * BACKDROP_POOL_PX * BACKDROP_POOL_PX * 4 <= 200 * 1024, "all three pools in under 200 KB of texture");
  const poolCss = glassCss.slice(glassCss.indexOf("\n.bc-backdrop {"), glassCss.indexOf("/* Settings > Liquid glass"));
  for (const costly of ["will-change", "mask-image", "filter:", "blur("]) assert.ok(!poolCss.includes(costly), `the backdrop uses no ${costly}`);
  const comp = read("client/src/components/GlassBackdrop.tsx");
  assert.match(comp, /className="bc-backdrop" aria-hidden="true"/);
  assert.match(comp, /<canvas\n\s+key=\{POOL_CLASS\[i\]\}/);
  assert.match(comp, /width=\{BACKDROP_POOL_PX\}\n\s+height=\{BACKDROP_POOL_PX\}/);
  assert.match(comp, /document\.addEventListener\("visibilitychange", onVis\)/);
  // It also stops while anything scrolls (a capture listener sees inner scrollers too) and resumes 400 ms after the last
  // scroll event, set on the element directly so a scroll never re-renders React.
  assert.match(comp, /document\.addEventListener\("scroll", onScroll, \{ capture: true, passive: true \}\)/);
  assert.match(comp, /export const SCROLL_RESUME_MS = 400;/);
  assert.match(comp, /root\.current\?\.setAttribute\("data-paused", hidden \|\| scrolling \? "true" : "false"\)/);
  assert.ok(!/useState/.test(comp), "no React state changes on scroll");
  assert.match(comp, /BACKDROP_POOLS\[theme\]\[mood\]/, "colours and strengths come from shared/glass.ts");
  assert.match(comp, /queryKey: \["\/api\/regime\/headline"\]/, "the strip's own cached read");
  assert.ok(!/refetchInterval/.test(comp), "the strip does the polling; the backdrop adds no request");
  assert.ok(!/#[0-9A-Fa-f]{6}/.test(poolCss), "no colour is hard-coded in the stylesheet");
  assert.match(read("client/src/pages/dashboard.tsx"), /<GlassBackdrop \/>/);
  // The page colour is painted on <html>; what sits between it and the cards is see-through.
  assert.match(glassCss, /\nbody, #root, \.batcave-shell \{ background-color: transparent; \}/);
});

test("Solid is the look before the glass: no backdrop, no plates, no underlays, no blur, the old border", () => {
  const NS = 'html:not([data-glass="solid"])';
  assert.match(glassCss, /\nhtml\[data-glass="solid"\] \.bc-backdrop \{ display: none; \}/);
  assert.match(glassCss, /\nhtml\[data-glass="solid"\] \{ --bc-chart-plate: 0; \}/);
  // Every rule that draws something new is scoped to "not solid".
  const layer = glassCss.slice(glassCss.indexOf("@layer components {"));
  const inner = (sel: string) => { const i = layer.indexOf(sel); assert.ok(i >= 0, sel); return layer.slice(i, layer.indexOf("\n  }", i)); };
  assert.ok(layer.includes(`  :where(${NS}) .bc-glass {\n    transition: background-color 200ms ease-out, border-color 200ms ease-out;\n    border-color: var(--bc-glass-border);\n    -webkit-backdrop-filter: blur(var(--bc-glass-blur)) saturate(150%);\n    backdrop-filter: blur(var(--bc-glass-blur)) saturate(150%);`), "blur, the glass border and the ease");
  assert.ok(!/\n\s+border-color:|backdrop-filter|box-shadow|transition/.test(inner("\n  .bc-glass {")), "the unscoped .bc-glass rule sets only the fill");
  for (const sel of ["\n  .bc-glass-card {", "\n  .bc-glass-strip {"]) assert.ok(!/transition|box-shadow/.test(inner(sel)), `${sel.trim()} sets only the fill at Solid`);
  // At Solid the press is main's (scale, 120 ms); the brightness and the 180 ms ease-out are glass only. The chart
  // plate's radius too. The pinned bars at Solid are main's (header 80% and blurred from 768 px, the phone bar 95%/80%).
  assert.match(css, /\[role="tab"\]:active \{\n    transform: scale\(0\.97\);\n  \}\n  button, \[role="button"\], \[role="tab"\] \{\n    transition: transform 120ms cubic-bezier\(0\.2, 0, 0, 1\);\n  \}/);
  assert.match(css, /:where\(html:not\(\[data-glass="solid"\]\)\) \[role="tab"\]:active \{\n    filter: brightness\(1\.1\);/);
  assert.ok(!/^\s+filter: brightness/m.test(css.replace(/:where\(html:not\(\[data-glass="solid"\]\)\) \[role="tab"\]:active \{\n    filter: brightness\(1\.1\);/, "")), "no other brightness filter");
  assert.match(glassCss, /\n:where\(html:not\(\[data-glass="solid"\]\)\) \.batcave-shell main \.recharts-wrapper,\n:where\(html:not\(\[data-glass="solid"\]\)\) \.bc-chart \{\n  background-color: hsl\(var\(--card\) \/ var\(--bc-chart-plate\)\);\n  border-radius: 10px;/);
  assert.match(glassCss, /\n:where\(html:not\(\[data-glass="solid"\]\)\) \.bc-tab \{ transition: /);
  assert.match(glassCss, /@media \(min-width: 768px\) \{\n  html\[data-glass="solid"\] \.bc-glass--header \{\n    background-color: hsl\(var\(--background\) \/ 0\.8\);\n    -webkit-backdrop-filter: blur\(8px\);\n    backdrop-filter: blur\(8px\);/);
  assert.match(glassCss, /\nhtml\[data-glass="solid"\] \.bc-glass--bar \{\n  background-color: hsl\(var\(--background\) \/ 0\.95\);\n  -webkit-backdrop-filter: blur\(8px\);\n  backdrop-filter: blur\(8px\);\n\}\n@supports \(backdrop-filter: blur\(0\)\) \{\n  html\[data-glass="solid"\] \.bc-glass--bar \{ background-color: hsl\(var\(--background\) \/ 0\.8\); \}/);
  const main = read("client/src/pages/dashboard.tsx");
  assert.match(main, /className="sticky top-0 z-10 border-b bc-glass bc-glass--header"/);
  assert.match(main, /className="fixed bottom-0 left-0 right-0 z-50 border-t bc-glass bc-glass--bar lg:hidden"/);
  assert.ok(layer.includes(`  :where(${NS}) .bc-glass-card .bc-glass-card {\n    background-color: hsl(var(--background) / 0.3);`), "the nested-card fill");
  assert.ok(!/box-shadow/.test(inner("\n  .bc-glass-card {")));
  for (const m of glassCss.matchAll(/^(:where\()?([^\n{]*) \{\n  (background-color: hsl\(var\(--background\) \/ var\(--bc-a-(?:surface|tint)\)\)|box-shadow: 0 0 0 4px|position: relative|content: "")/gm)) {
    if (!m[2].includes(".batcave-shell")) continue; // the Settings preview and the backdrop are not page content
    assert.ok(m[2].startsWith(NS), `a plate or underlay rule not scoped to "not solid": ${m[2].slice(0, 60)}`);
  }
  assert.ok(glassCss.includes(`\n${NS}.dark .bc-surface .bc-card {`) && glassCss.includes(`\n${NS}.dark .bc-tabbar {`) && glassCss.includes(`\n${NS} .batcave-shell main [data-testid="batcave-chart"] {`));
  // At Solid every alpha is 1, so the fills are the opaque colours the same elements had before.
  assert.deepEqual(glassAlphas(1, "dark"), { surface: 1, chart: 1, sheet: 1, chrome: 1, blurPx: GLASS_BLUR_PX.solid });
  assert.equal(tintUnderlayAlpha(1, "dark"), 1);
  // The attribute is set for the Solid preset, a device that asks for it, and a browser without :has().
  const ctx = read("client/src/components/ThemeContext.tsx");
  assert.match(ctx, /if \(glass >= 0\.995 \|\| glassForcedBy\) root\.setAttribute\("data-glass", "solid"\);/);
  assert.match(ctx, /root\.style\.setProperty\("--bc-glass", glassForcedBy \? "1" : String\(glass\)\)/);
  const html = read("client/index.html");
  assert.match(html, /function solid\(\)\{d\.style\.setProperty\("--bc-glass","1"\);d\.setAttribute\("data-glass","solid"\);\}/);
  assert.match(html, /if\(v>=0\.995\)d\.setAttribute\("data-glass","solid"\)/);
});

test("the device's own settings win, and so does an old browser: Solid, with the reason in Settings", () => {
  const m = glassCss.slice(glassCss.indexOf("@media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {"));
  assert.ok(m.length > 0);
  const body = m.slice(0, m.indexOf("\n}\n"));
  assert.match(body, /:root \{ --bc-glass: 1 !important; \}/);
  assert.match(body, /\.bc-backdrop \{ display: none; \}/);
  // Without :has() the plate rules are dropped, so the glass is off.
  assert.match(glassCss, /@supports not selector\(:has\(\*\)\) \{\n  :root \{ --bc-glass: 1 !important; \}\n  \.bc-backdrop \{ display: none; \}\n\}/);
  const html = read("client/index.html");
  assert.match(html, /var ok=window\.CSS&&CSS\.supports&&CSS\.supports\("selector\(:has\(\*\)\)"\);/);
  assert.match(html, /mm\("\(prefers-reduced-transparency: reduce\)"\)\.matches\|\|mm\("\(prefers-contrast: more\)"\)\.matches/);
  assert.match(html, /\}catch\(e\)\{solid\(\);return;\}/, "if the check itself fails, Solid");
  const ctx = read("client/src/components/ThemeContext.tsx");
  assert.match(ctx, /\{ q: "\(prefers-reduced-transparency: reduce\)", by: "reduced-transparency" \}/);
  assert.match(ctx, /\{ q: "\(prefers-contrast: more\)", by: "more-contrast" \}/);
  assert.match(ctx, /if \(!window\.CSS\?\.supports\?\.\("selector\(:has\(\*\)\)"\)\) return "unsupported";/);
  const p = read("client/src/components/GlassPicker.tsx");
  assert.match(p, /data-testid="glass-forced-note"/);
  assert.match(p, /disabled=\{forced\}/);
  assert.equal((p.match(/so the panels stay solid/g) ?? []).length, 3);
});

test("saved per device with storage guarded, painted before the app loads, Frosted when nothing is saved", () => {
  const html = read("client/index.html");
  assert.match(html, /try\{var s=localStorage\.getItem\("batcave:glass"\);/);
  assert.match(html, /d\.style\.setProperty\("--bc-glass",String\(v\)\)/);
  assert.match(html, /\}catch\(e\)\{\}\}\)\(\);<\/script>/);
  assert.ok(html.indexOf('"batcave:glass"') < html.indexOf('<div id="root">'), "before the app");
  const ctx = read("client/src/components/ThemeContext.tsx");
  assert.match(ctx, /try \{ window\.localStorage\.setItem\(GLASS_STORAGE_KEY, String\(c\)\); \} catch/);
  assert.match(ctx, /try \{\n\s+const v = window\.localStorage\.getItem\(GLASS_STORAGE_KEY\);/);
  assert.match(ctx, /return GLASS_DEFAULT;/);
});


test("Settings: three presets, a slider, a live preview, a reset and the plain helper line, in both dialogs", () => {
  const s = read("client/src/components/SchwabSettings.tsx");
  assert.equal((s.match(/<GlassPicker \/>/g) ?? []).length, 2);
  const p = read("client/src/components/GlassPicker.tsx");
  assert.match(p, /Liquid glass/);
  assert.match(p, /How see-through the panels are\. Saved on this device only\./);
  assert.match(p, /GLASS_PRESETS\.map/);
  assert.match(p, /type="range"/);
  assert.match(p, /data-testid="glass-preview-number"/);
  assert.match(p, /data-testid="glass-preview-name"/);
  assert.match(p, /data-testid="glass-reset"/);
  assert.match(p, /min-h-\[44px\]/, "full tap targets");
  assert.match(glassCss, /\.bc-glass-range \{[^}]*min-height: 44px;/);
});

test("where the glass is: the shell, the shared card, sheets and dialogs; blur only on pinned and floating surfaces", () => {
  const NS = 'html:not([data-glass="solid"])';
  const d = read("client/src/pages/dashboard.tsx");
  assert.match(d, /<header\n\s+className="sticky top-0 z-10 border-b bc-glass bc-glass--header"/);
  assert.match(d, /className="fixed bottom-0 left-0 right-0 z-50 border-t bc-glass bc-glass--bar lg:hidden"/);
  assert.match(d, /bg-\[hsl\(var\(--muted\)\/var\(--bc-a-chrome\)\)\]/, "the desktop tab row");
  assert.match(read("client/src/components/RegimeHeadline.tsx"), /className="z-\[9\] bc-glass /);
  assert.match(read("client/src/components/TradeEnvironmentStrip.tsx"), /bc-glass-strip/);
  assert.match(read("client/src/components/MacroCarousel.tsx"), /className="bc-glass-strip relative flex min-h-\[44px\]/);
  assert.match(read("client/src/components/ui/card.tsx"), /"shadcn-card bc-glass-card rounded-xl border border-card-border/);
  assert.match(read("client/src/components/ui/dialog.tsx"), /border bc-glass bc-glass--sheet /);
  assert.match(read("client/src/components/ui/sheet.tsx"), /gap-4 bc-glass bc-glass--sheet /);
  assert.ok(!/SheetContent[^>]*bg-background/.test(read("client/src/components/DefineLevel.tsx")), "the level sheet takes the glass");
  // One backdrop-filter on glass: the blur on pinned and floating surfaces. Cards, strips, chart plates, plates and
  // underlays have none (each would be a compositing layer and a containing block). The other two are main's own
  // blur on the header and the phone bar, restored at Solid.
  assert.equal([...glassCss.matchAll(/^\s*backdrop-filter:/gm)].length, 3);
  assert.equal([...glassCss.matchAll(/^\s*backdrop-filter: blur\(var\(--bc-glass-blur\)\)/gm)].length, 1);
  assert.equal([...glassCss.matchAll(/^\s*backdrop-filter: blur\(8px\);/gm)].length, 2);
  // Loose text gets a plate by one structural rule at zero specificity.
  const S = ".bc-glass-card, .bg-card, .bc-surface";
  const loose = `${NS} .batcave-shell :is(main, main > *, main :has(${S})) > `;
  assert.ok(glassCss.includes(`:where(${loose}:not(${S}, .sr-only, .absolute, .fixed, .pointer-events-none, [hidden], :empty, script, style):not(:has(${S})):not(:is(${S}) *)) {\n  background-color: hsl(var(--background) / var(--bc-a-surface));`), "the plate rule");
  assert.ok(glassCss.includes(`:where(${NS} .batcave-shell main [role="tabpanel"]:not(:has(${S}))) {\n  background-color: hsl(var(--background) / var(--bc-a-surface));`), "a tab with no card is plated whole");
  assert.ok(glassCss.includes(`${loose}.hscroll-contain:not(${S}, [class*=" bg-"], [class^="bg-"]):not(:has(${S})):not(:is(${S}) *) {\n  background-color: hsl(var(--background) / var(--bc-a-surface));`), "a loose sideways scroller keeps its plate");
  // A loose button takes the plate at the specificity of the base button style (which would otherwise make it transparent).
  assert.ok(glassCss.includes(`:where(${NS} .batcave-shell :is(main, main > *, main :has(${S}))) > :is(button, [type="button"], [role="button"]):where(:not(${S}, .sr-only, .absolute, .fixed, .pointer-events-none, [hidden], :empty, [class*=" bg-"], [class^="bg-"]):not(:has(${S})):not(:is(${S}) *)) {\n  background-color: hsl(var(--background) / var(--bc-a-surface));`), "the plate on a loose button");
  // A loose block with its own background keeps it and gets the plate underneath.
  assert.ok(glassCss.includes(`:where(${loose}:is([class*=" bg-"], [class^="bg-"]):not(${S}, .sr-only, .absolute, .fixed, .pointer-events-none, [hidden], :empty, script, style, .hover-elevate, .isolate, [class*="opacity-"], [class*="backdrop-"], [class*="scale-"], [class*="rotate-"], [class*="translate-"], [class*=" z-"]):not(:has(${S})):not(:is(${S}) *))::before {\n  content: "";\n  position: absolute;\n  inset: 0;\n  z-index: -1;\n  border-radius: inherit;\n  background-color: hsl(var(--background) / var(--bc-a-surface));`), "the plate under a loose block that has its own background");
  // Boxes with a translucent fill of their own get an underlay: a ::before at z-index -1 on a box that is not a
  // stacking context (tests/quant/liquid-glass-pairs.test.ts parses these selectors and checks every such box in the
  // app). The colour families are matched as whole class names, so "hover:bg-amber-500/10" on a plain button is not one.
  const families = ["amber", "emerald", "rose", "red", "orange", "yellow", "lime", "green", "teal", "cyan", "sky", "blue", "indigo", "violet", "purple", "fuchsia", "pink", "slate", "zinc"];
  const named = ["primary/", "foreground/", "white/", "current/", "destructive/", "[#"];
  const surfaces = ["card/", "muted/", "muted-foreground/", "black/", "background/", "border/", "popover/", "secondary/", "accent/"];
  const tintSel = [...families.map((f) => `bg-${f}-`), ...named.map((n) => `bg-${n}`)].flatMap((c) => [`[class*=" ${c}"]`, `[class^="${c}"]`]).join(", ");
  const surfSel = surfaces.map((n) => `bg-${n}`).flatMap((c) => [`[class*=" ${c}"]`, `[class^="${c}"]`]).join(", ");
  assert.ok(glassCss.includes(`[class*="bg-"][class*="/"]:is(${tintSel}, [class*=" bg-gradient-"], [class^="bg-gradient-"]):not(`), "the tint list");
  assert.ok(glassCss.includes(`[class*="bg-"][class*="/"]:is(${surfSel}, `), "the surface list");
  // Every colour the components use as a translucent background is in one of the lists.
  const used = new Set<string>();
  const walk = (dir: string) => { for (const e of readdirSync(new URL(`../../${dir}`, import.meta.url), { withFileTypes: true })) { if (e.isDirectory()) walk(`${dir}/${e.name}`); else if (e.name.endsWith(".tsx")) for (const m of read(`${dir}/${e.name}`).matchAll(/(?:^|["'` ])bg-([a-z]+(?:-foreground)?)(?:-\d+)?\/(?:\d|\[)/gm)) used.add(m[1]); } };
  walk("client/src");
  for (const f of used) assert.ok([...families, ...named.map((n) => n.replace("/", "")), ...surfaces.map((n) => n.replace("/", ""))].includes(f), `bg-${f}/N is used and is in neither list`);
  const U = 'html:not([data-glass="solid"]) :is(.batcave-shell, [role="dialog"]) ';
  // The tint underlay is opaque (--bc-a-tint is 1): the card colour inside a card, the page colour elsewhere.
  assert.match(glassCss, /\n  --bc-f-tint: 1;\n/);
  assert.ok(glassCss.includes(`  pointer-events: none;\n  transition: visibility 0s linear 200ms;\n  background-color: hsl(var(--background) / var(--bc-a-tint));\n}`), "the tint underlay");
  assert.ok(glassCss.includes(`:where(${U}:is(.bc-glass-card, .bg-card) [class*="bg-"][class*="/"]:is(${tintSel}`) && glassCss.includes(")::before {\n  background-color: hsl(var(--card) / var(--bc-a-tint));\n}"), "the card colour under a tinted box in a card");
  assert.ok(glassCss.includes(`:where(${U}.bc-glass-card:is([class*=" bg-"], [class^="bg-"]):not(`), "the plate under a card with its own background");
  assert.ok(glassCss.includes("  background-color: hsl(var(--background) / var(--bc-a-well));\n}"), "the plate under a box in a surface colour");
  // Badge and Button (hover-elevate) with such a fill are no stacking context, and the underlay hides while a button is pressed.
  assert.ok(glassCss.includes(`\n${U}:is(.hover-elevate, .hover-elevate-2, .active-elevate, .active-elevate-2):is(`) && /\) \{\n  z-index: auto;\n\}\n/.test(glassCss) && /\)::after \{\n  z-index: auto;\n\}\n/.test(glassCss));
  assert.ok(glassCss.includes(':is(button:not(:disabled), [role="button"], [role="tab"]):active)::before {\n  visibility: hidden;\n  transition: none;\n}'));
  // The navy glow moves to the backdrop on glass, so it is under the underlays.
  assert.match(glassCss, /\nhtml:not\(\[data-glass="solid"\]\)\.dark\[data-bg="navy-glow"\] body \{ background-image: none; \}\n\.dark\[data-bg="navy-glow"\] \.bc-backdrop \{/);
  assert.match(read("client/src/components/MacroCarousel.tsx"), /className="bc-glass-strip border-y border-border\/50 bg-gradient-to-r from-black\/20 to-black\/20 py-1\.5"/, "the tape's loading and failed lines sit on a strip");
  assert.match(read("client/src/components/RegimeHeadline.tsx"), /className="bc-glass-strip border-b border-border px-4 py-2/, "the strip's loading and error lines too");
  const layer = glassCss.slice(glassCss.indexOf("@layer components {"));
  // Pinned cells keep the solid card colour, so table rows never read through them.
  assert.match(glassCss, /\.batcave-shell main \.bg-card:not\(\.sticky\):not\(\.absolute\):not\(\.fixed\) \{ --tw-bg-opacity: var\(--bc-a-surface\); \}/);
  assert.ok(glassCss.includes(`--primary: 216 100% calc(72% + ${GRAPHITE_ACCENT_LIFT_PCT}% * (1 - var(--bc-glass)));`), "the graphite accent lift");
  // Surface changes ease out in 160 to 240 ms, on glass.
  for (const sel of ['\n  :where(html:not([data-glass="solid"])) .bc-glass {', '\n  :where(html:not([data-glass="solid"])) .bc-glass-card {', '\n  :where(html:not([data-glass="solid"])) .bc-glass-strip {']) {
    const ms = Number(layer.slice(layer.indexOf(sel), layer.indexOf("\n  }", layer.indexOf(sel))).match(/transition: background-color (\d+)ms ease-out/)?.[1]);
    assert.ok(ms >= 160 && ms <= 240, `${sel.trim()} ${ms}ms`);
  }
  // The near-black Signals card and pill bar are glass in the dark themes only: solid in the light theme.
  assert.match(glassCss, /\n\.dark \.bc-surface \{ background-color: rgba\(7, 7, 8, var\(--bc-a-surface\)\);/);
  assert.ok(!glassCss.includes("html:not(.dark) .bc-surface"), "the light theme keeps the solid near-black card");
  // The Models path chart keeps the ground its dimmed names were checked against.
  assert.ok(glassCss.includes(`background-color: rgb(${MODEL_CHART_GROUND.color.join(" ")} / calc(${MODEL_CHART_GROUND.floor} + ${(1 - MODEL_CHART_GROUND.floor).toFixed(2)} * var(--bc-glass)));`));
});
