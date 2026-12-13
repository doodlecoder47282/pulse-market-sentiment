// client/src/lib/usePollOwner.ts
//
// The "first watcher polls" rule as a hook (lib/pollOwners.ts; HMDI-3 part 5). Several cards can watch one request
// under one react-query key (the Trade Desk's level board and its chart-levels card; the 0DTE map behind Into the
// close, the 0DTE map card and the chart-levels card). react-query gives every observer its own timer, so each such
// card would ask on its own clock. A card joins under the request's key while it would poll: only the first to join
// sets a refetch interval, the rest read the same cache, and when the owner leaves the next in line takes over.
import { useEffect, useRef, useSyncExternalStore } from "react";
import { joinPoll, leavePoll, pollOwns, subscribePolls } from "@/lib/pollOwners";

/**
 * Whether this watcher is the one that polls `key`: the first to join; false while not `active`. A request nobody
 * watches yet counts as this watcher's from its first draw (it joins right after), so a card that is the only watcher
 * is never drawn a second time just to learn that it polls.
 */
export function usePollOwner(key: string, active: boolean): boolean {
  const who = useRef<symbol | null>(null);
  if (who.current === null) who.current = Symbol(key);
  const me = who.current;
  useEffect(() => {
    if (!active) return;
    joinPoll(key, me);
    return () => leavePoll(key, me);
  }, [key, active, me]);
  return useSyncExternalStore(subscribePolls, () => active && pollOwns(key, me), () => false);
}
