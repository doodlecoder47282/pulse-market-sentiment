// shared/modelChartLayout.ts
//
// The geometry of the Models path chart (owner, 2026-12-07, on his iPhone: level names printed over each
// other and under the path lines, uneven axis numbers, an axis tick that read "CLOSE 7,486"). Pure: no
// drawing here, only where things go, so every rule is tested.
//
//   niceScale        even, round axis numbers that cover the data
//   pickChartLevels  which levels are named on the chart when not all of them fit (the rest go to the list)
//   layoutLabels     label positions in the right-hand gutter: never closer than a minimum gap
//   splitPathAtBand  the part of a path inside the priced move, and the part past it
//   pathAim          which level a path's end point is (or that it is not a level at all)
//   axisTickLabel    a time-axis tick without a price baked into it
//   xTickIndexes     which time-axis ticks are printed when they do not all fit
//   chartGutterPx    how wide the label gutter is: on a phone the plot keeps at least 55% of the width
//   groupLevelsAtSamePrice  levels that print the same price share one label ("A / B 7,212")
//   wrapWords        a label broken into lines that fit the gutter

const fin = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const r6 = (n: number) => parseFloat(n.toFixed(6));

export interface NiceScale { min: number; max: number; step: number; ticks: number[] }

/** Even, round ticks (steps of 1, 2, 2.5 or 5 times a power of ten) covering lo..hi with about `target` steps. */
export function niceScale(lo: number, hi: number, target = 6): NiceScale {
  if (!fin(lo) || !fin(hi)) return { min: 0, max: 1, step: 1, ticks: [0, 1] };
  if (hi < lo) [lo, hi] = [hi, lo];
  if (hi === lo) { const pad = Math.abs(lo) * 0.01 || 1; lo -= pad; hi += pad; }
  const want = Math.max(2, Math.floor(target));
  const raw = (hi - lo) / want;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = r6(([1, 2, 2.5, 5, 10].find((m) => m * pow >= raw - 1e-12) ?? 10) * pow);
  const min = r6(Math.floor(lo / step + 1e-9) * step);
  const max = r6(Math.ceil(hi / step - 1e-9) * step);
  const ticks: number[] = [];
  for (let i = 0; i <= Math.round((max - min) / step); i++) ticks.push(r6(min + i * step));
  return { min, max, step, ticks };
}

export interface LevelLike { kind: string; price: number }

/** The three levels that are always named on the chart when the model has them. */
export const KEY_LEVEL_KINDS: readonly string[] = ["zeroGamma", "putWall", "callWall"];

/**
 * Levels named on the chart: the key ones first, then the nearest to the price, up to `max`. `hidden` is
 * what did not fit; it stays in the list under the chart. Both come back highest price first.
 */
export function pickChartLevels<T extends LevelLike>(levels: readonly T[], spot: number, max: number, always: readonly string[] = KEY_LEVEL_KINDS): { shown: T[]; hidden: T[] } {
  const usable = levels.filter((l) => fin(l.price));
  const cap = Math.max(0, Math.floor(max));
  const byNear = usable.map((l, i) => ({ l, i })).sort((a, b) => Math.abs(a.l.price - spot) - Math.abs(b.l.price - spot) || a.i - b.i);
  const ordered = [...byNear.filter((x) => always.includes(x.l.kind)), ...byNear.filter((x) => !always.includes(x.l.kind))];
  const shownSet = new Set(ordered.slice(0, cap).map((x) => x.i));
  const desc = (a: T, b: T) => b.price - a.price;
  return {
    shown: usable.filter((_, i) => shownSet.has(i)).sort(desc),
    hidden: usable.filter((_, i) => !shownSet.has(i)).sort(desc),
  };
}

/** How many level names fit in a gutter `height` tall once `fixed` (path ends, the price) is set aside. */
export function levelLabelCapacity(height: number, fixed: number, rowHeight: number, gap: number, cap: number): number {
  if (!(rowHeight > 0)) return 0;
  return Math.max(0, Math.min(Math.floor(cap), Math.floor((height - fixed + gap) / (rowHeight + gap))));
}

export interface LabelIn { id: string; /** Where the label wants its centre (the pixel row of its line). */ y: number; /** Label height in px. */ h: number }
export interface LabelOut { id: string; y: number; /** Centre of the label after spacing. */ labelY: number; h: number; /** True when the label had to leave its line: draw a leader. */ moved: boolean }

