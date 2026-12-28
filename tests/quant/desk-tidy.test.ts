// Build L, the desk tidy: what moved behind a tap is all still there, what is on the face is the part that matters.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HIT_FACE_MAX, hitMatters, splitHits } from "../../shared/protocols";
import { tickerProblem } from "../../shared/tickerFlow";
import { magnetSourceLine } from "../../shared/intoClose";
import { CATCHUP_CANDIDATE_MIN, catchupInputs, catchupTotal, catchupTotalLine, constituentNote } from "../../shared/regimeCopy";

import { eventNote } from "../../shared/eventNotes";
import { CARD_WORD_BUDGET, wordCount } from "../../shared/aiContext";
import { computeSqueezeIndicator } from "../../server/playbook";

const read = (f: string) => readFileSync(f, "utf8");
const HOUSE = /\b(buy\w*|sell\w*|take\w*|will|target\w*|bias\w*)\b/i;

test("T4: the crossings that matter are on the face, every other one a tap away, none dropped", () => {
  const h = (levelKey: string, watchedBy: string[] = []) => ({ levelKey, watchedBy });
  for (const k of ["pin", "wallAbove", "flip", "pdh", "pwl", "pmh", "h20", "lAll", "open+pdl"]) assert.equal(hitMatters(h(k)), true, k);
  for (const k of ["open", "qop", "qpc", "pdc", "pp", "r1", "wo", "mo", "orh", "qhi", ""]) assert.equal(hitMatters(h(k)), false, k);
  assert.equal(hitMatters(h("open", ["a rule"])), true, "a rule's level always matters");
  assert.equal(hitMatters({}), false, "an older server sends no key");
  const log = [...Array(20)].map((_, i) => h(i % 3 === 0 ? "pdh" : "open"));
  const { face, rest } = splitHits(log);
  assert.equal(face.length, HIT_FACE_MAX); assert.equal(face.length + rest.length, log.length);
  assert.deepEqual(new Set([...face, ...rest]).size, log.length, "each line once");
  assert.ok(face.every(hitMatters));
  assert.deepEqual(splitHits([h("open")]), { face: [], rest: [h("open")] });
  // Six newer crossings of another ticker cannot push out the one a rule watches.
  const nvda = [...Array(6)].map(() => ({ ...h("pdh"), symbol: "NVDA" })), spx = { ...h("open", ["Sweep under a level and reclaim"]), symbol: "$SPX" };
  const w = splitHits([...nvda, spx]);
  assert.ok(w.face.includes(spx)); assert.equal(w.face.length, HIT_FACE_MAX); assert.deepEqual(w.rest, [nvda[5]]);
  const many = [...Array(8)].map(() => h("open", ["a rule"]));
  assert.deepEqual(splitHits([h("pdh"), ...many]).face, many, "more than six watched: all of them, and nothing else");
  const ui = read("client/src/components/DeskProtocols.tsx");
  assert.match(ui, /hits\.face\.map\(hitLine\)/); assert.match(ui, /<details[^>]*data-testid="desk-level-hits-rest">[\s\S]{0,420}hits\.rest\.map\(hitLine\)/);
});

test("R-S9: a ticker box that cannot be used says why", () => {
  assert.equal(tickerProblem(""), "Type a ticker first, for example NVDA."); assert.equal(tickerProblem("   "), "Type a ticker first, for example NVDA.");
  assert.equal(tickerProblem("", "QQQ"), null, "an empty box stands for the ticker scanned last");
  for (const ok of ["nvda", "SPX", "$SPX", "^GSPC", "BRK.B", "BRK/B", "BTC-USD"]) assert.equal(tickerProblem(ok), null, ok);
  for (const bad of ["!!!", "12", "NV DA", "$", "NVDA!"]) assert.match(tickerProblem(bad)!, /is not a ticker symbol\. Use letters/, bad);
  assert.doesNotMatch(tickerProblem("")! + tickerProblem("?")!, HOUSE);
  const box = read("client/src/components/TickerScanCard.tsx");
  assert.doesNotMatch(box, /disabled=\{!chartSym\}/, "no dead button");
  assert.match(box, /role="status" className="w-full text-\[12px\] text-amber-300" data-testid="ticker-problem"/);
});

