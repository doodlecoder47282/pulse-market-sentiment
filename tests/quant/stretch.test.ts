// O4: the stretch read (shared/stretch.ts): three factors, each with what SPY did after similar past cases, n and dates.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CARD_WORD_BUDGET, wordCount } from "../../shared/aiContext";
import { FLOW_BANNED } from "../../shared/flowRead";
import { addDays, dayOfWeek, etWallToEpochMs } from "../../shared/exchangeCalendar";
import type { DayClose } from "../../shared/dipStudy";
import {
  CURVE_WORDS, EXPIRY_WORDS, STRETCH_MIN_CASES, STRETCH_TITLE, caseRecord, curveBand, followedText, readStretch, stretchDetails, stretchFace, stretchFaceText, stretchWeek, weekExpiry, type StretchInput,
} from "../../shared/stretch";
import { WASHOUT_WORDS, type WashoutRead, type WashoutState } from "../../shared/washout";

const at = (d: string, h: number, m = 0) => etWallToEpochMs(d, h * 60 + m);
/** Every weekday from `from` to `to` (no holidays): made-up closes from a function of the index. */
function days(from: string, to: string, f: (i: number) => number, skip: string[] = []): DayClose[] {
  const out: DayClose[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) if (dayOfWeek(d) % 6 !== 0 && !skip.includes(d)) out.push({ day: d, close: f(out.length) });
  return out;
}
const NOW = at("2026-12-29", 11), EXP = "2026-12-28", PREV = "2026-12-24";
const SPAN = ["2017-01-02", EXP] as const;
const wash = (x: Partial<WashoutRead> = {}, n = 3, up20 = 2): WashoutRead => ({ state: "not_washed_out", reason: null, through: EXP, behind: false, low: [], high: [], unread: [], from20: 1, from50: 2.1, from200: 9, record: { episodes: Array.from({ length: n }, (_, i) => ({ date: `2020-0${1 + (i % 9)}-06`, after5: 1, after20: i < up20 ? 3 : -2 })), n, up5: n, up20, open: null, checked: 400, unchecked: 0, from: "2019-01-02", to: EXP, allN: 380, allUp20: 250 }, ...x });
const input = (x: Partial<StretchInput> = {}): StretchInput => ({ nowMs: NOW, spy: days(...SPAN, (i) => 200 + i * 0.1), vix: days(...SPAN, () => 15), vix3m: days(...SPAN, () => 18), expected: EXP, previous: PREV, washout: wash(), ...x });

test("the curve's bands are the ticker read's own lines", () => {
  assert.deepEqual([curveBand(20, 20), curveBand(18.5, 20), curveBand(18.3, 20), curveBand(30, 20)], ["inverted", "flat", "normal", "inverted"]);
});

test("what a week holds, from the exchange's rules, largest first", () => {
  const w = (m: string) => { const e = weekExpiry(m)!; return [e.kind, e.date]; };
  assert.deepEqual(w("2026-12-14"), ["quarterly", "2026-12-18"]);
  assert.deepEqual(w("2027-01-11"), ["monthly", "2027-01-15"]);
  assert.deepEqual(w("2026-12-28"), ["quarter_end", "2026-12-31"]);
  assert.deepEqual(w("2027-06-14"), ["quarterly", "2027-06-17"], "that Friday is a holiday: the day before");
  assert.deepEqual(w("2027-01-04"), ["weekly", "2027-01-08"]);
  assert.equal(weekExpiry("2027-04-19")!.kind, "vix", "Wednesday, April 21, 2027 is 30 days before May 21");
  // The week read: this one until its last session closes, then the next.
  assert.deepEqual([at("2026-12-31", 15, 59), at("2027-01-01", 12), at("2027-01-03", 12)].map(stretchWeek), ["2026-12-28", "2027-01-04", "2027-01-04"]);
});

test("past weeks are sorted by the days that traded, and a case is counted from the close before its week", () => {
  // Good Friday April 19, 2019 was the third Friday: the monthly options expired on Thursday the 18th.
  const spy = days("2018-01-02", EXP, (i) => 100 + i, ["2019-04-19"]);
  const had = new Set(spy.map((d) => d.day));
  assert.deepEqual(weekExpiry("2019-04-15", (d) => had.has(d)), { kind: "monthly", date: "2019-04-18" });
  const r = readStretch(input({ spy, nowMs: at("2027-01-12", 11), expected: "2027-01-11", previous: "2026-12-28", vix: [], vix3m: [] }));
  assert.equal(r.expiry.word, EXPIRY_WORDS.monthly);
  const starts = r.expiry.record!.cases.map((c) => c.day);
  assert.ok(starts.includes("2019-04-12"), "the Friday before that week");
  assert.ok(starts.every((d) => dayOfWeek(d) === 5));
  assert.ok(!starts.some((d) => d >= "2026-12-14"), "a quarterly week is not a monthly one, and the week being read is not its own case");
});

