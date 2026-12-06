// A picture of one block of the desk, made to be pasted into a chat (owner direction, 2026-12-06: "a copy
// area to copy it in full ... to send into Discord", "more appealing to the eye while having the correct and
// up to date info ... and setting / thinking logic").
//
// This file is the content of the picture, as data: what it says, in what order. The drawing is
// client/src/lib/shareImage.ts. Keeping the content pure means it is tested, and that the picture can only
// say what the card it came from says: the same figures, the read time, and the settings behind them.
// Every picture carries its read time and its limits; a stale read says so in the header.

import { tickerHeatView, heatMoney, type HeatIn } from "./tickerHeatmap";
import { shortDay, UNUSUAL_MULTIPLE } from "./volumeAreas";

export type ShareTone = "up" | "down" | "warn" | "plain";
export interface ShareCell { text: string; fill?: "pos" | "neg"; depth?: number; outline?: boolean; bold?: boolean; muted?: boolean }
export type ShareRow =
  | { kind: "row"; cells: ShareCell[]; tags: Array<{ text: string; tone: ShareTone }> }
  | { kind: "price"; text: string };
export interface ShareCard {
  /** File name stem, no extension. */
  file: string;
  title: string;
  symbol: string;
  /** Right side of the header: the price. */
  headline: string;
  /** Under the title: when it was read and from what. */
  subtitle: string;
  /** Set when the read is not current: shown in the header in the warning colour. */
  warning: string | null;
  facts: Array<{ label: string; value: string; tone: ShareTone }>;
  /** First column is the row label; `over` is a small figure above the column name. */
  head: Array<{ text: string; over?: string; overTone?: ShareTone }>;
  rows: ShareRow[];
  legend: Array<{ swatch: "pos" | "neg" | "outline" | "line"; text: string }>;
  /** Heading over the tags at the right of each row, when the tags need one. */
  tagsHead?: string;
  /** Right end of the legend line. */
  legendNote: string;
  notes: string[];
  brand: string;
}

/** The picture holds more of the ladder than the screen's box does. */
export const SHARE_MAX_ROWS = 60;
export const SHARE_MAX_COLS = 8;

const px = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const shortExpiry = (label: string) => { const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(label); return m ? `${m[1]}/${m[2]}` : label; };
const TAG_TONE: Record<string, ShareTone> = { ceiling: "up", floor: "down", "turning point": "warn" };

export interface GammaShareIn extends HeatIn {
  /** "Dec 4, 4:00 PM ET": when the option chain was read. */
  readLabel: string;
  stale?: boolean; lastSession?: boolean;
  /** Calendar days of expirations the map was asked for. */
  dteMax: number;
  contractsNoSigma?: number | null;
  /** The card's own caveats, carried onto the picture word for word. */
  oiNote?: string | null;
  dealerSignNote?: string | null;
  /** Rows and columns the on-screen grid holds, when the picture holds more. */
  screen?: { rows: number; cols: number };
  /** The ticker's unusual-volume areas (shared/volumeAreas.ts), marked on the strikes they cover. */
  volumeAreas?: { sessions: number; areas: Array<{ low: number; high: number; dollars: number; dayList: string[] }> } | null;
}

const usdShort = (n: number) => (n >= 1e9 ? `$${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(0)}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}K` : `$${Math.round(n)}`);

/**
 * Which strike rows an unusual-volume area is marked on: every strike inside it, or, when it falls between
 * two strikes, the one nearest its middle (only when the area lies within the ladder shown).
 */
export function areaStrikes(strikes: readonly number[], area: { low: number; high: number }): number[] {
  const inside = strikes.filter((k) => k >= area.low && k <= area.high);
  if (inside.length || !strikes.length) return inside;
  const lo = Math.min(...strikes), hi = Math.max(...strikes), mid = (area.low + area.high) / 2;
  if (mid < lo || mid > hi) return [];
  return [strikes.slice().sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid) || a - b)[0]];
}

