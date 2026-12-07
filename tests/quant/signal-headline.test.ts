// The headline and the bar at the top of the Signals card (shared/signalHeadline.ts): every branch and boundary.
import test from "node:test";
import assert from "node:assert/strict";
import {
  signalHeadline, signalRead, distancePhrase, pointsText, levelText,
  ON_TURNING_POINT_FRACTION, AT_LEVEL_FRACTION, INDEX_SIZED_PRICE,
} from "../../shared/signalHeadline";

test("the thresholds are the ones written on the card's rule", () => {
  assert.equal(ON_TURNING_POINT_FRACTION, 0.0005);
  assert.equal(AT_LEVEL_FRACTION, 0.001);
  assert.equal(INDEX_SIZED_PRICE, 1000);
});

test("the approved example: one point under the turning point reads as sitting on it", () => {
  const h = signalHeadline({ price: 7297, ceiling: 7375, turningPoint: 7298, floor: 7290 });
  assert.deepEqual(h, {
    headline: "Sitting on the turning point", state: "on_turning_point",
    barLevel: { name: "turning point", price: 7298 }, barPhrase: "1 point above the price",
  });
});

test("the turning point: on it up to 0.05% either way, the boundary included, then above or below", () => {
  const at = (tp: number) => signalHeadline({ price: 10000, ceiling: null, turningPoint: tp, floor: null });
  assert.equal(at(10000).state, "on_turning_point");
  assert.equal(at(10000).barPhrase, "at the price");
  assert.equal(at(10005).state, "on_turning_point", "exactly 0.05% above");
  assert.equal(at(9995).state, "on_turning_point", "exactly 0.05% below");
  assert.equal(at(10005.5).state, "below_turning_point");
  assert.equal(at(10005.5).headline, "Below the turning point");
  assert.equal(at(10005.5).barPhrase, "6 points above the price");
  assert.equal(at(9994).state, "above_turning_point");
  assert.equal(at(9994).headline, "Above the turning point");
  assert.equal(at(9994).barPhrase, "6 points below the price");
  assert.deepEqual(at(9988).barLevel, { name: "turning point", price: 9988 });
  assert.equal(at(9988).barPhrase, "12 points below the price");
});

test("the turning point wins over a ceiling or floor that is also close", () => {
  const h = signalHeadline({ price: 10000, ceiling: 10002, turningPoint: 10003, floor: 9999 });
  assert.equal(h.state, "on_turning_point");
});

test("the ceiling and the floor: at it up to 0.10%, the boundary included; the ceiling is checked first", () => {
  const far = 9900; // a turning point too far to be "on"
  const c = (ceiling: number) => signalHeadline({ price: 10000, ceiling, turningPoint: far, floor: 9800 });
  assert.equal(c(10010).state, "at_ceiling", "exactly 0.10%");
  assert.equal(c(10010).headline, "At the ceiling");
  assert.deepEqual(c(10010).barLevel, { name: "ceiling", price: 10010 });
  assert.equal(c(10010).barPhrase, "10 points above the price");
  assert.equal(c(10010.5).state, "above_turning_point", "just past 0.10% falls through to the turning point");
  const f = (floor: number) => signalHeadline({ price: 10000, ceiling: 10200, turningPoint: 10100, floor });
  assert.equal(f(9990).state, "at_floor", "exactly 0.10%");
  assert.equal(f(9990).headline, "At the floor");
  assert.deepEqual(f(9990).barLevel, { name: "floor", price: 9990 });
  assert.equal(f(9989).state, "below_turning_point");
  assert.equal(signalHeadline({ price: 10000, ceiling: 10005, turningPoint: far, floor: 9995 }).state, "at_ceiling");
});

