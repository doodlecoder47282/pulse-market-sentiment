// The Outlook tab after the owner's review of 2026-12-20 (R-O1 to R-O5, R-X3): each face is a pure function
// (shared/outlookFace.ts), counted here over every state, so no card's words depend on the clock or the sample.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CARD_WORD_BUDGET, wordCount } from "../../shared/aiContext";
import { expirySummary, outlookChart, outlookLevelInputs, outlookWindows, rankLevels, boardOutlookLevels, type OutlookEvent, type OutlookLevelIn } from "../../shared/outlook";
import {
  OUTLOOK_LEVEL_SETS, WINDOWS_IV_LINE, WINDOWS_IV_SHORT, basedLevels, fitLine, levelRecordLine, levelSetOf, levelsFaceLines, nearestFace, nearestFaceText, outlookRangeInput,
  priceRowText, setLines, shortTagName, takenAt, windowsFace, windowsFaceText, PRICED_RANGE_WORDS, type RecordSource,
} from "../../shared/outlookFace";
import { buildRangeChart } from "../../shared/rangeChart";
import { combineLevelRecord, LEVEL_RECORD_KINDS, type SessionTouches } from "../../shared/levelRecord";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const c = (expiry: string, dte: number, side: "call" | "put", strike: number, oi: number, iv: number) => ({ expiry, dte, tYears: dte / 365, side, strike, oi, iv });
const ev = (date: string, label: string, type: string): OutlookEvent => ({ date, label, type });
const BANNED = /\b(buy|sell|take|will|target|bias)\w*\b/i;
// 2:15 PM ET on Monday, December 21, 2026 (EST, UTC-5).
const NOW = Date.parse("2026-12-21T19:15:00Z");
const spot = 7330;
// The longest names the board and the option map give, each joined with others within a few points.
const WORST: OutlookLevelIn[] = [
  { price: 7345, label: "pivot 7,345 + prior-day high 7,346 + today's open 7,347", source: "level board", keys: ["pp", "pdh", "open"] },
  { price: 7373, label: "pivot R1 7,373 + prior-week high 7,374 + 20-session high 7,375 + 62-session high 7,376", source: "level board", keys: ["r1", "pwh", "h20", "h62"] },
  { price: 7330, label: "straddle low 7,330 + prior-day close 7,330 + month open 7,331 + week open 7,329 + prior-month close 7,330 + magnet below 7,330 + pin 7,330", source: "option map, joined with board levels within a few points", keys: ["straddleLow", "pdc", "mo", "wo", "pmc", "magnetBelow", "pin"] },
  { price: 7300, label: "pivot S1 7,300 + prior-day low 7,299 + opening-range low 7,301", source: "level board", keys: ["s1", "pdl", "orl"] },
  { price: 7288, label: "max pain, Dec 24 expiry", source: "open interest", untilIso: "2026-12-24" },
  { price: 7287, label: "prior-week low 7,287 + 20-session low 7,286", source: "level board", keys: ["pwl", "l20"] },
  { price: 7410, label: "wall above 7,410", source: "option map", keys: ["wallAbove"] },
  { price: 7420, label: "collar short call", source: "JPM collar to 2026-12-31" },
];
const ex = expirySummary([c("2026-12-24", 3, "call", 7330, 300, 0.2), c("2026-12-24", 3, "put", 7330, 300, 0.2), c("2027-01-15", 25, "call", 7330, 900, 0.2), c("2027-02-19", 60, "call", 7330, 500, 0.2)], spot);
const chartOf = (ins: OutlookLevelIn[]) => outlookChart("2026-12-21", spot, ex, rankLevels(ins, spot), [ev("2027-01-08", "Jobs", "nfp")])!;

