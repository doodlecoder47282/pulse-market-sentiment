# Physics engine: calculation specification for the crypto Majors model

Status: specification only. Nothing in this document is built, and nothing in it has been tested on the
desk's data. Written Dec 7, 2026 at the owner's request. BTC first, then ETH, SOL and LTC.

Readers: the owner (who can buy a call or a put and does not need the Greeks to read this) and the engineer
who will build it. Every formula is in plain text with each symbol defined. Section 0 is a short word list.

## 1. What the engine answers

Given what Bitcoin has done, how thickly it has traded at each price, and what the dollar, interest rates,
stock-market fear, the stock index, crypto leverage and the other coins are doing, the engine works out a
spread of prices Bitcoin could be at 1, 7, 30 and 90 days from now, the chance that it trades at a given
price level at least once before each of those dates, which price levels carry the most past trading, and
whether Bitcoin's day-to-day behaviour has recently changed enough that older history should not be
trusted. It answers "how far, how likely, and where"; it does not answer "which way" (section 6).

What the desk has today, for contrast:

- The Models tab does NOT use this engine. Its stock projections are sized from option prices
  (`server/tickerProjection.ts`, called from `server/stockProjection.ts`), with each side read separately
  from option spreads (`shared/impliedSides.ts`), the earnings move read from the step in implied variance
  (`shared/earningsJump.ts`), the gamma map scaled to the stock (`shared/gexScale.ts`), and a regression
  link to SPY (`betaToMarket` and `conditionalPaths` in `shared/stockProjection.ts`). The bands are saved
  and graded by `shared/projectionRecord.ts`.
- The Majors model (`shared/coinProjection.ts` and `server/coinProjection.ts`) is not on `main` on
  Dec 7, 2026; it was read from the branch `origin/feat/crypto-majors-model`. It sizes one day's change as
  the root mean square of the last 59 daily log changes, scales by the square root of the days, uses normal
  quantiles (0.674 and 1.2816), keeps the middle of every range at today's price, links each coin to
  Bitcoin (and Bitcoin to QQQ) by ordinary least squares over 60 shared closes, and lists the 7, 30 and
  90-day highs and lows. Its own header says it is not graded and that crypto's tails are fatter than its
  quantiles. That model is the baseline this engine has to beat (section 4).

## 0. Word list

| Word here | Meaning |
|---|---|
| log change | ln(today's close / yesterday's close). 0.025 is about 2.5%. Log changes add up over days, which is why every step works in them. |
| log price, x | ln(price). A step of 0.01 in x is about 1% in price anywhere on the scale. |
| swing size, sigma | The typical size of one day's log change (per day). |
| drift, mu | The average log change per day, if there is one. |
| fat tails | Large days happening more often than the bell curve allows. |
| density, p(x, t) | How the probability is spread over prices at time t. It always adds up to 1. |
| diffusion coefficient, D(x) | How fast the probability spreads out at price x: half the square of the local swing size, per day. |
| touch | Price trades at a level at least once before a date. Different from finishing beyond it on that date. |
| baseline | The stretch of days the current swing size is measured on. |

Units throughout: time in days (crypto trades every day, so calendar days); prices in US dollars; x and all
log changes are pure numbers; sigma is per square-root day; D is per day. Daily bars are UTC days from
Coinbase, the venue `server/coinProjection.ts` already reads.

## 2. Summary table

| # | Method | Its job | Inputs | Output | What the user sees |
|---|---|---|---|---|---|
| 1 | Process control (control limits, run rules, CUSUM) | Decide whether the recent days are one steady process, and from which date | Daily log changes; daily high and low | Baseline start date; swing size for that baseline; flags | One sentence: steady since a date, or changed on a date |
| 2 | Similar past conditions (1-D optimal transport distance) | Find past stretches that looked like now | Last 60 daily changes of BTC and of each matching input; all past 60-day windows | A list of matching days with a count of days and of separate stretches | "Looks most like N earlier days in M stretches", and what followed, with counts |
| 3 | Bayesian estimate (closed form or grid first; Metropolis-Hastings where needed) | Size the swings and the tails, with honest uncertainty | Baseline changes from step 1; priors | A weighted set of (swing size, tail) values | Wider ranges when the evidence is thin; the count behind them |
| 4 | Terrain (volume by price, option open interest, gamma regime) | Make the spread faster through thinly traded prices and slower through thick ones, if that is proven | Hourly bars; option open interest by strike; gamma tilt | A multiplier m(x) on the spread at each price; a list of thick areas | Ranked price areas; the fan bends only if the test passes |
| 5 | Forward equation (Fokker-Planck, the diffusion equation) | Carry the probability forward in time over the terrain | Steps 3 and 4 | The density of price at 1, 7, 30, 90 days | The path fan and the ranges |
| 6 | Backward equation (Feynman-Kac) | Chance of touching a level before a date; expected values | Same grid as step 5; the levels | Touch odds per level and horizon | "About 1 in 6 to trade at $X by a date" |
| 7 | Conditions | Let outside inputs in only where they are proven | Dollar, yields, VIX, SPX, funding, flows, breadth, calendar, speed | Matching variables, tested adjustments, or context lines | Context lines; an adjustment only with its record |
| 8 | Record | Prove or remove each part | Everything above, saved daily | Coverage, calibration, level record | A record line under every figure |

How the owner's pictures map onto this: (a) the forward spread into a density and the backward equation
from a final payoff are steps 5 and 6; (b) the 1, 2 and 3 sigma control chart is step 1; (c) the two-humped
side distribution is the mixed-process check in step 1; (d) limits recomputed after a change is the
re-baselining rule in step 1; (e) systematic against discretionary: the engine is the systematic half,
every rule fixed in advance and graded, and the decision stays with the person.

## 3. The pipeline

Notation used in every step:

- C_t: the daily close on UTC day t. H_t, L_t: that day's high and low.
- r_t = ln(C_t / C_(t-1)): the daily log change.
- x = ln(price); x_0 = ln(price now).
- h: a horizon in days, one of 1, 7, 30, 90.

