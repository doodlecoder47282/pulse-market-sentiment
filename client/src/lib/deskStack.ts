// client/src/lib/deskStack.ts
//
// The Trade Desk tab's Customize stack (HMDI-3 part 5, docs/HMDI_FRAMEWORK.md section 4), the parts with no React in
// them, so they are checked on their own (tests/quant/desk-stack.test.ts):
//   - the tab's cards (registry keys) in the order the tab always drew them;
//   - which cards are drawn from the desk's one intraday feed (/api/trade-desk);
//   - the four "More detail" sections, each holding its cards while they sit together, with the ids and labels the tab
//     always had (a link that opens "desk-map" still does);
//   - what "Copy for AI" says of a card that is hidden, collapsed, or inside a closed section;
//   - the line a card shows when it is drawn off the Trade Desk tab;
//   - each card's read for "Copy for AI", from the reply the card already has (no number is worked out again).

/** The Trade Desk tab's cards, in the order the tab always drew them. Order flow keeps the key it has on Regime. */
import { levelCalcTag, levelCalcWord } from "@shared/levelPlainName";
export const DESK_CARDS = [
  "desk-close", "desk-board",
  "desk-playbook", "desk-intraday", "order-flow", "desk-vix", "desk-gamma",
  "desk-protocols", "desk-level-record", "desk-setups",
  "desk-odte-map", "desk-chart-levels",
  "desk-events", "desk-regime-ahead", "desk-edge", "desk-sizer",
] as const;
export type DeskCard = (typeof DESK_CARDS)[number];

/** The cards drawn from the desk's intraday feed (/api/trade-desk): with none of them drawn, it is not asked. */
export const DESK_FEED_CARDS: readonly DeskCard[] = ["desk-playbook", "desk-intraday", "desk-vix", "desk-gamma"];
export const isDeskFeedCard = (id: string): boolean => (DESK_FEED_CARDS as readonly string[]).includes(id);

export type DeskSectionKey = "charts" | "rules" | "map" | "research";
/** The four sections: the id (its saved open or closed choice), the label the tab always had, and its cards. */
export const DESK_SECTIONS: Record<DeskSectionKey, { id: string; label: string; cards: readonly DeskCard[] }> = {
  charts: { id: "desk-charts", label: "intraday charts, pivots, the gamma map, squeeze and the playbook", cards: ["desk-playbook", "desk-intraday", "order-flow", "desk-vix", "desk-gamma"] },
  rules: { id: "desk-rules", label: "the rule book, the setup log, and how the levels have done", cards: ["desk-protocols", "desk-level-record", "desk-setups"] },
  map: { id: "desk-map", label: "today's option map, and your own chart levels against it", cards: ["desk-odte-map", "desk-chart-levels"] },
  research: { id: "desk-research", label: "past releases, the regime read, the edge record and the sizer", cards: ["desk-events", "desk-regime-ahead", "desk-edge", "desk-sizer"] },
};
export const DESK_SECTION_KEYS = Object.keys(DESK_SECTIONS) as DeskSectionKey[];
const SECTION_WORDS: Partial<Record<DeskCard, string>> = {
  "desk-playbook": "the playbook with squeeze",
  "desk-intraday": "intraday charts with pivots",
  "order-flow": "order flow",
  "desk-vix": "the VIX chart",
  "desk-gamma": "the gamma map",
  "desk-protocols": "the rule book",
  "desk-level-record": "how the levels have done",
  "desk-setups": "the setup log",
  "desk-odte-map": "today's option map",
  "desk-chart-levels": "your own chart levels",
  "desk-events": "past releases",
  "desk-regime-ahead": "the regime read",
  "desk-edge": "the edge record",
  "desk-sizer": "the sizer",
};
const listWords = (xs: string[]): string => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** The section a card sits in, or null (Into the close and the level board are above the sections). */
export function deskSectionOf(id: string): DeskSectionKey | null {
  return DESK_SECTION_KEYS.find((k) => (DESK_SECTIONS[k].cards as readonly string[]).includes(id)) ?? null;
}

