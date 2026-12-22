// One level, one name, one number (owner review, December 20, 2026, R-X1), checked on the running sample edition.
//
// Reads the level book (GET /api/level-book for the S&P 500 and for SPY) and the replies the tabs themselves draw from:
//   Signals        /api/odte/map (Today card) and /api/odte/map?expiry=week (this week's levels)
//   Models         /api/models (the daily and weekly S&P 500 views' ceiling, floor, turning point and where each came from)
//                  /api/models/opening-read (the opening re-read's levels, kept or as read now)
//                  /api/models/game-plan?view=daily (the plan's hold line, ceiling, floor, its expiry's walls)
//   Workspace      /api/heatseeker (the single-expiry map behind the level bands)
//   Chart          /api/gamma-levels?symbol=SPY (the level banner)
// Each tab level is held to the book's level of the same set and calculation (shared/levelBook.ts compareToBook):
//   FAIL  one set, one read time, two numbers; or a name that is not the table's and is not a listed open row.
//   INFO  two reads of one calculation, each time named (the Models view's 10:00 AM ET lock is one), and the listed
//         open rows met on the way (shared/levelFaces.ts).
// What it cannot detect: it reads the servers' replies, not the pixels, so a card that draws a number other than the
// one in its reply passes; the opening re-read is laid over the Models view in the browser, which is not run here; the
// GEX heatmap, Regime, Edge Lab, Trade Desk, Killbox and the Greek map's saved levels are not in the book yet and are
// not compared.
//
//   node --experimental-transform-types --no-warnings --import ./tests/quant/loader/register.mjs tests/ux/level-agreement.mjs http://127.0.0.1:5072
import { compareToBook, levelSetChip, levelsNearFaceText } from "../../shared/levelBook.ts";
import { levelCalcName } from "../../shared/levelPlainName.ts";
import { LEVEL_FACES } from "../../shared/levelFaces.ts";
import { wordCount, CARD_WORD_BUDGET } from "../../shared/aiContext.ts";

const B = (process.argv[2] || process.env.DEMO_BASE || "http://127.0.0.1:5072").replace(/\/$/, "");
const get = async (p, ms = 90_000) => { try { const r = await fetch(`${B}${p}`, { signal: AbortSignal.timeout(ms) }); return await r.json(); } catch (e) { return { error: String(e?.message ?? e) }; } };
const SPX = "%24SPX";
const num = (x) => (typeof x === "number" && Number.isFinite(x) ? x : null);

