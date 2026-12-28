// shared/modelLead.ts
//
// The lead banner on the Models tab (owner, 2026-12-07: the one thing the tab alerts to first is "the
// nearest level and the distance to it", e.g. "2 points under FASTER ABOVE 7,212. Floor 7,161 is 48
// below."). Pure: the parts and the words, so both are tested. The same answer picks the one level that
// glows on the chart, so the banner and the chart can never name two different levels.
//
// A fact about where the price is, never an instruction. The hedged sentence under it is the level's own
// definition line (shared/modelLevelWords.ts).

import { modelLevelMeans, modelLevelTag, type LevelSourceLike } from "./modelLevelWords";
import { chartPoints, chartPrice, fullDate } from "./modelChartWords";
import { etTime } from "./etTime";
import { etDate } from "./exchangeCalendar";

const fin = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

/** Stretch levels are arithmetic on the floor and ceiling, not levels of their own: never the nearest level. */
export const LEAD_SKIP_KINDS: readonly string[] = ["t1Up", "t2Up", "t1Down", "t2Down"];
/** When two levels are the same distance away, these are named first. */
export const LEAD_FIRST_KINDS: readonly string[] = ["zeroGamma", "putWall", "callWall"];
/**
 * "On it": the price is within this share of itself of the level (one hundredth of one percent: under a
 * point on SPX, under a dime on SPY). Hand-set, not measured: it is the distance at which "N points under"
 * would print as zero.
 */
export const ON_LEVEL_FRACTION = 0.0001;

export interface LeadLevelIn { kind: string; price: number }
export interface LeadLevel {
  kind: string;
  /** The level's plain name as drawn: "FASTER ABOVE". */
  name: string;
  price: number;
  /** Where the level is against the price. */
  side: "above" | "below" | "on";
  /** Points between the price and the level, never negative. */
  distance: number;
  /** The same distance as a percent of the price. */
  pct: number;
}
export interface ModelLead {
  /** "none": no price or no level to name. */
  state: "ok" | "none";
  price: number | null;
  nearest: LeadLevel | null;
  /** True when the price is on the nearest level (within ON_LEVEL_FRACTION). */
  onIt: boolean;
  /** The next level on the other side of the price from the nearest one; null when there is none, or when the price is on the nearest. */
  other: LeadLevel | null;
  /** With the price on a level: the nearest other level over it and under it. */
  above: LeadLevel | null;
  below: LeadLevel | null;
}

/** The nearest level to the price and the next one on the other side. */
export function modelLead(price: number | null | undefined, levels: readonly LeadLevelIn[] | null | undefined, opts?: { skip?: readonly string[]; onFraction?: number; /** The view's level source, so a ceiling is named by its calculation. */ source?: LevelSourceLike | null }): ModelLead {
  const none: ModelLead = { state: "none", price: fin(price) ? price : null, nearest: null, onIt: false, other: null, above: null, below: null };
  if (!fin(price) || !(price > 0)) return none;
  const px: number = price;
  const skip = opts?.skip ?? LEAD_SKIP_KINDS;
  const onBand = Math.abs(px) * (opts?.onFraction ?? ON_LEVEL_FRACTION);
  const rank = (k: string) => { const i = LEAD_FIRST_KINDS.indexOf(k); return i < 0 ? LEAD_FIRST_KINDS.length : i; };
  const all: Array<LeadLevel & { i: number }> = (levels ?? [])
    .map((l, i) => ({ l, i }))
    .filter(({ l }) => l && fin(l.price) && l.price > 0 && !skip.includes(l.kind))
    .map(({ l, i }) => {
      const d = l.price - px, distance = Math.abs(d);
      const side: LeadLevel["side"] = distance <= onBand ? "on" : d > 0 ? "above" : "below";
      return { kind: l.kind, name: modelLevelTag(l.kind, opts?.source), price: l.price, side, distance, pct: (distance / px) * 100, i };
    })
    .sort((a, b) => a.distance - b.distance || rank(a.kind) - rank(b.kind) || a.i - b.i);
  if (all.length === 0) return none;
  const strip = (x: (LeadLevel & { i: number }) | undefined): LeadLevel | null =>
    x ? { kind: x.kind, name: x.name, price: x.price, side: x.side, distance: x.distance, pct: x.pct } : null;
  const first = all[0];
  // A second name at the very same price as the nearest is the same line on the chart: not "the other side".
  const rest = all.slice(1).filter((x) => Math.abs(x.price - first.price) > 1e-9);
  const onIt = first.side === "on";
  const above = strip(rest.find((x) => x.price > px && x.side !== "on"));
  const below = strip(rest.find((x) => x.price < px && x.side !== "on"));
  return {
    state: "ok", price: px, nearest: strip(first), onIt,
    other: onIt ? null : first.side === "above" ? below : above,
    above: onIt ? above : null,
    below: onIt ? below : null,
  };
}

