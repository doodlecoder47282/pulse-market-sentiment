// client/src/components/PricedPathsChart.tsx
//
// Today's five-minute candles to the left of now, and the top, middle and bottom priced paths to the right of it
// (shared/pricedPaths.ts). Drawn at the card's own width, so its words keep their size on a phone.
import { useEffect, useRef, useState } from "react";
import { fullDate } from "@shared/fullDate";
import { MARK_NAME, levelTextY, pathPx, type PathMark } from "@shared/pricedPaths";

export interface TapeCandle { t: number; o: number; h: number; l: number; c: number }
export interface ChartLevel { name: string; price: number }

export default function PricedPathsChart({ name, spot, marks, candles, levels, earningsDay }: {
  name: string; spot: number; marks: PathMark[]; candles: TapeCandle[]; levels: ChartLevel[]; earningsDay?: number | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setW(Math.round(el.clientWidth));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const phone = w < 560;
  const H = phone ? 280 : 360, L = 8, T = 14, B = 30, R = phone ? 92 : 124;
  const last = marks[marks.length - 1];
  const now = L + (w - L - R) * (candles.length ? (phone ? 0.3 : 0.34) : 0);
  // The candles of the session, at most 78 (a whole day of five-minute bars).
  const bars = candles.slice(-78);
  const lines = !phone ? levels.filter((l) => Math.abs(l.price / spot - 1) < Math.max(0.03, (last.upper - last.lower) / spot)) : [];
  const ys = [spot, ...bars.flatMap((c) => [c.h, c.l]), ...marks.flatMap((m) => [m.low80 ?? m.lower, m.high80 ?? m.upper]), ...lines.map((l) => l.price)];
  const lo = Math.min(...ys), hi = Math.max(...ys), pad = (hi - lo) * 0.05 || spot * 0.01;
  const y = (v: number) => T + (H - T - B) * (1 - (v - lo + pad) / (hi - lo + 2 * pad));
  const x = (day: number) => now + ((w - R - now) * day) / last.day;
  const slot = bars.length ? (now - L - 6) / bars.length : 0;
  // Each level's words clear of the candles they would cross, and of one another.
  const taken: Array<[number, number]> = [];
  const words = lines.map((l) => {
    const text = `${l.name} ${pathPx(l.price, spot)}`, right = L + text.length * 6.5;
    const spans = bars.flatMap((c, k): Array<[number, number]> => (L + slot * k <= right ? [[y(c.h), y(c.l)]] : []));
    const at = levelTextY(y(l.price), [...spans, ...taken], T, H - B) ?? y(l.price) - 4;
    taken.push([at - 10, at + 3]);
    return { text, at };
  });
  const path = (get: (m: PathMark) => number) => `M ${now} ${y(spot)} ${marks.map((m) => `L ${x(m.day)} ${y(get(m))}`).join(" ")}`;
  // The middle 80%, as far out as both of its ends are placed: past the strikes read it is not drawn, never narrowed.
  const cut = marks.findIndex((m) => m.low80 == null || m.high80 == null), wide = cut < 0 ? marks : marks.slice(0, cut);
  const fan = (up: (m: PathMark) => number, dn: (m: PathMark) => number, ms: PathMark[] = marks) => `M ${now} ${y(spot)} ${ms.map((m) => `L ${x(m.day)} ${y(up(m))}`).join(" ")} ${ms.slice().reverse().map((m) => `L ${x(m.day)} ${y(dn(m))}`).join(" ")} Z`;
  const ends = [{ t: MARK_NAME.upper, v: last.upper, c: "fill-emerald-300" }, { t: MARK_NAME.base, v: last.base, c: "fill-foreground" }, { t: MARK_NAME.lower, v: last.lower, c: "fill-rose-300" }].map((e) => ({ ...e, at: y(e.v) }));
  for (let k = 1; k < ends.length; k++) if (ends[k].at - ends[k - 1].at < 30) ends[k].at = ends[k - 1].at + 30;
  const over = ends[2].at - (H - B - 6);
  if (over > 0) for (const e of ends) e.at -= over;
  return (
    <div ref={box} className="bc-chart w-full" style={{ height: H }}>
      {w > 0 && (
        <svg width={w} height={H} role="img" data-testid="stock-projection-chart" data-candles={bars.length}
          aria-label={`${name}: ${MARK_NAME.upper} ${pathPx(last.upper, spot)}, ${MARK_NAME.base} ${pathPx(last.base, spot)} and ${MARK_NAME.lower} ${pathPx(last.lower, spot)} for ${fullDate(last.date)}, priced by options, from ${pathPx(spot, spot)} now`}>
          {wide.length > 0 && <path d={fan((m) => m.high80 as number, (m) => m.low80 as number, wide)} className="fill-sky-400/10" />}
          <path d={fan((m) => m.upper, (m) => m.lower)} className="fill-sky-400/15" />
          {lines.map((l, k) => <g key={`${l.name}-${k}`}><line x1={L} x2={w - R} y1={y(l.price)} y2={y(l.price)} className="stroke-amber-300/40" strokeDasharray="5 5" /></g>)}
          {bars.map((c, k) => {
            const cx = L + slot * (k + 0.5), up = c.c >= c.o, bw = Math.max(1, slot * 0.62);
            return <g key={c.t} className={up ? "fill-emerald-400 stroke-emerald-400" : "fill-rose-400 stroke-rose-400"}><line x1={cx} x2={cx} y1={y(c.h)} y2={y(c.l)} strokeWidth={1} /><rect x={cx - bw / 2} width={bw} y={y(Math.max(c.o, c.c))} height={Math.max(1, Math.abs(y(c.o) - y(c.c)))} stroke="none" /></g>;
          })}
          {words.map((t, k) => <text key={`${t.text}-${k}`} x={L} y={t.at} className="fill-amber-200/90 stroke-background text-[11px]" strokeWidth={3} style={{ paintOrder: "stroke" }} data-testid="stock-projection-level">{t.text}</text>)}
          <line x1={now} x2={now} y1={T} y2={H - B} className="stroke-foreground/25" strokeDasharray="3 3" />
          <path d={path((m) => m.upper)} className="stroke-emerald-300" strokeWidth={2.25} fill="none" strokeLinejoin="round" />
          <path d={path((m) => m.base)} className="stroke-foreground/80" strokeWidth={1.75} strokeDasharray="7 5" fill="none" strokeLinejoin="round" />
          <path d={path((m) => m.lower)} className="stroke-rose-300" strokeWidth={2.25} strokeDasharray="2 4" fill="none" strokeLinejoin="round" />
          {earningsDay != null && earningsDay >= 1 && earningsDay <= last.day && (
            <g data-testid="stock-projection-earnings-mark"><line x1={x(earningsDay)} x2={x(earningsDay)} y1={T} y2={H - B} className="stroke-amber-300/70" strokeDasharray="3 3" /><text x={x(earningsDay)} y={T + 9} textAnchor="middle" className="fill-amber-300 text-[11px]">earnings</text></g>
          )}
          <circle cx={now} cy={y(spot)} r={4} className="fill-foreground" />
          {ends.map((e) => (
            <g key={e.t}>
              <circle cx={w - R} cy={y(e.v)} r={3} className={e.c} />
              <text x={w - R + 10} y={e.at - 2} className={`${e.c} text-[12px] font-semibold`}>{e.t}</text>
              <text x={w - R + 10} y={e.at + 12} className="fill-foreground font-mono text-[13px]">{pathPx(e.v, spot)}</text>
            </g>
          ))}
          <text x={now} y={H - 10} textAnchor={candles.length ? "middle" : "start"} className="fill-foreground text-[12px]">Now</text>
          <text x={w - R} y={H - 10} textAnchor="end" className="fill-muted-foreground text-[12px]">{fullDate(last.date)}</text>
          {bars.length > 0 && !phone && <text x={L} y={H - 10} className="fill-muted-foreground text-[12px]">5-minute candles</text>}
        </svg>
      )}
    </div>
  );
}
