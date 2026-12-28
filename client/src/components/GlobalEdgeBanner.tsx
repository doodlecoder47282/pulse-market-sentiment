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
 *
 * Straight alpha (owner, 2026-12-08): each alert is its title, as a chip, with the body in its one Details
 * (shared/edgeAlerts.ts, word for word). `omit` leaves an alert out where another card on the tab already says it:
 * the Trade Desk leaves out the SPY turning-point alert, because its SPY gamma map shows the same zero-gamma level.
 * Signals keeps it (review of #351): the Today card's turning point is the SPX nearest expiry's, and the SPY one,
 * expiries to 45 days, is shown nowhere else there.
 */
import { useState, useMemo } from "react";
import { AlertTriangle, X, Zap, Activity } from "lucide-react";
import { cn } from "@/lib/utils";
import { edgeAlerts } from "@shared/edgeAlerts";
import CardDetails from "@/components/CardDetails";
import PhoneFold from "@/components/PhoneFold";

interface Props {
  vix?: number | null;
  vix9d?: number | null;
  vvix?: number | null;
  ratio9dOver30d?: number | null;
  /** SPY price, on the same scale as the turning point. */
  spot?: number | null;
  /** The SPY chain's turning point (where the model's net gamma changes sign). */
  zeroGamma?: number | null;
  /** Alerts this mount leaves out (another card on the tab already says it). */
  omit?: string[];
  /** On a phone, one line that opens the alerts (Models: they stood over the chart). */
  phoneFold?: boolean;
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
  omit,
  phoneFold = false,
}: Props) {
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());

  // Rules and wording live in shared/edgeAlerts.ts (tested).
  const alerts = useMemo(
    () => edgeAlerts({ vix, vix9d, vvix, ratio9dOver30d, spot, zeroGamma })
      .filter((a) => !dismissed.has(a.id) && !(omit ?? []).includes(a.id))
      .map((a) => ({ ...a, icon: ICONS[a.id] })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [vix, vix9d, vvix, ratio9dOver30d, spot, zeroGamma, dismissed, (omit ?? []).join(",")],
  );

  if (alerts.length === 0) return null;

  const list = (
    <div className="space-y-2" data-testid="global-edge-banner">
      {alerts.map((a) => (
        <div
          key={a.id}
          data-testid={`alert-${a.id}`}
          data-card={`edge-${a.id}`}
          className={cn(
            "flex items-start gap-2 rounded-md border px-3 py-1.5 text-sm",
            a.tone === "red" && "border-red-500/50 bg-red-500/10 text-red-200",
            a.tone === "amber" && "border-amber-500/50 bg-amber-500/10 text-amber-200"
          )}
        >
          <div className="flex-shrink-0 pt-0.5">{a.icon}</div>
          <div className="min-w-0 flex-1">
            <div className="font-semibold leading-snug" data-testid={`alert-title-${a.id}`}>{a.title}</div>
            <CardDetails id={`edge-${a.id}`} className="mt-1 border-current/20" lines={[a.body]} ai={{ title: `Alert: ${a.title}`, order: 90, read: a.title, states: [a.id === "gex-flip" ? "SPY chain, expiries to 45 days" : "hand-set line, no record"] }} />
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
  if (!phoneFold) return list;
  return (
    <PhoneFold id="alerts" bodyClassName="pt-2"
      icon={<AlertTriangle className={`h-4 w-4 shrink-0 ${alerts.some((a) => a.tone === "red") ? "text-red-300" : "text-amber-300"}`} aria-hidden="true" />}
      title={<span className={alerts.some((a) => a.tone === "red") ? "text-red-200" : "text-amber-200"}>{alerts[0].title}</span>}
      hint={alerts.length > 2 ? `and ${alerts.length - 1} more alerts` : alerts[1]?.title}>
      {list}
    </PhoneFold>
  );
}
