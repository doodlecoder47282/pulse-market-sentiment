// ModelYearsChart: the outermost zoom of the Models chart, years and decades (owner, Monday, December 7, 2026,
// 9:20 PM ET: "the look of that chart is how ours should look, just bounce them off pivots, make it readable").
//
// The index's daily closes as far back as Schwab's one request reaches, on a log price axis (equal heights are
// equal percentage moves). Sideways stretches are shaded red boxes labelled with their range and length; the
// legs between them are bold green arrows labelled with their move and length; falls of 20% or more from a
// closing high are marked with a red down-marker at the high and a green up-marker at the low. The rules are
// fixed and hand-set (shared/priceRegimes.ts) and stated under the chart with their counts. Nothing here
// compares the current leg with past ones or says how far it may go.
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { boxLabel, legLabel, longDate, priceRegimes, regimeCountsLine, regimeYears, SIDEWAYS_MIN_YEARS, TURN_MIN_DROP_PCT } from "@shared/priceRegimes";
import { placeLabels, type Rect } from "@shared/modelFractal";

export interface HistoryReply { symbol: string; display: string; state: "ok" | "unavailable"; reason: string | null; asOfMs: number | null; dates: string[]; closes: number[]; requested: string }

const ms = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const LABEL_PX = 13;
const BOX = "#ef4444", LEG = "#22c55e", LINE = "#cbd5e1";

/** Log-axis ticks: 1, 2 and 5 times powers of ten inside lo..hi (at most `max`); even round steps when the range holds fewer than three of those. */
export function logTicks(lo: number, hi: number, max: number): number[] {
  const out: number[] = [];
  for (let e = Math.floor(Math.log10(lo)) - 1; e <= Math.ceil(Math.log10(hi)); e++) for (const m of [1, 2, 5]) { const v = m * 10 ** e; if (v >= lo && v <= hi) out.push(v); }
  // A narrow range (a few years) can hold no 1-2-5 value: even steps of a round size are used instead.
  if (out.length < 3) {
    const raw = (hi - lo) / 4, pow = 10 ** Math.floor(Math.log10(raw));
    const step = ([1, 2, 2.5, 5, 10].find((m) => m * pow >= raw) ?? 10) * pow;
    const even: number[] = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) even.push(v);
    return even;
  }
  if (out.length <= max) return out;
  const step = Math.ceil(out.length / max);
  return out.filter((_, i) => i % step === 0);
}
const priceText = (n: number) => (n >= 1000 ? Math.round(n).toLocaleString("en-US") : n >= 100 ? n.toFixed(0) : n.toFixed(2));

/** The element's width; `ready` re-runs the measure once the element exists (it is not drawn while loading). */
function useWidth(ready: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setW(Math.round(el.clientWidth));
    read();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ready]);
  return [ref, w] as const;
}

