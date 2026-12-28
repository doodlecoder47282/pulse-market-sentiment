// client/src/components/models/modelsReads.ts
//
// How the opening re-read, the Game plan and Plans vs outcome are asked for: each read is bounded (apiJson, 25 s, the
// response body included), so a reply that never comes ends in "not read" with its reason instead of a card that says
// "reading" for good; and after a failed read the card asks again within 30 s, whatever the session's pace.
import type { Query } from "@tanstack/react-query";
import { apiJson } from "@/lib/queryClient";
import { pacedInterval } from "@/lib/pollInterval";
import { NOT_READY_RETRY_MS } from "@/lib/retryUntilReady";

/** One bounded read of a Models card's route. */
export const readModelsCard = <T,>(path: string) => ({ signal }: { signal?: AbortSignal }): Promise<T> =>
  apiJson<T>("GET", path, undefined, signal).catch((e: unknown) => {
    if (/timed out/i.test(String((e as Error)?.message))) throw new Error("no answer in 25 seconds. It is asked again by itself.");
    throw e;
  });

/** The session's pace (pollInterval.ts); after a failed read, 30 s at most. */
export function paceOrRetry(liveMs: number) {
  return (query: Pick<Query<any, any, any, any>, "state">): number => {
    const pace = pacedInterval(liveMs);
    return query.state.status === "error" ? Math.min(NOT_READY_RETRY_MS, pace) : pace;
  };
}
