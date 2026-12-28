// shared/shareChart.ts
//
// The chart at the centre of every Models share image (owner, Monday, December 14, 2026, 12:04 AM ET: "image should
// display these levels on a real chart with real line bands outward to projected areas to look more realistic"), for
// the 0DTE, Week, Month and 3 Months pictures alike. Pure: it lays out, in fractions of the plot, what the canvas draws
// (client/src/lib/shareChartCanvas.ts). Nothing here is invented:
//   - candles: Schwab's own bars (15-minute for 0DTE with the last session before it, daily for Week and Month,
//     weekly for 3 Months), left of "now", each at its own slot
//   - bands: right of "now", the central 50%, 75% and 90% of the option-priced distribution of the view's close (the
//     same CDF grid the view's odds come from), opened from the price now with the square root of trading time, as
//     shared/modelFractal.ts envelopeAt opens the priced ranges; no drift, no path of its own
//   - step boxes: each step's own priced range (one standard deviation of that expiry's close, its middle half
//     inside), at that expiry's close
//   - nested ends: each shorter horizon's priced range at its own date ("Week to Fri Dec 18, 2026")
//   - routes: the up, base and down routes through the model's real levels (shared/modelFractal.ts pivotRoutes), from
//     the price to the priced move's edges, labelled as routes, not a forecast
//   - levels: horizontal lines from the first candle to the plot's right edge, named with their price in the gutter
// Every word drawn comes from here (shareChartTexts), so one test reads them all for the house's words.

import { addDays, etClock, etDate, isTradingDay, sessionCloseMs, sessionOpenMs } from "./exchangeCalendar";
import { sessionsBetween, type Route } from "./modelFractal";
import { niceScale } from "./modelChartLayout";
import { fullDate } from "./fullDate";
import { levelCalcName, levelTightName } from "./levelPlainName";

const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const md = (iso: string) => `${MON[+iso.slice(5, 7) - 1]} ${+iso.slice(8, 10)}`;
const dow = (iso: string) => DOW[new Date(`${iso}T12:00:00Z`).getUTCDay()];
/** An index level the way the desk writes it. */
const px = (x: number) => Math.round(x).toLocaleString("en-US");

/** Share of the plot's width the real candles take; the rest is the projection (review of #382: about 45/55, so the
 *  bands, day ranges and paths have room). */
export const PAST_SHARE = 0.45;
/** Points sampled along each band's edge, in trading time. */
export const BAND_SAMPLES = 32;

export type LevelTone = "call" | "put" | "hold" | "pivot" | "pain" | "plain";
/** solid: a level the model or the plan names (ceiling, floor, hold line); dashed: a dealer wall or max pain of one expiry; dotted: a pivot. */
export type LevelStyle = "solid" | "dashed" | "dotted";
/** `card`: a level the step cards name (a chop zone's edge, an Up or Down level): named first on the scale. */
export interface ShareLevel { name: string; price: number; tone: LevelTone; style: LevelStyle; card?: boolean }
export type CandleKind = "15-minute" | "daily" | "weekly";

export interface ShareChartIn {
  nowMs: number;
  spot: number;
  /** Real bars, oldest first: ms is the bar's start (intraday) or its date's noon (daily, weekly). */
  candles: Array<{ ms: number; iso: string; o: number; h: number; l: number; c: number }>;
  candleKind: CandleKind;
  /** Where the projection starts (now; before the session opens, its open) and the date it runs to (its close). */
  projStartMs: number;
  endIso: string;
  /** The option-priced central bands of the close on `bandsExpiry`; empty when the view's odds are not option-priced. */
  bands: Array<{ coverage: number; lo: number; hi: number }>;
  bandsExpiry: string | null;
  bandsWhy: string | null;
  /** Each step's own priced range at that expiry's close. */
  boxes: Array<{ iso: string; lo: number; hi: number; midLo: number; midHi: number }>;
  /** Each shorter horizon's priced range at its own date. */
  nested: Array<{ label: string; iso: string; lo: number; hi: number }>;
  routes: Route[];
  levels: ShareLevel[];
  /** "Week to Fri Dec 18, 2026": the horizon drawn. */
  current: string;
  /** The expiry whose walls and max pain the chart draws (the rail's walls block's): their tags may leave its date out. */
  wallsIso?: string | null;
}

