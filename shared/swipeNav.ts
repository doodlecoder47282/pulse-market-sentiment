// Swiping left and right to change tab on a touch screen. The decisions, pure, so every edge is tested.
//
// A swipe changes tab only when it is plainly a sideways gesture and plainly not meant for something
// else on the page:
//   - sideways: at least twice as far across as up or down;
//   - deliberate: far enough (the larger of 56 px and 18% of the screen), or a quick flick (32 px or
//     more at half a pixel per millisecond or faster);
//   - finished within 0.7 seconds, with one finger;
//   - not started on something that moves sideways by itself (a wide table, a chart, a slider, the tab
//     strip) or that takes typing.
// There is no wrap-around: swiping past the first or last tab does nothing.

export const SWIPE_MIN_PX = 56;
export const SWIPE_MIN_SHARE = 0.18;
export const FLICK_MIN_PX = 32;
export const FLICK_MIN_SPEED = 0.5;
export const SWIPE_MAX_MS = 700;
export const SWIPE_AXIS_RATIO = 2;
/** Swipe navigation is for touch layouts: under the width where the desktop tab bar appears. */
export const SWIPE_MAX_WIDTH = 1024;

export interface SwipeIn { dx: number; dy: number; dtMs: number; width: number; touches?: number }

/** 1: go to the next tab (finger moved left). -1: the previous tab. 0: not a tab swipe. */
export function swipeDecision(s: SwipeIn): -1 | 0 | 1 {
  if ((s.touches ?? 1) !== 1) return 0;
  if (!(s.width > 0) || s.width >= SWIPE_MAX_WIDTH) return 0;
  if (!(s.dtMs > 0) || s.dtMs > SWIPE_MAX_MS) return 0;
  const ax = Math.abs(s.dx), ay = Math.abs(s.dy);
  if (ax < SWIPE_AXIS_RATIO * ay) return 0;
  const far = ax >= Math.max(SWIPE_MIN_PX, SWIPE_MIN_SHARE * s.width);
  const flick = ax >= FLICK_MIN_PX && ax / s.dtMs >= FLICK_MIN_SPEED;
  if (!far && !flick) return 0;
  return s.dx < 0 ? 1 : -1;
}

/** The tab a swipe lands on, or null at either end. */
export function swipeTarget<K extends string>(keys: readonly K[], active: K, dir: -1 | 0 | 1): K | null {
  if (dir === 0) return null;
  const i = keys.indexOf(active);
  if (i < 0) return null;
  const j = i + dir;
  return j >= 0 && j < keys.length ? keys[j] : null;
}

/** What is known about one element between the touched element and the page. */
export interface SwipeBlocker { tag: string; role?: string | null; noSwipe?: boolean; editable?: boolean; scrollsSideways?: boolean }

const BLOCKING_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT", "CANVAS", "VIDEO", "IFRAME"]);
const BLOCKING_ROLES = new Set(["slider", "scrollbar", "tablist", "dialog", "menu", "listbox"]);

/** False when the touch started on, or inside, something a sideways drag already belongs to. */
export function swipeAllowedFrom(chain: readonly SwipeBlocker[]): boolean {
  return !chain.some((e) => e.noSwipe || e.editable || e.scrollsSideways || BLOCKING_TAGS.has(e.tag.toUpperCase()) || (e.role != null && BLOCKING_ROLES.has(e.role)));
}
