// shared/levelAlertWords.ts
// LEVEL ALERTS: the owner's rules (which levels, which events, a daily limit, the hours alerts may go out) and
// every word an alert carries: the push title and body, the card face in the Alerts sheet, its Details, the
// held-back box and the "Push on this iPhone" row. Pure; the server (server/levelAlertLoop.ts) and the sheet
// (client/src/components/AlertsSheet.tsx) both read it, so the push and the card can never say different things.
//
// Standing rules (owner, 2026-12-12):
//   - An alert says what the price did at a level, with the level's plain name, its price and the Eastern time:
//     "SPX at Ceiling 7,385, 9:47 AM ET", "SPX closed back below Floor 7,285, 1:14 PM ET". Full dates.
//   - Never "buy", "sell", "take" or "will", no advice, no urgency ("don't miss"), no streaks (ALERT_BANNED).
//   - A daily limit and a held-back box: over the limit an alert is held, not sent, and the sheet shows it.
//   - Quiet outside 9:15 AM to 4:15 PM ET on trading days by default.
// The decision core is shared/levelAlerts.ts; this file only names and words what it decides.

import type { HeldBackReason, LevelAlertDirection, LevelAlertKind } from "./levelAlerts";
import { holdWords, clockOfMinutes, LEVEL_ALERT_HOLD_MS } from "./levelAlerts";
import { etTimeLabel } from "./etTime";
import { etDate } from "./exchangeCalendar";
import { fullDate } from "./fullDate";
import { levelCalcName } from "./levelPlainName";

// ── The levels and the events the owner can pick ────────────────────────────

export type AlertLevelKey = "ceiling" | "floor" | "turningPoint" | "magnet" | "callWall" | "putWall";
export type AlertEventKey = "touch" | "closeThrough" | "closeBack";

/**
 * The levels the Signals card names, from the same 0DTE option map (shared/odteMap.ts landmarks), plus the
 * forward's strongest calming and strongest swing strikes (server/odteForward.ts: the strikes with the largest positive and negative gamma
 * exposure on the nearest expiry, on either side of the price).
 */
export const ALERT_LEVELS: ReadonlyArray<{ key: AlertLevelKey; name: string; from: string }> = [
  { key: "ceiling", name: levelCalcName("net-calming-above"), from: "the Signals card's ceiling (the 0DTE option map's wall above)" },
  { key: "floor", name: levelCalcName("net-calming-below"), from: "the Signals card's floor (the 0DTE option map's level below)" },
  { key: "turningPoint", name: levelCalcName("net-zero"), from: "the Signals card's turning point (where that map's hedging changes side)" },
  { key: "magnet", name: levelCalcName("pin-near-price"), from: "the Into-the-close card's level (the 0DTE option map's strongest calming strike near the price)" },
  { key: "callWall", name: levelCalcName("strongest-calming"), from: "the strike with the largest positive gamma exposure on the nearest expiry, on either side of the price" },
  { key: "putWall", name: levelCalcName("strongest-swing"), from: "the strike with the largest negative gamma exposure on the nearest expiry, on either side of the price" },
];
export const ALERT_LEVEL_KEYS: readonly AlertLevelKey[] = ALERT_LEVELS.map((l) => l.key);
export const levelNameOf = (key: string): string => ALERT_LEVELS.find((l) => l.key === key)?.name ?? key;

export const ALERT_EVENTS: ReadonlyArray<{ key: AlertEventKey; name: string; means: string }> = [
  { key: "touch", name: "Touch", means: "The price comes within 0.1% of the level, having been further away first." },
  { key: "closeThrough", name: "Close through", means: `The price crosses the level and is on the other side on every price read for ${holdWords(LEVEL_ALERT_HOLD_MS)}.` },
  { key: "closeBack", name: "Close back", means: "After a close through, the price crosses back the other way and holds the same way." },
];
export const ALERT_EVENT_KEYS: readonly AlertEventKey[] = ALERT_EVENTS.map((e) => e.key);

/** Which picked event a decision-core event is. A band entry (ENTERED) is not one of the owner's events. */
export function eventKeyOf(kind: LevelAlertKind, back: boolean): AlertEventKey | null {
  if (kind === "REACHED") return "touch";
  if (kind === "CROSSED") return back ? "closeBack" : "closeThrough";
  return null;
}

