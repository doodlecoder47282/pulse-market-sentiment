// Heatseeker and Workspace, Build H (owner review, December 20, 2026, R-W12, R-W15, R-W18, R-W19; master list H2, H4, H5,
// H7): bands grouped into one line a run, the whole Greek map seen at once, the level odds with their record, the plan
// board and the S&P 500 chart's lines from the level book. Sample figures only; nothing here was checked live.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BAND_GAP_PCT, bandRangeText, groupBands } from "../../shared/bandGroups";
import { overviewBars, overviewPriceY, overviewScrollTo, overviewWindow } from "../../shared/heatOverview";
import { ODDS_MIN_N, oddsLevelName, oddsBucket, oddsDetails, oddsRows, oddsScoreChip, oddsVersusBase, type OddsScore } from "../../shared/levelOdds";
import { planBoard, planFaceText, planHow, planReadTime, pointsText } from "../../shared/planBoard";
import { bandsState, bookLines, bookLinesDetails } from "../../shared/bookLines";
import { composeLevelBook, type LevelBookInputs } from "../../shared/levelBook";
import { wienerScorecard } from "../../shared/odteWiener";
import { CARD_WORD_BUDGET, wordCount } from "../../shared/aiContext";
import { fullDate } from "../../shared/fullDate";
import { levelKey, levelTagRoom } from "../../shared/chartOverlays";
import { contrastRatio, glassAlphas, over, type Rgb } from "../../shared/glass";
import { THEME, THEMES, backdrops } from "./glass-pairs";
import { cardImageSource } from "../../shared/cardImage";

const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const BANNED = /\b(buy|sell|take|will|target|bias)(s|ing|ed|es)?\b/i;
const T = Date.UTC(2026, 11, 28, 16, 4);
type B = { center: number; role: string };
const of = { center: (b: B) => b.center, kind: (b: B) => b.role };

test("H5: seven alike bands ten points apart are one line on each side of the price, and none is lost or moved", () => {
  const seven = [7060, 7050, 7040, 7030, 6990, 6980, 6970].map((center) => ({ center, role: "ACCEL" }));
  const g = groupBands(seven, 7000, of);
  assert.deepEqual(g.map((x) => [x.side, x.members.length, x.nearest.center, x.low, x.high]), [["above", 4, 7030, 7030, 7060], ["below", 3, 6990, 6970, 6990]]);
  assert.deepEqual(g.flatMap((x) => x.members), seven);
  assert.equal(bandRangeText(g[0]), "4 bands, 7,030.0 to 7,060.0");
  assert.equal(bandRangeText({ low: 7000, high: 7000, members: [1] }), null);
});

