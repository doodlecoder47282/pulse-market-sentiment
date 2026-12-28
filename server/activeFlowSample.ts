// server/activeFlowSample.ts
//
// The sample edition's Active Flow (BATCAVE_EDITION=demo), so the Chart tab's section renders in CI on any ticker. The
// inputs are written here around the sample market's own price (server/demoMarket.ts daily bars) and go through the
// same assembler as the live server (shared/activeFlowAssemble.ts), so the fixtures exercise the real rules: %LEFT,
// OI pending, the proven-side P&L, the structures reader (each kind, a near miss and Details-only rows) and the dark pool inference.
// Labelled as sample everywhere. No database or network.
//
// ?demoState= picks a state: sample (every row kind), none, not_read, not_scanned, pending, stale.
import { etDate, etWallToEpochMs, isTradingDay, nextTradingDay, prevTradingDay } from "./exchangeCalendar";
import { demoPriceHistory } from "./demoMarket";
import { fullDate } from "../shared/fullDate";
import { barDay, gateShort, expectedFinraDay, isIndexSymbol, type ActiveFlowResponse, type OiRecord, type DarkWeekly } from "../shared/activeFlow";
import { assembleActiveFlow, type AssembleInput, type RawAlert, type RawFollow, type RawRead, type RawStep } from "../shared/activeFlowAssemble";
import { isRegularSessionOpen } from "../shared/exchangeCalendar";

export const SAMPLE_STATES = ["sample", "none", "not_read", "not_scanned", "pending", "stale"] as const;
export type SampleState = (typeof SAMPLE_STATES)[number];

const SAMPLE_GATE = "an estimated $2.5 million or more traded in it today; today's volume at least 15 times the contracts already open (or none were open before today); 1 to 3 calendar days to expiry; and the trading seen today was mostly on the ask side (sample edition)";
const NOT_CONNECTED: DarkWeekly = { state: "not_connected", reason: "no FINRA API key is set on the server (FINRA_API_CLIENT_ID and FINRA_API_CLIENT_SECRET); nothing was called", weekOf: null, atsShares: null, otcShares: null, atsShare: null, tier: null };

function hash(s: string): number { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; }

const at = (day: string, hh: number, mm: number) => etWallToEpochMs(day, hh * 60 + mm);
const occOf = (sym: string, exp: string, type: "C" | "P", strike: number) => `${sym.padEnd(6, " ")}${exp.slice(2, 4)}${exp.slice(5, 7)}${exp.slice(8, 10)}${type}${String(Math.round(strike * 1000)).padStart(8, "0")}`;

