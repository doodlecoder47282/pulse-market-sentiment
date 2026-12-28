// Review of #382, must-fix 1: the 0DTE view prices today's expiry from midnight until today's close, never the next
// day's before the open; the horizon board takes a grid only for the view's own expiry; the share chart never stretches
// to a later expiry.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { liveExpiryKeys, todayExpiryLive } from "../../shared/liveExpiries";
import { auditDte, gridFitsView, gridMismatchWhy } from "../../server/horizonBoard";
import { buildShareChart } from "../../shared/shareChart";

// December is Eastern Standard Time: ET = UTC - 5.
const et = (iso: string, hhmm: string) => Date.parse(`${iso}T${hhmm}:00-05:00`);
const KEYS = ["2026-12-11:0", "2026-12-14:0", "2026-12-15:1", "2026-12-16:2", "2026-12-18:4", "2026-12-24:10", "2026-12-28:14"];

test("today's expiry stays live from midnight to the close on Mon Dec 14, 2026", () => {
  for (const [hhmm, live] of [["02:18", true], ["09:00", true], ["09:31", true], ["15:59", true], ["16:01", false]] as const) {
    const ms = et("2026-12-14", hhmm);
    assert.equal(todayExpiryLive(ms), live, `${hhmm} ET`);
    const keys = liveExpiryKeys(KEYS, ms);
    assert.equal(keys[0], live ? "2026-12-14:0" : "2026-12-15:1", `${hhmm} ET first live expiry`);
    assert.ok(!keys.includes("2026-12-11:0"), "a settled expiry is never live");
  }
});

test("a Saturday has no live expiry of its own; the next is Monday's", () => {
  const sat = et("2026-12-12", "10:00");
  assert.equal(todayExpiryLive(sat), false);
  assert.equal(liveExpiryKeys(KEYS, sat)[0], "2026-12-14:0");
});

test("the day before a holiday: Thu Dec 24, 2026 closes at 1:00 PM ET, and Christmas has no session", () => {
  assert.equal(todayExpiryLive(et("2026-12-24", "02:18")), true);
  assert.equal(todayExpiryLive(et("2026-12-24", "12:59")), true);
  assert.equal(todayExpiryLive(et("2026-12-24", "13:01")), false);
  assert.equal(liveExpiryKeys(KEYS, et("2026-12-24", "13:01"))[0], "2026-12-28:14");
  assert.equal(todayExpiryLive(et("2026-12-25", "10:00")), false);
});

test("both chain readers use the close, not the open session, to keep today's expiry", () => {
  for (const f of ["server/models.ts", "server/modelFractal.ts"]) {
    const src = readFileSync(f, "utf8");
    assert.match(src, /liveExpiryKeys\(/, `${f} filters with liveExpiryKeys`);
    assert.doesNotMatch(src, /rth && k\.split/, `${f} no longer keeps today's expiry only while the session is open`);
  }
});

test("the horizon board takes a grid only for the view's own expiry, and says why otherwise", () => {
  assert.equal(gridFitsView("daily", "2026-12-14", "2026-12-14", "2026-12-14"), true);
  assert.equal(gridFitsView("daily", "2026-12-15", "2026-12-14", "2026-12-14"), false);
  assert.equal(gridFitsView("monthly", "2026-12-18", "2026-12-14", "2026-12-18"), true);
  assert.equal(gridFitsView("monthly", "2027-01-15", "2026-12-14", "2026-12-18"), false);
  assert.equal(gridFitsView("quarterly", "2027-03-19", "2026-12-14", "2027-03-19"), true);
  assert.equal(gridMismatchWhy("daily", "2026-12-15", "2026-12-14", "2026-12-14"),
    "the option-priced odds are for the close on Tue Dec 15, 2026, not this session (Mon Dec 14, 2026)");
  assert.match(gridMismatchWhy("monthly", "2027-01-15", "2026-12-14", "2026-12-18"), /outside this view \(Mon Dec 14, 2026 to Fri Dec 18, 2026\)/);
});

test("Outlook's read asks 60 days on 0DTE and Month, longer only on 3 Months", () => {
  const now = et("2026-12-14", "10:00");
  assert.equal(auditDte("daily", "2026-12-14", now), 60);
  assert.equal(auditDte("monthly", "2027-01-15", now), 60);
  assert.equal(auditDte("quarterly", "2027-03-19", now), 101);
  assert.equal(auditDte("quarterly", "2027-12-17", now), 180);
});

test("the share chart ends on the view's last session and leaves out bands priced for a later close", () => {
  const base = { nowMs: et("2026-12-14", "02:18"), spot: 7330, candles: [], candleKind: "15-minute" as const, projStartMs: et("2026-12-14", "09:30"),
    endIso: "2026-12-14", bandsWhy: null, boxes: [], nested: [], routes: [], levels: [], current: "Session Mon Dec 14, 2026" };
  const late = buildShareChart({ ...base, bands: [{ coverage: 0.5, lo: 7300, hi: 7360 }], bandsExpiry: "2026-12-15" });
  assert.equal(late.bands.length, 0);
  assert.ok(late.notes.some((n) => /price the close on Dec 15, 2026, after this view's last session/.test(n)), late.notes.join(" | "));
  assert.ok(late.times.every((t) => !/Dec 15/.test(t.text)), "no tick past the view's last session");
  const own = buildShareChart({ ...base, bands: [{ coverage: 0.5, lo: 7300, hi: 7360 }], bandsExpiry: "2026-12-14" });
  assert.equal(own.bands.length, 1);
});
