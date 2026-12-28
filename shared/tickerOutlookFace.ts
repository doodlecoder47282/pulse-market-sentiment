// The Chart tab's outlook card in the approved layout (owner, 2026-11-30 mock-up, V3 and V17; December 20, 2026, R-C18):
// the verdict in one sentence, three levels, one bar for the priced range, and the rest behind a tap.
//
// The verdict is THE direction call for the ticker (shared/tickerLean.ts, GET /api/ticker-lean), the same answer the read
// card draws, from the same request: this module takes that call and never makes one. News and chatter tone, which used
// to print its own direction here, is one line in Details and has no direction word a reader could take for the call.
// Missing is never "neutral": too few inputs, a failed read and a call still being read each say so. Pure.
import { CARD_WORD_BUDGET, wordCount } from "./aiContext";
import { fullDate } from "./fullDate";
import { leanLive, leanMade, leanPlain, LEAN_BAND, LEAN_MIN_READ, type Lean, type LeanWhen } from "./tickerLean";
import type { LeanRead } from "./leanRead";
import type { ProjectionBandRow } from "./rangeByDate";

export type CallKind = "up" | "down" | "none" | "no_call" | "not_read" | "reading";
export interface OneCall {
  kind: CallKind;
  /** The verdict, one sentence. */
  line: string;
  /** What would change it; null when there is nothing to add. */
  change: string | null;
  /** Why there is no call, for Details: the sentence above already says that there is none. */
  why?: string | null;
}

const lowerFirst = (s: string) => (s.length > 1 && s[1] === s[1].toUpperCase() ? s : s.charAt(0).toLowerCase() + s.slice(1));

const MISSING = "Missing data, not a flat market.";
/** The ticker's one call, in the outlook card's words. `reason`: why it was not read, when it was not. */
export function oneCall(i: { name: string; lean: Lean | null; when: LeanWhen; loading: boolean; reason?: string | null }): OneCall {
  const l = i.lean;
  if (!l) return i.loading ? { kind: "reading", line: `Reading ${i.name}.`, change: null } : { kind: "not_read", line: `Direction not read for ${i.name}.`, change: null, why: `${i.reason ? `Not read: ${i.reason.replace(/\.$/, "")}. ` : ""}${MISSING}` };
  if (!leanMade(l)) return { kind: "no_call", line: `No call on ${i.name}: ${l.read} of ${l.total} inputs read, ${LEAN_MIN_READ} needed.`, change: null, why: MISSING };
  const live = leanLive(i.when), at = live ? "" : " at the last read";
  if (l.direction === "none") return { kind: "none", line: `${i.name} ${live ? "has" : "had"} no lean${at}: ${l.score} of 100.`, change: `A lean needs ${50 + LEAN_BAND} or more, or ${50 - LEAN_BAND} or less.` };
  return { kind: l.direction, line: `${i.name} ${live ? "leans" : "leaned"} ${l.direction}${at}: ${l.score} of 100, grade ${l.grade}.`, change: whatChanges(l) };
}

/** What turning the heaviest agreeing input round would do, in a few words: the read card's own sum, said short. */
export function whatChanges(l: Lean): string | null {
  const p = leanPlain(l, ""), top = p.forIt[0];
  if (!top || !p.change) return null;
  const then = /: no lean\.$/.test(p.change) ? "there would be no lean" : /instead\.$/.test(p.change) ? "the lean would turn" : null;
  return then ? `If ${lowerFirst(top.name)} turned, ${then}.` : `It holds even if ${lowerFirst(top.name)} turned.`;
}

// ── The range as one bar ──────────────────────────────────────────────────────────────────────────────────────────
/** Calendar days ahead the bar is for: about a month. */
export const BAR_DAYS = 30;
export interface BarLevel { key: "above" | "turn" | "below"; name: string; price: number }
export interface RangeBar {
  iso: string;
  /** Eight closes in ten, and half of them, as option prices (or past swings) put it. */
  lo: number; hi: number; innerLo: number; innerHi: number;
  nowPrice: number;
  /** Everything as a share of the bar's width. */
  x: { lo: number; hi: number; innerLo: number; innerHi: number; now: number };
  ticks: Array<BarLevel & { x: number }>;
  /** Levels past the bar's ends, counted in words, never drawn at a place they are not. */
  off: Array<BarLevel & { side: "above" | "below" }>;
}

