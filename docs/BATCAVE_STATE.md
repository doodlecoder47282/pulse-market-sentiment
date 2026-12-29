# Batcave checkpoint

Updated: 2026-12-28 (the section for that date is the last one in this file). This is a compact handoff, not a live-health certificate.






## 2026-12-06 (4:55 to 6:15 AM ET): unattended by owner instruction

#300, #301, #303, #304, #305 live; #302 in CI. Detail: docs/MASTER_FIX_LIST.md, the section of that name.
Process that worked: one merge script that waits for each reviewer-cleared pull request's own CI run and
squash-merges it at that commit; stacked branches merge main and keep both sides by hand.

## 2026-12-06 (overnight): collector, areas, copy image, flow audit

Shipped #291 and #293 to #297; #298 in CI. Detail, findings with numbers and what is not verified:
docs/MASTER_FIX_LIST.md, "Night of 2026-12-05 to 12-06". Rules learned: CI runs only on `feat/**` and
`main`; there is no local type check in the replaced container; ask the owner one multiple-choice question
when two guesses at a layout complaint have missed (it settled "too wide" in one answer).

## 2026-12-04: one environment, and it is the one the owner uses

Live address: `pleasant-reprieve-pulse.up.railway.app` (Railway project "miraculous-inspiration", environment "Pulse", connected to `main` since 8:12 PM ET). The second environment "production" was deleted at 10:58 PM ET on the owner's instruction. From 11-23 to 12-04 the owner's address had been frozen on #153; detail in docs/MASTER_FIX_LIST.md ("Where the site runs").
Merged 12-04: #278 to #281. First live read of the direction call, the sector, volatility, charm and vanna rows and "What options cost here": 12-04 evening, SNDK and SPY.

## 2026-12-03 (afternoon): the direction call, by owner instruction

The owner asked for a graded direction on the ticker read (it replaces "no score, no direction" there). What exists: shared/tickerLean.ts (votes, weights, score, grade, the volatility cap), shared/leanHistory.ts (ten-year count of the close-based votes, split by the fear gauge's band), shared/sectorFund.ts (ticker to sector fund), server/tickerLean.ts (composition, the saved call, grading; rules version 2). Voting: trend, momentum, RSI, volume (after 10:30 AM ET), gamma room, strength against SPY, market backdrop, sector fund against SPY, the fear gauge against its three-month reading. Listed and not voting: gamma weight, option pricing, option flow (and charm, vanna): each waits on its direction being settled. The score is not a probability and the card says so; the saved record and the history count are the only frequencies shown.
Also merged: #275 (fewer background feed requests), #277 (Trade Desk brief targets and cutoff).
State at 5:15 PM ET: Schwab is disconnected (refresh token rejected at about 4:31 PM ET); the owner must reconnect from Settings. Nothing since #275 has been read on live data. Detail and the measured figures: docs/MASTER_FIX_LIST.md, update of 2026-12-03, 5:15 PM ET.

## 2026-12-02 and 2026-12-03 (morning): the ticker read after first contact with live quotes

Merged #261 to #268 (targets within reach, the flow line, one outlook per ticker and the ticker lookup, the play record, the S&P past-moves section on Signals, three rounds on the priced range); #269 (fewer feed requests) merging at the time of writing.

Records running since 2026-12-02, 9:45 AM ET: priced ranges (`implied_ranges`, graded at the expiry day's close) and play plans (`play_plans`, graded each session). First play grades: 4 of 6 fired, none reached target or stop the same session.

Lessons:
- A calculation that passes on made-up chains met three different real causes on one ticker in two days (two strike series, a request sized from a guessed strike step, quotes rough by one point over a hand-set limit, then strikes that simply are not listed yet). Each needed the card to say its own reason before the next cause could be seen. Put the refusal reason on the page first.
- The desk's own request limit was hit by reading three tickers in a minute. New cards are costed in feed requests before they ship, not after.
- A reviewer's must-fix is checked against the code before it is acted on: two of this week's were mistaken (an attribute order, the order of two conditions), and were left alone with the reason recorded.
- The browser bridge can drop mid-day. A live read that cannot be made is reported as not made, with what the owner would see either way.

## 2026-12-01 (evening): the ticker read, parts 1 and 2, and the play card

Owner direction (3:35 to 6:01 PM ET): a friend asked of the SNDK gamma map "show me this information is useful and give me a prediction"; the owner wants every ticker on the Chart tab to carry its own outlook: levels from every source, the option-implied pricing ("the PDF calculation"), history after moves like today's, macro where it matters, and a "how to play it" plan in the style of a desk sheet. The master list is on hold for it.

Merged: #254 (the hold and plan; a smoke-test fix), #255 (priced range and record), #256 (past moves), #257 (the read), #258 (one ticker per tab; uneven strikes), #259 (play card, macro ties, after-hours price) merging at the time of writing.

Rules kept: every card says what it rests on; counts, never a rate without n; no score and no direction pick (the play card shows both sides by stated rules and says it has no record); each change reviewed independently before merge, and every review found defects that were fixed first.

Mistakes and lessons:
- Told the owner SNDK closed at 91.78 from a chain's after-hours underlying price; it closed 93.87. Corrected explicitly. A chain's underlying price outside the session is not the close.
- A scripted conflict fix cut a route block in half; the suite caught it before the push. After a scripted merge fix, read the merged block, not only the conflict count.
- Building one branch on top of an unmerged one meant a conflict at every squash merge. Cheaper: wait for the merge, or keep follow-ups in files the earlier branch does not touch.

Browser rule in use: the owner's pane was visible all evening, so nothing in it was navigated; live reads were made in a second tab opened for the purpose and closed after.

## 2026-11-18: protocol book and level-hit log (item 5, part 2)

- `shared/protocols.ts`, book `2026.11.18-1`: three if-then rules for SPX taken from the owner's own description,
  every threshold hand-set and untested. (1) At the wall above, VIX firm, tech lagging: the rule's outcome is 20
  points down in 90 minutes; cancelled 10 points above the wall. (2) Sweep and reclaim: 2 to 10 points under a
  support level inside 20 minutes of completed bars, latest completed close back above; outcome 15 points up in 90
  minutes; cancelled at or under the sweep low. (3) News window: tier-1 release within 30 minutes ahead or 15
  behind; not graded; the other two cannot arm with it. Nothing arms in the first 15 or last 90 minutes, so every
  horizon ends inside the session.
- `server/protocolEngine.ts`: each session minute reads the board, logs levels each ticker crossed (`level_hits`,
  last 500; only a level at the same price on both reads counts) and logs a protocol when every condition is met
  (`protocol_events`); grades on 1-minute SPX bars every five minutes. An unread input is never "met": a stale or
  age-unknown quote leaves the price, the tech read or the VIX read unread, and a stale option map leaves the wall
  unread. Demo stores nothing. No message or order is sent.
- Record is counts only ("untested: 0 graded" until graded; "too few to judge" under 30). No rate is formed. A rule
  can arm again after its horizon; same-day events are not independent (stated on the card).
- Copy: the outcome is attributed to the rule's author, never stated as the desk's forecast; structure is a
  category ("bearish, defined risk"), no instrument named.
- `GET /api/desk/protocols`; `DeskProtocols.tsx` under the level board.
- Open for the owner: his own rules to replace or extend the starter three; the sample floor (30 here, 50 in the
  crypto brief); whether level hits should also go to Discord (nothing is sent today).
- Tests: `tests/quant/protocols.test.ts`.

## 2026-11-18: level board on the Trade Desk (item 5, part 1)

- `GET /api/desk/board` (`server/deskBoard.ts`, pure parts in `shared/levelBoard.ts`): SPX, SPY, QQQ, VIX, /ES, /NQ.
  Per ticker: quote, prior-day high/low/close, prior-week and prior-month high/low/close, week and month open,
  classic pivot P/R1/S1 (not for VIX), today's open and 30-minute opening range (once over); SPX also carries the
  nearest-expiry map's pin, wall above, magnet below, flip and straddle range.
- After the close the board is for the next trading day, so the session just ended is the "prior day".
- Bull case / bear case for SPX: the levels above (below) the price in order and the first level on the other
  side. Descriptive, no odds. Tech read = QQQ day change minus SPY (0.25 points, hand-set); VIX firm/soft at 1%.
- Each ticker states what was not read. Whether Schwab serves /ES and /NQ quotes is known only from its answer.
- `client/src/components/DeskBoard.tsx` sits at the top of the Trade Desk. Tests: `tests/quant/desk-board.test.ts`.
- Next (part 2): level-hit log and the protocol engine on top of this board.

## 2026-11-18: the defects the owner named on the live site

- Heatseeker "$SPX UNAVAILABLE: no strikes with data inside the display window" every evening: with no expiry asked,
  the builder picked today's expiry after it had settled and then dropped every contract in it. It now picks the
  nearest key with an unsettled contract; a settled expiry asked for by date says so. The default chain window is 5
  days (was 2) so the next expiry is in the read over a weekend or holiday.
- "SPY - Projected Path" on Models: on Railway the Python sidecar is not installed, so no band has ever been drawn
  there. With no band the panel is titled "intraday tape (no projected path drawn)" (or "no projected path drawn" with no bars), gives the reason in neutral
  text and says where a projected path for $SPX is when one is available (Today block on Signals). An empty tape now carries the feed's
  own reason instead of "feed failed or empty".
- Models path chart, numbers unreadable on the left: a level within 6% of the chart range of the price had its
  label painted over by the path start. Those labels sit on the right edge (`shared/chartLabels.ts`).
- "Levels default to QQQ": no panel defaults to QQQ (Heatseeker defaults to $SPX, pivot projection to SPY). QQQ is
  only shown when its button is tapped; the likely cause was Heatseeker $SPX being unavailable (first item).
- Tests: `tests/quant/named-defects.test.ts`.

## 2026-10-08: quant-fixes branch (PR to main)

Completed objective: apply the 37 fixes from the quant code review (Claude Doc
"Batcave Terminal - Quant Code Review"), with the user's priorities: Schwab is
always connected (no backup-data work: F1.1 and F12.3 dropped), and every
output, above all every dollar figure, must be accurate for any account size.
Cosmos kept as a tab with all trade instructions removed.

How: five workstream agents (data/time, options math, statistics,
validation/sizing/ML, labels/security), each reviewed by another, then an
integration pass (one expiry clock), a money-math audit of every $ output, and
an independent verifier that had not seen the work.

Evidence:
- Verifier: 33 of 37 DONE, F8.1 and F9.1 PARTIAL (no historical option chains,
  not enough real ML data yet; both relabeled and gated), F1.1 and F12.3
  dropped by the user. Five dollar checks match an independent Python
  recomputation (GEX per 1%, sizer at the ask with fees, 0DTE charm to
  settlement, theta to the close, Wilson and Kelly).
- Quant tests: 164 pass, 0 fail (`tests/quant`, run in CI and locally).
- CI (`.github/workflows/quant-fixes.yml`, report on branch
  `ci-reports-quant`): build passes; all 121 GET routes return the same status
  as main; no runtime errors; tsc error count checked per file vs main.

Visible behavior changes: sizers show 0 contracts until the new option-P&L
ledger has evidence; whale and 0DTE track records restart on real option
marks; many "calibrated" labels now read "not tested" or "no demonstrated
skill"; OU band and seasonal windows usually read "not significant"; Discord
cards are off until `PULSE_DISCORD_*` env vars are set; a public bind without
`BATCAVE_ACCESS_KEY` returns 503 on /api (override `BATCAVE_ALLOW_OPEN=1`).

Blockers (user action):
- Revoke and regenerate the Discord webhooks and the Schwab app secret: they
  are in public git history. Merging does not remove them.
- History cleanup is a destructive rewrite: only with explicit approval.

Known risks / not verified: live Schwab fields (settlementType, quoteTime on
$VIX, vega units), the SPX exchange fee (sizer requires it for index roots),
EOD brief still has hard-coded default weekly targets in routes.ts,
`data/greek_gradient.db*` still tracked.

Re-grade (independent graders, same rubric, branch at 8403510): overall
C- -> C+. Sectors: 1 B-, 2 B, 3 B-, 4 B-, 5 C+, 6 B-, 7 B-, 8 B-, 9 C, 10 C+,
11 B- (deploy blocked until webhooks/Schwab secret revoked), 12 C+. Full
table and fix-next list in the review doc. Top open items: ML feature log
mixes SPY/SPX scales; Models/Exposures read the CBOE chain as primary;
edge-survival card ignores the option ledger; picker T1 projection biased low.

## 2026-10-09: rounds 2-4 on quant-fixes (PR #3), HEAD 98ebb45

User rules added: Schwab is the ONLY source for stock/index/options data and
every calculation and ML input built on it (CBOE removed; when Schwab can't
answer, routes return 503 or a labeled partial, never delayed/old data or a
500). Closest-to-tick data via the Schwab Streamer (LEVELONE equities and
options, CHART_EQUITY; Schwab has no time-and-sales stream). News and crypto
from professional-grade external sources, tiered and labeled (official SEC,
Fed, BLS, BEA, Treasury, CFTC first; Coinbase + Kraken for majors;
DexScreener + Jupiter for Solana DEX). Agents ran on Opus 5.5 medium effort
(math, review, grading) and Sonnet 5.5 (mechanical work).

Process: 9 round-2 workstreams with rotating peer review and fix rounds,
5 round-3 workstreams from the re-grade's "needs code" list, a round-4 fix
pass, an independent verifier, CI on every merge.

Evidence:
- Independent re-grade at 36e2883 (before round 4): 1 A-, 2 A-, 3 B+, 4 A-,
  5 A-, 6 B+, 7 A-, 8 A-, 9 B+, 10 B+, 11 B+ (code), 12 B; overall B+
  (was C- at the start). Round 4 then fixed the graders' remaining
  "needs code" items; an independent verifier checked them (quarterly cone
  re-derived in scipy to the cent) and its 3 partial findings were fixed.
- Quant tests: 500 pass, 0 fail (local and CI). New parse test over every
  server/shared file (caught a bundle-breaking duplicate declaration).
- CI run 37912521652 (98ebb45): build OK; no route regressions; every head
  5xx is a 503 with dataState; access gate incl. fail-closed; tsc 163 vs
  main 182, no file worse than main.

What blocks an A on the remaining sectors is real data, not code: graded
live 0DTE/whale fires, 60+ real ML sessions and a promoted model, cone and
odds coverage on held-out data, historical option chains (paid, needs
approval), dealer open/close data (not offered by Schwab).

Blockers (owner action):
- Revoke/regenerate the Discord webhooks and the Schwab app secret (public
  git history). Delete pre-encryption backups/ (plaintext tokens).
- Set INDEX_OPTION_FEE_PER_CONTRACT from a real SPX trade confirm (index
  dollar P&L is shown before fees until then).
- Weekly targets live in the Heatseeker levels store (seeded with an old
  week's values; update them each week).
- Merging untracks data/greek_gradient.db* and the scheduler state file: stop
  the server before pulling on Windows.

Not verified live: Schwab Streamer login and index symbols ($VIX9D etc.),
strikeCount semantics, closePrice roll after 16:00, request sizes, Railway
deploy of the ML sidecar, client rendering in a browser.

UI follow-up (06c2e0c, CI 37947924832 green, screenshots in ci-reports-quant
shots/): regime banner reads "Regime unavailable" with the missing inputs
instead of "Neutral ... size down"; missing VIX change no longer treated as
0%; NET GEX shows "—" when unknown; header and page title say Batcave. CI now
screenshots all 11 tabs (desktop) and Signals (phone) on every run.

Next step: user reviews and merges PR #3; then one live session with Schwab
connected to confirm the streamer and the unverified fields above.

UX audit (CI 37953742495 at 4d51cb6, tests/ux/ux-audit.mjs, output in
ci-reports-quant ux/): 11 tabs x 6 viewports, Schwab disconnected. Result in
the Claude Doc "Batcave UX and Visual Audit": UX grade C+, 26 fixes ranked.
Top items: profane emoji splash, mandatory affirmation gate, Edge Lab shows a
score and SPX-scale "SPY" levels with no inputs, contradictory regime chips,
LIVE badge over failed models, raw JSON errors, phone tab bar hides 6 tabs,
~45% of a laptop screen is chrome, 13-59% of text under 10 px. No page
errors, no sideways scroll, tab switches 40-255 ms. Phone per-tab metrics
not measured (bottom bar lacks test IDs). No UX fixes implemented yet.

UX batch 1 (09c4ef9 + header follow-up; CI 37961552901 green: 507 tests,
tsc 163 vs 182, no route regressions, UX audit all six sizes incl. phones
via bottomnav-* IDs): splash deleted; pre-market checklist opt-in (Settings,
off by default, skip button, no scroll lock); Edge Lab gives "insufficient
data" with no score below 2 real inputs and hides SPX weekly targets for
non-SPX symbols or when unset/older than 7 days (tests/quant/ux1.test.ts);
regime rotation reports missing axes instead of "balanced" (dataState on
/api/regime); chip renamed "Rotation"; Models shows NOT BUILT and one
sentence instead of an error wall; raw HTTP/JSON errors replaced
(client/src/lib/friendlyError.ts); explainer copy fixed (no trade advice,
Take Five, News sources, slang); Take 5 moved into the header; last update in
ET. Phone CLS 0.28-0.34 -> under 0.05. Note: the audit doc wrongly said the
DISCONNECTED pill is not clickable; it already opens Schwab settings.
Remaining from the fix list: items 7-8 (phone nav, chrome height), 11-26.

UX batch 2 (edfd745..HEAD; CI 37983452339 at 2e516e2 green, tsc 162 vs
182, no route regressions): bottom tab bar (4 tabs + More sheet) below
1024px, tab row above; FX/crypto carousel removed from above the tabs; tab
explainers collapse to one line (content starts ~210px down on a laptop, was
~440); all text-[8-10.5px] raised to 11px and faded muted greys removed
(text under 10px per tab 6-384 -> 0-10, contrast failures 2-14 -> 1-4,
mostly separators); one brand-colored active tab; Connect Schwab notice on
Schwab-fed tabs; layout shift 0 on every screen. Canary rows narrowed after
that run (not yet CI-verified). Remaining: tap targets under 24px on touch
(42-79 per screen size, mostly chips), designed empty states per panel,
visual hierarchy, fonts, brand kit, professional mode, CI thresholds.

Vercel (user connected it 2026-10-09; user chose website only for now):
vercel.json builds the client (vite build -> dist/public) and rewrites every
/api/* call to api/unavailable.js, which answers 503 {dataState:
"unavailable"} so panels show "No Batcave server is connected". No server
code, secrets or Schwab access on Vercel. Production on Vercel follows main
(old UI with the profane splash) until PR #3 is merged; quant-fixes gets a
preview URL. Later: deploy the server (Railway was the earlier choice), set
VITE_API_BASE in Vercel, add CORS for the Vercel origin on the server, set
BATCAVE_ACCESS_KEY / BATCAVE_TOKEN_KEY, register the Schwab callback URL, and
rotate the exposed Schwab secret and Discord webhooks first.

Cleanup (f4d1d85 + CI dependency commit 7c21b60): removed unreferenced root
scripts, 8 unused components, 23 unused shadcn UI files, splash CSS, the 9
tracked ML model files (none had the current feature schema, so none could be
served; ml_service/models/*.lgb and *_meta.json are now gitignored runtime
outputs) and 21 npm packages used only by removed files. The dev workspace
cannot reach npm; .github/workflows/npm-add.yml installs/uninstalls from
.github/npm-add.txt and commits the lockfile. Speed Insights renders only on
Vercel builds (vite define __ON_VERCEL__). Kept on purpose: data/sessions,
data/analogs, data/mm-predictions (tracked runtime history; untracking would
delete the user's local copies on pull).

2026-10-09: PR #3 merged into main (8537193, CI 37998352961 green on its
head). Vercel production deployed 8537193 ("Deployment has completed");
the page itself was not viewed from here (workspace cannot reach vercel.app).
Merged work branches r2-a..i, r3-1..5, r4 still exist on GitHub: deleting
branches is blocked from this workspace; the owner can delete them in
GitHub > Branches (all are fully contained in main). Kept: ios-capacitor,
feat/capacitor-ios (unmerged iOS work, on hold), ci-reports-* (CI output).
2026-10-10: user bought Railway ($5 plan). PR #4 merged (d94e669): ML spawn
'error' handler (missing python crashed the server), railway.json health
check + npm run build, nixpacks.toml Node 20, analogs seed fallback for a
volume on /app/data, RAILWAY-DEPLOY.md rewritten (volume, variables incl.
PULSE_ML_AUTOSTART=0, keep the registered Schwab callback and use the
paste-back Connect flow). Not verified: an actual Railway build (no access
from this workspace).
User report: Railway variables were empty (invalid_client); then the Connect
button was a dud (disabled when /api/schwab/auth-url failed, no reason
shown; window.open after async blocked on Safari/iOS). PR #5 (480708c):
login button is a real link, copy fallback always shown, dialog explains a
missing access key or missing SCHWAB_* variables (auth-url now 503 with the
names), optional automatic callback /api/schwab/oauth/callback with a
one-time state (tests/quant/schwab-oauth.test.ts). Not verified live.
2026-10-11: user connected Schwab on Railway; panels still empty. Logs:
repeated 401 on trader/v1/userPreference (Trader API refused: app likely
lacks "Accounts and Trading Production"; streamer off, REST market data
unaffected), token refresh OK, no marketdata errors in the excerpt. PR #6
(ac5bd34): Settings "Test Schwab data" (/api/schwab/selftest: quotes,
daily history, chain, Trader API with plain-language results); intraday
minute bars fall back to the last session when the market is closed (were
blank all weekend); streamer retries a 401 every 30 min. Not verified live.
Next step: user redeploys, runs Test Schwab data, reports the four lines.

## 2026-10-11: product direction (user decisions, keep for every session)

Goal: a paid subscription service for self-directed Schwab investors, only
after it earns it. Decided with the user:
- Model A: each client connects their OWN Schwab account (per-user OAuth,
  read-only). Never serve one Schwab account's data to other users
  (redistribution: Schwab API terms + exchange OPRA/Cboe rules).
- Investors only: self-directed individuals; no order placement, no advice,
  no sizing instructions; disclosures reviewed by counsel before charging.
- Schwab commercial approval is required before other clients can connect;
  public reports (WealthLab, NinjaTrader) show it is slow; fallback is each
  pilot user registering their own individual Schwab app key.
- Proposal to Schwab drafted as a Claude Doc "Batcave x Schwab: Developer
  Partnership Proposal": https://claude.ai/code/artifact/aa5ae289-0995-407f-b5e2-e415fe90794a
  (asks Schwab for approval path, Streamer without Trader scope, token
  lifetime, display/derived-data rules, and their Greek/IV methodology).
- Gates before paid launch: (1) Railway stable 2 weeks, (2) Schwab commercial
  approval + counsel review, (3) 3 months of graded alerts published.
- Known single-user assumptions to remove for multi-client: token store is
  one row (schwabTokenStore.ts ROW_ID=1); schwab.ts REST cache, rate budget
  and Streamer are process-global; access gate is one shared key; Discord
  webhooks and schedulers are global.

2026-10-12 trust pass (bb59820, CI 38202063956 green: 511 tests, tsc 162 vs
162, UX budget all pass): the user's questions are now checks.
"Can I trust it" -> tests/quant/no-advice-language.test.ts (fails on
trade-instruction phrases in subscriber-facing text; personal-edition files
exempt with reasons). BATCAVE_EDITION=investor hides/403s EOD trade setups
and disables Discord trade cards; default personal edition unchanged.
"Does it fit my device / react to my touch / can I read it" ->
tests/ux/budget.json ceilings checked by ux-audit.mjs; the CI step now fails
when any is exceeded (ratchet: lower ceilings as screens improve). Fixed two
misattributed Take Five quotes. Next on this track: position sizer as a
plain user-driven risk calculator in the investor edition, live checks of
our Greeks/IV against Schwab's chain fields, tap targets under 24 px.

2026-10-12 design + access: color directions canvas for the user to pick
(Design artifact https://claude.ai/artifact/SYBtywydPiTERPHoahGKv6: today,
A Night Desk (recommended), B Institutional Navy, C Signal Contrast; sample
data). User wants a free website link before subscriptions: allowed shapes
are a labelled demo (no Schwab data) or invite-only per-tester deployments
on each tester's own Schwab app; a shared server showing the owner's Schwab
data to others is not (redistribution).

2026-10-12 iOS + free link (quant-fixes 522930b, 6c68583, cccbebb; not on main yet):
- iOS: Capacitor 8 project ported from ios-capacitor (no generated assets
  committed). .github/workflows/ios-build.yml compiles for the Simulator
  (Xcode 26.3, BUILD SUCCEEDED, launched, screenshot) and publishes
  Batcave-iOS-Xcode.zip to ci-reports-ios. Rebuild after UI changes by editing
  .github/ios-build.txt. Capacitor deps added via npm-add (devDependencies).
  User opened the folder instead of App.xcodeproj once; their Mac needs an
  update before it can run the iOS 26 simulator. Not yet run on a device.
- Demo edition (BATCAVE_EDITION=demo, docs/DEMO.md): server/demoMarket.ts
  simulates quotes, minute/daily bars and BSM chains behind schwabFetchMeta;
  Schwab never called, sign-in refused, /api read-only for visitors (loopback
  schedulers allowed), gate "open-demo", SAMPLE DATA strip in the sticky
  header, chips credit "Sample". 13 tests (tests/quant/demo-market.test.ts);
  526/526 quant tests pass locally. CI run 38207537360: demo guards all PASS,
  10 data endpoints return populated JSON, 0 page errors, strip visible.
  Not deployed: needs a second Railway service (owner step, usage cost).
- Testers (docs/TESTERS.md): each tester forks, deploys their own Railway
  service (investor edition) with their own Schwab individual app.
- CI run 38207537360 FAILED only on the UX budget: tap targets <24px rose by
  5 on phones/tablets and one clipped line, from live news topic chips,
  social posts and crypto rows (content varies by time), not from the demo.
  Fix by enlarging those chips (Chart engine/timeframe toggles, News topics,
  Regime pivots, Cosmos thermal, crypto sections) rather than raising budgets.

2026-10-12 iPhone 17 batch (quant-fixes 7e0483f..ac9ca4c, CI 38222385015 green,
iOS CI 38219184330 green; not on main yet):
- Edge to edge on iPhone (viewport-fit=cover, contentInset never, safe-area
  padding, dark status-bar band, UIUserInterfaceStyle Dark). Verified on an
  iPhone 17 simulator (Xcode 26.3) against a demo server on the Mac runner:
  header below the Dynamic Island, bottom bar above the home indicator.
- Touch: 44px minimum below 1024px (base-layer rule + Button variants +
  header controls). UX audit: phone-15 controls under 44px went from ~10 per
  tab to 0-1; under 24px 48 -> 0 on phones and tablets; sub-10px text worst
  tab 11 -> 3; low-contrast 5 -> 3; off-screen phone-se 7 -> 1. Budget
  ratcheted to these values. The audit now names layout-shift sources.
- Original app icon ("B" over a level line, amber on near-black) and a black
  launch screen with a 120pt mark replace the Capacitor placeholders. The
  web favicon resembles a famous comic-book logo; not used for the app icon.
- Try the demo button (VITE_DEMO_URL from repo variable BATCAVE_DEMO_URL);
  demo Settings can switch back to your own server (iOS only).
- Fixed: server listen used reusePort (Linux only) and could not start on
  macOS (ENOTSUP). Fixed: crypto peak/grader SQL used ?N placeholders that
  better-sqlite3 rejects, so live crypto outcomes were never recorded (new
  test runs the SQL under better-sqlite3 in CI). Fixed: gamma/short-vol
  banners gave sizing/hedging instructions; no-advice check widened.
- Demo: price tape reads Sample. Former gaps, both closed 2026-10-14: whale
  flow was always empty (now sample sweeps, docs/DEMO.md); tape symbols not
  in demoMarket TABLE got hash prices (bases added).
- Risk seen once (iOS CI 38224381267): the app sat on the loading skeleton
  for 50 s; the demo server logged only /api/health, no /api/snapshot. The
  rerun (38226102296) served /api/snapshot in 2.3 s and loaded. Cause
  unknown; getOrBuild shares one in-flight build with no timeout, so a hung
  upstream fetch would hold every client on the skeleton. Candidate fix: a
  timeout on the shared build that falls back to the stale/unavailable path.

## 2026-10-14: options flow attribution, meme structure

Completed objectives (branch quant-fixes, commits after 881665f):

1. Options flow: how whales are picked and tracked. Verified by an
   independent agent against the Schwab snapshot facts (cumulative volume,
   last print only, NBBO, no prints). Eight defects fixed:
   `server/flowAttribution.ts` (per-contract ledger: increments attributed
   to the print inside the interval at its price, pre-scan volume at the
   first mid, high-water mark, ordering guard, prior-session restart,
   stale-quote side unknown, 5-minute burst, coverage-gated ask share that
   says it is an estimate), `server/flowDedup.ts` (one dedup key for live
   and restart; hydrated keys never matched before, so a restart re-fired
   18 h of whales), gate reasons and the Discord card name the premium and
   side basis, the second volume memory is gone, demo volume is monotone.
   Tests: flow-attribution 11, flow-gate-review 31, demo-market 14; full
   suite 575 pass / 1 skipped before the meme work.
2. Meme structure (the user's "community coins" thread), `docs/MEME_STRUCTURE.md`:
   `shared/memeStructure.ts` (execution cost from pool depth, line
   position, three categories, range / survival stats, hold-vs-rotate with
   timing on a slider), community watch (`server/cryptoCommunity*.ts`,
   `/api/crypto/community`, personal-edition writes, demo sample), cards in
   the Crypto tab, structure chips and the exact round-trip cost on every
   tracked launch. Independent review: 13 findings, all fixed; 34 + 6 tests.

3. Heatmap 3D surface (e1dd85f): `shared/surfaceProjection.ts`,
   `client/src/lib/surfaceDraw.ts`, `client/src/components/ThermalSurface.tsx`;
   grid / 3D toggle in the thermal panel; docs/HEATMAP.md section 7. 9 tests
   plus a headless Chromium render of the sample chain at 375 / 820 / 1180 px.
4. CI findings fixed (82606b4): missing pickPool import (tsc gate); Chart
   tab crash on every viewport, pre-existing and exposed once queries stopped
   pausing on navigator.onLine: no Schwab spot made the outlook's expected
   move NaN, JSON turned it into null, the scenario card called toFixed.

Verified in CI (run 38525331878 on 5632d3b): demo smoke PASS for
/api/crypto/community (3 sample rows, reclaimed dips 1/1/0, $1k trips
2.69 / 3.12 / 5.21%), writes refused; UX scorecard for the crypto tab: no
overflow, no overlapping text, no tap targets under 24 px; demo screenshot
of the Structure section inspected.

Not verified: live DexScreener / GeckoTerminal calls (unreachable from the
dev environment); the iPhone/iPad layout of the new cards (ios-build.yml
runs on ios/ changes; edit .github/ios-build.txt to rebuild); the CI run for
82606b4 and later (read ci-reports-quant RUN.txt for the sha).

Known risks: the watch classifier is tentative until holder concentration
and mint authority are read for watch tokens; the 0DTE map composer is still
pending; the edgelab tablet-portrait CLS (0.55) is instrumented but not
fixed; overlappingSvgText 2 (Signals: "Spot" x "ZERO-Γ FLIP" tspans) is
pre-existing and outside the text-overlap budget.

CI green at 96ded05 (run 38529009336): tsc head 159 errors vs base 162, no
file gained any; 628 quant tests, 626 pass, 0 fail; demo smoke 11 PASS;
UX audit on seven viewports: 0 page errors, 0 overflow, 0 overlapping text,
worst-tab CLS 0 (edgelab fixed by the sized skeleton), tap targets under
24 px 0 except one on tablet-13-landscape (budget 29).

5. 0DTE map (docs/ODTE_MAP.md): `shared/odteMap.ts` composer (gap,
   straddle and sigma ranges, labelled strikes in $/1% and $/pt, band from
   the re-priced crossings, ladders, personal-edition zones, text block,
   comparison helper), `shared/odteSettle.ts` (settle evaluation, tally),
   `server/odteForward.ts` (the forward moved out of routes.ts, injectable
   sources, additive gammaCrossings / sessionOpen / priorClose),
   `server/odteMapLedger.ts` (09:35 ET morning plan, 16:06 ET settle, SQLite
   ledger, investor view without zones), Trade Desk card, routes
   /api/odte/map, /api/odte/map/ledger, /api/odte/map/compare (personal).
   Independent review: 12 findings, all fixed; 31 tests across three files.
   The friend's map scale matches $ per point, not per 1%; the per-point
   switch is there for the live comparison. No tuning to his numbers.

CI green at 4564720 (run 38600631607): tsc head 158 vs base 162, no file
gained errors; 659 tests, 657 pass, 0 fail; demo smoke PASS for
/api/odte/map (23 strikes, pin and wall labelled, straddle 21.9, zones
null in the demo) and the community watch; UX audit 0 page errors, 0
overflow, 0 overlaps, 0 tap targets under 24 px, worst CLS 0 on every
viewport. The demo Trade Desk screenshot showed "gap: open not available":
the normalized Schwab chain dropped underlying.openPrice; fixed in b037c93
(CI for that commit not yet read).

Next step: owner checks the Trade Desk card during a session (gap, map,
zones) and the ledger after 16:06 ET; on a day with a published map, POST
/api/odte/map/compare to measure agreement.

## 2026-10-14 (evening): fixes after "what else can we fix"

Pick stated at the start of the work (no objective had been chosen): the
bounded user-facing and CI-hygiene fixes below, one commit each, on
quant-fixes after e10b4e8.

1. 861a5db Data-state chips: a 503 whose body says `no_spot`, `empty`,
   `delayed` or `no_data` was shown as "request failed". The client parser
   (`shared/unavailable.ts`) now keeps the body's own state through the
   shared vocabulary (`empty` -> no_data; new alias `delayed` -> stale; a 503
   claiming ok, or an unknown string, fails closed to unavailable). A 500 is
   still a bug and a 503 without a dataState still a failure.
2. b46b097 tsconfig: `target ES2022` (tsc is noEmit; Vite/esbuild build) with
   `useDefineForClassFields: false` so the class-field semantics the bundlers
   derived from the old target do not change. Removes the 50 TS2802 Map/Set
   iteration errors and a few dependent ones; no new error code locally.
3. 98abe93 no-advice-language test also walks shared/ (clean today).
4. 7918eba Snapshot: `getOrBuild` shared one in-flight build with no bound
   (Schwab fetches have no timeout), the iOS "stuck on the skeleton" risk.
   Each waiter now gives up after 20 s (`shared/waitFor.ts`, tested) and takes
   the existing stored-snapshot-within-max-age (stale) or 503 unavailable
   path; the build keeps running for the next request.
5. d13f6be /api/decision-support threw ReferenceError on every call
   (`formatDecisionBlock` was never imported; tsc TS2304 since the initial
   import). Imported; demo smoke now checks the route answers 200.
6. af3f875 Signals GEX chart: "Spot" and "ZERO-Γ FLIP" labels overlapped on
   phones (CI UX audit svgOverlapCount 1). Labels are now row-stacked
   elements clamped inside the plot; the lightning emoji is gone.
7. 1f34669 Demo tape: ten macro ETFs (SHY, IEF, LQD, JNK, USO, UNG, SLV,
   CPER, CORN, WEAT) had hashed prices ("Oil 195.74"); named sample levels
   added, with a test that reads the macro UNIVERSE from source.

Local evidence: full quant suite 663 tests, 662 pass, 1 skipped, 0 fail
(before item 7; demo-market file 15 pass after it). Local tsc (6.0.3, no
node_modules) on the whole project: ES5 12724 vs ES2022 12620 errors, no
new code. npm registry unreachable from the session, so TypeScript 5.6.3
could not be installed locally; the CI per-file gate is the proof.

8. (next commit) Models chart: "NOW $..." label moved from over the y-axis
   ticks to inside the plot with a halo (CI UX audit on 1f34669 found
   "690.00" x "NOW $689.78" on every viewport once the demo anchor sat near a
   round tick). The 0DTE demo smoke check from the previous objective only
   accepted "ok"; after the close the map is correctly "stale_session"
   (session closed), so the check now accepts that too.

CI evidence, run 38647320485 on 1f34669 (steps 1-7): tsc head 53 vs base
162, no file gained errors (the ES2022 target removed 105); quant tests
pass; build pass; route regression pass; demo smoke PASS for snapshot,
thermal, community, decision support (200, 5 lines) and the write gates,
FAIL only on the 0DTE check above (map priced, 36 strikes, pin labelled,
state stale_session at 18:29 ET); UX audit 0 page errors, 0 overflow, 0
overlapping text, 0 tap targets under 24 px, CLS 0 (0.009 wide), Signals
SVG overlap gone, the Models overlap above the only one left. Run 38649141417 on c447dc8 (item 8): all steps green except the UX
audit, tablet-portrait Edge Lab CLS 0.34 (budget 0.1): the briefing's
skeleton-to-content transition landed inside the strict 2.5 s window after
networkidle. Shift sources: the body moved down 27 px (the one-liner and
verdict badges appear in the header) and the panels card below moved out
of the viewport (the four-bar skeleton was ~600 px shorter than the loaded
body on every viewport, the sm:min-h-[740px] floor well under it). Same
tab was 0 on the runs earlier today, so it is timing-dependent, not a
regression from these commits (none touch Edge Lab).
9. (next commit) EdgeBriefing: the skeleton now mirrors the loaded
   sections and grids (levels strip, regime + cross-asset, three playbook
   paths, model cards, week ahead, headlines, footer) so it is about the
   loaded height at every breakpoint, and the one-liner row is reserved
   while loading. If the audit still flags this tab, treat it as a timing
   flake of the measurement (one more diagnosis, no further blind tuning).
Run 38651208710 on ee2e494 (item 9): GREEN. tsc head 53 vs base 162, no
file gained errors; quant tests 664, 662 pass, 0 fail, 2 skipped; build,
route regression pass; demo smoke 13 PASS, 0 FAIL (snapshot, thermal,
community, 0DTE map stale_session after the close, decision support 200,
write gates); UX audit all budgets pass: 0 page errors, 0 overflow, 0
overlapping text, 0 SVG overlaps (Signals and Models fixed), 0 tap
targets under 24 px, Edge Lab CLS 0 on all seven viewports (worst CLS on
the run 0.009, wide).

Later the same evening (owner away, authorized to continue without
questions):
10. 513dbf8 Schwab fetches bounded: 30 s per data attempt
    (SCHWAB_FETCH_TIMEOUT_MS overrides), 15 s token, 10 s self-test probe;
    timeouts say "timed out after N s". Source-guard test.
11. 30f79d7 Demo sample sweeps (docs/DEMO.md) so the whale panel is not
    always empty; flowAlertEngine.gateInputs holds the first-scan premium
    while the ledger lives (a drifting quote could lower it and drop the
    dedup tier). CI 38678412937 GREEN: 667 tests, 665 pass; demo smoke
    "8 whales, e.g. SPX SPXW 261016P06950000 $6.97M premium (volume x mid,
    first scan) / vol/OI 33.1x / AT_ASK last print / 2DTE"; UX budgets pass.
12. d72da0e The remaining 53 tsc errors cleared (head should read 0 vs
    base 162). Two were real defects: the Daily Playbook scenario bands
    filled from the axis floor (function `baseLine` is not a recharts prop;
    now a range area), and the models base-target "charm drift" was always
    0 (field never existed; made explicit, base target = spot).
13. d913fad Pivot projection right-edge labels spread apart
    (shared/labelStack.ts) with connectors; they printed on top of each
    other for levels a few points apart.
14. 2bc4935 Daily Playbook magnet labels spread with connectors (they
    stacked at the same y) and the right margin widened (labels clipped);
    pivot projection gutter 110 -> 150 px (labels clipped once spread).
15. c767112 Chain audit VRP: Schwab's theoreticalVolatility mirrors the IV,
    so every expiry read "+0.0pp Neutral"; rows now say "No model vol" with
    the IVs shown and the panel says why. Sign now market - theoretical as
    the guide says, 2 pp threshold as the guide says (code used 1 pp), and
    the "Sell Vol" / "Buy Vol" badges are "IV rich" / "IV cheap" / "Fair".
16. 9d9fdef no-advice check also catches "sell/buy vol|volatility|gamma";
    the 0DTE contract chart's volume labels read buy-side / sell-side.

CI evidence: run 38679745905 (6ac8d5e, items 12-13) and 38681724045
(2bc4935, item 14) and 38683594295 (9d9fdef, items 15-16), all GREEN:
tsc head 0 vs base 162 (no tsc error left on the branch); 671 tests,
669 pass, 0 fail, 2 skipped; demo smoke 14 PASS, 0 FAIL; UX budgets pass
on all seven viewports. Demo Models screenshot checked by eye: playbook
bands between Lo and Hi, playbook and pivot labels spread, none clipped.

Next step: owner reviews the Signals GEX chart, the Models chart labels and
the Daily Playbook bands live during a session (CI only sees the no-Schwab
and demo renders), then approves merging quant-fixes to main.

Not changed, still open: Schwab fetches themselves have no timeout (the
retry loop can wait up to the undici default); demo whale flow is always
empty; `routes.ts` 5896 `ch.source !== "schwab"` is a type-only `never`
comparison; TS7006/TS2339 in older files.

## 2026-10-18: crypto desk, achievable-exit grading and on-chain facts (feat/crypto-net-expectancy)

Honest assessment that led here: the signal score is hand-set (not fitted),
HIT_5M/DOUBLED graded on the sampled peak (an exit nobody can take), and the
sub-$1M new-pool universe is a negative-expectancy pool before costs. Nothing
on the tab showed what a follower of the desk would have been paid. This
branch adds the bookkeeping; it does not claim an edge.

1. shared/cryptoExpectancy.ts (pure, tested): what a $100 position returned
   under a stated exit rule, net of both legs. `graded` = buy at the signal,
   sell when the grader closed the row (HIT_5M at the first sample at or
   above the target, a limit-sell-at-target and NOT a hold to the horizon;
   RUGGED at rug detection; DOUBLED/DEAD at the 72 h horizon; last_mcap /
   last_liquidity are the values the grader saw then); `peak` = the sampled
   peak, shown only as the ceiling. Reviewer finding: the first draft called
   this "hold to the grading horizon", which the grader does not record;
   renamed everywhere and said in the basis text.
   Constant-product cost on both legs at the liquidity that existed at each
   (entry pool at liquidity_at_signal, exit pool at last_liquidity; the peak
   rule prices the exit at the entry depth because peak liquidity is not
   recorded). A pulled pool or a RUGGED row with no exit liquidity is -100,
   never "unknown". `summarizeExpectancy` gives median, mean, share positive
   with a 95% Wilson interval, worst/best, skipped rows with reasons, and a
   gate: below CRYPTO_SAMPLE_READY_MIN_GRADED (50) the note reads "counts
   only, no claim of edge". shared/memeStructure fee constants exported.
2. server/cryptoEngine.ts getCryptoExpectancy(): first ENTER per coin (same
   identity rule as the sample gate: COALESCE(token_address, pair_address)),
   graded rows only; /api/crypto/signals now carries `expectancy {hold, peak,
   basis}` and each row `netHold`. CryptoPanel shows the ExpectancyCard above
   the sample note and "+N% net" per graded row.
3. server/solanaToken.ts: one on-chain reader (mint/freeze authority, supply,
   top-10 holder share excluding identified pool vaults and burns) shared by
   the scanner's securityTick (behaviour unchanged: one indexed call per
   tick, 5-min cooldown after a 429, concentration non-fatal) and the
   community watch. `concentration` is ok | skipped | unavailable, so a
   cooling-down RPC keeps the last read and a failed read clears it with
   the reason; it never becomes a value.
4. Community watch: entries carry mintAuthorityActive, freezeAuthorityActive,
   top10Pct, top10Method, top10At, onChainState (pending | ok |
   unavailable), onChainAt, onChainError; `refreshOnChain` reads one token
   per minute tick, re-reads a complete read every 6 h and retries after 30
   min when the mint read failed or the concentration was skipped or
   unavailable; a skipped concentration keeps the last value and its own
   timestamp (shown in the tooltip) or is labelled "skipped" when there is
   none; tokens whose pool was not found still get their authorities; deriveEntry now feeds the
   facts to classifyMeme, so a watch token with both read and nothing else
   missing gets a firm (not tentative) structural read. MemeStructure.tsx
   shows "mint authority: revoked / ACTIVE / unread", the same for freeze,
   and "top-10 holders: N% / unavailable / unread". Demo seeds: PLAZA 18.4%,
   QUILL 31.2%, GRIT mint ACTIVE with concentration unavailable.
5. Below the sample minimum the expectancy card has no colour: the
   numbers are counts, and green/red reads as a verdict.
6. Tests: tests/quant/crypto-expectancy.test.ts (5), crypto-community
   applyOnChain case (skipped keeps, unavailable clears, failure stays
   unread). CI demo smoke now checks the on-chain fields on the sample rows
   and the expectancy block (both rules, gate text, netHold on every row).

Not done (deliberately): fitting the score. The 50-coin sample is not
reached; when it is, the expectancy block is the thing to fit against, and
the fit must be reported with its interval, not as a probability.

Wording stays descriptive: returns are "what happened", the peak rule is
labelled a ceiling, and the gate text says no claim of edge.

Evidence: independent reviewer pass (must-fix hold-rule mislabel and all
should-fixes applied in 32b3f04); CI run 39125508361 on d54628f green
(demo smoke: community watch and crypto expectancy PASS). PR #10 into main.

Next step: owner reviews PR #10 (and PR #9, 3D polish) and merges; live
on-chain reads on the personal edition are the part CI cannot see.

## 2026-10-18 (evening): design pass for the end user (feat/ux-design)

Reviewed the CI screenshots of every tab (desktop 1440 and iPhone 15) and
mocked three changes on a Design canvas ("Batcave UX Improvements"):

1. Answer first. The phone first screen showed header, truncated regime
   strip, two status pills, ticker, a collapsed description and the Connect
   Schwab card; the levels were a tab and two scrolls away. New
   client/src/components/TodayCard.tsx at the top of Signals: spot, wall
   above / gamma flip / magnet below from the 0DTE map (same react-query key
   as the Trade Desk card, no second fetch), spot's position between them,
   the straddle range, one sentence on the gamma sign, a link to the Trade
   Desk ladder. Loading, unavailable and no-gex states keep the same height
   (224 px) so the UX audit's CLS budget holds.
2. Chart-level confluence. shared/levelConfluence.ts (pure, 5 tests): a
   reader's chart levels tagged landmark / OI confluence / weak / chart only
   / unavailable against the map, tolerance 0.1% of spot (floor 2 pts),
   "chain" at >= 3% of the map's gross exposure. A missing map tags
   everything unavailable, never chart only. client/src/components/
   ChartLevelsCard.tsx under the 0DTE map on the Trade Desk: levels typed
   once, kept per symbol in localStorage (try/catch, per-viewer convenience),
   each row shows side, distance to the nearest mapped strike, share, and
   whether it is inside the straddle range. Descriptive only.
3. One data-state chip. client/src/components/DataStateChip.tsx already
   exists (11 panels); both new cards use it. Not done: the header strip's
   PARTIAL / DEGRADED / NEUTRAL / SAMPLE / LIVE / CLOSED badges still use
   three styles; converting them touches the header's layout and the UX
   audit, so it is its own objective.

CI: demo smoke now opens Signals and checks the Today card (three
thousand-separated levels, or the no-gex / unavailable state between
Friday's close and Monday's open), then the Trade Desk chart-levels rail
(types three levels, expects three tagged rows, and that tags agree with the
map's state), screenshot demo/16-chart-levels.png.

Not changed: phone bottom nav still Signals / Chart / Models / Desk / More
(seven tabs under More); regrouping into Today / Levels / Flow / Context /
Crypto is a routing change for a later objective.

## 2026-10-20: setup event log, phase 1 (feat/setups)

Direction agreed with the owner: an "A+ setup" is a stated condition met,
logged and graded, never a hand-set score. Phase 1 logs and grades; nothing
a reader sees changes except the log card and the Method panel.

1. shared/setupRules.ts: the versioned rule book (SETUP_RULES_VERSION
   2026.10.20-1). Structure (at-landmark 0.1% of spot, wall share >= 3%),
   flow (>= $2.5M at observed prices, vol/OI >= 15 or new strike, 1-3 DTE,
   at the ask, under 45 min old), vol (one-day implied move <= 2%), regime
   (fade needs long gamma, breakout needs short), events (90 min clear of a
   tier-1 release), session (15 min after the open, 45 before the close),
   outcome (120 min horizon, flip or 0.4% target, 0.2% past the wall
   invalidates, target >= 3x the modelled round-trip cost). describeRules()
   feeds the Method panel. SETUP_GRADE_MIN_SAMPLE = 100 per version.
2. shared/setupDetect.ts (pure, 6 tests): detectSetups returns the kinds
   that fired with every feature, and for the rest the blockers in words;
   gradeSetup replays minute bars with the achievable-exit test (target
   before invalidation = hit; invalidation first or both in one bar = loss;
   neither = expiry at the horizon close; too few bars = ungraded); returns
   are signed by direction and net of the spread modelled at detection.
3. shared/macroCalendar.ts: tier-1 dates (FOMC, CPI, NFP, PCE) through
   2026-12-31 from the agencies' calendars; after that the calendar reports
   itself unknown and the detector records it as a feature, not a gate.
4. server/setupEngine.ts: table setup_events; every minute in the regular
   session, for the flow universe, structure from
   tickerAlpha.gatherPositioningForTicker (per-name dealer gamma, cached 5
   min), the underlying spread as the cost model, the flow engine's pending
   whale prints, the session clock and the calendar -> detector; one open
   row per symbol and kind. Grader every 5 min replays regular-session
   minute bars (getPriceHistory day/2/minute); rows with no bars two days
   on are marked ungraded with the reason. GET /api/setups serves the rule
   book, calendar, counts, per-version summary (Wilson interval, counts
   only below the gate), recent rows and "why not now" per symbol. Demo
   edition stores nothing and serves the rule book.
5. client SetupLogCard on the Trade Desk under the chart-levels rail.

Honest limits recorded in the card and here: the cost model is the
underlying's spread, not an option's; flow confirmation reads the flow
engine's pending prints of the current cycle; structure for SPX comes from
the per-ticker chain read, not the 0DTE map. No grade letter exists in the
code; the first one can appear only after 100 graded setups of one version.

Dark-pool request: Schwab's feed carries no venue code and no time-and-sales
(streamStore L1 fields have no exchange id; no TIMESALE service), so the
next objective is a relative-volume and block-print read, named by what it
measures. daily_bars stores closes only; volume needs a column.

6. Any-ticker scan (server/tickerScan.ts, GET /api/scan?symbol=): five
   reads per symbol, each with its own state: Schwab instrument lookup
   (marketdata/v1/instruments symbol-search, so an unknown symbol says so),
   quote with the spread as the cost model, volume against the 20-session
   average paced to the session, per-name dealer gamma, and the chain's most
   active contracts by volume/OI. Cached 60 s per symbol; at most five
   Schwab calls per scan. TickerScanCard under the Today card on Signals.
7. Volume read (shared/volumeRead.ts, 3 tests): relative volume raw and
   paced; "quiet volume" (>= 1.8x pace with the day's move inside 0.4%);
   block prints from Level-1 updates for the streamed symbols (>= 8x the
   median print and >= 2,000 shares). Named by what it measures: Schwab's
   feed carries no venue code and no time-and-sales, so nothing in the app
   says "dark pool"; the notes say so on the card.

Next step: CI on feat/setups, PR into main after #9/#10/#11; then crypto
items 1-3 (horizon marks, ENTER waits for on-chain facts, social failure
handling) and the volume column on daily_bars.

## 2026-10-20 (later): R-multiple rule and margin-ranked picks (feat/setups-rank)

Rule book 2026.10.20-2: outcome.minRMultiple = 2 (target distance over
invalidation distance; the 7,695-vs-7,700 fixture reads R 1.96 and is now a
named blocker), rank.topN = 10, rank.maxPerSector = 3. Every fired setup
carries its margins (premium, vol/OI, wall share, target/cost, R, calendar
quiet, implied-move room as multiples of the rule) and the detector's
marginScore (mean of log2(margin), each capped at 3) orders the open
setups; rankSetups caps per sector (shared/sectors.ts, a static map for
the scanned universe; unlisted names are their own sector). /api/setups
gains `ranked`; the card shows the list with every margin so the order is
auditable. Ranking is by how comfortably the rules were met, never by
predicted edge; after the gate the per-version summary is what ranks.
Tests: setup-detect 7. Reviewed the owner's attached "AI trading desk"
prompt: principles kept (no invented candidates, logging through risk-off,
coded rejection reasons, four-way validation label), stack not adopted
(paid or keyed services, live swap execution, an LLM judge). Those pieces
are the next crypto objective.

Next step: crypto refinements (risk-off state, coded rejection reasons,
ENTER waits for on-chain facts, horizon marks, validation label).

## 2026-10-20 (crypto): desk discipline (feat/crypto-discipline)

Taken from the owner's attached trading-desk prompt, the pieces that hold
up, built on the existing scanner (which already held ENTER until the mint,
freeze and top-10 reads: an earlier note in this file saying otherwise was
wrong and is corrected here):

1. Persistent desk risk state (crypto_desk_state): BTC against its own 24 h
   Kraken VWAP, off at -5% or worse, unknown when the majors cannot be read.
   Off or unknown holds every candidate at WATCH with codes risk_off /
   risk_unknown; the scanner keeps logging. Survives a restart.
2. Coded verdict reasons (shared/cryptoVerdict.ts VerdictCode, 13 codes,
   each with a meaning): stored in crypto_signals.verdict_code and shown
   on the expanded candidate row. Rejections are countable, not only prose.
3. Horizon marks: a horizon pass prices every row once it crosses the 72 h
   horizon, whatever its outcome (horizon_mcap / horizon_liquidity /
   horizon_at); peak_liquidity is recorded whenever the peak updates. A row
   that cannot be priced a week past the horizon keeps horizon_mcap NULL
   with horizon_at set: tried and unavailable, never zero.
4. Expectancy "hold" rule: exit at the horizon mark, the replicable rule;
   rows without a mark are skipped, never approximated. The peak rule now
   prices the exit at the recorded peak liquidity (entry depth for older
   rows, said in the note). /api/crypto/signals carries expectancy.hold and
   desk; the card shows the hold line and the desk state.
5. Four-way validation label on every summary (PASSES PREDEFINED TESTS /
   MIXED RESULTS / NO DEMONSTRATED EDGE / INSUFFICIENT DATA): under the
   sample gate always INSUFFICIENT DATA; passes needs mean net > 0 and a
   Wilson lower bound over 50%. Passing a historical test does not
   establish future profitability; the text says so.

Not adopted from the prompt: paid or keyed services, live swap execution,
an LLM judge in the decision path. Tests: crypto-expectancy 6,
crypto-verdict 2, crypto-sql-binding, crypto-community, meme-structure.

Next step: CI, PR; then daily chain snapshots for a later equities backtest.

## 2026-10-20 (research): the desk's own history (feat/research-foundation)

Review of the owner's second attachment (a QuantGPT promotion): the
principles are standard and right (point-in-time data, out-of-sample
splits, parameter sweeps, event replay, re-checking as data arrives); the
200-day example compares price-only buy-and-hold against a rule earning
T-bills while out and is gross of costs, so its "same growth" claim is
tilted. The product is end-of-day daily prices with no chain, no gamma, no
flow, no intraday: nothing in it touches this desk's tabs, and it is paid,
keyed and ends in execution at Alpaca, all of which the standing rules
exclude. The one gap it names that applies here is real: the desk had no
history of its own. This branch closes it in-house, keyless:

1. server/researchStore.ts chain_snapshots: once per session after 16:10
   ET, every scanned name's 45-DTE chain ($SPX, the flow priority and
   watchlist) flattened to compact rows and stored gzipped, point-in-time
   as served. One chain call per name per day. GET /api/research/snapshots
   reports days, names, contracts and bytes; readSnapshot() decodes a
   stored chain for the replay engine that comes next. Demo stores none.
2. Event replay: shared/eventReplay.ts (pure, 2 tests) prices each tier-1
   release session from daily bars (close over prior close, opening gap,
   session range, next session) with states ok / partial / no_bar /
   future, and a per-release summary (median |close|, share up, median
   range, largest). GET /api/research/events?symbol= from Schwab's
   one-year daily history, cached 6 h. EventReplayCard on the Trade Desk.
3. shared/macroCalendar.ts now carries all 2026 NFP releases (BLS) and
   FOMC decision days (Federal Reserve) back to January, with a
   MACRO_COVERAGE note: CPI and PCE are loaded from October only, and the
   Nov 25 PCE date is flagged to verify against bea.gov (sources
   disagreed). A release not loaded is absent, never zero.

What this makes possible later, in order: replay the setup rules on stored
chains; sweep thresholds for a plateau rather than a lucky number; a
rolling decay flag per rule version. None of that is claimed yet.

Next step: CI, PR (#15) after #13/#14; then the replay engine over
chain_snapshots once a few weeks of sessions exist.

## 2026-10-20 (public): what a public app needs first (feat/public-hardening)

Owner's direction: everything built must give the end user use and edge,
and the app should be fit for real public use. The honest frame for a
public deployment today: stocks and options are the owner's Schwab login
and cannot be served to strangers (Schwab terms; the sample edition shows
a simulated market and says so); crypto is real, keyless public data and
is the side a public reader gets live. The path to live equities for the
public is per-user Schwab login, which needs multi-user accounts and
Schwab's commercial approval (unchanged from the iOS note).

Added, all tested:
1. server/publicGuard.ts rate limits: three token buckets per client IP.
   General (3,000/min public editions, 6,000 personal) is an abuse ceiling
   only: the first sizing (600) was hit by the CI audit driving seven
   browsers from one address, which degraded the layout and failed the UX
   budget, and an office NAT would do the same. Upstream (120/min public,
   240 personal) covers routes cached per symbol (0DTE map, gamma levels,
   flow preview, event replay, community). Scan (10/min public, 30
   personal) is the tight one: any symbol, up to five Schwab calls per
   uncached scan. The engines' self-calls are exempt. A limited call gets
   429 with Retry-After in the app's error shape (dataState unavailable).
2. Security headers on every response: nosniff, X-Frame-Options DENY,
   strict-origin-when-cross-origin, a permissions policy that turns off
   sensors the app never uses, and HSTS only when the request arrived over
   HTTPS (direct or x-forwarded-proto), so the loopback dev server never
   pins HTTPS. Cross-Origin-Opener-Policy was tried and removed: the UX
   audit's tablet tap-target count went 0 -> 72 with it on (bisected with
   headers off, 0 again) because COOP makes Chromium swap the browsing
   context on navigation and the audit's CDP pointer:coarse emulation does
   not survive the swap; the app opens no cross-origin windows, so the
   header bought nothing. No CSP yet: three.js, fonts and inline styles
   need an audited policy, its own objective.
3. Method and disclosures page (#/method), linked from the header "?" and
   the demo strip: what each tab measures, where every number comes from,
   the data-state glossary, how dealer gamma, flow, setups, cost and
   crypto grading are computed, what the app does not do, and the
   disclosures. The sample edition carries its own note at the top.

Already in place and relied on: the access gate (fail-closed off loopback,
CORS allowlist, slowed repeated wrong keys), the demo read-only guard, the
no-advice test, the UX audit, and the honest data states.

Use and edge, piece by piece (the owner's standard): the Today card and
the scan save the reader leaving the app for the chain; the chart-levels
rail turns their own levels into a fact about open interest; the setup log
and its grades are the only path to a measured edge and are deliberately
empty of claims until measured; the crypto desk's cost, holder and risk
reads keep a reader out of pools that cannot be exited; the chain store and
event replay are infrastructure whose edge arrives when the history exists,
and the state doc says so rather than pretending otherwise.

Still owner actions before a public launch: rotate the credentials named
in the Security blocker section; set BATCAVE_EDITION=demo and the access
settings per docs/DEMO.md; decide whether the public crypto desk runs on
its own host so its API budgets are not shared with the personal server.

Next step: CI, PR (#16); then a CSP audit and the phone nav regrouping.

## 2026-10-21: review pass on the merged log (feat/ci-main-gate)

Independent review of PRs #12-#16 after merge (32 tests passing before,
the reviewer found 25 items). Fixed here:

Must-fix. (1) The horizon pass had no lower bound and priced every
historical row days after its horizon, then called that a 72 h mark; the
"hold" rule would have been built on non-replicable exits. Now:
HORIZON_PASS_SINCE_MS = 2026-10-20, a mark more than 24 h late closes the
row as tried-and-unavailable instead, per-row exponential backoff on fetch
errors, and a one-time repair nulls marks written on rows detected before
the bound. (2) A rugged pool with no horizon mark was dropped from the
hold denominator (survivorship bias on the worst outcomes); RUGGED is -100
under every rule now.

Should-fix. Flow confirmation read only the flow engine's pending hits
(flushed 60 s after firing), so flow.maxAgeMin never applied; confirming
prints now come from the pending hits plus the persisted whale alerts of
the last maxAgeMin minutes. An unknown calendar blocks instead of passing.
A post-release quiet window (events.tier1QuietAfterMin = 60; rule book
2026.10.21-1, pinned). The Wilson interval is withheld below the gate
(counts only means counts only). Daily bars are dated by their noon so a
midnight-UTC bar start cannot shift a release day to the prior session
(shared dailyBarEtDate, used by the event replay and the scan's 20-day
average; demo bars start 01:00 ET so tests could not catch it). The grader
skips a symbol whose minute bars came back stale or unavailable instead of
expiring rows on partial bars. The setup log reads unavailable when no
symbol has a structure read. One quote call per tick for the universe.
Index symbols carry no bid/ask: SPX/NDX/RUT cost is modelled from the
SPY/QQQ/IWM spread and the row's features say so. A process-wide scan
limiter (20 fresh symbols a minute across all readers) on top of the
per-IP one. Research-events symbol validated; both caches evict. Zero
spread blocks ("locked or stale quote"); invalidation breached at
detection blocks. Rank score is a fixed six-margin mean with missing = 0
and the calendar distance shown but not scored. Half-day close from the
exchange calendar. A persisted desk-risk state older than 10 min reads
unknown on restart. CPI coverage text corrected to November onward; a
release dated today is future until 16:10 ET. Copy: puts bought at the ask
confirm a down move (the code was right, the text was not).

CI now also runs on main, and a test pins the rule book's content to its
version string (a threshold change without a version bump fails).

Not done from the review: CSP; a bound on the limiter's bucket map under
sustained distinct-IP floods (sweep-only today); X-RateLimit-Limit header.

## Current objective

Save the credit-conserving resume framework and assess reuse of the existing
GitHub app for iOS. No native implementation or new deployment authorized in
this checkpoint.

## Verified this session

- Repo: `doodlecoder47282/pulse-market-sentiment`.
- Local and remote `main` matched `1e9028809e371b73233ac33680db5b58692264ec` before this documentation change.
- GitHub reports PUBLIC visibility, contrary to older private-repo assumptions.
- Existing stack: React/Vite client, Express/Node server, SQLite/Drizzle.
- No tracked Swift, Xcode project, or Capacitor configuration was found.
- API transport uses the preview-specific `__PORT_5000__` mechanism. It needs an explicit secure backend URL and auth design for a bundled native client.
- Unrelated runtime changes exist in scheduler state and database/session files. They must not be staged with these docs.
- No runtime build, native build, or fresh market-feed validation was performed for this documentation-only task.

## Security blocker

`RAILWAY-DEPLOY.md` contained literal Schwab client ID/secret assignments.
This change replaces those assignments with placeholders in the current file.
Previous commits still contain the values. Treat them as exposed; removing text
does not revoke a credential.

User/account-owner action: revoke/rotate affected credentials and review OAuth
tokens/authorizations. Do not display values. Repository privacy changes and
history rewriting require approval and coordination; neither has been performed.
Do not redistribute an unreviewed full-history archive.

## Product context

- T1/T2 target derivation and audit persistence work are in the repo.
- Crypto includes scanner, momentum, narratives, security, social, grader, and watchdog routines.
- These routines are deterministic software, not independent reasoning agents.
- Earlier successful build/deploy claims apply to that earlier run, not today's runtime.
- Existing crypto implementation is experimental tracking, not proof of positive expected value.

## Known crypto issues from focused source inspection

Do not repeat prior “all green means complete coverage” claims:

- `socialTick` swallows individual source errors, then can assign `socialScore = 0`
  and update `socialCheckedAt` even when collection failed. Fix source-level
  health, timestamps, missing-value handling, and stale-data expiry before trusting social scoring.
- Bluesky queries use cashtags and at most 25 returned posts. Common words/ticker
  collisions, sampling caps, repeated authors, bots, and incomplete pagination
  prevent interpreting these counts as comprehensive token-specific velocity.
- Pump reply count and linked socials are limited attention proxies, not coverage of X or Telegram.
- Holder concentration blindly excludes the largest account as a pool heuristic.
  That account is not verified as a vault; do not describe the remainder as verified ex-pool ownership.
- `calibrated: graded >= 50` is a sample-count flag, not statistical calibration.
- Previously observed 403 responses do not establish a permanent platform-wide ban or prove the cause.

## iOS direction

Capacitor shell over the bundled React UI; data engine stays on the server.
A customer iPhone can only show the sample demo or that customer's own server
until multi-user + Schwab commercial approval. Customer installs need TestFlight
or the App Store (paid Apple Developer Program, user decision) and enough
native value for App Review 4.2 (push alerts, Face ID lock, haptics).

## Next step

Owner: deploy the demo service (docs/DEMO.md), then set repo variable
BATCAVE_DEMO_URL so the app shows Try the demo. Agent, after approval: merge
quant-fixes to main (Railway redeploys the personal server).

2026-10-22: in-app Schwab sign-in for the iOS build (PR #18, feat/ios-schwab-signin).
The phone's Settings → Open Schwab Login now opens Schwab in the in-app
Safari sheet (@capacitor/browser; shares Safari's saved logins) instead of a
WKWebView tab. The app asks /api/schwab/auth-url?return=app, so the state
issued for that link remembers "app"; the automatic callback
(server/index.ts OAUTH_CALLBACK_PATH) consumes the state first, exchanges
the code on the server, and redirects to batcave://schwab?schwab=connected
(or error&reason=...). iOS hands that URL to the app (@capacitor/app
appUrlOpen; scheme in ios/App/App/Info.plist), the sheet closes and the
dialog refreshes status; a sheet dismissed by hand still triggers a status
check. Website behaviour unchanged (returnTo defaults to web; a forged or
reused state always returns to the website). Nothing new reaches the phone:
no token, no client id, no secret. Deps added via the npm-add workflow;
ios-build.yml's `npx cap sync ios` regenerates CapApp-SPM/Package.swift
(hand-updated to match). Not yet exercised on a physical iPhone from here.

2026-10-23: live verification (PR #19, feat/live-verify). GET /api/verify/live
(server/liveVerify.ts; pure checks in shared/liveVerify.ts) runs with Schwab
connected: (1) reach: 24 panel routes called as the UI calls them, each
classified from HTTP status + dataState (pass / stale / unavailable /
skipped on 429 or no_data / fail); (2) arithmetic: quotes fresh in session,
raw $SPX chain sanity (priced share, IV plausibility, age), 0DTE forward
spot vs quote, walls/pin/net exposure re-derived from the served strikes,
Today map landmarks and $/pt and shares re-derived from its rows, SPY
unusual-flow premium = volume x mid x 100 and vol/OI, put/call per ticker
and index aggregate (VIX excluded), snapshot term ratios and inputs vs
quotes (2% tolerance), scan spread and relative volume vs the same daily
bars, setup engine tick state. Single-flight, 60 s cache, on the upstream
rate-limit bucket. Demo: blocked with zero checks (CI asserts). Client:
LiveVerifyCard in Settings (counts, problems first, show-all toggle);
Method page paragraph. Scope stated on the card: plumbing and arithmetic of
the live run, not predictive edge. Cannot be exercised from the workspace
(no Schwab credentials here, by design); the owner's first run after
connecting is the live test.

2026-10-24: live UI on the phone (PR #27, feat/ios-live-ui). capacitor.config
server.url = the owner's Railway server: the native shell loads the terminal
from the server on every launch, so a merge updates the app when Railway
redeploys, with no Xcode step; the bundled webDir is the fallback only.
queryClient.getApiBase prefers the page's own https origin on native
(liveOriginBase) so the connection screen does not appear. ios-build.yml
removes `server` for the simulator check (never reaches the live server from
CI) and restores it for the zip, failing the build if the url is missing.
Xcode is needed only for native changes and the 7-day Personal Team expiry
(Wi-Fi run after the first cable pairing). docs/IOS.md "Live UI" section.

2026-10-23: Trade Desk + Signals audit, pass 1 (PR #22, fix/trade-desk-signals-audit).
Independent formula-by-formula review against Schwab payload semantics.
Fixed (each with a regression test in tests/quant/schwab-semantics.test.ts):
per-ticker gamma (tickerAlpha) rebuilt on the shared re-priced basis
(gexByStrikeFromChain) so Schwab's -999 vendor gamma can never price a
contract; walls/flip/regime now the same basis as the snapshot and 0DTE
forward; regime via gexRegime (noise floor, never "positive" at 0); all
contracts in a strike cell read; pcrOi/pcrVol null without a denominator.
Index symbols reach Schwab as $SPX/$NDX/$RUT/$VIX from the positioning path
(the bare name was sent before: SPX scan structure and SPX setups were
silently unavailable). 0DTE forward carries chainAsOfMs/chainAgeMs/
chainStale/servedFromCache; the map gets dataState "stale" and the Today,
chart-levels and map cards show the chain's age, not compute time (the
ledger does not keep stale maps). Forward totals skip settled AM contracts
and sentinels; pin = largest POSITIVE exposure within 1.5% (same as the
map); straddle needs both legs; mid needs a real bid. Setup engine uses
this tick's fresh quote as spot (positioning snapshot is cached 5 min);
stale/missing quote -> "no_fresh_spot", blocked. Unusual flow: missing
volume/OI skipped and counted (skippedMissingFields), never a "new strike";
greeks via schwabNum; IV stays in percent and the Chart-tab panel no longer
shows it x100; /api/flow/unusual reports dataState "stale" when the chain
was re-served. Snapshot max pain is null (not spot) when no strike has OI;
playbook/composite/daily playbook/trajectory guard it. Scan column
"notional" -> "premium"; setup-log calendar copy matches the detector
(unknown calendar blocks). Not yet done from the review: phone tap targets
and truncation, abbreviations, prediction-flavoured copy (S16/S17), term
sigma label when closed (S4), gamma curve vs flip IV basis (S8), TodayCard
band wording (S5), scan IV/skew labels (S6), client FlowAlertsPanel dedup
(S13), monthly-opex pre-open AM OI (S15). Next tabs: Models, Heatseeker,
Regime, Flow, Crypto.

2026-10-23: audit pass 2 (Models, Heatseeker, Regime, Flow; PR #24,
feat/audit-pass-2, stacked on pass 1). MUST-FIX items fixed, each pinned in
tests/quant/audit-pass-2.test.ts: Killbox used Schwab's vendor gamma
(incl. the -999 sentinel) when no sigma could be solved, poisoning bars,
walls, stability and regime after the close -> vendor gamma only in (0, 1],
unpriced contracts counted, dataState "no_iv" + reason, regime
"indeterminate", client empty state says "cannot be priced", strike readout
shows "not priced" instead of "$0 neutral". Heatseeker call/put wall could
land on a wrong-signed strike (init at +-Infinity) -> init 0, null when no
qualifying strike. Depth-Skew-Flow never counted sells (checked
"sell_inferred"; server emits "sell") and labelled a per-poll increment as
net flow -> "sell", label "(last poll)". GEX cell "from open" arrow was per
browser session and ignored expiry -> keyed by expiry, labelled "since first
view HH:MM ET", bounded map. 13-week cone footer stated a VRP scale and
event bump the server no longer applies -> renders the server's own
methodology string. ML accuracy "7d/14d/30d" were graded ROWS (several per
session) and 0% was shown with zero calls -> windows by session date with
n and sessions, null hit rates, sparkline/trend skip empty windows. Flow
Alerts re-fired WALL/HEAVY/UNUSUAL every 30 s with random ids -> deterministic
ids (shared/flowAlerts.ts), merge-on-poll, "OI is the prior close" copy.
Flow side bars attributed re-tagged whole-day volume as new ask/bid flow ->
side deltas capped at the bucket's new volume, premium deltas clamped and
scaled, bucket marked "re-tagged" in the tooltip. Whale conviction text
claimed "historically lifts hit-rate" with the total n -> "heuristic weight
x1.23 ... n=<in regime> of <total>", shrunk, not a forecast. SHOULD-FIX
items deferred (see the audit report in the PR): unit labels on Net
Vanna/Charm and mixed Y axis, Killbox r/q basis on the IV solve and
contractExposure, 24 px controls, title-only method notes, term-structure
convention named on each screen (three conventions), prediction-flavoured
copy (headline/canary/pivot/playbook), OFI "ACCELERATING" at zero slope,
Mag7 N/7, BreadthCard error branch, RegimeHeadline truncation. Next:
pass 3 = phone UI + copy sweep across all tabs; Crypto tab audit.

2026-10-23: Crypto tab audit (PR #25, feat/audit-crypto, stacked on pass 2).
Fixed, each pinned (tests/quant/crypto-expectancy.test.ts, crypto-verdict
.test.ts, regime-crypto-r2.test.ts): grader labelled a row DOUBLED when the
market cap at signal was missing (peak >= 0 x 2) -> NO_DATA past the
horizon, never DOUBLED/DEAD; persistSignal writes the same marketCap ?? fdv
basis the verdict uses (+ mcapBasis in features). Graded HIT_5M exit was
the grader's later sample (last_mcap) while labelled a limit sell at the
target -> min(peak, target) at the peak-sample depth (targetMcap passed to
summarizeExpectancy). Basis text claimed RUGGED is -100 under every rule;
only hold is -> text now states the three rules (hold -100; graded at rug-
detection depth; peak keeps the pre-rug ceiling). Validation label ignored
survivorship -> summary carries noData / noDataShare / maxNoDataShare
(20%, the desk's sampleGate share) and reads INSUFFICIENT DATA with a
reason when exceeded. Desk risk used a stale venue mid -> venue state read;
stale/failed -> unknown; reason names the venue. Top-10 concentration was
never re-read after a skipped/unavailable indexed call (second candidate
per tick stuck "unread", could never ENTER) -> retried every 30 min while
null; top10Method says "skipped: ..." / "unavailable: ..." so the chip
shows. Desk-risk 10-minute rule applied live (currentDeskRisk) in the
verdict and payload, not only at restart. Missing 24 h volume is no longer
a "dead pool" flag. Deferred: GT/DS field interleave (valueSource),
community quoteAt on failure, parseOhlcv zero volume, hold rule for RUGGED
with a priced horizon mark, CryptoPanel zeros for missing values and
hover-only notes (pass 3 covers the phone items), horizon late-window
label, advice-flavoured copy on the expectancy card.

2026-10-23: audit pass 3, phone + copy sweep (PR #26, feat/audit-pass-3,
stacked on pass 2; 36 files, UI strings and layout only, no calculation
changes). Tap targets >= 44 px on phone (compact above sm/lg) on every
control the reviews listed; truncation removed (ChartLevelsCard, OdteForward,
SetupLogCard, RegimeHeadline wraps and shows VIX/NET GEX meta on phone);
9 px type -> 10 px; swipe hints on the two horizontal tables; canvas/SVG
text 10 -> 11 px. Hover-only method notes became visible footnotes
(ModelsPanel, DailyPlaybookChart, TickerScanCard, OfiHistogram, CanaryStrip).
Units and labels: Net GEX/Vanna/Charm units and scope; "1σ to close"; Trade
Desk gamma tiles in SPY $ vs the $SPX-point map stated; abbreviations
expanded (ORB, EM, R, pp, HVL, RES/SUP/EXT legend); "γ at spot:
large/medium/small" instead of CONF; term ratio formulas named (VIX3M/VIX,
VIX9D/VIX); BEAR/BASE/BULL tagged (RN)/(heur.); MultiDayCone bar date and
σ×blowup; Mag7 N/7 and "difference vs SPY"; scan IV/skew definitions; "95%
CI"; TodayCard band sentence uses band.low/high and labels pin fallbacks;
DepthSkewFlow follows the parent's symbol/expiry and derives DTE; Heatseeker
tracker-window note only for $SPX nearest; Heatseeker and BreadthCard render
the server reason instead of an empty chart; RegimeChip partial state; OFI
"ACCELERATING" only with a non-neutral trend and material slope. Copy:
"Daily Playbook (model)", weight badges, descriptive level boxes; playbook
narrative, regime headlines, canary lines, RegimePanel, heatseeker sticky/
pivot reads, pivotProjection, PositionSizer ("cost model: inputs clear /
do not clear", "modelled outcome, net of cost"), Killbox wording and
dealer-sign line, OdteForward "path end (model shape)" and "model touch
frequency", Flow footnotes, TrackedSignals basis + mark age, FlowAlerts
"fixed thresholds" footer. Still forecast-flavoured (next): EdgeInfo.tsx
dialog copy, TradeDesk tooltip maps and legend row, OdteForward header
chip.

2026-10-27: crypto desk charter (PR #28, feat/crypto-desk-charter). Owner's
standing directive recorded in AGENTS.md and docs/CRYPTO_DESK.md (goal,
sources and retention, rule book, calibration policy, exact math,
verification, review process, roadmap, what is not claimed).
shared/cryptoRules.ts: versioned rule book (CRYPTO_RULES_VERSION
2026.10.27-1) holding every threshold the engine, grader and verdict used;
engine/stats/verdict now import it (tests grep for literals); every signal
row stores rulesVersion; /api/crypto/signals carries rules {version, items};
RuleBookCard on the Crypto tab. shared/cryptoVerify.ts + liveVerify: crypto
section of Verify live data (reach of the four crypto routes; ENTER gates
recomputed per row; sizing and round-trip cost; desk risk vs majors;
expectancy bookkeeping; rule version present), run even when Schwab is not
connected. docs/REVIEWER_BRIEF.md: standing brief for independent review
agents (product, rules, known traps, deliverable shape). Method page updated.
Next (roadmap item 1): replay/backtest of the logged history under the
current rule version, in-sample / out-of-sample, net of cost.
Review of PR #28 (independent agent, docs/REVIEWER_BRIEF.md): 3 MUST-FIX,
6 SHOULD-FIX, all addressed in the same PR under rule version 2026.10.27-2
(no number changed): the book now owns the sustained-flow window (2 of 3),
Jupiter agree/watch bands (5/15), exit-door (3%), mid-rug (-55%) and
honeypot (25 buys / 0 sells) kills, top-10 (45%), LP-lock (50%) and
liq-over-mcap (2x) flags, security retry (30 min), desk-risk age (10 min,
now wired in the engine), and the cost constants (0.25% + 1.0% per leg,
$0.25 priority); dexCross and memeStructure import them. watch.
minScoreWithKill renamed mcapCeiling.watchMinScore (a hard kill is PASS,
never WATCH; charter corrected). Expectancy reports graded rows per rule
version (unversioned rows predate the book and are pooled with the current
version, stated in the basis). Served feed re-applies the desk-risk gate at
read time (no stale ENTER after a desk flip). Verifier gates fail closed on
unread authorities, missing sells, honeypot pattern, exit door, mid-rug,
null score/price; cap ceiling boundary matches the engine (> blocks);
desk-risk check rounds like the engine and uses the desk's clock; the
not-connected verdict is scoped to what ran. Rule-version test now greps
every listed literal and asserts every numeric leaf is read by a module.

2026-10-27: design pass 2 (PR #31, feat/design-pass-2; client/src only, 20
files, no data flow or copy with numbers touched). Card padding scales with
a CSS variable (16 px phone / 24 px from 640); mono numbers tabular
everywhere; horizontal scrollers show edge shadows and a sticky swipe hint
on phones; desktop tab bar scrolls with the active tab in view at
1024-1279; KeyStat definitions tap-to-reveal (hover never opened on touch);
Suspense fallbacks use PanelSkeleton (CLS). Today card tiles stack one per
row on phones in price order; scan stat grids 2/3/6 columns; Composite and
Mag-7 tiles collapse; Chart watchlist becomes a grid under lg; Models rail
is full-width under xl with a two-column flow; Heatseeker/Killbox/
OdteContractChart grids collapse on phones; EventReplay and 0DTE tracker
tables get the shared scroller; Method page rows stack. Reviewed and left
unchanged as already responsive: Regime, News, Cosmos, Take Five, Edge
Lab, Settings, ConnectionGate. Crypto layout utilities touched only
(TokenCard stats, counts grid, MemeStructure zero-edge grid). Noted, not
changed: Heatseeker "Hover GEX cells" copy; chip title-only detail;
ModelsPanel skeleton shorter than content.

2026-10-27: crypto replay (PR #30, feat/crypto-replay; roadmap item 1).
shared/cryptoReplay.ts (pure) + /api/crypto/replay + ReplayCard on the
Crypto tab: the logged record re-read under the current rule book. Four
readouts, first signal per coin: (1) timing, where the sampled peak fell
relative to the signal (at/before = entered after the move); (2) outcomes
by cap at the signal in four bands with Wilson intervals and median net
(graded rule, limit-sell at target); (3) signal-time features, medians for
winners vs losers and win share in top vs bottom third (descriptive, n
shown); (4) re-evaluation: the current rules applied to signal-time fields
only (test pins that outcome/peak/horizon cannot change the answer), gates
not stored at the time listed as unchecked (upper bound), split in-sample /
out-of-sample by detection date, mean/median net, max drawdown of a
$100-per-signal path. Stated limit: no per-coin price series exists, so
peaks are what the ~4-min sampler saw and DOUBLED is a floor. features_json
now also stores score. CI demo smoke asserts the shape. Reach row added to
Verify live data. The owner's observation ("picks a lot, barely any
doubled") maps to readouts 1 and 2; the record decides which hypothesis
holds (late entry vs wrong cap zone vs sampler floor).

2026-10-27: alignment fixes from the Perplexity review (PR #33, feat/news-verdict-honesty).
1) AI news verdict (server/alphaNews.ts, AlphaNewsOverlay.tsx): the prompt told
the model to "return a plausible estimate" of historical stats, shown as a
Historical Analog (N, avg move, hit rate). Removed: analog is never requested
or kept. Scenario prob is a labelled qualitative weighting. The no-LLM
fallback carries basis category_default; its hard-coded weights (55/18/30),
per-category move sizes and R:R 1.8 are hidden or labelled as defaults.
2) Field manual (EdgeInfo.tsx): "The edge" heading and 15 promissory lines
replaced with "What it does and doesn't show"; guard test added.
Not changed, flagged: server/tickerOutlook.ts also asks a model for scenario
prob and target moves (bull/base/bear) and has a deterministic fallback of the
same kind; same treatment is a follow-up. Perplexity's merge/main-plus-local
(602e6b7, Models/Schwab request budget) does not apply cleanly: it sits on two
earlier local commits that conflict with main's removal of the Cboe OI files;
it needs a rebase onto main by its owner (conflicts: oiCapture.ts, oiHold.ts,
schwabFlow.ts, flowAlertEngine.ts, index.ts, schwab.ts). Bybit returns 403 from
a US server (Perplexity's test); OKX answered. PR #32 degrades to partial with
the reason shown and OKX carrying the readout.

2026-10-27: crypto desk funding and open interest (PR #32, feat/crypto-funding).
shared/cryptoFunding.ts + server/sources/cryptoDerivs.ts: Bybit and OKX public
perpetual funding and open interest for BTC/ETH/SOL every 2 min. Descriptive
only: no threshold, no gate, rule book version unchanged (2026.10.27-2). Shown
on the Crypto tab (DerivsStrip), served as feed.derivs, stored compactly in
each new signal's features_json.derivs for the replay to test later. Funding
= exchange decimal rate per interval; per-8h only when the venue states its
interval; open interest only as change between the desk's own reads ~1 h
apart (Bybit docs state no unit for the field); building for the first hour
after a restart. Row states are rebuilt from stored reads at serve time so a
stopped tick ages to stale instead of staying ok (found by the verifier test).
Verify live data gained crypto.derivs (sign, per-8h arithmetic, unit band,
freshness). Not verified live: the build sandbox cannot reach Bybit or OKX and
OKX's response shape is from its public docs; a venue that blocks the server's
region (Bybit blocks some) shows as unavailable with its reason. Tests: 8 new.
Review of PR #32 (independent, REVIEWER_BRIEF): 1 MUST-FIX fixed (verifier
double-rounded and falsely failed correct per-8h figures on 1h/4h intervals;
pinned with 1,600 random rates), SHOULD-FIX taken: tiny-rate direction, badge
is partial whenever a venue is dark, record asOf = oldest read, unit-band claim
reworded (it catches gross errors only; a percent-for-fraction slip is covered
by the parser tests and the live check). Left: OKX open-interest call failure
reads "not reported"; derivs tick throws only when both venues are down.

2026-10-29: crypto contract autopsy + holder-dump stress (feat/crypto-autopsy).
New "Contract autopsy" card on the Crypto tab: paste one Solana mint, the
server reads DexScreener/RugCheck/Jupiter/RPC once (rate-limited 6 s, cached
60 s), scores it with the desk's own scoreCandidate (momentumTick's pair
mapping extracted verbatim into applyDexPair; no behaviour change) and lists
every gate with the rule-book number and pass / fail / unread. Unread is never
pass; liquidity not reported is a kill, as in the engine. Nothing is stored,
tracked or graded; rule book version unchanged (2026.10.27-2). Stress test:
top-10 holders sell 25/50/100% against a constant-product pool (quote side =
liquidity/2); FDV basis with market-cap fallback and a pool-included caveat
labelled. Descriptive arithmetic, not a forecast. Tests: 10 new
(tests/quant/crypto-autopsy.test.ts). Local run: 807 pass; 6 fail only from
packages missing in this sandbox (typescript, node-cron, @anthropic-ai/sdk),
CI has them. Not verified live from the sandbox (outbound hosts blocked).
Review of feat/crypto-autopsy (independent, REVIEWER_BRIEF): 2 MUST-FIX fixed (mint
parser truncated 45+ char base58 runs to a wrong "mint", now boundary-guarded and
rejected; unreported buy count printed as "0 buys"). SHOULD-FIX taken: verdict
line says "N kill check(s) unread; not final", misleading "RPC cooling down"
text, token-controlled strings wrap at 375 px, link-paste hint, autopsy gap
raised 6 s to 20 s (the Solana public RPC budget is shared with the live
scanner). Left: omitted desk-risk / no_price / security-read ENTER conditions
are not shown as rows; fetches are sequential (no overall deadline); route
relies on deployment-level auth like the rest of /api/crypto.

2026-10-29: UI polish (feat/ui-polish). Phone: the bottom tab bar is one swipeable
strip with all 11 tabs again (edge fades, snap, selected tab centred); the "More"
sheet added 2026-10-09 (edfd745) is removed and the UX tests that keyed on it now
use the nav itself. Crypto tab: new Desk brief at the top (one headline: how many
coins clear every ENTER rule, up to three leading candidates with their first
reason, agent health, and the graded record so far in plain counts); the autopsy
and tracking banner follow it; tracked-caps labels are sentence case. Descriptive
only: no new rule, score or claim; scores stay heuristics. Verified by CI's
screenshots and 7-width audit only (no local build: registry unreachable).

2026-10-30: launch and ownership evidence in the autopsy (feat/ownership-evidence). The Contract autopsy
card now also reads, from public RPC only (no keyed provider): the earliest transaction found for the
mint (pages up to 3 x 1000 signatures; if the history is longer the launch block is NOT stated, shown as
"not established"), how many successful transactions touched the mint in that slot and the first three
slots (failed counted apart), the fee payer of that earliest transaction, and what that wallet holds now
as a percent of supply. Descriptive and on-demand only: not a gate, not a score input, not recorded for
scanner signals (public RPC budget, shared with the scanner, cannot carry it per candidate); every missing
piece is "unread" with its reason; a later wallet is never shown as the earliest fee payer. Same-slot
counts are clues (they include mint creation, pool setup and any buyer), never labelled bundling or
coordination. shared/cryptoLaunch.ts + tests/quant/crypto-launch.test.ts (8 tests). NOT verified live:
the sandbox cannot reach Solana RPC; payload shapes are from Solana's documented JSON-RPC and parsed
fail-closed. Recording it per signal and ownership clusters (common funding) remain future PRs.
Review of feat/ownership-evidence (independent): 1 MUST-FIX fixed (a failed attempt naming the mint could be
shown as the launch and its signer as the creator; the anchor is now the earliest SUCCESSFUL transaction, its
signature carried through, all-failed = unread). SHOULD-FIX taken: a 429 from the launch reads feeds the
shared indexed-RPC cooldown; 20 s time box between calls; all caveats rendered; a tiny holding shows "less
than 0.01%" instead of 0%; a holding above supply is "partial", not clamped to 100%; full address shown for
inspection; an unfetchable transaction is not described as a missing fee payer. Not verified: live RPC
payloads and whether the public node serves full history (a pruned node would look like "reached oldest").

2026-11-03: iOS: one Capacitor config again (fix/ios-live-ui). #41 added capacitor.config.ts (bundled UI,
webDir dist/native, no server.url), which Capacitor reads in preference to capacitor.config.json (live UI
from the server, the owner's choice in #27). The iOS workflow builds dist/public and edits the JSON, so
`cap sync` failed ("Could not find the web assets directory: ./dist/native") and main's iOS build broke.
Owner chose live-from-server (2026-11-03). capacitor.config.ts removed; server.url = the new Railway
address (pulse-market-sentiment-pulse.up.railway.app); scripts/ios-preflight.mjs now asserts the live-UI
setup and fails if a second config appears; Xcode docs updated. On the phone the AI curator and evidence
history now behave as on the web (they were disabled only in the bundled build).
2026-11-03: institutional navy + background styles (feat/navy-theme). Owner request. The dark theme now
defaults to institutional navy from the owner's design canvas ("Batcave B Institutional Navy": surfaces
#0A1324 / #0F1B33, borders #1E2C4A, text #EEF2F8 / #9FB0CC, accent #5B9BFF). Settings has a
"Background style" picker: Navy (default), Navy glow (soft light at the top), Graphite (neutral
blue-grey), Black (the original night desk, amber accent). Saved per device (localStorage, guarded);
painted before the app loads by a small inline script so there is no black flash; the phone's status bar
colour follows it; capacitor backgroundColor is navy. Only theme tokens change: hard-coded status colours
(green/red/amber) keep their meaning. Fonts unchanged (the canvas uses IBM Plex; not adopted, to keep
layouts stable). CI's audit is the visual check (no local build here).
2026-10-29: record integrity, decision-time gate evidence (feat/gate-evidence). Prophecy's
review (E1, partial) was right that the replay cannot re-check four ENTER gates because
rows never stored them (sustained flow, Jupiter state, 1 h sells, desk risk). Every new
signal now stores `features_json.gates` {flowPolls/flowHits/flowNeed/flowWindow, jupState,
jupGapPct, buys1h, sells1h, deskRisk}; wouldEnterNow re-checks them when present and lists
them as unchecked when absent, so the pass count stays an upper bound until a row carries
the evidence. The replay readout says how many first signals carry it. Rule book version
unchanged (2026.10.27-2); no gate or score changed; old rows are not rewritten or guessed.
Tests: 3 new in crypto-replay.test.ts. Not done (named by the same review, each its own
PR): ownership quality (creator/bundle/common-funding), size-specific executable quotes,
a frozen-rule prospective ledger separate from retrospective matches. Prophecy's claim
that the chronological split does not show rules were frozen is correct and already
stated in the readout ("older half first").
Review of feat/gate-evidence (independent): 1 MUST-FIX fixed (on the momentum pass the evidence was
read after the poll was appended to hist, shifting the flow window by one and letting a WATCH row
that the engine blocked on "flow not sustained" read as passing; now captured as the first step of
scoreCandidate, `gatesAtScore`). SHOULD-FIX taken: an empty record no longer prints "every gate
re-checked"; stored gates are type-validated on load (malformed counts as not recorded). The
evidence builder lives in shared/cryptoReplay.ts (buildGateEvidence) so it is unit-tested.
Second review of feat/gate-evidence (Prophecy, E1, diff only): 2 MUST-FIX taken. (1) Stored evidence is now
validated on its invariants, not just types (integer non-negative counts, readings array capped at 10 with
histLen consistent, known Jupiter and desk-risk states); anything inconsistent counts as "not recorded".
(2) The replay no longer re-checks against a stored pass count: signals store the RAW decision-time
acceleration readings (last 10) and the replay re-runs the CURRENT rules over them (sustainedFlow, shared
with the engine's own ENTER gate); a window longer than the stored readings is listed unchecked, not
guessed; a changed rule changes the answer (tested). Copy now says only that the four recorded gates were
re-checked. Limit stated: the scoring-order guarantee is a source guard plus a behavioural test of the
pre-push window on the shared function; the engine itself is not executed by the quant suite (it needs the
database), so full engine parity is not demonstrated.
2026-11-03: quick view, pass 1 (feat/quick-view). Owner goal: an app built for quick responses. Each tab
answers first; supporting panels sit behind one "More detail" tap (QuickDetails): closed by default under
1024 px, open on wider screens, the reader's choice remembered per section on the device. Closed sections
do not mount, so their requests and rendering do not run on a phone until asked. Applied to Signals
(breadth, composite and sub-gauges, gamma and term structure, social and Fear & Greed go behind the tap;
headline, Today card, ticker scan and the flow widgets stay up), Models (ML lab and the playbook) and
Crypto (majors, funding/OI and narrative heat). Single-panel tabs are unchanged. CI's UX audit now times
"answerMs" (tap to the tab's one-line answer showing data; budget 4 s, to be lowered once real numbers
are in) and counts tabs with no answer line in 10 s (budget 1: Edge Lab has none yet). Not verified by
eye: no local build in this sandbox; CI screenshots and budgets are the check. Note: the audit's
overflow and contrast checks now see less content on phones, because the collapsed panels are not
mounted there.
Quick view, pass 1b: the tab headlines were descriptions of the tab ("SPX cash chart with dealer levels",
"0DTE SPX live Greek scanner"), not answers. Their top lines now lead with what was read:
Chart and Heatseeker = today's dealer levels from the same /api/odte/map the Today card uses ("SPX 6,834 ·
wall above 6,850 · flip 6,800 · magnet below 6,810 · long gamma at spot", or the reason they are missing);
Signals = whale count this hour and direction plus the regime; Models, Regime and Trade Desk = the regime
(Trade Desk: the 20-minute outlook line when it exists). The old descriptions moved to the second line.
Cosmos, News and Take Five keep their description (no market answer to give). /api/odte/map is registered
for in-process calls. shared/headlineLines.ts + tests.
Review of feat/quick-view (independent): 2 MUST-FIX fixed. (1) The audit waited up to 10 s for an answer
on Edge Lab before taking switchMs, which would fail tabSwitchMs everywhere; the answer is now timed in
parallel with the network settling, and tabs without an answer are a NAMED exemption (answerExempt:
["edgelab"]), so any other missing answer fails the run. (2) The Signals answer counted SPY whales only and
said "no whale flow" when the scanner was down or the read failed; it now counts every scanned symbol and
says "whale scan not running / stale" from the scanner's own snapshot. SHOULD-FIX taken: /api/headline is
built once per tab per 20 s; the levels line mirrors the Today card (pin fallback, each missing level
named, "session closed" instead of "chain stale", the map's own no_gex reason); missing levels carry the
map's reason; "predictor did not answer" is told apart from "no gamma data"; Trade Desk no longer leads
with the predictor's forecast sentence; a failed headline or crypto feed shows an honest unavailable line
instead of an endless skeleton; an empty scanner says "no pools scanned yet"; collapsed sections are opened
and measured by the audit on phones. Left: the 0DTE map ledger's note text; whale history DB-read failures
still return an empty list (scanner state now covers the common case).

2026-11-04: whale scan coverage (feat/scan-coverage). Signals audit item 1, confirmed by the audit and by
Prophecy (E1): the engine stamped lastEvalAt on closed-market skips and on cycles where every chain read
failed, so the headline's scanState read "fresh" and printed "No whale flow this hour" for a tape nobody
read; a failed alert-history read also returned []. Now shared/scanCoverage.ts keeps what was READ: every
cycle is recorded (in finally, so a thrown cycle counts unread symbols as failed) with symbols asked and
failed, the last successful read, closed-market skips, and the start of the unbroken run of fully
successful cycles. States: fresh / partial / failed / closed / stale / not_running / unknown. "No whale
flow this hour" only when fresh coverage spans the hour; a shorter run says "in the last N min"; every
other state names itself; a failed history read says so. getFlowSnapshot().scan exposes the record.
Tests: 7 (closed, all failed, partial, covered zero, stale, clamping, engine/headline wiring), driven
through the engine's own reducer. Scope kept to this defect: no thresholds, panels or gamma views changed.
Review of feat/scan-coverage (independent): 1 MUST-FIX fixed: a chain served stale after a failed Schwab
refresh counted as a good read; scanTicker now passes the chain's stale flag, a stale read makes the cycle
"partial" (some chains were stale) and breaks the covered run. SHOULD-FIX taken: a pause over 90 s between
cycles breaks the run (no quiet hour claimed across a gap) and coverage resets on start/stop; copy names
since when for closed/stale ("paused since 4:00 PM ET") instead of "no flow read this hour"; a short run
says "in the last N min of complete scans", and a count from a short run says how much of the hour it
covers. Left (named, separate defects): a failed alert INSERT is still invisible to the history read;
/api/flow/history and setupEngine still turn a failed DB read into []; failing watchlist symbols are not
named in the snapshot. Tests: 12 (5 new: stale chain, gap, 59/60 boundary, closed to open, start/stop reset).
Prophecy review of #46 (E1, diff): 2 fixes taken. Completed coverage now ends at the last completed cycle,
not at `now`, so a 59-minute record cannot become "this hour" while no further cycle completes before the
stale deadline; and under one completed minute reads "less than 1 min of complete scans" (it used to be
rounded up to 1). Both pinned by tests.

2026-11-04: CI method-page check repaired (feat/method-check). It sat in the personal-edition screenshot
script, which never defines `base`, so every run printed "FAIL method page: base is not defined" and nothing
failed the step (that script's FAILs are not gated). The check expects the demo edition's note and writes to
rep/demo, so it now runs in the demo screenshot script, whose FAIL lines already fail the build. Until this
merges, a green CI does not include a working method-page check.
First gated run of the method-page check: FAIL, and correctly so as a test defect. The page's disclaimer
reads "Nothing on this site is investment advice"; the check looked only for "not investment advice". The
check now accepts either wording and prints each condition it tested.

2026-11-05: macro strip request efficiency (feat/macro-request-efficiency). Evidence (owner-run, live, 2026-11-05
~01:00 ET): Settings self-test "Rate budget: 109/100 req/min" with quotes, chains and gamma levels failing on
"self-throttle (100 requests/min)"; /api/schwab/diag in one minute: 75 admitted requests, 34 of them
"pricehistory <17 symbols> <- api /macro" (2 each). Cause in code: server/macro.ts fetchOne read 5-minute
intraday bars AND a month of daily bars for every Schwab-covered symbol on every build. Now
server/macroCore.ts (pure, injected deps): one batched quote request per build for the 17 symbols derived
from UNIVERSE; daily history only when a completed session is missing (session change, late vendor bar
retried every 10 min, 6 h max age for corrections, explicit invalidateMacroHistory), failed reads back off
2 min, history reads bounded to 6 at once, concurrent builds share one in-flight build (cleared on success
and failure); a kept copy refreshes in the background, only a cold symbol is awaited; a bar read within
20 min of its session's close is re-read once (closing prints settle). Price: the last regular-session
trade dated by Schwab's regular-session trade time; outside the session with no quoted regular price, that
session's own daily close (what the old regular-hours 5-minute bars ended on); an older close only as a
labelled substitute ("close", partial, its own date). Prior close through dayChange.resolvePrevClose with the
same quote fields plus completed daily bars; today's forming bar is never stored. Nothing is dropped from
the strip (unavailable rows stay listed, coverage counts on the payload). The route rebuilds a cached
snapshot from the other side of the open/close.
Review of feat/macro-request-efficiency (independent): 2 MUST-FIX fixed. (1) Schwab's REST quote carries the
regular-session last trade in `regular` (regular.regularMarketLastPrice / regularMarketTradeTime), but the
quote parser read quote.regularMarketLastPrice, so it was ALWAYS null from REST (pre-existing bug; the first
draft and its fixtures, and the demo, assumed the wrong shape and would have shown every row as a substitute
close outside the session). Parser fixed in server/schwabQuoteFields.ts (pure, tested), used by schwab.ts;
also feeds dayChange's rolled-or-flat check, which fell back to lastPrice before. Demo moved to the real
shape. (2) a stale flag of null failed the strict type check (toQuoteIn maps it). SHOULD-FIX taken: price
time from the regular trade time, not the after-hours quote time; settle window after the close; dating by
trade time fixes the 09:30 boundary for thin ETFs (no 0.00% and no pre-market print as today's price);
"Stocks closed" instead of "Closed" (crypto/FX keep moving); route cache invalidated across the open/close;
background refresh of kept history; ok rows carry no warning text; tests for REST shape, 09:30, early-close
key and holiday prior close. Not verified live: that the Railway REST payload carries `regular` as Schwab's
published schema says (checked against a published client's typings by the reviewer, not a live response). Commodity labels name the ETF
("Oil (USO)"). Tape label says "Closed" outside the regular session instead of "Live". Demo quotes carry
regularMarketLastPrice. Tests: tests/quant/macro-request-efficiency.test.ts (14; request counts cold/warm/
concurrent, failed shared build, partial batch, quote failure with cached history, forming bar, session
transition and late bar, backoff, invalidation, rolled close, extended hours, weekend/pre-market/holiday/
early close, stale quote, crypto/FX untouched). Not verified live: savings on Railway (expected about 34
fewer requests per overnight build); the headline chain reads and the flow requests are separate next items.
Second review of feat/macro-request-efficiency (same reviewer, on the fixes): 2 MUST-FIX fixed. (1) The
background refresh chained one full re-read per build while a slow read was running and skipped the failure
backoff (5 builds during one slow refresh = 102 reads instead of 17); now one runner drains a queued set and
re-checks the need with the current clock and session before each read (tested with back-to-back builds).
(2) An out-of-date history copy produced a prior close from an older bar, i.e. a two-day change labelled
"ok"; a daily-bar prior close must now be the session right before the price's session, otherwise it is
unavailable with the reason. SHOULD-FIX taken: a bar posted at the close is re-read once at close + 20 min
(2 reads per symbol per close, not 3); a streamed regular last with no trade time that equals the prior
close in the first 5 minutes after the open is dated to the prior session; a session-close substitute from a
kept copy is partial with its reason.
Third review (same reviewer): no MUST-FIX. Two SHOULD-FIX taken: the open guard compared the streamed price
with the prior close (misdated a real flat first trade); the stream record's own last trade time now decides
(a last trade before today's 09:30 = no regular trade yet; no time = nothing inferred; tested incl. a flat
open). The background runner restarts itself if a symbol was queued as it exited.
Prophecy review of #49 (E1, diff): HOLD, 2 MUST-FIX taken. (1) toQuoteIn turned stale:null (age unknown) into
false; unknown freshness is now kept (null) and a quote-sourced row is "ok" only when freshness is
observed false. (2) Prices without a trade timestamp were stamped with the quote, receipt or scheduled close
time; now each row carries priceTimeBasis: "trade" (REST regular.regularMarketTradeTime, or a stream/REST
last-trade time inside today's open session), "session_close_reference" (a daily-bar close, or a regular
last equal to the last started session's own daily close outside the session; the scheduled close, not a
trade time) or "unavailable" (priceAsOfMs null, session date marked assumed, row partial). REST quotes now
carry tradeTime as lastTradeTimeMs. SHOULD-FIX taken: the tape (the only mounted macro view) shows a text
tag on non-healthy pills and a "Details" button that opens a static, tappable list with each row's basis,
time or "time unavailable", session (assumed or not), state and reason. Reporting corrections: history is
also re-read at the 6 h maximum age and on invalidation; a warm rebuild is 1 request instead of 34 (33
fewer), not a guaranteed saving; actual dispatch counts still need measuring live.
Fourth review (independent, on the provenance fixes): no MUST-FIX; Prophecy's two MUST-FIX and its SHOULD-FIX
verified resolved; live-like probes: REST in/after session, stream in session, demo all stay "ok". Taken: a
pre-market print is never shown as today's regular price inside the session (falls to the labelled older
close); Details copy says "N not ok", crypto/FX say "time not provided by the source", build time in ET.
Left (named): with streaming enabled, SPY/QQQ/IWM/DIA can read partial after the close until the day's
daily bar is read or when the stream's regular last differs from it (stream records carry no regular trade
time; streaming is off today: Schwab 401 on the Trader API); the Details toggle is 32 px tall (passes the
24 px audit floor, under the 44 px guideline). Next: measure live dispatch counts after merge; then the
headline SPY-chain reads.
Prophecy review of #49 (E1, 2026-11-05 10:18): HOLD on the Details control: min-h 32 px is under Batcave's
mandatory 44 px touch rule (the audit's 24 px floor is not the rule). Now the tape is at least 44 px tall and
the button's hit area fills its height (>= 44 x 44) with the compact pill drawn inside. CI's demo step
renders the dashboard at 402 px and FAILs unless the hit area is >= 44 x 44, is the element under its own
centre (not covered by a sticky layer), sits inside the tape (not clipped), opens the details list with rows,
and the page has no sideways scroll (screenshot rep/demo/18-macro-details-402.png). The method-page check
failure in the demo step is the separate #48 defect and still prints until #48 is merged.
2026-11-04: chart levels on the wrong scale (feat/chart-level-scale). Owner pick, Prophecy-scoped: trace
first, fix only a confirmed mismatch. Trace: ChartPanel loads candles from /api/ohlc?symbol=<chart> and
levels from /api/gamma-levels?symbol=<chart> (client/src/components/ChartPanel.tsx). For "^GSPC" the
candles are $SPX (server/schwabSymbols.ts maps ^GSPC -> $SPX) while /api/gamma-levels sent SPX/^GSPC down
the SPY-snapshot branch (server/routes.ts, isSpy) and returned SPY strikes: SPY levels were drawn as price
lines on index candles (LightweightCandlestick createPriceLine on the candle series; CandlestickChart did
the same) and the banner computed distances from the index price to SPY levels (about -90%). Confirmed in
code; not observed live. Fix: shared/chartLevels.ts (one underlying per index spelling; levels source per
symbol; levels drawn only when computed for the chart's own underlying). The index now returns
supported:false with the reason (levels exist only on SPY's scale here) and the banner shows it; no
conversion ratio anywhere, no threshold changed, SPY and single names unchanged. Left separate: bare "SPX"
candles (toSchwabSymbol does not map "SPX"), the null call/put wall crash, the Invalid Date banner time.
#47 browser check (owner-approved option 1): Railway serves main only and the Vercel preview serves the
screens with every /api call sent to "unavailable", so no hosted build of the PR revision can show levels.
CI now runs tests/ux/chart-levels-acceptance.mjs against the exact build under test: both chart engines,
desktop 1280 px and phone 402 px; SPY levels and banner distances from SPY's own price; the S&P 500 index
through the REAL server route (unsupported, no levels, reason readable, inside the screen at 402 px, no
sideways scroll); rapid SPY -> index -> NVDA with the SPY levels reply delayed, sampled every 40 ms, a level
must never show on another symbol. SPY/NVDA candles and levels are fixed fixtures (exact expected numbers);
not live Schwab. Evidence (screenshots, level replies, report.json with the commit) is uploaded as the run's
"chart-levels-<sha>" artifact. Test hooks: data-gamma-callwall and data-last-close on both chart engines.
First CI run of the chart acceptance: 34/35 pass. The one failure was real: on the first switch to the
index, the banner briefly said "no option-chain levels were returned" while the levels reply was still in
flight (no answer yet is not "none returned"). The banner now waits for this symbol's reply.
2026-11-05: 0DTE Wiener map, core (feat/odte-wiener; owner request: "a more defined 0DTE map with a chart using
the Wiener model ... for the day only"; owner chose: replace the current cone, core scope first). Found: the
old 0DTE forward cone mixed unlabelled rules of thumb into its median (pin pull up to 60%, charm tilt, 15%
wider cone in short gamma) and drew seeded synthetic candles, while its touch odds were driftless. Now
shared/odteWiener.ts (pure): arithmetic Brownian motion, zero drift, sigma to the close = the 0DTE chain's
ATM IV (straddle/sqrt(2/pi) as fallback and cross-check); percentile bands (2.5-97.5) every 5 min to the
close; per level the exact first-passage touch odds and the close-above/below odds; expected remaining
high/low/range (sigma*sqrt(2/pi)); close distribution in strike-width buckets; drift-aware first passage
(hitProbability) available and tested against a simulation, unused (mu = 0). server/odteForward.ts adds
`wiener`, `todayPath` and `pathBasis` (the old path is now labelled a heuristic overlay); no extra Schwab
request (test counts 1 chain + 1 history read). Card (Heatseeker tab): today's path, bands, levels with touch
odds, close distribution beside the chart on wide screens, level odds table, dealer overlay off by default
and labelled, 44 px toggles. Scorecard: the 09:35 morning map carries the Wiener odds; after the close the
settle scores them on the extremes from the map's minute onward (levels already traded or at the price are
left out); /api/odte/map/ledger returns wienerScorecard (calibration buckets, Brier, untested below 50
days). CI demo step renders it at 402 px (FAIL gate). Not in this PR: time-of-day variance weighting; the
options-implied close distribution comparison. Not verified live.
Review of feat/odte-wiener (independent): 3 MUST-FIX fixed. (1) A straddle-derived sigma (straddle/0.8) went in
as "ATM IV" with a circular straddle cross-check; now only chain IV is passed as IV, else the model's own
straddle conversion is used and labelled (test forces the fallback: no IV, no bid/ask). (2) The next-session
projection was always 390 min to 16:00; projMinutes for the closed state now comes from the next trading
day's calendar (210 min to 13:00 before a half day; tested on Thanksgiving). (3) The CI rendered check passed
on any "unavailable" text; unavailable now passes only in the Friday-close-to-Monday-open gap, as the map
smoke does. SHOULD-FIX taken: intraday with no same-day expiry -> unavailable with the reason; today's
touches no longer flagged on the next-session map; pre-open/next-session maps state that the overnight part
of the implied move is spread across the session (gap not modelled) and the header says "next session";
Wiener levels built without the sigma rails (which could displace a real level in the dedupe), nearest 14;
scoring window starts at the chain's own time (the odds' spot), bar containing it included (documented);
hitProbability keeps the crossing term in log space and handles sigma = 0 (the reviewer's "about 1" for
a = mu = 30 was wrong: the true value is 0.5 + 1/(60 sqrt(2 pi)) = 0.5066, now pinned); scorecard shows the
base-rate Brier as its reference instead of "0.25 = coin flip"; copy: "morning map (first map after the
open)", 5-minute closes plotted and read at the bar's end, model close ranges in text on every screen,
tag stack clamped, readout clears on touch end, role="group"; tests assert their branches run.
Re-review (same reviewer): first-round MUST-FIX 1-2 verified; reviewer agreed hitProbability(30,30,1,1) = 0.5066.
New MUST-FIX fixed: the weekday-only "weekend gap" rule would FAIL CI on market holidays and evenings before
them (one-day chain window empty). server/exchangeCalendar.ts noExpiryInOneDayWindow(ms) now decides (tested
on Friday/weekend, the evening before Thanksgiving, after the half-day close, Christmas); CI computes it once
(NO_EXPIRY_EXPECTED) and both the /api/odte/map smoke and the Wiener rendered check use it. SHOULD-FIX taken:
next-session map unavailable unless the chain's expiry is the next trading day; scoring start is a tested
pure helper (wienerScoringStartMs); the vacuous rails test replaced by one that shows the displacement;
logNormCdf seam reduced (-15/x^6 term); the forming 5-minute bar is left out of today's path.
Third review (same reviewer): no MUST-FIX; the calendar rule agreed with the forward's 503 no_expiries in all
360 probe cases (24 dates x 15 times incl. holidays, half days, MLK, Good Friday). SHOULD-FIX taken: the
Wiener CI check re-reads the calendar at check time (a run crossing a close) and requires the forward's own
503 no_expiries answer (a server error on a no-expiry day still fails); the displacement test is named for
what it proves (mechanism + no rail in the list), not for the forward's ordering.
2026-11-06: macro event calendar (feat/vol-calendar-2027). The FOMC list ended 2026-12-09 and the CPI list had the wrong late-2026 dates (11-12 and 12-09; BLS moved them to 11-10 and 12-10 after the 2025 lapse). Added the Fed's 2027 FOMC decision days (press release 2025-09-05) and the BLS 2027 CPI dates (bls.gov schedule, read 2026-11-06); the calendar now warns when its 90-day window runs past the end of a list instead of showing an empty stretch. Tests: tests/quant/vol-calendar-dates.test.ts.
2026-11-06: headlines read, never build (feat/headline-read-only). Evidence: live /api/schwab/diag (2026-11-05
~01:00 ET) attributed SPY chains x6 and $SPX chains x3 per minute to "api /headline", $SPX x3 to
"/regime/headline". Cause in code: every tab headline (20 s cache per tab) called /api/regime/predict, which
calls /api/models; an empty models build (Schwab refused the chain, e.g. the self-throttle) was held only 20 s,
so headline polling rebuilt the models (chain reads) about every 20 s while the budget stayed exhausted. Now
the headline calls /api/regime/predict?peek=1 -> /api/models?peek=1, which answers the current build or 503
not_built and never starts a build (headline says why the regime is unavailable); an empty build backs off
20 s, 40 s, 80 s ... capped at 5 min (server/modelsBackoff.ts), reset by a good build. Builds still come from
the Trade Desk predictor panel and the 9:00-16:00 regime ticker (60 s, now bounded by the backoff). Not
verified live: the request count after deploy.
Review of feat/headline-read-only: 2 MUST-FIX taken. (1) Outside the session the chain quote time stops at
the last print, so every build failed the 30-min closed chain-age limit at birth: peek could never serve
from the evening to the pre-market or all weekend, and every non-peek reader rebuilt on each poll (the
01:00 ET diag's one-rebuild-a-minute). One pure gate now serves both reads (server/modelsBackoff.ts
modelsCacheGate): with the market closed, a build made after the last settled close is current within its
30-min cadence, the rule staleServeDecision already applies to cached chains. (2) The not_built reason said
"pending, or backing off" for every miss; the peek now names its state (build running, none since start,
past cadence, chain too old, empty build due a rebuild). SHOULD-FIX taken: a predictor peek reads the raw
cached build (no /api/models post-processing, so no Schwab read); Signals and Heatseeker name the real
cause; a timeout reads "did not answer within 2.5 s"; the empty-build backoff caps at 2 min in the session;
regimeHistoryTicker's "no new Schwab calls" comment corrected. Behavioural tests on the gate (session,
closed at 17:00 / 01:00 / Saturday, pre-settle build) and on each reason. Left: /api/models error
fallback looks up the non-experimental disk key (separate PR).
2026-11-06: deploy identity and request breakdown (feat/health-commit-diag). /api/health now carries `commit`,
`commitSource`, `branch` from the host's build variables (server/deployInfo.ts: RAILWAY_GIT_COMMIT_SHA first;
null when the host did not say, never guessed), so "is commit X deployed" can be proven per domain. Settings
(Schwab panel) shows the running commit and a "Requests by feature" list built from /api/schwab/diag
requestsByCaller (shared/requestBreakdown.ts): admitted attempts in the last minute grouped by route and
priority, with kinds and symbols; stack-frame callers shown as "background task" (no file paths); requests
refused or served from an older copy in the last 5 minutes listed from diag.degraded. Replaces the browser
console steps. Not verified live.
Review of feat/health-commit-diag: 1 MUST-FIX taken. The breakdown header summed the reported rows, but the
server reports only the busiest 60 caller rows, so the header could read lower than the budget line above
it (a partial read shown as a total). It now reads requestsLastMinute and states "N not itemised" and
unreadable rows. SHOULD-FIX taken: more-than-12 features say how many are not shown; the degraded line
says "since degradation began (resets after 5 quiet minutes)" and "not served fresh" (403/429/5xx were
fetched and failed); the build line shows reading / did not answer apart from "not reported"; a symbol
ending a 24-character list is marked partial.
2026-11-06: chain-audit DEX extremes (fix/dex-extrema). Recording frame 43 showed "Max positive DEX 2,000 $0" and "Max negative DEX 2,000 $0": computeDEX picked the first strike when every strike netted to zero (0 > -Infinity). A strike is now reported only when its net DEX is actually positive (negative); otherwise null, which the panel already hides. Tests: tests/quant/dex-extrema.test.ts.
2026-11-06: crypto sizing basis and no default cost (feat/crypto-cost-unknown). Live self-test 2026-11-05 failed "position sizing" and "round-trip cost" on 1 row. Cause: the GeckoTerminal scanner refreshes a candidate's liquidityUsd (cryptoEngine.ts ~469) without re-sizing, so the card's size/cost and its liquidity came from two reads. The risk block now records sizedOnLiquidityUsd and the verifier checks against it. A cost that cannot be computed is null, not the old 15% default (risk.estSlippagePct number|null; not displayed in the client today). Not changed: the scanner overwriting DexScreener liquidity with GeckoTerminal reserve (named, separate item).
Review of feat/crypto-cost-unknown: 1 MUST-FIX taken. Checking size and cost against the recorded basis
alone made the check a formula self-test, and the card could still show liq $25k beside a size computed
on $40k. The arithmetic check stays on the basis; a new crypto.sizing.basis check reports cards whose
served liquidity moved more than 1% from it as "stale" (never pass), and the card says "size and round
trip from the earlier read at $X liquidity". CRYPTO_DESK.md section 6 updated. Not done: re-scoring on the
GeckoTerminal refresh (the next momentum tick re-sizes within about 4 min).
2026-11-06: chart null guards (feat/chart-null-guards). /api/gamma-levels per-ticker branch sent asOf as an ISO string while the SPY branch sent epoch seconds; GammaContextBanner multiplied by 1000 -> "updated Invalid Date" on ticker charts. Server now sends seconds on both branches; the banner reads seconds, ms or ISO (shared/asOfTime.ts) and hides an unreadable stamp. A missing call or put wall (null) crashed LightweightCandlestick (.toFixed on null) and drew NaN lines in CandlestickChart; both now skip the missing wall. Tests: tests/quant/chart-null-guards.test.ts.
Review of feat/chart-null-guards: the CI type gate failure (banner walls typed non-null) fixed in cae94a6.
MUST-FIX taken: the per-ticker /api/gamma-levels branch sent the response time as asOf, and the banner
newly showed it as "updated HH:MM:SS" while the positioning snapshot is cached up to 5 min (a made-up
fresh time). The snapshot now carries the chain's own data time (chainAsOfMs: Schwab's underlying quote
time, else receive time) and the route sends that, or null so the banner shows no time; the banner says
"chain as of".
2026-11-06: Heatseeker scenario semantics (feat/scenario-semantics). Recording frame 37: "base" path above "bull" (base = dominant magnet 8,021 > bull target 7,782), "BASE region 8,005-8,037" printed as a +-0.2% band around the target while its probability was the middle region centred on spot, and "touch 100%" from min(1, 2 x close-beyond) with close-beyond 56%. Fix (semantics, no clamping): scenarioOddsFromCdf flags baseOutsideRange; the models paths carry the real region bounds (bull above upper, middle lower-upper, bear below lower); a base path outside the range is named MAGNET (a reference with no probability of its own) and the card says MIDDLE region; touch odds are stated only when close-beyond < 50% (the reflection rule's condition), never capped. Tests: tests/quant/scenario-semantics.test.ts.
Review of feat/scenario-semantics: the touch-odds condition was necessary, not sufficient. "Close-beyond
under 1/2" still let the 2x reflection rule state 80-92% touch odds on a drifted distribution where the
true odds are 58-63%. Touch odds are now stated only when the implied distribution is centred on spot
(spot between its 40% and 60% quantile, TOUCH_CENTRE_TOLERANCE 0.1), otherwise "touch not stated:" with the
reason (spot's quantile, or median past the target). Also: the MAGNET legend no longer carries a
percentage; "centred on spot" says the bull/bear midpoint when spot is outside the range. Left (named):
MAGNET naming in heuristic mode, the leftover target bands in the scenario legend, and the recording's 56%
close-beyond for a +1.2% target suggests a spot/distribution timing mismatch, to check on a live payload.
2026-11-06: News AI brief (feat/news-brief-render). The card rendered the model's raw JSON (brief = rawText) and the prompt asked for bull/base/bear probabilities, a confidence score, R:R and trade structures. Now the prompt asks for a descriptive brief (summary, drivers, tape check, positioning, levels from the inputs, what would change the read, counterpoints, data gaps) with explicit rules against probabilities, confidence, targets and trades; the server keeps only those fields (shared/alphaBrief.ts sanitizeBrief) and returns rendered markdown as `brief` (deterministic brief when no model answered); the email composer renders the same sections. Not changed (named): the deterministic Edge Lab baseline verdict/confidence/path odds still shown in the email header.
Review of feat/news-brief-render: 2 MUST-FIX taken. (1) The provider was chosen on "JSON parsed", so a
parseable answer with no descriptive fields showed the rules-engine text under an AI badge ("+ web search",
"engine: claude"), and a usable Sonar/GPT answer was skipped: the first provider whose answer sanitizes to a
usable brief now wins, else mode "deterministic", provider "none". (2) The email fell back to the Edge Lab
baseline verdict and confidence without the baseline tag ("Alpha Brief: LEAN BULL · 58%" under
"engine: claude"), or printed PENDING: a descriptive brief's subject is "descriptive read", the baseline
appears only under its own heading as a heuristic score, and with neither there is no verdict line.
SHOULD-FIX taken: the deterministic brief fed to the model has its TRADE IMPLICATIONS section removed;
numeric levels are kept; the footer says the model was asked not to give probabilities, targets or trade
ideas (nothing enforces it in text). Left: the deterministic brief's own trade wording (alphaEngine.ts),
its own copy PR.
2026-11-06: Crypto target label (feat/crypto-target-label). The record line and How-to said "hit the
5-minute target" and the outcome chip showed raw `HIT_5M`; the grade means the sampled peak reached the
$5M market-cap target (CRYPTO_RULES.universe.targetMcapUsd), not a time. Copy now reads "reached the $5M
market-cap target", the chip "HIT $5M CAP", and the How-to reads the horizon, target and sample gate from
the rule book instead of carrying its own numbers. Display only; no rule or grade changed.
Crypto review of feat/crypto-target-label: no MUST-FIX. SHOULD-FIX taken: How-to said "graded within 72 hours"
(DOUBLED / DEAD / NO_DATA are decided at 72 h, only HIT and RUGGED close early) and omitted no data and the
20% no-data condition: now stated. The stats row and the first-ENTER line still said "hit 5M" next to "5m"
volume labels: built from the rule book. The chip is "$5M CAP" (7 characters, was 6) instead of 11, so the
non-wrapping signal row does not widen at 402 px. Test: tests/quant/crypto-target-label.test.ts.

2026-11-06: Models fallback key (feat/models-fallback-key). When a live /api/models build failed, the fallback
parsed `experimental` with a non-experimental default while the live path (and every disk write) defaults to
experimental, so requests without the parameter (Models panel, Discord, edge briefing) looked up a key that
is never written and the saved-session copy was never served. Both now parse the flag the same way. Found
by the headline-read-only review. Test: tests/quant/models-fallback-key.test.ts.

2026-11-06: Missing day change is not +0.00% (feat/missing-not-zero). The Trade Desk chart header and the
Models intraday tape coerced a missing changePct/change to 0 and printed "+0.00%" / "+0.00 (+0.00%)" in
green, a flat day that was never observed. Both now show a dash or "change unavailable" in neutral tone.
Checked and left (display already guarded; `?? 0` only picks a tone after a null check): ChartPanel OHLC,
Mag7Panel, LiveQuoteStrip. Next in this lane: regimePredictor reads a missing DFI as 0 (classifies a regime
from no data), its own PR.

2026-11-06: Crypto stale ENTER held (feat/crypto-stale-enter, rule book 2026.11.06-1). A candidate kept its
last verdict until the 48 h eviction even when DexScreener stopped returning its pair, so the feed could
serve an ENTER computed on hours-old data. The served feed now holds an ENTER whose pair data is older than
`freshness.enterMaxAgeMinutes` (10 min, about 2.5 missed refresh cycles) at WATCH with verdict code
`stale_data` and the age in its reasons. After review the scorer applies the same gate (see below), so this
is no longer read-time only. New version pinned; reason in docs/CRYPTO_DESK.md section 3.
Crypto review of feat/crypto-stale-enter: 4 MUST-FIX taken. (1) crypto-verdict test pinned 13 codes; now 14
with stale_data. (2) The security and social ticks re-score without a pair refresh and call persistSignal,
so an ENTER on stale data could still be RECORDED (signals, first-ENTER counts, expectancy, exit-plan book):
the scorer now applies the freshness gate before desk risk. (3) The autopsy's "tracked" line read the raw
verdict ("currently ENTER" for a coin served as WATCH): it reads the served verdict. (4) The AI prompt said
"Data as of <now>" and cut reasons at 4, dropping the hold: it now dates the pair read with its age and
flags data over the limit; hold reasons are prepended. SHOULD-FIX taken: refresh rotation orders on the
last attempt (dead pairs no longer starve live ones: the review's simulation held 43% of healthy reads with
80 dead pairs); stale before risk with both reasons first; one-decimal age so 10.0+ never reads as the
limit; live verify fails an ENTER with pair data over the limit or no read time (CRYPTO_DESK.md section 6);
pure servedVerdict with behaviour tests. Not done: evicting pairs after N missed answers.
Second crypto review of #60 (fcc2849): no MUST-FIX, MERGE-READY. SHOULD-FIX taken: a DexScreener chunk is
stamped only after its call returns (with 15% chunk failure the up-front stamp held 1.81% of live reads
and let ages reach 33 min); ages print rounded up to one decimal in the reason, the verifier and the AI
prompt (10.3 min no longer reads "10 min"); the live verifier judges freshness at the feed's own asOf
(the served-verdict instant); security and social re-scores on stale pair data record no row (a row would
carry the old read's entry cap under a new detected_at); the pin comment, this log and CRYPTO_DESK.md gate
order now say the gate sits in the scorer between top-10 and desk risk. Left, named: the replay does not
re-check freshness (rows store no pair age); the 60 s autopsy cache can show a "tracked" line up to 60 s old;
pre-existing: new pools are evicted at the 220 cap in the tick they arrive (unscored ranks -1), separate PR.

2026-11-06: After-hours states (feat/after-hours-states, step 6a). The policy served a settled last-session
chain or daily-bar copy with stale: true, and the chips also judged age against the 30-min closed cap, so
from the close until the next open every chain-backed panel read "stale 5h" in warning colour and the
liveness badge pulsed "live" on a chain that could not move. New shared state `last_session` (neutral,
"last session", readable, no max-age in the tooltip): the policy marks the settled copy lastSession: true
and stale: false; chain and price-history payloads carry it; routes/models/exposures forward
chainLastSession beside chainStale; DataStateChip / DataAgeChip take lastSession and never downgrade it by
age; LivenessBadge shows "closed" (steady, not pulsing) instead of "live"; the 0DTE map's stale_session
maps to the same label. A real failed refresh after hours still reads stale (the stale flag wins). Tests:
tests/quant/last-session-state.test.ts; schwab-budget updated. Next in step 6: skeleton timeouts and the
spacing items from the recording.
2026-11-06: Skeleton slow note (feat/skeleton-timeouts, step 6b). Every query already has a 25 s deadline
(no skeleton is endless), but 25 s of grey bars said nothing. PanelSkeleton and the Trade Desk, Heatseeker
and Chain Audit skeletons now say after 6 s what they are waiting on ("waiting on the Schwab option chain
... a cold read can take up to 25 s; after that the panel says what failed"). Display only. Test:
tests/quant/skeleton-slow-note.test.ts. Step 6 remaining: the spacing items from the recording (the list
was lost with the transcript; needs the owner's frames to redo).

2026-11-07: Calendar copy (feat/calendar-copy), from the owner's Saturday recording. Three card defects:
Nasdaq fills an empty forecast/actual cell with "&nbsp;", which the card printed verbatim ("Act: &nbsp;");
cells are now decoded and an empty or dash-only cell is no value. A Nasdaq row with no country was let
through as US (Australian "Building Approvals" shown on the US Monday); rows without an explicit US
country are dropped (Nasdaq's calendar is global). Every earnings card and every unrecognised event
carried the same generic "Market impact" paragraph; the note now appears only for specific releases (CPI,
PPI, FOMC, auctions ...). Tests: tests/quant/calendar-copy.test.ts, sources-r2 updated.
2026-11-07: 0DTE map on a closed day (feat/today-levels-closed), from the Saturday recording. "Today · SPX:
today's levels UNAVAILABLE, the Schwab chain returned no expiries": the map asked Schwab for a 0-1 DTE chain,
which on a Saturday (Monday's expiry is 2 days out) is empty, so the map was unavailable all weekend
although the code already projects the next session when closed. The window now reaches the next trading
day's expiry (chainDteWindow: 1 on a trading day, 2 Sat, 3 Fri, holidays by the exchange calendar). Test:
tests/quant/odte-chain-window.test.ts.
2026-11-07: Flow tab closed-market labels (feat/flow-closed-labels), from the Saturday recording. Three
false states on a closed market: the Put/Call panel's badge pulsed "live" and the alerts header said
"SCHWAB LIVE" while 16 "unusual volume" alerts were dated 12:14 ET Saturday (Friday's volume, stamped with
the poll time); the signed-tick histogram read "STALE · Schwab 20h" against a 5-min cap that only applies in
the session. Now: the flow snapshot carries chainLastSession and the badge reads "closed"; alerts are dated
by the chain's own asOfMs and the header reads "CLOSED · LAST SESSION" (or "CHAIN STALE" when the chain
really is), and the panel polls a settled chain every 10 min instead of every 30 s (120 identical
requests an hour); the OFI payload carries sessionOpen/lastSession, the histogram shows "last session" and
"last session's tape: closed bullish (15m ...)" instead of a stale warning and a withheld trend. Test:
tests/quant/flow-closed-labels.test.ts.

2026-11-07: Time-of-day variance for the 0DTE Wiener map (feat/odte-tod-variance, step 7a). The map
spread the day's variance evenly over the remaining minutes. It now runs on a time change u(t) from the
desk's own stored $SPX 1-minute bars (shared/intradayVariance.ts): mean squared 1-min log return per 5-min
slot over the last 20 complete full sessions, normalised, floored, half days excluded; below 10 sessions
the profile is flat and the card says so ("Clock: flat" / "own profile · 20d, busiest 5 min 2.6x flat").
Sigma is still the chain's implied move to the close. Only the band shape and the clock at which a width
is reached change: touch odds, the close distribution and the expected range depend on the total variance
alone and are proven identical under any profile (test). Bands are clamped non-decreasing, so a bad
profile can never draw a band that narrows. Storage is read lazily and cached 30 min; tests and the demo
harness inject deps and open no database. Tests: tests/quant/intraday-variance.test.ts (synthetic U-shaped
sessions), odte suite 55/55.
Review of feat/odte-tod-variance: no MUST-FIX, MERGE-READY. SHOULD-FIX taken: the opening bar's own
open-to-close move now counts in slot 0 (it was dropped, understating the opening slot by about 20%); the
flat profile's payload carries the stored-session count; the chip's flat sub-text is short ("flat: 3 of 10
sessions stored" / "flat: stored bars unreadable") and the chip row is 3 columns at sm, 6 at lg so
"Pin · walls · flip" no longer wraps to three lines; test dates zero-padded so "most recent 20" is really
exercised. Verified by the reviewer: invariance of touch / close / expected range under any deterministic
time change, adversarial profiles (all variance in one slot, zero windows) draw sane bands, no new DB open
in the request path, demo edition reads flat cleanly.
2026-11-07: Crypto liquidity history and exit stress (feat/crypto-history-cards, step 7c part 1). Each
DexScreener refresh appends an observation (liquidity, cap, top-10) to a per-candidate ring of 60 kept on
the server (not served raw; the feed carries observationCount). Two card readouts from it
(shared/cryptoHistory.ts): liquidity velocity, the measured change over the readings in the last hour with
its span and worst single step, "insufficient" under 3 readings (never a number from too few), and the
exit-cost stress, the sized round trip at 25/50/75/100% liquidity pulls by the same constant-product
arithmetic as the card's cost, "no exit" at 100%, labelled "arithmetic at each depth, not a forecast".
Rule book unchanged (no new numeric leaf; the module prices through tradeCost). Not done from the 7c list:
post-mortem cards (need the per-ENTER path persisted first) and holder history beyond the top-10 share.
Tests: tests/quant/crypto-history.test.ts; crypto suite 93/93.
Crypto review of feat/crypto-history-cards: no MUST-FIX, MERGE-READY after two SHOULD-FIX, all five taken:
a round trip already over 50% of size with no pull now reads "already ... with no pull" (0), not "from a
25% pull"; the amber colour on the velocity line follows the book's own liquidity stop
(sizing.liquidityExitStopPct, -30) instead of a fresh -10; "worst step" is documented as between successive
readable readings; one rounding (tradeCost's two decimals) on the card's cost and the stress rows; a
history starting at $0 says "from $0 (percent undefined)" rather than "unreadable". Verified by the
reviewer: no verdict, gate, score or threshold touched; the GeckoTerminal overwrite appends no observation;
the ring survives every serialiser and is not served raw.
2026-11-07: Chain's own settle distribution beside the Wiener map (feat/odte-implied-close, step 7b).
shared/impliedClose.ts reads the 0DTE chain's risk-neutral settle distribution by Breeden-Litzenberger
butterflies on two-sided mids (calls above spot, puts below via parity, zero rate, no smoothing), in the
same strike buckets as the random walk's close distribution. Fail-closed: fewer than 7 consecutive quoted
strikes, a grid gap (only the longest contiguous run is read), or more than a third of butterflies negative
is "not readable" with the reason, and nothing is drawn in its place; clipped butterflies and the
renormalised residual are reported. Recovers a Black-Scholes density from its own mids to within 0.05 pts
on the mean and 1.5 pts on sigma (test); a rounding bias found on the way (per-bucket rounding before the
moments shifted the mean 1.7 pts) is fixed. The card draws the implied histogram as an amber outline over
the cyan random-walk one on one scale, and states the comparison in words: width, mean shift, share above
spot, total-variation distance, "a description of two models, not a signal". Contracts priced at last (no
two-sided quote) are excluded from the density. Tests: tests/quant/implied-close.test.ts; odte-map-review
gains an end-to-end check on the demo chain.
Review of feat/odte-implied-close: HOLD, 2 MUST-FIX, both taken. (1) Converting puts with the spot pinned
the mean to the spot by construction and put a kink at the spot whenever the underlying print differed
from the chain's forward (always after the close: a weekend of carry read as a 37% / 63% tilt). The forward
is now solved from parity at the two-sided strike nearest the spot (F = K + C - P) and puts convert with F;
a forward more than 5% from the print is unavailable with the reason; the forward-minus-print gap is stated
in the sentence. (2) Mid-tick quantisation dominated the comparison: nickel-quantised Black-Scholes mids
read as "differ by 20%" against their own normal (the demo's 20% was exactly this). The distance is now on
bins one random-walk sigma wide (nickel noise reads 1%), the published sigma is from the interquartile
range (robust to one-sided clipping noise in the wings; the variance sigma is in diagnostics), masses that
need more than 5% renormalising are unavailable ("not one consistent distribution": one-tick jitter on 30%
of quotes is refused instead of inflating sigma 24%), and the sentence states the resolution floor
(tick / bucket of mass per strike bucket). SHOULD-FIX taken: AM and PM contracts on a monthly Friday are
never paired (two-sided mids grouped by settlement style, the larger group read); the sentence gives the
median versus the forward with the tail it implies ("median +1.5 pts above its forward (longer lower
tail)") instead of a mean/share pair that read as a contradiction; a readable run whose tails hold more
than 10% of the mass says so on the card; "beside the plot on wide screens". Tests: forward gap (2 and 5
pts: no kink, gap stated), nickel quantisation, jitter refused, skewed smile recovered with the right sign.
Second review of feat/odte-implied-close: HOLD on one MUST-FIX, taken. The single-strike parity forward
absorbed a stale at-the-money leg as a constant offset on every converted put, moving the median about 17x
the error (0.1 pt stale read as "+1.75 pts, longer lower tail"). The forward is now the median of parity
over the two-sided strikes within about one sigma of the spot (one bad leg cannot move it; it shows as a
clipped kink and, past 0.4 pt, a refused chain), and no skew is claimed within half a strike of the forward
(a 5-pt grid cannot place the median better). SHOULD-FIX taken: when the implied's tails carry more than
its body the sentence gives both sigmas ("body ±39.7, tails push the variance sigma to ±49.3"); the sentence
says 1σ bins do not show a two-humped shape (the histogram does); the client type matches the payload.
Reviewer's realism check: on quantised SPX mids with a one-tick bounce on up to 30% of quotes the panel
reads on 99-100% of chains at normal vol; with a full two-tick bounce on a wide-vol day it says "not
readable" often, which is the honest state. Demo sentence now reads 6% distance (was 20%).
Third check of feat/odte-implied-close: one localised MUST-FIX, taken. A stale at-the-money leg of 5-8
mid-ticks (not enough to trip the 5% renormalisation gate) clipped the at-the-money butterfly to zero, and
the median interpolation jumped a whole bucket past the skew floor ("-2.6 pts, longer upper tail"). The
diagnostics now count clipped strikes inside the interquartile body; with any such hole the sentence
reads "median not read: 1 strike inside its body priced out of line (clipped to zero)" and claims no
skew. The renormalised share is stated whenever it is 0.5% or more. Reviewer verified: the
median-of-parity forward is exact under every stale-leg case; a book with all puts 0.3 rich reads as a
-0.3 forward gap with the density intact; the skewed smile's +1.5 pt median was mostly a 5-pt-grid artefact
(+0.4 on a 1-pt grid), so "no skew readable" is the honest wording while the share-above and the two
sigmas carry the real feature.
Fourth check of feat/odte-implied-close: no MUST-FIX; one residual of the same class taken (a hole on a
shoulder, outside the body, still removed 4.5% of mass from one side and read as skew). Rule now: a chain
with any clipped strike makes no skew claim ("median not read: N strikes priced out of line (clipped to
zero[, inside its body])"); width, share above spot, forward gap and distance are still stated.

2026-11-08: Full review (four independent reviewers: market data layer, quant models, crypto desk,
client) at main 7525dbf. Formulas verified correct throughout (Wiener first passage and bands, variance
time change, Breeden-Litzenberger, straddle inversion, GEX/DEX units, calendar); 141 model tests and
93 crypto tests pass; the Schwab self-throttle cannot be exceeded by construction. Findings, ranked:
1. Regime predictor graded on the wrong event: a 20-min regime call is scored on the SPY close-to-close
   move 26 h later (outcomeLogger.ts:235-283, edgeStats.ts:248-330), and the calibration plot treats a
   heuristic softmax weight as a probability. A missing DFI becomes 0 and classifies NEUTRAL with status
   "ready" (regimePredictor.ts:250, models.ts:978); a missing pivot or EM makes "pin pressure" / "room to
   trend" lines from nothing (:291-292).
2. Crypto discovery frozen at the 220 cap: scored names (even PASS at 0) outrank unscored arrivals, which
   are evicted the tick they arrive (cryptoEngine.ts:514-519); the universe fixes ~15 min after a restart.
   Cap basis mixed: GeckoTerminal FDV written into marketCap (:441-443, 483) and read as cap by the grader
   (false RUGGED; NO_DATA while priced). exitPlanBook keeps the current rulesVersion only, so the plan
   record resets on every bump (exitPlanBook.ts:67). cryptoStats.ts:391 hard-codes 2x. Jupiter keyless
   endpoint (api.jup.ag/price/v3) may have moved to lite-api: verify live.
3. After hours: freshFreshness never sets lastSession, so a chain fetched successfully on a Saturday reads
   "live" (badge) or "stale" (age chips); only the failed-refresh path labels last session
   (schwabDataPolicy.ts:194 vs :165). A Schwab 401 never forces a token refresh and the chip stays green
   (schwab.ts:563-566, :259-264).
4. Scenario odds on weekly/monthly/quarterly horizons grade daily-EM targets under the horizon's CDF
   (models.ts:1047-1103): 45/10/45 beside path odds with the same names.
5. Calibration card: no sample gate (grades from n=1), absolute Brier (a "B" can be worse than the base
   rate shown beside it), risk-neutral and heuristic days pooled (calibration.ts, calibrationCard.ts).
6. Load/robustness: chain _cache never evicts (~1 GB/week); killboxAutoSeed pulls a 0-60 DTE $SPX chain
   every 5 min on its own key; weekday evenings keep session TTLs; odteTracker polls a settled chain all
   night; six client panels poll at 3-5 s all weekend (Heatseeker, LiveOdteTracker, DepthSkewFlow,
   OdteContractChart, LiveQuoteStrip, MacroCarousel).
7. Copy/display: instruction-style phrases (EdgeInfo.tsx:51, NewsPanel.tsx:295-351,
   DailyPlaybookChart.tsx:365-366, MLProjectionPanel.tsx:892/910, TradeDesk.tsx:1555/2053,
   CanaryStrip.tsx:36, TickerOutlookCard.tsx:266); `?? 0` reaching the screen (CryptoPanel.tsx:486
   feed asOf shown as now, ThermalHeatmap.tsx:499, MLAccuracyCard.tsx:457-460, SchwabSettings.tsx:610,
   ChainAudit.tsx:415, and eight more); eleven panels with an asOf never shown; 12 px text floor only
   above 1024 px (index.css:770); DEX flip fallback to peak |DEX| unmarked (chainAudit.ts:437);
   "MOPEX max pain" is over all expiries in the window; vomma "normal" on missing VIX (models.ts:1437).
Order of work: 1, 2, 3 as bounded PRs with tests; then 4 and 5; then the 6 and 7 sweeps.
2026-11-08: Regime call graded on its own horizon (feat/regime-grading-horizon, review item 1). A 5-120
minute regime call was graded on the SPY close-to-close move about 26 h later, an event it never forecast,
and the calibration plot's x-axis treated the heuristic softmax weight as a probability. The grader
(shared/regimeGrade.ts, pure) now reads the realised $SPX path over the called horizon from the stored
1-minute bars: |net move| against 0.5% x sqrt(H/390) (the daily proxy scaled by the square-root rule);
TREND hits at or above, CHOP and neutral below; a horizon past the close is graded to the last bar and
marked truncated; missing bars wait a day then close as insufficient_history, never a 0% move. Rows graded
under the earlier proxy are excluded from every figure and counted apart ("N graded under the earlier
close-to-close proxy, excluded"); the plot axis reads "heuristic score (not a probability)". Also: a
missing DFI (DEX curve under 3 points) was 0 and classified NEUTRAL with status "ready"; a missing pivot or
1-day EM produced "pin pressure" / "room to trend" from nothing. models.ts now emits dfiState; the
predictor returns INPUTS_UNAVAILABLE (own state, like GAMMA_UNKNOWN) with no candidates, zero confidence
(so nothing is logged) and no proximity driver; the history records no sample from it. Tests:
tests/quant/regime-grading-horizon.test.ts; regime, edge, headline, models suites pass; r3-4 fixture
completed. Still to measure: the new grades start from zero (the old ones are not comparable).
Review of feat/regime-grading-horizon: MERGE-READY, no MUST-FIX; three SHOULD-FIX taken: the second
history feeder (/api/realtime-targets) still pushed a dfi=0 sample when dfiState was unavailable, and
realtimeTargets' own detectRegime read it as a regime (both now INPUTS_UNAVAILABLE / NaN, dropped); the
tab headline for INPUTS_UNAVAILABLE named the wrong cause (gamma / VIX) and now carries the predictor's
own sentence; the grader used the bar containing the call (a 60 s look-ahead) and now uses the last
COMPLETED bar at both ends, stated in the method. Reviewer verified: half days, DST, gaps, the 30-min
grader cadence against the 2-min bar poller, old 26 h rows graded by the new method when bars exist.
2026-11-08: Crypto discovery unfrozen and one cap basis (feat/crypto-cap-eviction, review item 2). Over
the 220 cap, any scored name (a PASS at 0 included) outranked every unscored arrival, so new pools were
evicted in the tick they arrived and the universe froze about 15 min after a restart: the first-ENTER
sample could not grow. shared/cryptoCap.ts evictOverCap keeps an unscored arrival for one momentum cycle,
evicts never-answered names first, then PASS before WATCH before ENTER by score (220 scored + 20 arrivals:
all 20 arrivals survive, 20 lowest PASS leave; test). Cap basis: GeckoTerminal FDV landed in marketCap
every 60 s and was recorded and graded as a market cap (false RUGGED when DexScreener later reported a
real marketCap; NO_DATA while priced when marketCap was null and only FDV existed). capOf (marketCap else
FDV, basis named) is now read by the scorer, persistSignal, the peak and plan samplers and the grader's
live path; GeckoTerminal does not overwrite a DexScreener read younger than one cycle. No rule-book value
changed. Tests: tests/quant/crypto-cap.test.ts; crypto suite 96/96. Needs the standing crypto review.
Review of feat/crypto-cap-eviction (HOLD, two MUST-FIX, both taken). (1) The horizon pass's live path
still read live.marketCap; it and the 10-min grader now read capOnBasis(live, basis) where basis is the
row's own features_json.mcapBasis (SELECTs carry mcap_basis). (2) A basis switch mid-life (entry on FDV
500k, DexScreener later reports marketCap 40k and FDV 500k) was graded 40k against 500k and called
RUGGED; every row is now sampled and graded on the basis it was recorded on (shared/cryptoCap.ts
capOnBasis; CRYPTO_PEAK_SAMPLE_SQL runs once per basis in PEAK_SAMPLE_BASES with a null sample touching
nothing). Test runs gradeSignal itself: on-basis OPEN, off-basis RUGGED. Should-fixes taken: the protected
arrival set is bounded (an unscored arrival inside its first cycle ranks 500: above every PASS, below
every WATCH and ENTER; 300 arrivals against 200 WATCH/ENTER + 20 PASS evict only the 20 PASS and 280
arrivals; test); the Crypto tab shows the cap the desk scored on with an FDV tag when that is the basis
(card total, card line, desk fact "cap (FDV)", plan levels and liq/cap on the same number); the
MOMENTUM_CYCLE_MS comment states the arithmetic (220 / 90 per 75 s tick = 2.4 ticks, 3 ticks + margin =
300 s); the stray capOf JSDoc in cryptoEngine.ts removed; docs/CRYPTO_DESK.md states the DexScreener
outage behaviour (GeckoTerminal fills in after one silent cycle and the basis it carried is recorded).
Tests: crypto suite + exit-plan + r4 + regime-crypto-r2 149/149. Re-review requested before merge.
Re-review of feat/crypto-cap-eviction: MERGE-READY, both must-fixes and all should-fixes confirmed fixed;
three new should-fixes taken: CRYPTO_DESK.md now says GeckoTerminal leaves only the market cap and FDV of
a fresh DexScreener read alone (price and liquidity still refresh); a row recorded with basis "none"
(unreachable today) folds into the null-basis statement so no row can go unsampled (r4 test: five rows,
one statement each, FDV row untouched when FDV is not reported); the observation ring and hist record
capOf(c).cap so liquidityVelocity/exitStress see the FDV-only cap. 127/127.
2026-11-08: After-hours successful fetch and 401 (feat/after-hours-fetch-401, review item 3). #63 labelled
the settled copy only on the failed-refresh path; a chain or daily-bar payload fetched successfully on a
Saturday read "live" (badge) or "stale 16h" (age chips). freshFreshness now applies the same rule as
staleServeDecision (market closed and fetched after the last settled close = last session), and the
weekend minute-bar fallback carries lastSession too. A Schwab 401 never forced a token refresh and the
connection chip stayed green over "unauthorized" on every tab: a 401 now forces one coalesced refresh and
retries once; a second 401 is recorded, needsReauth is set for 10 min (Settings says Schwab refused the
token after a refresh), and the request reads "401 unauthorized (token refresh did not clear it)".
Tests: tests/quant/after-hours-fetch.test.ts.
Review of feat/after-hours-fetch-401 (HOLD, three MUST-FIX, all taken). (1) tsc: getSchwabStatus's declared
return type lacked unauthorizedAt (CI type gate red); added. (2) New mislabel: between a session's close
and its settle (16:00-16:15 ET, 13:00-13:15 on a half day) lastSettledCloseMs returns the PREVIOUS settle,
so a chain fetched at 16:05 read "last-session copy" while index options still traded; isLastSessionCopy
(shared by freshFreshness and staleServeDecision) now also requires not inSettlingWindow (tests: Thu 16:05
not, 16:16 yes, Black Friday 13:05 not; pre-market stays last_session as an accepted approximation, stated).
(3) Refresh storm: with the refresh endpoint working and market data answering 401 to everything, every
distinct request forced a refresh, retried, 401'd, and the next poll repeated it up to the request cap;
a forced refresh now happens at most once a minute across all callers (_forced401RefreshAt), later 401s are
recorded without one. Should-fixes taken: a request Schwab accepts clears the unauthorized mark (no 10-min
"re-auth required" over flowing data); with the refresh token known dead the mark holds until re-auth
replaces the row; the Settings copy no longer promises that re-authorising clears an entitlement refusal.
Tests 25/25 (schwab-readiness/semantics skip locally). Re-review before merge.

2026-11-08: Scenario odds and targets on the horizon's own expected move (feat/scenario-odds-horizon,
review item 4). buildAudit built the bull/bear targets from the 1-DAY expected move for every horizon and
read the risk-neutral odds there; a route post-processor (applyTermStructureRescale) then replaced the
weekly/monthly/quarterly targets with a VIX cone AFTER the odds were read, so a weekly card showed odds of
the WEEK closing beyond a ONE-DAY band beside targets a week wide (lognormal check: ~45/10/45 instead of
~16/68/16), and scenarioProbEvent named the targets that were no longer shown. Now shared/horizonExpectedMove.ts
picks the horizon's EM first (daily: 0DTE straddle, else VIX x sqrt(1/252) x 0.55; others: the horizon
expiry's SVI ATM total vol, the SAME distribution the odds come from, else VIX9D/VIX x sqrt(days/252), the
quarterly 0.85 damp kept and named as hand-set), buildAudit caps the targets to it and reads the odds at
those targets, scenarioTargets carries horizonEM/horizonDays beside oneDayEM (which stays the 1-day figure
for the intraday decay and the Discord card), expectedMove names source/horizon/days/expiry, the Models
panel labels the EM "to the weekly close (options-implied, <expiry>)", and the post-processor is gone (the
daily card is unchanged: same straddle EM, same targets). Tests: tests/quant/horizon-expected-move.test.ts
(sources, fallbacks, the on-horizon vs one-day odds check against a lognormal CDF, wiring); full quant
suite 1005 pass, 4 known local package failures. Needs an independent quant review.
Review of feat/scenario-odds-horizon: MERGE-READY, no must-fix; defect confirmed on main (odds read at
1-day targets, then targets re-cut to a VIX cone after the odds); daily card unchanged to the cent.
Should-fixes taken: the Models audit line now shows the thresholds beside the odds ("BULL 45% close >=
6612 / BEAR 18% close <= 6540"), since the client never rendered scenarioTargets and a weekly bull target
can sit well inside the EM at the nearest resistance; the implied-atm note says "about 1 sigma ... a
log-return vol about the forward, band centred on spot as an approximation" (matters ~8% of the EM on
the quarterly card only). Left as noted: horizonDays is the nominal 5/21/63 beside the actual expiry
string; the weekly VIX9D fallback keeps its calendar sqrt(7/365) (inherited, named in the note).

2026-11-08: Calibration card gated and read against climatology (feat/calibration-gate, review item 5).
The weekly card gave absolute Brier letter grades ("elite", "excellent") and "+N% sharper" from the first
settled day, compared the top-pick hit rate with a 33% baseline when the base bucket realises most days, and
pooled implied and heuristic odds (and 09:30 and half-hour rows) into one score without saying so; its
"vol may be over-modeled / skew under-priced" prose was interpretation off tiny samples. Now:
pulse_predictions records prob_source (ALTER TABLE, older rows read "unrecorded"); rollingBrier returns the
odds and slot mix, the mean forecast per bucket, Brier skill vs the climatology forecast (1 - BS/BS_clim,
null when the baseline is 0) and a gate at CALIBRATION_MIN_DAYS = 20; server/calibrationCardText.ts
(pure, tested) composes the card: sample line, realized mix beside the mean forecast with the gap in
points, then, past the gate only, Brier vs base-rate with skill, the hit rate against always-picking the
most frequent bucket with its CI, resolution and the watchdog; under the gate the scores are withheld
and said to be. No letter grades, no "sharper", no diagnosis. gradeBrier stays exported for API
consumers with a note that an absolute Brier grade means nothing here. Tests:
tests/quant/calibration-card.test.ts (gated, ungated, skill n/a, wiring). Needs an independent review.
Review of feat/calibration-gate (HOLD, one must-fix, taken): the scheduler posted postCalibrationCard(7),
so with the 20-day gate on the window's days the Sunday card could never show a reading. The posted window
is now CALIBRATION_CARD_DAYS = 30 (scheduler and route default), the gate stays on the days found in the
window (a 7-day Brier is a 7-sample estimate whatever the table holds), and the header names the window
("LAST 30 SETTLED DAYS: n SCORED"). Should-fixes taken: the card states that the base rate is fitted on
the same days so skill is understated and that the watchdog line is its significance test; each section
names its own window (30 graded forecasts, 60 days); resolution prints the number without quality
adjectives; "percentages below are of these n days" under the gate; hit rate and mean forecast are
read over exactly the Brier rows' dates (WHERE o.date >= oldest); beatsTrivial commented as unused.

2026-11-08: Copy and display sweep (feat/copy-display-sweep, review item 7). Instruction-style copy
rewritten as description of what the model says (EdgeInfo chart card "fade pushes into the walls",
Daily Playbook flip notes "Expect momentum", ML projection "dealers buy dips, sell rips" and
"buy-the-dip hedging supports floor", Trade Desk wall glossary "Dealers sell rallies / buy dips" and the
"long entry / short entry" legend, Ticker Outlook "sizing should respect that", Exposure GEX gloss,
Seasonality "should be combined", Canary "RISK-ON CONFIRMED" -> "RISK-ON ALIGNED"). `?? 0` reaching the
screen replaced with n/a or unknown (Crypto feed read time no longer shown as now; holder stress dollars;
taker buy share; fomo; Thermal traded-today volumes; Schwab token and refresh expiry; Chain Audit stale
age; Position Sizer dollars; 13-week sigma). Seven panels whose payload carried an asOf the card never
showed now show "read HH:MM · N min ago" (AsOfNote; helpers in client/src/lib/asOf.ts: ms, seconds or
ISO, missing reads "read time unknown", never now): Mag 7, JPM collar, 0DTE Wiener map, Daily Playbook,
Regime headline, Ticker Outlook, Depth/Skew/Flow. Legibility floor below 1024 px: 8-10 px labels render
at 11 px (desktop keeps 12 px). DEX flip: when cumulative net DEX does not change sign in the quoted
strikes the code meant to fall back to the peak |DEX| strike under the "flip" label; chainAudit now
returns flipMethod and the card reads "DEX Peak Strike (no flip)" with the reason. "MOPEX MAX PAIN" is computed
over every expiry in the horizon's window and is now labelled "WINDOW MAX PAIN" with a note (kind id
unchanged for backtests and target derivation; Trade Desk glossary corrected). Vomma on a missing VIX
is "unavailable" (was "normal"); the Models vol row says "VIX unavailable: vol level not read". Tests:
tests/quant/copy-display-sweep.test.ts. Needs a review (copy + client).
Review of feat/copy-display-sweep (HOLD, three must-fixes, all taken). (1) The legibility floors are
scoped to .batcave-shell, a class a later nav rework dropped from the dashboard root, so the new phone
floor AND the existing desktop floor were dead CSS; the class is back on the root (only the font floors
and CSS variables take effect; .batcave-main/.batcave-header are not used). (2) The DEX peak fallback was
unreachable on main (seed Math.abs(-Infinity) = Infinity, so the reduce never picked a strike: the card
showed a dash, never a mislabelled peak; the entry above is corrected); the seed is fixed and the
fallback now runs and is named, with a behavioural test (all-positive DEX -> peak_fallback at the
largest |DEX| strike; a real sign change -> sign_change; nothing above spot -> none). (3) The 0DTE map
note showed the computation time beside a possibly stale chain; it now shows the CHAIN's asOf
("chain read HH:MM"). Should-fixes taken: Put Wall glossary says what the model tags (FLOOR by position)
without a hedging-direction claim; Discord card label and gloss updated to WINDOW MAX PAIN (no pull
claim); ML projection negative-gamma line is "the model describes"; Seasonality "70%+ win rate preferred"
and EdgeInfo "Re-check before every entry" rewritten; Ticker Outlook "no edge" -> "no lean", "kill
thesis below" -> "the read no longer holds below"; AsOfNote is nowrap and the four header rows it joined
wrap at phone width. Level names in the model (Buy zone / Sell zone, NEG-Γ ENTRY) are persistent kind
labels and are left; noted for a later naming pass.

2026-11-08: Load and robustness (feat/load-robustness, review item 6). Five confirmed costs, no behaviour
of any reading changed. (1) The Schwab response cache never evicted: keys carry expiry windows and date
ranges, so the map grew by every distinct request ever made (about 1 GB a week). schwabDataPolicy
cacheEntryUnservable (past the longest serve age of its kind AND older than the last settled close, so
never the last-session copy) drives a sweep every 5 min on write; evictions are counted in /api/schwab/diag
(cacheEvictedTotal). (2) killboxAutoSeed fetched its own 0-60 DTE $SPX chain every 5 min; it now goes
through getOptionChainLadder, the same segments the Models build and the OI capture fetch, so the tick is
a cache hit when they ran recently. (3) Weekday evenings kept the session TTLs: after the settle (16:15 /
13:15 ET) chains refresh every 5 min and daily bars hourly (SETTLED_EVENING_TTL_MS); quotes and minute bars
keep theirs (extended-hours prints move; Cboe GTH noted as the reason the chain TTL is a cost cap, not a
claim that nothing trades). (4) The 0DTE tracker requested the dead 0DTE chain once a minute all night and
weekend; outside its session window it now only keeps the idle note current. (5) Ten equities/options
panels polled at 4-15 s regardless of the clock; client/src/lib/pollInterval.ts livePoll(ms) keeps the live
cadence in the regular session, 6x slower (capped at 5 min) in extended hours, 5 min when the market is
closed, re-evaluated every tick; the exchange calendar moved to shared/exchangeCalendar.ts (pure; the
server path re-exports) so both sides pace by one session clock. Crypto panels (24/7) untouched. Tests:
tests/quant/load-robustness.test.ts (eviction rule, TTL schedule incl. half day, pacing incl. holiday,
wiring); calendar-dependent suites 76/76. Needs an independent review (data-layer change).
Review of feat/load-robustness (HOLD, one must-fix, taken): the off-hours idle snapshot spread the old
snapshot, so a disarm, arm or exit-brain transition after 16:15 ET was not shown until 09:25 the next
session (main re-read the chain every minute and rebuilt the lists). The idle branch now carries the
current tracked positions and the last 200 events; the dead "!inSession" test inside the error path is
gone. Should-fixes taken: the sweep computes the settle once per pass (27 us of Intl per entry would
otherwise block the loop on a large map); the Depth/Skew/Flow "Poll" stat shows the paced interval
instead of a hard-coded 4 s; header comments on the paced panels corrected; orphaned docblock moved
back; the SETTLED_EVENING comment names staleServeDecision (there is no isLastSessionCopy in this
branch). Stated here as the reviewer asked: killbox gradient rows now come from the shared ladder
(segments 0-2, 3-7, 8-30, 31-45, 46-100, each with its own strike plan) rather than one 60-DTE plan,
the same path /api/chain-audit already uses for 60 DTE, and the merged chain is stale when ANY segment
was re-served, so the seeder skips such ticks. A change in the inputs of a stored reading, consistent
with the audit endpoint.

2026-11-11: Crypto record keeps every rule version; DOUBLED multiple bound from the book
(feat/crypto-record-versions, the two items from review item 2 not covered by #73). exitPlanRecord
dropped every plan not walked under CRYPTO_RULES_VERSION, so the exit-plan record reset to zero at each
rule bump and the 50-plan gate could never be reached across a bump. shared/exitPlan.ts
planRecordByVersion (pure, tested) partitions plans by the version they were walked under: the current
version is the headline (unchanged semantics), earlier versions are kept and summarised each on their own,
newest first, never pooled; allVersions counts plans on file. The Crypto desk card shows "plan record
(rules <version>)" and a line for earlier versions. CRYPTO_GRADER_MARK_SQL hard-coded `2 *
mcap_at_signal` for DOUBLED while gradeSignal read CRYPTO_RULES.grading.doubledMultiple; the SQL now binds
@doubled from graderMarkParams (r4 test: at the multiple DOUBLED, just under DEAD, a different bound
multiple changes the answer; crypto-rules-version test greps for the literal). Rule book unchanged
(2026.11.06-1). Tests: exit-plan, r4, crypto suite, crypto-rules-version 129/129. Needs the crypto review.
Review of feat/crypto-record-versions: MERGE-READY, no must-fix; three should-fixes taken: (1) earlier
versions were re-priced with the current book's fees and size (not a wrong number today: cost and size
are identical across every version so far); PlanState now snapshots pricing (dex fee, platform fee,
priority fee, size) at plan start and planReturnPct reads it, plans from before the field use the book
passed in, stated in the basis; test pins that a cheaper later book does not restate an old plan;
(2) version order was a string compare that put "unversioned" first and would order -10 before -2;
compareVersionsDesc sorts by date then numeric suffix, unversioned last, order pinned literally;
(3) the desk card hid a version whose plans were all no-data; shown with "N no data". Also stated:
a plan open across a bump keeps its starting label but walks on under the current levels.
2026-11-11: Open in FOMO (feat/fomo-open-link, owner request). Beside "Copy AI prompt" on every Solana
desk card: "Copy mint & open FOMO" copies the mint address and opens fomo.family (FOMO Labs' app; its
universal link opens the installed app on iPhone). Checked fomo.family, its memecoin pages, the community
README and two user guides on 2026-11-11: FOMO documents no per-token URL and no URL scheme, and its own
search takes a contract address, so the mint travels on the clipboard and the card says so. The desk sends
FOMO nothing and places no order (standing rule). shared/fomoLink.ts fomoTokenUrl is the one place to
change when FOMO publishes a per-token link. Tests: tests/quant/fomo-link.test.ts. Owner check: tap it on
the phone once; if FOMO's share sheet gives a per-token URL, send one and the link becomes direct.
Review of feat/fomo-open-link (HOLD, two must-fixes, both taken). (1) The card already carried a "fomo"
chip (shared/coinLinks.ts, 2026-11-03) with a per-token pattern fomo.family/tokens/solana/<mint>, never
verified, while the new button claimed FOMO has no per-token link: two affordances contradicting each
other. One source now: shared/fomoLink.ts fomoTokenUrl (the per-token pattern, mint-validated, home page
for anything else) read by both coinLinks and the desk card; the card and the how-to state the pattern as
"unverified as of 2026-11-12" until the owner's tap settles it, and the test pins that both affordances
agree. (2) window.open after an awaited clipboard write is refused by Safari and the Capacitor shell, so the
button could read "opened" over nothing; it is now an <a> that navigates inside the gesture with the copy
best-effort beside it, and the label never claims the open. Should-fixes: claim dated in the user-facing
copy; mint validated before it enters the path.

2026-11-12: The 1-minute tape as measurements (feat/crypto-candles). The desk's ~4-minute refresh never saw
the first dip after the launch high, whether it was bought back, wicks against bodies or volume into the
signal: the lower-timeframe half of a top-down read. shared/cryptoCandles.ts (pure, tested) parses
GeckoTerminal's keyless 1-minute OHLCV and measures launch high, first-dip depth and timing, reclaim
share and minutes-to-reclaim (90% of the high), upper/lower wick share of range and up-close share over
the last 10 candles, and the last-5-minute volume against the 5 before; fewer than 10 candles is
"insufficient", an unread pair is "unavailable", never a number. A candles engine reads ENTER and WATCH
Solana pairs, 8 a minute, each at most every 5 min, inside the GeckoTerminal budget; candles stay off
the served feed (candleCount only). The card shows the sentence under the liquidity history line with
"recorded with the signal, no rule reads it yet"; persistSignal records the numbers in
features_json.candles for the grader to correlate. No score, verdict or exit level reads them; the rule
book is unchanged (test greps it for "candle"). Tests: tests/quant/crypto-candles.test.ts (parse, states,
dip/reclaim timing, wicks, volume trend, wiring, no-rule-reads-it). Next, once the record has a sample:
correlate each feature with first-ENTER outcomes and propose any threshold as a versioned rule change
with its own review. Needs the crypto review.
Review of feat/crypto-candles (HOLD, one must-fix, taken, plus the should-fixes). Must-fix: after one
good read, every later failed read left the old tape served and recorded as current with no age or error;
CandleFeatures now carries readAt, lastCandleAt and tapeAgeMinutes, a tape whose last candle is over 15 min
old or whose latest read failed is state "stale" with the reason in the text (amber on the card), and
persistSignal passes the read time and error. Should-fixes: the first ENTER/WATCH row (the one the grader
correlates) is written in the same pass the pair becomes eligible, so it was always candles: null; it is
back-filled once when the first read lands, with minutesAfterSignal (SQL tested on node:sqlite: first
ENTER/WATCH row only, never overwritten, PASS rows untouched); "first dip" was the deepest low after the
high, erasing a dip-and-reclaim followed by a crash; it is now the first local low before any reclaim,
with maxDrawdownPct recorded separately and both in the text; windowHigh replaces launchHigh in name;
GeckoTerminal skips quiet minutes, so the copy counts candles ("traded minutes over N min", "prior 5
candles"); failed reads stamp candlesAttemptAt so a failing pair does not hold a batch slot every tick,
and a 429 ends the tick; the wiring test checks the whole scorer up to the structure assignment; the method
is inline on the card, not hover-only.
Re-review of feat/crypto-candles: MERGE-READY; two should-fixes taken: the first-row back-fill waited for
nothing, so a young pool's first read (usually under 10 candles) would have locked the graded row at
"insufficient" forever; it now waits for the first readable tape (>= CANDLES_MIN) and the SQL also replaces
a recorded insufficient/unavailable tape, never a readable one (tested); and the stale sentence now ends
with a separator.

2026-11-16: Audit batch, Edge Lab and Trade Desk numbers (fix/audit-edgelab; audit items T1-T6, T17).
T1: the Anomaly sub-tab crashed the whole Edge Lab tab once 30 history rows existed: "spy_ret_5d" is computed,
not a snapshot_history column, so the feature value was undefined, vanished from the JSON, and the client
called toFixed on it. The server sends the computed 5-day return or null; the client prints a dash for null
and the return as percent. T4: the drift monitor printed fractions as percent ("MAE 0.45%" for 45%), called
the mean absolute realized option return an error ("model degrading, retrain or distrust" on a run of large
winners) and gave a verdict before its own sample gate; now fractions x100, labelled "mean |return|", the
30-prior gate first, and a change in outcome size is reported as that, not as degradation. T2: the
backtest deducted the cost twice under a "round-trip" label (gross +50 bps with 6 entered showed +38); the
input is the round trip, deducted once, default 6 (same default behaviour); a cost of 0 is now sent as 0.
T3: four signal kinds ignored the side selector and always traded long; every kind honours it, and "both"
is relabelled "signal direction". T17: the gamma-curve asymmetry ratio was Infinity when there was no net
gamma below spot, became null in JSON and crashed the panel; null with a dash; the bias names said the
opposite of the model's own description ("compression-down" for heavy negative gamma below): now damping-
above / amplifying-below / amplifying-above / damping-below with descriptive notes. T5: playbook scenario
levels could sit on the wrong side of the entry with a positive R:R from the absolute distance (short
under the put wall with the flip above as "L1", R:R 3.67); wrong-side levels are dropped, the next takes
their place, R:R is read on signed distances and is null without a valid level or stop. T6: Camarilla
and classic pivots are filed under Resistance or Support by their side of spot, not by name. Max drawdown
no longer coloured as a gain. Tests: tests/quant/audit-edgelab.test.ts (buildLevels behaviour, wiring);
full quant suite 1039 pass, 4 known local package failures. Needs review.
Review of feat/audit-edgelab (HOLD, one must-fix, taken): the server feature type still said value: number
while the function now returns null (a new tsc error the CI type gate rejects); typed number | null.
Should-fixes taken: the "Downside Break" target sentence no longer names the flip when the flip is above
the entry; an "either" scenario takes its direction from its stop (stop above entry = short), so it keeps
its R:R (tested); the backtest side label says it applies to every signal; a negative cost is refused;
drift wording in the brief corrected. Behaviour changes stated: "short" on up-signals now shorts (was
long); "signal direction" (was "both") trades up-signals long and down-signals short (was long everywhere).
2026-11-16: Tab-by-tab accuracy audit (owner request) and its first fixes. Four independent read-only audits
over every tab plus Settings at d60d647 (trace: component -> route -> server module; labels, math, data
states, client/server contract, copy, dead controls; confirmed defects only). Confirmed: 14 on Crypto and
Settings, 20 on Models/Heatseeker/Regime, 24 on Signals/Chart/News and the shell; Trade Desk / Take Five /
Edge Lab / Cosmos pending at the time of writing. The full list is being worked in bounded PRs, most
severe first; each PR's entry below names the items it closes.
fix/crypto-audit-gates (crypto items 1, 4, 5):
(1) The rule book states "at least one sell observed in the last hour" (enter.requireSellsObserved) but
honeypotRead returned "ok" for an OBSERVED zero sell count with under 25 buys (or buys unread), so such a
pair could reach ENTER (and its 5-minute net-buy ratio of 100% helped it). It now returns "no_sells" and the
scorer holds at WATCH (code no_sells, flag on the card); the verifier's ENTER-gates check and the replay's
wouldEnterNow apply the same test. No number changed (hash identical) but graded outcomes differ, so the
rule version is 2026.11.16-1 and the records partition there (the plan record keeps earlier versions).
(4) The exit-plan sampler read marketCap-else-FDV whatever basis the entry was recorded on, so an FDV entry
of $500k saw a later marketCap of $250k as 0.5x and closed at the stop with a loss that never happened;
samplePlans now takes both readings and samples each plan with capOnBasis on its own row's mcapBasis
(same rule as the peak sampler and the grader), on both the refresh path and the grader's fetch path.
(5) The AI prompt printed "market cap unread" and dropped every cap level on an FDV-only coin while the
card showed "cap (FDV) $400K" with levels; the prompt now uses capOf and names the basis.
Tests: r3-3 honeypotRead cases, crypto-replay blocker, crypto-verdict no_sells wiring and version, crypto-cap
sampler wiring, exit-plan prompt FDV cases, rules-version pin. 206/206. Needs the crypto review.
Review of fix/crypto-audit-gates (HOLD, one must-fix, taken): the autopsy still showed "Sells observed: pass"
on an observed zero under the kill threshold while the desk line on the same card read WATCH no_sells. The
kill gate is relabelled "Honeypot pattern" and an entry gate "Sell observed, last hour" (unread / fail /
pass) is added (tested). Should-fixes: stated here that the new flag costs 5 structure points, as the
missing-sells flag always has, so a zero-sell pair scores 5 lower (a would-be ENTER at 70-74 lands as WATCH
forming; a 50-54 WATCH becomes PASS): "no number changed" is true of the rule book, not of every score.
requireSellsObserved is honoured consistently by the scorer and the replay. Plans already closed by the
wrong-basis sample before this change stay on the plan record as recorded (stop or liquidity-stop closes on
FDV-entry rows under versions up to 2026.11.06-1); the sample that closed them was not retained, so they
cannot be re-walked. Those versions' plan summaries include them; the 2026.11.16-1 headline does not.
Plans still open at the change keep their starting version label and are sampled on their entry basis from here.
2026-11-16: Verify live data covers the Jupiter cross-check and the candle feed (feat/verify-crypto-feeds).
The engine counts real calls per source; sourceHealthCheck: untried is unavailable (never a pass), a recent
success passes, the latest call failing fails, a long quiet with work waiting fails. Review (HOLD, one
must-fix, taken): candle rows that do not parse (a changed row shape) counted as ok because the list was
still an array; ok now needs parsed candles or a genuinely empty list. Should-fixes taken: a small Jupiter
batch (under 10 mints) pricing none is inconclusive, since Jupiter omits brand-new mints, while a full
batch pricing none is a failure; an old failure with no work since reads unavailable instead of a standing
red. The ticker-outlook headline link is a 24 px tap target (a one-line title was 16 px tall and failed
the phone UX audit on a day's headline). Tests: tests/quant/crypto-source-health.test.ts.
Second review (MERGE-READY), one should-fix taken: an inconclusive small Jupiter batch did not count as
activity, so a tracked set under 10 unpriced mints turned the check red after the 10-minute quiet window;
the engine now records lastInconclusiveAt and the check reads "unavailable" while the latest answers are
inconclusive (a later failure still fails; tested). Left as is: a brief red (up to 75 s Jupiter, 60 s
candles) when demand resumes after a long idle.
2026-11-16: Audit batch, Models / Heatseeker / Regime (feat/models-audit; audit items M2, M5, M6, M7, M8, M9,
M11, M12, M13, M15, M17). NOT in this batch, owner decisions: M1 (DFI saturates at +-5: see below) and the
date logic of M3/M4.
M5: the VIX-derived daily sigma in percent (about 0.22 for a 4-point VIX day) was read as VIX points by the
MM matrix's "VIX moved over 1 pt" rule and by the "Vol Bid Up / Vol Offered" label (0.25), so neither fired
short of an ~18-point (or ~4.5-point) VIX day; termStructureDoD now carries vixDeltaPts and both read points;
the row is labelled "1D sigma (from VIX)". In plain terms, three things change from 2026-11-16: "Vol Bid Up / Vol Offered" now
appears at a 1.0-point VIX move (the old test needed about 4.5 points, so it almost never showed); the MM
matrix's VANNA_DRIVEN regime and its vol tilts (|VIX change| x 5 capped at 14, x 2 capped at 6) receive a
number about 18x larger than before, so the pUp/pDown that mmPredictions records can shift by up to 14 points
on a vol day and the logged MM series is not like-for-like across this date; and the stored `vixDelta`
feature on those rows is VIX points from this date (daily sigma in percent before). Review should-fixes
taken: the regime predictor had the same unit bug (iv1dDelta against +-0.25, with driver notes at +-0.02);
it now reads vixDeltaPts against 1.0 for both the score and the note, so its vol driver fires about 4.5x more
readily than before; the models session flag is re-read when a cached build is served, so a build made
before the close cannot read "LIVE" after it. Open, not confirmed: Canary before 09:30 ET on a trading day
still scales sigma by sqrt(0.25); whether the quote's change at that hour is the overnight move (correct) or
still the prior completed session (z doubled) has not been observed. Second review notes: the regime
predictor's driver NOTE used +-0.02 sigma-percent (about 0.36 VIX points) and now uses the same 1.0 point as
the score, so the note appears less often while the score fires more often; /api/regime/predict logs regime
calls, so that graded series is also not like-for-like across 2026-11-16; a build made minutes before the
close and served just after reads "last-close" although it is not the settled close (short window, and it
is no longer "live"). M6: the models payload said session "live" on every successful
build, so a weekend build on Friday's chain read "LIVE"; live now needs the regular session open and no
horizon on a last-session chain copy; a stored build reads "STORED BUILD"; three hard-coded "LIVE {spot}"
labels read "SPOT". M7: the Heatseeker route never set chainLastSession and the thermal route sent no
lastSession, so neither could show "last session"; both set, Thermal's chip reads it. M9: Canary scaled
sigma by the wall clock with no closed-market check, so a Saturday 10:00 read as 30 minutes into a session
and inflated z by up to 2x; a closed market is compared with a full day's sigma. M17: a missing VIX gave an
MM-matrix move of 0 ("+-0", "~0pt move"); null with a dash. M12: unknown gamma ("y?") read "POS gamma";
three states now. M13: with no charm zero the Double Zero line always read "KNIFE EDGE"; it now says no
zone exists, and the gamma sign comes from the audit's zone. M15: "Sell zone / Buy zone / Chop" are "Above
call wall / Below put wall / Between the walls"; "NEG-gamma ENTRY" rail label is "NEG-gamma LEVEL". M11:
"(FIRST FLIP)" / "FLIP" on DFI meant spot within 0.3% of the charm zero; labelled "near charm zero". M8:
every TREND regime mapped to the "bull" tone (green, up-arrow) on the tab headlines although TREND is the
short-gamma state and has no direction; regime tone is neutral, the Heatseeker subline no longer claims
"price has been pinning" (not measured) and its bullets describe what the tab shows. M2: the documented
"nearest structural resistance / support capped to EM" never happened (the filter read `side`, a field
added to the levels later), so scenario targets have always been spot +- 1 EM of the horizon; the dead
filter is removed and the code and type comments say what the targets are. The graded event is unchanged
on purpose: a structural version would move the target to the nearest of a dozen level kinds and change
what every calibration row so far was a forecast of. OWNER DECISIONS OPEN: (a) DFI: (dDEX/dS)/|GEX| x 1e9 is
about 1e8 and always clamps to +-5.00, so "DFI +5.00 BULLISH" carries only a sign (close to the gamma
sign), the regime predictor can only return CHOP_WEAK or TREND_STRONG from it, and the MM matrix always
applies its maximum tilt. A unit-less version is about +-1 plus DEX/(100 GEX), still close to a sign; the
regime thresholds (1.0 / 2.0 / 3.5) were set for a spread that never existed. Options: retire DFI and key
the regime on the gamma zone it already equals, or define a real flow measure and re-grade. (b) whether
scenario targets should become structural.
Tests: tests/quant/audit-models.test.ts. Needs a quant review.
2026-11-16: Audit batch, desk data (feat/audit-desk-data; audit items T9, T13, T14, T18, T19, T22). T9: every
GET of the IV/RV panel wrote today's row with INSERT OR REPLACE, so a weekend or holiday request stored the
prior session's numbers under a date with no session (each such row entered the RV percentile cones and the
IV30 spread history), and a failed chain read later in the day nulled an implied vol stored earlier; rows are
written on trading days only, a missing value never erases a stored one, and the readers skip rows dated on
non-trading days (the stored rows are not deleted). T18: the cross-asset rules read a missing leg as a 0.0%
move, which can satisfy a condition by itself ("HYG flat/down"), and still printed the pattern with a
"downgraded" note; with SPY, TLT, HYG or UUP missing no pattern is named. T19: FRED "1w" and month changes
were five and 22 rows back, a week only on a daily series (five weeks on a weekly one); they are by calendar
date (the latest observation at least 7 / 30 days before the newest), null when none is that old, and a null
is grey, not green. T22: a failed event-replay price read was cached for six hours like a good one; a failed
or empty read is retried after two minutes. T13: the grade calibration card described the option ledger as
net of fees while the request it makes deducts none; the copy says before fees. T14: the "fitted" column
printed an isotonic value for every bucket with data, including buckets under the sample gates where the
prior is what is served; the report marks fittedInUse and the column shows a dash elsewhere.
Review (MERGE-READY), three should-fixes taken: the Edge Lab brief wrote "regime in transition" / "regime
persists" sentences around the new missing-data label; it now says the matrix was not read. The week
comparison is windowed (7 to 13 days back), so a monthly series shows a dash instead of its month-over-month
change under "1w", and the month comparison is 28 to 45 days back (30 skipped February).
2026-11-16: Audit batch, Signals / Chart shell (feat/audit-signals; audit items S1, S2, S3, S4, S8, S9, S13,
S14, S16, S18). S1/S14: the chart's gamma banner read anything that was not "positive" as "NEG GAMMA - trend
/ breakout" (an unknown sign on a single name included), and the SPY levels route rebuilt the regime as
totalGex >= 0 while the Signals tile used the snapshot's own regime with its +-$50M neutral band, so the
two could disagree; the route sends the snapshot's regime, the banner has four states (positive, negative,
net gamma near zero, sign unknown) and the Signals tile's neutral sub-label no longer says "trend/breakout".
S18: the SPY levels route stamped the snapshot's capture time as the levels' time; it sends the chain's own
time (gammaAsOf), null when there is none. S16: a DTE bucket with no call open interest reported a put/call
ratio of 0.00 (reads as "all calls"); it is null and shows a dash. S2: "N closed today" counted every closed
position in the follow-through store (up to 90 days); it reads "N closed (stored)". S13: an unavailable
whale scan with an empty list read "no whales pass the surgical gate"; it says the scan is unavailable and
why. S3: a dismissed flow alert came back on the next 30-second poll (ids are deterministic); dismissed ids
are remembered for the page load. S4: after a symbol change the previous symbol's chain and put/call ratio
were the comparison baseline, so a P/C "shift" and volume jumps were read between two tickers; the baseline
is cleared. S8/S9: the macro tape and the header quote strip never read the request's error state, so a
failed refresh kept showing the last prices as live and a failed first load was an endless "Loading"; both
show "refresh failed", and VIX with no change received is neutral, not red. Still open from this group:
S5, S6, S7, S10, S11, S12, S15, S17, S19-S24.
Review of feat/audit-signals: HOLD, one must-fix taken: remembering dismissed ids also hid every later P/C
shift for the symbol (one id per symbol, and a shift is an event between two polls, not a standing
condition); a P/C shift is never suppressed and a dismissed alert returns if its severity rises
(shared/flowAlerts.ts afterDismissal, tested). Should-fixes taken: a partial whale scan with an empty list
says it is partial; the header quote strip shows "quotes failed" on a failed first load (it rendered
nothing). Left open, same class as S16: the snapshot's top-level pcrOi / pcrVol are still 0 with no call
open interest and composite.ts reads that as call-heavy.

2026-11-17: Owner report, Models tab (feat/models-more-clarity). "+N more" under a day in the Catalysts strip
was plain text, so events past the fourth could not be seen; it is a button that opens the day's full list
(with each event's time) and closes it again. The 0DTE Wiener map opens with one plain-language sentence
(where price is, the size of move the options market is pricing, the middle-half and four-in-five close
ranges, and that the map has no view on direction) and a "How to read this" guide covering the bands, price
outside the bands, touch and close-above odds, 1 sigma, the dealer levels, the scorecard and what the model
leaves out. Copy only: no number, band or odds calculation changed.
Review (MERGE-READY), copy should-fixes taken: the 1 sigma line names the straddle when that is the source;
before the open the sentence says the session has not started instead of "390 minutes left"; the "price
outside the bands" line is replaced (the bands restart from the current price on each refresh, so the chart
cannot show that); "shrinks" is "normally shrinks".

2026-11-17: Practitioner review, options batch 1 (feat/pro-review-options; review items O2, O3 in part, O4,
O5; see docs/PRO_REVIEW_2026-11-17.md on the crypto branch). O2: a whale position's entry mark was the day's
average traded price (premium / (volume x 100)) while its entry ask was the quote at detection, so "% mid"
and "% if sold at bid" started from different entries and the bid-exit figure could exceed the mid-to-mid
one (seen live: +33.3% mid, +53.2% at bid); entry.mark is the quote mid at detection and the day's average
is kept as entry.avgTraded. Positions stored before this keep their old entry mark. O3 (part): the closed
list asked for terminal positions without expired ones, so an expired whale could never appear in it; it
asks for both. Still open under O3: expiry is stamped only inside the next session's scan, and whether
positions survive a restart on the deployed volume is unverified. O4: before the open and on non-trading
days the put/call baseline compared at minute 1440, which no stored point reaches, so every stored session
was dropped ("0/20 sessions"); it compares each day's last point when that point was recorded from session
minute 195 on, the recorder starts at boot instead of on the first panel request, and the message says how
many sessions are stored against how many have a reading at this clock time. The "0/20" seen live at 12:19
ET in session is NOT explained by this (in session the comparison was already by clock time); the new
stored-versus-usable wording will show which it is. O5: flow volumes printed raw when negative or under
1,000 (-5107.666666666667); they are rounded with their sign. Open from the review: O1 (whale direction
basis), O6-O16.
Review of options batch 1: HOLD, one must-fix taken: the panel still filtered the closed list to CLOSED
after the request was widened, so O3 had no effect; the list and its count are closed or expired. Should-
fixes taken: a stored day counts as full only when its last point is within 15 minutes of that date's own
close (a recording that stopped mid-session is not a full day); outside the session the newest stored
session is left out of the baseline, because the chain still reports that session's volume and it would be
compared with itself; the wording says "near its close" outside the session; the entry.premium comment names
the day's average price; a minus glyph and no "1000". Known and left: positions stored before this keep the
day-average entry mark (no avgTraded field marks them), so the tracking list mixes bases until they expire.
2026-11-17: Practitioner review (docs/PRO_REVIEW_2026-11-17.md): two independent read-only reviews, as an
options trader and as a meme-coin trader, with the live record read from the deployed site. Headline: the
crypto desk has logged 4,170 coins and never issued an ENTER, and the whale record is never graded either.
Owner decisions taken the same day (the owner delegated them): retire DFI and key the regime on the gamma
zone; keep scenario targets at spot +- 1 expected move; crypto alpha feed per coin first; one top-to-bottom
order per coin on the crypto tab. None of those four is built yet.
First crypto batch (feat/pro-review-fixes; review items C3, C7): the Jupiter cross-check makes two spaced
calls per momentum tick (2.5 s apart, inside the keyless 0.5 req/s) so every mint refreshed in a tick is
checked against the price read in that tick; with one call the 40 lowest-scored mints of a 90-mint batch
were never asked, were reset to "unchecked" on every refresh, lost 5 score points for it and stayed at the
back (2,621 of 3,008 first signals were "Jupiter unchecked"); a failed call fails only its own mints and the
tick stays a failure for the health check. pumpfunGraduate is true only for a pair trading on PumpSwap; it
was true for any dex id containing "pump", so the card, the AI prompt and the replay's graduate split all
described pump vs non-pump. Rows stored before this date keep the old meaning. No threshold changed, so the
rule version is unchanged; more mints being checked can change scores (the "unchecked" flag costs 5).
Review of the first crypto batch: MERGE-READY; should-fixes taken: an engine tick that is still running is
not started again on top of itself (the momentum tick's worst case moved close to its 75 s period); each
mint's Jupiter check is stamped with its own call's time. Left open and unverified: "pumpswap" as the dex id
GeckoTerminal reports for a graduated pair (if it is something else the flag fails closed to false); the
replay pools old-meaning and new-meaning graduate rows without a marker.

2026-11-17: Practitioner review, options batch 2 (feat/pro-review-options-2; items O1 and the rest of O3).
O1: a whale's direction label came from the latest print against the current quote, re-read on every 30 s
scan, while the gate passes on the day's ask-side share, so a call that passed as ask-side read BEARISH
whenever its latest print sat at the bid and the label flipped between polls (seen live). The alert, the
preview and the stored tracking side now take the direction from the gate's own basis (ask-side call
BULLISH, ask-side put BEARISH); only a config that does not require the ask side falls back to the last
print. Opening versus closing is still unknown and the label does not claim it. O3: expiry was stamped only
inside the regular-hours scan, so a position expiring at the close stayed OPEN until the next session's
first scan and carried that morning's time; an expiry pass now runs while the market is closed (no chain
read) and stamps the expiry close itself. Still unverified: whether tracked positions survive a restart on
the deployed volume (boot line "[whaleFollowThrough] hydrated N positions"). Review follow-ups from batch 1
taken here: outside the session the previous trading day is left out of the put/call baseline by date (not
"the newest stored session", which is an ordinary baseline day when the last session was not recorded); a
malformed stored date is never a full day and cannot fail the response; the per-ticker closed group says
"closed or expired".
2026-11-17: Crypto rule version 2026.11.17-1 (feat/crypto-accel-age; practitioner review item C2). Volume
acceleration was (5-minute volume / 5) over (1-hour volume / 60) for every coin. For a coin under 5 minutes
old the "1-hour volume" is its 5-minute volume, so the figure was exactly 12 whatever the tape: the live
record showed a median of 12.00 for winners and for losers, and every minute-2 coin collected the full flow
points for it. It now compares the 5-minute pace with the pace of the coin's own life when younger than an
hour and is not read (null, never a number) under flow.accelMinAgeMinutes = 10; an unknown age keeps the
hour. Consequences, stated plainly: scores of coins under an hour old fall; a coin under 10 minutes old gets
no acceleration points and cannot meet the ENTER acceleration floor or count toward the sustained-flow polls,
so fewer minute-2 launches reach WATCH and the log starts later in a coin's life. This does not make ENTER
reachable (the score ceiling, C1, is still open); it removes a number that carried no information. Rows
stored under earlier versions keep the old figure and the records partition at the version.
Review of 2026.11.17-1: HOLD, one must-fix taken: the age was taken at the clock while the volumes date from
the last pair refresh, so a security or social re-score (no refresh) raised the figure by itself (1.44x at
age 12.0 read 1.56x a minute later, across the ENTER floor); the age is now the pair's age when its volumes
were read. Also stated: the most the figure can be is age / 5 (2x at 10 minutes, 4x at 20, 12x from an
hour), so a pair 10 to 20 minutes old can earn at most 20 to 40 of the 40 acceleration points, which lowers
the reachable score further in that window. The autopsy says "not read" (with the reason) for a young pair
instead of "not reported". Open: the replay applies the current floor to earlier versions' stored 12x
figures, so those rows pass "vol accel"; version counts are shown but the rows are not marked.
2026-11-17: Practitioner review, options batch 3, copy only (feat/pro-review-options-3; items O6, O7, O9, O10
and the copy follow-ups from the review of batch 2). O6: the "Net Bias +$X BULL" tile is "Last-print net
premium" with no BULL/BEAR verdict and a note on how it is built (each contract's whole day volume assigned
by its latest print, dollar-weighted, a bid-side put may be a closing sale) and why it can point a different
way from the put/call volume ratio and from dominance. O7: the Signals gamma chart, the Net GEX tooltip and
the Exposure footnote say that open interest is posted once a day and intraday values use the prior
session's. O9: "dealers long gamma" is stated as the usual convention (customers long calls, short puts),
an assumption. O10: the Exposure footnote said "262 trading days/yr"; the code uses calendar time. The whale
help text and the trade-environment note describe the direction basis now in use. No calculation changed.
Still open from the options review: O8 (three gamma weightings across tabs), O11-O16, and the "missing"
list (graded signal record first).
Review of options batch 3: HOLD, two false statements, both corrected. (1) The new copy stated the dealer
convention backwards ("customers long calls, short puts"); the code signs calls + and puts -, which is
dealers long calls and short puts (customers sell calls and buy puts). Fixed in the three new places and in
client/src/pages/method.tsx, which carried the same inverted sentence on main. (2) The whale help text
describes the direction basis from options batch 2, so this batch merges after it. Also: the per-bucket
tooltip no longer says "Net bias" in green or red; "higher-priced contracts dominate" replaces
"in-the-money".
2026-11-17: Crypto grader, successor pool (feat/crypto-grader-successor; practitioner review item C11). The
grader and the 72 h horizon pass asked DexScreener for the pair a row was logged on and nothing else. A
pump.fun coin that graduates leaves its bonding-curve pair for a new pool, so the read came back empty, the
row stayed OPEN and became NO_DATA at the horizon: the coins that did best were the likeliest to lose their
outcome (59% of resolved coins had none on 2026-11-17). When the pair is absent, both passes now read the
same token's deepest other pool on the same chain (cryptoStats.pickSuccessorPool; never the original pair,
another token's pool, another chain, or a pool with no liquidity figure) and grade on it, on the row's own
cap basis. A coin with no other pool is still NO_DATA. Not changed, and stated: rows already marked NO_DATA
are not re-opened (recovering them needs an OHLCV backfill); a tracked coin's peak samples are still keyed
on its original pair; the RUGGED liquidity test compares the successor pool's liquidity with the entry
pool's. Unverified from the sandbox: that DexScreener drops a bonding-curve pair after graduation (the
fallback only acts when the pair is absent, so it is inert if that is wrong). No threshold changed.
Review of the successor pool: HOLD, taken. An empty pair answer looks the same for a delisted pair and for a
feed hiccup, and the fallback had no depth test: a $3k side pool would have graded a $40k entry RUGGED for
good (the mark is written once), and a dust pool at an off-market price could report a cap over the target.
A successor must now be at least as deep as the desk's liquidity floor AND as the pool the row was logged
on; otherwise there is no successor and the row keeps its missing outcome. A pool that deep cannot trip the
liquidity-RUGGED test. The unused read counter is gone. Not recorded yet: which rows were graded on a
successor.
Second review: HOLD, taken. The depth floor comes from the row being graded, but the grader then walked
every open exit plan on that pair with the successor read, so a later ENTER logged at $60k could be
liquidity-stopped for good by a $30k successor that had passed an earlier row's $20k floor. A successor read
now grades its own row only; exit plans are not sampled on it.

2026-11-17: Item 2 (first part), name and deployer context (feat/crypto-listener-reads;
shared/launchContext.ts). The pump.fun listener already stores every create it sees (name, symbol, deployer)
for three days. Two things a trader checks before touching a new coin are now read from that store at no
extra call: how many OTHER coins launched under the same symbol in the 24 hours before this one, and how
many other coins the same deployer wallet launched in the kept window, with the desk's own graded outcome
for the ones it logged (one outcome per coin: its first row). The read is taken once, when a coin's first
signal is written, stored on the row (features.launchCtx) for the replay to test, and shown on the card as a
"name and deployer" line. Measurements only: no verdict, score or exit level reads it. Counts are lower
bounds and say so (the listener misses launches while reconnecting, keeps three days, reads the flushed
table so the last 30 seconds may be missing, and a deployer can use a fresh wallet per coin). The listener
table gains two indexed columns (symbol_norm, deployer), filled once for existing rows from their stored
records. Not built yet from item 2: graduation as the entry universe, curve progress, dev-wallet sells,
unique buyers.
2026-11-17: Owner asked for items 1 to 6 of the next-steps list. Item 1, candidate rule sets on the record
(feat/crypto-candidate-rules; shared/cryptoCandidates.ts, version candidates-2026.11.17-1). The live rules
have never passed a coin, so the replay gains a fifth section: five rule sets declared in advance (structure
only; two-sided tape; attention; past the first minutes; combined) are asked of the same graded first
signals, each showing how many would have passed, wins, mean and median net of cost in the older and newer
half, the hold-to-horizon mean, and per rule how many rows passed, failed or had no recorded input. A rule
whose input was not recorded does not pass a row. Nothing here moves a live verdict, score or exit level;
the parameters are the candidates', not the desk's thresholds, and are versioned in that file. Stated on
screen: five sets on one record bias the best one upward; the record keeps only each coin's first signal
(about minute 2), so rules about a later state pass few rows, which is a limit of the record; no candidate
is a claim of edge. The owner picks a set from this readout before any rule-book change.
Review of the candidate sets: HOLD, taken. The readout said a rule with no recorded input never passes a
row, but the three structure rules do pass on absence (they block only on a recorded objection); the copy
now says so and each rule's tally shows how many passes had nothing recorded. Also taken: the sets were
"fixed before being run", not out-of-sample (their parameters came from this record; the clean evidence is
rows after 2026-11-17); a set under 50 priced rows shows counts only; the hold mean shows its n; the "live
rules have not passed a coin" sentence is conditional on the data; a whitespace symbol is unread; the
parameters and set ids are hash-pinned to the version string and a test checks that only the replay imports
the module.
2026-11-17: Item 6, audit batch on dates and clocks (feat/audit-dates; audit items S5, S15, S22). S15: the
header's market status pill knew weekends only, so it read OPEN on an exchange holiday and until 16:00 on a
13:00 half day; it now reads the exchange calendar the server uses (pre-market from 04:00 ET, after-hours
for four hours after the close, so 17:00 on a half day). S5: the news calendar bucketed weeks at Monday
00:00 UTC and printed the label in New York time, so every header read "Week of Sun" and a Sunday-evening
ET event was filed under the next week; weeks are now the ET calendar's Monday. S22: the SVG chart's axis
and hover time used the viewer's time zone; they use New York time and the hover says ET.
2026-11-17: Gamma "OI as of" stamp, weighting label and Signals DTE split (feat/gamma-oi-stamp-impl;
practitioner review items O7, O8 and "missing" item 3). Descriptive only: no GEX figure, wall, flip, regime
or weighting changed. (1) Every gamma payload (Signals, Models, Heatseeker, 0DTE forward and map, Killbox)
now carries oiBasis { sessionDate, note }: the trading date whose end-of-day open interest the figures use.
Rule (shared/gammaBasis.ts, same posting rule as oiHold.postedSession): a chain read on a trading day
carries that morning's posting, which counts positions as of the previous trading day's close; a weekend or
holiday read carries the last posting; when the open interest was filled from the saved store, the saved
posting day is used instead of the read day; with no chain date or no open interest the date is null and
the screen says "OI date unknown". The read date is the chain's receive time (else its data time) in New
York. Each panel shows "OI as of the close of Mon 16 Nov" (formatted from the field) with the tooltip
"Open interest is posted once a day. Today's trading is not in these figures." (2) Each payload carries
weighting { kind, label }: Signals, Models and Heatseeker "open interest"; the 0DTE forward and map "open
interest + 0.25 x today's volume"; the Killbox "open interest, volume or both" with its rule (hybrid when
volume exceeds 5 x OI; volume alone when OI is under 1,000 contracts and volume over 1,000) and the mode the
read used. The 0.25, 5 and 1,000 are now named constants read by both the code and the labels; the values
are the ones the code already used. (3) Signals gamma adds gexByDte: Net GEX split into 0DTE, 1-7 and 8-45
calendar days to expiry, summed from the same per-contract terms as the total (they add up to it); a bucket
with no contract is null, not 0. Shown under the tiles with each bucket's share of the three buckets'
combined absolute size. Pre-open rule: Schwab's chain does not say when the day's
open interest posted, so a live-source chain read on a trading day before that day's regular open (09:30
ET, exchange calendar) is not assumed to carry the new posting: the stamp names the earlier session
(two trading days before the read date), sets postingPending and reads "OI as of the close of <date>;
today's posting may not be in yet". From the open onward it names the previous trading day. Held open
interest is unaffected. Dates outside the exchange calendar's verified years give "OI date unknown". The
explanations are visible text, not hover-only. The three weightings still differ by tab, now labelled
rather than reconciled.
2026-11-17: Signal record (feat/signal-record-impl; practitioner review, options "missing" item 1). One
read-only record of what each signal source has logged and graded, each on its own basis: GET
/api/record/signals (server/signalRecord.ts, rules in shared/signalRecord.ts) and a "Signal record" card at
the top of Edge Lab > Truth. No grading rule, threshold, stored row or existing endpoint changed: every
figure is read through the source's existing summary function, and the only new SQL is counts. Ten rows:
whale follow-through (ask in, bid out, fees; getPerformanceSnapshot, 90 days), whale alerts held to expiry
(ask in, bid at the expiry close, win = +30%, no fees; computeEdgeStats), tracked signals (mid to mid, in
memory, no summary function: counts only), 0DTE T1 before stop (getCalibrationReport, gate 40), 0DTE option
ledger (getOptionLedgerSummary, gate 385, net of the configured index fee or stated as before fees), regime
calls (one per ET session; computeEdgeStats), scenario odds (rollingBrier, gate 20 days), the Wiener morning
odds scorecard (calibration, gate 50 days), MM matrix predictions (calibration, counts) and the crypto desk
(first ENTER per coin; getCryptoSignals, gate from the rule book). Rules: under a source's own minimum
sample (or 30 graded where it defines none: DEFAULT_MIN_GRADED, hand-set) the row is INSUFFICIENT DATA with
counts only; a store that cannot be read is UNAVAILABLE with the reason and dashes, never zero; a win share
is only printed with its Wilson 95% interval (validationMath.wilsonInterval) and n; there is no overall
figure, because the rows are graded on different bases. Not built, and stated: this is not the single entry
basis and single expiry rule the review asked for (that needs a new grading rule, which this task excluded);
the two whale rows grade the same detections twice under different exits; the ML direction card and the
user's own trade log (CLV) are not rows (the first grades on read from a Schwab price fetch and stores no
outcome, the second is the user's trades, not emitted signals); the master alpha composite shares the MM
matrix log and its existing summary rounds its hit rates, so no win count is rebuilt from it. Unverified
from the sandbox: the route against a live database (no SQLite binary here); the count queries were checked
against the table definitions only.
Review of the signal record: MERGE-READY, eight should-fix items taken. (1) The 0DTE option ledger's 385 is a
per-bucket gate; the row summed five buckets against it and would have printed a pooled share the ledger
never computes. The row is now held to its largest bucket, and a share, when shown, is that bucket's own,
named, with its own n. (2) Whale follow-through "emitted" is the whale_follows row count when it can be
read (a failed hydration no longer reads as 0); the in-memory count is used, and labelled, only when the
table cannot be read. (3) computeEdgeStats runs once per assembly, not twice. (4) Scenario odds: the row
states which odds the graded days carried (two forecasters pooled) and calls its figure "top-pick hits".
(5) An unavailable source still states its own gate. (6) Rows that never show a win share (tracked
signals, Wiener, MM matrix) say what they are instead of counting down to a share; the hand-set 30 no
longer applies to them. (7) emitted = graded + open + excluded on every row; a part the source cannot
provide is unknown (a dash), not 0. (8) Concurrent requests on a cold cache share one assembly.
2026-11-17: DFI retired as a magnitude; the regime is keyed on the gamma zone (feat/retire-dfi-impl; audit
item M1, owner decision of 2026-11-16). The "Delta Flow Indicator" was (dDEX/dS) / |GEX| x 1e9 clamped to
[-5, 5]. The scale pinned it at the clamp, so it was always +5.00 or -5.00 when available: the sign of the
dealer delta-exposure (DEX) slope, which is close to the sign of net gamma. It was not a flow measure.
What changed:
(1) Payload. audit.dexSlopeSign = "positive" | "negative" | "flat" | "unavailable" (flat only at a slope of
exactly 0; unavailable with fewer than 3 curve points). The legacy fields stay for stored rows and older
clients: audit.dfi is the sign as +1 / -1 / 0, audit.dfiLabel is "POSITIVE SLOPE" / "NEGATIVE SLOPE" /
"FLAT" / "UNAVAILABLE", dfiState is unchanged. The 1e9 scale and the clamp are gone. New: audit.gammaFlip
(the zero-gamma spot) and audit.flipDistanceEM = (spot - gammaFlip) / 1-day expected move, signed, null
when either is missing. No database column renamed: model_recal.dfi now receives +1 / -1 / 0 (rows before
this date hold +5 / -5; lastRecal reads every row through its sign, and "since open" now says whether the
sign changed).
(2) Regime bucket (shared/gammaRegime.ts, used by realtimeTargets.detectRegime and regimePredictor).
Positive gamma ("y+") reads CHOP, negative gamma ("y-") reads TREND. STRONG when spot is at least
FLIP_DISTANCE_STRONG_EM = 0.5 one-day expected moves from the gamma flip, WEAK when closer or when the
flip or the expected move is missing. The 0.5 is one exported constant, hand-set, not fit to outcomes.
"y?" is GAMMA_UNKNOWN as before; an audit with no gamma zone at all is INPUTS_UNAVAILABLE. A missing DEX
slope no longer blocks the regime (it is not an input any more). NEUTRAL is no longer produced by the raw
classification (it stays a predictor candidate and keeps its weights).
  Before, for every live reading: outside the pocket (y-) TREND_STRONG, inside it (y+) CHOP_WEAK, always.
  After: y-, 0.5 EM or more from the flip TREND_STRONG, closer TREND_WEAK; y+, 0.5 EM or more from the
  flip CHOP_STRONG, closer CHOP_WEAK; no flip level: the WEAK bucket of the zone.
(3) regimePredictor. The DFI boundaries (1 / 2 / 3.5), the DFI slope per minute and the projected DFI are
removed (they could not move). Nothing replaces them: no flip-distance projection is made. The current
regime is carried forward with the other drivers' adjustments, and a driver note says so. (A first version
of this branch projected the flip distance from the slope of the last 6 spot samples; review showed a
2-point SPX move over 60 s turning TREND_WEAK into a "heavy chop" call that cleared the logging floor, so
it was dropped before merge.) The other drivers (VIX
change, pivot distance, charm zero, session time, flip rate, slope, vanna, VIX term, whale flow) are
unchanged. Response: drivers.dexSlopeSign and flipDistanceEM are new; drivers.dfi is the sign or null; drivers.dfiSlopePerMin is always null;
boundaryDistance and nextBoundary are deleted (nothing read them). No "DFI ... /min toward ..." note.
(4) computeScenarioProb. The DFI boost 0.10 x tanh(dfi / 3) is removed: with DFI pinned it was a constant
0.093 toward bull (positive slope) or bear (negative slope), a second count of the gamma term. The
heuristic split moves by up to about 10 points: in y+ with a positive slope bull 31.0 -> 22.2, bear 21.5
-> 27.8, base 47.5 -> 50.0; in y- with a negative slope bear 43.6 -> 33.8, bull 19.5 -> 27.0, base 36.9
-> 39.2 (no term or wall adjustment in either). Checked in the code: this split is the fallback only. In
buildAudit the implied (risk-neutral) odds overwrite it whenever the implied CDF exists, and
scenarioProbSource then reads "risk-neutral-implied"; the heuristic is shown and logged only as
"hand-set-heuristic".
(5) mmMatrix. The DFI tilt (pUp / pDown moved by min(6, |dfi| x 5), so a constant 6 points toward the
slope sign in all 25 cells before renormalisation) is removed, not replaced: the gamma regime is already
the row and the position against the gamma flip is already the column, so it only counted gamma twice.
(6) Display. ModelsPanel, RegimePredictPanel, the Discord daily card, the level-break alerts, the 0DTE
score reasons and the tab headline bullets no longer print "DFI +5.00" (or "+499") or BULLISH / BEARISH
for it. They show "DEX slope: positive / negative / flat / unavailable" as a secondary fact, with a note
that it is a sign only, and the flip distance in expected moves where the regime is explained. The
level-break alerts used to print "DFI +5 (NEUTRAL)" because their BULLISH threshold was 200.
Record breaks from this date (not like-for-like with earlier rows):
- regime calls (the outcome log, the regime snapshot that decorates flow alerts). The logged call is now
  always the current regime: a persistence baseline, graded on the TREND / CHOP family against the
  realised 20-minute move. Hit or miss depends only on the gamma sign, so the family-level grades are
  comparable across this date; only the by-suffix (STRONG / WEAK) tables are not, because the suffix now
  varies with the flip distance where it was constant within a gamma zone. The logging and grading code
  is unchanged. The panel, the headline and the driver notes now say "regime now" and describe the read
  and its drivers; they no longer use forecast, pinning or bullish / bearish wording.
- whale-alert conviction multiplier (server/edgeStats.ts regimeConvictionMultiplier): it matches
  regimeAtFire by exact string, so TREND_WEAK and CHOP_STRONG start with no history, and the existing
  TREND_STRONG / CHOP_WEAK history mixes the old definition (every y- / y+ reading) with the new one.
- the by-regime tables in edgeStats and orthogonality: the same mix of definitions under one label.
- the shadow particle filter: its observation is +1 / -1 from this date, where it was +5 / -5.
- intraday close targets (realtimeTargets blend, shown on the Discord card and read by the exit score in
  exitBrain): the blend weights follow the regime bucket, so y- near the flip now uses the TREND_WEAK
  weights and y+ far from it the CHOP_STRONG weights.
- MM predictions (data/mm-predictions): pUp / pDown no longer carry the 6-point tilt; the logged dfi
  field is +1 / -1 / 0, where it was +5 / -5.
- fallback scenario probabilities (calibration rows with probSource "hand-set-heuristic" only); rows
  with "risk-neutral-implied" are unchanged.
- model_recal.dfi: +1 / -1 / 0 from this date.
Left reading the legacy sign field, for the owner: (a) the 0DTE alert score (odteAlertEngine). Its
momentum gate and its 10 AM tilt use the sign only, so they are unchanged; the aligned-sign bonus
min(15, |dfi| / 30) falls from about 0.17 to about 0.03 points (it was written for a scale DFI never
had). The score is rounded before its 72 and 85 gates, so an aligned setup can lose one point at a
rounding boundary: it can miss an alert, never add one. The score is a graded series, so the arithmetic
was not changed here; only its reason text changed (it says the slope sign is aligned, without a number).
(b) the whale conviction history above: not re-keyed or reset. (c) the logged regime call is a
persistence call: keep grading it under regime_call or relabel it. (d) the
experimental particle filter (/api/experimental/particle-dfi): a shadow forecaster that feeds nothing; it
now observes +1 / -1 / 0 instead of +5 / -5. Keep or retire. Not changed: gamma, expected move, Wiener,
implied scenario odds, crypto. No threshold changed other than the one new constant.
Third review of the DFI retirement (copy only): the session driver notes named a window the clock was not
in (the late-session weight applies after the close and the early-session one before the open; the windows
are a quarter of the session, 97.5 minutes, not 1.5 hours): each note now says which case it is and prints
the minutes. The badge is "read strength" (top score scaled by sample quality), no longer the same label as
the headline's top score. "Pin pressure" is gone from the chart tab's headline bullet. The weights
themselves are unchanged.

2026-11-17: Crypto second look (feat/crypto-second-look; shared/secondLook.ts, version
second-look-2026.11.17-1). Live candidate readout read the same day (3,154 graded first signals): no set held
up. Newer half: structure only 59 of 197 wins, mean net -64.0%; two-sided tape 18 of 97, -67.7%; attention
8 of 44, -59.8%; past the first minutes 7 of 55, -69.9%; combined 28 priced (counts only). Median net -90% to
-100% for every set; top-10 holders unrecorded on all 3,154 rows. Conclusion: no ENTER rule is taken from the
first-signal record. Built instead: one more row per tracked coin, 30 to 90 minutes after its first logged
signal (time is the only trigger), verdict LOOK2 in crypto_signals, graded from its own cap by the existing
grader; excluded from desk counts, expectancy, signal list, replay sections 1 to 5, candidate sets and the
exit-plan book; read in replay section 6 (coverage of reads at the first signal vs the look, outcomes from the
look, the same coins from their first signal). Rule-book version unchanged (no verdict, score or grade moved).
Tests: tests/quant/crypto-second-look.test.ts (8); full suite 1157 pass, 4 known local failures.
Known limits: only coins still tracked get a row (the tracked list drops low scores first); unmeasurable
pools get no row and are counted per pool, not per coin; nothing is back-filled; the grader now carries up to
one extra open row per coin.
Next step: after 50 priced second looks exist, read section 6 and decide whether a later-state ENTER rule is
worth declaring (new rule-book version, reviewed, judged only on rows after it).
Review of the second look: HOLD, one must-fix taken: the "window passed without a row" counter was bumped by
every candidate instance, so a restart or a re-track counted old coins again (and on first deploy every
tracked coin older than 90 minutes). It now counts only a candidate tracked from its first signal on.
Should-fixes taken: the decision is made once, at the first refresh at or after the delay (a coin above the
target or unmeasurable then is not re-asked until it qualifies); no-row reasons are counted separately
(dropped or not refreshed, unmeasurable, at or above target), including coins evicted before the look; each
readout line shows counts only under 50 priced; the deployer-outcome query excludes LOOK2 explicitly; the
shared grader queue and the under-representation of graduates that change pool are stated in the caveats.
Not taken: a separate grader budget for second looks (disclosed instead); an engine-level test of
maybeSecondLook (wiring is pinned by source assertions and SQL tests). Suite: 1159 pass, 4 known failures.

2026-11-18: Crypto card order (feat/crypto-card-order; owner decision 2026-11-17: one top-to-bottom order per
coin). An open coin card now reads 1 Verdict, 2 Why, 3 Risk (kill flags, authorities, top-10, LP lock, bundle,
name and deployer history, Jupiter check, liquidity history and exit stress), 4 Exit plan (size and stops, then
the rule-book plan in the coin desk), 5 Record; then the AI prompt and FOMO link, the grid of readings, and a
collapsed "More detail" (pool structure and cost, candles, social attention, sources). Layout and labels: no
reading, rule, verdict or claim changed and nothing was removed. Added text: the verdict word in block 1, "no
reasons recorded for this read" when the reason list is empty, and the labels "5 · Record", "Readings" and the
toggle line. Review: MERGE-READY; taken: the toggle keeps its 44 px target up to the lg breakpoint, and the
order test no longer passes on a missing marker. Tests: tests/quant/crypto-card-order.test.ts
(4); suite 1163 pass, 4 known local failures. Not verified: rendered appearance (no local build in this
workspace; CI builds and runs the phone UX audit).
Next step: the per-coin crypto Alpha feed page.
2026-11-18: Crypto Watch fade (feat/crypto-watch-expiry; rule book 2026.11.18-1, watch.fade). Owner report:
the tab keeps listing meme coins with nothing behind them. Read live the same morning: Watch held three coins
1.3 to 1.6 days old ($24k to $110k cap), two at 0.5x and 0.7x volume acceleration with about $3k of hourly
volume, labelled "setup forming, waiting on flow confirmation". Cause: the forming branch needed only a score
of 50 and had no way to end. Now a row past its first hour whose acceleration was observed under 1x on each of
the last three refreshes is a PASS with code watch_faded (unread acceleration, fewer than three refreshes or an
unknown age never fades a row). ENTER, the score and every grade are unchanged; no new WATCH row is logged for
a faded coin. Tests: tests/quant/crypto-watch-fade.test.ts (5); suite 1164 pass, 4 known local failures.
Also found: the CI demo whale-flow check assumes a sample sweep by 09:45 ET, but sample sweep minutes are
uniform over the session (first one today at minute 80), so the check fails on some mornings; unrelated to
any change, to be fixed separately.
Known limits: the record still has no ENTER and the entry point is still the coin's first minutes; this only
stops dead coins being listed as forming.
Next step: move the listed universe to coins that have survived (new rule version, reviewed), using the
second-look record once it has 50 priced rows.
2026-11-18: Wiener map projected lines (feat/wiener-projected-lines; owner request: the map should project
price to the close with a line or several). The chart now draws three lines from now to the close, each with
its end price labelled: random walk centre (solid cyan; flat, because the model has zero drift), options chain
(solid amber; median of the chain's own settle distribution, drawn straight to it; not drawn when the
distribution is unreadable or a strike is priced out of line inside its body), dealer rules (dotted violet;
the existing heuristic path, now on by default and switchable). A "Projected close" block above the chart
lists the three end prices with the distance from the current price and what each is. No model, odds, level or
grade changed; the scorecard still grades only the random walk. Tests: tests/quant/wiener-projected-lines.test.ts
(3). Not verified: rendered appearance (no local build here).
Next step: the per-coin crypto Alpha feed page.
Review of the Wiener lines: HOLD, three must-fixes taken. (1) The chain line was suppressed only for a clipped
strike inside the body while the page's own comparison text says "median not read" for any clipped strike: now
the same rule, plus no line when half the distribution sits in an open tail. (2) The gap to the chain median was
described as a lean when it can be the chain's forward against an old index print: the forward part is now
named, a gap under half a strike is called not readable, and the chain line is drawn only in the live session
(the number is still listed outside it). (3) "Today's" wording on a next-session map. Also taken: no dealer line
when gamma was not priced; the chain line is dashed (only its end is data); dealer line pink, away from the
pin, flip and ORB colours; line width reset; heading "Centre of the close"; the logic moved to
shared/odteProjection.ts with behavioural tests (6).

2026-11-18: Crypto alpha brief (feat/crypto-alpha-brief; owner request, first asked 2026-11-16). A "Crypto
alpha brief" card sits under the tab's headline, open by default: six sections of plain sentences built by
shared/cryptoBrief.ts from the feed, health and record payloads the tab already loads (no new request, no
model). Market backdrop (desk risk and its reason, BTC/ETH/SOL against their 24 h average, perpetual funding
and open interest averaged over the venues read), what the news is talking about (terms in two or more
headlines and the tracked coins carrying them), on the desk now (each Enter and Watch with cap, liquidity, age,
volume pace, buy share and what it is waiting on), attention (Bluesky and pump.fun, labelled low grade; paid
boosts named), risk (hard kills, unread checks and flags per listed coin, the record's counts and rug rate),
and what was not read (late or failing collectors). A source that was not read gets a line saying so. Coin
lines jump to the coin's card. Tests: tests/quant/crypto-alpha-brief.test.ts (10). Not verified: rendered
appearance (no local build). Not in this version: a separate page per coin; sources the desk does not collect
yet (dev-wallet sells, curve progress, unique buyers).
Next step: move the listed universe to coins that have survived (new rule version, reviewed), using the
second-look record once it has 50 priced rows.
Review of the alpha brief: HOLD, seven must-fixes taken, each a sentence the data did not support. A stale
Kraken VWAP was compared against (now Kraken's own mid against its own VWAP, current reads only); a diverged
pair got a price (now "venues disagree, no reference price"); expired social counts were printed as this
hour's (now only a current read counts); Pass coins were links to cards that are not open (now only Enter and
Watch link); an empty news source was counted as unread; "no tracked coin matches" was false for hard-killed
or unserved coins; the rug rate had no n and ignored the no-data limit (now "rugged of graded", and no rate
while the no-data share is over the rule book's limit). Also taken: each average states its own venue count,
an asset with no venue read says so, context older than the feed is dated, lists are capped with the remainder
stated, unread authorities qualify "no hard kill", flags are counted once, the target cap and the no-data
limit are read from the rule book, and a failed feed request is stated. Left for the owner: the name
"alpha brief" (edge wording under the copy rule; asked for by that name), and whether the card should be
collapsed by default on phones. Tests: 13.

2026-11-18: Plain-word reads, first slice (feat/plain-reads; owner request: simplify the terms so a reader gets
the answer without thinking). shared/plainReads.ts: pure functions that turn a panel's numbers into one or two
ordinary sentences. Wired above every section of the Live Chain Audit on the Models tab (key levels, gamma by
expiry, term structure and skew, delta exposure, settlement odds, unusual volume, volatility premium,
second-order greeks) and above the VIX strip in the Models header, each marked "In plain words". The tables are
unchanged underneath. A reading that was not read says so. One accuracy catch built in: when Schwab's model
volatility is the same on every expiry (read live today: 29.0% on all of them) the line says it looks like a
default and the rich/cheap labels should not be relied on. Tests: tests/quant/plain-reads.test.ts (10). Not
verified: rendered appearance. Not yet covered: the rest of the Models tab (pivot ladder, scenario box,
market-maker matrix, cone, pivot projection), Signals, Heatseeker, Trade Desk, Regime, Edge Lab.
Next step: the same plain-word line on the remaining Models panels, then one "Today" block at the top.
Review of the plain-word reads: HOLD, five sentences wrong or unsupported, all corrected against
server/chainAudit.ts. The flip strike claimed a direction the server does not send (now "the running balance
changes side at X", no direction); a dealer score of 0 from unread deltas or open interest read as "balanced"
(now "not read"); walls were called the largest positions (they are the largest call and put gamma: now
"hedging pressure"); the volatility-premium line printed "0, 0 and 0" when Schwab's field mirrors the market
(now says there is no separate estimate); unusual volume read "none" with no open interest and hid the server's
20-row cap. Also taken: held open interest is stated on the lines that depend on it, the settlement line keeps
the server's ranking, the term-structure line says what it compares (nearest against farthest) and has a flat
case. Tests: 10.

2026-11-18 (evening): Plain-word reads, second slice (feat/plain-reads-2; owner: "the user can just get an
answer right away"). Seen on the live site first: the lines from #109 render, but several run to five
sentences, which is not an answer at a glance. Now every read is answer-first: one short sentence always
visible (26 words at most, pinned by test) with the fuller text behind a tap (client/src/components/
PlainRead.tsx, shared/plainReads.ts PlainRead {answer, detail}). The nine existing reads were converted. New
reads: the daily model box (what the model says hedging does here; flip and walls against price), the
market-maker matrix, the volatility-band backtest, the 10-session cone, the pivot projection, whale
follow-through (wins of closed positions after costs, with n), flow alerts, the Edge Lab whale headline (hits
of graded, with n) and the Heatseeker map. The Trade Desk map, the Regime panel and the Wiener map already
open with a plain sentence and were left as they are. No number, table or model changed. Tests:
tests/quant/plain-reads.test.ts (14).
Review of the answer-first reads (#110): HOLD, seven must-fixes taken, each against the code's definition. The
VIX answer read backwards whenever the level was "small" (term clause now stands alone); the cone is realised
volatility scaled by the VIX with untested coverage, not "recent volatility alone"; a whale "hit" is finishing
up 30% or more at expiry, not touching +30%; an empty whale window read "not read" (now the zero-count
sentence); the matrix move is VIX-implied times a hand-set multiplier, and its weights are nudged live; the
walls are the largest call level at or above and put level at or below the price; the Heatseeker read moved
inside the live view, where its description is true. Also taken: baseline rows named, the backtest read waits
for the server, flow alerts distinguish status loading, chain unread and last-session chain, held open
interest is marked on the short answer, "likely new positions", "buying each flagged whale contract".

2026-11-18 (evening): Today block (feat/today-block, stacked on the answer-first reads). Understood as: one
block at the very top with the plain read, the few levels that matter, and the projected path. The existing
Today card (spot, wall above, gamma flip, largest level below, from the 0DTE map) now opens with one plain
sentence (readToday: what the model says hedging does, and the move the straddle prices), closes with a small
projected path to the close (TodayPath: the Wiener map's three centres drawn over the random walk's 50% and
80% bands, sharing the map's request), and moved from inside the Signals tab to above the stock search, so it is
the first thing on the opening tab. A line the source does not stand behind is not drawn and says why. No
model, level or number changed. Tests: tests/quant/today-block.test.ts (5).
Review of the Today block (#111): HOLD, two must-fixes taken. The "largest hedging level above / below" is the
largest POSITIVE-gamma strike within 2% of the price (a bigger negative one can sit on the same side): the
sentence now names the sign and the window, and agrees with the tile when the pin fills an empty slot; and the
card had no gap before the stock search. Also taken: a closed session reads "on the next session's options, as
last read ... from the last price"; the read is scoped to the nearest expiry; the path names the forward part
of the options gap and labels a held chain "the last read"; loading, unavailable and drawn share one height;
the card polls only while its tab shows; the position bar is left off phones; the explanation sits behind a
tap; the chart geometry is a pure function with tests for degenerate inputs.

2026-11-18 (night): One set of odds and a scope line for levels (feat/one-set-of-levels, stacked on the Today
block). Understood as: the same level or the same three words must not show two different numbers without
saying why. Found by reading the code: the Models tab carried two sets of odds under the same names. The
header's BULL / BASE / BEAR (28 / 42 / 30 on 2026-11-18) are a close one expected move above, in between, or
one below the current price. The "BULL / BASE / BEAR region" numbers (0 / 27 / 73) are three price ranges
split halfway between the path targets; with the base path's target 248 points above the price, the "BEAR
region" was everything under 7,384, which held the current price, so an unchanged close counted as bear. Range
odds are now named by position (UPPER / MIDDLE / LOWER range), the range holding the price is marked, the
headline says "one expected move either way", and one note under the legend tells the two apart
(shared/scenarioRegions.ts). Levels: each panel now states which expiries it adds up (shared/levelScope.ts,
LevelScopeNote) on the Today card, the Trade Desk map, Models, the chain audit ladder and the pivot projection,
naming the Today card as the one for today's trading. No level, odds or model value changed: labels only.
Tests: tests/quant/one-set-of-levels.test.ts (6).


**Futures quotes on the level board (2026-11-19).** Seen live: ES and NQ read "unavailable: Schwab returned no
quote". The quotes reader only looked for an answer keyed exactly "/ES"; a root future may come back keyed by
the contract Schwab resolved it to (/ESZ26). The reader now accepts the root key or exactly one contract key of
that root (server/schwabFutures.ts), and when Schwab's answer names the symbol under errors.invalidSymbols the
board says so in Schwab's terms instead of the generic line. Not verified against live Schwab from the build
sandbox: if ES and NQ still read unavailable after this deploy, the board's reason line states which case it is
(unrecognised symbol, no entry, entry with no price, not connected, no answer), each reason belonging to that
read only, and the server logs once which keys came back. Futures are price-only on the board: no futures bars
are asked for, so a refusal cannot cool the price-history endpoint down for the SPX charts.
Tests: tests/quant/schwab-futures.test.ts (4), one more in desk-board.test.ts.


**Scoreboard (2026-11-19).** Second step of the "no improvement" diagnosis: one list of every graded record
the desk keeps, so "is it getting better" has a count for an answer. Rows: whale alerts (30 days), whale
contracts if bought (7 days), each setup rule and kind, each graded protocol (live), the protocol replay, the
0DTE morning map's settle ledger, regime calls. Each row carries the source's own counts and its own floor
(setups 100, protocols 30, settle ledger 50 via the new SETTLE_MIN_DAYS constant; whale and regime records set
none and say so); a replay is never at a floor; a record that fails to read is "not read", not zero. Nothing
is recomputed or combined, and no row says what to do with a flag. Collapsed to one sentence under the Today
block on Signals. shared/scoreboard.ts, server/scoreboard.ts, GET /api/scoreboard, ScoreboardCard.
Tests: tests/quant/scoreboard.test.ts (5).
**Protocol replay on past sessions (2026-11-19).** Why: the owner's complaint that months of fixes show no
improvement. Diagnosis given to the owner: fixes were judged by "is the panel correct and labelled", never by
a number that says whether what the desk flags mattered; every record is far below its floor (setups 3 of 100,
settle ledger 2 of 50, protocols 1 of 30) because each gains one session a day. First step: the price-only
rule (sweep under a level and reclaim) is replayed over past SPX sessions with the live evaluator and grader
(shared/protocolReplay.ts), minute by minute, seeing only completed bars. 1-minute bars are stored
(index_minute_bars) so the span grows past the ten sessions one Schwab request returns. Shown on the Protocols
card as "Replay on past sessions · not the live record", counts only, never merged into the live record;
limits are listed (bar-close price, no option landmarks, wall rule not replayable, arms not independent,
sessions before 2026-11-01 skipped because CPI/PCE are not loaded earlier). Route:
GET /api/desk/protocols/replay. Tests: tests/quant/protocol-replay.test.ts (5).
Next in this line: one scoreboard of everything the desk flags, then deeper levels below the price and
collapsing repeat level crossings.
**Board depth and joined crossings (2026-11-19).** Seen live on a day SPX fell 1.5%: the price was under every
prior-day, week and month level, so the bear case read "no further mapped level below" and SPY and QQQ showed
"below: none mapped"; VIX crossed one level three times in five minutes and each crossing was its own line.
Now: the board adds the 20-session high and low and the high and low of every daily bar read (labelled with
the real count, about 63 sessions) as a "range" group (shared/levelBoard.ts rangeLevels), and crossings of one
level by one ticker within 10 minutes of each other are shown as one line with the count, first time and last
direction (shared/protocols.ts joinHits); every crossing is still stored and counted.
Tests: tests/quant/board-depth.test.ts (5).

**Replay accepts an older copy of minute bars (2026-11-19).** Seen live after #119 deployed: "Replay
unavailable: newest 1-minute bars not fetched (ok, stale: self-throttle (100 requests/min))". The replay
refused any re-served copy, but minute bars of sessions that had finished when the copy was made do not
change. It now stores them, measures the forming-bar guard from when the payload was produced, and says in
its note that sessions after the copy are not in the replay yet. Open: the server sat at its own 100
requests-a-minute Schwab limit for several minutes after a deploy, after the close; what is spending that
budget has not been looked at.

**Level board keeps its daily bars across restarts (2026-11-19).** Seen live three times in one day: for
several minutes after each deploy the server is at its own Schwab limit (every engine warms its cache at
once), the in-memory cache is empty, and the level board shows "no daily bars: self-throttle; no cached Schwab
response" for every ticker. Completed daily bars do not change, so the board now keeps the bars of its last
good read per symbol (desk_daily_bars) and uses that copy when the source gives nothing, saying so in the
levels reason with the copy's time and why the fresh read failed; the existing prior-session and
read-before-close checks run on the copy as on any read. Not kept in the demo edition. The startup burst itself
is not reduced by this; that is still open. Also: scoreboard setup rows word the kind as the setup log does
("breakout below the put wall", not "breakout_below"). Tests: two added to tests/quant/desk-board.test.ts.
**Daily price history survives a restart (2026-11-19).** Measured live in the minute after a deploy: 100 of
100 Schwab requests used, all by the first page load (whale flow 20, macro 14 daily histories, regime 10 daily
histories, 36 not itemised); the in-memory cache is empty after a restart, so whatever loads last reads
"unavailable" (the level board, at one point the quotes). Two changes in the transport: (1) daily
price-history payloads are also written to SQLite (schwab_daily_cache, server/schwabCacheStore.ts) and put
back into the cache once after a restart with their real fetch time and original expiry, so the cache rules
treat them as if the process had not restarted (only copies read after the session settled are written; the
restored expiry is capped at the longest daily TTL); (2) with the market closed, a daily copy read after the
settle is served as the last-session copy, with no request, when at least half the per-minute limit is in use,
but only in the first ten minutes after a restart or while the copy is under two hours old, so sustained load
cannot hold one copy all night (schwabDataPolicy.serveSettledDailyUnderPressure; a forced refresh is never
short-circuited; it is served as an ordinary cache hit, not recorded as a degraded read). Whether Schwab's
daily bar is final at the settle is not verified, which is why the rule is bounded. Only daily bars are kept. Not addressed: the option-chain share of the startup load;
a restart during the session still refetches daily bars (today's bar moves). Diagnostics report how many
payloads were restored and how many reads the rule served. Tests: tests/quant/daily-bars-restart.test.ts (6).

**Level board: prior-day bar built from intraday when the daily feed lags (2026-11-19).** Seen live at 23:47
ET: every ticker read "the newest completed daily bar is 2026-11-18, not 2026-11-19", so the evening board for
the next session showed the day-before-yesterday's high, low and pivots. Schwab's daily history had not posted
the finished session. When the session before the board's has closed and its daily bar is missing, the board
now builds that bar from the session's own intraday bars (shared/levelBoard.ts dayBarFromIntraday: a whole
regular session only, first bar at 09:30, last bar ending at the close), once per ticker and session, and says
so in the levels reason, including that the last intraday close can differ slightly from the official close
(state partial). With no whole intraday session the older prior day stays with its existing reason. Also seen
live: the range levels are on the board ("20-session low", "66-session low"); on 2026-11-19 SPX closed under
its 66-session low, so "no further mapped level below" was a true statement, not a gap.
Tests: three added to tests/quant/desk-board.test.ts.

**Level record (2026-11-20).** Third step of the "no improvement" line: the board names levels but nothing
said what price has done at them. shared/levelRecord.ts counts, per level kind (prior-day high/low/close,
pivot, R1, S1, opening-range high/low, prior-week and prior-month high/low/close), what the index did at the
first touch in each stored past session: a 1-minute high or low 10 points back away before any 1-minute close
5 points through ("traded back"), that close first, the touch bar included ("closed through"), neither within
30 minutes, or not graded (a minute missing anywhere before the outcome, or too near the close). Levels at
one price are one touch with several names (once in the totals, once per row); a price that starts within 10
points of the index is not read as a touch and is counted apart. Hand-set numbers, versioned (LEVEL_RECORD_VERSION 2026.11.20-1). Uses only
bars before the session for the levels (the session's own daily bar cannot leak; week and month open are
left out). Shown on the Trade Desk under Protocols as one sentence with the by-level table, recent touches and
limits on tap; counts only, with the statement that a few neighbouring sessions are too few to read a tendency
from. Reads the stored 1-minute index bars the replay keeps. Route: GET /api/desk/level-record.
Tests: tests/quant/level-record.test.ts (8).

**Context log for option-level rules (2026-11-20).** The price-only rule can be replayed from stored bars; the
wall rule reads the option wall, tech against the market and VIX as they were, and none of that was stored,
so it could only ever gain one live session a day. At every evaluation in session (each minute) the protocol
engine now writes down what the rules were given (table desk_rule_context): the index price as the rules saw
it (null when its quote was not live), the option map's state, the board lines that hold an option landmark
with their merged key and price (the price the wall rule compares against, not the raw landmark), the gated
tech and VIX reads ("unknown" when a quote behind them was not live), the release-calendar fields and the
session clock, plus the raw day changes and quote states behind the gated reads. The row is built from the
same context object the evaluator received (shared/protocols.ts contextRow), written after the rules run and
in its own try, so a failed write cannot stop a rule. Nothing is replayed from it yet; the Protocols card
says how many checks and sessions exist and at how many a wall was on the board.
Tests: two added to tests/quant/protocols.test.ts.


**Old option-map landmarks cannot reach a rule through a merged line (2026-11-20).** Found by two reviews:
the engine kept landmarks from a non-current option map out of the rules by dropping lines whose group is
"options", but a merged line takes the group of its highest member, so "prior-day low + magnet below" passed
the filter (a stale magnet could feed the sweep rule and the crossings log), and "wall above + prior-day
high" with the wall on top was dropped whole (the prior-day high went unwatched). The board now also carries
the index lines merged without option landmarks (cases.levelsWithoutOptions), and the engine reads levels
through shared/protocols.ts boardLevelsForRules: every line with a current map, the option-free list
otherwise. Tests: two added to protocols.test.ts, one to desk-board.test.ts.
**Level board: what a day change is a change of (2026-11-20).** Seen live twice after midnight ET: "Market
closed, last prices: VIX +0.00% on the day: flat" though VIX had closed up nearly 16%. The quote feed starts a
new day at some point overnight (when is not known), after which the figure is the move since the last close,
not the last session's move. The clock cannot tell which, but the quote can: its previous close is the close
the change is measured from. shared/levelBoard.ts quoteChangeBasis compares it with the close of the last
finished session and the one before: session / last_session / since_close / unknown (neither close matches,
or one was not read). Each ticker carries its basis; the tech and VIX sentences name it ("in the last
session", "since the last close", or, when unknown, both possibilities); tech is compared only when QQQ and
SPY measure the same thing. Out of session the protocol conditions show tech and VIX as not read.
Tests: two in tests/quant/desk-board.test.ts.

**Tech against the market is not compared across two different moves (2026-11-20).** Seen live at 01:58 ET,
minutes after the change-basis work deployed: QQQ still carried the last session's move (-2.19%) while SPY's
feed had started a new day (-0.11% since the last close), and the board read "tech lagging by 2.08 percentage
points" from the two. techRead now takes each side's basis and compares only when both are the same known
basis; otherwise the read is "not compared", naming what each figure is, with state unknown.

**Daily playbook describes the day on levels inside its reach (2026-11-20).** Owner report, with SPY at 709:
the scenarios named a break of 775 or 700, a target of 775, a reward/risk of 14.67, and "chase the break".
Cause: the playbook's walls are the strikes with the largest estimated dealer gamma over every expiry in the
chain window, which on an index ETF are big round strikes many percent away. The scenario section of
server/playbook.ts is rewritten:
- playbookDayBounds: with VIX, a wall on its own side and within 1.5 VIX-implied one-sigma daily moves
  (spot x VIX / 100 / sqrt(252)) is used; otherwise the nearest of Camarilla H4 / classic R1 (above) or L4 / S1
  (below) inside that reach; otherwise one sigma. Without VIX: the nearest of those pivots; with no pivot the
  wall is kept and marked far, and the card says the day's reach is not known.
- Three scenarios in every gamma regime, each a condition and what lies beyond: inside the two levels, a
  15-minute close above the upper, a 15-minute close below the lower. Every level carries its name. The
  order is hand-set from the gamma sign and the bias, not a probability. No entries or verbs of action
  ("chase", "fade", "expect", "roll to", "trade the", "wait for" are pinned out by a test over every regime).
- The gamma levels that are not scenario levels are listed with side, distance and reason (beyond the reach,
  on the other side of the price, or further than the nearest pivot); the gamma flip is included, and a far
  flip is no longer called "unavailable".
- The one-sigma daily move is stated as an implied figure, not a forecast.
- Key levels keep the walls' own names; the news playbook is given the walls it names.
Tests: tests/quant/playbook-day-levels.test.ts (8).

**Level record: one yardstick both ways (2026-11-20, version 2026.11.20-2).** Why: version -1 counted
"traded back" on a 10-point wick and "closed through" on a 5-point close, two different distances and two
different measures, so the 6 to 27 split it showed could not be read as held against broke. Now both outcomes
are a 1-minute close 10 points from the level (back on the side the index came from, or beyond it), whichever
comes first, the touch bar's own close included either way; a wick alone counts for neither. The record is
recomputed from the stored minute bars under the new version, so nothing from version -1 is mixed in. Card
column and sentence now say "closed back". Files: shared/levelRecord.ts, server/levelRecord.ts (limits),
LevelRecordCard.tsx. Tests: tests/quant/level-record.test.ts.
**An old 0DTE read is no longer shown as today's (2026-11-20).** Why: the owner pasted a map reading "exp
2026-11-19, chain 1 d ago" under a "today" heading with a countdown. A browser tab in the background stops
polling and a device that slept wakes with the read it last held; nothing compared the read's own time with
the clock. shared/odteFreshness.ts (forwardFreshness): a read is out of date when it arrived more than 5
minutes ago (five missed 60 s polls; measured from the receipt time on the device's own clock, so a device
clock that runs fast cannot make a new read look old) or carries no time. A recent read on an expired chain,
or a rest-of-today read on another day's expiry, is a separate state ("not this session's chain"). OdteForward.tsx then shows "0DTE Wiener map · out of date" with the reason and
draws no ranges, odds or countdown; TodayPath.tsx draws nothing and gives the reason. Both read again when the
tab comes back into view (refetchOnWindowFocus, staleTime 30 s) and the map re-reads once per 15 s clock check
while its read is old. Server: today's-expiry check in server/odteForward.ts now compares the expiry date with
today's ET date instead of the days-to-expiry number the chain carried when fetched (a cached chain keeps the
old number); tested with a chain whose numbers are a day behind. Tests: tests/quant/odte-freshness.test.ts (11).
**ES and NQ levels from the quote's own day fields (2026-11-20).** Why: the futures showed a price and "price
only". Futures bars are still not asked for (the price-history endpoint is not known to serve a root future,
and a refusal cools it down for SPX too). Instead the board shows what the futures quote itself carries, with
no extra request and nothing derived: previous close, and the open, high and low of the trading day the feed
is counting (shared/levelBoard.ts quoteDayLevels; NormalizedQuote gains dayOpen/dayHigh/dayLow from Schwab's
openPrice/highPrice/lowPrice, REST path). A high and low that do not contain the quote's own last price or
open are left out. The labels do not say "so far": out of hours the same fields describe a finished day. The futures' level state is never "ok": it is "partial" with the reason that there are no
prior-day high and low, pivots, week, month or range levels, or "unavailable" when the quote carries none of
the fields. Unverified until seen live: which of these fields Schwab's futures quote actually fills.
Tests: tests/quant/desk-board.test.ts.
**Whale record: how it is spread over days, shown above the new alerts (2026-11-20).** Why: the whale win
count swings with single days (positions flagged together move together), and the figure gave no way to see
that. shared/whaleDays.ts (daySpread, daySpreadAnswer) counts the scored whale positions by the ET day each was
FLAGGED (entry.detectedAt; not the close day, which piles onto Fridays by the expiry calendar and whose stamp
can be late after a restart) and says how many days the figure rests on. A day is named only when it alone
holds more than half of the positions, or more than half of the wins with at least 3 wins; an even split names
no day. getPerformanceSnapshot returns it (daySpread) over exactly the scored set of the overall row,
/api/whales/performance passes it on, and the Whale Flow panel shows it under the performance sentence with
per-day counts. The Performance section now sits above Fresh Whales; a failed performance read now shows as
failed instead of as "no closed positions"; switching 7d/30d keeps the last figures until the new ones arrive.
Nothing is reweighted or removed. Tests: tests/quant/whale-days.test.ts (6).
**"Feed not verified: Schwab 401" explained in settings (2026-11-20).** What the code shows: the stream
sign-in needs GET trader/v1/userPreference, and Schwab answers 401. The code takes that to mean the developer
app lacks the "Accounts and Trading Production" product (server/schwab.ts getStreamerInfo); Schwab's own
response body has not been inspected, and an expired sign-in gives the same 401. REST market data is
unaffected; the stream retries every 30 minutes. Off without the stream: trade-level buy/sell side
(leeReadyOfi), streamed option flow (flow.ts), block prints (tickerScan), streamed option marks (odteAuditDb).
If the product is the cause, only the app's owner can add it at developer.schwab.com (Schwab reviews it). The settings line cut the reason off at 220px and read as
a fault. It now reads "Quotes: Read by request, streaming off" with the cause and who can change it in full
underneath (shared/streamFeed.ts, moved out of SchwabSettings.tsx so the wording is tested). Other stream
failures keep "Feed not verified" with their own reason, and the note shows only while the stream is in the
refused state now (the server keeps the last error text after a later sign-in). Tests:
tests/quant/stream-feed-label.test.ts (5).

**Half days: calculations that assumed a 390-minute session (2026-11-20).** Found in a sweep of hard-coded
session lengths and an independent review; the next half day is 2026-11-27 (13:00 close). Now read from the
exchange calendar (shared/exchangeCalendar.ts sessionLengthAt): realtimeTargets' fraction and minutes left and
its candle filter (at noon on a half day it said 62% of the session was left; 29% is); regimePredictor's
session fraction and its "minutes to the close" note; exitBrain's and /api/edge/hazard's minutes left for the
0DTE delta estimate (240 at noon instead of 60); the hazard walk itself (hazardEngine minutesLeft: on a half
day each historical path is cut at today's close instead of running to 16:00); odteAlertEngine's remaining
sigma for its opening band (minutes to the real close over 390, the same number as before on a full day) and
its end-of-day window (last half hour before the real close); signalTracker's auto-expiry (the real close of
the expiry day, not 16:00). Full-day behaviour is unchanged in each. Kept on a full session's clock on
purpose: tickerScan's volume pace (today's volume against a 20-day average of full sessions) and the
252 x 390 annualisation. Not changed: odteAlertEngine's time-of-day score windows (13:30 to 15:30) never
apply on a half day, a 5-point term. Also: the straddle route discounted at its own 4.5% while every other
panel uses FLIP_RATE (5%); it now uses FLIP_RATE. Tests: tests/quant/half-day-session.test.ts (6).
**Alert bell: the desk's own logs, announced in the app, nothing to configure (2026-11-20).** Why: the only
alerts were Discord cards, which need webhook addresses set on the server; inside the app nothing announced
anything. The desk already logs, once a minute in session, every board level a ticker crosses and every arm of
the owner's rules. shared/alerts.ts (buildAlerts) turns those two logs into one newest-first list; GET
/api/alerts serves it from storage only (protocolEngine.getLoggedEvents: no rule evaluation, no market read,
so the poll costs no Schwab request); AlertBell.tsx in the header shows an unread count, lists the items, and
announces new rule arms and SPX/VIX crossings as a toast, plus a browser notification when the tab is in the
background if the user allowed one (asked from a button, never on load). SPY/QQQ/ES/NQ crossings are listed,
not announced (they repeat the index). WHAT IS NEW is decided by storage row ids (the arm's id, the id of the
newest crossing in a joined line: joinHits now carries lastId), never by a line's first time or "from before"
mark, which move as the 300-row read window slides; one level is announced at most once per 30 minutes; the
first read after opening announces nothing. The panel is drawn through a portal (outside the header's layer)
and placed by alertPanelPlace so it stays on the screen at every width (it was 40 px off the left edge on phones). To keep every header control at full tap size on phones, the "?" method
link is hidden below the sm width and linked from Settings on every size. States: failed read, not watching,
last check failed, outside the session, are each said. Limits: alerts cover only what the level watch logs; a
phone with the app closed gets nothing (no push service). Tests: tests/quant/alerts.test.ts (7).
**Chart levels no longer wait for typing (2026-11-20).** Why: the owner's rule is that nothing but the Schwab
sign-in should need plugging in. "Your chart levels" on the Trade Desk showed nothing until prices were typed;
it is now "Chart levels against the chain" and checks the level board's own bar levels for the index (prior
day, pivots, week, month, ranges, today's open and opening range) against the 0DTE map automatically, each
with the board's name for it. It reads cases.levelsWithoutOptions, the board's list merged without option
landmarks: on the full list a merged line takes the group of its highest member, so a group filter both lets
a landmark through and drops a bar level (shared/levelConfluence.ts boardSource, boardChartLevels). The
board's own state is said in the card: not read, read failed (levels held from the read before), levels for
another session, marked incomplete with the board's reason; a board that was not read is never shown as a
board with no levels. Levels more than 2% from the price are counted, not checked (the map has no strikes
there). The query has the level board's key and timing, so on the Trade Desk the two share one read. Typed
levels still work and are listed separately. Left as they are, on purpose: the ticker scan (a default symbol
would add up to five Schwab requests to every app open, on the tab that loads first, into the startup burst),
Seasonality research (an outside feed), the meme-token lookup (needs a token address), the position sizer
(needs the user's own trade). Tests: tests/quant/auto-defaults.test.ts (9).

**Whale panel read as someone new to options (2026-11-20).** First tab of the tab-by-tab pass. Found on the
live Signals tab: the panel's labels (CONFLUX, NEW STRIKE, vol/OI, volSE, burn, the gate line "$2.5M • 15x •
1-3DTE • AT_ASK") were explained nowhere, and every tracked SPX row repeated "index option: exchange fees not
configured (set INDEX_OPTION_FEE_PER_CONTRACT); dollar P&L unavailable" (45 times in one group). Now: a closed
"What the words on this panel mean" section at the top of the panel (shared/whaleWords.ts), each sentence
checked against the code that produces the thing it names. What that check corrected, worth knowing about the
panel itself: premium is an ESTIMATE (volume before the first scan at that scan's mid, later volume at the
last trade price), not dollars paid; "ask side" is an estimate from scan intervals labelled by their last
trade, not a statement about buyers; vol/OI cannot tell opening from closing trades; a UOA cluster is repeat
qualifying SCANS of quotes, and the list shows clusters at half their threshold; CLOSED means the mark fell to
about zero, not a sale; W/L and burn on the Whale row are ask-in bid-out after fees while other rows are mid
to mid; BULLISH/BEARISH follow the contract type only while the gate requires the ask side. Also found, NOT
fixed: "volume since flagged" is session volume now minus session volume at the flag, so after the flag day it
reads low or zero (Schwab's day volume restarts); the label now says so. "volSE" reads "volume since
flagged"; the index-fee note is said once per tracked group and rows (open and closed) keep a short form. The
fee itself is still not set (Schwab adds exchange fees for index options; no default is assumed), so 34 index
positions stay out of the whale record. Tests: tests/quant/whale-words.test.ts (7).

**Volume since a flag is carried across sessions (2026-11-20).** Found while fact-checking the whale glossary:
volumeSinceEntry was "session volume now minus session volume at the flag", and Schwab's option volume
restarts each session, so from the day after the flag it read low or zero for a contract that kept trading
(most positions live two or three days). shared/volumeSince.ts (nextVolumeState) keeps a running sum, keyed
on the TIME of each read: an increase within a session is added; a lower reading in the same session adds
nothing and keeps the higher baseline; the first read on a later ET date DURING that day's regular session
starts a new session and all of its volume is new, whether below or above the previous total (deciding "new
session" by "lower than before" lost a whole session's total when the first read came late); a read on a
later date outside the regular session (before the open, weekend, holiday) is ignored; a read stamped on an
earlier date is ignored; and when the contract's own last trade (tradeTimeMs, the newer of the chain's and
the stream's) is on an earlier date than the read, nothing has traded in it today, so the reading is not
counted and a new session starts at zero (this holds whether or not Schwab zeroes volume before the first
trade of the day, which is unverified). The live state carries volumeDay (rows from older builds take it from
lastUpdateAt). Usually a floor: a session never read is not counted. NOT verified against the live feed and
not a floor: if a source still serves the previous session's total, stamped in today's session, after
today's own count was read, with no last-trade time or one from today, it is counted again (a test pins this
as a known limit). Existing positions
continue from their stored count. lastVolumeBumpAt follows the same count. Tests:
tests/quant/volume-since.test.ts (9).

**Signals tab, two more plain-reading fixes (2026-11-20).** (1) The projected-path line read "options chain not
readable: the mids' masses sum to 1.465, not 1: 47% had to be renormalised (limit 5%); not one consistent
distribution". The rule is unchanged; the reason now reads "the option prices are out of line with each other:
making them into one distribution for the settle took a correction of 47% of the total (readings below zero
set to zero, or an end of the range cut to its bounds), and this read accepts at most 5%"
(shared/impliedClose.ts renormalisedReason). A first rewording said the prices "add up to 147% instead of
100%", which is false: unclipped, the strike-by-strike masses of any chain sum to exactly one, and the whole
distance from one is what the clips did (a test pins the identity). (2) A tracked whale group opened to every
row (45 SPX rows on the tab that loads first); it now opens to its first 8 (hot and newest first, as the
group already sorts) with "showing 8 of 45 (3 sold rows are below): show all". Counts and the group average
still use every position. Not capped: the fresh-whales groups and the closed archive (collapsed by default).
Tests: tests/quant/signals-plain.test.ts (3).

**Outlook tab: levels, expiries, implied range and events on one page (2026-11-21).** Why: the owner compared
the terminal with a friend's single-screen map and asked for a cleaner format. The pieces already existed,
spread over eleven tabs; nothing merged them. The Outlook tab (second tab) computes nothing new about the
market (shared/outlook.ts, client Outlook.tsx): (1) every mapped SPX level in one list, highest first, with
its name, the tool it came from and its distance from the price (level board levels incl. option landmarks,
max pain of the three nearest expiries, the JPM collar while its strikes are live); (2) one time axis from
today to the last expiry in the 60-day chain the Chain Audit already reads, with the range option prices
imply to each expiry (spot x ATM IV x sqrt(T), one standard deviation, labelled priced-in, not a forecast),
the nearest levels as lines, events as marks and each expiry as a bar sized by its share of open interest;
(3) a table of expiries (share of open interest in the chain read, max pain, implied move); (4) dated
windows (this week, the next two, then by month) each saying what is scheduled, the largest expiry and the
implied range. New on the server: the chain audit result carries `expiries` (expirySummary: per-expiry
open interest, share, max pain, ATM IV, sigma), computed from contracts already in memory, no extra request.
The page reads /api/chain-audit (same key and request as the Chain Audit panel), /api/desk/board,
/api/vol-calendar and /api/jpm-collar, only while its tab is showing. Honest states: a failed read is never an
empty list; a chain with no open interest shows shares and max pain as n/a; levels not drawn are counted.
Board levels carry a true source (boardOutlookLevels): bar levels come from cases.levelsWithoutOptions, and
option-map levels are listed only while the board says its option map is current (otherwise they are left
out with the board's reason); a line that joins a landmark and a bar level says so. A last-session chain and
held open interest are labelled; the route now reports how many days of expiries it actually read (dteRead:
60, or 14 when the long read failed) and the page says so; every share is printed with its contract count;
chart labels are pushed apart so they do not overprint.
NOT in it: a path or scenario lines (the friend's dashed lines read as forecasts and nothing grades them),
anything beyond the 60 days of chain read, a VIX futures curve (not read at all), and the CURRENT JPM collar:
the strikes on file expired and the collar live to 2026-12-31 was never entered for want of a reputable
source, so the page says so instead of drawing it. Tests: tests/quant/outlook.test.ts (12).
**Rules-written text that gave instructions or claimed positioning, rewritten as description (2026-11-21).**
Found in a sweep of shipped strings for advice words. (1) News tab, ALPHA card: when no model key is set
(the normal state here) the card shows the rules-based brief from server/alphaEngine.ts. Its "TRADE
IMPLICATIONS" section told the reader to tighten stops, consider SPY put spreads, keep size light, range-trade
and pair-trade, all from keyword matches on headlines; the watch list ended with hard-coded "key levels" (10Y
4.20/4.50, VIX 15/18/22). The section is now "WHAT THE RULES COUNTED" (counts of scored headlines by tag and
category, `ruleCounts`), the hard-coded levels are gone, the "watch list" is removed (it re-listed up to three headlines whose title contained fed, cpi, earnings and the like, "FedEx" included, under their publish time, as if they were upcoming events), the table column is "Rule score", the card's own description no longer says an AI agent ranks by market impact, and the caveat says the scores are hand-set, not
graded, and that a tag is a keyword match. shared/alphaBrief.ts already stripped that section before handing
the brief to a model; the reader got it unstripped. (2) Edge Lab, skew panel (server/skewEngine.ts): the notes
said "sellers favored", "buyers favored", "melt-up positioning or single-name FOMO", "crash premium priced".
They now state the term-structure relation and the risk reversal in vol points with the expiry it was read at
(`riskReversalNote` in shared/vol.ts); the tile no longer says "~30d" (the engine falls back to the first
expiry when none is near 30 days); the panel's footer and the skew description handed to a model lost "fear", "panic", "greed", "market expects" and "extremes mean-revert". No number changed. Tests: tests/quant/descriptive-rules-text.test.ts (3).
**"Today" is New York's date; day counts and session dates fixed (2026-11-21).** Found in a sweep for dates
taken from the server's clock zone. (1) The event calendar's days-away count (server/volCalendar.ts) compared
noon UTC on the event date with LOCAL midnight today; on a UTC server that is always half a day more and the
half rounded up, so an event today read "1 day away" and every count was one too many. It now counts
calendar days between two dates, and "today" is New York's date. (2) From 7 or 8 PM New York time the UTC
date is already tomorrow. Three places took today's date from UTC: the earnings calendar
(server/earnings.ts, today's after-the-close reporters dropped from the list for the rest of the evening),
the per-ticker calendar (server/tickerCalendar.ts) and the date in the master-alpha packet. All use
etDate(now). (3) The playbook's "today's catalysts" list (server/routes.ts) was ALWAYS empty, at any hour:
it filtered calendar events on a `date` field they do not carry (an event has `when` in epoch seconds,
`title`, `whenLabel`). It now reads the event's own time on New York's date (shared/playbookEvents.ts).
This switches on a Trade Desk card that had never drawn, so the card was rewritten before it could: it
used to pair each release with a direction under green BULL and red BEAR boxes ("Hot print", "Weak jobs
(recession fear)", "Risk-on reaction"), which nothing here has measured. It now lists the day's
HIGH-importance releases (kinds ECON and FED, one line per release: rows that share the calendar's family key are one
line, the rows of one rate decision are one line, minutes and speeches keep their own titles; at most 4;
when the list is empty and the BLS, BEA or Nasdaq release calendar failed, the card says the
day's releases are not known; a failed Treasury auction read or one failed Nasdaq day does not trigger it) and states the call wall and put wall once, each with its signed distance, as context. (4) The model horizon labels (daily, weekly, monthly, quarterly) were
built on the server clock's date while the chain pricing for the same horizons was on New York's; in the
evening the labels were a day ahead, and on monthly OPEX evening a month. They moved to
server/horizonDates.ts with the clock as an argument and are tested to agree with horizonTargetIso.
(5) The ten-day cone (server/multiDayProjection.ts) dated its bands by counting weekdays from the UTC day,
so a band landed on Thanksgiving and every other holiday; it now walks the exchange calendar's sessions
from the bar the cone starts from (band n is n sessions from that bar's close; before the open band 1 is
today; the bar's date is read twelve hours after its midnight stamp, as server/dayChange.ts does). Checked and left: date helpers that format a date already built at noon UTC, and FRED/news id
strings. Also fixed on the way: the calendar's family classifier (server/sources/parse.ts) read "ADP Nonfarm
Employment Change" and "Nonfarm Productivity" as the jobs report, and the merge then dropped both rows
as its duplicates; ADP is now its own row and productivity its own family. Known and not in this change:
the computed CPI and jobs rows are graded MED, so they do not reach the releases card when the official
read fails (the card then says the calendar was not fully read); server/econWeek.ts buckets events by UTC day; Heatseeker's expiry
quick picks and Trade Desk's isOpexToday use the browser's date and ignore holidays; tickerCalendar's
MACRO_2026 list ends 2026-07-29. Tests: tests/quant/ny-dates.test.ts (8), run under UTC, New York and
Tokyo server clocks.

**Outlook tab: fewer words, same facts (2026-11-21).** Owner's rule: every line has to be useful and clear to
read. Seen live on its first render, the tab said the same caveat five times and listed 28 expiries, most of
them under 1% of the open interest. Now: each dated window is two or three labelled lines (Events, Largest
expiry, Implied range by a date) and the "not a forecast" note is said once under them; a window with no
event and no expiry is not drawn; the expiry table opens on the nearest expiry and those holding 2% or more
of the open interest read (as printed, after rounding) plus the largest, with one button for the rest (the count hidden is stated); captions are shorter. The partial-strike-read warning on max pain is kept, shown only when the read is partial.
No number or state changed. shared/outlook.ts `windowLines`, `windowHasContent`, `mainExpiryRows`.
**Jobs report dates come from the BLS schedule (2026-11-21).** Seen on the Outlook tab's first live render:
"Jan Jobs Report (NFP) Jan 1", a holiday. server/volCalendar.ts put the jobs report on every first Friday.
The BLS schedule (bls.gov/schedule/news_release/empsit.htm, read 2026-11-21) has it on Jan 8, 2027 and on
Oct 8, 2027 (the rule had Jan 1 and Oct 1); the other listed dates are first Fridays. The rule also placed the report's expected move and its alert-gate
actions (SUPPRESS_VRP_GATE, ANNOTATE_WHALE_EVENT_DAY) on a day with no release. `NFP_DATES` now lists the
official dates from 2026-11-06 to 2027-12-03, with the same stale and end-of-list warnings as FOMC and CPI;
past the list nothing is invented. In server/news.ts the row's source reads "BLS schedule (hardcoded copy)"
and the calendar notes lost their direction claims ("Hot read = bond selloff + risk-off; cool = rally",
"Largest single-day vol catalyst", "dealer hedging unwinds", "Historically the highest-volume day").
server/econWeek.ts still estimates its own synthetic jobs chip by the first-Friday rule (labelled an
estimate there). Test: tests/quant/ny-dates.test.ts.

**News keyword rules: a move word needs a market next to it (2026-11-21).** Seen live on the ALPHA card:
"Croatians rally in Zagreb demanding justice..." was scored 4/10 and tagged Bullish (the bare word "rally"),
and the feed's topic chips marked a tennis result as EARNINGS (the bare word "beat"). server/alphaEngine.ts
`moveNearMarket`: an up word (rally, surge, soar, jump) or a down word (correction, plunge, crash, rout,
tumble, slump, slide; sink for shares and indexes only) counts when a market word is within 5 words of it in
the same clause; a clause ends at ; : , a sentence end, or as/while/after/but/though/despite/amid. It works on
words, not a character regex, so it runs in linear time on any text (a first regex version could be made to
run for 35 seconds). Market words: stocks, shares, the named indexes, futures, Wall Street, chipmakers,
market/index (not the housing or job market, market share, the dollar or a price index), gold, silver,
copper, oil, crude, bitcoin, ether, crypto. Yields, bonds and the dollar are deliberately NOT market words:
"yields jump" would be tagged Bullish with the wrong sign; so "Bond rally deepens" is untagged, as is "DAX
slumps". "tech" counts only directly before a move word or a share word. A crash beside site, app, plane, car, tanker or
exchange is not a price. "bear market" and "sell-off" still stand alone; the bare "rip" is gone. The
vocabulary also grew (jump, tumble, slump, slide, plural and past forms), so some headlines are tagged for
the first time ("Bitcoin crashes below 60,000", "Oil jumps 4%"). Known and left: "Farmers rally at Wall
Street protest" still matches; the QUALIFIERS list still adds bearish votes for a bare "crash". server/news.ts
EARNINGS topic: phrases ("beats ... estimates", "beats on revenue", "third-quarter results", "profit falls"),
not the bare verbs, and not when the word before the verb is a macro one ("CPI tops forecasts", "Jobs report
beats expectations"). Still open: the
headline feed itself carries many non-market stories (advice columns, sports) under "Market-relevant
headlines". Tests: tests/quant/news-keywords.test.ts (4).

**News feed: a quote page is not a headline; the header no longer claims a filter (2026-11-21).** Seen live:
the ALPHA brief's top-scored "headline" was "Tesla Inc (TSLA.O) | Stock Price & Latest News - Reuters", 8/10,
a quote page the Google News search feed returns beside stories. server/sources/merge.ts `isIndexPage` drops
such titles at intake (not counted as undated): the quote-page forms with a ticker in brackets, and a
title made only of section names ("Business News | Today's International Headlines | Reuters"). A story that
starts with such a phrase is kept. The News tab's top line and explainer said "Market-relevant headlines" and
"Filter: SPX-relevant..."; no such filter exists (160 of 200 stories were topic OTHER, with advice columns and
sports among them). They now say what the feed is (tagged by topic, not filtered); CFTC is no longer listed as a source read
for headlines (its feed is off). Not done: hiding OTHER by default (owner's choice).

**Daily playbook: a wall out of one day's range is not a one-day path (2026-11-22).** Reported by the owner
from the Edge Lab on a phone: SPY 697.48, "BULL · SQUEEZE HIGHER, 19% wt, target 775.00 - 788.76". The
playbook (server/dailyPlaybook.ts) sizes everything for ONE session (its sigma is a one-day move from VIX,
13.76 here) but ties its up and down paths to the call wall and put wall, which come from gamma across every
expiry read and can sit anywhere. After the month's fall the call wall was 77.5 points above the price, 5.6
one-day moves; the put wall 22.5 below, 1.6. The up path was drawn anyway, with a target and a weight. Now
(shared/playbookReach.ts): a wall more than 2 one-day moves from the price is not a path. The card says how
far the wall is in points and one-day moves and why no path is drawn from it; no weight, trigger or target is
shown for it. Its weight is NOT moved to another path (a first version did, which made the middle path read
"100% wt" when both walls were far): the rule weights stay as set and the wing's share is simply not
assigned. The Daily Playbook chart draws no band, mid line or trigger line for it and no health pill; the
Edge Lab verdict takes no vote from the playbook while a wing is out of range (the comparison would be decided
by how far a wall is); the headline names the heaviest path that is drawn; the middle path's condition no
longer speaks of a break of the far wall; the email follows. The Edge Lab header now says the
card is for one day and that the weights are rule tilts, not measured odds (they start at 30/40/30 and are
nudged by gamma sign, VIX curve, composite score and price against the flip; nothing has graded them).
Also: the "daily model" target was dated on the calendar day ("SUN NOV 22"); on a weekend or holiday it is now the next
session (server/horizonDates.ts). Known gap: on a trading day outside regular hours the pricing already uses
the following session's expiry while the label says today. NOT changed, still open on this card: the
remaining instruction-style wording ("Targets", "trigger", "cascading sells", "last line", BULL/BEAR), and
whether the walls for a one-day card should come from near expiries only. Tests:
tests/quant/playbook-reach.test.ts (5), using the reported numbers.

**Regime bounce list: the liquidity cut is real now (2026-11-23).** The owner asked why the list picks thin
stocks. server/underperformers.ts documented "30d avg dollar volume > $200M", but the list's bars carried no
volume: the figure was price x 1,000,000 and the cut was never applied. Now server/sector-web.ts keeps each
bar's volume, `avgDollarVolume` is the mean of close x volume over the last 30 sessions (unknown below 20
sessions with volume), and the bounce list drops names under $200M a day or with no volume read, counting
both in the note. The table shows the figure. While the session is open today's partial bar is left out of the
average. The empty state used to say "all leaders holding up" even when
every name was excluded for being below its 20- and 50-day averages; it now says how many names were read,
how many are down, and why none is listed (shared/bounceList.ts), or that nothing was read. NOT changed: the
ranking is by how unusual the day's drop is for that stock (favours quiet names), and the list still skips
the index and ETFs. Tests: tests/quant/bounce-liquidity.test.ts (3).

**Stored daily bars are completed sessions (2026-11-24, fix plan package 1, part 1).** Two defects in both
bar refreshers (`regime.ts`, `stockBarsCache.ts`): a fetch made while the session was open stored that day's
bar at the mid-session price, and from the next day the store "had" the date so the price stayed as the
close; and a fetch that answered without the newest session counted as done until the next 6-hour pass.
Now `server/dailyBarsSettled.ts`: a bar is stored only for a session closed at least 20 minutes
(`settledThrough`), a symbol is current only when a post-close fetch returned that session (table
`daily_bars_mark`), an answer without it is "behind" (kept, reported, retried after 20 minutes), and rows
dated after the settled session are removed on store. Schwab's daily history without an end time stops at
the previous business day's close, so from the close to midnight ET the finished session was missing (seen
live 2026-11-23 evening: newest bar still Friday); the two bar stores now send a fixed end time on that
evening (`settledEndDateMs`). Other daily-history callers are unchanged and still lag on that evening. The first run after deploy re-reads every symbol once
(no marks yet), which repairs frozen partial bars. Cross-asset rows carry `barDate` and `stale`; the matrix
names no pattern when SPY, TLT, HYG or UUP stop before the last completed session ("not read: bars not
current") and reads completed sessions only. The Edge Lab briefing does not count SPY's weekly change from
stale bars and says so; both tables say "Closes through <date>" and the column is "close", not "last".
After review: settled rows are judged at the time the vendor produced the answer (a cached mid-session copy
served after the close is "behind", an old copy after a failed refresh is a failed read), a lagging answer
does not delete stored sessions or move the mark back, retries skip the request cache, breadth uses the
same settled session, the Edge Lab summaries treat every "not read" label as not read, and UUP and TIP
(cross-asset legs nothing fetched) are in the stock bar list. Second review: overlapping refreshes share
one request per symbol, only a second ask for the same session skips the request cache, the stock bar pass
runs every 15 minutes (no request when nothing is due) so the evening close is not up to 6 hours late, and
the Edge Lab "not read" text gives the right reason for bars that stop early.
Not changed: the five-vote verdict itself (package 3), the Models tab's starting price (next part).
Tests: `tests/quant/settled-bars.test.ts`.

**Why a symbol's bars are not current (2026-11-24).** Seen live after the settled-bars deploy: SPY, XLE and
XLC stayed at 2026-11-20 through two regime reads while UUP corrected on its retry, and the warning gave no
cause. `refreshSettledDailyBars` now returns `why` per symbol (old copy served and the vendor layer's reason,
the answer's own time and newest bar, or the wait until the next ask) and the Regime warning prints it.
Diagnostic only: no change to what is stored.

**Operating framework (2026-11-24).** The owner's standing framework is `docs/OPERATING_FRAMEWORK.md`: the
reader (can buy a call, does not know the Greeks), nine steps per request, tab order Signals to Crypto, one
checklist per tab, and four checks (scope, code review, acceptance, owner). Direction, levels and entry/exit
points are now allowed on screen when they come from stated rules and carry their record. `AGENTS.md`
points to it first. Work proceeds one tab at a time, starting with Signals.
**Signals S0: quick wins (2026-11-24, framework tab 1).** Plan and scope check in `docs/tabs/SIGNALS.md`.
Times on the flow alerts, unusual-flow panel, flow panel and the server-built flow chart labels are
h:mm AM/PM in New York (`shared/etTime.ts`); three of them had used the viewer's own time zone. After the
close the top card's chip reads last session instead of STALE. The trade-level row says the live trade feed
is switched off for the app instead of "stream not connected". On a computer, 10px and 11px labels render at
13px. Not changed: other tabs' 24-hour strings (done in their turn). Tests: `tests/quant/et-time.test.ts`.

**Signals S2 part 1: unusual volume per contract with a five-minute build (2026-11-24).** The flow alert
"Unusual call volume at 7185 — 48,000 contracts vs 623 OI" was computed in the browser per strike across
every expiry within 7 days, so it could be several contracts, and only while the tab was open. Now:
`shared/contractBuild.ts` turns successive chain reads into volume per five-minute step per contract (OCC
symbol), `server/contractVolume.ts` records it from every fresh chain `getOptionChain` receives (observer
in `schwab.ts`; no request of its own; table `contract_vol_5m`, contracts from 250 day volume, about 20
calendar days kept) and serves `/api/flow/contract-alerts`: contracts whose own day volume is at least 3
times their own open interest and at least 500, with the steps, the dollar amount since the first read and
a plain sentence (still building, steady, slowing, one burst, quiet). `ContractBuildList` shows them at the
top of the flow alerts; the per-strike unusual-volume rows are removed. Limits shown on screen: steps are as
fine as the gap between reads, volume before the first read has no timing, a chain total has no buy/sell
side. History starts at deploy. Tests: `tests/quant/contract-build.test.ts`.

**The page is revalidated on every load (2026-11-24).** Seen live after #158 and #159 deployed: the server
was already serving the new script, but the browser kept an old copy of the page (which names the script
files), so the old app kept showing until the address was changed. `index.html` had no cache header.
`server/static.ts` now sends `no-cache` for the page and any unhashed file and a one-year immutable header
for hashed files under `assets/`. The owner had been adding `?r=5` to the address to get round this.
Tests: `tests/quant/page-cache.test.ts`.
**Signals S1a: the top read in plain words with an if-then path (2026-11-24).** `shared/todayPlan.ts` turns
the nearest-expiry map already on the Today card into: what is happening ("Bigger swings are the setup...",
"Smaller swings..."), the priced move as points and a range, and steps of the form "If SPX gets back above
7,224, swings should calm down, because..." with the next level each way. Tile labels are "ceiling above",
"turning point", "floor below"; "% of map" reads "% of nearby option positions". The model's own wording
stays under "more". The rules are stated at the top of the file. No week levels yet and no record for
option levels yet (the level record counts calendar levels). Tests: `tests/quant/today-plan.test.ts`.

**Signals S1b: the week's levels on the top card (2026-11-24).** `buildOdteForward(symbol, now, deps, pick)`
with pick "week" reads the last unsettled expiry of the nearest expiry's week (`pickExpiryKey`,
`weekDteWindow`, `weekLastTradingDay`); `/api/odte/map?expiry=week` composes it with `composeOdteMap`, the
same rules as the nearest-expiry map, and does not write the ledger. `TodayWeek` shows the week's priced
move, ceiling, turning point, floor and steps, or one line when the week's last expiry is the nearest one.
Only the strike exposures, flip, straddle and landmarks of that response are used; its path, minutes-to-close
and session volatility still describe the next close. Tests: `tests/quant/today-week.test.ts`.

**Chart labels that printed over each other; seasonality days as dates (2026-11-24, owner screenshots).**
`shared/chartLabels.ts` gains `labelLanes` (labels closer than a label's width take different lanes),
`levelLabelVertical` (a label at the bottom edge sits above its line) and `tradingDayToDateLabel`.
Heatseeker Greek profile: level names along the top are stacked in lanes above the plot and the price label
is one of them ("DOWNSIDE"/"DN VOMMA", "ZOMMA"/"VANNA"/"CHARM" had overprinted). Trade Desk price charts:
"Prev" moves to the right edge when it is beside a labelled pivot ("PP"/"Prev" had overprinted). Models
path chart: a level at the bottom edge is labelled above its line ("DN VOMMA" had printed over "OPEN").
Seasonality tooltips read "around Fri, Jul 17 (this year's calendar) · trading day 137 of 252" instead of
"Day 137". Known mismatch left for the Regime tab's turn: the server's buy/sell window dates
(`seasonality.ts` `dayOfYearToDate`) spread the same count over 365 days from 2025, so they can differ from
the tooltip by a few days; one mapping is needed. The other tabs'
charts have not been checked yet. Tests: `tests/quant/chart-labels-spacing.test.ts`.

**Label sweep at desktop width (2026-11-25, live, 1440px).** #165 seen live: Heatseeker's twelve level names
sit in three rows with no overlap (measured from the rendered text boxes and a screenshot); Trade Desk's six
charts have no overlapping text. A text-box overlap check was then run on every tab's visible charts:
Signals, Outlook, Chart, Trade Desk clean; Models had three ("PREV 7,237" over "CW 7,238" on the tape chart,
"OPEN" over the lowest price tick on the path chart, the pivot card's caption over "putWall · 7000.00");
Regime's correlation map had company names showing through its legend. Fixed here: `labelNudges` fans out
right-edge labels on the tape chart, the path chart's time labels sit lower, the caption moved beside
"today", the legend is opaque. Not checked: charts that need a click or a search to appear (seasonality,
Edge Lab panels, News, Crypto had no chart on first view), and text drawn over lines rather than over text.

**Master fix list (2026-11-25).** `docs/MASTER_FIX_LIST.md`: 14 shared fixes and 87 tab fixes with status,
the order of work, 9 owner decisions and 14 checks that need a live session, from a fresh look at all
twelve tabs at 1,440px before the open plus the earlier reviews. It is the working list for the framework
and is updated as checks come back. Found on that look: before the open the top card's chip reads "OK" on
ten-hour-old data; the read went from "bigger-swing side" to "calmer side" overnight with no new option
data while the strip said "dealers short gamma"; Trade Desk has 36 input boxes and 45 24-hour times.

**Signals batch before the open (2026-11-25).** Master list X9, S4 (part), S5, C4. Before the open the top
card's chip read "OK" on ten-hour-old option data: `TodayCard` and `ChartLevelsCard` now map the pre-open
state to "last session", and `todayPlan` ends "Market not open yet: these are levels for today, from option
data read Nov 24, 4:54 PM ET" (the after-close sentence carries the date too). The projected-path card is
off the top card (a link to Heatseeker's map remains); `TodayPath.tsx` is no longer mounted there. A
ceiling below the turning point, or a floor above it, gets one plain line. "Why levels differ" stays until
the other tabs read the shared source. Tests updated in `today-plan`, `today-block`, `et-time`.
**The strip above the tabs in plain words (2026-11-25, master list X4, part of X6).** The strip read
"Volatility expansion — VIX backwardation (26.7/28.3/25.5) + dealers short gamma", "NET GEX -16%", "RULE
TIER: HIGH". `shared/stripRead.ts` turns the same state and inputs into a plain label ("Stress rising"), one
sentence naming the three inputs, and two facts; the rule that produced the label is in the tooltip. It
says it counts SPX options out to 30 days, a different set from the top card's (today's expiry), which is
why "leaning with moves" there can sit beside "calmer side" on the card. The server's six fixed-rule states
are unchanged (X3). `client/src/lib/asOf.ts`: every "read at" note is now Eastern time, no leading zero
(it had used the viewer's time zone). Tests: `tests/quant/strip-read.test.ts`.
**Option map held while the market is shut and the data is unchanged (2026-11-25, master list X2).** On one
option read the top card's levels slid through the evening and the read flipped sides overnight, because the
model is re-priced with the time left to expiry on every request. `server/odteMapHold.ts`: outside the
regular session `/api/odte/map` (both the nearest and the week view) serves the first map computed on a
given set of data (expiry, price, at-the-money straddle, open interest by strike) until that data changes or
the session opens; only the model-derived levels (landmarks, side, strike exposures, zones) are held; the session, data state, times, gap, priced range and ladders are always current, and an unpriced or stale map is never kept. In memory only, at most 24 views.
Unexplained and to watch: the priced move read 81 then 86 on what the chip called one read.
Tests: `tests/quant/hold-levels.test.ts`.

**Contract list: same-day contracts get their own rule (2026-11-25, seen live at noon).** With real data the
list showed 40 rows, all expiring today near the price: a same-day contract nearly always trades several
times its open interest, so "3 times open interest" flagged ordinary activity. Now a contract that expires
today is listed as unusual only for a burst (`burstOf`: one five-minute step at least 5 times the median of
its other steps and at least 1,000 contracts), and the busiest same-day contracts are shown in their own
list, "Expiring today: where the activity is", which says it is activity, not anything unusual. Later
expiries keep the open-interest rule. Also confirmed live: Schwab's day volume had reset by the open.
**Hand-set tallies shown as tallies (2026-11-25, master list E1 and T1 in part).** Edge Lab's briefing badge
read "STRONG BEAR · score 75/100" for five fixed yes/no rules. The badge now reads "Rule tally leans down"
(or up, mixed, not enough inputs) with no score, and the line reads "Rule tally: 3 of 5 inputs lean down, 0
lean up (3 of 5 inputs counted) · ...". Trade Desk's squeeze card no longer shows "intensity 63/100 ·
NEUTRAL · 0-2 sessions (imminent)"; it says it is a hand-set tally, not odds. Three trigger lines that
claimed what dealers or positioning will do are reworded. The rules themselves are unchanged: removing or
replacing them is still open. Tests: `tests/quant/demo-labels.test.ts`.
## 2026-11-25: Models in plain words (first pass, M3)

The Models side panel, its header lines and the chart's level tags no longer use the Greek names: turning
point (was gamma zero), strongest pin (dominant magnet), thin zone (extreme vacuum), upside and downside
target (pivots), volatility flip, time-decay flip, flip zone, far level above and below (the largest
far strike, either sign, so no "acceleration" claim), faster above (moved to the resistance block), shelf below. The
close-range heading says whether the odds are priced by options or hand-set. Target odds read "closes at or
above the target 23% · touches it at some point 41%", and the reason a touch figure is withheld is in plain
words (`server/impliedScenario.ts`). "MAIN PIVOT" is kept because it falls back to the strongest pin when
there is no turning point. Not done: the cards below the main chart. The purpose line (0DTE, weekly swings,
longer-term forecast) is now in `docs/OPERATING_FRAMEWORK.md` section 1.

## 2026-11-25 afternoon: times, names, and what was seen live

Seen live at noon and 1 PM ET (session open): the contract list holds real rows and Schwab's day volume
resets by the open (L1 pass); the "open interest is not posted" line shows (L2); the top card reads live
("OK · Schwab 27s") (L3); #171 (same-day burst rule and "Expiring today: where the activity is"), #172
(Edge Lab "Rule tally leans down", Trade Desk squeeze line) and #173 (Models names) are on screen.

Built this afternoon: #174 every clock time through `shared/etTime.ts` (Eastern, "1:07 PM ET"; the helper
takes an ISO string; a test forbids `hour12: false`, `hourCycle: "h23"` and bare `toLocaleString()` on a
date under `client/src`). #175 `shared/plainLevelName.ts`: stored labels keep their keys, the reader sees
ceiling above / floor below / turning point / top and bottom of the priced move; one pass, so a rule never
rewrites another rule's output; Outlook, the Trade Desk board, log, record and option-map card, Edge Lab
tiles (hand-typed weekly targets are named "your ..."), Models path sentences and backtest names. The
Models chain audit is closed by default behind "For options specialists".

Working-copy note: `seq.sh` moves a branch in the merge worktree; a second worktree that has the same
branch checked out then shows the pre-merge files as staged changes. They are not work: check with
`git diff --cached --quiet <last pushed commit>` and restore. Leave the working tree detached while a merge
job runs.

Still open and not started: the shared source for the other tabs (X1), one regime label (X3), the record
for option levels (X7, needs the owner's scoring rule), page furniture (X10), seasonality dates (X13),
inputs (X14), and most tab items for Chart, Heatseeker, Regime, News and Crypto. Alpha email still prints
"STRONG BEAR · 75%" (`server/alphaEmailComposer.ts`).

## 2026-11-25 evening: nine merges, shared levels for Models

Merged today: #171 to #180. Seen live: #171, #172, #173, #174 with #179 (no 24-hour time left on Trade Desk
or Models), #175 (Outlook has none of the old level names; Edge Lab shows no empty tiles), #178 (baseline
note once). Not yet seen live: #176 (seasonality dates; the panel is collapsed), #177 (Alpha email, next
send), #180.

#180 `server/sharedLevels.ts`: for SPX the daily model reads ceiling, floor and turning point from the Today
option map and the weekly model from This week, composed and held with the route's own slots. The side of
the turning point (`gammaZone`) comes from the same map. The monthly model keeps its own. Kept on the
model's own definitions on purpose, so graded tallies never mix two: `horizon.own = { levels, audit }`,
read by every consumer in `server/discordScheduler.ts`, by the recalibration row, and rebuilt in the models
route on top of the enriched audit (`ownAuditOver`, `ownPivotFields`). Five review passes; defects found and
fixed: gamma zone contradicting the shared flip, untrue scope notes, alerts mixing definitions, alerts losing
enriched inputs, the wick pivot built from the shared flip.

Seen live and to watch: right after a deploy the Trade Desk board said the fresh daily-bar read failed for
five symbols ("self-throttle (100 requests/min)") and used the kept copy. A restart plus tab-by-tab reading
may be the cause; check again on a settled server before calling it a defect.

Next: see #180 live beside the Signals card; Heatseeker and Chart names (X5); the single regime label (X3);
page furniture (X10); inputs (X14).

## 2026-11-29: open interest is the one gamma weighting on the option map

Owner approved 2026-11-25 and again 2026-11-29 ("do what is best"). `buildOdteForward` with no weight mode
serves open interest alone; `buildOdteForwardWith(..., "hybrid")` is the old blend, used for the named
"including the session's trading" line on both Signals cards and as the fallback when fewer than 10
contracts carry open interest (`weightFallback: "open_interest_not_posted"`, said on the card).

Evidence, read off the card's own data line (#187) on Sunday 2026-11-29: "open interest 438K · the last
session's volume 0". Schwab resets volume after the session, so the blend moved levels with no change in
positions; that is the likely cause of the ceiling going 7,200 -> 7,300 on the evening of 2026-11-25, which
#186 (pricing clock) did not explain.

Schwab reconnect, 2026-11-29: the refresh token expired (seven days). The owner could not complete the
sign-in inside the Claude app's browser panel: it reused the tab, Batcave reloaded, and the panel's new login
link no longer matched the callback. Completed in Safari. Master list X17.

Not changed: the Killbox still chooses between open interest, volume or both; Heatseeker's own walls are a
different measure and are named as such (#188).

## 2026-11-30 (overnight): one turning point on Heatseeker, the option-level record, the SPX/SPY ratio

Owner away; instruction "do what is best ... give them accurate info". Each change reviewed independently
and merged after CI; each seen on the live site unless marked.

Seen live:
- #190 (build a88a7254): the Signals card shows "index last priced" and "option quotes fetched" as two
  times; the whale list is closed behind its record; News hides uncategorised headlines by default.
- #191 (a88a7254): Heatseeker prices on the option map's clock (`pricingClockAt`). Turning point 7,293 on
  both tabs; it was 7,350 against 7,298 on 2026-11-29.
- #192 (3cba171e): `sharedTurningPointFor` in `server/sharedLevels.ts`; `/api/heatseeker` adds
  `sharedTurningPoint` for `$SPX` expiries within 8 days (kept 60 s per expiry); the header reads "Turning
  point 7292 · same as the Signals card (Today)". `totals.zeroGamma` is unchanged for the trade environment.
- #193 (fcd897ef): Edge Lab names the scope of its key levels (SPY, all expiries to 45 days; on the SPX
  path, SPY levels converted at the live ratio).
- #194 (fcd897ef): the option-level record. `gradeFirstTouch` in `shared/levelRecord.ts` is the one scoring
  rule for both records; `shared/optionLevelRecord.ts` scores each morning plan (`odte_map_days.first_json`)
  from the first whole minute after it was taken; `GET /api/odte/level-record`; `OptionLevelRecordLine` on
  the top card. Days on the earlier weighting are counted apart.

First counts (earlier weighting, 8 sessions 2026-11-09 to 2026-11-27, 2 more not readable): ceiling reached
5, held 0, broke 4, 1 not graded; turning point reached 2, held 0, broke 2; floor not reached. Reviewer's
reading: the rule is symmetric and does not lean to "broke", but the sample does. A ceiling is reached only
on days that rose to it, the level graded is the morning's and can have moved, the pin counts as the ceiling
on days it stood in, and positive- and negative-gamma touches are mixed. Seven touches from one stretch of
time is not a rate. #198 puts that on the card.

Reviewed, merging at the time of writing (not yet seen live): #195 pivot chart summary line in whole words;
#196 SPX pivot option levels at the live SPX/SPY ratio, never a fixed 10, with the reason stated when they
are missing; #197 the playbook and quarterly trajectory on the same paired ratio (`liveSpxOverSpy`,
`shared/indexRatio.ts`); #198 the record says on how many days each level was named or already at the
price, lists each touch, and carries a caution while touches are fewer than 20.

Open after tonight: the record split by gamma sign at the touch; the record beside the other option-level
reads (X7); Edge Lab onto the shared SPX source (E2); Models header shorthand (M16); Models chart tag
overlap (M11); the TickerOutlookCard on Chart still prints level codes raw (its walls come from a different
source, so the 45-day names must not be copied without checking); the pivot "(N sources)" count is one low;
Killbox weighting; the Schwab request budget (X16) and reconnect (X17).

To check at the Monday open: #189 with real volume; the pre-open badge; the 8:00 AM pricing-clock step; the
first session of the record on open interest alone.

## 2026-11-30 (overnight, part two): pivot chart, Models header, Schwab reconnect

Seen live:
- #195 and #196 (build dee9ba22): the pivot summary line in whole words; SPX pivot option levels at the
  live SPX/SPY ratio (`shared/indexRatio.ts`, `pairedSpxOverSpy`: both last prices in the session, otherwise
  the index's last with SPY's regular-session last). Floor 7,314.32 where the fixed x10 gave 7,300.00.
- #200 (8976ff93; replaces #197, which conflicted after #196 was squash-merged): `liveSpxOverSpy()` in
  `server/routes.ts` feeds the pivot route, the quarterly trajectory and the playbook snapshot provider
  (`snap.spxOverSpy`). Edge Lab's SPY levels read 740 / 730 / 732.86 after it.
- #198 (8976ff93): the option-level record says per level on how many days it was named, already at the
  price, reached and not reached; lists every touch; carries a caution under 20 touches. Earlier weighting,
  8 sessions: ceiling named 7, reached 5 (0 held, 4 broke, 1 not graded), not reached 2; floor named 3,
  already at the price 2, not reached 1; turning point named 8, already at the price 2, reached 2 (0 held,
  2 broke), not reached 4. All seven touches were from below.
- #201 (b8206050): a put wall above the chart's price is named "45-day put level" (the wall is picked below
  the SPY price when the chain was read; SPY at 731.30 after hours against an index close of 7,297 put it
  above the chart price). The route passes its turning point once. Correction recorded: the "x2" count was
  never inflated by the copy; it counts other sources only.
- #202 (8c853eb2): Models header shorthand in plain words. Three of the first labels were untrue and were
  corrected in review (the yellow band is turning point to time-decay flip, not a zone round the turning
  point; the time-decay figure is a change in dealer delta, whose hedge is the opposite sign; "calmer" was
  an outcome with no record, replaced by the mechanism).
- #203 (7c83742e): the Schwab login link survives a reload of the tab (`shared/loginLinkKeep.ts`). Security
  review: the link holds client id, redirect address and state only; no server check changed; the callback
  and its code are never stored.

Merged, not yet seen live at the time of writing: #204 (Chart tab outlook card names).

Observed and not a defect: the morning card named a floor on 3 of 8 mornings. The floor is the largest
calming strike within 2% below the price; on the other mornings there was none and the card said so.

Observed, to watch: minutes after a deploy Edge Lab read "Not read in this run: ceiling above, floor below"
and had them a minute later; the settings dialog showed 72 of 100 Schwab requests used in the minute after a
restart with one tab open (X16).

Scheduled: pre-open checks at 8:06 AM ET and in-session checks at 9:42 AM ET.

## 2026-12-01 (overnight): the visual pass, first round

Owner, 2026-11-30 evening: the tabs are too long and too wordy; audit the AI Outlook's calculations; do
not stop until the list and the visual pass are complete. Plan and measurements: `docs/MASTER_FIX_LIST.md`
section 8 (8.1a holds the after-measurements).

Merged and seen live unless noted (build 1459f3e7 at 2:41 AM ET):

- #206, #215, #224: Outlook map. Two lines each way, levels within 0.1% joined; names in a list beside the
  picture; one sentence above it (`shared/outlook.ts outlookSentence`).
- #208: AI Outlook audit (`server/outlookVerdictMath.ts`). Positioning is not scored; the lean needs a
  scored headline; no invented fallback levels; rule-based text only.
- #209, #217, #221: Trade Desk. `QuickDetails startClosed` sections (closed sections do not mount); the
  board is one row per ticker with `boardNotes` saying each shared caveat once; the play maker form stays
  mounted but starts collapsed with its three reads disabled until opened. 4,973 words to 373.
- #211, #220: ML lab states (not running; could not be read). The Python service is not installed on
  Railway: owner decision.
- #212: Signals and Models sections. `startTrackedSignalRefresh` (server): expiry every minute, marks every
  five minutes in session with an in-flight guard. A terminal signal with no mark is unscored.
- #213, #222: Heatseeker and Regime sections; both strike grids scroll in a 70vh box that opens on the
  price row once per symbol; the thermal readout sits outside the scroll box.
- #214: News grouped by topic (`shared/newsGroups.ts`), three per topic.
- #216: `odte_map_days.first_alt_json`: the other gamma measure read within ten minutes of the morning map;
  `buildOptionLevelComparison` grades the same days from the later of the two reads. Not seen yet: the
  first comparison needs a session.
- #219: Models shorthand in plain words; regime rows say what the rule checks.
- #225: stylesheet floor of 24 px for buttons, tabs and selects from 1024 px (X20).
- #226 (was #218): Crypto sections closed; the brief keeps its headline.
- #210: CI whale-flow check passes on a drift day when the rejections say so.

In the merge run at the time of writing: #229 (Today card: steps right after the levels; notes one tap
away; `shared/levelNotes.ts` decides what must stay on the card), #230 (Models: legend, hand-set table
and odds note open on request), #228 (off-exchange levels, below).

Off-exchange levels (#228, owner request 2026-12-01): Schwab's stock quote names the last trade with a
venue code (`quote.lastMICId`). `server/offExchangeStore.ts` keeps that trade from every fresh REST stock
quote during the regular session (table `sampled_prints`, 35 days) and `shared/offExchange.ts` adds up the
trades reported through FINRA's facilities (FINN, FINC, FINY, XADF) by price. A card on the Chart tab
shows the top three for any stock or ETF; a ticker opened there joins a watch list read in one batched
REST request every 30 s in the session. It is a sample of the tape (one trade per read) and says so.
NOT YET VERIFIED LIVE: which codes Schwab sends in `lastMICId`, and whether `lastSize` is shares or round
lots. Check both on the first session after it merges before trusting a dollar figure.

Process notes: tests for a change go in their own file (several changes appending to
`tests/quant/quick-view.test.ts` collided at merge, #218 and #223/#227 had to be rebuilt). Never
`checkout -B` in one worktree a branch another worktree has checked out. The browser pane needs a fresh
address (`?v=timestamp`) to load a new build; a plain reload kept the old script.

Owed: the pre-open (8:00 AM step) and opening checks for 2026-12-01, which need the owner's Mac awake.
Owner decisions open: a paid options-flow and dark pool feed or Schwab only; the ML Python service; the
look of the mock-ups; the control-room kit (Windows PC or not).

## 2026-12-01 (2:45 to 6:05 AM ET): the one-ticker desk

Owner, 1:43 AM: per-ticker screens like his friend's (gamma heat map, active flow, dark pool levels), and work
out dark pool levels ourselves. Merged and seen live on build f3800a0c:

- #228: `server/offExchangeStore.ts`, `shared/offExchange.ts`, `GET /api/offexchange/levels`. Every fresh REST
  stock quote records its last trade once (regular session only); trades whose `lastMICId` is FINN, FINC,
  FINY or XADF are added up by price step. A watch list (40 tickers, 7 days) is read in one batched REST
  request every 30 s in session (`getQuotes(list, { restOnly: true })`, so streamed tickers are sampled too).
- #232, #233: `shared/tickerHeatmap.ts`, `TickerHeatmapCard.tsx`: the thermal endpoint's grid trimmed to 36
  strikes and six expiries; a cell is the net of calls and puts; walls only on their own strike; opens on the
  price row.
- #234: `TickerDesk.tsx` (one ticker box, kept on the device), `TickerFlowCard.tsx` + `shared/tickerFlow.ts`
  (rows from `/api/flow/unusual`; `tickerSpelling` gives all three cards one spelling: `$SPX`, `BRK/B`).
- #235: `ChartPanel.tsx` chart first, `chart-context` closed section; the desk follows `activeChart` (last
  value kept at module level because the tab unmounts; `hasListedOptions` excludes by format only).
- #229, #230: Today card and Models view trims (`shared/levelNotes.ts` decides what stays on the card).

Measured live at 5:58 AM ET: Signals 996 words / 2.8 screens; Models 1,318 / 4.4; Chart 1,130 / 4.9;
Trade Desk 373 / 1.4; Heatseeker 1,488 / 2.1; Regime 878 / 4.3; Crypto 326 / 1.6; News 509 / 2.3.

Not verified until a session: `lastMICId` values and `lastSize` units (off-exchange levels); the flow card
with live volume; the two-measure morning record; the request count in session. Reminders are set for
8:05 and 9:42 AM ET and need the owner's Mac awake. No merges between 9:20 and 10:00 AM ET unless urgent.

Review findings worth keeping: a hook on the REST quote path misses every streamed ticker; after-hours trades
all report through the FINRA facilities; a heat-map cell is a net, not "call open interest"; a component
inside a tab loses its refs when the tab closes; exclude symbols by format, never by name (SOL, BTC and ETH
are listed tickers).

## 2026-12-01 (6:05 to 10:10 AM ET): wording, the lean record, and the SPX level check

Owner, 9:04 to 9:07 AM ET: the SPX 0DTE levels must be calculated correctly and offered on Signals as a
levels sheet; dark pools status.

Merged and seen live: #237 (chart strip words, `shared/chartBannerWords.ts`), #238 (lean record,
`shared/outlookRecord.ts`, `server/outlookRecordStore.ts`, table `outlook_leans`), #239 (chart price note,
`shared/chartPriceNote.ts`), #240 (`boardScopeLine`). Queued after 10:00 AM: #241 (`shared/edgeAlerts.ts`),
#242 (`shared/odteLevelCheck.ts`, `levelRecheck` on the forward, `levelCheck` on the map, held with the
landmarks), #243 (`shared/levelSheet.ts`, Today card columns).

Verified at the open (9:43 AM ET): off-exchange trades arrive under venue code XADF and sizes are shares
(SPY 24 of 54 sampled trades off exchange). The lean record wrote its first row. The two-measure morning
record logged today both ways.

Review findings worth keeping: a card's spot can be minutes old or a bar close, so a record needs its own
fresh, in-session price; a daily bar is only a close if it was fetched after the close settled, and the
fetch time must be the response's own; a weekly bar's stamp is not the day its close is from; the nearest
gamma sign change can run either way, so "above is calm" is not guaranteed; VIX9D above VIX is bigger
day-to-day swings, not a bigger total move; a check that copies the first calculation's picking rules
cannot catch a mistake in those rules, and must say so; a near tie must be judged on the checker's own
numbers and only among strikes that qualify.

Not verified: the level check on a live chain (after #242 deploys); the request count in session.
Next: merge #241 to #243 one at a time and read each live; then V21 (VIX line first).

## 2026-12-01 (10:10 AM to 2:05 PM ET): the SPX sheet

Merged and seen live: #241 (alert strip), #246 (sample sweeps and the smoke check's calendar case), #242
(`shared/odteLevelCheck.ts`: five live reads, all match), #243 (`shared/levelSheet.ts`), #245
(`shared/vixLine.ts`), #247 and #249 (`shared/todayCalendar.ts`, `TodayCalendarLines.tsx`), #248
(`shared/morningSheet.ts`, `morningLevelsOf` in `server/odteMapLedger.ts`, `morning` and `todaySoFar` on the
nearest `/api/odte/map` reply, `todayPath` with high and low). Queued: #250 (`server/sources/nasdaqClock.ts`).

First morning sheet: taken 9:35 AM ET at SPX 7,373: ceiling 7,400, floor 7,360, turning point 7,335.

Review findings worth keeping: a bar that starts before a map exists holds trading from before the level,
so "reached" counts whole bars that start after it and says from when; a state with no data needs its real
reason (not yet, no session, none kept); a record must be the one for the same measure as the level beside
it; a test fixture typed by hand can agree with the code and not with the server (build fixtures from the
server's own builders); an unanchored /US/ matches Australia; do not guess a time zone from a field's name,
decide it from releases whose time is public.

CI: `main` failed from 10:04 AM for a reason unrelated to the change under test (the sample data had no
unusual-volume contract yet that morning). When a merge fails in CI, read the failing step before the diff.

Not verified: the format of Nasdaq's `gmt` values (after #250 deploys, read the tooltip on the calendar's
times note); today's morning levels graded in the record (after the close).
Next: read #250 live; then V26 (trim Signals) and V25 (make the Chart-tab cards findable).

## 2026-12-01, 3:41 PM ET: master list on hold; the ticker read

Owner direction: compile a per-ticker read on the Chart tab (gamma levels, chart levels with the 4-hour
weighted up, the option-implied distribution, SPX backdrop, the ticker against the market, VIX, earnings and
news); no tab doing another's job; the master list on hold, with a record kept. Plan TR1 to TR6 is at the
top of `docs/MASTER_FIX_LIST.md`.

Since 2:05 PM: #250 (Nasdaq's time is under `gmt`; Eastern or GMT decided from anchor releases), #252 (only
exact-US rows, filed under their New York day), #253 (Signals trim: live columns, full record and this
week's levels closed by default; record summary line). Seen live at 3:02 PM: the calendar line names
today's US releases with times.

A mistake to keep: the review fixes for #250 were written by a script that failed, the failure was not
checked, #250 merged without them, and the owner was told they were in. Corrected to him at 2:20 PM and
shipped in #252. Rule: after any scripted edit, check the exit status and the diff before committing, and
the remote head before merging.

Next: TR1.


## 2026-12-06 morning (unattended run, 7:05 to 9:45 AM ET)

Merged and live on 9f83d57e: #310 earnings move, #311 crypto plan size line, #312 sector link, #313 and #315 the up side and the down side options price, #314 gamma sized to the stock, #316 and #318 exchange-day expiry picks, #317 Outlook level marks, #319 compact projection card. Each was reviewed independently and merged on a green CI run; the reviewer's must-fixes (three across these: #313, #314, #319) were fixed before merge. Models build list P1 to P7 and P9 are built; P8 waits for a graded record. Every option-price reading was seen on weekend quotes only; the Monday checks are listed at the end of docs/MASTER_FIX_LIST.md.


## 2026-12-07: merges #321 to #333, live reads, open decisions

Main is at 18c68aee (#332). Detail for each change is in docs/MASTER_FIX_LIST.md under its own dated section; the live reads are in the last section there, "2026-12-07, live reads".

Merged since #320 (December 6 and 7, 2026):

- #321 (a2bcc55d) Chart tab, under the contract list: "Did last session's heavy volume open positions or close them?" One sentence with counts and the busiest 12 contracts behind a tap, from the `contract_oi_next` table the collector already fills. Says "at least X were new positions" or "being closed" when open interest moved by a quarter of the volume or more (a chosen cut-off). At merge it had only been exercised in tests.
- #322 (ac719694) Header pill reads OVERNIGHT or PAUSE where it read CLOSED during the overnight stock session (23 hours a day, 5 days a week from Sunday, December 6, 2026, 9:00 PM ET). `shared/stockSession.ts` names the session and the trade date. Options and everything keyed to the regular session are unchanged by design.
- #323 (12612f74) On a phone or tablet (under 1024 px), a one-finger swipe left or right on the page changes tab; the tab strip follows. Not taken from sideways tables, canvas charts, sliders, the tab strip, dialogs or text fields. Rules in `shared/swipeNav.ts`.
- #324 (cdc217a9), #326 (042ca624), #328 (42d53298) Tap a level's name to read what it is: a sheet from the bottom with the name, price, what it means, where the number comes from and what it is not (`shared/levelGlossary.ts`, `DefineLevel.tsx`). #324 wired the Signals card and the Models level list; #326 the gamma map marks, Edge Lab chips and the Outlook agreement count; #328 Heatseeker badges and band chips and the Trade Desk level board, with six new glossary entries. #328 also shortens the gamma map's turning point mark to "turn pt" below 640 px so it stays on one line. Not wired: Heatseeker's strike ladder labels and names inside its exposure chart; the older Trade Desk cards (CALL WALL, PUT WALL and similar).
- #325 (fd3d0a15) The ticker tape names the stock session (overnight, early, late, paused, closed) where it said "Stocks closed"; the definition sheet's price no longer sits under the close button (finished in #326 with 56 px of padding).
- #327 (5b175792) Level alert rules as one pure reducer, `shared/levelAlerts.ts`, with tests. Reached (within 0.1%), crossed (held 5 minutes), entered (a band); once per level, direction and session; 6 per session; quiet hours 8:00 PM to 8:00 AM Eastern; a price more than 90 seconds old sends nothing. It is not wired: nothing calls it and there is no push delivery. Every default was chosen, not measured.
- #329 (44831a12) Signals top card in the approved look (board E, "Professional heat, with SNIPR"): a heat zone at the top with the price, a headline of a few words about where the price sits ("At the floor", "Below the turning point" and so on, `shared/signalHeadline.ts`) and an amber bar with the level and its distance. The SNIPR card (`shared/snipr.ts`) lists a level only when it is inside the move options price for the rest of today and the option data is current; otherwise it says why and shows nothing. Levels left out sit in a quieter list ending in "Out of range · N more levels". The one-line read is in the owner's "sharper edge" voice (short lines, the number early, the hedge once, no instruction). The phone tab strip is a pill bar, same 12 tabs. Only the Signals top card and the tab strip changed.
- #330 (0960872b) Crypto tab: a "Majors" section above the new-coin scanner for BTC, ETH, SOL and LTC. Ranges for a day, week, month and 3 months from the coin's own last 60 daily closes (Coinbase Exchange, no key); the link to Bitcoin (or, for BTC, to QQQ) with slope, share explained and count; recent highs and lows; macro readings as context only. `shared/coinProjection.ts`, `GET /api/crypto/majors-model?coin=`. The ranges are not saved and graded yet.
- #333 (8409ecbb) Majors audit and redrawn coin chart. Every figure recomputed by a separate calculation (`tests/quant/coin-audit.test.ts`). Fixed: a bar read just before midnight UTC and served just after was counted as a completed close. The QQQ what-if line is now drawn only when the link is strong enough (at least 10% explained) and steady across both halves of its window, else the card says why; "strong / weak" became "ends high / ends low". The chart is three stepped paths (High of range, Middle, Low of range) with level names in a right-hand column that open definitions; a phone names at most five levels. Old or failed reads are said with the time.
- #332 (18c68aee) Models path chart rebuilt for phones (`ModelPathChart.tsx`, `shared/modelChartLayout.ts`, `shared/modelChartWords.ts`): level names in a right-hand gutter with leaders, even round axis numbers, no price on the time axis (it had printed the base path's end as "CLOSE 7,486"), each path named at its end with the level it ends on and how many points past the move it is, solid inside the move band and faint past it. The base path is called the magnet path when it ends outside the bull and bear ends. The "FASTER ABOVE" sentence was corrected. The strip under the header has a solid background and is one line on a phone. No arithmetic defect was found; path ends are levels where one exists, otherwise a set distance from the price; not forecasts. They were labelled, not changed.

Open, not merged: #331, `docs/PHYSICS_ENGINE_SPEC.md`, a calculation specification (no code) for a price-path engine for the crypto Majors model. It has been reviewed and revised (second commit 8e201e7c) and is still open.

Live reads on Monday, December 7, 2026 (by the lead session in a browser; full figures in docs/MASTER_FIX_LIST.md):

- 4:54 AM ET, phone width, 44831a12: the new Signals card and pill tab bar drew as built, no sideways overflow. Not checked on a real iPhone.
- 5:16 AM ET, phone width, 8409ecbb: Crypto Majors drew with the QQQ what-if line. Rough spots: crowded right-hand labels near the top, a level line through the week-low price, "if QQQ ends low" sitting on a line.
- 5:58 AM ET, phone width, 18c68aee: Models chart clean; magnet and bull path ends past the move, bear inside.
- 10:06 AM ET, 1232 px: all three Models path ends were past the priced move, and the odds were for different prices than the path ends. Scorecard on the tab: 19% directional hit rate over 16 calls; "no demonstrated skill", n = 4 sessions. Four things were not found in that pass (not called broken).
- 12:51 PM ET, phone width: Signals said no ceiling and no floor within 2% while the Models intraday chart labelled CEILING 7,211 and FLOOR 7,161 with the S&P 500 at 7,204. The two tabs disagree on whether a ceiling and floor exist near the price. Cause found (#335, open, not merged): two measures, not a defect. Signals counts one expiry, calls set against puts, and names a strike only where the result leans against moves, within 2% of the price; Models uses the Signals levels when they exist and otherwise its own pick, the largest call strike at or above the price and the largest put strike at or below it, across the expiries up to 2 days out. 7,211 was that largest put strike below 7,249 at 10:06 AM (floor) and that largest call strike above 7,204 at 12:51 PM (ceiling): picked again from the price on every read, nothing kept or flipped. #335 labels both sides: Signals says which count found none and where the morning's level is now ("crossed" when the price went through it); the Models rows and the intraday chart tag a fallback level "model's own count" with its own definition. The Models path chart's gutter label is not tagged yet.

Deploy: Vercel's commit status shows "Deployment rate limited, retry in 24 hours" on recent commits. Vercel is not the deploy target; Railway serves the site.

iOS: the owner runs an older Capacitor project ("Batcave-iOS 4") pointed at https://pleasant-reprieve-pulse.up.railway.app. It loads the live site, so site changes reach it without a rebuild.

Open owner decisions:

- Whether Models paths should end at the priced-move edges.
- Coin chart line colours.
- Short prices such as "$62.3k".
- An older SPY scenario chart on the Models tab still uses desk jargon ("Put Wall", "Gamma Flip", "FLUSH LOWER").
- The strip above the Signals card still has the old look.
- The chain chip reads "2026-12-07 chain" instead of a full date.

## 2026-12-08: straight alpha on Heatseeker (owner, 12:52 AM ET)

- Objective: Heatseeker shows only the straight read per card; every explanation is in one closed Details per card
  and in the tab's "Copy for AI" text. Rule and pattern: docs/MASTER_FIX_LIST.md, section of that date.
- Evidence and tests: tests/quant/ai-context.test.ts; CI Part C word budget (40 per card at 390 px) in
  tests/ux/phone-layout-scan.mjs, measured on the base build too. Result in the pull request.
- Second pass (CI run 48000086343 failed Part C): the map header (41 words) and the path to the close (131) brought
  under 40 (states as chips, expiry as "exp Dec 8" with the full date in Details, the edit button an icon, the
  0DTE map's chips, settle line and long state lines moved into its Details). "Copy for AI" read 0 characters in
  CI because the sample edition is served over plain http on the runner's address: not a secure context, so the
  page has no navigator.clipboard and the check could not read the clipboard back. The button copies through the
  copy command there and now keeps the copied text and the path on itself (data-ai-copied, data-ai-path), which
  the scan reads. The header's wall sentences were corrected against server/heatseeker.ts (net GEX, its side of
  zero, the 5/7/10% window).
- Risks: not seen on a real phone or with live prices; CI draws the sample edition only.
- Next step: apply the same pattern to Signals.

## 2026-12-08: straight alpha on Signals (the opening tab)

- Objective: the Heatseeker pattern (#348) on Signals. Each card shows its read, key levels, read time, a compact n
  and honest state chips; everything else moved, word for word, into one closed Details per card and the tab's
  "Copy for AI" text. Plan: the clean-screen audit, sections 3.5 and 2.1 to 2.4.
- Cards: the Today card (heat zone, read line, chips for the level check, fallback and unpriced contracts, SNIPR
  levels with a signed distance, the morning sheet and record as chips; the plain read, row notes, ladder, full
  record, counting notes and this week's levels in its one Details), the Into-the-close line and card, the VIX line,
  today's calendar, the scoreboard, one ticker box with Chart and Scan (the second box is gone), the rotation chip
  ("Rotation: risk-off −0.7σ (early)", the z-score kept), the alert chips. The SPY turning-point alert stays on Signals, Chart and Models (off the Trade Desk only). The
  strips above the tabs show the state, the VIX and the read time; "LOADED" without its hand-set number.
- Compact forms: shared/signalsCompact.ts and the calendar's `chip` (tests/quant/signals-straight-alpha.test.ts).
- Evidence: CI Part C2 (tests/ux/phone-layout-scan.mjs): every marked card on its own words at 390 px, a worst live
  state and a 3:25 PM worst state, base build for the before; SCAN_OUT/26-signals-*. Result in the pull request.
- Risks: no local build or type check was possible here (node_modules is a skeleton); CI is the check. Not seen on
  a real phone with live prices.
- Next step: Outlook, with the same pattern.

## 2026-12-08: straight alpha on Outlook

- Objective: the Heatseeker and Signals pattern (#348, #351) on Outlook. Each card shows its read, key numbers and
  levels, read time and honest state chips; everything else moved, word for word, into one closed Details per card
  and the tab's "Copy for AI" text. Plan: the clean-screen audit, section 3.2 (with 2.6 and 6). No logic or server
  change.
- Cards: the header (title, SPX price, the chain's "last session" chip, "not a forecast", the read time; the subtitle
  and the price's source in Details); Price and time (the sentence, the picture, the five nearest rows, "Next: FOMC
  Dec 9 · CPI Dec 10" as a chip; legend, axis line, not-drawn note and the events list in Details); every mapped level
  (the whole list and its notes in Details, labelled with the count; board, levels, option-map and collar states as
  chips); option expiries (the whole table, show-all and the share note in Details; open interest held, the shorter
  read and no open interest as chips); windows (one row each, "Dec 14–20 · 7,215–7,445 (±115) · Quad witching Dec 18
  +1 more"; each window's lines and the range note in Details; the calendar's state as a chip).
- Fix: the expiry table was cut off at 390 px (the implied-move column): the two cards in its grid row now take
  min-w-0, and the table scrolls sideways inside its own box (hscroll-contain).
- Compact forms: shared/outlookCompact.ts (tests/quant/outlook-straight-alpha.test.ts).
- Evidence: CI Part C3 (tests/ux/phone-layout-scan.mjs, shard phone-outlook): every marked card on its own words at
  390 px, two worst states (last session with a shorter expiry read, no event listed and the collar not read; the
  chain and calendar reads failed), the expiry table inside its card with its last column reachable, Copy for AI
  holding every card, the base build for the before; SCAN_OUT/27-outlook-*. Result in the pull request.
- Risks: no local build or type check was possible here (node_modules is a skeleton); CI is the check. The window
  row picks one event by the calendar's importance (FOMC, quad witching, CPI, jobs report, OPEX, VIX expiry); the
  others are counted on the row and listed in Details. Not seen on a real phone with live prices.
- Review of #353: the picture's chip keeps "calendar in part" apart from "none listed"; the card's sentence drops the
  at-the-price clause (the "Price now" row says it; the full sentence is the AI read), rows read "+N more" and the
  pivot's bracketed definition is in Details (worst real names: 41 and 42 words before, 27 and 31 after, pinned in
  tests/quant/outlook-straight-alpha.test.ts); "by <date>" on a window row whose range ends before its last weekday;
  chips for "collar not on file" and "strike range read in part"; ISO dates written out in the moved lines.
- Next step: Chart, with the same pattern.

## 2026-12-12 (evening): insider filings on the Chart tab (branch feat/insider-tracker)

Objective: the owner's insider tracker (6:40 PM ET): SEC EDGAR Form 4 and 4/A for any ticker on the Chart tab, one
card plus P and S markers on the Lightweight chart. Source approved for insider filings only (AGENTS.md). Detail and
the owner's own words: docs/MASTER_FIX_LIST.md, the section dated 2026-12-12. Tests: tests/quant/insider-filings.test.ts
on written fixtures (no live SEC anywhere in CI). Not verified: a live read from sec.gov (this container cannot
reach it, and the server makes no SEC request until the owner sets SEC_USER_AGENT, or BATCAVE_SEC_USER_AGENT, in Railway).
Next step: the owner sets SEC_USER_AGENT in Railway and checks one row against its filing on sec.gov.

## 2026-12-12 (late evening): board E on the phone (branch feat/board-e-phone)

Objective: the owner's five decisions of 10:30 PM ET on the board gap audit (board E, "Professional heat, with SNIPR").
- Phones (under 768 px): the market state strip, the trade environment strip and the tape fold into one tappable
  line (client/src/components/ShellFold.tsx): "Normal · No clear setup · VIX 9.5 · read 10:07 PM ET" plus a chip
  for each honest state (LOADED, STRIKE, PARTIAL, UNAVAILABLE, degraded, a failed read, the tape's session when not
  live, Sample, rows not ok, a read time unknown; a failed refresh reads as unavailable, never as the old state). A tap opens the strips in place; open or closed is kept per device
  (localStorage "batcave:shell-fold", guarded). Signals' Copy for AI sits on that line. 768 px and up: unchanged.
- Today card at board E's density: one state chip (the session is the header pill; the session and the expiry are a
  line in the Details); the level check in view only when it failed or did not run (the blended-count and
  with-volume chips stay); the morning sheet and the Trade Desk / Heatseeker links in the Details (the morning sheet and links stay mounted:
  CardDetails `kept`); "S&P 500" in the hero; the amber bar drops the level name when the headline already says it.
- The session pill on phones, under the name (TERMINAL returns from 640 px); 640 to 767 px beside the controls; from
  768 px the header is as before (the pill under the clock from 1024 px).
- Definition sheet in board E's look (Anton name, price in the role colour, full-width "Got it"); AlertBell panel in
  the sheet glass with larger text and a colour bar per item.
- Evidence: CI Part C2 adds the Today card whole (60 words, 75 worst) and the heat card's top within 300 px under
  the folded line at 390 x 844. Not seen on a real phone or with live data; no local build here (CI is the check).
- Next step: the owner looks at the 390 px Signals first screen on the CI shots and on the phone.

## 2026-12-12 (late evening): level alerts with iPhone push (branch feat/alerts-push, #359)

Objective: the owner's decision of 10:30 PM ET, the Alerts board with iPhone push from the start. Detail, the owner's
steps and what only his iPhone can check: docs/MASTER_FIX_LIST.md (the section dated 2026-12-12, 10:30 PM ET) and
docs/PUSH_SETUP.md. Evidence: tests/quant/level-alerts-push.test.ts (24 tests, no live APNs: a throwaway key, a fake
transport and a local HTTP/2 server); CI Part E (shard phone-alerts) on the demo sample at 390 px. npm install does
not work in this container (the registry is not reachable); `@capacitor/push-notifications` came in through
.github/npm-add.txt and the CI commit it makes. Not verified: a real push, the iOS prompt, a live alert in session.
Next step: the owner follows docs/PUSH_SETUP.md and taps Send test.

## 2026-12-13: physics engine, first full replay on real history (recorded from the 2026-12-08 run)

The engine (feat/physics-engine, PR #343; "in testing" on the Models tab) ran its first replay on Schwab's daily
history at 12:39 AM ET on Tuesday, December 8, 2026. The numbers, as the engine block showed them:
- History replayed: 4,720 trading days (about 19 years). Pass rule (from the spec): beat the baseline by 2 standard
  errors over the whole history and in each half.
- 1 day: price stayed inside the engine's range 81% of the time against 81% for the baseline: not passing.
- Week and month: not passing.
- 3 months: no verdict (72 non-overlapping stretches, too few).
- Touch odds and finish-beyond calibration: passed (the odds it prints mean what they say).
- Regime alarm: swing size grew on November 4, 2026, from 0.90% to 1.84% a day; the larger size is used until about
  December 17, 2026.
- What this means: the ranges are honest but carry no edge over the baseline yet, so the engine stays "in testing"
  and is not drawn on the main chart. Next check: the replay after the regime alarm clears.

## 2026-12-13: Regime, straight alpha (branch feat/clean-regime)

Objective: the owner's straight-alpha rule (2026-12-08) on the Regime tab; plan section 3.3. Pattern of #351 and #353
(CardDetails, AiContext, the 40-word budget). No logic change; server/regime.ts wording only ("Wait for a catalyst
before assuming a new regime." is now a description).
- Each card shows its read, numbers, read time (full date when not today) and state chips; the rest is in one Details
  per card and in Copy for AI (beside Customize). "Conviction N/100" left the axis cards (Details, with what it is).
  An axis with no readings says "Not read", never Balanced. Compact forms: shared/regimeCompact.ts.
- Board E on the Regime cards (Anton headline and key number, glass rim) in the dark themes on glass only.
- Evidence: CI Part C5 (shard phone-regime): every card at 390 px at most 40 words, as served and in two worst states;
  first run 21 to 31 words a card as served, 33 at most in the worst state (base: the axis cards alone 45 to 66).
- Not decided here: JPM Collar and WEF Themes stay as collapsed cards (plan flags their purpose as unclear; the
  owner's call); the thermal flip and walls differ from other tabs by basis (now named on a chip, not reconciled).
- Next step: the owner looks at the 390 px Regime screen on the CI shots and on the phone.

## 2026-12-13 (1:30 to 3:00 AM ET): Game plan, plan scorecard, day-of-week timing (PR #364, not merged)

Built on feat/models-game-plan: a Game plan card per Models view (laid out like the owner's friend's weekly plan from
the tab's own numbers), "Plans vs outcome" grading ours beside every pasted plan by the same hand-set rules, and the
pre-registered day-of-week timing test. Detail, rules and what could not be built: docs/MASTER_FIX_LIST.md, the
2026-12-13 section. CI green on 289038c (phone scan Part F, shard phone-models-plan); the review of #364 (3 must-fix, 6 should-fix) applied after it. Not verified live: the first Week
save (this weekend), the 0DTE save at 9:35 AM ET Monday, the rebuilt past 0DTE sessions, the timing result on
Schwab's bars (not run yet), the first grades after the December 18, 2026 close.
Next step: re-review of #364, then merge outside 9:20 to 10:00 AM ET.

## 2026-12-13 (early morning): Active Flow on the Chart tab (branch feat/chart-active-flow)

Objective: the owner's 1:34 AM ET request, an "Active Flow" section under the chart for the looked-up ticker, Batcave
style (detail: docs/MASTER_FIX_LIST.md, the 2026-12-13 section). Four glass cards: latest whale alerts, whales still
open (%LEFT from posted open interest, entry, mark, P&L only when the side is proven), inferred spreads still open,
inferred dark pool levels (FINRA's free daily off-exchange volume, approved for this section only; weekly ATS data
needs the owner's FINRA API key in Railway and calls nothing without it).
- New stores: whale_oi_daily (posted open interest of followed whale contracts, from chains already read),
  contract_vol_5m.trade_ms (last trade's time per step), finra_offex_daily and finra_files (FINRA daily files).
- Evidence: tests/quant/active-flow.test.ts; phone scan Part C6 (shard phone-chart-flow; it was Part F until main took F for the Models Game plan) on the sample edition;
  "Batcave quant fixes check" run 49082837994 green on e5f230e3 (every job). No local build here (CI is the check).
  Not seen with live data.
- Next step: Monday, December 14, in session: whale_oi_daily rows written and %LEFT leaving "OI pend"; FINRA files read
  on Railway; Schwab chains carrying tradeTimeInLong so spreads can pair.


## 2026-12-13 (afternoon): the liquid glass without `:has()` (branch feat/glass-has-rewrite)

Objective: take the `:has()` restyle cost out of every tab with no visual change (detail: docs/MASTER_FIX_LIST.md, the
section of that name).
- Done: index.css reads `data-bc-holds` (kept by `client/src/lib/glassCardMarks.ts`) where it read `:has()`; scan
  Part X compares every tab at three widths with the base build; Part H gates tightened (top 6 s, scrolled 10 s);
  source pin `tests/quant/glass-no-has.test.ts`.
- Evidence: Part X 0 differences in 201 states (runs 49154818578 and 49157756052); Heatseeker scrolled long tasks 5.6
  to 14.2 s before, 1.2 to 4.2 s after (four runs each); top 1.2 to 3.1 s before, 0.9 to 2.0 s after. Not seen on the live site or with live data.
- Known risk: the look now depends on one observer running; if it did not run, loose text would lose its plate
  (Part X and the demo "no text straight on the backdrop" step would fail).
- Still open: the click back to Heatseeker, 1.43 to 2.95 s (React mounting the tab, not the style rules).
- Next step: review and merge outside 9:20 to 10:00 AM ET, then watch Heatseeker in Monday's session.

## 2026-12-20, 7:46 PM ET: owner's spoken review filed (branch docs/owner-review-2026-12-20)

Objective: keep the owner's voice review of Signals, Chart, Workspace, Outlook and Models in the repo while the live
site is down (Railway usage). Documentation only; no code, no build, no deploy.
- Done: 59 items and 6 owner decisions in docs/MASTER_FIX_LIST.md, the section of this date, each with an id, a kind
  and the owner's point; an order for the work that can be proven without the live site.
- Evidence: none needed for a documentation change. Nothing in the list was seen live; each item is the owner's
  report until someone looks.
- Checked in code while filing: the close magnet's definition (shared/intoClose.ts MAGNET_IS), and what "burn" and
  "unscored" mean in the whale table (WhaleFlowPanel.tsx).
- Blockers: the live site is down; main has not moved since 2026-12-14 (#381); #366, #380, #382, #383 and #384 are
  open and unmerged.
- Known risk: three owner asks run against standing rules (buy and sell wording, an LLM or ML forecast, a paid
  trade-by-trade feed). They are listed as decisions R-D2 to R-D4 and nothing was changed.
- Next step: R-X1, the read-only map of where every tab's levels come from and which pairs disagree.

## 2026-12-20, 7:53 PM ET: three owner decisions written into the rules (same branch)

The owner answered R-D2, R-D3 and R-D4 with "okay new rules". AGENTS.md now carries them, each with its limits:
buy, sell and watch labels on levels in the personal edition only (the investor edition and its no-advice test
unchanged); a machine-learning or language-model forward model on the Models tab only, labelled, saved and graded;
one paid trade-by-trade options feed for the flow sections, approved in principle, vendor and key still the owner's.
No code changed and nothing calls a model or a feed yet. tests/quant/no-advice-language.test.ts passes (2 of 2).
- R-S2 first read: the Signals magnet is the live 0DTE pin, the Models one looks like the kept pre-market read.
  Not confirmed live.
- Next step: unchanged. R-X1, the map of every tab's level sources.

## 2026-12-20, 8:05 PM ET: where each tab's levels come from (R-X1, same branch)

- Done: docs/LEVEL_SOURCES.md, the sets of expiries each panel adds up, read from the code, and a proposal for one
  level sheet (four sets, four names, a set-and-time chip on every level block). AGENTS.md: "personal for now,
  built as if public" (owner, 7:58 PM ET).
- Finding: the tabs differ by design (shared/levelScope.ts), and the reason is only in Details. The Game plan card
  mixes three sources on one card.
- Not traced: the Chart's per-ticker levels, the Workspace level bands and pin, the GEX sniper.
- Not verified: nothing was checked against a live payload.
- Next step: the owner reads the proposal; then step 3 of it (the set-and-time chip) on Signals and Models first.

## 2026-12-20, late evening: the review's plan traced, checked, graded and filed (same branch, #386)

Objective (owner, 9:09 PM ET): every item defined with how it will be solved, agents checking agents, and a grade
of the framework. Documentation only.
- Done: docs/review-2026-12-20/ (README, four plan files, GRADE.md). Four read-only investigators traced the items
  through the code; a fifth agent opened 40 of their code claims (33 true, 6 partly, 1 false), checked coverage
  against the transcript, conflicts, overlap with #366 and #380 to #384, and graded; a sixth applied its 23
  corrections. docs/LEVEL_SOURCES.md and the fix list corrected.
- Grades: Signals and shared A-, Outlook and Models B+, Chart B, Workspace B; the owner's framework B- (diagnosis
  A-, wish list C, "all in one go" D).
- Also done on #366 (feat/thermal-map-restyle): the map's lower level is tagged "Swing below", not "Floor".
- Not verified: nothing was seen on the live site. Causes marked LIKELY or UNKNOWN in the plan need a payload.
- Blockers: the site (R-D5); owner decisions R-D7 (what floor and ceiling are), R-D10, R-D16 and the merge order
  R-D6 come first.
- Next step: Wave 1, item 1 of the README's build order (no seeded levels shown as levels: R-W12 with R-W20),
  which waits on nothing.

## 2026-12-27 (evening): one market-state label, the washout check, plain words on Regime (branch feat/one-regime-label)

- Done: the state's rules are in `shared/marketState.ts` only; `/api/regime/headline` serves it and the strip, the
  folded line, the six market tabs' summary lines, Regime, Trade Desk's regime card and Edge Lab print that one reply.
  A rule that cannot be checked gives "Not read" with the reason. New state: "Sharp fall this week" (SPY down 5% or
  more over five completed sessions). The washout check (`shared/washout.ts`) is the first card on Regime, with a count
  of what followed. Early warnings (the canary) and the hedging map's codes in plain words.
- Evidence: tests/quant/market-state, washout and one-regime-label (the last draws the real components and compares
  their labels). No live data, no CI run yet; pictures only from a local stand-in page.
- Known risks: the lines (5%, 6 of 11 sectors, 5% under the 50-day average) are hand-set. "Not read" shows more often
  than before, for example when hedging has under three saved reads in 24 hours and the VIX moved over 1%.
- Next step: push when told, then read the CI pictures at 390 and 1440 px.

## 2026-12-27, 6:57 PM ET: two rule changes confirmed by the owner in chat

- Asked whether both 2026-12-20 decisions still stand, the owner answered "Yes": buy, sell and watch labels on
  levels (personal edition only), and a machine-learning forecast on the Models tab. AGENTS.md carries the limits.
- The site stays down for now (owner, 6:51 PM ET): no Railway and no live data. Work is proven with tests and
  sample data, and anything only a live session can settle is listed, not claimed.

## 2026-12-14 (12:00 AM ET onward): Models horizon boards and the share card

Branch feat/models-horizon-boards: the 0DTE, Month and 3 Months boards (21 registered cards, one endpoint with a view
parameter), one redesigned share card for all four views (16:9 default, Large image 2000 by 1300), a taller and clearer
fractal chart with the option-priced bands, plain level names (no "target"), and the Game plan's Friday-evening guard
shared with the week board. Detail: docs/MASTER_FIX_LIST.md, the section of that date. Next step: the owner's look at
the share cards on the reports branch (demo/41-models-*-image-*.png, demo/36-models-week-image-*.png).

## 2026-12-13 (evening): every tab on every screen, HMDI-5 (branch feat/hmdi-wide-screens, PR #380)

Objective: the owner's "fit perfectly on any screen" for iPhone, iPad, laptop and desktop (docs/HMDI_FRAMEWORK.md
sections 5.1 and 10).
- Done: scan Part W4 (shard phone-wide): every tab and the Models Week view at 390, 768, 834, 1024, 1180, 1280, 1366,
  1440, 1920 and 2560 px, each Customize tab again with every section open at 1920 and 2560 px, then the iPhone and
  iPad safe areas. The wide tier: from 1920 px the page takes up to 1920 px and from 2560 px up to 2480 px; cards of
  about one height share a row (`WidgetStack` `wide`, client/src/screens.css), the others use the width inside
  themselves. Outlook's levels and expiries share a row from 768 px. The desktop tab row fades at each end it can
  scroll to. From 640 to 1023 px the page ends clear of the pinned tab bar (`sm:py-6` had undone its foot there).
- Found on main and fixed: the Workspace fell over with React error 185 ("Maximum update depth exceeded") when the
  window was resized (client/src/workspace/Workspace.tsx: a layout effect set state on every render with an updater
  that built a fresh object). The scan now fails any part that leaves an error card in `<main>`.
- Evidence: before, on main's code, 121 of 140 tab-and-width rows had a finding and the Customize tabs used 71% of a
  1920 px window and 53% of a 2560 px one (run 49184626957); after, none, 96% and 94% (the PR's last run). Source
  pins: tests/quant/wide-tier.test.ts, tests/quant/workspace-layout.test.ts. No local build here (CI is the check).
  Not seen on a real iPad or a real wide monitor, and not with live data.
- Known risks: the wide layout was judged from CI pictures, not by eye on a monitor. Between 1441 and 1919 px the page
  is still 1440 px wide. Line length is held to about 100 characters only from 1920 px on the Customize tabs; under
  that, and on the five reading tabs, lines are as long as before (up to about 250 characters on Cosmos). Parts W3,
  W5, W7 and W8 do not compare boxes at 1920 px with a base build from before the wide tier.
- Next step: the owner looks at one Customize tab on the widest monitor to hand and on the iPad, and says which
  cards belong side by side.

## 2026-12-21: the level book (owner review R-X1), first step

Done: docs/LEVEL_SOURCES.md (every level each tab shows, its calculation, set and read time, and a verdict per pair);
one naming table (shared/levelPlainName.ts LEVEL_CALCS and LEVEL_SETS); the level book (shared/levelBook.ts,
server/levelBook.ts, GET /api/level-book); one set chip (client/src/components/levels/LevelSetChip.tsx) on the Signals
Today card, the Chart level banner and the Workspace level bands; the bands card says when it was read and how often
bands are worked out (R-W13); the Workspace Game plan 0DTE panel lists all levels near the price from the book (R-W15).
No formula changed; no formula defect was found. Evidence: tests/quant/level-book.test.ts and, on the sample edition
in CI, tests/ux/level-agreement.mjs. Not verified: anything live (the site is down).
Review fixes the same day: the route validates its ticker, caps its cache and is rate-limited; the sample-edition
check reads each tab's own reply; the list is its own Workspace panel on the Confluence board; the chip is a button
that opens the definition sheet.
Known risk: twenty-one places still print a name that disagrees with the table; each is a row in shared/levelFaces.ts
with the exact change, held by the test. Owner decisions open: R-D7 (which calculation is "floor" and "ceiling"),
R-D8 (band names), and whether "Magnet" stays beside "pin level".
Next step: after the other wave pull requests merge, close every open row in shared/levelFaces.ts (renames and chips) in this same pull request.

## 2026-12-28: the Models leftovers and no assumed move (branch feat/models-leftovers, PR #394)

Objective: what #382 left on the Models tab (R-M2, R-M3, R-M5, R-M6, R-M7), and no made-up figure in place of a missing read.
- Done: priced paths for SPX, SPY, QQQ, IWM, NDX and VIX from each expiry's own option prices; the model view's repeats
  folded; one odds rule (`shared/viewOdds.ts`). Merged in: `feat/no-assumed-vix` (no 1% day and no hand-set odds: nothing
  drawn, saved or sent, with the reason) and `feat/batch-2` (PR #403).
- The reason a view gives is its own (`shared/modelStandIns.ts` `moveNotReadWhy`): the 0DTE view has no same-day expiry
  after the close, on a weekend or a holiday, though the option prices were read.
- The blank 13-week chart at 390 px (run 52221174057): the picture showed only the page's background, so that part of the
  page was not painted. Its cause is likely, not proven: the board's read landing above it. The cards now hold their room
  (`shared/boardRoom.ts`); in run 52233266013 the chart moved 4 px and was drawn.
- Evidence: quant suite 3,023 tests, 3,013 pass, 4 skipped, 6 fail; the 6 are files that need packages this machine lacks. The type error CI
  found on 4b36e694 is fixed. CI on the last push was not waited for.
- Known risks: nothing here was read on live Schwab data (the site is down). The sample market has no VIX options. VIX asks
  for 40 strikes on the strength of a worked example; very wide VIX quotes still leave expiries "not read".
- Next step: read the CI run of PR #394's last push; if green, the owner decides on the merge.

## 2026-12-28: one set of levels on every tab, phase 2 (branch feat/one-set-of-levels-x1, PR #391)

Objective: the same level shows one name and one number on every tab, or the card says why it differs (R-X1 and its rows).
- Done: the 21 open rows are closed; every printed level name comes from `shared/levelPlainName.ts`. Only the calming
  calculation is "floor" or "ceiling"; side counts are "call wall" and "put wall"; the close's strike is "Close magnet" on
  every card ("Magnet" where space is tight), the owner's word. Every card that prints a level's number carries the set-and-time chip.
- One source: every 12-expiry map asks 45 days (Regime asked 60). Edge Lab's SPY turning point is the Chart banner's.
  Labelled instead of forced: Models Month and 3 Months, Edge Lab for the S&P 500, Killbox (a 30-day set of its own).
- Merged in: origin/main with PRs #394, #404, #405, #406 and #407.
- Evidence: `tests/quant/level-table.test.ts` (one sample chain, every tab side by side), the strict gate in
  `tests/quant/level-book.test.ts`, and the full quant suite: only the six files that need packages this machine lacks fail.
- Known risks: nothing here was read on live Schwab data (the site is down). CI was green on 62042e464; the run of the
  merge with #405 and #406 was not waited for. A ticker with fewer than 12 expiries inside 45 days can show different levels on Regime than before.
- Owner decisions, each one switch: R-D7 (side counts), R-D1 (plain name or trade term), R-D8 (band names);
  and R-W12 ("Saved pin" on the Greek map).
- Weekly record (#405): a saved Today or Week level is named by its own source, a saved game plan's by the plan's
  (`levelsFrom` in the saved spec); one saved without a source is "level above" or "level below".
- Next step: read the CI run of the last push; if green, the owner decides on the merge.

2026-12-28: Crypto with nothing to type (feat/crypto-no-typing; Build K, K1 K3 K4 K5; not merged). Each listed coin's
face is five lines from the rule book (entry, first, trim, exit, record with n), at most 40 words in every state
(`shared/cryptoSteps.ts`); each cut coin says why in one line and the Pass heading counts the cuts by reason. All 13
typed boxes are kept behind taps; the size comes from the pool. No threshold, verdict, score or grade changed. The
exit arithmetic was checked by hand on three coins. Intake proposals and the source review: docs/CRYPTO_DESK.md 10
to 12. Sample data only: the site was down. After the review: the exit's move to the entry after the first trim is on
the face; the copied prompt counts from the same entry cap as the card; the 10% loss-limit example is kept, below the
plan and named as not graded. GeckoTerminal is held to one allowance of 5 calls a minute (`shared/geckoBudget.ts`).

## 2026-12-28: Chart, Outlook, Models and the share picture (branch feat/chart-outlook-models, not pushed)

Objective: Builds C, J and M (R-C18, R-C23, V3, V17; O2, O5, R-O6, R-O7; M3, M12, R-M7, R-M12) and level names that ran past the share picture's panel.
- Chart: one direction call per ticker from one request (`client/src/components/useTickerLean.ts`); "no call" and "not read"
  are never "neutral". The outlook card is a verdict, three levels and one range bar, the rest behind Details
  (`shared/tickerOutlookFace.ts`). An expiry the reader picks is read from the shared level book.
- Outlook: leads with the read and an if-then path each way; what each expiry removes, only from open interest read
  (`shared/outlookLead.ts`); hover, tap and arrow keys on the picture (`shared/rangeHit.ts`); prior quarter and year
  (`shared/longBarLevels.ts`); option levels by horizon.
- Models: plain words, no Connect Schwab notice above a built model, a button to the 0DTE random-walk (Wiener) map.
- Share picture: every level name in the table is measured against the panel (`tests/quant/share-picture-names.test.ts`).
- Evidence: the quant suite; the share picture, the Outlook cards and the Chart outlook card drawn in Chrome at 390 and
  1440 px from made-up data, outside the app's own build.
- Known risks: nothing read on live Schwab data; the phone scan and the real build run only in CI, which has not run. The
  2,000-contract "read these as weak" line is hand-set.
- Next step: push when the owner says so and read the first CI run, the phone scan above all.

## 2026-12-28: long-dated flow followed day to day, and flow lists read at a glance (feat/flow-longdated, Build G)

Objective: R-S6, R-C20, R-C21, R-W23, S6, S8, S10, S11, C6; only what #384, #389 and #392 left.
- Long-dated positions (`shared/longFlow.ts`, `server/longFlow.ts`, `server/longFlowStore.ts`, `/api/flow/long-dated`): a
  contract 60 days or more out with $1M or more in a day ($5M on an index product), and inferred spreads of two or three
  such legs, kept in SQLite until they expire: still open, smaller, closed or not known, from the open interest posted each
  morning. Fed by the chain observer: 0 extra Schwab requests. Splits are settled on open interest before anything is
  recorded. Thresholds are set by hand.
- One "worth a look" list (`shared/worthALook.ts`) in place of fresh whales, repeat-volume clusters and tracking. This opens
  a list that was folded shut on 2026-11-30 because of its record; the record table stays above it.
- After the review of PR #408: each busy day is judged alone and never un-opens an earlier rise; busy days with no posting
  between them share one rise; a price jump not settled in 3 sessions stops the old position and never blocks a new order;
  a spread's net keeps its sign; a spread with an expired leg shows the leg that is left; the words describe the net rise.
- Evidence: made-up multi-day chains (`tests/quant/long-dated.test.ts`, `tests/quant/long-dated-review.test.ts`), `tests/quant/flow-glance.test.ts`, pictures from a
  local harness at 390, 768 and 1440 px.
- Known risks: no live data has been read.
- Next step: watch one live session's list against a chain by hand.

## 2026-12-28: one pricing clock on every tab (feat/one-pricing-clock, replaces PR #412)

- Every level and exposure worked out from an option chain is priced at one instant (`server/pricingClock.ts`
  `chainPricingClock`): the chain's own receive time in the session, the last settle outside it. A chain received before
  a bell is priced at that bell, so nothing that settled at it is counted, and never
  before the last session's settle (yesterday's 3:55 PM chain asked for at 8:05 AM). They used the moment of each request, so a
  held chain gave a new turning point on every read, and a closed market's levels slid all weekend.
- On it: the 12-expiry map (GEX heatmap, Chart gamma map, Regime), the 45-day levels (Signals snapshot,
  `/api/gamma-curve`, the option-chain route, ticker alpha, levels by horizon), exposures, the models, the chain audit,
  Killbox forward and its seed, the regime headline, Heatseeker and the 0DTE map. A caller that names an instant keeps
  it: the machine-learning rows (`server/mlFeatureMath.ts`) are priced as before.
- Not moved, because no level comes from them: the implied-range and implied-odds discounting (`impliedScenario.ts`,
  `/api/experimental/bl-pdf`), the position-size time in `masterAlpha.ts`. The choice of which expiry is still live, and day-count labels, go by the real time.
- The ticker cone and the 13-week cone take their volatility and their time from that same instant
  (`server/tickerConeMath.ts` `atmTermAt`). On the reader's clock the same options' implied S&P 500 move to
  December 31, 2026 shrank from 1.43% to 0.98% over the December 24 to 28 closure; those options cost 1.43%.
  The 13-week cone's first week is always one with a session left. `stock_projection_log` is saved in the session only;
  rows already saved keep their bands, and grading is unchanged.
- Closed-hours rows of `model_recal` and the greek snapshots now hold settle-priced values. Nothing grades either.
- The sample's options are priced at their quotes' time; its open interest is held over weekends and holidays.
- `tests/ux/level-agreement.mjs` is exact again and compares the map and the book on one chain (`pricedAtMs`).
- Evidence: `tests/quant/one-pricing-clock.test.ts`. Measured on the sample chain, not read on live Schwab data.
## 2026-12-28: Heatseeker and Workspace, Build H (PR #411, `feat/heat-workspace`)

Built: H2, H4, H5, H7; the rest of R-W12, R-W15, R-W18 and R-W19. Rules and words: `shared/bandGroups.ts`,
`shared/heatOverview.ts`, `shared/levelOdds.ts`, `shared/planBoard.ts`, `shared/bookLines.ts`. No level, odds or score
changed. Tests: `tests/quant/heat-workspace.test.ts`. W8_REWORDED is empty again (#391 is on main).

Evidence: the quant suite, and CI's phone checks of the tab and the boards (Parts C, H, W, W4, W7, W9) on `8ff5e355e`.

Not verified: nothing was seen live. The site is down, so every figure looked at is the sample edition's.

Next step: the owner's five choices in PR #411, then the merge is his.

## 2026-12-28: the last small rows (`feat/last-small-rows`, local, not pushed)

Built: S4, S6, S7, X5, X20, R-X3, R5, E2, V14, and two wrong statements in the code (the week's levels are saved and graded;
the daily playbook chart is on no tab). No level, odds, score or grade changed: the closing brief's saved plays hold types,
directions and prices, no level names, so its record is the same one.

Evidence: `tests/quant/last-small-rows.test.ts` and the quant suite; the changed cards drawn alone in Chromium at 360, 390 and
1440 px on made-up replies. Not verified: the whole page, CI's scan, live data. `W8_REWORDED` in the phone scan holds the 0DTE
map's removed line with bounds measured outside CI: check them on the first run, and empty the list once this is on main.

Next step: merge main once the four builds are on it, then push and read the first CI run.

## 2026-12-28: the last record rows (feat/last-records)

Objective: X7, C7 and R-X4 as one build; O4; what was left of R-S6, R-W10 and R-C4.

- Morning reads: shared/morningReads.ts (rules, words), server/morningReads.ts (tables morning_reads,
  morning_read_levels, morning_reads_start; its own timer). Four cards saved at 9:45 AM ET, by 10:00 at the latest, never
  written again. Graded with gradeFirstTouch on 1-minute bars that start after the save; the distance is 0.15% of the level.
- SPY's 1-minute bars are now stored too (protocolReplay.ts storeMinuteBars): one more price-history request a day.
- Stretch check: shared/stretch.ts, server/stretchRead.ts. Factors are a default; the owner has not named his.
- Long-dated ranges: server/longRange.ts, table long_flow_ranges, from chains already read, on the chain's clock.
- Mag 7 inferred spreads: shared/structures.ts spreadSet, from the stored chain reads.
- Saved lean calls counted: shared/tickerLean.ts countLeans. "Not made" cannot tell a ticker nobody opened from a read
  with too few inputs: neither leaves a row.

Not proven: nothing here has met live data. No morning has been saved or graded by a running server.
Next step: on the first live trading day, read /api/weekly-record/mornings after 10:00 AM ET and again after 4:20 PM ET.

## 2026-12-28: the record extended (feat/last-records-2)

Objective: close X7, C7 and R-X4. Same store and rule as feat/last-records. One request is added: SPY's daily bars, at most
once a morning, in the background budget, when the dark pool levels lack them.

- Levels by horizon, SPY: same day and 1 week from the chain the banner was just counted from (schwab.ts heldSpyChain).
  1 month is the banner's set and is not saved twice. 1 year is saved only when somebody already picked it that morning.
- Dark pool levels, SPY: kept under FINRA's file date (morning_reads.file_day), graded only in the next session, from
  daily bars already held (schwab.ts heldDailyBars), or the one request above. Still none: a missed morning.
- 13-week path: table models_weeks_record, one save a week from the Models build already made, each range graded on its own
  date's settled close. Counts give the separate end dates; a percentage needs 30 save days and 30 end dates.

Not proven: nothing has met live data. How often 1 year is held at 9:45 AM ET is not known; the missed count says it. Next step: read /api/weekly-record/mornings after 10:00 AM ET on the first live day.

## 2026-12-28: Regime rotation statistics (feat/rotation-stats, off feat/batch-4)

- One rule names a rotation (`shared/rotation.ts`): a pair passes the test corrected for every reading looked at. The
  headline, axis cards, chip and Edge Lab's tally all read it. `compositeZ` is gone; an axis carries `lead`, its pair.
- The chance test uses 1,999 draws in one pass (`regimeReplicate`), about 0.7 s for 21 readings on a busy machine, then cached.
- The sector map sends `pairs` (all 55) for averages; `edges` is only what the map draws. A missing return is null.
- Edge Lab's tally is printed, never stored or graded, so no record had to be versioned.
- Results, limits and what is not proven: `docs/CALC_CHECK_2026-12-22.md`.
