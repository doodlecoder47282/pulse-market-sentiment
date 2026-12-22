// The level book (owner review, December 20, 2026, R-X1): one level, one name, one number on every tab, or the basis
// named beside it. shared/levelPlainName.ts (the one naming table), shared/levelBook.ts (the book, the set chip, the
// agreement check), shared/levelFaces.ts (every place a tab shows a level), server/levelBook.ts (the one source).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LEVEL_CALCS, LEVEL_SETS, levelCalcName, type LevelCalcId, type LevelSetId } from "../../shared/levelPlainName";
import {
  bookSet, bookShown, compareToBook, composeLevelBook, levelConflicts, levelSetChip, levelSetChipTitle, levelSetSheet, levelsNearFaceText, levelsNearPrice, setStateAt, vixFace,
  BANDS_PIN_NOTE, BANDS_RECALC, NEAR_PRICE_PCT, type LevelBookInputs, type LevelSetState, type ShownLevel,
} from "../../shared/levelBook";
import { LEVEL_FACES } from "../../shared/levelFaces";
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
    assert.ok(w.name.length > 2 && w.basis.length > 10 && wordCount(w.basis) <= 16, `${calc}: a name and a basis in a few words`);
    assert.doesNotMatch(`${w.name} ${w.basis}`, BANNED, calc);
    if (/floor|ceiling/i.test(w.name)) assert.match(calc, /^net-calming-/, `${calc}: "${w.name}" is the calming kind only`);
  }
  assert.equal(levelCalcName("net-calming-above"), "Ceiling");
  assert.equal(levelCalcName("net-calming-below"), "Floor");
  assert.equal(levelCalcName("put-side-below"), "Heaviest put strike");
  assert.match(LEVEL_CALCS["map-swing-below"].basis, /the opposite of a floor/);
  // Plain words: no Greek and no trade shorthand in a name or a basis.
  for (const w of [...Object.values(LEVEL_CALCS).map((x) => `${x.name} ${x.basis}`), ...Object.values(LEVEL_SETS).map((x) => `${x.label} ${x.rule}`)]) assert.doesNotMatch(w, /gamma|GEX|\bOI\b|delta|vanna|charm|exposure/i, w);
  for (const [set, w] of Object.entries(LEVEL_SETS)) {
    assert.ok(w.label && w.rule && w.recalc, set);
    assert.doesNotMatch(`${w.label} ${w.rule} ${w.recalc}`, BANNED, set);
  }
  // No second table: the book and the faces take their names from the one table.
  assert.match(read("shared/levelBook.ts"), /import \{ LEVEL_CALCS, LEVEL_SETS, type LevelCalcId, type LevelSetId \} from "\.\/levelPlainName";/);
  assert.doesNotMatch(read("shared/levelBook.ts"), /name: "(Ceiling|Floor|Turning point|Pin level)"/);
  // One measure, one name: max pain pooled over 45 days (the Chart banner) is not one expiry's (Outlook, the Game plan).
  assert.notEqual(levelCalcName("max-pain"), levelCalcName("max-pain-expiry"));
  assert.match(LEVEL_CALCS["max-pain"].basis, /every expiry within 45 days, counted together/);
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
  assert.deepEqual(b.sets.map((s) => s.set), ["session", "week", "month45", "expiryMap", "offExchange"]);
  const s = bookSet(b, "session")!;
  assert.deepEqual(s.levels.map((l) => [l.name, l.value]), [["Ceiling", 7000], ["Turning point", i.map.landmarks.flip], ["Pin level", 7000], ["Floor", 6950]].filter((x) => x[1] != null));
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
  assert.deepEqual(bookSet(t, "month45")!.levels.map((l) => [l.name, l.value]), [["Heaviest call strike", 130], ["Turning point", 124], ["Max pain", 140], ["Heaviest put strike", 120]]);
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
  const base: ShownLevel = { where: "Signals", symbol: "$SPX", set: "session", calc: "pin-near-price", name: "Pin level", value: 7000 };
  assert.deepEqual(levelConflicts([base, { ...base, where: "Models" }]), []);
  // The owner's reported pair: the magnet 7,000 on Signals and 6,975 on Models.
  assert.deepEqual(levelConflicts([base, { ...base, where: "Models", value: 6975 }]), [`"Pin level" (Session set, $SPX) is 7000 on Signals and 6975 on Models`]);
  assert.deepEqual(levelConflicts([base, { ...base, where: "Into the close", name: "Magnet" }]), [`one calculation (pin-near-price) is called "Pin level" on Signals and "Magnet" on Into the close`]);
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
    // Workspace, Game plan 0DTE: the near-price list is the book.
    ...levelsNearPrice(b).flatMap((g) => g.rows.map((r) => ({ where: "Game plan 0DTE list", symbol: g.symbol, set: g.set, calc: b.sets.find((x) => x.set === g.set)!.levels.find((l) => l.name === r.name)!.calc, name: r.name, value: r.value }))),
  ];
  assert.deepEqual(levelConflicts(shown), []);
  // The reported pair, as it is on screen until the open rows are closed: one calculation under two names.
  const magnet = [...shown, s("Signals Into the close", "pin-near-price", lm.pin, "session", "Magnet"), s("Models opening re-read", "pin-near-price", lm.pin, "session", "Magnet")];
  assert.deepEqual(levelConflicts(magnet), [`one calculation (pin-near-price) is called "Pin level" on the level book and "Magnet" on Signals Into the close`, `one calculation (pin-near-price) is called "Pin level" on the level book and "Magnet" on Models opening re-read`]);
  // A tab that held its own number would fail here.
  assert.equal(levelConflicts([...shown, s("a tab with its own count", "net-calming-above", 7050)]).length, 1);
});

