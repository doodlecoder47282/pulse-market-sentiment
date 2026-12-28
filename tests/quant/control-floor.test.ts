// The floor reaches the News and Edge Lab tabs only. From 1024 px: buttons keep the site's own rule, word for word (desktop buttons look as they always have), and the 24 px
// floor for details lines, text boxes, sliders and switches is a default that never shrinks one that asks for more.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("../../client/src/", import.meta.url).pathname;
const css = readFileSync(join(ROOT, "index.css"), "utf8");
const block = /\/\* control floor[\s\S]*?\/\* end control floor \*\//.exec(css)![0];
const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(d, f.name)) : /\.tsx$/.test(f.name) ? [join(d, f.name)] : []));
const OWNED = files(join(ROOT, "components")).filter((f) => /\/edgelab\/|\/(EdgeLabPanel|NewsPanel)\.tsx$/.test(f));

test("the button rule is the one the site has always had, and the scan leaves the base page as it is", () => {
  assert.ok(css.includes(`@media (min-width: 1024px) {
  button:not([role="checkbox"]):not([role="radio"]):not([role="switch"]),
  [role="button"],
  [role="tab"],
  select {
    min-height: 24px !important;
    min-width: 24px !important;
  }
}
`));
  assert.doesNotMatch(block.replace(/\/\*[\s\S]*?\*\//g, ""), /button|"tab"|select/);
  assert.doesNotMatch(readFileSync(new URL("../ux/phone-layout-scan.mjs", import.meta.url), "utf8"), /control floor|sameFloor|insertRule/);
});

test("the default has no weight and nothing in the floor is !important, so a 44 px row and a 140 px box keep their size", () => {
  assert.doesNotMatch(block.replace(/\/\*[\s\S]*?\*\//g, ""), /!important/);
  const rules = block.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => /min-height/.test(l));
  assert.equal(rules.length, 2);
  // One default of zero specificity; the second only reaches classes that ask for less than 24.
  assert.ok(rules[0].trim().startsWith(":where(.bc-control-floor) :where(summary")); assert.ok(rules[1].trim().startsWith(".bc-control-floor :is(summary"));
  const lifted = [...rules[1].matchAll(/\[class~="([^"]+)"\]/g)].map((m) => m[1]);
  assert.ok(lifted.length >= 3);
  for (const c of lifted) assert.ok(px(c) < 24, `${c} asks for ${px(c)} px and must not be capped`);
});

test("only the News and Edge Lab tabs carry the floor, so no card on Models, Chart or Trade Desk moves", () => {
  const marked = files(ROOT).filter((f) => /bc-control-floor/.test(readFileSync(f, "utf8"))).map((f) => f.slice(ROOT.length)).sort();
  assert.deepEqual(marked, ["components/EdgeLabPanel.tsx", "components/NewsPanel.tsx"]);
});

/** The height a min-h class asks for at the laptop's 15 px root. */
function px(cls: string): number {
  const v = cls.replace(/^(\w+:)*min-h-/, "");
  const m = /^\[([\d.]+)(px|rem)\]$/.exec(v);
  return m ? Number(m[1]) * (m[2] === "rem" ? 15 : 1) : v === "px" ? 1 : Number(v) * 0.25 * 15;
}

test("every class on those two tabs that asks a control for less than 24 px is lifted back to 24", () => {
  const missing = new Set<string>();
  for (const f of OWNED) for (const m of readFileSync(f, "utf8").matchAll(/<(?:summary|input|Input|textarea|Textarea|Switch)\b[\s\S]{0,900}?(?=>\s|>$|\/>)/g)) {
    for (const [cls] of m[0].matchAll(/(?<![\w-])(?:(?:sm|md|lg|xl):)*min-h-(?:\d+(?:\.\d+)?|px|\[[\d.]+(?:px|rem)\])/g)) {
      if (px(cls) < 24 && !block.includes(`[class~="${cls}"]`)) missing.add(cls);
    }
  }
  assert.deepEqual([...missing], []);
});
