// The news-and-chatter tone in the Chart tab's outlook card (Details). It is not the ticker's direction call: that is one
// call for every card (shared/tickerLean.ts), and no word here reads as a second one (R-C18). In words that tell "nothing scored" from "scored and
// balanced" (owner review, Dec 20, 2026, R-C4: "neutral, 0" on most tickers). Pure.
//
// What the check found (tests/quant/lean-read.test.ts counts it): the score is headline tone and chatter tone on a
// -100 to 100 scale, and a lean needs LEAN_LINE either way. Headline tone is the weighted share of headlines pointing
// one way times their score, and a typical headline scores 50, so with no chatter a lean needs at least half of the
// headlines (by weight) to point the same way, net of the ones pointing the other way. With no headline scored up or
// down the score is exactly 0. That 0 is missing data, not a neutral market, and the card now says so.

/** A lean needs this much either way; inside it the read is "no lean". Hand-set, with no record behind it. */
export const LEAN_LINE = 25;

export type LeanKind = "no_read" | "neutral" | "up" | "down";
export interface LeanRead {
  kind: LeanKind;
  /** The tone in a few words: "none scored", never "neutral", when nothing was. */
  headline: string;
  /** One line under it: why it reads this way on this ticker. At most 30 words and 110 characters in every state. */
  why: string;
}

export function leanRead(i: { ticker: string; composite: number; scored: number | null | undefined; headlines: number | null | undefined; newsRead?: boolean }): LeanRead {
  const scored = i.scored ?? null, all = i.headlines ?? null;
  // Older servers do not send the counts: a score of exactly 0 is then all that is known.
  if (scored === 0 || (scored == null && i.composite === 0)) {
    const why = i.newsRead === false
      ? `Not read: headlines for ${i.ticker} were not read, so no tone was scored. Missing data, not a neutral market.`
      : all != null && all > 0
        ? `Not read: none of ${all} ${i.ticker} headline${all === 1 ? "" : "s"} scored up or down (n=0). Missing data, not a neutral market.`
        : `Not read: no ${i.ticker} headline was scored up or down (n=0). Missing data, not a neutral market.`;
    return { kind: "no_read", headline: "none scored", why };
  }
  const n = scored != null ? ` (n=${scored} scored headline${scored === 1 ? "" : "s"})` : "";
  if (i.composite >= LEAN_LINE) return { kind: "up", headline: "more positive than negative", why: `Headline and chatter tone score ${signed(i.composite)}, past the ${LEAN_LINE} line${n}.` };
  if (i.composite <= -LEAN_LINE) return { kind: "down", headline: "more negative than positive", why: `Headline and chatter tone score ${signed(i.composite)}, past the ${LEAN_LINE} line${n}.` };
  return { kind: "neutral", headline: "about even", why: `Scored ${signed(i.composite)}${n}: inside the ${LEAN_LINE} line, so about even.` };
}

const signed = (n: number) => `${n > 0 ? "+" : ""}${n}`;

/** For Details: how the score is made and why most tickers sit inside the line. */
export const LEAN_HOW = [
  "This score is headline tone and chatter tone on a scale of -100 to 100. Option positioning is shown as facts and is not part of it.",
  `Headline tone: each headline scored up or down adds its score (typically 50 of 100), weighted 3 for a first-tier source, 2 for a second, 1 for the rest; headlines with no direction add nothing but are still counted in the divisor. So with no chatter, a score of ${LEAN_LINE} needs about half of the headlines, by weight, pointing the same way.`,
  "Chatter tone is averaged in when it is read, and counts half under 20 posts. With no headline scored up or down there is no score at all: chatter alone does not set one.",
  `The ${LEAN_LINE} line is hand-set and has no record behind it yet; each session's first read is saved and graded (the tone record, below), and the line stays where it is until that record can say whether to move it.`,
];
