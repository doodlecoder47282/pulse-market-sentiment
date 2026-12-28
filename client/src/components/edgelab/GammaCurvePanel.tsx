import LevelSetChip from "@/components/levels/LevelSetChip";
import { levelCalcWord } from "@shared/levelPlainName";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import DataStateChip from "@/components/DataStateChip";

interface GammaCurveResult {
  symbol: string;
  spot: number;
  asOf: number;
  chainAsOfMs?: number | null;
  walls: { strike: number; netGex: number; callGex: number; putGex: number; distancePct: number; rank: number; type: "call_wall" | "put_wall" | "magnet" }[];
  vacuums: { loStrike: number; hiStrike: number; midStrike: number; width: number; totalAbsGex: number; distancePct: number }[];
  asymmetry: {
    netAbove: number;
    netBelow: number;
    asymmetryRatio: number | null;
    bias: "damping-above" | "amplifying-below" | "balanced" | "amplifying-above" | "damping-below";
    biasNote: string;
  };
  zeroGamma: number | null;
  source: string;
}

const fmtGex = (n: number) => {
  const abs = Math.abs(n);
  if (abs >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${(n / 1e3).toFixed(2)}K`;
  return n.toFixed(0);
};

const biasColor = (b: string) => {
  if (b === "damping-above") return "bg-emerald-500/15 text-emerald-500 border-emerald-500/30";
  if (b === "amplifying-below") return "bg-rose-500/15 text-rose-500 border-rose-500/30";
  if (b === "amplifying-above") return "bg-cyan-500/15 text-cyan-500 border-cyan-500/30";
  if (b === "damping-below") return "bg-orange-500/15 text-orange-500 border-orange-500/30";
  return "bg-muted text-muted-foreground border-border";
};

/** This table's rows by what each strike is: the net total's sign, not the call-side or put-side count. */
const WALL_KIND: Record<string, string> = { call_wall: "calming, above", put_wall: "swing, below", magnet: "largest at the price" };
const wallColor = (t: string) => {
  if (t === "call_wall") return "text-emerald-500";
  if (t === "put_wall") return "text-rose-500";
  return "text-amber-500";
};

export default function GammaCurvePanel() {
  const [symbol, setSymbol] = useState("SPY");
  const [active, setActive] = useState("SPY");

  const q = useQuery<GammaCurveResult | { error: string }>({
    queryKey: ["/api/gamma-curve", active],
    queryFn: async () => {
      const res = await apiRequest("GET", `/api/gamma-curve?symbol=${encodeURIComponent(active)}`);
      return res.json();
    },
    refetchInterval: 60000,
  });

  const d = q.data;
  const isError = d && "error" in d;
  const data = !isError ? (d as GammaCurveResult | undefined) : undefined;
  const spotUsable = !!data && Number.isFinite(data.spot) && data.spot > 0;

  return (
    <div className="space-y-3" data-testid="gamma-curve-panel">

      <div className="flex gap-2 items-end">
        <div className="space-y-1">
          <label className="text-xs text-muted-foreground">symbol</label>
          <Input
            data-testid="input-gamma-symbol"
            value={symbol}
            onChange={e => setSymbol(e.target.value.toUpperCase())}
            onKeyDown={e => { if (e.key === "Enter" && symbol) setActive(symbol); }}
            className="h-8 w-28 text-xs"
          />
        </div>
        <Button size="sm" data-testid="button-gamma-load" onClick={() => symbol && setActive(symbol)}>load</Button>
      </div>

      {q.isLoading && <div className="text-xs text-muted-foreground">loading gamma curve for {active}…</div>}
      {q.isError && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <DataStateChip state="failed" reason={(q.error as any)?.message ?? null} /> gamma curve request failed; nothing shown in its place
        </div>
      )}
      {isError && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground" data-testid="gamma-curve-unavailable">
          <DataStateChip state={/spot/i.test(String((d as any).error)) ? "no_spot" : "unavailable"} reason={(d as any).error} source="Schwab" />
          {String((d as any).error)}
        </div>
      )}

      {data && !spotUsable && !q.isLoading && (
        <div className="rounded border border-border p-4 text-xs text-muted-foreground">
          <DataStateChip state="no_spot" source="Schwab" className="mr-2" />
          no live spot for {data.symbol} — Schwab feed is disconnected, so the gamma curve can't anchor to a price.
        </div>
      )}

      {data && spotUsable && (
        <>
          <div className="flex items-center justify-between">
            <div className="text-sm font-semibold">
              {data.symbol} <span className="text-muted-foreground font-normal">spot ${data.spot.toFixed(2)}</span>
              {data.zeroGamma != null && (
                <span className="text-muted-foreground font-normal ml-2">{levelCalcWord("net-zero")} ${data.zeroGamma.toFixed(2)}</span>
              )}
            </div>
            <Badge variant="outline" className={`text-xs ${biasColor(data.asymmetry.bias)}`} data-testid="badge-gamma-bias">
              {data.asymmetry.bias}
            </Badge>
          </div>

          {data.zeroGamma != null && <div data-testid="gamma-curve-set"><LevelSetChip set="month45" takenAtMs={data.chainAsOfMs ?? null} replyAtMs={data.asOf} testId="gamma-curve-set-chip" /></div>}

          {/* asymmetry verdict */}
          <div className="rounded border border-border p-3">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">asymmetry verdict</div>
            <p className="text-xs leading-relaxed">{data.asymmetry.biasNote}</p>
            <div className="grid grid-cols-3 gap-2 mt-2">
              <Tile label="net γ above" value={fmtGex(data.asymmetry.netAbove)} />
              <Tile label="net γ below" value={fmtGex(data.asymmetry.netBelow)} />
              <Tile label="asym ratio" value={data.asymmetry.asymmetryRatio == null ? "—" : data.asymmetry.asymmetryRatio.toFixed(2)} />
            </div>
          </div>

          {/* walls */}
          <div className="rounded border border-border p-3">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">largest gamma strikes (top 6 by |GEX|)</div>
            {data.walls.length === 0 ? (
              <div className="text-xs text-muted-foreground">no walls detected</div>
            ) : (
              <div className="hscroll-contain">
              <table className="w-full text-xs">
                <thead className="text-muted-foreground">
                  <tr className="border-b border-border">
                    <th className="text-left py-1">rank</th>
                    <th className="text-right py-1">strike</th>
                    <th className="text-right py-1">% from spot</th>
                    <th className="text-right py-1">net GEX</th>
                    <th className="text-left py-1 pl-3">type</th>
                  </tr>
                </thead>
                <tbody>
                  {data.walls.map(w => (
                    <tr key={`${w.strike}-${w.rank}`} className="border-b border-border/40">
                      <td className="py-1">#{w.rank}</td>
                      <td className="py-1 text-right font-mono font-medium">{w.strike.toFixed(2)}</td>
                      <td className={`py-1 text-right font-mono ${w.distancePct >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                        {w.distancePct >= 0 ? "+" : ""}{w.distancePct.toFixed(2)}%
                      </td>
                      <td className={`py-1 text-right font-mono ${w.netGex >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                        {fmtGex(w.netGex)}
                      </td>
                      <td className={`py-1 pl-3 ${wallColor(w.type)}`}>{WALL_KIND[w.type] ?? w.type.replace("_", " ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            )}
          </div>

          {/* vacuum zones */}
          <div className="rounded border border-border p-3">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">Thinnest stretches near the price</div>
            {data.vacuums.length === 0 ? (
              <div className="text-xs text-muted-foreground">Too few strikes near the price to compare.</div>
            ) : (
              <div className="hscroll-contain">
              <table className="w-full text-xs">
                <thead className="text-muted-foreground">
                  <tr className="border-b border-border">
                    <th className="text-left py-1">range</th>
                    <th className="text-right py-1">mid</th>
                    <th className="text-right py-1">% from spot</th>
                    <th className="text-right py-1">total |GEX|</th>
                  </tr>
                </thead>
                <tbody>
                  {data.vacuums.map(v => (
                    <tr key={v.midStrike} className="border-b border-border/40">
                      <td className="py-1 font-mono">{v.loStrike.toFixed(2)}–{v.hiStrike.toFixed(2)}</td>
                      <td className="py-1 text-right font-mono">{v.midStrike.toFixed(2)}</td>
                      <td className={`py-1 text-right font-mono ${v.distancePct >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                        {v.distancePct >= 0 ? "+" : ""}{v.distancePct.toFixed(2)}%
                      </td>
                      <td className="py-1 text-right font-mono text-muted-foreground">{fmtGex(v.totalAbsGex)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            )}
          </div>

          <p className="text-[11px] text-muted-foreground leading-snug">
            The strikes listed hold the most net dealer gamma in the model, which assumes who holds each option. The thin stretches are the five-strike windows with the least, within 6% of the price. Neither has been graded here against what price then did.
          </p>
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
