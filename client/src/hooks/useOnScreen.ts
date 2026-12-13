// client/src/hooks/useOnScreen.ts
//
// Draw live panels only while they can be seen (Heatseeker in the session, 2026-12-14). Every poll in the session
// brings new numbers; a chart or table below the fold that redraws them anyway makes the page restyle and re-lay
// thousands of elements the reader cannot see (measured at 390 px with the CPU 4x slower: 31 s of long tasks in 30 s
// with the tab's sections open, and a tab click of up to 24 s). A panel that uses these hooks keeps drawing the last
// answer it showed while it is off screen, and draws the newest one as soon as it comes within `margin` of the
// screen. The data itself is untouched: the same reply, drawn later.
import { useCallback, useEffect, useRef, useState } from "react";

/**
 * The nearest ancestor that scrolls vertically (a Workspace panel's body), or null for the page. The margin is applied
 * to the observer's root, so inside a scrolling box the root must be that box: against the page it would do nothing.
 */
function scrollParent(el: Element): Element | null {
  for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if (oy === "auto" || oy === "scroll") return p;
  }
  return null;
}

/**
 * A ref callback for the element to watch, and whether that element is within `margin` of the viewport: `initial`
 * (true: the first draw is never held) until the first observation, and always true where IntersectionObserver is
 * missing.
 */
export function useOnScreen<T extends Element>(margin = "300px", initial = true): [(el: T | null) => void, boolean] {
  const [onScreen, setOnScreen] = useState(initial);
  const io = useRef<IntersectionObserver | null>(null);
  const ref = useCallback((el: T | null) => {
    io.current?.disconnect();
    io.current = null;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") { setOnScreen(true); return; }
    io.current = new IntersectionObserver((entries) => {
      const e = entries[entries.length - 1];
      if (e) setOnScreen(e.isIntersecting);
    }, { root: scrollParent(el), rootMargin: `${margin} 0px ${margin} 0px` });
    io.current.observe(el);
  }, [margin]);
  useEffect(() => () => io.current?.disconnect(), []);
  return [ref, onScreen];
}

/**
 * `value` while `live`; while not, the value it last returned (the panel keeps showing what it showed). Before any
 * value has been shown (undefined or null held) it passes the value through, so a panel off screen still fills in.
 */
export function useHeldWhileHidden<T>(value: T, live: boolean): T {
  const held = useRef(value);
  if (live || held.current === undefined || held.current === null) held.current = value;
  return held.current;
}

/**
 * Whether the element has come within `margin` of the viewport at least once since it mounted (false until then), and
 * whether it is within it now. A heavy chart in a box of fixed height is drawn from the first time it is seen, so
 * opening the tab or a section does not draw the charts below the fold (each draw measures its axis labels, and each
 * measure makes the browser restyle the page), and its data is held while it is off screen again.
 */
export function useSeenOnce<T extends Element>(margin = "300px"): [(el: T | null) => void, boolean, boolean] {
  const [ref, onScreen] = useOnScreen<T>(margin, false);
  const seen = useRef(false);
  if (onScreen) seen.current = true;
  return [ref, seen.current, onScreen];
}
