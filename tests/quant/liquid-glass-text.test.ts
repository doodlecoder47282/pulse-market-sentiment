// Liquid glass, coloured text written straight on a glass surface, in the dark themes (the light theme stays solid). Model
// and lifts in tests/quant/glass-text.ts; the CSS block is written by script/glass-text-lifts.ts. Every text-* colour class
// used in client/src, on every glass surface (a plain card, a card inside a card, a plate or strip, a chart plate, the
// header, the desktop tab row, a sheet, inside the Signals card, and inside a box in a dark surface colour at its underlay
// strength, a card with its own background, or a light tint, so child text is included), in black, navy, navy glow and
// graphite, at every slider step from 0 to 1 by 0.01, over every backdrop the pools can make: at least min(4.5, the same
// colour on the same surface at Solid), using the colour the stylesheet actually draws on glass.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  GROUP_THEMES, MAX_LIFT_L, PLACED, UNREADABLE, computeLifts, cssBlock, currentBlock, groundsFor, liftedFromCss, rgbToHsl, textTokens, worstFor,
  type Check,
} from "./glass-text";
import { AA, THEME, colourOf, type ThemeName } from "./glass-pairs";

const tokens = textTokens();
const { lifts, impossible } = computeLifts();

test("the stylesheet's glass text lifts are the ones the model computes, and every colour has one that holds", () => {
  assert.ok(tokens.length >= 150, `${tokens.length} text colour classes in use`);
  assert.deepEqual(impossible, [], "colours no lightness step (or opacity step) can hold: a surface floor would have to rise");
  assert.equal(currentBlock(), cssBlock(lifts), "index.css is out of date: run script/glass-text-lifts.ts");
});

test("every text colour in use, on every glass surface, at every step: at least min(4.5, the same colour at Solid)", (t) => {
  const below: string[] = [];
  let worst: (Check & { token: string }) | null = null;
  let checked = 0;
  for (const tok of tokens) for (const tn of GROUP_THEMES.dark) {
    const th = THEME[tn];
    const c = colourOf(tok.body, th)!;
    const l = liftedFromCss(tok.cls, tn);
    const w = worstFor(c.rgb!, l ? l.rgb : c.rgb!, c.alpha, th, groundsFor(), false, l?.alpha ?? c.alpha);
    checked++;
    if (!w) continue;
    const need = Math.min(AA, w.solid);
    if (w.glass < need - 1e-9) below.push(`${tok.cls} ${tn} on ${w.ground} at ${w.v} (${w.where}): ${w.glass.toFixed(2)} against ${w.solid.toFixed(2)} at Solid`);
    if (!worst || w.glass - need < worst.glass - Math.min(AA, worst.solid)) worst = { ...w, token: tok.cls };
  }
  assert.deepEqual(below, []);
  t.diagnostic(`${tokens.length} classes x 4 dark themes (${checked}), each over ${groundsFor().length} grounds, 101 steps; opaque colours on the lightest and darkest backdrop (exact for them), translucent colours on all ${48} backdrops; left out: under ${UNREADABLE}:1 at Solid (the surface's own colour), or darker than the surface and under ${PLACED}:1`);
  if (worst) t.diagnostic(`closest to the rule: ${worst.token} ${worst.theme} on ${worst.ground} at ${worst.v} (${worst.where}): ${worst.glass.toFixed(2)} against ${worst.solid.toFixed(2)} at Solid`);
});