test("no turning point: between, above the ceiling, below the floor, or only what was read", () => {
  const h = (ceiling: number | null, floor: number | null, price = 5000) => signalHeadline({ price, ceiling, turningPoint: null, floor });
  assert.equal(h(5100, 4950).headline, "Between floor and ceiling");
  assert.deepEqual(h(5100, 4950).barLevel, { name: "floor", price: 4950 }, "the bar carries the nearer level");
  assert.deepEqual(h(5040, 4900).barLevel, { name: "ceiling", price: 5040 });
  assert.deepEqual(h(5050, 4950).barLevel, { name: "ceiling", price: 5050 }, "a tie goes to the ceiling");
  assert.equal(h(4900, 4800).headline, "Above the ceiling");
  assert.equal(h(4900, 4800).state, "above_ceiling");
  assert.equal(h(5200, 5100).headline, "Below the floor");
  assert.equal(h(5200, 5100).state, "below_floor");
  assert.equal(h(5100, null).headline, "Below the ceiling");
  assert.equal(h(null, 4900).headline, "Above the floor");
  assert.equal(h(null, 4900).barPhrase, "100 points below the price");
});

test("nothing read: no bar, and a price that is not a number is not read either", () => {
  const none = { headline: "Levels not read", barLevel: null, barPhrase: "", state: "not_read" };
  assert.deepEqual(signalHeadline({ price: 7000, ceiling: null, turningPoint: null, floor: null }), none);
  assert.deepEqual(signalHeadline({ price: 7000, ceiling: undefined, turningPoint: NaN, floor: undefined }), none);
  assert.deepEqual(signalHeadline({ price: null, ceiling: 7100, turningPoint: 7050, floor: 6900 }), none);
  assert.deepEqual(signalHeadline({ price: 0, ceiling: 7100, turningPoint: 7050, floor: 6900 }), none);
});

test("distances: whole points for an index, cents under a point for a stock, singular and plural right", () => {
  assert.equal(distancePhrase(7298, 7297), "1 point above the price");
  assert.equal(distancePhrase(7285, 7297), "12 points below the price");
  assert.equal(distancePhrase(7297.4, 7297), "at the price", "under half a point on an index is at the price");
  assert.equal(distancePhrase(8500, 7297), "1,203 points above the price");
  assert.equal(distancePhrase(187.42, 187), "0.42 points above the price");
  assert.equal(distancePhrase(186.6, 187), "0.40 points below the price");
  assert.equal(distancePhrase(188, 187), "1 point above the price");
  assert.equal(distancePhrase(199.5, 187), "12.5 points above the price");
  assert.equal(distancePhrase(187.004, 187), "at the price");
  assert.equal(pointsText(0, 187), null);
  assert.equal(pointsText(-3, 7000), "3 points");
});

test("no line tells the reader what to do", () => {
  const all = [
    signalHeadline({ price: 7297, ceiling: 7375, turningPoint: 7298, floor: 7290 }),
    signalHeadline({ price: 7297, ceiling: 7300, turningPoint: 7200, floor: 7100 }),
    signalHeadline({ price: 7297, ceiling: null, turningPoint: null, floor: 7100 }),
  ];
  for (const h of all) assert.doesNotMatch(`${h.headline} ${h.barPhrase}`, /\b(buy|sell|long|short)\b/i);
});

test("level numbers: whole for an index, cents under 1,000, so the number agrees with the distance beside it", () => {
  assert.equal(levelText(7298, 7297), "7,298");
  assert.equal(levelText(7297.6, 7297), "7,298");
  assert.equal(levelText(187.4, 187), "187.40");
  assert.equal(levelText(190, 187), "190.00");
  assert.equal(levelText(999.999, 999), "1,000.00");
  assert.equal(levelText(1000, 1000), "1,000", "1,000 and up is index-sized");
  for (const none of [null, undefined, NaN]) assert.equal(levelText(none, 7297), "n/a");
  assert.equal(levelText(7298, null), "7,298", "no price to judge by: the whole-number form");
});

