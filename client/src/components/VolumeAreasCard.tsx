// client/src/components/VolumeAreasCard.tsx
//
// Unusual-volume price areas for the chart's ticker (owner direction, 2026-12-06): the prices where volume
// far above its usual traded over the last ten sessions, as a ladder with the price marked in it. Everything
// shown is worked out on the server (server/volumeAreas.ts, rules in shared/volumeAreas.ts); this file draws.
// Each area carries the numbers it rests on. No forecast and no claim about who traded.
import { Fragment, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import UnavailablePanel from "@/components/UnavailablePanel";
import ShareImageButtons from "@/components/ShareImageButtons";
import { etDayTimeLabel } from "@shared/etTime";
import { areaDates, areaMoney, areaPx, LONG_MULTIPLE, type LongAreas, type VolumeArea, type VolumeAreas } from "@shared/volumeAreas";
import { volumeAreasShareCard } from "@shared/shareCard";

interface Resp extends VolumeAreas { symbol: string; asOfMs: number | null; line: string; notes: string[]; record?: { ticker: string; all: string } | null; long?: LongAreas & { line: string; notes: string[] } }

type View = "10 sessions" | "1 year";
const VIEWS: readonly View[] = ["10 sessions", "1 year"];

const TONE: Record<VolumeArea["where"], string> = { above: "text-emerald-300", below: "text-rose-300", at: "text-amber-300" };

export default function VolumeAreasCard({ symbol }: { symbol: string }) {
  const q = useQuery<Resp>({
    queryKey: ["/api/volume-areas", symbol],
    queryFn: async () => (await apiRequest("GET", `/api/volume-areas?symbol=${encodeURIComponent(symbol)}`)).json(),
    refetchInterval: 5 * 60_000,
    staleTime: 2 * 60_000,
    retry: false,
  });
  const d = q.data;
  // Ten sessions of five-minute bars, or a year of daily bars for the longer-dated levels (R-C13).
  const [view, setView] = useState<View>("10 sessions");
  const long = d?.long ?? null;
  const longMax = (long?.levels ?? []).reduce((m, a) => Math.max(m, a.dollars), 0);
  const areas = d?.areas ?? [];
  const max = areas.reduce((m, a) => Math.max(m, a.dollars), 0);
  // The price row goes above the first area that sits below the price.
  const priceBefore = areas.findIndex((a) => a.where === "below");
  const shareCard = () => (d && d.areas.length ? volumeAreasShareCard(symbol, { ...d, readLabel: etDayTimeLabel(d.asOfMs) }) : null);
  return (
    <Card data-testid="volume-areas-card">
      <CardHeader className="pb-2">
        <CardTitle className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-semibold">
          <span>Unusual-volume areas · {symbol}</span>
          {d?.last != null && <span className="font-mono font-normal text-muted-foreground">last regular-session price {areaPx(d.last)}</span>}
          {d?.asOfMs != null && <span className="text-xs font-normal text-muted-foreground" data-testid="volume-areas-asof">bars to {etDayTimeLabel(d.asOfMs)}</span>}
          {areas.length > 0 && <span className="ml-auto"><ShareImageButtons testId="volume-areas-share" card={shareCard} /></span>}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {q.isLoading ? (
          <p className="text-sm text-muted-foreground">Reading five-minute bars…</p>
        ) : q.isError || !d ? (
          <UnavailablePanel title={`Unusual-volume areas · ${symbol}`} error={q.error} testId="volume-areas-unavailable" />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex overflow-hidden rounded-md border border-border/50" role="group" aria-label="Window" data-testid="volume-areas-view">
                {VIEWS.map((v) => (
                  <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} data-testid={`volume-areas-view-${v === "1 year" ? "year" : "sessions"}`}
                    className={`min-h-[44px] whitespace-nowrap px-3 text-[12px] font-semibold lg:min-h-[30px] ${view === v ? "bg-foreground/15 text-foreground" : "text-muted-foreground hover:text-foreground"}`}>{v}</button>
                ))}
              </div>
              <span className="rounded-full border border-border/50 px-2 py-0.5 text-[11px] text-muted-foreground" data-testid="volume-areas-sessions-chip">dates are trading sessions, not option expiries</span>
            </div>
            {view === "1 year" ? (
              <>
                <p className={`text-sm ${long?.state === "ok" ? "text-foreground" : "text-amber-300"}`} data-testid="volume-areas-long-line">{long ? long.line : "Not read: this server did not send the one-year levels."}</p>
                {long && long.levels.length > 0 && (
                  <div className="hscroll-contain w-fit max-w-full rounded border border-border/40" data-testid="volume-areas-long-ladder">
                    <table className="w-auto min-w-[520px] font-mono text-[11px]">
                      <thead>
                        <tr className="text-left text-muted-foreground">
                          <th className="px-2 py-1 font-semibold">Level</th>
                          <th className="px-2 py-1 font-semibold">Unusual dollars</th>
                          <th className="px-2 py-1 font-semibold">Sessions it traded</th>
                          <th className="px-2 py-1 text-right font-semibold">Most, against usual</th>
                          <th className="px-2 py-1 text-right font-semibold">From price</th>
                        </tr>
                      </thead>
                      <tbody>
                        {long.levels.map((a, i) => (
                          <tr key={a.price} data-testid={`volume-areas-long-row-${i}`} className="border-t border-border/30">
                            <td className={`px-2 py-0.5 tabular-nums ${TONE[a.where]}`}>{areaPx(a.price)}</td>
                            <td className="px-2 py-0.5">
                              <div className="flex items-center gap-2">
                                <div className="h-2.5 w-28 shrink-0 rounded-sm bg-foreground/5 sm:w-40"><div className="h-full rounded-sm bg-blue-600/70" style={{ width: `${longMax > 0 ? Math.max(3, (a.dollars / longMax) * 100) : 0}%` }} /></div>
                                <span className="tabular-nums text-foreground">{areaMoney(a.dollars)}</span>
                              </div>
                            </td>
                            <td className="px-2 py-0.5 tabular-nums text-foreground">{areaDates(a.dayList)}</td>
                            <td className="px-2 py-0.5 text-right tabular-nums text-muted-foreground">{a.multiple.toFixed(1)}x</td>
                            <td className={`px-2 py-0.5 text-right tabular-nums ${TONE[a.where]}`}>{a.where === "at" ? "at the price" : `${a.awayPct.toFixed(1)}% ${a.where}`}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            ) : (
            <>
            <p className={`text-sm ${d.state === "ok" ? "text-foreground" : "text-amber-300"}`} data-testid="volume-areas-line">{d.line}</p>
            {areas.length > 0 && (
              <div className="hscroll-contain w-fit max-w-full rounded border border-border/40" data-testid="volume-areas-ladder">
                <table className="w-auto min-w-[520px] font-mono text-[11px]">
                  <thead>
                    <tr className="text-left text-muted-foreground">
                      <th className="px-2 py-1 font-semibold">Area</th>
                      <th className="px-2 py-1 font-semibold">Unusual dollars</th>
                      <th className="px-2 py-1 font-semibold">Sessions it traded</th>
                      <th className="px-2 py-1 text-right font-semibold">Bars</th>
                      <th className="px-2 py-1 text-right font-semibold">From price</th>
                    </tr>
                  </thead>
                  <tbody>
                    {areas.map((a, i) => (
                      <Fragment key={a.low}>
                        {i === priceBefore && <PriceRow last={d.last} />}
                        <tr data-testid={`volume-areas-row-${i}`} className="border-t border-border/30">
                          <td className={`px-2 py-0.5 tabular-nums ${TONE[a.where]}`}>{areaPx(a.low)} to {areaPx(a.high)}</td>
                          <td className="px-2 py-0.5">
                            <div className="flex items-center gap-2">
                              <div className="h-2.5 w-28 shrink-0 rounded-sm bg-foreground/5 sm:w-40">
                                <div className="h-full rounded-sm bg-blue-600/70" style={{ width: `${max > 0 ? Math.max(3, (a.dollars / max) * 100) : 0}%` }} />
                              </div>
                              <span className="tabular-nums text-foreground">{areaMoney(a.dollars)}</span>
                              <span className="text-muted-foreground">{Math.round(a.share * 100)}%</span>
                              {a.around > 0 && a.around >= a.dollars * 0.1 && <span className="text-muted-foreground" data-testid={`volume-areas-around-${i}`}>+{areaMoney(a.around)} just around it</span>}
                            </div>
                          </td>
                          <td className="px-2 py-0.5 tabular-nums text-foreground" data-testid={`volume-areas-dates-${i}`}>{areaDates(a.dayList)}</td>
                          <td className="px-2 py-0.5 text-right tabular-nums text-muted-foreground">{a.bars}</td>
                          <td className={`px-2 py-0.5 text-right tabular-nums ${TONE[a.where]}`}>{a.where === "at" ? "price is inside" : `${a.awayPct.toFixed(1)}% ${a.where}`}</td>
                        </tr>
                      </Fragment>
                    ))}
                    {priceBefore === -1 && <PriceRow last={d.last} />}
                  </tbody>
                </table>
              </div>
            )}
            </>
            )}
            {/* The basis and record lines sit behind Details (owner review, Dec 20, 2026, R-C13 and R-X3). */}
            <details className="text-xs text-muted-foreground" data-testid="volume-areas-method">
              <summary className="bc-sum inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center underline underline-offset-2 lg:min-h-[28px]">Details</summary>
              <div className="mt-1 space-y-1.5">
                <p data-testid="volume-areas-basis">
                  {d.sessions} sessions, {d.barsRead.toLocaleString("en-US")} five-minute bars read; {d.unusualBars} were unusual{d.allDollars > 0 && d.unusualBars > 0 ? `, holding ${areaMoney(d.unusualDollars)} of ${areaMoney(d.allDollars)} traded` : ""}. Share is of the unusual dollars{d.areas.length > 0 ? `; the areas listed hold ${Math.round(d.shownShare * 100)}% of them` : ""}.
                </p>
                {long && <p data-testid="volume-areas-long-basis">One year: {long.sessions} daily bars{long.from && long.to ? `, ${areaDates([long.from])} to ${areaDates([long.to])}` : ""}; {long.unusualDays} sessions traded at least {LONG_MULTIPLE} times their usual volume (n={long.unusualDays}).{long.state !== "ok" && long.reason ? ` Not read: ${long.reason}.` : ""}</p>}
                {d.record && (
                  <div className="space-y-1" data-testid="volume-areas-record">
                    <p>{d.record.ticker}</p>
                    <p>{d.record.all}</p>
                  </div>
                )}
                {d.notes.map((n) => <p key={n}>{n}</p>)}
                {long?.notes.map((n) => <p key={n}>{n}</p>)}
              </div>
            </details>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function PriceRow({ last }: { last: number | null }) {
  if (last == null) return null;
  return (
    <tr data-testid="volume-areas-price-row" aria-label={`price ${last}`}>
      <td colSpan={5} className="p-0">
        <div className="flex items-center gap-2">
          <span className="rounded bg-foreground px-1 font-mono text-[10px] font-semibold text-background">price {areaPx(last)}</span>
          <span className="h-0 flex-1 border-t border-dashed border-foreground/60" />
        </div>
      </td>
    </tr>
  );
}
