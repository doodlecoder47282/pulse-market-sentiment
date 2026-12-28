// The one stated clock of a CI run (.github/ci/run-clock.mjs, the plan's clockFor, Part O of the scan), and what the
// product says in the first minute of a session.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
// @ts-ignore plain modules
import { LEAD_MIN, MOMENTS, momentMs, momentOf } from "../../.github/ci/run-clock.mjs";
// @ts-ignore plain modules
import * as plan from "../../.github/ci/tab-plan.mjs";
import * as cal from "../../server/exchangeCalendar";
import { ofiApiPayload, ofiFewBarsYet, ofiJustOpened } from "../../server/ofiPayload";
import { readState } from "../../client/src/lib/readState";

const root = fileURLToPath(new URL("../../", import.meta.url));
const CLOCK = path.join(root, ".github/ci/run-clock.mjs");
const src = (p: string) => readFileSync(path.join(root, p), "utf8");
const et = (ms: number) => new Date(ms).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "2-digit" });

test("the moments take turns by run number, every one is met in six runs, and an unknown one is refused", () => {
  const names = Object.keys(MOMENTS);
  assert.deepEqual(names, ["pre-market", "open", "midday", "last-hour", "after-close", "weekend"]);
  assert.deepEqual(new Set([700, 701, 702, 703, 704, 705].map((n) => momentOf("", n))), new Set(names));
  assert.equal(momentOf("", 700), momentOf("", "700"), "a rerun of the same run keeps its moment");
  assert.equal(momentOf("weekend", 700), "weekend");
  assert.throws(() => momentOf("noon", 700), /no such moment/);
});

test("each moment is a real time on the latest full session or Saturday, whenever CI runs", () => {
  const at = (iso: string) => Date.parse(iso);
  const mon = at("2026-12-28T14:29:00Z"); // 9:29 AM ET, a minute before the open
  assert.equal(et(momentMs("pre-market", mon, cal)), "Mon 8:15 AM");
  assert.equal(et(momentMs("open", mon, cal)), "Mon 9:31 AM");
  assert.equal(et(momentMs("last-hour", mon, cal)), "Mon 3:05 PM");
  assert.equal(et(momentMs("weekend", mon, cal)), "Sat 11:00 AM");
  assert.equal(cal.isRegularSessionOpen(momentMs("after-close", mon, cal)), false);
  for (const now of ["2026-12-25T17:00:00Z", "2026-12-24T17:00:00Z", "2027-01-01T12:00:00Z", "2026-12-27T23:47:00Z", "2026-07-04T02:00:00Z"].map(at)) {
    for (const m of ["open", "midday", "last-hour"]) assert.equal(cal.isRegularSessionOpen(momentMs(m, now, cal)), true, `${m} on ${new Date(now).toISOString()}`);
    assert.ok(Math.abs(momentMs("open", now, cal) - now) < 8 * 86_400_000);
  }
  // The day before Christmas closes early: a last hour is taken from a full session.
  assert.match(new Date(momentMs("last-hour", at("2026-12-24T20:00:00Z"), cal)).toISOString(), /^2026-12-23/);
});

const env = (extra: Record<string, string>) => ({ ...process.env, NODE_OPTIONS: "", RUN_CLOCK_MOMENT: "open", RUN_CLOCK_AT: String(Date.parse("2026-12-28T14:31:00Z")), RUN_CLOCK_REAL0: String(Date.now()), RUN_CLOCK_HELD: "", RUN_CLOCK_HOLD_FILE: "", ...extra });

test("a running process counts on from the moment; nothing moves when no clock is stated", () => {
  const code = 'const d=new Date();console.log(JSON.stringify({now:Date.now(),d:d.getTime(),inst:d instanceof Date,fixed:new Date(5).getTime(),utc:Date.UTC(2026,0,1)}))';
  const out = JSON.parse(spawnSync(process.execPath, ["--import", CLOCK, "-e", code], { env: env({}), encoding: "utf8" }).stdout);
  const at = Date.parse("2026-12-28T14:31:00Z");
  assert.ok(out.now >= at && out.now < at + 30_000 && Math.abs(out.d - out.now) < 50 && out.inst && out.fixed === 5 && out.utc === Date.UTC(2026, 0, 1), JSON.stringify(out));
  const plain = JSON.parse(spawnSync(process.execPath, ["--import", CLOCK, "-e", code], { env: env({ RUN_CLOCK_AT: "" }), encoding: "utf8" }).stdout);
  assert.ok(Math.abs(plain.now - Date.now()) < 30_000);
});