/**
 * Stack labels down one gutter so no two are closer than `gap` px and none leaves top..bottom. Each label
 * stays on its own line when it can; a crowded run is spread evenly around the lines it belongs to (so one
 * crowded pair does not push every label under it). Order top to bottom follows the lines, so leaders never
 * cross. When the labels cannot all fit, they keep the gap and run past the bottom: the caller is expected
 * to have picked a count that fits (levelLabelCapacity).
 */
export function layoutLabels(items: readonly LabelIn[], top: number, bottom: number, gap: number): LabelOut[] {
  const sorted = items.filter((it) => fin(it.y) && it.h > 0).map((it, i) => ({ it, i })).sort((a, b) => a.it.y - b.it.y || a.i - b.i).map((x) => x.it);
  interface Block { first: number; last: number; /** Sum of the block tops each member would like. */ want: number; height: number; top: number }
  const blocks: Block[] = [];
  const place = (b: Block) => { b.top = Math.max(top, Math.min(b.want / (b.last - b.first + 1), bottom - b.height)); };
  sorted.forEach((it, i) => {
    const b: Block = { first: i, last: i, want: it.y - it.h / 2, height: it.h, top: 0 };
    place(b);
    blocks.push(b);
    while (blocks.length > 1) {
      const cur = blocks[blocks.length - 1], prev = blocks[blocks.length - 2];
      if (prev.top + prev.height + gap <= cur.top + 1e-9) break;
      // Merge: each member of `cur` sits prev.height + gap lower inside the joined block.
      prev.want += cur.want - (cur.last - cur.first + 1) * (prev.height + gap);
      prev.height += gap + cur.height;
      prev.last = cur.last;
      blocks.pop();
      place(prev);
    }
  });
  const out: LabelOut[] = [];
  for (const b of blocks) {
    let y = b.top;
    for (let i = b.first; i <= b.last; i++) {
      const it = sorted[i];
      const labelY = y + it.h / 2;
      out.push({ id: it.id, y: it.y, labelY, h: it.h, moved: Math.abs(labelY - it.y) > 1 });
      y += it.h + gap;
    }
  }
  return out;
}

export interface PathPoint { x: number; price: number }

/**
 * A path cut where it first leaves lo..hi (the priced move around the current price). `inside` is drawn
 * solid; `outside` starts at the crossing and is drawn faint. A path that never leaves has no outside part.
 */
export function splitPathAtBand(points: readonly PathPoint[], lo: number | null | undefined, hi: number | null | undefined): { inside: PathPoint[]; outside: PathPoint[] } {
  const pts = points.filter((p) => fin(p.x) && fin(p.price));
  if (!fin(lo) || !fin(hi) || !(hi > lo) || pts.length < 2) return { inside: pts, outside: [] };
  const within = (p: number) => p >= lo - 1e-9 && p <= hi + 1e-9;
  if (!within(pts[0].price)) return { inside: [], outside: pts };
  for (let i = 1; i < pts.length; i++) {
    if (within(pts[i].price)) continue;
    const a = pts[i - 1], b = pts[i];
    const edge = b.price > hi ? hi : lo;
    const f = (edge - a.price) / (b.price - a.price);
    const cross: PathPoint = { x: a.x + (b.x - a.x) * f, price: edge };
    return { inside: [...pts.slice(0, i), cross], outside: [cross, ...pts.slice(i)] };
  }
  return { inside: pts, outside: [] };
}

/** Points past the edge of the priced move (0 when inside it, null when the move is not known). */
export function pointsOutsideMove(target: number, spot: number, move: number | null | undefined): number | null {
  if (!fin(target) || !fin(spot) || !fin(move) || !(move > 0)) return null;
  return Math.max(0, Math.abs(target - spot) - move);
}

/**
 * Which level a path's end point is. The server (server/models.ts generatePaths) sets the bull end to the
 * upside target, else the ceiling; the base end to the strongest pin, else the turning point; the bear end
 * to the downside target, else the floor. When none of those is where the path ends, the end is not a level
 * (a set distance from the price, or the bear path's cap) and `kind` is null.
 */
export const PATH_AIM_KINDS: Record<"bull" | "base" | "bear", readonly string[]> = {
  bull: ["upsidePivot", "callWall"],
  base: ["dominantMag", "zeroGamma"],
  bear: ["downsidePivot", "putWall"],
};
export function pathAim(pathKind: "bull" | "base" | "bear", target: number, levels: readonly LevelLike[]): { kind: string | null } {
  for (const k of PATH_AIM_KINDS[pathKind]) {
    const lv = levels.find((l) => l.kind === k);
    if (lv && fin(lv.price) && Math.abs(lv.price - target) < 0.011) return { kind: k };
  }
  return { kind: null };
}

