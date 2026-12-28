import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import CardDetails from "@/components/CardDetails";
import { closesThroughLine, shortDate } from "@shared/barDates";

interface CrossAssetTickerRow {
  symbol: string;
  barDate?: string | null;
  stale?: boolean;
  last: number | null;
  d1Pct: number | null;
  w1Pct: number | null;
  m1Pct: number | null;
  corr20d: number | null;
  corr60dRolling: number | null;
  corrRegime: "tight" | "loose" | "broken" | "n/a";
}

interface CrossAssetMatrix {
  asOf: number;
  expectedBarDate?: string;
  rows: CrossAssetTickerRow[];
  regimeVerdict: {
    label: string;
    confidence: "high" | "medium" | "low";
    notes: string[];
    risk: "on" | "off" | "mixed";
  };
}

const pct = (n: number | null | undefined) =>
  n == null || !Number.isFinite(n) ? "—" : `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`;
const corr = (n: number | null | undefined) =>
  n == null || !Number.isFinite(n) ? "—" : n.toFixed(2);

const cellColor = (n: number | null | undefined) => {
  if (n == null) return "";
  if (n > 0.3) return "text-emerald-500";
  if (n < -0.3) return "text-rose-500";
  return "text-muted-foreground";
};

/** The rule's label in plain words: what one day's closes did, not a regime. A "not read" label passes through. */
const PATTERN_WORDS: Record<string, string> = {
  "clean risk-on": "Stocks and credit up together", "suspicious rally": "Stocks up without credit", "risk-off": "Stocks and credit down, bonds up",
  "stagflation-flavor": "Stocks and bonds both down", "mixed regime": "No pattern fits",
};
const CORR_WORDS: Record<string, string> = { tight: "strong", loose: "some", broken: "weak or changed", "n/a": "not read" };
const riskColor = (r: string) => {
  if (r === "on") return "bg-emerald-500/15 text-emerald-500 border-emerald-500/30";
  if (r === "off") return "bg-rose-500/15 text-rose-500 border-rose-500/30";
  return "bg-amber-500/15 text-amber-500 border-amber-500/30";
};

const regimeColor = (r: string) => {
  if (r === "tight") return "text-emerald-500";
  if (r === "loose") return "text-amber-500";
  if (r === "broken") return "text-rose-500";
  return "text-muted-foreground";
};

export default function CrossAssetPanel() {
  const q = useQuery<CrossAssetMatrix>({
    queryKey: ["/api/cross-asset"],
    refetchInterval: 60000,
  });

  const d = q.data;

  return (
    <div className="space-y-3" data-testid="cross-asset-panel">

      {q.isLoading && <div className="text-xs text-muted-foreground">Reading the stored closes…</div>}
      {q.isError && <div className="text-xs text-muted-foreground">Not read: the request failed.</div>}

      {d && (
        <>
          {/* regime verdict */}
          <div className="rounded border border-border p-3">
            <div className="flex items-center justify-between mb-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">One day's pattern</div>
              <div className="flex gap-1">
                <Badge variant="outline" className={`text-xs ${riskColor(d.regimeVerdict.risk)}`} data-testid="badge-regime-risk">
                  {d.regimeVerdict.risk === "on" ? "toward risk" : d.regimeVerdict.risk === "off" ? "away from risk" : "neither"}
                </Badge>
              </div>
            </div>
            <div className="text-sm font-semibold mb-1" data-testid="text-regime-label">{PATTERN_WORDS[d.regimeVerdict.label] ?? d.regimeVerdict.label}</div>
            <ul className="text-xs text-muted-foreground space-y-0.5 leading-snug">
              {d.regimeVerdict.notes.map((n, i) => <li key={i}>· {n}</li>)}
            </ul>
          </div>

          {/* table */}
          <div className="rounded border border-border p-3 hscroll-contain">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1">Closes and links to SPY</div>
            <div className="text-xs text-muted-foreground mb-2" data-testid="text-cross-asset-asof">{closesThroughLine(d.expectedBarDate, d.rows)}</div>
            <table className="w-full text-xs">
              <thead className="text-muted-foreground">
                <tr className="border-b border-border">
                  <th className="text-left py-1 pr-2">ticker</th>
                  <th className="text-right py-1 pr-2">close</th>
                  <th className="text-right py-1 pr-2">1d</th>
                  <th className="text-right py-1 pr-2">1w</th>
                  <th className="text-right py-1 pr-2">1m</th>
                  <th className="text-right py-1 pr-2">link, 20 sessions</th>
                  <th className="text-right py-1 pr-2">link, 60 sessions</th>
                  <th className="text-left py-1 pl-2">20-session link</th>
                </tr>
              </thead>
              <tbody>
                {d.rows.map(r => (
                  <tr key={r.symbol} className="border-b border-border/40" data-testid={`row-cross-${r.symbol}`}>
                    <td className="py-1 pr-2 font-mono font-semibold">
                      {r.symbol}
                      {r.stale && r.barDate && <span className="ml-1 font-normal text-amber-500" title="These bars stop before the last completed session.">{shortDate(r.barDate)}</span>}
                    </td>
                    <td className="py-1 pr-2 text-right font-mono">{r.last?.toFixed(2) ?? "—"}</td>
                    <td className={`py-1 pr-2 text-right font-mono ${cellColor(r.d1Pct)}`}>{pct(r.d1Pct)}</td>
                    <td className={`py-1 pr-2 text-right font-mono ${cellColor(r.w1Pct)}`}>{pct(r.w1Pct)}</td>
                    <td className={`py-1 pr-2 text-right font-mono ${cellColor(r.m1Pct)}`}>{pct(r.m1Pct)}</td>
                    <td className="py-1 pr-2 text-right font-mono">{corr(r.corr20d)}</td>
                    <td className="py-1 pr-2 text-right font-mono text-muted-foreground">{corr(r.corr60dRolling)}</td>
                    <td className={`py-1 pl-2 ${regimeColor(r.corrRegime)}`}>{r.symbol === "SPY" ? "" : CORR_WORDS[r.corrRegime] ?? r.corrRegime}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <CardDetails id="edge-cross" lines={[
            "The pattern is a hand-set rule on one day's closes of four funds: SPY (stocks), HYG (high-yield credit), TLT (long Treasuries) and UUP (the dollar). It is not graded and is not the desk's market state, which is at the top of the tab.",
            "The link is the correlation of daily changes with SPY's over the last 20 and 60 shared sessions: 1.00 moves with it, -1.00 against it, 0 neither. Fewer shared sessions than that and it is not read.",
            "Strong is 0.50 or more either way, some is 0.20 or more. Weak or changed is under 0.20, or a 20-session link more than 0.40 from the 60-session one. The lines are hand-set.",
          ]} />
        </>
      )}
    </div>
  );
}
