// shared/gamePlanRules.ts
//
// The Game plan card, the plan scorecard and the day-of-week timing test on the Models tab (owner, Sunday,
// December 13, 2026, 1:29 AM ET: "make a summary like it on the Models tab for each of 0DTE, Week, Month and 3M ...
// compare it with ours to see where we can improve"; the scorecard: "do what is best"; the timing line: "test it
// first").
//
// Every number and rule the three use is here, hand-set and named, each written out in plain words for the cards'
// Details and the Copy for AI text. Nothing here was fitted to data. There is no score: nothing is weighted, added
// or turned into odds. The Game plan computes nothing new about the market; it lays out what the Models tab already
// has (shared/gamePlan.ts). Change a number here and bump the version: every saved plan and every grade carries the
// version it was made under.

import { LEVEL_RECORD_RULES } from "./levelRecord";

export const GAME_PLAN_RULES_VERSION = "1 (2026-12-13)";

export const PLAN_VIEWS = ["daily", "weekly", "monthly", "quarterly"] as const;
export type PlanView = (typeof PLAN_VIEWS)[number];
/** The view's name as the Models tab's pills say it. */
export const PLAN_VIEW_NAME: Record<PlanView, string> = { daily: "Today (0DTE)", weekly: "Week", monthly: "Month", quarterly: "3M" };
/** "Week" for "the week's plan", "session" for 0DTE: what one graded window is called. */
export const PLAN_WINDOW_WORD: Record<PlanView, string> = { daily: "session", weekly: "week", monthly: "month", quarterly: "3-month window" };

// ── The card ────────────────────────────────────────────────────────────────

/** The two odds bands: the central share of the view's option-implied distribution. Both from the same CDF grid. */
export const BAND_INNER = 0.5;
export const BAND_OUTER = 0.8;
/** Up to this many ladder levels each way, nearest first. Hand-set (his plans list seven). */
export const LADDER_MAX = 7;
/** Two ladder levels this close (share of the price) are one rung; the nearer-ranked kind names it. Hand-set: 0.05% is 3.5 points at 7,000. */
export const LADDER_SAME_SHARE = 0.0005;
/** Stretch levels (price plus or minus a multiple of floor-to-ceiling) are listed, never drawn or laddered (as on the chart). */
export const LADDER_LEFT_OUT_KINDS: readonly string[] = ["t1Up", "t2Up", "t1Down", "t2Down", "spot"];
/** The face's words with Details closed (the phone scan's CARD_WORD_BUDGET); the ladders are their own part. */
export const FACE_WORD_BUDGET = 40;
/** The ladders part (and the timing line when it passes), measured on its own. */
export const LADDER_WORD_BUDGET = 20;
/** A part read more than this long before the plan's read time is named stale in the card's chip. */
export const PART_STALE_MS = 20 * 60_000;

// ── When our plan is saved ──────────────────────────────────────────────────

/** 0DTE: at 9:35 AM ET each session (the first opening re-read mark), or at the first tick up to 10:00 AM ET. */
export const SAVE_DAILY_MIN = 9 * 60 + 35;
export const SAVE_DAILY_LATEST_MIN = 10 * 60;
/**
 * Week: from Saturday (after the prior week's last close) until the week's first session opens (9:30 AM ET),
 * at the first tick. Month: from 15 minutes after the close of the monthly expiry (the third Friday) until the next
 * session opens. 3M: from 15 minutes after the close of a calendar quarter's last session until the next session
 * opens. A window with no save in its slot is "not saved" and is not graded.
 */
export const SAVE_AFTER_CLOSE_MIN = 15;

// ── Grading (the same rules for every plan, ours or pasted) ────────────────

/**
 * The hold line held when no daily close in the window was beyond it, on the far side from the price the plan
 * started from, by more than this share of the level. Hand-set: 0.2% is 14 points at 7,000 (the level record's
 * 10-point yardstick, a little wider for a daily close).
 */
export const HOLD_CLOSE_TOLERANCE = 0.002;
/** A level within this many points of the plan's start price is "at the price" and not graded as reached (the level record's awayPts). */
export const TOUCH_AWAY_PTS = LEVEL_RECORD_RULES.awayPts;
/** 0DTE windows are graded on the stored 1-minute bars from the minute after the save; with fewer than this share present, on the session's daily bar. */
export const MINUTE_COVERAGE_MIN = LEVEL_RECORD_RULES.minCoverage;

