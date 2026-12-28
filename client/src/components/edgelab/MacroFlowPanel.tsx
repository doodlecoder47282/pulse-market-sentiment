import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import CardDetails from "@/components/CardDetails";
import { fullDate } from "@shared/fullDate";

interface FredObservation {
  seriesId: string;
  label: string;
  latest: number | null;
  latestDate: string | null;
  prev: number | null;
  change: number | null;
  changePct: number | null;
  weekChange: number | null;
  monthChange: number | null;
}

interface CotSnapshotRow {
  market: string;
  reportDate: string;
  commercialNet: number | null;
  nonCommercialNet: number | null;
  oi: number | null;
  nonCommercialPctile: number | null;
  weekChangeNonComm: number | null;
  weeks?: number;
  ageDays?: number | null;
  bias: "spec-extreme-long" | "spec-extreme-short" | "neutral" | "tilting-long" | "tilting-short";
}

const fmtNum = (n: number | null | undefined, dp = 2) =>
  n == null || !Number.isFinite(n) ? "—" : n.toFixed(dp);
const fmtSigned = (n: number | null | undefined, dp = 2) =>
  n == null || !Number.isFinite(n) ? "—" : `${n >= 0 ? "+" : ""}${n.toFixed(dp)}`;

/** Where the large traders' net position sits among the stored weekly reports. It says nothing about price. */
const PLACE_WORDS: Record<string, string> = { "spec-extreme-long": "top tenth", "spec-extreme-short": "bottom tenth", "tilting-long": "upper 30%", "tilting-short": "lower 30%", neutral: "middle" };
const day = (s: string | null | undefined) => (s ? fullDate(String(s).slice(0, 10)) : "no date");
const biasColor = (b: string) => {
  if (b === "spec-extreme-long") return "bg-rose-500/15 text-rose-500 border-rose-500/30";
  if (b === "spec-extreme-short") return "bg-emerald-500/15 text-emerald-500 border-emerald-500/30";
  if (b === "tilting-long") return "bg-orange-500/15 text-orange-500 border-orange-500/30";
  if (b === "tilting-short") return "bg-cyan-500/15 text-cyan-500 border-cyan-500/30";
  return "bg-muted text-muted-foreground border-border";
};

