// shared/activeFlowAssemble.ts
//
// Turns the raw reads behind the Chart tab's Active Flow section into its reply (shared/activeFlow.ts types). Pure:
// the server (server/activeFlow.ts) passes what it read from SQLite, the follow-through tracker, Schwab and FINRA;
// the sample edition (server/activeFlowSample.ts) and the tests pass fixtures. Every state is decided here, once.
import { etDate, sessionCloseMs } from "./exchangeCalendar";
import { fullDate } from "./fullDate";
import {
  darkPoolLevels, offExDaily, expiryNote, markOf, pnlPct, pnlProven, pnlWhy, printSide, readOi, sortWhales, whaleStatus,
  DARK_WINDOW_DAYS, WINDOW_DAYS,
  type ActiveFlowResponse, type AlertRow, type DarkDay, type DarkPoolView, type DarkWeekly, type OiRecord, type OptType,
  type WhaleRow,
} from "./activeFlow";
import { assembleStructures, type RawRead, type RawStep } from "./structures";
export type { RawRead, RawStep } from "./structures";

export interface RawAlert { id: number | string; occ: string; type: OptType; strike: number; expiration: string; detectedAt: number; premium: number; tag: string; reason: string }
export interface RawFollow {
  occ: string; type: OptType; strike: number; expiration: string; status: string;
  entry: { premium: number; volume: number; openInterest: number; detectedAt: number; avgTraded?: number | null };
  live: { bid?: number | null; ask?: number | null; last?: number | null; lastAt?: number | null; quoteAt?: number | null; volume?: number; volumeDay?: string; lastUpdateAt?: number };
}

export interface AssembleInput {
  symbol: string;
  nowMs: number;
  sessionOpen: boolean;
  sample?: boolean;
  whales: {
    state: "ok" | "not_read" | "not_scanned";
    /** Short class for the face ("database read failed"). */
    reason?: string | null;
    /** Raw detail for Details, capped. */
    detail?: string | null;
    gate?: string | null;
    scanner?: string | null;
    alerts: RawAlert[];
    /** The alert read hit its cap (ALERT_READ_CAP): the newest were read, older ones were not. */
    capped?: boolean;
    follows: RawFollow[];
    /** Posted open interest per contract (spaces removed from the OCC symbol); null when the read failed. */
    oi: Map<string, OiRecord[]> | null;
  };
  /**
   * The structures reader's rows (shared/structures.ts): five-minute steps, per-read rows, each step's contract history
   * for the burst multiple, and each leg's posted open interest by session (null when that read failed).
   */
  structures: {
    state: "ok" | "not_read"; reason?: string | null; detail?: string | null; stepsRead: number; readsRead: number;
    steps: RawStep[]; reads: RawRead[]; history?: Map<string, Array<{ step: number; vol: number }>>; posted: Map<string, OiRecord[]> | null;
  };
  dark: {
    /** False for an index (no share volume): the block says why and reads nothing. */
    applicable: boolean;
    reason?: string | null;
    detail?: string | null;
    /** FINRA daily off-exchange volume per day; null when the stored files could not be read. */
    offEx: { days: Array<{ day: string; totalVol: number }>; through: string | null; filesOk: number; lastError: string | null } | null;
    /** Schwab daily bars by ET day; null when Schwab did not answer. */
    bars: Array<{ day: string; high: number; low: number; close: number; volume: number | null }> | null;
    barsReason?: string | null;
    expected: string;
    weekly: DarkWeekly;
  };
}

const norm = (occ: string) => String(occ ?? "").replace(/\s+/g, "");
/**
 * Expired: the date has passed, or it is expiry day and the session has closed (4 PM ET, 1 PM on a half day). Before
 * this second test a contract stayed in the live lists until midnight of its expiry day (owner review, R-C7).
 */
export function isExpired(expiry: string, today: string, nowMs: number): boolean {
  if (expiry < today) return true;
  if (expiry !== today) return false;
  const close = sessionCloseMs(today);
  return close != null && nowMs >= close;
}
const isTerminalExpired = (status: string, expiry: string, today: string, nowMs: number) => status === "EXPIRED" || isExpired(expiry, today, nowMs);

