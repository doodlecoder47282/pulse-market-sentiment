// The lead banner on the Models tab and the level that glows on its chart (shared/modelLead.ts; owner, 2026-12-07:
// "the nearest level and the distance to it", e.g. "2 points under FASTER ABOVE 7,212. Floor 7,161 is 48 below.").
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  LEAD_SKIP_KINDS, ON_LEVEL_FRACTION, PRICE_OLD_MS, contrastRatio, dimLabelColor, leadPoints, leadStatus, leadWords, modelLead, sentenceName,
} from "../../shared/modelLead";
import { defineLevel } from "../../shared/levelGlossary";
import { MODEL_LEVEL_WORDS, modelLevelTagFor } from "../../shared/modelLevelWords";

const LEVELS = [
  { kind: "negGammaEntry", price: 7212 }, { kind: "putWall", price: 7161 }, { kind: "callWall", price: 7330 },
  { kind: "zeroGamma", price: 7298 }, { kind: "dominantMag", price: 7412 }, { kind: "t1Up", price: 7211 },
];
/** A view whose levels are the Signals map's: its two walls are the ceiling and the floor. */
const SHARED = { source: { shared: ["ceiling", "floor", "turning point"], own: [] } };
const clean = (s: string) => {
  assert.doesNotMatch(s, /\b(buy|sell|long|short|will|should|must)\b/i, s);
  assert.doesNotMatch(s, /!|gamma|delta|vega|charm|vanna/i, s);
};

test("the owner's example: the nearest level, the side, the distance, then the next level on the other side", () => {
  const l = modelLead(7210, LEVELS, SHARED);
  assert.equal(l.state, "ok");
  assert.deepEqual([l.nearest?.kind, l.nearest?.name, l.nearest?.side, l.nearest?.distance, l.onIt], ["negGammaEntry", "FASTER ABOVE", "above", 2, false]);
  assert.ok(Math.abs((l.nearest?.pct ?? 0) - (2 / 7210) * 100) < 1e-12);
  assert.deepEqual([l.other?.kind, l.other?.side, l.other?.distance], ["putWall", "below", 49]);
  const w = leadWords(l);
  assert.equal(w.text, "2 points under Faster above 7,212. Floor 7,161 sits 49 below.");
  assert.equal(w.lead, "2 points under");
  assert.deepEqual(w.nearest, { kind: "negGammaEntry", name: "FASTER ABOVE", price: "7,212" });
  assert.deepEqual(w.others, [{ kind: "putWall", name: "FLOOR", price: "7,161", tail: "sits 49 below" }]);
  assert.equal(w.means, MODEL_LEVEL_WORDS.negGammaEntry.means, "the hedged line is the level table's own");
  clean(w.text);
  // With no source stated the two walls are the model's own count, and never carry the calming names.
  assert.equal(leadWords(modelLead(7210, LEVELS)).text, "2 points under Faster above 7,212. Put wall 7,161 sits 49 below.");
  // Over a level, with the next one above.
  assert.equal(leadWords(modelLead(7164, LEVELS, SHARED)).text, "3 points over Floor 7,161. Faster above 7,212 sits 48 above.");
  assert.equal(leadWords(modelLead(7213, LEVELS, SHARED)).text, "1 point over Faster above 7,212. Turning point 7,298 sits 85 above.");
});

test("a stretch level is arithmetic, not a level: it is never the nearest", () => {
  assert.deepEqual([...LEAD_SKIP_KINDS], ["t1Up", "t2Up", "t1Down", "t2Down"]);
  assert.equal(modelLead(7211, LEVELS, SHARED).nearest?.kind, "negGammaEntry", "7,211 is STRETCH 1 UP: skipped");
  assert.equal(modelLead(7211, [{ kind: "t1Up", price: 7211 }], SHARED).state, "none");
});

