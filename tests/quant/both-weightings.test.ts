// Both ways of counting gamma, recorded each morning and graded on the same days (master list, 2026-11-30:
// turning point 7,287 on open interest alone against 7,337 with the day's trading added).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildOptionLevelComparison, planOfRow, type MapDayPlan } from "../../shared/optionLevelRecord";
import { etWallToEpochMs, REGULAR_OPEN_MIN } from "../../server/exchangeCalendar";
import type { IntraBar } from "../../shared/levelBoard";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const D1 = "2026-11-18", D2 = "2026-11-19";
const open = (d: string) => etWallToEpochMs(d, REGULAR_OPEN_MIN);
const AFTER = etWallToEpochMs("2026-11-20", REGULAR_OPEN_MIN);
const day = (d: string, base: number, over: Record<number, Partial<IntraBar>> = {}): IntraBar[] =>
  Array.from({ length: 390 }, (_, i) => ({ t: open(d) + i * 60_000, open: base, high: base, low: base, close: base, ...(over[i] ?? {}) }));
const row = (d: string, kind: string, lm: { wallAbove?: number | null; magnetBelow?: number | null; flip?: number | null }, min = 5) =>
  planOfRow({ date_et: d, first_at: open(d) + min * 60_000, first_json: JSON.stringify({ spot: 7000, landmarks: { wallAbove: null, magnetBelow: null, flip: null, ...lm }, weighting: { kind } }) }) as MapDayPlan;

test("only days that hold both measures are compared, and each measure is graded on its own levels", () => {
  // D1: the ceiling on open interest (7050) is reached and holds; the blend's ceiling (7080) is never reached.
  const sessions = new Map([
    [D1, day(D1, 7000, { 60: { high: 7050, close: 7049 }, 61: { low: 7038, close: 7039 } })],
    [D2, day(D2, 7000)],
  ]);
  const plans = [row(D1, "oi", { wallAbove: 7050 }), row(D2, "oi", { wallAbove: 7060 })];
  const alts = [row(D1, "oi_plus_quarter_volume", { wallAbove: 7080 }, 6)];
  const c = buildOptionLevelComparison(plans, alts, sessions, AFTER)!;
  assert.equal(c.days, 1, "D2 has no comparison map, so it is not in either tally");
  assert.equal(c.daysDiffering, 1);
  assert.equal(c.shown.record.sessions, 1); assert.equal(c.other.record.sessions, 1);
  assert.equal(c.shown.record.total.held, 1);
  assert.equal(c.other.record.total.touches, 0);
  assert.match(c.shown.measure, /open interest alone/); assert.match(c.other.measure, /quarter of the day's volume/);
});

test("no day with both: no comparison; the same levels on both measures count as not differing", () => {
  const sessions = new Map([[D1, day(D1, 7000)]]);
  assert.equal(buildOptionLevelComparison([row(D1, "oi", { wallAbove: 7050 })], [], sessions, AFTER), null);
  // A day mapped on the blend (the earlier measure, or a fallback) is not the "shown on open interest" side.
  assert.equal(buildOptionLevelComparison([row(D1, "oi_plus_quarter_volume", { wallAbove: 7050 })], [row(D1, "oi", { wallAbove: 7050 })], sessions, AFTER), null);
  const same = buildOptionLevelComparison([row(D1, "oi", { wallAbove: 7050, flip: 6990 })], [row(D1, "oi_plus_quarter_volume", { wallAbove: 7050, flip: 6990 })], sessions, AFTER)!;
  assert.equal(same.daysDiffering, 0);
});

test("the ledger keeps the other measure once, within ten minutes, for the same expiry, and never as the card's map", async () => {
  const { altMorningDue, ALT_MORNING_WITHIN_MS } = await import("../../shared/optionLevelRecord.ts");
  const t0 = open(D1) + 5 * 60_000;
  assert.equal(ALT_MORNING_WITHIN_MS, 600_000);
  assert.deepEqual(altMorningDue({ firstAt: t0, firstKind: "oi", hasAlt: false }, t0 + 60_000), { due: true, mode: "hybrid", why: "due" });
  assert.equal(altMorningDue({ firstAt: t0, firstKind: "oi_plus_quarter_volume", hasAlt: false }, t0 + 60_000).mode, "oi");
  assert.equal(altMorningDue({ firstAt: t0, firstKind: "oi", hasAlt: true }, t0 + 60_000).due, false);
  assert.match(altMorningDue({ firstAt: t0, firstKind: "oi", hasAlt: false }, t0 + ALT_MORNING_WITHIN_MS + 1).why, /too long after/);
  assert.equal(altMorningDue({ firstAt: t0, firstKind: null, hasAlt: false }, t0).due, false);
  assert.equal(altMorningDue(null, t0).due, false);
  const s = read("server/odteMapLedger.ts");
  assert.match(s, /if \(map\.expiry !== first\?\.expiry\) return \{ ok: false/);
  assert.match(s, /SET first_alt_at = @t, first_alt_json = @j WHERE date_et = @d AND symbol = @s AND first_alt_json IS NULL/, "written once; first_json and last_json are untouched");
  const take = s.slice(s.indexOf("export async function takeAltMorningMap"), s.indexOf("let timer"));
  assert.ok(!/rememberMap\(/.test(take), "the comparison map never goes through the path that keeps the card's map");
  const card = read("client/src/components/OptionLevelRecordLine.tsx");
  assert.match(card, /data-testid="option-level-record-comparison"/);
  assert.match(card, /Same days, same price bars, both graded from the same minute/);
});

test("both measures are graded from the same minute, and a turning point a few points apart is the same level", () => {
  // The index touches 7050 at 09:38, between the morning map (09:35) and the comparison read (09:41), then never again.
  const sessions = new Map([[D1, day(D1, 7000, { 8: { high: 7051, close: 7049 }, 9: { low: 7038, close: 7039 } })]]);
  const c = buildOptionLevelComparison([row(D1, "oi", { wallAbove: 7050, flip: 6990 }, 5)], [row(D1, "oi_plus_quarter_volume", { wallAbove: 7050, flip: 6994 }, 11)], sessions, AFTER)!;
  assert.equal(c.shown.record.total.touches, 0, "the shown level gets no touch the other could not have had");
  assert.equal(c.other.record.total.touches, 0);
  assert.equal(c.daysDiffering, 0, "4 points apart on the turning point is the same level");
  const far = buildOptionLevelComparison([row(D1, "oi", { flip: 6990 })], [row(D1, "oi_plus_quarter_volume", { flip: 6940 })], sessions, AFTER)!;
  assert.equal(far.daysDiffering, 1);
});
