// The 0DTE map on Heatseeker is drawn the first time it comes near the screen. Its canvas is sized before that: left
// unsized, the browser stretches its blank 300 x 150 over the card (CI job 161676138741, 2560 px).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../../client/src/components/OdteForward.tsx", import.meta.url), "utf8");

test("the map's canvas is sized to its box before the drawing waits to be seen", () => {
  const draw = src.slice(src.indexOf("const cv = canvasRef.current;"), src.indexOf("ctx.clearRect("));
  const size = draw.indexOf("cv.width = W * dpr; cv.height = H * dpr;"), wait = draw.indexOf("if (!chartSeen) return;");
  assert.ok(size > 0 && wait > size, "sized first, then the wait");
  assert.doesNotMatch(draw.slice(0, size), /chartSeen/, "nothing about being seen holds the size back");
  assert.match(src, /drawDealer, chartSeen\]\);/, "it draws when it is seen");
});
