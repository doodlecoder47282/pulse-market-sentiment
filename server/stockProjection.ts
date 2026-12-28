// server/stockProjection.ts
//
// A ticker's projection for the Models tab (build list P1 to P3, docs/MASTER_FIX_LIST.md): the stock's own
// priced bands, its link to the market with the three conditional paths, and its gamma map's levels.
// Composes builders that already exist; the two projections and the daily bars are held by their own caches,
// and the answer is held a minute, so opening a ticker costs what its Chart read already costs.
// Read-only: nothing is saved here (the grade, P9, has its own module when it lands).

import { MAP_LEVEL_WORDS } from "../shared/tickerHeatmap";
import { buildTickerProjection, type TickerProjectionResp } from "./tickerProjection";
import { settledDailyHistory } from "./settledHistory";
import { getOptionChainLadder } from "./schwab";
import { buildThermalHeatmap } from "./thermalHeatmap";
import { etDate, sessionCloseMs, sessionOpenMs } from "../shared/exchangeCalendar";
import { barDay } from "../shared/outlookRecord";
import { tickerSpelling, hasListedOptions } from "../shared/tickerFlow";
import { betaToMarket, conditionalPaths, projectionFigures, type Beta, type PathPoint } from "../shared/stockProjection";
import { gradeProjections, projectionRecord, saveProjection } from "./projectionRecordStore";
import { buildTickerCalendar } from "./tickerCalendar";
import { earningsJump, type EarningsTiming } from "../shared/earningsJump";
import { fullDate } from "../shared/fullDate";
import { sectorFundOf } from "../shared/sectorFund";
import { sidesFromChain, type ImpliedSides } from "../shared/impliedSides";
import { avgDollarVolume, gexScale, type DailyBar } from "../shared/gexScale";

export const PROJECTION_SESSIONS = 10;
const MARKET = "SPY";

export interface StockProjection {
  state: "ok" | "unavailable";
  reason: string | null;
  symbol: string; market: string;
  spot: number | null;
  asOfMs: number;
  /** When the price the projection starts from was read; `priceIsLastClose` when it is a daily bar's close, not a live quote. */
  priceAsOfMs: number | null; priceIsLastClose: boolean;
  /** That price came with a copy served because a fresh read failed; or with a finished session's chain. */
  priceStale: boolean; priceLastSession: boolean;
  /** Where the width comes from: the stock's own option prices, or its last 30 sessions when it has no usable chain. */
  widthFrom: "its own option prices" | "its last 30 sessions of trading" | null;
  bands: TickerProjectionResp["bands"];
  beta: Beta | null; betaWhy: string | null;
  paths: PathPoint[];
  levels: Array<{ name: string; price: number; from: string }>;
  figures: { range: string; strong: string; weak: string } | null;
  figuresDay: number;
  notes: string[];
  /** The same link, measured against the stock's sector fund (build list P6); null when it has none, or the fund is the stock or the market itself. */
  sector: { fund: string; name: string; beta: number; r2: number; n: number; line: string } | null;
  /** The stock's next earnings report, when it falls inside the projection: the session it lands on and the move options price for it (build list P4). */
  earnings: { date: string; timingLabel: string; day: number | null; jumpPct: number | null; /** The average size of the report's move, percent, as the line quotes it. */ typicalPct: number | null; line: string } | null;
  /** The up and the down side that the nearest weekly expiration prices, each by itself (build list P5); null when no expiration is 3 to 21 days out or the ticker has no options. The bands are not reshaped by it. */
  sides: ImpliedSides | null;
  /** The gamma map's total scaled to this stock: net against gross, and against its average day of trading (build list P7). Null without a map. */
  gamma: { tiltPct: number; sharePct: number | null; line: string } | null;
  /** The saved-and-graded coverage of these bands (shared/projectionRecord.ts); null when there is no record to show. */
  record: { ticker: string; all: string } | null;
}

const notesFor = (fromOptions: boolean) => [
  fromOptions
    ? "The shaded bands are what the stock's own options price, with the middle of the band at today's price: a range, not a forecast of direction."
    : "This ticker has no usable option chain, so the shaded bands are sized from how much it moved over its last 30 sessions, with the middle at its last close: a range, not a forecast of direction.",
  "Each line is conditional: where the stock's usual link to the market would put it IF the market finishes at that mark. It does not say that outcome is likely, and the stock's own news moves it off the line.",
  "The levels are from the gamma map, a model of option positioning; they have not been tested against history on this desk.",
  `Each session's bands are saved once and checked against that day's close, the 5th close and the 10th; the coverage record is under the chart. Until it has enough graded rows, read the bands as ${fromOptions ? "what options price" : "a size taken from recent movement"}, not as measured odds.`,
];

const _held = new Map<string, { at: number; value: StockProjection }>();

async function closesByDay(symbol: string, nowMs: number): Promise<Record<string, number>> {
  const h: any = await settledDailyHistory(symbol, "year", 10, nowMs);
  const today = etDate(nowMs), out: Record<string, number> = {};
  for (const c of h?.candles ?? []) { const cl = Number(c?.close), t = Number(c?.datetime); if (cl > 0 && Number.isFinite(t)) { const d = barDay(Math.floor(t / 1000)); if (d < today) out[d] = cl; } }
  return out;
}