test("the run clock cannot act on a production server", () => {
  // Nothing the app is built from, built by or started with names it: only the workflow, the scan and the tests do.
  const files = spawnSync("git", ["grep", "-lE", "run-clock|RUN_CLOCK|NODE_CLOCK"], { cwd: root, encoding: "utf8" }).stdout.split("\n").filter(Boolean);
  assert.ok(files.length > 0);
  for (const f of files) assert.match(f, /^(\.github\/|tests\/)/, `${f} names the run clock`);
  assert.doesNotMatch(JSON.parse(src("package.json")).scripts.start, /--import|--require| -r /);
  // And loaded by hand on a deployed host, with its variables set, it leaves the clock alone.
  for (const host of [{ RAILWAY_ENVIRONMENT: "production" }, { RAILWAY_PUBLIC_DOMAIN: "x.up.railway.app" }, { RENDER: "true" }, { FLY_APP_NAME: "x" }]) {
    const now = Number(spawnSync(process.execPath, ["--import", CLOCK, "-e", "console.log(Date.now())"], { env: env({ ...host, RUN_CLOCK_AT: String(Date.parse("2020-01-02T15:00:00Z")) } as Record<string, string>), encoding: "utf8" }).stdout);
    assert.ok(Math.abs(now - Date.now()) < 30_000, JSON.stringify(host));
  }
});

test("two held servers warm 45 minutes earlier, then stand at the same moment however far apart they are read", async () => {
  const hold = path.join(mkdtempSync(path.join(tmpdir(), "run-clock-")), "hold");
  const code = 'let n=0;process.stdin.on("data",()=>process.stdout.write(Date.now()+"\\n"));';
  const kids = [0, 1].map(() => spawn(process.execPath, ["--import", CLOCK, "-e", code], { env: env({ RUN_CLOCK_HELD: "1", RUN_CLOCK_HOLD_FILE: hold }), stdio: ["pipe", "pipe", "inherit"] }));
  const ask = (k: (typeof kids)[number]) => new Promise<number>((done) => { const on = (b: Buffer) => { const m = String(b).match(/^\d{13}$/m); if (m) { k.stdout.off("data", on); done(Number(m[0])); } }; k.stdout.on("data", on); k.stdin.write("?\n"); });
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  try {
    const at = Date.parse("2026-12-28T14:31:00Z"), early = await ask(kids[0]);
    assert.ok(early >= at - LEAD_MIN * 60_000 && early < at - LEAD_MIN * 60_000 + 60_000, new Date(early).toISOString());
    writeFileSync(hold, ""); await wait(400);
    const a = await ask(kids[0]); await wait(300); const b = await ask(kids[1]);
    assert.deepEqual([a, b], [at, at]);
  } finally { for (const k of kids) k.kill(); }
});

test("the plan gives one moment to every sample shard, holds the base comparisons, and names the only exceptions", () => {
  for (const moment of Object.keys(MOMENTS)) {
    const shards = plan.shardsFor(plan.TABS, { moment });
    for (const s of shards) {
      const parts = s.scan_parts.split(",");
      if (s.kind !== "demo" || parts.includes("H")) { assert.equal(s.run_moment, "", s.shard); continue; }
      const grown = parts.some((x: string) => ["I", "G", "C5", "W3"].includes(x)) || s.smoke === "1";
      assert.equal(s.run_moment, parts.includes("O") ? "open" : parts.includes("S") ? "midday" : (grown && moment === "open") || (moment === "last-hour" && parts.some((x: string) => ["C2", "W10"].includes(x))) ? "midday" : moment, `${s.shard} at ${moment}`);
      assert.equal(s.run_held, parts.some((x: string) => ["D", "W3", "W5", "W7", "W8", "W9", "W9W", "O"].includes(x)) ? "1" : "", s.shard);
    }
  }
  const o = plan.shardsFor([], { moment: "weekend" }).filter((s: any) => s.scan_parts === "O");
  assert.equal(o.length, 1, "the open is checked on every run");
  assert.equal(o[0].run_moment, "open");
});

