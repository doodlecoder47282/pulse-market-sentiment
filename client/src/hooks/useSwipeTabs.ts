// Swipe left or right on the page to change tab, on touch layouts. The rules live in shared/swipeNav.ts.
import { useEffect, useRef, type RefObject } from "react";
import { CHART_MIN_PX, swipeAllowedFrom, swipeDecision, swipeTarget, type SwipeBlocker } from "@shared/swipeNav";

function chainFrom(target: EventTarget | null, stop: HTMLElement): SwipeBlocker[] {
  const out: SwipeBlocker[] = [];
  let el = target instanceof Element ? target : null;
  while (el && el !== stop.parentElement) {
    const h = el as HTMLElement;
    let scrollsSideways = false, ownsTouch = false;
    if (el !== stop) {
      const cs = getComputedStyle(h);
      scrollsSideways = h.scrollWidth > h.clientWidth + 4 && (cs.overflowX === "auto" || cs.overflowX === "scroll");
      const ta = cs.touchAction;
      // "none" or "pan-y" says the page handles sideways drags there itself. A value that still allows pan-x (the
      // wide-table scroller's "pan-x pan-y pinch-zoom") is ordinary scrolling, covered by scrollsSideways when it overflows.
      ownsTouch = ta !== "" && ta !== "auto" && ta !== "manipulation" && !/pan-x/.test(ta);
    }
    const isSvg = el.tagName.toLowerCase() === "svg";
    const chart = el.classList?.contains("recharts-wrapper") === true || (isSvg && el.getBoundingClientRect().width >= CHART_MIN_PX);
    out.push({
      tag: el.tagName, role: el.getAttribute("role"),
      noSwipe: h.dataset?.noSwipe != null,
      editable: h.isContentEditable === true,
      scrollsSideways, ownsTouch, chart,
    });
    if (el === stop) break;
    el = el.parentElement;
  }
  return out;
}

/**
 * `ref`: the element swipes are read on (the page's main column). `onSwipe(next, dir)` is called with the
 * tab to show: dir 1 when the finger moved left (next tab), -1 when it moved right.
 */
export function useSwipeTabs<K extends string>(ref: RefObject<HTMLElement | null>, keys: readonly K[], active: K, onSwipe: (next: K, dir: -1 | 1) => void) {
  const live = useRef({ keys, active, onSwipe });
  live.current = { keys, active, onSwipe };
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let start: { x: number; y: number; t: number; ok: boolean } | null = null;
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) { start = null; return; }
      const t = e.touches[0];
      start = { x: t.clientX, y: t.clientY, t: e.timeStamp, ok: swipeAllowedFrom(chainFrom(e.target, el)) };
    };
    const onMove = (e: TouchEvent) => { if (e.touches.length !== 1) start = null; };
    const onEnd = (e: TouchEvent) => {
      const s = start; start = null;
      if (!s || !s.ok || e.changedTouches.length !== 1 || e.touches.length !== 0) return;
      // A swipe that selected text was a selection, not navigation.
      if ((window.getSelection?.()?.toString() ?? "") !== "") return;
      const t = e.changedTouches[0];
      const dir = swipeDecision({ dx: t.clientX - s.x, dy: t.clientY - s.y, dtMs: e.timeStamp - s.t, width: window.innerWidth });
      if (dir === 0) return;
      const next = swipeTarget(live.current.keys, live.current.active, dir);
      if (next != null) live.current.onSwipe(next, dir);
    };
    const onCancel = () => { start = null; };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: true });
    el.addEventListener("touchend", onEnd, { passive: true });
    el.addEventListener("touchcancel", onCancel, { passive: true });
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onCancel);
    };
  }, [ref]);
}