/**
 * The id and label of one block of a section: the cards `ids` that sit together in the tab's `order`.
 *   - Every card of the section in the block: the id and label the tab always had.
 *   - Fewer (a card hidden, or moved away): the label names the cards held. The block that holds the section's first
 *     card in the order keeps the section's id (so its saved choice, and a link that opens it, still work); any other
 *     block of the same section has an id of its own, from its first card.
 */
export function deskSection(key: DeskSectionKey, ids: readonly string[], order: readonly string[]): { id: string; label: string } {
  const s = DESK_SECTIONS[key];
  const held = s.cards.filter((c) => ids.includes(c));
  if (held.length === s.cards.length || held.length === 0) return { id: s.id, label: s.label };
  const first = order.find((c) => (s.cards as readonly string[]).includes(c));
  const label = listWords(ids.filter((c) => (s.cards as readonly string[]).includes(c)).map((c) => SECTION_WORDS[c as DeskCard] ?? c));
  return { id: first != null && ids.includes(first) ? s.id : `${s.id}-${ids[0]}`, label };
}

/** The id of the section block that holds `card` in `order` (the run of its section's cards around it); null outside the sections. */
export function deskSectionIdFor(order: readonly string[], card: string): string | null {
  const key = deskSectionOf(card);
  const at = order.indexOf(card);
  if (!key || at < 0) return null;
  const cards = DESK_SECTIONS[key].cards as readonly string[];
  let a = at, b = at;
  while (a > 0 && cards.includes(order[a - 1])) a--;
  while (b < order.length - 1 && cards.includes(order[b + 1])) b++;
  return deskSection(key, order.slice(a, b + 1), order).id;
}

/** What each card holds, for the copied text when the card is hidden, collapsed or in a closed section. */
export const DESK_AI_CARDS: Record<DeskCard, string> = {
  "desk-close": `Into the close (the ${levelCalcWord("pin-near-price")} and the priced band)`,
  "desk-board": "Level board (the index's two cases and the nearest levels by ticker)",
  "desk-playbook": "Playbook and squeeze (the model's scenarios, key levels and the squeeze tally)",
  "desk-intraday": "Intraday charts (S&P 500 and SPY with pivots)",
  "order-flow": "Signed tick volume (order flow)",
  "desk-vix": "VIX chart (intraday with pivots)",
  "desk-gamma": "Gamma map (dealer hedge zones on the SPY chain)",
  "desk-protocols": "Protocols (the if-then rule book and the level-hit log)",
  "desk-level-record": "Level record (what the index did at each kind of level, counts only)",
  "desk-setups": "Setup log (the rule book, the log and its graded summary)",
  "desk-odte-map": "0DTE map (the day's option map by strike)",
  "desk-chart-levels": "Your chart levels (your own levels against the option map)",
  "desk-events": "Release replay (past scheduled releases against the record)",
  "desk-regime-ahead": "Regime now (the regime read and what drives it)",
  "desk-edge": "Edge loop (the graded record of alerts and regime calls)",
  "desk-sizer": "Position sizer (your own inputs; nothing is sent to a broker)",
};
const CLOSED_WHY = "its section was closed, so its data was not read on this screen";

export interface DeskNotRead { id: string; title: string; why: string }
/**
 * The cards "Copy for AI" names under "Not read on this screen" when they have not registered: a card hidden or
 * collapsed in Customize (never registers, so always named), and a drawn card whose section is closed (each card in a
 * section registers under its own key once its panel is mounted and read).
 */
