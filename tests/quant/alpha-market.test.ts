// The Alpha run's market read (N1) and the News calendar's first lines (N3). Pure builders, worked by hand.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { alphaDetailLines, alphaFaceText, alphaMarketText, buildAlphaMarket, type AlphaMarketInput } from "../../shared/alphaMarket";
import { nextEvents, stillAhead, untilLabel } from "../../shared/newsCalendar";
import { earningsEndsAt, formatEtDateLabel, treasuryAuctionEvents } from "../../server/news";
import { CARD_WORD_BUDGET, wordCount } from "../../shared/aiContext";
import { marketStateFace, STRIP_LABELS } from "../../shared/stripRead";
import { composeAlphaEmail } from "../../server/alphaEmailComposer";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const AT = Date.parse("2026-12-28T16:00:00Z");
const inputs = { vix9d: 13, vix: 14.2, vix3m: 17, vixChangePct: -0.4, termState: "contango", gexRegime: "long_gamma", gexShare: 0.22, gexTrend: "flat" };
const map = (o: Record<string, unknown> = {}) => ({ symbol: "$SPX", spot: 6872.4, expiry: "2026-12-28", dataState: "ok", reason: null, chainAsOfMs: AT, session: { state: "intraday" }, band: { atSpot: "long" }, range: { straddle: 32, low: 6840, high: 6904 }, landmarks: { pin: 6875, wallAbove: 6900, magnetBelow: 6850, flip: 6838.2 }, ...o });
const week = map({ expiry: "2026-12-31", landmarks: { pin: 6875, wallAbove: 6950, magnetBelow: 6800, flip: 6820 } });
const rec = (sessions: number) => ({ state: "ok", reason: null, current: { measure: "m", rows: ["Ceiling: reached 3 times, 2 held, 1 broke"], caution: null, record: { sessions, firstSession: "2026-12-08", lastSession: "2026-12-24" } } });
const input = (o: Partial<AlphaMarketInput> = {}) => ({ state: { ok: true, body: { regime: "pinning", inputs, asOf: AT } }, today: { ok: true, body: map() }, week: { ok: true, body: week }, record: { ok: true, body: rec(12) }, ...o }) as AlphaMarketInput;
const HOUSE = /\b(buy|sell|take|will|target|bias)(s|ing|ed)?\b/i;

test("the label is the strip's own, and the levels are the option map's, for today and for the week", () => {
  const m = buildAlphaMarket(input());
  assert.equal(m.label, marketStateFace({ data: { regime: "pinning", inputs } as any }).label);
  assert.deepEqual(m.sets.map((s) => [s.title, s.expiry, ...s.levels.map((l) => `${l.name} ${l.value}`), s.recordShort]), [
    ["Today", "Dec 28, 2026", "Ceiling 6,900", "Turning point 6,838", "Floor 6,850", "record: 12 sessions"],
    ["This week", "Dec 31, 2026", "Ceiling 6,950", "Turning point 6,820", "Floor 6,800", "record on Models"],
  ]);
  const text = alphaMarketText(m);
  assert.match(text, /If SPX falls below 6,838, the option map switches/);
  assert.match(text, /n=12\), Dec 8, 2026 to Dec 24, 2026/);
  assert.match(text, /The week's levels are saved once for each week.* The counts are in the weekly record on the Models tab\./);
  assert.match(text, /read 11:00 AM Eastern, Monday, December 28, 2026/);
});

test("what did not come back is not read with the reason, and no level stands in", () => {
  const m = buildAlphaMarket(input({ state: { ok: false, why: "timeout" }, today: { ok: false, why: "Schwab is not connected." }, week: { ok: true, body: map({ dataState: "no_gex", reason: "no priced gamma" }) as any }, record: { ok: true, body: rec(0) as any } }));
  assert.equal(m.label, "Not read");
  assert.deepEqual(m.sets.map((s) => [s.state, s.levels.length, s.path.length, s.note]), [["not_read", 0, 0, "Schwab is not connected"], ["not_read", 0, 0, "no priced gamma"]]);
  assert.match(alphaDetailLines(m).join("\n"), /Today: not read, Schwab is not connected\./);
  assert.equal(buildAlphaMarket(input({ record: { ok: true, body: rec(0) as any } })).sets[0].recordShort, "no record yet");
  assert.equal(buildAlphaMarket(input({ record: { ok: false, why: "x" } })).sets[0].recordShort, "record not read");
});