test("R-O1: every level is in a named set with a stated basis; a level in no set is left off and counted", () => {
  assert.deepEqual(["level board", "option map", "option map, joined with board levels within a few points", "open interest", "JPM collar to 2026-12-31 (unverified)", "somewhere"].map(levelSetOf), ["bars", "options", "options", "oi", "collar", null]);
  for (const k of Object.keys(OUTLOOK_LEVEL_SETS) as Array<keyof typeof OUTLOOK_LEVEL_SETS>) { assert.ok(OUTLOOK_LEVEL_SETS[k].basis.length > 20); assert.ok(wordCount(OUTLOOK_LEVEL_SETS[k].name) <= 2); }
  const r = basedLevels([{ source: "level board" }, { source: "a guess" }, { source: "open interest" }]);
  assert.deepEqual([r.kept.length, r.dropped], [2, 1]);
  // The page and the weekly record build their level list with one function: max pain carries its expiry's date.
  const ins = outlookLevelInputs([{ price: 7345, label: "pivot", source: "level board", keys: ["pp"] }], ex, "2026-12-21", [{ price: 7420, label: "collar short call", source: "JPM collar" }]);
  assert.deepEqual(ins.map((l) => [l.label, l.untilIso ?? null]), [["pivot", null], ["max pain, Dec 24 expiry", "2026-12-24"], ["max pain, Jan 15 expiry", "2027-01-15"], ["max pain, Feb 19 expiry", "2027-02-19"], ["collar short call", null]]);
  // The board's keys travel with a level, in the order of its names, and the drawn line carries the key of its name.
  const b = boardOutlookLevels({ all: [{ key: "pp+wallAbove", price: 7350, label: "pivot 7,350 + wall above 7,350" }], withoutOptions: [{ key: "pp+pdh", price: 7350, label: "pivot 7,350 + prior-day high 7,351" }], optionsState: "ok" });
  assert.deepEqual(b.levels.map((l) => l.keys), [["pp", "pdh"], ["pp", "wallAbove"]]);
  const ch = chartOf(WORST);
  assert.deepEqual(ch.levels.map((l) => [l.short, l.key]), [["pivot R1", "r1"], ["pivot", "pp"], ["straddle low", "straddleLow"], ["pivot S1", "s1"], ["max pain, Dec 24 expiry", null]]);
});

test("R-O1: the nearest list names its sets and one time, and stays within 40 words in every state", () => {
  const times = { boardMs: NOW - 60_000, chainMs: NOW - 5 * 60_000 };
  const full = nearestFace({ levels: chartOf(WORST).levels, spot, times, nowMs: NOW });
  assert.deepEqual(full.sets.map((s) => s.name), ["option map", "past bars", "open interest"]);
  assert.equal(full.asOf, "as of 2:10 PM ET", "the oldest read among the sets shown");
  assert.ok(full.words <= CARD_WORD_BUDGET, `${full.words} words: ${nearestFaceText(full)}`);
  assert.equal(full.words, wordCount(nearestFaceText(full)));
  // Every mix of sets, every count of joined names, a read from another day, no read time at all.
  let longest = 0, states = 0;
  const pick = (mask: number) => WORST.filter((_, k) => mask & (1 << k));
  for (let mask = 1; mask < 1 << WORST.length; mask++) {
    for (const t of [times, { boardMs: NOW - 3 * 86_400_000, chainMs: NOW - 4 * 86_400_000 }, { boardMs: null, chainMs: null }]) {
      const ch = outlookChart("2026-12-21", spot, ex, rankLevels(pick(mask), spot), []);
      if (!ch) continue;
      const f = nearestFace({ levels: ch.levels, spot, times: t, nowMs: NOW });
      states++;
      longest = Math.max(longest, f.words);
      assert.ok(f.words <= CARD_WORD_BUDGET, `${f.words} words: ${nearestFaceText(f)}`);
      assert.doesNotMatch(nearestFaceText(f), BANNED);
      assert.equal(f.above.length + f.below.length + (f.nowNotes.length ? 1 : 0) > 0 || ch.levels.length === 0, true);
    }
  }
  assert.ok(states > 700 && longest <= CARD_WORD_BUDGET, `${states} states, longest ${longest} words`);
  // A read from an earlier day says its date in full; no read time says none.
  assert.equal(takenAt(NOW - 3 * 86_400_000, NOW), "2:15 PM ET, Dec 18, 2026");
  assert.equal(takenAt(null, NOW), null);
  // When the full form is over the budget the "+N more" counts leave first; the names and prices never do.
  const many = WORST.map((l) => ({ ...l, label: `${l.label} + one more name 1 + another name 2 + a third name 3` }));
  const tight = nearestFace({ levels: chartOf(many).levels, spot, times: { boardMs: NOW - 3 * 86_400_000, chainMs: NOW - 4 * 86_400_000 }, nowMs: NOW });
  assert.ok(tight.words <= CARD_WORD_BUDGET);
  assert.equal(tight.above.length + tight.below.length, full.above.length + full.below.length);
  // A level whose set is not known is not on the list.
  const odd = nearestFace({ levels: [{ side: "above", price: 7400, source: "a guess", short: "thing", also: 0 }], spot, times, nowMs: NOW });
  assert.deepEqual([odd.above.length, odd.dropped, odd.droppedChip], [0, 1, "1 left off"], "and the face says how many were left off");
  assert.equal(full.droppedChip, null);
  assert.equal(full.trimmed, 0, "no state the board gives reaches the last guard");
  // The last guard cannot be passed: names of any length still leave a face within the budget.
  const absurd = Array.from({ length: 4 }, (_, k) => ({ side: (k < 2 ? "above" : "below") as "above" | "below", price: 7400 - k * 40, source: "level board", short: Array.from({ length: 30 }, (_, j) => `word${j}`).join(" "), also: 9 }));
  const guarded = nearestFace({ levels: absurd, spot, times, nowMs: NOW });
  assert.ok(guarded.words <= CARD_WORD_BUDGET && guarded.trimmed > 0, `${guarded.words} words, ${guarded.trimmed} rows trimmed`);
});

