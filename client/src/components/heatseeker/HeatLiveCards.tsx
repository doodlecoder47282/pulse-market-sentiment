// client/src/components/heatseeker/HeatLiveCards.tsx
//
// Three of the Heatseeker tab's registered cards (HMDI-3 part 4, docs/HMDI_FRAMEWORK.md section 4), the ones that are
// components of their own, as the tab drew them before the split:
//   depth-skew-flow   Depth · Skew · Flow: on the tab it shows the tab's ticker and expiry and reuses the tab's map
//                     reply (its observer on the same key does not poll); off the tab, the panel it always was
//   odte-tracker      the live 0DTE tracker
//   odte-forward      the path to the close (the 0DTE Wiener map), in its "More detail" section on the tab
// On the tab the first two sit in one section while they are next to each other (Heatseeker.tsx HeatSection): closed,
// neither is mounted, so neither polls. A card hidden or collapsed in Customize is not mounted either.
import { Suspense, lazy, memo } from "react";
import ErrorBoundary from "@/components/ErrorBoundary";
import { PanelSkeleton } from "@/components/ui/panel-skeleton";
import { QuickDetailsFrame, useQuickOpen } from "@/components/QuickDetails";
import DepthSkewFlow from "@/components/DepthSkewFlow";
import LiveOdteTracker from "@/components/LiveOdteTracker";
import { useHeatMaybe, useHeatWhole } from "./heatData";

const OdteForward = lazy(() => import("@/components/OdteForward"));
// The tracker takes no props and reads on its own: the tab's map polls (every 5 s in the session) do not draw it again.
const Tracker = memo(LiveOdteTracker);

/** Depth · Skew · Flow: 3 synchronized real-time views. */
export function HeatDsfCard() {
  const h = useHeatMaybe();
  if (!h?.whole) return <DepthSkewFlow />;
  if (!h.map || !h.sections.live.open) return null;
  const { symbol, dsfExpiry, data } = h.map;
  // Same query key as the tab's own map query when the expiry asked for is the one shown: then only the tab polls it.
  return <DepthSkewFlow symbol={symbol} expiry={dsfExpiry} parentPolls={dsfExpiry === (data.requestedExpiry ?? null)} />;
}

/** The live 0DTE tracker. */
export function HeatTrackerCard() {
  const h = useHeatMaybe();
  if (h?.whole && (!h.shows("odte-tracker") || !h.sections.live.open)) return null;
  return <Tracker />;
}

function ForwardSection() {
  const { open, toggle } = useQuickOpen("heat-forward", true);
  // 24 px under the card before it, as the tab always had (the stack's own gap is 20 px).
  return (
    <QuickDetailsFrame id="heat-forward" label="path to the close" open={open} toggle={toggle} className="!mt-6">
      {open && (
        <ErrorBoundary compact label="OdteForward">
          <Suspense fallback={<PanelSkeleton variant="chart" />}>
            <OdteForward />
          </Suspense>
        </ErrorBoundary>
      )}
    </QuickDetailsFrame>
  );
}

/** The path to the close: one tap below the strike map on the tab (the Signals links that promise it open it). */
export function HeatForwardCard() {
  // Only whether it is on the tab: it does not follow the map's reads, so a map poll does not draw the path again.
  const whole = useHeatWhole();
  if (whole) return <ForwardSection />;
  return (
    <ErrorBoundary compact label="OdteForward">
      <Suspense fallback={<PanelSkeleton variant="chart" />}>
        <OdteForward />
      </Suspense>
    </ErrorBoundary>
  );
}