const [book, spyBook] = [await get(`/api/level-book?symbol=${SPX}`), await get("/api/level-book?symbol=SPY")];
if (!Array.isArray(book.sets) || !Array.isArray(spyBook.sets)) { console.log(`FAIL level book: no sets in the reply (${JSON.stringify(book).slice(0, 200)})`); process.exit(0); }
const [map, week, models, opening, plan, heat, spy] = [
  await get(`/api/odte/map?symbol=${SPX}`), await get(`/api/odte/map?symbol=${SPX}&expiry=week`), await get("/api/models?symbol=%5EGSPC&experimental=1", 150_000),
  await get("/api/models/opening-read"), await get("/api/models/game-plan?view=daily", 150_000), await get(`/api/heatseeker?symbol=${SPX}`), await get("/api/gamma-levels?symbol=SPY"),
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
// Models: each view's three levels, by where the view says it took them (levelSource: the shared map, or its own count).
for (const [h, set, where] of [["daily", "session", "Models Today view"], ["weekly", "week", "Models Week view"]]) {
  const v = models?.horizons?.[h], src = v?.levelSource;
  if (!v || !Array.isArray(v.levels)) continue;
  const price = (kind) => v.levels.find((l) => l.kind === kind)?.price ?? null;
  for (const [word, kind, shared, own] of [["ceiling", "callWall", "net-calming-above", "call-side-above"], ["floor", "putWall", "net-calming-below", "put-side-below"], ["turning point", "zeroGamma", "net-zero", "net-zero"]]) {
    const fromMap = !!src?.shared?.includes(word);
    if (fromMap) add(book, where, "$SPX", set, shared, price(kind), src.readAtMs);
    // The view's own count: another calculation under the map's word. Compared by name only (an open row), never by number.
    else if (price(kind) != null && own !== shared) tab.push({ nameOnly: true, where: `${where} (model's own count)`, symbol: "$SPX", set, calc: own, name: word === "ceiling" ? "Ceiling · model's own count" : "Floor", value: num(price(kind)), takenAtMs: num(v.chainAsOfMs) });
  }
}
// Models: the opening re-read. The read on screen (kept at its mark) and, before 9:35 AM ET and when closed, the map as read now.
for (const [r, where] of [[opening?.shown, "Models opening re-read (the read on screen)"], [opening?.mapNow, "Models opening re-read (the map as read now)"]]) {
  const lv = r?.levels;
  if (!lv) continue;
  add(book, where, "$SPX", "session", "net-calming-above", lv.ceiling, r.readAtMs);
  add(book, where, "$SPX", "session", "net-calming-below", lv.floor, r.readAtMs);
  add(book, where, "$SPX", "session", "net-zero", lv.turningPoint, r.readAtMs);
  add(book, where, "$SPX", "session", "pin-near-price", lv.magnet, r.readAtMs, "Magnet");
}
// Models: the Game plan (daily). Its ceiling and floor are the view's; the words say whether they are the map's or its own count.
if (plan && plan.state && plan.state !== "not_read") {
  const own = /model's own count/.test(String(plan.levelsFrom ?? plan.hold?.from ?? ""));
  const opened = /re-read|opening/i.test(String(plan.levelsFrom ?? ""));
  for (const [side, calcMap, calcOwn, word] of [["ceiling", "net-calming-above", "call-side-above", "Ceiling"], ["floor", "net-calming-below", "put-side-below", "Floor"]]) {
    const p = plan[side]?.price;
    if (p == null) continue;
    if (own) tab.push({ nameOnly: true, where: "Models Game plan tiles (model's own count)", symbol: "$SPX", set: "session", calc: calcOwn, name: word, value: num(p), takenAtMs: num(plan.readAtMs) });
    else add(book, `Models Game plan tiles${opened ? " (opening re-read in charge)" : ""}`, "$SPX", "session", calcMap, p, opened ? null : plan.readAtMs);
  }
  const ex = plan.expiry, hs = book.sets.find((s) => s.set === "expiryMap");
  if (ex && hs && ex.iso === hs.expiry) {
    add(book, "Models Game plan expiry line", "$SPX", "expiryMap", "map-calming-above", ex.callWall, ex.wallsAtMs, "Call wall");
    add(book, "Models Game plan expiry line", "$SPX", "expiryMap", "map-swing-below", ex.putWall, ex.wallsAtMs, "Put wall");
  }
}
// Workspace: the single-expiry map behind the level bands and Heatseeker's header.
if (heat?.totals) {
  const at = num(heat.chainAsOfMs) ?? (typeof heat.asOf === "number" ? heat.asOf : Date.parse(heat.asOf) || null);
  add(book, "Heatseeker header", "$SPX", "expiryMap", "map-calming-above", heat.totals.callWall, at);
  add(book, "Heatseeker header", "$SPX", "expiryMap", "map-swing-below", heat.totals.putWall, at);
}
// Chart: the level banner for SPY, under the names the banner prints today.
if (spy?.levels) {
  const at = typeof spy.asOf === "number" ? (spy.asOf < 1e12 ? spy.asOf * 1000 : spy.asOf) : Date.parse(spy.asOf) || null;
  add(spyBook, "Chart level banner", "SPY", "month45", "call-side-above", spy.levels.callWall, at, "Ceiling");
  add(spyBook, "Chart level banner", "SPY", "month45", "put-side-below", spy.levels.putWall, at, "Floor");
  add(spyBook, "Chart level banner", "SPY", "month45", "net-zero", spy.levels.zeroGamma, at);
  add(spyBook, "Chart level banner", "SPY", "month45", "max-pain", spy.levels.maxPain, at);
}

const base = (n) => n.replace(/ \d+$/, "").trim().toLowerCase();
const openRow = (t) => LEVEL_FACES.some((f) => f.status === "open" && f.calc === t.calc && base(f.shown) === base(t.name));
const faults = [], named = [], open = [];
let same = 0;
for (const t of tab) {
  if (base(t.name) !== base(levelCalcName(t.calc))) (openRow(t) ? open : faults).push(`${t.where}: "${t.name}" for ${t.calc} (the table's name is "${levelCalcName(t.calc)}")${openRow(t) ? "" : ", not a listed open row"}`);
  if (t.nameOnly) continue;
  const r = compareToBook(t.bk, t);
  if (r.fault) faults.push(r.line);
  else if (r.verdict === "other_read") named.push(r.line);
  else same++;
}
const tabs = [...new Set(tab.map((t) => t.where))];
console.log(`${faults.length ? "FAIL" : "PASS"} level book agreement, sample edition: ${tab.length} levels read from ${tabs.length} tab replies; ${same} the book's number, ${named.length} from another read (named below), ${faults.length} at fault${faults.length ? `: ${faults.join("; ")}` : ""}`);
console.log(`INFO tab replies read: ${tabs.join(" | ") || "none"}`);
for (const l of named) console.log(`INFO two reads: ${l}`);
for (const l of [...new Set(open)]) console.log(`INFO open row met: ${l}`);
// A reply that should be there and is not is said, never counted as agreement.
const absent = [["the option map", map?.landmarks], ["the models", models?.horizons], ["the opening re-read", opening?.state], ["the game plan", plan?.state], ["the single-expiry map", heat?.totals || heat?.dataState], ["the SPY banner", spy?.symbol]].filter((x) => !x[1]).map((x) => x[0]);
console.log(`${absent.length ? "FAIL" : "PASS"} every tab reply answered${absent.length ? `: no reply from ${absent.join(", ")}` : ""}`);
const sets = [...book.sets, ...spyBook.sets.filter((s) => s.set === "month45")].map((s) => `${levelSetChip(s.set, s.takenAtMs, s.state)}${!s.applies ? " (not built for this ticker)" : s.state === "not_read" ? ` (${s.reason})` : `, ${s.levels.length} levels`}`);
console.log(`INFO level book sets: ${sets.join(" | ")}`);
const chipsOk = book.sets.filter((s) => s.state !== "not_read").every((s) => / · \d{1,2}:\d{2} [AP]M ET, [A-Z][a-z]{2} \d{1,2}, 20\d{2}$/.test(levelSetChip(s.set, s.takenAtMs, s.state)));
console.log(`${chipsOk ? "PASS" : "FAIL"} level set chips: every set read names its time, Eastern with the full date`);
const words = wordCount(levelsNearFaceText(book));
console.log(`${words <= CARD_WORD_BUDGET ? "PASS" : "FAIL"} all levels near price: ${words} words on the face (budget ${CARD_WORD_BUDGET}), VIX ${book.vix?.state}`);
