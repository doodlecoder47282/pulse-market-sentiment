// shared/levelPlainName.ts
//
// Plain names for the saved levels drawn on the 0DTE Greek map (owner review 2026-12-20, R-W12: labels such as
// "MOPEX" and "T2 DOWN" or "LOWER VOMMA" were unexplained; wanted: plain names, with the technical name on tap).
//
//   - A pin-kind level (the max-pain strike, the charm, vanna, zomma and negative-gamma strikes) is a "Saved pin": it is a
//     kept price, not the map's "Close magnet" and not the "PIN band" (LEVEL_CALCS "saved-pin", below).
//   - Every other level is named by where it sits now: above the price an "Upside pivot", at or below it a
//     "Downside pivot". So a level saved as "T2 UP" that the price has since passed reads as a downside pivot.
//   - Where a name is shared, a number follows, 1 the nearest the price: "Upside pivot 2" is the second above.
//   - The technical name (the saved label) is kept beside it for the tap and for the Details.

export type PlainLevelKind = "upside" | "downside" | "pin" | "vomma";
export interface PlainLevelInput { value: number; label: string; kind: PlainLevelKind }
export type PlainSide = "up" | "down" | "pin";
export interface PlainLevel extends PlainLevelInput { plain: string; side: PlainSide }


const BASE = (side: PlainSide): string => (side === "up" ? "Upside pivot" : side === "down" ? "Downside pivot" : levelCalcName("saved-pin"));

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
    return { ...l, side: sides[i], plain: n > 0 ? `${BASE(sides[i])} ${n}` : BASE(sides[i]) };
  });
}

// ── One name per calculation, on every tab (owner review, December 20, 2026, R-X1) ────────────────────────────────
//
// "One level, one name, one number on every tab, or the basis named beside it." Two things decide a level's number:
// the CALCULATION (which strike the rule picks) and the SET (which expiries are counted, and when they were read).
// This table is the only place a calculation gets its plain name and a set gets its label; shared/levelBook.ts and
// the set chip (client/src/components/levels/LevelSetChip.tsx) read it and no file keeps a second table.
//
//   - A name belongs to one calculation. "Ceiling" and "Floor" are the calming kind only (the largest positive net
//     strike on each side of the price). The strike with the most call gamma or the most put gamma is a different
//     calculation and has a different name here; so does the strike where the total is furthest below zero, which
//     is the opposite kind of level to a floor (shared/levelGlossary.ts says so in its own words).
//   - The same calculation over another set keeps its name and carries that set's chip beside it.
//   - What the owner has not settled is a switch in LEVEL_NAME_CHOICES, one line each; every tab follows it.

/**
 * The open owner decisions about names, one switch each. Changing a value here renames the level on every tab, in
 * Details, in Copy for AI and on the share images.
 *   sideCounts (R-D7): the strike with the most call positioning above the price, and the most put positioning below it.
 *     "wall": Call wall and Put wall (shipped: only the calming calculation is a ceiling or a floor).
 *     "heaviest": Heaviest call strike and Heaviest put strike.
 *   pin: the largest calming strike within 1.5% of the price. "magnet": Close magnet, "Magnet" where
 *     space is tight (shipped; the owner's own word, December 20, 2026). "pin": Pin level.
 *   bands (R-D8): "short": PIN, EXHAUST, ACCEL, FLIP (shipped). "plain": Pin, Slow, Fast, Flip.
 * R-D1, the plain name or the trade's term on the face, is LEVEL_NAME_DEFAULT below.
 */
export interface LevelNameChoices { sideCounts: "wall" | "heaviest"; pin: "pin" | "magnet"; bands: "short" | "plain" }
export const LEVEL_NAME_CHOICES: Readonly<LevelNameChoices> = { sideCounts: "wall", pin: "magnet", bands: "short" };
const pick = <K extends string>(key: K, words: Readonly<Record<K, string>>): string => words[key];

