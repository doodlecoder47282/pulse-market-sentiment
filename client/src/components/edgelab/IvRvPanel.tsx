import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import CardDetails from "@/components/CardDetails";
import { fullDate } from "@shared/fullDate";

interface IvRvSnapshot {
  symbol: string;
  asOf: string;
  rv: { rv5: number | null; rv10: number | null; rv20: number | null; rv30: number | null; rv60: number | null };
  iv: { iv30: number | null; iv60: number | null; iv90: number | null };
  ratio: { iv30_rv20: number | null; iv30_rv30: number | null; iv60_rv60: number | null };
  verdict: "rich" | "fair" | "cheap" | "insufficient";
  verdictBasis?: string;
  forecast?: { harVol21d: number | null; r2: number | null; returnsUsed: number; method: string };
  spread?: { spread: number | null; z: number | null; percentile: number | null; historyN: number; minHistory: number; zCut: number };
  notes: string;
  rvCones: { window: number; current: number | null; p10: number | null; p50: number | null; p90: number | null; n?: number }[];
  tenors?: { target: 30 | 60 | 90; days: number | null; expiry: string | null; why: string | null }[];
  spot: number | null;
  source: string;
}

const pct = (n: number | null | undefined) =>
  n == null || !Number.isFinite(n) ? "—" : `${(n * 100).toFixed(1)}%`;
const ratio = (n: number | null | undefined) =>
  n == null || !Number.isFinite(n) ? "—" : n.toFixed(2);

/** The badge: where the gap between implied volatility and the forecast sits in its own saved history. */
const VERDICT_WORDS: Record<string, string> = { rich: "gap above its usual", cheap: "gap below its usual", fair: "gap near its usual", insufficient: "no comparison yet" };
const verdictColor = (v: string) => {
  if (v === "rich") return "bg-rose-500/15 text-rose-500 border-rose-500/30";
  if (v === "cheap") return "bg-emerald-500/15 text-emerald-500 border-emerald-500/30";
  if (v === "fair") return "bg-amber-500/15 text-amber-500 border-amber-500/30";
  return "bg-muted text-muted-foreground border-border";
};

