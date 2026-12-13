// The demo edition's clock (server/demoClock.ts, BATCAVE_DEMO_CLOCK): it puts the sample market in the session at any
// hour so CI can measure the in-session load (Part H of the phone scan). Only the demo edition ever moves its clock.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { demoClockTarget, installDemoClock, demoClockInfo } from "../../server/demoClock.ts";
import { etWallToEpochMs } from "../../shared/exchangeCalendar.ts";

const repo = new URL("../../", import.meta.url).pathname;

test("the target is the given Eastern time on the latest trading day, inside the regular session", () => {
  // Sunday 2026-12-13, 01:38 ET: the latest trading day is Friday the 11th.
  const sun = Date.parse("2026-12-13T06:38:00Z");
  assert.deepEqual(demoClockTarget("10:30", sun), { at: etWallToEpochMs("2026-12-11", 10 * 60 + 30), date: "2026-12-11", wall: "10:30" });
  // A trading day: today, even before the open.
  const mon = Date.parse("2026-12-14T08:00:00Z");
  assert.equal(demoClockTarget("9:45", mon)?.date, "2026-12-14");
  assert.equal(demoClockTarget("9:45", mon)?.wall, "09:45");
  // Outside the regular session, or not a time: no target.
  for (const bad of ["9:29", "16:00", "23:10", "x", "", "10", null, undefined]) assert.equal(demoClockTarget(bad as any, sun), null, String(bad));
  // A half day (the day after Thanksgiving 2026) closes at 13:00.
  const half = Date.parse("2026-11-27T20:00:00Z");
  assert.equal(demoClockTarget("12:59", half)?.date, "2026-11-27");
  assert.equal(demoClockTarget("13:00", half), null);
});

test("no edition but demo moves its clock, whatever BATCAVE_DEMO_CLOCK says; demo without the variable does not either", () => {
  const before = Date;
  for (const env of [{ BATCAVE_DEMO_CLOCK: "10:30" }, { BATCAVE_EDITION: "personal", BATCAVE_DEMO_CLOCK: "10:30" }, { BATCAVE_EDITION: "investor", BATCAVE_DEMO_CLOCK: "10:30" }, { BATCAVE_EDITION: "demo" }, { BATCAVE_EDITION: "demo", BATCAVE_DEMO_CLOCK: "20:00" }]) {
    assert.equal(installDemoClock(env), null, JSON.stringify(env));
  }
  assert.equal(Date, before);
  assert.equal(demoClockInfo(), null);
  const t0 = Date.now();
  assert.ok(Math.abs(new Date().getTime() - t0) < 1000);
});

test("in the demo edition with BATCAVE_DEMO_CLOCK the process clock runs from that time and the sample market is open", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "demo-clock-"));
  const script = path.join(dir, "probe.ts");
  writeFileSync(script, `
    const real = Date.now();
    const { demoClockInfo } = await import(${JSON.stringify(path.join(repo, "server/demoClock.ts"))});
    const { sessionState } = await import(${JSON.stringify(path.join(repo, "server/demoMarket.ts"))});
    const { isRegularSessionOpen } = await import(${JSON.stringify(path.join(repo, "shared/exchangeCalendar.ts"))});
    const c = demoClockInfo();
    const t1 = Date.now();
    await new Promise((r) => setTimeout(r, 50));
    console.log(JSON.stringify({ c, moved: Math.abs(t1 - real - c.offsetMs) < 2000, runs: Date.now() - t1 >= 40, fromValue: new Date(0).getTime(), now: new Date().getTime() - Date.now(), string: typeof Date(), inst: new Date() instanceof Date, phase: sessionState(Date.now()).phase, open: isRegularSessionOpen() }));
  `);
  try {
    const r = spawnSync(process.execPath, ["--experimental-transform-types", "--no-warnings", "--import", path.join(repo, "tests/quant/loader/register.mjs"), script], { env: { ...process.env, BATCAVE_EDITION: "demo", BATCAVE_DEMO_CLOCK: "11:15" }, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout.trim().split("\n").pop()!);
    assert.equal(out.c.wall, "11:15");
    assert.ok(out.moved && out.runs);
    assert.equal(out.fromValue, 0);
    assert.ok(Math.abs(out.now) < 50);
    assert.equal(out.string, "string");
    assert.equal(out.inst, true);
    assert.equal(out.phase, "open");
    assert.equal(out.open, true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("the server reads the clock before any other module and serves it to tests only in the demo edition", () => {
  const idx = readFileSync(path.join(repo, "server/index.ts"), "utf8");
  const firstImport = idx.split("\n").find((l) => /^import\b/.test(l));
  assert.equal(firstImport, 'import { demoClockInfo } from "./demoClock";');
  assert.match(idx, /app\.get\("\/api\/demo\/clock", \(_req, res\) => \{\n  res\.setHeader\("Cache-Control", "no-store"\);\n  if \(editionFromEnv\(\) !== "demo"\) return res\.status\(404\)/);
  const clock = readFileSync(path.join(repo, "server/demoClock.ts"), "utf8");
  assert.match(clock, /if \(!spec \|\| editionFromEnv\(env\) !== "demo"\) return null;/);
});
