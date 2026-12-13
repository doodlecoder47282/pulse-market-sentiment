import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import { useCallback } from "react";

export { compareValues, nextSort, sortRows, type SortDir, type SortState } from "@/lib/sortRows";
import { nextSort, type SortDir, type SortState } from "@/lib/sortRows";

interface SortableThProps<K extends string> {
  sortKey: K;
  label: React.ReactNode;
  state: SortState<K>;
  onSort: (next: SortState<K>) => void;
  defaultDir?: SortDir;
  className?: string;
  align?: "left" | "right" | "center";
  testId?: string;
}

export function SortableTh<K extends string>({
  sortKey, label, state, onSort, defaultDir = "desc", className = "", align = "left", testId,
}: SortableThProps<K>) {
  const active = state.key === sortKey;
  const alignCls = align === "right" ? "text-right justify-end" : align === "center" ? "text-center justify-center" : "text-left justify-start";
  const handle = useCallback(() => {
    onSort(nextSort(state, sortKey, defaultDir));
  }, [state, sortKey, defaultDir, onSort]);
  return (
    <th className={`${className} ${align === "right" ? "text-right" : align === "center" ? "text-center" : "text-left"} select-none`}>
      <button
        type="button"
        onClick={handle}
        className={`inline-flex w-full items-center gap-1 ${alignCls} transition-colors hover:text-foreground ${active ? "text-foreground" : ""}`}
        data-testid={testId ?? `sort-${sortKey}`}
        aria-label={`Sort by ${typeof label === "string" ? label : sortKey}`}
      >
        <span>{label}</span>
        {active ? (
          state.dir === "asc"
            ? <ArrowUp className="h-3 w-3 shrink-0" />
            : <ArrowDown className="h-3 w-3 shrink-0" />
        ) : (
          <ChevronsUpDown className="h-3 w-3 shrink-0 opacity-40" />
        )}
      </button>
    </th>
  );
}
