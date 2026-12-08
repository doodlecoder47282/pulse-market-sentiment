// RegimeChip.tsx
// Compact cross-tab regime context chip.
// Displays the highest-conviction axis in plain words with its z-score (e.g. "Rotation: risk-off −0.7σ (early)").
// The clean-screen audit (2026-12-08, item 2.3) added the stage and the plain wording; the z-score stays on the
// chip, and its title and the tab's Copy for AI text say what it is.
// so traders never lose macro context when on Signals / Models / Trade Desk.
//
// Reads /api/regime (4w window) — TanStack Query dedupes the call across tabs.

import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Activity } from "lucide-react";
import { useAiCard } from "@/components/AiContext";
import { readAtChip, readAtText } from "@shared/signalsCompact";

interface AxisSummary {
  axis: "risk" | "growth" | "cyclical" | "size";
  label: string;
  compositeZ: number;
  direction: 1 | -1 | 0;
  stage: string;
  conviction: number;
  narrative: string;
  readings?: unknown[];
}
interface RegimeResp {
  capturedAt: number;
  window: string;
  headline: string;
  narrative: string;
  axes: AxisSummary[];
  dataState?: "ok" | "partial" | "unavailable";
}

const POS_COPY: Record<AxisSummary["axis"], string> = {
  risk: "risk-on",
  growth: "growth-led",
  cyclical: "cyclical-led",
  size: "small-cap-led",
};
const NEG_COPY: Record<AxisSummary["axis"], string> = {
  risk: "risk-off",
  growth: "value-led",
  cyclical: "defensive-led",
  size: "large-cap-led",
};

export function RegimeChip({ origin, showTime = false }: { origin?: string; /** Show the read time beside the chip. */ showTime?: boolean }) {
  const { data } = useQuery<RegimeResp>({
    queryKey: ["/api/regime", "w4"],
    queryFn: async () => {
      const r = await apiRequest("GET", "/api/regime?window=w4");
      return r.json();
    },
    refetchInterval: 5 * 60_000,
    staleTime: 4 * 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });

  // One reading for the chip, its read time and the Copy for AI text, so the three always say the same
  // (review of #351: the AI text had read the regime headline while the chip read the top axis).
  // This is the sector/style ROTATION read, distinct from the dealer-gamma regime in the banner, so it is
  // labelled "Rotation". Axes without readings are missing data and never count as balanced.
  const measured = data?.axes?.filter((a) => !Array.isArray(a.readings) || a.readings.length > 0) ?? [];
  // Pick axis with strongest |compositeZ|
  const top = [...measured].sort((a, b) => Math.abs(b.compositeZ) - Math.abs(a.compositeZ))[0];
  const unavailable = !data || data.dataState === "unavailable" || !measured.length;
  const balanced = !unavailable && (!top || Math.abs(top.compositeZ) < 0.5);
  const dirCopy = top ? (top.direction === 1 ? POS_COPY[top.axis] : top.direction === -1 ? NEG_COPY[top.axis] : "neutral") : "";
  // "partial": some axes lack readings, so the top axis is a partial read, not a confident one. Muted, and said.
  const partial = data?.dataState === "partial";
  const chipText = unavailable ? "Rotation: unavailable" : balanced ? "Rotation: balanced" : `Rotation: ${dirCopy} ${top!.compositeZ < 0 ? "−" : "+"}${Math.abs(top!.compositeZ).toFixed(1)}σ (${top!.stage}${partial ? ", partial" : ""})`;
  const readAt = data?.capturedAt ? readAtChip(data.capturedAt) : "";
  useAiCard(data && data.axes?.length ? {
    id: `rotation-chip${origin ? `-${origin}` : ""}`, order: 80, title: "Rotation chip (sector and style rotation, 4-week window)",
    read: chipText,
    readAt: readAtText(data.capturedAt),
    states: data.dataState && data.dataState !== "ok" ? [data.dataState] : [],
    figures: measured.map((a) => ({ label: a.label, value: `z ${a.compositeZ > 0 ? "+" : ""}${a.compositeZ.toFixed(2)} (${a.stage})` })),
    details: [`Regime tab headline: ${data.headline}`, "z is the axis's composite z-score against its own history (Regime tab); under 0.5 either way the chip reads balanced. Each axis's narrative and conviction are on the Regime tab.", ...measured.map((a) => a.narrative)],
  } : null);
  if (!data || !data.axes?.length) return null;
  const testId = `regime-chip${origin ? `-${origin}` : ""}`;
  const chipBase = "inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px]";
  const time = showTime && readAt ? <span className="text-[11px] text-muted-foreground" data-testid={`${testId}-read-at`}>{readAt}</span> : null;

  if (unavailable || balanced) {
    return (
      <>
        <span
          className={`${chipBase} border-border/40 bg-muted/30 text-muted-foreground`}
          data-testid={testId}
          title={`${unavailable ? "Sector rotation read unavailable: no price history from Schwab" : "Sector rotation balanced: no dominant axis"}${readAt ? ` · ${readAt}` : ""}`}
        >
          <Activity className="h-2.5 w-2.5" />
          {chipText}
        </span>
        {time}
      </>
    );
  }

  const sign = top!.compositeZ > 0 ? "+" : "";
  const tone =
    partial
      ? "border-border/40 bg-muted/30 text-muted-foreground"
      : top!.direction === 1
        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
        : top!.direction === -1
          ? "border-rose-500/40 bg-rose-500/10 text-rose-300"
          : "border-border/40 bg-muted/30 text-muted-foreground";

  return (
    <>
      <span
        className={`${chipBase} ${tone}`}
        data-testid={testId}
        title={`${top!.label} ${dirCopy} · z=${sign}${top!.compositeZ.toFixed(2)} · ${top!.stage} stage${partial ? " · partial: some axes have no readings" : ""} · σ is the axis's composite z-score against its own history · ${data.headline}${readAt ? ` · ${readAt}` : ""}`}
      >
        <Activity className="h-2.5 w-2.5" />
        {chipText}
      </span>
      {time}
    </>
  );
}