export type LevelSetId = "session" | "week" | "month45" | "expiryMap" | "exposureMap" | "offExchange"
  | "viewMonth" | "viewQuarter" | "viewOwn" | "horizon" | "pickedExpiry" | "columns" | "days30";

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
  viewMonth: { label: "Month set", rule: "every SPY expiry within 45 days, by the model's own count; the S&P 500 view converts the strikes to index points", recalc: "Worked out again with each build of the model: about every half hour in the session." },
  viewQuarter: { label: "3-month set", rule: "every SPY expiry within 100 days, by the model's own count; the S&P 500 view converts the strikes to index points", recalc: "Worked out again with each build of the model: about every half hour in the session." },
  viewOwn: { label: "View set", rule: "the view's SPY expiries (2 days on 0DTE, 7 on Week), by the model's own count; the S&P 500 view converts the strikes to index points", recalc: "Worked out again with each build of the model: about every half hour in the session." },
  days30: { label: "30-day set", rule: "every expiry within 30 days, added together", recalc: "Worked out again on every read of the chain. Trading volume is added to open interest when open interest is thin; the card says so." },
  columns: { label: "Column sets", rule: "the expiries in each column's own heading", recalc: "Worked out again on every read of the chain." },
  horizon: { label: "Picked-horizon set", rule: "every expiry inside the horizon picked on the card", recalc: "Read again when the card is opened or another horizon is picked." },
  pickedExpiry: { label: "Picked-expiry set", rule: "the one expiry picked on the card", recalc: "Read again when another expiry is picked, and every 5 minutes while the card is open." },
  offExchange: { label: "Off-exchange sample", rule: "sampled off-exchange trades, last 30 days", recalc: "Added to whenever the desk reads a quote; the three largest price levels are counted again on every read." },
};

/** Which rule produced a level's number. A plain name is shared only by levels with the same calculation. */
export type LevelCalcId =
  | "net-calming-above" | "net-calming-below" | "net-zero" | "pin-near-price"
  | "call-side-above" | "put-side-below" | "max-pain" | "max-pain-expiry"
  | "map-calming-above" | "map-swing-below"
  | "stacked-readings" | "saved-pin" | "strongest-calming" | "strongest-swing"
  | "band-pin" | "band-exhaust" | "band-accel" | "band-flip"
  | "off-exchange"
  | "running-total-flip" | "paired-readings"
  | "model-strongest-pin" | "model-second-pin" | "model-above-ceiling" | "model-below-floor" | "model-fast-move" | "model-shelf-below"
  | "model-faster-above" | "model-volatility-flip" | "model-top-above" | "model-far-above" | "model-far-below" | "model-time-decay-flip" | "model-decay-pull";

export interface LevelCalcWords {
  /** The plain name on a card's face. */
  name: string;
  /** The same name cut short, where space is tight. It opens the same definition and is no other level's name. */
  short?: string;
  /** The rule in a few words, for the row beside the number and the tap. */
  basis: string;
}

