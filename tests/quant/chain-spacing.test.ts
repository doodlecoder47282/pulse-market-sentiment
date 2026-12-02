// The chain request learns a ticker's real strike step, so a finely listed, volatile name gets the price coverage the plan meant.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chainStrikePlan, observedStrikeSpacing, strikeSpacingFor } from "../../server/schwabDataPolicy";

const chain = (strikes: number[]) => ({ callExpDateMap: { "2026-12-04:2": Object.fromEntries(strikes.map((k) => [String(k), []])) }, putExpDateMap: {} });

test("the observed step is the middle gap between strikes near the price", () => {
  const sndk = [80, 81.25, 82.5, 83.75, 85, 85.625, 86.25, 86.875, 87, 87.5, 88, 88.125, 88.75, 89.375, 90, 90.625, 91.25, 91.875, 92.5, 93.125, 93.75, 95, 100, 110];
  assert.equal(strikeSpacingFor("SNDK", 88), 1, "the table's guess for a $88 stock");
  assert.equal(observedStrikeSpacing(chain(sndk), 88), 0.625);
  assert.equal(observedStrikeSpacing(chain([85, 90, 95]), 88), null, "too few strikes near the price");
  assert.equal(observedStrikeSpacing(null, 88), null);
  assert.equal(observedStrikeSpacing(chain(sndk), 0), null);
});

test("a finer observed step widens the request; a coarser one or none leaves the plan as it was", () => {
  const base = chainStrikePlan({ symbol: "SNDK", spot: 88, dteMax: 7, atmIv: 1.2 });
  const fine = chainStrikePlan({ symbol: "SNDK", spot: 88, dteMax: 7, atmIv: 1.2, observedSpacing: 0.625 });
  assert.equal(fine.halfWidthPct, base.halfWidthPct, "the price coverage aimed for is unchanged");
  assert.equal(fine.spacing, 0.625);
  assert.equal(fine.perSide, Math.ceil((base.halfWidthPct * 88) / 0.625));
  assert.ok(fine.strikeCount > base.strikeCount, `${fine.strikeCount} > ${base.strikeCount}`);
  assert.deepEqual(chainStrikePlan({ symbol: "SNDK", spot: 88, dteMax: 7, atmIv: 1.2, observedSpacing: 2.5 }), base);
  assert.deepEqual(chainStrikePlan({ symbol: "SNDK", spot: 88, dteMax: 7, atmIv: 1.2, observedSpacing: null }), base);
  assert.deepEqual(chainStrikePlan({ symbol: "SNDK", spot: 88, dteMax: 7, atmIv: 1.2, observedSpacing: -1 }), base);
  // The cap still holds.
  assert.ok(chainStrikePlan({ symbol: "SNDK", spot: 88, dteMax: 45, atmIv: 2.5, observedSpacing: 0.05 }).strikeCount <= 300);
});