test("R-O1: each level's record is counts with n from the stored records, or its basis; an unread record is never 'not reached'", () => {
  const touch = (keys: string[], outcome: "held" | "broke" | "neither") => ({ keys, label: keys.join(" + "), price: 7300, side: "above" as const, touchedAt: 1, outcome });
  const sessionsIn: SessionTouches[] = [
    { date: "2026-12-14", skipped: null as any, touches: [touch(["pdh"], "held"), touch(["pp"], "broke")] as any, startedNear: 0 },
    { date: "2026-12-15", skipped: null as any, touches: [touch(["pdh"], "broke")] as any, startedNear: 0 },
    { date: "2026-12-16", skipped: null as any, touches: [] as any, startedNear: 0 },
  ];
  const rec = combineLevelRecord(sessionsIn);
  const bar: RecordSource = { record: rec, why: null }, none: RecordSource = { record: null, why: "off in the demo edition: it keeps no map ledger" };
  assert.ok(LEVEL_RECORD_KINDS.includes("pdh") && LEVEL_RECORD_KINDS.includes("pp"));
  assert.equal(levelRecordLine({ name: "prior-day high", set: "bars", key: "pdh" }, bar, none), "prior-day high: reached 2 times in 3 sessions read (n=3, first touch each session); 1 closed 10 points back first, 1 closed 10 points through first.");
  assert.equal(levelRecordLine({ name: "prior-week low", set: "bars", key: "pwl" }, bar, none), "prior-week low: not reached on a first touch in 3 sessions read (n=3).");
  assert.match(levelRecordLine({ name: "ceiling above", set: "options", key: "wallAbove" }, bar, none), /^ceiling above: record not read: off in the demo edition: it keeps no map ledger\.$/);
  assert.match(levelRecordLine({ name: "prior-day high", set: "bars", key: "pdh" }, { record: null, why: "the request failed" }, none), /^prior-day high: record not read: the request failed\.$/);
  assert.match(levelRecordLine({ name: "max pain, Dec 24 expiry", set: "oi", key: null }, bar, none), /^max pain, Dec 24 expiry: no record kept for this kind of level\. Basis: max pain of one expiry/);
  assert.match(levelRecordLine({ name: "pin level", set: "options", key: "pin" }, bar, none), /no record kept for this kind of level/);
  assert.match(levelRecordLine({ name: "20-session high", set: "bars", key: "h20" }, bar, none), /no record kept/);
  const lines = setLines(["options", "bars", "oi", "collar"], { boardMs: NOW, chainMs: NOW - 86_400_000 * 3 }, NOW, "2026-12-18");
  assert.match(lines[1], /^Set "past bars": .* Read 2:15 PM ET\. Levels are for the Dec 18, 2026 session\.$/);
  assert.match(lines[2], /Read 2:15 PM ET, Dec 18, 2026\.$/);
  assert.match(lines[3], /No read time: kept on file\.$/);
  assert.doesNotMatch(lines.join(" "), BANNED);
});

