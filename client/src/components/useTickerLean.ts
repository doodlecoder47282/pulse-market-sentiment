// The ticker's one direction call (GET /api/ticker-lean, shared/tickerLean.ts), read once for every card that says it: the
// read card and the outlook card on the Chart tab share this request and its key, so two cards on one ticker can never
// lean opposite ways (owner review, December 20, 2026, R-C18).
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { isRegularSessionOpen } from "@shared/exchangeCalendar";
import { nextAskMs } from "@shared/retrySoon";
import { LEAN_REFETCH_LIVE_MS, type Lean, type LeanWhen } from "@shared/tickerLean";

// Asks again soon while a read is empty for a passing reason (shared/retrySoon.ts).
// A failed request's own message is the reason; an answer that is empty without saying why is not retried early.
export const askAgain = (normalMs: number, isRead: (d: any) => boolean) => (q: { state: { data: unknown; error: unknown; status: string; dataUpdateCount: number; errorUpdateCount: number } }) => {
  const failed = q.state.status === "error";
  const reason = failed ? String((q.state.error as any)?.message ?? "") : (q.state.data as any)?.reason ?? (q.state.data as any)?.note ?? null;
  return nextAskMs({ read: !failed && isRead(q.state.data), reason, asks: q.state.dataUpdateCount + q.state.errorUpdateCount, normalMs, spread: Math.random() });
};

const get = (url: string) => async () => (await apiRequest("GET", url)).json();

// Now, ticking, so a read that goes stale while the page sits open drops the strong look without a new request.
export function useNow(ms: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(id); }, [ms]);
  return now;
}

export interface TickerLeanReply { state: string; reason: string | null; spot: number | null; priceTimeMs: number | null; lean: Lean | null; saved: { readMs: number; score: number; direction: string; grade: string | null; outcome: string | null } | null; record: { ticker: string; all: string; counts?: string } | null; history?: { state: string; lines: string[]; priceScore: number } | null }

/** The call and when it was read. `symbol` is the ticker as shared/tickerFlow.ts tickerSpelling writes it. */
export function useTickerLean(symbol: string, now: number) {
  const s = encodeURIComponent(symbol);
  // In the session the call is asked for every 45 seconds; the server holds it 20 seconds and builds it on a quote at
  // most 20 seconds old, so with time for the build and the answer a live read stays inside the 2-minute limit
  // (leanCacheAgeWorstMs). Outside it, every 5 minutes. A tab brought back to the front asks at once: the interval
  // pauses while the tab is hidden, and the app's default is not to ask on focus.
  const lean = useQuery<TickerLeanReply>({ queryKey: ["/api/ticker-lean", symbol], queryFn: get(`/api/ticker-lean?symbol=${s}`), refetchInterval: askAgain(isRegularSessionOpen(now) ? LEAN_REFETCH_LIVE_MS : 5 * 60_000, (d) => d?.state === "ok"), refetchOnWindowFocus: true, staleTime: 30_000, retry: false });
  // A failed later request leaves the earlier answer on screen: say so, with that answer's time.
  const leanWhen: LeanWhen = { priceTimeMs: lean.data?.priceTimeMs ?? null, nowMs: now, heldFromMs: lean.data && lean.isError ? lean.dataUpdatedAt : null };
  return { lean, leanWhen };
}
