// The level book for one ticker (GET /api/level-book, server/levelBook.ts): every named level once, with its plain
// name, basis, set and the time the set was taken. One query key per ticker, so every card on it shares one read.
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import type { LevelBook } from "@shared/levelBook";

export function useLevelBook(symbol: string, enabled = true) {
  return useQuery<LevelBook>({
    queryKey: ["/api/level-book", symbol],
    queryFn: async () => (await apiRequest("GET", `/api/level-book?symbol=${encodeURIComponent(symbol)}`)).json(),
    enabled,
    refetchInterval: 60_000,
    staleTime: 30_000,
    retry: false,
  });
}