/** The criteria, in the order the scorecard shows them. Each has a stable id the grades are keyed on. */
export const GRADE_CRITERIA = [
  { id: "hold", name: "Hold line held" },
  { id: "close_inner", name: "Close inside the inner range" },
  { id: "close_outer", name: "Close inside the outer range" },
  { id: "high_err", name: "High vs stated high" },
  { id: "low_err", name: "Low vs stated low" },
  { id: "close_err", name: "Close vs stated close" },
  { id: "breakout", name: "Breakout level reached" },
  { id: "breakout_next", name: "Next level up reached" },
  { id: "breakdown", name: "Breakdown level reached" },
  { id: "breakdown_next", name: "Next level down reached" },
  { id: "ladder", name: "Ladder levels reached" },
] as const;
export type GradeCriterionId = (typeof GRADE_CRITERIA)[number]["id"];

// ── Our past plans, rebuilt from what was stored then ──────────────────────

/**
 * A past 0DTE plan is rebuilt only from rows written by this time of that session (Eastern minutes): the morning
 * map (odte_map_days.first_at) and the morning priced move (pulse_predictions). Grading starts the minute after the
 * later of the two. Week, Month and 3M plans have no stored ceiling, floor or priced move from the time, so they
 * start from the first saved plan.
 */
export const REBUILD_LATEST_MIN = 9 * 60 + 45;

// ── The day-of-week timing test (pre-registered) ────────────────────────────

/**
 * Which weekday held the week's high and the week's low, from Schwab's daily $SPX bars (the 20-year window, the
 * longest Schwab offers), against two kinds of chance: uniform over that week's trading days (holiday weeks have
 * fewer), and the same week's days in shuffled order (each day's gap and its high, low and close from its open,
 * in every possible order; a random walk puts its extremes at the ends of a week more often than in the middle, so a
 * Monday or Friday "edge" over uniform alone can be that and nothing more). A line goes on the Week game plan only
 * when a group's top day, picked on the first two thirds of the weeks, beats both kinds of chance on the last
 * third too. Set before the test was run.
 */
export const TIMING = {
  yearsRead: 20,
  fitShare: 2 / 3,
  /** Fit (first two thirds): the top day's one-sided binomial p against each null below this, with at least fitNMin weeks. */
  fitPMax: 0.01,
  fitNMin: 200,
  /** Check (last third): the same day's p against each null below checkPMax divided by the number of groups, with at least checkNMin weeks. */
  checkPMax: 0.01,
  checkNMin: 100,
  /** The shuffled-order chance counts every order of the week's sessions (at most 120), so it is exact. */
  /** A week counts with at least this many sessions. */
  minDays: 3,
} as const;
/** The named groups: every week, then each condition split two ways. The VIX median is the fit weeks' own. */
export const TIMING_GROUPS = [
  { id: "all", name: "every week" },
  { id: "vix_high", name: "VIX above its median at the prior close" },
  { id: "vix_low", name: "VIX at or below its median at the prior close" },
  { id: "prior_up", name: "prior week up" },
  { id: "prior_down", name: "prior week down" },
  { id: "opex", name: "monthly expiry week" },
  { id: "not_opex", name: "not a monthly expiry week" },
] as const;
export type TimingGroupId = (typeof TIMING_GROUPS)[number]["id"];

// ── The outside plan (pasted) ───────────────────────────────────────────────

/** The paste box takes at most this much text; the source name at most this many characters. */
export const OUTSIDE_PLAN_MAX_CHARS = 6000;
export const OUTSIDE_SOURCE_MAX_CHARS = 32;
/** A number is used only when it is a plausible index price: within this share of the plan's own prior close (or of our price when it gives none). */
export const OUTSIDE_PRICE_BAND = 0.5;

// ── House words ─────────────────────────────────────────────────────────────

/** Words the Game plan, the scorecard and the timing line never use (owner's house rules). Checked on every string. */
export const BANNED_WORDS_RE = /\b(buy|buys|buying|bought|sell|sells|selling|sold|take|takes|taking|took|will|target|targets|targeted|bias|biased|respect|respects)\b/i;

const pct = (x: number) => `${+(x * 100).toFixed(2)}%`;

