// client/src/lib/heatStack.ts
//
// The Heatseeker tab's Customize stack (HMDI-3 part 4, docs/HMDI_FRAMEWORK.md section 4), the parts with no React in
// them, so they are checked on their own (tests/quant/heat-stack.test.ts):
//   - the tab's cards (registry keys) in the order the tab always drew them;
//   - which cards read the ticker's option chain through the tab's one map request, and which draw the saved levels;
//   - the two "More detail" sections that hold two cards each while those cards sit together;
//   - what "Copy for AI" says of a card that is hidden, collapsed, or inside a closed section;
//   - the line a card shows when it is drawn off the Heatseeker tab.

/** The Heatseeker tab's cards, in the order the tab always drew them; the level odds stand under the strike map (H4). */
export const HEAT_CARDS = ["heat-header", "heat-grid", "heat-odds", "heat-bands", "depth-skew-flow", "odte-tracker", "heat-profile", "heat-sticky", "odte-forward"] as const;
export type HeatCard = (typeof HEAT_CARDS)[number];

/** The cards drawn from the tab's one map request (/api/heatseeker): with none of them drawn, it is not asked. */
export const HEAT_MAP_CARDS: readonly HeatCard[] = ["heat-header", "heat-grid", "heat-bands", "depth-skew-flow", "heat-profile", "heat-sticky"];
/** The cards that draw the saved levels (/api/heatseeker/levels). */
export const HEAT_LEVEL_CARDS: readonly HeatCard[] = ["heat-header", "heat-grid", "heat-profile"];

export type HeatSectionKey = "live" | "profiles";
/** The sections that hold two cards while they sit together: the section's id (its saved open or closed choice) and its cards. */
export const HEAT_SECTIONS: Record<HeatSectionKey, { id: string; cards: readonly HeatCard[] }> = {
  live: { id: "heat-live", cards: ["depth-skew-flow", "odte-tracker"] },
  profiles: { id: "heat-profiles", cards: ["heat-profile", "heat-sticky"] },
};
const SECTION_WORDS: Record<string, string> = {
  "depth-skew-flow": "depth, skew and flow",
  "odte-tracker": "the tracker",
  "heat-profile": "exposure curves",
  "heat-sticky": "sticky zones",
};
/** The section's id and label for the cards it holds now: both cards, the label the tab always had; one, that card's own. */
export function heatSection(key: HeatSectionKey, ids: readonly string[]): { id: string; label: string } {
  const s = HEAT_SECTIONS[key];
  const held = s.cards.filter((c) => ids.includes(c));
  if (held.length === s.cards.length || held.length === 0) return { id: s.id, label: key === "live" ? "depth, skew, flow and the tracker" : "exposure curves and sticky zones" };
  return { id: `${s.id}-${held[0]}`, label: SECTION_WORDS[held[0]] };
}

/** What each card holds, for the copied text when the card is hidden or collapsed (its own read is then not taken). */
export const HEAT_AI_CARDS: Record<HeatCard, string> = {
  "heat-header": "Map header (the price, the three levels and the four net totals)",
  "heat-grid": "Greek heatmap (GEX, DEX, Vanna, Charm, open interest and volume for every strike)",
  "heat-odds": "Level odds (each level's distance, chance of a touch by the close, and record)",
  "heat-bands": "Level bands (weighted centres of gamma, volume, open interest and charm)",
  "depth-skew-flow": "Depth · Skew · Flow",
  "odte-tracker": "Live 0DTE tracker",
  "heat-profile": "Greek profile (the exposure curves across strikes)",
  "heat-sticky": "Sticky zones (the five highest scores)",
  "odte-forward": "Path to the close (0DTE Wiener map)",
};
/** Cards whose panels mount only while their section is open: the id each registers under, named when it has not. */
const SECTION_AI: Partial<Record<HeatCard, string>> = {
  "odte-forward": "odte-forward",
  "depth-skew-flow": "heat-depth-skew-flow",
  "odte-tracker": "heat-tracker",
};
const CLOSED_WHY = "its section was closed, so its data was not read on this screen";

export interface HeatNotRead { id: string; title: string; why: string }
/**
 * The cards "Copy for AI" names under "Not read on this screen" when they have not registered: a card hidden or
 * collapsed in Customize (never registers, so always named), and a drawn card whose section is closed.
 */
export function heatAiExpected(layout: { order: readonly string[]; collapsed: readonly string[] }): HeatNotRead[] {
  const out: HeatNotRead[] = [];
  for (const id of HEAT_CARDS) {
    const title = HEAT_AI_CARDS[id];
    if (!layout.order.includes(id)) out.push({ id: `stack:${id}`, title, why: "hidden in Customize on this tab" });
    else if (layout.collapsed.includes(id)) out.push({ id: `stack:${id}`, title, why: "collapsed to its header in Customize on this tab" });
    else if (SECTION_AI[id]) out.push({ id: SECTION_AI[id]!, title, why: CLOSED_WHY });
  }
  return out;
}

/** What a map card drawn off the Heatseeker tab shows, in plain words (a Workspace board, or another tab's stack). */
export function heatScopeWords(symbol: string, onBoard: boolean): string {
  return `${symbol}, the nearest expiry. ${onBoard ? "Other expiries" : "Other tickers and expiries"} are on the Heatseeker tab.`;
}
