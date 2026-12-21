import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { TrendingUp, TrendingDown, Activity, AlertTriangle, ChevronDown } from "lucide-react";

import { stripRead } from "@shared/stripRead";
import AsOfNote from "@/components/AsOfNote";
import { useAiCard } from "@/components/AiContext";
import { etTimeLabel } from "@shared/etTime";
type Tier = "bullish" | "bearish" | "neutral" | "warning";

export interface HeadlineResponse {
  regime: "vol_expansion" | "gamma_squeeze" | "pinning" | "mean_reversion" | "trend_continuation" | "neutral" | "unavailable";
  headline: string;
  confidence: "high" | "medium" | "low";
  tier: Tier;
  asOf: number;
  inputs: {
    vix9d: number | null;
    vix: number | null;
    vix3m: number | null;
    vvix: number | null;
    vixChangePct: number | null;
    termSlope: number | null;
    termState: string;
    netGex: number;
    totalAbsGex: number;
    gexShare: number;
    gexRegime: string;
    gexTrend: string;
    gexTrendPct: number | null;
    spot: number | null;
    weightMode: string;
  };
}

const TIER_STYLES: Record<Tier, { bar: string; text: string; icon: string; label: string }> = {
  bullish:  { bar: "bg-emerald-500/15 border-emerald-500/40", text: "text-emerald-300", icon: "text-emerald-400", label: "text-emerald-400" },
  bearish:  { bar: "bg-rose-500/15 border-rose-500/40",        text: "text-rose-200",     icon: "text-rose-400",     label: "text-rose-400" },
  warning:  { bar: "bg-amber-500/15 border-amber-500/40",      text: "text-amber-200",    icon: "text-amber-400",    label: "text-amber-400" },
  neutral:  { bar: "bg-slate-500/10 border-slate-500/30",      text: "text-slate-200",    icon: "text-slate-400",    label: "text-slate-400" },
};

function IconForTier({ tier, regime }: { tier: Tier; regime: string }) {
  if (tier === "warning") return <AlertTriangle className="h-4 w-4" strokeWidth={2.5} />;
  if (regime === "gamma_squeeze" || tier === "bullish") return <TrendingUp className="h-4 w-4" strokeWidth={2.5} />;
  if (regime === "vol_expansion" || tier === "bearish") return <TrendingDown className="h-4 w-4" strokeWidth={2.5} />;
  return <Activity className="h-4 w-4" strokeWidth={2.5} />;
}

export default function RegimeHeadline() {
  // On a phone the strip is one line (label and read time); a tap opens the sentence and the two facts.
  const [open, setOpen] = useState(false);
  const { data, isLoading, isError } = useQuery<HeadlineResponse>({
    queryKey: ["/api/regime/headline"],
    refetchInterval: 60_000, // refresh every minute
    staleTime: 30_000,
  });

  // Copy for AI (straight alpha, owner 2026-12-08): the label, the sentence and the facts behind the tap.
  const read0 = data ? stripRead(data.regime, data.inputs) : null;
  useAiCard(read0 && data ? {
    id: "shell-regime-headline", order: 1, title: "Market state strip (above every tab)",
    read: read0.label, readAt: etTimeLabel(data.asOf) || null,
    figures: data.inputs.vix != null ? [{ label: "VIX", value: data.inputs.vix.toFixed(1) }] : [],
    details: [read0.sentence, ...read0.facts, read0.rule].filter((x): x is string => !!x),
  } : null);

  if (isLoading) {
    return (
      <div className="bc-glass-strip border-b border-border px-4 py-2 text-xs font-mono text-muted-foreground" data-testid="regime-headline-loading">
        loading regime read…
      </div>
    );
  }
  if (isError || !data) {
    return (
      <div className="bc-glass-strip border-b border-border px-4 py-2 text-xs font-mono text-muted-foreground" data-testid="regime-headline-error">
        regime read unavailable
      </div>
    );
  }

  const style = TIER_STYLES[data.tier];
  // Plain words from the same inputs (shared/stripRead.ts): a label, one sentence, two facts.
  const read = stripRead(data.regime, data.inputs);

  return (
    <div
      // Pinned under the header only on a tall screen. On a laptop or phone it took a tenth of the height for
      // good (owner, 2026-12-06); there it scrolls away with the page.
      // Solid behind the tint (owner, 2026-12-07, on a tall iPhone where it does pin): it was a 15% tint over
      // a 40% backdrop, so the page's text read through it and was cut mid-line under it.
      // Liquid glass (2026-12-07): the strip is glass like the header. It never drops under 82% of the page colour
      // and what passes under it is blurred, so no line of the page can be read through it (shared/glass.ts).
      className="z-[9] bc-glass [@media(min-height:900px)]:sticky [@media(min-height:900px)]:top-[57px]"
      data-testid="regime-headline"
    >
      <div className={`border-b ${style.bar}`}>
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-4 gap-y-1 px-3 py-1.5 sm:px-4 sm:py-2 md:px-8 xl:px-10 3xl:max-w-[1920px] 4xl:max-w-[2480px]">
          <div className={`flex min-w-0 items-center gap-1.5 ${style.icon}`} title={read.rule}>
            <IconForTier tier={data.tier} regime={data.regime} />
            <span className={`text-sm font-semibold ${style.label}`} data-testid="regime-label">
              {read.label}
            </span>
          </div>
          {/* Straight alpha (owner, 2026-12-08): the label, the VIX and the read time on the one line at every width;
              the sentence and the two facts open on the tap. */}
          {data.inputs.vix != null && <span className="font-mono text-xs tabular-nums text-muted-foreground" data-testid="regime-headline-vix">VIX {data.inputs.vix.toFixed(1)}</span>}
          <div className="ml-auto flex items-center gap-2">
            <AsOfNote asOf={data.asOf} />
            <button
              type="button"
              data-tap-exempt
              onClick={() => setOpen((v) => !v)}
              data-ws-fold="" aria-expanded={open}
              aria-controls="regime-headline-more"
              className="inline-flex min-h-[36px] min-w-[44px] items-center justify-center gap-0.5 rounded border border-border/60 px-1.5 text-[11px] text-muted-foreground"
              data-testid="regime-headline-toggle"
            >
              {open ? "Hide details" : "Details"}
              <ChevronDown className={`h-3 w-3 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
            </button>
          </div>
          {open && <div id="regime-headline-more" className="flex min-w-0 basis-full flex-wrap items-center gap-x-4 gap-y-1">
            <div className={`min-w-0 flex-1 basis-full whitespace-normal break-words text-sm md:basis-0 ${style.text}`} data-testid="regime-headline-text" title={read.rule}>
              {read.sentence}
            </div>
            <div className="flex basis-full flex-wrap items-center gap-x-4 gap-y-0.5 text-xs text-muted-foreground" data-testid="regime-headline-meta">
              {read.facts.map((f) => <span key={f}>{f}</span>)}
              <AsOfNote asOf={data.asOf} className="hidden sm:inline" testId="as-of-note-wide" />
            </div>
          </div>}
        </div>
      </div>
    </div>
  );
}
