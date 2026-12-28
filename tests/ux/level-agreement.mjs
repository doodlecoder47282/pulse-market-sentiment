// One level, one name, one number (owner review, December 20, 2026, R-X1), checked on the running sample edition.
//
// Reads the level book (GET /api/level-book for the S&P 500 and for SPY) and the replies the tabs themselves draw from:
//   Signals        /api/odte/map (Today card) and /api/odte/map?expiry=week (this week's levels)
//   Models         /api/models (the daily and weekly S&P 500 views' ceiling, floor, turning point and where each came from)
//                  /api/models/opening-read (the opening re-read's levels, kept or as read now)
//                  /api/models/game-plan?view=daily (the plan's hold line, ceiling, floor, its expiry's walls)
//   Workspace      /api/heatseeker (the single-expiry map behind the level bands)
//   Chart          /api/gamma-levels?symbol=SPY (the level banner)
//   Every 12-expiry map (the GEX heatmap, the Chart gamma map, Regime)  /api/heatmap/thermal as those cards ask it
//   Edge Lab       /api/edgelab/briefing?symbol=SPY (the key levels)
// Each tab level is held to the book's level of the same set and calculation (shared/levelBook.ts compareToBook):
//   FAIL  one set, one read time, two numbers; or a name that is not the one table's. There is no list of open rows.
//   INFO  two reads of one calculation, each time named (the Models view's 10:00 AM ET lock is one).
// What it cannot detect: it reads the servers' replies, not the pixels, so a card that draws a number other than the
// one in its reply passes; the opening re-read is laid over the Models view in the browser, which is not run here;
// Trade Desk (which reads the Models week view or SPY's 45-day read), Killbox (the only card on the 30-day set) and the
// Greek map's saved levels are not compared here. tests/quant/level-table.test.ts lays every tab's levels side by side.
//
//   node --experimental-transform-types --no-warnings --import ./tests/quant/loader/register.mjs tests/ux/level-agreement.mjs http://127.0.0.1:5072
import { compareToBook, levelSetChip } from "../../shared/levelBook.ts";
import { planBoard, planFaceText } from "../../shared/planBoard.ts";
import { levelCalcName } from "../../shared/levelPlainName.ts";
import { modelLevelTag, modelWallCalc } from "../../shared/modelLevelWords.ts";
import { EXPIRY_NAMES, planWallNames, planLevelSource } from "../../shared/gamePlan.ts";
import { CHART_LEVEL_WORDS } from "../../shared/chartBannerWords.ts";
import { EXPOSURE_MAP_DTE, MAP_LEVEL_WORDS } from "../../shared/tickerHeatmap.ts";
import { wordCount, CARD_WORD_BUDGET } from "../../shared/aiContext.ts";

const B = (process.argv[2] || process.env.DEMO_BASE || "http://127.0.0.1:5072").replace(/\/$/, "");
const get = async (p, ms = 90_000) => { try { const r = await fetch(`${B}${p}`, { signal: AbortSignal.timeout(ms) }); return await r.json(); } catch (e) { return { error: String(e?.message ?? e) }; } };
const SPX = "%24SPX";
const num = (x) => (typeof x === "number" && Number.isFinite(x) ? x : null);

// The Models build first: the book reads the build already made and never starts one.
const models = await get("/api/models?symbol=%5EGSPC&experimental=1", 150_000);
const thermalPath = `/api/heatmap/thermal?symbol=${SPX}&greek=gex&dte=${EXPOSURE_MAP_DTE}`;
let [book, spyBook] = [await get(`/api/level-book?symbol=${SPX}`), await get("/api/level-book?symbol=SPY")];
// The 12-expiry map is held to the book on one chain: a new chain can arrive between the two requests under the same quote
// stamp, so both say the instant they were priced at, and the pair is asked again until it is one (the book keeps 15 s).
let thermal = await get(thermalPath);
const pricedApart = () => { const a = book.sets?.find((s) => s.set === "exposureMap")?.pricedAtMs, b = thermal?.pricedAtMs; return a != null && b != null && a !== b; };
for (let k = 0; k < 3 && pricedApart(); k++) {
  await new Promise((r) => setTimeout(r, 16_000));
  book = await get(`/api/level-book?symbol=${SPX}`); thermal = await get(thermalPath);
}
if (!Array.isArray(book.sets) || !Array.isArray(spyBook.sets)) { console.log(`FAIL level book: no sets in the reply (${JSON.stringify(book).slice(0, 200)})`); process.exit(0); }
const [map, week, opening, plan, heat, spy, brief] = [
  await get(`/api/odte/map?symbol=${SPX}`), await get(`/api/odte/map?symbol=${SPX}&expiry=week`),
  await get("/api/models/opening-read"), await get("/api/models/game-plan?view=daily", 150_000), await get(`/api/heatseeker?symbol=${SPX}`), await get("/api/gamma-levels?symbol=SPY"),
  await get("/api/edgelab/briefing?symbol=SPY", 120_000),
];

