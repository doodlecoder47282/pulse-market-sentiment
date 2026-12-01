// client/src/components/TickerReadCard.tsx
//
// TR2 (owner, 2026-12-01): the read for one ticker. Every level on one list tagged by its source (gamma map,
// option pricing, chart, off-exchange), ordered by distance, with the priced chance of the week finishing
// past it and a mark where two sources agree; then the short sentences in a fixed order. No score and no
// direction: shared/tickerRead.ts. It reuses the requests the cards below already make (same query keys).
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { etDayTimeLabel } from "@shared/etTime";
import { rangeOf, type RangeBucket } from "@shared/impliedRange";
import { OFF_EXCHANGE_MIN_PRINTS } from "@shared/offExchange";
import { levelLine, tickerRead, READ_BASIS, type SourcedLevel, type StrengthRow } from "@shared/tickerRead";

interface RangeResp { state: string; spot: number | null; expiry: string | null; expiryLabel: string | null; sessionsLeft: number | null; implied: { state: "ok" | "unavailable"; step: number | null; buckets: RangeBucket[] } }
interface Heat { spot?: number; levels?: { callWall: number | null; putWall: number | null; gammaFlip: number | null } }
interface OffEx { state: string; levels: Array<{ price: number }>; sample?: { offExchangePrints: number } }
interface Ctx { state: string; reason: string | null; spot: number | null; priceTimeMs: number | null; priceDay?: string | null; chartLevels: SourcedLevel[]; strength: StrengthRow[]; market: string }
interface Cal { nextEarnings: { date: string; timingLabel: string } | null }

