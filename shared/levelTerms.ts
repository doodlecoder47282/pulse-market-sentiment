// shared/levelTerms.ts
//
// One naming table for the levels on every tab: the desk's plain name beside the trade's own term (owner review,
// December 20, 2026, R-S3: "use more professional terminology"; owner decision R-D1 is still open: plain names, or the
// trade's terms with the plain words one tap away).
//
// What ships until the owner picks (LEVEL_NAME_DEFAULT): the plain name stays on the face, and the trade's term is one
// tap away in the definition sheet every tab already opens (client/src/components/DefineLevel.tsx). Turning the switch
// to "trade" is one constant here; `levelLabel` is the only place that reads it.
//
// Keys are the glossary's names (shared/levelGlossary.ts), so a term can only be shown for a level the desk defines.
// The plain names themselves are not written here a second time: they stay in shared/plainLevelName.ts,
// shared/levelSheet.ts and shared/modelLevelWords.ts, which records and tests are keyed on. This file does not rename
// the saved Greek-map levels ("Upside pivot", "Pin": a separate table for the 0DTE Greek map's stored labels).
// Pure data, no I/O. A term names a calculation; none says what to do at a level.

export type LevelNameStyle = "plain" | "trade";
/** Owner decision R-D1. "plain": plain name on the face, the trade's term on tap. "trade": the reverse. */
export const LEVEL_NAME_DEFAULT: LevelNameStyle = "plain";

export interface LevelTerm {
  /** The glossary name the term belongs to, as the desk writes it. */
  name: string;
  /** What the trade calls it. */
  trade: string;
}

export const LEVEL_TERMS: readonly LevelTerm[] = [
  { name: "TURNING POINT", trade: "gamma flip (zero gamma)" },
  { name: "CEILING", trade: "call wall" },
  { name: "FLOOR", trade: "put wall" },
  { name: "STRONGEST PIN", trade: "largest positive-gamma strike" },
  { name: "SECOND PIN", trade: "second-largest positive-gamma strike" },
  { name: "CLOSE MAGNET", trade: "0DTE pin strike" },
  { name: "PIN LEVEL", trade: "pin strike" },
  { name: "FASTER ABOVE", trade: "negative-gamma entry" },
  { name: "FAST-MOVE ZONE", trade: "gamma vacuum" },
  { name: "VOLATILITY FLIP", trade: "vanna flip" },
  { name: "TOP LEVEL ABOVE", trade: "charm level" },
  { name: "FAR LEVEL ABOVE", trade: "upper vomma level" },
  { name: "FAR LEVEL BELOW", trade: "lower vomma level" },
  { name: "SHELF BELOW", trade: "zomma level" },
  { name: "TIME-DECAY FLIP", trade: "charm flip" },
  { name: "DECAY PULL ZONE", trade: "charm zone" },
  { name: "TOP OF THE PRICED MOVE", trade: "straddle high (expected move)" },
  { name: "BOTTOM OF THE PRICED MOVE", trade: "straddle low (expected move)" },
  { name: "LARGEST CALMING LEVEL ABOVE", trade: "largest positive net-gamma strike above" },
  { name: "LARGEST BIGGER-SWING LEVEL BELOW", trade: "largest negative net-gamma strike below" },
  { name: "THIN SPOT", trade: "low-gamma pocket" },
  { name: "ONE TYPICAL MOVE", trade: "one sigma (one standard deviation)" },
  { name: "YESTERDAY'S PIVOT", trade: "floor-trader pivot" },
];

const key = (s: string) => s.trim().toUpperCase().replace(/\s+/g, " ");
const TABLE = new Map(LEVEL_TERMS.map((t) => [key(t.name), t]));

/** The trade's term for a level name ("Ceiling", "CEILING", "turning point"); null when the trade has no other word for it. */
export function levelTerm(name: string | null | undefined): LevelTerm | null {
  return name ? TABLE.get(key(name)) ?? null : null;
}

/** The name to draw: the plain one as given, or the trade's term when the style asks for it and one exists. */
export function levelLabel(name: string, style: LevelNameStyle = LEVEL_NAME_DEFAULT): string {
  const t = levelTerm(name);
  return style === "trade" && t ? t.trade : name;
}

/** Both names at once, the chosen style first: "ceiling · call wall". For a face with room for the pair. */
export function levelPair(name: string, style: LevelNameStyle = LEVEL_NAME_DEFAULT): string {
  const t = levelTerm(name);
  if (!t) return name;
  return style === "trade" ? `${t.trade} · ${name}` : `${name} · ${t.trade}`;
}

/** The line the definition sheet shows under a level's meaning: the other name, one tap from the face. */
export function levelOtherName(name: string, style: LevelNameStyle = LEVEL_NAME_DEFAULT): { label: string; value: string } | null {
  const t = levelTerm(name);
  if (!t) return null;
  return style === "trade" ? { label: "In plain words", value: t.name.toLowerCase() } : { label: "The trade's term", value: t.trade };
}
