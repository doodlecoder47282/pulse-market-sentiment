// Writes the "glass text lifts" block of client/src/index.css from tests/quant/glass-text.ts:
//   node --experimental-transform-types --no-warnings --import ./tests/quant/loader/register.mjs script/glass-text-lifts.ts
// tests/quant/liquid-glass-text.test.ts fails when the block in the stylesheet differs from what this writes.
import { readFileSync, writeFileSync } from "node:fs";
import { BEGIN, END, computeLifts, cssBlock } from "../tests/quant/glass-text";

const path = new URL("../client/src/index.css", import.meta.url);
const css = readFileSync(path, "utf8");
const { lifts, impossible } = computeLifts();
if (impossible.length) { console.error("no lift holds for:", impossible); process.exit(1); }
const intro = `/* Coloured text on glass. A glass surface lets the pools through, so its ground is lighter (dark themes) or darker
   (light theme) than at Solid. Each text colour class the app uses is drawn on glass a little lighter in the dark themes
   and a little darker in the light theme, same hue and saturation, by the smallest step (0.5 points of HSL lightness)
   that keeps every pair at min(4.5, the same pair at Solid) at every slider step over every backdrop: on a plain card, a
   card inside a card, a plate or strip, a chart plate, the header, the desktop tab row, a sheet, and (dark themes) inside
   a box in a dark surface colour or a light tint. A colour already at 40-60% opacity that cannot get light enough is made a
   little more opaque. In the light theme boxes with a fill of their own read as at Solid, so the lift stays outside them.
   At Solid none of this applies. */`;
const block = `${intro}\n${cssBlock(lifts)}`;
let out: string;
const a = css.indexOf("/* Coloured text on glass."), b = css.indexOf(END);
if (a >= 0 && b >= 0) out = css.slice(0, a) + block + css.slice(b + END.length);
else { const at = css.indexOf("/* Chart plates. Lines, gridlines"); out = css.slice(0, at) + block + "\n\n" + css.slice(at); }
writeFileSync(path, out);
console.log(`${lifts.filter((l) => l.dL !== 0 || l.glassAlpha !== l.alpha).length} text classes lifted on glass`);
