/**
 * GlassBackdrop.tsx
 *
 * Liquid glass: the slow colour pools behind every tab. One fixed layer behind the app (it takes no taps and
 * is hidden from screen readers). The colours follow the read the strip above every tab already makes
 * (/api/regime/headline, the same cached query as RegimeHeadline, which does the polling, so no extra request): amber and ember when
 * the model has dealer hedging leaning with moves (bigger swings), blue and teal when it leans against them
 * (calmer), a dimmer amber when that side was not read. Colours and strengths come from shared/glass.ts,
 * where the test that proves the text contrast reads them.
 *
 * Only transform is animated (index.css). The drift stops while the tab is hidden, and is off for anyone who
 * asked for reduced motion.
 */
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BACKDROP_POOLS, glassMood, rgbCss } from "@shared/glass";
import { useTheme } from "@/components/ThemeContext";

const POOL_CLASS = ["a", "b", "c"] as const;

export default function GlassBackdrop() {
  const { theme } = useTheme();
  const { data } = useQuery<{ inputs?: { gexRegime?: string | null } }>({
    queryKey: ["/api/regime/headline"],
    staleTime: 30_000,
  });
  const mood = glassMood(data?.inputs?.gexRegime);

  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const onVis = () => setPaused(document.visibilityState === "hidden");
    onVis();
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  const pools = BACKDROP_POOLS[theme][mood];
  return (
    <div className="bc-backdrop" aria-hidden="true" data-testid="glass-backdrop" data-mood={mood} data-paused={paused ? "true" : "false"}>
      {pools.map((p, i) => (
        <div
          key={POOL_CLASS[i]}
          className={`bc-backdrop-pool bc-backdrop-pool--${POOL_CLASS[i]}`}
          style={{ backgroundColor: rgbCss(p.color), opacity: p.opacity }}
        />
      ))}
    </div>
  );
}
