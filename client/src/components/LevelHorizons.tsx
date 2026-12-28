// Option levels by horizon for one ticker (owner review, Dec 20, 2026, R-C6): same day, 1 week, 1 month, 1 year, each
// with the expiries it counts named under it. The switch sits over the pivot magnets, whose "45-day" levels are the
// 1 month set. The 1 year set is asked for only when picked (one wider Schwab read).
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { etDayTimeLabel } from "@shared/etTime";
import { levelCalcName, levelCalcWord } from "@shared/levelPlainName";
import LevelSetChip from "@/components/levels/LevelSetChip";
import { horizonBasis, HORIZON_KEYS, HORIZON_LABEL, HORIZON_NOTES, type HorizonKey, type LevelHorizonsResponse } from "@shared/levelHorizons";

const px = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: n >= 1000 ? 0 : 2, maximumFractionDigits: 2 });

export default function LevelHorizons({ ticker }: { ticker: string }) {
  const [key, setKey] = useState<HorizonKey>("month");
  const year = key === "year";
  const q = useQuery<LevelHorizonsResponse>({
    queryKey: ["/api/level-horizons", ticker, year],
    queryFn: async () => (await apiRequest("GET", `/api/level-horizons?symbol=${encodeURIComponent(ticker)}${year ? "&year=1" : ""}`)).json(),
    // The month view stays up while the year is read; never another ticker's levels.
    placeholderData: (prev) => (prev && prev.symbol === ticker.replace(/^\$/, "").toUpperCase() ? prev : undefined),
    staleTime: 2 * 60_000,
    refetchInterval: 5 * 60_000,
    retry: false,
  });
  const d = q.data;
  const h = d?.horizons.find((x) => x.key === key) ?? null;
  const spot = d?.spot ?? null;
  const away = (v: number | null) => (v != null && spot ? `${v >= spot ? "+" : ""}${(((v - spot) / spot) * 100).toFixed(1)}%` : null);
  const tiles: Array<{ name: string; v: number | null; ink: string; ring: string }> = [
    { name: levelCalcName("call-side-above"), v: h?.ceiling ?? null, ink: "text-[rgb(var(--bc-call))]", ring: "border-[rgb(var(--bc-call)/0.35)]" },
    { name: levelCalcName("net-zero"), v: h?.turningPoint ?? null, ink: "text-foreground", ring: "border-border/50" },
    { name: levelCalcName("put-side-below"), v: h?.floor ?? null, ink: "text-[rgb(var(--bc-put))]", ring: "border-[rgb(var(--bc-put)/0.35)]" },
  ];
  return (
    <div className="rounded-xl border border-border/40 bg-gradient-to-b from-background/60 to-background/20 p-3" data-testid="level-horizons" data-horizon={key} data-state={h?.state ?? (q.isError ? "not_read" : "loading")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Option levels by horizon</div>
        <div className="flex overflow-hidden rounded-md border border-border/50" role="group" aria-label="Horizon" data-testid="level-horizons-switch">
          {HORIZON_KEYS.map((k) => (
            <button key={k} type="button" aria-pressed={key === k} onClick={() => setKey(k)} data-testid={`level-horizons-${k}`}
              className={`min-h-[44px] whitespace-nowrap px-2.5 text-[12px] font-semibold lg:min-h-[30px] ${key === k ? "bg-foreground/15 text-foreground" : "text-muted-foreground hover:text-foreground"}`}>{HORIZON_LABEL[k]}</button>
          ))}
        </div>
      </div>
      {q.isError ? (
        <p className="mt-2 text-[13px] text-muted-foreground" data-testid="level-horizons-not-read">Not read: the request to this server failed.</p>
      ) : !d || (!h && q.isFetching) ? (
        <div className="mt-2 h-[68px] animate-pulse rounded-lg bg-muted/20" aria-hidden="true" />
      ) : d.state !== "ok" || !h ? (
        <p className="mt-2 text-[13px] text-muted-foreground" data-testid="level-horizons-not-read">Not read: {d.reason ?? "this horizon was not returned"}.</p>
      ) : h.state !== "ok" ? (
        <p className="mt-2 text-[13px] text-muted-foreground" data-testid="level-horizons-not-read">{horizonBasis(h)}</p>
      ) : (
        <>
          <div className="mt-2 grid grid-cols-3 gap-2" data-word-budget="data" data-testid="level-horizons-tiles">
            {tiles.map((t) => (
              <div key={t.name} className={`min-w-0 rounded-lg border bg-background/40 px-2 py-2 text-center shadow-[inset_0_1px_0_rgb(255_255_255/0.06)] ${t.ring}`}>
                <div className="whitespace-nowrap text-[11px] tracking-tight text-muted-foreground sm:uppercase sm:tracking-wider">{t.name}</div>
                <div className={`bc-poster mt-0.5 truncate text-[1.15rem] leading-tight tabular-nums sm:text-[1.4rem] ${t.ink}`}>{t.v != null ? px(t.v) : "none found"}</div>
                <div className="font-mono text-[11px] tabular-nums text-muted-foreground">{away(t.v) ?? "—"}</div>
              </div>
            ))}
          </div>
          {/* The 1 month set is the Chart banner's 45-day set; the other horizons are sets of their own. */}
          <div className="mt-2" data-testid="level-horizons-set"><LevelSetChip set={key === "month" ? "month45" : "horizon"} takenAtMs={d.readAtMs} testId="level-horizons-set-chip" /></div>
          <p className="mt-2 text-[12px] leading-snug text-muted-foreground" data-testid="level-horizons-basis">{horizonBasis(h)}</p>
        </>
      )}
      <details className="mt-1 text-[12px] text-muted-foreground" data-testid="level-horizons-details">
        <summary className="bc-sum flex min-h-[44px] cursor-pointer items-center lg:min-h-[24px]">Details</summary>
        <div className="mt-1 space-y-1">
          {d?.readAtMs ? <p>Option chain read {etDayTimeLabel(d.readAtMs)}{spot ? `, with the price at ${px(spot)}` : ""}. Percentages are from that price.</p> : null}
          {d?.horizons.map((x) => <p key={x.key}>{HORIZON_LABEL[x.key]}: {x.state === "ok" ? `${levelCalcWord("call-side-above")} ${x.ceiling != null ? px(x.ceiling) : "none found"}, ${levelCalcWord("net-zero")} ${x.turningPoint != null ? px(x.turningPoint) : "none found"}, ${levelCalcWord("put-side-below")} ${x.floor != null ? px(x.floor) : "none found"}. ` : ""}{horizonBasis(x)}</p>)}
          {!year && <p>1 year: not read until picked.</p>}
          {HORIZON_NOTES.map((n) => <p key={n}>{n}</p>)}
        </div>
      </details>
    </div>
  );
}