export function assembleActiveFlow(x: AssembleInput): ActiveFlowResponse {
  const today = etDate(x.nowMs);
  const cutoff = x.nowMs - WINDOW_DAYS * 86_400_000;

  // ── Whales ──
  const w = x.whales;
  let whaleState: ActiveFlowResponse["whales"]["state"] = w.state === "ok" ? "ok" : w.state;
  let whaleReason = w.reason ?? null;
  const followByOcc = new Map(w.follows.map((f) => [norm(f.occ), f]));
  const dayVolumeOf = (f: RawFollow | undefined, day: string): number | null => {
    if (!f) return null;
    const live = f.live.volumeDay === day && Number.isFinite(f.live.volume) ? Number(f.live.volume) : 0;
    const v = Math.max(Number(f.entry.volume) || 0, live);
    return v > 0 ? v : null;
  };
  const oiFor = (occ: string, day: string, dayVolume: number | null, scanOi: number | null) =>
    w.oi == null
      ? { ...readOi({ whaleDay: day, today, dayVolume: 0, records: [] }), state: "not_read" as const }
      : readOi({ whaleDay: day, today, dayVolume, records: w.oi.get(norm(occ)) ?? [], scanOi });

  const allAlerts: AlertRow[] = w.state !== "ok" ? [] : w.alerts
    .filter((a) => a.detectedAt >= cutoff)
    .sort((a, b) => b.detectedAt - a.detectedAt)
    .map((a) => {
      const day = etDate(a.detectedAt);
      const f = followByOcc.get(norm(a.occ));
      const side = printSide(a.tag, a.reason);
      const fDay = f ? etDate(f.entry.detectedAt) : null;
      return {
        id: a.id, occ: a.occ, type: a.type, strike: a.strike, expiry: a.expiration, detectedAt: a.detectedAt, premium: a.premium,
        side: side.side, sidePct: side.pct, sideN: side.n, sideBasis: side.basis,
        oi: oiFor(a.occ, day, fDay === day ? dayVolumeOf(f, day) : null, fDay === day ? f!.entry.openInterest : null),
        expired: isExpired(a.expiration, today, x.nowMs),
      };
    });
  // Live alerts only; an alert on a contract that expired before today sits in the expired group (R-C7).
  const alerts = allAlerts.filter((a) => !a.expired);
  const expiredAlerts = allAlerts.filter((a) => a.expired);

  // The first alert of each contract carries the side the whale passed the gate on.
  const firstAlert = new Map<string, RawAlert>();
  for (const a of w.alerts.slice().sort((p, q) => p.detectedAt - q.detectedAt)) if (!firstAlert.has(norm(a.occ))) firstAlert.set(norm(a.occ), a);

  // Structures first: a closed whale paired as a roll (open interest fell on it and rose on another) is told apart.
  const st = x.structures;
  const structures = assembleStructures({ symbol: x.symbol, nowMs: x.nowMs, windowDays: WINDOW_DAYS, sample: x.sample, ...st });
  const rollTo = new Map<string, { type: OptType; strike: number; expiry: string }>();
  for (const s of structures.rows) {
    if (s.kind !== "roll" || !s.roll) continue;
    const to = s.legs.find((l) => l.occ === s.roll!.to);
    if (to) rollTo.set(norm(s.roll.from), { type: to.type, strike: to.strike, expiry: to.expiry });
  }

  const inWindow = w.state !== "ok" ? [] : w.follows.filter((f) => f.entry.detectedAt >= cutoff);
  const toRow = (f: RawFollow): WhaleRow => {
      const day = etDate(f.entry.detectedAt);
      const dayVolume = dayVolumeOf(f, day);
      const a = firstAlert.get(norm(f.occ));
      const side = a ? printSide(a.tag, a.reason) : { side: "noquote" as const, pct: null, n: null, basis: "none" as const };
      const oi = oiFor(f.occ, day, dayVolume, f.entry.openInterest);
      const entry = Number.isFinite(f.entry.avgTraded as number) && (f.entry.avgTraded as number) > 0 ? (f.entry.avgTraded as number)
        : f.entry.volume > 0 ? f.entry.premium / (f.entry.volume * 100) : null;
      const mark = markOf(f.live, x.nowMs, x.sessionOpen);
      const proven = pnlProven(side.side, oi);
      const status = whaleStatus(oi);
      return {
        occ: f.occ, type: f.type, strike: f.strike, expiry: f.expiration, day, detectedAt: f.entry.detectedAt, premium: f.entry.premium,
        dayVolume: dayVolume ?? 0, entry, mark, side: side.side, sidePct: side.pct, sideN: side.n, sideBasis: side.basis, oi, status,
        pnl: proven ? pnlPct(side.side, entry, mark.value) : null, proven, why: pnlWhy(side.side, oi),
        expiryNote: expiryNote(f.expiration, today, x.nowMs), rolledTo: status === "closed" ? rollTo.get(norm(f.occ)) ?? null : null,
      };
  };
  const rows: WhaleRow[] = inWindow.filter((f) => !isTerminalExpired(f.status, f.expiration, today, x.nowMs)).map(toRow);
  const expiredWhales: WhaleRow[] = inWindow.filter((f) => isTerminalExpired(f.status, f.expiration, today, x.nowMs)).map(toRow);
  if (whaleState === "ok" && alerts.length === 0 && rows.length === 0) whaleState = "none";
  if (whaleState === "not_scanned" && !whaleReason) whaleReason = "not on the whale scan list";


  // ── Dark pool ──
  const d = x.dark;
  const darkBase: DarkPoolView = { state: "not_read", reason: null, detail: d.detail ?? null, levels: [], through: d.offEx?.through ?? null, expected: d.expected, daysUsed: 0, windowDays: DARK_WINDOW_DAYS, lastShare: null, weekly: d.weekly };
  let dark: DarkPoolView;
  if (!d.applicable) dark = { ...darkBase, state: "not_applicable", reason: d.reason ?? "an index has no share volume" };
  else if (!d.offEx) dark = { ...darkBase, reason: d.reason ?? "stored FINRA files not read" };
  else if (!d.offEx.filesOk) dark = { ...darkBase, reason: "FINRA files not read yet", detail: d.offEx.lastError ?? darkBase.detail };
  else if (!d.offEx.days.length || d.offEx.days.every((o) => !(o.totalVol > 0))) dark = { ...darkBase, state: "none", reason: "no off-exchange volume listed" };
  else if (!d.bars || !d.bars.length) dark = { ...darkBase, reason: "Schwab daily bars not read", detail: d.barsReason ?? darkBase.detail };
  else {
    const bars = new Map(d.bars.map((b) => [b.day, b]));
    const days: DarkDay[] = d.offEx.days.flatMap((o): DarkDay[] => { const b = bars.get(o.day); return b ? [{ day: o.day, offExVolume: o.totalVol, high: b.high, low: b.low, close: b.close, volume: b.volume }] : []; });
    const levels = darkPoolLevels(days);
    const last = days[days.length - 1];
    const lastShare = last && last.volume && last.volume > 0 ? last.offExVolume / last.volume : null;
    const lagged = !!d.offEx.through && d.offEx.through < d.expected;
    dark = {
      ...darkBase, levels, daily: offExDaily(days), daysUsed: days.length, from: days.length ? days.map((x) => x.day).sort()[0] : null, lastShare, lastDay: last?.day ?? null, lastOffEx: last?.offExVolume ?? null, lastVolume: last?.volume ?? null,
      state: !levels.length ? "not_read" : lagged ? "lagged" : "ok",
      reason: !levels.length ? "no day had both a FINRA total and a Schwab bar" : lagged ? `newest file ${fullDate(d.offEx.through!)}, ${fullDate(d.expected)} not read yet` : null,
      detail: lagged ? (d.offEx.lastError ?? darkBase.detail) : darkBase.detail,
    };
  }

  return {
    symbol: x.symbol, readAtMs: x.nowMs, sample: x.sample || undefined, sessionOpen: x.sessionOpen, windowDays: WINDOW_DAYS,
    whales: { state: whaleState, reason: whaleReason, detail: w.detail ?? null, gate: w.gate ?? null, alerts, rows: sortWhales(rows), scanner: w.scanner ?? null, capped: !!w.capped,
      expired: { alerts: expiredAlerts, whales: expiredWhales.sort((a, b) => b.expiry.localeCompare(a.expiry) || b.premium - a.premium) } },
    structures,
    darkPool: dark,
  };
}
