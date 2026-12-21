// The news-and-chatter lean of the Chart tab's outlook card, in words that tell "nothing scored" from "scored and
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
  /** The large word on the card. */
  headline: string;
  /** One line under it: why it reads this way on this ticker. At most 30 words in every state. */
  why: string;
}

export function leanRead(i: { ticker: string; composite: number; scored: number | null | undefined; headlines: number | null | undefined; newsRead?: boolean }): LeanRead {
  const scored = i.scored ?? null, all = i.headlines ?? null;
  // Older servers do not send the counts: a score of exactly 0 is then all that is known.
  if (scored === 0 || (scored == null && i.composite === 0)) {
    const why = i.newsRead === false
      ? `Not read: headlines for ${i.ticker} were not read, so there is no tone to score. This is missing data, not a neutral market.`
      : all != null && all > 0
        ? `Not read: none of the ${all} headline${all === 1 ? "" : "s"} for ${i.ticker} was scored up or down (n=0 scored). Missing data, not a neutral market.`
        : `Not read: no headline for ${i.ticker} was scored up or down (n=0). This is missing data, not a neutral market.`;
    return { kind: "no_read", headline: "NO READ", why };
  }
  const n = scored != null ? ` (n=${scored} scored headline${scored === 1 ? "" : "s"})` : "";
  if (i.composite >= LEAN_LINE) return { kind: "up", headline: "LEANS UP", why: `Headline and chatter tone score ${signed(i.composite)}, past the ${LEAN_LINE} line${n}.` };
  if (i.composite <= -LEAN_LINE) return { kind: "down", headline: "LEANS DOWN", why: `Headline and chatter tone score ${signed(i.composite)}, past the ${LEAN_LINE} line${n}.` };
  return { kind: "neutral", headline: "NEUTRAL", why: `Scored ${signed(i.composite)}${n}: inside the ${LEAN_LINE} line either way, so the up and down headlines about balance. The line is hand-set.` };
}

const signed = (n: number) => `${n > 0 ? "+" : ""}${n}`;

/** For Details: how the score is made and why most tickers sit inside the line. */
export const LEAN_HOW = [
  "The lean is headline tone and chatter tone on a scale of -100 to 100. Option positioning is shown as facts and is not part of it.",
  `Headline tone: each headline scored up or down adds its score (typically 50 of 100), weighted 3 for a first-tier source, 2 for a second, 1 for the rest; headlines with no direction add nothing but are still counted in the divisor. So with no chatter, a lean of ${LEAN_LINE} needs about half of the headlines, by weight, pointing the same way.`,
  "Chatter tone is averaged in when it is read, and counts half under 20 posts. With no headline scored up or down there is no lean at all: chatter alone does not set one.",
  `The ${LEAN_LINE} line is hand-set and has no record behind it yet; each session's first read is saved and graded (the lean record on this card), and the line stays where it is until that record can say whether to move it.`,
];