export function deskAiExpected(layout: { order: readonly string[]; collapsed: readonly string[] }): DeskNotRead[] {
  const out: DeskNotRead[] = [];
  for (const id of DESK_CARDS) {
    const title = DESK_AI_CARDS[id];
    if (!layout.order.includes(id)) out.push({ id: `stack:${id}`, title, why: "hidden in Customize on this tab" });
    else if (layout.collapsed.includes(id)) out.push({ id: `stack:${id}`, title, why: "collapsed to its header in Customize on this tab" });
    else if (deskSectionOf(id)) out.push({ id, title, why: CLOSED_WHY });
  }
  return out;
}

/** What a Trade Desk card drawn off the tab covers, in plain words (a Workspace board, or another tab's stack). */
export function deskScopeWords(card: string, onBoard: boolean): string {
  const what = card === "desk-sizer" ? "Your own inputs, for the S&P 500."
    : card === "desk-edge" ? "The desk's own graded record."
    : card === "desk-board" ? "SPX, SPY, QQQ, the VIX and index futures."
    : isDeskFeedCard(card) ? "SPX, SPY and the VIX, as on the Trade Desk tab."
    : "The S&P 500 index, as on the Trade Desk tab.";
  return `${what}${onBoard ? " It does not follow the board ticker." : ""}`;
}

// ── Copy for AI: each card's read, from the reply the card already has ─────────────────────────────────────────────

export interface DeskAiCard { id: string; title: string; order: number; read: string | null; readAt?: string | null; states?: string[]; details?: string[] }
type Loose = Record<string, any> | null | undefined;
const num = (v: unknown, d = 2): string | null => (typeof v === "number" && Number.isFinite(v) ? v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }) : null);
const clean = (xs: Array<string | null | undefined | false>): string[] => xs.filter((x): x is string => typeof x === "string" && x.trim().length > 0);
const ORDER = (id: DeskCard): number => 30 + DESK_CARDS.indexOf(id) * 5;

/**
 * A card's context for "Copy for AI": its title, where the read stands (`state`: loading, unavailable or read) and the
 * lines the card itself shows, taken from its reply as they are. `at` is the read time as the card shows it.
 */
export function deskAiCard(id: DeskCard, state: "loading" | "unavailable" | "ok", read: string | null, opts: { at?: string | null; states?: Array<string | null | undefined | false>; details?: Array<string | null | undefined | false> } = {}): DeskAiCard {
  const title = DESK_AI_CARDS[id];
  if (state !== "ok") return { id, title, order: ORDER(id), read: state === "loading" ? "being read" : "not read: the request failed or the source did not answer", readAt: null, states: [state === "loading" ? "loading" : "unavailable"] };
  return { id, title, order: ORDER(id), read, readAt: opts.at ?? null, states: clean(opts.states ?? []), details: clean(opts.details ?? []) };
}

/** A hedge zone's label as the gamma map's ladder shows it (the card's own short codes; its footnote spells them out). */
export const DESK_ZONE_LABEL: Record<string, string> = {
  "call-wall": levelCalcTag("call-side-above"),
  "put-wall": levelCalcTag("put-side-below"),
  "secondary-resistance": "RES",
  "secondary-support": "SUP",
  "local-extreme": "EXT",
};
/** What the ladder's short codes stand for, as the card's footnote says it. */
export const DESK_ZONE_CODES = "Zone codes: RES = secondary resistance, SUP = secondary support, EXT = local extreme (largest exposure between the walls).";

