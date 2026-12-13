// shared/activeFlowAssemble.ts
//
// Turns the raw reads behind the Chart tab's Active Flow section into its reply (shared/activeFlow.ts types). Pure:
// the server (server/activeFlow.ts) passes what it read from SQLite, the follow-through tracker, Schwab and FINRA;
// the sample edition (server/activeFlowSample.ts) and the tests pass fixtures. Every state is decided here, once.
import { etDate } from "./exchangeCalendar";
import { fullDate } from "./fullDate";
import { quoteSide } from "./contractBuild";
import {
  darkPoolLevels, markOf, pairSpreads, pnlPct, pnlProven, pnlWhy, printSide, readOi, sortWhales, spreadOi, spreadOnFace, whaleStatus,
  DARK_WINDOW_DAYS, SPREAD_MIN_CONTRACTS, WINDOW_DAYS,
  type ActiveFlowResponse, type AlertRow, type DarkDay, type DarkPoolView, type DarkWeekly, type OiRecord, type OptType,
  type SpreadPrint, type SpreadRow, type WhaleRow,
} from "./activeFlow";

export interface RawAlert { id: number | string; occ: string; type: OptType; strike: number; expiration: string; detectedAt: number; premium: number; tag: string; reason: string }
export interface RawFollow {
  occ: string; type: OptType; strike: number; expiration: string; status: string;
  entry: { premium: number; volume: number; openInterest: number; detectedAt: number; avgTraded?: number | null };
  live: { bid?: number | null; ask?: number | null; last?: number | null; lastAt?: number | null; quoteAt?: number | null; volume?: number; volumeDay?: string; lastUpdateAt?: number };
}
export interface RawStep { occ: string; step: number; expiry: string; strike: number; side: OptType; vol: number; last: number | null; bid: number | null; ask: number | null; trade_ms: number | null }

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
  /** stepsRead: distinct five-minute steps read for the ticker in the window. posted: each leg's posted open interest by session (spaces removed from the OCC symbol); null when that read failed. */
  spreads: { state: "ok" | "not_read"; reason?: string | null; detail?: string | null; stepsRead: number; steps: RawStep[]; posted: Map<string, OiRecord[]> | null };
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
const isTerminalExpired = (status: string, expiry: string, today: string) => status === "EXPIRED" || expiry < today;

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

  const alerts: AlertRow[] = w.state !== "ok" ? [] : w.alerts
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
      };
    });

  // The first alert of each contract carries the side the whale passed the gate on.
  const firstAlert = new Map<string, RawAlert>();
  for (const a of w.alerts.slice().sort((p, q) => p.detectedAt - q.detectedAt)) if (!firstAlert.has(norm(a.occ))) firstAlert.set(norm(a.occ), a);

  const rows: WhaleRow[] = w.state !== "ok" ? [] : w.follows
    .filter((f) => f.entry.detectedAt >= cutoff && !isTerminalExpired(f.status, f.expiration, today))
    .map((f) => {
      const day = etDate(f.entry.detectedAt);
      const dayVolume = dayVolumeOf(f, day);
      const a = firstAlert.get(norm(f.occ));
      const side = a ? printSide(a.tag, a.reason) : { side: "unknown" as const, pct: null, n: null, basis: "none" as const };
      const oi = oiFor(f.occ, day, dayVolume, f.entry.openInterest);
      const entry = Number.isFinite(f.entry.avgTraded as number) && (f.entry.avgTraded as number) > 0 ? (f.entry.avgTraded as number)
        : f.entry.volume > 0 ? f.entry.premium / (f.entry.volume * 100) : null;
      const mark = markOf(f.live, x.nowMs, x.sessionOpen);
      const proven = pnlProven(side.side, oi);
      return {
        occ: f.occ, type: f.type, strike: f.strike, expiry: f.expiration, day, detectedAt: f.entry.detectedAt, premium: f.entry.premium,
        dayVolume: dayVolume ?? 0, entry, mark, side: side.side, sidePct: side.pct, sideN: side.n, sideBasis: side.basis, oi, status: whaleStatus(oi),
        pnl: proven ? pnlPct(side.side, entry, mark.value) : null, proven, why: pnlWhy(side.side, oi),
      };
    });
  if (whaleState === "ok" && alerts.length === 0 && rows.length === 0) whaleState = "none";
  if (whaleState === "not_scanned" && !whaleReason) whaleReason = "not on the whale scan list";

  // ── Spreads ──
  const sp = x.spreads;
  let spreadRows: SpreadRow[] = [];
  let spreadState: ActiveFlowResponse["spreads"]["state"] = sp.state === "not_read" ? "not_read" : "ok";
  let spreadReason = sp.reason ?? null;
  if (spreadState === "ok" && sp.stepsRead === 0) { spreadState = "not_read"; spreadReason = `no chain read for ${x.symbol} in the last ${WINDOW_DAYS} days`; }
  if (spreadState === "ok" && sp.posted == null) { spreadState = "not_read"; spreadReason = "open interest read failed"; }
  if (spreadState === "ok") {
    const prints: SpreadPrint[] = sp.steps
      .filter((s) => s.expiry >= today && s.vol >= SPREAD_MIN_CONTRACTS)
      .map((s) => ({ occ: s.occ, symbol: x.symbol, expiry: s.expiry, type: s.side, strike: s.strike, step: s.step, tradeMs: s.trade_ms, contracts: s.vol, price: s.last, side: quoteSide({ bid: s.bid, ask: s.ask, last: s.last }) }));
    spreadRows = pairSpreads(prints).map((s) => {
      const day = etDate(s.tradeMs);
      return { ...s, ...spreadOi(day, today, sp.posted!.get(norm(s.lower.occ)) ?? [], sp.posted!.get(norm(s.upper.occ)) ?? []) };
    }).slice(0, 40);
    // Open ones first (both legs rose, then pending), newest first; the rest stay for Details.
    const rank = (r: SpreadRow) => (r.oiState === "rose" ? 0 : r.oiState === "pending" ? 1 : 2);
    spreadRows.sort((a, b) => rank(a) - rank(b) || b.tradeMs - a.tradeMs);
    if (!spreadRows.some(spreadOnFace)) spreadState = "none";
  }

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
      ...darkBase, levels, daysUsed: days.length, lastShare, lastDay: last?.day ?? null, lastOffEx: last?.offExVolume ?? null, lastVolume: last?.volume ?? null,
      state: !levels.length ? "not_read" : lagged ? "lagged" : "ok",
      reason: !levels.length ? "no day had both a FINRA total and a Schwab bar" : lagged ? `newest file ${fullDate(d.offEx.through!)}, ${fullDate(d.expected)} not read yet` : null,
      detail: lagged ? (d.offEx.lastError ?? darkBase.detail) : darkBase.detail,
    };
  }

  return {
    symbol: x.symbol, readAtMs: x.nowMs, sample: x.sample || undefined, sessionOpen: x.sessionOpen, windowDays: WINDOW_DAYS,
    whales: { state: whaleState, reason: whaleReason, detail: w.detail ?? null, gate: w.gate ?? null, alerts, rows: sortWhales(rows), scanner: w.scanner ?? null, capped: !!w.capped },
    spreads: { state: spreadState, reason: spreadReason, detail: sp.detail ?? null, rows: spreadRows, stepsRead: sp.stepsRead },
    darkPool: dark,
  };
}