export interface ShareChart {
  title: string;
  candleKind: CandleKind;
  pastShare: number;
  /** x is the centre of the candle's slot, as a share of the plot's width. */
  candles: Array<{ x: number; o: number; h: number; l: number; c: number; iso: string }>;
  slot: number;
  /** Older candles past the drawn price range: clipped at the frame, with their extreme marked ("low 7,190 Dec 7"). */
  clipped: { low: { price: number; iso: string } | null; high: { price: number; iso: string } | null };
  nowX: number;
  times: Array<{ x: number; text: string; future: boolean }>;
  bands: Array<{ coverage: number; lo: number; hi: number; pts: Array<{ x: number; lo: number; hi: number }> }>;
  boxes: Array<{ x: number; lo: number; hi: number; midLo: number; midHi: number }>;
  /** Without option-priced bands: the steps' own priced moves joined from the price (one standard deviation each). */
  stepBand: Array<{ x: number; lo: number; hi: number }> | null;
  nested: Array<{ x: number; label: string; lo: number; hi: number }>;
  routes: Array<{ kind: Route["kind"]; pts: Array<{ x: number; price: number }>; end: number; label: string }>;
  levels: ShareLevel[];
  wallsIso: string | null;
  /** Levels named for the view that sit far outside the drawn price range: tagged at the plot's top or bottom edge with an arrow, not drawn as lines. */
  offScale: ShareLevel[];
  spot: number;
  yMin: number; yMax: number;
  ticks: number[];
  legend: string[];
  notes: string[];
}

/** A route's name as the picture says it. */
export const ROUTE_NAME: Record<Route["kind"], string> = { bull: "Upper path", base: "Base path", bear: "Lower path" };
export const ROUTE_NOTE = "Paths through model levels, not forecasts.";

/** The plain label of a level at the right edge: "Calming above 7,150". */
export const levelLabel = (l: Pick<ShareLevel, "name" | "price">) => `${l.name} ${px(l.price)}`;
/** An older candle's extreme past the drawn range, marked at the frame: "low 7,190 on Dec 7, 2026". */
export const clipTag = (side: "low" | "high", c: { price: number; iso: string }) => `${side} ${px(c.price)} on ${fullDate(c.iso)}`;
/** An off-scale level's tag at the plot's edge: "Swing below 7,350 ↓". */
export const edgeTag = (l: Pick<ShareLevel, "name" | "price">) => `${l.name} ${px(l.price)}`;
/** A band's edge labels at the end: "90% 7,250" and "90% 6,880". */
export const bandLabels = (b: { coverage: number; lo: number; hi: number }) => [`${Math.round(b.coverage * 100)}% ${px(b.hi)}`, `${Math.round(b.coverage * 100)}% ${px(b.lo)}`];
export const routeLabel = (r: { kind: Route["kind"]; end: number }) => `${ROUTE_NAME[r.kind]} ${px(r.end)}`;

/**
 * A candle's tick on the time axis, Eastern: "Dec 11" for a day or week. For 15-minute candles one consistent clock
 * (review of #382): the date where a session starts, then every second whole hour ("12 PM", "2 PM"); other bars get
 * no tick ("").
 */
function candleTick(kind: CandleKind, c: { ms: number; iso: string }, prevIso: string | null): string {
  if (kind !== "15-minute") return md(c.iso);
  if (prevIso !== c.iso) return md(c.iso);
  const k = etClock(c.ms);
  if (k.mm !== 0 || k.hh % 2) return "";
  const h = k.hh % 12 || 12;
  return `${h} ${k.hh < 12 ? "AM" : "PM"}`;
}

const closeOf = (iso: string) => sessionCloseMs(iso) ?? Date.parse(`${iso}T21:00:00Z`);

