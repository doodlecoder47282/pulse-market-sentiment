// The level book (owner review, December 20, 2026, R-X1): one level, one name, one number on every tab, or the basis
// named beside it. shared/levelPlainName.ts (the one naming table), shared/levelBook.ts (the book, the set chip, the
// agreement check), shared/levelFaces.ts (every place a tab shows a level), server/levelBook.ts (the one source).
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { LEVEL_CALCS, LEVEL_NAME_CHOICES, LEVEL_NAME_DEFAULT, LEVEL_SETS, levelCalcName, levelCalcShort, levelOtherName, type LevelCalcId, type LevelSetId } from "../../shared/levelPlainName";
import {
  bookSet, bookShown, compareToBook, composeLevelBook, levelConflicts, levelSetChip, levelSetChipTitle, levelSetSheet, setStateAt, vixFace,
  BANDS_PIN_NOTE, BANDS_RECALC, NEAR_PRICE_PCT, type LevelBookInputs, type LevelSetState, type ShownLevel,
} from "../../shared/levelBook";
import { planBoard, planFaceText } from "../../shared/planBoard";
import { LEVEL_FACES } from "../../shared/levelFaces";
import { heldWords, retiredPhrases, splitCode, writtenLevelNames } from "./helpers-level-names";
import { HELD } from "./level-words-held";
import { plainLevelNameTight } from "../../shared/plainLevelName";
import { briefingSetGroups, deskBoxSets, modelSetGroups } from "../../shared/modelLevelWords";
import { faceText, gamePlanFace } from "../../shared/gamePlan";
import { GAME_PLAN_FIXTURE_STATES, gamePlanFixture } from "../../shared/gamePlanFixture";
import { buildLevels as briefingLevels } from "../../server/edgeBriefing";
import { defineLevel } from "../../shared/levelGlossary";
import { composeOdteMap } from "../../shared/odteMap";
import { wordCount, CARD_WORD_BUDGET } from "../../shared/aiContext";
import { buildLevelBook, levelBookSymbol, _clearLevelBook, _levelBookCacheSize, LEVEL_BOOK_CACHE_MAX } from "../../server/levelBook";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const BANNED = /\b(buy\w*|bought|sell\w*|sold|take|takes|taken|taking|took|will|target\w*|bias\w*)\b/i;
// Monday, December 21, 2026, 9:35 AM Eastern (14:35 UTC).
const T = Date.UTC(2026, 11, 21, 14, 35, 0);

// ── The sample edition's replies at one instant, each as its tab reads it ─────────────────────────────────────────
// The nearest-expiry forward, in the shape shared/odteMap.ts composes: calming strikes at 7,000 (the pin, above the
// price) and 6,950, bigger-swing strikes at 6,975 and 7,025.
const forward = (spot: number): any => ({
  symbol: "$SPX", asOf: new Date(T).toISOString(), spot, expiry: "2026-12-21", gexValid: true, chainAsOfMs: T,
  session: { state: "intraday" }, sessionOpen: 6968, priorClose: 6960, expectedMove: { straddle: 38, sigma: 30 },
  strikes: [
    { strike: 7050, gex: 3.0e8 }, { strike: 7025, gex: -2.5e8 }, { strike: 7000, gex: 9.0e8 }, { strike: 6975, gex: -4.0e8 },
    { strike: 6950, gex: 6.0e8 }, { strike: 6925, gex: 2.0e8 }, { strike: 6900, gex: -1.5e8 },
  ],
});
const sample = (): LevelBookInputs & { map: ReturnType<typeof composeOdteMap> } => {
  const map = composeOdteMap(forward(6972), { edition: "demo" as any });
  const lm = map.landmarks;
  // server/sharedLevels.ts maps the same landmarks: ceiling = wallAbove, floor = magnetBelow, turning point = flip.
  const shared = { expiry: map.expiry, ceiling: lm.wallAbove, floor: lm.magnetBelow, turningPoint: lm.flip, pin: lm.pin, spot: map.spot, readAtMs: map.chainAsOfMs, stale: false, lastSession: false };
  return {
    map, symbol: "$SPX", nowMs: T,
    session: { data: shared, reason: null },
    week: { data: { ...shared, expiry: "2026-12-24", ceiling: 7050, floor: 6900, turningPoint: 6960, pin: null }, reason: null },
    chart: { data: { symbol: "$SPX", supported: false, spot: null, levels: null, reason: "the S&P 500 index is not wired for the 45-day read", asOf: null }, reason: null },
    heat: { data: { dataState: "ok", symbol: "$SPX", expiry: "2026-12-21", spot: 6972, totals: { callWall: 7000, putWall: 6975, zeroGamma: 6961.4 }, chainAsOfMs: T - 5000,
      pivotBands: [{ center: 6999.6, role: "exhaust-high" }, { center: 6972.3, role: "pin" }, { center: 6975.4, role: "accelerant" }, { center: 6950.2, role: "exhaust-low" }, { center: 6961.2, role: "flip" }] }, reason: null },
    offExchange: { data: { state: "unavailable", reason: "off in the demo edition: its quotes are made up, so there are no trades to sample", symbol: "SPY", levels: [], sample: { lastMs: null, offExchangePrints: 0 } }, reason: null },
    vix: { data: { vix: 20.9, vvix: 101, stale: false, sessionOpen: true, readAtMs: T }, reason: null },
  };
};

