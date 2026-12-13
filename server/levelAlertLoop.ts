// server/levelAlertLoop.ts
//
// THE LEVEL ALERT LOOP. Every minute of the regular session (well inside the 90-second freshness limit the
// decision core holds a price to), read the SPX price and the levels the Signals card shows, run the owner's
// rules (shared/levelAlerts.ts with the choices in level_alert_rules), and for each alert that goes out store it,
// then push it to the registered iPhones (server/levelAlertPush.ts). Everything held back is stored with its
// reason, so the Alerts sheet can show it; nothing held back is pushed.
//
// Levels: the 0DTE option map the Signals card reads (server/odteForward.ts composed by shared/odteMap.ts):
// ceiling (wall above), floor (level below), turning point (gamma flip), magnet (pin level), and the forward's
// call wall and put wall. Only from a current map (dataState ok): levels from the last session's copy or a held
// copy are not watched. The map is read again every LEVELS_EVERY_MS; the price every tick.
// Price: the Schwab SPX quote with its own timestamp; a stale quote or one without a time is not a sample.
//
// Descriptive only: an alert says what the price did at a level. The desk places no orders.
// The demo edition does not run this loop (server/levelAlertSample.ts serves its sample).

import { evaluateLevelAlerts, alertSessionKey, type LevelAlertState } from "../shared/levelAlerts";
import { isRegularSessionOpen, isTradingDay, etDate } from "../shared/exchangeCalendar";
import { ALERT_LEVEL_KEYS, alertBody, alertTitle, eventKeyOf, levelNameOf, levelPx, quietOf, type AlertEventFact, type AlertLevelKey, type LevelAlertRow, type PushDelivery } from "../shared/levelAlertWords";
import type { LevelAlertStore } from "./levelAlertStore";
import { editionFromEnv } from "../shared/edition";

export const TICK_MS = 60_000;
export const LEVELS_EVERY_MS = 5 * 60_000;
export const SYMBOL = "SPX";
/** After a cross confirms, its level keeps the price it was crossed at this long, so a close back is judged against it. */
export const CLOSE_BACK_KEEP_MS = 30 * 60_000;

export interface AlertLevelRead {
  levels: Array<{ key: AlertLevelKey; price: number }>;
  /** True when the option data behind the levels is from the current session. */
  current: boolean;
  expiry: string | null;
  asOfMs: number | null;
  reason: string | null;
}
export interface AlertPriceRead { price: number | null; atMs: number | null; reason: string | null }

export interface LoopDeps {
  store: LevelAlertStore;
  readPrice: (nowMs: number) => Promise<AlertPriceRead>;
  readLevels: (nowMs: number) => Promise<AlertLevelRead>;
  sessionOpen?: (nowMs: number) => boolean;
  deliver: (row: LevelAlertRow) => Promise<{ delivery: PushDelivery; line: string }>;
  /** Pushes run here, after the tick, one at a time: a slow APNs answer never holds up the watcher. */
  queue?: DeliveryQueue;
}

export interface DeliveryQueue { push(job: () => Promise<void>): void; idle(): Promise<void>; size(): number }
/** A serial queue: jobs run one after another; a failed job never stops the next. */
export function deliveryQueue(): DeliveryQueue {
  let chain: Promise<void> = Promise.resolve();
  let n = 0;
  return {
    push(job) { n++; chain = chain.then(job).catch(() => {}).finally(() => { n--; }); },
    idle: () => chain,
    size: () => n,
  };
}
const sharedQueue = deliveryQueue();

/**
 * The price each level is watched at on this tick. The option map moves its levels: once the price crosses the
 * ceiling, the next map names a strike further up, and a turning point can step a few points. A level whose hold is
 * pending keeps the price it was crossed at until the hold confirms or fails, and a level that just confirmed a cross
 * keeps it for CLOSE_BACK_KEEP_MS so a close back is judged against the same price. Otherwise the map's price is
 * taken; a changed price starts that level's watch afresh (shared/levelAlerts.ts, which also forgets the old cross).
 * A level held this way is watched even when the map has dropped it or is not current: its price came from a
 * current map when the hold began.
 * Two more rules (confirmation review of #359):
 *   - Only within the session the state belongs to: a hold left open at the close, or yesterday's cross, never keeps
 *     yesterday's price into today (the decision core also clears them when the session changes).
 *   - The price on this tick is already on the other side of the watched price (the cross happens on this very tick,
 *     so no hold is pending yet): the old price is kept, so a map re-read that lands on that tick cannot hide it.
 */
