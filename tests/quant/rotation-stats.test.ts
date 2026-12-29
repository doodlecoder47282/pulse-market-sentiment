// Regime's rotation read, checked on made-up markets (calculation check, December 28, 2026): with no rotation in them one is
// named at most about 5% of the time; a planted one is found. And the smaller faults of the same check, each pinned.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AXIS_PAIRS, REGIME_UNIVERSE, buildNarrative, rotationFrom } from "../../server/regime.ts";
import { REGIME_BOOTSTRAP_REPS, benjaminiHochberg, horizonZSeries, neweyWestLRV, neweyWestLag, regimeReplicate, terminalRun } from "../../server/macroStats.ts";
import { SECTORS, pairCorrelation, returnsAgainst, sectorWebFrom } from "../../server/sector-web.ts";
import { averageCorrelation, axisCall, namedAxes, pctOrNotRead, readingDirection, rotationChipText, weekAgainstSpy, DAY_PATTERN_WORDS, rotationHeadline, rotationStage, sigmaText } from "../../shared/rotation.ts";
import { commonSessions, equalWeightIndex, oneSplitScale, refreshedRows } from "../../shared/sessionAlign.ts";
import { readWashout, washoutFace } from "../../shared/washout.ts";
import { synthesizeVerdict } from "../../server/edgeBriefing.ts";
import { etWallToEpochMs } from "../../shared/exchangeCalendar.ts";
import { fullDate } from "../../shared/fullDate.ts";
import { wordCount } from "../../shared/aiContext.ts";

const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
/** A seeded normal draw. */
function normal(seed: number) {
  let s = seed >>> 0;
  const u = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return (((t ^ (t >>> 14)) >>> 0) + 0.5) / 4294967296; };
  return () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
}
const DAYS = (() => { const out: string[] = [], d = new Date("2024-12-24T12:00:00Z"); while (out.length < 505) { d.setUTCDate(d.getUTCDate() + 1); if (d.getUTCDay() % 6) out.push(d.toISOString().slice(0, 10)); } return out; })();
type Row = { date: string; close: number; t: number };
/** A market with one common factor, volatility that clusters, each fund its own drift, and nothing rotating unless planted. */
function market(seed: number, plant: (sym: string, back: number) => number = () => 0): Map<string, Row[]> {
  const g = normal(seed), vol: number[] = [], common: number[] = [];
  for (let t = 0, h = 1, e = 0; t < DAYS.length; t++) { h = 0.05 + 0.08 * e * e + 0.87 * h; e = Math.sqrt(h) * g(); vol.push(Math.sqrt(h)); common.push(0.008 * e); }
  return new Map(REGIME_UNIVERSE.map((sym) => { let p = 100; const mu = 0.0004 * g(), beta = 1 + 0.2 * g();
    return [sym, DAYS.map((date, t) => { p *= Math.exp(mu + beta * common[t] + 0.007 * vol[t] * g() + plant(sym, DAYS.length - 1 - t)); return { date, close: p, t: 0 }; })]; }));
}

test("no rotation in the market: one is named in at most about 5% of them, by the headline, an axis or the chip", async () => {
  const N = 40; let named = 0;
  for (let k = 0; k < N; k++) {
    const r = await rotationFrom(market(9000 + k), "w4"), chip = rotationChipText(r.axes, "ok");
    assert.equal(r.tests, 21);
    // One rule: the headline, the axes and the chip name together or not at all.
    const any = r.axes.some((a) => a.direction !== 0);
    assert.equal(r.headline !== "No clear rotation", any); assert.equal(chip !== "Rotation: none clear", any);
    for (const a of r.axes) assert.equal(/rotation, (not started|early|mid-stage|mature):/.test(a.narrative), a.direction !== 0);
    if (any) named++;
  }
  // 5% of 40 is 2; six or more has a chance of about 1% at a true 5% (150 markets offline: 2.7%).
  assert.ok(named <= 5, `${named} of ${N} markets with no rotation were given one`);
});