const tab = [];
const add = (bk, where, symbol, set, calc, value, takenAtMs, name = levelCalcName(calc)) => tab.push({ bk, where, symbol, set, calc, name, value: num(value), takenAtMs: num(takenAtMs) });
// Signals: the map's landmarks.
for (const [m, set, where] of [[map, "session", "Signals Today card"], [week, "week", "Signals, this week's levels"]]) {
  const lm = m?.landmarks;
  if (!lm) continue;
  const at = num(m.chainAsOfMs) ?? (Date.parse(m.asOf) || null);
  add(book, where, "$SPX", set, "net-calming-above", lm.wallAbove, at);
  add(book, where, "$SPX", set, "net-calming-below", lm.magnetBelow, at);
  add(book, where, "$SPX", set, "net-zero", lm.flip, at);
  if (set === "session") add(book, where, "$SPX", set, "pin-near-price", lm.pin, at);
}
// Models: each view's three levels, by where the view says it took them (levelSource: the shared map, or its own count),
// under the names the tab prints (shared/modelLevelWords.ts).
for (const [h, set, where] of [["daily", "session", "Models Today view"], ["weekly", "week", "Models Week view"], ["monthly", "viewMonth", "Models Month view"], ["quarterly", "viewQuarter", "Models 3 Months view"]]) {
  const v = models?.horizons?.[h], src = v?.levelSource ?? null;
  if (!v || !Array.isArray(v.levels)) continue;
  const price = (kind) => v.levels.find((l) => l.kind === kind)?.price ?? null;
  for (const kind of ["callWall", "putWall", "zeroGamma"]) {
    const word = { callWall: "ceiling", putWall: "floor", zeroGamma: "turning point" }[kind];
    const calc = modelWallCalc(kind, src) ?? "net-zero", name = modelLevelTag(kind, src), own = set.startsWith("view");
    // A book asked before the longer views were built says so; their names are still held to the table.
    if (own && book.sets.find((x) => x.set === set)?.state === "not_read") tab.push({ nameOnly: true, where: `${where} (the book had no build to read)`, symbol: "$SPX", set, calc, name, value: num(price(kind)), takenAtMs: num(v.chainAsOfMs) });
    else if (own || src?.shared?.includes(word)) add(book, where, "$SPX", set, calc, price(kind), own ? v.chainAsOfMs : src.readAtMs, name);
    // The view's own count standing in for a level the map did not name: held to its name; no other card has its number.
    else if (price(kind) != null) tab.push({ nameOnly: true, where: `${where} (model's own count)`, symbol: "$SPX", set: "viewOwn", calc, name, value: num(price(kind)), takenAtMs: num(v.chainAsOfMs) });
  }
}
// Models: the opening re-read. The read on screen (kept at its mark) and, before 9:35 AM ET and when closed, the map as read now.
for (const [r, where] of [[opening?.shown, "Models opening re-read (the read on screen)"], [opening?.mapNow, "Models opening re-read (the map as read now)"]]) {
  const lv = r?.levels;
  if (!lv) continue;
  add(book, where, "$SPX", "session", "net-calming-above", lv.ceiling, r.readAtMs);
  add(book, where, "$SPX", "session", "net-calming-below", lv.floor, r.readAtMs);
  add(book, where, "$SPX", "session", "net-zero", lv.turningPoint, r.readAtMs);
  add(book, where, "$SPX", "session", "pin-near-price", lv.magnet, r.readAtMs);
}
// Models: the Game plan (daily). Its tiles are the view's levels; their names follow where the view took them.
if (plan && plan.state && plan.state !== "not_read") {
  const src = planLevelSource(plan.levelsFrom), W = planWallNames(plan);
  const opened = /re-read|opening/i.test(String(plan.levelsFrom ?? ""));
  for (const [side, kind, name] of [["ceiling", "callWall", W.up], ["floor", "putWall", W.down]]) {
    const p = plan[side]?.price, calc = modelWallCalc(kind, src);
    if (p == null) continue;
    if (calc === "call-side-above" || calc === "put-side-below") tab.push({ nameOnly: true, where: "Models Game plan tiles (model's own count)", symbol: "$SPX", set: "viewOwn", calc, name, value: num(p), takenAtMs: num(plan.readAtMs) });
    else add(book, `Models Game plan tiles${opened ? " (opening re-read in charge)" : ""}`, "$SPX", "session", calc, p, opened ? null : plan.readAtMs, name);
  }
  const ex = plan.expiry, hs = book.sets.find((s) => s.set === "expiryMap");
  if (ex && hs && ex.iso === hs.expiry) {
    add(book, "Models Game plan expiry line", "$SPX", "expiryMap", "map-calming-above", ex.callWall, ex.wallsAtMs, EXPIRY_NAMES.above);
    add(book, "Models Game plan expiry line", "$SPX", "expiryMap", "map-swing-below", ex.putWall, ex.wallsAtMs, EXPIRY_NAMES.below);
  }
}
// Workspace: the single-expiry map behind the level bands and Heatseeker's header.
if (heat?.totals) {
  const at = num(heat.chainAsOfMs) ?? (typeof heat.asOf === "number" ? heat.asOf : Date.parse(heat.asOf) || null);
  add(book, "Heatseeker header", "$SPX", "expiryMap", "map-calming-above", heat.totals.callWall, at);
  add(book, "Heatseeker header", "$SPX", "expiryMap", "map-swing-below", heat.totals.putWall, at);
}
// Chart: the level banner for SPY, under the names the banner prints.
if (spy?.levels) {
  const at = typeof spy.asOf === "number" ? (spy.asOf < 1e12 ? spy.asOf * 1000 : spy.asOf) : Date.parse(spy.asOf) || null;
  add(spyBook, "Chart level banner", "SPY", "month45", "call-side-above", spy.levels.callWall, at, CHART_LEVEL_WORDS.callWall.label);
  add(spyBook, "Chart level banner", "SPY", "month45", "put-side-below", spy.levels.putWall, at, CHART_LEVEL_WORDS.putWall.label);
  add(spyBook, "Chart level banner", "SPY", "month45", "net-zero", spy.levels.zeroGamma, at);
  add(spyBook, "Chart level banner", "SPY", "month45", spy.levels.maxPainScope === "nearest" ? "max-pain-expiry" : "max-pain", spy.levels.maxPain, at);
}
// The 12-expiry map: one request for the GEX heatmap, the Chart gamma map and Regime.
if (thermal?.levels) {
  const at = num(thermal.chain?.asOfMs) ?? num(thermal.asOf), where = "The 12-expiry map (GEX heatmap, Chart gamma map, Regime)";
  add(book, where, "$SPX", "exposureMap", "map-calming-above", thermal.levels.callWall, at, MAP_LEVEL_WORDS.up);
  add(book, where, "$SPX", "exposureMap", "map-swing-below", thermal.levels.putWall, at, MAP_LEVEL_WORDS.down);
  add(book, where, "$SPX", "exposureMap", "net-zero", thermal.levels.gammaFlip, at, MAP_LEVEL_WORDS.turn);
}
// Edge Lab's key levels for SPY: the Chart banner's 45-day read.
if (brief?.levels) {
  const l = brief.levels;
  add(spyBook, "Edge Lab key levels", "SPY", "month45", "call-side-above", l.callWall, l.readAtMs);
  add(spyBook, "Edge Lab key levels", "SPY", "month45", "put-side-below", l.putWall, l.readAtMs);
  add(spyBook, "Edge Lab key levels", "SPY", "month45", "net-zero", l.zeroGamma, l.readAtMs);
}

