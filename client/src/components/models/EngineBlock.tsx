// EngineBlock: the price physics engine on the Models tab, in testing (owner, 2026-12-07, 9:18 PM ET: the
// option-priced ranges stay the main ranges until the engine beats its baseline on history; the engine's
// ranges and touch odds show next to them, tagged "in testing" with their score). Drawn small and muted
// until a horizon passes its history test. Every sentence comes from the server (shared/engineLive.ts and
// shared/engineWords.ts, tested); this file only lays them out. The typed answer is shared/engineTypes.ts,
// which the Models chart can read later to draw the engine's envelopes.
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Badge } from "@/components/ui/badge";
import { fullDate } from "@shared/fullDate";
import { etDate, sessionCloseMs } from "@shared/exchangeCalendar";
import { endedLine } from "@shared/engineWords";
import type { EngineHorizonView, EngineView } from "@shared/engineTypes";

const HORIZON_DAYS: Record<string, number> = { daily: 1, weekly: 5, monthly: 21, quarterly: 63 };
const px = (n: number) => Math.round(n).toLocaleString("en-US");

// The words (with their count of days) come from the server: "passing on 2,197 days".
function testWord(h: EngineHorizonView): { text: string; cls: string } {
  const cls = !h.replay.verdictGiven ? "text-muted-foreground" : h.replay.passes ? "text-emerald-400" : "text-amber-300/90";
  return { text: h.replay.short, cls };
}

function nearest(h: EngineHorizonView) {
  const above = h.levels.filter((l) => l.side === "above").sort((a, b) => a.price - b.price)[0] ?? null;
  const below = h.levels.filter((l) => l.side === "below").sort((a, b) => b.price - a.price)[0] ?? null;
  return [above, below].filter((x): x is NonNullable<typeof x> => x != null);
}

/**
 * The server's answer with any horizon whose last close has come since it was read marked over, with the
 * server's own words (shared/engineWords.ts): the block does not show a decided range until the next read.
 */
function withEnded(v: EngineView, nowMs: number): EngineView {
  if (!v.horizons.some((h) => !h.ended && (sessionCloseMs(h.targetDate) ?? Infinity) <= nowMs)) return v;
  return {
    ...v,
    horizons: v.horizons.map((h) => {
      if (h.ended || (sessionCloseMs(h.targetDate) ?? Infinity) > nowMs) return h;
      const line = endedLine(h.h, h.targetDate, etDate(nowMs));
      return { ...h, ended: true, endedLine: line, rangeLine: line, touchLine: line, levels: [] };
    }),
  };
}

