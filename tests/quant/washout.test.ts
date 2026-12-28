// The washout check (R2): the rule at its lines, RSI by hand, missing sectors, and the count of what followed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SECTOR_FUNDS, WASHOUT, readWashout, rsiSeries, washoutFace, washoutState, type Close, type WashoutRead } from "../../shared/washout";
import { wordCount } from "../../shared/aiContext";
import { STRIP_LABELS } from "../../shared/stripRead";

test("RSI by hand, period 2: closes 10, 11, 10.5, 12", () => {
  // First two changes +1, -0.5: average gain 0.5, loss 0.25, ratio 2: 100 - 100/3 = 66.67.
  // Then +1.5: gain (0.5 + 1.5)/2 = 1, loss 0.125, ratio 8: 100 - 100/9 = 88.89.
  assert.deepEqual(rsiSeries([10, 11, 10.5, 12], 2).map((x) => x == null ? null : +x.toFixed(2)), [null, null, 66.67, 88.89]);
  assert.deepEqual(rsiSeries([1, 2], 2), [null, null]);
});

test("the rule at each line, and unread sectors only where they could change the answer", () => {
  assert.deepEqual([washoutState(6, 0, -5), washoutState(5, 0, -5), washoutState(6, 0, -4.99), washoutState(5, 0, -4.99)], ["washed_out", "partly", "partly", "not_washed_out"]);
  // 4 low and 1 unread cannot reach 6; 4 low and 2 unread could; 6 low already did.
  assert.deepEqual([washoutState(4, 1, 0), washoutState(4, 2, 0), washoutState(6, 5, -9)], ["not_washed_out", "not_read", "washed_out"]);
  assert.equal(washoutState(0, 0, null), "not_read");
});

// A made-up tape: 60 flat sessions, ten falls of 2%, then rises of 2%. Session i has the date of day i.
const date = (i: number) => new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10);
const tape = (n: number): Close[] => { let p = 100; return Array.from({ length: n }, (_, i) => { if (i >= 60 && i < 70) p *= 0.98; else if (i >= 70) p *= 1.02; return { date: date(i), close: p }; }); };
const market = (n: number, drop: string[] = []) => Object.fromEntries(["SPY", ...SECTOR_FUNDS].filter((s) => !drop.includes(s)).map((s) => [s, tape(n)]));
const read = (n: number, drop: string[] = []) => readWashout(market(n, drop), date(n - 1), date(n - 2));

test("during the fall: washed out, with nothing finished after it, so no record yet", () => {
  // Falling only, RSI is 0. After three falls: 0.98^3 = 0.941192 against an average of (47 + 0.98 + 0.9604 + 0.941192)/50 = 0.99763: 5.66% under.
  const r = read(63);
  assert.equal(r.state, "washed_out");
  assert.equal(r.from50!.toFixed(2), "-5.66");
  assert.equal(r.low.length, 11);
  assert.equal(r.record!.n, 0);
  assert.equal(washoutFace(r).followed, "After earlier washouts: no record yet.");
  // Two falls: 0.9604 against (48 + 0.98 + 0.9604)/50 = 0.998808: 3.85% under, so only the sectors hold.
  assert.equal(read(62).from50!.toFixed(2), "-3.85");
  assert.equal(read(62).state, "partly");
});

test("the record: one episode from the first session that met the rule, counted once and only when its 20 sessions are over", () => {
  // The rule is first met at session 62 (three falls). Its 20 sessions end at 82, so 82 sessions leave it open and 83 finish it.
  const open = read(82).record!, done = read(83).record!;
  assert.deepEqual([open.n, open.open], [0, date(62)]);
  assert.deepEqual([done.n, done.up5, done.up20, done.episodes[0].date], [1, 0, 1, date(62)]);
  // By hand: five more falls, 0.98^5 - 1 = -9.61%. Seven falls and 13 rises: 0.8681 x 1.2936 - 1 = +12.30%.
  assert.equal(done.episodes[0].after5.toFixed(2), "-9.61");
  assert.equal(done.episodes[0].after20.toFixed(2), "12.30");
});

test("missing data is said, never called calm", () => {
  assert.deepEqual([readWashout({}, date(9), date(8)).state, readWashout({}, date(9), date(8)).reason], ["not_read", "SPY's daily closes have not come back from Schwab"]);
  assert.match(readWashout(market(80), date(90), date(89)).reason!, /^SPY's daily closes stop at Mar 21, 2025$/);
  assert.equal(readWashout(market(80), date(80), date(79)).behind, true, "one session behind is read, and marked");
  assert.match(read(40).reason!, /only 40 of the 50 daily closes/);
  const six = SECTOR_FUNDS.slice(0, 6) as unknown as string[];
  const r = read(55, six);
  assert.equal(r.state, "not_read");
  assert.match(washoutFace(r).measured, /^6 of 11 sector funds have no daily closes to /);
  // A flat tape has no falls at all; five unread sectors cannot make six low ones there.
  assert.equal(read(55, six.slice(0, 5)).state, "not_washed_out");
});

test("the face in every state: short, plain, and every count beside its n", () => {
  const rec = (n: number, up20: number) => ({ episodes: Array.from({ length: n }, (_, i) => ({ date: date(i * 30), after5: 1, after20: 2 })), n, up5: n, up20, open: null, checked: 450, unchecked: 0, from: date(0), to: date(449), allN: 430, allUp20: 280 });
  const face = (o: Partial<WashoutRead>) => washoutFace({ state: "washed_out", reason: null, through: "2026-12-24", behind: false, low: [...SECTOR_FUNDS].slice(0, 7), high: ["XLU"], unread: [], from20: -6, from50: -8.2, from200: null, record: rec(9, 7), ...o });
  assert.equal(face({}).followed, "Higher 20 sessions after earlier washouts: 7 of 9.");
  assert.equal(face({}).measured, "RSI 30 or lower: 7 of 11 sectors. SPY 8.2% under its 50-day average.");
  assert.ok(face({}).details.some((l) => /9 cases are too few to lean on\./.test(l)));
  assert.ok(face({ record: rec(1, 1) }).details.some((l) => /1 case is too few/.test(l)));
  assert.ok(!face({ record: rec(20, 9) }).details.some((l) => /too few to lean/.test(l)));
  for (const f of [face({}), face({ state: "partly" }), face({ state: "not_washed_out", record: rec(0, 0) }), washoutFace(readWashout({}, date(9), date(8))), washoutFace(read(55, ["XLK", "XLF", "XLE", "XLY", "XLP", "XLI"]))]) {
    // The whole card at its fullest: every chip, the read time of another day, and each label the state can have.
    for (const label of Object.values(STRIP_LABELS)) {
      const card = `Market state ${label} Washout check one session behind read 4:10 PM ET on Dec 24, 2026 ${f.word} ${f.measured} ${f.followed} few cases Details`;
      assert.ok(wordCount(card) <= 40, `${wordCount(card)}: ${card}`);
    }
    assert.doesNotMatch([f.word, f.measured, f.followed, ...f.details].join(" "), /\b(buy\w*|sell\w*|take\w*|will|target\w*|bias\w*|probabilit\w*)\b/i);
  }
  assert.equal(WASHOUT.AFTER, 20);
});