/** Every rule above in plain words, for the Details and Copy for AI. */
export const GAME_PLAN_RULES: ReadonlyArray<{ id: string; text: string }> = [
  { id: "source", text: "The Game plan lays out levels the Models tab already has: its turning point, the levels above and below the price, the priced move, the option-implied distribution behind its odds, the chart's pivots, recent highs and lows and unusual-volume areas, Heatseeker's map of the view's expiry and Outlook's max pain. It computes nothing new. Schwab is the only market data source." },
  { id: "hold", text: "Hold line: the view's turning point (the price where the model's net gamma changes sign); with none, the view's pivot (the prior period's high, low and close averaged). Its record shows only when the option-level record grades that level (the 0DTE morning map)." },
  { id: "bands", text: `Odds bands: the central ${pct(BAND_INNER)} and ${pct(BAND_OUTER)} of the view's option-implied distribution of the close (the CDF grid /api/models publishes, the one the view's odds come from), read off the same grid. Option-priced: what the options pay for, not a forecast.` },
  { id: "ladders", text: `Ladders: every level the view's chart draws (option levels, pivots, recent highs and lows, the near edge of each unusual-volume area), above and below the price, nearest first, up to ${LADDER_MAX} each way; two within ${pct(LADDER_SAME_SHARE)} of the price are one rung. Stretch levels are left out, as on the chart.` },
  { id: "opex", text: "Expiry line: the calming above and swing below of the view's expiry as Heatseeker maps it, and that expiry's max pain from Outlook's read of open interest (expiries to 60 days)." },
  { id: "dealer", text: "Dealer line: the sign of net dealer gamma at the price for the one expiry it names, on Heatseeker's map of the view's expiry, or on the Signals map when the view reads its side from that same expiry (re-priced; a model convention: calls dealer-long, puts dealer-short). Short gamma: hedging tends to speed moves both ways. Long gamma: hedging tends to damp them. Unknown when it was not read or is not material." },
  { id: "conditional", text: "No conditional close (\"close X if the hold line holds\"): no tested rule for it exists, so none is built." },
  { id: "save", text: `Our plan is saved by itself at the start of each window: 0DTE at 9:35 AM ET (up to 10:00 AM ET); Week from Saturday until the week's first open; Month from ${SAVE_AFTER_CLOSE_MIN} minutes after the monthly expiry's close until the next open; 3M from ${SAVE_AFTER_CLOSE_MIN} minutes after a calendar quarter's last close until the next open. A window with no save is not graded.` },
  { id: "grade_hold", text: `Hold line held: no daily close in the window beyond it, on the far side from the plan's start price, by more than ${pct(HOLD_CLOSE_TOLERANCE)} of the level.` },
  { id: "grade_errors", text: "High, low and close: the window's actual high, low and last close against each plan's stated high, low and close, in points and percent. Ours states the priced move's ends as its high and low and no close (it builds no conditional close). A pasted conditional close is graded on the branch its own hold line ended on." },
  { id: "grade_ranges", text: "Close inside each stated range (ours: the inner and outer odds bands; pasted: its ranges with their stated odds)." },
  { id: "grade_breaks", text: `Breakout and breakdown: the level reached in the window (traded at or through it), a daily close beyond it, and the next level reached. A level within ${TOUCH_AWAY_PTS} points of the start price is at the price and not graded.` },
  { id: "grade_ladder", text: `Ladder levels reached: how many ladder levels the window traded at, by the level record's touch rule (the price reached the level from its side; one within ${TOUCH_AWAY_PTS} points of the start price is not counted).` },
  { id: "grade_window", text: "Each plan is graded once its window's last session has closed and Schwab's daily bar for it is in, on Schwab's daily $SPX bars (0DTE: the stored 1-minute bars from the minute after the save, else the day's bar, said so). Both plans of a window are graded by the same rules on the same bars." },
  { id: "rebuild", text: "Our past 0DTE plans are rebuilt only from rows stored by 9:45 AM ET that session (the morning map and the morning priced move); nothing later is used. Week, Month and 3M plans start from the first saved plan: no ceiling, floor or priced move of those views was stored before." },
  { id: "timing", text: `Day-of-week timing: the weekday of each week's high and low from Schwab's daily bars (${TIMING.yearsRead}-year window), against uniform chance over the week's trading days and against the same days in shuffled order. Shown on the Week plan only when a group's top day (the weekday with the most weeks over what the shuffled order gives, picked on the first two thirds of the weeks, p under ${TIMING.fitPMax} against both, at least ${TIMING.fitNMin} weeks) beats both on the last third too (p under ${TIMING.checkPMax} divided by the number of groups, at least ${TIMING.checkNMin} weeks).` },
];

/** The rule's words by id (for one line in a Details list). */
export function planRuleText(id: string): string {
  return GAME_PLAN_RULES.find((r) => r.id === id)?.text ?? "";
}
