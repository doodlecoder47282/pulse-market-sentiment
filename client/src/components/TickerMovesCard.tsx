// client/src/components/TickerMovesCard.tsx
//
// What followed past moves like today's (owner, 2026-12-01: "when SPX drops a certain percent, the chances of
// it going up are this much"). Counts over the ticker's own daily closes with the any-day comparison beside
// them; a quiet day says so in one line. Not a forecast and not advice: shared/dipStudy.ts.
import { nextAskMs } from "@shared/retrySoon";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import UnavailablePanel from "@/components/UnavailablePanel";
import { etDayTimeLabel } from "@shared/etTime";

interface Resp { symbol: string; asOf: number; priceTimeMs: number | null; lastIsRunning: boolean; state: "ok" | "quiet" | "unavailable"; reason: string | null; sessions: number; fromDay: string | null; toDay: string | null; lines: string[] }

// Asks again soon while a read is empty for a passing reason (shared/retrySoon.ts).
// A failed request's own message is the reason; an answer that is empty without saying why is not retried early.
const askAgain = (normalMs: number, isRead: (d: any) => boolean) => (q: { state: { data: unknown; error: unknown; status: string; dataUpdateCount: number; errorUpdateCount: number } }) => {
  const failed = q.state.status === "error";
  const reason = failed ? String((q.state.error as any)?.message ?? "") : (q.state.data as any)?.reason ?? (q.state.data as any)?.note ?? null;
  return nextAskMs({ read: !failed && isRead(q.state.data), reason, asks: q.state.dataUpdateCount + q.state.errorUpdateCount, normalMs, spread: Math.random() });
};

export default function TickerMovesCard({ symbol }: { symbol: string }) {
  const q = useQuery<Resp>({
    queryKey: ["/api/dip-study", symbol],
    queryFn: async () => (await apiRequest("GET", `/api/dip-study?symbol=${encodeURIComponent(symbol)}`)).json(),
    refetchInterval: askAgain(5 * 60_000, (d) => d?.state === "ok" || d?.state === "quiet"),
    staleTime: 2 * 60_000,
    retry: false,
  });
  const d = q.data;
  return (
    <Card data-testid="ticker-moves-card">
      <CardHeader className="pb-2">
        <CardTitle className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm font-semibold">
          <span>What followed past moves like today's · {symbol.replace(/^\$/, "")}</span>
          {d && d.state !== "unavailable" && <span className="text-[11px] font-normal text-muted-foreground" data-testid="ticker-moves-asof">{d.priceTimeMs ? `price read ${etDayTimeLabel(d.priceTimeMs)}` : `as of the close on ${d.toDay}`} · {d.sessions.toLocaleString("en-US")} daily closes from {d.fromDay}</span>}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-1.5">
        {q.isLoading ? (
          <p className="text-sm text-muted-foreground">Counting the history…</p>
        ) : q.isError || !d ? (
          <UnavailablePanel title="Past moves" error={q.error} testId="ticker-moves-unavailable" />
        ) : d.state === "unavailable" ? (
          <p className="text-sm text-amber-300" data-testid="ticker-moves-reason">Not shown: {d.reason}.</p>
        ) : (
          <ul className="space-y-1.5" data-testid="ticker-moves-lines">
            {d.lines.map((l, i) => <li key={i} className={i < d.lines.length - 2 && d.state === "ok" ? "text-sm text-foreground" : "text-[12px] text-muted-foreground"}>{l}</li>)}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
