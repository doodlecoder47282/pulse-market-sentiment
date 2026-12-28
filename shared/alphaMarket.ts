// The market read at the top of the News tab's Alpha run and its email.
//
// It works nothing out for itself. The label is the desk's one market-state label (shared/marketState.ts, worded by
// marketStateFace); the levels and the if-then path are the Signals card's own, from the same option map
// (/api/odte/map, nearest expiry and the week's last expiry) worded by the same function (todayPlan); the record is the
// Signals card's own count (server/optionLevelRecord.ts). A part that did not come back says "not read" with the reason.
// The week's levels are saved and graded by the Models tab's store (shared/modelsRecord.ts, set "Week levels"); this read says
// where that record is and gives no count of its own.
import { etFullLabel } from "./etTime";
import { fullDate } from "./fullDate";
import { levelCalcName } from "./levelPlainName";
import type { OdteMap } from "./odteMap";
import { marketStateFace, type MarketStateReply } from "./stripRead";
import { todayPlan } from "./todayPlan";

export type MapReply = Pick<OdteMap, "symbol" | "spot" | "expiry" | "dataState" | "reason" | "chainAsOfMs"> & {
  session: { state?: string | null }; band: Pick<OdteMap["band"], "atSpot">;
  range: Pick<OdteMap["range"], "straddle" | "low" | "high">;
  landmarks: Pick<OdteMap["landmarks"], "pin" | "wallAbove" | "magnetBelow" | "flip">;
  sameAsNearest?: boolean;
};
export interface RecordReply {
  state: "ok" | "unavailable"; reason: string | null;
  current: { measure: string; rows: string[]; caution?: string | null; record: { sessions: number; firstSession?: string | null; lastSession?: string | null } } | null;
}
/** One input: the reply, or why there is none. */
export type Read<T> = { ok: true; body: T } | { ok: false; why: string };
export interface AlphaMarketInput { state: Read<MarketStateReply>; today: Read<MapReply>; week: Read<MapReply>; record: Read<RecordReply> }

export interface AlphaLevel { name: string; value: string }
export interface AlphaLevelSet {
  title: "Today" | "This week";
  /** "ok", "same" (the week's last expiry is today's own), or "not_read". */
  state: "ok" | "same" | "not_read";
  expiry: string | null;
  levels: AlphaLevel[];
  headline: string | null;
  path: string[];
  /** The first step in a few words, for a card's face; null when the price's side or the turning point was not read. */
  step: string | null;
  readAt: string | null;
  /** Why it is not read, or why the read is not current; null when there is nothing to say. */
  note: string | null;
  /** The record in a few words, for the face. */
  recordShort: string;
  /** The record in full. */
  record: string[];
}
export interface AlphaMarket { label: string; labelState: "read" | "not_read"; sentence: string; rule: string; sets: [AlphaLevelSet, AlphaLevelSet] }

const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const px = (x: number | null | undefined) => (fin(x) ? Math.round(x).toLocaleString("en-US") : null);
const reason = (s: string | null | undefined, fallback: string) => (s && s.trim() ? s.trim().replace(/\.+$/, "") : fallback);
/** Where the week's record is: shared/modelsRecord.ts saves the Week view's levels once for each end date and grades them once it has settled. */
export const WEEK_RECORD = "The week's levels are saved once for each week, on a morning the Models tab has a current read, and graded when the week has ended. The counts are in the weekly record on the Models tab.";
export const PATH_RECORD = "The path is a set of rules on the option map, with no record yet of its own (n=0).";

function recordOf(r: Read<RecordReply>): { short: string; lines: string[] } {
  if (!r.ok) return { short: "record not read", lines: [`Record not read: ${reason(r.why, "the request failed")}.`] };
  if (r.body.state !== "ok" || !r.body.current) return { short: "record not read", lines: [`Record not read: ${reason(r.body.reason, "no reason given")}.`] };
  const c = r.body.current, n = c.record.sessions;
  if (!n) return { short: "no record yet", lines: ["No record yet: no finished session has been graded (n=0)."] };
  const span = c.record.firstSession && c.record.lastSession ? `, ${fullDate(c.record.firstSession)} to ${fullDate(c.record.lastSession)}` : "";
  return { short: `record: ${n} session${n === 1 ? "" : "s"}`, lines: [`Morning levels over ${n} session${n === 1 ? "" : "s"} (n=${n})${span}: ${c.rows.join("; ")}.`, ...(c.caution ? [c.caution] : [])] };
}

/** "Below 7,330: bigger swings in this model." The same rule as todayPlan's first step: the far side of the turning point is the other one. */
export function shortStep(atSpot: string | null | undefined, spot: number, flip: number | null | undefined): string | null {
  if (!fin(flip) || (atSpot !== "long" && atSpot !== "short")) return null;
  return `${flip > spot ? "Above" : "Below"} ${px(flip)}: ${atSpot === "long" ? "bigger" : "smaller"} swings in this model.`;
}