export function sampleActiveFlow(rawSymbol: string, state: SampleState = "sample", nowMs: number = Date.now()): ActiveFlowResponse {
  const symbol = rawSymbol.replace(/^[$^]/, "").toUpperCase();
  const today = etDate(nowMs);
  // The latest session whose posted open interest has been read (today once the session has opened), and the two
  // sessions before it: a whale flagged on w2 has its next-session figure on w1 and its latest on lastSession.
  const lastSession = isTradingDay(today) && nowMs >= at(today, 9, 30) ? today : prevTradingDay(today);
  const w1 = prevTradingDay(lastSession);
  const w2 = prevTradingDay(w1);
  const exp1 = nextTradingDay(today), exp2 = nextTradingDay(exp1), exp3 = nextTradingDay(exp2);

  // The sample market's own daily bars: the strikes sit around its price and the dark pool levels at its days.
  let bars: Array<{ day: string; high: number; low: number; close: number; volume: number | null }> = [];
  try {
    const h = demoPriceHistory({ symbol: rawSymbol.startsWith("$") ? rawSymbol : symbol, periodType: "month", period: 2, frequencyType: "daily", frequency: 1 }, nowMs);
    bars = (h?.candles ?? []).map((c: any) => ({ day: barDay(c.datetime), high: c.high, low: c.low, close: c.close, volume: c.volume ?? null }));
  } catch { bars = []; }
  const spot = bars.length ? bars[bars.length - 1].close : 100;
  // Strikes in whole steps of about half a percent from the money, so no two sample strikes coincide.
  const step = spot >= 500 ? 5 : spot >= 100 ? 1 : 0.5;
  const unit = Math.max(1, Math.round((spot * 0.005) / step)) * step;
  const atm = Math.round(spot / step) * step;
  const k = (off: number) => Math.round((atm + Math.round(off / 0.005) * unit) * 100) / 100;

  const sessionOpen = state === "stale" ? true : isRegularSessionOpen(nowMs);
  const quoteAt = state === "stale" ? nowMs - 42 * 60_000 : nowMs - 40_000;

  // ── Whales: one of each kind ──
  type W = { type: "C" | "P"; strike: number; exp: string; day: string; hh: number; mm: number; premium: number; vol: number; avg: number; tag: string; reason: string; oi: OiRecord[]; scanOi: number; bid: number | null; ask: number | null; last: number | null };
  const ws: W[] = [
    // Open, proven ask side: opened 8,600 of 10,000, 72% left; mid quoted. P&L shown.
    { type: "C", strike: k(0.01), exp: exp1, day: w2, hh: 15, mm: 8, premium: 4_310_000, vol: 10_000, avg: 4.31, tag: "AT_ASK", reason: "$4.31M premium (at observed prices) • ask side: 82% of 9,850 attributed contracts printed at the ask (sample)", oi: [{ day: w2, oi: 1_200 }, { day: w1, oi: 9_800 }, { day: lastSession, oi: 7_400 }], scanOi: 1_200, bid: 5.1, ask: 5.3, last: 5.2 },
    // Open, print side mid: P&L "—" (side not proven); no two-sided quote, so the mark is the last trade "~".
    { type: "P", strike: k(-0.015), exp: exp2, day: w2, hh: 11, mm: 2, premium: 3_050_000, vol: 8_000, avg: 3.81, tag: "MID", reason: "$3.05M premium (at observed prices) • ask side: 50% of 7,700 attributed contracts printed at the ask (sample)", oi: [{ day: w2, oi: 2_100 }, { day: w1, oi: 9_400 }, { day: lastSession, oi: 5_020 }], scanOi: 2_100, bid: null, ask: null, last: 3.42 },
    // OI pending: flagged in the latest session, the next session's figure not posted yet.
    { type: "P", strike: k(-0.02), exp: exp1, day: lastSession, hh: 14, mm: 31, premium: 2_640_000, vol: 6_200, avg: 4.26, tag: "AT_ASK", reason: "$2.64M premium (at observed prices) • ask side: 91% of 6,020 attributed contracts printed at the ask (sample)", oi: [{ day: lastSession, oi: 640 }], scanOi: 640, bid: 4.0, ask: 4.2, last: 4.1 },
    // No rise: open interest fell the next session, so the volume did not show as new positions.
    { type: "C", strike: k(0.02), exp: exp3, day: w2, hh: 10, mm: 12, premium: 2_520_000, vol: 9_100, avg: 2.77, tag: "AT_ASK", reason: "$2.52M premium (volume x mid, first scan) • AT_ASK last print (sample)", oi: [{ day: w2, oi: 3_000 }, { day: w1, oi: 2_900 }, { day: lastSession, oi: 2_880 }], scanOi: 3_000, bid: 2.1, ask: 2.2, last: 2.15 },
    // Closed: opened 6,000 and open interest is back under the whale-day start (grey).
    { type: "C", strike: k(0.005), exp: exp1, day: w2, hh: 13, mm: 40, premium: 2_700_000, vol: 6_500, avg: 4.15, tag: "AT_ASK", reason: "$2.70M premium (at observed prices) • ask side: 77% of 6,400 attributed contracts printed at the ask (sample)", oi: [{ day: w2, oi: 500 }, { day: w1, oi: 6_500 }, { day: lastSession, oi: 400 }], scanOi: 500, bid: 1.9, ask: 2.0, last: 1.95 },
    // Two more in Details (beyond the five on the face): one open, one more closed. The face holds three open, the
    // pending one and the larger closed one (grey).
    { type: "P", strike: k(-0.03), exp: exp2, day: w1, hh: 9, mm: 48, premium: 2_510_000, vol: 7_300, avg: 3.44, tag: "AT_ASK", reason: "$2.51M premium (at observed prices) • ask side: 68% of 7,000 attributed contracts printed at the ask (sample)", oi: [{ day: w1, oi: 300 }, { day: lastSession, oi: 7_000 }], scanOi: 300, bid: 2.9, ask: 3.0, last: 2.95 },
    { type: "C", strike: k(0.03), exp: exp2, day: w2, hh: 12, mm: 15, premium: 2_500_000, vol: 12_000, avg: 2.08, tag: "AT_ASK", reason: "$2.50M premium (at observed prices) • ask side: 88% of 11,800 attributed contracts printed at the ask (sample)", oi: [{ day: w2, oi: 0 }, { day: w1, oi: 11_100 }, { day: lastSession, oi: 0 }], scanOi: 0, bid: 2.5, ask: 2.6, last: 2.55 },
    // Expired (owner review, Dec 20, 2026, R-C7): flagged on w2 on a contract that expired on w1; out of the live lists,
    // in the Expired group.
    ...(state === "sample" ? [{ type: "P" as const, strike: k(-0.01), exp: w1, day: w2, hh: 10, mm: 41, premium: 2_580_000, vol: 9_400, avg: 2.74, tag: "AT_ASK", reason: "$2.58M premium (at observed prices) • ask side: 79% of 9,100 attributed contracts printed at the ask (sample)", oi: [{ day: w2, oi: 900 }, { day: w1, oi: 9_600 }], scanOi: 900, bid: 0.01, ask: 0.05, last: 0.02 }] : []),
  ];
  const oiMap = new Map<string, OiRecord[]>();
  const follows: RawFollow[] = [];
  const alerts: RawAlert[] = [];
  ws.forEach((x0, i) => {
    let x = x0;
    // The pending state: every whale flagged in the latest session, so no next-session figure can exist yet.
    if (state === "pending") { x = { ...x, day: lastSession, oi: [{ day: lastSession, oi: x.scanOi }] }; }
    const occ = occOf(symbol, x.exp, x.type, x.strike);
    const detectedAt = at(x.day, x.hh, x.mm);
    oiMap.set(occ.replace(/\s+/g, ""), x.oi);
    follows.push({
      occ, type: x.type, strike: x.strike, expiration: x.exp, status: "OPEN",
      entry: { premium: x.premium, volume: x.vol, openInterest: x.scanOi, detectedAt, avgTraded: x.avg },
      live: { bid: x.bid, ask: x.ask, last: x.last, lastAt: quoteAt - 60_000, quoteAt, volume: x.vol, volumeDay: x.day, lastUpdateAt: quoteAt },
    });
    alerts.push({ id: i + 1, occ, type: x.type, strike: x.strike, expiration: x.exp, detectedAt, premium: x.premium, tag: x.tag, reason: x.reason });
    // A re-fire of the first whale, later the same day.
    if (i === 0) alerts.push({ id: 100, occ, type: x.type, strike: x.strike, expiration: x.exp, detectedAt: detectedAt + 47 * 60_000, premium: 2_900_000, tag: x.tag, reason: x.reason });
  });

  // ── Structures (shared/structures.ts): one of each kind the reader names, a near miss and two Details-only rows ──
  // Per-read rows (basis "read") for the latest session, five-minute steps for the sessions before it, as the live
  // server has them since Dec 14, 2026. Each print's contract history gives its burst multiple.
  const occN = (exp: string, type: "C" | "P", strike: number) => occOf(symbol, exp, type, strike).replace(/\s+/g, "");
  const st5 = (t: number) => Math.floor(t / 300_000) * 300_000;
  const deltaOf = (type: "C" | "P", strike: number) => { const c = Math.max(0.03, Math.min(0.97, 0.5 - ((strike - spot) / spot) * 12)); return Math.round((type === "C" ? c : c - 1) * 1000) / 1000; };
  type SP = { exp: string; type: "C" | "P"; off: number; n: number; last: number; bid: number; ask: number; t: number; mult: number };
  const sSteps: RawStep[] = [];
  const sReads: RawRead[] = [];
  const history = new Map<string, Array<{ step: number; vol: number }>>();
  const posted = new Map<string, OiRecord[]>();
  // Prices written for a price near 600, scaled to the sample ticker's own so every vertical's net fits its width.
  const pf = Math.max(0.05, spot / 600);
  const px = (v: number) => Math.max(0.01, Math.round(v * pf * 100) / 100);
  const put = (x0: SP, basis: "read" | "step", readMs: number, oi: OiRecord[]) => {
    const x = { ...x0, last: px(x0.last), bid: px(x0.bid), ask: px(x0.ask) };
    const strike = k(x.off), occ = occN(x.exp, x.type, strike), step = st5(x.t), day = etDate(x.t);
    // The contract's usual step that session, and the burst step itself.
    const usual = Math.max(1, Math.round(x.n / x.mult));
    const h = history.get(`${occ}|${day}`) ?? [];
    for (let i = 1; i <= 6; i++) h.push({ step: step - i * 1_800_000, vol: Math.round(usual * (0.8 + (i % 3) * 0.2)) });
    h.push({ step, vol: x.n + 40 });
    history.set(`${occ}|${day}`, h);
    if (basis === "step") sSteps.push({ occ, step, expiry: x.exp, strike, side: x.type, vol: x.n, last: x.last, bid: x.bid, ask: x.ask, trade_ms: x.t, delta: deltaOf(x.type, strike), spot });
    else sReads.push({ occ, read_ms: readMs, expiry: x.exp, strike, side: x.type, added: x.n, last: x.last, bid: x.bid, ask: x.ask, trade_ms: x.t, delta: deltaOf(x.type, strike), spot });
    const day0 = etDate(x.t);
    posted.set(occ, state === "pending" ? oi.filter((r) => r.day <= day0) : oi);
  };
  // A: a call vertical on w1, the lower strike at the ask, both legs' open interest up the next session (tier A).
  const tA = at(w1, 14, 32) + 12_000;
  put({ exp: exp2, type: "C", off: 0.01, n: 1_200, last: 3.4, bid: 3.3, ask: 3.4, t: tA, mult: 12 }, "step", 0, [{ day: w1, oi: 3_100 }, { day: lastSession, oi: 4_250 }]);
  put({ exp: exp2, type: "C", off: 0.025, n: 1_180, last: 1.55, bid: 1.55, ask: 1.65, t: tA + 900, mult: 11 }, "step", 0, [{ day: w1, oi: 2_000 }, { day: lastSession, oi: 3_160 }]);
  // B: a put vertical in the latest session, both legs in the same chain read, the higher strike at the bid (received).
  const tB = at(lastSession, 11, 7) + 40_000, rB = tB + 2_500;
  put({ exp: exp3, type: "P", off: -0.01, n: 800, last: 2.9, bid: 2.9, ask: 3.0, t: tB, mult: 6 }, "read", rB, [{ day: lastSession, oi: 1_500 }]);
  put({ exp: exp3, type: "P", off: -0.025, n: 760, last: 1.4, bid: 1.3, ask: 1.4, t: tB + 300, mult: 7 }, "read", rB, [{ day: lastSession, oi: 900 }]);
  // Near miss: the same read, sizes too far apart to pair with B's legs.
  put({ exp: exp3, type: "P", off: -0.04, n: 520, last: 0.8, bid: 0.75, ask: 0.8, t: tB + 600, mult: 8 }, "read", rB, [{ day: lastSession, oi: 700 }]);
  // C: a straddle at the money, both legs at the ask in one read (paid).
  const tC = at(lastSession, 13, 18) + 7_000, rC = tC + 1_800;
  put({ exp: exp2, type: "C", off: 0, n: 1_500, last: 4.1, bid: 4.0, ask: 4.1, t: tC, mult: 9 }, "read", rC, [{ day: lastSession, oi: 6_000 }]);
  put({ exp: exp2, type: "P", off: 0, n: 1_480, last: 3.9, bid: 3.8, ask: 3.9, t: tC + 200, mult: 9 }, "read", rC, [{ day: lastSession, oi: 5_400 }]);
  // D: a risk reversal on w1: the out-of-the-money call at the ask, the put at the bid, both legs' open interest up.
  const tD = at(w1, 10, 22) + 3_000;
  put({ exp: exp3, type: "C", off: 0.03, n: 2_000, last: 1.2, bid: 1.15, ask: 1.2, t: tD, mult: 7 }, "step", 0, [{ day: w1, oi: 4_000 }, { day: lastSession, oi: 5_800 }]);
  put({ exp: exp3, type: "P", off: -0.03, n: 1_950, last: 1.35, bid: 1.35, ask: 1.4, t: tD + 1_500, mult: 7 }, "step", 0, [{ day: w1, oi: 3_500 }, { day: lastSession, oi: 5_300 }]);
  // E: a roll on w2, confirmed: the nearer call's open interest fell and the later one's rose, each by most of the size.
  const tE = at(w2, 15, 2) + 20_000;
  put({ exp: exp1, type: "C", off: 0.015, n: 1_000, last: 2.0, bid: 2.0, ask: 2.05, t: tE, mult: 6 }, "step", 0, [{ day: w2, oi: 6_000 }, { day: w1, oi: 5_100 }]);
  put({ exp: exp3, type: "C", off: 0.015, n: 980, last: 3.1, bid: 3.05, ask: 3.1, t: tE + 600, mult: 6 }, "step", 0, [{ day: w2, oi: 1_000 }, { day: w1, oi: 1_950 }]);
  // F: a call vertical on w2 whose legs' open interest both fell (not an opening: Details only).
  const tF = at(w2, 10, 41) + 5_000;
  put({ exp: exp3, type: "C", off: 0.02, n: 2_000, last: 2.6, bid: 2.5, ask: 2.6, t: tF, mult: 8 }, "step", 0, [{ day: w2, oi: 5_000 }, { day: w1, oi: 4_100 }]);
  put({ exp: exp3, type: "C", off: 0.035, n: 1_950, last: 1.1, bid: 1.1, ask: 1.2, t: tF + 400, mult: 8 }, "step", 0, [{ day: w2, oi: 3_300 }, { day: w1, oi: 2_600 }]);
  // G: sides unclear (one leg traded between the bid and ask): grey, Details only.
  const tG = at(lastSession, 14, 51) + 9_000, rG = tG + 2_000;
  put({ exp: exp2, type: "C", off: 0.005, n: 900, last: 3.65, bid: 3.6, ask: 3.7, t: tG, mult: 6 }, "read", rG, [{ day: lastSession, oi: 2_400 }]);
  put({ exp: exp2, type: "C", off: 0.02, n: 880, last: 1.9, bid: 1.9, ask: 2.0, t: tG + 700, mult: 6 }, "read", rG, [{ day: lastSession, oi: 1_700 }]);

  // ── Dark pool: FINRA off-exchange volume (written here), the sample market's own bars ──
  const expected = expectedFinraDay(nowMs);
  const through = state === "stale" ? prevTradingDay(expected) : expected;
  const offDays = bars.filter((b) => b.day <= through).slice(-21).map((b) => {
    const h = hash(`${symbol}|${b.day}`);
    const base = (b.volume && b.volume > 0 ? b.volume : 20_000_000) * (0.36 + (h % 1000) / 4000);
    return { day: b.day, totalVol: Math.round(base * (h % 7 === 0 ? 1.9 : 1)) };
  });

  const input: AssembleInput = {
    symbol, nowMs, sessionOpen, sample: true,
    whales: { state: "ok", reason: null, gate: SAMPLE_GATE, gateShort: gateShort({ premiumFloor: 2_500_000, minDte: 1, maxDte: 3 }, 15), scanner: sessionOpen ? "reading" : "market closed, not reading", alerts, follows, oi: oiMap },
    structures: { state: "ok", reason: null, stepsRead: 312, readsRead: 1_046, steps: sSteps, reads: sReads, history, posted },
    dark: { applicable: !isIndexSymbol(rawSymbol), expected, offEx: { days: offDays, through, filesOk: offDays.length, lastError: state === "stale" ? `FINRA daily file for ${fullDate(expected)}: HTTP 503 (sample)` : null }, bars, weekly: NOT_CONNECTED },
  };
  if (state === "none") { input.whales.alerts = []; input.whales.follows = []; input.structures = { ...input.structures, steps: [], reads: [] }; }
  if (state === "not_read") {
    input.whales = { ...input.whales, state: "not_read", reason: "database read failed", detail: "the whale alert history could not be read from the database (sample)", alerts: [], follows: [] };
    input.structures = { state: "not_read", reason: "database read failed", detail: "the chain-read record could not be read from the database (sample)", stepsRead: 0, readsRead: 0, steps: [], reads: [], posted: null };
    input.dark = { ...input.dark, offEx: null, reason: "stored FINRA files not read", detail: "the stored FINRA files could not be read (sample)" };
  }
  if (state === "not_scanned") {
    input.whales = { ...input.whales, state: "not_scanned", reason: "not on the whale scan list", detail: "sample edition", alerts: [], follows: [] };
    input.structures = { ...input.structures, stepsRead: 0, readsRead: 0, steps: [], reads: [] };
  }
  return assembleActiveFlow(input);
}
