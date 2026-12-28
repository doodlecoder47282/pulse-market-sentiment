// shared/levelScope.ts
//
// How many days of expiries each Models view adds up. The line this file used to print under five panels ("Why levels
// differ") is gone (master list S4): the set chip beside every group of levels says which expiries they count and that
// the same level under another set can have a different number (shared/levelBook.ts levelSetSheet).
export type ModelHorizonKey = "daily" | "weekly" | "monthly" | "quarterly";

/** Calendar-day limits the Models tab uses per view (server/models.ts DTE_MAX; pinned by test). */
export const MODEL_DTE_MAX: Readonly<Record<ModelHorizonKey, number>> = Object.freeze({ daily: 2, weekly: 7, monthly: 45, quarterly: 100 });