test("R-O2: the picture's input: daily candles, the priced range to each expiry, a line to each nearest level ending at its own date", () => {
  const ch = chartOf(WORST);
  const input = outlookRangeInput(ch, spot, [{ iso: "2026-12-18", o: 7300, h: 7340, l: 7290, c: 7320 }], "2026-12-21", (l) => l.untilIso ?? null);
  assert.deepEqual(input.bands.map((b) => [b.key, b.pts.map((p) => p.iso)]), [["priced", ["2026-12-24", "2027-01-15", "2027-02-19"]]]);
  for (const [k, p] of input.bands[0].pts.entries()) assert.ok(Math.abs((p.hi - spot) - ex[k].sigmaPts!) < 1e-9 && Math.abs((spot - p.lo) - ex[k].sigmaPts!) < 1e-9, "the page's own number, drawn as it is");
  const by = (n: string) => input.levels.find((l) => l.name === n)!;
  assert.equal(by("expiry max pain, Dec 24").untilIso, "2026-12-24");
  assert.equal(by("bottom of the priced move").untilIso, "2026-12-21", "an option-map level is today's");
  assert.deepEqual([by("yesterday's pivot").untilIso, by("yesterday's pivot").acrossPast], [null, true]);
  assert.equal(input.endIso, "2027-02-19");
  assert.deepEqual(input.events, [{ iso: "2027-01-08", label: "Jobs" }]);
  const g = buildRangeChart(input)!;
  assert.equal(g.candles.length, 1);
  assert.equal(g.levels.length + g.edge.length, ch.levels.length);
  assert.doesNotMatch(PRICED_RANGE_WORDS, /sigma|σ|\bq\d/i);
  // Where each expiry falls and its weight (share of open interest against the largest) goes to the time axis.
  assert.deepEqual(input.expiries!.map((e) => e.iso), ["2026-12-24", "2027-01-15", "2027-02-19"]);
  assert.equal(Math.max(...input.expiries!.map((e) => e.weight ?? 0)), 1);
  // A phone tag's short name: the plain name when short, else the board's short label; max pain keeps its day.
  assert.equal(shortTagName("pivot R1"), "pivot R1");
  assert.equal(shortTagName("pivot"), "yesterday's pivot");
  assert.equal(shortTagName("max pain, Dec 24 expiry"), "expiry max pain Dec 24");
  assert.equal(shortTagName("wall above"), "ceiling above");
  assert.deepEqual([shortTagName("straddle high"), shortTagName("straddle low")], ["top of the priced move", "bottom of the priced move"], "the list's name, not a second one");
  assert.equal(by("expiry max pain, Dec 24").shortName, "expiry max pain Dec 24");
});

test("R-O3: the full list says how it relates to the picture in a line that fits what the face has left, and marks the price", () => {
  const lines = levelsFaceLines(23);
  assert.equal(lines.length, 3);
  assert.ok(lines.every((l, k) => k === 0 || wordCount(l) < wordCount(lines[k - 1])), "longest first");
  assert.equal(fitLine(lines, 10), lines[0]);
  assert.equal(fitLine(lines, 30), lines[1]);
  assert.equal(fitLine(lines, 34), lines[2]);
  assert.equal(fitLine(lines, 38), null, "no room: no line, never over the budget");
  assert.deepEqual(levelsFaceLines(0), []);
  for (let used = 0; used <= 45; used++) { const l = fitLine(lines, used); assert.ok(!l || used + wordCount(l) <= CARD_WORD_BUDGET); }
  assert.equal(priceRowText(7330, 12, 1, 9), "SPX now 7,330: 12 above, 1 at the price, 9 below");
  assert.equal(priceRowText(7330, 12, 0, 9), "SPX now 7,330: 12 above, 9 below");
  assert.doesNotMatch(lines.join(" "), BANNED);
  const o = read("client/src/components/outlook/OutlookCards.tsx");
  assert.match(o, /const faceLine = fitLine\(levelsFaceLines\(levels\.length\), wordCount\(faceWords\)\);/);
  assert.match(o, /data-testid="outlook-levels-price-row">\{priceRow\}</);
});

