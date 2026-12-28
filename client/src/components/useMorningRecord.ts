// The count behind a card's Details for the four cards saved once a morning (shared/morningReads.ts): the Chart banner,
// the 12-expiry map, the Heatseeker strike map and the pivot card. One request for all four, shared by its key.
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { morningDetailLines, type MorningCardId, type MorningReply } from "@shared/morningReads";

/** The lines for one card, in every state of the read. `shown`: the ticker on the card. */
export function useMorningRecord(card: MorningCardId, shown?: string | null): string[] {
  const q = useQuery<MorningReply>({
    queryKey: ["/api/weekly-record/mornings"],
    queryFn: async () => (await apiRequest("GET", "/api/weekly-record/mornings")).json(),
    staleTime: 10 * 60_000, retry: 1,
  });
  return morningDetailLines(card, q.data ?? null, q.isError, shown);
}
