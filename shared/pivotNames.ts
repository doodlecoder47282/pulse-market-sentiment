// The pivot chart's level codes in whole words (owner, 2026-11-24: "A plus, Q-S1, VN2: what does that mean").
// The server keeps the codes as keys (history and selection are keyed on them); this is what the reader sees.

import { levelCalcName, levelCalcWord } from "./levelPlainName";

/** The side counts' names inside a sentence, from the one table. */
const CALL_WALL = levelCalcWord("call-side-above");
const PUT_WALL = levelCalcWord("put-side-below");

/** "Q-S1" -> "Quarterly support 1", "VN2" -> "Busy price 2", "callWall" -> "Call wall". Unknown codes pass through. */
export function pivotName(code: string, side?: "above" | "below" | "at" | null): string {
  // The option levels carry the one table's names on either side of the price (shared/levelPlainName.ts): a "put wall"
  // names a count, not a job, so it stays right when the price has moved past it (a "floor" above the price did not).
  void side;
  const m = /^([MQ])-(PP|R|S)(\d)?$/.exec(code);
  if (m) {
    const span = m[1] === "M" ? "Monthly" : "Quarterly";
    return m[2] === "PP" ? `${span} pivot` : `${span} ${m[2] === "R" ? "resistance" : "support"} ${m[3] ?? ""}`.trim();
  }
  const vn = /^VN(\d+)$/.exec(code);
  if (vn) return `Busy price ${vn[1]}`;
  const sma = /^SMA(\d+)$/.exec(code);
  if (sma) return `${sma[1]}-day average`;
  // These four come from the charted ticker's own 45-day option chain, not the nearest-expiry map behind the Signals card: the card's set chip says so.
  if (code === "callWall") return levelCalcName("call-side-above");
  if (code === "putWall") return levelCalcName("put-side-below");
  if (code === "gammaFlip") return levelCalcName("net-zero");
  if (code === "zeroGamma") return levelCalcName("running-total-flip");
  return code;
}

/** A sentence that carries level codes ("Drifting toward putWall ... stacked with M-S2, Q-S2"), with each code in whole words. */
export function pivotWords(text: string, sideOf?: (code: string) => "above" | "below" | "at" | null | undefined): string {
  return text.replace(/\b(?:[MQ]-(?:PP|[RS]\d)|VN\d+|SMA\d+|callWall|putWall|gammaFlip|zeroGamma)\b/g, (code) => pivotName(code, sideOf?.(code) ?? null));
}

/** One sentence per family of level, for the list under the chart. */
export const PIVOT_FAMILIES: Array<{ name: string; means: string }> = [
  { name: "Monthly pivot, resistance, support", means: "worked out from last month's high, low and close. Resistance 1 to 3 sit above the pivot, support 1 to 3 below." },
  { name: "Quarterly pivot, resistance, support", means: "the same idea from last quarter's high, low and close, spaced by fixed ratios of that range." },
  { name: "Busy price", means: "a price where an unusually large share of past trading took place. 1 is the busiest." },
  { name: "20-, 50- and 200-day average", means: "the average closing price over that many sessions." },
  { name: `${levelCalcName("call-side-above")}, ${levelCalcWord("put-side-below")}, ${levelCalcWord("net-zero")}`, means: `option levels from every expiry inside 45 days of this chart's own options: S&P 500 options on the SPX chart, SPY's on the SPY chart. They are not the Today levels on the Signals card, which use one SPX expiry, so the numbers differ. The ${PUT_WALL} is the put strike carrying the most dealer gamma below the price when the options were read, and the ${CALL_WALL} the call strike carrying the most at or above it. If this chart's price is on the other side of that strike (the price has moved since), the name stays: it is the same count.` },
];

/** The pivot card holds no oversold read; the one with counted past cases is on Regime (shared/washout.ts). */
export const PIVOT_WASHOUT_POINTER = "Oversold or not: see the washout check on the Regime tab, which counts past cases.";
