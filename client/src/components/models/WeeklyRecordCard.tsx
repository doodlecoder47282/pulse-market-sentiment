// client/src/components/models/WeeklyRecordCard.tsx
//
// The one weekly record (R-X4) and what is said about a trained forecast (R-M1), as one card on the Models tab. The
// rows, the counts and the forecast's test are the server's (/api/weekly-record); the words are shared/weeklyRecord.ts
// and shared/forecastView.ts, so the tests count them in every state. No forecast line is drawn unless the server says
// a model passed its test and gives today's lines.
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { livePoll } from "@/lib/pollInterval";
import CardDetails from "@/components/CardDetails";
import ErrorBoundary from "@/components/ErrorBoundary";
import { etTimeLabel } from "@shared/etTime";
import { FORECAST_LINES, forecastDetails, forecastFace, type ForecastToday, type ForecastView } from "@shared/forecastView";
import { CARD_TITLE, weeklyDetails, weeklyFace, weeklyFaceText, type WeeklyView } from "@shared/weeklyRecord";

type Reply = WeeklyView & { forecast: ForecastView | null };
const px = (n: number) => Math.round(n).toLocaleString("en-US");

/** Three straight lines from the morning's price to the model's three closes. */
function ForecastLines({ t }: { t: ForecastToday }) {
  const pad = Math.max(t.upper - t.lower, t.spot * 0.001) * 0.2;
  const hi = Math.max(t.upper, t.spot) + pad, lo = Math.min(t.lower, t.spot) - pad;
  const y = (p: number) => 6 + ((hi - p) / (hi - lo)) * 84;
  const line = [["upper", t.upper, "stroke-emerald-300 text-emerald-300"], ["base", t.base, "stroke-foreground text-foreground"], ["lower", t.lower, "stroke-rose-300 text-rose-300"]] as const;
  return (
    <div className="mt-2 flex items-stretch gap-3" data-testid="models-forecast-lines">
      <svg viewBox="0 0 200 96" preserveAspectRatio="none" className="h-24 min-w-0 flex-1" role="img" aria-label="A model's three lines to today's close">
        {line.map(([k, v, c]) => <line key={k} x1="0" y1={y(t.spot)} x2="200" y2={y(v)} className={c} strokeWidth="2" vectorEffect="non-scaling-stroke" />)}
      </svg>
      <div className="flex shrink-0 flex-col justify-between py-1 text-[12px]">
        {line.map(([k, v, c]) => <span key={k} className="flex justify-between gap-2"><span className="text-muted-foreground">{FORECAST_LINES[k]}</span><span className={`font-mono tabular-nums ${c}`}>{px(v)}</span></span>)}
      </div>
    </div>
  );
}

export function WeeklyRecordBody() {
  const q = useQuery<Reply>({
    queryKey: ["/api/weekly-record"],
    queryFn: async () => (await apiRequest("GET", "/api/weekly-record")).json(),
    refetchInterval: livePoll(5 * 60_000), staleTime: 60_000, retry: false,
  });
  const v = q.data ?? null, f = v?.forecast ?? null;
  const face = weeklyFace(v, q.isError);
  const forecast = v ? forecastFace(f) : null;
  const share = f ? Math.min(1, f.recorded / f.needed) : 0;
  return (
    <section className="rounded-2xl border border-border/50 bg-card/60 p-4 sm:p-5" data-testid="models-weekly-record" data-state={q.isLoading ? "loading" : v ? v.state : "not_read"} data-forecast={f?.state ?? ""} aria-label={CARD_TITLE}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="text-base font-semibold tracking-tight text-foreground">{CARD_TITLE}</h2>
        {face.week && <span className="text-[12px] text-muted-foreground" data-testid="models-weekly-week">{face.week}</span>}
      </div>
      {face.note && <p className={`mt-2 text-[13px] ${q.isError && !v ? "text-amber-300" : "text-muted-foreground"}`} data-testid="models-weekly-note">{face.note}</p>}
      {face.tiles.length > 0 && (
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {face.tiles.map((t) => (
            <div key={t.label} className="rounded-xl border border-border/50 bg-background/30 p-3" data-testid="models-weekly-tile">
              <div className="text-[12px] text-muted-foreground">{t.label}</div>
              <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="text-lg font-semibold tabular-nums text-foreground">{t.value}</span>
                <span className="text-[12px] tabular-nums text-muted-foreground">{t.sub}</span>
              </div>
            </div>
          ))}
        </div>
      )}
      {forecast && (
        <div className="mt-3" data-testid="models-forecast" data-state={f?.state ?? "not_read"}>
          <p className="text-[13px] tabular-nums text-muted-foreground" data-testid="models-forecast-line">{forecast}</p>
          {f && (f.state === "none" || f.state === "waiting") && (
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-border/50" aria-hidden="true"><div className="h-full rounded-full bg-cyan-400/70" style={{ width: `${share * 100}%` }} /></div>
          )}
          {f?.state === "passed" && f.today && <ForecastLines t={f.today} />}
        </div>
      )}
      <div className="mt-3">
        <CardDetails
          id="models-weekly-record"
          lines={v ? [...forecastDetails(f), ...weeklyDetails(v)] : []}
          ai={{
            title: "Weekly record (every tab's saved levels and ranges, and the forecast)", order: 3.5,
            read: [weeklyFaceText(face), forecast].filter(Boolean).join(" "),
            readAt: v ? etTimeLabel(v.asOfMs) : null,
            states: [q.isError && v ? "the latest refresh failed; last read shown" : null, !v && !q.isLoading ? "not read" : null].filter((x): x is string => !!x),
          }}
        />
      </div>
    </section>
  );
}

/** The weekly record: the same card on the tab and on a board. It covers every tab's symbols, so it brings no SPX-only line. */
export function ModelsWeeklyRecordCard() {
  return <ErrorBoundary label="Weekly record"><WeeklyRecordBody /></ErrorBoundary>;
}