/** The chart from its inputs. Pure. */
export function buildShareChart(i: ShareChartIn): ShareChart {
  const notes: string[] = [];
  const all = i.candles.filter((c) => [c.o, c.h, c.l, c.c].every(fin) && c.h >= c.l);
  // The chart ends on the view's own last session. Bands priced for a close after it belong to another view, so they
  // are not drawn here, and the note says why (the gatherers already set such a grid aside; this is the last guard).
  const endIso = i.endIso;
  const lateBands = !!(i.bands.length && i.bandsExpiry && i.bandsExpiry > i.endIso);
  const endMs = closeOf(endIso);
  const start = Math.min(i.projStartMs, endMs - 60_000);
  const T = Math.max(1e-6, sessionsBetween(start, endMs));
  const inWindow = (iso: string) => closeOf(iso) > start && closeOf(iso) <= endMs + 1;
  const bandsIn = (lateBands ? [] : i.bands).filter((b) => fin(b.lo) && fin(b.hi) && b.hi > b.lo).slice().sort((a, b) => b.coverage - a.coverage);
  const boxesIn = i.boxes.filter((b) => inWindow(b.iso) && [b.lo, b.hi, b.midLo, b.midHi].every(fin));
  const routesIn = i.routes.filter((r) => r.stops.length >= 2 && fin(r.end));

  // The price range (third review of #382: a real chart with the bands fanning out): the widest band (else each step's
  // priced range), the price, the path ends and the current session's candles, with 8% padding. Levels inside it are
  // drawn; a level outside is tagged at the edge. Older candles past it are clipped, their extreme marked with its date,
  // and history starts at the first of the latest run of candles that reach the range (no empty time on the axis).
  const lastIso = all.length ? all[all.length - 1].iso : "";
  // On 0DTE the session's own candles count only once it has opened (before the open the last session is history: its
  // range is not the 0DTE band's, and it would squeeze the band; run 50788060526 drew it at 59% of the plot).
  const current = i.candleKind === "15-minute" ? all.filter((c) => c.iso === lastIso && c.iso === etDate(i.projStartMs)) : all.slice(-1);
  const core = [i.spot, ...current.flatMap((c) => [c.h, c.l]), ...bandsIn.slice(0, 1).flatMap((b) => [b.lo, b.hi]),
    ...(bandsIn.length ? [] : boxesIn.flatMap((b) => [b.lo, b.hi])), ...routesIn.map((r) => r.end)].filter(fin);
  const lo0 = Math.min(...core), hi0 = Math.max(...core);
  const pad = Math.max(1, (hi0 - lo0) * 0.08);
  const yMin = lo0 - pad, yMax = hi0 + pad;
  let first = all.length;
  // A candle stays on the axis while its close is inside the range (third review of #382: older weekly candles whose
  // wicks just reached it left "Oct 19" and "Nov 16" on an empty axis).
  while (first > 0 && all[first - 1].c >= yMin && all[first - 1].c <= yMax) first--;
  const candles = all.slice(Math.min(first, Math.max(0, all.length - 1)));
  const lowC = all.filter((c) => c.l < yMin).sort((a, b) => a.l - b.l)[0];
  const highC = all.filter((c) => c.h > yMax).sort((a, b) => b.h - a.h)[0];
  const clipped = { low: lowC ? { price: lowC.l, iso: lowC.iso } : null, high: highC ? { price: highC.h, iso: highC.iso } : null };

  // History's share of the width follows the candles kept: up to PAST_SHARE, so a few daily candles do not stretch.
  const pastShare = candles.length ? Math.max(0.14, Math.min(PAST_SHARE, candles.length * 0.045)) : 0.08;
  const slot = candles.length ? pastShare / candles.length : 0;
  const nowX = pastShare;
  // x of an instant right of now: linear in trading time (sessions; a half day counts as one).
  const xAt = (ms: number) => nowX + (1 - nowX) * Math.max(0, Math.min(1, sessionsBetween(start, ms) / T));

  const cs = candles.map((c, k) => ({ x: slot * (k + 0.5), o: c.o, h: c.h, l: c.l, c: c.c, iso: c.iso }));
  const times: ShareChart["times"] = [];
  candles.forEach((c, k) => { const text = candleTick(i.candleKind, c, k ? candles[k - 1].iso : null); if (text) times.push({ x: slot * (k + 0.5), text, future: false }); });

  // Bands: each edge at the end, opened from the price with the square root of trading time.
  const bands = bandsIn.map((b) => ({
    coverage: b.coverage, lo: b.lo, hi: b.hi,
    pts: Array.from({ length: BAND_SAMPLES + 1 }, (_, k) => {
      const f = k / BAND_SAMPLES, sq = Math.sqrt(f);
      return { x: nowX + (1 - nowX) * f, lo: i.spot - (i.spot - b.lo) * sq, hi: i.spot + (b.hi - i.spot) * sq };
    }),
  }));
  if (!bands.length) notes.push(`Option-priced bands not drawn: ${lateBands ? `they price the close on ${fullDate(i.bandsExpiry!)}, after this view's last session` : i.bandsWhy ?? "the view's odds are not option-priced right now"}.`);

  const boxes = boxesIn.map((b) => ({ x: xAt(closeOf(b.iso)), lo: b.lo, hi: b.hi, midLo: b.midLo, midHi: b.midHi }));
  // A nested end right at now (a session that closes within the first few percent of the window) is left out: it
  // would sit on the now line.
  const nested = i.nested.filter((n) => inWindow(n.iso) && fin(n.lo) && fin(n.hi)).map((n) => ({ x: xAt(closeOf(n.iso)), label: n.label, lo: n.lo, hi: n.hi })).filter((n) => n.x - nowX > 0.04 * (1 - nowX));
  // Without option-priced bands, the steps' own priced moves (each expiry's straddle, one standard deviation) joined
  // from the price make the projected area: option-priced too, per expiry, and said so in the legend.
  const stepBand = !bands.length && boxes.length ? [{ x: nowX, lo: i.spot, hi: i.spot }, ...boxes.slice().sort((a, b) => a.x - b.x).map((b) => ({ x: b.x, lo: b.lo, hi: b.hi }))] : null;
  // Routes: stops spread evenly from now to the end; the spacing says nothing about when.
  const routes = routesIn.map((r) => ({
    kind: r.kind, end: r.end, label: routeLabel(r),
    pts: r.stops.map((st, k) => ({ x: nowX + ((1 - nowX) * k) / (r.stops.length - 1), price: st.price })),
  }));

  // Future ticks: each step box's date, the nested ends and the end, as many as the drawer fits.
  const futureIsos = [...new Set([...i.boxes.map((b) => b.iso), ...i.nested.map((n) => n.iso), endIso])].filter(inWindow).sort();
  for (const iso of futureIsos) times.push({ x: xAt(closeOf(iso)), text: `${dow(iso)} ${md(iso)}`, future: true });

  const sc = niceScale(yMin, yMax, 6);
  const ticks = sc.ticks.filter((t) => t >= yMin && t <= yMax);
  const levels = i.levels.filter((l) => fin(l.price) && l.price >= yMin && l.price <= yMax);
  const offScale = i.levels.filter((l) => fin(l.price) && !(l.price >= yMin && l.price <= yMax));
  if (offScale.length) notes.push(`Outside the price range drawn, tagged at its edge: ${offScale.map(levelLabel).join(", ")}.`);

  const kindWord = i.candleKind === "15-minute" ? "15-minute candles" : i.candleKind === "daily" ? "Daily candles" : "Weekly candles";
  const legend = [
    `${kindWord.charAt(0).toUpperCase()}${kindWord.slice(1)} (Schwab)`,
    ...(bands.length ? [`Option-priced ${bands.slice().reverse().map((b) => `${Math.round(b.coverage * 100)}`).join("/")}% of the close${i.bandsExpiry ? `, ${fullDate(i.bandsExpiry)}` : ""}`] : []),
    ...(boxes.length ? ["Each step's priced range"] : []),
    ...(stepBand ? ["Band: each expiry's priced move, one standard deviation"] : []),
    ...(routes.length ? [ROUTE_NOTE] : []),
    "Price now",
  ];
  return { title: i.current, candleKind: i.candleKind, pastShare, candles: cs, clipped, slot, nowX, times, bands, stepBand, boxes, nested, routes, levels, wallsIso: i.wallsIso ?? null, offScale, spot: i.spot, yMin, yMax, ticks, legend, notes };
}

/** Every string the chart can draw (the banned-word test and the scan read this). */
export function shareChartTexts(c: ShareChart): string[] {
  return [c.title, ...c.times.map((t) => t.text), ...c.legend, ...c.notes, ...c.levels.map(levelLabel), ...c.bands.flatMap(bandLabels), ...c.routes.map((r) => r.label),
    ...c.nested.map((n) => n.label), `Price now ${px(c.spot)}`, "Now", ...c.ticks.map((t) => px(t)), ...c.offScale.map(edgeTag),
    ...(c.clipped.low ? [clipTag("low", c.clipped.low)] : []), ...(c.clipped.high ? [clipTag("high", c.clipped.high)] : [])].filter(Boolean);
}

/** Schwab daily bars as candles (the last `n` finished sessions before `beforeMs`). */
export function dailyCandles(bars: ReadonlyArray<{ date: string; open: number; high: number; low: number; close: number }>, n: number, beforeMs: number): ShareChartIn["candles"] {
  return bars.filter((b) => [b.open, b.high, b.low, b.close].every(fin) && closeOf(b.date) <= beforeMs).slice().sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-n)
    .map((b) => ({ ms: Date.parse(`${b.date}T17:00:00Z`), iso: b.date, o: b.open, h: b.high, l: b.low, c: b.close }));
}

