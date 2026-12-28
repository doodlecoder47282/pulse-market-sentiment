// MISSION FIX — Truth panel: the three honesty reports in one place.
//   1. Grade calibration — do graded fires actually win at the rate the letter implies?
//   2. Walk-forward backtest — level stats without overlapping-window inflation, vs baselines.
//   3. Orthogonality — which whale-gate features carry independent information.
// Everything here self-reports sample size and says "insufficient" instead of faking precision.

import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import CardDetails from "@/components/CardDetails";
import SignalRecordCard from "./SignalRecordCard";

interface CalBucket { label: string; n: number; wins: number; winRate: number | null; wilsonLo: number | null; wilsonHi: number | null; fitted: number | null; prior: number; fittedInUse?: boolean }
interface CalReport { source: "fitted" | "prior"; totalGradedFires: number; buckets: CalBucket[]; rejectedCounterfactual: { n: number; winRate: number | null; note: string }; note: string }

interface WfRow { horizon: string; levelKind: string; pooledN: number; pooledTouchRate: number; wfN: number; wfTouchRate: number | null; wfTouchWilsonLo?: number | null; wfTouchWilsonHi?: number | null; wfHoldRate: number | null; wfTouches?: number; wfHoldOfTouched?: number | null; wfHoldOfTouchedLo?: number | null; wfHoldOfTouchedHi?: number | null }
interface WfSummary { rows: WfRow[]; methodology: string; note: string; dealerLevelsTested?: boolean; blockedOn?: string | null; touchRule?: string }

// Realized option-P&L ledger per grade bucket (GET /api/odte/option-ledger): the evidence a letter grade is shown with.
interface LedgerBucket { label: string; n: number; wins: number; winRate: number | null; wilsonLo: number | null; wilsonHi: number | null; labelStatus?: "heuristic" | "ledger_backed"; minFiresForLedgerBacked?: number }
interface LedgerReport { buckets: LedgerBucket[]; note: string }

interface OrthoBucket { bucket: string; n: number; winRate: number; lift: number; trusted: boolean }
interface OrthoFeature { feature: string; buckets: OrthoBucket[]; spread: number; verdict: string }
interface OrthoReport { usableRows: number; gradedTotal: number; ungradeable: { noHoldingPeriod: number; insufficientHistory: number }; baseWinRate: number | null; status: string; features: OrthoFeature[]; note: string }

/** What each row is when no option chain is behind it: a band or an average, never a dealer level's name. */
const BAND_WORDS: Record<string, string> = {
  callWall: "1.5 average ranges above", putWall: "1.5 average ranges below", zeroGamma: "20-day average", dominantMag: "1.5 average ranges, larger side",
  upsidePivot: "1.15 deviations above", downsidePivot: "1.15 deviations below", mopexMaxPain: "nearest round 25", extremeVac: "2 weekly deviations below", vommaPocket: "1.5 weekly deviations below",
  baselineSpot: "that day's close", baselineRandom: "random, 0.5 to 1.5 ranges away",
};

const pctFmt = (x: number | null | undefined, dash = "—") =>
  x == null || !Number.isFinite(x) ? dash : `${(x * 100).toFixed(0)}%`;

