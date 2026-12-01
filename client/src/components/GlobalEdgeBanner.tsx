/**
 * GlobalEdgeBanner — sticky alert strip rendered above tab content.
 *
 * Surfaces the highest-leverage state changes that traders should never miss:
 *   • the 9-day fear gauge above the 30-day one
 *   • VVIX above 120
 *   • SPY within 0.3% of its turning point
 *
 * Each alert has its own dismiss-this-session state. Reads only from
 * data already fetched elsewhere. The former Kp (geomagnetic) alert was
 * removed: Cosmos output is context, never an alert or trade instruction
 * (review finding 5.3), and the Cosmos "sky" endpoint it called did not exist.
 *
 * No emojis. No localStorage. Touch friendly (≥44px tap targets).
 */
import { useState, useMemo } from "react";
import { AlertTriangle, X, Zap, Activity } from "lucide-react";
import { cn } from "@/lib/utils";
import { edgeAlerts } from "@shared/edgeAlerts";

interface Props {
  vix?: number | null;
  vix9d?: number | null;
  vvix?: number | null;
  ratio9dOver30d?: number | null;
  /** SPY price, on the same scale as the turning point. */
  spot?: number | null;
  /** The SPY chain's turning point (where the model's net gamma changes sign). */
  zeroGamma?: number | null;
}

const ICONS: Record<string, React.ReactNode> = {
  "vix9d-inversion": <AlertTriangle className="h-4 w-4" />,
  "vvix-spike": <Activity className="h-4 w-4" />,
  "gex-flip": <Zap className="h-4 w-4" />,
};

export default function GlobalEdgeBanner({
  vix,
  vix9d,
  vvix,
  ratio9dOver30d,
  spot,
  zeroGamma,
}: Props) {
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());

  // Rules and wording live in shared/edgeAlerts.ts (tested).
  const alerts = useMemo(
    () => edgeAlerts({ vix, vix9d, vvix, ratio9dOver30d, spot, zeroGamma })
      .filter((a) => !dismissed.has(a.id))
      .map((a) => ({ ...a, icon: ICONS[a.id] })),
    [vix, vix9d, vvix, ratio9dOver30d, spot, zeroGamma, dismissed],
  );

  if (alerts.length === 0) return null;

  return (
    <div className="space-y-2" data-testid="global-edge-banner">
      {alerts.map((a) => (
        <div
          key={a.id}
          data-testid={`alert-${a.id}`}
          className={cn(
            "flex items-start gap-3 rounded-md border px-3 py-2 text-sm",
            a.tone === "red" && "border-red-500/50 bg-red-500/10 text-red-200",
            a.tone === "amber" && "border-amber-500/50 bg-amber-500/10 text-amber-200"
          )}
        >
          <div className="flex-shrink-0 pt-0.5">{a.icon}</div>
          <div className="min-w-0 flex-1">
            <div className="font-semibold">{a.title}</div>
            <div className="mt-0.5 text-[12px] opacity-90 leading-snug">{a.body}</div>
          </div>
          <button
            type="button"
            onClick={() => setDismissed((s) => new Set(s).add(a.id))}
            className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-md opacity-60 transition hover:bg-black/20 hover:opacity-100 sm:h-8 sm:w-8"
            aria-label={`Dismiss ${a.title}`}
            data-testid={`alert-dismiss-${a.id}`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