test("H5: a band of another kind, the price, or a wide gap starts a new line", () => {
  assert.equal(groupBands([{ center: 7030, role: "ACCEL" }, { center: 7020, role: "EXHAUST" }, { center: 7010, role: "ACCEL" }], 7000, of).length, 3);
  const gap = (7000 * BAND_GAP_PCT) / 100;
  assert.equal(groupBands([{ center: 7010 + gap, role: "ACCEL" }, { center: 7010, role: "ACCEL" }], 7000, of).length, 1);
  assert.equal(groupBands([{ center: 7010 + gap + 1, role: "ACCEL" }, { center: 7010, role: "ACCEL" }], 7000, of).length, 2);
  assert.deepEqual(groupBands([], 7000, of), []);
  const h = src("client/src/components/Heatseeker.tsx");
  assert.match(h, /const groups = groupBands\(bands, spot, \{ center: \(b\) => b\.center, kind: \(b\) => BAND_STYLE\[b\.role\]\.label \}\);/);
  assert.match(h, /\.\.\.bands\.map\(\(b\) => `\$\{BAND_STYLE\[b\.role\]\.label\}/, "every band is still in the Details");
});

test("H7: the map in small holds every strike, the price's place and the part the box shows", () => {
  const rows = Array.from({ length: 149 }, (_, i) => ({ strike: 7800 - i * 5, netGex: i % 3 === 0 ? 0 : i % 2 ? 100 : -25 }));
  const bars = overviewBars(rows, 100, 18, 590);
  assert.equal(bars.length, rows.filter((r) => r.netGex !== 0).length);
  assert.ok(bars.every((b) => b.y >= 0 && b.y + b.h <= 590.01 && b.len >= 1 && b.len <= 18));
  assert.ok(overviewBars(rows.slice(0, 4), 100, 18, 590).every((b) => b.h === 12), "with few strikes a line stays a line");
  assert.deepEqual([bars[0].len, bars[1].len], [18, 9], "length by the square root of the size");
  assert.deepEqual(overviewBars(rows, 0, 18, 590), []);
  const y = overviewPriceY(rows, 7797.5, 590)!, step = 590 / 149;
  assert.ok(Math.abs(y - step) < 1e-9, "halfway between the first two strikes");
  assert.equal(overviewPriceY(rows, 9999, 590), step / 2);
  assert.equal(overviewPriceY([], 7000, 590), null);
  assert.deepEqual(overviewWindow(0, 590, 590), { top: 0, size: 1 });
  assert.deepEqual(overviewWindow(9999, 500, 1000), { top: 0.5, size: 0.5 }, "never past the end");
  assert.deepEqual([overviewScrollTo(0, 500, 4000), overviewScrollTo(0.5, 500, 4000), overviewScrollTo(1, 500, 4000)], [0, 1750, 3500]);
});

test("H2: the Heatseeker tab says price, never spot, in what it prints", () => {
  for (const f of ["Heatseeker", "DepthSkewFlow", "LiveOdteTracker", "Killbox", "OdteContractChart", "OdteForward", "heatseeker/LevelOddsCard", "heatseeker/HeatOverview"]) {
    const s = src(`client/src/components/${f}.tsx`).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    // Text between tags, and quoted sentences: a "spot" with a space beside it, or a label of its own.
    const said = [...s.matchAll(/>\s*[^<>{}()[\];,`"]*\bspot\b[^<>{}()[\];,`"]*</gi), ...s.matchAll(/(label|value)(=|: )"spot"/gi), ...s.matchAll(/["`][^"`\n]*\b(at|near|above|below|of|from|today's|hypothetical|no|the) spot\b[^"`\n]*["`]/gi), ...s.matchAll(/["`>]SPOT\b/g)].map((m) => m[0]);
    assert.deepEqual(said, [], f);
  }
  assert.doesNotMatch(src("server/heatseeker.ts"), /`[^`\n]*\b(at|near|above|below) spot\b[^`\n]*`|"(at|near) spot"/);
  assert.doesNotMatch(src("client/src/lib/heatAiCards.ts"), /label: "Spot"/);
});

const level = (o: object) => ({ price: 7050, kind: "call_wall", label: "0DTE call wall", side: "above", distance: 50, distanceSigma: 1.1, pTouch: 0.27, pCloseAbove: 0.13, pCloseBelow: 0.87, touchedToday: false, ...o }) as any;
const LEVELS = [level({ price: 6950, kind: "put_wall", side: "below", distance: -50, pTouch: 0.95 }), level({}), level({ price: 7000, kind: "vwap", label: "VWAP", side: "at", distance: 0, pTouch: 1 })];
const day = (n: number) => Array.from({ length: n }, (_, i) => ({ price: 1, kind: "x", pTouch: 0.2, touched: i % 5 === 0, pCloseAbove: 0.5, closedAbove: i % 2 === 0 }));

test("H4: each level has its distance, its odds and the record of odds like it, with n, highest first", () => {
  const sc = wienerScorecard(Array.from({ length: 60 }, () => day(5))) as OddsScore;
  const rows = oddsRows(LEVELS, sc);
  assert.deepEqual(rows.map((r) => [r.name, r.price, r.away, r.touchText, r.recordText]), [
    ["Strongest calming strike", 7050, "+50 (1.1σ)", "27%", "20% n=300"],
    ["VWAP", 7000, "at price", "", ""],
    ["Strongest swing strike", 6950, "-50 (1.1σ)", "95%", "n=0"],
  ]);
  assert.deepEqual([oddsBucket(1, sc)!.lo, oddsBucket(0.1, sc)!.lo, oddsBucket(0, sc)!.lo], [0.9, 0.1, 0], "the scorecard's own edges");
  // Under the desk's own gate a range of odds shows its count alone, everywhere it is written.
  const few = (n: number): OddsScore => ({ days: 1, minDays: 50, tested: false, touch: { n, buckets: [{ lo: 0.1, hi: 0.3, n, stated: 0.2, observed: 1 }], brier: 0.6, brierBaseRate: 0 } });
  assert.equal(ODDS_MIN_N, 30);
  for (const n of [1, 29]) {
    const r = oddsRows(LEVELS, few(n)), said = oddsDetails({ rows: r, sc: few(n), expiry: "2026-12-28", symbol: "$SPX", spot: 7000, readAt: null, next: false }).join(" ");
    assert.deepEqual([r[0].recordText, r[0].record], [`n=${n}`, null]);
    assert.match(said, new RegExp(`Stated 10% to 30%: n=${n}, too few for a rate\\.`));
    assert.doesNotMatch(said, /happened|were reached [<>\d]|100% of/);
  }
  assert.equal(oddsRows(LEVELS, few(30))[0].recordText, "100% n=30");
  // The count itself goes to Copy for AI as the card prints it: under the gate too, none at the price, none unread.
  for (const n of [12, 29, 30]) assert.deepEqual(oddsRows(LEVELS, few(n)).map((r) => r.n), [n, null, 0]);
  assert.deepEqual(oddsRows(LEVELS, null).map((r) => r.n), [null, null, null]);
  assert.match(src("client/src/components/heatseeker/LevelOddsCard.tsx"), /: ""\}`, n: r\.n, tag:/);
  const oc = src("client/src/components/heatseeker/LevelOddsCard.tsx");
  assert.match(oc, /filter\(\(b\) => b\.n >= ODDS_MIN_N && b\.stated/, "the chart of ranges keeps the gate");
  assert.match(src("client/src/components/OdteForward.tsx"), /buckets\.filter\(\(b\) => b\.n >= ODDS_MIN_N\)/, "and the path's own Details");
  // A GEX peak is not a price below zero; a record still being read is not "not read".
  assert.deepEqual(["GEX \u22127445", "GEX +7470"].map((label) => oddsLevelName({ kind: "gex_peak", label })), ["GEX peak, negative", "GEX peak, positive"]);
  assert.deepEqual([oddsRows(LEVELS, null, true)[1 - 1].recordText, oddsScoreChip(null, true)], ["", "reading the record"]);
  // No scorecard: said so; never a rate without n.
  assert.deepEqual(oddsRows(LEVELS, null).map((r) => r.recordText), ["not read", "", "not read"]);
  const text = oddsDetails({ rows, sc, expiry: "2026-12-28", symbol: "$SPX", spot: 7000, readAt: "11:04 AM ET on Dec 28, 2026", next: false }).join(" ");
  assert.match(text, /reached 20% of the time \(n=300\)/);
  assert.doesNotMatch(text, BANNED);
});

test("H4: the scorecard's chip says its days in every state, and beats the base rate only when it does", () => {
  const sc = (days: number, brier: number | null, base: number | null): OddsScore => ({ days, minDays: 50, tested: days >= 50, touch: { n: days * 9, buckets: [], brier, brierBaseRate: base } });
  assert.deepEqual([null, sc(0, null, null), sc(1, 0.2, 0.3), sc(12, 0.2, 0.3), sc(61, 0.16, 0.24), sc(61, 0.3, 0.24), sc(61, 0.24, 0.24)].map(oddsScoreChip),
    ["scorecard not read", "untested · n=0 days", "untested · n=1 day", "untested · n=12 days", "beats the base rate · n=61 days", "behind the base rate · n=61 days", "level with the base rate · n=61 days"]);
  assert.equal(oddsVersusBase(sc(61, null, 0.2)), null);
  const card = src("client/src/components/heatseeker/LevelOddsCard.tsx");
  assert.match(card, /queryKey: \["\/api\/odte\/forward"\]/, "the path's own read, one fetch");
  assert.match(card, /forwardFreshness\(/, "an old read is not shown as current");
  assert.doesNotMatch(card, /canvas|recharts/i, "no chart on the tab's face");
  assert.match(src("client/src/components/OdteForward.tsx"), /useState\(!whole\)/, "the odds are not drawn twice on the tab");
  assert.equal(cardImageSource({ key: "heat-odds" }), "Schwab data");
});

const inputs = (o: Partial<LevelBookInputs> = {}): LevelBookInputs => ({
  symbol: "$SPX", nowMs: T,
  session: { data: { expiry: "2026-12-28", ceiling: 7050, floor: 6950, turningPoint: 6990, pin: 7050, spot: 7000, readAtMs: T - 60_000 }, reason: null },
  week: { data: { expiry: "2026-12-31", ceiling: 7100, floor: 6900, turningPoint: 6980, spot: 7000, readAtMs: T - 60_000 }, reason: null },
  chart: { data: null, reason: null },
  heat: { data: { dataState: "ok", symbol: "$SPX", expiry: "2026-12-28", spot: 7001, totals: { callWall: 7050, putWall: 6975, zeroGamma: 6990 }, chainAsOfMs: T, sharedTurningPoint: { value: 6990 },
    pivotBands: [7040, 7030, 7020].map((center) => ({ center, role: "accelerant" as const })).concat([{ center: 6985.4, role: "exhaust-low" as any }]) }, reason: null },
  offExchange: { data: { state: "ok", reason: null, symbol: "SPY", levels: [{ price: 700.5 }, { price: 697 }], sample: { lastMs: T, offExchangePrints: 90 } }, reason: null },
  vix: { data: { vix: 15.4, vvix: 88, sessionOpen: true, readAtMs: T }, reason: null }, ...o,
});

test("R-W15: one ladder, bands in one rung, another ticker's prices apart, and no number that is not the book's", () => {
  const b = composeLevelBook(inputs()), p = planBoard(b);
  assert.deepEqual([p.price, p.priceSet!.set], [7001, "expiryMap"], "the newest read's price");
  assert.deepEqual(p.above.map((r) => [r.value, r.levels.map((l) => `${l.set}:${l.name}`).join(" + "), r.levels[0].range]), [
    [7100, "week:Ceiling", null], [7050, "session:Ceiling + session:Close magnet + expiryMap:Calming above", null], [7020, "expiryMap:ACCEL band 1", "3 bands, 7,020.0 to 7,040.0"]]);
  assert.deepEqual(p.below.map((r) => r.value), [6990, 6985.4, 6980, 6975, 6950, 6900]);
  assert.deepEqual(p.apart.map((s) => [s.symbol, s.levels.map((l) => l.value)]), [["SPY", [700.5, 697]]], "SPY prices as they are: nothing converted to the index");
  assert.ok(![...p.above, ...p.below].some((r) => r.levels.some((l) => l.set === "offExchange")));
  assert.deepEqual([pointsText(28.44), pointsText(-3.2), pointsText(0.04)], ["+28.4", "−3.2", "at price"]);
  assert.equal(planReadTime(p), "oldest read 11:03 AM ET, Dec 28, 2026");
  assert.equal(planReadTime({ lanes: p.lanes.slice(0, 2) }), "read 11:03 AM ET, Dec 28, 2026");
  assert.equal(planReadTime({ lanes: [] }), "not read");
  assert.match(planHow(p).join(" "), /nothing is averaged, moved or converted/);
  assert.equal(planBoard(composeLevelBook(inputs({ week: { data: { expiry: null, ceiling: 7400, floor: 6900, turningPoint: null, spot: 7000, readAtMs: T }, reason: null } }))).far, 1);
});

test("R-W15: nothing read, one set read: the board says so and keeps to 40 words with no banned word", () => {
  const no = { data: null, reason: "x" };
  for (const o of [{}, { session: no, week: no, heat: no, offExchange: no, vix: no }, { heat: no }, { session: no, vix: no }] as Array<Partial<LevelBookInputs>>) {
    const b = composeLevelBook(inputs(o)), p = planBoard(b), face = planFaceText(b);
    assert.ok(wordCount(face) <= CARD_WORD_BUDGET, `${wordCount(face)}: ${face}`);
    assert.doesNotMatch(`${face} ${planHow(p).join(" ")}`, BANNED);
    if (o.session === no && o.heat === no) assert.deepEqual([p.price, p.above.length, p.below.length], [null, 0, 0]);
    else assert.ok(p.price != null);
  }
});

test("R-W18: the S&P 500 chart draws the Session set in index points; no SPY level reaches it and none is converted", () => {
  const b = composeLevelBook(inputs());
  assert.deepEqual(bookLines(b, "$SPX", { bands: false }).map((l) => l.title), ["Ceiling · Close magnet 7,050", "Turning point 6,990", "Floor 6,950"]);
  assert.deepEqual(bookLines(b, "^GSPC", { bands: false }).length, 3, "every name of the index");
  // A book for another ticker draws nothing on this chart, in either direction.
  assert.deepEqual(bookLines(b, "SPY", { bands: true }), []);
  assert.deepEqual(bookLines(composeLevelBook(inputs({ symbol: "SPY" })), "$SPX", { bands: true }), []);
  assert.deepEqual(bookLines(null, "$SPX", { bands: true }), []);
  assert.doesNotMatch(src("shared/bookLines.ts").replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, ""), / [*/] /, "a line's price is the book's: no arithmetic on it");
  const panel = src("client/src/workspace/panels/PriceChartPanel.tsx");
  assert.match(panel, /useLevelBook\(index \? "\$SPX" : symbol, index \|\| bands\)/, "the book is asked only where a line needs it");
  assert.match(panel, /gamma=\{gammaSupported \? gamma!\.levels : null\}/, "the SPY-scale guard is as it was");
});

test("R-W19: the nearest band each side, on any ticker, one switch; what is not drawn says why", () => {
  const b = composeLevelBook(inputs());
  assert.deepEqual(bookLines(b, "$SPX", { bands: true }).slice(3).map((l) => l.title), ["ACCEL band 1 7,020", "EXHAUST band 6,985.4"]);
  const spy = composeLevelBook(inputs({ symbol: "SPY", session: { data: null, reason: "x" }, heat: { data: { ...inputs().heat.data!, symbol: "SPY" }, reason: null } }));
  assert.equal(bookLines(spy, "SPY", { bands: true }).length, 2);
  assert.match(bookLinesDetails(b, "$SPX", { bands: true }, false).join(" "), /Session set · 11:03 AM ET, Dec 28, 2026/);
  assert.match(bookLinesDetails(null, "$SPX", { bands: false }, true).join(" "), /not read \(the level book did not answer\)\. No SPY level is drawn on the index and none is converted to it\. Level bands: switched off\./);
  // The switch says its state in the other switches' words; "off" when it is off.
  const noHeat = composeLevelBook(inputs({ heat: { data: null, reason: "no chain" } })), noBands = composeLevelBook(inputs({ heat: { data: { ...inputs().heat.data!, pivotBands: [] }, reason: null } }));
  assert.deepEqual([bandsState(b, "$SPX", false), bandsState(noBands, "$SPX", false), bandsState(noHeat, "$SPX", false), bandsState(null, "$SPX", false), bandsState(null, "$SPX", true), bandsState(b, "SPY", false)].map((x) => [x.kind, x.chip]),
    [["drawn", null], ["none", "none"], ["not_read", "not read"], ["reading", "reading"], ["not_read", "not read"], ["reading", "reading"]]);
  assert.match(src("client/src/workspace/panels/PriceChartPanel.tsx"), /data-state=\{bands \? bandSt\.kind : "off"\}/);
  for (const on of [true, false]) assert.doesNotMatch(bookLinesDetails(b, "$SPX", { bands: on }, false).join(" "), BANNED);
});

test("Part W7 holds the changed map: exact row heights, one new card, and everything else as strict as before", () => {
  const scan = src("tests/ux/phone-layout-scan.mjs");
  const cut = (a: string, b: string) => scan.slice(scan.indexOf(a), scan.indexOf(b, scan.indexOf(a)));
  const w7 = new Function(`const chipRoom = () => 0;\n${cut("const W7_ANCHORS = [", "const w7Rows")}\n${cut("const w7Notes = [];", "\nasync function w7Copy")}\nreturn { cmp: w7Compare, anchors: W7_ANCHORS.map(([k]) => k), row: W7_ROW };`)();
  assert.equal(w7.row, Number(/const HEAT_ROW_PX = (\d+);/.exec(src("client/src/components/Heatseeker.tsx"))![1]));
  const GAP = 20, H: Record<string, number> = { copy: 40, ticker: 40, expiry: 40, header: 320, grid: 742, bands: 44, live: 44, curves: 44, path: 44 };
  const lay = (h: Record<string, number>, extra = 0) => { let y = 0; const o: any = {}; for (const k of w7.anchors) { if (h[k] == null) { o[k] = null; continue; } o[k] = { top: y, left: 16, width: 358, height: h[k], chips: [] }; y += h[k] + GAP + (k === "odds" ? extra : 0); } return o; };
  const rows = (n: number, h: number, named = h) => Array.from({ length: n }, (_, i) => ({ strike: `s${i}`, h: i === 3 ? named : h, chip: i === 3, wraps: false }));
  const box = (shows: number, holds = 4000) => ({ shows, holds });
  const base = lay(H), run = (h: any, r: any[], hb = box(590)) => w7.cmp(h, base, r, rows(100, 37), box(590), hb).diffs as string[];
  assert.deepEqual(run(lay({ ...H, odds: 430 }), rows(100, 29, 51)), [], "short rows, a named row, the odds card in its place");
  assert.deepEqual(run(lay({ ...H, grid: H.grid + 34, odds: 430 }), rows(100, 29)), [], "one more row of controls");
  assert.deepEqual(run(lay({ ...H, grid: H.grid - 200, odds: 430 }), rows(100, 29), box(390, 390)), [], "few strikes: the card follows its box");
  const drop = (...gone: number[]) => run(lay({ ...H, odds: 430 }), rows(100, 29).filter((_, i) => !gone.includes(i)));
  assert.ok(drop(50).some((x) => /^grid: 1 strike row\(s\) lost: s50/.test(x)), "a strike missing between the ones shown fails");
  assert.deepEqual(drop(98, 99), [], "the window's end moved with the price");
  assert.ok(drop(96, 97, 98, 99).some((x) => /^grid: 4 strike row\(s\) lost/.test(x)), "but not by more than three");
  assert.ok(run(lay({ ...H, odds: 430 }), rows(100, 31)).length > 0, "a row of another height fails");
  assert.ok(run(lay({ ...H, grid: H.grid + 90, odds: 430 }), rows(100, 29)).some((x) => /^grid: 90 px more/.test(x)), "the card may not grow past one row of controls");
  const wide = (h: any) => { for (const k of w7.anchors) if (h[k]) h[k].width = 990; return h; };
  assert.ok((w7.cmp(wide(lay({ ...H, grid: H.grid + 20, odds: 430 })), wide(lay(H)), rows(100, 29), rows(100, 37), box(590), box(590)).diffs as string[]).some((x) => /^grid: 20 px more/.test(x)), "on a wide card the controls add nothing");
  assert.ok(run(lay({ ...H, odds: 430 }, 12), rows(100, 29)).some((x) => /^bands: gap/.test(x)), "the section after the new card keeps its gap");
  assert.ok(run(lay({ ...H, odds: 430, bands: 60 }), rows(100, 29)).some((x) => /^bands: height/.test(x)), "every other section is held to 0.5 px");
  // On main both builds draw the same: the old strict rule again.
  const both = lay({ ...H, odds: 430 }), strict = (h: any, r: any[]) => w7.cmp(h, both, r, rows(100, 29), box(590), box(590)).diffs as string[];
  assert.deepEqual(strict(both, rows(100, 29)), []);
  assert.ok(strict(lay({ ...H, odds: 440 }), rows(100, 29)).some((x) => /^odds: height/.test(x)));
  assert.ok(strict(lay({ ...H, grid: H.grid + 10, odds: 430 }), rows(100, 29)).some((x) => /^grid/.test(x)));
});

test("the CI checks that read this build's cards still load: every shared name they import exists", async () => {
  for (const f of ["tests/ux/level-agreement.mjs", "tests/ux/phone-layout-scan.mjs", "tests/ux/ux-audit.mjs"]) for (const m of src(f).matchAll(/^import \{([^}]+)\} from "(\.\.\/\.\.\/shared\/[^"]+)";/gm)) {
    const mod = await import(m[2]);
    for (const n of m[1].split(",").map((x) => x.trim().split(" as ")[0]).filter(Boolean)) assert.ok(n in mod, `${f} imports ${n} from ${m[2]}`);
  }
});

