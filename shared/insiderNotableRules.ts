// Notable insider trades: the rule set (owner, 2026-12-12, 10:17 PM ET: "insider trades should label person time and
// date of each noteable trade to track then give us an AI output summary of what pos looks like by reading the
// insider info"; then, on the first draft of the rules: "is A the best fine tuned output we can scan for? if not make
// it better and more defined").
//
// SET BY HAND, NOT FITTED. Every threshold below was chosen by hand from how Form 4 filings read (open-market purchases
// are rare and deliberate; most sales are planned or paired with an option exercise). None was fitted to prices or
// returns, none is a calibrated probability, and none says what a stock does next. Change a value here only with a
// new RULES_VERSION and a note in docs/MASTER_FIX_LIST.md. Each rule has a name; Details and the tests use the names.
//
// Words: "Purchase" (code P) and "Sale" (code S) are the SEC's code words, the one approved exception to the house
// rule; nothing here is advice.

export const RULES_VERSION = "1 (2026-12-12)";

/** One rule: its name, its value and the sentence Details shows. */
export interface NotableRule { name: string; value: number | string; text: string }

/** The titles that count as an officer for the officer tags (matched on the role as filed; "Vice President" is not "President"). */
export const OFFICER_TITLES = ["CEO", "CFO", "COO", "President", "Chair"] as const;

export const RULES = {
  // Purchases (code P): every open-market purchase is notable. These set its strength tags.
  /** "cluster": at least this many different insiders with open-market purchases ... */
  P_CLUSTER_MIN_INSIDERS: 3,
  /** ... with trade dates no more than this many calendar days apart (first to last). */
  P_CLUSTER_WINDOW_DAYS: 30,
  /** "adds X% to holdings": shares purchased at least this % of the shares owned before (owned after minus purchased). */
  P_ADDS_PCT_MIN: 10,
  /** "first purchase in N months": no other purchase by the same insider in this many months before it ... */
  P_FIRST_LOOKBACK_MONTHS: 12,
  /** ... said only when the filings read reach at least this many months back from the trade. */
  P_FIRST_MIN_COVERED_MONTHS: 3,
  /** "$X": the value is shown as a tag from this many dollars. */
  P_VALUE_TAG_MIN_USD: 100_000,

  // Sales (code S): notable only when discretionary (not planned, not a same-day exercise) AND one of the four below.
  /** A discretionary sale of at least this many dollars. */
  S_VALUE_MIN_USD: 1_000_000,
  /** A discretionary sale of at least this % of the shares owned before (owned after plus sold). */
  S_PCT_OF_HOLDINGS_MIN: 20,
  /** A discretionary sale by an officer (CEO, CFO, COO, President, Chair) of at least this many dollars. */
  S_OFFICER_VALUE_MIN_USD: 250_000,
  /** "cluster": at least this many different insiders with discretionary sales ... */
  S_CLUSTER_MIN_INSIDERS: 3,
  /** ... with trade dates no more than this many calendar days apart. */
  S_CLUSTER_WINDOW_DAYS: 30,
} as const;

/** Codes that count as an option exercise for the exercise-and-sale exclusion: M (exercise or conversion) and X (in-the-money exercise). */
export const EXERCISE_CODES = ["M", "X"] as const;

