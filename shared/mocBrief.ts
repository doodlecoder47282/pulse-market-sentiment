// Two rules for the Trade Desk's play brief (seen live 2026-12-03, a brief generated at 3:48 PM ET).
//
// 1. A target is on the far side of the entry. The brief offered a long from the put wall at 7394 with a
//    first target of "zero-gamma 7392", two points BELOW the entry. Targets are now only the named levels
//    beyond the entry in the trade's direction, nearest first.
// 2. The brief's own invalidation list says "Hard cutoff 3:45 PM ET: no new entries, manage only", and the
//    3:48 brief still printed an entry trigger. From the cutoff to the close the brief says so first.
// Pure, no I/O.
import { etDate, sessionCloseMs } from "./exchangeCalendar";

export interface NamedLevel { name: string; price: number }

/** The levels beyond `entry` in the trade's direction (by at least a point), nearest first, at most two; a plain sentence when there is none. */
export function targetsBeyond(entry: number, direction: "long" | "short", levels: readonly NamedLevel[]): string {
  const ok = levels
    .filter((l) => l && Number.isFinite(l.price) && (direction === "long" ? l.price >= entry + 1 : l.price <= entry - 1))
    .sort((a, b) => Math.abs(a.price - entry) - Math.abs(b.price - entry));
  const seen = new Set<number>(), out: string[] = [];
  for (const l of ok) { const k = Math.round(l.price); if (seen.has(k)) continue; seen.add(k); out.push(`${l.name} ${l.price.toFixed(0)}`); if (out.length === 2) break; }
  return out.length ? out.join(" / ") : `no named level ${direction === "long" ? "above" : "below"} the entry: manage by the stop and the time limit`;
}

/** Minutes before the close from which the brief allows no new entry. */
export const NO_NEW_ENTRY_MINUTES = 15;

/** The line that leads the setup once the cutoff has passed in a regular session; null before it, after the close, and on a day with no session. */
export function cutoffLine(nowMs: number): string | null {
  const close = sessionCloseMs(etDate(nowMs));
  if (close == null) return null;
  const left = (close - nowMs) / 60_000;
  if (left < 0 || left > NO_NEW_ENTRY_MINUTES) return null;
  return `- PAST THE CUTOFF: ${Math.max(0, Math.round(left))} minutes to the close. No new entry from this brief; the setup below is for managing a position already open.`;
}

/** The nearest level beyond the entry in the play's direction, as a number; null when none lies beyond. */
export function firstTargetBeyond(entry: number, direction: "long" | "short", levels: ReadonlyArray<{ name: string; price: number }>): number | null {
  const ok = levels.filter((l) => Number.isFinite(l.price) && (direction === "long" ? l.price >= entry + 1 : l.price <= entry - 1)).sort((a, b) => Math.abs(a.price - entry) - Math.abs(b.price - entry));
  return ok.length ? ok[0].price : null;
}
