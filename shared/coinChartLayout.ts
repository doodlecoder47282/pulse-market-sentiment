// Where everything on the Majors coin chart goes (client/src/components/CoinProjectionCard.tsx). Pure: the
// component measures its own width, calls coinChartLayout, and draws what comes back, so every rule here is
// tested without a browser (tests/quant/coin-chart-layout.test.ts).
//
// The chart, in the style of the Models tab projection: three paths from "now" through day, week, month
// and 3 months (High of range, Middle, Low of range) with a dot at each step, the price printed at each
// dot, and the marked levels as labelled horizontal lines.
//
//   price axis   a log scale: equal distances are equal percentage moves.
//   step axis    the four horizons are EVENLY SPACED STEPS, not time: 1, 7, 30 and 90 days cannot share a
//                true time axis with room for a number at each dot, so the axis says it is steps.
//   gutter       every line's name and end price sits in a column to the right of the plot, one row per
//                label, ROW_H px per row (a level's name is a tap target, 24 px at least). Rows that would
//                collide are pushed apart and joined to their line by a short leader.
//   dot prices   printed up and to the left of a High dot and down and to the left of a Low dot, clear of
//                the path. A number that cannot be placed without touching another number or a dot is not
//                printed (it is still in the one-line read above the chart) and is counted.
//   levels       only levels near enough to today's price to keep the paths readable, nearest first, at
//                most `maxLevels` (5 on a phone). The rest are returned in `listed` for the list below.
//
// A level here is anything with a price and a name; `kind: "area"` is reserved for volume areas, which can
// be passed in later without changing this file.

export const ROW_H = 24;
export const CHART_H = 400;
/** A level further from today's price than this multiple of the 3-month High's distance is listed, not drawn. */
export const LEVEL_REACH = 1.6;
export const PHONE_MAX_LEVELS = 5;
export const WIDE_MAX_LEVELS = 8;
/** Under this width the chart uses the phone geometry (two-line gutter labels, short step names). */
export const COMPACT_UNDER = 560;
/** Mono digits: a character is taken as this share of the font size wide (a little over the true 0.6). */
export const CHAR_W = 0.62;
/** Words in the interface font: a letter is taken as this share of the font size wide. */
export const WORD_W = 0.55;

export interface ChartLevelIn {
  key: string;
  /** The name as written in sentences, and a short form for the chart's gutter. */
  name: string; short: string;
  price: number;
  kind: "high" | "low" | "area";
  /** The glossary name to look the definition up by. */
  define: string;
}

export interface CoinChartIn {
  width: number;
  spot: number;
  horizons: ReadonlyArray<{ days: number; q10: number; q90: number; strong: number | null; weak: number | null }>;
  levels: ReadonlyArray<ChartLevelIn>;
  /** Price text, e.g. usd(). */
  money: (v: number) => string;
}

export interface Box { left: number; right: number; top: number; bottom: number }
export type PathKey = "high" | "mid" | "low" | "ifHigh" | "ifLow";
export interface ChartPath { key: PathKey; points: Array<{ x: number; y: number; price: number }> }
export interface DotLabel { path: "high" | "low"; step: number; text: string; x: number; y: number; anchor: "end" | "start"; box: Box }
export interface GutterLabel {
  key: string;
  kind: "path" | "whatIf" | "level";
  path?: PathKey;
  level?: ChartLevelIn;
  price: number;
  /** Where its line meets the right edge of the plot, and where the label's centre was placed. */
  lineY: number; y: number;
}
export interface CoinChartLayout {
  compact: boolean;
  W: number; H: number;
  plot: Box;
  gutter: { x: number; width: number };
  font: number;
  ticks: Array<{ y: number; text: string }>;
  steps: Array<{ x: number; label: string; anchor: "start" | "middle" | "end" }>;
  stepNote: { x: number; y: number; text: string };
  paths: ChartPath[];
  dotLabels: DotLabel[];
  /** Dot prices that could not be printed without a collision. */
  dotLabelsLeftOut: number;
  levelLines: Array<{ key: string; y: number; level: ChartLevelIn }>;
  gutterLabels: GutterLabel[];
  /** Levels not drawn, nearest first, and why. */
  listed: Array<{ level: ChartLevelIn; why: "far" | "more" }>;
}