test("the naming table: one plain name per calculation, and only the calming kind is a floor or a ceiling", () => {
  const names = Object.values(LEVEL_CALCS).map((w) => w.name.toLowerCase());
  assert.equal(new Set(names).size, names.length, "no two calculations share a name");
  for (const [calc, w] of Object.entries(LEVEL_CALCS)) {
    if (w.short) assert.ok(!names.some((n, i) => n === w.short!.toLowerCase() && Object.keys(LEVEL_CALCS)[i] !== calc), `${calc}: its short form is no other level's name`);
    assert.ok(w.name.length > 2 && w.basis.length > 10 && wordCount(w.basis) <= 16, `${calc}: a name and a basis in a few words`);
    assert.doesNotMatch(`${w.name} ${w.basis}`, BANNED, calc);
    if (/floor|ceiling/i.test(w.name)) assert.match(calc, /^net-calming-/, `${calc}: "${w.name}" is the calming kind only`);
  }
  assert.equal(levelCalcName("net-calming-above"), "Ceiling");
  assert.equal(levelCalcName("net-calming-below"), "Floor");
  assert.equal(levelCalcName("put-side-below"), "Put wall");
  assert.match(LEVEL_CALCS["map-swing-below"].basis, /the opposite of a floor/);
  // Plain words: no Greek and no trade shorthand in a name or a basis.
  for (const w of [...Object.values(LEVEL_CALCS).map((x) => `${x.name} ${x.basis}`), ...Object.values(LEVEL_SETS).map((x) => `${x.label} ${x.rule}`)]) assert.doesNotMatch(w, /gamma|GEX|\bOI\b|delta|vanna|charm|exposure/i, w);
  for (const [set, w] of Object.entries(LEVEL_SETS)) {
    assert.ok(w.label && w.rule && w.recalc, set);
    assert.doesNotMatch(`${w.label} ${w.rule} ${w.recalc}`, BANNED, set);
  }
  // No second table: the book and the faces take their names from the one table.
  assert.match(read("shared/levelBook.ts"), /import \{ LEVEL_CALCS, LEVEL_SETS, type LevelCalcId, type LevelSetId \} from "\.\/levelPlainName";/);
  assert.doesNotMatch(read("shared/levelBook.ts"), /name: "(Ceiling|Floor|Turning point|Close magnet)"/);
  // One measure, one name: max pain pooled over 45 days (the Chart banner) is not one expiry's (Outlook, the Game plan).
  assert.notEqual(levelCalcName("max-pain"), levelCalcName("max-pain-expiry"));
  assert.match(LEVEL_CALCS["max-pain"].basis, /the set's expiries, counted together/);
  assert.match(read("server/tickerAlpha.ts"), /Max pain over the same 0-45 DTE open interest/);
});

test("the set chip: the set and when it was taken, Eastern with the full date, at most 8 words in every state", () => {
  assert.equal(levelSetChip("session", T), "Session set · 9:35 AM ET, Dec 21, 2026");
  assert.equal(levelSetChip("session", Math.floor(T / 1000)), "Session set · 9:35 AM ET, Dec 21, 2026", "epoch seconds read the same");
  assert.equal(levelSetChip("month45", Date.UTC(2026, 11, 18, 21, 0, 0), "last_session"), "45-day set · 4:00 PM ET, Dec 18, 2026");
  assert.equal(levelSetChip("expiryMap", T), "Single-expiry set · 9:35 AM ET, Dec 21, 2026");
  assert.equal(levelSetChip("week", null), "Week set · not read");
  assert.equal(levelSetChip("week", T, "not_read"), "Week set · not read");
  const sets = Object.keys(LEVEL_SETS) as LevelSetId[], states: LevelSetState[] = ["ok", "last_session", "stale", "not_read"];
  // The longest clock time and the longest month and day.
  for (const set of sets) for (const st of states) for (const at of [null, T, Date.UTC(2026, 8, 30, 16, 59, 0), Date.UTC(2027, 0, 8, 15, 0, 0)]) {
    const chip = levelSetChip(set, at, st);
    assert.ok(wordCount(chip) <= 8 && chip.length <= 48, `${chip}: ${wordCount(chip)} words, ${chip.length} characters`);
    assert.ok(chip.startsWith(`${LEVEL_SETS[set].label} · `));
    if (at != null && st !== "not_read") assert.match(chip, / · \d{1,2}:\d{2} [AP]M ET, [A-Z][a-z]{2} \d{1,2}, 20\d{2}$/, chip);
    assert.doesNotMatch(`${chip} ${levelSetChipTitle(set, st, "the chain was not read", "2026-12-21")}`, BANNED);
  }
  assert.match(levelSetChipTitle("session", "ok", null, "2026-12-21"), /^Session set: the nearest expiry only \(expiry Dec 21, 2026\)\. Read again every minute/);
  assert.match(levelSetChipTitle("week", "not_read", "the option map was not read"), /Not read: the option map was not read\./);
  // The sheet the chip opens: the set, the time with its full date, what it counts, its state, how often it is redone.
  assert.deepEqual(levelSetSheet("session", T, "ok", null, "2026-12-21"), {
    title: "Session set", when: "Read 9:35 AM ET, Dec 21, 2026",
    counts: "These levels count the nearest expiry only (expiry Dec 21, 2026). A level with the same name under another set counts other expiries, so its number can differ.",
    state: null, recalc: LEVEL_SETS.session.recalc,
  });
  assert.equal(levelSetSheet("month45", T, "last_session").state, "This is the last session's read.");
  assert.deepEqual([levelSetSheet("week", null, "not_read", "the option map was not read").when, levelSetSheet("week", null, "not_read", "the option map was not read").state], ["Not read", "Not read: the option map was not read."]);
  // The tone follows the clock: a read from an earlier day, or from a session that has closed, is the last session's.
  assert.equal(setStateAt("ok", T, T + 60_000), "ok");
  assert.equal(setStateAt("ok", Date.UTC(2026, 11, 21, 21, 0, 0), Date.UTC(2026, 11, 21, 21, 30, 0)), "last_session", "after the close");
  assert.equal(setStateAt("ok", Date.UTC(2026, 11, 18, 21, 0, 0), T), "last_session", "an earlier day");
  assert.equal(setStateAt("ok", Date.UTC(2026, 11, 19, 15, 0, 0), Date.UTC(2026, 11, 19, 15, 1, 0)), "last_session", "no session that day");
  assert.equal(setStateAt("stale", T, T), "stale");
  const c = read("client/src/components/levels/LevelSetChip.tsx");
  assert.match(c, /<button\s+type="button" onClick=\{\(\) => setOpen\(true\)\} data-tap-exempt/, "a button, so a tap on a phone opens the sheet");
  assert.match(c, /data-testid="level-set-sheet"/);
  assert.doesNotMatch(c, /\btitle=\{/, "no hover-only text");
});

test("the book lays each tab's reply into one shape: name, basis, set and the time the set was taken", () => {
  const i = sample();
  const b = composeLevelBook(i);
  assert.deepEqual(b.sets.map((s) => s.set), ["session", "week", "month45", "expiryMap", "offExchange", "exposureMap", "viewMonth", "viewQuarter"]);
  const s = bookSet(b, "session")!;
  assert.deepEqual(s.levels.map((l) => [l.name, l.value]), [["Ceiling", 7000], ["Turning point", i.map.landmarks.flip], ["Close magnet", 7000], ["Floor", 6950]].filter((x) => x[1] != null));
  assert.equal(s.takenAtMs, T);
  assert.equal(s.expiry, "2026-12-21");
  assert.equal(levelSetChip(s.set, s.takenAtMs, s.state), "Session set · 9:35 AM ET, Dec 21, 2026");
  assert.equal(s.levels[0].basis, LEVEL_CALCS["net-calming-above"].basis);
  assert.equal(s.levels[0].awayPct, 0.4);
  assert.deepEqual(bookSet(b, "week")!.levels.map((l) => [l.name, l.value]), [["Ceiling", 7050], ["Turning point", 6960], ["Floor", 6900]], "the week's levels keep their names under the week's chip");
  const m = bookSet(b, "month45")!;
  assert.deepEqual([m.state, m.levels.length, m.applies, m.reason], ["not_read", 0, false, "not built for the index: the 45-day read is SPY's, in SPY prices"]);
  const h = bookSet(b, "expiryMap")!;
  assert.deepEqual(h.levels.map((l) => l.name), ["Calming above", "Turning point", "Swing below", "PIN band", "FLIP band", "ACCEL band", "EXHAUST band 1", "EXHAUST band 2"].sort((x, y) => h.levels.findIndex((l) => l.name === x) - h.levels.findIndex((l) => l.name === y)));
  assert.equal(h.levels.find((l) => l.name === "EXHAUST band 1")!.value, 6950.2, "bands of one kind are numbered from the nearest the price");
  assert.equal(h.takenAtMs, T - 5000, "each set carries its own read time");
  const o = bookSet(b, "offExchange")!;
  assert.deepEqual([o.state, o.symbol], ["not_read", "SPY"]);
  assert.match(o.reason!, /^off in the demo edition/);
  assert.deepEqual([b.vix.state, b.vix.vix], ["ok", 20.9]);
  assert.equal(vixFace(b.vix), `VIX 20.90 · 1-day band ${b.vix.low!.toFixed(2)}–${b.vix.high!.toFixed(2)}`, "the Signals VIX line's own words");
  // A ticker: the 45-day read with the call-side and put-side names, never "ceiling" or "floor".
  const t = composeLevelBook({ ...i, symbol: "NVDA", session: { data: null, reason: "the nearest-expiry map is built for the S&P 500 index only" }, week: { data: null, reason: "the nearest-expiry map is built for the S&P 500 index only" },
    chart: { data: { symbol: "NVDA", supported: true, spot: 125, levels: { callWall: 130, putWall: 120, zeroGamma: 124, maxPain: 140 }, asOf: Math.floor(T / 1000) }, reason: null },
    offExchange: { data: { state: "ok", reason: null, symbol: "NVDA", levels: [{ price: 124.5 }, { price: 126 }], sample: { lastMs: T, offExchangePrints: 60 } }, reason: null } });
  assert.deepEqual(bookSet(t, "month45")!.levels.map((l) => [l.name, l.value]), [["Call wall", 130], ["Turning point", 124], ["Max pain", 140], ["Put wall", 120]]);
  assert.equal(levelSetChip("month45", bookSet(t, "month45")!.takenAtMs), "45-day set · 9:35 AM ET, Dec 21, 2026");
  assert.deepEqual(bookSet(t, "offExchange")!.levels.map((l) => l.name), ["Off-exchange level 1", "Off-exchange level 2"]);
  assert.equal(bookSet(t, "offExchange")!.reason, null);
  assert.deepEqual([bookSet(t, "session")!.reason, bookSet(t, "session")!.applies], ["the nearest-expiry map is built for the S&P 500 index only", false]);
  // On the Session set's own expiry the one-expiry map shows that set's turning point: the book lists no second one.
  const sharedTp = composeLevelBook({ ...i, heat: { data: { ...i.heat.data!, sharedTurningPoint: { value: 6961 } }, reason: null } });
  assert.ok(!bookSet(sharedTp, "expiryMap")!.levels.some((l) => l.name === "Turning point"));
});

test("an index's off-exchange levels are its fund's, in the fund's prices, and say so", () => {
  const i = sample();
  const b = composeLevelBook({ ...i, offExchange: { data: { state: "ok", reason: null, symbol: "SPY", levels: [{ price: 697.5 }], sample: { lastMs: T, offExchangePrints: 80 } }, reason: null } });
  const o = bookSet(b, "offExchange")!;
  assert.deepEqual([o.symbol, o.levels[0].name, o.levels[0].value, o.levels[0].awayPct], ["SPY", "Off-exchange level", 697.5, null]);
  assert.match(o.reason!, /^SPY prices: an index has no off-exchange trades of its own, so these are its fund's and are not converted\.$/);
});

test("the agreement check finds each kind of disagreement", () => {
  const base: ShownLevel = { where: "Signals", symbol: "$SPX", set: "session", calc: "pin-near-price", name: "Close magnet", value: 7000 };
  assert.deepEqual(levelConflicts([base, { ...base, where: "Models" }]), []);
  // The owner's reported pair: the magnet 7,000 on Signals and 6,975 on Models.
  assert.deepEqual(levelConflicts([base, { ...base, where: "Models", value: 6975 }]), [`"Close magnet" (Session set, $SPX) is 7000 on Signals and 6975 on Models`]);
  assert.deepEqual(levelConflicts([base, { ...base, where: "Into the close", name: "Pin level" }]), [`one calculation (pin-near-price) is called "Close magnet" on Signals and "Pin level" on Into the close`]);
  assert.deepEqual(levelConflicts([{ ...base, calc: "net-calming-below", name: "Floor", value: 6950 }, { ...base, where: "GEX heatmap", set: "exposureMap", calc: "map-swing-below", name: "Floor", value: 6975 }]),
    [`the name "Floor" is net-calming-below on Signals and map-swing-below on GEX heatmap`]);
  // The same name under another set, or on another ticker, is another level: no conflict.
  assert.deepEqual(levelConflicts([{ ...base, calc: "net-calming-below", name: "Floor", value: 6950 }, { ...base, where: "Week", set: "week", calc: "net-calming-below", name: "Floor", value: 6900 }]), []);
  assert.deepEqual(levelConflicts([{ ...base, calc: "band-exhaust", name: "EXHAUST band 1", set: "expiryMap", value: 1 }, { ...base, calc: "band-exhaust", name: "EXHAUST band 2", set: "expiryMap", value: 2 }]), [], "a number after a shared name is not a second name");
  assert.equal(levelConflicts([base, { ...base, where: "Models", value: null }]).length, 1, "shown on one tab and missing on another is a disagreement");
});

test("sample edition, one instant: every tab that reads the nearest-expiry map shows the book's number under the book's name", () => {
  const i = sample();
  const b = composeLevelBook(i);
  const lm = i.map.landmarks;
  const s = (where: string, calc: LevelCalcId, value: number | null, set: LevelSetId = "session", name = levelCalcName(calc)): ShownLevel => ({ where, symbol: "$SPX", set, calc, name, value });
  const shown: ShownLevel[] = [
    ...bookShown(b),
    // Signals, Today card: /api/odte/map landmarks (TodayCard.tsx: above, flip, below, pin).
    s("Signals Today", "net-calming-above", lm.wallAbove), s("Signals Today", "net-zero", lm.flip), s("Signals Today", "net-calming-below", lm.magnetBelow), s("Signals Today", "pin-near-price", lm.pin),
    // Models, daily S&P 500 view: sharedLevels("$SPX", "today") (server/models.ts).
    s("Models Today view", "net-calming-above", i.session.data!.ceiling), s("Models Today view", "net-zero", i.session.data!.turningPoint), s("Models Today view", "net-calming-below", i.session.data!.floor),
    // Models, weekly view: sharedLevels("$SPX", "week").
    s("Models Week view", "net-calming-above", i.week.data!.ceiling, "week"), s("Models Week view", "net-calming-below", i.week.data!.floor, "week"),
    // Workspace, level bands and Heatseeker's header: /api/heatseeker.
    s("Heatseeker header", "map-calming-above", i.heat.data!.totals!.callWall, "expiryMap"), s("Heatseeker header", "map-swing-below", i.heat.data!.totals!.putWall, "expiryMap"),
    s("Workspace level bands", "band-pin", 6972.3, "expiryMap"),
    // Workspace, the 0DTE plan board: its rungs are the book's own names and numbers.
    ...[...planBoard(b).above, ...planBoard(b).below].flatMap((r) => r.levels.map((l) => ({ where: "0DTE plan board", symbol: "$SPX", set: l.set, calc: b.sets.find((x) => x.set === l.set)!.levels.find((x) => x.name === l.name)!.calc, name: l.name, value: r.value }))),
  ];
  assert.deepEqual(levelConflicts(shown), []);
  // The reported pair as it was before phase 2, one calculation under two names: the check still catches it.
  const magnet = [...shown, s("Signals Into the close", "pin-near-price", lm.pin, "session", "Pin level"), s("Models opening re-read", "pin-near-price", lm.pin, "session", "Pin level")];
  assert.deepEqual(levelConflicts(magnet), [`one calculation (pin-near-price) is called "Close magnet" on the level book and "Pin level" on Signals Into the close`, `one calculation (pin-near-price) is called "Close magnet" on the level book and "Pin level" on Models opening re-read`]);
  // The short form ("Magnet", where space is tight) is the same name; the same word on any other level is a fault.
  assert.deepEqual([levelCalcShort("pin-near-price"), levelCalcShort("net-zero")], ["Magnet", "Turning point"]);
  assert.deepEqual(levelConflicts([...shown, s("Signals Into the close", "pin-near-price", lm.pin, "session", "Magnet")]), []);
  assert.equal(levelConflicts([...shown, s("Signals Into the close", "pin-near-price", 6940, "session", "Magnet")]).length, 1, "and its number is held to the full name's");
  assert.equal(levelConflicts([...shown, s("a card", "stacked-readings", 6940, "month45", "Magnet")]).length, 1);
  // It cannot be taken for the PIN band: neither name holds the other's word, and each definition says it is not the other.
  for (const n of [levelCalcName("pin-near-price"), levelCalcShort("pin-near-price")]) assert.doesNotMatch(n, /\bpin\b/i);
  assert.match(defineLevel(levelCalcName("pin-near-price"))!.not, /It is not the PIN band on Heatseeker/);
  assert.match(defineLevel(levelCalcName("band-pin"))!.not, /It is not the close magnet, which is one strike/);
  assert.match(levelOtherName(levelCalcName("pin-near-price"))!.value, /^pin \(/, "the trade's word is on the tap");
  // A tab that held its own number would fail here.
  assert.equal(levelConflicts([...shown, s("a tab with its own count", "net-calming-above", 7050)]).length, 1);
});

test("every place a tab shows a level takes its name from the one table and its set from the one chip; no exceptions", () => {
  assert.ok(LEVEL_FACES.length >= 100, `${LEVEL_FACES.length} rows`);
  assert.doesNotMatch(read("shared/levelFaces.ts"), /status: "open"|open: \{ why/, "there is no list of open rows");
  const sets = new Map<string, Set<LevelSetId>>();
  for (const f of LEVEL_FACES) {
    const at = `${f.tab} · ${f.card} · ${f.calc}`;
    assert.ok(read(f.file).includes(f.marker), `${at}: ${f.file} no longer contains ${JSON.stringify(f.marker)}`);
    if (f.chip) {
      const src = read(f.chip.file), id = /^[`i] ?/.test(f.chip.testId) && !/^[a-z-]+$/.test(f.chip.testId) ? `testId={${f.chip.testId}}` : `testId="${f.chip.testId}"`;
      // The near-price list is the one caller that keeps the chip's default id.
      assert.ok(f.chip.testId === "level-set-chip" ? /<LevelSetChip /.test(src) : src.includes(id), `${at}: no chip ${id} in ${f.chip.file}`);
    } else assert.ok(f.noChip && f.noChip.length > 20, `${at}: a place with no chip says why`);
    if (f.from) { const src = read(f.chip!.file); assert.ok((src.includes('"SPY"') || src.includes("from={g.from ?? null}")) && /<LevelSetChip [^>]*?\bfrom=/.test(src), `${at}: the chip says whose options`); }
    sets.set(`${f.tab} · ${f.card}`, (sets.get(`${f.tab} · ${f.card}`) ?? new Set()).add(f.set));
  }
  // One set per card row: a card with two sets has two rows, and two chips.
  for (const [k, v] of sets) assert.equal(v.size, 1, k);
  for (const t of ["Signals", "Models", "Chart", "Heatseeker", "Trade Desk", "Workspace", "Regime", "Edge Lab", "Outlook", "Alerts"]) assert.ok(LEVEL_FACES.some((f) => f.tab === t), t);
});

// ── The strict gate: no file writes a level's name out itself ────────────────────────────────────────────────────

const walk = (d: string): string[] => readdirSync(new URL(`../../${d}`, import.meta.url), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : /\.tsx?$/.test(e.name) ? [`${d}/${e.name}`] : []));
const count = (xs: string[]) => { const c: Record<string, number> = {}; for (const x of xs) c[x] = (c[x] ?? 0) + 1; return c; };
/** Lower-case words that are also keys in the code ("ceiling" as a kind): not a printed name by themselves. */
const KEY_WORD = /^(?:ceiling|floor|pin|flip|wall|magnet|turning point|hvl)$/;

// What may stay written out, each with the reason and the exact count. A new one anywhere fails, and so does an entry
// that is no longer needed. This is not a list of open renames: none of these prints a level's name on a card.
const WRITTEN: Record<string, { why: string; names: Record<string, number> }> = {
  "client/src/components/FlowAlertsPanel.tsx": { why: "The name of a kind of flow alert (a large open position at one strike), not of a level on a map.", names: { "WALL": 8 } },
  "client/src/components/ModelsPanel.tsx": { why: "What modelled hedging does in a cell of the matrix (pin the price), beside FADE and CHASE; not a level.", names: { "PIN": 1 } },
  "client/src/components/TradeDesk.tsx": { why: "One line that ties the brief's own trade words to the boxes above it; the brief's text is graded and copied as written.", names: { "call wall": 1, "put wall": 1, "zero gamma": 1, "gamma flip": 1, "HVL": 1 } },
  "client/src/components/edgelab/EdgeBriefing.tsx": { why: "A number the owner typed in himself, said as his (\"your pin level\").", names: { "your pin level": 1 } },
  "client/src/pages/method.tsx": { why: "A sentence on the Method page that lists what the Signals card reads.", names: { "the ceiling": 1 } },
  "client/src/workspace/Workspace.tsx": { why: "The button that pins a panel to a ticker.", names: { "Pin": 1 } },
  "shared/chartBannerWords.ts": { why: "The turning point cut to fit the old chart engine's 9.5 px line tag; the banner above it prints the whole name.", names: { "TURNING PT": 1 } },
  "shared/flowAlerts.ts": { why: "Kinds of flow alert, as stored.", names: { "MAGNET": 1, "WALL": 2 } },
  "shared/gamePlan.ts": { why: "A key (where the hold line sits); the tile prints the plan's own level name in its place.", names: { "below floor": 5, "above ceiling": 3 } },
  "shared/horizonBoard.ts": { why: "Keys (where the hold line sits, a block of the picture); the faces print the plan's own level names.", names: { "below floor": 4, "above ceiling": 1, "walls": 1 } },
  "shared/levelConfluence.ts": { why: "The option map's stored labels, turned into the table's names by plainLevelName before they are drawn.", names: { "gamma flip": 1 } },
  "shared/levelGlossary.ts": { why: "Earlier labels and stored names that still open the right definition, and the words inside a definition.", names: { "call wall": 1, "put wall": 1, "The turning point": 1, "CEILING ABOVE": 1, "FLOOR BELOW": 1, "MAGNET": 1, "CLOSE MAGNET": 1, "PIN LEVEL": 1, "TURNING POINT (NO TIME-DECAY FLIP FOUND)": 1 } },
  "shared/levelSheet.ts": { why: "A stored map label read as a key, and one sentence.", names: { "gamma flip": 1 } },
  "shared/odteLevelCheck.ts": { why: "The four levels the second calculation checks, as keys and in its sentence.", names: { "The ceiling": 1 } },
  "shared/odteMap.ts": { why: "The option map's stored label, turned into the table's name by plainLevelName before it is drawn.", names: { "gamma flip": 1 } },
  "shared/odteSettle.ts": { why: "Part of a stored sentence of the settled-map record.", names: { "the pin": 1 } },
  "shared/openingReadRules.ts": { why: "The start of the rule's sentence.", names: { "The ceiling": 1 } },
  "shared/outlook.ts": { why: "The stored label the weekly level record is keyed on; plainLevelName turns it into the table's name wherever it is drawn.", names: { "max pain": 1 } },
  "shared/outlookWindowRecord.ts": { why: "The stored label again, read as a key.", names: { "max pain": 1 } },
  "shared/planParser.ts": { why: "What an outside plan calls its own levels, as the owner pastes it.", names: { "call wall": 1, "max pain": 1 } },
  "shared/setupDetect.ts": { why: "The detector's side counts in its stored reasons (\"no call wall in the structure read\"), and a ceiling on volatility.", names: { "call wall": 2, "put wall": 2, "ceiling (news-priced tape)": 1 } },
  "shared/shareChart.ts": { why: "The volatility flip cut short for a pill it does not fit whole.", names: { "vol flip": 1 } },
  "shared/tickerHeatmap.ts": { why: "The turning point cut short for a phone's narrow column; the tap opens the whole name.", names: { "turn pt": 1 } },
  "shared/weekBoard.ts": { why: "A key: a block of the share picture.", names: { "walls": 1 } },
  "server/deskBoard.ts": { why: "The option map's stored label.", names: { "gamma flip": 1 } },
  "server/discordBatcaveCard.ts": { why: "The model's level name in the Discord post, not a tab.", names: { "TOP LEVEL ABOVE": 1 } },
  "server/eodEnhancer.ts": { why: "The closing brief's own trade words: its text is stored, graded and copied as written.", names: { "Put Wall": 4, "Zero Gamma (flip)": 1, "HVL": 4, "Zero Gamma": 3, "Gamma Flip": 3, "Call Wall": 1 } },
  "server/models.ts": { why: "Stored label fields of the model's levels; no card prints them (the Models tab names a level by its kind, shared/modelLevelWords.ts).", names: { "CALL WALL": 2, "CEILING": 1, "PUT WALL": 2, "FLOOR": 1, "ZERO-Γ FLIP": 2, "FLIP": 1, "PIN": 1, "TOP LEVEL ABOVE": 1 } },
  "server/routes.ts": { why: "The closing brief's own trade words: its text is stored, graded and copied as written.", names: { "HVL": 16, "put wall": 6, "call wall": 6, "gamma flip": 2, "Call Wall": 2, "Put Wall": 2, "Zero Gamma": 2, "Gamma Flip": 2 } },
};
const KEYED: Record<string, Record<string, number>> = {
  "client/src/components/ChartLevelsCard.tsx": { "wall": 1, "magnet": 1 },
  "client/src/components/DefineLevel.tsx": { "ceiling": 2, "floor": 2 },
  "client/src/components/Heatseeker.tsx": { "pin": 6, "flip": 2, "turning point": 1 },
  "client/src/components/MLProjectionPanel.tsx": { "flip": 1 },
  "client/src/components/ModelsPanel.tsx": { "pin": 1, "turning point": 1, "ceiling": 3, "floor": 2 },
  "client/src/components/OdteMapCard.tsx": { "turning point": 1 },
  "client/src/components/ScoreboardCard.tsx": { "floor": 1 },
  "client/src/components/ThermalHeatmap.tsx": { "flip": 1 },
  "client/src/components/ThermalSurface3D.tsx": { "flip": 2 },
  "client/src/components/TickerOutlookCard.tsx": { "magnet": 3 },
  "client/src/components/TodayCard.tsx": { "ceiling": 6, "turning point": 7, "floor": 4, "flip": 2 },
  "client/src/components/TradeDesk.tsx": { "hvl": 7 },
  "client/src/components/edgelab/GammaCurvePanel.tsx": { "magnet": 1 },
  "client/src/components/heatseeker/heatData.tsx": { "pin": 3, "flip": 1 },
  "client/src/components/models/PivotProjection.tsx": { "magnet": 7 },
  "client/src/lib/surfaceDraw.ts": { "flip": 1 },
  "shared/alphaMarket.ts": { "flip": 1, "pin": 1 },
  "shared/cryptoSteps.ts": { "floor": 1 },
  "shared/gamePlan.ts": { "turning point": 5, "ceiling": 3, "floor": 3 },
  "shared/horizonBoard.ts": { "ceiling": 3, "floor": 3 },
  "shared/levelActionRules.ts": { "floor": 15, "ceiling": 6, "turning point": 2 },
  "shared/levelAlertWords.ts": { "ceiling": 2, "floor": 2, "magnet": 2 },
  "shared/levelBoard.ts": { "ceiling": 1, "floor": 1, "turning point": 1 },
  "shared/levelBook.ts": { "pin": 1, "flip": 1 },
  "shared/levelConfluence.ts": { "pin": 2, "flip": 1 },
  "shared/levelDerivation.ts": { "ceiling": 1, "floor": 1 },
  "shared/levelGlossary.ts": { "ceiling": 2, "floor": 2 },
  "shared/levelSheet.ts": { "ceiling": 2, "floor": 2, "pin": 3 },
  "shared/modelLevelWords.ts": { "ceiling": 3, "floor": 3, "turning point": 1 },
  "shared/modelsRecord.ts": { "ceiling": 1, "floor": 1 },
  "shared/morningSheet.ts": { "ceiling": 5, "floor": 5, "turning point": 1 },
  "shared/odteLevelCheck.ts": { "pin": 2, "floor": 3, "turning point": 1, "ceiling": 1 },
  "shared/odteMap.ts": { "pin": 2, "flip": 1 },
  "shared/odteSettle.ts": { "pin": 1, "flip": 1 },
  "shared/openingRead.ts": { "ceiling": 9, "floor": 10, "turning point": 5 },
  "shared/openingReadRules.ts": { "floor": 1 },
  "shared/optionLevelRecord.ts": { "ceiling": 2, "floor": 2 },
  "shared/outlook.ts": { "pin": 2, "flip": 2 },
  "shared/outlookFace.ts": { "floor": 2, "turning point": 1, "ceiling": 1 },
  "shared/playbookReach.ts": { "wall": 1 },
  "shared/protocols.ts": { "wall": 1, "pin": 1, "flip": 1 },
  "shared/signalHeadline.ts": { "ceiling": 5, "turning point": 4, "floor": 5 },
  "shared/snipr.ts": { "ceiling": 6, "turning point": 4, "floor": 3, "pin": 2 },
  "shared/weekBoard.ts": { "ceiling": 5, "floor": 5 },
  "shared/workspacePanels.ts": { "ceiling": 1, "floor": 1, "pin": 1 },
  "server/convexityFit.ts": { "wall": 1 },
  "server/deskBoard.ts": { "pin": 2, "flip": 1 },
  "server/discord.ts": { "wall": 1 },
  "server/edgeBriefText.ts": { "pin": 1 },
  "server/edgeLabBrief.ts": { "wall": 2 },
  "server/gamePlan.ts": { "turning point": 1 },
  "server/gammaCurve.ts": { "magnet": 2 },
  "server/heatseeker.ts": { "pin": 3, "flip": 3 },
  "server/heatseekerLevels.ts": { "pin": 3 },
  "server/intoCloseRecord.ts": { "pin": 1 },
  "server/levelActions.ts": { "turning point": 1 },
  "server/levelAlertLoop.ts": { "ceiling": 1, "floor": 1, "magnet": 1 },
  "server/levelAlertSample.ts": { "ceiling": 2, "magnet": 1 },
  "server/mlAccuracy.ts": { "pin": 5 },
  "server/mmMatrix.ts": { "pin": 8 },
  "server/mmPredictions.ts": { "pin": 5 },
  "server/modelsRecord.ts": { "ceiling": 2, "floor": 2 },
  "server/odteAlertEngine.ts": { "ceiling": 4, "floor": 4 },
  "server/odteProjection.ts": { "pin": 2 },
  "server/openingReadStore.ts": { "floor": 1, "turning point": 1, "magnet": 1 },
  "server/pivotProjection.ts": { "magnet": 5 },
  "server/routes.ts": { "hvl": 1 },
  "server/sharedLevels.ts": { "ceiling": 3, "floor": 3, "turning point": 3 },
  "server/sizingMath.ts": { "ceiling": 1 },
  "server/tradeEnvironment.ts": { "wall": 1 },
};
const RETIRED_KEPT: Record<string, { why: string; n: number }> = {
  "client/src/components/ChartLevelsCard.tsx": { why: "The confluence rule in words: \"a level the map named (pin, wall, magnet, pocket, flip)\".", n: 1 },
  "client/src/components/EdgeInfo.tsx": { why: "\"Magnet strength\", the name of a score of the strike ranking, not of a level.", n: 1 },
  "client/src/components/FlowAlertsPanel.tsx": { why: "\"Strike magnet\", a kind of flow alert.", n: 1 },
  "client/src/components/OdteMapCard.tsx": { why: "The option map's stored label, read as a key.", n: 1 },
  "client/src/components/TradeDesk.tsx": { why: "The line that ties the brief's own trade words to the boxes.", n: 4 },
  "client/src/components/edgelab/EdgeBriefing.tsx": { why: "A number the owner typed in himself, said as his (\"your pin level\").", n: 1 },
  "shared/flowAlerts.ts": { why: "A kind of flow alert, as stored.", n: 1 },
  "shared/gamePlanFixture.ts": { why: "An outside plan as the owner would paste it, for the tests and the sample.", n: 1 },
  "shared/levelConfluence.ts": { why: "The option map's stored labels.", n: 2 },
  "shared/levelGlossary.ts": { why: "Earlier names that still open the right definition.", n: 6 },
  "shared/levelSheet.ts": { why: "The option map's stored labels, read as keys.", n: 2 },
  "shared/liveVerify.ts": { why: "The option map's stored label in a self-check.", n: 1 },
  "shared/odteMap.ts": { why: "The option map's stored labels: records and tests are keyed on them.", n: 4 },
  "shared/odteSettle.ts": { why: "The option map's stored label in the settled-map record.", n: 1 },
  "shared/planParser.ts": { why: "An outside plan's own words for its own levels.", n: 1 },
  "shared/setupDetect.ts": { why: "The detector's stored reasons about SPY's side counts.", n: 4 },
  "shared/setupRules.ts": { why: "A sentence of the setup rules about how large a strike has to be.", n: 1 },
  "server/dailyPlaybook.ts": { why: "A field of the reply (\"magnets\"), not printed.", n: 1 },
  "server/deskBoard.ts": { why: "The option map's stored labels, read as keys.", n: 2 },
  "server/discordBatcaveCard.ts": { why: "The Discord post, not a tab: its wording is not part of this change.", n: 7 },
  "server/discordScheduler.ts": { why: "A line of the server's log.", n: 1 },
  "server/eodEnhancer.ts": { why: "The closing brief's own trade words: its text is stored, graded and copied as written.", n: 6 },
  "server/intoCloseRecord.ts": { why: "A comment inside the database table's text.", n: 1 },
  "server/levelPlaybook.ts": { why: "The Discord post's lines, not a tab.", n: 2 },
  "server/masterAlpha.ts": { why: "The instruction to the language model, not printed.", n: 1 },
  "server/masterAlphaFit.ts": { why: "A stand-in sentence of the stored model row.", n: 1 },
  "server/models.ts": { why: "Stored label fields of the model's levels; no card prints them.", n: 7 },
  "server/odteProjection.ts": { why: "What a strike does in the projection's notes (\"magnet into the close\"), beside its own name.", n: 2 },
  "server/openingReadStore.ts": { why: "A comment inside the database table's text.", n: 1 },
  "server/protocolReplay.ts": { why: "The option map's stored label, named in a note on what a replay leaves out.", n: 1 },
  "server/routes.ts": { why: "The closing brief's own trade words and the stored keys around it.", n: 28 },
  "server/sources.ts": { why: "The error when a chain cannot be priced, not a level.", n: 1 },
  "server/targetDerivation.ts": { why: "A note on what a backtest's stand-ins are.", n: 1 },
};

test("strict: a level name written outside the one table fails, on the client, in the shared words and on the server", () => {
  const names: Record<string, Record<string, number>> = {}, keyed: Record<string, Record<string, number>> = {}, retired: Record<string, number> = {}, held: string[] = [], seenHeld = new Set<string>();
  for (const f of [...walk("client/src"), ...walk("shared"), ...walk("server")]) {
    if (f === "shared/levelPlainName.ts" || f === "shared/levelFaces.ts") continue;
    const src = read(f), found = writtenLevelNames(src).map((x) => x.text);
    const w = found.filter((x) => !KEY_WORD.test(x)), k = found.filter((x) => KEY_WORD.test(x));
    if (w.length) names[f] = count(w);
    if (k.length) keyed[f] = count(k);
    // Any label or sentence that holds "ceiling", "floor", "wall", "MOPEX", "pin" or "max pain", whatever stands beside it.
    const h = heldWords(src);
    if (h.length) {
      const was = HELD[f], now = [h.length, createHash("sha1").update([...h].sort().join("\n")).digest("hex").slice(0, 8)] as const;
      if (!was || was[1] !== now[0] || (was[2] !== undefined && was[2] !== now[1])) held.push(`${f}: ${was ? `listed as ${was[1]}${was[2] ? `, "${was[2]}"` : ""}` : "not listed"}, now ${now[0]}, "${now[1]}": ${h.map((x) => JSON.stringify(x.slice(0, 90))).join(" | ")}`);
      seenHeld.add(f);
    }
    // Inside a sentence too, on the server as well: a retired name, or a side count's name typed out instead of taken from the table.
    const r = retiredPhrases(src).length; if (r) retired[f] = r;
  }
  if (process.env.PRINT_LEVEL_NAMES) console.log(`@@${JSON.stringify({ names, keyed, retired })}@@`);
  const rule = "take the name from shared/levelPlainName.ts (levelCalcName, levelCalcWord, levelCalcTag)";
  assert.deepEqual(names, Object.fromEntries(Object.entries(WRITTEN).map(([f, x]) => [f, x.names])), `a level name is written out: ${rule}`);
  assert.deepEqual(keyed, KEYED, `a new "ceiling", "floor", "pin", "wall", "magnet" or "turning point" string: if it is printed, ${rule}; if it is a key, count it here`);
  assert.deepEqual(retired, Object.fromEntries(Object.entries(RETIRED_KEPT).map(([f, x]) => [f, x.n])), "a level is named by hand inside a sentence: take the name from the table");
  assert.deepEqual(held, [], `a "ceiling", "floor", "wall", "MOPEX", "pin" or "max pain" text is new or changed: if it names a level, ${rule}; if it is right, list it in tests/quant/level-words-held.ts`);
  assert.deepEqual(Object.keys(HELD).filter((f) => !seenHeld.has(f)), [], "a listed file holds none of the words any more");
  for (const x of [...Object.values(WRITTEN), ...Object.values(RETIRED_KEPT)]) assert.ok(x.why.length > 20);
});

test("the strict gate catches a new name in every shape it can be written in", () => {
  const hit = (src: string) => writtenLevelNames(src).map((x) => x.text);
  assert.deepEqual(hit(`<Stat label="put wall" value={x} />`), ["put wall"]);
  assert.deepEqual(hit("add(p, `Ceiling ${p.toFixed(0)}`)"), ["Ceiling"]);
  assert.deepEqual(hit("const t = `45-day floor ${v}`;"), ["45-day floor"]);
  assert.deepEqual(hit("<text>CEILING {fmt(p)}</text>"), ["CEILING"]);
  assert.deepEqual(hit("<span className=\"x\">Zero Gamma</span>"), ["Zero Gamma"]);
  assert.deepEqual(hit("const r = `ceiling ${a} · put wall ${b}, max pain ${c}`;"), ["ceiling", "put wall", "max pain"]);
  assert.deepEqual(hit("{ name: \"Heaviest call strike\" }"), ["Heaviest call strike"]);
  assert.deepEqual(hit("// the \"put wall\" in a comment\nconst a = Math.floor(x); type K = \"callWall\" | \"max-pain\";"), []);
  assert.deepEqual(hit("import x from \"./floorPivots\"; const u = \"https://a.b/c\"; const re = /\"put wall\"/;"), []);
  // The review's misses (#391): a name with a word beside it, a sentence, and a lower-case name on the server.
  for (const src of ["const l = { name: \"ceiling\" };", "<Stat label=\"Ceiling price\" />", "<b>Next floor</b>", "{ label: \"Gamma wall\" }", "<span className=\"x\">Upper wall</span>", "<FieldRow label=\"MOPEX\">", "const t = `The ceiling is ${p}`;", "<Stat label=\"Pin price\" />", "<b>Max pain now</b>", "const t = `The pin is ${p}`;", "<p>Ceiling: the strike (at or above; six shown) with the most. Floor: the most negative.</p>"]) assert.equal(heldWords(src).length, 1, src);
  assert.deepEqual(heldWords("const n = Math.floor(x); type K = { callWall: number; floor: number | null }; // the floor\nif (a.floor > b) {}"), []);
  assert.equal(retiredPhrases("const s = \"Drifting toward the 45-day ceiling today\";").length, 1);
  assert.equal(retiredPhrases("<p>the magnet is near</p>").length, 1);
  assert.equal(retiredPhrases("const magnetBelow = m.magnetBelow; const k = \"magnet-row\";").length, 0);
});

test("the open owner decisions are one switch each, and the shipped choices are the stated defaults", () => {
  assert.deepEqual(LEVEL_NAME_CHOICES, { sideCounts: "wall", pin: "magnet", bands: "short" });
  assert.equal(LEVEL_NAME_DEFAULT, "plain");
  const src = read("shared/levelPlainName.ts");
  // Each option of a switch names its level in one place, and no option calls a side count a floor or a ceiling.
  for (const [k, words] of [["sideCounts", ["Call wall", "Heaviest call strike", "Put wall", "Heaviest put strike"]], ["pin", ["Pin level", "Close magnet"]], ["bands", ["PIN band", "Pin band"]]] as const) {
    assert.match(src, new RegExp(`pick\\(LEVEL_NAME_CHOICES\\.${k}, `));
    for (const w of words) assert.ok(src.split("\n").filter((l) => /pick\(/.test(l) && l.includes(`"${w}"`)).length === 1, `${w} once in the table`);
  }
  assert.deepEqual([levelCalcName("band-pin"), levelCalcName("band-exhaust"), levelCalcName("band-accel"), levelCalcName("band-flip")], ["PIN band", "EXHAUST band", "ACCEL band", "FLIP band"]);
  // Plain name on the face, the trade's words on the tap, for every name the desk draws from an option chain.
  for (const calc of ["net-calming-above", "net-calming-below", "net-zero", "pin-near-price", "call-side-above", "put-side-below", "map-calming-above", "map-swing-below"] as const) {
    assert.ok(levelOtherName(levelCalcName(calc))?.value, calc);
    assert.ok(defineLevel(levelCalcName(calc)), `${calc}: a tap opens its definition`);
  }
});

test("the set chip is on the face of each tab's level group, from the one component", () => {
  const chip = read("client/src/components/levels/LevelSetChip.tsx");
  assert.match(chip, /levelSetChip\(set, at, state, from\)/);
  assert.match(chip, /data-level-set=\{set\}/);
  assert.match(read("client/src/components/TodayCard.tsx"), /<LevelSetChip set="session" takenAtMs=\{m\.chainAsOfMs \?\? null\} replyAtMs=\{Date\.parse\(m\.asOf\) \|\| null\}/);
  // The Today card's face is held to 60 words and already shows the read's age: the set's name alone, the time on the tap.
  assert.match(read("client/src/components/TodayCard.tsx"), /expiry=\{m\.expiry\} nameOnly testId="today-set-chip"/);
  assert.match(chip, /nameOnly \? `\$\{from \? `\$\{from\} ` : ""\}\$\{levelSetLabel\(set\)\}` : text/);
  assert.match(chip, /data-taken-at=\{text\}/);
  for (const w of Object.values(LEVEL_SETS)) assert.ok(wordCount(w.label) <= 3, w.label);
  assert.equal(levelSetChip("month45", T, "ok", "SPY"), "SPY 45-day set · 9:35 AM ET, Dec 21, 2026");
  assert.match(levelSetSheet("month45", T, "ok", null, null, "SPY").counts, /read from SPY options\. A level with the same name under another set counts other expiries/);
  assert.match(read("client/src/components/GammaContextBanner.tsx"), /<LevelSetChip set="month45" note=\{levels\.maxPainScope === "nearest" \? EXPIRY_PAIN_NOTE : null\} takenAtMs=\{asOfToMs\(asOf\)\}/);
  assert.match(read("client/src/components/Heatseeker.tsx"), /<LevelSetChip set="expiryMap" takenAtMs=\{takenAtMs\} state=\{state\} expiry=\{expiry\}/);
  assert.match(read("client/src/components/levels/LevelsNearPrice.tsx"), /<LevelSetChip set=\{s\.set\} takenAtMs=\{s\.takenAtMs\} state=\{s\.state\}/);
  // One component: no file writes a set's label itself.
  const labels = new RegExp(Object.values(LEVEL_SETS).map((w) => w.label.replace(/[-']/g, "\\$&")).join("|"));
  for (const f of walk("client/src")) if (f !== "client/src/components/levels/LevelSetChip.tsx") for (const l of splitCode(read(f)).literals) assert.doesNotMatch(l, labels, `${f} takes the set's words from the table`);
});

test("review of #391: the set and the time go with each level, on every card that reads a Models view", async () => {
  const at = { sharedAtMs: T, ownAtMs: T - 1_800_000 };
  // The Week view when the map names a floor alone: the call wall and the turning point are the model's own count.
  const src = { view: "week", shared: ["floor"], own: ["ceiling", "turning point"] };
  assert.deepEqual(modelSetGroups("weekly", ["callWall", "putWall", "zeroGamma"], src, at), [
    { set: "viewOwn", takenAtMs: at.ownAtMs, names: ["call wall", "turning point"] }, { set: "week", takenAtMs: at.sharedAtMs, names: ["floor"] }]);
  assert.deepEqual(modelSetGroups("weekly", ["callWall", "putWall", "zeroGamma"], { shared: ["ceiling", "floor", "turning point"], own: [] }, at, true).map((g) => [g.set, g.takenAtMs, g.names.length]), [["week", at.sharedAtMs, 3], ["viewOwn", at.ownAtMs, 0]], "every other level on the view is its own count");
  assert.deepEqual(modelSetGroups("monthly", ["callWall", "zeroGamma"], null, at).map((g) => [g.set, g.takenAtMs]), [["viewMonth", at.ownAtMs]]);
  // Trade Desk: a box the week view did not fill is SPY's 45-day read, and says so by itself.
  const d = deskBoxSets({ horizon: "weekly", levels: [{ kind: "putWall", price: 6900 }, { kind: "dominantMag", price: 7000 }, { kind: "mopexMaxPain", price: 6950 }], levelSource: { ...src, readAtMs: T }, chainAsOfMs: at.ownAtMs }, { gammaAsOf: 5, gamma: { callWall: 700, putWall: 670, zeroGamma: 688 } });
  assert.deepEqual(d.positioning, [{ set: "month45", takenAtMs: 5, names: ["call wall", "turning point"], from: "SPY" }, { set: "week", takenAtMs: T, names: ["floor"] }, { set: "viewOwn", takenAtMs: at.ownAtMs, names: ["strongest pin"] }]);
  assert.deepEqual([d.up, d.down, d.weekly.map((g) => [g.set, g.names])], ["Call wall", "Floor", [["viewOwn", ["max pain"]]]]);
  // Edge Lab: with no playbook the turning point still says whose options it is and when they were read.
  assert.deepEqual(briefingSetGroups("SPX", { callWall: null, putWall: null, zeroGamma: 6913, readAtMs: null, zeroGammaFrom: { symbol: "SPX", readAtMs: T } }), [{ set: "month45", takenAtMs: T, names: ["turning point"], from: "SPX" }]);
  const lv = briefingLevels("SPX", null, null, { symbol: "SPX", zeroGamma: 6913, chainAsOfMs: T });
  assert.deepEqual([lv.zeroGamma, lv.zeroGammaFrom], [6913, { symbol: "SPX", readAtMs: T }]);
  // The game plan and the boards: two chips when the three come from two sets, still 40 words at most.
  for (const view of ["daily", "weekly"] as const) for (const state of GAME_PLAN_FIXTURE_STATES) for (const own of ["ceiling", "floor", "turning point", "ceiling and floor", "ceiling and turning point", "floor and turning point"]) {
    const p = { ...gamePlanFixture(view, state), levelsFrom: `the Signals map of ${view === "weekly" ? "this week's" : "today's"} expiry; ${own}: the model's own count` };
    const f = gamePlanFace(p);
    if (f.tiles.length && p.ceiling && p.floor && p.hold?.kind === "turning point") assert.deepEqual(f.sets!.map((g) => g.set).sort(), ["viewOwn", view === "weekly" ? "week" : "session"].sort(), `${view} ${state}`);
    assert.ok(wordCount(faceText(f)) <= CARD_WORD_BUDGET, `${view} ${state}: ${wordCount(faceText(f))} words: ${faceText(f)}`);
  }
  // The level board's plain sentence is made of stored map labels ("pin", "wall above"): it is drawn in the table's names.
  assert.match(read("client/src/components/DeskBoard.tsx"), /answer: plainLevelNameTight\(boardAnswer\(/);
  assert.equal(plainLevelNameTight("SPX 7,456 is at 7,460 (pin 7,460 + wall above 7,460)."), "SPX 7,456 is at 7,460 (magnet 7,460 + ceiling 7,460).");
  // A read with no time of its own says the time shown is the desk's reply.
  assert.match(levelSetSheet("days30", T, "ok", null, null, null, { replied: true }).when, /this is the desk's reply time\.$/);
  assert.match(levelSetSheet("month45", T, "ok", null, null, "SPY", { note: "One more." }).counts, / One more\.$/);
});

test("R-W13: the bands card says when the read was taken, how often bands are worked out, and what the PIN band is", () => {
  assert.match(BANDS_RECALC, /^The bands are not saved levels\. Worked out again each time the page reads it: every 5 seconds in the session, every 5 minutes when the market is closed\. The time on the chip is when the option data behind this read was produced\.$/);
  assert.match(BANDS_PIN_NOTE, /^No band is set as the pin and kept\. A band is called PIN only while the price is within 0\.05% of its centre; when the price moves off it, the same band is named EXHAUST again\. It is not the close magnet on the Signals card/);
  assert.match(read("server/heatseeker.ts"), /else if \(side === "at"\) role = "pin";\n\s+else if \(side === "above"\) role = "exhaust-high";/, "the same band is an exhaust band once the price is off its centre");
  assert.doesNotMatch(`${BANDS_RECALC} ${BANDS_PIN_NOTE}`, BANNED);
  const h = read("client/src/components/Heatseeker.tsx");
  assert.match(h, /`\$\{levelSetChip\("expiryMap", takenAtMs, takenAtMs != null \? "ok" : "not_read"\)\}\. \$\{BANDS_RECALC\}`,\n\s+bands\.some\(\(b\) => b\.role === "pin"\) && BANDS_PIN_NOTE,/);
  // The stated cadence is the page's own (heatseeker/heatData.tsx) and the band rule the server's (server/heatseeker.ts).
  assert.match(read("client/src/components/heatseeker/heatData.tsx"), /refetchInterval: polls \? livePoll\(5_000\) : false/);
  assert.match(read("server/heatseeker.ts"), /Math\.abs\(distPct\) < 0\.05 \? "at"/);
});

test("R-W15: the 0DTE plan board is one ladder from the book, each level under its own set, and its face keeps to the word budget", () => {
  const i = sample();
  const b = composeLevelBook(i), p = planBoard(b);
  // The index's board leaves out the 45-day set: that read is not built for the index, and "not read" would look like a fault.
  assert.deepEqual([p.lanes.map((x) => x.set), p.apart.map((x) => x.set)], [["session", "week", "expiryMap"], ["offExchange"]]);
  assert.doesNotMatch(planFaceText(b), /45-day/);
  assert.deepEqual([p.price, p.priceSet!.set], [6972, "session"]);
  const rungs = [...p.above, ...p.below];
  assert.deepEqual(rungs.map((r) => r.value), rungs.map((r) => r.value).sort((x, y) => y - x), "highest first");
  assert.ok(p.above.every((r) => r.value >= 6972) && p.below.every((r) => r.value < 6972));
  for (const r of rungs) for (const l of r.levels) assert.ok(b.sets.find((x) => x.set === l.set)!.levels.some((x) => x.value === r.value), `${l.name} ${r.value} is the book's own number`);
  assert.deepEqual(rungs.find((r) => r.value === 7000)!.levels.map((l) => `${l.set} ${l.name}`), ["session Ceiling", "session Close magnet", "expiryMap Calming above"], "one number, one rung, every name with its set");
  assert.ok(rungs.some((r) => r.value === 6999.6) && rungs.some((r) => r.value === 7000), "levels a fraction apart stay two rungs");
  // The face in every state: every set read, none read, and the mix; the rows are numbers and are not counted.
  const none: LevelBookInputs = { symbol: "$SPX", nowMs: T, session: { data: null, reason: "x" }, week: { data: null, reason: "x" }, chart: { data: null, reason: "x" }, heat: { data: null, reason: "x" }, offExchange: { data: null, reason: "x" }, vix: { data: null, reason: "x" } };
  const late = Date.UTC(2026, 8, 30, 16, 59, 0);
  const all: LevelBookInputs = { ...i, session: { data: { ...i.session.data!, readAtMs: late }, reason: null }, week: { data: { ...i.week.data!, readAtMs: late }, reason: null },
    chart: { data: { symbol: "$SPX", supported: true, spot: 6972, levels: { callWall: 7000, putWall: 6950, zeroGamma: 6960, maxPain: 6975 }, asOf: late }, reason: null },
    heat: { data: { ...i.heat.data!, chainAsOfMs: late }, reason: null },
    offExchange: { data: { state: "ok", reason: null, symbol: "SPY", levels: [{ price: 697.5 }], sample: { lastMs: late, offExchangePrints: 80 } }, reason: null } };
  for (const [label, inp] of [["sample", i], ["none read", none], ["all read", all]] as const) {
    const face = planFaceText(composeLevelBook(inp));
    assert.ok(wordCount(face) <= CARD_WORD_BUDGET, `${label}: ${wordCount(face)} words: ${face}`);
    assert.doesNotMatch(face, BANNED);
  }
  assert.equal(vixFace(composeLevelBook(none).vix), "VIX not read");
  // Its own registered Workspace panel, with a decided picture source, on the Confluence board.
  assert.match(read("client/src/workspace/registry.tsx"), /"levels-near-price": panel\(\(\) => import\("@\/components\/levels\/LevelsNearPrice"\)\),/);
  const panels = read("shared/workspacePanels.ts");
  assert.match(panels, /P\("levels-near-price", "0DTE plan board", "market", false, \[4, 7\], \[12, 13\], 13, 90, \[\], "Models",/);
  assert.match(panels, /key: "confluence"[\s\S]{0,1200}\{ key: "levels-near-price", desktop: \[0, 39, 12, 13\], tablet: \[0, 49, 6, 14\], phone: 6 \},/);
  assert.match(read("shared/cardImage.ts"), /"game-plan", "levels-near-price",/);
  assert.doesNotMatch(read("client/src/workspace/panels/GamePlanPanel.tsx"), /LevelsNearPrice/, "the plan panel is as it was");
  const list = read("client/src/components/levels/LevelsNearPrice.tsx");
  assert.match(list, /useLevelBook\(symbol\)/);
  assert.doesNotMatch(list, /useMutation|method: "POST"|apiRequest\("POST"/, "read-only");
});

test("the server's book: each set through the tab's own read, a failed read is 'not read' with the reason, never a throw", async () => {
  _clearLevelBook();
  const i = sample();
  const asked: string[] = [];
  const deps = {
    shared: async (view: "today" | "week") => { asked.push(`shared ${view}`); return view === "today" ? i.session.data : i.week.data; },
    chart: async (s: string) => { asked.push(`chart ${s}`); return i.chart; },
    heat: async (s: string) => { asked.push(`heat ${s}`); throw new Error("the chain read failed"); },
    offExchange: async (s: string) => { asked.push(`off ${s}`); return i.offExchange; },
    vix: async () => ({ data: { vix: 20.9, vvix: 101, stale: false, readAtMs: T }, reason: null }),
  };
  const b = await buildLevelBook("$spx", T, deps);
  assert.deepEqual(asked.sort(), ["heat $SPX", "off SPY", "shared today", "shared week"], "the 45-day read is not asked for the index");
  assert.deepEqual(bookSet(b, "session")!.levels.map((l) => l.name), ["Ceiling", "Turning point", "Close magnet", "Floor"].filter((n) => n !== "Turning point" || i.map.landmarks.flip != null));
  assert.deepEqual([bookSet(b, "expiryMap")!.state, bookSet(b, "expiryMap")!.reason], ["not_read", "the chain read failed"]);
  assert.equal(b.vix.state, "ok");
  // A ticker: the nearest-expiry map is not asked, and says why.
  asked.length = 0;
  const t = await buildLevelBook("NVDA", T, { ...deps, heat: async () => ({ data: null, reason: "no chain" }) });
  assert.ok(!asked.some((a) => a.startsWith("shared")));
  assert.equal(bookSet(t, "session")!.reason, "the nearest-expiry map is built for the S&P 500 index only");
  assert.deepEqual(asked.sort(), ["chart NVDA", "off NVDA"]);
  // The sources are the tabs' own: the shared map, the banner's handler, Heatseeker's handler, the off-exchange view.
  const src = read("server/levelBook.ts");
  assert.match(src, /sharedLevels\("\$SPX", view\)/);
  assert.match(src, /`\/api\/gamma-levels\?symbol=/);
  assert.match(src, /`\/api\/heatseeker\?symbol=/);
  assert.match(src, /getOffExchangeView\(symbol, 30\)/);
  const routes = read("server/routes.ts");
  assert.match(routes, /app\.get\("\/api\/gamma-levels", internalRoute\("\/api\/gamma-levels",/);
  assert.match(routes, /app\.get\("\/api\/level-book",[\s\S]{0,400}buildLevelBook\(symbol, Date\.now\(\), \{\s+vix: async/);
  assert.match(read("server/sharedLevels.ts"), /pin: lm\.pin \?\? null, spot: /);
});

test("the route is bounded for the public sample: a ticker is validated, the cache is capped, the route is rate-limited", async () => {
  assert.deepEqual(["$spx", "SPX", "^GSPC", " nvda ", "BRK.B", "BF-B"].map(levelBookSymbol), ["$SPX", "$SPX", "$SPX", "NVDA", "BRK.B", "BF-B"]);
  for (const bad of ["", "$", "A".repeat(11), "NVDA;DROP", "a b", "../etc", "%24SPX", "NVDA?x=1"]) assert.equal(levelBookSymbol(bad), null, JSON.stringify(bad));
  _clearLevelBook();
  const none = async () => ({ data: null, reason: "off" });
  let asked = 0;
  // Only the route's own shape (the VIX read alone) is cached; every other read is stubbed through the same door here.
  const vix = async () => { asked++; return { data: null, reason: "off" }; };
  const book = await buildLevelBook("not a ticker!", T, { vix });
  assert.deepEqual([book.symbol, asked, book.sets.every((s) => s.state === "not_read")], ["", 0, true], "an invalid ticker is asked for nothing and is not kept");
  assert.equal(_levelBookCacheSize(), 0);
  const src = read("server/levelBook.ts");
  assert.match(src, /while \(cache\.size >= LEVEL_BOOK_CACHE_MAX\) cache\.delete\(cache\.keys\(\)\.next\(\)\.value as string\);/);
  assert.match(src, /for \(const \[k, v\] of cache\) if \(nowMs - v\.at >= CACHE_MS\) cache\.delete\(k\);/);
  assert.equal(LEVEL_BOOK_CACHE_MAX, 32);
  void none;
  const routes = read("server/routes.ts");
  assert.match(routes, /const symbol = levelBookSymbol\(req\.query\.symbol \?\? "\$SPX"\);\n\s+if \(!symbol\) return res\.status\(400\)/);
  const { isUpstreamRoute } = await import("../../server/publicGuard");
  assert.equal(isUpstreamRoute("/api/level-book?symbol=NVDA"), true);
});

test("a tab's level against the book: one read and two numbers is a fault; two reads are named with both times", () => {
  const b = composeLevelBook(sample());
  const t = (value: number | null, takenAtMs: number | null, calc: LevelCalcId = "net-calming-above") => ({ where: "Models Today view", symbol: "$SPX", set: "session" as const, calc, name: levelCalcName(calc), value, takenAtMs });
  assert.deepEqual([compareToBook(b, t(7000, T)).verdict, compareToBook(b, t(7000, T)).fault], ["same", false]);
  const bad = compareToBook(b, t(6975, T));
  assert.deepEqual([bad.verdict, bad.fault], ["differs", true]);
  assert.equal(bad.line, "Models Today view: Ceiling (Session set, $SPX) is 6975 on the tab and 7000 in the book at one read time (9:35 AM ET, Dec 21, 2026)");
  // The 10:00 AM ET lock: the view's read is older than the map the book holds. Said, with both times; not a pass.
  const lock = compareToBook({ ...b, sets: b.sets.map((s) => (s.set === "session" ? { ...s, takenAtMs: Date.UTC(2026, 11, 21, 20, 10, 0) } : s)) }, t(6975, Date.UTC(2026, 11, 21, 15, 0, 0)));
  assert.deepEqual([lock.verdict, lock.fault], ["other_read", false]);
  assert.equal(lock.line, "Models Today view: Ceiling (Session set, $SPX) is 6975 on the tab and 7000 in the book: two reads (the tab read 10:00 AM ET, Dec 21, 2026, the book 3:10 PM ET, Dec 21, 2026)");
  // One side names a level and the other does not, at one read time.
  const b2 = { ...b, sets: b.sets.map((s) => (s.set === "session" ? { ...s, levels: s.levels.filter((l) => l.calc !== "net-calming-below") } : s)) };
  // What a stated allowance does, and that without one 0.011 is already a fault.
  assert.equal(compareToBook(b, t(7000.011, T), 0.05).fault, false);
  assert.equal(compareToBook(b, t(7000.06, T), 0.05).fault, true);
  assert.equal(compareToBook(b, t(7000.011, T)).fault, true);
  assert.deepEqual([compareToBook(b2, t(6950, T, "net-calming-below")).verdict, compareToBook(b2, t(6950, T, "net-calming-below")).fault], ["not_in_book", true]);
  assert.deepEqual([compareToBook(b, t(null, T)).verdict, compareToBook(b, t(null, T)).fault], ["not_on_tab", true]);
  assert.equal(compareToBook(b2, t(null, T, "net-calming-below")).verdict, "same");
  // A set the book did not read while the tab shows a number is a fault, whatever the times.
  const off = { ...b, sets: b.sets.map((s) => (s.set === "session" ? { ...s, state: "not_read" as const, takenAtMs: null, levels: [], reason: "the option map was not read" } : s)) };
  assert.deepEqual([compareToBook(off, t(7000, T)).verdict, compareToBook(off, t(7000, T)).fault], ["not_in_book", true]);
  // The sample-edition check reads the tabs' own replies, not only the book's sources.
  const script = read("tests/ux/level-agreement.mjs");
  for (const route of ["/api/models?symbol=%5EGSPC", "/api/models/opening-read", "/api/models/game-plan?view=daily", "/api/gamma-levels?symbol=SPY", "/api/odte/map?symbol=", "/api/heatseeker?symbol="]) assert.ok(script.includes(route), route);
  // No allowance on any number (the 0.05 on the 12-expiry turning point went when its map got the chain's own clock).
  assert.ok(script.includes("const r = compareToBook(t.bk, t);"));
  assert.match(script, /pricedApart\(\)/, "the 12-expiry map and the book are compared on one chain");
  assert.equal(script.match(/compareToBook\(/g)?.length, 1);
  assert.match(script, /What it cannot detect:/);
});

test("the Today card: the chip adds two words to the face in every state, and the card's own budgets are untouched", () => {
  // The Today card's face is assembled in the component from several reads, so its whole word count has no single
  // function to bound; the scan gates it on the page (60 words, 75 in a worst state). What this change adds is
  // bounded here: the set's name alone, in every state of the chip.
  for (const st of ["ok", "last_session", "stale", "not_read"] as LevelSetState[]) assert.equal(wordCount(LEVEL_SETS.session.label), 2, st);
  const card = read("client/src/components/TodayCard.tsx");
  assert.equal((card.match(/<LevelSetChip /g) ?? []).length, 1);
  assert.match(card, /nameOnly testId="today-set-chip"/);
  const scan = read("tests/ux/phone-layout-scan.mjs");
  assert.match(scan, /The Today card whole: at most 60 words, 75 in a worst state/, "the gate is main's");
});