const base = (n) => n.replace(/ \d+$/, "").trim().toLowerCase();
const faults = [], named = [];
let same = 0;
for (const t of tab) {
if (base(t.name) !== base(levelCalcName(t.calc))) faults.push(`${t.where}: "${t.name}" for ${t.calc} (the table's name is "${levelCalcName(t.calc)}")`);
  if (t.nameOnly) continue;
  // Exact, every number: the maps and the sample's options are priced at the chain's own time, not at the request's.
  const r = compareToBook(t.bk, t);
  if (r.fault) faults.push(r.line);
  else if (r.verdict === "other_read") named.push(r.line);
  else same++;
}
const tabs = [...new Set(tab.map((t) => t.where))];
console.log(`${faults.length ? "FAIL" : "PASS"} level book agreement, sample edition: ${tab.length} levels read from ${tabs.length} tab replies; ${same} the book's number, ${named.length} from another read (named below), ${faults.length} at fault${faults.length ? `: ${faults.join("; ")}` : ""}`);
console.log(`INFO tab replies read: ${tabs.join(" | ") || "none"}`);
for (const l of named) console.log(`INFO two reads: ${l}`);
// A reply that should be there and is not is said, never counted as agreement.
const absent = [["the option map", map?.landmarks], ["the models", models?.horizons], ["the opening re-read", opening?.state], ["the game plan", plan?.state], ["the single-expiry map", heat?.totals || heat?.dataState], ["the SPY banner", spy?.symbol], ["the 12-expiry map", thermal?.levels || thermal?.dataState], ["the Edge Lab briefing", brief?.levels]].filter((x) => !x[1]).map((x) => x[0]);
console.log(`${absent.length ? "FAIL" : "PASS"} every tab reply answered${absent.length ? `: no reply from ${absent.join(", ")}` : ""}`);
const sets = [...book.sets, ...spyBook.sets.filter((s) => s.set === "month45")].map((s) => `${levelSetChip(s.set, s.takenAtMs, s.state)}${!s.applies ? " (not built for this ticker)" : s.state === "not_read" ? ` (${s.reason})` : `, ${s.levels.length} levels`}`);
console.log(`INFO level book sets: ${sets.join(" | ")}`);
const chipsOk = book.sets.filter((s) => s.state !== "not_read").every((s) => / · \d{1,2}:\d{2} [AP]M ET, [A-Z][a-z]{2} \d{1,2}, 20\d{2}$/.test(levelSetChip(s.set, s.takenAtMs, s.state)));
console.log(`${chipsOk ? "PASS" : "FAIL"} level set chips: every set read names its time, Eastern with the full date`);
// The Workspace's 0DTE plan board draws this same book: each rung's level is the book's own, by name, set and number.
const board = planBoard(book), rungs = [...board.above, ...board.below];
const astray = rungs.flatMap((r) => r.levels.filter((l) => !book.sets.find((s) => s.set === l.set)?.levels.some((x) => x.name === l.name && x.value === r.value)).map((l) => `${l.name} ${r.value} (${l.set})`));
const boardOk = astray.length === 0 && (rungs.length > 0 || board.price == null);
console.log(`${boardOk ? "PASS" : "FAIL"} 0DTE plan board against the book: ${rungs.length} lines, ${rungs.reduce((n, r) => n + r.levels.length, 0)} levels, price ${board.price ?? "not read"}, ${board.apart.length} set(s) apart in their own prices${astray.length ? `; not the book's: ${astray.join(", ")}` : ""}`);
const words = wordCount(planFaceText(book));
console.log(`${words <= CARD_WORD_BUDGET ? "PASS" : "FAIL"} 0DTE plan board words: ${words} words on the face (budget ${CARD_WORD_BUDGET}), VIX ${book.vix?.state}`);
