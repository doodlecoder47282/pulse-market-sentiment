// shared/activeFlowAssemble.ts
//
// Turns the raw reads behind the Chart tab's Active Flow section into its reply (shared/activeFlow.ts types). Pure:
// the server (server/activeFlow.ts) passes what it read from SQLite, the follow-through tracker, Schwab and FINRA;
// the sample edition (server/activeFlowSample.ts) and the tests pass fixtures. Every state is decided here, once.
import { etDate, nextTradingDay } from "./exchangeCalendar";
import { quoteSide } from "./contractBuild";
import {
  darkPoolLevels, markOf, pairSpreads, pnlPct, pnlProven, pnlWhy, printSide, readOi, sortWhales, whaleStatus,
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
export interface RawOiNext { day: string; prevDay: string; prevOi: number | null; oi: number }

export interface AssembleInput {
  symbol: string;
  nowMs: number;
  sessionOpen: boolean;
  sample?: boolean;
  whales: {
    state: "ok" | "not_read" | "not_scanned";
    reason?: string | null;
    gate?: string | null;
    scanner?: string | null;
    alerts: RawAlert[];
    follows: RawFollow[];
    /** Posted open interest per contract (spaces removed from the OCC symbol); null when the read failed. */
    oi: Map<string, OiRecord[]> | null;
  };
  spreads: { state: "ok" | "not_read"; reason?: string | null; stepsRead: number; steps: RawStep[]; oiNext: Map<string, RawOiNext> | null };
  dark: {
    /** False for an index (no share volume): the block says why and reads nothing. */
    applicable: boolean;
    reason?: string | null;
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
        side: side.side, sidePct: side.pct, sideBasis: side.basis,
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
      const side = a ? printSide(a.tag, a.reason) : { side: "unknown" as const, pct: null };
      const oi = oiFor(f.occ, day, dayVolume, f.entry.openInterest);
      const entry = Number.isFinite(f.entry.avgTraded as number) && (f.entry.avgTraded as number) > 0 ? (f.entry.avgTraded as number)
        : f.entry.volume > 0 ? f.entry.premium / (f.entry.volume * 100) : null;
      const mark = markOf(f.live, x.nowMs, x.sessionOpen);
      const proven = pnlProven(side.side, oi);
      return {
        occ: f.occ, type: f.type, strike: f.strike, expiry: f.expiration, day, detectedAt: f.entry.detectedAt, premium: f.entry.premium,
        dayVolume: dayVolume ?? 0, entry, mark, side: side.side, sidePct: side.pct, oi, status: whaleStatus(oi),
        pnl: proven ? pnlPct(side.side, entry, mark.value) : null, proven, why: pnlWhy(side.side, oi),
      };
    });
  if (whaleState === "ok" && alerts.length === 0 && rows.length === 0) whaleState = "none";
  if (whaleState === "not_scanned" && !whaleReason) whaleReason = `${x.symbol} is not on the whale scan list`;

  // ── Spreads ──
  const sp = x.spreads;
  let spreadRows: SpreadRow[] = [];
  let spreadState: ActiveFlowResponse["spreads"]["state"] = sp.state === "not_read" ? "not_read" : "ok";
  let spreadReason = sp.reason ?? null;
  if (spreadState === "ok" && sp.stepsRead === 0) { spreadState = "not_read"; spreadReason = `the terminal has not read ${x.symbol}'s option chain in the last ${WINDOW_DAYS} days`; }
  if (spreadState === "ok") {
    const prints: SpreadPrint[] = sp.steps
      .filter((s) => s.expiry >= today && s.vol >= SPREAD_MIN_CONTRACTS)
      .map((s) => ({ occ: s.occ, symbol: x.symbol, expiry: s.expiry, type: s.side, strike: s.strike, step: s.step, tradeMs: s.trade_ms, contracts: s.vol, price: s.last, side: quoteSide({ bid: s.bid, ask: s.ask, last: s.last }) }));
    spreadRows = pairSpreads(prints).map((s) => {
      const day = etDate(s.minuteMs);
      const leg = (occ: string) => { const r = sp.oiNext?.get(norm(occ)); return r && r.prevDay === day ? r : null; };
      const lo = leg(s.lower.occ), hi = leg(s.upper.occ);
      const rose = (r: RawOiNext | null) => (r && r.prevOi != null ? r.oi - r.prevOi > 0 : null);
      let oiState: SpreadRow["oiState"];
      if (lo && hi) oiState = rose(lo) === true && rose(hi) === true ? "rose" : "mixed";
      else oiState = today <= nextTradingDay(day) ? "pending" : "not_tracked";
      return { ...s, oiLower: lo?.oi ?? null, oiUpper: hi?.oi ?? null, oiState };
    }).slice(0, 25);
    if (!spreadRows.length) spreadState = "none";
  }

  // ── Dark pool ──
  const d = x.dark;
  const darkBase: DarkPoolView = { state: "not_read", reason: null, levels: [], through: d.offEx?.through ?? null, expected: d.expected, daysUsed: 0, windowDays: DARK_WINDOW_DAYS, lastShare: null, weekly: d.weekly };
  let dark: DarkPoolView;
  if (!d.applicable) dark = { ...darkBase, state: "not_applicable", reason: d.reason ?? `${x.symbol} is an index: it has no share volume, and FINRA reports stocks and funds only` };
  else if (!d.offEx) dark = { ...darkBase, reason: d.reason ?? "the stored FINRA files could not be read" };
  else if (!d.offEx.filesOk) dark = { ...darkBase, reason: `no FINRA daily file has been read yet${d.offEx.lastError ? ` (${d.offEx.lastError})` : ""}` };
  else if (!d.offEx.days.length) dark = { ...darkBase, reason: `FINRA's files in the window list no off-exchange volume for ${x.symbol}` };
  else if (!d.bars || !d.bars.length) dark = { ...darkBase, reason: `Schwab daily bars not read${d.barsReason ? ` (${d.barsReason})` : ""}, so no price to set the levels at` };
  else {
    const bars = new Map(d.bars.map((b) => [b.day, b]));
    const days: DarkDay[] = d.offEx.days.flatMap((o): DarkDay[] => { const b = bars.get(o.day); return b ? [{ day: o.day, offExVolume: o.totalVol, high: b.high, low: b.low, close: b.close, volume: b.volume }] : []; });
    const levels = darkPoolLevels(days);
    const last = days[days.length - 1];
    const lastShare = last && last.volume && last.volume > 0 ? last.offExVolume / last.volume : null;
    const lagged = !!d.offEx.through && d.offEx.through < d.expected;
    dark = {
      ...darkBase, levels, daysUsed: days.length, lastShare,
      state: !levels.length ? "not_read" : lagged ? "lagged" : "ok",
      reason: !levels.length ? "no trade day had both a FINRA total and a Schwab bar" : lagged ? `the newest FINRA daily file read is ${d.offEx.through}; ${d.expected} should be posted by now${d.offEx.lastError ? ` (${d.offEx.lastError})` : ""}` : null,
    };
  }

  return {
    symbol: x.symbol, readAtMs: x.nowMs, sample: x.sample || undefined, sessionOpen: x.sessionOpen, windowDays: WINDOW_DAYS,
    whales: { state: whaleState, reason: whaleReason, gate: w.gate ?? null, alerts, rows: sortWhales(rows), scanner: w.scanner ?? null },
    spreads: { state: spreadState, reason: spreadReason, rows: spreadRows, stepsRead: sp.stepsRead },
    darkPool: dark,
  };
}
