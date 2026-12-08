// Today's scheduled releases and earnings, under the Signals Today card (shared/todayCalendar.ts).
// Reads the week calendar the Models tab already uses; the server keeps it for five minutes. No Schwab request.
// Straight alpha (owner, 2026-12-08): one short line on screen ("Today: 9 releases, first 8:30 AM · no tracked
// earnings"); the full lines, word for word, are in its Details and in the tab's Copy for AI text.
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { etDate } from "@shared/exchangeCalendar";
import { todayCalendar, type CalendarWeek } from "@shared/todayCalendar";
import CardDetails from "@/components/CardDetails";
import { readAtChip, readAtText } from "@shared/signalsCompact";

export default function TodayCalendarLines({ active }: { active: boolean }) {
  const q = useQuery<CalendarWeek>({
    queryKey: ["/api/econ-week", "today"],
    queryFn: async () => (await apiRequest("GET", "/api/econ-week")).json(),
    staleTime: 5 * 60_000,
    refetchInterval: active ? 10 * 60_000 : false,
    enabled: active,
    retry: false,
  });
  const now = Date.now();
  const c = todayCalendar(q.data, etDate(now), now, { loading: q.isLoading || (!q.data && !q.isError), failed: q.isError && !q.data });
  const lines = [c.releases, c.earnings, c.missing, c.timesNote, c.timesDetail];
  // The server's own read time of the week (epoch seconds); the page's fetch time when it sent none.
  const serverAt: number | null = (q.data as any)?.asOf ?? null;
  const at = serverAt ? readAtChip(serverAt) : readAtChip(q.dataUpdatedAt || null, Date.now(), "fetched");
  if (c.state === "loading") return <CardDetails id="today-calendar" lines={[]} ai={{ title: "Today's calendar", order: 40, read: "not read yet: loading", states: ["loading"] }} />;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-2 px-1 text-xs text-muted-foreground" data-testid="today-calendar" data-state={c.state} data-card="today-calendar">
      <p className={c.missing ? "text-amber-300" : undefined} data-testid="today-calendar-chip">{c.chip}</p>
      {at && <span className="text-[11px]" data-testid="today-calendar-read-at">{at}</span>}
      {/* The full lines, as they were (shared/todayCalendar.ts), one tap away. */}
      <CardDetails id="today-calendar" className="!border-t-0 !pt-0 data-[open=1]:basis-full [&>button]:w-auto" lines={lines} ai={{
        title: "Today's calendar", order: 40, read: c.chip,
        readAt: serverAt ? readAtText(serverAt) : q.dataUpdatedAt ? `${readAtText(q.dataUpdatedAt)} (fetched)` : null,
        states: [c.state === "unavailable" ? "not read" : c.state === "none_today" ? "no release scheduled today" : c.state === "no_day" ? "no calendar for today" : null, c.missing].filter((x): x is string => !!x),
      }} />
    </div>
  );
}
