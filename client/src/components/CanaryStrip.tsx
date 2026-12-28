/**
 * CanaryStrip.tsx: the early-warning card (Regime tab), in plain words (shared/canaryWords.ts; owner's list R4).
 *
 * Six markets outside stocks, each one's move today against its own usual daily move and signed so plus is stress. The
 * card marks the ones under stress while SPY is flat or up. The server posts those to Discord.
 *
 * Straight alpha (owner, 2026-12-08): the card shows the read, the combined score, SPY's move, the six markets, the read
 * time and the session as a chip; the sentence, the rule, the lines and the method are in its one closed Details, and in
 * the tab's "Copy for AI" text.
 */
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import CardDetails from "@/components/CardDetails";
import { readAtChip, readAtText } from "@shared/signalsCompact";
import { CANARY_READ_WORDS, canarySessionChip } from "@shared/regimeCompact";
import { CANARY_RULE_PLAIN, canaryName } from "@shared/canaryWords";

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

const READ_STYLE: Record<CanarySnapshot["read"], { cls: string }> = {
  alarm: { cls: "border-red-500/60 text-red-400 bg-red-500/10" },
  divergence: { cls: "border-amber-500/50 text-amber-400 bg-amber-500/10" },
  canaries_chirping: { cls: "border-amber-500/30 text-amber-300" },
  confirming_risk_on: { cls: "border-lime-500/40 text-lime-400" },
  quiet: { cls: "border-border text-muted-foreground" },
  no_data: { cls: "border-border text-muted-foreground" },
};

