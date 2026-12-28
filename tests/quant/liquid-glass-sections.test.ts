// Liquid glass on opened sections, and the edge light (owner, 2026-12-08: "the sides of tabs when open make it batcave
// spiffy", "clean like APPLE"; then "make it where you can customize colors and display strength opacity").
// shared/glass.ts (SECTION_PLATE, SECTION_EDGE, EDGE_COLOURS) and the "Opened sections" block of client/src/index.css:
// what must stay true. The contrast figures are computed the way tests/quant/liquid-glass.test.ts computes them: the
// theme tokens from the stylesheet, every slider step from 0 to 1, over every backdrop the pools can make.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import {
  EDGE_COLOURS, EDGE_COLOUR_DEFAULT, EDGE_COLOUR_KEY, EDGE_READ_COLOURS, EDGE_STRENGTH_DEFAULT, EDGE_STRENGTH_KEY, EDGE_STRENGTH_PRESETS,
  GLASS_FLOORS, GLASS_MATERIAL, SECTION_EDGE, SECTION_PLATE, clampEdgeColour, clampEdgeStrength, contrastRatio, edgeFactor, edgeRgb,
  EDGE_OFF_BELOW, edgeIsOff, edgeStrengthName, over, GLASS_MOOD_KEY, type Rgb,
} from "../../shared/glass";
import { STEPS, THEME, THEMES, backdrops, type Theme } from "./glass-pairs";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const css = read("client/src/index.css");
const glassCss = css.slice(css.indexOf("Batcave liquid glass"));
const AA = 4.5;
const at = (t: Theme, v: number) => GLASS_FLOORS[t.kind].surface + (1 - GLASS_FLOORS[t.kind].surface) * v;
const smoke = (c: Rgb): Rgb => over(SECTION_PLATE.steel, SECTION_PLATE.smoke, c);
// The block itself, from its heading to the end of its last rule (the grey top line kept at Off).
const start = css.indexOf("/* ── Opened sections");
const sectionCss = css.slice(start, css.indexOf("\n}\n", css.indexOf(":not([data-edge-off]) .bc-section", start)) + 3);
const rules = [...sectionCss.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
const rule = (sel: string) => { const r = rules.find((x) => x.sel === sel); assert.ok(r, sel); return r!.body; };
const G = 'html.dark:not([data-glass="solid"])';
const D = 'details[open]:not([class*="border"], [class*=" bg-"], [class^="bg-"], .brief-full-record, .brief-tools details)';
const ANY = ':is(.bc-section[data-open="1"], details[open])';
// The open sections that draw a plate and an edge: only these make a section inside them a nested one.
const OPEN = `:is(.bc-section[data-open="1"], ${D})`;
const SEC = `:is(.bc-section[data-open="1"], .batcave-shell main ${D})`;
const OUTER = `${G} ${SEC}:not(${OPEN} *)`;
const NESTED = `${G} ${OPEN} :is(.bc-section[data-open="1"], ${D})`;
const AREA = `:where(${G} .bc-section[data-open="1"], ${G} .batcave-shell main ${D})`;
const hue = ([r, g, b]: Rgb) => {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (d === 0) return 0;
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
};
const sat = ([r, g, b]: Rgb) => { const mx = Math.max(r, g, b) / 255, mn = Math.min(r, g, b) / 255, l = (mx + mn) / 2; return mx === mn ? 0 : (mx - mn) / (1 - Math.abs(2 * l - 1)); };
// Tinted chips: the strongest tint in use on a box that holds text (/20), with the text colours the app puts on each.
const TINTS: { name: string; tint: Rgb; text: [string, Rgb][] }[] = [
  { name: "amber", tint: [245, 158, 11], text: [["amber-400", [251, 191, 36]], ["amber-500", [245, 158, 11]]] },
  { name: "emerald", tint: [16, 185, 129], text: [["emerald-400", [52, 211, 153]]] },
  { name: "rose", tint: [244, 63, 94], text: [["rose-400", [251, 113, 133]]] },
];

test("the hook: QuickDetails, CardDetails and every <details> in the page are sections; nothing else in those files changed shape", () => {
  const q = read("client/src/components/QuickDetails.tsx"), c = read("client/src/components/CardDetails.tsx");
  assert.match(q, /data-open=\{open \? "1" : "0"\} className=\{`bc-section space-y-6\$\{ownRowOpen && open \? " bc-wide-own" : ""\}`\}/);
  assert.match(c, /<div className=\{`bc-section border-t border-border\/30 pt-1 \$\{className\}`\} data-testid=\{`card-details-\$\{id\}`\} data-open=\{open \? "1" : "0"\}>/);
  // Closed sections still mount nothing (the plate and edge are only for the open state).
  assert.match(q, /hidden=\{!open\}>\{open && children\}/);
  assert.match(c, /\{open && \(/);
  assert.ok(sectionCss.includes(".batcave-shell main details[open]"), "native <details> in the page");
});

test("the stylesheet carries the numbers in shared/glass.ts: the plate, the edge, the warm factor, the corners and the room", () => {
  const [r, g, b] = SECTION_PLATE.steel;
  const plate = `background-image: linear-gradient(rgb(${r} ${g} ${b} / ${SECTION_PLATE.smoke}), rgb(${r} ${g} ${b} / ${SECTION_PLATE.smoke}));`;
  assert.ok(rule(`${OUTER}:not([class*=" bg-"], [class^="bg-"])`).includes(plate), "the plate, only where the box has no background of its own");
  const line = (inset: string, k: number) => `inset ${inset} rgb(var(--bc-rim) / calc(${k} * var(--bc-rim-k) * var(--bc-heat, 1)))`;
  const outer = rule(OUTER);
  for (const [inset, k] of [["0 1px 0 0", SECTION_EDGE.top], ["1px 0 0 0", SECTION_EDGE.side], ["-1px 0 0 0", SECTION_EDGE.side], ["0 -1px 0 0", SECTION_EDGE.bottom]] as [string, number][]) {
    assert.ok(outer.includes(line(inset, k)), `outer ${inset}`);
  }
  assert.equal((outer.match(/inset /g) ?? []).length, 4, "four 1 px lines, no glow");
  const nested = rule(NESTED);
  for (const [inset, k] of [["0 1px 0 0", SECTION_EDGE.inner.top], ["1px 0 0 0", SECTION_EDGE.inner.side], ["-1px 0 0 0", SECTION_EDGE.inner.side]] as [string, number][]) {
    assert.ok(nested.includes(line(inset, k)), `nested ${inset}`);
  }
  // A section inside an open section: no plate, no bottom line, a smaller corner. No muddy layers.
  assert.match(nested, /background-image: none;/);
  assert.ok(!/0 -1px/.test(nested), "no bottom line inside");
  assert.match(nested, new RegExp(`border-radius: ${SECTION_EDGE.innerRadiusPx}px;`));
  assert.ok(SECTION_EDGE.inner.top < SECTION_EDGE.top && SECTION_EDGE.inner.side < SECTION_EDGE.side, "inner sections are lighter");
  // Nothing inside moves when a section opens: room only below, and the edge goes out to the sides (margin and padding
  // cancel), never above the toggle. A <details> with side padding of its own keeps it and is not moved.
  assert.match(rule(AREA), new RegExp(`^\\s*border-radius: ${SECTION_EDGE.radiusPx}px;\\n  padding-bottom: ${SECTION_EDGE.bottomPx}px;\\s*$`));
  const NOPAD = ':not([class*=" p-"], [class^="p-"], [class*=" px-"], [class^="px-"], [class*=" pl-"], [class^="pl-"], [class*=" pr-"], [class^="pr-"])';
  assert.match(rule(`${AREA}:where(${NOPAD})`), new RegExp(`^\\s*margin-inline: -${SECTION_EDGE.outsetPx}px;\\n  padding-inline: ${SECTION_EDGE.outsetPx}px;\\s*$`));
  for (const r0 of rules) assert.ok(!/padding(-top)?:|margin-top|padding-block|margin-block|margin:/.test(r0.body), `room above the toggle: ${r0.sel.slice(0, 60)}`);
  // The outset fits the page gutter (main is px-3, 12 px, on a phone) and the cards' own padding (12 px or more).
  assert.match(read("client/src/pages/dashboard.tsx"), /<main [^>]*className="[^"]* px-3 /);
  assert.ok(SECTION_EDGE.outsetPx < 12);
  assert.match(rule(`${G} ${ANY}:focus-within`), new RegExp(`--bc-heat: ${SECTION_EDGE.warm};`));
  // The top is lit: brighter than the sides, the sides brighter than the bottom.
  assert.ok(SECTION_EDGE.top > SECTION_EDGE.side && SECTION_EDGE.side > SECTION_EDGE.bottom);
  // The closed row stays as it was: every rule is for an open section.
  for (const r0 of rules) assert.ok(/\[data-open="1"\]|details\[open\]/.test(r0.sel), `a rule for closed rows: ${r0.sel}`);
  // A <details> with its own border, background or stylesheet frame already shows its edges: no second outline.
  for (const own of ['[class*="border"]', '[class*=" bg-"]', ".brief-full-record", ".brief-tools details"]) assert.ok(D.includes(own), own);
  // At Off, a card's Details keeps its grey top line: the line is only cleared while an edge is drawn.
  assert.match(rule(`${G}:not([data-edge-off]) .bc-section[data-open="1"]`), /^\s*border-top-color: transparent;\s*$/);
  assert.match(read("client/src/components/ThemeContext.tsx"), /if \(edgeIsOff\(edgeStrength\)\) root\.setAttribute\("data-edge-off", ""\);\n\s+else root\.removeAttribute\("data-edge-off"\);/);
  // Only a section that draws its own plate and edge makes the sections inside it nested ones. A plain <details> inside a
  // bordered or tinted one (no plate, no edge of ours) is an outer section: it gets the plate, not the quieter inner edge.
  assert.ok(!sectionCss.includes(`:not(${ANY} *)`), "an open bordered or tinted <details> does not make what is inside it nested");
  assert.ok(!sectionCss.includes(`${G} ${ANY} :is(`), "nor take the plate from a plain <details> inside it");
  assert.ok(rule(`${OUTER}:not([class*=" bg-"], [class^="bg-"])`).includes("background-image: linear-gradient("), "the plate for an outer section, filtered the same way");
});

test("cheap on phones: no blur, no stacking context, no compositing layer, no animation or transition", () => {
  for (const costly of ["backdrop-filter", "filter:", "will-change", "transform", "opacity:", "z-index", "position:", "isolation", "animation", "transition", "mix-blend", "contain:"]) {
    assert.ok(!sectionCss.replace(/\/\*[\s\S]*?\*\//g, "").includes(costly), `the opened sections use no ${costly}`);
  }
  // The app still has exactly its three backdrop-filters (the pinned surfaces' blur and main's two at Solid).
  assert.equal([...glassCss.matchAll(/^\s*backdrop-filter:/gm)].length, 3);
});

test("glass only: at Solid, forced Solid and in the light theme a section looks as it did before the glass", () => {
  // Every rule in the block is scoped to the dark themes on glass. data-glass="solid" is set for the Solid preset, for a
  // device that asks for less transparency or more contrast, and for a browser without :has() (index.html, ThemeContext),
  // and the light theme is held at Solid: none of them gets a plate, an edge, a corner, room or the outset.
  assert.ok(rules.length >= 7, `${rules.length} rules`);
  for (const r0 of rules) {
    for (const part of r0.sel.replace(/^:where\((.*)\)(:where\(.*\))?$/s, "$1").split(/,\s*(?=html|:where)/)) {
      assert.ok(part.trim().startsWith(G), `not scoped to glass in the dark themes: ${part.trim().slice(0, 90)}`);
    }
  }
  assert.ok(!/html:not\(\.dark\)|html\.light|\.light /.test(sectionCss), "no light-theme rule");
  assert.match(glassCss, /\nhtml:not\(\.dark\) \{ --bc-glass: 1 !important; \}/);
  const ctx = read("client/src/components/ThemeContext.tsx");
  assert.match(ctx, /if \(glass >= 0\.995 \|\| glassForcedBy\) root\.setAttribute\("data-glass", "solid"\);/);
  // Settings says so.
  const p = read("client/src/components/EdgePicker.tsx");
  assert.match(p, /const solid = theme !== "light" && \(glassForcedBy != null \|\| glass >= 0\.995\);/);
  assert.match(p, /data-testid="edge-solid-note">Edges are off at Solid\./);
  assert.match(p, /The edge light applies to the dark themes\. The light theme stays plain\./);
});

test("the plate only darkens: the steel is no lighter than any dark ground, in any channel", () => {
  const grounds: [string, Rgb][] = [["the Signals card", [7, 7, 8]]];
  for (const tn of THEMES) {
    const t = THEME[tn];
    grounds.push([`${tn} page`, t.page], [`${tn} card`, t.card]);
    for (const b of backdrops(t)) grounds.push([`${tn} ${b.mood} ${b.desc}`, b.c]);
  }
  for (const [name, c] of grounds) for (let i = 0; i < 3; i++) assert.ok(SECTION_PLATE.steel[i] <= c[i] + 1e-9, `${name}: steel ${SECTION_PLATE.steel} against ${c.map(Math.round)}`);
  assert.ok(SECTION_PLATE.smoke >= 0.2 && SECTION_PLATE.smoke <= 0.4, "smoked, not black");
});

test("the slider drives the sections: more see-through at Clear than Frosted, and at Solid the plain opaque section of before", () => {
  // What a section lets through of the backdrop: the plate over a card's fill (a card's Details) or over a loose plate (a
  // <details> in the page), and a card inside a "More detail" section over the plate.
  const through = (v: number) => (1 - SECTION_PLATE.smoke) * (1 - at(THEME.black, v));
  assert.ok(through(0) > through(0.5) && through(0.5) > through(0.99) && through(0.99) > 0, "Clear lets more through than Frosted, Frosted more than near-Solid");
  assert.ok(Math.abs(through(0) - 0.315) < 1e-9, "at Clear 31.5% of the wash shows through a card's open Details");
  // At Solid the section rules are off (previous test): the card is opaque and there is no backdrop, as before the glass.
  assert.equal(at(THEME.black, 1), 1);
  // Every alpha the block draws with comes from a fixed number or the edge settings, never from a second slider: the one
  // number (--bc-glass) decides the fills under it.
  assert.ok(!/--bc-glass[^-]/.test(sectionCss.replace(/\/\*[\s\S]*?\*\//g, "")), "no new opacity of its own");
});

// The grounds text can sit on inside an opened section on glass (at Solid there is no section treatment).
const GROUNDS: { name: string; glass: (t: Theme, p: Rgb, v: number) => Rgb }[] = [
  { name: "in a card's open Details", glass: (t, p, v) => smoke(over(t.card, at(t, v), p)) },
  { name: "in an open Details in the Signals card", glass: (t, p, v) => smoke(over([7, 7, 8], at(t, v), p)) },
  { name: "in an open <details> on a plate", glass: (t, p, v) => smoke(over(t.page, at(t, v), p)) },
  { name: "on a card inside an open section", glass: (t, p, v) => over(t.card, at(t, v), smoke(p)) },
  { name: "on a card inside a card inside an open section", glass: (t, p, v) => over(t.page, 0.3, over(t.card, at(t, v), smoke(p))) },
];

test("body, grey, amber and accent text hold 4.5:1 inside an open section at every step, in every theme and mood", (t) => {
  const worstAt = new Map<number, { r: number; where: string }>();
  let worst = { r: Infinity, where: "" };
  for (const tn of THEMES) {
    const th = THEME[tn];
    for (const b of backdrops(th)) for (const v of STEPS) {
      const texts: [string, Rgb][] = [["body", th.body], ["muted", th.muted], ["amber-500", [245, 158, 11]], ["signals amber", [255, 179, 0]], ["accent", th.primaryAt(v)]];
      for (const g of GROUNDS) for (const [xn, x] of texts) {
        const r = contrastRatio(x, g.glass(th, b.c, v));
        const where = `${tn} ${b.mood} ${b.desc} ${xn} ${g.name} at ${v}`;
        assert.ok(r >= AA, `${where}: ${r.toFixed(2)}`);
        if (r < worst.r) worst = { r, where };
        if ([0, 0.5, 1].includes(v) && xn === "muted" && g.name === "in a card's open Details" && r < (worstAt.get(v)?.r ?? Infinity)) worstAt.set(v, { r, where });
      }
    }
  }
  t.diagnostic(`worst: ${worst.r.toFixed(2)} ${worst.where}`);
  t.diagnostic(`grey text in a card's open Details, worst: Clear ${worstAt.get(0)!.r.toFixed(2)}, Frosted ${worstAt.get(0.5)!.r.toFixed(2)}, at 1 (where Solid would be; Solid itself draws no plate) ${worstAt.get(1)!.r.toFixed(2)}`);
  // The figures quoted in the PR. Update them with the plate.
  assert.equal(worstAt.get(0)!.r.toFixed(2), "6.68");
  assert.equal(worstAt.get(0.5)!.r.toFixed(2), "7.21");
  // Never worse than the same text with no section (the plate only darkens).
  for (const tn of THEMES) for (const v of [0, 0.5, 1]) for (const b of backdrops(THEME[tn])) {
    const th = THEME[tn];
    assert.ok(contrastRatio(th.muted, smoke(over(th.card, at(th, v), b.c))) >= contrastRatio(th.muted, over(th.card, at(th, v), b.c)) - 1e-9);
  }
});

test("tinted chips inside an open section hold 4.5:1 at every step (their underlay is opaque, so the slider does not reach them)", (t) => {
  let worst = { r: Infinity, where: "" };
  for (const tn of THEMES) {
    const th = THEME[tn];
    for (const v of STEPS) {
      // Paint order: the chip's underlay (opaque, z-index -1) first, then the section's plate, then the card's fill, then the tint.
      const places: [string, Rgb][] = [
        ["in a card's open Details", over(SECTION_PLATE.steel, SECTION_PLATE.smoke, over(th.card, at(th, v), th.card))],
        ["loose in an open section", smoke(th.page)],
        ["in a card inside an open section", over(th.card, at(th, v), smoke(th.card))],
      ];
      for (const [pn, under] of places) for (const tb of TINTS) for (const [xn, x] of [["muted", th.muted], ["body", th.body], ...tb.text] as [string, Rgb][]) {
        const r = contrastRatio(x, over(tb.tint, 0.2, under));
        const where = `${tn} ${xn} on a ${tb.name}/20 chip ${pn} at ${v}`;
        assert.ok(r >= AA, `${where}: ${r.toFixed(2)}`);
        if (r < worst.r) worst = { r, where };
      }
    }
  }
  t.diagnostic(`worst tinted chip: ${worst.r.toFixed(2)} ${worst.where}`);
});

test("edge colours: five, never red, the same values in the stylesheet, Amber at Subtle by default", () => {
  assert.deepEqual(EDGE_COLOURS.map((c) => [c.id, c.label]), [["amber", "Amber"], ["steel", "Steel"], ["blue", "Blue"], ["teal", "Teal"], ["read", "Follow the read"]]);
  assert.equal(EDGE_COLOUR_DEFAULT, "amber");
  assert.equal(EDGE_STRENGTH_DEFAULT, 0.5);
  assert.deepEqual(EDGE_STRENGTH_PRESETS.map((p) => [p.id, p.label, p.value]), [["off", "Off", 0], ["subtle", "Subtle", 0.5], ["bold", "Bold", 1]]);
  const all: [string, Rgb][] = [...EDGE_COLOURS.filter((c) => c.rgb).map((c) => [c.id, c.rgb!] as [string, Rgb]), ...Object.entries(EDGE_READ_COLOURS).map(([m, c]) => [`read ${m}`, c] as [string, Rgb])];
  for (const [id, c] of all) {
    const h = hue(c);
    // Red is kept for falling prices and warnings: no edge colour is within 20 degrees of it, or a saturated pink.
    assert.ok(sat(c) < 0.2 || (h >= 20 && h <= 300), `${id} hue ${h.toFixed(0)} is red`);
    assert.ok(c[0] - Math.max(c[1], c[2]) < 120, `${id} reads red`);
  }
  assert.ok(hue(EDGE_COLOURS[0].rgb!) >= 25 && hue(EDGE_COLOURS[0].rgb!) <= 45, "amber");
  assert.ok(sat(EDGE_COLOURS[1].rgb!) < 0.3, "steel is near grey");
  for (const id of ["blue", "teal"] as const) { const h = hue(edgeRgb(id)); assert.ok(h >= 160 && h <= 230, `${id} ${h.toFixed(0)}`); }
  assert.deepEqual(edgeRgb("read", "warm"), EDGE_COLOURS[0].rgb);
  assert.deepEqual(edgeRgb("read", "neutral"), EDGE_COLOURS[0].rgb);
  const calm = hue(edgeRgb("read", "calm")); assert.ok(calm >= 160 && calm <= 230, "calm is blue-teal");
  // The stylesheet: Amber on :root, one attribute per other colour, the calm side for "Follow the read".
  const trip = (c: Rgb) => c.join(" ");
  assert.ok(glassCss.includes(`:root {\n  --bc-edge: ${EDGE_STRENGTH_DEFAULT};\n  --bc-rim: ${trip(EDGE_COLOURS[0].rgb!)};\n  --bc-rim-k: calc(2 * var(--bc-edge));\n}`));
  for (const c of EDGE_COLOURS.slice(1, 4)) assert.ok(glassCss.includes(`\nhtml[data-edge="${c.id}"] { --bc-rim: ${trip(c.rgb!)}; }`), c.id);
  assert.ok(glassCss.includes(`\nhtml[data-edge="read"][data-glass-mood="calm"] { --bc-rim: ${trip(EDGE_READ_COLOURS.calm)}; }`));
  assert.match(read("client/src/components/GlassBackdrop.tsx"), /document\.documentElement\.setAttribute\("data-glass-mood", mood\)/);
  // Every glass rim takes the colour: the card rims and the tab bar through --bc-glass-rim, the sections directly.
  assert.ok(glassCss.includes(`--bc-glass-rim: rgb(var(--bc-rim) / calc(${GLASS_MATERIAL.rim} * var(--bc-rim-k)));`));
  assert.match(glassCss, /\.bc-tabbar \{[^}]*box-shadow: inset 0 1px 0 0 var\(--bc-glass-rim\)/);
  for (const m of sectionCss.matchAll(/rgb\(([^)]*)\)/g)) assert.ok(m[1].startsWith("var(--bc-rim") || m[1].startsWith(SECTION_PLATE.steel.join(" ")), `a colour that is not the edge or the steel: ${m[0]}`);
});

test("one Off everywhere: whatever Settings names Off draws no rim and keeps a card's grey top line, after load and before it", () => {
  // Review of #350: Settings named anything under 0.125 "Off", but data-edge-off was set only at 0.005 or less, so 1% to
  // 12% read "Off" and still drew a faint rim with no grey line. One threshold now: shared/glass.ts EDGE_OFF_BELOW.
  assert.equal(EDGE_OFF_BELOW, 0.125);
  const html = read("client/index.html");
  const src = html.match(/<script>(\(function\(\)\{var d=document\.documentElement;try\{var c=localStorage\.getItem\("batcave:edge-colour"\)[\s\S]*?)<\/script>/)?.[1];
  assert.ok(src, "the edge script");
  const prePaintOff = (v: number) => {
    const attrs: Record<string, string> = {};
    const documentElement = { setAttribute: (k: string, x: string) => { attrs[k] = x; }, style: { setProperty: () => {} } };
    const localStorage = { getItem: (k: string) => (k === EDGE_STRENGTH_KEY ? String(v) : null) };
    vm.runInNewContext(src!, { document: { documentElement }, localStorage, isFinite, Number, Math, String });
    return "data-edge-off" in attrs;
  };
  // Every slider step (0 to 100 by 1), the presets and the values either side of the threshold.
  const values = [...Array.from({ length: 101 }, (_, i) => i / 100), 0.005, 0.124, 0.1249, 0.125, 0.1251, 0.126];
  for (const v of values) {
    const off = edgeStrengthName(v) === "Off";
    assert.equal(edgeIsOff(v), off, `edgeIsOff at ${v}`);
    assert.equal(prePaintOff(v), off, `the script before first paint at ${v}`);
    assert.equal(edgeFactor(v) === 0, off, `no rim at ${v} exactly where Settings says Off`);
  }
  assert.equal(edgeStrengthName(0.05), "Off");
  assert.equal(prePaintOff(0.05), true, "5% reads Off and is Off");
  assert.equal(prePaintOff(0.125), false);
  // After load: ThemeContext uses the same test.
  const ctx = read("client/src/components/ThemeContext.tsx");
  assert.match(ctx, /if \(edgeIsOff\(edgeStrength\)\) root\.setAttribute\("data-edge-off", ""\);/);
  assert.ok(!/edgeStrength <= 0\.005/.test(ctx));
  assert.match(src!, new RegExp(`if\\(v<${EDGE_OFF_BELOW}\\)d\\.setAttribute\\("data-edge-off",""\\);`));
  // The stylesheet: at Off every rim's factor is 0 (every edge alpha is a figure times --bc-rim-k, checked below), and the
  // grey top line of a card's Details is cleared only while data-edge-off is absent.
  assert.ok(glassCss.includes(`\nhtml[data-edge-off] { --bc-rim-k: 0; }`), "no rim at Off");
  assert.match(rule(`${G}:not([data-edge-off]) .bc-section[data-open="1"]`), /^\s*border-top-color: transparent;\s*$/);
  for (const r0 of rules) if (/border-top-color/.test(r0.body)) assert.ok(r0.sel.includes(":not([data-edge-off])"), `the grey line is cleared at Off: ${r0.sel.slice(0, 80)}`);
});

test("edge strength: Off removes every rim, Subtle is the material's own figures, Bold doubles them; text never changes", () => {
  assert.equal(edgeFactor(0), 0);
  assert.equal(edgeFactor(EDGE_STRENGTH_DEFAULT), 1);
  assert.equal(edgeFactor(1), 2);
  assert.deepEqual(EDGE_STRENGTH_PRESETS.map((p) => edgeStrengthName(p.value)), ["Off", "Subtle", "Bold"]);
  // Every edge alpha in the stylesheet is a figure times --bc-rim-k, so at Off every one is 0.
  const alphas = [...sectionCss.matchAll(/rgb\(var\(--bc-rim\) \/ ([^;\n]+?)\)(?:,|;)/g)].map((m) => m[1]);
  assert.equal(alphas.length, 7, "four lines on an outer section, three inside");
  for (const a of alphas) assert.match(a, /^calc\([\d.]+ \* var\(--bc-rim-k\)( \* var\(--bc-heat, 1\))?\)$/, a);
  // Strength reaches nothing but the edge: no text colour, fill or plate in the block uses it, and the plate is a fixed figure.
  for (const r0 of rules) for (const decl of r0.body.split(";")) {
    if (/--bc-rim-k|--bc-edge/.test(decl)) assert.match(decl.trim(), /^box-shadow:/, `strength reaches ${decl.trim().slice(0, 60)}`);
  }
  assert.ok(!/\bcolor:/.test(sectionCss.replace(/\/\*[\s\S]*?\*\//g, "").replace(/background-|border-top-color/g, "")), "no text colour in the block");
  // At Bold and warm the brightest line is still under full strength.
  assert.ok(SECTION_EDGE.top * edgeFactor(1) * SECTION_EDGE.warm <= 1.08, "the top line at Bold, warm, is at most full strength (clamped at 1)");
});

test("every edge colour is there to see on the plate at Subtle and never a glare, in every theme from Clear to near Solid", (t) => {
  const report: string[] = [];
  for (const [id, c] of [...EDGE_COLOURS.filter((x) => x.rgb).map((x) => [x.id, x.rgb!] as [string, Rgb]), ["read calm", EDGE_READ_COLOURS.calm] as [string, Rgb]]) {
    let lo = Infinity, hi = 0;
    for (const tn of THEMES) for (const v of [0, 0.5, 0.99]) for (const b of backdrops(THEME[tn])) {
      const ground = smoke(over(THEME[tn].card, at(THEME[tn], v), b.c));
      // The top line at Subtle, and a side line at Bold and warm.
      const top = contrastRatio(over(c, SECTION_EDGE.top * edgeFactor(0.5), ground), ground);
      const side = contrastRatio(over(c, Math.min(1, SECTION_EDGE.side * edgeFactor(1) * SECTION_EDGE.warm), ground), ground);
      lo = Math.min(lo, top); hi = Math.max(hi, side);
      assert.ok(top >= 1.5, `${id} ${tn} at ${v}: the top edge at Subtle is ${top.toFixed(2)}:1 against the plate`);
    }
    report.push(`${id} top at Subtle >= ${lo.toFixed(2)}:1, side at Bold warm <= ${hi.toFixed(2)}:1`);
    assert.ok(hi <= 6, `${id}: a side line at Bold is ${hi.toFixed(2)}:1`);
  }
  t.diagnostic(report.join("; "));
  // The edge is 1 px lines at the section's own edge: 8 px of outset at the sides and 8 px of room below keep text clear
  // of them, and along the top the toggle row's label sits mid-row (a card's Details: a 32 px row under its own 4 px top
  // padding; QuickDetails: a 44 px bordered button). What is under text is the plate, proved above.
  assert.ok(SECTION_EDGE.outsetPx >= 4 && SECTION_EDGE.bottomPx >= 4);
  assert.match(read("client/src/components/CardDetails.tsx"), /min-h-\[32px\] w-full items-center/);
  assert.match(read("client/src/components/QuickDetails.tsx"), /min-h-\[44px\] w-full items-center/);
});

test("saved per device with storage guarded, painted before the app loads, Amber at Subtle when storage is empty or throws", () => {
  assert.equal(EDGE_COLOUR_KEY, "batcave:edge-colour");
  assert.equal(EDGE_STRENGTH_KEY, "batcave:edge-strength");
  for (const junk of [null, undefined, "", "red", "RED", 3, {}, "rose"]) assert.equal(clampEdgeColour(junk), "amber", String(junk));
  for (const junk of [null, undefined, "", "  ", "abc", NaN, Infinity, {}]) assert.equal(clampEdgeStrength(junk), EDGE_STRENGTH_DEFAULT, String(junk));
  assert.equal(clampEdgeStrength("0"), 0);
  assert.equal(clampEdgeStrength(-2), 0);
  assert.equal(clampEdgeStrength(9), 1);
  const ctx = read("client/src/components/ThemeContext.tsx");
  assert.match(ctx, /try \{\n\s+const v = window\.localStorage\.getItem\(EDGE_COLOUR_KEY\);\n\s+if \(v != null\) return clampEdgeColour\(v\);\n\s+\} catch \{ \/\* storage blocked: default \*\/ \}\n\s+return EDGE_COLOUR_DEFAULT;/);
  assert.match(ctx, /try \{\n\s+const v = window\.localStorage\.getItem\(EDGE_STRENGTH_KEY\);\n\s+if \(v != null\) return clampEdgeStrength\(v\);\n\s+\} catch \{ \/\* storage blocked: default \*\/ \}\n\s+return EDGE_STRENGTH_DEFAULT;/);
  assert.match(ctx, /try \{ window\.localStorage\.setItem\(EDGE_COLOUR_KEY, v\); \} catch/);
  assert.match(ctx, /try \{ window\.localStorage\.setItem\(EDGE_STRENGTH_KEY, String\(v\)\); \} catch/);
  assert.match(ctx, /root\.setAttribute\("data-edge", edgeColour\);\n\s+root\.style\.setProperty\("--bc-edge", String\(edgeStrength\)\);/);
  // The script in client/index.html, run as the browser runs it: with nothing saved, with good values, with junk, and with
  // storage that throws. It never throws itself and never sets anything it cannot vouch for.
  const html = read("client/index.html");
  const src = html.match(/<script>(\(function\(\)\{var d=document\.documentElement;try\{var c=localStorage\.getItem\("batcave:edge-colour"\)[\s\S]*?)<\/script>/)?.[1];
  assert.ok(src, "the edge script");
  assert.ok(html.indexOf('"batcave:edge-colour"') < html.indexOf('<div id="root">'), "before the app");
  const run = (store: Record<string, string> | "throws") => {
    const attrs: Record<string, string> = {}, props: Record<string, string> = {};
    const documentElement = { setAttribute: (k: string, v: string) => { attrs[k] = v; }, style: { setProperty: (k: string, v: string) => { props[k] = v; } } };
    const localStorage = { getItem: (k: string) => { if (store === "throws") throw new Error("blocked"); return k in store ? store[k] : null; } };
    vm.runInNewContext(src!, { document: { documentElement }, localStorage, isFinite, Number, Math, String });
    return { edge: attrs["data-edge"] ?? null, strength: props["--bc-edge"] ?? null, off: "data-edge-off" in attrs, mood: attrs["data-glass-mood"] ?? null };
  };
  const none = { edge: null, strength: null, off: false, mood: null };
  assert.deepEqual(run({}), none, "nothing saved: the stylesheet's Amber at Subtle");
  assert.deepEqual(run("throws"), none, "storage throws: the same");
  assert.deepEqual(run({ "batcave:edge-colour": "blue", "batcave:edge-strength": "1" }), { ...none, edge: "blue", strength: "1" });
  assert.deepEqual(run({ "batcave:edge-colour": "red", "batcave:edge-strength": "lots", "batcave:glass-mood": "stormy" }), none, "junk is ignored");
  assert.deepEqual(run({ "batcave:edge-strength": "7" }), { ...none, strength: "1" }, "clamped");
  assert.deepEqual(run({ "batcave:edge-strength": "0" }), { ...none, strength: "0", off: true }, "Off keeps a card's grey top line");
  // Whitespace is nothing saved, as clampEdgeStrength reads it (Subtle), not 0 (Off).
  assert.deepEqual(run({ "batcave:edge-strength": "   " }), none);
  assert.equal(clampEdgeStrength("   "), EDGE_STRENGTH_DEFAULT);
  // "Follow the read" on a calm day: the last mood is painted before the read loads, so it does not flash amber.
  assert.deepEqual(run({ "batcave:edge-colour": "read", "batcave:glass-mood": "calm" }), { ...none, edge: "read", mood: "calm" });
  assert.equal(GLASS_MOOD_KEY, "batcave:glass-mood");
  const back = read("client/src/components/GlassBackdrop.tsx");
  assert.match(back, /const loaded = !!data\?\.inputs;/);
  assert.match(back, /if \(!loaded\) return;\n\s+document\.documentElement\.setAttribute\("data-glass-mood", mood\);\n\s+try \{ window\.localStorage\.setItem\(GLASS_MOOD_KEY, mood\); \} catch/);
  for (const c of EDGE_COLOURS) assert.ok(src!.includes(`c==="${c.id}"`), `the script accepts ${c.id}`);
  assert.equal((src!.match(/c==="/g) ?? []).length, EDGE_COLOURS.length, "and nothing else");
});

test("Settings: Edge colour and Edge strength beside the glass slider, full tap targets, plain words, no tiny text, no emoji", () => {
  const g = read("client/src/components/GlassPicker.tsx");
  assert.match(g, /<EdgePicker \/>\n\s+<\/section>/, "inside the Liquid glass section, after its own controls");
  // The glass controls are as they were.
  assert.match(g, /GLASS_PRESETS\.map/);
  assert.match(g, /data-testid="glass-reset"/);
  const p = read("client/src/components/EdgePicker.tsx");
  for (const s of ["Edge light", "Edge colour", "Edge strength", "EDGE_COLOURS.map", "EDGE_STRENGTH_PRESETS.map", 'type="range"', 'data-testid="edge-reset"', 'data-testid="edge-preview"', "bc-glass-range"]) assert.ok(p.includes(s), s);
  for (const m of p.matchAll(/<button[\s\S]*?className=\{?[`"]([^`"]*)/g)) assert.match(m[1], /min-h-\[44px\]/, `a button under 44 px: ${m[1].slice(0, 60)}`);
  for (const m of p.matchAll(/text-\[(\d+)px\]/g)) assert.ok(Number(m[1]) >= 10, `text at ${m[1]}px`);
  assert.ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(p), "no emoji");
  // Each choice is a radio group, as BackgroundPicker: one tab stop, arrow keys, Home and End move the choice.
  assert.equal((p.match(/role="radiogroup"/g) ?? []).length, 2);
  assert.equal((p.match(/role="radio"\n\s+aria-checked=\{on\}/g) ?? []).length, 2);
  assert.ok(!/aria-pressed/.test(p));
  assert.match(p, /tabIndex=\{on \? 0 : -1\}/);
  for (const k of ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "Home", "End"]) assert.ok(p.includes(`"${k}"`), k);
  assert.equal((p.match(/onKeyDown=\{\(e\) => onRadioKeys\(/g) ?? []).length, 2);
  assert.match(read("client/src/components/BackgroundPicker.tsx"), /role="radio"\n\s+aria-checked=\{on\}/);
  assert.match(p, /aria-valuetext=\{`\$\{pct\}, \$\{name\}`\}/);
});