test("a pin in the place of a missing ceiling is named the close magnet, as in the one table; the same expiry is said once", () => {
  const m = buildAlphaMarket(input({ today: { ok: true, body: map({ landmarks: { pin: 6875, wallAbove: null, magnetBelow: null, flip: null } }) as any }, week: { ok: true, body: map({ sameAsNearest: true }) as any } }));
  assert.deepEqual(m.sets[0].levels, [{ name: "Close magnet", value: "6,875" }, { name: "Turning point", value: "none" }, { name: "Floor", value: "none" }]);
  assert.equal(m.sets[1].state, "same");
});

test("40 words on the face in every state, and no house word anywhere", () => {
  for (const regime of Object.keys(STRIP_LABELS)) for (const today of [map(), map({ landmarks: { pin: 6875, wallAbove: null, magnetBelow: 6850, flip: null } })]) for (const r of [rec(0), rec(1), rec(250)]) {
    const m = buildAlphaMarket(input({ state: { ok: true, body: { regime, inputs } as any }, today: { ok: true, body: today as any }, record: { ok: true, body: r as any } }));
    const n = wordCount(alphaFaceText(m).join(" "));
    assert.ok(n <= CARD_WORD_BUDGET, `${n} words: ${alphaFaceText(m).join(" | ")}`);
    assert.doesNotMatch(alphaMarketText(m), HOUSE);
  }
});