export const LEVEL_CALCS: Readonly<Record<LevelCalcId, LevelCalcWords>> = {
  "net-calming-above": { name: "Ceiling", basis: "largest calming strike above the price" },
  "net-calming-below": { name: "Floor", basis: "largest calming strike below the price" },
  "net-zero": { name: "Turning point", basis: "where modelled hedging changes side" },
  "pin-near-price": { name: pick(LEVEL_NAME_CHOICES.pin, { pin: "Pin level", magnet: "Close magnet" }), short: pick(LEVEL_NAME_CHOICES.pin, { pin: "Pin level", magnet: "Magnet" }), basis: "largest calming strike within 1.5% of the price" },
  "call-side-above": { name: pick(LEVEL_NAME_CHOICES.sideCounts, { wall: "Call wall", heaviest: "Heaviest call strike" }), basis: "strike at or above the price with the most call positioning; puts not counted against it" },
  "put-side-below": { name: pick(LEVEL_NAME_CHOICES.sideCounts, { wall: "Put wall", heaviest: "Heaviest put strike" }), basis: "strike below the price with the most put positioning; calls not counted against it" },
  "max-pain": { name: "Max pain", basis: "strike where the set's expiries, counted together, pay out least" },
  "max-pain-expiry": { name: "Expiry max pain", basis: "strike where one expiry's options pay out least" },
  "map-calming-above": { name: "Calming above", basis: "where hedging calms moves most, at or above the price" },
  "map-swing-below": { name: "Swing below", basis: "where hedging adds to moves most, at or below the price; the opposite of a floor" },
  "band-pin": { name: pick(LEVEL_NAME_CHOICES.bands, { short: "PIN band", plain: "Pin band" }), basis: "a band is called PIN only while the price is within 0.05% of its centre" },
  "band-exhaust": { name: pick(LEVEL_NAME_CHOICES.bands, { short: "EXHAUST band", plain: "Slow band" }), basis: "band where hedging does not add to moves" },
  "band-accel": { name: pick(LEVEL_NAME_CHOICES.bands, { short: "ACCEL band", plain: "Fast band" }), basis: "band where hedging adds to moves" },
  "band-flip": { name: pick(LEVEL_NAME_CHOICES.bands, { short: "FLIP band", plain: "Flip band" }), basis: "band at this expiry's turning point" },
  "stacked-readings": { name: "Stacked level", basis: "price where three or more separate readings land within half a percent" },
  "saved-pin": { name: "Saved pin", basis: "a pin-kind level kept on the Greek map; fixed prices when no file is saved" },
  "strongest-calming": { name: "Strongest calming strike", basis: "strike with the largest calming total on the nearest expiry, either side of the price" },
  "strongest-swing": { name: "Strongest swing strike", basis: "strike that adds to moves most on the nearest expiry, either side of the price" },
  "off-exchange": { name: "Off-exchange level", basis: "price where sampled off-exchange dollars added up most" },
  "running-total-flip": { name: "Running-total flip", basis: "where the strike-by-strike running total changes sign; a cruder count than the turning point" },
  "paired-readings": { name: "Key level", basis: "price where two separate readings land within half a percent" },
  // The Models chart's other option levels (shared/modelLevelWords.ts gives each its one-sentence meaning).
  "model-strongest-pin": { name: "Strongest pin", basis: "strike with the largest calming total in the view's expiries, either side" },
  "model-second-pin": { name: "Second pin", basis: "strike with the second largest calming total in the view's expiries" },
  "model-above-ceiling": { name: "Second level above", basis: "next level the model marks past the level above" },
  "model-below-floor": { name: "Second level below", basis: "next level the model marks past the level below" },
  "model-fast-move": { name: "Fast-move zone", basis: "strike that adds to moves most in the view's expiries" },
  "model-shelf-below": { name: "Shelf below", basis: "point below the price where calming positioning builds fastest" },
  "model-faster-above": { name: "Faster above", basis: "first strike above the price where the running count adds to moves" },
  "model-volatility-flip": { name: "Volatility flip", basis: "where the effect of changing volatility on hedging changes side" },
  "model-top-above": { name: "Top level above", basis: "largest level just over the price" },
  "model-far-above": { name: "Far level above", basis: "largest level well above the price" },
  "model-far-below": { name: "Far level below", basis: "largest level well below the price" },
  "model-time-decay-flip": { name: "Time-decay flip", basis: "where the pull of passing time on hedging changes side" },
  "model-decay-pull": { name: "Decay pull zone", basis: "band of prices where the time-decay pull is strongest" },
};

