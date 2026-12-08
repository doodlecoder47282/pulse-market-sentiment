// The Regime tab's Leaders · Laggards · Catch-up card in plain words (owner, 2026-12-07): shared/regimeCopy.ts.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RSI_CLAUSE, catchUpBadge, cohortDescription, constituentNote, regimeWindowShort, regimeWindowWords } from "../../shared/regimeCopy";

const JARGON = /20DMA|52W|\bpp\b|leadership name|over window|factor money|parked|where the bid is|oversold|Mid-pack|Rank #/;
const TRADE_WORD = /\b(buy|sell|buys|sells|buying|selling)\b/i;

test("the badge counts catch-up candidates and never says buy", () => {
  assert.equal(catchUpBadge(1), "1 catch-up");
  assert.equal(catchUpBadge(3), "3 catch-up");
  const panel = readFileSync(new URL("../../client/src/components/RegimePanel.tsx", import.meta.url), "utf8");
  assert.ok(!/\{catchupCount\} buy/.test(panel), "the old badge is gone");
  assert.match(panel, /\{catchUpBadge\(catchupCount\)\}/);
});

test("the window is named in full", () => {
  assert.equal(regimeWindowWords("w4"), "the last 4 weeks (20 trading days)");
  assert.equal(regimeWindowWords("w13"), "the last 13 weeks (65 trading days)");
  assert.equal(regimeWindowWords("w52"), "the last 52 weeks (252 trading days)");
  // The trading days are given once, in the group's description; the line under each fund uses the short form.
  assert.equal(regimeWindowShort("w4"), "the last 4 weeks");
  assert.equal(regimeWindowShort("w13"), "the last 13 weeks");
  assert.equal(regimeWindowShort("w52"), "the last 52 weeks");
});

test("a leader's line: its rank out of how many, its return over a named window, and RSI in words", () => {
  const s = constituentNote({ role: "leader", rank: 1, of: 10, rocPct: 5.04, rsi: 57.2, pctFrom20DMA: 1.2, pctFrom52WHigh: -0.4 }, "w4");
  assert.equal(s, "Ranked 1 of 10 in this group: +5.0% over the last 4 weeks. RSI 57 (mid-range).");
  assert.match(constituentNote({ role: "leader", rank: 2, of: 7, rocPct: 9, rsi: 74, pctFrom20DMA: null, pctFrom52WHigh: null }, "w13"), /RSI 74 \(stretched higher\)\.$/);
  assert.equal(constituentNote({ role: "leader", rank: 1, of: 7, rocPct: -1.26, rsi: null, pctFrom20DMA: null, pctFrom52WHigh: null }, "w52"), "Ranked 1 of 7 in this group: -1.3% over the last 52 weeks.");
  assert.equal(constituentNote({ role: "mid", rank: 4, of: 10, rocPct: 1.5, rsi: 50, pctFrom20DMA: 0, pctFrom52WHigh: 0 }, "w4"), "Middle of the group: +1.5% over the last 4 weeks.");
});

test("the RSI word follows the number as printed", () => {
  const at = (rsi: number) => constituentNote({ role: "leader", rank: 1, of: 7, rocPct: 1, rsi, pctFrom20DMA: null, pctFrom52WHigh: null }, "w4");
  assert.match(at(69.6), /RSI 70 \(stretched higher\)\.$/);
  assert.match(at(69.4), /RSI 69 \(mid-range\)\.$/);
  assert.match(at(35.4), /RSI 35 \(stretched lower\)\.$/);
  assert.match(at(35.6), /RSI 36 \(mid-range\)\.$/);
});

test("a laggard's line spells out every measure", () => {
  const s = constituentNote({ role: "laggard", rank: 10, of: 10, rocPct: -1.6, rsi: 31.4, pctFrom20DMA: -3.21, pctFrom52WHigh: -12.44, gapToLeader: 6.63, catchupScore: 62, catchupCandidate: true }, "w4");
  assert.equal(s, "Catch-up candidate, score 62 of 100. RSI 31 (stretched lower) · 3.2% under its 20-day average · 12.4% under its 52-week high · 6.6 points behind the leader over the last 4 weeks.");
  const t = constituentNote({ role: "laggard", rank: 9, of: 10, rocPct: 0.2, rsi: 48, pctFrom20DMA: 0.8, pctFrom52WHigh: 0, gapToLeader: 4.8, catchupScore: 8, catchupCandidate: false }, "w13");
  assert.equal(t, "Laggard, score 8 of 100. RSI 48 (mid-range) · 0.8% over its 20-day average · at its 52-week high · 4.8 points behind the leader over the last 13 weeks.");
});

test("no line carries shorthand, a trade instruction, or a claim about who is trading", () => {
  const lines = [
    cohortDescription("Growth, value and sector funds", "w4"), RSI_CLAUSE,
    constituentNote({ role: "leader", rank: 1, of: 10, rocPct: 5, rsi: 57, pctFrom20DMA: 1, pctFrom52WHigh: -1 }, "w4"),
    constituentNote({ role: "mid", rank: 5, of: 10, rocPct: 5, rsi: 57, pctFrom20DMA: 1, pctFrom52WHigh: -1 }, "w4"),
    constituentNote({ role: "laggard", rank: 10, of: 10, rocPct: -5, rsi: 30, pctFrom20DMA: -4, pctFrom52WHigh: -15, gapToLeader: 10, catchupScore: 80, catchupCandidate: true }, "w4"),
  ];
  for (const l of lines) {
    assert.ok(!JARGON.test(l), l);
    assert.ok(!TRADE_WORD.test(l), l);
    assert.ok(!/—/.test(l), "no em dash: " + l);
  }
  const d = cohortDescription("The 11 SPDR sector funds", "w13");
  assert.match(d, /^The 11 SPDR sector funds, ranked by return over the last 13 weeks \(65 trading days\)\./);
  assert.match(d, /20-day average/);
  assert.match(d, /52-week high/);
  assert.match(d, /hand-set and has not been checked against what followed/);
  assert.match(d, /RSI is a 0 to 100 gauge/);
});

test("the server builds these lines from the shared words and keeps none of the old ones", () => {
  const src = readFileSync(new URL("../../server/regime.ts", import.meta.url), "utf8");
  assert.match(src, /constituentNote\(\{ \.\.\.r, of: n \}, window\)/);
  assert.match(src, /constituentNote\(\{ \.\.\.r, of: n, gapToLeader: gap \}, window\)/);
  assert.match(src, /cohortDescription\(cohort\.description, window\)/);
  for (const old of ["leadership name", "factor money is parked", "catch-up buy candidates", "vs 20DMA`", "from 52W high`", "gap to leader ${", "where the bid is"]) assert.ok(!src.includes(old), old);
  const panel = readFileSync(new URL("../../client/src/components/RegimePanel.tsx", import.meta.url), "utf8");
  assert.ok(!/below 20DMA/.test(panel));
  // The empty catch-up list in plain words (review, 2026-12-07).
  assert.ok(panel.includes("No lagging fund is far enough behind the leader and stretched far enough down to flag right now."));
  assert.ok(!panel.includes("meets the gap and oversold rules"));
  assert.ok(!/: "0";/.test(panel.split("const dirSign")[1].split("\n")[0]), "a balanced axis prints its sign, not a 0 in the sign's place");
});