/** "FASTER ABOVE" as it reads inside a sentence: "Faster above". */
export function sentenceName(tag: string): string {
  const s = String(tag ?? "").toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** A distance for the banner: whole points at 10 and over, one decimal under, and no ".0" ("2", "2.4", "48"). */
export function leadPoints(d: number): string {
  return chartPoints(d).replace(/\.0$/, "");
}
const pointsWord = (d: number): string => `${leadPoints(d)} ${leadPoints(d) === "1" ? "point" : "points"}`;

export interface LeadWords {
  /** Words before the nearest level's name: "2.0 points under", "On". Empty when there is no level. */
  lead: string;
  /** The nearest level, for the poster line: name and price. */
  nearest: { kind: string; name: string; price: string } | null;
  /** The other levels, each "FLOOR 7,161 sits 48 below." */
  others: Array<{ kind: string; name: string; price: string; tail: string }>;
  /** Said when a side has no level: "No level read below the price." */
  gap: string | null;
  /** The whole banner as one plain sentence pair (also the accessible name). */
  text: string;
  /** What the nearest level is, in the level table's own hedged words. */
  means: string | null;
}

/** The banner's words. Sharp and hedged; a statement of where the price is, never an instruction. */
export function leadWords(l: ModelLead, source?: LevelSourceLike | null): LeadWords {
  if (l.state !== "ok" || !l.nearest) {
    return { lead: "", nearest: null, others: [], gap: null, text: "No levels read for this view.", means: null };
  }
  const n = l.nearest;
  const lead = l.onIt ? "On" : `${pointsWord(n.distance)} ${n.side === "above" ? "under" : "over"}`;
  const otherOf = (o: LeadLevel) => ({ kind: o.kind, name: o.name, price: chartPrice(o.price), tail: `sits ${leadPoints(o.distance)} ${o.side === "above" ? "above" : "below"}` });
  const list = l.onIt ? [l.above, l.below].filter((x): x is LeadLevel => !!x) : l.other ? [l.other] : [];
  const others = list.map(otherOf);
  const gap = l.onIt
    ? (others.length === 0 ? "No other level read on either side." : null)
    : l.other ? null : `No level read ${n.side === "above" ? "below" : "above"} the price.`;
  const text = [
    `${lead} ${sentenceName(n.name)} ${chartPrice(n.price)}.`,
    ...others.map((o) => `${sentenceName(o.name)} ${o.price} ${o.tail}.`),
    ...(gap ? [gap] : []),
  ].join(" ");
  return { lead, nearest: { kind: n.kind, name: n.name, price: chartPrice(n.price) }, others, gap, text, means: modelLevelMeans(n.kind, source) };
}

export interface LeadStatusIn {
  /** "live" in the regular session on a current chain; "last-close" otherwise. */
  session: "live" | "last-close";
  /** A stored build served because the live build failed. */
  stale?: boolean;
  /** The option chain behind the levels is past its age limit. */
  chainStale?: boolean | null;
  /** When the levels were read (epoch ms). */
  levelsAtMs: number | null | undefined;
  /** When the view's own chain was read: the time of a level the model counted itself. */
  chainAtMs?: number | null;
  /** When the price in the banner was read (epoch ms), and whether it is the page's live tape or the model's own read. */
  priceAtMs: number | null | undefined;
  priceFrom: "tape" | "model";
  hasLevels: boolean;
  /**
   * The time now (epoch ms). With it, a price more than PRICE_OLD_MS old in the session is not called LIVE:
   * the tape can stop answering and the last price would otherwise sit under a LIVE pill for as long as the
   * page stays open. Left out, the price's age is not judged.
   */
  nowMs?: number | null;
}

/** A price older than this in the session is not LIVE (two minutes: eight missed 15-second tape reads). Hand-set. */
export const PRICE_OLD_MS = 2 * 60_000;
export interface LeadStatus {
  /** "live" | "price-old" | "closed" | "not-current" | "no-levels" */
  state: "live" | "price-old" | "closed" | "not-current" | "no-levels";
  /** Short capitals for the pill: "LIVE", "PRICE 7 MIN OLD", "MARKET CLOSED", "NOT CURRENT", "NO LEVELS". */
  pill: string;
  /** One plain line under the banner; always carries the read time when there is one. */
  line: string;
}

const dayOf = (ms: number): string => fullDate(etDate(ms));

/** The closed market's own sentence: a phone's Models bar says "Market closed" once, so there it moves behind the tap. */
export const LEAD_CLOSED_NOTE = "Market closed: levels from the last session.";
/** The banner's honest state and its read time: "Price 2:41 PM ET. Levels read 2:15 PM ET, Monday, December 7, 2026." */
export function leadStatus(i: LeadStatusIn): LeadStatus {
  const lv = fin(i.levelsAtMs) ? i.levelsAtMs : null, pr = fin(i.priceAtMs) ? i.priceAtMs : null;
  const levelsRead = lv != null ? `Levels read ${etTime(lv)} ET, ${dayOf(lv)}.` : "The time the levels were read did not come through.";
  const priceRead = pr != null
    ? (i.priceFrom === "tape" ? `Price ${etTime(pr)} ET${lv != null && dayOf(pr) !== dayOf(lv) ? `, ${dayOf(pr)}` : ""}.` : "Price from the same read.")
    : "The price's read time did not come through.";
  const times = `${priceRead} ${levelsRead}`;
  if (!i.hasLevels) return { state: "no-levels", pill: "NO LEVELS", line: `No levels read for this view. ${times}` };
  if (i.stale || i.chainStale) {
    return { state: "not-current", pill: "NOT CURRENT", line: `Not current: ${i.stale ? "this is a stored build, shown because the live one did not come through" : "the option prices behind these levels are past their age limit"}. ${times}` };
  }
  if (i.session !== "live") return { state: "closed", pill: "MARKET CLOSED", line: `${LEAD_CLOSED_NOTE} ${times}` };
  // In the session a price is only LIVE while it is fresh. The tape re-reads every 15 seconds; the model's own
  // price is as old as its last build (up to 30 minutes). Either way the pill says how old, in whole minutes.
  const age = pr != null && fin(i.nowMs) ? i.nowMs - pr : null;
  if (age != null && age > PRICE_OLD_MS) {
    const min = Math.floor(age / 60_000);
    const why = i.priceFrom === "tape" ? "the price feed on this page has not answered since then" : "this view takes its price from the model's last build";
    return { state: "price-old", pill: `PRICE ${min} MIN OLD`, line: `The price is ${min} minutes old: ${why}. ${times}` };
  }
  return { state: "live", pill: "LIVE", line: times };
}

// ── Colour for the levels that are not the nearest ──────────────────────────────────────────────────────

const parseHex = (hex: string): [number, number, number] | null => {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex ?? "").trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split("").map((c) => c + c).join("") : m[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};
const toHex = (c: readonly number[]): string => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`;
const lum = (c: readonly number[]): number => {
  const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
};
/** WCAG contrast ratio of two #rrggbb colours (1 when either cannot be read). */
export function contrastRatio(a: string, b: string): number {
  const x = parseHex(a), y = parseHex(b);
  if (!x || !y) return 1;
  const la = lum(x), lb = lum(y);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * A label colour dimmed toward the chart's background: `keep` of the colour, the rest background (0.6 = the
 * "about 60%" the owner asked for). The result is a solid colour, so what is measured is what is drawn. It
 * never falls under `min` contrast against the background (4.7 by default: a margin over the 4.5 that small
 * text needs): a colour too dark for that is lifted toward white until it passes. A colour that is not #rgb or #rrggbb is returned as given.
 */
export function dimLabelColor(color: string, background = "#030712", keep = 0.6, min = 4.7): string {
  const c = parseHex(color), bg = parseHex(background);
  if (!c || !bg) return color;
  const mix = (a: readonly number[], b: readonly number[], t: number) => a.map((v, i) => v * t + b[i] * (1 - t));
  let out = mix(c, bg, Math.max(0, Math.min(1, keep)));
  for (let step = 0; step < 40 && contrastRatio(toHex(out), toHex(bg)) < min; step++) out = mix([255, 255, 255], out, 0.06);
  return toHex(out);
}
