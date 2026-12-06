import { test } from "node:test";
import assert from "node:assert/strict";
import { earningsJump, sessionsBetween, type TermPoint } from "../../shared/earningsJump";

// Friday expirations from Friday 2026-12-04 as "today". Ordinary variance 0.0003 a session; the report adds (6%)^2 = 0.0036.
const TODAY = "2026-12-04", RATE = 0.0003, LUMP = 0.06 ** 2;
const pt = (expiry: string, lump = 0): TermPoint => ({ expiry, T: (Date.parse(expiry) - Date.parse(TODAY)) / (365 * 86_400_000), w: RATE * sessionsBetween(TODAY, expiry) + lump });
const term = (withLump: boolean): TermPoint[] => [pt("2026-12-11"), pt("2026-12-18", withLump ? LUMP : 0), pt("2026-12-23", withLump ? LUMP : 0)];

test("sessions are counted on the exchange calendar: a weekend is no session", () => {
  assert.equal(sessionsBetween("2026-12-04", "2026-12-07"), 1);
  assert.equal(sessionsBetween("2026-12-04", "2026-12-11"), 5);
  assert.equal(sessionsBetween("2026-12-11", "2026-12-11"), 0);
});

test("the report's own move is the lump left after the ordinary rate per session is taken off", () => {
  const j = earningsJump(term(true), "2026-12-15", "AMC", "NVDA", TODAY);
  assert.equal(j.state, "ok");
  assert.equal(j.expiry, "2026-12-18");
  assert.ok(Math.abs(j.jumpPct! - 6) < 1e-6, String(j.jumpPct));
  assert.ok(Math.abs(j.typicalPct! - 6 * Math.sqrt(2 / Math.PI)) < 1e-6);
  assert.match(j.line, /^For the report by itself, options price a typical move of about 4\.8%, up or down \(one standard deviation is 6\.0%\)/);
  assert.match(j.line, /The bands above include it, spread across the sessions between the Dec 11, 2026 and Dec 18, 2026 expirations; they hold all of it from Dec 18, 2026\./);
  assert.match(j.line, /not a forecast\.$/);
});

test("a report after the close belongs to the next expiration, one before the open to the same day's", () => {
  const t = [pt("2026-12-11"), pt("2026-12-18"), pt("2026-12-23", LUMP), pt("2026-12-31", LUMP)];
  assert.equal(earningsJump(t, "2026-12-18", "AMC", "X", TODAY).expiry, "2026-12-23");
  assert.equal(earningsJump(t, "2026-12-18", "UNK", "X", TODAY).expiry, "2026-12-23");
  assert.equal(earningsJump(term(true), "2026-12-18", "BMO", "X", TODAY).expiry, "2026-12-18");
});

test("a neighbour quoted flat or falling gives no rate; the other side is used, and the higher rate wins", () => {
  // After the report the next expiration is quoted BELOW the one holding it (the premium is gone): that stretch is unusable.
  const crushed = [pt("2026-12-11"), pt("2026-12-18", LUMP), { ...pt("2026-12-23"), w: pt("2026-12-18", LUMP).w - 0.0002 }];
  const j = earningsJump(crushed, "2026-12-15", "AMC", "X", TODAY);
  assert.equal(j.state, "ok");
  assert.ok(Math.abs(j.jumpPct! - 6) < 1e-6, "the rate came from the stretch before, not from zero");
  // Both sides usable, one busier: the higher rate is taken off, so the lump is the smaller one.
  const busy = [pt("2026-12-11"), pt("2026-12-18", LUMP), { ...pt("2026-12-23", LUMP), w: pt("2026-12-23", LUMP).w + 0.0009 }];
  assert.ok(earningsJump(busy, "2026-12-15", "AMC", "X", TODAY).jumpPct! < 6);
});

test("no extra move priced, no clean stretch, or options that stop short: said, not guessed", () => {
  assert.equal(earningsJump(term(false), "2026-12-15", "AMC", "X", TODAY).state, "none");
  assert.match(earningsJump(term(false), "2026-12-15", "AMC", "X", TODAY).line, /No extra move for X's report can be separated out/);
  assert.equal(earningsJump(term(true), "2027-01-20", "AMC", "X", TODAY).state, "unknown");
  // One expiration only, holding the report: nothing to compare with.
  assert.equal(earningsJump([pt("2026-12-18", LUMP)], "2026-12-15", "AMC", "X", TODAY).state, "unknown");
  // The report is before the first expiration: the stretch after it gives the ordinary rate.
  const first = earningsJump([pt("2026-12-11", LUMP), pt("2026-12-18", LUMP)], "2026-12-08", "AMC", "X", TODAY);
  assert.ok(Math.abs(first.jumpPct! - 6) < 1e-6);
  assert.match(first.line, /between now and the Dec 11, 2026 expiration/);
});

test("uneven quotes are 'cannot read', not 'nothing priced'; today's remaining session is counted when the stretch starts now", () => {
  // The expiration before the report is quoted with MORE total variance than the one holding it.
  const uneven = [{ ...pt("2026-12-11"), w: 0.02 }, { ...pt("2026-12-18"), w: 0.015 }, pt("2026-12-23")];
  const u = earningsJump(uneven, "2026-12-15", "AMC", "X", TODAY);
  assert.equal(u.state, "unknown");
  assert.match(u.line, /quoted too unevenly/);
  // Monday before the open, report that evening, first expiry Friday: five sessions lie ahead, today's included.
  const MON = "2026-12-07";
  const w = (expiry: string, sessions: number, lump = 0) => ({ expiry, T: (Date.parse(expiry) - Date.parse(MON)) / (365 * 86_400_000), w: RATE * sessions + lump });
  const t = [w("2026-12-11", 5, LUMP), w("2026-12-18", 10, LUMP)];
  assert.ok(Math.abs(earningsJump(t, "2026-12-07", "AMC", "X", MON, 1).jumpPct! - 6) < 1e-6, "with today's session counted the lump is exact");
  assert.ok(earningsJump(t, "2026-12-07", "AMC", "X", MON, 0).jumpPct! > 6, "left out, one session of ordinary variance is read as the report's");
});