/** Settled daily bars with volume, oldest first, today left out. */
async function settledBars(symbol: string, nowMs: number): Promise<DailyBar[]> {
  const h: any = await settledDailyHistory(symbol, "year", 10, nowMs);
  const today = etDate(nowMs), out: Array<DailyBar & { t: number }> = [];
  for (const c of h?.candles ?? []) { const cl = Number(c?.close), v = Number(c?.volume), t = Number(c?.datetime); if (cl > 0 && v > 0 && Number.isFinite(t) && barDay(Math.floor(t / 1000)) < today) out.push({ close: cl, volume: v, t }); }
  return out.sort((a, b) => a.t - b.t);
}

/** The share of today's regular session still to trade: 1 before the open, 0 after the close or on a day with no session. */
function todayLeft(nowMs: number = Date.now()): number {
  const day = etDate(nowMs), open = sessionOpenMs(day), close = sessionCloseMs(day);
  if (open == null || close == null || nowMs >= close) return 0;
  return nowMs <= open ? 1 : (close - nowMs) / (close - open);
}

/** P4: the next report, the session of the projection it lands on, and the move options price for it. Null when none is scheduled inside the window or the calendar cannot be read. */
async function earningsFor(key: string, name: string, mine: TickerProjectionResp, fromOptions: boolean): Promise<StockProjection["earnings"]> {
  if (key.startsWith("$") || !mine.bands.length) return null;
  try {
    // The calendar read can hang for seconds; the projection does not wait for it past two.
    const cal = await Promise.race([buildTickerCalendar(key), new Promise<null>((r) => setTimeout(() => r(null), 2000))]);
    const e = cal?.nextEarnings ?? null;
    const lastDate = mine.bands[mine.bands.length - 1].date;
    if (!e || !/^\d{4}-\d{2}-\d{2}$/.test(e.date) || e.date > lastDate) return null;
    const timing: EarningsTiming = e.timing === "BMO" || e.timing === "AMC" || e.timing === "DMH" ? e.timing : "UNK";
    // The session whose close first shows the report: the same day for a report before or during the session, the next one after the close (or when the timing is not known).
    const shows = mine.bands.find((b) => (timing === "BMO" || timing === "DMH" ? b.date >= e.date : b.date > e.date));
    const jump = fromOptions && mine.ivTerm?.length ? earningsJump(mine.ivTerm, e.date, timing, name, etDate(), todayLeft()) : null;
    const when = `${name} reports earnings on ${fullDate(e.date)}${e.timingLabel ? ` (${e.timingLabel.toLowerCase()})` : ""}${shows ? `, which shows in the close of session ${shows.day} here` : ", after the last session shown"}.`;
    return { date: e.date, timingLabel: e.timingLabel, day: shows?.day ?? null, jumpPct: jump?.jumpPct ?? null, typicalPct: jump?.typicalPct ?? null, line: `${when} ${jump ? jump.line : "The bands here are not sized from its options, so no move priced for the report can be read."}` };
  } catch { return null; }
}

