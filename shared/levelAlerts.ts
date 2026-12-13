// shared/levelAlerts.ts
// LEVEL ALERT RULES: the decision core for "tell me when the price reaches or crosses a level I picked".
// Pure logic only. Nothing here is wired to the server, nothing is delivered (no push), and there are no
// timers and no I/O: the caller hands in the previous state, the levels, one price sample and the time, and
// gets back the next state, what would be sent and what was held back, each with its reason.
//
// The rules (agreed with the owner, 2026-12-07). The defaults are chosen, not measured.
//   REACHED   the price comes within a small distance of a level, having been further away first.
//   CROSSED   the price moves to the other side of a level and is there on every price read for the hold
//             time. A poke through and back inside the hold sends nothing and is recorded as held back.
//             A price exactly on the level is neither side: it changes nothing.
//   ENTERED   the price moves into a price band (an unusual-volume area), having been outside it first.
//   The first price read for a level only sets it up: picking a level the price is already at sends nothing.
//   Once per level, per direction, per session. After an alert, that level and direction can alert again
//   only when the session has changed AND the price has since moved away by the hysteresis distance.
//   A limit per session (the same session the once-per-session rule uses), quiet hours on the exchange
//   clock, a stale-price guard, and only levels the user picked.
//   Everything that fires in one evaluation goes out as one alert that lists each event.
//   Tracking for a level that is no longer listed is dropped once it has no alert from this session or
//   the one before, so the state does not grow.
//   CLOSED BACK: a cross that confirms in the direction opposite to the last confirmed cross of the same level, at
//   the same price, in the same session (sent or held) is marked `back` ("closed back below the floor"). The caller may pass
//   `allow` to keep only the kinds of event the owner picked; an event it refuses is held back, never sent.
//
// What it cannot know: the price between two samples. The hold is judged on the samples it is given; when
// two samples are further apart than the freshness limit, the hold starts again from the later one.
//
// Wording: an alert says what the price did and what the level is. It never says what to do.

import { etClock, etDate } from "./exchangeCalendar";
import { stockSessionAt } from "./stockSession";
import { defineLevel } from "./levelGlossary";
import { etTimeLabel } from "./etTime";
import { fullDate } from "./fullDate";

export type LevelAlertKind = "REACHED" | "CROSSED" | "ENTERED";
/** The way the price was travelling: "up" from below, "down" from above, "at" when no earlier side is known. */
export type LevelAlertDirection = "up" | "down" | "at";
type Side = "above" | "below";

/** The hold: how long the price must stay on the far side before a cross counts. */
export const LEVEL_ALERT_HOLD_MS = 5 * 60_000;
/** REACHED: within this fraction of the level's price (0.001 is 0.1%). */
export const LEVEL_ALERT_REACH_PCT = 0.001;
/** Hysteresis: the price must move this fraction of the level's price away before the level can alert again. */
export const LEVEL_ALERT_HYSTERESIS_PCT = 0.003;
/** Alerts per session (the trade date, see alertSessionKey). */
export const LEVEL_ALERT_SESSION_LIMIT = 6;
/** Quiet hours, minutes after midnight Eastern: from 8:00 PM up to, not including, 8:00 AM. */
export const LEVEL_ALERT_QUIET_START_MIN = 20 * 60;
export const LEVEL_ALERT_QUIET_END_MIN = 8 * 60;
/** A price sample older than this, measured against "now", is not acted on. */
export const LEVEL_ALERT_FRESH_MS = 90_000;

export interface LevelAlertConfig {
  holdMs: number;
  reachPct: number;
  hysteresisPct: number;
  sessionLimit: number;
  quietStartMin: number;
  quietEndMin: number;
  freshMs: number;
}

export const LEVEL_ALERT_DEFAULTS: Readonly<LevelAlertConfig> = Object.freeze({
  holdMs: LEVEL_ALERT_HOLD_MS,
  reachPct: LEVEL_ALERT_REACH_PCT,
  hysteresisPct: LEVEL_ALERT_HYSTERESIS_PCT,
  sessionLimit: LEVEL_ALERT_SESSION_LIMIT,
  quietStartMin: LEVEL_ALERT_QUIET_START_MIN,
  quietEndMin: LEVEL_ALERT_QUIET_END_MIN,
  freshMs: LEVEL_ALERT_FRESH_MS,
});