const dayMs = 86_400_000;
/** The bar from the projection's own bands: the last date within `days`, else the first one there is. Null without a usable band. */
export function rangeBar(i: { spot: number | null; today: string; bands: readonly ProjectionBandRow[]; levels: readonly BarLevel[]; days?: number }): RangeBar | null {
  const spot = i.spot, limit = new Date(Date.parse(`${i.today}T12:00:00Z`) + (i.days ?? BAR_DAYS) * dayMs).toISOString().slice(0, 10);
  if (spot == null || !(spot > 0)) return null;
  const ok = i.bands.filter((b) => b.date > i.today && [b.q10, b.q25, b.q75, b.q90].every(Number.isFinite) && b.q10 > 0 && b.q90 > b.q10).sort((a, b) => (a.date < b.date ? -1 : 1));
  const b = ok.filter((x) => x.date <= limit).slice(-1)[0] ?? ok[0];
  if (!b) return null;
  // The bar runs a little past the range, so its ends and a level just outside it are seen.
  const pad = (b.q90 - b.q10) * 0.18, min = Math.min(b.q10, spot) - pad, max = Math.max(b.q90, spot) + pad;
  const x = (p: number) => Math.round(((p - min) / (max - min)) * 10_000) / 10_000;
  const good = i.levels.filter((l) => Number.isFinite(l.price) && l.price > 0), on = (l: BarLevel) => l.price >= min && l.price <= max;
  return {
    iso: b.date, lo: b.q10, hi: b.q90, innerLo: b.q25, innerHi: b.q75, nowPrice: spot,
    x: { lo: x(b.q10), hi: x(b.q90), innerLo: x(b.q25), innerHi: x(b.q75), now: x(spot) },
    ticks: good.filter(on).map((l) => ({ ...l, x: x(l.price) })),
    off: good.filter((l) => !on(l)).map((l) => ({ ...l, side: l.price > max ? "above" as const : "below" as const })),
  };
}
/** The bar's one line: "Priced to Jan 27, 2027: 8 closes in 10." With past swings behind it nothing says "priced". */
export const rangeBarLine = (iso: string, source: string | null | undefined): string => `${source === "realized_30d" ? "Past swings" : "Priced"} to ${fullDate(iso)}: 8 closes in 10.`;
export const RANGE_NOT_READ = "Range not read.";

/** The bar in words, for a reader who cannot see it and for the levels it has no room for. */
export function rangeBarWords(b: RangeBar, px: (n: number) => string): string {
  const w = (l: BarLevel) => `${l.name} ${px(l.price)}`;
  return `Range by ${fullDate(b.iso)}: ${px(b.lo)} to ${px(b.hi)}, the middle half ${px(b.innerLo)} to ${px(b.innerHi)}; the price is ${px(b.nowPrice)}.${b.ticks.length ? ` On the bar: ${b.ticks.map(w).join(", ")}.` : ""}${b.off.length ? ` Past its ends: ${b.off.map(w).join(", ")}.` : ""}`;
}

// ── The face ──────────────────────────────────────────────────────────────────────────────────────────────────────
export interface OutlookFace {
  title: string;
  call: OneCall;
  /** "Earnings Jan 28, 2027", when they fall inside the bar's month. */
  event: string | null;
  rangeLine: string;
  words: number;
}
/** The words on the bar itself: the price's own tag. */
const BAR_WORD = "now";
/** What the levels block shows at its longest, used until the block has said what it holds. */
export const LEVEL_WORDS_MAX = 24;
const faceStrings = (f: Omit<OutlookFace, "words">) => [f.title, f.event, f.call.line, f.call.change, f.rangeLine];
/**
 * Every word the card draws with Details closed, at most 40 in every state, the levels block inside it included
 * (`levelWords`, counted by shared/levelHorizons.ts levelsBlockText). What gives way, in order, each kept in Details: what
 * would change the call, the earnings date, the grade, the ticker over a sentence that names it, then the bar's line.
 */
export function outlookFace(i: { name: string; call: OneCall; earnings?: { date: string; daysOut: number } | null; rangeLine: string; levelWords?: number }): OutlookFace {
  const e = i.earnings && i.earnings.daysOut >= 0 && i.earnings.daysOut <= BAR_DAYS ? `Earnings ${fullDate(i.earnings.date)}` : null;
  const f = { title: i.name, call: i.call, event: e, rangeLine: i.rangeLine }, bare = { ...i.call, change: null };
  const n = (x: Omit<OutlookFace, "words">) => (i.levelWords ?? LEVEL_WORDS_MAX) + wordCount([...faceStrings(x), BAR_WORD, "Details"].filter(Boolean).join(" "));
  const forms = [f, { ...f, call: bare }, { ...f, call: bare, event: null }, { ...f, call: { ...bare, line: bare.line.replace(/, grade \w+\.$/, ".") }, event: null }];
  forms.push({ ...forms[3], title: "" }, { ...forms[3], title: "", rangeLine: "" });
  const fit = forms.find((x) => n(x) <= CARD_WORD_BUDGET) ?? forms[forms.length - 1];
  return { ...fit, words: n(fit) };
}

/** News and chatter tone in Details: a tone, never a call. "Nothing scored" is said as missing. */
export const toneLine = (r: LeanRead, ticker: string): string => `News and chatter tone on ${ticker}: ${r.headline}. ${r.why} It is not part of the direction call.`;
/** The stored tone record's sentence (shared/outlookRecord.ts) in the same words. */
export const toneRecordLine = (sentence: string): string => sentence
  .replace(/^Lean record: /, "Tone record: ").replace(/^Not measured yet: /, "Tone record, not measured yet: ").replace(/\bA lean is recorded\b/, "A score is recorded")
  .replace(/\bbullish\b/g, "positive tone").replace(/\bbearish\b/g, "negative tone").replace(/\bwith no lean\b/g, "about even");
/** Which way one headline's own words point. */
export const headlineTone = (b: "BULL" | "BEAR" | "NEUTRAL"): string => (b === "BULL" ? "reads positive" : b === "BEAR" ? "reads negative" : "no tone");