function CalibrationCard() {
  const q = useQuery<CalReport>({ queryKey: ["/api/edge/calibration"], refetchInterval: 5 * 60_000 });
  const lq = useQuery<LedgerReport>({ queryKey: ["/api/odte/option-ledger"], refetchInterval: 5 * 60_000 });
  const r = q.data;
  const ledger = new Map<string, LedgerBucket>((lq.data?.buckets ?? []).map((b: LedgerBucket) => [b.label, b] as [string, LedgerBucket]));
  return (
    <Card data-testid="card-calibration">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <CardTitle className="text-sm font-semibold tracking-tight">Do grades match results</CardTitle>
          {r && (
            <Badge variant="outline" className={r.source === "fitted" ? "text-emerald-500 border-emerald-500/30" : "text-amber-500 border-amber-500/30"} data-testid="badge-cal-source">
              {r.source === "fitted" ? "fitted to results" : "hand-set for now"}
            </Badge>
          )}
        </div>
        <p className="text-xs text-muted-foreground leading-snug">
          A grade is a hand-weighted score, not a probability. Realized is how often the index reached the first level before the plan's stop. The option columns are what the published option plan returned.
        </p>
        <CardDetails id="edge-grades" lines={[
          `A win in the option columns is a return above zero before fees (this table deducts none). Return is (sale proceeds − premium paid) / premium paid, and premium paid is entry ask × 100 × contracts. The first level closes half the contracts, rounded down.`,
          `Ranges are 95% Wilson intervals. A grade stays "heuristic" until it has ${lq.data?.buckets?.[0]?.minFiresForLedgerBacked ?? 385} option-graded fires.`,
        ]} />
      </CardHeader>
      <CardContent className="pt-0 space-y-2">
        {q.isLoading && <p className="text-xs text-muted-foreground">Reading…</p>}
        {r && (
          <>
            <div className="hscroll-contain">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-muted-foreground border-b border-border">
                    <th className="text-left py-1 pr-2 font-medium">grade</th>
                    <th className="text-right py-1 px-2 font-medium">n</th>
                    <th className="text-right py-1 px-2 font-medium">realized</th>
                    <th className="text-right py-1 px-2 font-medium">95% CI</th>
                    <th className="text-right py-1 px-2 font-medium">fitted</th>
                    <th className="text-right py-1 px-2 font-medium" title="A straight line somebody typed in, not a measured rate">hand-set</th>
                    <th className="text-right py-1 px-2 font-medium">option n</th>
                    <th className="text-right py-1 px-2 font-medium">option win</th>
                    <th className="text-right py-1 px-2 font-medium">95% CI</th>
                    <th className="text-right py-1 pl-2 font-medium">label</th>
                  </tr>
                </thead>
                <tbody>
                  {r.buckets.map((b) => (
                    <tr key={b.label} className="border-b border-border/40" data-testid={`row-cal-${b.label}`}>
                      <td className="whitespace-nowrap py-1 pr-2 font-mono">{b.label}</td>
                      <td className="text-right py-1 px-2 font-mono tabular-nums">{b.n}</td>
                      <td className="text-right py-1 px-2 font-mono tabular-nums">{pctFmt(b.winRate)}</td>
                      <td className="text-right py-1 px-2 font-mono tabular-nums text-muted-foreground">
                        {b.wilsonLo != null ? `${pctFmt(b.wilsonLo)}–${pctFmt(b.wilsonHi)}` : "—"}
                      </td>
                      {/* The fitted value is shown only where it is the number actually served; under the sample gates the prior is, and a fit on a handful of fires is not printed beside it. */}
                      <td className="text-right py-1 px-2 font-mono tabular-nums" title={b.fittedInUse ? "isotonic fit, in use for this grade" : "under the sample gate: the hand-set number is used for this grade"} data-testid={`text-cal-fitted-${b.label}`}>{b.fittedInUse ? pctFmt(b.fitted) : "—"}</td>
                      <td className="text-right py-1 px-2 font-mono tabular-nums text-muted-foreground">{pctFmt(b.prior)}</td>
                      {(() => {
                        const l = ledger.get(b.label);
                        return (
                          <>
                            <td className="text-right py-1 px-2 font-mono tabular-nums" data-testid={`text-ledger-n-${b.label}`}>{l ? l.n : "—"}</td>
                            <td className="text-right py-1 px-2 font-mono tabular-nums">{l && l.n > 0 ? `${l.wins}/${l.n} ${pctFmt(l.winRate)}` : "—"}</td>
                            <td className="text-right py-1 px-2 font-mono tabular-nums text-muted-foreground">{l && l.wilsonLo != null ? `${pctFmt(l.wilsonLo)}–${pctFmt(l.wilsonHi)}` : "—"}</td>
                            <td className="text-right py-1 pl-2 font-mono text-muted-foreground" data-testid={`text-ledger-status-${b.label}`}>{l?.labelStatus === "ledger_backed" ? "ledger-backed" : "heuristic"}</td>
                          </>
                        );
                      })()}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-muted-foreground leading-snug" data-testid="text-cal-note">
              {r.totalGradedFires} graded fires. {r.note}
            </p>
            <p className="text-xs text-muted-foreground leading-snug">
              Setups the gates turned away, graded anyway: {pctFmt(r.rejectedCounterfactual.winRate, "not read")} reached the first level (n={r.rejectedCounterfactual.n}). {r.rejectedCounterfactual.note}
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function WalkForwardCard() {
  const q = useQuery<WfSummary>({ queryKey: ["/api/edge/walkforward"], refetchInterval: 10 * 60_000 });
  const r = q.data;
  const horizons = ["daily", "weekly", "monthly", "quarterly"];
  const isBaseline = (k: string) => k.startsWith("baseline");
  return (
    <Card data-testid="card-walkforward">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold tracking-tight">Volatility-band test on windows that do not overlap (no options data)</CardTitle>
        <p className="text-xs text-muted-foreground leading-snug">
          The struck-out columns score every day, so their windows share most of their prices and the count is too high. The others keep only windows that never overlap. Touched mostly says how near the level was; compare the hold share with the two baseline rows.
        </p>
        {r && (
          <p className="text-xs text-muted-foreground leading-snug" data-testid="text-wf-datastate">
            {r.dealerLevelsTested ? "dealer levels from historical chains." : `no dealer level is tested: these are volatility bands and an EMA. blocked on ${r.blockedOn ?? "historical option chains"}.`}
            {r.touchRule ? ` ${r.touchRule}.` : ""}
          </p>
        )}
      </CardHeader>
      <CardContent className="pt-0 space-y-3">
        {q.isLoading && <p className="text-xs text-muted-foreground">Reading…</p>}
        {r && r.rows.length === 0 && (
          <p className="text-xs text-muted-foreground">no backtest observations yet — run the backtest rebuild first (baselines are added on the next rebuild).</p>
        )}
        {r && horizons.map((h) => {
          const rows = r.rows.filter((x) => x.horizon === h);
          if (rows.length === 0) return null;
          return (
            <div key={h}>
              <p className="text-xs font-semibold mb-1 uppercase tracking-wide text-muted-foreground">{h}</p>
              <div className="hscroll-contain">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-muted-foreground border-b border-border">
                      <th className="text-left py-1 pr-2 font-medium">level</th>
                      <th className="text-right py-1 px-2 font-medium">all days, n</th>
                      <th className="text-right py-1 px-2 font-medium">all days, touched</th>
                      <th className="text-right py-1 px-2 font-medium">windows, n</th>
                      <th className="text-right py-1 px-2 font-medium">touched</th>
                      <th className="text-right py-1 px-2 font-medium">95% CI</th>
                      <th className="text-right py-1 pl-2 font-medium">held, of touched</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((x) => (
                      <tr key={x.levelKind} className={`border-b border-border/40 ${isBaseline(x.levelKind) ? "[&>*]:bg-muted/40" : ""}`} data-testid={`row-wf-${h}-${x.levelKind}`}>
                        <td className="whitespace-nowrap py-1 pr-2 font-mono">{r.dealerLevelsTested ? x.levelKind : BAND_WORDS[x.levelKind] ?? x.levelKind}{isBaseline(x.levelKind) ? " (baseline)" : ""}</td>
                        <td className="text-right py-1 px-2 font-mono tabular-nums text-muted-foreground line-through decoration-border">{x.pooledN}</td>
                        <td className="text-right py-1 px-2 font-mono tabular-nums text-muted-foreground">{pctFmt(x.pooledTouchRate)}</td>
                        <td className="text-right py-1 px-2 font-mono tabular-nums">{x.wfN}</td>
                        <td className="text-right py-1 px-2 font-mono tabular-nums font-semibold">{pctFmt(x.wfTouchRate)}</td>
                        <td className="text-right py-1 px-2 font-mono tabular-nums text-muted-foreground">{x.wfTouchWilsonLo != null ? `${pctFmt(x.wfTouchWilsonLo)}–${pctFmt(x.wfTouchWilsonHi)}` : "—"}</td>
                        <td className="text-right py-1 pl-2 font-mono tabular-nums whitespace-nowrap">{x.wfHoldOfTouched == null ? "—" : `${pctFmt(x.wfHoldOfTouched)} (${pctFmt(x.wfHoldOfTouchedLo)}–${pctFmt(x.wfHoldOfTouchedHi)}) n=${x.wfTouches}`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
        {r && <p className="text-xs text-muted-foreground leading-snug">{r.note}</p>}
      </CardContent>
    </Card>
  );
}

function OrthogonalityCard() {
  const q = useQuery<OrthoReport>({ queryKey: ["/api/edge/orthogonality"], refetchInterval: 10 * 60_000 });
  const r = q.data;
  return (
    <Card data-testid="card-orthogonality">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <CardTitle className="text-sm font-semibold tracking-tight">Which whale conditions separate results</CardTitle>
          {r && (
            <Badge variant="outline" className={r.status === "ok" ? "text-emerald-500 border-emerald-500/30" : "text-amber-500 border-amber-500/30"} data-testid="badge-ortho-status">
              {r.status === "ok" ? `${r.usableRows} usable rows` : `insufficient (${r.usableRows} rows)`}
            </Badge>
          )}
        </div>
        <p className="text-xs text-muted-foreground leading-snug">
          Each condition of the whale gate by itself: the share of graded alerts that finished ahead in each group, and the difference from the overall share. Groups under 10 are dashed and not compared.
        </p>
      </CardHeader>
      <CardContent className="pt-0 space-y-3">
        {q.isLoading && <p className="text-xs text-muted-foreground">Reading…</p>}
        {r && (
          <>
            <p className="text-xs text-muted-foreground">
              Overall {pctFmt(r.baseWinRate, "not read")} finished ahead (n={r.usableRows} usable graded whale alerts; {r.gradedTotal} graded in all, {r.ungradeable.noHoldingPeriod} without a holding time and {r.ungradeable.insufficientHistory} without enough history).
            </p>
            {r.features.map((f) => (
              <div key={f.feature} data-testid={`ortho-feature-${f.feature.replace(/\W+/g, "-")}`}>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <p className="text-xs font-semibold">{f.feature}</p>
                  <p className="text-xs text-muted-foreground">{r.status === "ok" ? `widest gap ${(f.spread * 100).toFixed(0)} points: ${f.verdict}` : "too few rows to compare"}</p>
                </div>
                <div className="flex flex-wrap gap-1 mt-1">
                  {f.buckets.map((b) => (
                    <span
                      key={b.bucket}
                      className={`text-xs font-mono px-1.5 py-0.5 rounded border ${b.trusted ? "border-border" : "border-dashed border-border/60 text-muted-foreground"}`}
                      title={b.trusted ? undefined : "under 10 rows: not compared"}
                    >
                      {b.bucket}: {pctFmt(b.winRate)} ({b.lift >= 0 ? "+" : ""}{(b.lift * 100).toFixed(0)}) n={b.n}
                    </span>
                  ))}
                </div>
              </div>
            ))}
            <p className="text-xs text-muted-foreground leading-snug">{r.note}</p>
          </>
        )}
      </CardContent>
    </Card>
  );
}

export default function TruthPanel() {
  return (
    <div className="space-y-3" data-testid="truth-panel">
      <SignalRecordCard />
      <CalibrationCard />
      <WalkForwardCard />
      <OrthogonalityCard />
    </div>
  );
}
