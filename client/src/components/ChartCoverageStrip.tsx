// One strip under the ticker: which sections were read for it, which found nothing and which were not read, each chip
// opening its reason (owner review, Dec 20, 2026, R-C11). It reads the replies the cards already asked for (the same
// query keys), so it adds no request of its own.
import { EXPOSURE_MAP_DTE } from "@shared/tickerHeatmap";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { chartCoverage, coverageLead, type CoverageChip, type CoverageState } from "@shared/chartCoverage";
import type { ActiveFlowResponse } from "@shared/activeFlow";

const TONE: Record<CoverageState, string> = {
  read: "border-emerald-400/30 text-emerald-200/90",
  none: "border-border/60 text-muted-foreground",
  not_read: "border-amber-400/50 bg-amber-400/[0.07] text-amber-200",
  reading: "border-border/40 text-muted-foreground",
};
const get = (url: string) => async () => (await apiRequest("GET", url)).json();

export default function ChartCoverageStrip({ symbol }: { symbol: string }) {
  const s = encodeURIComponent(symbol);
  const opts = { staleTime: 2 * 60_000, retry: false } as const;
  const flow = useQuery<ActiveFlowResponse>({ queryKey: ["/api/active-flow", symbol], queryFn: get(`/api/active-flow?symbol=${s}`), ...opts });
  const heat = useQuery<any>({ queryKey: ["/api/heatmap/thermal", symbol, "gex", EXPOSURE_MAP_DTE], queryFn: get(`/api/heatmap/thermal?symbol=${s}&greek=gex&dte=${EXPOSURE_MAP_DTE}`), ...opts });
  const areas = useQuery<any>({ queryKey: ["/api/volume-areas", symbol], queryFn: get(`/api/volume-areas?symbol=${s}`), ...opts });
  const prem = useQuery<any>({ queryKey: ["/api/net-premium", symbol.toUpperCase(), "1D"], queryFn: get(`/api/net-premium?symbol=${s}&range=1D`), ...opts });
  const chips = chartCoverage({
    symbol, flow: flow.data ?? null, flowFailed: flow.isError, heat: heat.data ?? null, heatFailed: heat.isError,
    areas: areas.data ?? null, areasFailed: areas.isError, premium: prem.data ?? null, premiumFailed: prem.isError,
  });
  const [open, setOpen] = useState<string | null>(null);
  const shown: CoverageChip | null = chips.find((c) => c.key === open) ?? null;
  return (
    <div className="basis-full space-y-1.5" data-testid="chart-coverage" aria-label={coverageLead(symbol, chips)}>
      <div className="grid grid-cols-3 gap-1.5 sm:flex sm:flex-wrap sm:items-center">
        {chips.map((c) => (
          <button key={c.key} type="button" aria-expanded={open === c.key} onClick={() => setOpen(open === c.key ? null : c.key)} data-testid={`chart-coverage-${c.key}`} data-state={c.state} title={c.reason}
            className={`flex min-h-[44px] min-w-0 flex-col items-center justify-center rounded-xl border px-1 text-[12px] leading-tight sm:flex-row sm:gap-1 sm:rounded-full sm:px-2.5 lg:min-h-[26px] ${TONE[c.state]} ${open === c.key ? "ring-1 ring-foreground/40" : ""}`}>
            <span className="whitespace-nowrap">{c.name}<span className="hidden sm:inline">:</span></span> <span className="whitespace-nowrap">{c.chip.slice(c.name.length + 2)}</span>
          </button>
        ))}
      </div>
      {shown && <p className="text-[13px] leading-snug text-foreground/90" data-testid="chart-coverage-reason"><span className="text-muted-foreground">{shown.name}. </span>{shown.reason}</p>}
    </div>
  );
}