/** The feed cards' reads, from one /api/trade-desk reply (the words and levels the cards show, nothing recomputed). */
export function deskFeedAi(id: DeskCard, d: Loose, at: string | null): DeskAiCard {
  if (!d) return deskAiCard(id, "loading", null);
  const state = d.dataState && d.dataState !== "ok" ? `feed ${d.dataState}${d.dataStateReason ? `: ${d.dataStateReason}` : ""}` : null;
  const quote = (label: string, q: Loose) => (q && q.price != null ? `${label} ${num(q.price)}${typeof q.changePct === "number" ? ` (${q.changePct >= 0 ? "+" : ""}${q.changePct.toFixed(2)}%)` : ", change not read"}` : `${label} not read`);
  const pivots = (label: string, p: Loose) => (p?.classic ? `${label} classic pivots: PP ${num(p.classic.pp)}, R1 ${num(p.classic.r1)}, R2 ${num(p.classic.r2)}, S1 ${num(p.classic.s1)}, S2 ${num(p.classic.s2)} (from the prior day's bar)` : null);
  if (id === "desk-playbook") {
    const p = d.playbook as Loose, s = d.squeeze as Loose;
    const levels = (name: string, xs: any[] | undefined) => (xs?.length ? `${name}: ${xs.slice(0, 6).map((l) => `${l.label} ${num(l.level)}`).join("; ")}` : null);
    return deskAiCard(id, "ok", p ? String(p.headline ?? "") : "playbook not read", {
      at, states: [state, !p && "playbook unavailable", !s && "squeeze unavailable"],
      details: [
        p?.summary, levels("Resistance", p?.keyLevels?.resistance), levels("Support", p?.keyLevels?.support),
        ...((p?.scenarios ?? []) as any[]).map((x) => `Scenario ${x.name} (${x.odds === "primary" ? "largest weight" : x.odds === "secondary" ? "second weight" : "smallest weight"}, a hand-set weight): if ${x.trigger}; then ${x.target}; no longer holds when ${x.invalidation}`),
        ...((p?.gameplan ?? []) as string[]),
        s ? `Gamma squeeze tally ${s.score > 0 ? "+" : ""}${s.score} (${s.label}): a hand-set tally of the conditions listed, not odds, not graded.` : null,
        ...((s?.triggers ?? []) as string[]).slice(0, 4).map((t) => `Squeeze condition met: ${t}`),
        ...((s?.riskFactors ?? []) as string[]).slice(0, 3).map((t) => `Squeeze risk: ${t}`),
      ],
    });
  }
  if (id === "desk-intraday") {
    return deskAiCard(id, "ok", `${quote("SPX", d.quotes?.spx)}; ${quote("SPY", d.quotes?.spy)}`, { at, states: [state, `${d.interval} bars, ${d.range === "5d" ? "5 days" : "1 day"}`], details: [pivots("SPX", d.pivots?.spx), pivots("SPY", d.pivots?.spy)] });
  }
  if (id === "desk-vix") {
    return deskAiCard(id, "ok", quote("VIX", d.quotes?.vix), { at, states: [state, `${d.interval} bars, ${d.range === "5d" ? "5 days" : "1 day"}`], details: [pivots("VIX", d.pivots?.vix)] });
  }
  const g = d.gammaMap as Loose;
  if (!g) return deskAiCard(id, "ok", "gamma map not read", { at, states: [state, "gamma map unavailable"], details: [d.sections?.gammaMap?.reason] });
  return deskAiCard(id, "ok", `SPY chain: ${g.regime === "positive" ? "positive gamma" : g.regime === "negative" ? "negative gamma" : "near the turning point"}; ${levelCalcWord("net-zero")} ${num(g.zeroGamma) ?? "not read"}; price ${num(d.quotes?.spy?.price) ?? "not read"}`, {
    at, states: [state, d.gammaStale ? "gamma map stale" : null],
    details: [
      g.narrative, g.flipInputs?.label ? `Flip inputs: ${g.flipInputs.label}. Heatseeker's flip uses one expiry, so the two can differ.` : null,
      "Tiles are in SPY dollars ($ per 1% move); the 0DTE map is in $SPX points.",
      // The ladder's rows as drawn: the strike and its zone label. A zone's note is not on the card, so it is not copied.
      ...((g.hedgeZones ?? []) as any[]).slice().sort((a, b) => b.strike - a.strike).map((z) => `Strike ${num(z.strike, 0)}: ${DESK_ZONE_LABEL[z.zone] ?? z.zone}`),
      DESK_ZONE_CODES,
    ],
  });
}
