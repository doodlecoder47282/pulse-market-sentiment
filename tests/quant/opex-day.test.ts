import { test } from "node:test";
import assert from "node:assert/strict";
import { isMonthlyExpirationDay, monthlyExpirationDay, thirdFriday } from "../../shared/opexDay";

test("third Friday", () => {
  assert.equal(thirdFriday("2026-12-06"), "2026-12-18");
  assert.equal(thirdFriday("2026-05-01"), "2026-05-15"); // month starts on a Friday
  assert.equal(thirdFriday("2027-01-31"), "2027-01-15");
});

test("only the expiration day itself is one", () => {
  assert.equal(isMonthlyExpirationDay("2026-12-18"), true);
  assert.equal(isMonthlyExpirationDay("2026-12-11"), false);
  assert.equal(isMonthlyExpirationDay("2026-12-17"), false);
  assert.equal(isMonthlyExpirationDay("not a date"), false);
});

test("a holiday Friday moves it to the trading day before", () => {
  // The calendar here covers 2026 to 2028, which holds no third-Friday holiday, so the closed day is passed in.
  assert.equal(monthlyExpirationDay("2025-04-10", (d) => d !== "2025-04-18"), "2025-04-17");
  assert.equal(monthlyExpirationDay("2026-12-01"), "2026-12-18");
});

import { expiryQuickPicks } from "../../shared/opexDay";

test("quick picks on a Sunday: no 0DTE, the week's Friday, the next, and the monthly", () => {
  assert.deepEqual(expiryQuickPicks("2026-12-06").map((p) => `${p.label}|${p.date}`), [
    "This Friday · Dec 11, 2026|2026-12-11", "Next Friday · Dec 18, 2026 · monthly|2026-12-18",
  ]);
});

test("quick picks on a trading Friday: today covers this Friday", () => {
  const p = expiryQuickPicks("2026-12-11");
  assert.deepEqual(p.map((x) => x.date), ["2026-12-11", "2026-12-18"]);
  assert.equal(p[0].tag, "0DTE");
});

test("quick picks after the month's expiration point at next month's", () => {
  const p = expiryQuickPicks("2026-12-21");
  assert.equal(p[p.length - 1].date, "2027-01-15");
  assert.match(p[p.length - 1].label, /Monthly OPEX · Jan 15, 2027/);
});

test("a closed Friday becomes the trading day before it", () => {
  // Christmas, Friday 2026-12-25.
  const p = expiryQuickPicks("2026-12-21");
  assert.equal(p.find((x) => x.label === "This Thursday · Dec 24, 2026")?.date, "2026-12-24");
});

test("a pick that is also the monthly keeps its place and says so", () => {
  const p = expiryQuickPicks("2026-12-06");
  assert.equal(p[1].tag, "OPEX");
  const fri = expiryQuickPicks("2026-12-18");
  assert.equal(fri[0].label, "Today (0DTE) · monthly");
  assert.equal(fri[0].tag, "0DTE");
});
