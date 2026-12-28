// R-W10: the seven names' inferred spreads on the Mag 7 panel (shared/structures.ts spreadSet), from the stored record.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sampleActiveFlow } from "../../server/activeFlowSample";
import { wordCount } from "../../shared/aiContext";
import { FLOW_BANNED } from "../../shared/flowRead";
import { etWallToEpochMs } from "../../shared/exchangeCalendar";
import { kindText, spreadSet, spreadsDetailLines, spreadsStateLine, structureLine, type StructuresView } from "../../shared/structures";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const NOW = etWallToEpochMs("2026-12-28", 11 * 60);
const view = (symbol: string, st: "sample" | "none" | "not_read" = "sample") => sampleActiveFlow(symbol, st, NOW).structures;

test("the seven together: only rows that qualify, largest first, each name kept", () => {
  const views = ["NVDA", "AAPL", "TSLA"].map((s) => view(s)), s = spreadSet(views, NOW);
  assert.equal(s.state, "ok");
  assert.equal(s.rows.length, views.reduce((n, v) => n + v.rows.filter((r) => r.face).length, 0));
  assert.ok(s.rows.every((r) => r.face)); assert.ok(views.some((v) => v.rows.some((r) => !r.face)), "the sample holds rows that do not qualify");
  const d = s.rows.map((r) => r.dollars ?? -1); assert.deepEqual(d, [...d].sort((a, b) => b - a));
  assert.deepEqual(s.names.map((n) => [n.symbol, n.found]), views.map((v) => [v.symbol, v.rows.filter((r) => r.face).length]));
});

test("always labelled inferred, on the title, on every row and in the Details", () => {
  const s = spreadSet([view("NVDA")], NOW);
  for (const r of s.rows) { assert.match(kindText(r), /^inferred /); assert.match(structureLine(r), /inferred/); }
  const lines = spreadsDetailLines(s);
  assert.match(lines[0], /^Inferred spreads, last \d+ days, from the chain reads already stored: NVDA \d+\.$/);
  assert.ok(lines.some((l) => /^Inferred, never confirmed/.test(l)));
  for (const l of lines) assert.doesNotMatch(l, FLOW_BANNED, l);
  assert.match(read("client/src/components/panels/Mag7Spreads.tsx"), /\{SPREADS_TITLE\}[\s\S]*\{kindText\(s\)\}/);
});

test("not read, none and failed are three different lines, and a name not read is never a name with none", () => {
  const none = view("AAPL", "none"), gone = view("NVDA", "not_read");
  assert.deepEqual([none.state, gone.state], ["none", "not_read"]);
  const lines = [spreadSet([none, gone], NOW), spreadSet([gone], NOW), spreadSet([none], NOW)].map((x) => spreadsStateLine(x)!);
  assert.deepEqual([...lines, spreadsStateLine(null, true), spreadsStateLine(null)], ["Inferred spreads: partly read.", "Inferred spreads: not read.", "Inferred spreads: none.", "Inferred spreads: not read.", "Inferred spreads: being read."]);
  for (const l of lines) assert.ok(wordCount(l) <= 4);
  assert.match(spreadsDetailLines(null, true)[0], /because the request failed/);
  assert.match(spreadsDetailLines(spreadSet([none, gone], NOW)).join("\n"), /Not read: NVDA \(database read failed\)/);
});

test("the route reads the stored record of the seven names and asks Schwab for nothing", () => {
  const src = read("server/activeFlow.ts"), fn = src.slice(src.indexOf("async function structuresOf"), src.indexOf("export function registerActiveFlowRoutes"));
  assert.match(fn, /MAG7_TIDE_SYMBOLS/); assert.match(fn, /readStructuresInput\(symbol, nowMs\)/);
  assert.doesNotMatch(fn, /getOptionChain|getQuotes|getPriceHistory/);
  const input = src.slice(src.indexOf("export async function readStructuresInput"), src.indexOf("const heldStructures"));
  assert.doesNotMatch(input, /getOptionChain|getQuotes|getPriceHistory/);
  const flow = read("server/flow.ts"), list = flow.slice(flow.indexOf("const MAG7_SYMBOLS"), flow.indexOf("];", flow.indexOf("const MAG7_SYMBOLS")));
  assert.deepEqual([...list.matchAll(/chainSymbol: "([A-Z]+)"/g)].map((m) => m[1]).sort(), ["AAPL", "AMZN", "GOOGL", "META", "MSFT", "NVDA", "TSLA"]);
});