test("a planted rotation is found, with its axis, its direction and the pair it rests on; the old 299 draws could not", async () => {
  let found = 0;
  for (let k = 0; k < 6; k++) {
    const r = await rotationFrom(market(500 + k, (s, back) => (s === "IWM" && back < 20 ? 0.015 : 0)), "w4"), size = r.axes[3];
    if (size.direction !== 1) continue;
    found++;
    assert.equal(size.lead!.label, "IWM / SPY");
    assert.match(size.narrative, /^Small-cap-led rotation, (early|mid-stage): small companies ahead of large ones \(IWM \/ SPY\)\./);
    if (namedAxes(r.axes)[0] === size) { assert.match(r.headline, /^Small-cap-led rotation, /); assert.match(rotationChipText(r.axes, "ok"), /^Rotation: small-cap-led \+\d\.\dσ \(/); }
  }
  assert.ok(found >= 5, `${found} of 6 found`);
  assert.equal(REGIME_BOOTSTRAP_REPS, 1999);
  const q = (draws: number) => benjaminiHochberg([1 / (draws + 1), ...Array.from({ length: 20 }, () => 0.6)])[0];
  assert.ok(q(299) > 0.05 && q(418) > 0.05 && q(419) <= 0.05 && q(1999) < 0.011);
});

test("one bootstrap replicate in one pass gives the same z and run as the long way", () => {
  const g = normal(3), T = 502, lag = neweyWestLag(T);
  for (const w of [20, 65, 252]) for (let k = 0; k < 40; k++) {
    const b = Float64Array.from({ length: T }, () => 0.01 * g() + (k % 4 ? 0 : 0.004)), z = horizonZSeries(b, w, neweyWestLRV(b, lag)), x = regimeReplicate(b, w, lag, 0.5)!;
    assert.ok(Math.abs(x.z - z[z.length - 1]) < 1e-9); assert.equal(x.run, terminalRun(z, 0.5));
  }
});

test("the axis and its sentence come from a pair that points the same way; opposite pairs are no clear rotation", () => {
  const rd = (z: number, roc: number, q: number) => ({ z, q, direction: readingDirection({ z, roc, q }) });
  assert.equal(readingDirection({ z: 0.31, roc: 2, q: 0.9 }), 0, "a lean of 0.3 is chance");
  assert.equal(readingDirection({ z: 4, roc: -1, q: 0.001 }), 0, "ahead of its own pace but still behind: no sentence says ahead");
  assert.deepEqual([axisCall([rd(-0.4, -1, 0.9), rd(3.5, 5, 0.02)]).lead!.z, axisCall([rd(-0.4, -1, 0.9), rd(3.5, 5, 0.02)]).direction], [3.5, 1]);
  assert.deepEqual(axisCall([rd(-3.6, -4, 0.01), rd(3.5, 5, 0.02)]), { direction: 0, lead: null, split: true });
  assert.equal(axisCall([rd(0.9, 1, 0.4)]).direction, 0);
});

test("stage: no session yet is not started; nothing calls a trend crowded", () => {
  assert.deepEqual([0, 1, 10, 11, 30, 31].map(rotationStage), ["not_started", "early", "early", "mid", "mid", "mature"]);
  for (const f of ["server/regime.ts", "client/src/components/RegimePanel.tsx"]) assert.doesNotMatch(src(f), /crowded tape|all early stage|across all 21|across the 21/i, f);
});

test("a basket is equal weight: a 10% rise in one of three funds moves it 3.33%, whatever the share prices", async () => {
  assert.ok(Math.abs(equalWeightIndex([[200, 200], [40, 44], [160, 160]])[1] - (1 + 0.1 / 3)) < 1e-12);
  const m = market(77), base = await rotationFrom(m, "w4"), xlf = m.get("XLF")!;
  m.set("XLF", xlf.map((r) => ({ ...r, close: r.close / 7 })));
  const again = await rotationFrom(m, "w4"), z = (r: typeof base) => r.axes[2].readings[0].z;
  assert.ok(Math.abs(z(base) - z(again)) < 1e-9, "a fund quoted at a seventh of the price changes nothing");
});

test("a missing bar on one side: both returns are over the same sessions", async () => {
  const m = market(78), dia = m.get("DIA")!;
  const all = commonSessions([m.get("QQQ")!, dia]).dates;
  m.set("DIA", dia.filter((_, i) => i !== dia.length - 8));
  const { dates, closes } = commonSessions([m.get("QQQ")!, m.get("DIA")!]);
  assert.equal(dates.length, all.length - 1);
  const r = (await rotationFrom(m, "w4")).axes[1].readings.find((x) => x.id === "qqq_dia")!, n = dates.length - 1, pct = (c: number[]) => ((c[n] / c[n - 20] - 1) * 100).toFixed(1);
  const [, q, d] = /^QQQ \+?(-?[\d.]+)% vs DIA \+?(-?[\d.]+)%/.exec(r.evidence)!;
  assert.deepEqual([q, d], [pct(closes[0]), pct(closes[1])]);
  assert.equal(r.through, DAYS[DAYS.length - 1]);
  // A fund that stops a session early: its pair keeps its own date under the page's newer one, and the card prints it.
  m.set("LQD", m.get("LQD")!.slice(0, -1));
  const s = await rotationFrom(m, "w4"), last = s.axes[0].readings.map((x) => x.through);
  assert.equal(s.through, DAYS[DAYS.length - 1]); assert.deepEqual(last, [DAYS[DAYS.length - 1], DAYS[DAYS.length - 2]]);
  assert.match(src("client/src/components/RegimePanel.tsx"), /r\.through < newest \? fullDate\(r\.through\) : null/); assert.match(src("client/src/components/RegimePanel.tsx"), / to \{olderThrough\(r, through\)\}/);
});

test("stored rows older than the last refresh are left out, so a split cannot mix two price scales", () => {
  const rows = [...["2024-11-01", "2024-12-20"].map((date) => ({ date, close: 400 })), { date: "2025-01-02", close: 200 }, { date: "2026-12-24", close: 210 }];
  assert.deepEqual(refreshedRows(rows).map((r) => r.date), ["2025-01-02", "2026-12-24"]);
  assert.deepEqual(refreshedRows([]), []);
  assert.match(src("server/regime.ts"), /refreshedRows\(storage\.getDailyBars\(sym, 520\)\)/); assert.match(src("server/regime.ts"), /oneSplitScale\(storage\.getDailyBars\(s, 5200\)\)/);
});

test("the washout record rescales older closes by a clean split and dates it; a step that fits none drops them", () => {
  const at = (closes: number[]) => closes.map((close, i) => ({ date: DAYS[i], close }));
  // The older rows at 200, the newer at 200 / ratio with a 1% move that day: exactly the ratio is taken out, the move stays.
  for (const [ratio, name] of [[2, "2-for-1"], [3, "3-for-1"], [4, "4-for-1"], [1.5, "3-for-2"], [1 / 2, "1-for-2"], [1 / 3, "1-for-3"], [1 / 4, "1-for-4"], [2 / 3, "2-for-3"]] as const) {
    const now = 200 / ratio, x = oneSplitScale(at([200, 204, now * 1.03, now]));
    assert.deepEqual(x.rows.map((r) => +(r.close / now).toFixed(6)), [1, 1.02, 1.03, 1], name);
    assert.deepEqual(x.notes, [`closes before ${fullDate(DAYS[2])} were stored before a ${name} split and are rescaled for it.`]);
  }
  const two = oneSplitScale(at([600, 200, 100])); // 3-for-1, then 2-for-1
  assert.deepEqual(two.rows.map((r) => +r.close.toFixed(6)), [100, 100, 100]); assert.equal(two.notes.length, 2);
  const odd = oneSplitScale(at([180, 180, 100, 101])); // 1.8: no usual split
  assert.deepEqual(odd.rows.map((r) => r.close), [100, 101]); assert.match(odd.notes[0], /are left out: the step there matches no usual split/);
  assert.equal(oneSplitScale(at([205, 100])).rows.length, 1, "2.05 is outside 2% of 2"); assert.equal(oneSplitScale(at([203, 100])).rows.length, 2);
  assert.deepEqual(oneSplitScale(at([100, 88])), { rows: at([100, 88]), notes: [] }, "a hard fall is not a split");
  assert.ok(washoutFace({ ...readWashout({}, "2026-12-24", "2026-12-23"), scaled: ["XLK: closes before Jan 2, 2025 were stored before a 2-for-1 split and are rescaled for it."] }).details.includes("Split. XLK: closes before Jan 2, 2025 were stored before a 2-for-1 split and are rescaled for it."));
});

// ── the sector map ──
const bars = (closes: number[], skip = -1) => closes.map((close, i) => ({ t: etWallToEpochMs(DAYS[i], 0) / 1000, close })).filter((_, i) => i !== skip);
function sectorDaily(seed: number) {
  const g = normal(seed), f = Array.from({ length: 63 }, () => 0.006 * g());
  return new Map(["SPY", "QQQ", ...SECTORS.map((s) => s.etf)].map((sym, k) => { let p = 100; return [sym, bars(f.map((x) => (p *= Math.exp(x * (k % 3 ? 1 : 0.2) + 0.008 * g()))))] as const; }));
}

test("the average correlation is over all 55 pairs of the 11 sectors: no SPY, no QQQ, no weak pair left out", () => {
  const daily = sectorDaily(5), w = sectorWebFrom(daily, "x"), all: number[] = [];
  for (let i = 0; i < 11; i++) for (let j = i + 1; j < 11; j++) all.push(pairCorrelation(daily.get(SECTORS[i].etf), daily.get(SECTORS[j].etf))!);
  assert.equal(SECTORS.length, 11); assert.equal(w.sectors.length, 11); assert.equal(w.breadth.of, 11); assert.equal(w.pairs.length, 55);
  assert.ok(w.pairs.every((p) => !["spy", "theme"].includes(p.source) && !["spy", "theme"].includes(p.target)));
  const c = averageCorrelation(w.pairs)!, mean = all.reduce((a, b) => a + b, 0) / 55;
  assert.equal(c.n, 55); assert.ok(Math.abs(c.mean - mean) < 1e-12); assert.ok(Math.abs(c.std - Math.sqrt(all.reduce((a, b) => a + (b - mean) ** 2, 0) / 55)) < 1e-12);
  assert.ok(w.edges.length < 66 && averageCorrelation(w.edges)!.mean > c.mean + 0.05, "the drawn links alone read higher");
  assert.equal(averageCorrelation([]), null);
  assert.equal(w.grid.length, 12); assert.deepEqual(w.grid.filter((r) => !r.isSector).map((r) => r.etf), ["QQQ"]);
  assert.match(src("client/src/components/ConstellationPulse.tsx"), /averageCorrelation\(data\.pairs\)/);
});

test("a sector with no bars is not read, never 0%, and is not counted against the others", () => {
  const daily = new Map(sectorDaily(6)); daily.set("XLE", []); daily.set("XLU", daily.get("XLU")!.slice(-10));
  const w = sectorWebFrom(daily, "x"), xle = w.sectors.find((s) => s.symbol === "XLE")!, xlu = w.sectors.find((s) => s.symbol === "XLU")!;
  assert.deepEqual([xle.r1d, xle.r1w, xle.r1m, xle.rs1w, xle.heat, xle.last], [null, null, null, null, null, null]);
  assert.ok(xlu.r1w != null); assert.equal(xlu.r1m, null, "10 closes hold no month");
  assert.deepEqual([w.breadth.total, w.breadth.totalM1, w.breadth.of], [10, 9, 11]); assert.equal(w.pairs.length, 36);
  assert.equal(pctOrNotRead(null), "not read"); assert.equal(pctOrNotRead(0), "+0.00%");
  // A bar missing on one side: the week is the same five shared sessions for both.
  const a = Array.from({ length: 40 }, (_, i) => 100 + i), r = returnsAgainst(bars(a, 36), bars(a));
  assert.equal(r.rs1w, 0); assert.equal(r.rs1d, 0);
  assert.equal(returnsAgainst(bars(a).slice(0, -1), bars(a)).r1d, null, "no last session: not today's change");
});

test("no vote from chance: Edge Lab counts the rotation only when the corrected test supports it", () => {
  const rest = { crossAsset: { rows: [], vix: 19, vixChangePct: 0 }, playbook: null, weekAhead: [], news: [], models: { daily: { bias: "bullish" }, weekly: null }, levels: {} };
  const v = (d: string) => synthesizeVerdict({ regime: { headline: "x", narrative: "", riskAxisLabel: "r", riskAxisDirection: d, notes: [] }, ...rest } as any).oneLiner;
  assert.match(v("no clear rotation"), /0 of 5 inputs lean down, 1 lean up/); assert.match(v("risk-off"), /1 of 5 inputs lean down, 1 lean up/);
});

test("the words: 40 or fewer on a face, closes through a full date, the readings counted", () => {
  const ax = (axis: any, z: number | null, readings = 2) => ({ axis, label: axis, direction: (z == null ? 0 : z > 0 ? 1 : -1) as 1 | -1 | 0, stage: z == null ? "not_started" : "early", lead: z == null ? null : { id: "x", label: "HYG / LQD", z }, readings: Array(readings).fill({}), conviction: 0, narrative: "n" });
  const none = [ax("risk", null), ax("growth", null), ax("cyclical", null), ax("size", null, 1)], part = [...none.slice(0, 3), ax("size", null, 0)];
  assert.equal(rotationHeadline(none), "No clear rotation"); assert.equal(rotationHeadline(part), "No clear rotation on the axes read"); assert.equal(rotationHeadline(none.map((a) => ({ ...a, readings: [] }))), "Rotation read unavailable");
  assert.equal(rotationHeadline([ax("risk", -3.4), ax("size", 4.1)]), "Small-cap-led rotation, early");
  assert.equal(rotationChipText(part, "partial"), "Rotation: none clear (partial)"); assert.equal(rotationChipText([ax("risk", -3.4)], "partial"), "Rotation: risk-off −3.4σ (early, partial)");
  assert.equal(sigmaText(-0.04), "0.0σ");
  assert.match(buildNarrative(part as any, 18).narrative, /corrected for the 18 readings looked at\..*Not read \(missing price history\): size\./);
  for (const p of AXIS_PAIRS) for (const t of [p.positiveNarrative, p.negativeNarrative]) { assert.ok(wordCount(t) <= 8, t); assert.doesNotMatch(t, /—|bid|posture|risk-off|reflation/); }
  const panel = src("client/src/components/RegimePanel.tsx");
  assert.match(panel, /closes through \{fullDate\(data\.through\)\}/); assert.equal(fullDate("2026-12-24"), "Dec 24, 2026");
  assert.match(panel, /dividends are left out/);
});

test("the sector map's first tile: one week in two figures, no name for it", () => {
  const rows = ["tech", "comm", "disc", "fin", "ind", "mat"].map((id) => ({ id, rs1w: 0.3 as number | null })).concat(["stap", "hlth", "util", "reit"].map((id) => ({ id, rs1w: 1.01 }))).concat([{ id: "enrg", rs1w: 9 }]);
  const w = weekAgainstSpy(rows);
  assert.equal(w.read, "This week against SPY: cyclical sectors +0.3%, defensive +1.0%");
  assert.equal(weekAgainstSpy(rows.map((r) => (r.id === "util" ? { ...r, rs1w: null } : r))).basis, "Averages over 5 sessions of 6 of 6 cyclical and 3 of 4 defensive sector funds.");
  assert.equal(weekAgainstSpy([]).read, "This week against SPY: cyclical sectors not read, defensive not read");
  assert.ok(wordCount(`${w.read} ${w.basis}`) <= 40);
  assert.doesNotMatch(src("client/src/components/ConstellationPulse.tsx"), /Risk-O(n|ff)|Defensive Tilt|classifyRegime|"Rotation"/);
});

test("no other place names a regime from one untested day or level, and nothing says money is flowing", () => {
  for (const f of ["server/headline.ts", "server/composite.ts", "server/alphaEngine.ts", "server/tradeEnvironment.ts", "server/edgeLabBrief.ts"]) assert.doesNotMatch(src(f).replace(/^\s*\/\/.*$/gm, ""), /risk-o(n|ff)|regime (persists|is in transition)/i, f);
  for (const f of ["client/src/components/RegimePanel.tsx", "client/src/components/SectorWeb.tsx", "server/headline.ts"]) assert.doesNotMatch(src(f), /(money|capital) is flowing|flow tracking/, f);
  assert.equal(src("server/edgeLabBrief.ts").match(/key: "(cross-asset|macro-flow)", label: "[a-z-]+", bias: "not-counted"/g)?.length, 2);
  for (const t of Object.values(DAY_PATTERN_WORDS)) assert.doesNotMatch(t, /risk|regime/i);
});
