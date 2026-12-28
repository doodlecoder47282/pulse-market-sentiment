// What the picture of a chart shows, each cause by its own name (tests/ux/phone-layout-scan.mjs Part D). A picture that
// failed used to be recorded as 0% lit, the same as a chart that drew nothing. Pure (tests/quant/chart-picture.test.ts).
export const CHART_MIN_H = 100, CHART_MIN_LIT = 0.01;
/** x: h (px), lines (lines with a path), shotError, lit (share of lit pixels), flat (the picture is one colour), movedPx (while it was taken). */
export function chartPicture(x) {
  if (!(x.h > CHART_MIN_H)) return { ok: false, words: `${Math.round(x.h || 0)} px tall, the chart is not on the page at its size` };
  const tall = `${Math.round(x.h)} px tall, ${x.lines} lines`;
  if (x.shotError) return { ok: false, words: `${tall}, PICTURE FAILED (says nothing about the chart): ${x.shotError}` };
  const lit = `${(x.lit * 100).toFixed(1)}% lit`, moved = x.movedPx > 1 ? `, the chart moved ${Math.round(x.movedPx)} px while the picture was taken` : "";
  if (x.lit >= CHART_MIN_LIT && x.lines > 0) return { ok: true, words: `${tall}, ${lit}${moved}` };
  return { ok: false, words: `${tall}, ${lit}, ${!x.lines ? "NO LINES in the chart" : x.flat ? "BLANK: lines in the page, but the picture is one flat colour (not painted)" : "BLANK: lines in the page, almost nothing lit"}${moved}` };
}