// ── The owner's rules ───────────────────────────────────────────────────────

export interface AlertRules {
  levels: Record<AlertLevelKey, boolean>;
  events: Record<AlertEventKey, boolean>;
  /** Alerts sent per trading day; past it they are held back. */
  dailyLimit: number;
  /** Alerts may go out from this minute (Eastern, after midnight) up to, not including, the end minute. Outside is quiet. */
  activeStartMin: number;
  activeEndMin: number;
}

export const ALERT_LIMIT_MIN = 1;
export const ALERT_LIMIT_MAX = 12;
/** 9:15 AM to 4:15 PM ET: quiet outside it (the owner's standing default). */
export const ALERT_ACTIVE_START_DEFAULT = 9 * 60 + 15;
export const ALERT_ACTIVE_END_DEFAULT = 16 * 60 + 15;

export const ALERT_RULE_DEFAULTS: Readonly<AlertRules> = Object.freeze({
  levels: { ceiling: true, floor: true, turningPoint: true, magnet: false, callWall: false, putWall: false },
  events: { touch: true, closeThrough: true, closeBack: true },
  dailyLimit: 6,
  activeStartMin: ALERT_ACTIVE_START_DEFAULT,
  activeEndMin: ALERT_ACTIVE_END_DEFAULT,
});

export const defaultAlertRules = (): AlertRules => ({
  levels: { ...ALERT_RULE_DEFAULTS.levels }, events: { ...ALERT_RULE_DEFAULTS.events },
  dailyLimit: ALERT_RULE_DEFAULTS.dailyLimit, activeStartMin: ALERT_RULE_DEFAULTS.activeStartMin, activeEndMin: ALERT_RULE_DEFAULTS.activeEndMin,
});

const isMinute = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n < 1440 && n % 15 === 0;

/** Validates rules sent by the sheet. Unknown keys are refused, not dropped, so a typo cannot silently turn a level off. */
export function parseAlertRules(x: unknown): { ok: true; rules: AlertRules } | { ok: false; error: string } {
  if (!x || typeof x !== "object") return { ok: false, error: "rules must be an object" };
  const o = x as Record<string, unknown>;
  const flags = <K extends string>(v: unknown, keys: readonly K[], what: string): Record<K, boolean> | string => {
    if (!v || typeof v !== "object") return `${what} must be an object`;
    const out = {} as Record<K, boolean>;
    for (const k of Object.keys(v as object)) if (!keys.includes(k as K)) return `unknown ${what} "${k}"`;
    for (const k of keys) {
      const b = (v as Record<string, unknown>)[k];
      if (typeof b !== "boolean") return `${what}.${k} must be true or false`;
      out[k] = b;
    }
    return out;
  };
  const levels = flags(o.levels, ALERT_LEVEL_KEYS, "levels");
  if (typeof levels === "string") return { ok: false, error: levels };
  const events = flags(o.events, ALERT_EVENT_KEYS, "events");
  if (typeof events === "string") return { ok: false, error: events };
  const limit = o.dailyLimit;
  if (typeof limit !== "number" || !Number.isInteger(limit) || limit < ALERT_LIMIT_MIN || limit > ALERT_LIMIT_MAX) return { ok: false, error: `dailyLimit must be a whole number from ${ALERT_LIMIT_MIN} to ${ALERT_LIMIT_MAX}` };
  if (!isMinute(o.activeStartMin) || !isMinute(o.activeEndMin)) return { ok: false, error: "activeStartMin and activeEndMin must be minutes after midnight in 15-minute steps" };
  if (o.activeStartMin >= o.activeEndMin) return { ok: false, error: "the alert hours must start before they end" };
  return { ok: true, rules: { levels, events, dailyLimit: limit, activeStartMin: o.activeStartMin, activeEndMin: o.activeEndMin } };
}

/** The decision core's quiet hours from the owner's alert hours: quiet from the end of the window to its start. */
export const quietOf = (r: Pick<AlertRules, "activeStartMin" | "activeEndMin">) => ({ quietStartMin: r.activeEndMin, quietEndMin: r.activeStartMin });

