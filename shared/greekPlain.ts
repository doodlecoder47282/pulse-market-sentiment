// The hedging map's codes in plain words (owner's list R5). The map (client/src/components/ThermalHeatmap.tsx) names its
// five measures GEX, Vanna, Charm, Vomma and Zomma and its views "2.5D" and "per-date"; this says what each one is.
// The units are server/thermalHeatmap.ts's own: dollars, from open interest, with the dealer side assumed.

import { levelCalcName } from "./levelPlainName";

export const GREEK_PLAIN: ReadonlyArray<{ key: "gex" | "vanna" | "charm" | "vomma" | "zomma"; label: string; plain: string }> = [
  { key: "gex", label: "GEX", plain: "how many dollars of the stock dealers would trade to stay hedged if the price moves 1%. Green cells lean against moves, red cells add to them" },
  { key: "vanna", label: "Vanna", plain: "how that hedge changes if the market's expected swing (implied volatility) rises one point" },
  { key: "charm", label: "Charm", plain: "how that hedge changes as one day passes, with the price unchanged" },
  { key: "vomma", label: "Vomma", plain: "how fast the options' sensitivity to expected swings itself changes, per one point" },
  { key: "zomma", label: "Zomma", plain: "how much GEX itself changes if expected swings rise one point" },
];
export const HEDGING_MAP_WORDS: readonly string[] = [
  "Each cell is one strike on one expiry date. The brighter the cell, the larger the modelled hedge there.",
  ...GREEK_PLAIN.map((g) => `${g.label}: ${g.plain}.`),
  `${levelCalcName("map-calming-above")}: at or above the price, the strike with the largest positive GEX. ${levelCalcName("map-swing-below")}: at or below the price, the strike with the most negative GEX. ${levelCalcName("net-zero")}: the price where the modelled hedging changes from leaning against moves to adding to them.`,
  "Grid is the table. 3D and 2.5D draw the same numbers as a surface; 2.5D works on devices without 3D graphics.",
  "Per-date shades each date against its own largest cell, so a bright cell on one date can be smaller than a dim one on another. Global uses one scale for all.",
  "The model assumes dealers hold every call and are short every put. Nobody publishes their real positions.",
];
