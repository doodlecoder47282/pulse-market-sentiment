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

// ── One name per calculation, on every tab (owner review, December 20, 2026, R-X1) ────────────────────────────────
//
// "One level, one name, one number on every tab, or the basis named beside it." Two things decide a level's number:
// the CALCULATION (which strike the rule picks) and the SET (which expiries are counted, and when they were read).
// This table is the only place a calculation gets its plain name and a set gets its label; shared/levelBook.ts and
// the set chip (client/src/components/LevelSetChip.tsx) read it and no file keeps a second table.
//
//   - A name belongs to one calculation. "Ceiling" and "Floor" are the calming kind only (the largest positive net
//     strike on each side of the price). The strike with the most call gamma or the most put gamma is a different
//     calculation and has a different name here; so does the strike where the total is furthest below zero, which
//     is the opposite kind of level to a floor (shared/levelGlossary.ts says so in its own words).
//   - The same calculation over another set keeps its name and carries that set's chip beside it.
//   - Which calculation may be called "floor" and "ceiling" is the owner's decision R-D7. This is the safe default
//     until it is answered: the calming kind keeps the two words, as the Signals card and the glossary use them.

export type LevelSetId = "session" | "week" | "month45" | "expiryMap" | "exposureMap" | "offExchange";

export interface LevelSetWords {
  /** The chip's first words: "Session set". */
  label: string;
  /** Which expiries (or trades) the set counts, in a few words. */
  rule: string;
  /** How often the set is worked out again, for the Details. */
  recalc: string;
}

export const LEVEL_SETS: Readonly<Record<LevelSetId, LevelSetWords>> = {
  session: { label: "Session set", rule: "the nearest expiry only", recalc: "Read again every minute in the session; the levels are kept while the option data behind them is unchanged." },
  week: { label: "Week set", rule: "the week's last expiry only", recalc: "Read again every minute in the session; the levels are kept while the option data behind them is unchanged." },
  month45: { label: "45-day set", rule: "every expiry within 45 days", recalc: "A ticker's read is kept for up to 5 minutes, SPY's for up to 1 minute, then read again." },
  expiryMap: { label: "Single-expiry set", rule: "one expiry, strikes near the price", recalc: "Worked out again each time the page reads it: every 5 seconds in the session, every 5 minutes when the market is closed." },
  exposureMap: { label: "12-expiry set", rule: "up to 12 expiries, strikes within 15% of the price", recalc: "Worked out again on every read of the chain." },
  offExchange: { label: "Off-exchange sample", rule: "sampled off-exchange trades, last 30 days", recalc: "Added to whenever the desk reads a quote; the three largest price levels are counted again on every read." },
};

/** Which rule produced a level's number. A plain name is shared only by levels with the same calculation. */
export type LevelCalcId =
  | "net-calming-above" | "net-calming-below" | "net-zero" | "pin-near-price"
  | "call-side-above" | "put-side-below" | "max-pain" | "max-pain-expiry"
  | "map-calming-above" | "map-swing-below"
  | "stacked-readings" | "saved-pin" | "strongest-calming" | "strongest-swing"
  | "band-pin" | "band-exhaust" | "band-accel" | "band-flip"
  | "off-exchange";

export interface LevelCalcWords {
  /** The plain name on a card's face. */
  name: string;
  /** The rule in a few words, for the row beside the number and the tap. */
  basis: string;
}

export const LEVEL_CALCS: Readonly<Record<LevelCalcId, LevelCalcWords>> = {
  "net-calming-above": { name: "Ceiling", basis: "largest calming strike above the price" },
  "net-calming-below": { name: "Floor", basis: "largest calming strike below the price" },
  "net-zero": { name: "Turning point", basis: "where modelled hedging changes side" },
  "pin-near-price": { name: "Pin level", basis: "largest calming strike within 1.5% of the price" },
  "call-side-above": { name: "Heaviest call strike", basis: "strike at or above the price with the most call positioning; puts not counted against it" },
  "put-side-below": { name: "Heaviest put strike", basis: "strike below the price with the most put positioning; calls not counted against it" },
  "max-pain": { name: "Max pain", basis: "strike where every expiry within 45 days, counted together, pays out least" },
  "max-pain-expiry": { name: "Expiry max pain", basis: "strike where one expiry's options pay out least" },
  "map-calming-above": { name: "Calming above", basis: "where hedging calms moves most, at or above the price" },
  "map-swing-below": { name: "Swing below", basis: "where hedging adds to moves most, at or below the price; the opposite of a floor" },
  "band-pin": { name: "PIN band", basis: "a band is called PIN only while the price is within 0.05% of its centre" },
  "band-exhaust": { name: "EXHAUST band", basis: "band where hedging does not add to moves" },
  "band-accel": { name: "ACCEL band", basis: "band where hedging adds to moves" },
  "band-flip": { name: "FLIP band", basis: "band at this expiry's turning point" },
  "stacked-readings": { name: "Stacked level", basis: "price where three or more separate readings land within half a percent" },
  "saved-pin": { name: "Saved pin", basis: "a pin-kind level kept on the Greek map; fixed prices when no file is saved" },
  "strongest-calming": { name: "Strongest calming strike", basis: "strike with the largest calming total on the nearest expiry, either side of the price" },
  "strongest-swing": { name: "Strongest swing strike", basis: "strike that adds to moves most on the nearest expiry, either side of the price" },
  "off-exchange": { name: "Off-exchange level", basis: "price where sampled off-exchange dollars added up most" },
};

export const levelCalcName = (calc: LevelCalcId): string => LEVEL_CALCS[calc].name;
export const levelSetLabel = (set: LevelSetId): string => LEVEL_SETS[set].label;

