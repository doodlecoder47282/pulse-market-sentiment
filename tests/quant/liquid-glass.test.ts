// Liquid glass (shared/glass.ts and the "Batcave liquid glass" block in client/src/index.css): what must stay true.
// The contrast figures are computed from the theme tokens in index.css and the numbers in shared/glass.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  BACKDROP_POOLS, GLASS_BLUR_PX, GLASS_DEFAULT, GLASS_FLOORS, GLASS_PRESETS, GLASS_STORAGE_KEY,
  backdropPeak, chartPlateAlpha, clampGlass, contrastRatio, glassAlphas, glassLevelName, glassMood, glassSeeThroughPct,
  hslTokenToRgb, over, relLuminance, GRAPHITE_ACCENT_LIFT_PCT, NAVY_ACCENT_LIFT_PCT, type GlassMood, type Rgb,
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
  assert.ok(glassCss.includes(`--bc-glass-blur: calc(${GLASS_BLUR_PX.clear}px - ${GLASS_BLUR_PX.clear - GLASS_BLUR_PX.solid}px * var(--bc-glass));`));
  assert.ok(glassCss.includes("--bc-glass-bg: hsl(var(--card) / var(--bc-a-surface));"));
  assert.match(glassCss, /--bc-glass-border: hsl\(var\(--foreground\) \/ 0\.1\);/);
});

// The navy-glow background style paints two soft blue lights on <body>, above the backdrop.
const NAVY_GLOW: [Rgb, number][] = [[hslTokenToRgb("217 70% 22%"), 0.55], [hslTokenToRgb("205 70% 20%"), 0.3]];
const withGlow = (c: Rgb) => NAVY_GLOW.reduce<Rgb>((u, [g, a]) => over(g, a, u), c);

test("dark themes: body, muted, accent and amber text hold 4.5:1 at every slider position, over the strongest backdrop, in every mood", () => {
  let worst = { ratio: Infinity, where: "" };
  const check = (ratio: number, where: string) => {
    if (ratio < worst.ratio) worst = { ratio, where };
    assert.ok(ratio >= AA, `${where}: ${ratio.toFixed(2)}`);
  };
  assert.match(glassCss, new RegExp(`--primary: 217 100% calc\\(68% \\+ ${NAVY_ACCENT_LIFT_PCT}% \\* \\(1 - var\\(--bc-glass\\)\\)\\);`), "the navy accent lift");
  for (const [name, t] of Object.entries(DARK)) {
    const mutedBg = hslTokenToRgb((name === "black" ? darkBase : tokens(block(name === "navy" ? '\n.dark[data-bg="navy"], .dark[data-bg="navy-glow"] {' : '\n.dark[data-bg="graphite"] {'))).get("--muted")!);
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
          // A tinted box straight on the page: the backdrop behind it is dimmed to (1 - alpha) of itself.
          check(contrastRatio(text, [peak[0] * (1 - a.surface), peak[1] * (1 - a.surface), peak[2] * (1 - a.surface)]), `${w} on a tinted box at ${v}`);
          check(contrastRatio(text, over(t.card, a.chart, peak)), `${w} on a chart at ${v}`);
          check(contrastRatio(text, over(mutedBg, a.chrome, peak)), `${w} on the desktop tab row at ${v}`);
          check(contrastRatio(text, over(t.page, a.chrome, peak)), `${w} on the header over the backdrop at ${v}`);
          check(contrastRatio(text, over(t.page, a.chrome, AMBER_BAR)), `${w} on the header over the amber bar at ${v}`);
          check(contrastRatio(text, over(t.page, a.sheet, scrimmed([255, 255, 255]))), `${w} on a sheet over a dimmed white page at ${v}`);
        }
      }
    }
  }
  // The figure quoted in docs/MASTER_FIX_LIST.md and the PR. Update both if the palette or a floor changes.
  assert.equal(`${worst.ratio.toFixed(2)} ${worst.where}`, "4.91 black warm muted on the desktop tab row at 0");
  // The pools are strong: where all three meet, a card at Clear is visibly the mood's colour, not the card's.
  for (const [name, t] of Object.entries(DARK)) {
    const warm = over(t.card, GLASS_FLOORS.dark.surface, backdropPeak(t.page, "dark", "warm"));
    const calm = over(t.card, GLASS_FLOORS.dark.surface, backdropPeak(t.page, "dark", "calm"));
    assert.ok((warm[0] - warm[2]) - (t.card[0] - t.card[2]) >= 60, `${name}: a card at Clear is at least 60 warmer (red minus blue) than at Solid`);
    assert.ok((calm[2] - calm[0]) - (t.card[2] - t.card[0]) >= 35, `${name}: a card at Clear is at least 35 bluer than at Solid`);
  }
});