/** Daily bars rolled into weeks (Monday to Friday), the last `n` weeks; a week still running is drawn as far as it has gone. */
export function weeklyCandles(bars: ReadonlyArray<{ date: string; open: number; high: number; low: number; close: number }>, n: number): ShareChartIn["candles"] {
  const ok = bars.filter((b) => [b.open, b.high, b.low, b.close].every(fin)).slice().sort((a, b) => (a.date < b.date ? -1 : 1));
  const weeks = new Map<string, typeof ok>();
  for (const b of ok) {
    const d = new Date(`${b.date}T12:00:00Z`).getUTCDay();
    const mon = addDays(b.date, -((d + 6) % 7));
    (weeks.get(mon) ?? weeks.set(mon, []).get(mon)!).push(b);
  }
  return [...weeks.entries()].slice(-n).map(([mon, bs]) => ({ ms: Date.parse(`${mon}T17:00:00Z`), iso: mon, o: bs[0].open, h: Math.max(...bs.map((b) => b.high)), l: Math.min(...bs.map((b) => b.low)), c: bs[bs.length - 1].close }));
}

/** Intraday bars rolled into 15-minute candles inside the regular session (9:30 AM to the close), oldest first. */
export function quarterHourCandles(bars: ReadonlyArray<{ t: number; o: number; h: number; l: number; c: number }>): ShareChartIn["candles"] {
  const ok = bars.filter((b) => [b.o, b.h, b.l, b.c, b.t].every(fin)).slice().sort((a, b) => a.t - b.t);
  const groups = new Map<string, typeof ok>();
  for (const b of ok) {
    const k = etClock(b.t);
    const iso = etDate(b.t);
    const open = sessionOpenMs(iso), close = sessionCloseMs(iso);
    if (!isTradingDay(iso) || open == null || close == null || b.t < open || b.t >= close) continue;
    const slot = Math.floor((k.hh * 60 + k.mm) / 15);
    const key = `${iso}|${slot}`;
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(b);
  }
  return [...groups.entries()].map(([key, bs]) => ({ ms: bs[0].t, iso: key.split("|")[0], o: bs[0].o, h: Math.max(...bs.map((b) => b.h)), l: Math.min(...bs.map((b) => b.l)), c: bs[bs.length - 1].c }));
}

