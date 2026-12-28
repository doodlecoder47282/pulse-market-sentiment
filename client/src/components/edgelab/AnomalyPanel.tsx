import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import CardDetails from "@/components/CardDetails";
import { fullDate } from "@shared/fullDate";

interface AnomalyResult {
  date: string;
  features: { name: string; value: number | null; z: number }[];
  nearestNeighborDistance: number;
  meanDistance: number;
  pctileVsHistory: number;
  isAnomaly: boolean;
  closestDates: { date: string; distance: number }[];
  comparedDays?: number;
  leftOutDays?: number;
  notes: string;
}

interface DriftResult {
  recent30: { count: number; hitN?: number; meanAbsPctReturn: number | null; meanHit50: number | null };
  prior90: { count: number; hitN?: number; meanAbsPctReturn: number | null; meanHit50: number | null };
  driftPctMae: number | null;
  driftPctHit: number | null;
  status: "stable" | "drifting" | "n/a";
  note: string;
}

const FEATURE_WORDS: Record<string, string> = {
  composite_z: "composite score", vix_z: "VIX", net_gex_z: "net dealer gamma", pcr_oi_z: "put/call open interest", spy_ret_5d_z: "SPY, 5 sessions",
};
const big = (v: number) => (Math.abs(v) >= 1e9 ? `${(v / 1e9).toFixed(2)}B` : Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v.toFixed(2));
const DRIFT_WORDS: Record<string, string> = { stable: "no change shown", drifting: "hit rate lower", "n/a": "not read" };
const driftColor = (s: string) => {
  if (s === "stable") return "bg-emerald-500/15 text-emerald-500 border-emerald-500/30";
  if (s === "drifting") return "bg-rose-500/15 text-rose-500 border-rose-500/30";
  return "bg-muted text-muted-foreground border-border";
};