export async function buildStockProjection(raw: string, nowMs: number = Date.now()): Promise<StockProjection> {
  const key = tickerSpelling(raw), name = key.replace(/^\$/, "");
  const hit = _held.get(key);
  if (hit && nowMs - hit.at < 60_000) return hit.value;
  const off = (reason: string): StockProjection => ({ state: "unavailable", reason, symbol: name, market: MARKET, spot: null, asOfMs: nowMs, priceAsOfMs: null, priceIsLastClose: false, priceStale: false, priceLastSession: false, widthFrom: null, bands: [], beta: null, betaWhy: null, paths: [], levels: [], figures: null, figuresDay: 5, notes: notesFor(true), sector: null, sides: null, gamma: null, earnings: null, record: null });

  // Its options are priced on VIX futures: a spread around the VIX now is not what they price (shared/pricedPaths.ts reads it).
  if (key === "$VIX") return off("VIX options are priced on VIX futures, not on the VIX now; its paths come from each expiry's own prices");
  let mine: TickerProjectionResp;
  try { mine = await buildTickerProjection(key, PROJECTION_SESSIONS); }
  catch (e: any) { return off(String(e?.reason ?? e?.message ?? "the projection could not be built just now")); }
  if (!(mine.spot > 0) || !mine.bands.length) return off("no price or no bands came back for this ticker just now");

  // The market's own bands, and the beta. The market itself has no link to draw.
  const isMarket = name === MARKET || name === "SPX";
  let sector: StockProjection["sector"] = null;
  let beta: Beta | null = null, betaWhy: string | null = isMarket ? `${name} is the market the others are tied to here` : null, paths: PathPoint[] = [];
  if (!isMarket) {
    try {
      const [a, b] = await Promise.all([closesByDay(key, nowMs), closesByDay(MARKET, nowMs)]);
      beta = betaToMarket(a, b, { stock: name, market: MARKET });
      // P6: the same measurement against the stock's own sector fund, beside the market's.
      const sf = sectorFundOf(name);
      if (sf && sf.fund !== name && sf.fund !== MARKET) {
        try {
          const sb = betaToMarket(a, await closesByDay(sf.fund, nowMs), { stock: name, market: sf.fund });
          if (sb) sector = { fund: sf.fund, name: sf.name, beta: sb.beta, r2: sb.r2, n: sb.n, // The fund moves with the market too, so its share overlaps the market's: the two are not added, and "the rest was its own" is left to the market line.
            line: sb.line.replace("and the market accounted for", `and ${sf.fund} (${sf.name}), which moves with the market too, accounted for`).replace("; the rest was its own.", ". The two shares overlap and are not added together.") };
        } catch { /* the market link stands without the sector's */ }
      }
      if (!beta) betaWhy = "too few sessions shared with the market to measure the link";
      else {
        const mkt = await buildTickerProjection(MARKET, PROJECTION_SESSIONS);
        paths = conditionalPaths(mine.spot, beta.beta, mkt.spot, mkt.bands);
        if (!paths.length) betaWhy = "the market's projection did not come back just now";
      }
    } catch { betaWhy = "the market link could not be read just now"; }
  }

  const levels: StockProjection["levels"] = [];
  let sides: ImpliedSides | null = null;
  let gamma: StockProjection["gamma"] = null;
  if (hasListedOptions(key)) {
    try {
      const chain = await getOptionChainLadder(key, 45);
      if (!("error" in chain)) {
        const map: any = buildThermalHeatmap(chain, key, mine.spot, "gex");
        const lv: any = map?.levels;
        try {
          // An index has no share volume of its own; its tilt is still read.
          const vol = key.startsWith("$") ? null : avgDollarVolume(await settledBars(key, nowMs));
          // Each side summed by itself over the map's cells, before any netting of calls against puts.
          let callUsd = 0, putUsd = 0;
          for (const c of map?.cells ?? []) { callUsd += Math.abs(Number(c?.callExposure) || 0); putUsd += Math.abs(Number(c?.putExposure) || 0); }
          const g = gexScale({ callUsd, putUsd, strikes: map?.strikes?.length ?? 0 }, vol, name);
          if (g) gamma = { tiltPct: g.tiltPct, sharePct: g.sharePct, line: g.line };
        } catch { /* the projection stands without the scaled reading */ }
        if (lv?.callWall > 0) levels.push({ name: MAP_LEVEL_WORDS.up, price: lv.callWall, from: "gamma map" });
        if (lv?.gammaFlip > 0) levels.push({ name: MAP_LEVEL_WORDS.turn, price: lv.gammaFlip, from: "gamma map" });
        if (lv?.putWall > 0) levels.push({ name: MAP_LEVEL_WORDS.down, price: lv.putWall, from: "gamma map" });
        // Index chains can list a morning-settled and an afternoon-settled contract on one date and strike; the two sides could then come from different contracts, so no line is read for them.
        if (!key.startsWith("$")) try { sides = sidesFromChain(chain as any, mine.spot, etDate(nowMs), name); } catch { /* the projection stands without the two sides */ }
      }
    } catch { /* the chart is drawn without levels */ }
  }

  const figuresDay = mine.bands.some((b) => b.day === 5) ? 5 : mine.bands[mine.bands.length - 1].day;
  const fromOptions = mine.sigmaSource === "atm_iv_term";
  const priceAsOfMs = Number.isFinite(mine.asOfTs) ? (mine.asOfTs < 1e12 ? mine.asOfTs * 1000 : mine.asOfTs) : null;
  const value: StockProjection = {
    state: "ok", reason: null, symbol: name, market: MARKET, spot: mine.spot, asOfMs: nowMs, priceAsOfMs, priceIsLastClose: !fromOptions, priceStale: mine.stale, priceLastSession: mine.lastSession,
    widthFrom: fromOptions ? "its own option prices" : "its last 30 sessions of trading",
    bands: mine.bands, beta, betaWhy, paths, levels,
    figures: projectionFigures({ name, market: MARKET, spot: mine.spot, bands: mine.bands, paths, day: figuresDay, fromOptions }), figuresDay,
    notes: notesFor(fromOptions),
    sector, sides, gamma,
    earnings: await earningsFor(key, name, mine, fromOptions),
    record: null,
  };
  // P9: save this session's bands once, grade the rows whose target date has settled, and attach the record.
  try {
    // Only a projection that starts from a live price: the past-movement fallback starts from the last close.
    if (!value.priceIsLastClose) saveProjection(name, mine.spot, value.widthFrom, mine.bands, nowMs);
    gradeProjections(name, await closesByDay(key, nowMs), nowMs);
    value.record = projectionRecord(name);
  } catch { /* the projection stands without its record */ }
  _held.set(key, { at: nowMs, value });
  if (_held.size > 200) _held.delete(_held.keys().next().value as string);
  return value;
}