export function watchedLevels(read: AlertLevelRead, state: LevelAlertState, nowMs: number, price: number | null = null): Array<{ key: AlertLevelKey; price: number; kept: boolean }> {
  const fromMap = new Map<AlertLevelKey, number>(read.current ? read.levels.map((l) => [l.key, l.price] as [AlertLevelKey, number]) : []);
  const out: Array<{ key: AlertLevelKey; price: number; kept: boolean }> = [];
  const sameSession = state.session != null && state.session === alertSessionKey(nowMs);
  for (const key of ALERT_LEVEL_KEYS) {
    const t = state.levels[key];
    const m = fromMap.get(key);
    const old = t ? Number(t.at) : NaN;
    const busy = sameSession && !!t && Number.isFinite(old) && old > 0
      && (t.pending != null || (t.lastCross?.atMs != null && nowMs - t.lastCross.atMs < CLOSE_BACK_KEEP_MS)
        || (price != null && t.side != null && (t.side === "below" ? price > old : price < old)));
    if (busy && (m == null || String(m) !== t!.at)) out.push({ key, price: old, kept: true });
    else if (m != null) out.push({ key, price: m, kept: false });
  }
  return out;
}

/** A push the tick queued but a restart stopped: pushed now if it is from today's session, else marked not pushed. */
export function recoverQueued(deps: LoopDeps, nowMs: number): { requeued: number; dropped: number } {
  const today = alertSessionKey(nowMs);
  let requeued = 0, dropped = 0;
  for (const row of deps.store.queuedRows()) {
    if (row.session !== today) { deps.store.setPush(row.id, { delivery: "not_pushed", line: "Not pushed (server restarted)." }); dropped++; continue; }
    requeued++;
    (deps.queue ?? sharedQueue).push(async () => {
      try { deps.store.setPush(row.id, await deps.deliver(row)); }
      catch (e: any) { deps.store.setPush(row.id, { delivery: "not_pushed", line: `Not pushed: ${String(e?.message ?? e).slice(0, 100)}.` }); }
    });
  }
  return { requeued, dropped };
}

export interface TickReport { atMs: number; ran: boolean; note: string; sent: number; held: number; levelsWatched: number }

/** One evaluation. Pure apart from the deps: the fixture tests drive it with made-up quotes and levels. */
export async function alertTick(deps: LoopDeps, nowMs: number): Promise<TickReport> {
  const open = deps.sessionOpen ? deps.sessionOpen(nowMs) : isRegularSessionOpen(nowMs) && isTradingDay(etDate(nowMs));
  if (!open) return { atMs: nowMs, ran: false, note: "Outside the regular session: nothing is watched until the next open.", sent: 0, held: 0, levelsWatched: 0 };
  const rules = deps.store.rules();
  const lv = await deps.readLevels(nowMs);
  const px = await deps.readPrice(nowMs);
  if (px.price == null || px.atMs == null) return { atMs: nowMs, ran: false, note: `Price not read: ${px.reason ?? "no quote"}.`, sent: 0, held: 0, levelsWatched: 0 };
  const state = deps.store.state();
  const plan = watchedLevels(lv, state, nowMs, px.price);
  const watched = plan.map((l) => ({ id: l.key, name: levelNameOf(l.key), price: l.price, picked: !!rules.levels[l.key] }));
  const res = evaluateLevelAlerts({
    state, levels: watched, sample: { price: px.price, atMs: px.atMs }, nowMs, symbol: SYMBOL,
    config: { sessionLimit: rules.dailyLimit, ...quietOf(rules) },
    allow: (c) => { const k = eventKeyOf(c.kind, c.back); return k ? rules.events[k] : false; },
  });
  // A generic hold (feed behind, sample out of order, unreadable) changes nothing and is not stored as an alert.
  const general = res.heldBack.find((h) => h.levelId == null);
  if (general) return { atMs: nowMs, ran: false, note: general.line, sent: 0, held: 0, levelsWatched: watched.length };
  deps.store.setState(res.state, nowMs);
  const session = alertSessionKey(nowMs);
  const source = { expiry: lv.expiry, asOfMs: lv.asOfMs };
  let sent = 0, held = 0;
  for (const a of res.sent) {
    const events: AlertEventFact[] = a.events.map((e) => ({ kind: e.kind, direction: e.direction, back: e.back, levelKey: e.levelId, levelName: e.levelName, levelPrice: e.levelPrice }));
    const row: Omit<LevelAlertRow, "id"> = { atMs: a.atMs, session, status: "sent", reason: null, symbol: SYMBOL, price: a.price, events, title: alertTitle(SYMBOL, events, a.atMs), body: alertBody(events, a.price, a.atMs), push: { delivery: "queued", line: "Queued for push." }, source };
    const id = deps.store.addRow(row);
    sent++;
    // Stored first, pushed after: the push runs on the queue, never inside the tick.
    (deps.queue ?? sharedQueue).push(async () => {
      try {
        deps.store.setPush(id, await deps.deliver({ ...row, id }));
      } catch (e: any) {
        deps.store.setPush(id, { delivery: "not_pushed", line: `Not pushed: ${String(e?.message ?? e).slice(0, 100)}.` });
      }
    });
  }
  for (const h of res.heldBack) {
    if (h.levelId == null || !h.kind || !h.direction || h.levelPrice == null) continue;
    const ev: AlertEventFact = { kind: h.kind, direction: h.direction, back: !!h.back, levelKey: h.levelId, levelName: h.levelName ?? levelNameOf(h.levelId), levelPrice: h.levelPrice };
    const atMs = h.atMs ?? px.atMs, price = h.price ?? px.price;
    if (deps.store.addRow({ atMs, session, status: "held", reason: h.reason, symbol: SYMBOL, price, events: [ev], title: alertTitle(SYMBOL, [ev], atMs), body: alertBody([ev], price, atMs), push: { delivery: "held", line: "Held back, so not pushed." }, source })) held++;
  }
  const kept = plan.filter((l) => l.kept).map((l) => `${levelNameOf(l.key)} ${levelPx(l.price)}`);
  const keptNote = kept.length ? ` Kept at the price it was crossed at while its hold or close back is open: ${kept.join(", ")}.` : "";
  const note = (!lv.current ? `Levels not watched: ${lv.reason ?? "the option data is not from this session"}.` : `Watching ${watched.filter((w) => w.picked).length} of ${watched.length} levels.`) + keptNote;
  return { atMs: nowMs, ran: true, note, sent, held, levelsWatched: watched.length };
}

