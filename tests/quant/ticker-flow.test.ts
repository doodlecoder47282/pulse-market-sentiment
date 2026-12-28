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
  assert.equal(r.rows[0].against, "5.2x its open interest of 1,000", "a multiple is never shown without its base");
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
  // House words (flow you can read): never "bought or sold"; which side opened the contracts is what is not known.
  assert.match(card, /It does not say which side opened the contracts, whether it was one large order or many small ones, or who traded\./);
  assert.ok(!/BULL|BEAR|bullish|bearish|sweep|smart money|institution|\.sentiment/i.test(card.replace(/whether it was one large order[^.]*\./, "")), "no direction and no trader claim");
  const lib = readFileSync(new URL("../../shared/tickerFlow.ts", import.meta.url), "utf8");
  assert.ok(!/sentiment:/.test(lib), "the scanner's sentiment field is not carried into the rows");
});

test("one ticker box drives the three cards; each card still works alone", () => {
  const r = (f: string) => readFileSync(new URL(`../../client/src/${f}`, import.meta.url), "utf8");
  const desk = r("components/TickerDesk.tsx");
  for (const c of ["<TickerHeatmapCard symbol={symbol} />", "<TickerFlowCard symbol={symbol} />", "<OffExchangeCard symbol={symbol} />"]) assert.ok(desk.includes(c), c);
  assert.ok(desk.indexOf("<TickerHeatmapCard") < desk.indexOf("<TickerFlowCard") && desk.indexOf("<TickerFlowCard") < desk.indexOf("<OffExchangeCard"));
  // The One ticker rule lives in chart/chartTab.tsx (HMDI-3 part 2), so Net premium and the Contract chart, cards of
  // their own, read the same one.
  const tabSrc = r("components/chart/chartTab.tsx");
  assert.match(tabSrc, /export const clean = tickerSpelling;/, "what is typed is cleaned and spelled one way before it is used or saved");
  for (const f of ["components/TickerHeatmapCard.tsx", "components/OffExchangeCard.tsx"]) {
    const c = r(f);
    assert.match(c, /const symbol = controlled \?\? own;/);
    assert.match(c, /\{controlled == null && <form /, "no second ticker box when the desk owns the ticker");
  }
  const d = r("pages/dashboard.tsx");
  // The One ticker card is in the Chart tab's stack once (chart-ticker), not drawn by the page as well.
  assert.ok(!/<TickerDesk/.test(d), "the page does not draw the desk itself");
  const order: string[] = JSON.parse(r("components/ChartPanel.tsx").match(/export const CHART_CARDS = (\[[^\]]+\]) as const;/)![1]);
  assert.equal(order.filter((k) => k === "chart-ticker").length, 1, "in the default order once");
  assert.match(r("workspace/registry.tsx"), /"chart-ticker": panel\(\(\) => import\("@\/components\/TickerDesk"\)/);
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
  assert.match(card, /\{d\?\.note && !unavailable && v && v\.groups\.length > 0 && <p className="text-xs text-amber-300" data-testid="ticker-flow-note">/);
  assert.match(card, /expiring within \{FLOW_SCAN_DAYS\} days that traded at least twice their open interest in the latest session/);
  assert.ok(!/\btoday\b/.test(card), "the session's volume is not called today's: overnight it is the last session's");
});

test("the chart comes first on its tab; the desk follows the chart's ticker but not a crypto pair", async () => {
  const r = (f: string) => readFileSync(new URL(`../../client/src/${f}`, import.meta.url), "utf8");
  // The Chart tab's cards (HMDI-3 part 2): the chart's card before the market-wide one in the default order.
  const ids: string[] = JSON.parse(r("components/ChartPanel.tsx").match(/export const CHART_CARDS = (\[[^\]]+\]) as const;/)![1]);
  assert.ok(ids.indexOf("chart-price") < ids.indexOf("chart-market"), "the chart is above the market-wide section");
  const cp = r("components/chart/ChartCards.tsx");
  const i = (x: string) => cp.indexOf(x);
  for (const p of ["<Mag7Panel />", "<FlowStrip />", "<OfiHistogram />"]) assert.ok(i(p) > i('<QuickDetails id="chart-context" startClosed '), `${p} is inside the section`);
  const { tickerSpelling, hasListedOptions, deskSymbol } = await import("../../shared/tickerFlow.ts");
  assert.deepEqual(["^GSPC", "^VIX", "^NDX"].map(tickerSpelling), ["$SPX", "$VIX", "$NDX"]);
  assert.deepEqual(["SPY", "NVDA", "^GSPC", "SOL", "BTC", "ETH", "AUSD", "BTC-USD", "ETH/USDT", "EURUSD=X", "ES=F", "CL=F", ""].map(hasListedOptions),
    [true, true, true, true, true, true, true, false, false, false, false, false, false], "by format only: SOL, BTC and ETH are listed tickers too");
  const desk = r("components/chart/chartTab.tsx");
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
  assert.ok(card.includes(`label="Options see it finishing"`));
  assert.ok(card.includes("label={`${levelCalcName(\"net-zero\")} (gamma map)`}"), "the turning point under the one table's name");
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

test("rows are grouped by expiry, later expirations first, largest dollars first inside each; the rule is unchanged", async () => {
  const { flowGroups, strikeDistance, FLOW_NOT_A_PICK } = await import("../../shared/tickerFlow.ts");
  const g = flowGroups([
    c("P", 724, 47_270_000, { dte: 0, expiration: "2026-12-07" }), c("C", 720, 41_000_000, { dte: 0, expiration: "2026-12-07" }),
    c("C", 730, 2_000_000, { dte: 11, expiration: "2026-12-18" }), c("P", 700, 9_000_000, { dte: 39, expiration: "2027-01-15" }), c("C", 95, 0, { dte: 5 }),
  ]);
  assert.deepEqual(g.groups.map((x) => [x.id, x.title, x.rows.map((r) => r.strike)]), [["later", "Later expirations", [700, 730]], ["today", "Expiring today", [724, 720]]]);
  assert.equal(g.calls, 2); assert.equal(g.puts, 2); assert.equal(g.leftOut, 0);
  // Each group keeps its own cap, so same-day contracts cannot crowd the later ones out.
  const many = flowGroups([...Array.from({ length: 10 }, (_, i) => c("P", 700 + i, 1e6 + i, { dte: 0 })), c("C", 800, 5, { dte: 30 })], 8);
  assert.deepEqual(many.groups.map((x) => [x.id, x.rows.length, x.leftOut]), [["later", 1, 0], ["today", 8, 2]]);
  assert.equal(many.leftOut, 2);
  assert.deepEqual(flowGroups([c("C", 720, 5, { dte: 0 })]).groups.map((x) => x.id), ["today"], "an empty group is not drawn");
  assert.deepEqual(flowGroups(null).groups, []);
  assert.equal(strikeDistance("SPY", 724, 719.8), "strike 4.20 above SPY 719.80 (0.6%)");
  assert.equal(strikeDistance("SPY", 700, 719.8), "strike 19.80 below SPY 719.80 (2.8%)");
  assert.equal(strikeDistance("$SPX", 7300, 7297.5), "strike 2.50 above $SPX 7,297.50 (0.0%)");
  assert.equal(strikeDistance("SPY", 720, 720), "strike at SPY 720.00");
  assert.equal(strikeDistance("SPY", 720, null), null, "no price, no distance: never a made-up one");
  assert.equal(strikeDistance("SPY", 720, 0), null);
  assert.equal(FLOW_NOT_A_PICK, "A list of what traded, not a pick. Same-day contracts near the price often trade many times their open interest late in a session; that alone is routine.");
  assert.ok(!/every afternoon/.test(FLOW_NOT_A_PICK), "no uncounted rate");
  const card = readFileSync(new URL("../../client/src/components/TickerFlowCard.tsx", import.meta.url), "utf8");
  assert.match(card, /flowGroups\(d\.contracts\)/);
  assert.match(card, /\{FLOW_NOT_A_PICK\}/);
  assert.match(card, /\{symbol\} \{r\.strike\.toLocaleString/, "every row names its ticker");
  assert.match(card, /strikeDistance\(symbol, r\.strike, d\.spot\)/);
});

test("tiers are a filter from stated rules: stands out, routine, or no word", async () => {
  const { flowTier, tickerFlowRows, tierRulesText, tierRulesShort, tierSummary, TIER_RULES, TIER_NOT_A_PICK } = await import("../../shared/tickerFlow.ts");
  const row = (o: Record<string, unknown>) => tickerFlowRows([{ type: "P", strike: 720, expiration: "2026-12-18", dte: 11, volume: 72_240, openInterest: 12_040, volOiRatio: 6, isNewStrike: false, notional: 31_063_200, tag: "AT_BID", sideKnown: true, ...o } as never]).rows[0];
  assert.deepEqual(TIER_RULES, { minMultiple: 5, minDollars: 1_000_000, minContracts: 5_000, nearPricePct: 1, smallOpenInterest: 500, farFromPricePct: 50, lateWindowMin: 120 });
  assert.deepEqual(flowTier(row({}), 724.1), { tier: "stands-out", word: "STANDS OUT", reason: "later expiry · 6.0x its open interest of 12,040 · last trade at or beyond the bid" });
  // Each rule on its own turns it off.
  assert.equal(flowTier(row({ volume: 48_160 }), 724.1).tier, "plain", "4.0x is under 5x");
  assert.equal(flowTier(row({ tag: null }), 724.1).tier, "plain", "a last trade inside the quote");
  assert.equal(flowTier(row({ sideKnown: false }), 724.1).tier, "plain", "a quote that could not place the last trade");
  assert.equal(flowTier(row({ notional: 900_000 }), 724.1).tier, "plain", "under $1.00M on a base of 12,040");
  assert.equal(flowTier(row({ openInterest: 800, volume: 8000, notional: 900_000 }), 724.1).tier, "plain", "small trade, open interest between 500 and 1,000: neither tier");
  assert.equal(flowTier(row({ openInterest: 800, volume: 8000 }), 724.1).tier, "stands-out", "10x of 800, $31M, last trade at the bid");
  // Review, 2026-12-07: the small-open-interest test applies only to small trades. Large later-expiry trades on
  // a small or new base are judged on the stands-out rules, and the row names the base.
  const big450 = flowTier(row({ type: "C", strike: 740, dte: 39, expiration: "2027-01-15", openInterest: 450, volume: 20_000, notional: 40_000_000, tag: "ABOVE_ASK" }), 724.1);
  assert.deepEqual(big450, { tier: "stands-out", word: "STANDS OUT", reason: "later expiry · 44.4x its open interest of 450 · last trade at or beyond the ask" });
  const newBig = flowTier(row({ type: "C", strike: 750, dte: 39, expiration: "2027-01-15", openInterest: 0, isNewStrike: true, volume: 50_000, notional: 25_000_000, tag: "AT_ASK" }), 724.1);
  assert.deepEqual(newBig, { tier: "stands-out", word: "STANDS OUT", reason: "later expiry · new strike: no open interest before this session · last trade at or beyond the ask" });
  // CI's own sample row: SPY 760 call, 39 days out, $1.23B on 1,204,550 contracts, new strike, last trade above the ask.
  assert.equal(flowTier(row({ type: "C", strike: 760, dte: 39, expiration: "2027-01-15", volume: 1_204_550, openInterest: 0, isNewStrike: true, notional: 1_234_567_890, tag: "ABOVE_ASK" }), 724.1).tier, "stands-out");
  // Re-review, 2026-12-07: a contracts floor of 5,000 for STANDS OUT, whatever the base. A deep in-the-money
  // contract reaches $1M on the scan's 100-contract minimum.
  const itm = { type: "C", strike: 600, dte: 39, expiration: "2027-01-15", volume: 100, openInterest: 12, notional: 1_260_000, tag: "AT_ASK" };
  assert.deepEqual(flowTier(row(itm), 724.1), { tier: "plain", word: null, reason: null }, "100 contracts on open interest 12, $1.26M: no word");
  assert.equal(flowTier(row({ ...itm, openInterest: 0, isNewStrike: true }), 724.1).tier, "plain", "the same as a new strike");
  assert.equal(flowTier(row({ type: "C", strike: 760, dte: 39, expiration: "2027-01-15", volume: 2000, openInterest: 300, notional: 1_000_000, tag: "AT_ASK" }), 724.1).tier, "plain", "2,000 contracts at about $5 on 300: under 5,000");
  assert.equal(flowTier(row({ volume: 4_999, openInterest: 900, notional: 2_000_000 }), 724.1).tier, "plain", "4,999 contracts");
  assert.equal(flowTier(row({ volume: 5_000, openInterest: 900, notional: 2_000_000 }), 724.1).tier, "stands-out", "5,000 contracts");
  // Far from the price: no tier, a note (hand-set at 50%).
  const far = flowTier(row({ type: "C", strike: 6825.5, dte: 39, expiration: "2027-01-15", volume: 1_204_550, openInterest: 0, isNewStrike: true, notional: 1_234_567_890, tag: "ABOVE_ASK" }), 724.1);
  assert.deepEqual(far, { tier: "plain", word: null, reason: "strike far from the price: check the data" }, "842.6% from the price");
  assert.equal(flowTier(row({ strike: 1087, dte: 0 }), 724.1).reason, "strike far from the price: check the data", "same-day too");
  assert.equal(flowTier(row({ strike: 1086 }), 724.1).tier, "stands-out", "50.0% from the price: still judged");
  assert.equal(flowTier(row({ strike: 300, openInterest: 410, volume: 1200, notional: 900_000 }), 724.1).reason, "strike far from the price: check the data", "below the price too");
  assert.equal(flowTier(row({ strike: 6825.5 }), null).tier, "stands-out", "no price: the guard cannot measure, the rules apply");
  assert.equal(flowTier(row({ openInterest: 0, isNewStrike: true, tag: null }), 724.1).tier, "plain", "a large new strike with the last trade inside the quote: no word");
  assert.equal(flowTier(row({ openInterest: 450, volume: 2000, notional: 5_000_000 }), 724.1).tier, "plain", "large, but 4.4x of 450 is under 5x");
  // Small trades on a small or new base stay routine.
  assert.deepEqual(flowTier(row({ openInterest: 410, volume: 1200, notional: 912_000 }), 724.1), { tier: "routine", word: "ROUTINE", reason: "under $1.00M · small open interest (410)" });
  assert.equal(flowTier(row({ openInterest: 0, isNewStrike: true, notional: 600_000 }), 724.1).reason, "under $1.00M · new strike, no open interest before this session");
  assert.equal(flowTier(row({ openInterest: 0, notional: 600_000 }), 724.1).reason, "under $1.00M · no open interest before this session");

  // Same-day rows: routine within 1% of the price, whatever the multiple. The words say what was checked, and
  // "late in the session" only from 2:00 PM Eastern by the read time (review, 2026-12-07).
  const at = (hhmm: string) => Date.parse(`2026-12-07T${hhmm}:00-05:00`);
  const sameDay = row({ strike: 724, dte: 0, volume: 47_000, openInterest: 1403, notional: 47_270_000 });
  assert.deepEqual(flowTier(sameDay, 719.8, at("15:40")), { tier: "routine", word: "ROUTINE", reason: "expires today, within 1% of the price · read late in the session (3:40 PM)" });
  assert.equal(flowTier(sameDay, 719.8, at("10:05")).reason, "expires today, within 1% of the price", "10:05 AM: nothing about the close");
  assert.equal(flowTier(sameDay, 719.8, at("14:00")).reason, "expires today, within 1% of the price · read late in the session (2:00 PM)");
  assert.equal(flowTier(sameDay, 719.8, at("13:59")).reason, "expires today, within 1% of the price");
  assert.equal(flowTier(sameDay, 719.8, at("17:29")).reason, "expires today, within 1% of the price · read after the close (5:29 PM)");
  assert.equal(flowTier(sameDay, 719.8).reason, "expires today, within 1% of the price", "no read time: no time words");
  assert.equal(flowTier(row({ strike: 720, dte: 0, openInterest: 100, volume: 87_760 }), 719.8).tier, "routine");
  assert.deepEqual(flowTier(row({ dte: 0 }), null, at("10:05")), { tier: "routine", word: "ROUTINE", reason: "expires today; no price to measure against" }, "no price: not called near");
  assert.equal(flowTier(row({ dte: 0 }), null, at("15:10")).reason, "expires today; no price to measure against · read late in the session (3:10 PM)");
  for (const t of [flowTier(row({ dte: 0 }), null, at("15:10")), flowTier(row({ dte: 0 }), null)]) assert.ok(!/near/.test(t.reason ?? ""), t.reason ?? "");
  assert.equal(flowTier(row({ strike: 760, dte: 0 }), 719.8, at("15:40")).tier, "plain", "same-day but 5.6% from the price: not routine, and never stands out");
  // The summer clock: 2:00 PM Eastern is 18:00 UTC in July.
  assert.equal(flowTier(sameDay, 719.8, Date.parse("2026-07-15T18:00:00Z")).reason, "expires today, within 1% of the price · read late in the session (2:00 PM)");
  // By the exchange calendar (re-review, 2026-12-07): Thursday, December 24, 2026 closes at 1:00 PM, so its last
  // 2 hours start at 11:00 AM; weekends and holidays say the market was closed.
  const xmasEve = (hhmm: string) => Date.parse(`2026-12-24T${hhmm}:00-05:00`);
  assert.equal(flowTier(sameDay, 719.8, xmasEve("10:59")).reason, "expires today, within 1% of the price");
  assert.equal(flowTier(sameDay, 719.8, xmasEve("11:00")).reason, "expires today, within 1% of the price · read late in the session (11:00 AM)");
  assert.equal(flowTier(sameDay, 719.8, xmasEve("12:59")).reason, "expires today, within 1% of the price · read late in the session (12:59 PM)");
  assert.equal(flowTier(sameDay, 719.8, xmasEve("13:00")).reason, "expires today, within 1% of the price · read after the close (1:00 PM)");
  assert.equal(flowTier(sameDay, 719.8, xmasEve("14:30")).reason, "expires today, within 1% of the price · read after the close (2:30 PM)", "not \"late in the session\" after a 1:00 PM close");
  assert.equal(flowTier(sameDay, 719.8, Date.parse("2026-11-27T12:15:00-05:00")).reason, "expires today, within 1% of the price · read late in the session (12:15 PM)", "the day after Thanksgiving closes at 1:00 PM too");
  assert.equal(flowTier(sameDay, 719.8, Date.parse("2026-12-05T15:00:00-05:00")).reason, "expires today, within 1% of the price · read on a day the market was closed", "a Saturday");
  assert.equal(flowTier(sameDay, 719.8, Date.parse("2026-12-25T15:00:00-05:00")).reason, "expires today, within 1% of the price · read on a day the market was closed", "Christmas Day");
  assert.equal(flowTier(sameDay, 719.8, at("08:00")).reason, "expires today, within 1% of the price", "before the open: no time words");

  assert.equal(tierSummary(["routine", "routine", "plain"]), "Nothing stands out right now. 2 routine rows below.");
  assert.equal(tierSummary(["stands-out", "routine"]), "1 row stands out. 1 routine row below.");
  assert.equal(tierSummary(["stands-out", "stands-out", "plain"]), "2 rows stand out.");
  assert.equal(tierSummary([]), "Nothing stands out right now.");
  assert.equal(TIER_NOT_A_PICK, "Stands out is a filter from stated rules. It is not a pick and not a forecast.");
  const rules = tierRulesText();
  assert.match(rules, /^Stands out = expires after today, at least \$1\.00M in dollars, at least 5,000 contracts traded, at least 5 times its open interest \(or a strike with no open interest before this session\), and a last trade at or beyond the bid or the ask\./);
  assert.match(rules, /Routine = expires today within 1% of the price \(or with no price to measure against\), or under \$1\.00M with open interest under 500\./);
  assert.match(rules, /in the session's last 2 hours \(from 2:00 PM Eastern, or 11:00 AM on a 1:00 PM early-close day\) says "late in the session", one read after that day's close says "after the close", and one read on a weekend or holiday says so/);
  assert.match(rules, /A strike more than 50% from the price gets no word and the note "strike far from the price: check the data"\./);
  assert.match(rules, /hand-set rules and have not been tested against what followed\.$/);
  const short = tierRulesShort();
  assert.equal(short, "Stands out: expires later, $1.00M or more, 5,000+ contracts, at least 5x its open interest (or none before this session), last trade at or beyond the bid or ask. Routine: expires today within 1% of the price, or under $1.00M on open interest under 500.");
  for (const t of [rules, short, TIER_NOT_A_PICK, tierSummary(["stands-out"]), big450.reason ?? "", newBig.reason ?? ""]) assert.ok(!/\b(buy|sell|take|will|bullish|bearish|smart money|institution)\b/i.test(t), t);
  const card = readFileSync(new URL("../../client/src/components/TickerFlowCard.tsx", import.meta.url), "utf8");
  assert.match(card, /data-tier=\{t\.tier\}/);
  assert.match(card, /\{t\.word\}<\/span> · \{t\.reason\}/, "the tier is a printed word with its reason, not colour alone");
  assert.match(card, /flowTier\(r, d\.spot, d\.asOf \* 1000\)/, "the row's words follow the read time");
  assert.match(card, /\{tierRulesText\(\)\}/);
  assert.match(card, /data-testid="ticker-flow-tier-rules">\{tierRulesShort\(\)\}/, "the rules in one line on the card, not only behind the toggle");
  assert.match(card, />How rows are marked<\/summary>/);
  assert.match(card, /data-testid="ticker-flow-row-note"[^>]*>\{t\.reason\}/, "a row with no word still prints its note");
});
