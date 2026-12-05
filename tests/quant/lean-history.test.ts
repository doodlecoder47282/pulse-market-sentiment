// The price-based part of the direction call, counted over past sessions without looking ahead.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pastCalls, historyRead, priceOnlyInput } from "../../shared/leanHistory";
import { tickerLean } from "../../shared/tickerLean";

const days = (n: number, f: (k: number) => number) => Array.from({ length: n }, (_, k) => ({ day: `d${String(k).padStart(4, "0")}`, close: f(k) }));
// A series that trends in 40-session legs, up then down, with a small wobble.
const legs = days(400, (k) => 100 + (Math.floor(k / 40) % 2 === 0 ? (k % 40) : 40 - (k % 40)) * 0.8 + (k % 3) * 0.1);
const flatMap = Object.fromEntries(legs.map((d) => [d.day, 500]));

test("no look-ahead: a session's call uses only closes through that session, and changing a later close does not change it", () => {
  const a = pastCalls(legs, flatMap, flatMap);
  const bumped = legs.map((d, k) => (k === 300 ? { ...d, close: d.close * 1.5 } : d));
  const b = pastCalls(bumped, flatMap, flatMap);
  const at = (rows: typeof a, day: string) => rows.find((r) => r.day === day)!;
  assert.deepEqual([at(a, "d0299").score, at(a, "d0299").direction], [at(b, "d0299").score, at(b, "d0299").direction], "the call the evening before is unchanged");
  assert.notEqual(at(a, "d0299").outcome, undefined);
  assert.equal(a[a.length - 1].outcome, null, "the last session has no next close yet");
  assert.equal(a[0].day, "d0025", "the first 25 sessions are warm-up");
  // The input for session k holds closes before k only, and k's own close as the price.
  const inp = priceOnlyInput(legs.map((d) => d.close), 100, legs.map(() => 500), legs.map(() => 20), false);
  assert.equal(inp.spot, legs[100].close);
  assert.equal(inp.closes[inp.closes.length - 1], legs[99].close);
  assert.equal(inp.volumePace, null);
});

test("the same rules as the live call are used; in trending legs the up calls are mostly right", () => {
  const rows = pastCalls(legs, flatMap, flatMap);
  const k = 150;
  const live = tickerLean(priceOnlyInput(legs.map((d) => d.close), k, legs.map(() => 500), legs.map(() => 500), false));
  assert.equal(rows.find((r) => r.day === legs[k].day)!.score, live.score);
  const ups = rows.filter((r) => r.direction === "up" && r.outcome != null);
  const right = ups.filter((r) => r.outcome === "right").length;
  assert.ok(ups.length > 50 && right / ups.length > 0.6, `${right} of ${ups.length}`);
});

test("the read: counts for calls at least as strong on the same side, beside every day, with the limits said", () => {
  const rows = pastCalls(legs, flatMap, flatMap);
  const h = historyRead(rows, 65, "up", "TEST", 1.6);
  assert.equal(h.n, h.right + h.wrong + h.flat);
  assert.match(h.lines[0], /^On \d+ past sessions TEST looked at least as strong as today on the inputs history can count \(65 of 100 on those alone\)\. The next session closed higher in \d+ and lower in \d+/);
  assert.match(h.lines[2], /^History can only count the inputs that come from daily closes \(trend, momentum, RSI, strength against SPY, market backdrop\)\. On those alone today scores 65 of 100, which is why that figure can differ from the call above; the past sessions counted are the ones that scored 65 or higher\./);
  assert.match(h.lines[1], /^Any day in the same 1\.6 years, counted the same way: the next session closed higher in \d+ and lower in \d+(, with \d+ about flat)?\.$/);
  assert.match(h.lines[2], /written in December 2026 and applied backwards.*sessions in a row count separately.*still trades today/);
  assert.match(h.lines[2], /leaves out everything the option market adds/);
  assert.doesNotMatch(h.lines.join(" "), /%|chance|probab|will\b/i);
  const dn = historyRead(rows, 35, "down", "TEST", 1.6);
  assert.match(dn.lines[0], /looked at least as weak as today on the inputs history can count \(35 of 100 on those alone\)\. The next session closed lower in \d+ and higher in \d+/);
  const none = historyRead(rows, 52, "none", "TEST", 1.6);
  assert.equal(none.state, "none");
  assert.match(none.lines[0], /^The price-based inputs alone give no lean today \(52 of 100\)/);
  const rare = historyRead(rows, 99, "up", "TEST", 1.6);
  assert.ok(rare.state === "thin");
});

test("the count is split by the fear gauge's band, and the sector fund joins the past calls when its history is given", () => {
  const days = Array.from({ length: 400 }, (_, k) => ({ day: `d${String(k).padStart(4, "0")}`, close: 100 * Math.exp(0.002 * k + 0.03 * Math.sin(k / 7)) }));
  const flat = Object.fromEntries(days.map((x) => [x.day, 400]));
  const vix = Object.fromEntries(days.map((x, k) => [x.day, k % 2 ? 14 : 20]));
  const calls = pastCalls(days, flat, vix);
  assert.ok(calls.every((x) => x.vix === 14 || x.vix === 20));
  const up = calls.filter((x) => x.direction === "up" && x.next != null);
  const r = historyRead(calls, 58, "up", "TEST", 1.6, { vixNow: 14.2 });
  const inBand = up.filter((x) => x.score >= 58 && x.vix === 14);
  assert.ok(inBand.length > 0);
  assert.match(r.lines[1], new RegExp(`^Of those, on the ${inBand.length} when the fear gauge closed under 16, as it reads now \\(14\\.2\\): higher in \\d+ and lower in \\d+`));
  // No reading now: no band line, and the lines are as before.
  assert.equal(historyRead(calls, 58, "up", "TEST", 1.6).lines.length, r.lines.length - 1);
  assert.match(historyRead(calls, 58, "up", "TEST", 1.6, { inputs: "trend, momentum" }).lines.at(-1)!, /daily closes \(trend, momentum\)/);
  // A sector fund that keeps beating SPY lifts the past scores; one with no history leaves them alone.
  const fund = Object.fromEntries(days.map((x, k) => [x.day, 50 * Math.exp(0.004 * k)]));
  const withFund = pastCalls(days, flat, vix, false, { sectorByDay: fund, sectorFund: "SMH", sectorName: "semiconductors" });
  assert.ok(withFund.reduce((s2, x) => s2 + x.score, 0) > calls.reduce((s2, x) => s2 + x.score, 0));
  assert.deepEqual(pastCalls(days, flat, vix, false, {}).map((x) => x.score), calls.map((x) => x.score));
});