export const levelCalcName = (calc: LevelCalcId): string => LEVEL_CALCS[calc].name;
/** The short form where space is tight ("Magnet"); the full name when the level has none. */
export const levelCalcShort = (calc: LevelCalcId): string => LEVEL_CALCS[calc].short ?? levelCalcName(calc);
/** Inside a sentence: "call wall", "close magnet"; a band keeps its capitals ("PIN band"). */
export const levelCalcWord = (calc: LevelCalcId): string => (calc.startsWith("band-") ? levelCalcName(calc) : levelCalcName(calc).toLowerCase());
/** On a chart line or a poster row: "CALL WALL". */
export const levelCalcTag = (calc: LevelCalcId): string => levelCalcName(calc).toUpperCase();
export const levelSetLabel = (set: LevelSetId): string => LEVEL_SETS[set].label;

/**
 * The tightest form of a name, for a pill on the 16:9 share picture that the name does not fit whole (owner, December 28,
 * 2026: "Now, turning point +1 more" and "Unusual-volume area" ran past the panel). Each still says which level it is, no
 * two are the same, and a name not listed is short enough as it stands. The whole name stays wherever it fits.
 */
export const LEVEL_TIGHT: Readonly<Partial<Record<LevelCalcId, string>>> = {
  "net-zero": "Turn point", "map-calming-above": "Calm above", "max-pain-expiry": "Expiry pain",
  "stacked-readings": "Stacked", "strongest-calming": "Calm peak", "strongest-swing": "Swing peak",
  "band-exhaust": pick(LEVEL_NAME_CHOICES.bands, { short: "EXHAUST", plain: "Slow band" }), "off-exchange": "Off-exch.", "running-total-flip": "Total flip",
  "model-strongest-pin": "Pin 1", "model-second-pin": "Pin 2", "model-above-ceiling": "2nd above", "model-below-floor": "2nd below",
  "model-fast-move": "Fast zone", "model-shelf-below": "Shelf", "model-volatility-flip": "Vol flip", "model-top-above": "Top above",
  "model-far-above": "Far above", "model-far-below": "Far below", "model-time-decay-flip": "Decay flip", "model-decay-pull": "Decay zone",
};
/** The same for the chart's other levels, by the name they carry (shared/fractalLevels.ts, shared/modelLevelWords.ts). */
const CHART_TIGHT: Readonly<Record<string, string>> = {
  "unusual-volume area": "Volume area", "prior-month high": "Prior-mo high", "prior-month low": "Prior-mo low", "prior-week high": "Prior-wk high", "prior-week low": "Prior-wk low",
  "20-session high": "20-day high", "20-session low": "20-day low", "stretch 1 up": "Stretch 1 ↑", "stretch 2 up": "Stretch 2 ↑", "stretch 1 down": "Stretch 1 ↓", "stretch 2 down": "Stretch 2 ↓", "hold line": "Hold",
};
const TIGHT = new Map<string, string>([...Object.entries(CHART_TIGHT), ...(Object.entries(LEVEL_TIGHT) as Array<[LevelCalcId, string]>).map(([c, t]): [string, string] => [LEVEL_CALCS[c].name.toLowerCase(), t])]);
/** The tightest form of a level's name (an expiry's date left off); the name itself when it has none. */
export const levelTightName = (name: string): string => { const bare = name.replace(/ [A-Z][a-z]{2} \d{1,2}(, \d{4})?$/, ""); return TIGHT.get(bare.toLowerCase()) ?? bare; };

// ── The other name for each level (owner review, December 20, 2026, R-S3 and owner decision R-D1) ─────────────────
// The same table, its second half: the desk's plain name beside what the trade calls the level, for every tab. "Use
// more professional terminology" is still the owner's to settle (plain names, or the trade's terms with the plain words
// one tap away). What ships until then (LEVEL_NAME_DEFAULT): the plain name stays on the face, and the other name is one
// tap away in the definition sheet every tab opens (client/src/components/DefineLevel.tsx).
//
// A term belongs to a CALCULATION, and since each calculation has its own plain name (LEVEL_CALCS, above), the name alone
// finds it: "Ceiling" is always the net calculation and "Call wall" always the call side. `kind` says whose word it is:
// "trade" is a market term, "words" describes the level in the trade's words where it has no one-word name or the desk's
// name already is the trade's, "model" is this model's own name for one of its levels. Keys are the glossary's names
// (shared/levelGlossary.ts), taken from the table.

