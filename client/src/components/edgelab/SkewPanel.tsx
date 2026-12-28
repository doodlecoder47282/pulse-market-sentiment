import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import CardDetails from "@/components/CardDetails";
import { fullDate } from "@shared/fullDate";
import { etFullLabel } from "@shared/etTime";

interface SkewPoint {
  tenorDays: number;
  expiry: string;
  atmIv: number | null;
  put25dIv: number | null;
  call25dIv: number | null;
  putSkew: number | null;
  callSkew: number | null;
  riskReversal25d: number | null;
}

interface SkewSnapshot {
  symbol: string;
  spot: number | null;
  asOf: number;
  points: SkewPoint[];
  termStructure: {
    front: number | null;
    second: number | null;
    third: number | null;
    days?: Array<number | null>;
    slope: "contango" | "backwardation" | "flat" | "n/a";
    slopeNote: string;
  };
  riskReversalNow: number | null;
  riskReversalNote: string;
}

const pct = (n: number | null | undefined) =>
  n == null || !Number.isFinite(n) ? "—" : `${(n * 100).toFixed(2)}%`;
const pctSigned = (n: number | null | undefined) =>
  n == null || !Number.isFinite(n) ? "—" : `${n >= 0 ? "+" : ""}${(n * 100).toFixed(2)}%`;

/** Signed colour; a figure that was not read has none. */
const signColor = (n: number | null | undefined) => (n == null || !Number.isFinite(n) || n === 0 ? "text-muted-foreground" : n < 0 ? "text-rose-500" : "text-emerald-500");
const SLOPE_WORDS: Record<string, string> = { contango: "later expiry higher", backwardation: "near expiry higher", flat: "about level", "n/a": "not read" };
const dayLabel = (n: number | null | undefined) => (n == null ? "not read" : `${n} day${n === 1 ? "" : "s"}`);

const slopeColor = (s: string) => {
  if (s === "contango") return "bg-emerald-500/15 text-emerald-500 border-emerald-500/30";
  if (s === "backwardation") return "bg-rose-500/15 text-rose-500 border-rose-500/30";
  return "bg-muted text-muted-foreground border-border";
};

