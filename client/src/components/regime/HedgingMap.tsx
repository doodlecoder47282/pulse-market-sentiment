/**
 * HedgingMap.tsx: the dealer hedging map (ThermalHeatmap.tsx, unchanged) with its codes in plain words under it, closed
 * until tapped (shared/greekPlain.ts; owner's list R5: "GEX, Vomma, Zomma, 2.5D, per-date").
 */
import ThermalHeatmap from "@/components/ThermalHeatmap";
import CardDetails from "@/components/CardDetails";
import { HEDGING_MAP_WORDS } from "@shared/greekPlain";

export default function HedgingMap() {
  return (
    <div>
      <ThermalHeatmap />
      <div data-card="regime-map-words" className="px-4 pt-1" data-testid="hedging-map-words">
        <CardDetails id="regime-map-words" label="What GEX, Vanna and the rest mean" lines={[...HEDGING_MAP_WORDS]}
          ai={{ title: "What the hedging map's codes mean", order: 41, read: "The words behind the codes on the thermal dealer exposure map: GEX, Vanna, Charm, Vomma, Zomma and the map's views.", readAt: null, states: [] }} />
      </div>
    </div>
  );
}