export default function AnomalyPanel() {
  const q = useQuery<{ anomaly: AnomalyResult | { error: string }; drift: DriftResult }>({
    queryKey: ["/api/anomaly"],
    refetchInterval: 60000 * 5,
  });

  const a = q.data?.anomaly;
  const d = q.data?.drift;
  const anomalyError = a && "error" in a;
  const anomaly = !anomalyError ? (a as AnomalyResult | undefined) : undefined;

  const pctile = anomaly?.pctileVsHistory ?? 0;
  const isHot = anomaly?.isAnomaly;

  return (
    <div className="space-y-3" data-testid="anomaly-panel">

      {q.isLoading && <div className="text-xs text-muted-foreground">Reading the stored days…</div>}
      {q.isError && <div className="text-xs text-muted-foreground">Not read: the request failed.</div>}

      {/* Anomaly */}
      {anomalyError && <div className="rounded border border-border p-3 text-xs text-muted-foreground">Unusual-day check: {(a as any).error}.</div>}
      {anomaly && (
        <>
          <div className="rounded border border-border p-3">
            <div className="flex items-center justify-between mb-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">How unusual was the latest stored day, {fullDate(anomaly.date)}</div>
              <Badge
                variant="outline"
                className={`text-xs ${isHot ? "bg-rose-500/15 text-rose-500 border-rose-500/30" : "bg-emerald-500/15 text-emerald-500 border-emerald-500/30"}`}
                data-testid="badge-anomaly-status"
              >
                {isHot ? "unusual" : "not unusual"}
              </Badge>
            </div>

            {/* Gauge bar */}
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-muted-foreground">
                <span>0%</span>
                <span className="font-mono font-semibold text-foreground">{pctile.toFixed(0)}th percentile, n={Math.max(0, anomaly.comparedDays ?? 0)}</span>
                <span>100%</span>
              </div>
              <div className="h-2 rounded-full bg-muted/40 overflow-hidden relative">
                <div
                  className={`h-full ${isHot ? "bg-rose-500" : pctile > 75 ? "bg-amber-500" : "bg-emerald-500"}`}
                  style={{ width: `${Math.max(2, Math.min(100, pctile))}%` }}
                />
                <div className="absolute top-0 bottom-0 border-l border-rose-500/50" style={{ left: "95%" }} />
              </div>
              <div className="text-[11px] text-muted-foreground">red line: the 95th percentile, a hand-set line</div>
            </div>

            <p className="text-xs mt-2 leading-relaxed">{anomaly.notes}</p>
          </div>

          {/* Features */}
          <div className="rounded border border-border p-3">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">That day's five readings, in standard deviations from their average</div>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
              {anomaly.features.map(f => (
                <div key={f.name} className="rounded border border-border/60 bg-muted/20 p-2">
                  <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{FEATURE_WORDS[f.name] ?? f.name}</div>
                  <div className="text-sm font-semibold tabular-nums">{f.value == null ? "—" : f.name === "spy_ret_5d_z" ? `${(f.value * 100).toFixed(2)}%` : big(f.value)}</div>
                  <div className={`text-[11px] font-mono ${Math.abs(f.z) >= 2 ? "text-rose-500 font-semibold" : "text-muted-foreground"}`}>
                    z = {f.z >= 0 ? "+" : ""}{f.z.toFixed(2)}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Closest dates */}
          {anomaly.closestDates.length > 0 && (
            <div className="rounded border border-border p-3">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">Most similar past days</div>
              <div className="space-y-1">
                {anomaly.closestDates.map((c, i) => (
                  <div key={c.date} className="flex justify-between text-xs">
                    <span className="font-mono">{i + 1}. {fullDate(c.date)}</span>
                    <span className="font-mono text-muted-foreground">distance {c.distance.toFixed(3)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* Drift */}
      {d && (
        <div className="rounded border border-border p-3">
          <div className="flex items-center justify-between mb-2">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Has the graded hit rate changed</div>
            <Badge variant="outline" className={`text-xs ${driftColor(d.status)}`} data-testid="badge-drift-status">
              {DRIFT_WORDS[d.status] ?? d.status}
            </Badge>
          </div>
          {d.status === "n/a" ? (
            <p className="text-xs text-muted-foreground">{d.note}</p>
          ) : (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                <Tile label={`newest ${d.recent30.count}`} value={`mean |return| ${d.recent30.meanAbsPctReturn != null ? (d.recent30.meanAbsPctReturn * 100).toFixed(0) : "—"}%`} hint={`closed at +50% or better: ${d.recent30.meanHit50 != null ? `${(d.recent30.meanHit50 * 100).toFixed(0)}%` : "not read"} (n=${d.recent30.hitN ?? d.recent30.count})`} />
                <Tile label={`${d.prior90.count} before`} value={`mean |return| ${d.prior90.meanAbsPctReturn != null ? (d.prior90.meanAbsPctReturn * 100).toFixed(0) : "—"}%`} hint={`closed at +50% or better: ${d.prior90.meanHit50 != null ? `${(d.prior90.meanHit50 * 100).toFixed(0)}%` : "not read"} (n=${d.prior90.hitN ?? d.prior90.count})`} />
                <Tile label="change in mean |return|, relative" value={d.driftPctMae == null ? "—" : `${d.driftPctMae >= 0 ? "+" : ""}${d.driftPctMae.toFixed(1)}%`} />
                <Tile label="change in hit rate, relative" value={d.driftPctHit == null ? "—" : `${d.driftPctHit >= 0 ? "+" : ""}${d.driftPctHit.toFixed(1)}%`} positive={d.driftPctHit} />
              </div>
              <p className="text-[11px] text-muted-foreground mt-2 leading-snug">{d.note}</p>
            </>
          )}
        </div>
      )}

      <CardDetails id="edge-anomaly" lines={[
        "Each stored day is five readings: the desk's composite score (its weights are hand-set), VIX, net dealer gamma, the put/call ratio and SPY's five-session change. Each is put in standard deviations and the five count equally.",
        "The percentile is how far this day sits from its most similar past day, against how far each past day sits from its own. It says a day is unlike the others, not what follows.",
        "The most similar days are listed so you can look at them. What came after them is not counted here.",
        anomaly ? `Compared with ${anomaly.comparedDays ?? 0} past days; ${anomaly.leftOutDays ?? 0} stored days were left out because a reading was missing.` : null,
        "The hit rate is called lower only when the fall is larger than chance would usually show in samples this size (95%).",
      ]} />
    </div>
  );
}

function Tile({ label, value, hint, positive }: { label: string; value: string; hint?: string; positive?: number | null }) {
  const color = positive == null ? "" : positive > 0 ? "text-emerald-500" : positive < 0 ? "text-rose-500" : "";
  return (
    <div className="rounded border border-border/60 bg-muted/20 p-2">
      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={`text-sm font-semibold tabular-nums ${color}`}>{value}</div>
      {hint && <div className="text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}