// ── The share card (owner, Monday, December 14, 2026, 12:08 AM ET: "make this look like the million dollar app it is") ──
// One layout for all four horizons: a headline row (ticker and price, the day's change, the horizon with its full dates
// and the as-of time), the hero chart, a slim rail of at most four stat blocks, one bottom strip and the ladders as two
// short lines. Two formats from one drawing: a 16:9 card (1200 by 675 at 2x, the default copy) and the full picture
// (2000 by 1300: drawn on a 1200 by 780 layout at 10/3x). Sizes are in layout px; no text under 22 device px.

export type CardTone = "call" | "put" | "up" | "down" | "warn" | "muted" | "accent";
export interface RailRow { name: string; value: string; note?: string | null; tone?: CardTone }
/** A stat block: its label (upper case on the card), a short muted note on the same line (an expiry), and its rows. */
export interface RailBlock { label: string; sub?: string | null; rows: RailRow[]; notRead: string | null; /** Rows two to a line, name and a coloured value (the trend block). */ compact?: boolean }
/**
 * One step of the bottom strip (a day, an hour of the session, a week, a month), one structure for all (owner, Monday,
 * December 14, 2026, 2:41 AM ET): Above to the range top, the chop zone, Below to the range bottom, then the step's event
 * on its own line; a step not read says why in the same place.
 */
