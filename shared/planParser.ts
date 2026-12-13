// shared/planParser.ts
//
// "Add an outside plan" on the Models tab (owner, Sunday, December 13, 2026): he pastes the weekly plan a friend
// sends him and the app keeps it beside ours, graded by the same rules (shared/planGrading.ts). This reads the
// pasted text. Lenient with spacing, arrows, dashes and thousands commas; it uses only the numbers it can read and
// lists everything else as not understood. The text is untrusted data: it is parsed as plain text, never rendered as
// HTML, never sent anywhere and never copied for AI. Pure.
//
// What it reads, by label (any case, any of the spellings below):
//   header       "... GAME PLAN · DEC 14–18" (the window's dates; WEEKLY / DAILY / 0DTE / MONTHLY say the view)
//   prior close  "Friday close 7,066", "Prior close 7066", "Last close: 7,066"
//   VIX          "VIX 23.25"
//   lean         "Bias: higher" / "lower" (kept as the plan's stated lean, not graded)
//   stated low   "Low most likely Monday near 7,023" (the day is kept)
//   stated high  "high most likely Friday near 7,212"
//   hold         "Hold: 7,023", "Hold line 7,023"
//   upper mark   "Target: 7,212" (graded as the stated high when no high is stated)
//   close        "Weekly close: 7,187 if 7,023 holds, 6,883 if it doesn't"
//   breakout     "Breakout: weekly close above 7,195 opens 7,272"
//   breakdown    "Breakdown: daily close below 6,883 opens 6,821"
//   ladders      "Upside: 7,098 → 7,128 → ...", "Downside: 7,000 -> 6,975 > ..."
//   ranges       "Expected range: 6,950–7,203 (50% odds) · 6,848–7,291 (25% odds)"
//   expiry       "Friday opex: put wall 7,000 · call wall 7,400 · max pain 7,350"
//   dealers      "Dealers are short" / "long"

import { fullDate } from "./fullDate";
import { OUTSIDE_PLAN_MAX_CHARS, OUTSIDE_PRICE_BAND, OUTSIDE_SOURCE_MAX_CHARS, type PlanView } from "./gamePlanRules";

export interface OutsideRange { lo: number; hi: number; odds: number | null }
export interface OutsidePlanParsed {
  view: PlanView | null;
  /** The window's first and last calendar dates as the header names them (New York dates); null when not stated. */
  dates: { from: string; to: string } | null;
  priorClose: number | null;
  vix: number | null;
  lean: "higher" | "lower" | null;
  statedLow: { price: number; day: string | null } | null;
  statedHigh: { price: number; day: string | null } | null;
  hold: number | null;
  upperMark: number | null;
  close: { ifHold: number | null; ifNot: number | null; on: number | null } | null;
  breakout: { level: number; next: number | null; trigger: string | null } | null;
  breakdown: { level: number; next: number | null; trigger: string | null } | null;
  upside: number[];
  downside: number[];
  ranges: OutsideRange[];
  expiry: { putWall: number | null; callWall: number | null; maxPain: number | null } | null;
  dealers: "short" | "long" | null;
  /** Lines (trimmed, at most 80 characters each) that held a number the parser could not place. */
  notUnderstood: string[];
  /** Numbers left out as not a plausible index price (far from the plan's own prior close or the price given). */
  leftOut: number[];
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday"];
const NUM_RE = /\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g;

// Character classes built from code points (no literal invisible characters in the source).
const ch = (...cps: number[]) => String.fromCharCode(...cps);
const span = (a: number, b: number) => `${ch(a)}-${ch(b)}`;
const EN_DASH = ch(0x2013), ARROW = ch(0x2192), MIDDOT = ch(0x00b7);
/** Control characters, zero-width marks, line and paragraph separators, byte-order mark. */
const INVISIBLE_RE = new RegExp(`[${span(0, 8)}${ch(0x0b, 0x0c)}${span(0x0e, 0x1f)}${ch(0x7f)}${span(0x200b, 0x200f)}${ch(0x2028, 0x2029, 0xfeff)}]`, "g");
/** No-break and typographic spaces. */
const SPACES_RE = new RegExp(`[${ch(0xa0)}${span(0x2000, 0x200a)}${ch(0x202f, 0x205f, 0x3000)}]`, "g");
/** Hyphens and dashes of every width, and the minus sign. */
const DASHES_RE = new RegExp(`[${span(0x2010, 0x2015)}${ch(0x2212)}]`, "g");
/** Arrows of every kind, and the ASCII ones. */
const ARROWS_RE = new RegExp(`[${span(0x2190, 0x21ff)}${ch(0x27f6, 0x279c, 0x2794, 0x27a1)}]|=>|-->|->|>>`, "g");
/** Bullets and pipes as separators. */
const DOTS_RE = new RegExp(`[${ch(0x2022, 0x00b7, 0x2219)}|]`, "g");

/** Plain text in, one line per line, with dashes, arrows and odd spaces made ordinary. Control characters dropped. */
export function normalizePlanText(raw: string): string {
  return String(raw ?? "")
    .slice(0, OUTSIDE_PLAN_MAX_CHARS)
    .replace(/\r\n?/g, "\n")
    .replace(INVISIBLE_RE, "")
    .replace(SPACES_RE, " ")
    .replace(DASHES_RE, EN_DASH)
    .replace(ARROWS_RE, ARROW)
    .replace(DOTS_RE, MIDDOT);
}

/** A source name as typed: trimmed, one line, at most OUTSIDE_SOURCE_MAX_CHARS. Empty when nothing usable. */
export function cleanSourceName(raw: unknown): string {
  return String(raw ?? "").replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, OUTSIDE_SOURCE_MAX_CHARS);
}

