// shared/modelsPhone.ts
// The Models tab on a phone (owner, December 28, 2026): the nearest level and the chart first, then the opening re-read
// and the Game plan, with the records behind one tap. Only the drawing order: the saved order is never changed, and an
// order the reader made in Customize is drawn as he made it.

import { shortWhy } from "./weekBoard";

/** The cards that sit behind the phone's "Track record and deeper tables", in the tab's order. */
export const PHONE_RECORDS = ["models-scorecard", "models-weekly-record", "models-engine", "models-record", "models-longer", "models-chain-audit"] as const;
/** The cards drawn after the model view and its board on a phone; the tab draws them before it. */
const AFTER_CHART: readonly string[] = ["models-opening", "models-game-plan"];

/**
 * The order a phone draws. `framed` are the cards the model view draws around its chart (they must follow it unbroken).
 * A card hidden in Customize keeps the default order of the rest; any move or added card means the reader's own order.
 */
export function modelsPhoneOrder(order: readonly string[], defaults: readonly string[], framed: readonly string[]): string[] {
  const kept = defaults.filter((id) => order.includes(id));
  if (kept.length !== order.length || kept.some((id, i) => id !== order[i]) || !order.includes("models-view")) return [...order];
  const moved = order.filter((id) => AFTER_CHART.includes(id)), rest = order.filter((id) => !AFTER_CHART.includes(id));
  let at = rest.indexOf("models-view") + 1;
  while (at < rest.length && framed.includes(rest[at])) at++;
  return [...rest.slice(0, at), ...moved, ...rest.slice(at)];
}

/** What a closed fold says of the figures inside it when they are not all current and read; null when they are. */
export function boardFault(i: { failed?: string | null; state?: string; why?: string | null; readAt?: string | null; notRead?: readonly string[] }): string | null {
  if (i.failed) return `Not read: ${shortWhy(i.failed)}`;
  if (i.state === "not_read") return `Not read: ${shortWhy(i.why)}`;
  const out = i.notRead ?? [];
  const parts = [i.state === "stale" ? `Stale${i.readAt ? `, read ${i.readAt}` : ""}` : null, out.length > 2 ? `${out.length} cards not read` : out.length ? `Not read: ${out.join(" and ")}` : null];
  return parts.filter(Boolean).join(" · ") || null;
}