test("the strike grid's figures read at 4.5 to 1 on every bar and cell, dark and light, glass and solid", () => {
  const css = src("client/src/screens.css");
  const rgb = (v: string): Rgb => (v.startsWith("#") ? [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)) : v.split(" ").map(Number)) as unknown as Rgb;
  const vars = (sel: string) => Object.fromEntries([...new RegExp(`\\n${sel} \\{ (--bc-heat-up:[^}]*)\\}`).exec(css)![1].matchAll(/--bc-heat-([a-z-]+): ([^;]+);/g)].map((m) => [m[1], rgb(m[2].trim())]));
  // A fill of any strength lies between the card under it and the colour itself, channel by channel: an ink that reads on
  // both ends reads on every mix. The grounds: every dark style's card at Solid, Frosted and Clear over every backdrop
  // its lights can make (glass-pairs.ts), and the light card, which is solid at every setting.
  const dark = THEMES.map((n) => THEME[n]).flatMap((t) => [t.card, t.page, ...backdrops(t).flatMap((b) => [0, 0.5, 1].map((g) => over(t.card, glassAlphas(g).surface, b.c)))]);
  for (const [sel, grounds] of [["\\.dark", dark], [":root", [THEME.light.card, [255, 255, 255]]]] as [string, Rgb[]][]) {
    const v = vars(sel);
    for (const ink of ["ink", "ink-up", "ink-down"]) for (const on of [v.up, v.down, ...grounds] as Rgb[]) {
      const r = contrastRatio(v[ink], on);
      assert.ok(r >= 4.5, `${sel} ${ink} on ${on.join(",")}: ${r.toFixed(2)}`);
    }
    assert.ok(v.up[1] > v.up[0] && v.down[0] > v.down[1], "green above zero, red below");
  }
  const h = src("client/src/components/Heatseeker.tsx"), cells = h.slice(h.indexOf("function HeatCell("), h.indexOf("const STICKY_AT_PRICE_PCT"));
  assert.doesNotMatch(cells, /(text|bg)-(emerald|rose)-/, "no colour of its own beside the table's");
});

