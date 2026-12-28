// Whether the Models tab has anything built for the symbol on screen (M12): the "Connect Schwab" notice looked at the sign-in alone and stood over a
// model that had built from its stored copy. Pure.
export interface BuiltRead { data: { horizons?: Record<string, unknown> | null } | null | undefined; failed: boolean }

/** True: some view of some read is built. False: a read answered (or failed) and no view is. Null: nothing has answered yet. */
export function modelsBuilt(reads: readonly BuiltRead[]): boolean | null {
  if (reads.some((r) => r.data?.horizons && Object.values(r.data.horizons).some((h) => h != null))) return true;
  return reads.some((r) => r.data != null || r.failed) ? false : null;
}
