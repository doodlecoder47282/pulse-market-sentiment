import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import CardDetails from "@/components/CardDetails";
import { fullDate } from "@shared/fullDate";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const SIGNAL_KINDS: { v: string; label: string; p1: string; p2: string }[] = [
  { v: "price_above_sma", label: "price above SMA", p1: "SMA window", p2: "—" },
  { v: "price_below_sma", label: "price below SMA", p1: "SMA window", p2: "—" },
  { v: "rsi_below", label: "RSI below threshold", p1: "RSI window", p2: "threshold" },
  { v: "rsi_above", label: "RSI above threshold", p1: "RSI window", p2: "threshold" },
  { v: "bbands_breakout_up", label: "Bollinger breakout up", p1: "BB window", p2: "stdev" },
  { v: "bbands_breakout_down", label: "Bollinger breakout down", p1: "BB window", p2: "stdev" },
  { v: "ret_zscore_below", label: "return z-score below", p1: "lookback", p2: "z threshold" },
  { v: "ret_zscore_above", label: "return z-score above", p1: "lookback", p2: "z threshold" },
];

interface BacktestResult {
  trades: { entryDate: string; exitDate: string; side: string; entry: number; exit: number; retPct: number; retBpsAfterCosts: number }[];
  trades_count: number;
  open_count: number;
  /** Null when no trade has finished: never a zero. */
  win_rate: number | null;
  win_lo: number | null;
  win_hi: number | null;
  any_day_rate: number | null;
  any_day_n: number;
  mean_ret_bps: number | null;
  median_ret_bps: number | null;
  total_ret_pct: number | null;
  max_dd_pct: number | null;
  sharpe: number | null;
  sortino: number | null;
  best_trade_bps: number | null;
  worst_trade_bps: number | null;
  from: string | null;
  to: string | null;
  notes: string;
  costsBps: number;
}

