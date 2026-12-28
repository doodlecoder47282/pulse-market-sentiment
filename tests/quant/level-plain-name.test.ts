// R-W12 (owner review 2026-12-20): the 0DTE Greek map names its saved levels in plain words, the technical name on tap.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { plainLevelNames } from "../../shared/levelPlainName";

const LEVELS = [
  { value: 7270, label: "T2 UP", kind: "upside" as const },
  { value: 7265, label: "UPPER VOMMA", kind: "vomma" as const },
  { value: 7140, label: "UPSIDE", kind: "upside" as const },
  { value: 7128, label: "CHARM", kind: "pin" as const },
  { value: 7025, label: "MOPEX", kind: "pin" as const },
  { value: 6960, label: "LOWER VOMMA", kind: "vomma" as const },
  { value: 6950, label: "DOWNSIDE", kind: "downside" as const },
  { value: 6885, label: "T2 DOWN", kind: "downside" as const },
];

test("plain names: upside and downside pivots by where they sit, pins, numbered from the price out", () => {
  const out = plainLevelNames(LEVELS, 7100);
  assert.deepEqual(out.map((l) => l.plain), ["Upside pivot 3", "Upside pivot 2", "Upside pivot 1", "Saved pin 1", "Saved pin 2", "Downside pivot 1", "Downside pivot 2", "Downside pivot 3"]);
  assert.deepEqual(out.map((l) => l.label), LEVELS.map((l) => l.label), "the technical name is kept");
  // The price above a level saved as "upside": it reads as a downside pivot now.
  const above = plainLevelNames(LEVELS, 7322);
  assert.equal(above[0].plain, "Downside pivot 1");
  assert.ok(above.every((l) => l.side !== "up"));
  // One of a kind: no number.
  assert.deepEqual(plainLevelNames([{ value: 10, label: "MOPEX", kind: "pin" }], 9).map((l) => l.plain), ["Saved pin"]);
  // No price: named by kind.
  assert.deepEqual(plainLevelNames([{ value: 10, label: "T2 DOWN", kind: "downside" }, { value: 12, label: "T2 UP", kind: "upside" }], NaN).map((l) => l.plain), ["Downside pivot", "Upside pivot"]);
  for (const l of out) assert.ok(!/\b(buy|sell|take|will|target|bias)\b/i.test(l.plain), l.plain);
});

test("the Greek map draws the plain name on its strike rows, the technical name on tap, never the saved label alone", () => {
  const src = readFileSync(new URL("../../client/src/components/Heatseeker.tsx", import.meta.url), "utf8");
  assert.match(src, /plainLevelNames\(/, "the plain names are built");
  assert.match(src, /function LevelChip\(/, "a chip that shows the technical name on tap");
  assert.ok(!/>\s*\{lockedHit\.label\}/.test(src), "the row chip no longer prints the saved label as its name");
});