test("the workflow states the clock once and gives it to both servers, the scripts and the pages", () => {
  const wf = src(".github/workflows/quant-fixes.yml"), scan = src("tests/ux/phone-layout-scan.mjs");
  assert.match(wf, /--run-number "\$GITHUB_RUN_NUMBER"/);
  assert.equal(wf.split("node $NODE_CLOCK dist/index.cjs").length, 3, "both sample servers");
  assert.match(wf, /timeout 2400 node \$NODE_CLOCK .*phone-layout-scan\.mjs/);
  assert.match(wf, /node \$NODE_CLOCK demo-shot\.mjs/);
  assert.match(wf, /clockBrowser\(await chromium\.launch\(\)\);\n\s+async function open\(vp\)/);
  assert.match(scan, /const b = clockBrowser\(await chromium\.launch\(\)\);\nconsole\.log\(`run clock: /);
  const held = wf.indexOf('touch "$HOLD_FILE"');
  assert.ok(held > wf.indexOf('"$BASE_DEMO_URL$pth"') && held < wf.indexOf('BASE_DEMO="$BASE_DEMO_URL" SCAN_OUT='), "held after both are warmed, before the first page");
  for (const t of ["signals", "outlook", "chart", "models", "heatseeker", "tradedesk", "regime", "workspace"]) assert.ok(new RegExp(`for t in [a-z ]*\\b${t}\\b[a-z ]*; do grep -q "at the open`).test(wf), t);
});

test("Copy image waits for a card that is still reading, longer than the read may last", () => {
  const btn = src("client/src/components/CardImageButton.tsx"), scan = src("tests/ux/phone-layout-scan.mjs");
  assert.match(btn, /then\(\(\) => onceRead\(/);
  assert.ok(Number(btn.match(/READ_WAIT_MS = ([\d_]+)/)![1].replace(/_/g, "")) > 25_000);
  // Part S: a followed contract from today and one from an earlier day, on every run, in a session.
  assert.match(scan, /older = own \? \{ \.\.\.own,/, "the earlier row is the server's own shape");
  assert.equal(plan.shardsFor([], { moment: "weekend" }).find((s: any) => s.scan_parts === "S").run_moment, "midday");
});

test("a warning canary tile fits a tablet's two columns: the price itself makes room for the word, and is in Details", () => {
  assert.match(src("client/src/components/CanaryStrip.tsx"), /unread\(c\) \? "not read" : `now \$\{c\.value \?\? "n\/a"\}`/);
  assert.match(src("client/src/components/CanaryStrip.tsx"), /c\.diverging \? "md:hidden lg:inline-block" : ""/);
});

test("a card whose read failed says not_read, so Copy image never waits on it", () => {
  assert.equal(readState({ data: undefined, isError: false, isLoading: true }), "loading");
  assert.equal(readState({ data: undefined, isError: true, isLoading: false }), "not_read");
  assert.equal(readState({ data: { state: "ok" }, isError: true, isLoading: false }), "ok", "the last good read is still drawn");
  assert.match(src("client/src/components/ActiveFlowSection.tsx"), /data-testid="flow-big-orders-card" data-state=\{readState\(big\)\}/);
  // The Chart card's levels: a ticker with no options is answered normally, with no horizon in the reply. That is "not
  // read", not a read still on its way (found when #413's block met Copy image's wait).
  assert.equal(readState({ data: null, isError: false, isLoading: false }), "not_read");
  const lh = src("client/src/components/LevelHorizons.tsx");
  assert.match(lh, /data-testid="level-horizons"[^\n]*data-state=\{readState\(\{ data: h, isError: failed, isLoading: waiting \}\)\}/);
  assert.match(lh, /waiting = picked \? !one\.data : !d \|\| \(!h && q\.isFetching\)/, "a reply without the set is waited for only while it is being read again");
  // No other card falls back to "loading" straight from a query's data. Insider filings and Structures build a not_read
  // view of a failed read first (insiderView, and q.isLoading in StructuresPanel), so theirs is null only while reading.
  const bare = spawnSync("git", ["grep", "-nE", "\\.data\\?\\.[a-z]+ \\?\\? \"loading\"", "--", "client/src"], { cwd: root, encoding: "utf8" }).stdout.trim();
  assert.equal(bare, "");
});

test("a server that is not at the run's clock fails the shard", async () => {
  const at = Date.parse("2026-12-28T14:31:00Z");
  let now = () => at;
  const srv = createServer((_q, s) => s.end(JSON.stringify({ now: now() })));
  await new Promise<void>((done) => srv.listen(0, "127.0.0.1", () => done()));
  const url = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
  const check = (held: string) => new Promise<{ code: number | null; out: string }>((done) => {
    const k = spawn(process.execPath, ["--import", CLOCK, CLOCK, "--check", url], { env: env({ RUN_CLOCK_HELD: held }) });
    let out = ""; k.stdout.on("data", (b) => { out += b; }); k.on("close", (code) => done({ code, out }));
  });
  try {
    assert.equal((await check("1")).code, 0);
    const from = Date.now(); now = () => at + (Date.now() - from);
    const running = await check(""); assert.equal(running.code, 0, running.out);
    now = () => Date.now() + 3_600_000;
    for (const held of ["", "1"]) { const r = await check(held); assert.equal(r.code, 1); assert.match(r.out, /^FAIL run clock: .* the run is at/); }
  } finally { srv.close(); }
  assert.equal(src(".github/workflows/quant-fixes.yml").split("run-clock.mjs\" --check").length, 3, "before the demo parts and before the scan");
});

const trend = (dataState: "ok" | "unavailable") => ({ bars: [], cumulativeNow: 0, slope15m: 0, slope5m: 0, trend: "NEUTRAL", acceleration: "FLAT", method: "tick-rule-1m", dataState, volumeMissingBars: 0 }) as any;
test("in the first minutes no minute bar is the normal state; later it is a read that failed", () => {
  const at = (h: number, m: number) => cal.etWallToEpochMs("2026-12-28", h * 60 + m);
  assert.equal(ofiJustOpened(at(9, 29)), false);
  assert.equal(ofiJustOpened(at(9, 30)), true);
  assert.equal(ofiJustOpened(at(9, 33)), true);
  assert.equal(ofiJustOpened(at(9, 34)), false);
  assert.equal(ofiJustOpened(cal.etWallToEpochMs("2026-12-27", 9 * 60 + 31)), false, "a Sunday");
  const early = ofiApiPayload(trend("ok"), at(9, 31));
  assert.equal(early.dataState, "ok");
  assert.equal(early.dataStateReason, null);
  assert.equal(early.trendComplete, false, "no trend is claimed");
  assert.match(String(ofiApiPayload(trend("unavailable"), at(11, 0)).dataStateReason), /could not be fetched/);
  // Schwab not connected or refusing in those minutes is a failed read, not a young session.
  for (const dataState of ["ok", "empty"]) assert.equal(ofiFewBarsYet({ dataState, stale: false }, at(9, 31)), true, dataState);
  assert.equal(ofiFewBarsYet({ dataState: "unavailable" }, at(9, 31)), false);
  assert.equal(ofiFewBarsYet({ dataState: "ok", stale: true }, at(9, 31)), false, "an old copy after a refused read");
  assert.equal(ofiFewBarsYet({}, at(9, 31)), false);
  assert.match(src("server/leeReadyOfi.ts"), /candles\.length < 2 && ofiFewBarsYet\(history, Date\.now\(\)\)/);
});
