// client/src/components/heatseeker/LevelOddsCard.tsx
//
// The level odds (master list H4), on the tab's face under the strike map: each level with its distance, the model's
// chance of touching it by the close, and how often levels given odds like it were reached, with n. It reads the two
// replies the path to the close reads (same query keys, one fetch each) and draws no chart, so it costs the tab a small
// table. S&P 500 only, like the path. Words and rows: shared/levelOdds.ts.
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import CardDetails from "@/components/CardDetails";
import DefineLevel from "@/components/DefineLevel";
import LevelSetChip from "@/components/levels/LevelSetChip";
import { useAiCard } from "@/components/AiContext";
import { etDate } from "@shared/exchangeCalendar";
import { etTimeLabel } from "@shared/etTime";
import { fullDate } from "@shared/fullDate";
import { forwardFreshness } from "@shared/odteFreshness";
import type { WienerMap } from "@shared/odteWiener";
import { ODDS_MIN_N, oddsDetails, oddsPct, oddsRows, oddsScoreChip, oddsVersusBase, type OddsScore } from "@shared/levelOdds";

interface Forward { symbol: string; asOf: string; expiry: string; chainStale?: boolean; chainAsOfMs?: number | null; wiener?: WienerMap }

const TONE: Record<string, string> = { call_wall: "bg-emerald-400", put_wall: "bg-rose-400", gamma_flip: "bg-violet-400", pin: "bg-amber-400" };
const TITLE = "Level odds";

