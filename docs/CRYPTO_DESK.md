# Crypto desk charter

Standing directive (owner, 2026-10-27): build a professional-grade, profitable
trading system for meme coins. "Profitable" is a measured result, never a
claim: the desk records what its rules would have done, net of cost, and
labels the result with the tests it passed. This file is the desk's memory:
what it is for, where every number comes from, how it is calibrated, how it
is verified, and how it is reviewed. Read it with AGENTS.md before touching
anything under the Crypto tab.

## 1. Goal and the standard

- Find Solana meme coins early enough, with enough exit liquidity, that a
  small fixed position can be ridden toward a stated target; grade every
  signal; let the graded record, not the narrative, decide whether the rules
  pay.
- Every number shown is correct arithmetic on a named source, labelled with
  its data state and its rule version. A reader must be able to recompute it.
- Missing, stale, blocked, partial and observed-zero are different states.
  Failed collection is never zero activity, never a healthy read.
- Scores are heuristics. A graded sample under the gate is counts, not a
  claim. Passing a predefined test is not a forecast.
- The desk reads and grades. It never places orders. Execution, if it ever
  exists, lives in a separate private executor with a stake-only wallet, a
  daily loss cap and a kill switch, and starts in approve-each-trade mode.
  No wallet key ever touches this repository (public).

## 2. Data: sources, retention, access

Public, keyless feeds only unless the owner approves a keyed service.

| Need | Source | Cadence | Retained as |
|---|---|---|---|
| New pools | GeckoTerminal new-pools | 60 s | `tracked` (memory, 220 cap) |
| Pair state (price, cap, FDV, liquidity, volume, buys/sells) | DexScreener pairs | ~75 s per 90-name batch | candidate fields; samples feed the peak |
| Price cross-check | Jupiter price v3 | per candidate | `jupState`, `jupGapPct` |
| On-chain facts | public Solana RPC (`getAccountInfo`, token largest accounts via indexed RPC when available) | once per candidate, retry 30 min while unread | mint/freeze authority, top-10 share + method |
| Named risks, LP lock | rugcheck summary | once per candidate | `rcRisks`, `rcLpLockedPct` |
| Majors | Coinbase and Kraken tickers (direct) | 60 s | majors snapshot; desk risk |
| Perpetual funding and open interest (BTC, ETH, SOL) | Bybit V5 tickers and OKX v5 public funding-rate / open-interest (keyless) | 120 s | memory only (open-interest history ~3 h); compact copy in every signal's `features_json.derivs` |
| Social | Bluesky search, pump.fun replies | 90 s | social score with coverage state |
| Narrative | RSS feeds + term list | 5 min | narrative heat |
| Signals | SQLite `crypto_signals` | on verdict change | one row per WATCH/ENTER with features and risk JSON and `rulesVersion` (rows before 2026-10-27 are unversioned; the expectancy basis states the version mix) |
| Grades | grader 10 min; horizon pass; momentum peak sampling | continuous | outcome, peak + depth, horizon mark + depth |

Retention: signals and grades are kept indefinitely (they are the sample).
Candidates leave memory after 48 h without a signal, or when the tracked set
is over its 220 cap: an unscored arrival inside its first momentum cycle
(5 min) ranks above every PASS and below every WATCH and ENTER, so a flood of
new pools can displace PASS names only; the lowest keep-rank goes first
(unscored and never answered, then PASS, then arrivals, then WATCH, then
ENTER, lower score first). Market cap has one basis everywhere
(`shared/cryptoCap.ts` capOf: DexScreener marketCap, else FDV, basis recorded
on the row as `features_json.mcapBasis`), and a row is sampled and graded on
the basis it was recorded on (`capOnBasis`): an FDV entry is never called
RUGGED against a marketCap that appears later, and a row whose basis stops
being reported is unpriced on that pass, never priced on the other number.
GeckoTerminal never overwrites the market cap or FDV of a DexScreener read
younger than one cycle (its price and liquidity still refresh every 60 s);
when DexScreener has been silent on a pair for longer than that (an outage or
a dropped batch), GeckoTerminal's market cap and FDV fill in as before, and the row records whichever basis that read carried. Rows the
horizon pass cannot price are marked NO_DATA, never deleted: survivorship is
measured, not hidden.