test("on it: within one hundredth of a percent the banner says On, and names the next level on each side", () => {
  assert.equal(ON_LEVEL_FRACTION, 0.0001);
  const on = modelLead(7212.3, LEVELS, SHARED);
  assert.deepEqual([on.onIt, on.nearest?.side, on.other, on.above?.kind, on.below?.kind], [true, "on", null, "zeroGamma", "putWall"]);
  assert.equal(leadWords(on).text, "On Faster above 7,212. Turning point 7,298 sits 86 above. Floor 7,161 sits 51 below.");
  assert.equal(modelLead(7213, LEVELS, SHARED).onIt, false, "one point away on SPX is not on it");
  assert.equal(modelLead(721.25, [{ kind: "negGammaEntry", price: 721.2 }], SHARED).onIt, true, "SPY: inside 7 cents");
  assert.equal(modelLead(721.4, [{ kind: "negGammaEntry", price: 721.2 }], SHARED).onIt, false);
  assert.equal(leadWords(modelLead(7212, [{ kind: "negGammaEntry", price: 7212 }], SHARED)).text, "On Faster above 7,212. No other level read on either side.");
});

test("ties, twins and gaps: key levels win a tie, a second name at the same price is not the other side, an empty side is said", () => {
  // Same distance either way: the key level (floor) is named first.
  const tie = modelLead(7200, [{ kind: "upperVomma", price: 7210 }, { kind: "putWall", price: 7190 }], SHARED);
  assert.deepEqual([tie.nearest?.kind, tie.other?.kind], ["putWall", "upperVomma"]);
  // Two names on one price: one line on the chart.
  const twin = modelLead(7325, [{ kind: "charmTarget", price: 7330 }, { kind: "callWall", price: 7330 }, { kind: "putWall", price: 7161 }], SHARED);
  assert.deepEqual([twin.nearest?.kind, twin.other?.kind], ["callWall", "putWall"]);
  assert.equal(leadWords(modelLead(7400, LEVELS.filter((x) => x.kind !== "dominantMag"), SHARED)).text, "70 points over Ceiling 7,330. No level read above the price.");
  assert.equal(leadWords(modelLead(7100, LEVELS, SHARED)).text, "61 points under Floor 7,161. No level read below the price.");
  // SPY keeps its decimals; a whole number drops the ".0".
  assert.equal(leadWords(modelLead(720.96, [{ kind: "negGammaEntry", price: 721.2 }, { kind: "putWall", price: 716.1 }], SHARED)).text, "0.2 points under Faster above 721.20. Floor 716.10 sits 4.9 below.");
  assert.equal(leadPoints(2), "2");
  assert.equal(leadPoints(2.44), "2.4");
  assert.equal(leadPoints(48.6), "49");
  assert.equal(sentenceName("TURNING POINT"), "Turning point");
});

