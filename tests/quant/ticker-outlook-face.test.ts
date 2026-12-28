// The Chart tab's outlook card (V3, V17) and one direction call per ticker (R-C18): the verdict is the read card's own
// call, missing is never "neutral", the face holds its budget in every state, and the priced range is one bar.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { tickerLean, leanDisplay, leanMade, type Lean, type LeanInput } from "../../shared/tickerLean";
import { headlineTone, oneCall, outlookFace, rangeBar, rangeBarLine, rangeBarWords, toneLine, toneRecordLine, whatChanges, LEVEL_WORDS_MAX, RANGE_NOT_READ, type BarLevel } from "../../shared/tickerOutlookFace";
import { levelSetChip } from "../../shared/levelBook";
import { levelsBlockText, tileDistance } from "../../shared/levelHorizons";
import { leanRead } from "../../shared/leanRead";
import { readSteps } from "../../shared/readSteps";
import { tickerReadShareCard } from "../../shared/shareCard";
import { hasBannedWord } from "../../shared/activeFlow";
import { wordCount } from "../../shared/aiContext";
import { etWallToEpochMs } from "../../server/exchangeCalendar";
import { summarizeLeanRecord, leanRecordOff } from "../../shared/outlookRecord";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const NOW = etWallToEpochMs("2026-12-21", 11 * 60);
const LIVE = { priceTimeMs: NOW - 30_000, nowMs: NOW }, OLD = { priceTimeMs: NOW - 86_400_000, nowMs: NOW };
const empty: LeanInput = { spot: 120, closes: [], todayPct: null, volumePace: null, ceiling: null, floor: null, gammaBelowOverAbove: null } as LeanInput;
const closes = (dir: 1 | -1 | 0) => Array.from({ length: 80 }, (_, k) => 120 + dir * (k - 79) * 0.6 + (k % 2 ? 0.4 : -0.4));
const L = (dir: 1 | -1 | 0): Lean => tickerLean({ ...empty, closes: closes(dir), todayPct: dir * 1.4, volumePace: 1.6, marketPct: dir * 0.8, vixPct: -dir * 3, strength5: dir * 4, marketName: "SPY" } as LeanInput);

test("one call: the outlook card's verdict and the read card's poster never point different ways, live or not", () => {
  for (const lean of [L(1), L(-1), L(0), tickerLean(empty)]) for (const when of [LIVE, OLD]) {
    const c = oneCall({ name: "NVDA", lean, when, loading: false }), d = leanDisplay(lean, "NVDA", when);
    const way = (t: string) => (/\b(leans|leaned) up\b/.test(t) ? "up" : /\b(leans|leaned) down\b/.test(t) ? "down" : null);
    assert.equal(way(c.line), way(d.poster), `${c.line} | ${d.poster}`);
    assert.equal(way(c.line), lean.direction === "none" ? null : lean.direction);
    if (!d.live) assert.doesNotMatch(c.line, /\bleans\b|\bhas\b/, "a read that is not live is in the past");
    // Every other face that says the call: the three steps and the shared picture.
    const steps = readSteps({ name: "NVDA", lean: { direction: lean.direction, score: lean.score, made: leanMade(lean) }, up: null, down: null, band: null }).steps[0];
    assert.equal(/leans up/.test(steps) ? "up" : /leans down/.test(steps) ? "down" : null, way(c.line), steps);
  }
  assert.deepEqual([L(1).direction, L(-1).direction], ["up", "down"], "the sample reaches both sides");
});