test("the odds table is full width with no Record column until a level is scored; the map's box stays inside its panel", () => {
  const c = src("client/src/components/heatseeker/LevelOddsCard.tsx");
  assert.match(c, /const scored = rows\.some\(\(r\) => \(r\.n \?\? 0\) > 0\);/);
  assert.match(c, /\{scored && <th [^\n]*>Record<\/th>\}/);
  assert.match(c, /buckets\.length > 0 \? "lg:grid-cols-/);
  assert.match(src("client/src/screens.css"), /:is\(\[data-heat-whole="stack"\], \[data-heat-whole="narrow"\]\) \.bc-heat-box \{ max-height: min\(70vh, 600px\); \}/);
  assert.match(src("client/src/screens.css"), /\[data-testid="ws-panel"\] \.bc-heat-box \{ max-height: min\(70vh, 640px\); \}/);
});

test("the chart's key: highest first, one row a price, both names on it", () => {
  const rows = levelKey([
    { price: 7430.6, name: "ACCEL band 1", color: "#a78bfa", dash: "price" }, { price: 7465, name: "Ceiling", color: "#f43f5e", dash: "price" },
    { price: 7465, name: "Close magnet", color: "#38bdf8", dash: "price" }, { price: 7466, name: "Turning point", color: "#f59e0b", dash: "price" },
    { price: 7500, name: "FINRA off-exchange volume", color: "#cbd5e1", dash: "finra" }, { price: 7400.25, name: "FINRA off-exchange volume", color: "#cbd5e1", dash: "finra" }]);
  assert.deepEqual(rows.map((r) => `${r.names} ${r.prices.join(" · ")}`), ["Turning point 7,466", "Ceiling · Close magnet 7,465", "ACCEL band 1 7,430.6", "FINRA off-exchange volume 7,500 · 7,400.25"], "a source's levels share its one row, after the named ones");
  assert.equal(rows[1].colors.length, 2);
  assert.deepEqual(levelKey([]), []);
});

test("no level's price tag is cut by the plot's edge, however close the levels stand", () => {
  const m = { top: 0.08, bottom: 0.25 }, tagH = 18;
  for (const h of [140, 174, 215, 320]) for (let gap = -10; gap <= 60; gap++) for (const near of [0.5, 1, 6]) {
    const lo = 7400, hi = 7450, levels = [hi + gap, hi + gap - near, hi + gap - 2 * near, lo - gap], last = 7447;
    const r = levelTagRoom(levels, [last], lo, hi, h, m, tagH);
    const inner = 1 - m.top - m.bottom, y = (p: number) => h * m.top + r.above + ((r.max - p) / (r.max - r.min)) * (h * inner - r.above);
    const on = [...levels, last].map(y).filter((v) => v >= 0 && v <= h);
    // The chart library pushes tags that would touch apart, away from the middle.
    let q = Infinity;
    for (const v of on.filter((v) => v <= h / 2).sort((a, b) => b - a)) { q = Math.min(v, q - tagH); assert.ok(q - tagH / 2 >= 0, `top tag cut: h ${h}, gap ${gap}, near ${near}, at ${q.toFixed(1)}`); }
    for (const v of on.filter((v) => v > h / 2)) assert.ok(v + tagH / 2 <= h, `bottom tag cut: h ${h}, gap ${gap}, at ${v.toFixed(1)}`);
    assert.ok(r.min <= lo && r.max >= hi, "never less than the candles");
  }
});

test("a board's narrower panel: the map before its header card, what is not normal in its title row, dates in the menu", () => {
  const h = src("client/src/components/Heatseeker.tsx"), whole = h.slice(h.indexOf("function HeatWhole("), h.indexOf("export default function Heatseeker("));
  assert.match(whole, /<MapFirst\.Provider value=\{embedded\}><HeatGridCard \/><\/MapFirst\.Provider>\s*<OiStateBanner [^\n]*\/>\s*<HeatHeaderCard \/>/);
  assert.match(whole, /map && measured && !useSplit/);
  assert.match(h, /if \(!useContext\(MapFirst\) \|\| !w\.length\) return null;/, "nothing when all is well");
  assert.match(h, /`\$\{fullDate\(nearest\)\} · nearest`/);
  assert.match(h, /`\$\{fullDate\(q\.date\)\} · /);
  assert.match(h, /fullDate\(e\.date\)\} · \{e\.dte\}DTE/);
  // The rule itself, run from the source: worst first, in the header card's words, empty on a good read.
  const js = h.slice(h.indexOf("function mapWarnings("), h.indexOf("function MapWarning(")).replace(/\(data: any, now: number\): string\[\]/, "(data, now)").replace("const oi: OiState | null", "const oi").replace("(x): x is string => !!x", "(x) => !!x");
  const warn = new Function("fullDate", `${js}; return mapWarnings;`)(fullDate) as (d: unknown, now: number) => string[];
  const good = { chainAsOfMs: 1000, chainMaxAgeMs: 60_000, oiState: { source: "live" }, oiBasis: { sessionDate: "2026-12-28", postingPending: false } };
  assert.deepEqual(warn(good, 2000), []);
  assert.deepEqual(warn({ ...good, chainStale: true }, 2000), ["Chain stale"]);
  assert.deepEqual(warn(good, 100_000), ["Chain stale"], "a read past its age says so without the server's flag");
  assert.deepEqual(warn({ ...good, chainLastSession: true }, 100_000), ["Last session"]);
  assert.deepEqual(warn({ ...good, oiState: { source: "held", sessionDate: "2026-12-24" }, oiBasis: null }, 2000), ["OI held from Dec 24, 2026"]);
  assert.deepEqual(warn({ ...good, oiState: { source: "none" }, chainStale: true }, 2000), ["Chain stale", "No open interest"]);
  assert.deepEqual(warn({ ...good, oiBasis: null }, 2000), ["OI date unknown"]);
  assert.deepEqual(warn({ ...good, oiBasis: { sessionDate: "2026-12-28", postingPending: true } }, 2000), ["OI posting pending"]);
});

test("no level's name is written on a chart's plot, and the chart says so for the CI scan", () => {
  const c = src("client/src/components/LightweightCandlestick.tsx");
  assert.deepEqual([...c.matchAll(/^\s+title: ("[^\n]*|[a-zA-Z][^\n;]*),$/gm)].map((m) => m[1]), ['""']);
  assert.match(c, /"data-plot-titles", JSON\.stringify\(gammaLinesRef\.current\.map\(\(l\) => l\.options\(\)\.title\)\)/, "read back from the library's lines");
  assert.match(src("client/src/workspace/Workspace.tsx"), /bc-poster flex min-w-0 flex-1 select-none items-center self-stretch/);
});
