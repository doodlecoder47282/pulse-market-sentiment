// One level, one name, one number (owner review, December 20, 2026, R-X1), checked on the running sample edition.
//
// Reads the level book (GET /api/level-book) and, around it, the replies the tabs themselves read: the nearest-expiry
// map and the week's (Signals Today card; the Models daily and weekly S&P 500 views read the same map through
// server/sharedLevels.ts) and Heatseeker's one-expiry map (the Workspace level bands). It then holds every level a tab
// shows to the book with shared/levelBook.ts levelConflicts: the same name with two numbers, one calculation under two
// names, or one name on two calculations is a FAIL line. Each tab reply is read before and after the book, so a level
// that moved between two reads is matched to the read the book was built from, never excused.
//
//   node --experimental-transform-types --no-warnings --import ./tests/quant/loader/register.mjs tests/ux/level-agreement.mjs http://127.0.0.1:5072
import { bookShown, levelConflicts, levelSetChip, levelsNearFaceText, levelsNearPrice } from "../../shared/levelBook.ts";
import { levelCalcName } from "../../shared/levelPlainName.ts";
import { wordCount, CARD_WORD_BUDGET } from "../../shared/aiContext.ts";

const B = (process.argv[2] || process.env.DEMO_BASE || "http://127.0.0.1:5072").replace(/\/$/, "");
const get = async (p) => { try { const r = await fetch(`${B}${p}`, { signal: AbortSignal.timeout(60_000) }); return await r.json(); } catch (e) { return { error: String(e?.message ?? e) }; } };
const SPX = "%24SPX";
const reads = async () => ({ map: await get(`/api/odte/map?symbol=${SPX}`), week: await get(`/api/odte/map?symbol=${SPX}&expiry=week`), heat: await get(`/api/heatseeker?symbol=${SPX}`) });

const before = await reads();
const book = await get(`/api/level-book?symbol=${SPX}`);
const after = await reads();
if (!Array.isArray(book.sets)) { console.log(`FAIL level book: no sets in the reply (${JSON.stringify(book).slice(0, 200)})`); process.exit(0); }

const set = (id) => book.sets.find((s) => s.set === id);
const inBook = (id, calc) => set(id)?.levels.find((l) => l.calc === calc)?.value ?? null;
const shown = [...bookShown(book)];
const missing = [];
// A tab's number: the read (before or after the book) that the book agrees with, else the later one.
const face = (where, id, calc, a, b) => {
  const want = inBook(id, calc), vals = [a, b].map((v) => (typeof v === "number" && Number.isFinite(v) ? v : null));
  const value = vals.find((v) => v != null && want != null && Math.abs(v - want) < 0.005) ?? (vals[0] === vals[1] ? vals[1] : want == null && vals.includes(null) ? null : vals[1]);
  if (value != null && want == null && vals[0] === vals[1]) missing.push(`${where}: ${levelCalcName(calc)} ${value} is on the tab and not in the book's ${set(id)?.label ?? id}`);
  shown.push({ where, symbol: "$SPX", set: id, calc, name: levelCalcName(calc), value });
};
const lm = (r) => r?.landmarks ?? {};
for (const [id, key, where] of [["session", "map", "Signals Today card and Models Today view"], ["week", "week", "Signals week levels and Models Week view"]]) {
  face(where, id, "net-calming-above", lm(before[key]).wallAbove, lm(after[key]).wallAbove);
  face(where, id, "net-calming-below", lm(before[key]).magnetBelow, lm(after[key]).magnetBelow);
  face(where, id, "net-zero", lm(before[key]).flip, lm(after[key]).flip);
}
face("Signals Into the close and Models opening re-read (the map's pin)", "session", "pin-near-price", lm(before.map).pin, lm(after.map).pin);
const tot = (r) => r?.totals ?? {};
face("Heatseeker header and the Game plan's expiry line", "expiryMap", "map-calming-above", tot(before.heat).callWall, tot(after.heat).callWall);
face("Heatseeker header and the Game plan's expiry line", "expiryMap", "map-swing-below", tot(before.heat).putWall, tot(after.heat).putWall);
// The Game plan 0DTE list is the book itself, through the same pure function the page uses.
for (const g of levelsNearPrice(book)) for (const r of g.rows) shown.push({ where: "Workspace Game plan 0DTE list", symbol: g.symbol, set: g.set, calc: set(g.set).levels.find((l) => l.name === r.name).calc, name: r.name, value: r.value });

const conflicts = [...levelConflicts(shown), ...missing];
const sets = book.sets.map((s) => `${levelSetChip(s.set, s.takenAtMs, s.state)}${s.state === "not_read" ? ` (${s.reason})` : `, ${s.levels.length} levels`}`);
console.log(`${conflicts.length ? "FAIL" : "PASS"} level book agreement, sample edition: ${shown.length} shown levels from ${book.sets.filter((s) => s.state !== "not_read").length} sets read; ${conflicts.length ? conflicts.join("; ") : "one name, one number on every tab read"}`);
console.log(`INFO level book sets: ${sets.join(" | ")}`);
// The chip of every set that was read carries a clock time and a full date; the time is the tab's own read time.
const chipsOk = book.sets.filter((s) => s.state !== "not_read").every((s) => / · \d{1,2}:\d{2} [AP]M ET, [A-Z][a-z]{2} \d{1,2}, 20\d{2}$/.test(levelSetChip(s.set, s.takenAtMs, s.state)));
const sTime = set("session")?.takenAtMs ?? null, mapTimes = [before.map?.chainAsOfMs, after.map?.chainAsOfMs];
const timeOk = sTime == null || mapTimes.includes(sTime);
console.log(`${chipsOk && timeOk ? "PASS" : "FAIL"} level set chips: every set read names its time, Eastern with the full date${timeOk ? "" : `; the Session set's time ${sTime} is neither read of the map (${mapTimes.join(", ")})`}`);
const words = wordCount(levelsNearFaceText(book));
console.log(`${words <= CARD_WORD_BUDGET ? "PASS" : "FAIL"} all levels near price: ${words} words on the face (budget ${CARD_WORD_BUDGET}), VIX ${book.vix?.state}`);
