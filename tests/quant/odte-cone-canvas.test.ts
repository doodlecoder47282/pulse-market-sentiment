// The 0DTE map on Heatseeker is drawn the first time it comes near the screen. Before that it must not be on the page
// as an unsized canvas: the browser stretches its blank 300 x 150 over the card (CI job 161676138741, 2560 px).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../../client/src/components/OdteForward.tsx", import.meta.url), "utf8");

test("the canvas is on the page only when it is drawn, and its box keeps the chart's height", () => {
  assert.equal(src.match(/<canvas\b/g)?.length, 1);
  assert.match(src, /\{drawReady && <canvas ref=\{canvasRef\}/);
  assert.match(src, /const drawReady = chartSeen && wrapW >= 80 && geo != null;/);
  const box = src.slice(src.indexOf("ref={setWrap}"), src.indexOf("{drawReady && <canvas"));
  assert.match(box, /style=\{\{ height: H \}\}/);
});

test("the drawing waits for the same condition and is sized to the width it is shown at", () => {
  assert.match(src, /if \(!cv \|\| !data \|\| !w \|\| !ok \|\| !geo \|\| !drawReady\) return;/);
  assert.match(src, /cv\.width = W \* dpr; cv\.height = H \* dpr;/);
  assert.match(src, /drawDealer, drawReady\]\);/, "it draws when the canvas arrives");
});
