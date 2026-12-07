/**
 * GlassBackdrop.tsx
 *
 * Liquid glass: the slow colour pools behind every tab. One fixed layer behind the app (it takes no taps and
 * is hidden from screen readers). The colours follow the read the strip above every tab already makes
 * (/api/regime/headline, the same cached query as RegimeHeadline, which does the polling, so no extra request):
 * ember and amber when the model has dealer hedging leaning with moves (bigger swings), deep blue and teal when
 * it leans against them (calmer), the warm colours at half strength when that side was not read. Colours and
 * strengths come from shared/glass.ts, where the test that proves the text contrast reads them.
 *
 * Each pool is a 128 x 128 px canvas, drawn once per mood and stretched over the screen by CSS: the texture is
 * 64 KB whatever the screen size or pixel ratio, and the compositor does the stretching. Only transform is
 * animated (index.css). The drift stops while the tab is hidden and while anything is being scrolled (resuming
 * 400 ms after the scroll stops), and is off for anyone who asked for reduced motion. Not rendered at Solid
 * (index.css hides it there).
 */
import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { BACKDROP_POOLS, BACKDROP_POOL_PX, glassMood } from "@shared/glass";
import { useTheme } from "@/components/ThemeContext";

const POOL_CLASS = ["a", "b", "c"] as const;
/** How long after the last scroll event the drift resumes. */
export const SCROLL_RESUME_MS = 400;

export default function GlassBackdrop() {
  const { theme } = useTheme();
  const { data } = useQuery<{ inputs?: { gexRegime?: string | null } }>({
    queryKey: ["/api/regime/headline"],
    staleTime: 30_000,
  });
  const mood = glassMood(data?.inputs?.gexRegime);

  // The drift stops while the tab is hidden, and while the page (or any panel in it) is being scrolled: each frame of
  // drift repaints the pools, and the blur under the header, the strip and the tab bar has to be redrawn over them;
  // during a scroll that blur is already being redrawn for the content. It resumes SCROLL_RESUME_MS after the last
  // scroll event. The attribute is set on the element directly, so a scroll never re-renders the component.
  const root = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    let hidden = document.visibilityState === "hidden";
    let scrolling = false;
    let timer: number | undefined;
    const apply = () => { root.current?.setAttribute("data-paused", hidden || scrolling ? "true" : "false"); };
    const onVis = () => { hidden = document.visibilityState === "hidden"; apply(); };
    const onScroll = () => {
      if (!scrolling) { scrolling = true; apply(); }
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { scrolling = false; apply(); }, SCROLL_RESUME_MS);
    };
    apply();
    document.addEventListener("visibilitychange", onVis);
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVis);
      document.removeEventListener("scroll", onScroll, { capture: true });
    };
  }, []);

  const pools = BACKDROP_POOLS[theme][mood];
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);
  // A soft disc: the full colour out to 30% of the radius, then fading to nothing at the edge.
  useEffect(() => {
    pools.forEach((p, i) => {
      const c = canvases.current[i];
      const ctx = c?.getContext("2d");
      if (!c || !ctx) return;
      const r = BACKDROP_POOL_PX / 2;
      const [red, green, blue] = p.color;
      const g = ctx.createRadialGradient(r, r, 0, r, r, r);
      g.addColorStop(0, `rgba(${red}, ${green}, ${blue}, 1)`);
      g.addColorStop(0.3, `rgba(${red}, ${green}, ${blue}, 1)`);
      g.addColorStop(1, `rgba(${red}, ${green}, ${blue}, 0)`);
      ctx.clearRect(0, 0, BACKDROP_POOL_PX, BACKDROP_POOL_PX);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, BACKDROP_POOL_PX, BACKDROP_POOL_PX);
    });
  }, [pools]);

  return (
    <div ref={root} className="bc-backdrop" aria-hidden="true" data-testid="glass-backdrop" data-mood={mood} data-paused="false">
      {pools.map((p, i) => (
        <canvas
          key={POOL_CLASS[i]}
          ref={(el) => { canvases.current[i] = el; }}
          width={BACKDROP_POOL_PX}
          height={BACKDROP_POOL_PX}
          className={`bc-backdrop-pool bc-backdrop-pool--${POOL_CLASS[i]}`}
          style={{ opacity: p.opacity }}
        />
      ))}
    </div>
  );
}
