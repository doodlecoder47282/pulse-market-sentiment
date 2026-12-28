// The level book for one ticker (GET /api/level-book, server/levelBook.ts): every named level once, with its plain
// name, basis, set and the time the set was taken. One query key per ticker, so every card on it shares one read.
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import type { LevelBook } from "@shared/levelBook";

/** `only: "session"` asks for the Session set by itself: one read on the server, not the whole book's. */
export function useLevelBook(symbol: string, enabled = true, only: "session" | null = null) {
  return useQuery<LevelBook>({
    queryKey: only ? ["/api/level-book", symbol, only] : ["/api/level-book", symbol],
    queryFn: async () => (await apiRequest("GET", `/api/level-book?symbol=${encodeURIComponent(symbol)}${only ? `&sets=${only}` : ""}`)).json(),
    enabled,
    refetchInterval: 60_000,
    staleTime: 30_000,
    retry: false,
  });
}