test("every place a tab shows a level: an agreeing row carries the table's name, an open row is still true and says how it closes", () => {
  const firstName = new Map<LevelCalcId, string>();
  for (const f of LEVEL_FACES) {
    assert.ok(read(f.file).includes(f.marker), `${f.tab} · ${f.card}: ${f.file} no longer contains ${JSON.stringify(f.marker)}; update shared/levelFaces.ts (an open row that was fixed moves to "agrees")`);
    if (f.status === "agrees") {
      assert.equal(f.shown.toLowerCase(), levelCalcName(f.calc).toLowerCase(), `${f.tab} · ${f.card}: "${f.shown}" is not the table's name for ${f.calc}`);
      assert.equal(f.open, undefined);
      const had = firstName.get(f.calc);
      if (had) assert.equal(had, f.shown.toLowerCase(), `${f.calc} under two names among the agreeing rows`);
      firstName.set(f.calc, f.shown.toLowerCase());
    } else {
      assert.notEqual(f.shown.toLowerCase(), levelCalcName(f.calc).toLowerCase(), `${f.tab} · ${f.card}: the name agrees now; mark the row "agrees"`);
      assert.ok(f.open && f.open.why.length > 20 && f.open.change.length > 20, `${f.tab} · ${f.card}: an open row says why and the exact change`);
    }
  }
  // The open rows are the list this change leaves, no more: a new one has to be argued for here.
  assert.deepEqual(LEVEL_FACES.filter((f) => f.status === "open").map((f) => `${f.tab} · ${f.card} · ${f.shown}`), [
    "Signals · Into the close · Magnet", "Models · Opening re-read · Magnet", "Models · View levels when the map names none · Ceiling · model's own count", "Models · Game plan · Put wall",
    "Models · Game plan tiles and ladder · Floor", "Models · Game plan expiry line · Max pain", "Models · Pivot projection · 45-day ceiling", "Outlook · Expiries · Max pain",
    "Trade Desk · Gamma fields · Put wall", "Heatseeker · Killbox · Call wall", "Chart · Pivot magnets, stacked tier · Magnet", "Alerts · Level alerts · Magnet", "Alerts · Level alerts · Put wall",
    "Workspace · 0DTE Greek map, saved levels · Pin",
    "Chart · Level banner · Ceiling", "Chart · Level banner · Floor", "Chart · Pivot magnets · 45-day floor", "Signals · Scan (look up a ticker) · Put wall",
    "Workspace · GEX heatmap · Floor", "Regime · Exposure map · Put wall", "Edge Lab · Key levels · Floor below",
  ]);
  // Among the agreeing rows no name sits on two calculations.
  const calcOf = new Map<string, LevelCalcId>();
  for (const f of LEVEL_FACES.filter((x) => x.status === "agrees")) { const had = calcOf.get(f.shown.toLowerCase()); if (had) assert.equal(had, f.calc, f.shown); calcOf.set(f.shown.toLowerCase(), f.calc); }
});

