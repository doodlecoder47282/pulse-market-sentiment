// client/src/lib/readState.ts
//
// A card's data-state from its query: the reply's own state; "not_read" once the read has failed; "loading" only while a
// read is really on its way. Copy image waits for a card that says "loading" (CardImageButton.tsx onceRead), so a card
// left saying it after an error could never be pictured, nor could any card holding it.
export function readState(q: { data?: { state?: string | null } | null; isError: boolean; isLoading: boolean }): string {
  return q.data?.state ?? (q.isLoading && !q.isError ? "loading" : "not_read");
}