Where paid feeds get their data: the same chain and the same public
endpoints, indexed faster. The next keyless step up is a Solana RPC
websocket on the pump.fun and Raydium program logs (launches and
graduations the second they land). Keyed services (Helius, Birdeye, X API,
a Telegram bot token) need the owner's approval before any code reads them.

## 3. Rules: the versioned book

`shared/cryptoRules.ts` holds every threshold with `CRYPTO_RULES_VERSION`.
The engine, the grader and the verdict import it; none carries its own copy
(tests/quant/crypto-rules-version.test.ts pins the content hash to the
version and greps the engine for literals). Every signal row stores the
version it was produced under. A changed number is a new version; grades
from different versions are never pooled without saying so. The exit-plan
record (`server/exitPlanBook.ts`, `shared/exitPlan.ts` planRecordByVersion)
headlines the current version and keeps every earlier version summarised on
its own, so a bump never erases the sample it was learning from; the desk card
lists the earlier versions under the headline. Each plan is priced with the
fees and size it started under (PlanState.pricing); the no-data cutoff and the
sample gate are the current book's; a plan still open across a bump keeps its
starting label but walks on under the current levels.

Verdict path, in order: hard kills (mint or freeze authority active;
liquidity missing, $0 or under the floor; exit door liq/mcap < 3%; 1 h
change <= -55%; honeypot pattern of >= 25 buys with zero sells observed) ->
PASS (code hard_kill) whatever the score. Above the entry cap ceiling ->
retrace WATCH from score 55, else PASS. Then the score and flow floors, then
the fail-closed gates in this order: flow sustained (accel floor on 2 of the
last 3 refreshes), security read, Jupiter agree or watch, sells observed in
the last hour, top-10 share read, pair data fresh (`freshness`), desk risk
on. Only then ENTER. Every
rejection carries a verdict code the card shows. The served feed re-applies
the desk-risk gate at read time, so a desk that went off between refreshes
never serves a stale ENTER. It also holds at WATCH (code stale_data) any
ENTER whose pair data was last refreshed more than
`freshness.enterMaxAgeMinutes` (10) ago: a pair DexScreener stopped
returning used to keep its last ENTER until the 48 h eviction. Normal
refresh reaches every tracked name in about 4 minutes (220 names, 90 per
75 s tick), so the limit is about two and a half missed cycles. The
refresh rotation orders on the last answered attempt (a chunk is stamped
only after its call returns), so a pair DexScreener stopped returning does
not hold a slot every tick and a failed call does not push its names back. The scorer applies the same
limit (a re-score on the security or social tick without a pair refresh is
WATCH stale_data and records no row at all), and the feed, the
autopsy's "tracked" line and the AI prompt read one served verdict
(shared/cryptoVerdict.ts servedVerdict: stale first, hold reasons first).
Version 2026.11.16-1 (the stated "at least one sell observed in the last hour" gate is now enforced on an observed zero; no number changed).
Version 2026.11.17-1 (flow.accelMinAgeMinutes = 10): volume acceleration is the 5-minute volume pace over the
pace of the last hour, or of the coin's own life when it is younger than an hour, and is not read on a coin
under 10 minutes old. Before, the hour's volume was divided by 60 for every coin, so anything under 5 minutes
old read exactly 12x (shared/cryptoFlow.ts).
Version 2026.11.18-1 (watch.fade = after 60 min, accel under 1x on 3 refreshes in a row): a row that scores
like a forming setup but is past its first hour with the 5-minute volume pace under the hour's on each of the
last three refreshes is a PASS (code watch_faded), not a WATCH. Read live on 2026-11-18: the Watch list held
three coins 1.3 to 1.6 days old, two at 0.5x and 0.7x acceleration and about $3k of hourly volume, labelled
"setup forming, waiting on flow confirmation". Only an observed low reading fades a row: an unread acceleration,
fewer than three refreshes, or an unknown age does not. ENTER, the score and every grade are unchanged.
Limits of the fade rule, stated: it is a relative measure (5-minute pace against the hour's) with no absolute
volume floor, so a busy coin that is merely slowing fades too, and a steady coin near 1x can move between
WATCH and PASS (no new row is written for the same pair and day). Three refreshes span about 2.5 minutes with
90 or fewer tracked pools and about 7.5 minutes at 220, so they can sit inside one 5-minute window. A pair
whose data is stale is not faded. A faded coin is a PASS for every purpose: no candle reads or bundle retries,
and it ranks with PASS rows when the tracked list is over its cap; its open rows are still peak-sampled,
graded and given a second look while it is tracked. A coin first seen already old is listed as forming for its
first two refreshes. The retrace WATCH above the cap ceiling (mcap_ceiling) is not covered by this rule. The
contract autopsy is a single read, so it cannot show a fade. In the verdict path the fade sits after the
ENTER chain and before forming.

Funding and open interest are a recorded, descriptive regime readout, not a
rule. Funding is the exchange's decimal rate per funding interval (positive:
longs pay shorts); a per-8-hour figure is shown only when the venue states its
interval; open interest is shown only as the change between the desk's own
successive reads about an hour apart (unit-free; "building" for the first hour
after a restart). A blocked or malformed venue is "unavailable" with its
reason, never zero. The replay can bucket `features_json.derivs` once rows
carry it; a gate on it would be a new pinned rule version chosen from that
record. OKX response shape follows its public docs and was not reachable from
the build sandbox: Settings -> Verify live data is the first live check.

