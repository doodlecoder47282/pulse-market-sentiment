// The chips of a card whose levels come from more than one set: one chip a set, each with the levels it holds, so a
// number is never under a set it was not read from (shared/modelLevelWords.ts LevelSetGroup). One set: one bare chip.
import LevelSetChip from "@/components/levels/LevelSetChip";
import type { LevelSetState } from "@shared/levelBook";
import { faceSetGroups, type LevelSetGroup } from "@shared/modelLevelWords";

export default function LevelSetChips({ groups, state = "ok", expiry, replyAtMs, nameOnly = false, testId }: {
  groups: readonly LevelSetGroup[];
  state?: LevelSetState;
  /** The expiry behind the Session or Week set. */
  expiry?: string | null;
  /** The desk's reply time, for the view's own count when its chain gave no time. */
  replyAtMs?: number | null;
  nameOnly?: boolean;
  testId: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {(nameOnly ? faceSetGroups(groups) : groups).map((g, i) => (
        <span key={`${g.set}-${i}`} className="inline-flex max-w-full flex-wrap items-center gap-x-1.5" data-testid={`${testId}-group`} data-level-set={g.set}>
          {groups.length > 1 && !(nameOnly && i === 0) && <span className="text-[11px] text-muted-foreground">{g.names.length ? g.names.join(", ") : "other levels"}</span>}
          <LevelSetChip set={g.set} takenAtMs={g.takenAtMs} from={g.from ?? null} replyAtMs={g.set === "session" || g.set === "week" ? null : replyAtMs ?? null} state={state} expiry={g.set === "session" || g.set === "week" ? expiry ?? null : null} nameOnly={nameOnly} testId={i === 0 ? testId : `${testId}-${i + 1}`} />
        </span>
      ))}
    </div>
  );
}