test("light theme: body and muted text hold 4.5:1 at every slider position (white glass over pale pools)", () => {
  let worst = { ratio: Infinity, where: "" };
  const check = (ratio: number, where: string) => {
    if (ratio < worst.ratio) worst = { ratio, where };
    assert.ok(ratio >= AA, `${where}: ${ratio.toFixed(2)}`);
  };
  for (const mood of MOODS) {
    const peak = backdropPeak(LIGHT.page, "light", mood);
    for (const [tn, text] of [["body", LIGHT.body], ["muted", LIGHT.muted]] as [string, Rgb][]) {
      for (const v of STEPS) {
        const a = glassAlphas(v, "light");
        check(contrastRatio(text, over(LIGHT.card, a.surface, peak)), `${mood} ${tn} on a card at ${v}`);
        check(contrastRatio(text, over(LIGHT.page, a.surface, peak)), `${mood} ${tn} on a plate at ${v}`);
        check(contrastRatio(text, over(LIGHT.card, a.chart, peak)), `${mood} ${tn} on a chart at ${v}`);
        check(contrastRatio(text, over(LIGHT.page, a.chrome, peak)), `${mood} ${tn} on the header over the backdrop at ${v}`);
        check(contrastRatio(text, over(LIGHT.page, a.chrome, SIGNALS_CARD)), `${mood} ${tn} on the header over the near-black Signals card at ${v}`);
        check(contrastRatio(text, over(LIGHT.page, a.sheet, scrimmed([0, 0, 0]))), `${mood} ${tn} on a sheet over a dimmed black page at ${v}`);
      }
    }
  }
  assert.equal(`${worst.ratio.toFixed(2)} ${worst.where}`, "4.58 warm muted on a sheet over a dimmed black page at 0");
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

test("the backdrop is one fixed layer that takes no taps, drifts slowly on transform only, and stops when asked", () => {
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
  assert.match(glassCss, /@media \(prefers-reduced-motion: reduce\) \{\s*\.bc-backdrop-pool \{ animation: none;/);
  const comp = read("client/src/components/GlassBackdrop.tsx");
  assert.match(comp, /className="bc-backdrop" aria-hidden="true"/);
  assert.match(comp, /document\.addEventListener\("visibilitychange", onVis\)/);
  assert.match(comp, /BACKDROP_POOLS\[theme\]\[mood\]/, "colours and strengths come from shared/glass.ts");
  assert.match(comp, /queryKey: \["\/api\/regime\/headline"\]/, "the strip's own cached read");
  assert.ok(!/refetchInterval/.test(comp), "the strip does the polling; the backdrop adds no request");
  assert.ok(!/#[0-9A-Fa-f]{6}/.test(block("\n.bc-backdrop-pool {", glassCss)), "no colour is hard-coded in the stylesheet");
  assert.match(read("client/src/pages/dashboard.tsx"), /<GlassBackdrop \/>/);
  // The page colour is painted on <html>; what sits between it and the cards is see-through.
  assert.match(glassCss, /\nbody, #root, \.batcave-shell \{ background-color: transparent; \}/);
});

test("the device's own settings win: reduced transparency or more contrast forces Solid and hides the backdrop", () => {
  const m = glassCss.slice(glassCss.indexOf("@media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {"));
  assert.ok(m.length > 0);
  const body = m.slice(0, m.indexOf("\n}\n"));
  assert.match(body, /:root \{ --bc-glass: 1 !important;/);
  assert.match(body, /\.bc-backdrop \{ display: none; \}/);
  assert.match(body, /backdrop-filter: none !important;/);
  const ctx = read("client/src/components/ThemeContext.tsx");
  assert.match(ctx, /\{ q: "\(prefers-reduced-transparency: reduce\)", by: "reduced-transparency" \}/);
  assert.match(ctx, /\{ q: "\(prefers-contrast: more\)", by: "more-contrast" \}/);
  const p = read("client/src/components/GlassPicker.tsx");
  assert.match(p, /data-testid="glass-forced-note"/);
  assert.match(p, /disabled=\{forced\}/);
  assert.match(p, /so the panels stay solid/);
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
  assert.match(ctx, /root\.style\.setProperty\("--bc-glass", String\(glass\)\)/);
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
  const d = read("client/src/pages/dashboard.tsx");
  assert.match(d, /<header\n\s+className="sticky top-0 z-10 border-b bc-glass"/);
  assert.match(d, /className="fixed bottom-0 left-0 right-0 z-50 border-t bc-glass lg:hidden"/);
  assert.match(d, /bg-\[hsl\(var\(--muted\)\/var\(--bc-a-chrome\)\)\]/, "the desktop tab row");
  assert.match(read("client/src/components/RegimeHeadline.tsx"), /className="z-\[9\] bc-glass /);
  assert.match(read("client/src/components/TradeEnvironmentStrip.tsx"), /bc-glass-strip/);
  assert.match(read("client/src/components/MacroCarousel.tsx"), /className="bc-glass-strip relative flex min-h-\[44px\]/);
  assert.match(read("client/src/components/ui/card.tsx"), /"shadcn-card bc-glass-card rounded-xl border border-card-border/);
  assert.match(read("client/src/components/ui/dialog.tsx"), /border bc-glass bc-glass--sheet /);
  assert.match(read("client/src/components/ui/sheet.tsx"), /gap-4 bc-glass bc-glass--sheet /);
  assert.ok(!/SheetContent[^>]*bg-background/.test(read("client/src/components/DefineLevel.tsx")), "the level sheet takes the glass");
  // One blurred class. Cards, strips and chart plates are fills: no backdrop-filter of their own.
  const blurs = [...glassCss.matchAll(/^\s*backdrop-filter: blur\(/gm)];
  assert.equal(blurs.length, 1);
  // Loose text gets a plate by one structural rule at zero specificity; tinted boxes dim the backdrop instead.
  const S = ".bc-glass-card, .bg-card, .bc-surface";
  assert.ok(glassCss.includes(`:where(.batcave-shell :is(main, main > *, main :has(${S})) > :not(${S}, .sr-only, .absolute, .fixed, .pointer-events-none, [hidden], :empty, script, style):not(:has(${S})):not(:is(${S}) *)) {\n  background-color: hsl(var(--background) / var(--bc-a-surface));`), "the plate rule");
  assert.equal([...glassCss.matchAll(/^\s*backdrop-filter: brightness\(calc\(1 - var\(--bc-a-surface\)\)\);/gm)].length, 1);
  assert.match(read("client/src/components/MacroCarousel.tsx"), /className="bc-glass-strip border-y border-border\/50 py-1\.5"/, "the tape's loading and failed lines sit on a strip");
  assert.match(read("client/src/components/RegimeHeadline.tsx"), /className="bc-glass-strip border-b border-border px-4 py-2/, "the strip's loading and error lines too");
  assert.ok(glassCss.includes(`:where(.batcave-shell main [role="tabpanel"]:not(:has(${S}))) {\n  background-color: hsl(var(--background) / var(--bc-a-surface));`), "a tab with no card is plated whole");
  assert.ok(glassCss.includes(`> .hscroll-contain:not(${S}, [class*=" bg-"], [class^="bg-"]):not(:has(${S})):not(:is(${S}) *) {\n  background-color: hsl(var(--background) / var(--bc-a-surface));`), "a loose sideways scroller keeps its plate");
  const layer = glassCss.slice(glassCss.indexOf("@layer components {"));
  for (const sel of ["\n  .bc-glass-card {", "\n  .bc-glass-strip {", "\n.batcave-shell main .recharts-wrapper,"]) {
    assert.ok(!/backdrop-filter/.test(block(sel, layer)), sel);
  }
  // A card inside a card is a plain tint.
  assert.match(glassCss, /\.bc-glass-card \.bc-glass-card \{\s*background-color: hsl\(var\(--background\) \/ 0\.3\);/);
  assert.ok(glassCss.includes(`--primary: 216 100% calc(72% + ${GRAPHITE_ACCENT_LIFT_PCT}% * (1 - var(--bc-glass)));`), "the graphite accent lift");
  // Pinned cells keep the solid card colour, so table rows never read through them.
  assert.match(glassCss, /\.batcave-shell main \.bg-card:not\(\.sticky\):not\(\.absolute\):not\(\.fixed\) \{ --tw-bg-opacity: var\(--bc-a-surface\); \}/);
  // Surface changes ease out in 160 to 240 ms.
  for (const sel of ["\n  .bc-glass {", "\n  .bc-glass-card {", "\n  .bc-glass-strip {"]) {
    const ms = Number(block(sel, layer).match(/transition: background-color (\d+)ms ease-out/)?.[1]);
    assert.ok(ms >= 160 && ms <= 240, `${sel.trim()} ${ms}ms`);
  }
  // The near-black Signals card and pill bar are glass in the dark themes only: solid in the light theme.
  assert.match(glassCss, /\n\.dark \.bc-surface \{ background-color: rgba\(7, 7, 8, var\(--bc-a-surface\)\);/);
  assert.ok(!glassCss.includes("html:not(.dark) .bc-surface"), "the light theme keeps the solid near-black card");
});