export default function MacroFlowPanel() {
  const fredQ = useQuery<{ series: FredObservation[] }>({
    queryKey: ["/api/fred"],
    refetchInterval: 60000 * 60,
  });
  const cotQ = useQuery<{ markets: CotSnapshotRow[] }>({
    queryKey: ["/api/cot"],
    refetchInterval: 60000 * 60,
  });

  const refreshFred = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/fred/refresh", {})).json(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/fred"] }),
  });
  const refreshCot = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/cot/refresh", {})).json(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/cot"] }),
  });

  return (
    <div className="space-y-3" data-testid="macro-flow-panel">

      {/* FRED */}
      <div className="rounded border border-border p-3">
        <div className="flex items-center justify-between mb-2">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Official macro series (FRED)</div>
          <Button size="sm" variant="outline" data-testid="button-fred-refresh" onClick={() => refreshFred.mutate()} disabled={refreshFred.isPending}>
            refresh
          </Button>
        </div>
        {fredQ.isLoading && <div className="text-xs text-muted-foreground">loading macro series…</div>}
        {fredQ.data && fredQ.data.series.length === 0 && (
          <div className="text-xs text-muted-foreground">Not read yet. Refresh asks FRED again.</div>
        )}
        {fredQ.data && fredQ.data.series.length > 0 && (
          <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
            {fredQ.data.series.map(s => (
              <div key={s.seriesId} className="rounded border border-border/60 bg-muted/20 p-2" data-testid={`tile-fred-${s.seriesId}`}>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] uppercase tracking-wide text-muted-foreground font-mono">{s.seriesId}</span>
                  <span className="text-[11px] text-muted-foreground">{day(s.latestDate)}</span>
                </div>
                <div className="text-[11px] text-muted-foreground leading-tight mb-1">{s.label}</div>
                <div className="text-sm font-semibold tabular-nums">{fmtNum(s.latest, 2)}</div>
                <div className="flex gap-2 text-[11px] mt-1">
                  <span className={s.change == null ? "text-muted-foreground" : s.change >= 0 ? "text-emerald-500" : "text-rose-500"}>
                    Δ {fmtSigned(s.change, 3)}
                  </span>
                  <span className={s.weekChange == null ? "text-muted-foreground" : s.weekChange >= 0 ? "text-emerald-500" : "text-rose-500"} title="Change from the latest observation 7 to 13 calendar days before the newest one; a dash when the series has none (monthly series)">
                    1w {fmtSigned(s.weekChange, 3)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* COT */}
      <div className="rounded border border-border p-3">
        <div className="flex items-center justify-between mb-2">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Weekly futures positions (CFTC)</div>
          <Button size="sm" variant="outline" data-testid="button-cot-refresh" onClick={() => refreshCot.mutate()} disabled={refreshCot.isPending}>
            refresh
          </Button>
        </div>
        {cotQ.isLoading && <div className="text-xs text-muted-foreground">loading COT…</div>}
        {cotQ.data && cotQ.data.markets.length === 0 && (
          <div className="text-xs text-muted-foreground">Not read yet. Refresh asks the CFTC again.</div>
        )}
        {cotQ.data && cotQ.data.markets.length > 0 && (
          <div className="hscroll-contain">
            <table className="w-full text-xs">
              <thead className="text-muted-foreground">
                <tr className="border-b border-border">
                  <th className="text-left py-1 pr-2">market</th>
                  <th className="text-left py-1 pr-2">as of</th>
                  <th className="text-right py-1 pr-2">large traders, net</th>
                  <th className="text-right py-1 pr-2">hedgers, net</th>
                  <th className="text-right py-1 pr-2">open interest</th>
                  <th className="text-right py-1 pr-2">percentile (weeks)</th>
                  <th className="text-right py-1 pr-2">1-week change</th>
                  <th className="text-left py-1 pl-2">place in range</th>
                </tr>
              </thead>
              <tbody>
                {cotQ.data.markets.map(r => (
                  <tr key={r.market} className="border-b border-border/40" data-testid={`row-cot-${r.market}`}>
                    <td className="py-1 pr-2 font-mono font-semibold">{r.market}</td>
                    <td className="py-1 pr-2 whitespace-nowrap text-muted-foreground">{day(r.reportDate)}{r.ageDays != null && r.ageDays > 13 ? <span className="text-amber-500"> ({r.ageDays} days old)</span> : null}</td>
                    <td className={`py-1 pr-2 text-right font-mono ${r.nonCommercialNet == null ? "text-muted-foreground" : r.nonCommercialNet >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                      {r.nonCommercialNet == null ? "—" : r.nonCommercialNet.toLocaleString()}
                    </td>
                    <td className={`py-1 pr-2 text-right font-mono ${r.commercialNet == null ? "text-muted-foreground" : r.commercialNet >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                      {r.commercialNet == null ? "—" : r.commercialNet.toLocaleString()}
                    </td>
                    <td className="py-1 pr-2 text-right font-mono text-muted-foreground">{r.oi == null ? "—" : r.oi.toLocaleString()}</td>
                    <td className="py-1 pr-2 text-right font-mono">{r.nonCommercialPctile == null ? "—" : `${r.nonCommercialPctile.toFixed(0)}% (n=${r.weeks ?? "unknown"})`}</td>
                    <td className={`py-1 pr-2 text-right font-mono ${r.weekChangeNonComm == null ? "text-muted-foreground" : r.weekChangeNonComm >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                      {r.weekChangeNonComm == null ? "—" : r.weekChangeNonComm.toLocaleString()}
                    </td>
                    <td className="py-1 pl-2">
                      <Badge variant="outline" className={`text-[11px] py-0 px-1 h-4 ${biasColor(r.bias)}`}>
                        {r.nonCommercialPctile == null ? "not read" : PLACE_WORDS[r.bias] ?? r.bias}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <CardDetails id="edge-macro" lines={[
        "FRED is the St. Louis Fed's library of official series: rates, the Fed's balance sheet, credit spreads, inflation. Daily at best, some monthly; each tile carries its own date.",
        "The CFTC counts futures positions each Tuesday and publishes them on Friday. Large traders are its non-commercial group, hedgers its commercial group.",
        "The percentile ranks this week's net position among the stored weekly reports; n is how many there are, and under 30 none is given. The tenth and the 30% lines are hand-set.",
        "Whether a crowded position is followed by a turn has not been measured here.",
      ]} />
    </div>
  );
}