test("the set chip is on the face of each tab's level group, from the one component", () => {
  const chip = read("client/src/components/levels/LevelSetChip.tsx");
  assert.match(chip, /levelSetChip\(set, takenAtMs, state\)/);
  assert.match(chip, /data-level-set=\{set\}/);
  assert.match(read("client/src/components/TodayCard.tsx"), /<LevelSetChip set="session" takenAtMs=\{m\.chainAsOfMs \?\? \(Date\.parse\(m\.asOf\) \|\| null\)\}/);
  // The Today card's face is held to 60 words and already shows the read's age: the set's name alone, the time on the tap.
  assert.match(read("client/src/components/TodayCard.tsx"), /expiry=\{m\.expiry\} nameOnly testId="today-set-chip"/);
  assert.match(chip, /\{nameOnly \? levelSetLabel\(set\) : text\}/);
  assert.match(chip, /data-taken-at=\{text\}/);
  for (const w of Object.values(LEVEL_SETS)) assert.ok(wordCount(w.label) <= 3, w.label);
  assert.match(read("client/src/components/GammaContextBanner.tsx"), /<LevelSetChip set="month45" takenAtMs=\{asOfToMs\(asOf\)\}/);
  assert.match(read("client/src/components/Heatseeker.tsx"), /<LevelSetChip set="expiryMap" takenAtMs=\{takenAtMs\} state=\{state\} expiry=\{expiry\}/);
  assert.match(read("client/src/components/levels/LevelsNearPrice.tsx"), /<LevelSetChip set=\{g\.set\} takenAtMs=\{g\.takenAtMs\} state=\{g\.state\}/);
  // One component: no card writes a set label of its own.
  for (const f of ["client/src/components/TodayCard.tsx", "client/src/components/GammaContextBanner.tsx", "client/src/components/Heatseeker.tsx", "client/src/components/levels/LevelsNearPrice.tsx"]) {
    assert.doesNotMatch(read(f), /Session set|Week set|45-day set|One-expiry map ·|Off-exchange sample ·/, `${f} takes the set's words from the table`);
  }
});

test("R-W13: the bands card says when the read was taken, how often bands are worked out, and what the PIN band is", () => {
  assert.match(BANDS_RECALC, /^The bands are not saved levels\. Worked out again each time the page reads it: every 5 seconds in the session, every 5 minutes when the market is closed\. The time on the chip is when the option data behind this read was produced\.$/);
  assert.match(BANDS_PIN_NOTE, /^No band is set as the pin and kept\. A band is called PIN only while the price is within 0\.05% of its centre; when the price moves off it, the same band is named EXHAUST again\. It is not the pin level on the Signals card/);
  assert.match(read("server/heatseeker.ts"), /else if \(side === "at"\) role = "pin";\n\s+else if \(side === "above"\) role = "exhaust-high";/, "the same band is an exhaust band once the price is off its centre");
  assert.doesNotMatch(`${BANDS_RECALC} ${BANDS_PIN_NOTE}`, BANNED);
  const h = read("client/src/components/Heatseeker.tsx");
  assert.match(h, /`\$\{levelSetChip\("expiryMap", takenAtMs, takenAtMs != null \? "ok" : "not_read"\)\}\. \$\{BANDS_RECALC\}`,\n\s+bands\.some\(\(b\) => b\.role === "pin"\) && BANDS_PIN_NOTE,/);
  // The stated cadence is the page's own (heatseeker/heatData.tsx) and the band rule the server's (server/heatseeker.ts).
  assert.match(read("client/src/components/heatseeker/heatData.tsx"), /refetchInterval: polls \? livePoll\(5_000\) : false/);
  assert.match(read("server/heatseeker.ts"), /Math\.abs\(distPct\) < 0\.05 \? "at"/);
});