/** A level the desk shows. A line has a price; a band (an unusual-volume area) also has its two edges. */
export interface WatchedLevel {
  /** Stable for the level across evaluations. */
  id: string;
  /** The name as the desk writes it ("CEILING"); the glossary is looked up by it. */
  name: string;
  /** The level's price. For a band, any price inside it (used only for distances as a scale). */
  price: number;
  band?: { low: number; high: number };
  /** True only when the user picked this level for alerts. */
  picked: boolean;
}

export interface PriceSample { price: number; atMs: number }

interface FiredRecord {
  /** The session the alert went out in. */
  session: string;
  /** True once the price has since been the hysteresis distance away. */
  movedAway: boolean;
}

export interface LevelTrack {
  /** The level's price (or band edges) these facts were gathered against; a changed level starts its tracking again. */
  at: string;
  /** The side the price last held on (a line), or was last outside on (a band). */
  side: Side | null;
  /** A cross that has not yet held: which side the price went to and the time of the first sample there. */
  pending: { to: Side; sinceMs: number } | null;
  /** Latched while the price is near the line or inside the band; released once it is the hysteresis distance away. */
  latched: boolean;
  /** Alerts sent, by "KIND:direction". */
  fired: Record<string, FiredRecord>;
  /** The last cross that confirmed (sent or held), and its session: a cross the other way in the same session is a close back. */
  lastCross?: { session: string; to: Side; atMs?: number } | null;
}

export interface LevelAlertState {
  /** The session the count belongs to (alertSessionKey), and the session seen before it. */
  session: string | null;
  prevSession: string | null;
  sentThisSession: number;
  lastSampleAtMs: number | null;
  levels: Record<string, LevelTrack>;
}

export const emptyLevelAlertState = (): LevelAlertState => ({ session: null, prevSession: null, sentThisSession: 0, lastSampleAtMs: null, levels: {} });

export interface LevelAlertEvent {
  kind: LevelAlertKind;
  direction: LevelAlertDirection;
  /** A CROSSED that went back over the level the other way after an earlier cross this session. */
  back: boolean;
  levelId: string;
  levelName: string;
  levelPrice: number;
  band: { low: number; high: number } | null;
  price: number;
  atMs: number;
  /** "10:36 AM ET". */
  time: string;
  title: string;
  /** The price, the time and the full date, as one sentence. */
  detail: string;
  /** What the level is and what tends to follow there, with the glossary's own limit on it (for a positioning level, that it is a model). */
  follows: string;
}

/** One alert: every event that fired in the same evaluation. */
export interface LevelAlert {
  atMs: number;
  time: string;
  price: number;
  title: string;
  events: LevelAlertEvent[];
}

export type HeldBackReason =
  | "price_feed_behind" | "price_unreadable" | "sample_out_of_order"
  | "not_picked" | "returned_inside_hold" | "already_sent_this_session" | "not_moved_away"
  | "session_limit" | "quiet_hours" | "event_not_picked";

export interface HeldBack {
  reason: HeldBackReason;
  /** The reason in plain words. */
  line: string;
  kind: LevelAlertKind | null;
  direction: LevelAlertDirection | null;
  levelId: string | null;
  levelName: string | null;
  /** For an event held back: the level's price, the price and the sample time, and whether it was a close back. */
  levelPrice?: number | null;
  price?: number | null;
  atMs?: number | null;
  back?: boolean;
}

/** What the caller's event filter sees. */
export interface LevelAlertCandidateView { kind: LevelAlertKind; direction: LevelAlertDirection; back: boolean; levelId: string }

export interface LevelAlertInput {
  state: LevelAlertState;
  levels: readonly WatchedLevel[];
  sample: PriceSample;
  nowMs: number;
  /** Optional ticker for the titles ("SPY"). */
  symbol?: string;
  config?: Partial<LevelAlertConfig>;
  /** Optional: which events may go out (the owner's picked event kinds). A refused event is held back ("event_not_picked"). */
  allow?: (e: LevelAlertCandidateView) => boolean;
}

export interface LevelAlertResult { state: LevelAlertState; sent: LevelAlert[]; heldBack: HeldBack[] }

// ---- words ----

