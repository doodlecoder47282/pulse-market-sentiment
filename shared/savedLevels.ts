// shared/savedLevels.ts
//
// The owner's own saved levels (the Heatseeker's "Edit levels"), said in words. Nothing here is calculated: a saved
// level is a price the owner typed. With none saved there is no level, and every place that would draw or list them
// says "not read" with the reason (owner review 2026-12-20, R-W12 step 1 and R-W20: the server used to answer with
// eleven fixed prices, and they were drawn as if they had been calculated). Pure.
import { etDate } from "./exchangeCalendar";
import { fullDate } from "./fullDate";

/** ok: at least one saved level. none_saved: no level is saved. not_read: the saved file is there and could not be read. */
export type SavedLevelsState = "ok" | "none_saved" | "not_read";

export const NONE_SAVED_REASON = "none are saved";
export const SAVED_FILE_REASON = "the saved levels file could not be read";

/** What the server sends beside the levels. */
export interface SavedLevelsRead { state?: SavedLevelsState; reason?: string | null; levels?: readonly unknown[] | null }

/**
 * The one line that stands where saved levels would be: null while they are being read and when there are some.
 * `failed`: the request itself failed.
 */
export function savedLevelsMissing(r: SavedLevelsRead | null | undefined, failed = false): string | null {
  if (r?.levels?.length) return null;
  if (r) return `Saved levels: not read (${r.reason ?? NONE_SAVED_REASON}).`;
  return failed ? "Saved levels: not read (the request failed)." : null;
}

/** ", saved Dec 2, 2026" for a level with a save time; ", save date not kept" for one without. */
export function savedOn(updatedAt: number | null | undefined): string {
  return typeof updatedAt === "number" && updatedAt > 0 ? `, saved ${fullDate(etDate(updatedAt))}` : ", save date not kept";
}