test("one source: both cards take the call from one request, and the outlook card prints no direction of its own", () => {
  const card = read("client/src/components/TickerOutlookCard.tsx"), readCard = read("client/src/components/TickerReadCard.tsx"), hook = read("client/src/components/useTickerLean.ts");
  for (const c of [card, readCard]) assert.match(c, /useTickerLean\(symbol, now\)/);
  assert.equal((hook.match(/"\/api\/ticker-lean"/g) ?? []).length, 1);
  assert.doesNotMatch(`${card}${readCard}`, /queryKey: \["\/api\/ticker-lean"/, "no second request");
  assert.match(card, /const symbol = tickerSpelling\(ticker\)/, "the same spelling, so the same key");
  assert.doesNotMatch(card, /NEUTRAL"?\s*[:}<]|v\.direction|"BULL" \? "up"|LEANS (UP|DOWN)/, "the tone's direction is not drawn");
  // The old verdict's fields are still sent (records and the phone app read them); the card does not touch them.
  assert.doesNotMatch(card, /\bv\.(targetPrice|invalidation|scenarios|thesis|counterargument|sizing|confidence)\b/);
});

test("missing is never neutral: too few inputs, a failed read and a call being read each say so, with no 50 and no 'no lean'", () => {
  const few = tickerLean(empty);
  assert.equal(leanMade(few), false);
  assert.equal(few.score, 50, "the engine's filler score, which no face may print");
  const cases = [oneCall({ name: "XYZ", lean: few, when: LIVE, loading: false }), oneCall({ name: "XYZ", lean: null, when: LIVE, loading: false }), oneCall({ name: "XYZ", lean: null, when: LIVE, loading: true })];
  assert.deepEqual(cases.map((c) => c.kind), ["no_call", "not_read", "reading"]);
  for (const c of cases) assert.doesNotMatch(`${c.line} ${c.change ?? ""}`, /\b50\b|no lean|neutral|even/i, c.line);
  assert.match(cases[0].line, /inputs read, 4 needed/);
  // The reason is in Details, not a second line under the verdict (run 52349306818: 27 px at 1024 and 1920 in the sample edition).
  assert.deepEqual(cases.map((c) => c.change), [null, null, null]);
  assert.equal(oneCall({ name: "SPY", lean: null, when: LIVE, loading: false, reason: "the demo edition's prices are made up" }).why, "Not read: the demo edition's prices are made up. Missing data, not a flat market.");
  assert.match(cases[0].why!, /^Missing data/); assert.match(read("client/src/components/TickerOutlookCard.tsx"), /\n        call\.why,\n/);
  const step = readSteps({ name: "XYZ", lean: { direction: "none", score: 50, made: false }, up: null, down: null, band: null }).steps[0];
  assert.equal(step, "Direction: no call, too few inputs read.");
  const pic = JSON.stringify(tickerReadShareCard("XYZ", { price: 1, readLabel: "x", priceNote: null, call: null, lines: ["A level sits above."], record: null } as any));
  assert.doesNotMatch(pic, /50 of 100/); assert.match(pic, /not made/);
  // A tone with nothing scored says so too, and is not the call.
  const t = toneLine(leanRead({ ticker: "XYZ", composite: 0, scored: 0, headlines: 6 }), "XYZ");
  assert.match(t, /^News and chatter tone on XYZ: none scored\. Not read: none of 6/); assert.match(t, /not part of the direction call\.$/);
});

test("the face is at most 40 words in every state, the levels block counted in it, with the change line giving way first", () => {
  let most = 0;
  const px = (n: number) => n.toFixed(2);
  const blocks: string[] = [];
  for (const picked of [null, "2026-12-31"]) for (const state of ["reading", "not_read", "ok"] as const) for (const thin of [true, false]) for (const none of [true, false])
    for (const chip of (["month45", "horizon", "pickedExpiry"] as const).flatMap((set) => (["ok", "stale", "last_session", "not_read"] as const).map((x) => levelSetChip(set, NOW, x))))
      blocks.push(levelsBlockText({ picked, state, values: none ? ["none", "none", "none"] : ["200.00", "199.06", "207.50"], distances: (none ? [null, null, null] : [200, 202.4, 207.5]).map((v) => tileDistance(v, 202.4, px)?.text ?? ""), chip, thin }));
  assert.ok(Math.max(...blocks.map(wordCount)) <= LEVEL_WORDS_MAX, `the longest block is ${Math.max(...blocks.map(wordCount))} words`);
  for (const levelWords of [...new Set(blocks.map(wordCount)), undefined])
  for (const name of ["NVDA", "BRK.B"]) for (const lean of [L(1), L(-1), L(0), tickerLean(empty), null]) for (const when of [LIVE, OLD]) for (const loading of [true, false])
    for (const earnings of [null, { date: "2027-01-14", daysOut: 24 }, { date: "2027-03-14", daysOut: 83 }]) for (const rangeLine of [rangeBarLine("2027-01-20", "atm_iv_term"), rangeBarLine("2027-01-20", "realized_30d"), RANGE_NOT_READ]) {
      const call = oneCall({ name, lean, when, loading }), f = outlookFace({ name, call, earnings, rangeLine, levelWords });
      const text = [f.title, f.event, f.call.line, f.call.change, f.rangeLine, "now", "Details"].filter(Boolean).join(" ");
      assert.equal(f.words, wordCount(text) + (levelWords ?? LEVEL_WORDS_MAX)); assert.ok(f.words <= 40, `${f.words} with ${levelWords}: ${text}`);
      assert.ok(!hasBannedWord(text), text); assert.doesNotMatch(text, /undefined|NaN|null|—/, text);
      assert.ok(call.line.startsWith(f.call.line.replace(/\.$/, "")), "the verdict itself is never the part that goes");
      if (earnings?.daysOut === 83) assert.equal(f.event, null, "earnings past the bar's month are in Details");
      most = Math.max(most, f.words);
    }
  assert.ok(most >= 34 && most <= 40, String(most));
  assert.equal(outlookFace({ name: "NVDA", call: oneCall({ name: "NVDA", lean: L(1), when: LIVE, loading: false }), earnings: { date: "2027-01-14", daysOut: 24 }, rangeLine: "", levelWords: 20 }).event, "Earnings Jan 14, 2027");
  // Nothing on the card or its bar is marked as data any more: every word the reader sees is counted.
  for (const c of ["TickerOutlookCard", "RangeBar", "LevelHorizons"]) assert.doesNotMatch(read(`client/src/components/${c}.tsx`).split("function OutlookDetail(")[0], /data-word-budget/, c);
  assert.deepEqual([tileDistance(207.5, 202.4, px), tileDistance(200, 202.4, px), tileDistance(202.4, 202.4, px), tileDistance(null, 1, px)], [{ text: "▲ 5.10", said: "5.10 points above the price" }, { text: "▼ 2.40", said: "2.40 points below the price" }, { text: "= 0", said: "at the price" }, null]);
});

test("the dollar net gamma and the levels' reading state are in Details; a far read keeps its own state on the chip", async () => {
  const c = read("client/src/components/TickerOutlookCard.tsx"), d = c.slice(c.indexOf("function OutlookDetail("));
  assert.match(d, /label="net gamma, dollars for a 1% move"/); assert.match(d, /signedDollars\(q\.data\.alpha\.positioning\.totalGex/);
  assert.match(d, /"Reading levels\."/); assert.match(d, /"Levels not read\."/);
  const s = read("server/levelHorizons.ts");
  assert.match(s, /readAtMs: chainTime\(chain\), state: chainState\(chain\) \};/); assert.match(s, /w\.spot, w\.readAtMs, w\.state\)/); assert.match(s, /yearState: far\.state/);
  const h = read("client/src/components/LevelHorizons.tsx");
  assert.match(h, /state=\{chip\.state\}/); assert.match(h, /key === "year" && d\?\.yearReadAtMs !== undefined \? d\?\.yearState : d\?\.readState/);
});

test("what would change the call is the read card's own sum, in a few words", () => {
  for (const l of [L(1), L(-1)]) { const t = whatChanges(l)!; assert.match(t, /^(If .+ turned, (there would be no lean|the lean would turn)|It holds even if .+ turned)\.$/); assert.ok(wordCount(t) <= 14, t); }
  assert.equal(whatChanges(tickerLean(empty)), null);
});

const bands = Array.from({ length: 60 }, (_, k) => { const s = 1.6 * Math.sqrt(k + 1), d = new Date(Date.UTC(2026, 11, 22 + Math.floor((k * 7) / 5))).toISOString().slice(0, 10); return { day: k + 1, date: d, q10: 120 - 1.3 * s, q25: 120 - 0.6 * s, q50: 120, q75: 120 + 0.6 * s, q90: 120 + 1.3 * s }; });
const lv: BarLevel[] = [{ key: "below", name: "Put wall", price: 112 }, { key: "turn", name: "Turning point", price: 118 }, { key: "above", name: "Call wall", price: 180 }];

test("the range is one bar about a month out: everything in its place, a far level counted and never drawn where it is not", () => {
  const b = rangeBar({ spot: 120, today: "2026-12-21", bands, levels: lv })!;
  assert.ok(b.iso <= "2027-01-20" && b.iso > "2027-01-13", b.iso);
  const { lo, innerLo, now, innerHi, hi } = b.x;
  assert.ok(0 < lo && lo < innerLo && innerLo < now && now < innerHi && innerHi < hi && hi < 1);
  assert.deepEqual(b.ticks.map((t) => t.key), ["below", "turn"]);
  assert.ok(b.ticks[0].x < b.ticks[1].x && b.ticks[1].x < now);
  assert.deepEqual(b.off.map((t) => [t.key, t.side]), [["above", "above"]]);
  const words = rangeBarWords(b, (n) => n.toFixed(2));
  assert.match(words, /^Range by Jan \d+, 2027: .*Past its ends: Call wall 180\.00\.$/); assert.ok(!hasBannedWord(words));
  // The price outside its own band (a gap since the read) stays on the bar.
  const gap = rangeBar({ spot: 140, today: "2026-12-21", bands, levels: [] })!;
  assert.ok(gap.x.now > gap.x.hi && gap.x.now < 1);
  // Nothing to draw is null, never a made-up bar.
  assert.equal(rangeBar({ spot: null, today: "2026-12-21", bands, levels: [] }), null);
  assert.equal(rangeBar({ spot: 120, today: "2026-12-21", bands: [], levels: [] }), null);
  assert.equal(rangeBar({ spot: 120, today: "2026-12-21", bands: [{ ...bands[0], q10: NaN }], levels: [] }), null);
  assert.doesNotMatch(rangeBarLine("2027-01-20", "realized_30d"), /option|priced/);
});

test("the tone's record and a headline's tone are in the same words, with no direction in them", () => {
  const off = (["demo", "unsupported", "unavailable"] as const).map((x) => toneRecordLine(leanRecordOff(x).sentence));
  const none = toneRecordLine(summarizeLeanRecord("NVDA", []).sentence);
  for (const t of [...off, none, toneRecordLine("Lean record: right 2 of 3, too few to read (a percentage is shown from 20): bullish 1 of 2, bearish 1 of 1; of the other sessions, 1 with no lean."), ...(["BULL", "BEAR", "NEUTRAL"] as const).map(headlineTone)]) assert.doesNotMatch(t, /\bbull|\bbear|\blean\b(?!s)/i, t);
  assert.match(none, /^Tone record, not measured yet/);
});

test("the card: levels and bar in one colour set, detail and its request behind the tap, open under the chart", () => {
  const c = read("client/src/components/TickerOutlookCard.tsx"), price = read("client/src/components/chart/ChartPriceCard.tsx");
  const face = c.slice(c.indexOf("function OutlookFaceCard("), c.indexOf("function OutlookDetail("));
  assert.ok(face.indexOf('data-testid="text-headline-direction"') < face.indexOf("<LevelHorizons ") && face.indexOf("<LevelHorizons ") < face.indexOf("<RangeBar ") && face.indexOf("<RangeBar ") < face.indexOf("<CardDetails "));
  assert.doesNotMatch(face, /\/api\/ticker-outlook/, "news, chatter and the option facts are not asked for until Details opens");
  assert.match(c.slice(c.indexOf("function OutlookDetail(")), /"\/api\/ticker-outlook"/);
  assert.match(price, /\{activeChart && \(onTab \? <TickerOutlookCard ticker=\{activeChart\} \/> :/);
});
