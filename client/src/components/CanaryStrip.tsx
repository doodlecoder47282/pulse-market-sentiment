/**
 * CanaryStrip.tsx — commodity / cross-asset canary panel (Regime tab).
 *
 * Divergence detector, not a direction signal: each canary's daily move is
 * z-scored against its own 20d vol and signed into risk-off pressure. The panel
 * highlights canaries signaling risk-off while SPX is flat-to-up — the case the
 * equity tape can't show you. Server alerts to Discord on divergence/alarm.
 *
 * Straight alpha (owner, 2026-12-08): the card shows the read, the composite, SPY's move, the six canaries, the read
 * time and the session as a chip; the server's sentence, the composite's method and lines, the rule line and the
 * field manual are in its one closed Details, word for word, and in the tab's "Copy for AI" text.
 */
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { edgeInfoLines } from "@/components/EdgeInfo";
import CardDetails from "@/components/CardDetails";
import { readAtChip, readAtText } from "@shared/signalsCompact";
import { CANARY_READ_WORDS, canarySessionChip } from "@shared/regimeCompact";

interface CanaryRow {
  id: string; label: string;
  value: number | null; d1Pct: number | null;
  z: number | null; riskOffZ: number | null;
  status: "quiet" | "watch" | "risk_off" | "risk_on" | "no_data";
  diverging: boolean; weight: number; note: string;
}
interface CanarySnapshot {
  asOf: string; marketSession: boolean;
  spy: { d1Pct: number | null; z: number | null };
  composite: number | null;
  compositeMethod?: string;
  compositeEffectiveN?: number | null;
  thresholds?: { method: "empirical" | "normal"; watch: number; alarm: number; riskOn: number; normalWatch: number; normalAlarm: number; historyDays: number; realizedSd: number | null; note: string };
  read: "confirming_risk_on" | "quiet" | "canaries_chirping" | "divergence" | "alarm" | "no_data";
  headline: string;
  canaries: CanaryRow[];
}

const READ_STYLE: Record<CanarySnapshot["read"], { label: string; cls: string }> = {
  alarm: { label: "ALARM", cls: "border-red-500/60 text-red-400 bg-red-500/10" },
  divergence: { label: "DIVERGENCE", cls: "border-amber-500/50 text-amber-400 bg-amber-500/10" },
  canaries_chirping: { label: "CHIRPING", cls: "border-amber-500/30 text-amber-300" },
  confirming_risk_on: { label: "RISK-ON ALIGNED", cls: "border-lime-500/40 text-lime-400" },
  quiet: { label: "QUIET", cls: "border-border text-muted-foreground" },
  no_data: { label: "NO DATA", cls: "border-border text-muted-foreground" },
};

const STATUS_DOT: Record<CanaryRow["status"], string> = {
  risk_off: "#ff4d52",
  risk_on: "#7cf04b",
  watch: "#fbbf24",
  quiet: "#475569",
  no_data: "#334155",
};

// The rule line under the tiles (it was on the card; now in the Details, word for word).
const CANARY_RULE = "risk-off σ = today's move / own 20d vol, signed (AUDJPY·Cu/Au·crude·credit down = off, DXY·gold up = off, crude +2σ spike = inflation shock) · div = canary risk-off while SPY flat/up · alerts to Discord on divergence/alarm, 5min cadence RTH, 4h refire cap · confirmation, not entry — ETF proxies, RTH only";
const CARD = "bc-glass-card rounded-xl border border-card-border p-3";
const CHIP = "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] leading-tight";
const signed = (n: number) => `${n > 0 ? "+" : ""}${n}`;