const toNum = (s: string) => Number(s.replace(/,/g, ""));
function numbersIn(s: string): Array<{ v: number; at: number; pct: boolean }> {
  const out: Array<{ v: number; at: number; pct: boolean }> = [];
  for (const m of s.matchAll(NUM_RE)) {
    const v = toNum(m[0]);
    if (!Number.isFinite(v)) continue;
    const after = s.slice((m.index ?? 0) + m[0].length).trimStart();
    out.push({ v, at: m.index ?? 0, pct: after.startsWith("%") });
  }
  return out;
}

/** The year a month and day most plausibly belong to, near `nowIso`. */
function nearestYear(mon: number, day: number, nowIso: string): string {
  const y = Number(nowIso.slice(0, 4));
  let best = "", bestD = Infinity;
  for (const yy of [y - 1, y, y + 1]) {
    const iso = `${yy}-${String(mon + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const d = Math.abs(Date.parse(`${iso}T12:00:00Z`) - Date.parse(`${nowIso}T12:00:00Z`));
    if (d < bestD) { bestD = d; best = iso; }
  }
  return best;
}

/** "DEC 14–18", "Dec 28 – Jan 1", "12/14–12/18" in the header. */
function headerDates(line: string, nowIso: string): { from: string; to: string } | null {
  const l = line.toLowerCase();
  const a = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*(\d{1,2})\s*(?:–|-|to)\s*(?:(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*)?(\d{1,2})\b/.exec(l);
  if (a) {
    const m1 = MONTHS.indexOf(a[1]), d1 = +a[2], m2 = a[3] ? MONTHS.indexOf(a[3]) : m1, d2 = +a[4];
    if (d1 >= 1 && d1 <= 31 && d2 >= 1 && d2 <= 31) {
      const from = nearestYear(m1, d1, nowIso);
      let to = `${from.slice(0, 4)}-${String(m2 + 1).padStart(2, "0")}-${String(d2).padStart(2, "0")}`;
      if (to < from) to = `${Number(from.slice(0, 4)) + 1}${to.slice(4)}`;
      return { from, to };
    }
  }
  const b = /\b(\d{1,2})\/(\d{1,2})\s*(?:–|-|to)\s*(\d{1,2})\/(\d{1,2})\b/.exec(l);
  if (b) {
    const from = nearestYear(+b[1] - 1, +b[2], nowIso);
    let to = `${from.slice(0, 4)}-${b[3].padStart(2, "0")}-${b[4].padStart(2, "0")}`;
    if (to < from) to = `${Number(from.slice(0, 4)) + 1}${to.slice(4)}`;
    return { from, to };
  }
  return null;
}

type Label = "header" | "prior" | "vix" | "lean" | "hold" | "upper" | "close" | "breakout" | "breakdown" | "upside" | "downside" | "range" | "expiry" | "dealers";
const LABELS: Array<[Label, RegExp]> = [
  ["header", /game\s*plan/i],
  ["breakout", /^\s*break\s*-?\s*out\b/i],
  ["breakdown", /^\s*break\s*-?\s*down\b/i],
  ["upside", /^\s*(upside|up\s*side|ladder\s*up|levels?\s*up|up)\s*[:\s]/i],
  ["downside", /^\s*(downside|down\s*side|ladder\s*down|levels?\s*down|down)\s*[:\s]/i],
  ["range", /^\s*(expected\s*range|ranges?|expected\s*move)\b/i],
  ["expiry", /\b(opex|expiry|expiration|put\s*wall|call\s*wall|max\s*pain)\b/i],
  ["close", /^\s*(weekly|daily|monthly|session)?\s*close\b.*\bif\b/i],
  ["hold", /^\s*hold(\s*line)?\b/i],
  ["upper", /^\s*(target|upper\s*mark|objective)\b/i],
  ["lean", /^\s*(bias|lean|direction)\b/i],
  ["dealers", /^\s*dealers?\b/i],
  ["vix", /^\s*vix\b/i],
  ["prior", /^\s*(friday|prior|previous|last|weekly|daily)?\s*close\b/i],
];
function labelOf(seg: string): Label | null {
  for (const [k, re] of LABELS) if (re.test(seg)) return k;
  return null;
}

/** Read a pasted plan. `nowMs` gives the year for a header without one; `refPrice` checks plausibility when the plan states no prior close. */
export function parseOutsidePlan(raw: string, nowMs: number, refPrice: number | null = null): OutsidePlanParsed {
  const text = normalizePlanText(raw);
  const nowIso = new Date(nowMs - 5 * 3_600_000).toISOString().slice(0, 10);
  const out: OutsidePlanParsed = {
    view: null, dates: null, priorClose: null, vix: null, lean: null, statedLow: null, statedHigh: null, hold: null, upperMark: null,
    close: null, breakout: null, breakdown: null, upside: [], downside: [], ranges: [], expiry: null, dealers: null, notUnderstood: [], leftOut: [],
  };
  const lines = text.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);

  // Pass 1: the prior close (it sets the plausible-price band for everything else).
  for (const line of lines) for (const seg of line.split("·").map((x) => x.trim())) {
    if (labelOf(seg) === "prior" && !/\bif\b/i.test(seg)) {
      const n = numbersIn(seg).find((x) => !x.pct && x.v >= 100);
      if (n && out.priorClose == null) out.priorClose = n.v;
    }
  }
  const ref = out.priorClose ?? (refPrice != null && refPrice > 0 ? refPrice : null);
  const ok = (v: number) => (ref == null ? v >= 100 : Math.abs(v - ref) <= OUTSIDE_PRICE_BAND * ref);
  const price = (v: number): number | null => { if (ok(v)) return v; if (v >= 100 && !out.leftOut.includes(v)) out.leftOut.push(v); return null; };
  const prices = (s: string) => numbersIn(s).filter((x) => !x.pct).map((x) => price(x.v)).filter((x): x is number => x != null);
  const dayIn = (s: string) => { const d = DAYS.find((x) => new RegExp(`\\b${x.slice(0, 3)}[a-z]*\\b`, "i").test(s)); return d ? d.charAt(0).toUpperCase() + d.slice(1) : null; };

  for (const line of lines) {
    let lineLabel: Label | null = null;
    let used = false;
    const segs = line.split("·").map((x) => x.trim()).filter(Boolean);
    for (const seg0 of segs) {
      const own = labelOf(seg0);
      const label = own ?? lineLabel;
      if (lineLabel == null) lineLabel = own;
      const seg = seg0;
      const before = JSON.stringify(out);
      switch (label) {
        case "header": {
          const l = seg.toLowerCase();
          if (out.view == null) out.view = /\b(0dte|daily|today|session)\b/.test(l) ? "daily" : /\bweekly|week\b/.test(l) ? "weekly" : /\bmonthly|month\b/.test(l) ? "monthly" : /\b(quarterly|3m|3-month|three-month)\b/.test(l) ? "quarterly" : null;
          out.dates = out.dates ?? headerDates(seg, nowIso);
          used = true;
          break;
        }
        case "prior": if (!/\bif\b/i.test(seg)) used = true; break;
        case "vix": { const n = numbersIn(seg).find((x) => !x.pct && x.v > 0 && x.v < 200); if (n) { out.vix = n.v; used = true; } break; }
        case "lean": {
          if (/\b(higher|up|bull\w*)\b/i.test(seg)) out.lean = "higher"; else if (/\b(lower|down|bear\w*)\b/i.test(seg)) out.lean = "lower";
          used = true;
          break;
        }
        case "hold": { const p = prices(seg)[0]; if (p != null) { out.hold = p; used = true; } break; }
        case "upper": { const p = prices(seg)[0]; if (p != null) { out.upperMark = p; used = true; } break; }
        case "close": {
          const c = { ifHold: null as number | null, ifNot: null as number | null, on: null as number | null };
          // The condition runs to the next separator; a comma inside a number ("7,023") is not one.
          for (const m of seg.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*\(?\s*if\b((?:[^,;/)]|,(?=\d{3}\b))*)/gi)) {
            const v = price(toNum(m[1]));
            if (v == null) continue;
            const cond = m[2];
            const neg = /\b(doesn'?t|does not|not|fails?|breaks?|lost|loses|below|under)\b/i.test(cond);
            // A branch already read is never overwritten by a later clause.
            if (neg) { if (c.ifNot == null) c.ifNot = v; } else if (c.ifHold == null) c.ifHold = v;
            const lv = prices(cond)[0];
            if (lv != null && c.on == null) c.on = lv;
          }
          if (c.ifHold != null || c.ifNot != null) { out.close = c; used = true; }
          break;
        }
        case "breakout":
        case "breakdown": {
          const ps = prices(seg);
          if (!ps.length) break;
          const nextM = /\b(?:opens?|to|then|next|→|targets?|toward)\b\s*(?:→\s*)?(\d[\d,]*(?:\.\d+)?)/i.exec(seg) ?? /→\s*(\d[\d,]*(?:\.\d+)?)/.exec(seg);
          const next = nextM ? price(toNum(nextM[1])) : ps[1] ?? null;
          const trigger = /\bweekly close\b/i.test(seg) ? "weekly close" : /\bdaily close\b/i.test(seg) ? "daily close" : /\bclose\b/i.test(seg) ? "close" : null;
          out[label] = { level: ps[0], next: next != null && next !== ps[0] ? next : null, trigger };
          used = true;
          break;
        }
        case "upside":
        case "downside": {
          const ps = prices(seg.replace(/^[a-z ]+:?/i, ""));
          if (ps.length) {
            const list = label === "upside" ? out.upside : out.downside;
            for (const p of ps) if (!list.includes(p)) list.push(p);
            list.sort((a, b) => (label === "upside" ? a - b : b - a));
            used = true;
          }
          break;
        }
        case "range": {
          for (const m of seg.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(?:–|-|to)\s*(\d[\d,]*(?:\.\d+)?)(?:\s*\(?\s*(\d{1,3}(?:\.\d+)?)\s*%[^)·]*\)?)?/gi)) {
            const a = price(toNum(m[1])), b = price(toNum(m[2]));
            if (a == null || b == null || a === b) continue;
            const odds = m[3] != null && +m[3] > 0 && +m[3] <= 100 ? +m[3] / 100 : null;
            out.ranges.push({ lo: Math.min(a, b), hi: Math.max(a, b), odds });
            used = true;
          }
          break;
        }
        case "expiry": {
          const e = out.expiry ?? { putWall: null, callWall: null, maxPain: null };
          const grab = (re: RegExp) => { const m = re.exec(seg); return m ? price(toNum(m[1])) : null; };
          e.putWall = grab(/put\s*wall\s*:?\s*(\d[\d,]*(?:\.\d+)?)/i) ?? e.putWall;
          e.callWall = grab(/call\s*wall\s*:?\s*(\d[\d,]*(?:\.\d+)?)/i) ?? e.callWall;
          e.maxPain = grab(/max\s*pain\s*:?\s*(\d[\d,]*(?:\.\d+)?)/i) ?? e.maxPain;
          if (e.putWall != null || e.callWall != null || e.maxPain != null) { out.expiry = e; used = true; }
          break;
        }
        case "dealers": {
          if (/\bshort\b/i.test(seg)) out.dealers = "short"; else if (/\blong\b/i.test(seg)) out.dealers = "long";
          used = true;
          break;
        }
        default: break;
      }
      // The stated low and high ("Low most likely Monday near 7,023") can sit in any line.
      for (const m of seg.matchAll(/\b(low|high)\b([^.\d]{0,60}?)(\d[\d,]*(?:\.\d+)?)/gi)) {
        const kind = m[1].toLowerCase();
        if (/\b(wall|pain|range)\b/i.test(m[2])) continue;
        const v = price(toNum(m[3]));
        if (v == null) continue;
        const day = dayIn(m[2]);
        if (kind === "low" && !out.statedLow) out.statedLow = { price: v, day };
        if (kind === "high" && !out.statedHigh) out.statedHigh = { price: v, day };
        used = true;
      }
      if (JSON.stringify(out) !== before) used = true;
    }
    if (!used && numbersIn(line).some((x) => !x.pct)) out.notUnderstood.push(line.slice(0, 80));
  }
  return out;
}

/** True when the parse holds anything a grade can use. */
export function parsedHasContent(p: OutsidePlanParsed): boolean {
  return p.hold != null || p.statedHigh != null || p.statedLow != null || p.upperMark != null || p.close != null || p.breakout != null || p.breakdown != null || p.upside.length > 0 || p.downside.length > 0 || p.ranges.length > 0;
}

const px = (x: number) => (Number.isInteger(x) ? x.toLocaleString("en-US") : x.toLocaleString("en-US", { maximumFractionDigits: 2 }));

/** What was read, in the app's own words, for him to confirm before saving (never his raw text). */
export function parsedLines(p: OutsidePlanParsed): string[] {
  const out: string[] = [];
  if (p.view) out.push(`View: ${p.view === "daily" ? "Today (0DTE)" : p.view === "weekly" ? "Week" : p.view === "monthly" ? "Month" : "3M"}`);
  if (p.dates) out.push(`Dates: ${fullDate(p.dates.from)} to ${fullDate(p.dates.to)}`);
  if (p.priorClose != null) out.push(`Prior close ${px(p.priorClose)}`);
  if (p.vix != null) out.push(`VIX ${px(p.vix)}`);
  if (p.lean) out.push(`Stated lean: ${p.lean} (kept, not graded)`);
  if (p.hold != null) out.push(`Hold line ${px(p.hold)}`);
  if (p.statedHigh) out.push(`Stated high ${px(p.statedHigh.price)}${p.statedHigh.day ? ` (${p.statedHigh.day})` : ""}`);
  if (p.statedLow) out.push(`Stated low ${px(p.statedLow.price)}${p.statedLow.day ? ` (${p.statedLow.day})` : ""}`);
  if (p.upperMark != null) out.push(`Upper mark ${px(p.upperMark)}${p.statedHigh ? "" : " (graded as the stated high)"}`);
  if (p.close) out.push(`Stated close: ${p.close.ifHold != null ? `${px(p.close.ifHold)} if ${p.close.on != null ? px(p.close.on) : "the hold line"} holds` : ""}${p.close.ifHold != null && p.close.ifNot != null ? "; " : ""}${p.close.ifNot != null ? `${px(p.close.ifNot)} if not` : ""}`);
  if (p.breakout) out.push(`Breakout ${px(p.breakout.level)}${p.breakout.trigger ? ` (${p.breakout.trigger})` : ""}, next ${p.breakout.next != null ? px(p.breakout.next) : "not stated"}`);
  if (p.breakdown) out.push(`Breakdown ${px(p.breakdown.level)}${p.breakdown.trigger ? ` (${p.breakdown.trigger})` : ""}, next ${p.breakdown.next != null ? px(p.breakdown.next) : "not stated"}`);
  if (p.upside.length) out.push(`Ladder up: ${p.upside.map(px).join(", ")}`);
  if (p.downside.length) out.push(`Ladder down: ${p.downside.map(px).join(", ")}`);
  for (const r of p.ranges) out.push(`Range ${px(r.lo)} to ${px(r.hi)}${r.odds != null ? ` (stated odds ${Math.round(r.odds * 100)}%)` : " (no odds stated)"}`);
  if (p.expiry) out.push(`Expiry: put wall ${p.expiry.putWall != null ? px(p.expiry.putWall) : "n/a"}, call wall ${p.expiry.callWall != null ? px(p.expiry.callWall) : "n/a"}, max pain ${p.expiry.maxPain != null ? px(p.expiry.maxPain) : "n/a"}`);
  if (p.dealers) out.push(`Dealers: ${p.dealers} gamma, as stated`);
  if (p.leftOut.length) out.push(`Left out (not a plausible index price): ${p.leftOut.map(px).join(", ")}`);
  if (p.notUnderstood.length) out.push(`${p.notUnderstood.length} line${p.notUnderstood.length === 1 ? "" : "s"} with numbers not understood (not used)`);
  return out;
}