export default function BacktestPanel() {
  const [kind, setKind] = useState("price_above_sma");
  const [symbol, setSymbol] = useState("SPY");
  const [param1, setParam1] = useState("50");
  const [param2, setParam2] = useState("");
  const [holdDays, setHoldDays] = useState("5");
  const [side, setSide] = useState<"long" | "short" | "both">("long");
  const [costBps, setCostBps] = useState("6");

  const symbolsQ = useQuery<{ symbols: string[] }>({
    queryKey: ["/api/backtest/symbols"],
  });

  const runMutation = useMutation<BacktestResult>({
    mutationFn: async () => {
      const spec: any = {
        kind,
        symbol: symbol.toUpperCase(),
        holdDays: Number(holdDays) || 1,
        side,
      };
      if (param1) spec.param1 = Number(param1);
      if (param2) spec.param2 = Number(param2);
      const res = await apiRequest("POST", "/api/backtest/run", { spec, costBps: costBps.trim() === "" || !Number.isFinite(Number(costBps)) ? undefined : Number(costBps) });
      return res.json();
    },
  });

  const cur = SIGNAL_KINDS.find(s => s.v === kind) ?? SIGNAL_KINDS[0];
  const r = runMutation.data;
  const symbols = symbolsQ.data?.symbols ?? [];

  return (
    <div className="space-y-3" data-testid="backtest-panel">
      {/* Signal builder */}
      <div className="rounded border border-border p-3 space-y-2">
        <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Test a rule on stored closes</div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          <div className="space-y-1 md:col-span-2">
            <Label className="text-xs">signal kind</Label>
            <Select value={kind} onValueChange={setKind}>
              <SelectTrigger data-testid="select-bt-kind" className="h-8 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                {SIGNAL_KINDS.map(s => <SelectItem key={s.v} value={s.v}>{s.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">symbol</Label>
            <Input
              data-testid="input-bt-symbol"
              value={symbol}
              onChange={e => setSymbol(e.target.value.toUpperCase())}
              placeholder="SPY"
              className="h-8 text-xs"
              list="bt-symbol-list"
            />
            <datalist id="bt-symbol-list">
              {symbols.map(s => <option key={s} value={s} />)}
            </datalist>
          </div>
          <div className="space-y-1">
            <Label className="text-xs" title="long or short is traded on every signal of the chosen kind, whatever the signal points to; signal direction trades up-signals long and down-signals short">side (applies to every signal)</Label>
            <Select value={side} onValueChange={(v: any) => setSide(v)}>
              <SelectTrigger data-testid="select-bt-side" className="h-8 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="long">long</SelectItem>
                <SelectItem value="short">short</SelectItem>
                <SelectItem value="both">signal direction</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs">{cur.p1}</Label>
            <Input
              data-testid="input-bt-param1"
              type="number"
              value={param1}
              onChange={e => setParam1(e.target.value)}
              className="h-8 text-xs"
              disabled={cur.p1 === "—"}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">{cur.p2}</Label>
            <Input
              data-testid="input-bt-param2"
              type="number"
              step="0.1"
              value={param2}
              onChange={e => setParam2(e.target.value)}
              className="h-8 text-xs"
              disabled={cur.p2 === "—"}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">hold days</Label>
            <Input data-testid="input-bt-hold" type="number" value={holdDays} onChange={e => setHoldDays(e.target.value)} className="h-8 text-xs" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">round-trip cost (bps)</Label>
            <Input data-testid="input-bt-cost" type="number" value={costBps} onChange={e => setCostBps(e.target.value)} className="h-8 text-xs" />
          </div>
        </div>

        <div className="flex gap-2 pt-1">
          <Button size="sm" data-testid="button-bt-run" onClick={() => runMutation.mutate()} disabled={runMutation.isPending || !symbol}>
            {runMutation.isPending ? "running…" : "run backtest"}
          </Button>
          {symbols.length > 0 && (
            <span className="text-[11px] text-muted-foreground self-center">{symbols.length} symbols available</span>
          )}
        </div>
      </div>

      {runMutation.isError && (
        <div className="text-xs text-muted-foreground">Not run: the request failed.</div>
      )}

      {r && (
        <>
          {r.trades_count > 0 && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              <Stat label={`ahead after costs, n=${r.trades_count}`} value={fmt(r.win_rate, 0, "%")} hint={r.win_lo != null && r.win_hi != null ? `95% range ${r.win_lo.toFixed(0)}% to ${r.win_hi.toFixed(0)}%` : undefined} />
              <Stat label={`any day, n=${r.any_day_n}`} value={fmt(r.any_day_rate, 0, "%")} hint="same side, hold and cost" />
              <Stat label="mean, after costs" value={fmt(r.mean_ret_bps, 1, " bps")} positive={r.mean_ret_bps} />
              <Stat label="median, after costs" value={fmt(r.median_ret_bps, 1, " bps")} positive={r.median_ret_bps} />
              <Stat label="all trades, compounded" value={fmt(r.total_ret_pct, 2, "%")} positive={r.total_ret_pct} />
              <Stat label="deepest fall, trade closes" value={fmt(r.max_dd_pct, 2, "%")} positive={r.max_dd_pct ? -r.max_dd_pct : null} />
              <Stat label="Sharpe, a year" value={fmt(r.sharpe, 2)} positive={r.sharpe} />
              <Stat label="Sortino, a year" value={fmt(r.sortino, 2)} positive={r.sortino} />
              <Stat label="best trade" value={fmt(r.best_trade_bps, 0, " bps")} positive={r.best_trade_bps} />
              <Stat label="worst trade" value={fmt(r.worst_trade_bps, 0, " bps")} positive={r.worst_trade_bps} />
            </div>
          )}
          <p className="text-xs text-foreground/90" data-testid="text-bt-note">{r.notes}</p>
          {r.from && r.to && (
            <p className="text-[11px] text-muted-foreground">
              Closes from {fullDate(r.from)} to {fullDate(r.to)}. Cost {r.costsBps} bps a round trip.{r.open_count ? ` ${r.open_count} signal still inside its holding time, not scored.` : ""}
            </p>
          )}

          {/* Trades */}
          {r.trades.length > 0 && (
            <div className="rounded border border-border p-3 hscroll-contain">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">Last 25 finished trades (newest first)</div>
              <table className="w-full text-xs">
                <thead className="text-muted-foreground">
                  <tr className="border-b border-border">
                    <th className="text-left py-1">entry</th>
                    <th className="text-left py-1">exit</th>
                    <th className="text-left py-1">side</th>
                    <th className="text-right py-1">entry $</th>
                    <th className="text-right py-1">exit $</th>
                    <th className="text-right py-1">before cost</th>
                    <th className="text-right py-1">after, bps</th>
                  </tr>
                </thead>
                <tbody>
                  {r.trades.slice(-25).reverse().map((t, i) => (
                    <tr key={i} className="border-b border-border/40">
                      <td className="py-1 whitespace-nowrap text-muted-foreground">{fullDate(t.entryDate)}</td>
                      <td className="py-1 whitespace-nowrap text-muted-foreground">{fullDate(t.exitDate)}</td>
                      <td className={`py-1 ${t.side === "long" ? "text-emerald-500" : "text-rose-500"}`}>{t.side}</td>
                      <td className="py-1 text-right font-mono">{t.entry.toFixed(2)}</td>
                      <td className="py-1 text-right font-mono">{t.exit.toFixed(2)}</td>
                      <td className={`py-1 text-right font-mono ${t.retPct >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                        {t.retPct >= 0 ? "+" : ""}{t.retPct.toFixed(2)}%
                      </td>
                      <td className={`py-1 text-right font-mono ${t.retBpsAfterCosts >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                        {t.retBpsAfterCosts >= 0 ? "+" : ""}{t.retBpsAfterCosts.toFixed(0)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      <CardDetails id="edge-backtest" lines={[
        "A trade starts at the close that gave the signal and ends at the close the chosen number of sessions later. That entry price could not quite be had: the signal is only known once the close has printed.",
        "One trade at a time: a signal inside another's holding time is skipped. A signal whose holding time has not finished is counted as open and not scored.",
        "Closes only: dividends, gaps inside the day and option prices are not in it. The deepest fall is measured from one trade's end to the next, so a fall during a trade does not show.",
        "Any day is the same side, hold and cost entered on every stored day. A rule that does no better than that has shown nothing. Its windows overlap.",
        "Sharpe and Sortino are scaled by trades a year and need five trades. Trying many rules until one looks good makes it look better than it is.",
      ]} />
    </div>
  );
}

const fmt = (n: number | null | undefined, dp: number, unit = "") => (n == null || !Number.isFinite(n) ? "n/a" : `${n.toFixed(dp)}${unit}`);

function Stat({ label, value, positive, hint }: { label: string; value: string; positive?: number | null; hint?: string }) {
  const color = positive == null ? "" : positive > 0 ? "text-emerald-500" : positive < 0 ? "text-rose-500" : "";
  return (
    <div className="rounded border border-border/60 bg-muted/20 p-2">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className={`text-sm font-semibold tabular-nums ${color}`}>{value}</div>
      {hint && <div className="text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}
