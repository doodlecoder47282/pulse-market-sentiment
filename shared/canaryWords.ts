// The early-warning card (the canary) in plain words (owner's list R4: "chirping", "z vs own 20d vol").
//
// The server (server/canary.ts) compares six markets outside stocks with their own usual daily move over the last 20
// sessions and signs each move so that plus is stress. These are the names, the one-line reads and the rule as the card,
// its Details, Copy for AI and the Discord post say them. Pure: every state's words are built here, so they are tested.

/** The six by id: a short name for the row, and the whole name for a sentence. */
export const CANARY_NAMES: Record<string, { short: string; full: string }> = {
  audjpy: { short: "Aussie / yen", full: "the Australian dollar against the yen" },
  cugold: { short: "Copper / gold", full: "copper against gold" },
  crude: { short: "Oil", full: "oil" },
  dxy: { short: "US dollar", full: "the US dollar" },
  credit: { short: "Junk bonds", full: "junk bonds against Treasuries" },
  gold: { short: "Gold", full: "gold" },
};
export const canaryName = (id: string, fallback = id): string => CANARY_NAMES[id]?.short ?? fallback;
const full = (id: string) => CANARY_NAMES[id]?.full ?? id;
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export type CanaryReadKey = "confirming_risk_on" | "quiet" | "canaries_chirping" | "divergence" | "alarm" | "no_data";
export interface CanaryLineInput {
  read: CanaryReadKey;
  /** Ids under stress, and those of them marked while SPY is flat or up. */
  stressed: string[]; warning: string[];
  composite: number | null;
  /** SPY's move today in its own usual days; null when it was not read. */
  spyMove: number | null;
  /** SPY at or above this counts as flat or up (server/canary.ts). */
  spyFloor: number;
  watch: number; calm: number;
}

/** The card's sentence. SPY is called lower, or flat or up, only from its own measured move; unread, it says so. */
export function canaryLine(i: CanaryLineInput): string {
  const n = Object.keys(CANARY_NAMES).length;
  switch (i.read) {
    case "alarm": return `${i.stressed.length} of ${n} markets are under stress while SPY is flat or up: ${list(i.stressed.map(full))}.`;
    case "divergence": return `${cap(list(i.warning.map(full)))} ${i.warning.length === 1 ? "is" : "are"} under stress while SPY is flat or up.`;
    case "canaries_chirping": {
      const who = i.stressed.length ? `Stress is showing in ${list(i.stressed.map(full))}.` : "No single market is under stress, but the six together are past the watch line.";
      const spy = i.spyMove == null ? "SPY was not read, so the two are not compared." : i.spyMove >= i.spyFloor ? "SPY is flat or up." : "SPY is lower too.";
      return `${who} ${spy}`;
    }
    case "confirming_risk_on": return "The six together are calmer than usual, past their calm line.";
    case "quiet": return `The six together are inside their usual range (${i.composite} against ${i.calm} to ${i.watch}).`;
    default: return `Not read: fewer than 3 of the ${n} markets came back with a price and enough history.`;
  }
}

/** The rule, for the card's Details. */
export const CANARY_RULE_PLAIN = [
  "Six markets outside stocks. Each one's move today is divided by its own usual daily move over the last 20 sessions: 1× is a usual day.",
  "Plus is stress: the Australian dollar against the yen, copper against gold, oil or junk bonds against Treasuries falling; the US dollar or gold rising. Oil rising 2 usual days or more also counts as stress, as an inflation shock.",
  "A market is under stress at 1.5 usual days or more. \"Warns\" marks one under stress while SPY is flat or up (not below 0.3 of its own usual day).",
  "Read from exchange-traded funds in regular hours only. It compares other markets with stocks; it is not a forecast.",
] as const;