Second look (shared/secondLook.ts, version second-look-2026.11.17-1; not a rule-book threshold, so the rule
version does not move). Each coin's first signal is written about two and a half minutes into its life, before
the holder, authority and Jupiter reads land, and the 2026-11-17 candidate readout found no rule set on those
rows that held up. Each tracked coin now gets ONE more row, written on the first fresh refresh between 30 and
90 minutes after its first logged signal, whatever it has done (time is the only trigger). The row is stored in
crypto_signals with verdict LOOK2 and is graded, peak-sampled and horizon-marked from its own cap and liquidity
by the same code as every other row. It is never a coin's first signal: it is excluded from the desk counts, the
expectancy sample, the signal list, the replay sections 1 to 5 and the exit-plan book, and read only in replay
section 6, against the same coins' first signals. No row is written at or above the target cap, or when the cap
or pool reads missing or zero through the whole window (nothing can be measured from it); those pool windows are
counted. Any rule built on second looks is a new rule-book version, reviewed, and judged on rows after it.

## 4. Calibration: how a rule may change

1. The record decides. `summarizeExpectancy` grades first-ENTER-per-coin
   signals under three exit rules (graded = limit sell at the target or the
   grader's close; hold = the 72 h mark; peak = ceiling), net of pool fees and
   constant-product impact on both legs at the depth that existed.
2. Gate: 50 graded first-signals with a no-data share of 20% or less. Below
   it, INSUFFICIENT DATA, whatever the survivors did.
3. Labels: PASSES PREDEFINED TESTS (mean net > 0 and the share-positive
   Wilson lower bound > 50%), MIXED RESULTS, NO DEMONSTRATED EDGE,
   INSUFFICIENT DATA.
4. A rule changes only from accumulated evidence over a version, split
   in-sample / out-of-sample when the replay exists, never from one trade.
   The change is a new version with its pin, its reason in this file, and
   the old version's record kept.
5. Review cadence: every 25 graded first-signals, a written note from the
   ledger (hit rate, average win, average loss, drawdown, which lanes paid,
   recurring misses) goes into docs/BATCAVE_STATE.md.

## 5. Math that must stay exact

- Cost: Q = liquidityUsd / 2 (quote side); buy value `Q·x/(Q+x)`, sell
  proceeds `Q₂·v/(Q₂+v)`; dex 0.25% + platform 1.0% once per leg; $0.25
  priority once per leg (all from the rule book's `cost`); net = proceeds −
  size. Break-even by bisection.
- Sizing: floor(min(liquidity × 0.5%, $400)). The exit is the constraint.
- Desk risk: (BTC mid − Kraken 24 h VWAP) / VWAP; off at ≤ −5%; a stale or
  failed venue read, or a majors read older than 10 min, is unknown (fails
  closed, live and at restart).
- Grades: HIT_5M when the sampled peak reaches the target; RUGGED when
  liquidity < 15% of entry or cap < 10% of entry; DOUBLED when the peak
  reached 2× entry by the horizon; DEAD otherwise; NO_DATA when unpriced
  past the horizon or when the entry cap was missing.
- Wilson 95% interval for the share positive; survivorship share
  noData / (n + noData).

## 6. Verification: every run, on the owner's server

Settings -> Verify live data runs `/api/verify/live`. The crypto section
(shared/cryptoVerify.ts) runs whether or not Schwab is connected:

- reach: /api/crypto/feed, /signals, /community, /health answered (these
  payloads carry per-section states, not a top-level dataState; the
  arithmetic checks below read the states that matter);
- gates: no ENTER row with an active authority, an unread top-10, a missing
  Jupiter check, a desk that is off or unknown, liquidity under the floor,
  a cap above the ceiling, flow under the floors, or pair data older than
  the freshness limit (or with no read time);
- sizing and round-trip cost on every row equal the book's arithmetic on
  the liquidity the row was sized on (`risk.sizedOnLiquidityUsd`); a card
  whose served liquidity moved more than 1% from that basis (the scanner
  refreshed it without re-sizing) is counted as stale, and the card states
  the basis;
- desk risk on the signals payload equals the arithmetic on the majors
  payload of the same run;
- expectancy bookkeeping: shares, gate and label consistent with the book;
- funding and open interest: signs, per-8h arithmetic, units (a plausibility
  band that catches gross unit errors only) and freshness agree with the
  row's own fields;
- the rule version is on the payload.

Stale, unavailable and skipped are their own states, never pass.

## 7. Review: the standing reviewer

Every change under the Crypto tab gets an independent review by an agent
briefed with docs/REVIEWER_BRIEF.md (goal, approach, rules, sources, the
states, what counts as a wrong number). The reviewer reads code and runs
edge cases; it does not take the author's word. Findings are MUST-FIX
(wrong number or false state), SHOULD-FIX, VERIFIED-OK. MUST-FIX items are
fixed with a regression test before merge. Review reports are summarised in
docs/BATCAVE_STATE.md with the PR number.

## 8. Roadmap (in order, each a bounded PR with tests)

0. DONE 2026-10-27 (PR #32): funding and open interest recorded on every
   signal (descriptive; next step is bucketing it in the replay once rows
   carry it).
0b. DONE 2026-10-29 (feat/crypto-autopsy): contract autopsy + holder-dump
   stress test (`GET /api/crypto/autopsy?mint=`, `shared/cryptoAutopsy.ts`).
   Paste one mint; the desk reads it once, scores it with the same
   `scoreCandidate` and pinned rule book, and lists every kill, flag and
   entry gate as pass / fail / unread with the rule's own number. It stores,
   tracks and grades nothing. Sustained flow is always "unread" (one snapshot
   cannot decide a 2-of-3 rule). Stress test: closed-form constant-product
   arithmetic (quote side = liquidity / 2) for the top-10 holders selling
   25 / 50 / 100% of their stake; a stated model, not a forecast. Next in
   this lane: personal trade journal, then creator-wallet / block-0 checks.
0c. DONE 2026-11-07 (feat/crypto-history-cards): per-candidate observation
   history (liquidity, cap, top-10 per refresh; ring of 60 in memory, not
   served raw). Card readouts from it: liquidity velocity (measured percent
   change over the readings in the last hour with the span and worst single
   step; "insufficient" under 3 readings, never a number) and exit-cost stress
   (the sized round trip at 25/50/75/100% liquidity pulls, the same
   constant-product arithmetic as the card's cost; "no exit" at 100%). Both
   descriptive; no rule or threshold changed. Next in this lane: persist the
   path of each first-ENTER (so a post-mortem card can show what it did), then
   holder history.
1. Replay / backtest: run the current rule version over the logged history,
   split by date, report hit rate, average win, average loss, max drawdown,
   net of cost; fills the sample from history. (Fastest path to an answer.)
2. Launch-source facts: pump.fun / LetsBonk / Moonshot / Raydium origin,
   graduation time, bundled first buys, dev-wallet behaviour; gate ENTER.
3. Catalyst layer: calendar + news entities + social velocity -> "narrative
   attached" with the entity named; measured as its own lane in the record.
4. Jupiter quote for the stated size and liquidity velocity (LP added or
   pulled over 15-30 min); RPC websocket on launch programs.
5. Paper executor: simulated fills at real quotes with modelled priority
   fee and failed-transaction rate; grade those fills.
6. Only after the record passes out of sample: a private executor,
   approve-each-trade first.

## 9. What is not claimed

No win rate, no edge, no probability. The desk removes trades that lose by
construction and records the rest. "Profitable" is written on the card by
the sample, when the sample exists, and only for the rule version it was
measured on.

Beside the prompt, "Open in FOMO" (CoinDesk.tsx) and the "fomo" chip
(CoinLinks.tsx) both read shared/fomoLink.ts, the ONE source for FOMO links:
`fomo.family/tokens/solana/<mint>`, a pattern on the card since 2026-11-03
with no documentation behind it (FOMO publishes no per-token URL or scheme as
of 2026-11-12), so the card states it as unverified until the owner's tap
settles it. The desk-card button also copies the mint, so if the pattern
lands on FOMO's home page the address is pasted into the app's search. The
desk sends FOMO nothing and places no order.

### The 1-minute tape (measurements, no rule)
`shared/cryptoCandles.ts` reads GeckoTerminal's keyless 1-minute OHLCV for
ENTER and WATCH pairs, in two cases only (since 2026-12-28): a person opens the
coin's tape, or the coin's first signal row is owed its one tape (from 11
minutes of life, up to 15 minutes after the signal, a second try after 5).
Every call shares one allowance of 5 a minute (section 12). It measures what the desk's ~4-minute refresh
never saw: the window high (the launch high only when the window reaches the
launch), the FIRST local dip after it and the DEEPEST low after it (two
different things, both recorded), whether 90% of the high was reclaimed and
how many minutes after the first dip, upper and lower wick share of range over
the last 10 candles, up-close share, volume over the last 5 candles against
the 5 before. GeckoTerminal skips minutes with no swaps, so a candle is a
traded minute and the span is stated beside the count. A tape whose last
candle is over 15 min old, or whose latest read failed after a good one, is
STALE: the numbers stay, labelled as the last good read. The card shows the
sentence with the method inline; the pair's FIRST ENTER/WATCH row (the one
the grader correlates) is back-filled with the tape when the first read lands,
with `minutesAfterSignal` recorded, since that row is written in the same pass
the pair becomes eligible for a read; later rows record the tape as of the
refresh.
No score, verdict, trim, stop or horizon reads them. A candle feature enters
the rule book only when the graded record shows it separates winners from
losers, as a versioned threshold with its own review.

## 10. The card with nothing to type (Build K, 2026-12-28)

`shared/cryptoSteps.ts` is the one place a coin's face is worded, at most 40 words in every state
(tests/quant/crypto-steps.test.ts). It holds no threshold.

- Listed coin (Enter or Watch), five lines: Entry; First (the rule the served verdict code is waiting on, with
  the number read or why it was not read); Trim (the market cap at each trim); Exit; Record (the exit-plan
  record of the current rule version with its n, "no record yet, n=0" when empty, no rate under the gate).
- Caps count from the cap now, or from the entry ceiling when the coin is above it. They are not the caps an
  earlier Enter row is graded on (that row keeps its own entry cap).
- After the first trim the exit moves up to the entry cap; the face says so ("$273K, $420K after trim").
- The copied AI prompt, the face and the plan's lines count from the same entry cap (`planEntryCap`).
- An opened card gives the graded plan first; it is the only one called "The plan". Below it is the owner's
  "Example with a 10% loss limit, not the graded plan", at the plan's own final size.
- Cut coin, one line: the first rule it failed, with the number and the limit. The Pass section shows the
  count by reason without a tap; it covers the coins the feed serves (at most 80), not every tracked pool.
- Size comes from the pool as it is now, never above the engine's figure. A saved bankroll can only make it smaller; no read waits for it.
- Kept, each behind a tap, 13 boxes: contract address (1); bankroll (1); community token address and label
  (2); cost of a round trip: size, pool, fees, trades (4); hold-or-rotate: step multiple, dip, other coin's
  multiple, timing slider, cost (5 kinds; the step boxes repeat for each step).

Exit arithmetic checked by hand on three sample coins (same test file), $100 in unless said:

| Coin | Path | Net by hand and by code |
|---|---|---|
| $400K cap, $60K pool | half at 2x, a quarter at 4x, the rest at 0.95x | +115.77% |
| $300K cap, $40K pool | straight to zero; or half at 2x and then zero | -100%; -3.80% |
| $250K cap, $8.5K pool | first read past the exit is 0.6x with $6.6K left | -44.19%; -43.42% on the rule's own $42 |

The -35% exit is a level, not a promise: a coin that gaps to zero returns nothing. The record is quoted on
$100, which is more than the sizing rule allows in a pool under $20K, so fees and impact there are not the
rule-sized position's.

## 11. Intake: what the record says about tightening it (2026-12-28)

No threshold changed; the version stays 2026.11.18-1. The live record could not be read (the site is down), so
this rests on the readings already written in docs/BATCAVE_STATE.md and docs/MASTER_FIX_LIST.md:

| Idea | Evidence on file | Answer |
|---|---|---|
| Only coins past 10 minutes and over $100K cap | newer half 7 of 55 won, mean net -69.9%, against 59 of 197 and -64.0% for structure only (2026-11-17) | no: it did worse |
| Two-sided trading | 18 of 97, -67.7% | no |
| One sign of attention | 8 of 44, -59.8% | under 50 coins: counts only |
| A higher score floor | 17.8% against 13.1% won, called a weak separator (2026-12-06; n of each half not on file) | not enough |
| A top-10 holder limit | not recorded on any coin with a known outcome (2026-12-06) | cannot be judged yet |

Proposed to the owner, in order: (1) when the site is back, read replay section 6 (the second look, 30 to 90
minutes in) once it has 50 priced coins, and set the intake there if its newer half holds up; (2) then the
top-10 holder read. Either would be a new rule version, reviewed, judged on later coins only. Stated so that
"n=0" is not misread: no Enter had been issued as of the last note on file. The score needs 70, and a coin with
no flags and no name or headline match tops out at 60 (docs/PRO_REVIEW_2026-11-17.md, C1).

## 12. Data sources: what each gives, its limits, and the recommendation (2026-12-28)

Limits are the ones recorded in server/sources/registry.ts; Jupiter and GeckoTerminal were read again on
2026-12-28. No source was added. None could be tested live (the site is down).

| Source | Gives | Limits | Recommendation |
|---|---|---|---|
| DexScreener | price, cap, pool, volume, trade counts: the main input | third party; fields can be missing; cap can be FDV only | keep |
| GeckoTerminal | new pools, 1-minute candles, daily closes of watched tokens | keyless page: about 5 calls a minute, shared by address, lower when busy, not for scheduled polling | now held to 5 a minute (below); a free Demo key is the owner's choice |
| Jupiter price | the second price | keyless 0.5 requests a second; no price for some coins | keep |
| Solana public RPC | mint and freeze locks, top-10 holders | rate limited, not meant for production; holder read often missing | change second: a keyed RPC such as Helius (owner) |
| rugcheck | locked pool share, named risks | cached; terms not published | keep as a flag only |
| Pump.fun launch listener | launches, names, makers | misses launches while reconnecting; keeps 3 days | keep |
| pump.fun replies (unofficial) | reply counts | undocumented, can stop without notice | keep out of the score; drop first if it fails |
| Bluesky search | mention counts | capped, easy to fake, thin on coins | keep out of the score |
| CoinDesk, The Block, Decrypt | headline words | titles only | keep |
| Coinbase, Kraken | Bitcoin, Ether, Solana direct from the exchange; the desk-risk read; Majors bars | samples, not a stream | keep |
| Bybit, OKX | funding and open interest | can be blocked by region; no rule reads them | keep, context only |
| CoinGecko | a reference price | read only with a free key; off otherwise | leave off |

Are they the best available? For free, keyless data, close to it: every needed fact has a reader and the price
has a second source. The two weak points are GeckoTerminal's terms and the holder read; each needs the owner.

GeckoTerminal, since 2026-12-28 (`shared/geckoBudget.ts`, `server/geckoTerminal.ts`): one allowance for the whole
server, 5 calls in any rolling minute. The pool search keeps 2. Opened coins, owed signal-row tapes and watched
tokens' daily closes (read only while their card is open) share the other 3; the last two get 2 at most. A 429
pauses everyone for 1 minute, then 2, 4, up to 30. When the allowance is used up the card reads "not read" with
that reason and when to try again. The count is kept in memory, so a restart starts it afresh.

- Grading outcomes works within this: it reads DexScreener only.
- The tape on the signal row should fit: one or two calls a coin, 2 a minute allowed, against about 70 new
  signal coins a day (3,154 on file 2026-11-17, 4,519 on 2026-12-06). In a burst some miss their 15-minute window
  and stay "not recorded". Later signal rows of the same coin, second looks included, usually hold no tape now.
- Not solved: the pool search is itself a scheduled poll, 2 a minute. It is inside the rate, but the page calls the
  keyless service "not suitable" for scheduled polling. Finding new pools cannot work without it today, so full
  compliance needs a free key or another source. That is the owner's choice.