export default function IvRvPanel() {
  const [symbol, setSymbol] = useState("SPY");
  const [active, setActive] = useState("SPY");

  const q = useQuery<IvRvSnapshot>({
    queryKey: ["/api/iv-rv", active],
    queryFn: async () => {
      const res = await apiRequest("GET", `/api/iv-rv?symbol=${encodeURIComponent(active)}`);
      return res.json();
    },
    refetchInterval: 60000,
  });

  const data = q.data;

  return (
    <div className="space-y-3" data-testid="ivrv-panel">

      <div className="flex gap-2 items-end">
        <div className="space-y-1">
          <label className="text-xs text-muted-foreground">symbol</label>
          <Input
            data-testid="input-ivrv-symbol"
            value={symbol}
            onChange={e => setSymbol(e.target.value.toUpperCase())}
            onKeyDown={e => { if (e.key === "Enter" && symbol) setActive(symbol); }}
            className="h-8 w-28 text-xs"
          />
        </div>
        <Button size="sm" data-testid="button-ivrv-load" onClick={() => symbol && setActive(symbol)}>load</Button>
      </div>

      {q.isLoading && <div className="text-xs text-muted-foreground">Reading {active}…</div>}
      {q.isError && <div className="text-xs text-muted-foreground">Not read: the request failed.</div>}

      {data && (
        <>
          {(data.iv.iv30 == null && data.iv.iv60 == null && data.iv.iv90 == null) && (
            <div className="rounded border border-amber-500/30 bg-amber-500/5 p-2.5 text-[11px] text-amber-400" data-testid="ivrv-offline-banner">
              {data.symbol}'s implied volatility is not read: {data.tenors?.find((t) => t.why)?.why ?? "the option chain did not come back"}. Realized volatility below comes from stored closes.
            </div>
          )}

          <div className="flex items-center justify-between">
            <div className="text-sm font-semibold">
              {data.symbol} <span className="text-muted-foreground font-normal">price ${data.spot?.toFixed(2) ?? "not read"}</span>
            </div>
            <Badge variant="outline" className={`text-xs ${verdictColor(data.verdict)}`} data-testid="badge-ivrv-verdict">
              {VERDICT_WORDS[data.verdict] ?? data.verdict}
            </Badge>
          </div>

          {/* IV row */}
          <div className="rounded border border-border p-3">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">At-the-money implied volatility</div>
            <div className="grid grid-cols-3 gap-2">
              {([[30, data.iv.iv30], [60, data.iv.iv60], [90, data.iv.iv90]] as const).map(([k, v]) => {
                const t = data.tenors?.find((x) => x.target === k);
                return <Tile key={k} label={t?.days != null ? `${t.days} days` : `about ${k} days`} value={v == null ? "not read" : pct(v)} title={t?.why ?? undefined} />;
              })}
            </div>
          </div>

          {/* RV cones */}
          <div className="rounded border border-border p-3">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">Realized volatility against its own past year</div>
            {/* Six columns: on a phone the table scrolls inside its own box. */}
            <div className="hscroll-contain">
            <table className="w-full text-xs">
              <thead className="text-muted-foreground">
                <tr className="border-b border-border">
                  <th className="text-left py-1">window</th>
                  <th className="text-right py-1">current</th>
                  <th className="text-right py-1">10th pct</th>
                  <th className="text-right py-1">median</th>
                  <th className="text-right py-1">90th pct</th>
                  <th className="text-right py-1 pl-3">n</th>
                  <th className="text-left py-1 pl-3">position</th>
                </tr>
              </thead>
              <tbody>
                {data.rvCones.map(c => {
                  const cur = c.current;
                  const pos = cur == null || c.p10 == null || c.p90 == null
                    ? null
                    : cur >= c.p90 ? "elevated" : cur <= c.p10 ? "compressed" : "in-range";
                  return (
                    <tr key={c.window} className="border-b border-border/40">
                      <td className="py-1">{c.window}d</td>
                      <td className="py-1 text-right font-mono font-medium">{pct(cur)}</td>
                      <td className="py-1 text-right text-muted-foreground font-mono">{pct(c.p10)}</td>
                      <td className="py-1 text-right text-muted-foreground font-mono">{pct(c.p50)}</td>
                      <td className="py-1 text-right text-muted-foreground font-mono">{pct(c.p90)}</td>
                      <td className="py-1 pl-3 text-right text-muted-foreground font-mono">{c.n ?? 0}</td>
                      <td className="py-1 pl-3 whitespace-nowrap">
                        {pos === "elevated" && <span className="text-rose-500">at or over the 90th</span>}
                        {pos === "compressed" && <span className="text-emerald-500">at or under the 10th</span>}
                        {pos === "in-range" && <span className="text-muted-foreground">between</span>}
                        {pos == null && <span className="text-muted-foreground">too little history</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          </div>

          {/* Ratios */}
          <div className="rounded border border-border p-3">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">Implied against realized</div>
            <div className="grid grid-cols-3 gap-2">
              <Tile label="30d / 20d" value={ratio(data.ratio.iv30_rv20)} />
              <Tile label="30d / 30d" value={ratio(data.ratio.iv30_rv30)} />
              <Tile label="60d / 60d" value={ratio(data.ratio.iv60_rv60)} />
            </div>
            <div className="grid grid-cols-3 gap-2 mt-2">
              <Tile label="forecast, 21 sessions" value={pct(data.forecast?.harVol21d)} />
              <Tile label="30-day less forecast" value={data.spread?.spread != null && Number.isFinite(data.spread.spread) ? `${(data.spread.spread * 100).toFixed(1)} pts` : "—"} />
              <Tile label={`z-score, n=${data.spread?.historyN ?? 0}`} value={data.spread?.z != null ? data.spread.z.toFixed(2) : "—"} />
            </div>
          </div>

          {data.notes && <p className="text-[11px] text-muted-foreground" data-testid="ivrv-note">{data.notes}</p>}
          <CardDetails id="edge-ivrv" lines={[
            "30d / 20d is the 30-day implied volatility over what was realized in the last 20 sessions; the other two are read the same way.",
            "Implied volatility usually sits above realized, so a ratio over 1.00 says nothing by itself. The badge compares today's gap (30-day implied volatility less a forecast of realized volatility over the next 21 sessions) with the same gap on earlier saved days.",
            `Above or below its usual means ${data.spread?.zCut ?? 1} standard deviation or more from its own average: a hand-set line, not a tested edge. It needs ${data.spread?.minHistory ?? 60} saved days; there are ${data.spread?.historyN ?? 0}.`,
            `The forecast is a regression on the stock's own daily, weekly and monthly volatility (HAR, Corsi 2009), from ${data.forecast?.returnsUsed ?? 0} daily returns.${data.forecast?.r2 != null ? ` On the same data it was fitted to it explains ${(data.forecast.r2 * 100).toFixed(0)}% of the variation; on new data it would explain less.` : ""}`,
            "The past-year columns use the same window ending on each earlier session, up to 252 of them. The windows overlap, so n counts sessions, not separate samples; under 126 no range is given.",
            ...(data.tenors ?? []).map((t) => (t.why ? `About ${t.target} days: not read, ${t.why}.` : t.expiry ? `About ${t.target} days: read from the ${fullDate(t.expiry)} expiry.` : null)),
          ]} />
        </>
      )}
    </div>
  );
}

function Tile({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <div title={title} className="rounded border border-border/60 bg-muted/20 p-2">
      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="text-sm font-semibold tabular-nums">{value}</div>
    </div>
  );
}