test("honest states: no levels, no price, market closed, not current; the read time is always said", () => {
  for (const l of [modelLead(7210, []), modelLead(7210, null), modelLead(null, LEVELS), modelLead(NaN, LEVELS), modelLead(0, LEVELS)]) {
    assert.equal(l.state, "none");
    assert.equal(leadWords(l).text, "No levels read for this view.");
    assert.equal(leadWords(l).nearest, null);
  }
  const at = (h: number, m: number, d = 7) => Date.UTC(2026, 11, d, h + 5, m); // Eastern standard time
  const live = leadStatus({ session: "live", levelsAtMs: at(14, 15), priceAtMs: at(14, 41), priceFrom: "tape", hasLevels: true });
  assert.deepEqual(live, { state: "live", pill: "LIVE", line: "Price 2:41 PM ET. Levels read 2:15 PM ET, Monday, December 7, 2026." });
  const closed = leadStatus({ session: "last-close", levelsAtMs: at(16, 0, 4), priceAtMs: at(16, 0, 4), priceFrom: "model", hasLevels: true });
  assert.deepEqual(closed, { state: "closed", pill: "MARKET CLOSED", line: "Market closed: levels from the last session. Price from the same read. Levels read 4:00 PM ET, Friday, December 4, 2026." });
  const stored = leadStatus({ session: "last-close", stale: true, levelsAtMs: at(11, 2), priceAtMs: at(11, 2), priceFrom: "model", hasLevels: true });
  assert.equal(stored.state, "not-current");
  assert.equal(stored.pill, "NOT CURRENT");
  assert.match(stored.line, /^Not current: this is a stored build, shown because the live one did not come through\. Price from the same read\. Levels read 11:02 AM ET, Monday, December 7, 2026\.$/);
  const oldChain = leadStatus({ session: "live", chainStale: true, levelsAtMs: at(11, 2), priceAtMs: at(11, 30), priceFrom: "tape", hasLevels: true });
  assert.match(oldChain.line, /^Not current: the option prices behind these levels are past their age limit\. Price 11:30 AM ET\. Levels read 11:02 AM ET, Monday, December 7, 2026\.$/);
  const none = leadStatus({ session: "live", levelsAtMs: at(11, 2), priceAtMs: at(11, 2), priceFrom: "model", hasLevels: false });
  assert.deepEqual([none.state, none.pill], ["no-levels", "NO LEVELS"]);
  assert.match(none.line, /^No levels read for this view\. /);
  // A price from a later day than the levels says its own date.
  const monday = leadStatus({ session: "last-close", levelsAtMs: at(16, 0, 4), priceAtMs: at(9, 35, 7), priceFrom: "tape", hasLevels: true });
  assert.match(monday.line, /Price 9:35 AM ET, Monday, December 7, 2026\. Levels read 4:00 PM ET, Friday, December 4, 2026\./);
  assert.match(leadStatus({ session: "live", levelsAtMs: null, priceAtMs: null, priceFrom: "model", hasLevels: true }).line, /The time the levels were read did not come through\./);
  for (const s of [live, closed, stored, oldChain, none, monday]) clean(s.line);
});

