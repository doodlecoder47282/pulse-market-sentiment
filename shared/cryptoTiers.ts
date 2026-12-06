// Crypto desk: how coins with a given amount of attention at the signal have done, counted from the record.
//
// Owner direction, 2026-12-05: see how the coins that doubled looked when they were first logged, then tell
// the user how coins like the one in front of them have done, with confidence that comes from the count.
//
// A tier is nothing more than how many attention marks a coin carried at its first signal:
//   boosted on the listing site, a match to a running narrative, and three or more Bluesky mentions in the hour.
// These are the stored features whose presence went with more winners in the replay. The pump.fun graduate
// flag is left out: rows stored before 2026-11-17 carry an older meaning of it, so a count over the whole
// record would mix two things.
//
// What a tier's figures are: a count of what happened to the coins the desk logged, by the newest rule that
// produced a first signal. Two win shares are given, because 6 in 10 logged coins have no outcome on record:
// one over the coins with a known outcome, and the worst case, with every no-outcome coin counted as a loss
// (delisted pairs are often rugs). A win is a sampled touch of
// 2x or of the target cap after the signal, so it says the coin got there, not that a buyer could have sold
// there. Not a forecast, and under 50 priced coins a tier shows counts only. Pure, no I/O.

import { firstPerCoin, splitReadout, type ReplayRow, type SplitReadout } from "./cryptoReplay";
import { CRYPTO_RULES } from "./cryptoRules";

export const TIERS_VERSION = "tiers-2026.12.05-1";
export const TIER_MIN_SAMPLE = 50;
export const TIER_MIN_BSKY = 3;

export type TierId = "two_plus" | "one" | "none" | "unread";
export const TIER_NAMES: Record<TierId, string> = {
  two_plus: "two or more attention marks",
  one: "one attention mark",
  none: "no attention mark recorded",
  unread: "attention not recorded",
};

export interface AttentionMarks { marks: string[]; read: number }

/** The attention marks a coin carries, from fields stored at the signal. `read` is how many of the three were recorded at all. */
export function attentionMarks(f: { boosted?: boolean | null; narrativeHits?: string[] | null; bskyMentions1h?: number | null }): AttentionMarks {
  const marks: string[] = [];
  let read = 0;
  if (f.boosted != null) { read++; if (f.boosted === true) marks.push("boosted"); }
  if (Array.isArray(f.narrativeHits)) { read++; if (f.narrativeHits.length > 0) marks.push("narrative match"); }
  if (typeof f.bskyMentions1h === "number" && Number.isFinite(f.bskyMentions1h)) { read++; if (f.bskyMentions1h >= TIER_MIN_BSKY) marks.push(`${TIER_MIN_BSKY}+ Bluesky mentions in the hour`); }
  return { marks, read };
}

export function tierOf(f: Parameters<typeof attentionMarks>[0]): TierId {
  const a = attentionMarks(f);
  if (a.read === 0) return "unread";
  return a.marks.length >= 2 ? "two_plus" : a.marks.length === 1 ? "one" : "none";
}

export interface TierReadout {
  id: TierId; name: string;
  /** First signals in the tier with a grade, the ones with a known outcome, and the wins among them. */
  coins: number; priced: number; noData: number; wins: number;
  /** Wins over the priced coins, and over every coin with the no-outcome ones counted as losses. Percent. */
  winSharePriced: number | null; winShareAll: number | null;
  all: SplitReadout; older: SplitReadout; newer: SplitReadout;
  insufficient: boolean;
  /** One plain sentence for the card. */
  line: string;
}

const WIN = new Set(["HIT_5M", "DOUBLED"]);
const pct1 = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);

export function tierLine(t: Pick<TierReadout, "name" | "coins" | "priced" | "noData" | "wins" | "winSharePriced" | "winShareAll" | "insufficient"> & { medianNet: number | null; netN?: number }): string {
  if (!t.coins) return `Coins with ${t.name}: none in the record yet.`;
  const head = `Coins with ${t.name} at the first signal: ${t.coins} logged. ${t.wins} later touched 2x or the target cap`;
  if (t.insufficient) return `${head}; ${t.priced} have a known outcome, under the ${TIER_MIN_SAMPLE} needed to give a rate.`;
  return `${head}: ${t.winSharePriced}% of the ${t.priced} with a known outcome, ${t.winShareAll}% in the worst case, with the ${t.noData} that have no outcome on record counted as losses.${t.medianNet != null ? ` Sold when it was graded, the middle one would have come to ${t.medianNet > 0 ? "+" : ""}${t.medianNet}% after costs (the median of those among the ${t.netN ?? t.priced} whose result could be worked out).` : ""}`;
}