test("R-W15: the Game plan 0DTE list is read-only from the book, grouped by set, and its face keeps to the word budget", () => {
  const i = sample();
  const b = composeLevelBook(i);
  const g = levelsNearPrice(b);
  // The index's list leaves out the 45-day group: that read is not built for the index, and "not read" would look like a fault.
  assert.deepEqual(g.map((x) => x.set), ["session", "week", "expiryMap", "offExchange"]);
  assert.doesNotMatch(levelsNearFaceText(b), /45-day/);
  assert.deepEqual(g[0].rows.map((r) => [r.name, r.value]), [["Ceiling", 7000], ["Pin level", 7000], ["Turning point", i.map.landmarks.flip], ["Floor", 6950]].filter((x) => x[1] != null).sort((x: any, y: any) => y[1] - x[1]), "highest first");
  assert.equal(g[0].chip, "Session set · 9:35 AM ET, Dec 21, 2026");
  for (const grp of g) for (const r of grp.rows) assert.ok(r.awayPct == null || Math.abs(r.awayPct) <= NEAR_PRICE_PCT);
  assert.deepEqual([g[3].state, g[3].rows.length], ["not_read", 0]);
  // The face in every state: every set read, none read, and the mix; the rows are numbers and are not counted.
  const none: LevelBookInputs = { symbol: "$SPX", nowMs: T, session: { data: null, reason: "x" }, week: { data: null, reason: "x" }, chart: { data: null, reason: "x" }, heat: { data: null, reason: "x" }, offExchange: { data: null, reason: "x" }, vix: { data: null, reason: "x" } };
  const late = Date.UTC(2026, 8, 30, 16, 59, 0);
  const all: LevelBookInputs = { ...i, session: { data: { ...i.session.data!, readAtMs: late }, reason: null }, week: { data: { ...i.week.data!, readAtMs: late }, reason: null },
    chart: { data: { symbol: "$SPX", supported: true, spot: 6972, levels: { callWall: 7000, putWall: 6950, zeroGamma: 6960, maxPain: 6975 }, asOf: late }, reason: null },
    heat: { data: { ...i.heat.data!, chainAsOfMs: late }, reason: null },
    offExchange: { data: { state: "ok", reason: null, symbol: "SPY", levels: [{ price: 697.5 }], sample: { lastMs: late, offExchangePrints: 80 } }, reason: null } };
  for (const [label, inp] of [["sample", i], ["none read", none], ["all read", all]] as const) {
    const face = levelsNearFaceText(composeLevelBook(inp));
    assert.ok(wordCount(face) <= CARD_WORD_BUDGET, `${label}: ${wordCount(face)} words: ${face}`);
    assert.doesNotMatch(face, BANNED);
  }
  assert.equal(vixFace(composeLevelBook(none).vix), "VIX not read");
  // Its own registered Workspace panel, with a decided picture source, on the Confluence board.
  assert.match(read("client/src/workspace/registry.tsx"), /"levels-near-price": panel\(\(\) => import\("@\/components\/levels\/LevelsNearPrice"\)\),/);
  const panels = read("shared/workspacePanels.ts");
  assert.match(panels, /P\("levels-near-price", "All levels near price", "market", false, \[4, 7\], \[12, 9\], 13, 90, \[\], "Models",/);
  assert.match(panels, /key: "confluence"[\s\S]{0,1200}\{ key: "levels-near-price", desktop: \[0, 39, 12, 9\], tablet: \[0, 48, 6, 12\], phone: 6 \},/);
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
  assert.deepEqual(bookSet(b, "session")!.levels.map((l) => l.name), ["Ceiling", "Turning point", "Pin level", "Floor"].filter((n) => n !== "Turning point" || i.map.landmarks.flip != null));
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
  assert.deepEqual([compareToBook(b2, t(6950, T, "net-calming-below")).verdict, compareToBook(b2, t(6950, T, "net-calming-below")).fault], ["not_in_book", true]);
  assert.deepEqual([compareToBook(b, t(null, T)).verdict, compareToBook(b, t(null, T)).fault], ["not_on_tab", true]);
  assert.equal(compareToBook(b2, t(null, T, "net-calming-below")).verdict, "same");
  // A set the book did not read while the tab shows a number is a fault, whatever the times.
  const off = { ...b, sets: b.sets.map((s) => (s.set === "session" ? { ...s, state: "not_read" as const, takenAtMs: null, levels: [], reason: "the option map was not read" } : s)) };
  assert.deepEqual([compareToBook(off, t(7000, T)).verdict, compareToBook(off, t(7000, T)).fault], ["not_in_book", true]);
  // The sample-edition check reads the tabs' own replies, not only the book's sources.
  const script = read("tests/ux/level-agreement.mjs");
  for (const route of ["/api/models?symbol=%5EGSPC", "/api/models/opening-read", "/api/models/game-plan?view=daily", "/api/gamma-levels?symbol=SPY", "/api/odte/map?symbol=", "/api/heatseeker?symbol="]) assert.ok(script.includes(route), route);
  assert.match(script, /compareToBook\(t\.bk, t\)/);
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
