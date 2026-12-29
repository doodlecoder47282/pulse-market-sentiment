// The count behind a card's Details for the cards saved once a morning (shared/morningReads.ts), and for the 13-week path,
// saved once a week. One request for all of them, shared by its key.
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { horizonRecordLines, morningDetailLines, weeksRecordLines, type MorningCardId, type MorningReply } from "@shared/morningReads";

function useMorningReply() {
  return useQuery<MorningReply>({
    queryKey: ["/api/weekly-record/mornings"],
    queryFn: async () => (await apiRequest("GET", "/api/weekly-record/mornings")).json(),
    staleTime: 10 * 60_000, retry: 1,
  });
}
/** The lines for one card, in every state of the read. `shown`: the ticker on the card. */
export function useMorningRecord(card: MorningCardId, shown?: string | null): string[] {
  const q = useMorningReply();
  return morningDetailLines(card, q.data ?? null, q.isError, shown);
}
/** Chart's levels by horizon. */
export function useHorizonRecord(shown: string): string[] {
  const q = useMorningReply();
  return horizonRecordLines(q.data ?? null, q.isError, shown);
}
/** The Models tab's 13-week path. */
export function useWeeksRecord(shown: string): string[] {
  const q = useMorningReply();
  return weeksRecordLines(q.data ?? null, q.isError, shown);
}