export interface StripLine {
  /** The whole line in words (the scan, the banned-word test). */
  t: string;
  tone?: CardTone;
  /** A main line is drawn as a short label and a large value ("UP 7,557 · 7,572"); a chop line the same, highlighted. */
  label?: string; value?: string;
  /** The value without its range edge, drawn when the whole value does not fit the card. */
  valueShort?: string;
  kind?: "main" | "chop" | "sub" | "event";
}
/** `tag`: a short mark beside the label ("1 PM close" on a half day). */
export interface StripCard { label: string; tag?: string | null; lines: StripLine[]; muted: boolean; /** Repeats an earlier step's levels: drawn narrower, its own range and event only. */ repeat?: boolean }
/** "1 PM close" when the session closes early (Thursday, December 24, 2026), else null. */
export function earlyCloseTag(iso: string): string | null {
  const c = sessionCloseMs(iso);
  if (c == null) return null;
  const k = etClock(c);
  if (k.hh >= 16) return null;
  const h = k.hh % 12 || 12;
  return `${h}${k.mm ? `:${String(k.mm).padStart(2, "0")}` : ""} ${k.hh < 12 ? "AM" : "PM"} close`;
}
export type ShareFormat = "card" | "full";
export const SHARE_FORMATS: Record<ShareFormat, { width: number; height: number; scale: number; out: [number, number] }> = {
  card: { width: 1200, height: 675, scale: 2, out: [2400, 1350] },
  full: { width: 1200, height: 780, scale: 10 / 3, out: [4000, 2600] },
};
/** No text under this many device px. */
export const SHARE_MIN_TEXT_PX = 22;
/** No text under this many device px on the 16:9 card (24 layout px at 2x: about 11 px at Discord's 550 px preview). */
export const SHARE_CARD_MIN_TEXT_PX = 48;
/** The smallest text a format draws, in device px. */
export const minTextPxOf = (format: ShareFormat) => (format === "card" ? SHARE_CARD_MIN_TEXT_PX : SHARE_MIN_TEXT_PX);
export const SHARE_MARK = "Batcave";
export const SHARE_NOTICE = "Schwab data · option-priced figures are not forecasts · Not financial advice.";
export const RAIL_MAX = 4;
/** Labelled levels on the chart at most (the rest are faint lines without a label). */
export const CHART_LABELS_MAX = 8;

export interface ShareCardSpec {
  format: ShareFormat;
  file: string;
  width: number; height: number; scale: number; minTextPx: number;
  ticker: string;
  price: string | null;
  change: { text: string; tone: CardTone } | null;
  /** "Week of Dec 14–18, 2026". */
  horizon: string;
  /** "As of 1:29 AM ET, Monday, December 14, 2026". */
  asOf: string;
  chips: string[];
  sample: boolean;
  chart: ShareChart | null;
  chartNotRead: string | null;
  rail: RailBlock[];
  /** `note`: one line under the strip (which steps read the latest pivots because their prior period has not traded). */
  strip: { title: string; cards: StripCard[]; notRead: string | null; note?: string | null };
  ladders: string[];
  mark: string;
  notice: string;
}

/** Every string the card can draw (the scan and the banned-word tests read this). */
export function shareCardTexts(s: ShareCardSpec): string[] {
  return [
    s.ticker, s.price ?? "", s.change?.text ?? "", s.horizon, s.asOf, ...s.chips, s.sample ? "SAMPLE DATA" : "", s.chartNotRead ?? "",
    ...(s.chart ? shareChartTexts(s.chart) : []),
    ...s.rail.flatMap((b) => [b.label, b.sub ?? "", b.notRead ?? "", ...b.rows.flatMap((r) => [r.name, r.value, r.note ?? ""])]),
    s.strip.title, s.strip.notRead ?? "", s.strip.note ?? "", ...s.strip.cards.flatMap((c) => [c.label, c.tag ?? "", ...c.lines.flatMap((l) => [l.t, l.label ?? "", l.value ?? ""])]),
    ...s.ladders, s.mark.toUpperCase(), s.notice,
  ].filter(Boolean);
}

/**
 * The day's change for the headline: the price against the last close before today while today's session runs; after
 * the close and on a day with no session, the last close against the one before it, dated.
 */
export function dayChange(spot: number | null, closes: ReadonlyArray<{ date: string; close: number }>, nowMs: number): { text: string; tone: CardTone } | null {
  if (!fin(spot)) return null;
  const cs = closes.filter((c) => fin(c.close) && c.close > 0).slice().sort((a, b) => (a.date < b.date ? -1 : 1));
  const today = etDate(nowMs);
  const open = sessionOpenMs(today), close = sessionCloseMs(today);
  const live = open != null && close != null && nowMs >= open && nowMs < close;
  const before = cs.filter((c) => c.date < today);
  let from: { date: string; close: number } | undefined, to: number, on: string;
  if (live) { from = before[before.length - 1]; to = spot; on = "today"; }
  else {
    const last = cs[cs.length - 1];
    if (!last) return null;
    from = cs[cs.length - 2]; to = last.close; on = `on ${dow(last.date)} ${fullDate(last.date)}`;
  }
  if (!from) return null;
  const d = to - from.close, pct = (d / from.close) * 100;
  const sign = d >= 0 ? "+" : "−";
  return { text: `${sign}${Math.abs(d).toFixed(2)} (${sign}${Math.abs(pct).toFixed(2)}%) ${on}`, tone: d > 0 ? "up" : d < 0 ? "down" : "muted" };
}

