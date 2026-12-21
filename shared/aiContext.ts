// The "straight alpha" rule (owner, 2026-12-08): a card shows only its straight read on screen; everything else
// (method, definitions, caveats, inputs, diagnostics) sits in one closed "Details" disclosure per card, and all of
// it, read and details together, can be copied for the owner's own AI with one "Copy for AI" button per tab.
// This module is the text side of that pattern: what one card's full context is, how a tab's cards are written
// out as one plain-text block, the compact "rate with its n" form, and the word count the phone scan budgets.
// The desk itself calls no AI for any of this: the block is copied to the clipboard and nothing else.

/** One figure a card shows: a number or a level, with its n when it is a rate or odds, and a short tag. */
export interface AiFigure {
  label: string;
  /** As shown on screen ("7,250", "62%", "n/a: no delta"). */
  value: string;
  /** How many observations a rate or odds figure rests on. */
  n?: number | null;
  /** Short qualifier as shown: "priced", "rule of thumb", "partial", "Signals". */
  tag?: string | null;
}

/** Everything one card knows: the straight read on screen plus every explanation tucked into its Details. */
export interface AiCardContext {
  /** Stable id, one per card on a tab ("heat-header"). */
  id: string;
  title: string;
  /** Position on the tab, top to bottom. */
  order?: number;
  /** The headline read as shown. */
  read?: string | null;
  /** When the read was taken, as shown ("1:52 PM ET"). */
  readAt?: string | null;
  /** Honest data states shown as chips ("chain stale", "OI held from 2026-12-04", "closed"). */
  states?: string[];
  figures?: AiFigure[];
  /** Every tucked-away explanation, in the order the Details disclosure shows them. */
  details?: string[];
  /** The rules or thresholds behind the read, when the card has them. */
  rules?: string[];
}

/** A card on the tab whose panel was not mounted, so its data was never read on this screen. */
export interface AiCardNotLoaded {
  id: string;
  title: string;
  why: string;
}

/** Words a card may show on a phone with its Details closed (tests/ux/phone-layout-scan.mjs, Part C). */
export const CARD_WORD_BUDGET = 40;

/**
 * Words as the phone scan budgets them: whitespace-separated tokens that hold at least one letter. Bare numbers,
 * prices, ranges and percentages ("7,250", "62%", "+0.41%", "7,240–7,260") are the data a card exists to show and
 * are not words; "n=140", "0DTE", "1.2B" and "PM" are. A lone separator ("·", "|", "—") is neither.
 */
export function wordCount(text: string): number {
  if (!text) return 0;
  return text.split(/\s+/).filter((t) => /\p{L}/u.test(t)).length;
}

/** Every token that holds a letter or a digit: the words plus the bare numbers (reported beside the budget). */
export function tokenCount(text: string): number {
  if (!text) return 0;
  return text.split(/\s+/).filter((t) => /[\p{L}\p{N}]/u.test(t)).length;
}

/**
 * A rate or odds figure with its n in compact form: "62% · n=140". With no n known the figure is written with
 * "n unknown", so a rate never travels without its count.
 */
export function rateWithN(rate: string, n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return `${rate} · n unknown`;
  return `${rate} · n=${Math.round(n).toLocaleString("en-US")}`;
}

function figureLine(f: AiFigure): string {
  const value = f.n !== undefined ? rateWithN(f.value, f.n) : f.value;
  return `- ${f.label}: ${value}${f.tag ? ` [${f.tag}]` : ""}`;
}

/** Collapse runs of whitespace a JSX-built sentence can carry, and drop empty items. */
export function cleanLines(lines: Array<string | null | undefined | false>): string[] {
  return lines
    .filter((l): l is string => typeof l === "string")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l.length > 0);
}

export const AI_CONTEXT_PREAMBLE = [
  "Context copied from the Batcave market terminal for your analysis.",
  "The terminal itself calls no AI, places no orders and gives no buy or sell instruction.",
  "Every rate or odds figure carries its n (number of observations). Odds tagged 'priced' or 'implied' come from option prices; 'rule of thumb' marks a hand-set figure.",
  "Data states (stale, closed, held, partial, not read) are stated as they were on screen; a missing value is missing, not zero.",
];

/** One card written out: title, read, time, states, figures, rules, then every Details line. */
export function formatAiCard(c: AiCardContext): string {
  const out: string[] = [`## ${c.title}`];
  if (c.read) out.push(`Read: ${c.read.replace(/\s+/g, " ").trim()}`);
  out.push(`Read at: ${c.readAt ?? "time not stated"}`);
  const states = cleanLines(c.states ?? []);
  if (states.length) out.push(`Data state: ${states.join("; ")}`);
  if (c.figures?.length) {
    out.push("Figures:");
    for (const f of c.figures) out.push(figureLine(f));
  }
  const rules = cleanLines(c.rules ?? []);
  if (rules.length) {
    out.push("Rules:");
    for (const r of rules) out.push(`- ${r}`);
  }
  const details = cleanLines(c.details ?? []);
  if (details.length) {
    out.push("Details (closed on screen):");
    for (const d of details) out.push(`- ${d}`);
  }
  return out.join("\n");
}

/**
 * A tab's cards as one plain-text block for the owner's AI: a short preamble, the tab and the copy time, each card
 * top to bottom, then the cards whose panels were not open (their data was not read on this screen).
 */
export function formatAiContext(input: {
  tab: string;
  copiedAt: string;
  cards: AiCardContext[];
  notLoaded?: AiCardNotLoaded[];
}): string {
  const cards = [...input.cards].sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9));
  const parts: string[] = [
    AI_CONTEXT_PREAMBLE.join(" "),
    `Tab: ${input.tab}. Copied at ${input.copiedAt}. Cards: ${cards.length}.`,
  ];
  for (const c of cards) parts.push(formatAiCard(c));
  // A Workspace panel's cards are filed under `panel id:` (AiCardScope): the panel counts as read when any of them is.
  const missing = (input.notLoaded ?? []).filter((m) => !cards.some((c) => c.id === m.id || c.id.startsWith(`${m.id}:`)));
  if (missing.length) {
    parts.push(["## Not read on this screen", ...missing.map((m) => `- ${m.title}: ${m.why}`)].join("\n"));
  }
  return parts.join("\n\n") + "\n";
}
