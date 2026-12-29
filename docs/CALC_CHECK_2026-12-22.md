# Calculation check, December 22, 2026 (R-X2)

Owner: "Make sure all calculations are correct, verified by other agents." The checker wrote none of the product code.
Checked at main 3b9c2e380. Each figure was worked out again by separate code (a normal distribution integrated from its
density, greeks as finite differences of a separate price, brute-force searches) and compared on made-up chains, the
sample edition's rows and edge cases. No live data was read: the site is down.

The checks that pass today are `tests/quant/calc-check-options.test.ts` and `tests/quant/calc-check-flow.test.ts`
(15 tests, under 2 seconds). Failing cases are listed here only. No product code was changed.

**Status, December 27, 2026:** F1 to F4 and M1 to M4 below are fixed on main (PR #395, tests in
`tests/quant/calc-fixes.test.ts`). The tables show what was found on December 22. The interest rate and dividend yields
now sit in one dated file, `shared/pricingInputs.ts`: 4.25% (from SOFR 4.19% on December 23, 2026) and 1.16% for the
S&P 500 (December 23, 2026), in place of the undated 5% and 1.3% named below.
The chain audit (`server/chainAudit.ts`) had the same fault as F3 and is fixed too.

## Result by area

| # | Area | Verdict |
|---|---|---|
| 1 | Black-Scholes price and greeks | RIGHT |
| 2 | Net gamma, 1% scaling, signs, turning point | RIGHT on Signals; WRONG by a small amount on Heatseeker (F3) |
| 3 | Max pain | RIGHT arithmetic; MISLABELLED on the Chart tab (M1) |
| 4 | Floor pivots | RIGHT |
| 5 | Option-implied distribution, bands, odds | RIGHT |
| 6 | Straddle, pin, 0DTE bands | RIGHT rules; one sentence in Details is WRONG (F4) |
| 7 | Flow: premium, side, shares, structures | Premium RIGHT; side WRONG on one- and two-cent quotes (F1); one spread case WRONG (F2) |
| 8 | Whale gate and big-order rules | RIGHT thresholds; the big-order side carries F1 |
| 9 | Lean score | RIGHT; the input count is MISLABELLED (M2) |
| 10 | Regime and squeeze dials | Squeeze sum RIGHT, MISLABELLED (M3); regime dials only partly checked |

## What is wrong, worst first

**F1. A trade at the bid is counted as at the ask when the quote is one cent wide.** `shared/printSide.ts:18-30`.
The rule allows one cent of slack and tests the ask first.

| Bid | Ask | Last | Code says | Should be |
|---|---|---|---|---|
| 1.00 | 1.01 | 1.00 | ask | bid |
| 0.05 | 0.06 | 0.05 | ask | bid |
| 1.00 | 1.02 | 1.01 | ask | between |

- Example: 10,000 calls traded at the bid (1.00 by 1.01) are added as $1,000,000 at the ask. The right entry is $1,000,000 at the bid, so net call premium is off by $2,000,000.
- Over bids from $0.01 to $10.00, 781 of 1,000 one-cent quotes traded at the bid come out wrong. The other 219 come out right only through decimal rounding.
- It feeds Net premium, Flow Tide, the Contract chart's ask share, the put/call flow panel, the Big orders side and the Structures reader. A wrong side can also hide a spread or show one with the wrong sign.
- The whale gate, the Options flow card and the lean's flow vote use `shared/flowTag.ts`, where the same fault was fixed on December 6. They are right.
- Smallest fix: use flowTag's slack (a fifth of the spread, at most one cent) and call an edge only when the trade is nearer to it than to the other edge. Change `PRINT_SIDE_SQL` in `shared/netPremium.ts` the same way. Stored sums built from the old rule need a rebuild.
- The sample edition has it too. Its five NVDA sessions (clock at 3:00 PM ET, December 22) hold 64 traded steps on two-cent quotes. In 17 of them, about $245,000 of premium, the last trade was at the middle but was filed "ask" (for example bid 0.61, ask 0.63, last 0.62). The counts move with the sample's clock. An earlier version of this document said the sample had no such quotes; that was wrong.
- The net premium test applies the app's own side rule again. It confirms the adding up, not the side.
- How often it happens on real quotes was not measured.

**F2. A spread priced the impossible way round is shown as a credit.** `shared/structures.ts:307`.
The 100 call at the ask for 1.00 with the 105 call at the bid for 1.50 gives net -0.50, "$50,000 received", no
break-even, on the card face. A 100/105 call spread held this way cannot be worth less than nothing, so the prints are
not one spread. The check uses the size of the net and ignores its sign. Fix: require the net to be a debit when the
leg at the ask is the dearer one (lower call strike, higher put strike), and a credit otherwise.

**F3. Heatseeker solves volatility without interest and dividends, then prices gamma with them.**
`server/heatseeker.ts:314` and `:429` leave out `r` and `q`; Signals passes them (`server/gammaProfile.ts:759`).
S&P 500 at 6,900, same-day expiry, quotes rounded to ticks, in $ millions per 1%:

