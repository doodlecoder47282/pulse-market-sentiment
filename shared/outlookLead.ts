// shared/outlookLead.ts
//
// What the Outlook tab leads with (O2: "lead with the read and the if-then path, then the ladder"), and what each coming
// expiry removes (O5). Both are built from numbers the page already has and say nothing about what the index does next:
// the path names the next mapped level past the nearest one, each way. Pure; every state is counted against the card's
// word budget in tests/quant/outlook-lead.test.ts.
import { CARD_WORD_BUDGET, wordCount } from "./aiContext";
import { sessionCloseMs } from "./exchangeCalendar";
import { fullDate } from "./fullDate";
import { OUTLOOK_GROUP_PCT, sharePct, type ExpiryRow, type OutlookLevel } from "./outlook";
import { visibleLevelName } from "./outlookCompact";
import { shortTagName } from "./outlookFace";

const px = (n: number) => Math.round(n).toLocaleString("en-US");

// ── The read and its if-then path (O2) ────────────────────────────────────────────────────────────────────────────
type Lv = { side: OutlookLevel["side"]; price: number; distPts: number; short: string };
export interface LeadPath { dir: "up" | "down"; /** "If it closes above 7,500" */ when: string; /** "ceiling 7,541 is next" */ then: string }
export interface OutlookLead { read: string; paths: LeadPath[]; words: number }

const nearest = (ls: readonly Lv[], side: "above" | "below") => ls.filter((l) => l.side === side).sort((a, b) => Math.abs(a.distPts) - Math.abs(b.distPts));
// The sentence says which side of the price each level is on, so a name that ends in its side ("ceiling above") drops it.
/** A level in the sentence: its full name, the short name its tag on the picture has, or its price alone. */
type Named = "full" | "tag" | "none";
const named = (l: Lv, how: Named) => (how !== "none" ? `${(how === "tag" ? shortTagName(l.short) : visibleLevelName(l.short)).replace(/ (above|below)$/, "")} ${px(l.price)}` : px(l.price));

/**
 * The read: which two mapped levels the price sits between. The path: past each of them, the next one. `usedWords` is what
 * the card already shows (its chips and controls); over the budget the names shorten, then leave the path, then the read.
 * `further` is every other level the tab maps (the full list, the prior quarter and year): it fills in the next level only
 * where the nearest lines hold none, so "no level is mapped past it" is true of the whole tab.
 */
export function outlookLead(levels: readonly Lv[], usedWords = 0, notRead: string | null = null, further: readonly Lv[] = []): OutlookLead {
  if (notRead) return { read: notRead, paths: [], words: wordCount(notRead) };
  const withNext = (side: "above" | "below") => {
    const near = nearest(levels, side), last = near[near.length - 1];
    if (near.length > 1) return near;
    // A level on the same line as the nearest one (within a few points) is not the next one.
    return [...near, ...nearest(further, side).filter((f) => !last || Math.abs(f.distPts) > Math.abs(last.distPts) + last.price * OUTLOOK_GROUP_PCT)].slice(0, 2);
  };
  const up = withNext("above"), dn = withNext("below"), on = levels.filter((l) => l.side === "at")[0] ?? null;
  const build = (readNames: Named, pathNames: Named, long: boolean): OutlookLead => {
    const u = up[0], d = dn[0];
    const read = u && d ? `Between ${named(d, readNames)} and ${named(u, readNames)}.`
      : u ? `Under ${named(u, readNames)}, with no mapped level below.`
      : d ? `Over ${named(d, readNames)}, with no mapped level above.`
      : on ? `On ${named(on, readNames)}, with no other level near.` : "No mapped level near the price.";
    const path = (dir: "up" | "down", ls: Lv[]): LeadPath | null => (ls[0] ? {
      dir, when: `${long ? "If it closes" : "If"} ${dir === "up" ? "above" : "below"} ${px(ls[0].price)}`,
      then: ls[1] ? `${named(ls[1], pathNames)} is next` : "no level is mapped past it",
    } : null);
    const paths = [path("up", up), path("down", dn)].filter((x): x is LeadPath => !!x);
    return { read, paths, words: wordCount([read, ...paths.flatMap((x) => [x.when, x.then])].join(" ")) };
  };
  const forms = [build("full", "full", true), build("full", "full", false), build("tag", "tag", true), build("tag", "tag", false), build("tag", "none", false), build("none", "none", false)];
  return forms.find((f) => usedWords + f.words <= CARD_WORD_BUDGET) ?? forms[forms.length - 1];
}
/** The lead as one string, for the copied text. */
export const leadText = (l: OutlookLead): string => [l.read, ...l.paths.map((p) => `${p.when}: ${p.then}.`)].join(" ");