const num = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Minutes after midnight as "8:00 PM". */
export function clockOfMinutes(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440, h = Math.floor(m / 60);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** A hold time in words: "5 minutes", "1 minute", "45 seconds". */
export function holdWords(ms: number): string {
  if (ms >= 60_000 && ms % 60_000 === 0) { const n = ms / 60_000; return `${n} minute${n === 1 ? "" : "s"}`; }
  const s = Math.round(ms / 1000);
  return `${s} second${s === 1 ? "" : "s"}`;
}

const NO_DEFINITION = "The desk has no definition for this level, so it says nothing about what tends to follow.";

/** What the level is and what tends to follow there, then the glossary's limit on it (a model, a tendency): the glossary's own sentences, or an honest blank. */
export function levelFollows(name: string): string {
  const d = defineLevel(name);
  return d ? `${d.means} ${d.not}` : NO_DEFINITION;
}

/** The title of one event. Says what the price did; never what to do. */
export function levelAlertTitle(e: { kind: LevelAlertKind; direction: LevelAlertDirection; levelName: string; levelPrice: number; band: { low: number; high: number } | null }, cfg: { holdMs: number }, symbol?: string): string {
  const who = symbol && symbol.trim() ? symbol.trim() : "Price";
  const name = e.levelName.trim();
  if (e.kind === "ENTERED" && e.band) return `${who} entered ${name} ${num(e.band.low)} to ${num(e.band.high)}`;
  if (e.kind === "CROSSED") return `${who} crossed ${e.direction === "down" ? "below" : "above"} ${name} ${num(e.levelPrice)} and held on every price read for ${holdWords(cfg.holdMs)}`;
  return `${who} reached ${name} ${num(e.levelPrice)}`;
}

export function heldBackLine(reason: HeldBackReason, cfg: LevelAlertConfig = LEVEL_ALERT_DEFAULTS): string {
  switch (reason) {
    case "price_feed_behind": return `Nothing sent: the price feed is behind (the latest price is more than ${holdWords(cfg.freshMs)} old).`;
    case "price_unreadable": return "Nothing sent: the price could not be read.";
    case "sample_out_of_order": return "Nothing sent: this price is older than the last one read.";
    case "not_picked": return "Held back: this is not a level picked for alerts.";
    case "returned_inside_hold": return `Held back: the price went through the level and came back within ${holdWords(cfg.holdMs)}.`;
    case "already_sent_this_session": return "Held back: an alert for this level in this direction already went out this session.";
    case "not_moved_away": return "Held back: the price has not moved away from this level since its last alert.";
    case "session_limit": return `Held back: the limit of ${cfg.sessionLimit} alert${cfg.sessionLimit === 1 ? "" : "s"} for this session is used up.`;
    case "quiet_hours": return `Held back: quiet hours, ${clockOfMinutes(cfg.quietStartMin)} to ${clockOfMinutes(cfg.quietEndMin)} ET.`;
    case "event_not_picked": return "Held back: this kind of event is not picked for alerts.";
  }
}

// ---- clocks ----

/** True inside quiet hours on the Eastern clock. The start minute is quiet; the end minute is not. */
export function inQuietHours(nowMs: number, cfg: Pick<LevelAlertConfig, "quietStartMin" | "quietEndMin"> = LEVEL_ALERT_DEFAULTS): boolean {
  const m = etClock(nowMs).minutes, a = cfg.quietStartMin, b = cfg.quietEndMin;
  if (a === b) return false;
  return a < b ? m >= a && m < b : m >= a || m < b;
}

/** The session an alert belongs to: the trade date a stock trade made now carries, else the Eastern date. */
export function alertSessionKey(nowMs: number): string {
  return stockSessionAt(nowMs).tradeDate ?? etDate(nowMs);
}

// ---- the reducer ----

const fresh = (at: string): LevelTrack => ({ at, side: null, pending: null, latched: false, fired: {} });
const stamp = (l: WatchedLevel) => (l.band ? `${l.band.low}:${l.band.high}` : String(l.price));
const dirOf = (s: Side | null): LevelAlertDirection => (s === "below" ? "up" : s === "above" ? "down" : "at");

function copyState(s: LevelAlertState): LevelAlertState {
  const levels: Record<string, LevelTrack> = {};
  for (const [id, t] of Object.entries(s.levels)) {
    const fired: Record<string, FiredRecord> = {};
    for (const [k, r] of Object.entries(t.fired)) fired[k] = { ...r };
    levels[id] = { at: t.at, side: t.side, pending: t.pending ? { ...t.pending } : null, latched: t.latched, fired, ...(t.lastCross ? { lastCross: { ...t.lastCross } } : {}) };
  }
  return { session: s.session, prevSession: s.prevSession, sentThisSession: s.sentThisSession, lastSampleAtMs: s.lastSampleAtMs, levels };
}

interface Candidate { level: WatchedLevel; kind: LevelAlertKind; direction: LevelAlertDirection; back?: boolean }

/**
 * One step. Given the previous state, the levels, a price sample and the time, returns the next state, the
 * alert to send (none or one, listing every event) and everything held back with its reason.
 * The input state is not changed.
 */
export function evaluateLevelAlerts(input: LevelAlertInput): LevelAlertResult {
  const cfg: LevelAlertConfig = { ...LEVEL_ALERT_DEFAULTS, ...(input.config ?? {}) };
  const { sample, nowMs, symbol } = input;
  const held: HeldBack[] = [];
  const general = (reason: HeldBackReason): LevelAlertResult => ({
    state: input.state, sent: [],
    heldBack: [{ reason, line: heldBackLine(reason, cfg), kind: null, direction: null, levelId: null, levelName: null }],
  });

  if (!sample || !Number.isFinite(sample.price) || sample.price <= 0 || !Number.isFinite(sample.atMs) || !Number.isFinite(nowMs)) return general("price_unreadable");
  if (nowMs - sample.atMs > cfg.freshMs) return general("price_feed_behind");
  if (input.state.lastSampleAtMs != null && sample.atMs < input.state.lastSampleAtMs) return general("sample_out_of_order");

  const state = copyState(input.state);
  const session = alertSessionKey(nowMs);
  if (state.session !== session) {
    state.prevSession = state.session; state.session = session; state.sentThisSession = 0;
    // A hold left open at the close, or a cross from the session before, says nothing about this one.
    for (const t of Object.values(state.levels)) { t.pending = null; delete t.lastCross; }
  }
  // The hold has to be watched: after a gap in the samples it starts again.
  const gap = state.lastSampleAtMs != null && sample.atMs - state.lastSampleAtMs > cfg.freshMs;
  state.lastSampleAtMs = sample.atMs;

  const p = sample.price;
  const candidates: Candidate[] = [];
  const hold = (c: Candidate, reason: HeldBackReason) =>
    held.push({ reason, line: heldBackLine(reason, cfg), kind: c.kind, direction: c.direction, levelId: c.level.id, levelName: c.level.name,
      levelPrice: c.level.price, price: p, atMs: sample.atMs, back: !!c.back });

  for (const level of input.levels) {
    const okLine = Number.isFinite(level.price) && level.price > 0;
    const okBand = !level.band || (Number.isFinite(level.band.low) && Number.isFinite(level.band.high) && level.band.low > 0 && level.band.low <= level.band.high);
    if (!okLine || !okBand) continue; // a level with no readable price cannot be judged
    const at = stamp(level);
    let t = state.levels[level.id];
    let first = false;
    if (!t) { t = state.levels[level.id] = fresh(at); first = true; }
    else if (t.at !== at) {
      // The level moved: watch it afresh, keep what was sent. A cross of the old price is not one of the new price, so
      // a cross back over the new one is not a close back. (The caller keeps the old price while a hold is pending;
      // server/levelAlertLoop.ts watchedPrice.)
      t.at = at; t.side = null; t.pending = null; t.latched = false; delete t.lastCross; first = true;
    }

    if (level.band) {
      const { low, high } = level.band;
      const h = Math.max(cfg.hysteresisPct, 0) * level.price;
      const inside = p >= low && p <= high;
      const cameFrom = t.side;
      if (p < low) t.side = "below"; else if (p > high) t.side = "above";
      if (p <= low - h || p >= high + h) { t.latched = false; for (const r of Object.values(t.fired)) r.movedAway = true; }
      // The first read only sets the level up: a band the price is already inside has not been entered.
      if (inside && !t.latched) { t.latched = true; if (!first) candidates.push({ level, kind: "ENTERED", direction: dirOf(cameFrom) }); }
      continue;
    }

    const reach = Math.max(cfg.reachPct, 0) * level.price;
    const hyst = Math.max(cfg.hysteresisPct, cfg.reachPct, 0) * level.price;
    const dist = Math.abs(p - level.price);
    const cur: Side | null = p > level.price ? "above" : p < level.price ? "below" : null;
    if (t.side == null && cur) t.side = cur;
    if (dist >= hyst && dist > reach) { t.latched = false; for (const r of Object.values(t.fired)) r.movedAway = true; }

    let crossed = false;
    if (t.side && cur && cur !== t.side) {
      const pend = !t.pending || t.pending.to !== cur || gap ? { to: cur, sinceMs: sample.atMs } : t.pending;
      t.pending = pend;
      if (sample.atMs - pend.sinceMs >= cfg.holdMs) {
        const direction: LevelAlertDirection = cur === "above" ? "up" : "down";
        const back = !!t.lastCross && t.lastCross.session === session && t.lastCross.to !== cur;
        t.side = cur; t.pending = null; crossed = true; t.lastCross = { session, to: cur, atMs: sample.atMs };
        candidates.push({ level, kind: "CROSSED", direction, back });
      }
    } else if (t.pending && cur) {
      // Back on the side it came from. A price exactly on the level (cur is null) is neither side and changes nothing.
      const c: Candidate = { level, kind: "CROSSED", direction: t.pending.to === "above" ? "up" : "down" };
      t.pending = null;
      hold(c, "returned_inside_hold");
    }

    if (dist <= reach && !t.latched) {
      t.latched = true;
      // A cross confirmed on this sample already says where the price is; it is not also "reached".
      // The first read only sets the level up: a level the price is already at has not been reached.
      if (!crossed && !first) candidates.push({ level, kind: "REACHED", direction: dirOf(t.side) });
    }
  }

  // Drop tracking for levels no longer listed, unless they alerted this session or the one before.
  const listed = new Set(input.levels.map((l) => l.id));
  for (const [id, t] of Object.entries(state.levels)) {
    if (listed.has(id)) continue;
    if (!Object.values(t.fired).some((r) => r.session === session || r.session === state.prevSession)) delete state.levels[id];
  }

  // Which of the events may go out.
  const passing: Candidate[] = [];
  for (const c of candidates) {
    if (!c.level.picked) { hold(c, "not_picked"); continue; }
    if (input.allow && !input.allow({ kind: c.kind, direction: c.direction, back: !!c.back, levelId: c.level.id })) { hold(c, "event_not_picked"); continue; }
    const rec = state.levels[c.level.id].fired[`${c.kind}:${c.direction}`];
    if (rec && rec.session === session) { hold(c, "already_sent_this_session"); continue; }
    if (rec && !rec.movedAway) { hold(c, "not_moved_away"); continue; }
    passing.push(c);
  }

  const sent: LevelAlert[] = [];
  if (passing.length) {
    if (inQuietHours(nowMs, cfg)) for (const c of passing) hold(c, "quiet_hours");
    else if (state.sentThisSession >= cfg.sessionLimit) for (const c of passing) hold(c, "session_limit");
    else {
      const time = etTimeLabel(sample.atMs), dateWords = fullDate(etDate(sample.atMs));
      const events: LevelAlertEvent[] = passing.map((c) => {
        const band = c.level.band ? { low: c.level.band.low, high: c.level.band.high } : null;
        const base = { kind: c.kind, direction: c.direction, back: !!c.back, levelId: c.level.id, levelName: c.level.name, levelPrice: c.level.price, band };
        return {
          ...base, price: p, atMs: sample.atMs, time,
          title: levelAlertTitle(base, cfg, symbol),
          detail: `The price was ${num(p)} at ${time} on ${dateWords}.`,
          follows: levelFollows(c.level.name),
        };
      });
      for (const c of passing) state.levels[c.level.id].fired[`${c.kind}:${c.direction}`] = { session, movedAway: false };
      state.sentThisSession += 1;
      sent.push({
        atMs: sample.atMs, time, price: p, events,
        title: events.length === 1 ? events[0].title : `${events.length} level alerts: ${events.map((e) => e.title).join("; ")}`,
      });
    }
  }

  return { state, sent, heldBack: held };
}