| Price | True | Signals | Heatseeker |
|---|---|---|---|
| 6,860 | -4,631 | -4,633 | -4,566 |
| 6,900 | -1 | -30 | +62 |
| 6,940 | 4,730 | 4,731 | 4,829 |

The error is up to about 1.7% of gross gamma and moves the turning point by under 1 point, so the sign differs only when
the price is within about a point of it. Fix: pass `r, q` in both calls. Tried in a throwaway copy with unrounded quotes:
Heatseeker then equals Signals. `server/odteForward.ts:283`, `server/routes.ts:3891, 4443` and `server/schwabChainRows.ts:146` (which feeds
`server/exposures.ts:59` and `server/models.ts:1154`) also leave them out; the size of the effect there was not measured.

**F4. Every calming band is described as "largest".** `server/heatseeker.ts:573-576`, shown in Heatseeker's Details.
On the test chain (expiry December 24) the band at 7,097.1 reads "largest long-gamma concentration above spot". Its
strike, 7,100, holds about $1 million; 6,950 holds $662 million. Fix: say "a long-gamma concentration".

## Right number, wrong label

- **M1. MAX PAIN on the Chart tab means two things.** SPY uses the nearest expiry (`server/sources.ts:178-192`). Other tickers pool 0 to 45 days (`server/tickerAlpha.ts:402-414`). One made-up chain gives 100 by the first rule and 110 by the second. The label says neither. Fix: add "nearest expiry" or "0 to 45 days".
- **M2. "12 of 14 inputs read" is the most the lean can ever show.** Gamma regime and Option pricing never vote (`shared/tickerLean.ts:149-213`), so a complete read looks two short. Fix: count out of 12.
- **M3. The squeeze dial says it adds up "the conditions listed below" but lists at most four triggers and three risks** (`client/src/components/TradeDesk.tsx:758, 771`). A score of +37 came from seven triggers and a SKEW risk; three triggers were hidden, and no points are shown. Fix: list them all, with points.
- **M4. A band's "fresh" figure is volume over open interest times 50, capped at 100.** With 2,000 traded on about 1,050 open it reads 95; today's share of the two is about 66%. The help text calls it how much of the positioning is today's flow. Fix: use volume / (volume + open interest), or reword.

## What was checked, area by area

1. **Greeks** (`server/greeks.ts`, `server/greekExposure.ts`). Price, delta, gamma, vanna, charm, vomma and zomma match in sign and size: price within 0.0000003 of spot, gamma and charm within 0.1%, zomma within 2%. Units are $ per 1% move, per volatility point, and per day or to settlement. Time is calendar minutes over 525,600. A settled contract gives zero; the last 15 minutes are held at 15.
2. **Gamma** (`server/gammaProfile.ts`). Gamma x contracts x 100 x price squared x 0.01, calls plus and puts minus. Strikes and total within 0.2%; turning point within 0.5 point of a quarter-point scan.
3. **Max pain** (`shared/outlook.ts`, `server/sources.ts`). Equal to a brute-force search, nearest expiry and pooled.
4. **Pivots** (`shared/floorPivots.ts:41`). Exact. December 28 uses the December 24 half day; November 27 uses November 25; the week of December 28 uses December 21 to 24; January 2027 uses December. A missing day gives no pivot, never an older one.
5. **Distribution** (`server/breedenLitzenberger.ts`, `shared/impliedClose.ts`, `shared/gamePlan.ts`, `shared/modelFractal.ts`). On a market with a known answer: total 1 within 0.001, mean within 1 point of the forward, 50/75/90% band edges within 2 points, chance below a price within 0.2 of a percentage point, inside odds within 0.3. On a deliberately hard two-peaked market the smooth curve is off by up to about 3 percentage points; that is a limit of the curve chosen.
6. **Straddle, pin, bands.** The straddle is the nearest strike's call plus put; one standard deviation from it matches within 0.05 point. Every band label follows the written rule. The pin rule (largest positive gamma within 1.5% of the price, `server/odteForward.ts:353-358`) was checked by reading, not by running.
7. **Flow.** Premium is contracts x price x 100. Net premium on the SPY, QQQ and NVDA sample rows (latest session) was summed again under the app's own side rule and matches; that confirms the adding up, not the side (F1). Volume over open interest, net debit and credit, break-evens and dollars match by hand.
8. **Whales and big orders.** Every threshold was tested on the line and just past it: $250K or $1M premium, 5 times open interest, 250 contracts, 10 and 5 times the usual read; whale gate $2.5M, 15 times, 1 to 3 days, ask side, delta 0.20 to 0.80. No single "whale score" was found on screen; the gate is pass or fail.
9. **Lean.** The score matches a separate sum of the stated weights, which add to 1. Eleven inputs were each reversed and voted the other way; RSI was checked by value only.
10. **Dials.** The squeeze sum matches by hand. The regime strip's rules were read against its words: they agree, but the words leave out the 15% and 25% gamma shares. The rotation panel's statistics were checked on December 28, 2026 (section below). At that time its cyclicals basket adds share prices, as its label shows, though the code comment says equal weight: with made-up prices, a 10% rise in XLF alone moves it 1.22%, not 3.33%.