export default function LevelOddsCard() {
  // The path to the close polls the same key while its section is open: then only it asks.
  const q = useQuery<Forward>({
    queryKey: ["/api/odte/forward"],
    queryFn: async () => (await apiRequest("GET", "/api/odte/forward?symbol=%24SPX")).json(),
    refetchInterval: (x: { getObserversCount: () => number }) => (x.getObserversCount() > 1 ? false : 60_000), staleTime: 30_000, refetchOnWindowFocus: true,
  });
  const ledger = useQuery<{ wienerScorecard?: OddsScore }>({
    queryKey: ["/api/odte/map/ledger", "$SPX"],
    queryFn: async () => (await apiRequest("GET", "/api/odte/map/ledger?symbol=%24SPX")).json(),
    staleTime: 10 * 60_000,
  });
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNowMs(Date.now()), 30_000); return () => clearInterval(id); }, []);

  const data = q.data, w = data?.wiener, sc = ledger.data?.wienerScorecard;
  const fresh = useMemo(() => forwardFreshness(data ? { asOf: data.asOf, receivedAtMs: q.dataUpdatedAt, expiry: data.expiry, horizon: w?.horizon ?? null } : null, nowMs), [data, w, q.dataUpdatedAt, nowMs]);
  const usable = !!data && w?.state === "ok" && fresh.state !== "out_of_date" && fresh.state !== "wrong_expiry";
  const rows = useMemo(() => (usable ? oddsRows(w!.levels, sc, ledger.isLoading) : []), [usable, w, sc, ledger.isLoading]);
  const why = usable ? (rows.length ? null : "the map names no level right now") : q.isLoading ? null : !data ? "the 0DTE forward request failed" : w?.state === "ok" ? (fresh.state === "current" ? "the read is not usable" : fresh.reason) : w?.reason ?? "the forward did not include the odds";
  const readAt = data?.chainAsOfMs ? `${etTimeLabel(data.chainAsOfMs)} on ${fullDate(etDate(data.chainAsOfMs))}` : null;
  const details = useMemo(() => (rows.length && data && w ? oddsDetails({ rows, sc, expiry: data.expiry, symbol: data.symbol, spot: w.spot, readAt, next: w.horizon === "next_session", reading: ledger.isLoading }) : []), [rows, sc, data, w, readAt, ledger.isLoading]);
  useAiCard(q.isLoading ? null : {
    id: "heat-odds", order: 30, title: `${TITLE} · S&P 500${data ? ` · exp ${fullDate(data.expiry)}` : ""}`,
    read: rows.length ? `${rows.length} levels; ${oddsScoreChip(sc, ledger.isLoading)}.` : `Not read: ${why ?? "no reason given"}.`,
    readAt, states: data?.chainStale ? ["chain stale"] : [],
    figures: rows.map((r) => ({ label: `${r.name} ${Math.round(r.price)}`, value: `${r.away}${r.touchText ? `; touch by close ${r.touchText}` : ""}${r.record ? `; odds like it happened ${oddsPct(r.record.observed)}` : ""}`, n: r.n, tag: sc?.tested ? "random-walk model, graded" : "random-walk model, untested" })),
    details,
  });
  const better = oddsVersusBase(sc) === "better" && !!sc?.tested;
  const buckets = (sc?.touch.buckets ?? []).filter((b) => b.n >= ODDS_MIN_N && b.stated != null && b.observed != null);

  // The Record column comes with the first scored level: before that the chip above says "untested · n=0 days" once.
  const scored = rows.some((r) => (r.n ?? 0) > 0);

  return (
    <Card data-card="heat-odds" data-testid="level-odds-card" data-state={q.isLoading ? "loading" : rows.length ? "ok" : "not_read"}>
      <CardHeader className="pb-3">
        <CardTitle className="flex flex-wrap items-center gap-x-3 gap-y-1 text-base">
          <span>{TITLE}</span>
          <span className="text-[13px] font-normal text-muted-foreground">S&amp;P 500</span>
          {data && <LevelSetChip set="session" takenAtMs={data.chainAsOfMs ?? null} state={data.chainStale ? "stale" : "ok"} expiry={data.expiry} nameOnly className="font-normal" testId="level-odds-set-chip" />}
          <span className={`rounded-full border px-2.5 py-0.5 text-[13px] font-medium tabular-nums ${better ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-200" : "border-border/60 bg-white/[0.04] text-muted-foreground"}`} data-testid="level-odds-score">{oddsScoreChip(sc, ledger.isLoading)}</span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="min-h-[120px] text-[13px] text-muted-foreground" data-testid="level-odds-wait">{q.isLoading ? "Reading the odds…" : `Not read: ${why}.`}</p>
        ) : (
          <div className={`grid items-start gap-x-10 gap-y-4 ${buckets.length > 0 ? "lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]" : ""}`} data-word-budget="data">
            <table className="w-full text-[13px] tabular-nums" data-testid="level-odds-table">
              <thead className="text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="pb-1.5 pr-2 font-medium">Level</th>
                  <th className="pb-1.5 pr-2 text-right font-medium max-sm:hidden">Away</th>
                  <th className={`pb-1.5 font-medium ${scored ? "w-[72px] pr-2 sm:w-[150px]" : "w-[40%] pl-3 sm:w-1/2 sm:pl-6"}`}>Touch</th>
                  {scored && <th className="pb-1.5 text-right font-medium">Record</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key} className="border-t border-white/[0.06]" data-testid={`odds-${r.key}`}>
                    <td className="py-1.5 pr-2">
                      <span className="flex items-baseline gap-2">
                        <span className={`h-2 w-2 shrink-0 rounded-full ${TONE[r.kind] ?? "bg-slate-400"}`} aria-hidden="true" />
                        {/* On a phone the distance stands beside the price and the name has the line under them to itself. */}
                        <span className="min-w-0 whitespace-nowrap"><span className="mr-2 font-mono text-[14px] font-semibold text-foreground">{Math.round(r.price).toLocaleString("en-US")}</span><span className="font-mono text-muted-foreground sm:hidden">{r.away.replace(/ \(.*/, "")}</span><span className="text-foreground/80 max-sm:block"><DefineLevel label={r.name} value={String(Math.round(r.price))} /></span></span>
                      </span>
                    </td>
                    <td className="whitespace-nowrap py-1.5 pr-2 text-right font-mono text-muted-foreground max-sm:hidden">{r.away.replace(/ \(.*/, "")}</td>
                    <td className={`py-1.5 ${scored ? "pr-2" : "pl-3 sm:pl-6"}`}>
                      {r.touch != null && <span className="relative block overflow-hidden rounded-sm bg-white/[0.05] px-1.5 font-mono leading-5" title={r.touchedToday ? "Traded there earlier today" : undefined}>
                        <span className="absolute inset-y-0 left-0 bg-sky-400/25" style={{ width: `${Math.round(r.touch * 100)}%` }} aria-hidden="true" />
                        <span className="relative whitespace-nowrap">{r.touchText}</span>
                      </span>}
                    </td>
                    {scored && <td className={`whitespace-nowrap py-1.5 text-right font-mono ${r.record ? "text-foreground" : "text-muted-foreground"}`}>{r.recordText}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
            {/* The scorecard itself: what was said against what happened, for each range of odds. */}
            {buckets.length > 0 && (
              <div className="hidden lg:block" data-testid="level-odds-buckets">
                <div className="grid grid-cols-[84px_minmax(0,1fr)_110px] items-center gap-x-3 gap-y-2 text-[13px] tabular-nums">
                  <span className="text-[11px] uppercase tracking-wider text-muted-foreground">Said</span><span className="text-[11px] uppercase tracking-wider text-muted-foreground">Happened</span><span />
                  {buckets.map((b) => (
                    <div key={b.lo} className="contents">
                      <span className="font-mono text-muted-foreground">{oddsPct(b.stated!)}</span>
                      <span className="relative h-2.5 rounded-full bg-white/[0.06]">
                        <span className="absolute inset-y-0 left-0 rounded-full bg-sky-400/50" style={{ width: `${Math.round(b.observed! * 100)}%` }} aria-hidden="true" />
                        <span className="absolute -inset-y-1 w-0.5 bg-foreground" style={{ left: `${Math.min(99.5, b.stated! * 100)}%` }} aria-hidden="true" />
                      </span>
                      <span className="whitespace-nowrap text-right font-mono">{oddsPct(b.observed!)} <span className="text-muted-foreground">n={b.n}</span></span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
        {rows.length > 0 && <CardDetails id="heat-odds" lines={details} className="mt-3" />}
      </CardContent>
    </Card>
  );
}
