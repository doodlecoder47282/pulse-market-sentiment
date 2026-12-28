import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseLevelsFile, readLevels, readLevelsSync } from "../../server/heatseekerLevels";
import { buildGammaLevelsEnhanced, userTargets } from "../../server/gammaLevels";
import { buildLevels } from "../../server/edgeBriefing";
import { lockedTargetAlignment } from "../../server/masterAlphaFit";
import { savedLevelsMissing, savedOn } from "../../shared/savedLevels";

// Owner review 2026-12-20, R-W12 step 1 and R-W20: with no saved file the server answered with eleven fixed prices.
const OLD: Array<[string, number]> = [["t2-up", 7270], ["upper-vomma", 7265], ["upside", 7140], ["charm", 7128], ["neg-gamma", 7100], ["vanna", 7089], ["zomma", 7070], ["mopex", 7025], ["lower-vomma", 6960], ["downside", 6950], ["t2-down", 6885]];
const row = (id: string, value: number, updatedAt = 0) => ({ id, value, label: id.toUpperCase(), kind: "pin", updatedAt });
const GAMMA = { spot: 690, callWall: 700, callWallGex: 1, putWall: 680, putWallGex: -1, zeroGamma: null, maxPain: null, profile: [], gexCrossoverStrike: null };

const inDir = async (f: (file: string) => Promise<void>) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "levels-"));
  try { await f(path.join(dir, "heatseeker-levels.json")); } finally { rmSync(dir, { recursive: true, force: true }); }
};

test("no saved file: no levels, and the reason", () => inDir(async (file) => {
  for (const r of [await readLevels(file), readLevelsSync(file)]) {
    assert.deepEqual([r.levels, r.state, r.reason], [[], "none_saved", "none are saved"]);
    assert.equal(savedLevelsMissing(r), "Saved levels: not read (none are saved).");
  }
}));

test("a file that cannot be read is a different reason, and still no levels", () => inDir(async (file) => {
  for (const text of ["{", "null", '{"levels":5}']) {
    writeFileSync(file, text);
    for (const r of [await readLevels(file), readLevelsSync(file)]) {
      assert.deepEqual([r.levels, r.state], [[], "not_read"]);
      assert.equal(savedLevelsMissing(r), "Saved levels: not read (the saved levels file could not be read).");
    }
  }
}));

test("the owner's own levels come back as saved", () => inDir(async (file) => {
  const mine = [row("upside", 7010, 1_765_000_000_000), row("lvl-new-a", 6900, 1_765_000_000_000)];
  writeFileSync(file, JSON.stringify({ version: 1, updatedAt: 1_765_000_000_000, levels: mine }));
  const r = await readLevels(file);
  assert.deepEqual([r.levels, r.state, r.reason], [mine, "ok", null]);
  assert.equal(savedLevelsMissing(r), null);
  assert.equal(savedOn(Date.parse("2026-12-02T17:00:00Z")), ", saved Dec 2, 2026");
  assert.equal(savedOn(0), ", save date not kept");
}));

test("an old default that was carried into the file untouched is left out; one the owner changed or entered is kept", () => {
  const file = { version: 1, updatedAt: 5, levels: OLD.map(([id, v]) => row(id, v)) };
  assert.deepEqual([parseLevelsFile(JSON.stringify(file)).levels, parseLevelsFile(JSON.stringify(file)).state], [[], "none_saved"]);
  file.levels[2] = row("upside", 7155);            // edited, from before edits were stamped
  file.levels[3] = row("charm", 7128, 9);          // entered by the owner at the same price
  assert.deepEqual(parseLevelsFile(JSON.stringify(file)).levels.map((l) => l.value), [7155, 7128]);
});

test("every reader gets nothing when nothing is saved: chart targets, Edge Lab brief, model alignment", () => {
  // The repository has no saved file, so these read the real store with nothing in it.
  assert.ok(Object.values(userTargets()).every((v) => v === null), JSON.stringify(userTargets()));
  const g = buildGammaLevelsEnhanced(GAMMA as any, 690);
  assert.deepEqual(g.weeklyTargets, { upside: null, downside: null, t2Up: null, t2Down: null }, "never a price of 0");
  assert.deepEqual([g.vanna, g.charm, g.zomma, g.mopex, g.negGamma, g.vommaUpper, g.vommaLower], Array(7).fill(null));
  const b = buildLevels("SPX", readLevelsSync("/nonexistent/levels.json"), null, null);
  assert.deepEqual([b.upside, b.downside, b.charm, b.vomma.up, b.vomma.down, b.targets.shown], [null, null, null, null, null, false]);
  assert.equal(b.targets.note, "Saved levels: not read (none are saved). Enter them in Heatseeker.");
  const a = lockedTargetAlignment("LONG", 7000, "^GSPC", userTargets());
  assert.equal(a.bias, "n/a");
  assert.match(a.note, /^Saved levels not read/);
  assert.doesNotMatch(a.note, /\d{4}/);
  const saved = { ...userTargets(), vanna: 6980, charm: 7020, upside: 7050, downside: 6900, t2Down: 6850 };
  assert.match(lockedTargetAlignment("LONG", 7000, "^GSPC", saved).note, /VANNA 6980.*UPSIDE 7050/);
});

test("the old prices are nowhere in the server or the client but the list that removes them", () => {
  const src = readFileSync("server/masterAlpha.ts", "utf8") + readFileSync("server/masterAlphaFit.ts", "utf8") + readFileSync("server/gammaLevels.ts", "utf8") + readFileSync("client/src/components/heatseeker/heatData.tsx", "utf8");
  for (const [, v] of OLD) assert.ok(!src.includes(String(v)), String(v));
  const heat = readFileSync("client/src/components/Heatseeker.tsx", "utf8");
  // The header, the heatmap and the profile put the reason in their Details, which Copy for AI carries; the profile says it on its face.
  assert.equal(heat.match(/^\s+savedNote(,| && `)/gm)?.length, 3);
  assert.match(heat, /data-testid="saved-levels-not-read">\{savedNote\}/);
});
