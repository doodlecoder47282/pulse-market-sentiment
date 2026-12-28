// client/src/components/flow/CallPutChart.tsx
// Call and put volume by half hour (shared/flowChart.ts; master list S10): two figures, one share bar, thirteen pairs of
// bars, and one line that says the bar under the finger. Drawn at its own pixel size, so its type is never scaled down.
import { useLayoutEffect, useRef, useState } from "react";
import { barLine, glanceFlow, glanceLine, shortVol, untimedLine, type VolSample } from "@shared/flowChart";
import { etTime } from "@shared/etTime";
import "./flow.css";

const CALL = "rgb(var(--bc-call))", PUT = "rgb(var(--bc-put))", MUTED = "hsl(var(--muted-foreground))";

export default function CallPutChart({ series, label }: { series: readonly VolSample[]; label: string }) {
  const g = glanceFlow(series);
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(340);
  const [pick, setPick] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const go = () => { if (el.clientWidth > 0) setW(el.clientWidth); };
    go();
    const ro = new ResizeObserver(go); ro.observe(el);
    return () => ro.disconnect();
  }, [!!g]);
  if (!g) return null;
  const H = 220, L = 44, R = 6, T = 10, B = 26, mid = T + (H - T - B) / 2, half = (H - T - B) / 2 - 4;
  const step = (w - L - R) / g.bars.length, bw = Math.max(6, Math.min(40, step * 0.68)), h = (v: number) => (v / g.max) * half;
  const every = w < 480 ? 3 : 2, x = (i: number) => L + step * i;
  const hot = pick != null ? g.bars[pick] : null;
  return (
    <div className="space-y-2.5" data-testid="call-put-glance" data-call-pct={g.callPct ?? ""}>
      <div className="flex items-end justify-between gap-3 tabular-nums" data-word-budget="data">
        <div><div className="text-[13px] text-muted-foreground">Calls</div><div className="text-[22px] font-semibold leading-tight" style={{ color: CALL }} data-testid="glance-calls">{g.callPct != null ? `${g.callPct}%` : "0"} <span className="text-[14px] font-medium text-foreground/80">{shortVol(g.calls)}</span></div></div>
        <div className="text-right"><div className="text-[13px] text-muted-foreground">Puts</div><div className="text-[22px] font-semibold leading-tight" style={{ color: PUT }} data-testid="glance-puts">{g.callPct != null ? `${100 - g.callPct}%` : "0"} <span className="text-[14px] font-medium text-foreground/80">{shortVol(g.puts)}</span></div></div>
      </div>
      {g.callPct != null && <div className="flex h-2 gap-px overflow-hidden rounded-full" aria-hidden="true"><span style={{ width: `${g.callPct}%`, background: CALL, opacity: 0.85 }} /><span className="flex-1" style={{ background: PUT, opacity: 0.85 }} /></div>}
      <div ref={box} className="min-w-0">
        <svg width={w} height={H} className="block max-w-full select-none" role="img" aria-label={`${label} call and put volume by half hour. Calls ${shortVol(g.calls)}, puts ${shortVol(g.puts)}. ${glanceLine(g)}`} onPointerLeave={() => setPick(null)} data-testid="glance-svg">
          {[1, -1].map((s) => <line key={s} x1={L} x2={w - R} y1={mid - s * half} y2={mid - s * half} stroke="hsl(var(--border))" strokeOpacity={0.45} />)}
          <text x={L - 6} y={mid - half + 4} textAnchor="end" fontSize={12} fill={MUTED}>{shortVol(g.max)}</text>
          <text x={L - 6} y={mid + 4} textAnchor="end" fontSize={12} fill={MUTED}>0</text>
          <text x={L - 6} y={mid + half + 4} textAnchor="end" fontSize={12} fill={MUTED}>{shortVol(g.max)}</text>
          {g.bars.map((b, i) => {
            const cx = x(i) + (step - bw) / 2, o = pick == null || pick === i ? 0.9 : 0.35;
            return (
              <g key={b.startMs} data-testid="glance-bar" data-read={b.read ? "1" : "0"}>
                {pick === i && <rect x={x(i)} y={T} width={step} height={H - T - B} fill="hsl(var(--foreground))" opacity={0.05} rx={4} />}
                {b.calls > 0 && <rect x={cx} y={mid - 1 - h(b.calls)} width={bw} height={Math.max(1.5, h(b.calls))} rx={2.5} fill={CALL} opacity={o} />}
                {b.puts > 0 && <rect x={cx} y={mid + 1} width={bw} height={Math.max(1.5, h(b.puts))} rx={2.5} fill={PUT} opacity={o} />}
                {!b.read && <circle cx={x(i) + step / 2} cy={mid} r={1.6} fill={MUTED} opacity={0.6} />}
                <rect x={x(i)} y={T} width={step} height={H - T - B} fill="transparent" onPointerEnter={() => setPick(i)} onPointerDown={() => setPick(i)} />
              </g>
            );
          })}
          <line x1={L} x2={w - R} y1={mid} y2={mid} stroke="hsl(var(--foreground))" strokeOpacity={0.35} />
          {g.bars.map((b, i) => (i % every === 0 && i < g.bars.length - 1 ? <text key={i} x={x(i)} y={H - 8} fontSize={12} fill={MUTED} textAnchor={i === 0 ? "start" : "middle"}>{etTime(b.startMs).replace(/ [AP]M$/, "")}</text> : null))}
          <text x={w - R} y={H - 8} fontSize={12} fill={MUTED} textAnchor="end">{etTime(g.bars[g.bars.length - 1].endMs).replace(/ [AP]M$/, "")}</text>
        </svg>
      </div>
      <p className="text-[13px] leading-snug tabular-nums text-foreground/90" aria-live="polite" data-testid="glance-line" data-word-budget="data">{hot ? barLine(hot) : glanceLine(g)}</p>
      {untimedLine(g) && <p className="text-[13px] leading-snug tabular-nums text-amber-700 dark:text-amber-300" data-testid="glance-untimed" data-word-budget="data">{untimedLine(g)}</p>}
    </div>
  );
}
