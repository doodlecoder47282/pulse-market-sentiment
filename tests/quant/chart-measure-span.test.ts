// recharts' text-measuring span (client/src/lib/chartMeasureSpan.ts): its text is edited in place, so a measure adds
// and removes no text node (each of those made Chrome restyle all of <main> under the liquid glass rules).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { patchTextContent, RECHARTS_MEASUREMENT_SPAN_ID } from "../../client/src/lib/chartMeasureSpan.ts";

const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

// A span with the parts the setter touches: its children and a native textContent that replaces them.
function fakeSpan() {
  const log: string[] = [];
  const span: any = { childNodes: [] as any[] };
  Object.defineProperty(span, "firstChild", { get() { return span.childNodes[0] ?? null; } });
  Object.defineProperty(span, "lastChild", { get() { return span.childNodes[span.childNodes.length - 1] ?? null; } });
  const native = {
    get(this: any) { return this.childNodes.map((c: any) => c.data).join(""); },
    set(this: any, v: string | null) { log.push(`replace ${JSON.stringify(v)}`); this.childNodes = v ? [{ nodeType: 3, data: v }] : []; },
  };
  return { span, native, log };
}

test("the first text makes the node; every later text edits that node's data, never replacing it", () => {
  const { span, native, log } = fakeSpan();
  patchTextContent(span, native);
  span.textContent = "7,450";
  const node = span.firstChild;
  span.textContent = 12.5;
  span.textContent = "-1.2B";
  span.textContent = "";
  span.textContent = "SPOT 7462";
  assert.deepEqual(log, ['replace "7,450"']);
  assert.equal(span.firstChild, node);
  assert.equal(span.textContent, "SPOT 7462");
  assert.equal(span.childNodes.length, 1);
  // Patched once: a second call does not wrap the setter again.
  patchTextContent(span, native);
  span.textContent = "x";
  assert.deepEqual(log, ['replace "7,450"']);
});

test("a span holding something other than one text node is set the native way", () => {
  const { span, native, log } = fakeSpan();
  span.childNodes = [{ nodeType: 1 }, { nodeType: 3, data: "a" }];
  patchTextContent(span, native);
  span.textContent = "b";
  assert.deepEqual(log, ['replace "b"']);
  assert.equal(span.textContent, "b");
});

test("the span is recharts' own (2.x, by its id) and is made before the app renders", () => {
  const lock = JSON.parse(src("package-lock.json"));
  const v = lock.packages?.["node_modules/recharts"]?.version ?? "";
  assert.match(v, /^2\./, "recharts 2.x looks its measuring span up by this id (src/util/DOMUtils.ts)");
  assert.equal(RECHARTS_MEASUREMENT_SPAN_ID, "recharts_measurement_span");
  const main = src("client/src/main.tsx");
  assert.ok(main.indexOf("installChartMeasureSpan();") > 0);
  assert.ok(main.indexOf("installChartMeasureSpan();") < main.indexOf("createRoot("), "installed before the first render");
});
