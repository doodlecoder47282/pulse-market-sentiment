// Per-ticker unusual option activity as scannable rows (owner request, 2026-12-01).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { tickerFlowRows, flowMoney } from "../../shared/tickerFlow.ts";

const c = (type: "C" | "P", strike: number, notional: number, o: Partial<{ volume: number; openInterest: number; isNewStrike: boolean; tag: string; expiration: string; dte: number }> = {}) =>
  ({ type, strike, expiration: "2026-12-04", dte: 3, volume: 5221, openInterest: 1000, volOiRatio: 5.2, isNewStrike: false, notional, ...o });

test("rows are the largest by dollars, with facts only", () => {
  const r = tickerFlowRows([c("P", 83, 397_000), c("C", 93, 1_230_000, { tag: "AT_ASK" }), c("P", 92, 242_000, { openInterest: 0, isNewStrike: true }), c("C", 95, 0)], 2);
  assert.deepEqual(r.rows.map((x) => [x.type, x.strike, x.expiry, x.dollars]), [["C", 93, "Dec 4, 2026", 1_230_000], ["P", 83, "Dec 4, 2026", 397_000]]);
  assert.equal(r.rows[0].against, "5.2x open interest");
  assert.equal(r.rows[0].lastTrade, "last trade at the ask");
  assert.equal(r.rows[1].lastTrade, null);
  assert.equal(r.leftOut, 1); assert.equal(r.calls, 1); assert.equal(r.puts, 2);
  const all = tickerFlowRows([c("P", 92, 242_000, { openInterest: 0, isNewStrike: true })]);
  assert.equal(all.rows[0].against, "no open interest before this session", "never a made-up ratio for a strike with no open interest");
  assert.deepEqual(tickerFlowRows(null).rows, []);
  assert.deepEqual(tickerFlowRows([c("C", 95, NaN)]).rows, []);
});

test("money", () => {
  assert.deepEqual([397_000, 1_230_000, 21_660_000, 950, 2_400_000_000].map(flowMoney), ["$397K", "$1.23M", "$21.66M", "$950", "$2.40B"]);
});

test("the card states what the chain cannot say and never calls a row bullish, bearish, a sweep, or bought", () => {
  const card = readFileSync(new URL("../../client/src/components/TickerFlowCard.tsx", import.meta.url), "utf8");
  assert.match(card, /It does not say whether the contracts were bought or sold, whether it was one large order or many small ones, or who traded\./);
  assert.ok(!/BULL|BEAR|bullish|bearish|sweep|smart money|institution|\.sentiment/i.test(card.replace(/whether it was one large order[^.]*\./, "")), "no direction and no trader claim");
  const lib = readFileSync(new URL("../../shared/tickerFlow.ts", import.meta.url), "utf8");
  assert.ok(!/sentiment:/.test(lib), "the scanner's sentiment field is not carried into the rows");
});