// ── What each coming expiry removes (O5) ──────────────────────────────────────────────────────────────────────────
export interface ExpiryRemoval { iso: string; /** Open contracts that end with it. */ gone: number; share: number; callShare: number; /** Contracts read that are left after it. */ left: number }
/**
 * Each expiry still to come with the open contracts that end with it, and what is left of the open interest read after
 * it. Only from open interest actually read: an expiry list with none read gives nothing (null), never zeros. An expiry
 * whose session has closed is gone already and is not listed as coming.
 */
export function expiryRemovals(rows: readonly ExpiryRow[], today: string, nowMs: number): ExpiryRemoval[] | null {
  const close = sessionCloseMs(today), done = close != null && nowMs >= close;
  const live = rows.filter((e) => e.expiry > today || (e.expiry === today && !done)).slice().sort((a, b) => (a.expiry < b.expiry ? -1 : 1));
  if (!live.length || live.every((e) => e.oiShare == null)) return null;
  const total = live.reduce((n, e) => n + Math.max(0, e.oi), 0);
  if (!(total > 0)) return null;
  let left = total;
  return live.map((e) => { left -= Math.max(0, e.oi); return { iso: e.expiry, gone: e.oi, share: e.oi / total, callShare: e.oi > 0 ? e.callOi / e.oi : 0, left }; });
}
const mostly = (r: ExpiryRemoval) => (r.gone > 0 && r.callShare >= 0.6 ? ", mostly calls" : r.gone > 0 && r.callShare <= 0.4 ? ", mostly puts" : "");
const contracts = (n: number) => `${px(n)} ${n === 1 ? "contract" : "contracts"}`;
/** One expiry in a plain sentence, for the Details and the copied text. */
export const removalLine = (r: ExpiryRemoval): string => (r.gone > 0
  ? `${fullDate(r.iso)}: ${contracts(r.gone)} end, ${sharePct(r.share)} of those read${mostly(r)}. ${r.left > 0 ? `${px(r.left)} are left.` : "None read are left."}`
  : `${fullDate(r.iso)}: no open contract was read for it, so it removes none of those read.`);
/** Why it matters, once, in Details. */
export const REMOVAL_MEANS = "When an expiry ends, its contracts leave the open interest, and every level counted from them is worked out again without them. The count is of open contracts, not of dollars or of hedging.";
export const REMOVAL_NOT_READ = "What each expiry removes is not said: open interest was not read.";

/** The card's face: the next expiry and the largest one, longest form that fits what the card already shows. */
export function removalFace(rs: readonly ExpiryRemoval[] | null, usedWords: number): string[] {
  if (!rs) return [REMOVAL_NOT_READ].filter((l) => usedWords + wordCount(l) <= CARD_WORD_BUDGET);
  const next = rs[0], big = rs.reduce((m, r) => (r.gone > m.gone ? r : m), rs[0]);
  const one = (lead: string, r: ExpiryRemoval, long: boolean) => (r.gone > 0
    ? `${lead} ${fullDate(r.iso)}: ${long ? `${contracts(r.gone)} end, ${sharePct(r.share)} of those read.` : `${sharePct(r.share)} of open contracts read.`}`
    : `${lead} ${fullDate(r.iso)}: no open contract read.`);
  const forms: string[][] = [true, false].flatMap((long) => (big.iso !== next.iso ? [[one("Next,", next, long), one("Largest,", big, long)]] : [[one("Next and largest,", next, long)]]));
  forms.push([one("Next,", next, false)]);
  return forms.find((f) => usedWords + wordCount(f.join(" ")) <= CARD_WORD_BUDGET) ?? [];
}

// ── The picture's time span (R-O6) ────────────────────────────────────────────────────────────────────────────────
export type OutlookSpan = "week" | "month" | "all";
export const SPAN_LABEL: Readonly<Record<OutlookSpan, string>> = { week: "This week", month: "30 days", all: "All" };
/** The last expiry inside the span; the last one read for "all", or when none falls inside it. Null without an expiry ahead. */
export function spanEnd(span: OutlookSpan, today: string, expiries: ReadonlyArray<{ expiry: string }>): string | null {
  const ahead = expiries.map((e) => e.expiry).filter((d) => d >= today).sort();
  if (!ahead.length) return null;
  const add = (n: number) => new Date(Date.parse(`${today}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay(), limit = span === "week" ? add(dow === 6 ? 7 : (5 - dow + 7) % 7) : span === "month" ? add(30) : "9999-12-31";
  // A span needs a later date than today to draw a stretch ahead.
  return ahead.filter((d) => d <= limit && d > today).pop() ?? ahead.find((d) => d > today) ?? ahead[ahead.length - 1];
}
