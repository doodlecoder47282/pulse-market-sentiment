// Liquid glass, coloured text written straight on a glass surface (model and lifts in tests/quant/glass-text.ts; the CSS
// block is written by script/glass-text-lifts.ts). Every text-* colour class used in client/src, on every glass surface
// (a plain card, a card inside a card, a plate or strip, a chart plate, the header, the desktop tab row, a sheet, and in
// the dark themes inside a box in a dark surface colour at its underlay strength, a card with its own background, or a
// light tint), in black, navy, navy glow, graphite and the light theme, at every slider step from 0 to 1 by 0.01, over
// the backdrop that makes that surface lightest and the one that makes it darkest: at least min(4.5, the same colour on
// the same surface at Solid), using the colour the stylesheet actually draws on glass.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  GROUP_THEMES, PLACED, computeLifts, cssBlock, currentBlock, groundsFor, liftedFromCss, rgbToHsl, textTokens, worstFor,
  type Check, type Group,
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
  let worstDark: (Check & { token: string }) | null = null, worstLight: (Check & { token: string }) | null = null;
  let checked = 0;
  for (const tok of tokens) for (const group of ["dark", "light"] as Group[]) {
    if (group === "light" && tok.darkOnly) continue;
    for (const tn of GROUP_THEMES[group]) {
      const th = THEME[tn];
      const c = colourOf(tok.body, th)!;
      const l = liftedFromCss(tok.cls, tn);
      const w = worstFor(c.rgb!, l ? l.rgb : c.rgb!, c.alpha, th, groundsFor(group), false, l?.alpha ?? c.alpha);
      checked++;
      if (!w) continue;
      const need = Math.min(AA, w.solid);
      if (w.glass < need - 1e-9) below.push(`${tok.cls} ${tn} on ${w.ground} at ${w.v} (${w.where}): ${w.glass.toFixed(2)} against ${w.solid.toFixed(2)} at Solid`);
      const r = { ...w, token: tok.cls };
      if (group === "dark" && (!worstDark || w.glass - need < worstDark.glass - Math.min(AA, worstDark.solid))) worstDark = r;
      if (group === "light" && (!worstLight || w.glass - need < worstLight.glass - Math.min(AA, worstLight.solid))) worstLight = r;
    }
  }
  assert.deepEqual(below, []);
  t.diagnostic(`${tokens.length} classes, ${checked} class-theme pairs, each over ${groundsFor("dark").length} grounds (dark) / ${groundsFor("light").length} (light), 101 steps, both extreme backdrops; colours under ${PLACED}:1 on a surface at Solid are taken as not written there`);
  for (const w of [worstDark, worstLight]) if (w) t.diagnostic(`closest to the rule: ${w.token} ${w.theme} on ${w.ground} at ${w.v} (${w.where}): ${w.glass.toFixed(2)} against ${w.solid.toFixed(2)} at Solid`);
});

test("a lift keeps the colour: same hue and saturation, lighter in the dark themes, darker in the light one; reds stay red, greens green", (t) => {
  const moved = lifts.filter((l) => l.dL !== 0 || l.glassAlpha !== l.alpha);
  for (const l of moved) {
    const [h0, s0] = rgbToHsl(l.orig), [h1, s1, l1] = rgbToHsl(l.glass);
    const name = `${l.token.cls} (${l.group}${l.theme ? ` ${l.theme}` : ""})`;
    // (Near white or near grey, a hue is a rounding of one or two units of a channel, so it is not compared there.)
    if (s0 > 20 && s1 > 20 && l1 < 92) assert.ok(Math.min(Math.abs(h1 - h0), 360 - Math.abs(h1 - h0)) <= 3, `${name}: hue ${h0.toFixed(0)} -> ${h1.toFixed(0)}`);
    assert.ok(l.group === "dark" ? l.dL >= 0 : l.dL <= 0, name);
    assert.ok(Math.abs(l.dL) <= 40, name);
    if (/^(?:dark:)?text-(?:red|rose)-/.test(l.token.cls)) assert.ok(l.glass[0] - Math.max(l.glass[1], l.glass[2]) >= 40, `${name} still reads red: ${l.glass}`);
    if (/^(?:dark:)?text-(?:emerald|green)-/.test(l.token.cls)) assert.ok(l.glass[1] - Math.max(l.glass[0], l.glass[2]) >= 15, `${name} still reads green: ${l.glass}`);
  }
  t.diagnostic(`${moved.length} of ${lifts.length} class-theme colours change on glass; largest lightness step ${Math.max(...moved.map((l) => Math.abs(l.dL)))} points`);
  for (const cls of ["text-rose-500", "text-red-500", "text-red-400", "text-rose-400", "text-emerald-400", "text-green-400", "text-amber-400"]) {
    for (const g of ["dark", "light"] as Group[]) {
      const l = lifts.find((x) => x.token.cls === cls && x.group === g);
      if (l) t.diagnostic(`${cls} ${g}: rgb(${l.orig.map(Math.round).join(", ")}) at Solid, rgb(${l.glass.join(", ")}) on glass (${l.dL >= 0 ? "+" : ""}${l.dL} lightness); closest pair ${l.worst.glass.toFixed(2)} against ${l.worst.solid.toFixed(2)} at Solid (${l.worst.theme}, ${l.worst.ground})`);
    }
  }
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
    const plain = worstFor(c.rgb!, l ? l.rgb : c.rgb!, c.alpha, th, groundsFor("dark").filter((g) => g.name === "a plain card"), false, l?.alpha ?? c.alpha)!;
    t.diagnostic(`${name} ${cls} ${tn} on a plain card: ${plain.glass.toFixed(2)} at worst on glass (${plain.where} at ${plain.v}), ${plain.solid.toFixed(2)} at Solid`);
    assert.ok(plain.glass >= Math.min(AA, plain.solid) - 1e-9, name);
  }
});
