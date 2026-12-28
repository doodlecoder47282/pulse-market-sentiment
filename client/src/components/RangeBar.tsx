// One ticker's priced range about a month out, as one bar (owner, V3: "the 30-day range as one bar instead of the cone").
// The geometry is shared/tickerOutlookFace.ts rangeBar; the three marks are the levels on the tiles above it, in the same
// colours, so the bar needs no names of its own. Prices at the ends are text, so they keep their size on a phone.
import type { RangeBar as Bar } from "@shared/tickerOutlookFace";

const TICK: Record<"above" | "turn" | "below", string> = { above: "rgb(var(--bc-call))", turn: "hsl(var(--foreground))", below: "rgb(var(--bc-put))" };
const pc = (f: number) => `${(f * 100).toFixed(2)}%`;

export default function RangeBar({ bar, px, label }: { bar: Bar; px: (n: number) => string; label: string }) {
  // The price's tag stays inside the bar at either end.
  const at = Math.min(0.9, Math.max(0.1, bar.x.now));
  return (
    <div data-testid="outlook-range-bar" data-word-budget="data" role="img" aria-label={label}>
      <div className="relative h-5"><span className="absolute -translate-x-1/2 whitespace-nowrap font-mono text-[12px] font-semibold tabular-nums text-foreground" style={{ left: pc(at) }}>now {px(bar.nowPrice)}</span></div>
      <div className="relative h-4 rounded-full bg-foreground/[0.06] shadow-[inset_0_1px_2px_rgb(0_0_0/0.35)]">
        <div className="absolute inset-y-0 rounded-full bg-sky-400/25" style={{ left: pc(bar.x.lo), width: pc(bar.x.hi - bar.x.lo) }} />
        <div className="absolute inset-y-0 rounded-full bg-sky-400/40" style={{ left: pc(bar.x.innerLo), width: pc(bar.x.innerHi - bar.x.innerLo) }} />
        {bar.ticks.map((t) => <span key={t.key} title={`${t.name} ${px(t.price)}`} className="absolute -inset-y-1 w-[3px] -translate-x-1/2 rounded-full" style={{ left: pc(t.x), background: TICK[t.key], boxShadow: "0 0 0 2px hsl(var(--background))" }} data-tick={t.key} />)}
        <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_0_3px_rgb(255_255_255/0.18),0_0_12px_rgb(255_255_255/0.5)] ring-1 ring-black/40" style={{ left: pc(bar.x.now) }} />
      </div>
      <div className="relative mt-1.5 h-4 font-mono text-[12px] tabular-nums text-sky-200/90">
        <span className="absolute left-0" style={{ left: pc(Math.max(0, bar.x.lo - 0.02)) }}>{px(bar.lo)}</span>
        <span className="absolute" style={{ right: pc(Math.max(0, 1 - bar.x.hi - 0.02)) }}>{px(bar.hi)}</span>
      </div>
    </div>
  );
}