// ── The live loop ───────────────────────────────────────────────────────────

let timer: NodeJS.Timeout | null = null;
let ticking = false;
let last: TickReport | null = null;
let lastError: string | null = null;

export function loopStatus(): { running: boolean; last: TickReport | null; lastError: string | null } {
  return { running: !!timer, last, lastError };
}

/** The Signals card's levels from the 0DTE option map, cached for LEVELS_EVERY_MS (a failed read is asked again after a minute). */
export function liveLevelReader(): (nowMs: number) => Promise<AlertLevelRead> {
  let cache: { at: number; read: AlertLevelRead } | null = null;
  return async (nowMs) => {
    const ttl = cache && cache.read.current ? LEVELS_EVERY_MS : TICK_MS;
    if (cache && nowMs - cache.at < ttl) return cache.read;
    let read: AlertLevelRead;
    try {
      const { buildOdteForward } = await import("./odteForward");
      const { composeOdteMap } = await import("../shared/odteMap");
      const fwd = await buildOdteForward("$SPX", nowMs);
      if (fwd.status !== 200) read = { levels: [], current: false, expiry: null, asOfMs: null, reason: String((fwd.body as any)?.reason ?? (fwd.body as any)?.message ?? "the option map is unavailable").slice(0, 120) };
      else {
        const body: any = fwd.body;
        const map = composeOdteMap(body, { edition: editionFromEnv() as any });
        const lm = map.landmarks;
        const pick: Array<[AlertLevelKey, number | null | undefined]> = [
          ["ceiling", lm.wallAbove], ["floor", lm.magnetBelow], ["turningPoint", lm.flip], ["magnet", lm.pin],
          ["callWall", body?.levels?.callWall], ["putWall", body?.levels?.putWall],
        ];
        const levels = pick.filter((p): p is [AlertLevelKey, number] => typeof p[1] === "number" && Number.isFinite(p[1]) && p[1] > 0).map(([key, price]) => ({ key, price }));
        const current = map.dataState === "ok" && body?.session?.state === "intraday";
        read = { levels, current, expiry: map.expiry ?? null, asOfMs: map.chainAsOfMs ?? null, reason: current ? null : (map.reason ?? `the option map is ${map.dataState}`) };
      }
    } catch (e: any) {
      read = { levels: [], current: false, expiry: null, asOfMs: null, reason: String(e?.message ?? e).slice(0, 120) };
    }
    cache = { at: nowMs, read };
    return read;
  };
}

/** The SPX quote with its own time; a stale quote or one without a time is not a sample. */
export async function livePriceRead(): Promise<AlertPriceRead> {
  try {
    const { getQuotes } = await import("./schwab");
    const q = (await getQuotes(["$SPX"])).find((x) => x.symbol === "$SPX" || x.symbol === "$SPX.X") ?? null;
    if (!q || q.last == null || !Number.isFinite(q.last)) return { price: null, atMs: null, reason: "Schwab returned no SPX quote" };
    if (q.stale === true) return { price: null, atMs: null, reason: "the SPX quote is stale" };
    const at = q.quoteTimeMs ?? q.lastTradeTimeMs ?? null;
    if (at == null) return { price: null, atMs: null, reason: "the SPX quote carries no time" };
    return { price: q.last, atMs: at, reason: null };
  } catch (e: any) {
    return { price: null, atMs: null, reason: String(e?.message ?? e).slice(0, 120) };
  }
}

export function startLevelAlertLoop(depsFactory: () => Promise<LoopDeps>): void {
  if (timer) return;
  if (editionFromEnv() === "demo") return;
  let deps: LoopDeps | null = null;
  const run = async () => {
    if (ticking) return;
    ticking = true;
    try {
      if (!deps) { deps = await depsFactory(); recoverQueued(deps, Date.now()); }
      last = await alertTick(deps, Date.now());
      lastError = null;
      if (last.ran && Math.random() < 0.02) deps.store.prune(Date.now());
    } catch (e: any) {
      lastError = String(e?.message ?? e).slice(0, 120);
    } finally {
      ticking = false;
    }
  };
  timer = setInterval(() => { void run(); }, TICK_MS);
  (timer as any).unref?.();
  setTimeout(() => { void run(); }, 30_000).unref?.();
}
