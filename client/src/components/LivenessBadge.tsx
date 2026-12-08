/**
 * LivenessBadge.tsx — shared source of truth for "is this data actually live?"
 *
 * The whole dashboard has one nasty quirk: when Schwab is disconnected the
 * server still answers 200 with null/zero bodies, so every component's
 * `isError` guard misses and panels render confidently-wrong data under a
 * hardcoded green "LIVE" tag. This pill is the one place that knows the truth.
 *
 * It reads /api/schwab/status (deduped by React Query across every mount) and
 * cross-references the actual value we're about to show, then resolves to:
 *   LIVE    — Schwab connected + we have a value (and the server did not flag it stale)
 *   CONTEXT — non-market context feed that does not need Schwab (FRED, COT, news)
 *   STALE   — value present but Schwab is down, or the server flagged the
 *             payload stale (re-served after a failed refresh, within max age)
 *   OFFLINE — no value (null / undefined / non-finite)
 * Market data is Schwab only (no CBOE or delayed fallback).
 */
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";

interface SchwabStatus {
  connected: boolean;
  needsReauth: boolean;
  /** Demo edition: simulated sample data. */
  demo?: boolean;
}

type LivenessState = "LIVE" | "CONTEXT" | "STALE" | "CLOSED" | "OFFLINE";

const STATE_STYLE: Record<LivenessState, { dot: string; text: string; label: string; pulse: boolean }> = {
  LIVE:    { dot: "bg-emerald-400", text: "text-emerald-400", label: "live",    pulse: true },
  CONTEXT: { dot: "bg-sky-400",     text: "text-sky-400",     label: "context", pulse: false },
  STALE:   { dot: "bg-amber-400",   text: "text-amber-400",   label: "stale",   pulse: false },
  // Market closed, settled last-session payload: readable and dated, not live and not stale.
  CLOSED:  { dot: "bg-sky-400",     text: "text-sky-300",     label: "closed",  pulse: false },
  OFFLINE: { dot: "bg-zinc-500",    text: "text-zinc-400",    label: "offline", pulse: false },
};

// A value is "usable" if it's present and finite. An observed 0 is a value:
// failed collection now arrives as null / dataState "unavailable", not 0.
function hasUsableValue(value: unknown): boolean {
  if (value == null) return false;
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value === "string") return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

export interface LivenessBadgeProps {
  /** Short feed name shown on the pill, e.g. "flow", "quotes", "options". */
  feedName: string;
  /** The actual data we're rendering — drives OFFLINE detection. */
  value?: unknown;
  /** Whether this feed normally needs a live Schwab connection. Default true. */
  requiresSchwab?: boolean;
  /** Optional pre-fetched status if the parent already has it. */
  status?: SchwabStatus;
  /** Server stale flag for this payload (e.g. chainStale): forces STALE. */
  stale?: boolean | null;
  /** Server last-session flag (market closed; settled copy): shows CLOSED, never LIVE. */
  lastSession?: boolean | null;
  /** When Schwab produced the data (epoch ms); shown in the tooltip as an age. */
  asOfMs?: number | null;
  className?: string;
}

/**
 * The badge's state and the word it shows, for a caller that must write the same word elsewhere (the Heatseeker
 * header's "Copy for AI" states). One computation for the pill and for that text.
 */
export function useLiveness({
  value,
  requiresSchwab = true,
  status: statusProp,
  stale,
  lastSession,
}: Pick<LivenessBadgeProps, "value" | "requiresSchwab" | "status" | "stale" | "lastSession">): { state: LivenessState; label: string; status: SchwabStatus | undefined } {
  const { data: fetched } = useQuery<SchwabStatus>({
    queryKey: ["/api/schwab/status"],
    queryFn: async () => {
      const r = await apiRequest("GET", "/api/schwab/status");
      return r.json();
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
    // Skip the fetch entirely when the parent handed us status.
    enabled: statusProp == null,
  });

  const status = statusProp ?? fetched;
  const schwabLive = !!status && status.connected && !status.needsReauth;
  const usable = hasUsableValue(value);

  const state: LivenessState = !usable
    ? "OFFLINE"
    : !requiresSchwab
      ? "CONTEXT"
      : stale
        ? "STALE"
        : lastSession
          ? "CLOSED"
          : schwabLive
            ? "LIVE"
            : "STALE";
  // Demo edition: "connected" to the simulated market, so LIVE reads SAMPLE.
  const label = status?.demo && state === "LIVE" ? "SAMPLE" : STATE_STYLE[state].label;
  return { state, label, status };
}

export default function LivenessBadge({
  feedName,
  value,
  requiresSchwab = true,
  status: statusProp,
  stale,
  lastSession,
  asOfMs,
  className,
}: LivenessBadgeProps) {
  const { state, label } = useLiveness({ value, requiresSchwab, status: statusProp, stale, lastSession });
  const ageSec = asOfMs != null && Number.isFinite(asOfMs) ? Math.max(0, Math.round((Date.now() - asOfMs) / 1000)) : null;

  const s = STATE_STYLE[state];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border border-current/30 px-1.5 py-0.5 text-[11px] font-medium ${s.text} ${className ?? ""}`}
      data-testid={`liveness-${feedName}`}
      title={`${feedName} · ${label}${ageSec != null ? ` · data ${ageSec < 120 ? `${ageSec}s` : `${Math.round(ageSec / 60)}m`} old` : ""}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${s.dot} ${s.pulse ? "animate-pulse" : ""}`}
        aria-hidden
      />
      {label}
    </span>
  );
}
