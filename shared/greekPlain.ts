// The hedging map's codes in plain words (owner's list R5). The buttons of the map (client/src/components/ThermalHeatmap.tsx)
// carry the plain label; a tap says what the measure is and gives the trade's word for it. This is the one table of both.
// The units are server/thermalHeatmap.ts's own: dollars, from open interest, with the dealer side assumed.

import { levelCalcName } from "./levelPlainName";

export type GreekKey = "gex" | "vanna" | "charm" | "vomma" | "zomma";
export interface GreekWords { key: GreekKey; /** On the button. */ label: string; /** The trade's word, one tap away. */ code: string; plain: string }
export const GREEK_PLAIN: readonly GreekWords[] = [
  { key: "gex", label: "Price move", code: "GEX", plain: "dollars dealers would trade to stay hedged if the price moves 1%. Green leans against moves, red adds to them" },
  { key: "vanna", label: "Volatility", code: "Vanna", plain: "how the dealers' hedge changes if implied volatility, the market's expected swing, rises one point" },
  { key: "charm", label: "Time", code: "Charm", plain: "how the dealers' hedge changes as one day passes, with the price unchanged" },
  { key: "vomma", label: "Volatility pace", code: "Vomma", plain: "how much the options' own sensitivity to volatility changes if volatility rises one point" },
  { key: "zomma", label: "Price + volatility", code: "Zomma", plain: "how much the Price move reading changes if volatility rises one point" },
];
export const greekWords = (key: GreekKey): GreekWords => GREEK_PLAIN.find((g) => g.key === key)!;

export type MapView = "grid" | "3d" | "surface";
export const MAP_VIEWS: ReadonlyArray<{ key: MapView; label: string; plain: string }> = [
  { key: "grid", label: "Table", plain: "one row for each strike, one column for each expiry date, with the dollars in every cell" },
  { key: "3d", label: "3D", plain: "the same numbers as a surface: drag to turn it, pinch to zoom. It needs a device with 3D graphics" },
  { key: "surface", label: "Tilted", plain: "the same numbers as a tilted surface (2.5D), for devices without 3D graphics" },
];
const sentence = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}.`;
/** What a button's tap shows: its label, the trade's word where there is one, and one sentence. */
export function mapTapWords(kind: "greek" | "view", key: string): { title: string; text: string } | null {
  if (kind === "greek") { const g = GREEK_PLAIN.find((x) => x.key === key); return g ? { title: `${g.label} (${g.code})`, text: sentence(g.plain) } : null; }
  const v = MAP_VIEWS.find((x) => x.key === key);
  return v ? { title: v.label, text: sentence(v.plain) } : null;
}
export const SCALE_WORDS: Readonly<Record<"per-date" | "global", string>> = { "per-date": "Each date", global: "Whole map" };

export const HEDGING_MAP_WORDS: readonly string[] = [
  "Each cell is one strike on one expiry date. The brighter the cell, the larger the modelled hedge there.",
  ...GREEK_PLAIN.map((g) => `${g.label} (${g.code}): ${g.plain}.`),
  `${levelCalcName("map-calming-above")}: at or above the price, the strike with the largest positive Price move reading. ${levelCalcName("map-swing-below")}: at or below the price, the strike with the most negative one. ${levelCalcName("net-zero")}: the price where the modelled hedging changes from leaning against moves to adding to them.`,
  ...MAP_VIEWS.map((v) => `${v.label}: ${v.plain}.`),
  "Each date (per-date) shades every date against its own largest cell, so a bright cell on one date can be smaller than a dim one on another. Whole map uses one scale for all.",
  "The model assumes dealers hold every call and are short every put. Nobody publishes their real positions.",
];