/** The gamma map of one ticker as a picture. Null when there is nothing to draw. */
export function gammaMapShareCard(symbol: string, h: GammaShareIn): ShareCard | null {
  if (!Array.isArray(h.cells) || !(h.spot > 0)) return null;
  const view = tickerHeatView(h, SHARE_MAX_ROWS, SHARE_MAX_COLS);
  if (!view.rows.length || !view.expiries.length) return null;
  const rows: ShareRow[] = [];
  const price: ShareRow = { kind: "price", text: `price ${px(h.spot)}` };
  // Unusual-volume areas, by the strike rows they are marked on.
  const areaTags = new Map<number, Array<{ text: string; tone: ShareTone }>>();
  const shownStrikes = view.rows.map((r) => r.strike);
  let areasMarked = 0;
  for (const a of h.volumeAreas?.areas ?? []) {
    const on = areaStrikes(shownStrikes, a);
    if (on.length) areasMarked++;
    for (const k of on) (areaTags.get(k) ?? areaTags.set(k, []).get(k)!).push({ text: `vol ${usdShort(a.dollars)} · ${a.dayList.map(shortDay).join(" ")}`, tone: "plain" });
  }
  if (view.priceAfterRow === -1) rows.push(price);
  view.rows.forEach((r, i) => {
    rows.push({
      kind: "row",
      cells: [
        { text: px(r.strike), bold: view.largest?.strike === r.strike, muted: view.largest?.strike !== r.strike },
        ...r.cells.map((v, ci): ShareCell => {
          if (v == null) return { text: "" };
          if (v === 0) return { text: "0", muted: true };
          const max = view.expiries[ci].maxAbs;
          return { text: heatMoney(v), fill: v > 0 ? "pos" : "neg", depth: max > 0 ? Math.min(1, Math.abs(v) / max) : 0, outline: view.expiries[ci].peakStrike === r.strike };
        }),
        { text: heatMoney(r.total) || "0", bold: true, fill: r.total > 0 ? "pos" : r.total < 0 ? "neg" : undefined, depth: 0 },
      ],
      tags: [...(view.marks[String(r.strike)] ?? []).map((m) => ({ text: m, tone: TAG_TONE[m] ?? ("plain" as ShareTone) })), ...(areaTags.get(r.strike) ?? [])],
    });
    if (i === view.priceAfterRow) rows.push(price);
  });
  const lv = h.levels;
  const level = (v: number | null) => (v != null && Number.isFinite(v) ? px(v) : "not found");
  const out = view.leftOut;
  const notes = [
    "Each figure is the net dollars dealers would have to hedge for a 1% move in the stock, at that strike and expiration. Total is the row across the expirations shown.",
    `Settings: open interest only (today's trading is not in it), expirations out to ${h.dteMax} days. The model assumes dealers are long the calls and short the puts; who holds each contract is not known, and where that is wrong the colours are wrong with it.`,
    "Ceiling: the strike at or above the price with the largest positive total. Floor: the strike at or below it with the most negative total. Turning point: the price nearest the current one where the model's total changes sign. All three are counted over every expiration read, which can be more than the ones shown.",
    "This is a map of positioning. It is not a forecast, and it has no record of its own yet.",
  ];
  if (out.strikes > 0 || out.expiries > 0) notes.push(`Not shown: ${out.strikes} strike${out.strikes === 1 ? "" : "s"} further from the price and ${out.expiries} later expiration${out.expiries === 1 ? "" : "s"}.`);
  if (h.oiNote) notes.push(`Open interest: ${h.oiNote}`);
  if (h.dealerSignNote) notes.push(h.dealerSignNote);
  if (h.screen && (view.rows.length > h.screen.rows || view.expiries.length > h.screen.cols)) {
    notes.push("This picture holds more strikes and expirations than the grid on the site. Total and Largest strike are counted over the expirations in this picture, so they can differ from the site's bold strike.");
  }
  if (areasMarked > 0) notes.push(`"vol" marks an unusual-volume area on the strikes it covers, or on the nearest strike when it falls between two: five-minute bars that traded at least ${UNUSUAL_MULTIPLE} times their usual volume over the last ${h.volumeAreas!.sessions} sessions, with the dollars placed there and the dates (month/day) it traded. Bar volume is on and off exchange together; it does not say who traded or which way.`);
  if (h.contractsNoSigma) notes.push(`${h.contractsNoSigma.toLocaleString("en-US")} contracts had no usable implied volatility and are not in the figures.`);
  return {
    file: `gamma-map-${symbol.replace(/[^A-Za-z0-9]/g, "")}`,
    title: "Gamma map", symbol,
    headline: px(h.spot),
    subtitle: `Option chain read ${h.readLabel || "at a time the feed did not give"}`,
    warning: h.lastSession ? "From the last session: the market is closed" : h.stale ? "This read is old: the chain has not refreshed" : null,
    facts: [
      { label: "Ceiling", value: level(lv.callWall), tone: "up" },
      { label: "Floor", value: level(lv.putWall), tone: "down" },
      { label: "Turning point", value: level(lv.gammaFlip), tone: "warn" },
      { label: "Largest strike", value: view.largest ? `${px(view.largest.strike)}  ${heatMoney(view.largest.total)}` : "none", tone: "plain" },
    ],
    head: [
      { text: "Strike" },
      ...view.expiries.map((e) => ({ text: shortExpiry(e.label), over: heatMoney(e.net) || "0", overTone: (e.net >= 0 ? "up" : "down") as ShareTone })),
      { text: "Total" },
    ],
    rows,
    legend: [
      { swatch: "pos", text: "calls outweigh puts" },
      { swatch: "neg", text: "puts outweigh calls" },
      { swatch: "outline", text: "largest in its expiration" },
      { swatch: "line", text: "the price" },
    ],
    legendNote: "darker is larger within its expiration",
    notes,
    brand: "Batcave options desk",
  };
}