export default function EngineBlock({ horizon }: { horizon: string }) {
  const { data: raw, isLoading, isError } = useQuery<EngineView>({
    queryKey: ["/api/models/engine", "SPX"],
    queryFn: async () => (await apiRequest("GET", "/api/models/engine?symbol=SPX")).json(),
    refetchInterval: 5 * 60_000,
    staleTime: 4 * 60_000,
  });
  // Draw again at the next horizon's close, so its range is not shown after it.
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    // Only closes still ahead: a horizon whose close has passed stays unmarked in `raw` until the next fetch,
    // and counting it again would redraw the block every second until then.
    const now = Date.now();
    const next = Math.min(...(raw?.horizons ?? []).filter((h) => !h.ended).map((h) => sessionCloseMs(h.targetDate) ?? Infinity).filter((ms) => ms > now));
    if (!Number.isFinite(next)) return;
    const wait = next - now;
    if (wait > 2 ** 31 - 1) return;
    const t = setTimeout(() => setNowMs(Date.now()), Math.max(0, wait) + 1000);
    return () => clearTimeout(t);
  }, [raw, nowMs]);
  const data = raw ? withEnded(raw, Math.max(nowMs, Date.now())) : raw;
  const active = data?.horizons.find((h) => h.h === HORIZON_DAYS[horizon]) ?? null;
  const anyPassing = !!data?.horizons.some((h) => h.replay.passes);
  return (
    <section
      className={`rounded-lg border px-3 py-2 text-[12px] leading-snug ${anyPassing ? "border-border bg-card/40 text-foreground/90" : "border-border/40 bg-card/20 text-muted-foreground"}`}
      data-testid="models-engine"
      data-state={data?.state ?? (isError ? "error" : "loading")}
      aria-label="Physics engine, in testing"
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-mono text-[11px] uppercase tracking-widest">Physics engine</span>
        <Badge variant="outline" className="border-border/60 font-mono text-[10px] text-muted-foreground">in testing</Badge>
        {data?.anchorDate && data.anchorClose != null && (
          <span className="text-[11px]">from the {fullDate(data.anchorDate)} close of {px(data.anchorClose)}</span>
        )}
      </div>
      {isLoading && <p className="mt-1">Reading the engine.</p>}
      {isError && <p className="mt-1">The engine could not be read just now.</p>}
      {data && data.state !== "ok" && (
        <p className="mt-1" data-testid="models-engine-reason">
          {data.state === "warming"
            ? `No ranges yet: ${data.reason ?? (data.replayStatus?.state === "running" ? "the history test is running" : "the history test has not run yet")}.`
            : `Not available: ${data.reason ?? "no reason given"}.`}
        </p>
      )}
      {data?.state === "ok" && (
        <>
          <ul className="mt-1.5 space-y-0.5" data-testid="models-engine-ranges">
            {/* This view's own range on the face; the other views' are in the Details (R-M7). */}
            {data.horizons.filter((h) => (active ? h === active : true)).map((h) => {
              const t = testWord(h);
              return (
                <li key={h.h} className={`flex flex-wrap gap-x-1.5 ${h.h === active?.h ? "text-foreground/90" : ""}`} data-testid={`models-engine-h${h.h}`}>
                  <span className="font-mono">{h.label}</span>
                  {h.ended ? (
                    // Its last close is in and the bar is not stored yet: the outcome is decided, so no range.
                    <span data-testid={`models-engine-h${h.h}-ended`}>{h.endedLine}</span>
                  ) : (
                    <>
                      <span>by {fullDate(h.targetDate)}:</span>
                      <span>{px(h.engine.q10)} to {px(h.engine.q90)}</span>
                      <span>(middle half {px(h.engine.q25)} to {px(h.engine.q75)})</span>
                    </>
                  )}
                  <span>· history test <span className={t.cls}>{t.text}</span></span>
                </li>
              );
            })}
          </ul>
          <details className="mt-1.5">
            <summary className="flex min-h-[24px] cursor-pointer items-center text-[11px]">How the engine is tested, and its limits</summary>
            <div className="mt-1 space-y-1">
              {data.regime && <p data-testid="models-engine-regime">{data.regime.line}</p>}
              {data.horizons.filter((h) => active && h !== active).map((h) => <p key={h.h} data-testid={`models-engine-h${h.h}`}>{h.label}: {h.ended ? h.endedLine : `by ${fullDate(h.targetDate)}, ${px(h.engine.q10)} to ${px(h.engine.q90)} (middle half ${px(h.engine.q25)} to ${px(h.engine.q75)})`} · history test {testWord(h).text}</p>)}
          {active && (
            <div className="mt-1.5 space-y-1" data-testid="models-engine-active">
              <p>{active.replay.line}</p>
              {active.ended ? (
                <p>{active.endedLine}</p>
              ) : (
                <>
                  {nearest(active).map((l) => <p key={`${l.kind}-${l.price}`}>{l.words}</p>)}
                  {active.levels.length === 0 && <p>{active.touchLine}</p>}
                </>
              )}
            </div>
          )}
              {active && !active.ended && <p>{active.rangeLine}</p>}
              {active && <p>{active.record.line}</p>}
              {active && active.levels.length > 0 && <p>{active.touchLine}</p>}
              {data.regime && <p>{data.regime.alarmLine}</p>}
              {data.terrainLine && <p>{data.terrainLine}</p>}
              {data.dataSpan && (
                <p>
                  History: {data.dataSpan.bars.toLocaleString("en-US")} daily bars of SPX from Schwab, {fullDate(data.dataSpan.firstDate)} to {fullDate(data.dataSpan.lastDate)} (about {data.dataSpan.years} years).
                  {data.replay ? ` The history test last ran in ${(data.replay.runtimeMs / 1000).toFixed(1)} seconds of work.` : ""}
                </p>
              )}
              {data.replay && (
                <ul className="list-disc space-y-0.5 pl-4">
                  {data.replay.passRule.map((r) => <li key={r}>{r}</li>)}
                </ul>
              )}
              <ul className="list-disc space-y-0.5 pl-4">
                {data.limits.map((l) => <li key={l}>{l}</li>)}
              </ul>
            </div>
          </details>
        </>
      )}
    </section>
  );
}