test("cases never overlap, unfinished ones are in no count, and nothing after the read day is used", () => {
  const spy = days("2024-01-01", "2024-12-31", (i) => (i < 100 ? 100 + i : 300 - i)), last = spy.length - 1;
  const r = caseRecord(spy, spy.map((_, i) => i));
  assert.deepEqual(r.cases.map((c) => spy.findIndex((d) => d.day === c.day)), Array.from({ length: Math.ceil(last / 20) }, (_, k) => k * 20));
  const a = r.after.find((x) => x.horizon === 20)!, finished = r.cases.filter((c) => c.after20 != null);
  assert.equal(a.n, finished.length); assert.ok(a.n < r.cases.length, "the newest is not over yet");
  assert.equal(a.higher, finished.filter((c) => c.after20! > 0).length);
  // By hand: starts 0, 20, 40, 60, 80 rise; 100 onward falls.
  assert.equal(a.higher, 5);
  // Closes dated after the last finished session change nothing.
  const base = readStretch(input()), later = readStretch(input({ spy: [...input().spy, { day: "2026-12-29", close: 1 }], vix: [...input().vix, { day: "2026-12-29", close: 90 }] }));
  assert.deepEqual(later, base);
});

test("a count shows only from the minimum, with n; under it: not enough cases, with n", () => {
  assert.equal(STRETCH_MIN_CASES, 20);
  assert.equal(followedText(12, 20), "higher in 12 of 20");
  assert.equal(followedText(12, 19), "not enough cases (n=19)");
  const f = stretchFace(readStretch(input()));
  assert.equal(f[0].followed, "after washouts: not enough cases (n=3)", "the count is of washouts, not of days like today");
  assert.match(f[1].followed, /^higher in \d+ of \d+$/);
  assert.equal(f[1].word, CURVE_WORDS.normal);
  assert.match(f[2].followed, /^higher in \d+ of \d+$|^not enough cases \(n=\d+\)$/);
  const d = stretchDetails(readStretch(input())).join("\n");
  assert.match(d, /By date, SPY after 5 and 20 sessions: Mar 6, 2020 \+1\.0%, -2\.0%/);
  assert.match(d, /closes of Jan 2, 2017 to Dec 28, 2026/);
  assert.match(d, /default until the owner names his/);
});

test("missing data is said with its reason, part by part, never filled in", () => {
  const r = readStretch(input({ vix3m: [], why: { vix3m: "the three-month VIX's daily closes did not come back from Schwab" }, washout: null, washoutWhy: "the sector closes could not be read (x)" }));
  assert.deepEqual(stretchFace(r).map((t) => [t.word, t.followed, t.read]).slice(0, 2), [["Not read", "reason in Details", false], ["Not read", "reason in Details", false]]);
  assert.match(stretchDetails(r).join("\n"), /Washout: not read, because the sector closes could not be read \(x\)\.[\s\S]*VIX curve: not read, because the three-month VIX's daily closes did not come back/);
  assert.match(readStretch(input({ vix: days("2017-01-02", "2026-12-18", () => 15) })).curve.reason!, /stop at Dec 18, 2026/);
  const noSpy = readStretch(input({ spy: [], why: { spy: "SPY's daily closes did not come back from Schwab" } }));
  assert.deepEqual([noSpy.curve.state, noSpy.curve.record, stretchFace(noSpy)[1].followed], ["ok", null, "past cases not read"]);
  const demo = readStretch(input({ spy: [], vix: [], vix3m: [], noHistory: "the sample edition's prices are made up, so no history is counted" }));
  assert.match(stretchDetails(demo).join("\n"), /Expiry week, past cases: not read, because the sample edition's prices are made up/);
  assert.equal(demo.expiry.word, EXPIRY_WORDS.quarter_end);
});

test("the face holds at most 40 words in every state, no rate, no house-banned word", () => {
  const washes: Array<WashoutRead | null> = [null, ...(["washed_out", "partly", "not_washed_out", "not_read"] as WashoutState[]).flatMap((state) => [wash({ state }), wash({ state }, 30, 21), wash({ state, record: null })])];
  let seen = 0;
  for (const w of washes) for (const vix of [15, 17, 25]) for (const spy of [input().spy, []]) for (const nowMs of [NOW, at("2026-12-15", 11), at("2027-01-12", 11), at("2027-01-05", 11), at("2027-04-20", 11)]) {
    const r = readStretch(input({ washout: w, vix: days(...SPAN, () => vix), spy, nowMs })), text = `${STRETCH_TITLE} ${stretchFaceText(stretchFace(r))}`;
    assert.ok(wordCount(text) <= CARD_WORD_BUDGET, `${wordCount(text)}: ${text}`);
    assert.doesNotMatch(text, /%/); assert.doesNotMatch(text, FLOW_BANNED);
    for (const l of stretchDetails(r)) assert.doesNotMatch(l, FLOW_BANNED, l);
    seen++;
  }
  assert.ok(seen > 300); assert.ok(Object.values(WASHOUT_WORDS).length === 4);
});

test("it asks for no option chain, and reads SPY, the VIX and the three-month VIX through the shared hold", () => {
  const src = readFileSync(new URL("../../server/stretchRead.ts", import.meta.url), "utf8");
  assert.doesNotMatch(src, /getOptionChain|chain-audit|getPriceHistory/);
  assert.match(src, /settledDailyHistory\(symbol, "year", YEARS, nowMs\)/);
});