/** What the unusual-volume areas card hands over (server/volumeAreas.ts response plus the read time as text). */
export interface AreasShareIn {
  last: number | null; sessions: number; unusualBars: number; unusualDollars: number; allDollars: number;
  areas: Array<{ low: number; high: number; dollars: number; bars: number; days: number; dayList: string[]; where: "above" | "below" | "at"; awayPct: number; share: number }>;
  line: string; notes: string[];
  readLabel: string;
}

/** The unusual-volume areas of one ticker as a picture. Null when there is nothing to draw. */
export function volumeAreasShareCard(symbol: string, v: AreasShareIn): ShareCard | null {
  if (!(v.last != null && v.last > 0) || !v.areas.length) return null;
  const p2 = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: n < 1000 ? 2 : 0, maximumFractionDigits: n < 1000 ? 2 : 0 });
  const usd = (n: number) => (n >= 1e9 ? `$${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(0)}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}K` : `$${Math.round(n)}`);
  const maxDollars = Math.max(...v.areas.map((a) => a.dollars));
  const sorted = v.areas.slice().sort((a, b) => b.high - a.high);
  const rows: ShareRow[] = [];
  const price: ShareRow = { kind: "price", text: `price ${p2(v.last)}` };
  let placed = false;
  for (const a of sorted) {
    if (!placed && a.where === "below") { rows.push(price); placed = true; }
    rows.push({
      kind: "row",
      cells: [
        { text: p2(a.low), bold: true },
        { text: p2(a.high), bold: true },
        { text: usd(a.dollars), fill: "pos", depth: maxDollars > 0 ? a.dollars / maxDollars : 0 },
        { text: `${Math.round(a.share * 100)}%` },
        { text: String(a.days) },
        { text: String(a.bars) },
        { text: a.where === "at" ? "0.0%" : `${a.awayPct.toFixed(1)}%`, muted: true },
      ],
      tags: [
        a.where === "at" ? { text: "price is inside", tone: "warn" as ShareTone } : { text: a.where, tone: (a.where === "above" ? "up" : "down") as ShareTone },
        { text: a.dayList.map(shortDay).join("  "), tone: "plain" as ShareTone },
      ],
    });
  }
  if (!placed) rows.push(price);
  const nearest = (w: "above" | "below") => sorted.filter((a) => a.where === w).sort((a, b) => a.awayPct - b.awayPct)[0];
  const up = nearest("above"), dn = nearest("below"), biggest = sorted.slice().sort((a, b) => b.dollars - a.dollars)[0];
  return {
    file: `volume-areas-${symbol.replace(/[^A-Za-z0-9]/g, "")}`,
    title: "Unusual-volume areas", symbol,
    headline: p2(v.last),
    subtitle: `Five-minute bars read ${v.readLabel || "at a time the feed did not give"} · last ${v.sessions} sessions`,
    warning: null,
    facts: [
      { label: "Nearest above", value: up ? `${p2(up.low)} - ${p2(up.high)}` : "none", tone: "up" },
      { label: "Nearest below", value: dn ? `${p2(dn.low)} - ${p2(dn.high)}` : "none", tone: "down" },
      { label: "Heaviest", value: `${p2(biggest.low)} - ${p2(biggest.high)}`, tone: "warn" },
      { label: "Unusual volume", value: `${usd(v.unusualDollars)} in ${v.unusualBars} bars`, tone: "plain" },
    ],
    head: [{ text: "Low" }, { text: "High" }, { text: "Dollars" }, { text: "Share" }, { text: "Days" }, { text: "Bars" }, { text: "Away" }],
    tagsHead: "Dates it traded",
    rows,
    legend: [{ swatch: "pos", text: "dollars traded in unusual bars" }, { swatch: "line", text: "the price" }],
    legendNote: "darker is more dollars",
    notes: [v.line, ...v.notes],
    brand: "Batcave options desk",
  };
}