export default function CanaryStrip() {
  const { data, isLoading, isError } = useQuery<CanarySnapshot>({
    queryKey: ["/api/canary"],
    queryFn: async () => {
      const r = await apiRequest("GET", "/api/canary");
      return r.json();
    },
    refetchInterval: 120_000,
  });

  if (isLoading) {
    return (
      <div className="rounded border border-border bg-card/40 p-3 animate-pulse" data-testid="canary-loading">
        <div className="h-4 w-48 bg-muted rounded mb-2" />
        <div className="h-24 bg-muted/40 rounded" />
      </div>
    );
  }
  if (isError || !data) {
    return (
      <div className={CARD} data-testid="canary-error" data-card="regime-canary">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="bc-rg-head text-[13px] font-mono font-bold uppercase tracking-widest text-amber-300">Canary</span>
          <span className={`${CHIP} border-rose-500/40 bg-rose-500/10 text-rose-300`}>unavailable</span>
          <span className="font-mono text-muted-foreground">snapshot unavailable</span>
        </div>
        <CardDetails id="regime-canary" lines={["The canary snapshot request failed, so no canary is shown. This is not a quiet read.", ...edgeInfoLines("canary")]} className="mt-2" ai={{
          title: "Canary (cross-asset)", order: 30, read: "Canary snapshot unavailable (the request failed)", readAt: null, states: ["unavailable"],
        }} />
      </div>
    );
  }

  const rs = READ_STYLE[data.read];
  const now = Date.now();
  const readChip = readAtChip(data.asOf, now);
  const readText = readAtText(data.asOf, now);
  const sessionChip = canarySessionChip(data.marketSession);
  const readWords = CANARY_READ_WORDS[data.read] ?? rs.label;
  const composite = data.composite != null ? signed(data.composite) : null;
  const spy = data.spy.d1Pct != null ? `${signed(data.spy.d1Pct)}%` : null;
  // Not read: no price came back at all. A canary with a price but no z yet (status no_data: its 20-day volatility is
  // missing) keeps its price and move on screen, with a dash for the z, and says so in the Details.
  const unread = (c: CanaryRow) => c.value == null && c.d1Pct == null;
  const notRead = data.canaries.filter(unread).map((c) => c.label);
  const noZ = data.canaries.filter((c) => !unread(c) && c.riskOffZ == null).map((c) => c.label);
  // ── the moved text, word for word ──
  const compositeLine = `composite ${composite ?? "—"}${data.compositeEffectiveN != null ? ` (≈${data.compositeEffectiveN} independent)` : ""}` +
    `${data.thresholds ? ` · lines ${data.thresholds.method} ${data.thresholds.watch}/${data.thresholds.alarm} (normal ${data.thresholds.normalWatch}/${data.thresholds.normalAlarm}${data.thresholds.realizedSd != null ? `, realized sd ${data.thresholds.realizedSd}` : ""})` : ""}` +
    ` · SPY ${spy ?? "—"}${!data.marketSession ? " · off-session" : ""}`;
  const lines = [
    "Cross-asset divergence · z vs own 20d vol.",
    data.headline,
    compositeLine,
    data.compositeMethod ?? null,
    data.thresholds?.note ? `Lines: ${data.thresholds.note}` : null,
    notRead.length ? `Not read this time (no data): ${notRead.join(", ")}.` : null,
    noZ.length ? `Price read but no z this time (its move or its 20-day volatility is missing): ${noZ.join(", ")}.` : null,
    ...data.canaries.map((c) => `${c.label}: ${c.note}`),
    CANARY_RULE,
    ...edgeInfoLines("canary"),
  ];

  return (
    <div className={CARD} data-testid="canary-panel" data-card="regime-canary">
      <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-[11px] font-mono font-bold uppercase tracking-widest text-amber-300">Canary</span>
        <span className={`bc-rg-head text-[13px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded border ${rs.cls}`} data-testid="canary-read">
          {readWords}
        </span>
        {sessionChip && <span className={`${CHIP} border-border/60 text-muted-foreground`} data-testid="canary-session">{sessionChip}</span>}
        {readChip && <span className="text-[11px] text-muted-foreground tabular-nums" data-testid="canary-read-at">{readChip}</span>}
      </div>
      <div className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 font-mono tabular-nums" data-testid="canary-composite">
        <span className="flex items-baseline gap-1.5"><span className="bc-rg-num text-xl text-foreground">{composite ?? "—"}</span><span className="text-[11px] text-muted-foreground">composite z</span></span>
        <span className="text-[12px] text-muted-foreground">SPY <span className={data.spy.d1Pct == null ? "" : data.spy.d1Pct >= 0 ? "text-lime-400" : "text-red-400"}>{spy ?? "n/a"}</span></span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-4 gap-y-1">
        {data.canaries.map((c) => {
          const mag = c.riskOffZ != null ? Math.min(Math.abs(c.riskOffZ) / 2.5, 1) : 0;
          const off = (c.riskOffZ ?? 0) > 0;
          const missing = unread(c);
          return (
            <div
              key={c.id}
              className={`flex min-w-0 items-center gap-1.5 text-[11px] font-mono py-1 px-1.5 rounded border ${c.diverging ? "border-amber-500/50 bg-amber-500/5" : "border-transparent"}`}
              title={c.note}
              data-testid={`canary-${c.id}`}
            >
              <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: STATUS_DOT[c.status] }} />
              <span className="w-24 shrink-0 truncate text-foreground sm:w-32 md:w-24 lg:w-32">{c.label}</span>
              {missing ? (
                <span className="shrink-0 text-amber-300" data-testid={`canary-not-read-${c.id}`}>not read</span>
              ) : (
                <>
                  <span className="w-12 shrink-0 tabular-nums text-muted-foreground">{c.value ?? "—"}</span>
                  <span className={`w-12 shrink-0 tabular-nums ${c.d1Pct == null ? "text-muted-foreground" : c.d1Pct >= 0 ? "text-lime-400" : "text-red-400"}`}>
                    {c.d1Pct != null ? (c.d1Pct > 0 ? "+" : "") + c.d1Pct + "%" : "—"}
                  </span>
                </>
              )}
              {/* risk-off pressure bar: center-anchored, red right = risk-off, green left = risk-on */}
              <span className="flex-1 h-1.5 rounded-sm bg-muted/40 relative overflow-hidden min-w-[40px]">
                <span className="absolute left-1/2 top-0 bottom-0 w-px bg-border" />
                <span
                  className="absolute top-0 bottom-0 rounded-sm"
                  style={off
                    ? { left: "50%", width: `${mag * 50}%`, background: "#ff4d52" }
                    : { right: "50%", width: `${mag * 50}%`, background: "#7cf04b" }}
                />
              </span>
              <span className={`w-12 shrink-0 text-right tabular-nums ${c.diverging ? "text-amber-400 font-bold" : "text-muted-foreground"}`} data-testid={`canary-z-${c.id}`}>
                {c.riskOffZ != null ? (c.riskOffZ > 0 ? "+" : "") + c.riskOffZ + "σ" : "—"}
              </span>
              {c.diverging && <span className="shrink-0 text-[11px] uppercase text-amber-400 font-bold">div</span>}
            </div>
          );
        })}
      </div>

      <CardDetails id="regime-canary" lines={lines} className="mt-2" ai={{
        title: "Canary (cross-asset)", order: 30, read: `${readWords}: ${data.headline}`, readAt: readText,
        states: [sessionChip, notRead.length ? `not read: ${notRead.join(", ")}` : null].filter((x): x is string => !!x),
        figures: [
          { label: "composite z", value: composite ?? "n/a", tag: data.compositeEffectiveN != null ? `≈${data.compositeEffectiveN} independent` : null },
          { label: "SPY today", value: spy ?? "n/a" },
          ...data.canaries.map((c) => ({ label: c.label, value: unread(c) ? "not read" : `${c.value ?? "n/a"} · ${c.d1Pct != null ? `${signed(c.d1Pct)}%` : "n/a"} · risk-off ${c.riskOffZ != null ? `${signed(c.riskOffZ)}σ` : "n/a"}`, tag: c.diverging ? "diverging" : c.status })),
        ],
        rules: data.thresholds ? [`Watch line ${data.thresholds.watch}, alarm line ${data.thresholds.alarm}, risk-on line ${data.thresholds.riskOn} (${data.thresholds.method}, ${data.thresholds.historyDays} days of history).`] : [],
      }} />
    </div>
  );
}