History needed: every daily bar the exchange has. `server/sources/cryptoMajors.ts` `readDailyCandles`
reads the recent bars only; the engine needs a second reader that pages back through the same keyless
Coinbase Exchange candles endpoint and stores the bars (the page size, believed to be 300 bars per request,
is to be confirmed against the exchange's documentation). Bars are cleaned with `cleanCandles` from
`shared/coinProjection.ts`: a bad bar is dropped, never repaired.

### 3.1 Regime check (process control)

**Idea.** Treat the daily changes like parts coming off a production line: measure what "normal" looks
like, and raise a flag when the recent days are no longer coming from the same process.

**Why two charts.** A control chart for a factory watches the average. For prices the average daily change
is tiny next to the swing, and what really changes is the swing size. So the engine keeps one chart on the
change itself and one on its size, and only the size chart can restart the baseline.

**Calculation.**

1. Baseline. The changes r_t from the baseline start date b to yesterday, at most the last 250 and at
   least 30. On first run b is 250 changes back.
2. Baseline swing size, robust to a few wild days:
   sigma_0 = 1.4826 x median(|r_t - median(r)|) over the baseline.
   (The factory textbook uses the average moving range divided by 1.128; both estimate the same thing for
   bell-shaped data, and the median version is not dragged by one crash day. The plain root mean square,
   which `realizedVol` in `shared/coinProjection.ts` uses, is also computed and shown beside it.)
3. Standardised change: z_t = r_t / sigma_0. The centre line is 0, not the baseline average, for the same
   reason the Majors model projects no drift.
4. Chart A, the change itself. Limits at z = +/-1, +/-2, +/-3. Rules, each evaluated daily:
   - A1: one point beyond 3 (either side). Name on screen: "an outlier day".
   - A2: two of the last three beyond 2 on the same side.
   - A3: four of the last five beyond 1 on the same side.
   - A4: eight in a row on the same side of 0.
5. Chart B, the size. For each day take q_t = sqrt(|z_t|). Over the baseline compute its mean m_q and
   standard deviation d_q (for bell-shaped data these are about 0.82 and 0.35; the engine uses the measured
   values so that fat tails do not bias the chart). Standardise: y_t = (q_t - m_q) / d_q.
   Two running sums (CUSUM), both starting at 0 on day b:
   - Up_t = max(0, Up_(t-1) + y_t - k)
   - Down_t = max(0, Down_(t-1) - y_t - k)
   with k = 0.5 and decision level hh = 5 (both in standard deviations of y). A signal is Up_t > hh
   ("swings got bigger") or Down_t > hh ("swings got smaller").
6. A drift CUSUM on z_t with the same k and hh is kept for the record only (see "what counts").

**What counts as "the process changed".**

- Changed (the baseline restarts): chart B signals, or two A1 days inside any 10 days.
- Early warning (shown, baseline kept): A2 on either side, or one A1 day.
- One-sided run (shown, baseline kept, no drift added): A3, A4, or the drift CUSUM. A run says the last
  several days leaned one way. It is not evidence that the lean continues, and the engine does not turn it
  into a drift (step 3.7 holds the rule for that).

**How limits are recomputed afterwards.**

- Change date c: the day after the last day on which the signalling sum was 0. This is the standard CUSUM
  estimate of when the shift began.
- New baseline: changes from c onward. Both sums reset to 0.
- Until the new baseline holds 30 changes it is provisional: the swing size passed to later steps is
  max(old sigma_0, the new stretch's root mean square). The range is never made narrower on thin evidence.
- From 30 changes on, the new baseline's own sigma_0 is used and the old one is retired. This is the
  before-and-after chart in the owner's picture (d): one set of limits before the change date, a new set
  after it, both drawn.

**The two-humped (mixed) case.** Picture (c) is what a chart looks like when two different processes are
plotted as one. For daily price changes a mix of calm days and wild days does not show two humps in the
change itself (both kinds centre on zero); it shows them in the day's size. So the check runs on two
series over the baseline (needs at least 60 days): z_t, and g_t = ln((H_t - L_t) / C_t), the log of the
day's high-to-low range.

- Fit one bell curve and a mix of two (weights w and 1-w, means m1 and m2, spreads s1 and s2, each spread
  at least a tenth of the overall spread) by expectation-maximisation from three fixed starting splits,
  200 passes each.
- Score each fit: BIC = -2 x log-likelihood + (number of fitted values) x ln(n); 2 values for one curve,
  5 for two.
- Declare "mixed" only if all three hold: BIC(one) - BIC(two) > 10; the smaller weight is at least 0.2;
  and the separation |m1 - m2| / sqrt((s1^2 + s2^2) / 2) is above 2.

Handling, in this order:

1. If one date splits the days so that at least 90% of them fall on the "right" side of it (one kind
   before, the other after), it is a process change the CUSUM has not caught yet: treat that date as c.
2. Otherwise test whether a known label explains the two kinds: weekend against weekday; scheduled-event
   day against other days (`shared/macroCalendar.ts`). A label explains it when the mean squared change
   differs between the two groups beyond chance (variance-ratio test, p below 0.01, at least 20 days in
   each group). Then each group gets its own limits, and step 3.5 runs its clock faster on the wilder
   group's days.
3. Otherwise say so ("two kinds of day are mixed in this stretch and nothing the desk reads tells them
   apart") and keep one baseline. The fat-tailed estimate in step 3.3 is the model for exactly this case.

**Inputs.** Daily bars only. **Output.** Baseline start date, sigma_0, the root mean square beside it, the
count of changes, the flags, and any group multipliers.

**How it can be wrong.**

- The textbook false-alarm figures (about 1 point in 370 for A1 alone; about 1 in 92 with the run rules
  added, per the NIST handbook; about 1 in 465 for a CUSUM with k = 0.5 and hh = 5, a textbook figure
  quoted from memory) assume independent bell-shaped data. Daily crypto changes are neither: wild days
  cluster. The real alarm rates must be measured on shuffled and on real history in the tests before any
  wording depends on them.
- Because wild days cluster, chart B will signal several times a year. That is the point, but it means the
  baseline is often short, and a short baseline gives a noisy swing size.
- The change date is an estimate. A slow change has no single date.
- This must not become one more regime label. `docs/MASTER_FIX_LIST.md` item X3 ("one regime label") is
  open because the desk already shows several. The engine's flag is named for what it measures, "swing
  size changed", and feeds X3 when that lands; it is not shown as "regime". (A search of that file on
  Dec 7, 2026 for "Majors" and for "SNIPR" found neither word, so nothing there constrains this engine
  beyond X3 and the Models build list.)

### 3.2 Similar past conditions (optimal transport)

**Idea.** Find the past stretches whose mix of small and large days looked most like the last 60 days, and
look at what followed them, with honest counts.

**What is compared.** For a window ending on day s, the sample A_s is the 60 daily log changes ending on
s. The current window is A_t. One such sample is built for BTC and one for each matching variable in step
3.7 (for a yield, daily changes in percentage points; for an index or a ratio, daily log changes).

**The distance.** For two samples of equal size n = 60, sort each from smallest to largest, a_(1..n) and
b_(1..n). The 1-D Wasserstein-1 distance is

    W1 = (1/n) x sum over i of |a_(i) - b_(i)|

in the units of the samples (0.004 means the two sorted lists differ by 0.4 percentage points per day on
average). In words: the least total distance probability has to be moved to turn one histogram into the
other. In one dimension the sorted pairing is the optimal plan, so no optimisation is run. Identical
samples give 0; shifting every value by c gives |c|.

Two versions per variable: raw (dominated by swing size) and shape (each window first divided by its own
root mean square, so only the shape of the distribution counts).

**Combining variables.** For variable v, divide its W1 by the median of that W1 over all eligible past
windows, so every variable is in the same unit ("times a typical distance"). The composite distance is the
plain average over the variables present on both dates. Weights are equal and are not fitted. BTC's own
raw and shape distances are always included; a past window needs at least two further variables present
to be eligible for the composite, otherwise it is compared on BTC alone and labelled so.

**Eligible windows.** Ends s with s <= t - 60 (no overlap with the current window) and s + h <= t (what
followed is already known for horizon h).

**Matches.** The nearest 5% of eligible end days by composite distance are "matching days". Neighbouring
end days share 59 of their 60 days, so they are not independent: matching days closer than h days to each
other are joined into one "separate stretch" for horizon h (the same idea as the n / horizon rule in
`shared/projectionRecord.ts`).

**Minimum-count rule.** Fewer than 30 matching days: no figure, and the line says why. With 30 or more,
every sentence carries both counts (matching days and separate stretches). Any statement that one thing
followed more often than another is made only when it clears two standard errors computed on the count of
separate stretches, not of days.

**What the matches are used for.**

- A context sentence on what followed (how often higher, the middle half of the outcomes), with counts.
- A second opinion on the range: the matched outcomes, each scaled by (today's swing size / that window's
  swing size), give an empirical range that is shown beside the engine's.
- A candidate adjustment: the ratio of realised variance in the h days after a match to the variance
  inside the matched window. If swings reliably grew or shrank after similar stretches, that ratio would
  scale the clock in step 3.5. It is an adjustment like any other and must pass the rule in step 3.7.

**Option-implied distributions.** Where a listed option chain exists, the priced distribution is a better
"shape now" than 60 past days. For SPX and stocks the desk already builds it (`pricedCurve` in
`shared/impliedSides.ts`). For BTC the public Deribit market-data API (keyless; endpoint names to be
confirmed) lists every option with its open interest and mark, and the same spread method applies. The
desk has no saved history of option chains (the build list in `docs/MASTER_FIX_LIST.md` says the dealer
levels "have never been tested on history" for that reason), so priced distributions cannot be matched
against the past yet. They are saved daily from the first build and join the matching once a year of them
exists; until then the priced range is shown beside the engine's as a cross-check.

**"The news that followed".** The desk has no dated archive of past headlines (`server/cryptoContext.ts`
reads live feeds and keeps receipt times only). For past matches the engine can list the scheduled
releases that fell in the following days from the calendar, and nothing else. Headlines are saved from the
first build so that later matches can show them. No sentence says why price moved.

**Inputs.** Stored daily bars; stored daily series for each matching variable. **Output.** Matching days,
separate stretches, the distances, what followed.

**How it can be wrong.**

- Bitcoin has about 11 years of daily bars on this venue: roughly 4,000 windows but only about 130
  independent 30-day stretches and about 45 independent 90-day stretches in all of history. At 90 days
  the method will almost always say "too few separate stretches to judge", and that is the correct answer.
- "Looked alike" on 60 days of changes says nothing about why. Two alike stretches can sit in different
  worlds (2017 and 2025 are not the same market).
- The nearest 5% is a choice. So is 60 days. Both are fixed before testing and not tuned afterwards.
- Honest comparison: the raw distance mostly measures swing size. Matching on swing size alone (the
  nearest 5% by |ln(sigma_s / sigma_t)|) is far simpler. The transport distance stays only if its matches
  give a better-scored range than that (section 4).

### 3.3 Parameter estimation (Bayesian; Metropolis-Hastings where it is needed)

**Idea.** Instead of one number for the swing size, keep the whole spread of values the data allow, so
that thin evidence shows up as a wider range.

**The model.** Over the baseline from step 3.1 (n changes):

    r_t = mu + sigma x e_t

where e_t follows a Student-t curve with nu degrees of freedom, rescaled to have variance 1. Small nu means
fat tails; nu above about 30 is practically the bell curve. Three unknowns: mu (per day), sigma (per
square-root day), nu (a pure number, above 2).

The log-likelihood of one day is

    lgamma((nu+1)/2) - lgamma(nu/2) - 0.5 x ln(pi x (nu-2)) - ln(sigma)
      - ((nu+1)/2) x ln(1 + (r_t - mu)^2 / ((nu-2) x sigma^2))

and the total is the sum over the baseline. lgamma is the log of the gamma function.

**Priors** (what is assumed before the data, stated so they can be argued with):

- mu: bell curve centred on 0 with standard deviation 0.0015 per day. Centred on 0 because the desk has no
  evidence of a drift; wide enough to allow one.
- ln(sigma): bell curve centred on ln(sigma_long), standard deviation 1, where sigma_long is the root mean
  square of the coin's whole stored history. Weak: it only stops absurd values on a 30-day baseline.
- nu: Gamma with shape 2 and rate 0.1, restricted to 2.1 <= nu <= 60 (a common weak choice that favours
  neither very fat nor bell-shaped tails).

**When the simple estimate is enough, and it usually is.**

- For sigma alone under a bell curve the answer is closed form: the predictive for the next change is a
  Student-t with n degrees of freedom scaled by the root mean square. With n = 59 that is almost exactly
  what the Majors model already does. No sampler is needed, and none should be run.
- mu cannot be learned from a baseline of this length. Its standard error is sigma / sqrt(n): with
  sigma = 0.03 and n = 250 that is about 0.0019 per day, larger than any drift worth the name. The
  posterior for mu is always wide and always includes 0.
- That leaves sigma and nu: two unknowns. A fixed grid (60 values of ln(sigma) by 40 values of nu, 2,400
  likelihood evaluations) gives the exact posterior with no randomness and no convergence question. This
  is the recommended first build.

Metropolis-Hastings earns its place only when the unknowns outgrow a grid: pooling the four coins in one
model, a two-state (calm and wild) model, or tested adjustments that add coefficients. It is specified
here so it can be built once and checked against the grid.

**Metropolis-Hastings, specified.**

- State: theta = (mu, a, b) with a = ln(sigma) and b = ln(nu - 2), so every value is allowed on the whole
  line.
- Target: log-posterior(theta) = log-likelihood + log-prior(mu) + log-prior(a) + log-prior(nu) + b.
  The last "+ b" is the change-of-variable term for sampling b instead of nu; leaving it out is the classic
  mistake.
- Proposal: theta_new = theta + a bell-shaped step with independent components. Starting step sizes:
  sigma_hat / sqrt(n) for mu, 1 / sqrt(2n) for a, 0.5 for b, each times 1.4. The step is symmetric, so the
  acceptance ratio needs no correction term.
- Accept with probability min(1, exp(log-posterior(new) - log-posterior(old))); otherwise keep the old
  value and count it again.
- Four chains from spread-out starts (the grid's 5th, 35th, 65th and 95th percentile values). Each chain:
  1,000 burn-in steps during which each step size is nudged every 100 steps towards an acceptance rate
  between 20% and 40%, then frozen; then 5,000 kept steps. 24,000 likelihood evaluations in all.
- The random numbers come from a seeded generator (seed from coin and date), so a run can be repeated
  exactly and tested.
- Convergence checks, all required: split R-hat below 1.01 for each unknown (each chain cut in half,
  between-half variance compared with within-half variance); effective sample size above 400 for each
  unknown; acceptance rate between 15% and 50%. On failure: run once more at double length; on a second
  failure use the grid answer and log the failure. The sampler never silently feeds a forecast.

**How the uncertainty carries into the forecast.**

- Take J = 8 equal-weight values of sigma from the posterior (the mean of each eighth), each with the nu
  that goes with it.
- Fat tails as a variance multiplier: a Student-t day is a bell-curve day whose variance has been
  multiplied by w = (nu - 2) / G, with G drawn from a chi-square curve with nu degrees of freedom (w
  averages 1). Over h days the multiplier is W_h = the average of h such draws. For each h, 20,000 seeded
  draws of W_h are reduced to 8 equal-weight values.
- That gives 64 equally weighted (sigma_j, W_k) pairs per horizon. Each pair is a variance for the
  horizon: v = sigma_j^2 x W_k x (clock days for h, step 3.5). The forecast density is the average of the
  64 densities. Mixing bell curves of different widths is what makes the tails fat and the range wider
  when the baseline is short.
- Drift: the forecast keeps the middle at today's price, as the Majors model does. The uncertainty in mu
  still widens the range: variance h^2 x Var(mu) is added at horizon h (at 90 days, with a standard
  deviation of 0.001 per day for mu and sigma = 0.03, this widens the range by about 5%). The centre moves off today's price
  only through a tested adjustment (step 3.7).

**Inputs.** Baseline changes. **Output.** The 64 weighted pairs per horizon; posterior summaries with n.

**How it can be wrong.**

- The W_h step assumes one day's wildness is independent of the next. It is not: wild days cluster, so the
  true 7 and 30-day tails are fatter than this. The record will show it as a wide band that holds less
  than 8 in 10; the fix is then a persistence term, added only on that evidence.
- Priors matter on a 30-day baseline. The record line states n.
- A Student-t with one tail value for both sides cannot describe a market whose crashes are larger than
  its rallies. Sides are read from option prices when available (`shared/impliedSides.ts`), not from this
  model.

### 3.4 The terrain

**Idea.** Price moves quickly through prices where little has traded and slowly through prices where a lot
has traded; if that is true and measurable, the spread should run faster in thin areas and slower in thick
ones.

**Volume by price.** Over the last 180 days of hourly bars (same keyless Coinbase candles endpoint, hourly
granularity), spread each bar's volume evenly over the log prices between its low and high, in steps of
dx, exactly as `volumeAreas` in `shared/volumeAreas.ts` spreads an unusual bar's dollars; weight each bar
by exp(-age in days / 90). The result is V(x): weighted coin volume per step of log price. Smooth it with
a bell-shaped kernel of width 0.5% of price.

**From volume to a speed multiplier.**

    m_raw(x) = (V_typ / (V(x) + 0.05 x V_typ)) ^ gamma,  clipped to between 1/2 and 2

where V_typ is the median of V over the prices visited in the last 180 days and gamma is a single exponent.
Then m(x) = m_raw(x) / (the average of m_raw at the last n daily closes), so that the swing size measured
in step 3.3 (which was measured while price walked this terrain) is preserved on average. Above the
highest and below the lowest traded price, m is held at its clip.

The local diffusion coefficient is D(x) = 0.5 x sigma^2 x m(x), per day. The local swing size is
sigma x sqrt(m(x)): between 0.71 and 1.41 times the average at the clips.

**gamma starts at 0.** With gamma = 0, m = 1 everywhere and the terrain does nothing. The claim "thin moves
fast" is trading folklore until tested here. The test, on history, using for each day only bars before
that day: regress ln(r_(t+1)^2 / sigma_t^2) on ln(V(x_t) / V_typ). The claim needs a negative slope. gamma
moves to 0.25 or 0.5 only if the slope is negative and clears the rule in step 3.7 in both halves of the
history; the value is chosen from those two by the score in section 4, once, and then frozen.

Whether or not gamma is ever non-zero, V(x) gives the ranked "big areas of volume" in the outputs. That use
needs no proof of an effect; it is a description of where trading happened.

**Option open interest by strike.** From the BTC option listing (step 3.2), sum open interest by strike
for expirations inside the horizon. Large strikes are listed as levels. As a terrain effect (hedging
damping moves near heavily held strikes) it would enter as m(x) x (1 - beta x K(x)), K being open interest
smoothed over +/-1% of price and scaled to a maximum of 1, with beta starting at 0. Two reasons it starts
at 0: nobody outside the dealers knows which side they hold, the same limit `shared/gexScale.ts` states for
stocks; and the desk has no history of crypto option chains to test on.

**Gamma regime (SPX-linked assets).** For SPX and stocks the desk has the gamma map's tilt
(`gexScale`): net over gross, from -100% to +100%. In the model, a call-side lean means hedging works
against moves and a put-side lean adds to them. As a terrain term it scales the whole swing size:
sigma x exp(-c x tilt / 100), with c starting at 0 and tested like any adjustment. For BTC the SPX gamma
regime is context only: it reaches BTC through the measured link to QQQ (`linkTo`), which often explains
a small share of BTC's movement, and that share is printed with the link.

**The hydrodynamic reading, as far as the source supports it.** The owner's fifth source is "Hydrodynamics
of Markets" (A. Lipton, Cambridge Elements, 2024). Its "hydrodynamics" is mathematical: it shows that a
family of wave solutions from fluid mechanics (Kelvin waves) solves the forward and backward equations of
a wide class of price models in closed form (Black-Scholes, Heston, Ornstein-Uhlenbeck, Feller and
others), and applies that to options, swaps, bonds and automated market makers. In the text reached for
this spec (section 7) it does not model order flow, order books, liquidity as viscosity, or pressure, and
it does not build a diffusion coefficient from volume. So:

- What this spec takes from it: the forward and backward equations as a matched pair (steps 3.5 and 3.6),
  and the lesson that when the coefficients are simple, closed forms exist and a grid is unnecessary.
- What this spec does NOT attribute to it: "pressure" (one-sided order flow) and "viscosity" (thick
  trading resisting movement). Those are this desk's own metaphor for the terrain above. They are stated
  as a hypothesis with a test, not as a result from the literature read.

**Inputs.** Hourly bars; option listing; gamma tilt. **Output.** m(x) on the grid; ranked volume areas;
strike list.

**How it can be wrong.**

- Volume on one exchange is not the market's volume.
- Old volume may mean nothing to today's holders; the 90-day decay is a guess.
- Thick areas are also where price spent time, so "price is slow where volume is thick" is partly true by
  construction. The test above uses only earlier bars for that reason, and even so may only be measuring
  that quiet periods follow quiet periods. If the slope vanishes once the recent swing size is controlled
  for, gamma stays 0.

### 3.5 The forward equation

**Idea.** Start with all the probability at today's price and let it spread out day by day, faster where
the terrain is thin, to get the full spread of prices at each date.

**The equation.** Price in logs follows dx = a(x) dt + sqrt(2 D(x)) dW: a push a (per day; 0 unless an
adjustment is proven) and random shocks sized by D. The density p(x, t) then obeys the Fokker-Planck
equation:

    dp/dt = - d/dx [ a(x) p ] + d2/dx2 [ D(x) p ]

with p at t = 0 concentrated at x_0 and the total always 1.

**A choice that matters.** With D inside both derivatives (the form above), probability lingers where D is
small: thick areas hold price, and with a = 0 the average log price stays exactly where it started. The
neutron equation instead has D between the derivatives, d/dx [ D dp/dx ], under which nothing lingers. The
two differ by a push equal to the slope of D. Neither is "the physics" for prices. The engine uses the
form above because it keeps the average log price fixed with no hidden drift; the other form is a
one-line change in the solver and is scored against it in section 4.

**The neutron diffusion analogy: what maps and where it breaks.**

| Reactor (the MIT lecture) | Here | Holds? |
|---|---|---|
| Neutron flux at a position | Probability density at a log price | Yes, as mathematics |
| Diffusion coefficient D of the material | 0.5 x local swing size squared | Yes; but the lecture's D is a measured material property and ours is an estimate |
| Leakage through the surface | Probability crossing a level (used in step 3.6) | Yes |
| Absorption | None in the forward problem; a touched level in the backward problem | Partly |
| Fission source, and the multiplication factor k | Nothing | No. Probability is not created: the total stays 1. There is no critical size and no chain reaction in this equation |
| Zero flux just outside the physical edge | A level treated as absorbing | Only as bookkeeping: a price level is not a wall, and nothing stops price there |
| Steady state (the lecture solves for the shape that persists) | Not used: the spread over time is the whole point | No |

One result does carry over usefully. In a slab with absorbing faces a distance Wd apart, the lowest mode
decays at rate D x (pi / Wd)^2 (the lecture's geometric buckling). Here: the chance that price is still
inside a band of log width Wd, started from its middle, falls off at late times as
(4 / pi) x exp(-D x (pi / Wd)^2 x t). That is an exact check for the solver (section 5) and a plain
reading: halve the band's width and price leaves it four times as fast.

The tempting extension, leverage as fission and liquidations as a chain reaction with a "critical" level
of open interest, is not in the equation and must not be shown as if it were. Funding and open interest
enter through step 3.7 like every other input.

**The clock.** With a = 0, changing sigma only changes how fast time runs. Define variance time
tau = sigma^2 x W x (clock days), where clock days for horizon h is the sum over the next h days of that
day's multiplier (1 for an ordinary day; the group multipliers from step 3.1 for weekends or scheduled
events, scaled to average 1 over the baseline). Then p(x, t) = P(x, tau) where P solves

    dP/dtau = d2/dx2 [ 0.5 x m(x) x P ]

So ONE solve in tau, with snapshots kept, serves all 64 (sigma, W) pairs and all four horizons: each pair
just reads the snapshot at its own tau (linear interpolation between stored steps). If a proven adjustment
makes a non-zero, this shortcut is lost and the solve runs once per sigma value (8 solves).

**Numerical scheme.**

- Two grids, both uniform in x and centred on x_0. Let s_1 be the median posterior sigma.
  - Near grid (1 and 7 days): dx = s_1 / 15; half-width 6 x (largest tau needed for 7 days)^0.5.
  - Far grid (30 and 90 days): dx = s_1 / 6; half-width 6 x (largest tau needed for 90 days)^0.5.
  - For sigma = 0.03 that is dx = 0.002 and 0.005 (0.2% and 0.5% price steps) and about 1,000 points
    each. Hard cap 4,001 points; beyond it dx is widened and the result is flagged.
- Cells hold mass P_i x dx. With c_i = 0.5 x m(x_i):

      dP_i/dtau = ( c_(i+1) P_(i+1) - 2 c_i P_i + c_(i-1) P_(i-1) ) / dx^2

- Start: a bell curve of standard deviation 3 dx centred at x_0, and the clock started at the tau that
  width corresponds to (9 dx^2 / m(x_0)), so no time is lost.
- Time stepping: Crank-Nicolson (the average of the explicit and implicit step), solved each step as a
  three-diagonal system. Step dtau = 4 dx^2. The first four steps are fully implicit half-steps (Rannacher
  start) so the sharp starting shape does not ring.
- Stability condition, stated for the tests: the fully explicit scheme is stable only if
  dtau <= dx^2 / (2 x max c) = dx^2 / 2 at the clip. Crank-Nicolson is stable at any step; its risk is
  ringing, not blow-up, which the start-up steps and the positivity check below cover.
- With a non-zero a: central differences for the push term while |a| x dx / (2 D) < 1 everywhere (true by
  a wide margin for any plausible a); otherwise upwind.
- Boundaries: zero flux at both ends of the grid (nothing leaves). These ends are not physical; they are
  placed far enough away not to matter, and that is checked.
- Checks on every snapshot, each a hard failure that falls back to the closed form below and is logged:
  - conservation: |sum of P_i x dx - 1| < 1e-9;
  - positivity: no cell below -1e-12; total negative mass below 1e-6;
  - edges: mass within 3 cells of either end below 1e-6 (otherwise the grid is rebuilt 1.5 times wider);
  - mean: with a = 0, |sum of x_i P_i dx - x_0| < 1e-6.

**When no grid is needed.** With flat terrain (m = 1, which is the starting state) and a = 0, P is exactly
a bell curve in x with variance tau: the quantile at probability q is
price x exp(z_q x sqrt(tau)), z_q the bell-curve quantile, averaged over the 64 pairs by mixing the
cumulative curves. This is the first build, and it stays as the fallback and as the test oracle for the
grid.

**Inputs.** The 64 pairs; m(x); clock multipliers. **Output.** The cumulative curve of price at each
horizon; from it q10, q25, q50, q75, q90 (the same five marks `HorizonBand` in `shared/coinProjection.ts`
carries, so the two can be compared mark for mark).

**How it can be wrong.**

- A diffusion has no gaps. Crypto gaps on news. The fat-tail mixing widens the spread but cannot place a
  jump on a date.
- Everything rests on sigma staying what the baseline says for the whole horizon. At 90 days it will not.
- The form of the equation (the "choice that matters") is an assumption with a test, not a derivation.

### 3.6 The backward equation (Feynman-Kac)

**Idea.** Work backwards from a question about the future ("did price trade at $X before the date?") to
today's odds of the answer being yes.

**The equation.** For a level at log price ell and a date T, let u(x, s) be the chance of touching ell
within the next s days when price is at x. Then

    du/ds = a(x) du/dx + D(x) d2u/dx2

with u = 1 at x = ell for all s (once touched, always touched), u = 0 at s = 0 for every other x, and zero
slope at the far end of the grid. The answer is u(x_0, T). Note D now sits outside the derivatives: this
operator is the mirror image (the adjoint) of the forward one.

The same form gives any expected value. For a function f of the final price, f(x, s) = the expected value
of f(X_T) given price x with s days to go solves the same equation with f at s = 0 as the starting
condition and no condition at ell. Uses: the chance of finishing above a level (f = 1 above, 0 below); the
chance of finishing inside a band; the average final price beyond a level. These are the "expected values"
in the owner's picture (a).

**On the grid.** Same grids and time steps as step 3.5. For cell i:

    du_i/dtau = c_i x ( u_(i+1) - 2 u_i + u_(i-1) ) / dx^2

which is exactly the transpose of the forward matrix. The level's cell and everything beyond it is held at
1. One solve per level per grid in variance time; the value at x_0 is stored at every step, and each
(sigma, W) pair reads it at its own tau, as in step 3.5. Levels: up to 12 per coin (step 3.8).

**Checks.**

- Duality: for any f, the sum over i of P_i(T) x f_i x dx from the forward solve must equal the backward
  value at x_0, to 1e-8. This ties the two solvers together and catches most coding errors.
- Flat-terrain touch odds match the closed form below to 1e-3.
- Two-level check: with a = 0, the chance of reaching an upper level before a lower one (no time limit) is
  (x_0 - lower) / (upper - lower) in logs, for ANY terrain. So terrain changes when a level is reached,
  not which of two levels is reached first. This is worth knowing before expecting too much of step 3.4.

**Closed form (flat terrain), and how touch differs from finish.** With d = |ell - x_0|, variance tau and
a = 0:

    chance of finishing beyond the level = N(-d / sqrt(tau))
    chance of touching it by then        = 2 x N(-d / sqrt(tau))

where N is the bell curve's cumulative function. Touch odds are twice the finish odds: for every path that
ends beyond the level there is a mirror path that touched it and came back. Example with sigma = 0.03 and
a level 10% above (d = 0.0953) at 30 days (tau = 0.027, sqrt = 0.164): finishing above is about 28 in 100;
trading there at least once is about 56 in 100. With a push a over t days and s = sigma:

    touch = N((a t - d) / (s sqrt(t))) + exp(2 a d / s^2) x N((-d - a t) / (s sqrt(t)))

Both are averaged over the 64 pairs.

**Inputs.** Grid, m(x), the pairs, the levels. **Output.** Per level and horizon: touch odds, finish-beyond
odds.

**How it can be wrong.**

- The model watches price continuously; the grade uses daily highs and lows from one exchange. A wick on
  another venue does not count; a one-second wick on this one does.
- Touch odds are more sensitive to the tails and to gaps than the range is. Expect them to need the most
  correction.
- Odds for far levels (under 5 in 100) rest on the tail model and should be shown as "under 1 in 20", not
  as a figure.

### 3.7 Conditions

**Idea.** Outside inputs are allowed to change a number only when the history shows, twice over, that they
do.

**Three roles.**

- M, matching variable: the input's last 60 daily changes join the similarity step (3.2). It influences
  which past stretches are compared, and changes no number directly.
- A, tested adjustment: the input scales the swing size (the clock) or sets a push a. Off until proven.
- C, context: a dated sentence, as `macroLines` in `shared/coinProjection.ts` writes today ("Context only:
  these readings are not inputs to the ranges").

**The rule for an adjustment.** Each candidate is written down before it is run: the input, its exact
form, the thing it adjusts, the horizon. Then:

1. Split the stored history into its earlier and later half by date.
2. In each half, on non-overlapping h-day blocks, regress the target on the input: for swing size the
   target is ln(realised variance over the next h days / the variance the engine expected); for a push it
   is the next h-day log change divided by its expected standard deviation.
3. The effect must have the same sign in both halves, |t| of at least 3 in each half (not 2: see the
   warning), and at least 30 blocks in each half.
4. If it passes, it enters at half its measured size, is saved with its version, and is graded live. It is
   removed if, after 40 further independent blocks, the engine with it does not score better than without.

**Warning on testing many inputs.** The table below holds about 15 inputs. With two targets and four
horizons that is about 120 tests. At the usual 1-in-20 bar, six would pass by luck alone, and each lucky
pass would be shown as a finding. Hence: one pre-written form per input, the higher bar of |t| >= 3 in
both halves, the count of tests run printed beside any that pass ("1 of 23 tested inputs passed"), and no
re-running with a different lookback after a failure.

| Input | Where the desk gets it | Form | Role | Notes |
|---|---|---|---|---|
| Dollar | FRED DTWEXBGS, already stored (`server/cryptoContext.ts`, `fred_series`) | Daily log change; 20-day log change | M; C | Published with a lag; the stored series is the latest revision, so the backtest is slightly kinder than live |
| 10-year and 2-year yields | FRED DGS10, DGS2, already stored | Daily change in percentage points; 10-year minus 2-year | M; C | Candidate A for swing size |
| VIX level | Desk's VIX read (`shared/vixLine.ts`); history from Cboe's public daily file (keyless; address to be confirmed) | ln(VIX); daily log change | M; A candidate (swing size) | The most plausible adjustment: stock fear and crypto swings often rise together. Still has to pass |
| VIX term structure | VIX and VIX3M, same sources | VIX / VIX3M | M; C | |
| SPX turning-point side | The desk's one server source for the turning point (`docs/MASTER_FIX_LIST.md` X1) | Above or below | C | No saved history of option chains, so it cannot be tested yet. Saved daily from the first build |
| SPX priced move | The SPX projection's bands | The market's middle half | Conditional paths only | Stays what it is today: "if the market finishes at ... the usual link puts the coin at ..." via `linkTo` / `conditionalPaths`. Not an adjustment |
| Funding | `shared/cryptoFunding.ts` via `server/sources/cryptoDerivs.ts` (Bybit, OKX; BTC, ETH, SOL only) | 7-day average rate per 8 hours | M; A candidate (swing size, tails) | The live module keeps 3 hours in memory; history needs the venues' public funding-history endpoints (keyless; to be confirmed). No LTC |
| Open interest | Same module | Change only (the module shows no absolute figure because the unit is not documented) | M; C | Same history gap |
| ETF flows | No keyless official source found | Daily net dollars | C, and only if a source is agreed | Not integrated today. Not to be scraped without the owner's decision |
| Stablecoin supply | DefiLlama's public stablecoin series (keyless; to be confirmed) | 30-day log change | M; C | `server/cryptoContext.ts` states it is not integrated and that chain TVL is not a substitute |
| Breadth of other coins | Coinbase daily bars for ETH, SOL, LTC (already read) | Share above their own 30-day average; average pairwise correlation of daily changes over 60 days | M; C | For the alts, Bitcoin itself stays the link (`linkTo`) |
| Scheduled events | `shared/macroCalendar.ts` | Event day or not, by type | A candidate (clock multiplier on that day) | Tested as the ratio of mean squared change on event days to other days, with both counts, the way `shared/earningsJump.ts` separates a report's lump from ordinary days |
| Speed | Daily bars | 10-day log change / (sigma x sqrt(10)) | M; A candidate (push) | |
| Acceleration | Daily bars | Speed today minus speed 10 days ago | M | |
| Stretch | Daily bars | (x - average x over 50 days) / (sigma x sqrt(50)) | M; A candidate (push) | Speed and stretch are the most-mined inputs in all of market research; they get no leniency on the rule |

"Speed, acceleration and stretch" are what "physics TA" amounts to once defined: each is a pure number
(a move divided by the move expected from the swing size), so it means the same on any coin at any price.

**How it can be wrong.** A real effect can fail the both-halves rule because it only existed in one era;
the rule accepts that loss on purpose. An effect can pass and then stop; the live record removes it.

### 3.8 Outputs and wording

All figures in the examples below are invented to show the wording. House rules apply: plain words, dates
in full, a rate never without its count, never who traded or why, never buy or sell, no emojis.

**Path fan.** One chart per coin: today's price at the left; shaded bands for the middle half and the
middle 80% widening to each of the four dates (Dec 8, 2026; Dec 14, 2026; Jan 6, 2027; Mar 7, 2027); the
Majors model's band drawn as a thin outline for comparison; level lines labelled at the right edge. The
fan has no centre line with an arrow.

> "The shaded fan is the spread of prices the engine gives BTC from today's $91,400: by Dec 14, 2026 the
> middle half is $87,600 to $95,400 and the middle 80% is $84,200 to $99,200. It is sized from the 143
> daily changes since BTC's swings last changed size on Jul 16, 2026. It is a range, not a direction."

**Range, per horizon.**

> "By Jan 6, 2027 (30 days): $74,900 to $111,600 (middle 80%); middle half $82,700 to $101,000. The range
> from the last 60 closes alone is $76,800 to $108,800. Record: the engine's middle 80% has held the close
> 31 of 38 times at this horizon, replayed on history; 2 of 2 live. Too few live to judge."

**Touch odds, per level.**

> "$100,000 (9.4% above): about 1 in 6 to trade there at least once by Dec 14, 2026, and about 1 in 13 to
> finish above it that day, by the engine's calculation from 143 daily changes. Record for odds between
> 10 and 25 in 100: touched 7 of 41 times."

> "$70,000 (23.4% below): under 1 in 20 to trade there by Dec 14, 2026."

Before any record exists the last sentence reads: "Not graded yet: 0 of the 40 checks this needs."

**Ranked levels.** Up to 12 per coin, each tagged with its source: volume areas ranked by share of volume;
the 7, 30 and 90-day highs and lows from `recentLevels`; option strikes by open interest; round numbers
only when one of the others sits on them.

> "Heaviest traded area below: $86,400 to $87,100. 6.2% of BTC's volume on Coinbase over the 180 days to
> Dec 6, 2026 changed hands there. Price was last inside it on Nov 29, 2026."

> "Largest option strike above: $100,000, with 18,400 BTC of open interest in expirations to Jan 6, 2027,
> read Dec 7, 2026. Open interest shows where contracts sit, not which way their holders lean."

**Regime flag.**

> "Steady: BTC's daily swings have been the same size since Jul 16, 2026 (143 days). Typical day: 2.4%."

> "Changed: BTC's daily swings grew on Nov 18, 2026; 13 of the 19 days since were larger than the typical
> day before it (2.1%). Until Dec 18, 2026, when 30 days will have passed, ranges use the larger of the
> old and the new size."

> "An outlier day: Dec 3, 2026 moved 8.9%, more than three times the typical day (2.4%). One such day does
> not restart the measurement; a second by Dec 13, 2026 would."

> "Two kinds of day are mixed in the last 143: weekends moved 1.5% on a typical day (41 days) and weekdays
> 2.7% (102 days). Ranges count each kind at its own size."

**Similar stretches.**

> "The last 60 days look most like 212 earlier days in 9 separate stretches between Feb 3, 2016 and
> Apr 22, 2025. Thirty days after those, BTC was higher 121 of 212 times (5 of the 9 stretches): too few
> separate stretches to read anything into that."

> "No comparison is shown for SOL at 90 days: 22 earlier days match, and at least 30 are needed."

**Conditions.**

> "Context only: the broad dollar index is 121.84 as of Dec 4, 2026, up from 120.90 over the last 5
> readings. It is not an input to the ranges."

> "One adjustment is switched on: when the VIX is above 25, BTC's range is widened by 12%. It held in both
> halves of the history (64 and 71 thirty-day stretches) and is 1 of 23 inputs tested that passed. Live
> record: 0 of the 40 stretches it needs."

## 4. Proof

**What is saved, once per coin per UTC day at the first build after midnight UTC** (one row, with a rules
version so a change of method starts a new record, as `PROJECTION_RECORD_RULES` does):

- price at save; the baseline (start date, n, sigma_0, root mean square, flags);
- posterior summary (sigma and nu: median and 10th to 90th);
- per horizon: q10, q25, q50, q75, q90 from the engine, and the same five from `buildCoinModel` (the
  baseline to beat), and from each switched-off variant being scored (terrain on, the other equation
  form, swing-size-only matching);
- per level (price, kind, source): touch odds and finish-beyond odds per horizon;
- the similar-stretch counts; every input in step 3.7 with its own date; any adjustment in force.

Nothing is ever rewritten. The split guard in `shared/projectionRecord.ts` is not needed for coins, but a
bar gap is handled the same way: a target day with no bar is not graded.

**How each output is graded.**

- Range coverage: as `gradeHorizon` and `verdict` in `shared/projectionRecord.ts`. The close on the target
  date inside q10 to q90 should happen 8 in 10 times, inside q25 to q75 5 in 10. Rows saved on
  neighbouring days overlap, so tries = rows / horizon, and a band is called too narrow or too wide only
  beyond two standard errors.
- Range quality against the baseline: coverage alone rewards a uselessly wide band. So each range also
  gets an interval score: width of the 80% band in logs, plus (2 / 0.2) x the distance by which the close
  missed the band, if it missed. Lower is better. The engine must have a lower average score than the
  Majors baseline; otherwise it adds nothing.
- Touch-odds calibration by bucket: buckets 0 to 10, 10 to 25, 25 to 50, 50 to 75, 75 to 100 in 100. For
  each: the average stated odds, and how many of the levels were in fact touched (daily high or low
  reaching the level before the date). Only one level per coin per horizon per non-overlapping h-day block
  counts as a try (the nearest level above and the nearest below, alternating), because levels on the same
  day are not independent.
- Level hold or break: a level is "met" the first day the high or low reaches it. Three days later: "held"
  if the close is back on the side it came from by at least a quarter of the typical day; "broke" if it is
  beyond by that much; otherwise "neither". The same is done for control levels: prices at the same
  distance from the then-current price that no source marked. A level source is worth showing only if its
  held share differs from the controls' beyond chance. (`server/volumeAreaRecord.ts` and
  `server/levelRecord.ts` exist for the stock side; they were not read for this spec and should be reused
  if they fit.)
- Regime flag: after each "changed" call, was the realised swing size over the next 30 days closer to the
  new figure than to the old one? Counted.

**Sample sizes before a figure is shown.**

| Output | Shown from | Why |
|---|---|---|
| Range verdict ("too narrow", "about right") | 20 tries per horizon: 20 days at 1 day, 140 at 7, 600 at 30, 1,800 at 90 | Same as `MIN_GRADED`. At 30 and 90 days the live record cannot get there in useful time, so the record line shows the replay on history, labelled as replay, beside the live count |
| Touch-odds record | 40 tries in the bucket | Two standard errors at 40 tries is about 15 points; fewer is noise |
| Level hold share | 30 met levels and 30 controls | |
| Similar-stretch statement | 30 matching days; any "more often than" needs two standard errors on separate stretches | Step 3.2 |
| An adjustment | 30 blocks in each half, then 40 live | Step 3.7 |

The replay on history must use, for each past day, only data dated before it, with every constant in this
document frozen first. A replay run after tuning on the same history proves nothing and must not be shown.

**What result removes a component.**

| Component | Compared with | Removed when |
|---|---|---|
| Adaptive baseline (3.1) | The fixed 60-close window | Its interval score is not lower in both halves of the replay |
| Mixed-process grouping (3.1) | No grouping | Same test |
| Transport-distance matching (3.2) | Matching on swing size alone | The scaled matched range does not score better in both halves |
| Fat tails and parameter spread (3.3) | Bell curve with one sigma | The 80% band's coverage is no closer to 8 in 10 |
| Metropolis-Hastings (3.3) | The grid | Always, for the two-unknown model: it is kept only as a test of the grid until a larger model needs it |
| Terrain exponent gamma (3.4) | gamma = 0 | It never leaves 0 unless it passes step 3.7; if switched on, removed when touch-odds calibration and interval score are not both better |
| Grid solver (3.5, 3.6) | Closed forms | Unused while gamma = 0 and a = 0; built only when one of them is proven |
| Touch odds (3.6) | Hidden | Two or more buckets off by more than two standard errors after 40 tries each: the figure is withdrawn and the bucket counts stay visible |
| Each adjustment (3.7) | The engine without it | Step 3.7, point 4 |
| The whole engine | `buildCoinModel` | After 140 live days, its 7-day interval score is not lower than the baseline's: the Majors model stays as it is and this engine is shown only as a record |

## 5. Build plan

Each phase is a set of pure functions in `shared/` (no network, no clock; the time and the random seed are
arguments) with tests on constructed series whose answers are known. `server/` only reads and saves, as
`server/coinProjection.ts` does today.

| Phase | Piece | Files (proposed) | Tests with known answers |
|---|---|---|---|
| 0 | Full daily history reader and store; daily save and grade of the existing Majors bands | `server/sources/cryptoHistory.ts`, `shared/engineRecord.ts`, `server/engineRecordStore.ts` | A hand-made set of bands and closes gives the hand-counted coverage and interval score |
| 1 | Process control | `shared/processControl.ts` | 500 seeded bell-curve days: alarm counts inside the stated range. Swing size doubled on day 300: chart B signals within 15 days and puts the change date within 10 days of 300. A series made of two alternating day-types: declared mixed, not changed. A series switching once: declared changed |
| 2 | Closed-form engine: ranges, touch and finish odds, wording | `shared/pathDensity.ts`, `shared/engineWords.ts` | Bell-curve quantiles to 1e-9; touch = 2 x finish with a = 0; the worked example in step 3.6; every sentence checked against the house rules (full dates, a count beside every rate) |
| 3 | Similar stretches | `shared/similarWindows.ts` | W1 of a sample with itself is 0; with a copy shifted by c is |c|; a planted copy of the current window in a long series is the first match; 29 matching days gives no figure, 30 gives one |
| 4 | Posterior: grid, then Metropolis-Hastings as cross-check | `shared/posterior.ts` | 2,000 seeded draws with sigma = 0.03 and nu = 4: both recovered inside the posterior's middle 90%. Bell-curve data: the grid matches the closed-form posterior for sigma. The sampler's means match the grid's within 2%. A deliberately tiny step size fails the R-hat check and falls back |
| 5 | Grid solver, forward and backward | `shared/diffusionGrid.ts` | Flat terrain: quantiles match phase 2 to 1e-3 and touch odds to 1e-3. Conservation, positivity, edge and mean checks. Duality to 1e-8. Slab: survival decays at D x (pi / Wd)^2. Two-level odds equal (x_0 - lower) / (upper - lower) on a bumpy terrain. Halving dx changes no quantile by more than 0.1% |
| 6 | Terrain and ranked areas | `shared/volumeTerrain.ts` | All volume in one bar's range gives one area with those bounds; gamma = 0 gives m = 1 everywhere; the average of m at the closes is 1 |
| 7 | Conditions, one at a time | `shared/conditionTest.ts` | A planted effect of known size passes in both halves; pure noise passes at most the expected share of 1,000 seeded runs; an effect planted in one half only fails |

Phase 2 is the smallest useful piece: with phases 0 to 2 the Crypto tab gains touch odds, a swing-size
flag and a graded record, and nothing in it needs a grid, a sampler or a new data source.

**Running in Node, on the server, inside a time budget.**

| Work | Size | Expected cost (to be measured, not promised) | When |
|---|---|---|---|
| Process control | 250 changes; mixture fit 3 x 200 passes x 250 | Under 5 ms | Each rebuild |
| Similar stretches | About 4,000 windows x up to 12 variables x one 60-value sort | 20 to 60 ms | Once per UTC day, held |
| Posterior grid | 2,400 x 250 terms | About 10 ms | Once per UTC day, held |
| Metropolis-Hastings (when used) | 24,000 x 250 terms | 50 to 150 ms | Once per UTC day, held |
| Closed-form ranges and odds | 64 pairs x 4 horizons x 12 levels | Under 2 ms | Each rebuild |
| Grid, forward | 2 grids x about 1,000 cells x 2,000 to 3,500 steps: 2 to 4 million cell updates each | 20 to 60 ms each | When the price has moved a cell or 10 minutes have passed |
| Grid, backward | The same per level: 12 levels x 2 grids | 0.3 to 1 s in all | Same |

Budget: 1 second of processor time per coin per rebuild with the grid, under 50 ms without it. Rules:
nothing heavy runs on a request; answers are held and refreshed behind the reader exactly as
`buildCoinProjection` does (fresh for a minute, served for ten while the next is built); the grid work
runs in a worker thread or yields between solves so the server's other reads are never blocked for more
than about 50 ms; a build that exceeds 2 seconds is abandoned, the closed-form answer is served, and the
overrun is logged. Typed arrays (`Float64Array`) for the grid; no dependency is added.

## 6. What this is not

- It does not forecast direction by itself. The middle of every range is today's price. A lean appears
  only if a pre-written adjustment passes the both-halves rule, and then it is shown with its record.
- It places no orders and connects to no account.
- It never says buy or sell, and no output is a recommendation. It gives ranges, odds and levels with the
  counts behind them.
- It is not "what institutions use" in the sense of a known, proven desk model. The parts are standard
  (control charts, transport distances, Bayesian estimation, the forward and backward diffusion
  equations); the combination is this desk's own and is unproven until section 4 says otherwise.
- It is not a reactor model, a fluid model or a law of physics for prices. The equations are borrowed
  because they describe spreading; prices are set by people, and the only authority here is the record.
- It does not explain moves. No sentence says who traded or why.

Where a simpler method is recommended over the one named, in one place:

1. Parameter estimation: closed form for the swing size and a small fixed grid for swing size and tails,
   not Metropolis-Hastings. The sampler adds randomness and convergence checks and, for two unknowns, no
   information. Keep it for a later model with more unknowns.
2. The forward and backward equations: closed-form bell-curve ranges and the mirror-path touch formula,
   not a grid solver, for as long as the terrain is flat and there is no proven push. The grid produces
   the same numbers at a hundred times the cost until gamma leaves 0.
3. Optimal transport: in one dimension it is the average gap between two sorted lists. Nothing heavier
   (entropy-regularised transport, information geometry, multi-dimensional plans) is needed, and even the
   sorted-list distance must beat plain matching on swing size to stay.

Also simpler than the textbook: the full set of control-chart run rules multiplies false alarms; only the
size CUSUM (or two outlier days) restarts the baseline, and the run rules are shown as notes.

## 7. Sources, and what was actually read

Method note: this spec was written in a session whose browser extension was not connected, so the
`youtube-transcriber` skill could not run; no video was watched and no caption track was read from
YouTube. Pages were read through a fetch tool that returns a summary of the page, not the raw text. No
passage from any source is reproduced here.

| # | Source | What was actually read | What the spec rests on instead |
|---|---|---|---|
| 1 | YouTube lO--uKL60xk, "Introduction to Statistical Process Control (SPC)" (title as the owner gave it) | Nothing. The watch page could not be fetched (the fetch service's limit for that site, twice). The channel and content are unconfirmed | The NIST/SEMATECH e-Handbook of Statistical Methods, section 6.3.2 (Shewhart limits, the Western Electric run rules, false-alarm rates) and 6.3.2.3 (CUSUM), both fetched and read in summary; textbook figures (Montgomery, "Introduction to Statistical Quality Control") from memory and marked as such |
| 2 | YouTube RCSCg40NgD4, MIT 22.01 (Fall 2016), lecture 23, "Solving the Neutron Diffusion Equation, and Criticality Relations", M. Short | The watch page (title, channel, date, description). The lecture's transcript as published by MIT OpenCourseWare (PDF), read in summary; several spoken equations in it are garbled | The transcript covers the one-group equation, the slab solution, the extrapolated boundary, material and geometric buckling, the criticality condition and the two-group case. The time-dependent form used in step 3.5 is the standard diffusion equation, not from this lecture, which solves the steady state |
| 3 | YouTube EauDdCzxphE, "Optimal Transport and Information Geometry for Machine Learning and Data Science", G. Khan (Sep 25, 2022) | The watch page: title, channel, date, description and chapter list. No transcript | The abstract only of the companion survey, Khan and Zhang, "When Optimal Transport Meets Information Geometry" (arXiv 2206.14791). The sorted-sample formula for the 1-D distance is standard (Villani; Peyre and Cuturi), from memory. Information geometry is not used in this spec |
| 4 | YouTube OTO1DygELpY (from 73 seconds), "Introduction to Bayesian statistics, part 2: MCMC and the Metropolis-Hastings algorithm" (Stata) | Not the video: the watch page failed to load. What sits at 73 seconds is not known | The publisher's own written version of the same talk (the Stata blog post of Nov 15, 2016 with the same title, which links this video), read in summary: Monte Carlo, Markov chain, the acceptance ratio and uniform draw, burn-in, trace plots. It covers a symmetric proposal only; the change-of-variable term and the R-hat and sample-size checks in step 3.3 are standard (Gelman et al., "Bayesian Data Analysis"), from memory |
| 5 | A. Lipton, "Hydrodynamics of Markets", Cambridge Elements in Quantitative Finance (online Nov 26, 2024) | The Cambridge page carried the full text; the fetch tool reached the first 200,000 of about 205,000 characters in two parts (the abstract, contents and sections 1 to 9; not the end of the reference list), each returned as a summary, not read line by line | Finding that shapes step 3.4: the text reached contains no model of order flow, liquidity as viscosity, or pressure. Its subject is closed-form solutions of forward and backward equations by Kelvin waves |

Desk files read for this spec: `shared/coinProjection.ts` and `server/coinProjection.ts` (from
`origin/feat/crypto-majors-model`; not on `main`), `shared/stockProjection.ts`, `server/stockProjection.ts`
(first 80 lines), `shared/impliedSides.ts`, `shared/gexScale.ts`, `shared/earningsJump.ts`,
`shared/volumeAreas.ts` (header and exports), `shared/projectionRecord.ts`, `server/cryptoContext.ts`
(header, exports and the macro series), `server/sources/cryptoDerivs.ts` (header and exports),
`shared/cryptoFunding.ts` (header and exports), and the Models build list and regime items in
`docs/MASTER_FIX_LIST.md`.

Things to confirm before building, because they were written from memory or not verified: the Coinbase
candle page size and how far back each coin's daily bars go; the Deribit, Cboe, Bybit, OKX and DefiLlama
public endpoint names and their terms of use; the textbook alarm rates in step 3.1; whether an ETF-flow
source exists that the owner is content to use.