export default function ModelYearsChart({ symbol, label }: { symbol: string; label: string }) {
  const { data, isLoading, isError } = useQuery<HistoryReply>({
    queryKey: ["/api/models/history", symbol],
    queryFn: async () => (await apiRequest("GET", `/api/models/history?symbol=${encodeURIComponent(symbol)}`)).json(),
    staleTime: 60 * 60_000,
  });
  const bars = useMemo(() => (data?.dates ?? []).map((d, i) => ({ date: d, close: data!.closes[i] })), [data]);
  const reg = useMemo(() => priceRegimes(bars), [bars]);
  const [ref, w] = useWidth(bars.length > 0);
  const phone = w > 0 && w < 560;
  const H = phone ? 440 : 540;
  const axisW = 52, padR = phone ? 12 : 20, top = 16, bottom = 28;
  const plotL = axisW, plotR = Math.max(axisW + 60, w - padR), plotT = top, plotB = H - bottom;

  const view = useMemo(() => {
    if (!bars.length || w <= 0) return null;
    const t0 = ms(bars[0].date), t1 = ms(bars[bars.length - 1].date);
    const lo = Math.min(...bars.map((b) => b.close)), hi = Math.max(...bars.map((b) => b.close));
    const lLo = Math.log(lo * 0.9), lHi = Math.log(hi * 1.12);
    const x = (d: string) => plotL + ((ms(d) - t0) / Math.max(1, t1 - t0)) * (plotR - plotL);
    const y = (p: number) => plotB - ((Math.log(p) - lLo) / (lHi - lLo)) * (plotB - plotT);
    // The line, thinned to about one point per 2 px (the last close of each stretch).
    const step = Math.max(1, Math.floor(bars.length / Math.max(50, (plotR - plotL) / 2)));
    const pts = bars.filter((_, i) => i % step === 0 || i === bars.length - 1).map((b) => `${x(b.date).toFixed(1)},${y(b.close).toFixed(1)}`).join(" ");
    const yearSpan = (t1 - t0) / (365.25 * 86_400_000);
    const everyYears = yearSpan > 30 ? 10 : yearSpan > 12 ? 5 : yearSpan > 5 ? 2 : 1;
    const firstYear = +bars[0].date.slice(0, 4) + 1;
    const xTicks: Array<{ x: number; text: string }> = [];
    for (let yr = Math.ceil(firstYear / everyYears) * everyYears; yr <= +bars[bars.length - 1].date.slice(0, 4); yr += everyYears) xTicks.push({ x: x(`${yr}-01-01`), text: String(yr) });
    return { x, y, pts, ticks: logTicks(lo * 0.9, hi * 1.12, phone ? 5 : 7), xTicks };
  }, [bars, w, plotL, plotR, plotT, plotB, phone]);

  // Labels: box labels above each box, leg labels above each arrow's middle; kept off each other (dropped ones are in the list below).
  const measure = (s: string) => s.length * LABEL_PX * 0.6 + 10;
  const labels = useMemo(() => {
    if (!view) return [];
    const items = [
      ...reg.boxes.map((b, i) => { const text = boxLabel(b); const x0 = view.x(b.start), x1 = view.x(b.end), yt = view.y(b.high), yb = view.y(b.low); const wd = measure(text);
        return { id: `box:${i}`, text, w: wd, h: 18, spots: [{ x: (x0 + x1) / 2 - wd / 2, y: yt - 22 }, { x: x0, y: yt - 22 }, { x: x1 - wd, y: yt - 22 }, { x: (x0 + x1) / 2 - wd / 2, y: yb + 4 }, { x: x0 + 2, y: yt + 2 }] }; }),
      ...reg.legs.map((l, i) => { const text = legLabel(l); const xa = view.x(l.start), xb = view.x(l.end), ya = view.y(l.from), yb = view.y(l.to); const mx = (xa + xb) / 2, my = (ya + yb) / 2; const wd = measure(text);
        return { id: `leg:${i}`, text, w: wd, h: 18, spots: [{ x: mx - wd - 6, y: my - 22 }, { x: mx - wd / 2, y: my - 26 }, { x: mx + 6, y: my + 4 }, { x: mx - wd / 2, y: my + 8 }, { x: xa, y: ya - 24 }] }; }),
    ];
    const bounds: Rect = { x: plotL + 2, y: plotT, w: plotR - plotL - 2, h: plotB - plotT };
    // The "Log scale" note in the top-left corner is kept clear.
    const placed = placeLabels(items, [{ x: plotL + 2, y: plotT, w: 270, h: 16 }], bounds, 4);
    return items.map((it, i) => ({ ...it, at: placed[i] }));
  }, [view, reg, plotL, plotR, plotT, plotB]);
  const dropped = labels.filter((l) => "dropped" in l.at);

  if (isLoading) return <div className="flex h-[300px] items-center justify-center text-[13px] text-muted-foreground" data-testid="batcave-years-loading">Reading {label}'s daily history from Schwab...</div>;
  if (isError || !data || data.state !== "ok" || !bars.length) {
    return <div className="rounded border border-border/40 p-4 text-[13px] text-muted-foreground" data-testid="batcave-years-unavailable">The years view needs {label}'s daily history from Schwab, which could not be read{data?.reason ? `: ${data.reason}` : ""}.</div>;
  }
  const last = bars[bars.length - 1];

  return (
    <div className="min-w-0" data-testid="batcave-years-block">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-1">
        <h3 className="font-mono text-[12px] font-semibold uppercase tracking-widest text-amber-400">{label} in years and decades</h3>
        <span className="text-[12px] text-muted-foreground" data-testid="batcave-years-span">{longDate(reg.first!)} to {longDate(reg.last!)}, {reg.bars.toLocaleString("en-US")} daily closes (Schwab: {data.requested})</span>
      </div>
      <div ref={ref} className="relative w-full" style={{ height: H }} data-testid="batcave-years-chart" data-no-swipe>
        {view && (
          <svg width={w} height={H} className="absolute inset-0" role="img" aria-label={`${label} daily closes on a log scale, ${reg.boxes.length} sideways stretches and ${reg.legs.length} legs marked.`}>
            <defs>
              <marker id="years-arrow" viewBox="0 0 10 10" refX={8} refY={5} markerWidth={4} markerHeight={4} orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill={LEG} /></marker>
            </defs>
            {view.ticks.map((t) => (
              <g key={`yt-${t}`}>
                <line x1={plotL} x2={plotR} y1={view.y(t)} y2={view.y(t)} stroke="#1e293b" />
                <text x={plotL - 6} y={view.y(t) + 4} textAnchor="end" fontSize={11} fill="#94a3b8" style={{ fontVariantNumeric: "tabular-nums" }}>{priceText(t)}</text>
              </g>
            ))}
            <text x={plotL + 4} y={plotT + 12} fontSize={11} fill="#94a3b8">Log scale: equal heights are equal % moves</text>
            {view.xTicks.map((t) => <text key={`xt-${t.text}`} x={t.x} y={plotB + 18} fontSize={11} fill="#94a3b8" textAnchor="middle">{t.text}</text>)}
            <line x1={plotL} x2={plotR} y1={plotB} y2={plotB} stroke="#334155" />
            <line x1={plotL} x2={plotL} y1={plotT} y2={plotB} stroke="#334155" />
            {reg.boxes.map((b, i) => (
              <rect key={`bx-${i}`} data-testid="batcave-years-box" x={view.x(b.start)} y={view.y(b.high)} width={Math.max(3, view.x(b.end) - view.x(b.start))} height={Math.max(3, view.y(b.low) - view.y(b.high))}
                fill={BOX} fillOpacity={0.18} stroke={BOX} strokeOpacity={0.7} strokeDasharray={b.open ? "5 3" : undefined} />
            ))}
            <polyline points={view.pts} fill="none" stroke={LINE} strokeWidth={1.2} strokeOpacity={0.85} />
            {reg.legs.map((l, i) => (
              <line key={`lg-${i}`} data-testid="batcave-years-leg" x1={view.x(l.start)} y1={view.y(l.from)} x2={view.x(l.end)} y2={view.y(l.to)} stroke={LEG} strokeWidth={5} strokeOpacity={0.55} strokeLinecap="round" markerEnd="url(#years-arrow)" />
            ))}
            {reg.turns.map((t, i) => {
              const x = view.x(t.date), y = view.y(t.price);
              return t.kind === "top"
                ? <path key={`tn-${i}`} data-testid="batcave-years-turn" d={`M ${x - 6} ${y - 14} L ${x + 6} ${y - 14} L ${x} ${y - 4} Z`} fill={BOX} />
                : <path key={`tn-${i}`} data-testid="batcave-years-turn" d={`M ${x - 6} ${y + 14} L ${x + 6} ${y + 14} L ${x} ${y + 4} Z`} fill={LEG} />;
            })}
            {labels.map((l) => ("dropped" in l.at ? null : (
              <g key={l.id} data-testid="batcave-years-label">
                <rect x={l.at.x} y={l.at.y} width={l.w} height={l.h} rx={3} fill="#030712" fillOpacity={0.85} />
                <text x={l.at.x + 5} y={l.at.y + 14} fontSize={LABEL_PX} fontWeight={700} fill={l.id.startsWith("box") ? "#fca5a5" : "#86efac"}>{l.text}</text>
              </g>
            )))}
            <circle cx={view.x(last.date)} cy={view.y(last.close)} r={4} fill="#f59e0b" stroke="#030712" strokeWidth={2} />
          </svg>
        )}
      </div>
      <div className="mt-2 space-y-1.5 text-[12px] leading-snug text-muted-foreground" data-testid="batcave-years-legend">
        <p className="text-foreground" data-testid="batcave-years-counts">{regimeCountsLine(reg, label)}</p>
        <p><span className="text-red-300">Shaded red box:</span> a sideways stretch, from a closing high to the first close above it, when that took {SIDEWAYS_MIN_YEARS} years or more; labelled with how far the high sat above the lowest close inside it, and its length. <span className="text-green-300">Bold green arrow:</span> the leg between stretches, labelled with its change and length. <span className="text-red-300">Red down-marker</span> and <span className="text-green-300">green up-marker:</span> a closing high and the low of a fall of {TURN_MIN_DROP_PCT}% or more before that high was passed. Every rule is hand-set; a different number gives different boxes.</p>
        {reg.belowHigh && <p data-testid="batcave-years-below-high">The last close is {Math.abs(reg.belowHigh.pct).toFixed(1)}% under the closing high of {longDate(reg.belowHigh.highDate)} ({priceText(reg.belowHigh.high)}).</p>}
        <ul className="space-y-0.5" data-testid="batcave-years-list">
          {reg.boxes.map((b, i) => <li key={`lb-${i}`}>Sideways {longDate(b.start)} to {longDate(b.end)}{b.open ? " (still open)" : ""}: high {priceText(b.high)}, low {priceText(b.low)} on {longDate(b.lowDate)}, {boxLabel(b)}.</li>)}
          {reg.legs.map((l, i) => <li key={`ll-${i}`}>Leg {longDate(l.start)} to {longDate(l.end)}: {priceText(l.from)} to {priceText(l.to)}, {legLabel(l)}.</li>)}
        </ul>
        {dropped.length > 0 && <p>{dropped.length} label{dropped.length === 1 ? "" : "s"} did not fit on the chart at this width; every stretch and leg is in the list above.</p>}
        <p>Daily closes only; the history starts where Schwab's 20-year window starts, so a stretch that began before {longDate(reg.first!)} is cut at that date ({regimeYears((ms(reg.last!) - ms(reg.first!)) / (365.25 * 86_400_000))} shown).</p>
      </div>
    </div>
  );
}