// ── The other name for each level (owner review, December 20, 2026, R-S3 and owner decision R-D1) ─────────────────
// The same table, its second half: the desk's plain name beside what the trade calls the level, for every tab. "Use
// more professional terminology" is still the owner's to settle (plain names, or the trade's terms with the plain words
// one tap away). What ships until then (LEVEL_NAME_DEFAULT): the plain name stays on the face, and the other name is one
// tap away in the definition sheet every tab opens (client/src/components/DefineLevel.tsx).
//
// A term belongs to a CALCULATION, not to a plain name (review of #388). "Ceiling" and "floor" are drawn from two
// calculations: the call-side and put-side strikes ("side": the ticker scan, the Chart banner, the regime and gamma
// maps), which the trade calls the call wall and the put wall; and the largest net-positive strike above or below the
// price ("net": the Signals card and the Models views that take its levels), which is not a put wall and is said as
// what it is. A caller that does not say which calculation it draws gets no term for those two names.
// `kind` says whose word it is: "trade" is a market term, "model" is this model's own name for one of its levels.
// Keys are the glossary's names (shared/levelGlossary.ts). The plain names themselves stay where records and tests are
// keyed on them (shared/plainLevelName.ts, shared/levelSheet.ts, shared/modelLevelWords.ts).

export type LevelNameStyle = "plain" | "trade";
/** Owner decision R-D1. "plain": plain name on the face, the other name on tap. "trade": the reverse. */
export const LEVEL_NAME_DEFAULT: LevelNameStyle = "plain";

export type LevelTermKind = "trade" | "model";
/** Which calculation a ceiling or floor is drawn from. */
export type LevelCalc = "side" | "net";

export interface LevelTerm {
  /** The glossary name the term belongs to, as the desk writes it. */
  name: string;
  /** The other name. */
  trade: string;
  kind: LevelTermKind;
}

const T = (name: string, trade: string, kind: LevelTermKind = "trade"): LevelTerm => ({ name, trade, kind });

export const LEVEL_TERMS: readonly LevelTerm[] = [
  T("TURNING POINT", "gamma flip (zero gamma)"),
  T("STRONGEST PIN", "largest positive-gamma strike"),
  T("SECOND PIN", "second-largest positive-gamma strike"),
  T("CLOSE MAGNET", "0DTE pin strike"),
  T("FAST-MOVE ZONE", "largest negative-gamma strike"),
  T("TOP OF THE PRICED MOVE", "straddle high (expected move)"),
  T("BOTTOM OF THE PRICED MOVE", "straddle low (expected move)"),
  T("LARGEST CALMING LEVEL ABOVE", "largest positive net-gamma strike above"),
  T("LARGEST BIGGER-SWING LEVEL BELOW", "largest negative net-gamma strike below"),
  // This model's own names for its levels: not market terms, and never shown as "the trade's term".
  T("FASTER ABOVE", "negative-gamma entry", "model"),
  T("VOLATILITY FLIP", "vanna flip", "model"),
  T("TOP LEVEL ABOVE", "charm level", "model"),
  T("FAR LEVEL ABOVE", "upper vomma level", "model"),
  T("FAR LEVEL BELOW", "lower vomma level", "model"),
  T("SHELF BELOW", "zomma level", "model"),
  T("TIME-DECAY FLIP", "charm flip", "model"),
  T("DECAY PULL ZONE", "charm zone", "model"),
];

/** Ceiling and floor by the calculation behind them. */
export const LEVEL_CALC_TERMS: Readonly<Record<LevelCalc, Readonly<Record<"CEILING" | "FLOOR", string>>>> = {
  side: { CEILING: "call wall", FLOOR: "put wall" },
  net: { CEILING: "largest positive net-gamma strike above the price", FLOOR: "largest positive net-gamma strike below the price" },
};

const termKey = (s: string) => s.trim().toUpperCase().replace(/\s+/g, " ");
const TERMS = new Map(LEVEL_TERMS.map((t) => [termKey(t.name), t]));

/** The other name for a level ("Ceiling", "TURNING POINT"), given the calculation where the name has two; null when there is none to give. */
export function levelTerm(name: string | null | undefined, calc?: LevelCalc): LevelTerm | null {
  if (!name) return null;
  const k = termKey(name);
  if (k === "CEILING" || k === "FLOOR") return calc ? T(k, LEVEL_CALC_TERMS[calc][k]) : null;
  return TERMS.get(k) ?? null;
}

/** The term alone ("call wall"), or null. */
export const levelTermFor = (name: string, calc?: LevelCalc): string | null => levelTerm(name, calc)?.trade ?? null;

/** The name to draw: the plain one as given, or the trade's term when the style asks for it and a market term exists. */
export function levelLabel(name: string, style: LevelNameStyle = LEVEL_NAME_DEFAULT, calc?: LevelCalc): string {
  const t = levelTerm(name, calc);
  return style === "trade" && t && t.kind === "trade" ? t.trade : name;
}

/** The line the definition sheet shows under a level's meaning: the other name, one tap from the face, labelled for whose word it is. */
export function levelOtherName(name: string, calc?: LevelCalc, style: LevelNameStyle = LEVEL_NAME_DEFAULT): { label: string; value: string } | null {
  const t = levelTerm(name, calc);
  if (!t) return null;
  if (t.kind === "model") return { label: "This model's name", value: t.trade };
  // The net calculation has no one-word market name: the sheet says what the level is.
  if (calc === "net" && (t.name === "CEILING" || t.name === "FLOOR")) return { label: "In the trade's words", value: t.trade };
  return style === "trade" ? { label: "In plain words", value: t.name.toLowerCase() } : { label: "The trade's term", value: t.trade };
}