export default function SkewPanel() {
  const [symbol, setSymbol] = useState("SPY");
  const [active, setActive] = useState("SPY");

  const q = useQuery<SkewSnapshot | { error: string }>({
    queryKey: ["/api/skew", active],
    queryFn: async () => {
      const res = await apiRequest("GET", `/api/skew?symbol=${encodeURIComponent(active)}`);
      return res.json();
    },
    refetchInterval: 90000,
  });

  const d = q.data;
  const isError = d && "error" in d;
  const data = !isError ? (d as SkewSnapshot | undefined) : undefined;

  return (
    <div className="space-y-3" data-testid="skew-panel">

      <div className="flex gap-2 items-end">
        <div className="space-y-1">
          <label className="text-xs text-muted-foreground">symbol</label>
          <Input
            data-testid="input-skew-symbol"
            value={symbol}
            onChange={e => setSymbol(e.target.value.toUpperCase())}
            onKeyDown={e => { if (e.key === "Enter" && symbol) setActive(symbol); }}
            className="h-8 w-28 text-xs"
          />
        </div>
        <Button size="sm" data-testid="button-skew-load" onClick={() => symbol && setActive(symbol)}>load</Button>
      </div>

      {q.isLoading && <div className="text-xs text-muted-foreground">Reading {active}'s option chains…</div>}
      {isError && <div className="text-xs text-muted-foreground" data-testid="skew-not-read">Not read: {(d as any).error}.</div>}
      {q.isError && !d && <div className="text-xs text-muted-foreground" data-testid="skew-failed">Not read: the request failed.</div>}

      {data && (
        <>
          <div className="flex items-center justify-between">
            <div className="text-sm font-semibold">
              {data.symbol} <span className="text-muted-foreground font-normal">price ${data.spot?.toFixed(2) ?? "not read"}</span>
            </div>
            <Badge variant="outline" className={`text-xs ${slopeColor(data.termStructure.slope)}`} data-testid="badge-skew-slope">
              {SLOPE_WORDS[data.termStructure.slope] ?? data.termStructure.slope}
            </Badge>
          </div>

          {/* term structure */}
          <div className="rounded border border-border p-3">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">At-the-money implied volatility by expiry</div>
            <div className="grid grid-cols-3 gap-2">
              <Tile label={dayLabel(data.termStructure.days?.[0])} value={pct(data.termStructure.front)} />
              <Tile label={dayLabel(data.termStructure.days?.[1])} value={pct(data.termStructure.second)} />
              <Tile label={dayLabel(data.termStructure.days?.[2])} value={pct(data.termStructure.third)} />
            </div>
            <p className="text-[11px] text-muted-foreground mt-2 leading-snug">{data.termStructure.slopeNote}</p>
          </div>

          {/* risk reversal */}
          <div className="rounded border border-border p-3">
            <div className="flex items-center justify-between mb-1">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">25Δ risk reversal (call IV minus put IV)</div>
              <span className={`text-sm font-mono font-semibold tabular-nums ${signColor(data.riskReversalNow)}`} data-testid="text-risk-reversal">
                {pctSigned(data.riskReversalNow)}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground leading-snug">{data.riskReversalNote || "Not read: no pair of listed strikes stands either side of 25 delta."}</p>
          </div>

          {/* skew points table */}
          <div className="rounded border border-border p-3 hscroll-contain">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">Skew by expiry</div>
            <table className="w-full text-xs">
              <thead className="text-muted-foreground">
                <tr className="border-b border-border">
                  <th className="text-left py-1 pr-2">DTE</th>
                  <th className="text-left py-1 pr-2">expiry</th>
                  <th className="text-right py-1 pr-2">ATM</th>
                  <th className="text-right py-1 pr-2">25Δ put</th>
                  <th className="text-right py-1 pr-2">25Δ call</th>
                  <th className="text-right py-1 pr-2">put skew</th>
                  <th className="text-right py-1 pr-2">call skew</th>
                  <th className="text-right py-1 pr-2">RR 25Δ</th>
                </tr>
              </thead>
              <tbody>
                {data.points.map(p => (
                  <tr key={p.expiry} className="border-b border-border/40" data-testid={`row-skew-${p.tenorDays}`}>
                    <td className="py-1 pr-2 font-mono">{p.tenorDays}d</td>
                    <td className="py-1 pr-2 text-muted-foreground whitespace-nowrap">{fullDate(p.expiry)}</td>
                    <td className="py-1 pr-2 text-right font-mono">{pct(p.atmIv)}</td>
                    <td className="py-1 pr-2 text-right font-mono">{pct(p.put25dIv)}</td>
                    <td className="py-1 pr-2 text-right font-mono">{pct(p.call25dIv)}</td>
                    <td className="py-1 pr-2 text-right font-mono">{pctSigned(p.putSkew)}</td>
                    <td className="py-1 pr-2 text-right font-mono">{pctSigned(p.callSkew)}</td>
                    <td className={`py-1 pr-2 text-right font-mono ${signColor(p.riskReversal25d)}`}>
                      {pctSigned(p.riskReversal25d)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <CardDetails id="edge-skew" lines={[
            "Risk reversal is the 25-delta call's implied volatility minus the 25-delta put's, read between the two listed strikes either side of 25 delta. A percent here is volatility points. Negative means the puts carry more.",
            "At-the-money is the mean of the call's and the put's implied volatility at the listed strike nearest the price. Put skew and call skew are each wing minus that figure.",
            "The expiries are the listed ones nearest 7, 30, 60 and 90 days. Two at-the-money figures within 0.5 points of each other are called about level; that line is hand-set.",
            "These describe option prices. They are not a forecast.",
            data.asOf ? `Chain time: ${etFullLabel(data.asOf)} (the oldest of the expiries read).` : null,
          ]} />
        </>
      )}
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-border/60 bg-muted/20 p-2">
      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="text-sm font-semibold tabular-nums">{value}</div>
    </div>
  );
}