const get = (url: string) => async () => (await apiRequest("GET", url)).json();
const shortDay = (iso: string) => { const d = new Date(`${iso}T12:00:00Z`); return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" }); };

export default function TickerReadCard({ symbol }: { symbol: string }) {
  const s = encodeURIComponent(symbol);
  const common = { refetchInterval: 5 * 60_000, staleTime: 2 * 60_000, retry: false } as const;
  const ctx = useQuery<Ctx>({ queryKey: ["/api/ticker-context", symbol], queryFn: get(`/api/ticker-context?symbol=${s}`), refetchInterval: 60_000, staleTime: 30_000, retry: false });
  const range = useQuery<RangeResp>({ queryKey: ["/api/ticker-range", symbol], queryFn: get(`/api/ticker-range?symbol=${s}`), ...common });
  const heat = useQuery<Heat>({ queryKey: ["/api/heatmap/thermal", symbol, "gex", 45], queryFn: get(`/api/heatmap/thermal?symbol=${s}&greek=gex&dte=45`), ...common });
  const offx = useQuery<OffEx>({ queryKey: ["/api/offexchange/levels", symbol], queryFn: get(`/api/offexchange/levels?symbol=${s}&days=30`), refetchInterval: 30_000, staleTime: 15_000, retry: false });
  const cal = useQuery<Cal>({ queryKey: ["/api/ticker-calendar", symbol], queryFn: get(`/api/ticker-calendar?symbol=${s}`), staleTime: 30 * 60_000, retry: false });

  const name = symbol.replace(/^\$/, "");
  const view = useMemo(() => {
    const spot = ctx.data?.spot ?? range.data?.spot ?? heat.data?.spot ?? null;
    if (spot == null || !(spot > 0)) return null;
    const levels: SourcedLevel[] = [];
    const lv = heat.data?.levels;
    if (lv?.callWall) levels.push({ price: lv.callWall, name: "ceiling", source: "gamma map" });
    if (lv?.putWall) levels.push({ price: lv.putWall, name: "floor", source: "gamma map" });
    if (lv?.gammaFlip) levels.push({ price: lv.gammaFlip, name: "turning point", source: "gamma map" });
    const ok = range.data?.state === "ok" && range.data.implied.state === "ok";
    const r = ok ? rangeOf(range.data!.implied.buckets) : null;
    if (ctx.data?.state === "ok") levels.push(...ctx.data.chartLevels);
    // Off-exchange levels only from a sample large enough for its own card to read.
    if (offx.data?.state === "ok" && (offx.data.sample?.offExchangePrints ?? 0) >= OFF_EXCHANGE_MIN_PRINTS) offx.data.levels.forEach((l, k) => levels.push({ price: l.price, name: k === 0 ? "most-traded off-exchange price" : `#${k + 1} off-exchange price`, source: "off-exchange" }));
    const e = cal.data?.nextEarnings;
    const scheduled: string[] = [];
    if (e?.date) scheduled.push(`earnings ${shortDay(e.date)}${e.timingLabel ? `, ${e.timingLabel.toLowerCase()}` : ""}${range.data?.expiry && (e.date < range.data.expiry || (e.date === range.data.expiry && /before/i.test(e.timingLabel ?? ""))) ? " (before this week's options expire, so the priced range includes it)" : ""}`);
    const sl = range.data?.sessionsLeft;
    return tickerRead({
      symbol: name, spot, levels, step: ok ? range.data!.implied.step : null, buckets: ok ? range.data!.implied.buckets : null,
      when: ok && range.data!.expiryLabel ? (sl != null && sl <= 0 ? "at today's close" : `by the close on ${range.data!.expiryLabel}`) : null,
      range: r, turningPoint: lv?.gammaFlip ?? null, strength: ctx.data?.state === "ok" ? ctx.data.strength : null, marketName: ctx.data?.market, scheduled,
    });
  }, [ctx.data, range.data, heat.data, offx.data, cal.data, name]);

  const spot = ctx.data?.spot ?? range.data?.spot ?? heat.data?.spot ?? null;
  const loading = ctx.isLoading && range.isLoading && heat.isLoading;
  const missing = [
    ctx.isError || ctx.data?.state === "unavailable" ? "chart levels and the comparison with SPY" : null,
    range.isError || (range.data && (range.data.state !== "ok" || range.data.implied.state !== "ok")) ? "the option-priced range" : null,
    heat.isError ? "the gamma map's levels" : null,
    offx.isError || (offx.data && (offx.data.state !== "ok" || (offx.data.sample?.offExchangePrints ?? 0) < OFF_EXCHANGE_MIN_PRINTS)) ? "off-exchange levels (none, or too few sampled trades)" : null,
  ].filter(Boolean) as string[];
  const waiting = [
    ctx.isLoading ? "chart levels" : null, range.isLoading ? "the option-priced range" : null, heat.isLoading ? "the gamma map's levels" : null, offx.isLoading ? "off-exchange levels" : null,
  ].filter(Boolean) as string[];
  return (
    <Card data-testid="ticker-read-card">
      <CardHeader className="pb-2">
        <CardTitle className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm font-semibold">
          <span>The read · {name}{spot ? <span className="ml-2 font-mono font-normal text-muted-foreground">price {spot >= 1000 ? spot.toLocaleString("en-US", { maximumFractionDigits: 0 }) : spot.toFixed(2)}</span> : null}</span>
          {ctx.data?.priceTimeMs ? <span className="text-[11px] font-normal text-muted-foreground" data-testid="ticker-read-asof">price read {etDayTimeLabel(ctx.data.priceTimeMs)}</span> : ctx.data?.priceDay ? <span className="text-[11px] font-normal text-muted-foreground" data-testid="ticker-read-asof">price from the {ctx.data.priceDay} session</span> : null}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {loading ? (
          <p className="text-sm text-muted-foreground">Putting the read together…</p>
        ) : !view || view.lines.length === 0 ? (
          <p className="text-sm text-amber-300" data-testid="ticker-read-empty">Nothing to read for {name} just now: no price or no levels came back.</p>
        ) : (
          <>
            <ul className="space-y-1.5 text-sm" data-testid="ticker-read-lines">
              {view.lines.map((l) => <li key={l.key} data-testid={`ticker-read-${l.key}`} className={l.key === "ifthen" ? "border-t border-border/50 pt-1.5 text-foreground" : "text-foreground"}>{l.text}</li>)}
            </ul>
            <details className="text-[12px] text-muted-foreground" data-testid="ticker-read-levels">
              <summary className="flex min-h-[44px] cursor-pointer items-center lg:min-h-0">Every labelled level, nearest first ({view.levels.length}{view.agreeing ? `; ${view.agreeing} where two sources agree` : ""})</summary>
              <ul className="mt-1 space-y-1 font-mono text-[11px]">
                {view.levels.map((l) => <li key={`${l.side}-${l.price}`} className={l.agrees ? "text-foreground" : undefined}>{levelLine(l, spot as number)}</li>)}
              </ul>
              <p className="mt-2">{READ_BASIS}</p>
            </details>
          </>
        )}
        {!loading && waiting.length > 0 && <p className="text-[12px] text-muted-foreground" data-testid="ticker-read-waiting">Still reading: {waiting.join("; ")}.</p>}
        {!loading && missing.length > 0 && <p className="text-[12px] text-amber-200/90" data-testid="ticker-read-missing">Not in this read: {missing.join("; ")}.</p>}
      </CardContent>
    </Card>
  );
}
