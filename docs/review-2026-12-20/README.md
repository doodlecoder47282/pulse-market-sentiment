# The owner's review of 2026-12-20: the plan, checked and graded

What this folder is: the owner's spoken review (Signals, Chart, Workspace, Outlook, Models) turned into one
defined fix per item, traced through the code by four read-only investigators, then checked and graded by a fifth
agent that did not write any of it, then corrected by a sixth against the grader's list. Nothing here was seen on
the live site (it was down), and no application code was changed by this work.

| File | What it holds |
| --- | --- |
| `plan-signals-shared.md` | The cross-tab items (R-X), Signals (R-S), the level book design, the record stores, and the new owner decisions |
| `plan-chart.md` | Chart (R-C) |
| `plan-workspace.md` | Workspace (R-W) |
| `plan-outlook-models.md` | Outlook (R-O) and Models (R-M) |
| `GRADE.md` | The independent grader's report: 40 code claims opened, coverage against the transcript, conflicts, overlap with the open pull requests, one build order, grades |

Each item block gives: the owner's point, what the code does now (with file and line), the cause (confirmed,
likely, unknown or by design), the fix, the proof, what it depends on, its size, and whether it can be built
while the site is down. Each plan file ends with "Corrections applied": the grader's corrections made to it.

## Count

59 items were filed from the transcript. The investigators found 18 more in it, and the grader found 8 requests
nothing covered; 9 item blocks and 12 owner decisions (R-D7 to R-D18) were added for those. Where three plans had designed the same work three ways, one block is kept and the others point
to it.

## Grades (the independent grader's, before corrections)

| Plan | Grade | In short |
| --- | --- | --- |
| Signals and shared | A- | Best tracing; found that one word carries three calculations |
| Outlook and Models | B+ | Found the copy image and ML Lab causes; missed part of the owner's own sentence on the day rule |
| Chart | B | Reproduced the expired-contracts bug; proposed a floor that the shared plan forbids |
| Workspace | B | Found the fixed-price levels; one stated mechanism (file wiped on deploy) was wrong |
| The owner's framework | B- | Diagnosis A-, wish list C, "all in one go" D |

Of 40 code claims opened by the grader: 33 true, 6 partly right, 1 false as stated. All are corrected in the files.

## Is it worth doing

Yes, in this order, and not all at once.

**The diagnosis is right and the code proves it.** One word ("floor", "ceiling") carries three different
calculations across the tabs, and one of them is the opposite kind of level. Cards show no set and no read time.
One card can draw eleven fixed prices as if they were calculated levels. A table lists contracts that have already
expired. A headline reads "neutral" when nothing was scored.

**About twenty items carry most of the value, and most are small:**