/** A ladder as one short line: "Above 7,150 · 7,195 · 7,240" (at most four levels). */
export const ladderLine = (word: "Ladder up" | "Ladder down", prices: readonly number[]) => (prices.length ? `${word} ${prices.slice(0, 4).map(px).join(" · ")}` : `${word}: none read`);

// ── The scale's pills (third review of #382) ───────────────────────────────

/** The plan's level above and below, under any of their names (shared/levelPlainName.ts). */
const PLAN_WALLS = new Set((["net-calming-above", "net-calming-below", "call-side-above", "put-side-below"] as const).map(levelCalcName));
/** How telling a level is on the scale: the hold line, ceiling and floor, then the levels the step cards name, the walls, max pain. */
export function levelRank(l: ShareLevel): number {
  return l.tone === "hold" ? 0 : l.style === "solid" && PLAN_WALLS.has(l.name) ? 1 : l.card ? 1.5 : l.tone === "call" || l.tone === "put" ? 2 : l.tone === "pain" ? 3 : l.style === "solid" ? 4 : 5;
}
/** A key level (hold line, ceiling, floor, walls, max pain): named on its own pill, never folded into another key level. */
export const isKeyLevel = (l: ShareLevel) => { const r = levelRank(l); return r !== 1.5 && r <= 3; };
export interface ScaleGroup { members: ShareLevel[]; lead: ShareLevel; y0: number; y1: number }
/**
 * The scale's pills: each names one level (its lead, the most telling) at its own price. Nearby levels join a pill only
 * on the same side of the price, within two rows, and never two key levels in one pill; past `maxRows` the least telling
 * pill folds into its nearest neighbour on the same side. Every level drawn is in exactly one pill (its "+n").
 */
export function scaleGroups(levels: readonly ShareLevel[], spot: number, yOf: (v: number) => number, rowPx: number, maxRows: number): ScaleGroup[] {
  const side = (l: ShareLevel) => (l.price >= spot ? 1 : -1);
  const groups: ScaleGroup[] = [];
  for (const l of levels.slice().sort((a, b) => yOf(a.price) - yOf(b.price))) {
    const y = yOf(l.price), g = groups[groups.length - 1];
    const join = g && side(g.lead) === side(l) && y - g.y1 < rowPx && y - g.y0 < 2 * rowPx && !(isKeyLevel(l) && g.members.some(isKeyLevel));
    if (join) { g.members.push(l); g.y1 = y; if (levelRank(l) < levelRank(g.lead)) g.lead = l; }
    else groups.push({ members: [l], lead: l, y0: y, y1: y });
  }
  while (groups.length > Math.max(1, maxRows)) {
    const worst = groups.reduce((w, g, j) => (levelRank(g.lead) > levelRank(groups[w].lead) ? j : w), 0);
    const g = groups[worst];
    const nb = [worst - 1, worst + 1].filter((j) => j >= 0 && j < groups.length && side(groups[j].lead) === side(g.lead))
      .sort((a, b) => Math.abs(yOf(groups[a].lead.price) - yOf(g.lead.price)) - Math.abs(yOf(groups[b].lead.price) - yOf(g.lead.price)))[0];
    if (nb == null) break;
    groups[nb].members.push(...g.members); groups.splice(worst, 1);
  }
  return groups;
}

/**
 * An event line that fits a card: whole, else without "+n more", else without its clock time; never without "(est.)"
 * (third review of #382), which a last-resort cut keeps at the end. `cut(text, keep)` shortens text to leave room for keep.
 */
export function eventFit(whole: string, fits: (s: string) => boolean, cut: (s: string, keep: string) => string): string {
  const noMore = whole.replace(/ \+\d+ more$/, "");
  const noTime = noMore.replace(/^(?:[A-Z][a-z]{2} \d{1,2} )?\d{1,2}:\d{2} (?:AM|PM) ET, /, "");
  const found = [whole, noMore, noTime, whole === "No scheduled event" ? "No event" : ""].filter(Boolean).find(fits);
  if (found) return found;
  const est = / \(est\.\)$/.test(noTime) ? " (est.)" : "";
  return `${cut(noTime.replace(/ \(est\.\)$/, ""), est)}${est}`;
}

export interface LabelBox { x: number; y: number; w: number; h: number }
/** Whether two label boxes cover any of the same area. */
export const boxesMeet = (a: LabelBox, b: LabelBox) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/**
 * Where a clip mark ("low 7,204 on Dec 7, 2026") goes, clear of every path end and band label (review of #382: it hid the
 * "L" of "Lower 7,488"). From its corner it steps inward (`step` px at a time), never past the plot's middle (a high's mark stays
 * above a low's). Each text is tried near the corner first (within a row and a quarter of it), longest first, so a short mark in the corner
 * comes before a long one mid-chart; then farther in. `widths` are the texts' box widths, longest first. Null: no clear place.
 */
