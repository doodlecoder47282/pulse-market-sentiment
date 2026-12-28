// RegimeChip.tsx
// The regime read on the other tabs, short: "Rotation: risk-off −3.4σ (early)" or "Rotation: none clear". Its words and
// its rule are the Regime tab's headline's own (shared/rotation.ts), so the two never disagree.
// so traders never lose macro context when on Signals / Models / Trade Desk.
//
// Reads /api/regime (4w window) — TanStack Query dedupes the call across tabs.

import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Activity } from "lucide-react";
import { useAiCard } from "@/components/AiContext";
import { axisRead, axisWord, namedAxes, rotationChipText, sigmaText, SIGMA_BASIS, STAGE_WORD, type RotationAxisRead, type RotationStage } from "@shared/rotation";
import { readAtChip, readAtText } from "@shared/signalsCompact";

type AxisSummary = RotationAxisRead & { label: string; conviction: number; narrative: string };
interface RegimeResp {
  capturedAt: number;
  window: string;
  headline: string;
  narrative: string;
  axes: AxisSummary[];
  dataState?: "ok" | "partial" | "unavailable";
}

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
  const measured = data?.axes?.filter(axisRead) ?? [];
  // The headline's first axis: one that passes the corrected test, never the largest of four chance moves.
  const top = namedAxes(data?.axes)[0];
  const unavailable = !data || data.dataState === "unavailable" || !measured.length;
  const dirCopy = top ? axisWord(top.axis, top.direction) : "";
  // "partial": some axes lack readings, so the top axis is a partial read, not a confident one. Muted, and said.
  const partial = data?.dataState === "partial";
  const chipText = rotationChipText(data?.axes, data?.dataState);
  const readAt = data?.capturedAt ? readAtChip(data.capturedAt) : "";
  useAiCard(data && data.axes?.length ? {
    id: `rotation-chip${origin ? `-${origin}` : ""}`, order: 80, title: "Rotation chip (sector and style rotation, 4-week window)",
    read: chipText,
    readAt: readAtText(data.capturedAt),
    states: data.dataState && data.dataState !== "ok" ? [data.dataState] : [],
    figures: measured.map((a) => ({ label: a.label, value: a.direction !== 0 && a.lead ? `${axisWord(a.axis, a.direction)}, ${a.lead.label} ${sigmaText(a.lead.z, 2)} (${STAGE_WORD[a.stage as RotationStage] ?? a.stage})` : "no clear rotation" })),
    details: [`Regime tab headline: ${data.headline}`, `A rotation is named only when a pair passes the test corrected for every reading looked at. ${SIGMA_BASIS}`, ...measured.map((a) => a.narrative)],
  } : null);
  if (!data || !data.axes?.length) return null;
  const testId = `regime-chip${origin ? `-${origin}` : ""}`;
  const chipBase = "inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px]";
  const time = showTime && readAt ? <span className="text-[11px] text-muted-foreground" data-testid={`${testId}-read-at`}>{readAt}</span> : null;

  if (unavailable || !top) {
    return (
      <>
        <span
          className={`${chipBase} border-border/40 bg-muted/30 text-muted-foreground`}
          data-testid={testId}
          title={`${unavailable ? "Sector rotation read unavailable: no price history from Schwab" : "No axis passes the corrected test"}${readAt ? ` · ${readAt}` : ""}`}
        >
          <Activity className="h-2.5 w-2.5" />
          {chipText}
        </span>
        {time}
      </>
    );
  }

  const tone =
    partial
      ? "border-border/40 bg-muted/30 text-muted-foreground"
      : top.direction === 1
        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
        : top.direction === -1
          ? "border-rose-500/40 bg-rose-500/10 text-rose-300"
          : "border-border/40 bg-muted/30 text-muted-foreground";

  return (
    <>
      <span
        className={`${chipBase} ${tone}`}
        data-testid={testId}
        title={`${top.label}: ${dirCopy} · ${top.lead!.label} ${sigmaText(top.lead!.z, 2)}${partial ? " · partial: some axes have no readings" : ""} · ${SIGMA_BASIS} · ${data.headline}${readAt ? ` · ${readAt}` : ""}`}
      >
        <Activity className="h-2.5 w-2.5" />
        {chipText}
      </span>
      {time}
    </>
  );
}