export type LevelNameStyle = "plain" | "trade";
/** Owner decision R-D1. "plain": plain name on the face, the other name on tap. "trade": the reverse. */
export const LEVEL_NAME_DEFAULT: LevelNameStyle = "plain";

export type LevelTermKind = "trade" | "words" | "model";

export interface LevelTerm {
  /** The glossary name the term belongs to, as the desk writes it. */
  name: string;
  /** The other name. */
  trade: string;
  kind: LevelTermKind;
}

const T = (name: string, trade: string, kind: LevelTermKind = "trade"): LevelTerm => ({ name, trade, kind });
const C = (calc: LevelCalcId, trade: string, kind: LevelTermKind = "trade"): LevelTerm => T(levelCalcTag(calc), trade, kind);

export const LEVEL_TERMS: readonly LevelTerm[] = [
  C("net-calming-above", "largest positive net-gamma strike above", "words"),
  C("net-calming-below", "largest positive net-gamma strike below", "words"),
  C("call-side-above", "largest call-gamma strike above", "words"),
  C("put-side-below", "largest put-gamma strike below", "words"),
  C("net-zero", "gamma flip (zero gamma)"),
  C("pin-near-price", "pin (0DTE pin strike)"),
  C("running-total-flip", "cumulative gamma flip"),
  C("model-strongest-pin", "largest positive-gamma strike"),
  C("model-second-pin", "second-largest positive-gamma strike"),
  C("model-fast-move", "largest negative-gamma strike"),
  T("TOP OF THE PRICED MOVE", "straddle high (expected move)"),
  T("BOTTOM OF THE PRICED MOVE", "straddle low (expected move)"),
  C("map-calming-above", "largest positive net-gamma strike above"),
  C("map-swing-below", "largest negative net-gamma strike below"),
  // This model's own names for its levels: not market terms, and never shown as "the trade's term".
  C("model-faster-above", "negative-gamma entry", "model"),
  C("model-volatility-flip", "vanna flip", "model"),
  C("model-top-above", "charm level", "model"),
  C("model-far-above", "upper vomma level", "model"),
  C("model-far-below", "lower vomma level", "model"),
  C("model-shelf-below", "zomma level", "model"),
  C("model-time-decay-flip", "charm flip", "model"),
  C("model-decay-pull", "charm zone", "model"),
];

const termKey = (s: string) => s.trim().toUpperCase().replace(/\s+/g, " ");
const TERMS = new Map(LEVEL_TERMS.map((t) => [termKey(t.name), t]));

/** The other name for a level ("Ceiling", "TURNING POINT"); null when there is none to give. */
export function levelTerm(name: string | null | undefined): LevelTerm | null {
  return name ? TERMS.get(termKey(name)) ?? null : null;
}

/** The term alone ("gamma flip (zero gamma)"), or null. */
export const levelTermFor = (name: string): string | null => levelTerm(name)?.trade ?? null;

/** The name to draw: the plain one as given, or the trade's term when the style asks for it and a market term exists. */
export function levelLabel(name: string, style: LevelNameStyle = LEVEL_NAME_DEFAULT): string {
  const t = levelTerm(name);
  return style === "trade" && t && t.kind === "trade" ? t.trade : name;
}

/** The line the definition sheet shows under a level's meaning: the other name, one tap from the face, labelled for whose word it is. */
export function levelOtherName(name: string, style: LevelNameStyle = LEVEL_NAME_DEFAULT): { label: string; value: string } | null {
  const t = levelTerm(name);
  if (!t) return null;
  if (t.kind === "model") return { label: "This model's name", value: t.trade };
  if (t.kind === "words") return { label: "In the trade's words", value: t.trade };
  return style === "trade" ? { label: "In plain words", value: t.name.toLowerCase() } : { label: "The trade's term", value: t.trade };
}