export function placeClipMark(widths: readonly number[], x: number, h: number, step: number, plot: { top: number; bottom: number }, fromTop: boolean, taken: readonly LabelBox[], /** How far from the corner a longer text may sit before a shorter one is tried in it, in its own heights. */ nearRows = 1.25): { box: LabelBox; text: number } | null {
  const mid = (plot.top + plot.bottom) / 2;
  for (const near of [true, false]) for (let text = 0; text < widths.length; text++) {
    const y0 = fromTop ? plot.top : plot.bottom - h;
    for (let y = y0; (fromTop ? y + h <= mid : y >= mid) && !(near && Math.abs(y - y0) > nearRows * h); y += fromTop ? step : -step) {
      const box = { x, y, w: widths[text], h };
      if (!taken.some((q) => boxesMeet(box, q))) return { box, text };
    }
  }
  return null;
}

/**
 * A level's names from whole to shortest, for a pill or a card line it does not fit: each still says what the level is
 * (never "Max" for max pain or "Day" for the day pivot, seen in run 50931439853; never "faster" for faster above, nor
 * "day low" for the prior day's low, which reads as that day's own). The case of the name given is kept.
 */
export function shortLevelNames(name: string): string[] {
  const bare = name.replace(/ [A-Z][a-z]{2} \d{1,2}(, \d{4})?$/, "");
  const cap = (s: string) => (/^[a-z]/.test(name) ? s.charAt(0).toLowerCase() + s.slice(1) : s.charAt(0).toUpperCase() + s.slice(1));
  const short = cap(bare.replace(/^prior-day (high|low)$/i, "prior $1").replace(/^shelf below$/i, "shelf").replace(/^hold line$/i, "hold")
    .replace(/^second pin$/i, "pin 2").replace(/^volatility flip$/i, "vol flip"));
  const least = cap(short.replace(/^(day|week|month) pivot$/i, "pivot").replace(/^(expiry )?max pain$/i, "$1pain"));
  return [name, short, least];
}

/**
 * The words beside a pill on the price scale, always within `fits` (owner, December 28, 2026: names ran past the panel's
 * edge on the 16:9 picture). On one line where it can be: as many whole names as fit with "+n more" for the rest, then the
 * lead's shorter forms. Else on two (`two`): the lead, and "+n more" under it ("+5" alone read as five points). `one` is what
 * to draw where there is no height for two: how many levels sit there. `now` puts the names after "Now", for the levels at
 * the price itself. A name is never cut, and every level is named or counted.
 */
export function pillWords(names: readonly string[], fits: (s: string) => boolean, now = false): { one: string; two: [string, string] | null } {
  const inside = (n: string) => (/^(Day|Week|Month|PIN|EXHAUST|ACCEL|FLIP)\b/.test(n) ? n : n.charAt(0).toLowerCase() + n.slice(1));
  // A name said once: two readings of max pain a few points apart are one name on the pill.
  const ns = names.map((n, j) => (j || now ? inside(n) : n)).filter((n, j, all) => all.findIndex((q) => q.toLowerCase() === n.toLowerCase()) === j);
  if (!ns.length) return { one: now ? "Now" : "", two: null };
  const say = (s: string) => (now ? `Now, ${s}` : s);
  const rest = ns.length - 1, more = rest ? ` +${rest} more` : "", tight = levelTightName(ns[0]);
  const forms = [...shortLevelNames(ns[0]).slice(0, 2), now ? inside(tight) : tight];
  const whole = ns.map((_, j) => ns.length - j).map((k) => `${ns.slice(0, k).join(", ")}${ns.length > k ? ` +${ns.length - k} more` : ""}`);
  const line = [...whole, ...forms.map((f) => `${f}${more}`)].map(say).find(fits);
  if (line) return { one: line, two: null };
  const lead = forms.map(say).find(fits), count = say(`${now ? "on " : ""}${ns.length} level${rest ? "s" : ""}`);
  // The name does not fit after "Now": it takes the second line whole ("Now +1 more" over "prior-month high").
  const under = now ? forms.find(fits) : undefined;
  return { one: count, two: lead && rest ? [lead, more.trim()] : under ? [rest ? `Now${more}` : "Now, at", under] : null };
}
