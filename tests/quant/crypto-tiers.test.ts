import { test } from "node:test";
import assert from "node:assert/strict";
import { attentionMarks, tierLine, tierOf, tierReadout, TIER_MIN_SAMPLE } from "../../shared/cryptoTiers";
import type { ReplayRow } from "../../shared/cryptoReplay";

test("a tier is the count of attention marks recorded at the signal; nothing recorded is its own tier", () => {
  assert.equal(tierOf({}), "unread");
  assert.equal(tierOf({ boosted: false, narrativeHits: [], bskyMentions1h: 0 }), "none");
  assert.equal(tierOf({ boosted: true, narrativeHits: [], bskyMentions1h: 2 }), "one");
  assert.equal(tierOf({ boosted: true, narrativeHits: ["ai"], bskyMentions1h: null }), "two_plus");
  assert.deepEqual(attentionMarks({ boosted: null, narrativeHits: ["ai"], bskyMentions1h: 5 }), { marks: ["narrative match", "3+ Bluesky mentions in the hour"], read: 2 });
  // One recorded and negative is "none", not "unread": the desk did look.
  assert.equal(tierOf({ boosted: false }), "none");
});

const row = (k: number, outcome: string, f: ReplayRow["features"]): ReplayRow => ({
  id: `r${k}`, detectedAt: 1_800_000_000_000 + k * 60_000, verdict: "WATCH", coinKey: `c${k}`, outcome,
  mcapAtSignal: 40_000, liquidityAtSignal: 15_000, peakMcap: outcome === "DOUBLED" ? 90_000 : 41_000, features: f,
} as unknown as ReplayRow);

test("the readout counts wins two ways and never gives a rate from under the minimum", () => {
  const rows: ReplayRow[] = [];
  let k = 0;
  // 80 boosted coins with a narrative: 30 doubled, 30 rugged, 20 with no outcome.
  for (let j = 0; j < 30; j++) rows.push(row(k++, "DOUBLED", { boosted: true, narrativeHits: ["x"] }));
  for (let j = 0; j < 30; j++) rows.push(row(k++, "RUGGED", { boosted: true, narrativeHits: ["x"] }));
  for (let j = 0; j < 20; j++) rows.push(row(k++, "NO_DATA", { boosted: true, narrativeHits: ["x"] }));
  // 10 with one mark: too few to give a rate.
  for (let j = 0; j < 3; j++) rows.push(row(k++, "DOUBLED", { boosted: true, narrativeHits: [] }));
  for (let j = 0; j < 7; j++) rows.push(row(k++, "DEAD", { boosted: true, narrativeHits: [] }));
  rows.push(row(k++, "OPEN", { boosted: true, narrativeHits: ["x"] })); // not graded: left out
  const r = tierReadout(rows);
  assert.equal(r.considered, 90);
  const two = r.tiers.find((t) => t.id === "two_plus")!;
  assert.deepEqual([two.coins, two.priced, two.noData, two.wins, two.winSharePriced, two.winShareAll, two.insufficient], [80, 60, 20, 30, 50, 37.5, false]);
  assert.match(two.line, /^Coins with two or more attention marks at the first signal: 80 logged\. 30 later touched 2x or the target cap: 50% of the 60 with a known outcome, 37\.5% in the worst case, with the 20 that have no outcome on record counted as losses\./);
  assert.doesNotMatch(r.caveats.join(" ") + two.line, /plan with|returned/);
  const one = r.tiers.find((t) => t.id === "one")!;
  assert.equal(one.insufficient, true);
  assert.equal(one.line, `Coins with one attention mark at the first signal: 10 logged. 3 later touched 2x or the target cap; 10 have a known outcome, under the ${TIER_MIN_SAMPLE} needed to give a rate.`);
  assert.equal(r.tiers.find((t) => t.id === "none")!.line, "Coins with no attention mark recorded: none in the record yet.");
  assert.equal(two.older.n + two.newer.n, two.priced);
  assert.equal(tierLine({ name: "x", coins: 0, priced: 0, noData: 0, wins: 0, winSharePriced: null, winShareAll: null, insufficient: true, medianNet: null }), "Coins with x: none in the record yet.");
});
