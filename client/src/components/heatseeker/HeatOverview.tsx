// client/src/components/heatseeker/HeatOverview.tsx
//
// Every strike of the Greek heatmap at once, small, beside the box the full rows scroll in (master list H7). One canvas,
// drawn again only when the rows, their scale or the price change; scrolling moves the frame by a transform and draws
// nothing, and no scroll goes through React. The rules are in shared/heatOverview.ts.
import { memo, useEffect, useRef, useState, type MouseEvent as RMouseEvent, type PointerEvent as RPointerEvent, type RefObject } from "react";
import { overviewBars, overviewPriceY, overviewScrollTo, overviewWindow, type OverviewRow } from "@shared/heatOverview";

const W = 18;

export const HeatOverview = memo(function HeatOverview({ rows, max, price, box }: { rows: readonly OverviewRow[]; max: number; price: number; box: RefObject<HTMLDivElement | null> }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [h, setH] = useState(0);

  // Its height is the box's (the row they share stretches it). The first size comes from the observer, not a measure.
  useEffect(() => {
    const el = hostRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((es) => setH(Math.floor(es[0].contentRect.height)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv || h < 40) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = W * dpr; cv.height = h * dpr;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, h);
    for (const b of overviewBars(rows, max, W, h)) {
      ctx.fillStyle = b.up ? "rgba(16,185,129,0.85)" : "rgba(244,63,94,0.85)";
      ctx.fillRect(0, b.y, b.len, b.h);
    }
    const y = overviewPriceY(rows, price, h);
    if (y != null) { ctx.fillStyle = "#f8fafc"; ctx.fillRect(0, Math.round(y) - 1, W, 2); }
  }, [rows, max, price, h]);

  // The frame follows the box: one read and one transform a frame.
  useEffect(() => {
    const el = box.current;
    if (!el || h < 40) return;
    let raf = 0;
    const place = () => {
      raf = 0;
      const f = frameRef.current;
      if (!f) return;
      const v = overviewWindow(el.scrollTop, el.clientHeight, el.scrollHeight);
      f.style.height = `${Math.max(12, v.size * h)}px`;
      f.style.transform = `translateY(${v.top * h}px)`;
      f.style.opacity = v.size >= 1 ? "0" : "1";
    };
    const ask = () => { if (!raf) raf = requestAnimationFrame(place); };
    ask();
    el.addEventListener("scroll", ask, { passive: true });
    return () => { el.removeEventListener("scroll", ask); if (raf) cancelAnimationFrame(raf); };
  }, [box, h, rows.length]);

  const go = (clientY: number) => {
    const el = box.current, host = hostRef.current;
    if (!el || !host) return;
    const r = host.getBoundingClientRect();
    if (r.height > 0) el.scrollTop = overviewScrollTo((clientY - r.top) / r.height, el.clientHeight, el.scrollHeight);
  };
  return (
    <div
      ref={hostRef} role="img" aria-label="Every strike at once, by net GEX, with the price and the part the list shows"
      title="Every strike at once. Tap to go there."
      className="relative shrink-0 cursor-pointer touch-pan-y overflow-hidden rounded-md bg-white/[0.04] shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]"
      style={{ width: W }} data-testid="heat-overview" data-no-swipe="" data-tap-exempt=""
      // A finger that starts here still scrolls the page: only a tap goes there. A mouse can also be dragged along it.
      onClick={(e: RMouseEvent<HTMLDivElement>) => go(e.clientY)}
      onPointerMove={(e: RPointerEvent<HTMLDivElement>) => { if (e.pointerType === "mouse" && e.buttons === 1) go(e.clientY); }}
    >
      <canvas ref={canvasRef} aria-hidden="true" className="absolute inset-x-0 top-0" style={{ width: W, height: h }} />
      <div ref={frameRef} aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0" style={{ opacity: 0, borderRadius: 5, boxShadow: "inset 0 0 0 1.5px rgba(255,255,255,0.7)" }} />
    </div>
  );
});