test("one ticker box drives the three cards; each card still works alone", () => {
  const r = (f: string) => readFileSync(new URL(`../../client/src/${f}`, import.meta.url), "utf8");
  const desk = r("components/TickerDesk.tsx");
  for (const c of ["<TickerHeatmapCard symbol={symbol} />", "<TickerFlowCard symbol={symbol} />", "<OffExchangeCard symbol={symbol} />"]) assert.ok(desk.includes(c), c);
  assert.ok(desk.indexOf("<TickerHeatmapCard") < desk.indexOf("<TickerFlowCard") && desk.indexOf("<TickerFlowCard") < desk.indexOf("<OffExchangeCard"));
  assert.match(desk, /const clean = tickerSpelling;/, "what is typed is cleaned and spelled one way before it is used or saved");
  for (const f of ["components/TickerHeatmapCard.tsx", "components/OffExchangeCard.tsx"]) {
    const c = r(f);
    assert.match(c, /const symbol = controlled \?\? own;/);
    assert.match(c, /\{controlled == null && <form /, "no second ticker box when the desk owns the ticker");
  }
  const d = r("pages/dashboard.tsx");
  assert.equal(d.split("<TickerDesk />").length - 1, 1);
  assert.ok(!/<OffExchangeCard \/>|<TickerHeatmapCard \/>/.test(d), "the cards are not also rendered on their own");
});

test("one spelling of a ticker for all three cards", async () => {
  const { tickerSpelling } = await import("../../shared/tickerFlow.ts");
  assert.deepEqual(["spy", " nvda ", "SPX", "$SPX", "BRK.B", "BRK-B", "BRK/B", "vix", "", "a;b<c>"].map(tickerSpelling), ["SPY", "NVDA", "$SPX", "$SPX", "BRK/B", "BRK/B", "BRK/B", "$VIX", "", "ABC"]);
});

test("the flow card says what the dollars are, when the quote was read, and passes on a stale-scan note", () => {
  const card = readFileSync(new URL("../../client/src/components/TickerFlowCard.tsx", import.meta.url), "utf8");
  assert.match(card, /Dollars are contracts traded × 100 shares × the option's mark\./);
  assert.match(card, /compares the last trade's price with the bid and ask at the time of this read; the quote may have moved since that trade/);
  assert.match(card, /\{d\?\.note && !unavailable && v && v\.rows\.length > 0 && <p className="text-xs text-amber-300" data-testid="ticker-flow-note">/);
  assert.match(card, /expiring within \{FLOW_SCAN_DAYS\} days that traded at least twice their open interest in the latest session/);
  assert.ok(!/\btoday\b/.test(card), "the session's volume is not called today's: overnight it is the last session's");
});

test("the chart comes first on its tab; the desk follows the chart's ticker but not a crypto pair", async () => {
  const r = (f: string) => readFileSync(new URL(`../../client/src/${f}`, import.meta.url), "utf8");
  const cp = r("components/ChartPanel.tsx");
  const i = (x: string) => cp.indexOf(x);
  assert.ok(i('data-testid="chart-panel"') < i('<QuickDetails id="chart-context" startClosed '), "the chart is above the market-wide section");
  for (const p of ["<Mag7Panel />", "<FlowStrip />", "<OfiHistogram />"]) assert.ok(i(p) > i('<QuickDetails id="chart-context"'), `${p} is inside the section`);
  const { tickerSpelling, hasListedOptions, deskSymbol } = await import("../../shared/tickerFlow.ts");
  assert.deepEqual(["^GSPC", "^VIX", "^NDX"].map(tickerSpelling), ["$SPX", "$VIX", "$NDX"]);
  assert.deepEqual(["SPY", "NVDA", "^GSPC", "SOL", "BTC", "ETH", "AUSD", "BTC-USD", "ETH/USDT", "EURUSD=X", "ES=F", "CL=F", ""].map(hasListedOptions),
    [true, true, true, true, true, true, true, false, false, false, false, false, false], "by format only: SOL, BTC and ETH are listed tickers too");
  const desk = r("components/TickerDesk.tsx");
  // One ticker for the tab: the cards show the chart's ticker from the first load on, and a pick sets the chart.
  assert.deepEqual(deskSymbol("SPY", "SNDK"), { symbol: "SPY", follows: true }, "the chart's ticker wins over the remembered one");
  assert.deepEqual(deskSymbol("^GSPC", "SNDK"), { symbol: "$SPX", follows: true });
  assert.deepEqual(deskSymbol("BTC-USD", "SNDK"), { symbol: "SNDK", follows: false }, "a pair has no options: the last ticker that has, and the page says so");
  assert.deepEqual(deskSymbol("", "SPY"), { symbol: "SPY", follows: false });
  assert.match(desk, /const \{ symbol, follows \} = deskSymbol\(activeChart, last\);/);
  assert.match(desk, /const s = clean\(raw\);\n\s+if \(s\) focusChart\(s\);/, "picking in the bar changes the chart, with the cleaned spelling (SPX typed reaches the chart as $SPX)");
  assert.ok(!/lastChartSeen/.test(desk), "no separate desk ticker any more");
  assert.ok(!/useRef/.test(desk));
});

test("active flow: near-dated unusual dollars by where the last trade printed, the middle counted for neither, no claim about who or why", async () => {
  const { activeFlow } = await import("../../shared/tickerFlow.ts");
  const c = (type: "C" | "P", notional: number, tag: string | null, dte = 5) => ({ type, strike: 100, expiration: "2026-12-11", dte, volume: 10, openInterest: 2, volOiRatio: 5, isNewStrike: false, notional, tag });
  const f = activeFlow([c("C", 2_000_000, "AT_ASK"), c("P", 1_000_000, "AT_BID"), c("P", 1_500_000, "ABOVE_ASK"), c("C", 700_000, "BELOW_BID"), c("C", 900_000, null), c("C", 5_000_000, "AT_ASK", 30)]);
  assert.deepEqual([f.up, f.down, f.middle, f.contracts, f.lean], [3_000_000, 2_200_000, 900_000, 5, "mixed"]);
  // A contract whose quote could not place its last trade is counted apart and said so, never "the middle".
  const u = activeFlow([c("C", 2_000_000, "AT_ASK"), { ...c("C", 800_000, "MID"), sideKnown: false }]);
  assert.deepEqual([u.up, u.middle, u.unknown, u.contracts], [2_000_000, 0, 800_000, 2]);
  assert.match(u.line, /\$800K with no quote to place the last trade/);
  assert.doesNotMatch(u.line, /at the middle/);
  assert.equal(f.line, "Active flow (5 unusual contracts expiring within 15 days): $3.00M in contracts whose last trade was a call at the ask or a put at the bid; $2.20M in ones whose last trade was a put at the ask or a call at the bid; $900K last traded at the middle. Each contract's whole session is filed by its last trade, which is one print and does not say who traded or why. Unusual means the contract traded at least 100 contracts and at least twice its open interest in the latest session, or had no open interest before it. Dollars are the session's volume valued at the current mid price, not what was paid.");
  assert.match(activeFlow([c("P", 4_000_000, "AT_ASK"), c("C", 1_000_000, "AT_ASK")]).line, /More of the dollars sit in the second group\./);
  assert.equal(activeFlow([c("P", 4_000_000, "AT_ASK"), c("C", 1_000_000, "AT_ASK")]).lean, "down");
  assert.match(activeFlow([c("C", 1_000_000, null)]).line, /\$0 in contracts whose last trade was a call at the ask or a put at the bid; \$0 in ones .*; \$1\.00M last traded at the middle\./);
  assert.equal(activeFlow([]).line, "Active flow: no unusual contracts expiring within 15 days in the latest session. Unusual means the contract traded at least 100 contracts and at least twice its open interest in the latest session, or had no open interest before it. Dollars are the session's volume valued at the current mid price, not what was paid.");
  assert.doesNotMatch(f.line, /bullish|bearish|bought|sold|smart|institution|leaning|mostly/i);
});

test("the read shows four summary tiles and keeps the full sentences behind a tap", () => {
  const card = readFileSync(new URL("../../client/src/components/TickerReadCard.tsx", import.meta.url), "utf8");
  const tiles = card.indexOf('data-testid="ticker-read-tiles"'), sentences = card.indexOf('<details className="text-sm" data-testid="ticker-read-sentences">'), lines = card.indexOf('data-testid="ticker-read-lines"');
  assert.ok(tiles > 0 && sentences > tiles && lines > sentences, "tiles first, then the sentences inside the details");
  for (const label of ["Options see it finishing", "Gamma turning point"]) assert.ok(card.includes(`label="${label}"`), label);
  // A tile with nothing to show says which of three things it is: still reading, too rough to print, or not read.
  for (const word of ['"none mapped"', '"reading…"', '"too rough"', '"not read"']) assert.ok(card.includes(word), word);
  // The market itself is not compared with itself, and that is not reported as a failed read.
  assert.match(card, /if \(t\.isMarket\) return <Tile label="Against the market" value="the market"/);
  // The strength colour follows the rounded figure and is neutral at zero; the level tiles carry no colour.
  assert.match(card, /tone=\{d == null \|\| d === 0 \? undefined : d > 0 \? "up" : "down"\}/);
  // The level tiles name their source, and anything scheduled stays in view outside the tap.
  assert.match(card, /\$\{l\.parts\[0\]\?\.source \?\? "source not named"\}/);
  assert.ok(card.indexOf('data-testid="ticker-read-scheduled-line"') < card.indexOf('data-testid="ticker-read-sentences"'));
});

test("the five full workups each sit inside their own closed row under the summary", () => {
  const desk = readFileSync(new URL("../../client/src/components/TickerDesk.tsx", import.meta.url), "utf8");
  const pairs: Array<[string, string]> = [["ticker-range", "<TickerRangeCard"], ["ticker-moves", "<TickerMovesCard"], ["ticker-map", "<TickerHeatmapCard"], ["ticker-flow", "<TickerFlowCard"], ["ticker-offexchange", "<OffExchangeCard"]];
  assert.ok(desk.indexOf("<TickerReadCard symbol={symbol} />") < desk.indexOf('<QuickDetails id="ticker-range"'), "the summary comes first and is never collapsed");
  for (const [id, card] of pairs) {
    const open = desk.indexOf(`<QuickDetails id="${id}" startClosed`);
    assert.ok(open > 0, id);
    const close = desk.indexOf("</QuickDetails>", open), at = desk.indexOf(card, open);
    assert.ok(at > open && at < close, `${card} sits inside ${id}`);
  }
});

test("an expiration is printed with its month name and year, and a row carries the option price behind its dollars", async () => {
  const { longExpiry, tickerFlowRows } = await import("../../shared/tickerFlow.ts");
  assert.equal(longExpiry("2027-01-08"), "Jan 8, 2027");
  assert.equal(longExpiry("2026-12-08"), "Dec 8, 2026");
  assert.equal(longExpiry("not a date"), "not a date");
  // The owner's case: 2,171 contracts of a deep in-the-money call are $30.29M because each costs about $139.52.
  const r = tickerFlowRows([{ type: "C", strike: 590, expiration: "2027-01-08", dte: 33, volume: 2171, openInterest: 724, volOiRatio: 3, isNewStrike: false, notional: 30_290_000, tag: "ABOVE_ASK" }]).rows[0];
  assert.equal(r.expiry, "Jan 8, 2027");
  assert.ok(Math.abs(r.each! - 139.52) < 0.01);
});