test("a lift keeps the colour: same hue and saturation, never past 85% lightness, reds stay red, greens green", (t) => {
  const moved = lifts.filter((l) => l.dL !== 0 || l.glassAlpha !== l.alpha);
  for (const l of moved) {
    const [h0, s0, l0] = rgbToHsl(l.orig), [h1, s1, l1] = rgbToHsl(l.glass);
    const name = `${l.token.cls}${l.theme ? ` (${l.theme})` : ""}`;
    // (Near grey, a hue is a rounding of one or two units of a channel, so it is not compared there.)
    if (s0 > 20 && s1 > 20) assert.ok(Math.min(Math.abs(h1 - h0), 360 - Math.abs(h1 - h0)) <= 3, `${name}: hue ${h0.toFixed(0)} -> ${h1.toFixed(0)}`);
    assert.ok(l.dL >= 0, name);
    assert.ok(l1 <= Math.max(MAX_LIFT_L, l0) + 0.5, `${name}: lifted to ${l1.toFixed(1)}% lightness`);
    if (/^(?:dark:)?text-(?:red|rose)-/.test(l.token.cls)) assert.ok(l.glass[0] - Math.max(l.glass[1], l.glass[2]) >= 40, `${name} still reads red: ${l.glass}`);
    if (/^(?:dark:)?text-(?:emerald|green)-/.test(l.token.cls)) assert.ok(l.glass[1] - Math.max(l.glass[0], l.glass[2]) >= 15, `${name} still reads green: ${l.glass}`);
  }
  assert.equal(MAX_LIFT_L, 85);
  const top = moved.map((l) => rgbToHsl(l.glass)[2]).reduce((a, b) => Math.max(a, b), 0);
  t.diagnostic(`${moved.length} of ${lifts.length} class-theme colours change on glass (${moved.filter((l) => l.glassAlpha !== l.alpha).length} also more opaque); largest step ${Math.max(...moved.map((l) => l.dL))} points; lightest lifted colour ${top.toFixed(1)}%`);
  for (const cls of ["text-rose-500", "text-red-500", "text-red-400", "text-rose-400", "text-red-300/60", "text-[#9eff2e]/55", "text-emerald-400", "text-amber-400"]) {
    const l = lifts.find((x) => x.token.cls === cls);
    if (l) t.diagnostic(`${cls}: rgb(${l.orig.map(Math.round).join(", ")}) / ${l.alpha} at Solid, rgb(${l.glass.join(", ")}) / ${l.glassAlpha} on glass (+${l.dL} lightness, ${rgbToHsl(l.glass)[2].toFixed(0)}%); closest pair ${l.worst.glass.toFixed(2)} against ${l.worst.solid.toFixed(2)} at Solid (${l.worst.theme}, ${l.worst.ground})`);
  }
});

test("the light theme has no lift: it stays solid", () => {
  for (const tok of tokens) assert.equal(liftedFromCss(tok.cls, "light"), null, tok.cls);
  assert.ok(!/html:not\(\.dark\)/.test(currentBlock() ?? ""), "no light-theme selector in the block");
});

test("the review's examples, with the colour the stylesheet draws on glass", (t) => {
  const cases: [string, string, ThemeName][] = [
    ["BreadthCard badge", "text-rose-500", "navy"], ["PositionSizer / PreMarketGate", "text-red-500", "navy"],
    ["red-400", "text-red-400", "graphite"], ["rose-400", "text-rose-400", "graphite"], ["orange-500", "text-orange-500", "navy"],
    ["indigo-400", "text-indigo-400", "graphite"], ["violet-400", "text-violet-400", "graphite"], ["sky-500", "text-sky-500", "navy"],
  ];
  for (const [name, cls, tn] of cases) {
    const tok = tokens.find((x) => x.cls === cls);
    if (!tok) { t.diagnostic(`${name} ${cls}: not used in client/src`); continue; }
    const th = THEME[tn], c = colourOf(tok.body, th)!, l = liftedFromCss(cls, tn);
    const plain = worstFor(c.rgb!, l ? l.rgb : c.rgb!, c.alpha, th, groundsFor().filter((g) => g.name === "a plain card"), false, l?.alpha ?? c.alpha)!;
    t.diagnostic(`${name} ${cls} ${tn} on a plain card: ${plain.glass.toFixed(2)} at worst on glass (${plain.where} at ${plain.v}), ${plain.solid.toFixed(2)} at Solid`);
    assert.ok(plain.glass >= Math.min(AA, plain.solid) - 1e-9, name);
  }
});
