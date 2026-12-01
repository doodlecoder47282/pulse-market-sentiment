// Today's scheduled releases and earnings, under the Signals Today card (shared/todayCalendar.ts).
// Reads the week calendar the Models tab already uses; the server keeps it for five minutes. No Schwab request.
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { etDate } from "@shared/exchangeCalendar";
import { todayCalendar, type CalendarWeek } from "@shared/todayCalendar";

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
  if (c.state === "loading") return null;
  return (
    <div className="mt-1 space-y-0.5 px-1 text-xs text-muted-foreground" data-testid="today-calendar" data-state={c.state}>
      {c.releases && <p data-testid="today-calendar-releases">{c.releases}</p>}
      {c.earnings && <p data-testid="today-calendar-earnings">{c.earnings}</p>}
      {c.missing && <p className="text-amber-300" data-testid="today-calendar-missing">{c.missing}</p>}
      {c.timesNote && <p data-testid="today-calendar-times" title={c.timesDetail ?? undefined}>{c.timesNote}</p>}
    </div>
  );
}