test("R-O5: the windows say their ranges are implied volatility only, and the face stays within 40 words in every state", () => {
  assert.match(WINDOWS_IV_LINE, /^Ranges are implied volatility only/);
  assert.doesNotMatch(WINDOWS_IV_LINE + WINDOWS_IV_SHORT, BANNED);
  const events = [ev("2026-12-22", "GDP third estimate", "gdp"), ev("2026-12-23", "PCE inflation", "pce"), ev("2026-12-30", "Consumer confidence index", "conf"), ev("2027-01-08", "Jobs", "nfp"), ev("2027-01-13", "CPI", "cpi"),
    ev("2027-01-15", "Jan OPEX", "monthly_opex"), ev("2027-01-20", "VIX Jan Exp", "vix_exp"), ev("2027-01-27", "FOMC Decision", "fomc"), ev("2027-02-05", "Jobs", "nfp"), ev("2027-02-10", "CPI", "cpi"), ev("2027-02-19", "Feb OPEX", "monthly_opex")];
  const many = expirySummary(["2026-12-21", "2026-12-24", "2026-12-31", "2027-01-08", "2027-01-15", "2027-01-29", "2027-02-19"].flatMap((d, k) => [c(d, k * 9 + 1, "call", 7330, 100, 0.2), c(d, k * 9 + 1, "put", 7330, 100, 0.2)]), spot);
  const chips = [null, "events not read", "reading events", "events listed in part", "no events listed · calendar in part", "no events listed"];
  let states = 0;
  for (const today of ["2026-12-21", "2026-12-23", "2026-12-26", "2026-12-31"]) for (const evs of [events, events.slice(0, 3), []]) for (const chip of chips) for (const exs of [many, many.slice(0, 2), ex]) {
    const w = outlookWindows(today, exs, evs, spot).filter((x) => x.events.length > 0 || x.expiries.length > 0);
    const f = windowsFace(w, chip);
    states++;
    assert.ok(f.words <= CARD_WORD_BUDGET, `${f.words} words: ${windowsFaceText(f, chip)}`);
    assert.equal(f.rows.length, w.length, "every window keeps its row and its range");
    assert.ok(f.rows.every((r, k) => r.range === (w[k].range ? `${Math.round(w[k].range!.lo).toLocaleString("en-US")}–${Math.round(w[k].range!.hi).toLocaleString("en-US")} (±${Math.round(w[k].range!.sigmaPts).toLocaleString("en-US")})` : null)));
    if (w.some((x) => x.range)) assert.ok(f.line === WINDOWS_IV_LINE || f.line === WINDOWS_IV_SHORT, "the line is on the face whenever a range is");
    else assert.equal(f.line, null);
  }
  assert.ok(states >= 200);
  // With room, the full line and every event; with none, the short line.
  // The last guard: a calendar no page reads (twelve windows with events) still gives a face within the budget.
  const twelve = Array.from({ length: 12 }, (_, k) => ({ from: `2027-0${1 + (k % 9)}-01`, to: `2027-0${1 + (k % 9)}-07`, title: "w", events: [ev(`2027-0${1 + (k % 9)}-02`, "A very long event name indeed", "x")], expiries: [], largest: null, range: { expiry: `2027-0${1 + (k % 9)}-05`, lo: 7000, hi: 7600, sigmaPts: 300 } }));
  assert.ok(windowsFace(twelve, "no events listed · calendar in part").words <= CARD_WORD_BUDGET);
  const roomy = windowsFace(outlookWindows("2026-12-21", ex, events.slice(0, 1), spot), null);
  assert.equal(roomy.line, WINDOWS_IV_LINE);
  const o = read("client/src/components/outlook/OutlookCards.tsx");
  assert.match(o, /const face = windowsFace\(shownWindows, eventsChip\);/);
});

test("R-X3 and R-O4 wiring: record lines and method notes are behind Details; the tab reads its record and the stored level records", () => {
  const o = read("client/src/components/outlook/OutlookCards.tsx"), d = read("client/src/components/outlook/outlookData.tsx");
  const face = (id: string) => o.slice(o.indexOf(`data-card="${id}"`), o.indexOf(`<CardDetails id="${id}"`));
  for (const id of ["outlook-chart", "outlook-levels", "outlook-windows"]) assert.doesNotMatch(face(id), /nearestRecordLines|weekRecord|rangeLegend|nearestSetLines|RECORD_RULE/, `${id}: no record or method line on the face`);
  assert.match(o, /const detailLines = chart \? \[rangeLegend, \.\.\.nearestSetLines, \.\.\.nearestRecordLines, droppedLine, candlesNote\]/);
  assert.match(o, /data-testid="outlook-week-record-header">\{weekRecordHeader\}</);
  for (const k of ['queryKey: ["/api/desk/level-record"]', 'queryKey: ["/api/odte/level-record"]', 'queryKey: ["/api/outlook/window-record"]', 'queryKey: ["/api/market/price-history", SYMBOL, "month-3-daily"]']) assert.ok(d.includes(k), k);
  assert.match(d, /Daily candles not read: the request failed\./, "missing candles say not read, with the reason");
  const routes = read("server/routes.ts");
  assert.match(routes, /app\.get\("\/api\/outlook\/window-record"/);
  assert.match(routes, /m\.startOutlookWeekRecorder\(\)/);
});
