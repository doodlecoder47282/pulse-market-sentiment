// client/src/lib/sortRows.ts
//
// Table sorting with no React in it (SortableTh.tsx re-exports it), so the same order can be worked out outside a
// component: the 0DTE tracker's "Copy for AI" rows (lib/heatAiCards.ts) are sorted exactly as the table is.
export type SortDir = "asc" | "desc";
export interface SortState<K extends string = string> {
  key: K | null;
  dir: SortDir;
}

export function nextSort<K extends string>(prev: SortState<K>, key: K, defaultDir: SortDir = "desc"): SortState<K> {
  if (prev.key !== key) return { key, dir: defaultDir };
  if (prev.dir === defaultDir) return { key, dir: defaultDir === "desc" ? "asc" : "desc" };
  // third click clears sort
  return { key: null, dir: defaultDir };
}

/**
 * Generic comparator — handles numbers, strings, nulls. Numbers sort numerically, strings alpha.
 */
export function compareValues(a: unknown, b: unknown, dir: SortDir): number {
  const aNil = a == null || (typeof a === "number" && Number.isNaN(a));
  const bNil = b == null || (typeof b === "number" && Number.isNaN(b));
  if (aNil && bNil) return 0;
  if (aNil) return 1; // nulls last
  if (bNil) return -1;
  if (typeof a === "number" && typeof b === "number") {
    return dir === "asc" ? a - b : b - a;
  }
  const as = String(a).toLowerCase();
  const bs = String(b).toLowerCase();
  if (as < bs) return dir === "asc" ? -1 : 1;
  if (as > bs) return dir === "asc" ? 1 : -1;
  return 0;
}

export function sortRows<T, K extends string>(
  rows: T[],
  state: SortState<K>,
  getValue: (row: T, key: K) => unknown,
): T[] {
  if (!state.key) return rows;
  const key = state.key;
  const dir = state.dir;
  return [...rows].sort((a, b) => compareValues(getValue(a, key), getValue(b, key), dir));
}