/** The tiers over the record's first signals, best-marked first. */
export function tierReadout(rows: ReplayRow[]): { version: string; considered: number; tiers: TierReadout[]; caveats: string[] } {
  const firsts = firstPerCoin(rows).filter((r) => r.outcome && r.outcome !== "OPEN").sort((a, b) => a.detectedAt - b.detectedAt);
  const target = CRYPTO_RULES.universe.targetMcapUsd;
  const ids: TierId[] = ["two_plus", "one", "none", "unread"];
  const tiers = ids.map((id): TierReadout => {
    const mine = firsts.filter((r) => tierOf(r.features) === id);
    const priced = mine.filter((r) => r.outcome !== "NO_DATA");
    const wins = priced.filter((r) => WIN.has(String(r.outcome))).length;
    const cut = Math.floor(mine.length / 2);
    const all = splitReadout("all", mine, target);
    const base = { id, name: TIER_NAMES[id], coins: mine.length, priced: priced.length, noData: mine.length - priced.length, wins, winSharePriced: pct1(wins, priced.length), winShareAll: pct1(wins, mine.length), insufficient: priced.length < TIER_MIN_SAMPLE };
    return { ...base, all, older: splitReadout("older half", mine.slice(0, cut), target), newer: splitReadout("newer half", mine.slice(cut), target), line: tierLine({ ...base, medianNet: all.medianNetGradedPct, netN: all.n }) };
  });
  return {
    version: TIERS_VERSION, considered: firsts.length, tiers,
    caveats: [
      "A count of what happened to coins this desk logged, not a forecast. The marks were chosen after looking at this same record, so the tiers flatter themselves; the older-half and newer-half figures show how steady each one is.",
      "A win is a sampled touch of 2x or of the target cap. It does not mean a buyer could have sold there: the typical result after costs is given beside it, and for most tiers it is a loss.",
      "Coins with no outcome on record are most of the log. They are left out of the first rate; the second is the worst case, with every one of them counted as a loss (delisted pairs are often rugs).",
      "A failed boost read or an unloaded narrative list is stored as a negative, so \"no attention mark recorded\" includes coins whose marks could not be read.",
      "Only the first signal of each coin is kept, usually minutes after launch. The pump.fun graduate flag is not used: rows stored before 2026-11-17 carry an older meaning of it.",
    ],
  };
}

/**
 * The record for coins like this one, for its card: the tier this coin falls in by the attention it has now,
 * and that tier's own sentence from the graded log. A count of what happened to earlier coins, not odds for
 * this one; and the record so far does not show that more attention marks went with more winners.
 */
export function tierOddsLine(tiers: ReadonlyArray<Pick<TierReadout, "id" | "line">> | null | undefined, f: Parameters<typeof attentionMarks>[0]): string | null {
  if (!tiers || !tiers.length) return null;
  const a = attentionMarks(f), id = tierOf(f), t = tiers.find((x) => x.id === id);
  if (!t) return null;
  // The tier's sentence can end with what the middle coin returned when graded. Under a plan that reads as
  // the plan's own payoff, which it is not (the plan's exits are not what was graded): the card stops before it.
  const cut = t.line.indexOf(" Sold when it was graded");
  const line = cut > 0 ? t.line.slice(0, cut) : t.line;
  const now = a.read === 0 ? "This coin's attention has not been read" : a.marks.length ? `This coin has ${a.marks.length} attention mark${a.marks.length === 1 ? "" : "s"} now (${a.marks.join(", ")})` : "This coin has no attention mark now";
  return `${now}. Earlier coins the desk logged, whatever its verdict on them, by the marks they had at their first signal: ${line} The record so far does not show more marks going with more winners. A count of what happened, not odds for this coin.`;
}
