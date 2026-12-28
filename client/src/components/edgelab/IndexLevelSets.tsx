// The S&P 500's two level sets on Edge Lab (master list E2): today's nearest expiry and the week's last one, with the
// if-then steps between them. Nothing is worked out here: shared/alphaMarket.ts builds both sets from the same replies
// the Signals tab reads (the same react-query keys, so no second request), and the steps are the Signals card's own.
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import CardDetails from "@/components/CardDetails";
import DefineLevel from "@/components/DefineLevel";
import LevelSetChip from "@/components/levels/LevelSetChip";
import type { LevelSetState } from "@shared/levelBook";
import { Skeleton } from "@/components/ui/skeleton";
import { buildAlphaMarket, PATH_RECORD, type AlphaLevelSet, type MapReply, type Read, type RecordReply } from "@shared/alphaMarket";

const get = async (url: string) => (await apiRequest("GET", url)).json();
const read = <T,>(q: { data?: T; isError: boolean }, why: string): Read<T> => (q.data ? { ok: true, body: q.data } : { ok: false, why });
const TONE: Record<number, string> = { 0: "text-rose-300", 1: "text-amber-200", 2: "text-emerald-300" };

const chipState = (set: AlphaLevelSet, m?: MapReply): LevelSetState =>
  set.state === "not_read" ? "not_read" : m?.dataState === "stale" ? "stale" : m?.dataState === "stale_session" ? "last_session" : "ok";

function SetTile({ set, chip, testId }: { set: AlphaLevelSet; chip: ReactNode; testId: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-border/50 bg-white/[0.03] p-3 shadow-[inset_0_1px_0_rgb(255_255_255/0.05)]" data-testid={testId} data-state={set.state}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h4 className="text-[15px] font-semibold text-foreground">{set.title}</h4>
        {chip}
      </div>
      {set.state === "ok" ? (
        <>
          <dl className="mt-2 grid grid-cols-3 gap-2" data-testid={`${testId}-levels`}>
            {set.levels.map((l, i) => (
              <div key={i} className="min-w-0">
                <dt className="text-[12px] leading-snug text-muted-foreground"><DefineLevel label={l.name} value={l.value} /></dt>
                <dd className={`mt-0.5 font-mono text-[17px] font-semibold tabular-nums ${TONE[i]}`}>{l.value}</dd>
              </div>
            ))}
          </dl>
          {set.note && <p className="mt-2 text-[13px] leading-snug text-amber-200" data-testid={`${testId}-not-current`}>{set.note.charAt(0).toUpperCase()}{set.note.slice(1)}.</p>}
          {set.step && <p className="mt-2 text-[13px] leading-snug text-foreground/90" data-testid={`${testId}-step`}>{set.step}</p>}
        </>
      ) : (
        <p className="mt-2 text-[13px] leading-snug text-muted-foreground" data-testid={`${testId}-note`}>{set.state === "same" ? "Same as today: " : "Not read: "}{set.note}.</p>
      )}
    </div>
  );
}

export default function IndexLevelSets() {
  const today = useQuery<MapReply>({ queryKey: ["/api/odte/map", "$SPX"], queryFn: () => get("/api/odte/map?symbol=%24SPX"), refetchInterval: 60_000, staleTime: 30_000, retry: false });
  const week = useQuery<MapReply>({ queryKey: ["/api/odte/map", "$SPX", "week"], queryFn: () => get("/api/odte/map?symbol=%24SPX&expiry=week"), refetchInterval: 5 * 60_000, staleTime: 2 * 60_000, retry: false });
  const record = useQuery<RecordReply>({ queryKey: ["/api/odte/level-record"], queryFn: () => get("/api/odte/level-record"), staleTime: 10 * 60_000, retry: false });
  const waiting = today.isLoading || week.isLoading;
  const sets = buildAlphaMarket({
    state: { ok: false, why: "shown in the card's header" },
    today: read(today, "the option map did not come back"), week: read(week, "the week's option map did not come back"),
    record: read(record, record.isLoading ? "it is still being read" : "the request failed"),
  }).sets;
  const steps = sets.filter((s) => s.state === "ok");
  return (
    <section className="space-y-2" data-testid="edge-index-levels" aria-label="S&P 500 levels, today and this week">
      <h3 className="text-[11px] uppercase tracking-wider text-muted-foreground">S&amp;P 500 levels</h3>
      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
        {waiting ? [0, 1].map((i) => <Skeleton key={i} className="h-[128px] w-full rounded-xl" />) : (
          <>
            <SetTile set={sets[0]} testId="edge-levels-today" chip={<LevelSetChip set="session" takenAtMs={today.data?.chainAsOfMs ?? null} state={chipState(sets[0], today.data)} reason={sets[0].note} expiry={today.data?.expiry ?? null} testId="edge-levels-today-set-chip" />} />
            <SetTile set={sets[1]} testId="edge-levels-week" chip={<LevelSetChip set="week" takenAtMs={week.data?.chainAsOfMs ?? null} state={chipState(sets[1], week.data)} reason={sets[1].note} expiry={week.data?.expiry ?? null} testId="edge-levels-week-set-chip" />} />
          </>
        )}
      </div>
      {!waiting && steps.length > 0 && (
        <CardDetails id="edge-index-levels" label="Steps and record" lines={[]}>
          {steps.map((s) => (
            <div key={s.title} className="space-y-1.5 pb-1" data-testid={`edge-steps-${s.title === "Today" ? "today" : "week"}`}>
              <p className="text-[13px] font-semibold text-foreground">{s.title}{s.expiry ? `, options that expire ${s.expiry}` : ""}</p>
              {s.headline && <p>{s.headline}</p>}
              <ol className="list-decimal space-y-1 pl-5 text-foreground/90">{s.path.map((p) => <li key={p}>{p}</li>)}</ol>
              {s.record.map((r) => <p key={r}>{r}</p>)}
            </div>
          ))}
          <p>{PATH_RECORD}</p>
        </CardDetails>
      )}
    </section>
  );
}