test("a price more than two minutes old in the session is not called LIVE", () => {
  const at = (h: number, m: number, s = 0) => Date.UTC(2026, 11, 7, h + 5, m, s);
  assert.equal(PRICE_OLD_MS, 120_000);
  const base = { session: "live" as const, levelsAtMs: at(14, 15), priceAtMs: at(14, 41), priceFrom: "tape" as const, hasLevels: true };
  assert.equal(leadStatus({ ...base, nowMs: at(14, 42, 59) }).pill, "LIVE", "under two minutes: live");
  assert.equal(leadStatus({ ...base, nowMs: at(14, 43, 0) }).pill, "LIVE", "exactly two minutes: still live");
  // The tape stopped answering: the last price is kept, and the pill says how old it is.
  const old = leadStatus({ ...base, nowMs: at(14, 48, 30) });
  assert.deepEqual([old.state, old.pill], ["price-old", "PRICE 7 MIN OLD"]);
  assert.equal(old.line, "The price is 7 minutes old: the price feed on this page has not answered since then. Price 2:41 PM ET. Levels read 2:15 PM ET, Monday, December 7, 2026.");
  // A view with no tape takes the model's price, which is as old as the last build.
  const model = leadStatus({ ...base, priceFrom: "model", priceAtMs: at(14, 15), nowMs: at(14, 33) });
  assert.equal(model.pill, "PRICE 18 MIN OLD");
  assert.match(model.line, /^The price is 18 minutes old: this view takes its price from the model's last build\. Price from the same read\. Levels read 2:15 PM ET/);
  // The other states outrank it, and without a clock the age is not judged.
  assert.equal(leadStatus({ ...base, session: "last-close", nowMs: at(20, 0) }).pill, "MARKET CLOSED");
  assert.equal(leadStatus({ ...base, stale: true, nowMs: at(14, 48) }).pill, "NOT CURRENT");
  assert.equal(leadStatus({ ...base }).pill, "LIVE");
  assert.equal(leadStatus({ ...base, priceAtMs: null, nowMs: at(14, 48) }).pill, "LIVE", "no price time: said in the line, not guessed in the pill");
  clean(old.line); clean(model.line);
  // Wiring: the clock is the tab's existing 30-second tick, not a new loop (HMDI-3 part 3: the tab's reads moved to
  // models/modelsData.tsx, the banner to its card in models/ModelsCards.tsx).
  const panel = readFileSync(new URL("../../client/src/components/ModelsPanel.tsx", import.meta.url), "utf8");
  const data = readFileSync(new URL("../../client/src/components/models/modelsData.tsx", import.meta.url), "utf8");
  const cards = readFileSync(new URL("../../client/src/components/models/ModelsCards.tsx", import.meta.url), "utf8");
  assert.match(cards, /nowMs: now,/);
  assert.equal(data.split("setInterval(").length - 1, 1, "one clock on the tab, as before");
  assert.equal(panel.split("setInterval(").length - 1 + cards.split("setInterval(").length - 1, 0, "and none in the cards");
});

test("every level the banner can name has a definition to tap and a hedged line", () => {
  for (const [kind, w] of Object.entries(MODEL_LEVEL_WORDS)) {
    if (LEAD_SKIP_KINDS.includes(kind)) continue;
    assert.ok(defineLevel(w.tag), `${w.tag} has a definition`);
    assert.doesNotMatch(w.means, /\bwill\b|\bbuy\b|\bsell\b/i, w.tag);
  }
});

test("dimmed level names stay readable: about 60% of the colour, never under 4.7 to 1 on the chart (4.5 is the floor for small text)", () => {
  const bg = "#030712";
  for (const c of ["#22c55e", "#ef4444", "#f59e0b", "#14b8a6", "#0ea5e9", "#a855f7", "#06b6d4", "#fde047", "#c084fc", "#fb7185", "#84cc16", "#f97316", "#64748b", "#f1f5f9", "#94a3b8", "#fcd34d", "#065f46", "#7f1d1d"]) {
    const d = dimLabelColor(c, bg);
    assert.match(d, /^#[0-9a-f]{6}$/);
    assert.ok(contrastRatio(d, bg) >= 4.7, `${c} dims to ${d}: ${contrastRatio(d, bg).toFixed(2)}`);
    assert.ok(contrastRatio(d, bg) <= contrastRatio(c, bg) + 0.01 || contrastRatio(c, bg) < 4.7, `${c}: dimmed is not brighter than the full colour unless the full colour was too dark to read`);
  }
  assert.equal(dimLabelColor("#fff", "#000", 0.6), "#999999");
  assert.equal(dimLabelColor("hsl(1 2% 3%)"), "hsl(1 2% 3%)", "a colour it cannot read is left alone");
  assert.ok(Math.abs(contrastRatio("#ffffff", "#000000") - 21) < 1e-9);
});

test("wiring: one banner above the model, fed by the page's own tape; the same answer picks the level that glows", () => {
  // HMDI-3 part 3: the banner is the first card of the tab's stack (models/ModelsCards.tsx), under the tab's head (the
  // control bar), and the model view a later card; the reads are models/modelsData.tsx.
  const panel = readFileSync(new URL("../../client/src/components/ModelsPanel.tsx", import.meta.url), "utf8");
  const data = readFileSync(new URL("../../client/src/components/models/modelsData.tsx", import.meta.url), "utf8");
  const cards = readFileSync(new URL("../../client/src/components/models/ModelsCards.tsx", import.meta.url), "utf8");
  assert.ok(cards.includes("<ModelLeadBanner") && !panel.includes("<ModelLeadBanner"), "the banner is its own card");
  assert.match(panel, /<WidgetStack tab="models" defaults=\{DEFAULTS\} frames=\{FRAMES\} bare wide=\{WIDE\} spacing="space-y-3" lead=\{<WeekImageButton \/>\} head=\{<ModelsHead onOpenWalkMap=\{onOpenWalkMap\} onConnect=\{onConnect\} \/>\}/, "below the view selector (the stack's head)");
  assert.ok(panel.indexOf("<ModelsControlBar />", panel.indexOf("function ModelsHead")) > 0);
  const order = JSON.parse(data.match(/export const MODELS_CARDS = (\[[^\]]+\]) as const;/)![1]);
  assert.equal(order[0], "models-lead", "the banner leads the cards");
  assert.ok(order.indexOf("models-lead") < order.indexOf("models-view"), "above the model view and its chart");
  assert.match(data, /const lead = useMemo\(\(\) => modelLead\(livePrice\?\.price \?\? null, active\?\.levels \?\? \[\], \{ source: active\?\.levelSource \?\? null \}\)/);
  assert.match(panel, /lead=\{livePrice \? \{ nearestKind: lead\.nearest\?\.kind \?\? null, price: livePrice\.price, atMs: livePrice\.atMs \} : null\}/, "the chart glows the banner's level and draws the banner's price");
  const chart = readFileSync(new URL("../../client/src/components/models/ModelPathChart.tsx", import.meta.url), "utf8");
  assert.match(chart, /const px = typeof livePrice === "number" && Number\.isFinite\(livePrice\) && livePrice > 0 \? livePrice : spot;/);
  assert.match(chart, /d = l\.price - px,/, "a level's distance is from the price line, as in the banner");
  assert.match(chart, /const bandLo = hasMove \? spot - \(move as number\) : null;/, "the band and the paths stay on the price the odds were built at");
  // One query key for the tape chart and the banner: react-query shares the request and the poll.
  assert.equal(data.split('queryKey: ["/api/ohlc", symbol, "1D", "5m"]').length - 1, 1);
  assert.equal(panel.split('queryKey: ["/api/ohlc"').length - 1, 0, "the tape chart reads through the same hook");
  assert.match(panel, /const \{ data, isLoading \} = useIntradayTape\(symbol\);/);
  // No tape on this view, or neither the banner nor the model view drawn (hidden or collapsed in Customize): no request.
  assert.match(data, /const tape = useIntradayTape\(symbol, !!active && tapeShown\(horizon, symbol\) && need\("models-lead", "models-view"\)\);/, "no tape on this view: no request");
  assert.equal(data.split("refetchInterval: livePoll(15_000)").length - 1, 1, "no second polling loop");
  assert.equal(panel.split("refetchInterval: livePoll(15_000)").length - 1, 0);
  const banner = readFileSync(new URL("../../client/src/components/models/ModelLeadBanner.tsx", import.meta.url), "utf8");
  assert.match(banner, /data-testid="models-lead"/);
  assert.match(banner, /<h2 className="bc-poster bc-lead-headline" data-testid="models-lead-headline">/);
  // A ceiling or floor that is the model's own fallback opens that count's definition and says so (PR #335's tag).
  assert.match(banner, /<DefineLevel label=\{modelLevelTagFor\(n\.kind, levelSource\)\}/);
  assert.match(banner, /<DefineLevel label=\{modelLevelTagFor\(o\.kind, levelSource\)\}/);
  assert.match(banner, /\{nOwn && <span className="bc-plate bc-plate--text bc-lead-own" data-testid="models-lead-own">\{MODEL_OWN_TAG\}, not the Signals level<\/span>\}/);
  assert.ok(defineLevel(modelLevelTagFor("callWall", { own: ["ceiling"] })), "the own-count ceiling has its own definition");
  assert.equal(modelLevelTagFor("callWall", { own: [] }), "CEILING");
  assert.match(banner, /data-testid="models-lead-read">\{st\.line\}</, "the read time is always drawn");
  assert.doesNotMatch(banner, /useQuery|setInterval|fetch\(/, "the banner draws; it reads nothing itself");
});