test("the email leads with that read and carries no second set of levels, no path odds and no trade section", () => {
  const { body } = composeAlphaEmail({ structured: null, provider: "none", deterministic: "x", fusion: { market: buildAlphaMarket(input()), baseline: { verdict: "lean bull", paths: { bull: { probability: 0.4, targetLow: 1, targetHigh: 2 } } } } as any });
  assert.match(body, /MARKET READ[^\n]*\nMarket state: Quiet, hedging absorbs moves/);
  assert.doesNotMatch(body, /callWall|putWall|0Γ|3-PATH|40%|R:R|TRADE IDEAS|hit rate/i);
  const f = read("server/alphaFusion.ts");
  assert.doesNotMatch(f, /callWall|putWall|flipLevel|directionalHitRate|action=/);
  assert.match(f, /ask<MarketStateReply>\("\/api\/regime\/headline"\)/);
  assert.match(f, /\/api\/odte\/map\?symbol=%24SPX&expiry=week/);
  assert.match(read("server/routes.ts"), /internalRoute\("\/api\/regime\/headline"/);
  assert.match(read("server/routes.ts"), /market: fusionCtx\?\.market \?\? null/);
});

test("the face says the levels are SPX's, and an email whose market read is missing says so", () => {
  assert.match(alphaFaceText(buildAlphaMarket(input()))[1], /^SPX today Dec 28, 2026: Ceiling 6,900/);
  assert.match(composeAlphaEmail({ structured: null, provider: "none", fusion: null } as any).body, /MARKET READ[^\n]*\nNot read: the market state/);
  assert.match(read("server/alphaFusion.ts"), /Promise\.race\(\[record\(\), late\]\)/, "the record has a time limit too");
});

test("an event with no clock time says so and stays until its New York day is over", () => {
  const at = (iso: string) => Date.parse(iso) / 1000;
  // Earnings on January 7, 2027 with no time given, placed at 4:30 PM; it is 11:30 PM in New York that day.
  const e = { id: "e", title: "STZ Q3 Earnings", when: at("2027-01-07T21:30:00Z"), whenLabel: formatEtDateLabel(at("2027-01-07T21:30:00Z")), importance: "HIGH" as const, timeExact: false };
  assert.equal(e.whenLabel, "Thu, Jan 7, 2027 (time not given)");
  assert.equal(formatEtDateLabel(e.when, "after the close"), "Thu, Jan 7, 2027, after the close (time not given)");
  const late = at("2027-01-08T04:30:00Z"), next = at("2027-01-08T05:01:00Z");
  assert.equal(stillAhead(e, late), true); assert.equal(stillAhead(e, next), false);
  assert.deepEqual(nextEvents([e], late).map((r) => r.id), ["e"]);
  assert.equal(untilLabel(e, late), "today"); assert.equal(untilLabel(e, at("2027-01-06T15:00:00Z")), "tomorrow"); assert.equal(untilLabel(e, next), "(past)");
  assert.equal(stillAhead({ when: e.when, timeExact: true }, late), false, "a clock time that has passed is past");
  const n = read("server/news.ts");
  assert.match(n, /whenLabel: formatEtDateLabel\(when, r\.timing === "BMO"/);
  assert.match(n, /e\.when < cutoff && !stillAhead\(e, now\)/);
});

test("a row with a known end leaves the face then: an auction at its close, before the open at the open", () => {
  const at = (iso: string) => Date.parse(iso) / 1000;
  // A 7-year note on December 29, 2026: 1:00 PM in New York is 18:00 UTC.
  const [note] = treasuryAuctionEvents([{ cusip: "x", securityType: "Note", securityTerm: "7-Year", auctionDate: "2026-12-29", offeringUsd: 44e9, reopening: false, issueDate: null }]);
  assert.equal(note.timeExact, false); assert.equal(note.endsAt, at("2026-12-29T18:00:00Z"));
  assert.deepEqual(nextEvents([note], at("2026-12-29T17:59:00Z")).length, 1); assert.deepEqual(nextEvents([note], at("2026-12-29T18:00:00Z")), []);
  assert.equal(untilLabel(note, at("2026-12-29T15:00:00Z")), "in 3h"); assert.equal(untilLabel(note, at("2026-12-29T18:01:00Z")), "(past)");
  // Before the open, placed at 7:30 AM: ahead until 9:30 AM (14:30 UTC).
  const bmo = { when: at("2026-12-29T12:30:00Z"), timeExact: false, endsAt: earningsEndsAt("2026-12-29", "BMO") };
  assert.equal(stillAhead(bmo, at("2026-12-29T14:29:00Z")), true); assert.equal(untilLabel(bmo, at("2026-12-29T14:29:00Z")), "today");
  assert.equal(stillAhead(bmo, at("2026-12-29T14:30:00Z")), false); assert.equal(untilLabel(bmo, at("2026-12-29T14:30:00Z")), "(past)");
  assert.equal(earningsEndsAt("2026-12-29", "DMH"), at("2026-12-29T21:00:00Z"));
  assert.equal(earningsEndsAt("2026-12-29", "AMC"), undefined); assert.equal(earningsEndsAt("2026-12-29", null), undefined, "no time given: the whole day");
  assert.match(read("client/src/components/NewsPanel.tsx"), /nextEvents\(events, Math\.max\(asOf, clock \/ 1000\)\)/);
});

test("the calendar is the first and open part of News, and what is next leads it within 40 words", () => {
  const p = read("client/src/components/NewsPanel.tsx");
  assert.match(p, /<Tabs defaultValue="calendar"/);
  assert.ok(p.indexOf('value="calendar" className="gap') < p.indexOf('value="feed" className="gap'));
  const D = 86_400, t0 = AT / 1000;
  const e = (id: string, days: number, importance: "HIGH" | "MED" | "LOW", title = "Initial Jobless Claims") => ({ id, title, when: t0 + days * D, whenLabel: "Wed, Dec 30, 2026, 8:30 AM ET", importance });
  const list = [e("past", -1, "HIGH"), e("low", 1, "LOW"), e("m1", 1, "MED"), e("m2", 2, "MED"), e("m3", 3, "MED"), e("m4", 4, "MED"), e("m5", 5, "MED"), e("jobs", 11, "HIGH", "Employment Situation for December 2026"), e("far", 60, "HIGH")];
  const rows = nextEvents(list, t0);
  assert.equal(rows.at(-1)!.id, "jobs", "a high release inside two weeks is never crowded off");
  assert.deepEqual(rows.map((r) => r.id).slice(0, 2), ["m1", "m2"]);
  assert.ok(!rows.some((r) => ["past", "low", "far"].includes(r.id)));
  const long = Array.from({ length: 6 }, (_, i) => e(`x${i}`, i + 1, "HIGH", "Gross Domestic Product Third Estimate Corporate Profits Revised Third Quarter and Annual Update"));
  assert.ok(wordCount(`Next events ${nextEvents(long, t0).map((r) => `${r.title} ${r.when}`).join(" ")}`) <= CARD_WORD_BUDGET);
  assert.deepEqual(nextEvents([], t0), []);
});