/** True when the base path ends at or beyond the bull or bear end: it is then a path to a level, not a middle case. */
export function baseOutsideEnds(base: number | null | undefined, bull: number | null | undefined, bear: number | null | undefined): boolean {
  if (!fin(base) || !fin(bull) || !fin(bear)) return false;
  return !(base > bear && base < bull);
}

/**
 * A time-axis tick as the reader should see it. The server writes the last waypoint as "CLOSE 7,486" or
 * "FRI 12/11 7,176": the price is the end of whichever path the label was taken from, and on the axis it
 * read as the close itself. The tick keeps the time and drops the price.
 */
export function axisTickLabel(label: string | null | undefined): string {
  const s = String(label ?? "").trim();
  const m = /^(.*\S)\s+\d[\d,]*(?:\.\d+)?$/.exec(s);
  return m ? m[1] : s;
}

/**
 * Whether the audit box prints its time-decay flip row. One flip is enough: the path chart no longer draws
 * the flips as lines, so with a single flip, no turning point and no tightening read, the row is the only
 * place that price shows (review, 2026-12-07; the row used to need two flips or a tightening read).
 */
export function showFlipRow(flips: readonly number[] | null | undefined, hasTightening: boolean): boolean {
  return hasTightening || (Array.isArray(flips) && flips.some((x) => fin(x)));
}

/** Which of `n` evenly spaced ticks to print so labels `labelPx` wide do not touch across `widthPx`. First and last always print. */
export function xTickIndexes(n: number, widthPx: number, labelPx: number): number[] {
  if (!(n > 0)) return [];
  if (n === 1) return [0];
  const span = n - 1;
  for (let s = 1; s < span; s++) {
    if (span % s !== 0) continue;
    if ((widthPx / span) * s >= labelPx) return Array.from({ length: span / s + 1 }, (_, i) => i * s);
  }
  return [0, span];
}

/** On a phone the plot (between the price axis and the label gutter) keeps at least this share of the chart's width. */
export const PHONE_PLOT_SHARE = 0.55;
export const WIDE_GUTTER_PX = 204;
export const PHONE_GUTTER_MAX_PX = 140;

/**
 * Width of the right-hand label gutter. Wide screens: a fixed 204 px. Phones (owner's iPhone, 2026-12-07: the
 * plot filled the left half of the card and the names took the rest): whatever is left once the plot has its
 * 55%, at most 140 px. Names that no longer fit on one line wrap (wrapWords).
 */
export function chartGutterPx(boxW: number, phone: boolean, axisW: number): number {
  if (!phone) return WIDE_GUTTER_PX;
  if (!fin(boxW) || boxW <= 0) return PHONE_GUTTER_MAX_PX;
  return Math.max(0, Math.min(PHONE_GUTTER_MAX_PX, Math.floor(boxW - axisW - Math.ceil(boxW * PHONE_PLOT_SHARE))));
}

export interface LevelGroup<T extends LevelLike> { price: number; levels: T[] }

/**
 * Levels that print the same price share one label. Two different measures can land on one strike (seen
 * 2026-12-07 on the 3-month view: FAST-MOVE ZONE 7,212 and FASTER ABOVE 7,212, two labels for one line);
 * the group keeps both names, in the order given, and one price. `same` decides what "the same price" is:
 * the caller passes the chart's own price format, so levels merge exactly when their printed numbers match.
 */
export function groupLevelsAtSamePrice<T extends LevelLike>(levels: readonly T[], same: (a: number, b: number) => boolean = (a, b) => Math.abs(a - b) < 0.005): LevelGroup<T>[] {
  const out: LevelGroup<T>[] = [];
  for (const l of levels) {
    if (!fin(l.price)) continue;
    const g = out.find((x) => same(x.price, l.price));
    if (g) g.levels.push(l); else out.push({ price: l.price, levels: [l] });
  }
  return out;
}

/**
 * `text` broken into lines no wider than `maxWidth`, by words, the way a browser wraps: as many words on a
 * line as fit. A single word wider than the line keeps a line to itself. `measure` gives a string's width.
 */
export function wrapWords(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const words = String(text ?? "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  if (!(maxWidth > 0)) return [words.join(" ")];
  const lines: string[] = [];
  let cur = words[0];
  for (const w of words.slice(1)) {
    if (measure(`${cur} ${w}`) <= maxWidth) cur = `${cur} ${w}`;
    else { lines.push(cur); cur = w; }
  }
  lines.push(cur);
  return lines;
}