export const boxesTouch = (a: Box, b: Box, gap = 1): boolean =>
  a.left < b.right + gap && b.left < a.right + gap && a.top < b.bottom + gap && b.top < a.bottom + gap;

/** Axis money: "$48.7k" from 10,000 up so a tick fits its column, the full figure below. */
export function axisMoney(v: number, money: (v: number) => string): string {
  if (!Number.isFinite(v)) return "n/a";
  if (v >= 1e6) return `$${(v / 1e6).toFixed(2)}m`;
  if (v >= 10_000) return `$${(v / 1000).toFixed(v >= 100_000 ? 0 : 1)}k`;
  return money(v);
}

/**
 * Centres for a column of rows `rowH` tall: each as near its wanted place as it can be with no two rows
 * overlapping and all inside [min, max]. Returns null when they cannot all fit. Order is preserved.
 */
export function spreadRows(wanted: readonly number[], rowH: number, min: number, max: number): number[] | null {
  const n = wanted.length;
  if (!n) return [];
  if ((n - 1) * rowH > max - min + 1e-9) return null;
  const order = wanted.map((w, k) => ({ w, k })).sort((a, b) => a.w - b.w || a.k - b.k);
  const y = order.map((o) => Math.min(max, Math.max(min, o.w)));
  for (let k = 1; k < n; k++) if (y[k] - y[k - 1] < rowH) y[k] = y[k - 1] + rowH;
  if (y[n - 1] > max) { y[n - 1] = max; for (let k = n - 2; k >= 0; k--) if (y[k + 1] - y[k] < rowH) y[k] = y[k + 1] - rowH; }
  const out = new Array<number>(n);
  order.forEach((o, k) => { out[o.k] = y[k]; });
  return out;
}

/** Step names, longest first; the first set whose labels clear each other at the width is used. */
const STEP_NAMES: ReadonlyArray<Record<number, string>> = [
  { 1: "1 day", 7: "1 week", 30: "1 month", 90: "3 months" },
  { 1: "day", 7: "week", 30: "month", 90: "3 mo" },
  { 1: "1d", 7: "1w", 30: "1m", 90: "3m" },
];
/** The step labels along the bottom: the first at the left edge, the last at the right, the rest centred; the longest names that do not touch. */
export function stepLabels(xs: readonly number[], days: readonly number[], font: number): CoinChartLayout["steps"] {
  const build = (names: Record<number, string>) => xs.map((x, k) => ({
    x, label: k === 0 ? "now" : names[days[k - 1]] ?? `${days[k - 1]}d`,
    anchor: (k === 0 ? "start" : k === xs.length - 1 ? "end" : "middle") as "start" | "middle" | "end",
  }));
  let out = build(STEP_NAMES[STEP_NAMES.length - 1]);
  for (const names of STEP_NAMES) {
    const tryIt = build(names), spans = tryIt.map(stepSpan(font));
    if (spans.every((s, k) => k === 0 || s.left - spans[k - 1].right >= 3)) { out = tryIt; break; }
  }
  return out;
}
/** The stretch a step label covers (a letter is taken as WORD_W of the font size wide). */
export const stepSpan = (font: number) => (s: { x: number; label: string; anchor: "start" | "middle" | "end" }): { left: number; right: number } => {
  const w = s.label.length * font * WORD_W;
  return s.anchor === "start" ? { left: s.x, right: s.x + w } : s.anchor === "end" ? { left: s.x - w, right: s.x } : { left: s.x - w / 2, right: s.x + w / 2 };
};