const STATUS_DOT: Record<CanaryRow["status"], string> = {
  risk_off: "#ff4d52",
  risk_on: "#7cf04b",
  watch: "#fbbf24",
  quiet: "#475569",
  no_data: "#334155",
};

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
          <span className="bc-rg-head text-[13px] font-mono font-bold uppercase tracking-widest text-amber-300">Early warnings</span>
          <span className={`${CHIP} border-rose-500/40 bg-rose-500/10 text-rose-300`}>unavailable</span>
          <span className="font-mono text-muted-foreground">snapshot unavailable</span>
        </div>
        <CardDetails id="regime-canary" lines={["The request failed, so none of the six markets is shown. This is not a quiet read.", ...CANARY_RULE_PLAIN]} className="mt-2" ai={{
          title: "Canary (cross-asset)", order: 30, read: "Early warnings unavailable (the request failed)", readAt: null, states: ["unavailable"],
        }} />
      </div>
    );
  }

  const rs = READ_STYLE[data.read] ?? READ_STYLE.no_data;
  const now = Date.now();
  const readChip = readAtChip(data.asOf, now);
  const readText = readAtText(data.asOf, now);
  const sessionChip = canarySessionChip(data.marketSession);
  const readWords = CANARY_READ_WORDS[data.read] ?? "Not read";
  const composite = data.composite != null ? signed(data.composite) : null;
  const spy = data.spy.d1Pct != null ? `${signed(data.spy.d1Pct)}%` : null;
  // Not read: no price came back at all. A canary with a price but no z yet (status no_data: its 20-day volatility is
  // missing) keeps its price and move on screen, with a dash for the z, and says so in the Details.
  const unread = (c: CanaryRow) => c.value == null && c.d1Pct == null;
  const notRead = data.canaries.filter(unread).map((c) => canaryName(c.id, c.label));
  const noZ = data.canaries.filter((c) => !unread(c) && c.riskOffZ == null).map((c) => canaryName(c.id, c.label));
  const t = data.thresholds;
  const lines = [
    data.headline,
    `Combined stress ${composite ?? "not read"}: the six added up by weight, allowing for how they move together${data.compositeEffectiveN != null ? ` (worth about ${data.compositeEffectiveN} separate markets)` : ""}.` +
      `${t ? ` Watch line ${t.watch}, alarm line ${t.alarm}, calm line ${t.riskOn}, ${t.method === "empirical" ? `from its own last ${t.historyDays} days` : `textbook lines, because only ${t.historyDays} days of its own history are stored`}.` : ""} SPY today ${spy ?? "not read"}.`,
    notRead.length ? `Not read this time (no data): ${notRead.join(", ")}.` : null,
    noZ.length ? `Price read, but its move or its usual daily move is missing: ${noZ.join(", ")}.` : null,
    ...CANARY_RULE_PLAIN,
    ...data.canaries.map((c) => `${canaryName(c.id, c.label)} (${c.label}): ${unread(c) ? "not read" : `now ${c.value ?? "n/a"}`}. ${c.note}.`),
    data.compositeMethod ? `Method: ${data.compositeMethod}.` : null,
    t?.note ? `Lines: ${t.note}.` : null,
  ];

  return (
    <div className={CARD} data-testid="canary-panel" data-card="regime-canary">
      <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-[11px] font-mono font-bold uppercase tracking-widest text-amber-300">Early warnings</span>
        <span className={`bc-rg-head text-[13px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded border ${rs.cls}`} data-testid="canary-read">
          {readWords}
        </span>
        {sessionChip && <span className={`${CHIP} border-border/60 text-muted-foreground`} data-testid="canary-session">{sessionChip}</span>}
        {readChip && <span className="text-[11px] text-muted-foreground tabular-nums" data-testid="canary-read-at">{readChip}</span>}
      </div>
      <div className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 font-mono tabular-nums" data-testid="canary-composite">
        <span className="flex items-baseline gap-1.5"><span className="bc-rg-num text-xl text-foreground">{composite ?? "—"}</span><span className="text-[11px] text-muted-foreground">combined stress</span></span>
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
              <span className="w-24 shrink-0 truncate text-foreground sm:w-32 md:w-24 lg:w-32">{canaryName(c.id, c.label)}</span>
              {missing ? (
                <span className="shrink-0 text-amber-300" data-testid={`canary-not-read-${c.id}`}>not read</span>
              ) : (
                <>
                  {/* The price or ratio itself is left out on a phone, where the row has no room for it beside the tag; nor on a tablet's two columns when the tile also says "warns" (Details keep it). */}
                  <span className={`hidden w-12 shrink-0 tabular-nums text-muted-foreground sm:inline-block ${c.diverging ? "md:hidden lg:inline-block" : ""}`}>{c.value ?? "—"}</span>
                  <span className={`w-12 shrink-0 tabular-nums ${c.d1Pct == null ? "text-muted-foreground" : c.d1Pct >= 0 ? "text-lime-400" : "text-red-400"}`}>
                    {c.d1Pct != null ? (c.d1Pct > 0 ? "+" : "") + c.d1Pct + "%" : "—"}
                  </span>
                </>
              )}
              {/* stress bar: anchored at the centre, red to the right is stress, green to the left is calm */}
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
                {c.riskOffZ != null ? (c.riskOffZ > 0 ? "+" : "") + c.riskOffZ + "×" : "—"}
              </span>
              {c.diverging && <span className="shrink-0 text-[11px] uppercase text-amber-400 font-bold">warns</span>}
            </div>
          );
        })}
      </div>

      <p className="mt-1 text-[11px] text-muted-foreground" data-testid="canary-scale">1× = a usual day</p>

      <CardDetails id="regime-canary" lines={lines} className="mt-2" ai={{
        title: "Canary (cross-asset)", order: 30, read: `${readWords}: ${data.headline}`, readAt: readText,
        states: [sessionChip, notRead.length ? `not read: ${notRead.join(", ")}` : null].filter((x): x is string => !!x),
        figures: [
          { label: "combined stress", value: composite ?? "not read" },
          { label: "SPY today", value: spy ?? "not read" },
          ...data.canaries.map((c) => ({ label: canaryName(c.id, c.label), value: unread(c) ? "not read" : `${c.value ?? "n/a"} · ${c.d1Pct != null ? `${signed(c.d1Pct)}%` : "n/a"} · stress ${c.riskOffZ != null ? `${signed(c.riskOffZ)}×` : "not read"}`, tag: c.diverging ? "warns" : c.status === "risk_off" ? "stress" : c.status === "risk_on" ? "calm" : c.status === "no_data" ? "not read" : c.status })),
        ],
        rules: data.thresholds ? [`Watch line ${data.thresholds.watch}, alarm line ${data.thresholds.alarm}, calm line ${data.thresholds.riskOn} (${data.thresholds.method === "empirical" ? "from its own history" : "textbook lines"}, ${data.thresholds.historyDays} days).`] : [],
      }} />
    </div>
  );
}