1. What "floor" and "ceiling" are, then the level book (R-X1, R-S1, R-S2, R-C3, R-W13)
2. No seeded levels shown as levels (R-W12, R-W20)
3. Expired contracts out of the flow list (R-C7)
4. Honest empty states (R-W2, R-C11, R-C10)
5. One lean, and "nothing scored" is not "neutral" (R-C18, R-C4)
6. Record lines behind Details, and one weekly record per predictive tab (R-X3, R-X4)
7. The copy image (R-M9; most of it is already written in #382 and #383)
8. Remove ML Lab, the unused cone and the repeat charts (R-M4, R-M6, R-M2)

**Cut or reshape (the grader's view, the owner decides):** R-C1 (withdrawn in the same breath), R-O5 (an
observation), a Year row of option levels (open interest a year out is thin), the premium-gap tracker (needs
months of data that do not exist), "iceberg" and "phantom print" lines, "our own candlesticks", a VIX rule table
before the plan has a record.

**What the data cannot honestly give today:**
- From Schwab chain totals: sweeps, blocks, true fill side, one buyer against many, legs traded together, true
  rolls, icebergs, repeated equal-size prints. A paid trade feed is what gives these (R-D4).
- From FINRA's free files: any price for an off-exchange trade. Every "dark pool level" is inferred, and a
  one-year view is a volume chart, not levels.
- For the forward model: no evidence yet that any model here beats the option-priced range. The existing
  machine-learning service has never run on the live host and needs about 60 logged sessions before a first
  honest test. A language model does not forecast prices.
- "Which level to buy" can be a rule label. It cannot be a tested edge today: the one flow record on screen read
  27%.

**The biggest risk** is breadth outrunning proof: 77-plus items, five unmerged pull requests touching about 200
files, a site that cannot be looked at, and buy and sell labels plus a forward model asked for on top of levels
that still disagree. The same pattern is on record: tabs asked for repeatedly and not finished.

## The build order

**Wave 0, documents and rules (no code):**
1. Merge order for the open pull requests: #384 (flow), then #382 (Models boards), then #383 (copy image) rebased
   on #382, then #380 (wide screens), then #366 (exposure map; its "Floor" tag was corrected on 2026-12-20).
2. `docs/LEVEL_SOURCES.md` corrected (done in this change).
3. The fix list's entries corrected where the tracing changed the cause.
4. Rule corrections for the owner to approve (below).

**Wave 1, provable by tests now:** the seeded-levels fix; the SEC message; one direction call; the magnet line
and saved time; words and Details on the cards named in the plans; the Workspace panel collapse and drag engine;
the GEX sniper time frames; the level book module (drawn nowhere until the floor decision); the record module.
Then, after #384: expired contracts, the whale table words, the flow tally and empty states, one flow-alert spec.
Then, after #382, #383 and #380: the removals on Models, the lookup off Signals, the Wiener map link.

**Wave 2, needs the live site:** every "is this calculation right" item, the Workspace bugs that have to be
seen, the alert latency stopwatch, and every before-and-after look.

**Wave 3, needs the owner:** see the decisions below.

**Wave 4, large builds, last:** the forward paths and model; the 0DTE game plan board; what #384 leaves of
long-dated flow; levels by horizon; the chart redraws; the Mag 7 flow panel; the look as one standard.

## Decisions waiting on the owner

Decided on 2026-12-20: R-D2 (buy, sell and watch labels, personal edition only), R-D3 (a forward model on Models
only), R-D4 (a paid trade feed, in principle).

Still open. The options and the cost of each new one are in `plan-signals-shared.md`, "New owner decisions".

| Id | Decision |
| --- | --- |
| R-D7 | What "floor" and "ceiling" are: one calculation everywhere, or the name follows the definition and the other two get their own names. Blocks the level book's renames, the buy and sell labels and the game plan. |
| R-D1 | Plain names, or the trade's terms with plain words on tap. |
| R-D5 | The Railway usage limit; `SEC_USER_AGENT` set to a contact that includes an email address; the FINRA key. |
| R-D4 | The trade-feed vendor, from a price and licence comparison. |
| R-D6 | Merge order for #384, #382, #383, #380, #366. |
| R-D8 | Names for the level bands. |
| R-D9 | A model on the Chart tab's ticker outlook, or not (the rule allows it on Models only). |
| R-D10 | The copy image's day rule: on a Wednesday night, which days show. |
| R-D11 | Buy and sell labels on the share image that is pasted into other chats. |
| R-D12 | "Bull and bear" or "upper and lower" on the boards in #382. |
| R-D13 | FINRA dark pool levels outside the Chart tab, including an SPY-to-index conversion (a weak estimate). |
| R-D14 | Whether the flow scan gets a $25K gate (the card claims one today; the scan applies none). |
| R-D15 | Which reading of the whale line in the transcript is meant. |
| R-D16 | Which card showed "put wall, floor, expect, ceiling, call wall": not found on main or in #382. |
| R-D17 | Python on Railway for the existing machine-learning service, and a language model at all; both have a cost. |
| R-D18 | The one gate before any record shows a rate (how many graded cases). |

Also open from the plans: whether the GEX sniper may replace a tab (R-W17; the rules list the tabs to preserve).

## Rule corrections proposed (not made; the owner approves)

- AGENTS.md's "Preserve tabs" list does not name Outlook or Workspace, which exist.
- AGENTS.md's 2026-12-20 line says no tab other than Models gains a model call. Model calls already exist on the
  insider card (approved 2026-12-12) and the Edge Lab brief; the line should name them as standing exceptions or
  they should be reviewed.
- A new line: a level name is tied to one calculation; a level computed another way carries another name.