test("R-S8: the magnet's Details say it is the ceiling and floor's calculation, and claim a check only when one ran", () => {
  const same = "The close magnet comes from the same calculation as the ceiling and floor on the Today card, strike by strike.";
  assert.equal(magnetSourceLine({ state: "match", contracts: 1240 }, true), `${same} A second, separate calculation of this read agrees (1,240 contracts).`);
  assert.match(magnetSourceLine({ state: "differs", contracts: 9 }, true), /does not agree; the Today card's Details say which level differs\.$/);
  assert.match(magnetSourceLine(null, true), /did not run on this read\.$/);
  assert.doesNotMatch(magnetSourceLine({ state: "match", contracts: 9 }, false), /agrees/, "the saved magnet claims no check of a live read");
  // The fact behind the words: the pin is one of the levels compared.
  assert.match(read("shared/odteMap.ts"), /safeLevelCheck\(\{ pin: pinRow\?\.strike/);
});

test("X8: the catch-up total is the sum of four measured inputs, unchanged, and is off the face", () => {
  // The old formula, written out again as the check.
  const old = (rsi: number | null, dma: number | null, dd: number | null, gap: number) => Math.round(
    (rsi == null ? 0 : rsi <= 30 ? 30 : rsi <= 35 ? 25 : rsi <= 40 ? 18 : rsi <= 45 ? 10 : 0)
    + (dma == null ? 0 : dma <= -5 ? 20 : dma <= -2 ? 15 : dma <= -0.5 ? 8 : 0)
    + (dd == null ? 0 : dd <= -20 ? 25 : dd <= -10 ? 20 : dd <= -5 ? 12 : dd <= -2 ? 5 : 0)
    + (gap >= 15 ? 25 : gap >= 10 ? 20 : gap >= 6 ? 15 : gap >= 3 ? 8 : 0));
  for (const rsi of [null, 25, 30, 32, 35, 38, 40, 45, 46]) for (const dma of [null, -6, -5, -3, -2, -1, -0.5, 0, 3]) for (const dd of [null, -25, -20, -12, -10, -6, -5, -3, -2, 0]) for (const gap of [0, 2.9, 3, 6, 9.9, 10, 15, 22]) {
    const inputs = catchupInputs({ rsi, pctFrom20DMA: dma, pctFrom52WHigh: dd, gapToLeader: gap });
    assert.equal(catchupTotal(inputs), old(rsi, dma, dd, gap), `${rsi} ${dma} ${dd} ${gap}`);
    assert.ok(inputs.every((x) => x.points <= x.max));
  }
  assert.equal(CATCHUP_CANDIDATE_MIN, 55);
  assert.equal(catchupInputs({ rsi: null, pctFrom20DMA: null, pctFrom52WHigh: null, gapToLeader: 0 })[0].value, "not read");
  const note = constituentNote({ role: "laggard", rank: 9, of: 9, rocPct: -4, rsi: 33, pctFrom20DMA: -3, pctFrom52WHigh: -12, gapToLeader: 9, catchupScore: 75, catchupCandidate: true } as never, "1M" as never);
  assert.match(note, /^Catch-up candidate\. /); assert.doesNotMatch(note, /of 100/);
  const panel = read("client/src/components/RegimePanel.tsx");
  assert.doesNotMatch(panel, /catchupScore\}\/100/); assert.match(panel, /\{catchupTotalLine\(c\.catchupScore\)\}/);
  assert.match(catchupTotalLine(55), /^Total 55 of 100: a catch-up candidate, from 55\. /); assert.match(catchupTotalLine(54), /^Total 54 of 100: under the 55 /);
  assert.match(panel, /not sent by the server/);
  // On every laggard's row, whatever its score or place, and in the strip.
  assert.match(panel, /\{tone === "laggard" && <CatchupPoints c=\{c\}/); assert.match(panel, /<CatchupPoints c=\{p\} testId=\{`catchup-points-/);
  const now = read("client/src/components/RegimePredictPanel.tsx");
  assert.doesNotMatch(now, /badge-regime-confidence|\/100</);
  assert.ok(now.indexOf('data-testid="regime-scores"') > now.indexOf("{showWhy && ("), "the scores are inside Why");
  assert.match(now, /Scores for all \{data\.candidates\.length\} regimes[^\n]*\{data\.candidates\.map\(/, "every regime's score is listed, not three of them");
  assert.doesNotMatch(now, /together make 100/);
  assert.equal(now.split('data-testid="regime-scores"').length, 2, "one scores paragraph, not two");
});

test("the sizer's inputs and result use none of the house's banned words", () => {
  const ui = read("client/src/components/PositionSizer.tsx");
  for (const m of ui.matchAll(/<span className="text-xs text-muted-foreground">([^<]+)<\/span>/g)) assert.doesNotMatch(m[1], HOUSE, m[1]);
  assert.match(ui, /first level \+\{r\.expectedPayoffPct\}%/);
});

test("X14, T2: inputs with working values are folded, all of them still there", () => {
  const s = read("client/src/components/PositionSizer.tsx"), more = s.indexOf('data-testid="sizer-more-inputs"');
  const at = (id: string) => { const i = s.indexOf(`data-testid="input-${id}"`); assert.ok(i > 0, id); return i; };
  for (const id of ["account-size", "max-risk-pct", "entry-price", "stop-price", "product", "fee-per-contract"]) assert.ok(at(id) < more, `${id} on the face`);
  for (const id of ["grade-score", "target-pct", "kelly-fraction", "spread", "gap-pct", "hold-min"]) assert.ok(at(id) > more && at(id) < s.indexOf("</details>", more), `${id} behind the tap`);
  const c = read("client/src/components/CryptoPanel.tsx"), box = c.indexOf('data-testid="crypto-autopsy-box"');
  assert.ok(box > 0 && c.indexOf('placeholder="token contract address"') > box && c.indexOf('data-testid="crypto-autopsy-body"') > c.indexOf("</details>", box), "the address box folds, a result does not");
});

test("R-X3: the 0DTE map's settle record, units and notes are one tap away, whole", () => {
  const s = read("client/src/components/OdteMapCard.tsx"), a = s.indexOf('data-testid="odte-map-record"'), z = s.indexOf("plan as text</summary>");
  assert.ok(a > 0 && a < z);
  for (const t of ['data-testid="odte-map-ledger"', 'data-testid="odte-map-ledger-earlier"', 'data-testid="odte-map-ledger-unavailable"', 'data-testid="odte-map-zones-note"', "labelled and largest shown"]) { const i = s.indexOf(t); assert.ok(i > a && i < z, t); assert.equal(s.split(t).length, 2, `${t} once`); }
  assert.match(s, /settle record\{ledger\.data \? ` · \$\{ledger\.data\.tally\.days\}/, "the closed line keeps the count of days");
});

test("the playbook's labels and names have room, and the Cosmos card keeps its footer row in every state", () => {
  const d = read("client/src/components/TradeDesk.tsx");
  assert.match(d, /className="w-\[60px\] flex-shrink-0 font-mono/); assert.match(d, /mb-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-1/);
  const c = read("client/src/components/CosmosPanel.tsx");
  assert.match(c, /data-testid="cosmos-outlook-footer"/); assert.doesNotMatch(c, /\{!claudeAvailable && !gptAvailable && \(/);
});

test("T1: the squeeze lines say what was read; a hedging claim is the model's and follows the gamma sign; the points do not move", () => {
  const run = (regime: string, o: Record<string, unknown> = {}) => computeSqueezeIndicator({ spot: 690, gamma: { callWall: 697, putWall: 685, regime, totalGex: regime === "negative" ? -2e9 : 2e9, zeroGamma: 684, pcrOi: 1 }, term: { ratio9dOver30d: 1.08 }, vix: { value: 27, changePct: 6 }, vvix: { value: 130 }, skew: { value: 160 }, ...o } as never);
  const pos = run("positive"), neg = run("negative"), flat = run("neutral");
  const line = (x: typeof pos, re: RegExp) => x.conditions.find((c) => re.test(c.text))!;
  assert.match(line(pos, /call wall/).text, /leans against a rise$/); assert.match(line(neg, /call wall/).text, /the heaviest call-side strike$/);
  assert.match(line(neg, /put wall/).text, /leans with a fall$/); assert.match(line(pos, /put wall/).text, /the heaviest put-side strike$/);
  assert.equal(line(pos, /^VIX /).text, "VIX 27.0, up 6.0% today"); assert.match(line(neg, /^VIX /).text, /; in the model, negative gamma adds to moves$/);
  assert.equal(line(run("positive", { vix: { value: 14, changePct: -4 } }), /^VIX /).text, "VIX 14.0, down 4.0% today");
  // Points as before the rewording: walls 25 and 25, gamma 10 up or 20 down, flip side 5, term 15, VIX 12, SKEW 6, VVIX 5.
  assert.deepEqual([pos.score, neg.score, flat.score], [40 - 63, 30 - 83, 30 - 63]);
  for (const x of [pos, neg, flat]) for (const c of x.conditions) {
    assert.doesNotMatch(c.text, /forced|likely|fuel|supportive|re-leverag|expects|imminent|—/, c.text); assert.doesNotMatch(c.text, HOUSE, c.text);
    if (/hedging|gamma adds/.test(c.text)) assert.match(c.text, /in the model|modelled/, c.text);
  }
  const pb = read("server/playbook.ts");
  assert.doesNotMatch(pb, /imminent|slow build|skew \(\$\{squeeze\.timeHorizon/, "no unmeasured time span on the playbook's face");
  assert.match(read("client/src/components/TradeDesk.tsx"), /Hand-set span for this many points: \{squeeze\.timeHorizon\}\. Nobody has measured it\./);
});

test("R-X3, News: an event's note says what the release is, never how the market moves; notes and sources are a tap away", () => {
  const n = (kind: string, title: string) => eventNote({ kind, title });
  const all: Array<[string, string]> = [["ECON", "CPI m/m"], ["ECON", "Core PPI (MoM)"], ["ECON", "Core PCE Price Index"], ["ECON", "Nonfarm Payrolls"], ["ECON", "Unemployment Rate"], ["ECON", "Initial Jobless Claims"], ["ECON", "JOLTS Job Openings"], ["ECON", "ISM Manufacturing PMI"], ["ECON", "Retail Sales"], ["ECON", "GDP (QoQ)"], ["ECON", "Atlanta Fed GDPNow"], ["ECON", "Housing Starts"], ["ECON", "Michigan Consumer Sentiment"], ["ECON", "Philly Fed Manufacturing Index"], ["ECON", "Durable Goods Orders"], ["FED", "FOMC Rate Decision"], ["FED", "FOMC Minutes"], ["FED", "Powell speaks"], ["TREASURY", "10-Year Note Auction"], ["TREASURY", "13-Week Bill Auction"], ["OPEX", "Monthly Options Expiration (OPEX)"], ["VIX_EXP", "VIX Monthly Expiration (SOQ Print)"], ["WITCH", "Triple Witching"]];
  for (const [k, t] of all) {
    const s = n(k, t); assert.ok(s, t);
    assert.doesNotMatch(s!, HOUSE, t); assert.ok(wordCount(s!) <= CARD_WORD_BUDGET, `${t}: ${wordCount(s!)}`);
    assert.doesNotMatch(s!, /risk-on|risk-off|rally|hawkish|dovish|rips|crush|\bodds\b|yields up/i, t);
  }
  assert.match(n("ECON", "Atlanta Fed GDPNow")!, /not the official GDP/); assert.match(n("ECON", "Philly Fed Manufacturing Index")!, /not a national figure/);
  assert.match(n("TREASURY", "13-Week Bill Auction")!, /within a year/); assert.match(n("TREASURY", "10-Year Note Auction")!, /longer Treasury debt/);
  assert.equal(n("EARNINGS", "NVDA earnings"), null); assert.equal(n("ECON", "Something else"), null);
  // Real titles that a loose match used to describe wrongly.
  const says: Array<[string, RegExp]> = [
    ["ADP Nonfarm Employment Change", /private company's estimate.*not the government's/], ["Nonfarm Productivity (QoQ)", /for each hour worked/], ["Productivity and Costs, Third Quarter 2026", /for each hour worked/], ["Unit Labor Costs (QoQ)", /each unit/],
    ["GDP Price Index (QoQ)", /prices.*not a growth figure/], ["Dallas Fed PCE", /inflation measure the Dallas Fed/], ["NAHB Housing Market Index", /survey of home builders/], ["Continuing Jobless Claims", /still receiving/], ["Initial Jobless Claims", /first time/],
    ["Employment Situation", /monthly jobs report/], ["Employment Situation for December 2026", /monthly jobs report/], ["Dec Jobs Report (NFP)", /monthly jobs report/], ["Nonfarm Payrolls", /paid jobs/], ["Average Hourly Earnings (MoM)", /pay per hour/],
    ["Gross Domestic Product, 3rd Quarter 2026", /everything the economy produced/], ["Gross Domestic Product (Advance Estimate), 3rd Quarter 2026", /everything the economy produced/], ["GDP (Third Estimate), Industries, Corporate Profits, State GDP, and State Personal Income, 4th Quarter 2026", /everything the economy produced/],
    ["Personal Income and Outlays, November 2026", /income and spending/], ["Personal Spending (MoM)", /spent/], ["Core PCE Price Index (MoM)", /PCE price index/], ["CPI Release (CPI)", /Consumer Price Index/], ["Producer Price Index for December 2026", /producers/],
    ["U.S. Import and Export Price Indexes for December 2026", /brought into the country/], ["Job Openings and Labor Turnover Survey for November 2026", /Job openings/], ["U.S. International Trade in Goods and Services, November 2026", /sent abroad/],
    ["NY Empire State Manufacturing Index", /own part of the country/], ["Philadelphia Fed Manufacturing Index", /own part of the country/], ["Michigan 1-Year Inflation Expectations", /households expect/], ["NY Fed 1-Year Consumer Inflation Expectations", /households expect/],
    ["Fed Interest Rate Decision", /2:00 PM ET/], ["FOMC Meeting Minutes", /written account/], ["3-Month Bill Auction", /within a year/], ["Existing Home Sales", /sale closes/], ["New Home Sales", /contract is signed/],
  ];
  for (const [t, re] of says) { const s = n("ECON", t); assert.match(s ?? "none", re, t); assert.doesNotMatch(s!, HOUSE, t); assert.ok(wordCount(s!) <= CARD_WORD_BUDGET, t); }
  // Not sure, so nothing is said.
  for (const t of ["GDP by State", "Gross Domestic Product by State and Personal Income by State, 3rd Quarter 2026", "Personal Income by State", "Gross Domestic Product for Guam, 2025", "State Employment and Unemployment for November 2026", "New York Fed PCE Nowcast", "Cleveland CPI (MoM)", "St. Louis Fed CPI", "Chicago Fed National Activity", "ISM Manufacturing Prices", "ISM Manufacturing Employment", "Philly Fed Employment", "Private Nonfarm Payrolls", "U6 Unemployment Rate", "FOMC Economic Projections", "MBA Mortgage Applications (WoW)", "Business Inventories (MoM)", "Baker Hughes Oil Rig Count"]) assert.equal(n("ECON", t), null, t);
  const frn = n("TREASURY", "2-Year FRN Auction (reopening) · $28B")!, tips = n("TREASURY", "10-Year TIPS Auction · $19B")!;
  assert.match(frn, /13-week bill rate.*discount margin/); assert.doesNotMatch(frn, /its yield/); assert.match(tips, /consumer prices/);
  for (const s of [frn, tips, n("TREASURY", "42-Day CMB Auction · $60B")!, n("TREASURY", "10-Year Note Auction · $39B")!]) { assert.doesNotMatch(s, HOUSE); assert.ok(wordCount(s) <= CARD_WORD_BUDGET, `${wordCount(s)} ${s}`); }
  assert.match(n("TREASURY", "10-Year Note Auction · $39B")!, /indirect bidders/);
  const ui = read("client/src/components/NewsPanel.tsx");
  assert.doesNotMatch(ui, /Market Impact|rate-limited|analyzing the tape/);
  for (const id of ["news-alpha", "news-filings", "news-earnings"]) assert.ok(ui.includes(`<CardDetails id="${id}"`), id);
  assert.match(ui, /if \(isError \|\| !data \|\| [^\n]*!data\.source\)\) \{\s*return <span[^>]*>not read<\/span>/, "a failed implied-move read says so");
  // The note's tap is beside the link, not inside it.
  assert.match(ui, /<\/a>\s*\{\/\*[^\n]*\*\/\}\s*\{bio && \(\s*<details/);
});