const joinNames = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** The rule chips at the top of the sheet: what is watched, the hold, once per level, the limit and the hours. */
export function ruleChips(r: AlertRules): string[] {
  const lv = ALERT_LEVELS.filter((l) => r.levels[l.key]).map((l) => l.name);
  const ev = ALERT_EVENTS.filter((e) => r.events[e.key]).map((e, i) => (i === 0 ? e.name : e.name.toLowerCase()));
  return [
    lv.length ? lv.join(", ") : "No levels picked",
    ev.length ? ev.join(", ") : "No events picked",
    `Must hold ${LEVEL_ALERT_HOLD_MS / 60_000} min`,
    "Once per level, event and direction",
    `Limit ${r.dailyLimit} a day`,
    `Quiet outside ${clockOfMinutes(r.activeStartMin)} to ${clockOfMinutes(r.activeEndMin)} ET`,
  ];
}

export const sentCountLine = (sent: number, limit: number) => `Sent ${sent} of ${limit} today`;

// ── Words for one event ─────────────────────────────────────────────────────

export interface AlertEventFact {
  kind: LevelAlertKind;
  direction: LevelAlertDirection;
  back: boolean;
  levelKey: string;
  levelName: string;
  levelPrice: number;
}

/** A level's price as the desk draws it: "7,385" (index levels are strikes; a turning point is rounded to the point). */
export const levelPx = (n: number) => (Math.abs(n) >= 1000 ? Math.round(n).toLocaleString("en-US") : n.toLocaleString("en-US", { maximumFractionDigits: 2 }));
/** The price itself, to the cent: "7,384.60". */
export const pricePx = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const side = (d: LevelAlertDirection) => (d === "down" ? "below" : "above");

/** The kind line on a card: "Touched", "Closed above", "Closed back below". */
export function eventLabel(e: Pick<AlertEventFact, "kind" | "direction" | "back">): string {
  if (e.kind === "CROSSED") return `Closed ${e.back ? "back " : ""}${side(e.direction)}`;
  if (e.kind === "ENTERED") return "Entered";
  return "Touched";
}

/** What the price did at the level, with no time: "SPX at Ceiling 7,385", "SPX closed back below Floor 7,285". */
export function eventHeadline(symbol: string, e: AlertEventFact): string {
  const lv = `${e.levelName} ${levelPx(e.levelPrice)}`;
  if (e.kind === "CROSSED") return `${symbol} closed ${e.back ? "back " : ""}${side(e.direction)} ${lv}`;
  if (e.kind === "ENTERED") return `${symbol} entered ${lv}`;
  return `${symbol} at ${lv}`;
}

/** The push title: what happened and the Eastern time. "SPX at Ceiling 7,385, 9:47 AM ET". */
export function alertTitle(symbol: string, events: readonly AlertEventFact[], atMs: number): string {
  const what = events.length <= 2 ? events.map((e) => eventHeadline(symbol, e)).join("; ") : `${eventHeadline(symbol, events[0])} and ${events.length - 1} more levels`;
  return `${what}, ${etTimeLabel(atMs)}`;
}

/** The one sentence under the headline: the hold (for a close) and the price with the full date. */
export function alertLine(events: readonly AlertEventFact[], price: number, atMs: number, holdMs: number = LEVEL_ALERT_HOLD_MS): string {
  const close = events.find((e) => e.kind === "CROSSED");
  const held = close ? `Held ${side(close.direction)} it on every price read for ${holdWords(holdMs)}. ` : "";
  return `${held}Price ${pricePx(price)} on ${fullDate(etDate(atMs))}.`;
}

/** The push body: the same sentence. */
export const alertBody = alertLine;

// ── Held back ───────────────────────────────────────────────────────────────