export function coinChartLayout(i: CoinChartIn): CoinChartLayout | null {
  const hs = i.horizons, n = hs.length;
  if (!(i.width > 0) || !(i.spot > 0) || !n || hs.some((h) => !(h.q10 > 0) || !(h.q90 >= h.q10))) return null;
  const compact = i.width < COMPACT_UNDER;
  const W = Math.floor(i.width), H = CHART_H, font = compact ? 10 : 11;
  const g = compact ? { L: 46, T: 16, B: 38, gutter: 90, maxLevels: PHONE_MAX_LEVELS } : { L: 64, T: 16, B: 40, gutter: 196, maxLevels: WIDE_MAX_LEVELS };
  const plot: Box = { left: g.L, right: W - g.gutter - 8, top: g.T, bottom: H - g.B };
  if (plot.right - plot.left < 60) return null;
  const last = hs[n - 1];
  const hasWhatIf = hs.every((h) => h.strong != null && h.weak != null && h.strong > 0 && h.weak > 0);

  // Which levels are drawn: near enough to keep the paths readable, nearest first, up to the cap.
  const dist = (p: number) => Math.abs(Math.log(p / i.spot));
  const reach = LEVEL_REACH * Math.log(last.q90 / i.spot);
  const ranked = i.levels.filter((l) => l.price > 0 && Number.isFinite(l.price)).slice().sort((a, b) => dist(a.price) - dist(b.price));
  const near = ranked.filter((l) => dist(l.price) <= reach), far = ranked.filter((l) => dist(l.price) > reach);
  const pathRows = 3 + (hasWhatIf ? 2 : 0);
  const rowMin = ROW_H / 2, rowMax = plot.bottom - ROW_H / 2;
  const fits = Math.max(0, Math.floor((rowMax - rowMin) / ROW_H) + 1 - pathRows);
  const cap = Math.min(g.maxLevels, fits);
  const drawn = near.slice(0, cap);
  const listed: CoinChartLayout["listed"] = [...near.slice(cap).map((level) => ({ level, why: "more" as const })), ...far.map((level) => ({ level, why: "far" as const }))];

  // The price scale.
  const vals = [i.spot, ...hs.flatMap((h) => [h.q10, h.q90]), ...(hasWhatIf ? hs.flatMap((h) => [h.strong as number, h.weak as number]) : []), ...drawn.map((l) => l.price)];
  const lo = Math.log(Math.min(...vals)), hi = Math.log(Math.max(...vals)), pad = (hi - lo) * 0.07 || 0.01;
  const y = (v: number) => plot.top + (plot.bottom - plot.top) * (1 - (Math.log(v) - (lo - pad)) / (hi - lo + 2 * pad));
  const x = (k: number) => plot.left + ((plot.right - plot.left) * k) / n;

  const tickCount = compact ? 4 : 5;
  const ticks = Array.from({ length: tickCount }, (_, k) => { const v = Math.exp(lo + ((hi - lo) * k) / (tickCount - 1)); return { y: y(v), text: axisMoney(v, i.money) }; });
  const steps = stepLabels(Array.from({ length: n + 1 }, (_, k) => x(k)), hs.map((h) => h.days), font);
  const stepNote = { x: plot.left, y: plot.bottom + 29, text: `${compact ? "steps, not time" : "even steps, not a time scale"}: ${hs.map((h) => h.days).join(", ")} days` };

  const line = (key: PathKey, get: (h: CoinChartIn["horizons"][number]) => number): ChartPath =>
    ({ key, points: [{ x: x(0), y: y(i.spot), price: i.spot }, ...hs.map((h, k) => ({ x: x(k + 1), y: y(get(h)), price: get(h) }))] });
  const paths: ChartPath[] = [line("high", (h) => h.q90), line("mid", () => i.spot), line("low", (h) => h.q10)];
  if (hasWhatIf) paths.push(line("ifHigh", (h) => Math.max(h.strong as number, h.weak as number)), line("ifLow", (h) => Math.min(h.strong as number, h.weak as number)));

  // The gutter: one row per line, pushed apart.
  const rows: GutterLabel[] = [
    { key: "high", kind: "path", path: "high", price: last.q90, lineY: y(last.q90), y: 0 },
    { key: "mid", kind: "path", path: "mid", price: i.spot, lineY: y(i.spot), y: 0 },
    { key: "low", kind: "path", path: "low", price: last.q10, lineY: y(last.q10), y: 0 },
    ...(hasWhatIf ? [
      { key: "ifHigh", kind: "whatIf" as const, path: "ifHigh" as const, price: Math.max(last.strong as number, last.weak as number), lineY: y(Math.max(last.strong as number, last.weak as number)), y: 0 },
      { key: "ifLow", kind: "whatIf" as const, path: "ifLow" as const, price: Math.min(last.strong as number, last.weak as number), lineY: y(Math.min(last.strong as number, last.weak as number)), y: 0 },
    ] : []),
    ...drawn.map((level) => ({ key: level.key, kind: "level" as const, level, price: level.price, lineY: y(level.price), y: 0 })),
  ];
  const placed = spreadRows(rows.map((r) => r.lineY), ROW_H, rowMin, rowMax) as number[];
  rows.forEach((r, k) => { r.y = placed[k]; });
  const gutterLabels = rows.slice().sort((a, b) => a.y - b.y);

  // Dot prices: High up and to the left of its dot, Low down and to the left; the last step's price is in the gutter.
  const dotR = 4, textH = font + 2;
  const dots: Box[] = paths.filter((p) => p.key === "high" || p.key === "mid" || p.key === "low")
    .flatMap((p) => p.points.map((pt) => ({ left: pt.x - dotR, right: pt.x + dotR, top: pt.y - dotR, bottom: pt.y + dotR })));
  const dotLabels: DotLabel[] = [];
  let leftOut = 0;
  for (let k = 1; k < n; k++) {
    for (const key of ["high", "low"] as const) {
      const pt = paths.find((p) => p.key === key)!.points[k];
      const text = i.money(pt.price), w = Math.ceil(text.length * font * CHAR_W);
      const up = key === "high" ? -1 : 1;
      let done = false;
      // First choice hugs the dot; the second stands one line further off; then the same on the right.
      for (const [anchor, off] of [["end", 7], ["end", 7 + textH], ["start", 7], ["start", 7 + textH]] as const) {
        let left = anchor === "end" ? pt.x + 3 - w : pt.x - 3;
        left = Math.min(Math.max(left, plot.left + 2), plot.right - w);
        const mid = pt.y + up * (off + textH / 2);
        const box: Box = { left, right: left + w, top: mid - textH / 2, bottom: mid + textH / 2 };
        if (box.top < 2 || box.bottom > plot.bottom - 1) continue;
        if (dots.some((d) => boxesTouch(d, box)) || dotLabels.some((d) => boxesTouch(d.box, box, 2))) continue;
        dotLabels.push({ path: key, step: k, text, x: left, y: mid, anchor: "start", box });
        done = true;
        break;
      }
      if (!done) leftOut++;
    }
  }

  return {
    compact, W, H, plot, gutter: { x: plot.right + 8, width: g.gutter }, font, ticks, steps, stepNote, paths, dotLabels, dotLabelsLeftOut: leftOut,
    levelLines: drawn.map((level) => ({ key: level.key, y: y(level.price), level })), gutterLabels, listed,
  };
}

/** The model's merged highs and lows ("7- and 30-day high") as chart levels, with the gutter's short name ("7/30-day high"). */
export function coinChartLevels(marks: ReadonlyArray<{ name: string; side: "high" | "low"; price: number }>): ChartLevelIn[] {
  return marks.map((m) => ({
    key: `${m.side}-${m.price}`, name: m.name, short: m.name.replace(/-, /g, "/").replace(/- and /g, "/"),
    price: m.price, kind: m.side, define: m.side === "high" ? "recent high" : "recent low",
  }));
}