/** The rule set as sentences, one per rule, each with its name: Details and the Copy for AI text show these. */
export const RULE_LINES: NotableRule[] = [
  { name: "UNIT", value: "trade", text: "A trade is one filing's rows with the same code and trade date (fills at several prices summed). The card's face counts trades; rows are in Details." },
  { name: "P_ALWAYS", value: "P", text: "Open-market purchase (code P): always notable." },
  { name: "P_OFFICER", value: OFFICER_TITLES.join(", "), text: `Tag "officer purchase": the filer's role names ${OFFICER_TITLES.join(", ")} (not Vice President, not Vice Chair). Otherwise "director purchase" when the filer is a director.` },
  { name: "P_CLUSTER", value: `${RULES.P_CLUSTER_MIN_INSIDERS} insiders in ${RULES.P_CLUSTER_WINDOW_DAYS} days`, text: `Tag "cluster": ${RULES.P_CLUSTER_MIN_INSIDERS} or more different insiders made open-market purchases with trade dates at most ${RULES.P_CLUSTER_WINDOW_DAYS} calendar days apart.` },
  { name: "P_ADDS_PCT_MIN", value: RULES.P_ADDS_PCT_MIN, text: `Tag "adds X% to holdings": the shares purchased are at least ${RULES.P_ADDS_PCT_MIN}% of the shares owned before: the filer's full holding of the security after the trade, over every ownership line in Table I (traded or not; the filing-end total less the filing's later rows), minus the shares purchased; "first holding" when none were owned before; no tag when the full holding is not stated.` },
  { name: "P_FIRST_LOOKBACK_MONTHS", value: RULES.P_FIRST_LOOKBACK_MONTHS, text: `Tag "first purchase in N months": the same insider has no other purchase in the ${RULES.P_FIRST_LOOKBACK_MONTHS} months before it, N being the months the filings read reach back (at most ${RULES.P_FIRST_LOOKBACK_MONTHS}, at least ${RULES.P_FIRST_MIN_COVERED_MONTHS}, else no tag).` },
  { name: "P_VALUE_TAG_MIN_USD", value: RULES.P_VALUE_TAG_MIN_USD, text: `Tag "$X": the purchase's value, when it is $100K or more.` },
  { name: "S_NOT_PLANNED", value: "10b5-1", text: "Open-market sale (code S): a sale on a filing with the Rule 10b5-1 box checked is planned and never notable (judged per filing; a filing without the box, filed before April 1, 2023, counts as not planned and the sale is tagged \"10b5-1 box not on filing\")." },
  { name: "S_NOT_EXERCISE", value: EXERCISE_CODES.join(", "), text: `A sale is not notable when the same filer reports an exercise (code ${EXERCISE_CODES.join(" or ")}) on the same trade date for at least as many shares as the sale (exercise-and-sale).` },
  { name: "S_VALUE_MIN_USD", value: RULES.S_VALUE_MIN_USD, text: "A discretionary sale is notable when its value is $1M or more," },
  { name: "S_PCT_OF_HOLDINGS_MIN", value: RULES.S_PCT_OF_HOLDINGS_MIN, text: `or the shares sold are ${RULES.S_PCT_OF_HOLDINGS_MIN}% or more of the shares owned before (the full holding after the trade, every ownership line, plus the shares sold),` },
  { name: "S_OFFICER_VALUE_MIN_USD", value: RULES.S_OFFICER_VALUE_MIN_USD, text: `or the filer is an officer (${OFFICER_TITLES.join(", ")}) and the value is $250K or more,` },
  { name: "S_CLUSTER", value: `${RULES.S_CLUSTER_MIN_INSIDERS} insiders in ${RULES.S_CLUSTER_WINDOW_DAYS} days`, text: `or ${RULES.S_CLUSTER_MIN_INSIDERS} or more different insiders made discretionary sales with trade dates at most ${RULES.S_CLUSTER_WINDOW_DAYS} calendar days apart (a sale cluster).` },
  { name: "S_TAGS", value: "tags", text: "Sale tags: \"discretionary\" (every notable sale), \"sold X% of holdings\" (when the holdings are stated), \"officer sale\", \"cluster\"." },
  { name: "OTHER_CODES", value: "A, M, F, G and the rest", text: "Every other code (grants A, exercises M, withholding F, gifts G and the rest) is never notable. Planned and exercise-and-sale sales still count in the totals." },
  { name: "TIME", value: "acceptance", text: "Form 4 gives no time of day for a trade. The time shown is when SEC accepted the filing (acceptanceDateTime, Eastern), labelled \"filed\", never the trade time." },
];