function setOf(title: AlphaLevelSet["title"], r: Read<MapReply>, record: { short: string; lines: string[] }): AlphaLevelSet {
  const none = (state: AlphaLevelSet["state"], note: string, expiry: string | null = null, readAt: string | null = null): AlphaLevelSet =>
    ({ title, state, expiry, levels: [], headline: null, path: [], step: null, readAt, note, recordShort: record.short, record: record.lines });
  if (!r.ok) return none("not_read", reason(r.why, "the option map did not come back"));
  const m = r.body, expiry = m.expiry ? fullDate(m.expiry) : null, readAt = etFullLabel(m.chainAsOfMs) || null;
  if (title === "This week" && m.sameAsNearest) return none("same", "the week's last expiry is the one today's levels are read for", expiry, readAt);
  if (m.dataState === "no_gex" || !fin(m.spot)) return none("not_read", reason(m.reason, "the option data came back without what the map needs"), expiry, readAt);
  const lm = m.landmarks, spot = m.spot;
  // The Signals card's own rule: with no level on a side, the pin stands there, and is named by its own calculation (shared/levelPlainName.ts).
  const pinAbove = lm.wallAbove == null && fin(lm.pin) && lm.pin > spot, pinBelow = lm.magnetBelow == null && fin(lm.pin) && lm.pin < spot;
  const above = lm.wallAbove ?? (pinAbove ? lm.pin : null), below = lm.magnetBelow ?? (pinBelow ? lm.pin : null);
  const plan = todayPlan({
    symbol: m.symbol, spot, sessionState: m.session?.state ?? null, dataState: m.dataState, atSpot: m.band?.atSpot,
    straddle: m.range?.straddle, low: m.range?.low, high: m.range?.high, above, below, flip: lm.flip,
    readAtMs: m.chainAsOfMs, weekExpiryLabel: title === "This week" ? expiry : null,
  });
  return {
    title, state: "ok", expiry, headline: plan.headline, path: plan.path, step: shortStep(m.band?.atSpot, spot, lm.flip), readAt,
    note: m.dataState === "ok" ? null : `not current: ${reason(m.reason, "the option data is from an earlier read")}`,
    levels: [
      { name: levelCalcName(pinAbove ? "pin-near-price" : "net-calming-above"), value: px(above) ?? "none" },
      { name: levelCalcName("net-zero"), value: px(lm.flip) ?? "none" },
      { name: levelCalcName(pinBelow ? "pin-near-price" : "net-calming-below"), value: px(below) ?? "none" },
    ],
    recordShort: record.short, record: record.lines,
  };
}

export function buildAlphaMarket(i: AlphaMarketInput): AlphaMarket {
  const face = i.state.ok ? marketStateFace({ data: i.state.body }) : null;
  return {
    label: face?.label ?? "Not read", labelState: face?.state === "read" ? "read" : "not_read",
    sentence: face?.sentence ?? `Not read: ${reason(i.state.ok ? null : i.state.why, "the market state did not come back")}.`, rule: face?.rule ?? "",
    sets: [
      setOf("Today", i.today, recordOf(i.record)),
      setOf("This week", i.week, { short: "record on Models", lines: [WEEK_RECORD] }),
    ],
  };
}

/** The words on the card's face, for the 40-word rule: the label, then per set its title, date, three levels and record. */
export function alphaFaceText(m: AlphaMarket): string[] {
  return [
    `Market state: ${m.label}`,
    ...m.sets.map((s) => `SPX ${s.title.toLowerCase()}${s.expiry ? ` ${s.expiry}` : ""}: ${s.state === "ok" ? s.levels.map((l) => `${l.name} ${l.value}`).join(", ") : s.state === "same" ? "same as today" : "not read"}${s.state === "ok" ? `, ${s.recordShort}` : ""}`),
  ];
}

/** Everything behind the face, one line each. */
export function alphaDetailLines(m: AlphaMarket): string[] {
  const out = [m.sentence, ...(m.rule ? [m.rule] : [])];
  for (const s of m.sets) {
    const at = [s.expiry ? `options that expire ${s.expiry}` : null, s.readAt ? `read ${s.readAt}` : null].filter(Boolean).join(", ");
    if (s.state !== "ok") { out.push(`${s.title}: ${s.state === "same" ? "same levels as today" : "not read"}, ${s.note}.`); continue; }
    out.push(`${s.title}${at ? ` (${at})` : ""}: ${s.levels.map((l) => `${l.name} ${l.value}`).join(", ")}.${s.note ? ` ${s.note[0].toUpperCase()}${s.note.slice(1)}.` : ""}`);
    if (s.headline) out.push(s.headline);
    out.push(...s.path, ...s.record);
  }
  if (m.sets.some((s) => s.state === "ok")) out.push(PATH_RECORD);
  return out;
}

/** The read as text, for Copy, the email and the model's input. */
export const alphaMarketText = (m: AlphaMarket): string => [`Market state: ${m.label}`, ...alphaDetailLines(m)].join("\n");
