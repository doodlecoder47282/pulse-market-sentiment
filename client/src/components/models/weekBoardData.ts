// weekBoardData.ts
// The week board's read (server/weekBoard.ts, shared/weekBoard.ts): one query key, so the week cards on the Models tab,
// a week card on a Workspace board and the "Copy image" button share one request.
import { useQuery, type QueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { livePoll } from "@/lib/pollInterval";
import type { WeekBoard } from "@shared/weekBoard";

export const WEEK_BOARD_KEY = ["/api/models/week-board"] as const;
const read = async (): Promise<WeekBoard> => (await apiRequest("GET", "/api/models/week-board")).json();

export function useWeekBoard(enabled = true) {
  return useQuery<WeekBoard>({
    queryKey: WEEK_BOARD_KEY,
    queryFn: read,
    enabled,
    refetchInterval: livePoll(5 * 60_000),
    staleTime: 60_000,
    retry: false,
  });
}

/** The board for the share image: the copy on the page when it is under five minutes old, else a fresh read. */
export function fetchWeekBoard(qc: QueryClient): Promise<WeekBoard> {
  return qc.fetchQuery({ queryKey: WEEK_BOARD_KEY, queryFn: read, staleTime: 5 * 60_000 });
}
