// The set-and-time chip beside a group of levels (owner review, December 20, 2026, R-X1): which set the levels belong
// to and when it was taken, Eastern with the full date. "Session set · 9:35 AM ET, Dec 21, 2026".
//
// One component for every tab. The words come from shared/levelBook.ts (levelSetChip), the set labels from the one
// naming table (shared/levelPlainName.ts). The chip states a fact about the numbers beside it; it reads nothing itself.
import { levelSetChip, levelSetChipTitle, type LevelSetState } from "@shared/levelBook";
import type { LevelSetId } from "@shared/levelPlainName";

const TONE: Record<LevelSetState, string> = {
  ok: "border-sky-400/30 bg-sky-400/[0.07] text-sky-100/90",
  last_session: "border-border/60 bg-white/[0.04] text-muted-foreground",
  stale: "border-amber-400/40 bg-amber-400/[0.08] text-amber-200",
  not_read: "border-amber-400/40 bg-amber-400/[0.08] text-amber-200",
};

export default function LevelSetChip({ set, takenAtMs, state = "ok", reason, expiry, className = "", testId = "level-set-chip" }: {
  set: LevelSetId;
  /** When the data behind the levels was read: epoch ms or seconds. Null: the chip says "not read". */
  takenAtMs: number | null | undefined;
  state?: LevelSetState;
  /** Why the set was not read, for the tap. */
  reason?: string | null;
  expiry?: string | null;
  className?: string;
  testId?: string;
}) {
  const text = levelSetChip(set, takenAtMs, state);
  const shown: LevelSetState = /not read$/.test(text) ? "not_read" : state;
  return (
    <span
      className={`inline-flex min-h-[22px] max-w-full items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-tight tabular-nums shadow-[inset_0_1px_0_rgb(255_255_255/0.06)] ${TONE[shown]} ${className}`}
      data-testid={testId} data-level-set={set} data-state={shown} title={levelSetChipTitle(set, shown, reason, expiry)}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${shown === "ok" ? "bg-sky-300" : shown === "last_session" ? "bg-slate-400" : "bg-amber-300"}`} aria-hidden="true" />
      <span className="min-w-0">{text}</span>
    </span>
  );
}
