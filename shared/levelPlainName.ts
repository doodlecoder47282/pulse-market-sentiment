// shared/levelPlainName.ts
//
// Plain names for the saved levels drawn on the 0DTE Greek map (owner review 2026-12-20, R-W12: labels such as
// "MOPEX" and "T2 DOWN" or "LOWER VOMMA" were unexplained; wanted: plain names, with the technical name on tap).
//
//   - A pin level (kind "pin": the max-pain strike, the charm, vanna, zomma and negative-gamma strikes) is a "Pin".
//   - Every other level is named by where it sits now: above the price an "Upside pivot", at or below it a
//     "Downside pivot". So a level saved as "T2 UP" that the price has since passed reads as a downside pivot.
//   - Where a name is shared, a number follows, 1 the nearest the price: "Upside pivot 2" is the second above.
//   - The technical name (the saved label) is kept beside it for the tap and for the Details.

export type PlainLevelKind = "upside" | "downside" | "pin" | "vomma";
export interface PlainLevelInput { value: number; label: string; kind: PlainLevelKind }
export type PlainSide = "up" | "down" | "pin";
export interface PlainLevel extends PlainLevelInput { plain: string; side: PlainSide }

const BASE: Record<PlainSide, string> = { up: "Upside pivot", down: "Downside pivot", pin: "Pin" };

/** The plain name of each level, in the input's order. A spot that is not a number names every non-pin level by its kind. */
export function plainLevelNames<T extends PlainLevelInput>(levels: readonly T[], spot: number): (T & { plain: string; side: PlainSide })[] {
  const known = Number.isFinite(spot);
  const side = (l: PlainLevelInput): PlainSide => {
    if (l.kind === "pin") return "pin";
    if (known) return l.value > spot ? "up" : "down";
    return l.kind === "downside" ? "down" : "up";
  };
  const sides = levels.map(side);
  const rank = new Map<number, number>();
  for (const s of ["up", "down", "pin"] as const) {
    const idx = levels.map((_, i) => i).filter((i) => sides[i] === s);
    idx.sort((a, b) => (known ? Math.abs(levels[a].value - spot) - Math.abs(levels[b].value - spot) : 0) || levels[a].value - levels[b].value);
    idx.forEach((i, k) => rank.set(i, idx.length > 1 ? k + 1 : 0));
  }
  return levels.map((l, i) => {
    const n = rank.get(i) ?? 0;
    return { ...l, side: sides[i], plain: n > 0 ? `${BASE[sides[i]]} ${n}` : BASE[sides[i]] };
  });
}

// ── The trade's term for each level name (owner review, December 20, 2026, R-S3 and owner decision R-D1) ───────────
// The same table, its second half: the desk's plain name beside the trade's own term, for every tab. "Use more
// professional terminology" is still the owner's to settle (plain names, or the trade's terms with the plain words one
// tap away). What ships until then (LEVEL_NAME_DEFAULT): the plain name stays on the face, and the trade's term is one
// tap away in the definition sheet every tab opens (client/src/components/DefineLevel.tsx). Turning the switch to
// "trade" is one constant here; `levelLabel` is the only place that reads it.
// Keys are the glossary's names (shared/levelGlossary.ts), so a term is shown only for a level the desk defines. The
// plain names themselves stay where records and tests are keyed on them (shared/plainLevelName.ts for stored labels,
// shared/levelSheet.ts, shared/modelLevelWords.ts). A term names a calculation; none says what to do at a level.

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