## Choices, not errors

- Dealers long every call and short every put. Nobody outside the dealers knows their book.
- Interest 5% and an S&P 500 dividend yield of 1.3%, fixed.
- Volatility solved from the quote's middle inside three days.
- All points in the lean and the squeeze dial, set by hand. The dial adds up-points for positive gamma, although the same line says positive gamma calms moves.
- One last trade stands for all contracts added in a read.

## Needs live data

- How many real SPY, QQQ and large-stock steps are one or two cents wide (the true size of F1).
- F3 on real quotes.
- R-C4: how often each lean has shown, from the stored record.
- R-C9: dark pool dates against FINRA's files.
- R-C15: the contract chart against Schwab.
- R-W3, R-W11 and R-W14: alert times, delay to the chart, and whether detections were right.
- R-M5: whether past pivot levels were useful.

## Regime rotation, checked December 28, 2026

An independent recompute matched the ratios, z-scores, runs and q-values. The faults were in what was made of them. All are fixed; the test is `tests/quant/rotation-stats.test.ts`.

| Fault | Before | After |
|---|---|---|
| Draws in the chance test | 299: smallest corrected q 0.070 for one reading, so a lone move could never pass 0.05 | 1,999: smallest 0.0105 |
| Direction named with no rotation in the market | an axis 70% of the time, the chip 94% | the headline in 4 of 150 made-up markets (2.7%) |
| Rule | headline by a hand-set 20 of 100, axis at z 0.3, chip at 0.5 | one rule for all: a pair passes the corrected test |
| Axis figure | an average of two z-scores printed as sigma | each pair's own reading; a named axis shows the pair it rests on |
| Cyclicals basket | average of share prices | equal weight: a 10% rise in one of three funds moves it 3.33% |
| Average sector correlation (sample) | +0.61, from links of 0.30 or more, SPY and QQQ included | +0.47, from all 55 pairs of the 11 sectors |
| Sectors counted | 12, QQQ among them | 11 |
| No session yet | "early" | "not started" |

Sample, closes through December 24, 2026: no clear rotation on 4, 13 or 52 weeks, and on none of the last 120 sessions. The 4-week card used to call it "early-stage risk-on" (z about 1) and "value-led" (z -0.33).

How large a move it needs: in made-up markets where small companies gained an extra 0.4%, 0.8% and 1.2% a day for 20 sessions, it was named in 3, 19 and 35 of 40. A modest rotation is often not told from chance.

Also fixed: both sides of a pair use the sessions they share; closes older than the last two-year refresh are left out, so a split cannot mix two price scales; a fund with no bars is "not read", never 0%; the high is the highest close; returns leave out dividends, and the page says so.

Not proven: nothing here was read on live Schwab data; the 52-week window holds one or two separate years, so its test is weak; whether a named rotation is followed by anything has not been measured. "Fresh" and "lasting" are two test families, so a list entry can appear a little more often than 5% (some name in 7 of 150 made-up markets).

### Other places that named a regime or rotation by their own lines (December 28, 2026)

| Place | What it did | Now |
|---|---|---|
| Sector map's first tile (`ConstellationPulse.tsx`) | named Risk-On, Risk-Off, Rotation or Defensive Tilt from one week (about half the time on noise) | two averages against SPY, titled one week; no name |
| Edge Lab brief, cross-asset (`edgeLabBrief.ts`) | called one day's closes "clean risk-on" or "risk-off", said the regime "persists", and counted it as a lean | says what the closes did; shown, not counted |
| Edge Lab brief, macro (`edgeLabBrief.ts`) | VIX over 22 or under 14 counted as risk-off or risk-on | the levels only; not counted |
| VIX gauge (`composite.ts`) | "risk-off regime" at 28 | "High: VIX 28 or more"; the score is unchanged |
| Alpha brief's top headline (`alphaEngine.ts`) | tagged "risk-on" or "risk-off" | "bullish" or "bearish", the rule's own tag |
| Edge Lab's one-day cross-asset card (`CrossAssetPanel.tsx`) | plain words, with a "toward risk" or "away from risk" badge | the plain words; no badge |
| Trade Desk environment (`tradeEnvironment.ts`) | "all flashing risk-off" at two stressed markets | "two or more of the six outside markets are under stress" |
| Regime headline text (`headline.ts`) | "leadership rotation, risk-on vs risk-off" | each sector's price return against SPY |

Left as they are: the market-state label (`shared/marketState.ts`), whose lines are hand-set and say so; the Trade Desk's regime score (`regimePredictor.ts`), hand-set; the early-warning card, whose lines come from its own history; dealer-gamma labels, which are the sign of a modelled figure. None of these has been tested against made-up markets.

The washout record rescales closes stored before a usual split (2, 3 or 4 for 1, 3 for 2, and the reverse, within 2%) and dates it in Details; a step that matches none drops the older rows.
