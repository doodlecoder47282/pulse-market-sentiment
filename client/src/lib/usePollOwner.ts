// client/src/lib/usePollOwner.ts
//
// The "first watcher polls" rule as a hook (lib/pollOwners.ts; HMDI-3 part 5). Several cards can watch one request
// under one react-query key (the Trade Desk's feed cards; its level board and its chart-levels card; the 0DTE map
// behind Into the close, the 0DTE map card and the chart-levels card). react-query gives every observer its own timer,
// so each such card would ask on its own clock. A card takes its place under the request's key while it would poll:
// only the first in line sets a refetch interval, the rest read the same cache, and when the owner leaves the next in
// line takes over.
import { useEffect, useRef, useSyncExternalStore } from "react";
import { claimPoll, joinPoll, leavePoll, pollOwner, subscribePolls } from "@/lib/pollOwners";

/**
 * Whether this watcher is the one that polls `key`; false while not `active`. The place is claimed while drawing
 * (claimPoll), so the answer is right on the first draw: a card that is not the owner is never drawn a second time
 * after its effect just to learn that another card polls. The effect then joins (and leaves on the way out).
 */
export function usePollOwner(key: string, active: boolean): boolean {
  const who = useRef<symbol | null>(null);
  if (who.current === null) who.current = Symbol(key);
  const me = who.current;
  if (active) claimPoll(key, me);
  useEffect(() => {
    if (!active) return;
    joinPoll(key, me);
    return () => leavePoll(key, me);
  }, [key, active, me]);
  return useSyncExternalStore(subscribePolls, () => active && pollOwner(key) === me, () => false);
}