/** Why an event was held, short, as the held-back box counts it. */
export function heldShort(reason: HeldBackReason | string, limit: number, holdMs: number = LEVEL_ALERT_HOLD_MS): string {
  switch (reason) {
    case "session_limit": return `over the daily limit of ${limit}`;
    case "quiet_hours": return "in quiet hours";
    case "returned_inside_hold": return `crossed and came back within ${holdWords(holdMs)}`;
    case "already_sent_this_session": return "repeat of one already sent that session";
    case "not_moved_away": return "price had not moved away since the last alert";
    case "not_picked": return "on a level you have not picked";
    case "event_not_picked": return "a kind of event you have not picked";
    default: return "held back";
  }
}

/** "2 over the daily limit of 6. 1 crossed and came back within 5 minutes." Largest group first. */
export function heldSummary(rows: ReadonlyArray<{ reason: string | null }>, limit: number): string {
  const n = new Map<string, number>();
  for (const r of rows) n.set(r.reason ?? "", (n.get(r.reason ?? "") ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([k, c]) => `${c} ${heldShort(k, limit)}.`).join(" ");
}

// ── Rows as stored, and the card drawn from one ─────────────────────────────

export type PushDelivery = "queued" | "pushed" | "partly_pushed" | "not_pushed" | "not_set_up" | "no_device" | "held";
export interface LevelAlertRow {
  id: number;
  atMs: number;
  session: string;
  status: "sent" | "held";
  reason: string | null;
  symbol: string;
  price: number;
  events: AlertEventFact[];
  title: string;
  body: string;
  push: { delivery: PushDelivery; line: string } | null;
  /** Where the levels came from: the option map's expiry and read time. */
  source: { expiry: string | null; asOfMs: number | null } | null;
}

export interface AlertCardView {
  label: string;
  time: string;
  headline: string;
  line: string;
  /** For the colour bar: "touch" amber, "up" green, "down" blue-red. */
  tone: "touch" | "up" | "down";
  details: string[];
}

/** The card face (at most 40 words; Details for the rest). Built from the stored row, never re-worded. */
export function alertCardView(row: LevelAlertRow, limit: number): AlertCardView {
  const first = row.events[0];
  const more = row.events.length - 1;
  const headline = first ? `${eventHeadline(row.symbol, first)}${more > 0 ? ` and ${more} more` : ""}` : row.title;
  const details: string[] = [];
  for (const e of row.events.slice(more > 0 ? 0 : 1)) details.push(`${eventLabel(e)}: ${eventHeadline(row.symbol, e)}.`);
  details.push(`At ${etTimeLabel(row.atMs)} on ${fullDate(etDate(row.atMs))}; the price was ${pricePx(row.price)}.`);
  for (const e of row.events) {
    const lv = ALERT_LEVELS.find((l) => l.key === e.levelKey);
    if (lv) details.push(`${lv.name} is ${lv.from}${row.source?.expiry ? `, expiry ${fullDate(row.source.expiry)}` : ""}${row.source?.asOfMs ? `, option data read ${etTimeLabel(row.source.asOfMs)}` : ""}.`);
  }
  if (row.status === "held") details.push(`Held back, not sent: ${heldShort(row.reason ?? "", limit)}.`);
  if (row.push) details.push(row.push.line);
  return {
    label: row.status === "held" ? `Held · ${first ? eventLabel(first) : "alert"}` : first ? eventLabel(first) : "Alert",
    time: etTimeLabel(row.atMs),
    headline,
    line: alertLine(row.events, row.price, row.atMs),
    tone: !first || first.kind === "REACHED" ? "touch" : first.direction === "down" ? "down" : "up",
    details,
  };
}

// ── The house rule on words ─────────────────────────────────────────────────

/** Words no alert carries: trading verbs, promises, and urgency or engagement hooks. */
export const ALERT_BANNED = /\b(buy|buys|buying|bought|sell|sells|selling|sold|take|takes|taking|took|will|won't|should|hurry|urgent|streaks?|miss|act now|last chance|opportunity|profit|guaranteed?)\b/i;
/** Every banned word in a text (lower case), for a test or a scan to print. */
export function bannedWordsIn(text: string): string[] {
  const g = new RegExp(ALERT_BANNED.source, "gi");
  return [...String(text).matchAll(g)].map((m) => m[0].toLowerCase());
}

// ── Push on this iPhone ─────────────────────────────────────────────────────

/** The server's side: whether APNs can be reached (the env var names only, never a value). */
export interface PushServerState { configured: boolean; missing: string[]; invalid: string[]; devices: number }
/** The app's side, as the sheet finds it. */
export type PushClientState =
  | "browser"        // a plain browser: push works only in the iPhone app
  | "checking"
  | "plugin_missing" // the app build has no push plugin
  | "prompt"         // iOS has not asked yet
  | "denied"         // iOS permission refused
  | "off"            // permission granted, this iPhone not registered with the server
  | "registering"
  | "on"             // registered with the server
  | "error";

export interface PushRowView { state: "on" | "off" | "not_set_up" | "denied" | "browser" | "checking"; label: string; line: string; action: "turn_on" | "turn_off" | null; canTest: boolean }

/** "APNS_KEY_P8 and APNS_TEAM_ID" (names only). */
export const missingNames = (s: Pick<PushServerState, "missing" | "invalid">) => joinNames([...s.missing.map((m) => `${m} missing`), ...s.invalid.map((m) => `${m} not readable`)]);

export function pushRowView(server: PushServerState | null, client: PushClientState, errorText: string | null = null): PushRowView {
  const serverLine = server && !server.configured ? `Push not set up on the server: ${missingNames(server)}.` : "";
  if (client === "browser") return { state: "browser", label: serverLine ? "Not set up" : "iPhone app only", line: `Push works in the iPhone app.${serverLine ? ` ${serverLine}` : ""}`, action: null, canTest: false };
  if (client === "checking" || client === "registering") return { state: "checking", label: "Checking", line: client === "registering" ? "Registering this iPhone." : "Reading this iPhone's push permission.", action: null, canTest: false };
  if (client === "plugin_missing") return { state: "not_set_up", label: "Not set up", line: `This app build has no push plugin; see docs/PUSH_SETUP.md.${serverLine ? ` ${serverLine}` : ""}`, action: null, canTest: false };
  if (client === "denied") return { state: "denied", label: "Permission denied", line: "Notifications are off for Batcave in iOS Settings. Turn them on there, then open Alerts again.", action: null, canTest: false };
  const on = client === "on";
  if (serverLine) return { state: "not_set_up", label: "Not set up", line: `${serverLine}${on ? " This iPhone is registered and is pushed to once it is set up." : ""}`, action: on ? "turn_off" : "turn_on", canTest: false };
  if (client === "error") return { state: "off", label: "Off", line: `Push could not be turned on${errorText ? `: ${errorText}` : ""}.`, action: "turn_on", canTest: false };
  if (on) return { state: "on", label: "On", line: "Alerts that go out are pushed to this iPhone. Held ones are not.", action: "turn_off", canTest: true };
  return { state: "off", label: "Off", line: "Alerts show here only. Turn push on to get them on this iPhone.", action: "turn_on", canTest: false };
}

/** The test push: says it is a test, the time and the full date. Nothing else. */
export function testPushWords(nowMs: number): { title: string; body: string } {
  return { title: "Batcave test alert", body: `Push reaches this iPhone. Sent ${etTimeLabel(nowMs)} on ${fullDate(etDate(nowMs))}.` };
}

// ── What GET /api/level-alerts answers ──────────────────────────────────────

export interface LevelAlertsView {
  /** True in the demo edition: made-up alerts for layout. */
  sample: boolean;
  asOfMs: number;
  rules: AlertRules;
  chips: string[];
  /** The session the cards and the held-back box are from (the newest with any alert), and whether it is today's. */
  listSession: string | null;
  isToday: boolean;
  sentCount: number;
  limit: number;
  /** "Sent 3 of 6 today", or "Sent 3 of 6 on Dec 11, 2026" for an earlier session. */
  countLine: string;
  sent: LevelAlertRow[];
  held: LevelAlertRow[];
  heldSummary: string;
  push: PushServerState;
  loop: { running: boolean; note: string; lastAtMs: number | null };
}

/** The count line for the session shown. */
export function countLineFor(sent: number, limit: number, session: string | null, isToday: boolean): string {
  return isToday || !session ? sentCountLine(sent, limit) : `Sent ${sent} of ${limit} on ${fullDate(session)}`;
}