test("the one-line read: the turning point first, the hedge once, and what changes across it", () => {
  // The owner's example: 1 point under the turning point, on the bigger-swing side.
  assert.equal(signalRead({ price: 7297, turningPoint: 7298, side: "bigger" }), "Below 7,298, swings tend to run bigger. Clear it and the tape tends to calm down.");
  assert.equal(signalRead({ price: 7310, turningPoint: 7298, side: "calmer" }), "Above 7,298, swings tend to stay small. Lose it and the tape tends to speed up.");
  // The side comes from the map's read at the price, not from which side of the level the price is on.
  assert.equal(signalRead({ price: 7297, turningPoint: 7298, side: "calmer" }), "Below 7,298, swings tend to stay small. Clear it and the tape tends to speed up.");
  assert.equal(signalRead({ price: 7310, turningPoint: 7298, side: "bigger" }), "Above 7,298, swings tend to run bigger. Lose it and the tape tends to calm down.");
  // At the price exactly: counted as above it, as the plan does.
  assert.match(signalRead({ price: 7298, turningPoint: 7298, side: "calmer" }), /^Above 7,298, /);
  // A stock: cents.
  assert.equal(signalRead({ price: 150.25, turningPoint: 151.5, side: "bigger" }), "Below 151.50, swings tend to run bigger. Clear it and the tape tends to calm down.");
});

test("the one-line read says what is not known, and is empty without a price", () => {
  assert.equal(signalRead({ price: 7297, turningPoint: 7298, side: null }), "7,298 is the turning point. The map does not say which side of it is the calm one.");
  assert.equal(signalRead({ price: 7297, turningPoint: null, side: "calmer" }), "No turning point was read on today's option map.");
  assert.equal(signalRead({ price: null, turningPoint: 7298, side: "calmer" }), "");
  assert.equal(signalRead({ price: 0, turningPoint: 7298, side: "calmer" }), "");
});

test("the voice: no instruction to trade, no hype, and both sentences carry their hedge", () => {
  const sides = ["calmer", "bigger", null] as const;
  for (const stale of [null, "last_session", "held"] as const) for (const side of sides) for (const tp of [7298, 7200, null]) {
    const line = signalRead({ price: 7250, turningPoint: tp, side, stale });
    assert.doesNotMatch(line, /\b(buy|sell|long|short|enter|exit|target|stop)\b|!/i, line);
    if (tp != null && side != null) {
      const [first, second] = line.split(". ");
      assert.match(first, /\btend to\b/, line);
      assert.match(second, /\btends to\b/, line);
      assert.equal((line.match(/\btends? to\b/g) ?? []).length, 2, line);
    }
  }
});

test("on option data that is not current the read says whose map it is, and never reads as a live read", () => {
  assert.equal(signalRead({ price: 7297, turningPoint: 7298, side: "bigger", stale: "last_session" }),
    "On the last session's map: below 7,298, swings tend to run bigger. Clear it and the tape tends to calm down.");
  assert.equal(signalRead({ price: 7310, turningPoint: 7298, side: "calmer", stale: "held" }),
    "On the last good read of the map: above 7,298, swings tend to stay small. Lose it and the tape tends to speed up.");
  assert.equal(signalRead({ price: 7297, turningPoint: 7298, side: null, stale: "last_session" }),
    "On the last session's map: 7,298 was the turning point. The map does not say which side of it is the calm one.");
  assert.equal(signalRead({ price: 7297, turningPoint: null, side: "calmer", stale: "last_session" }), "No turning point was read on the last session's option map.");
  assert.equal(signalRead({ price: 7297, turningPoint: null, side: "calmer", stale: "held" }), "No turning point was read on the last good read of the option map.");
  for (const stale of ["last_session", "held"] as const) for (const side of ["calmer", "bigger", null] as const) for (const tp of [7298, null]) {
    assert.doesNotMatch(signalRead({ price: 7297, turningPoint: tp, side, stale }), /today|^Above|^Below|^\d/, "no line on old data opens as a present-tense read");
  }
  // Current data: unchanged, with or without the field.
  assert.equal(signalRead({ price: 7310, turningPoint: 7298, side: "calmer", stale: null }), signalRead({ price: 7310, turningPoint: 7298, side: "calmer" }));
});
