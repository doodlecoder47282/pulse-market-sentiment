// client/src/components/TickerRangeCard.tsx
//
// TR1 (owner, 2026-12-01: "the PDF calculation ... to calculate future candle closes"; a friend's challenge,
// "show me this information is useful and give me a prediction"): where the options market prices this
// ticker to finish at the week's last expiry, the priced chance of finishing past each gamma-map level, and
// how that pricing has done. It is the market's pricing with its record beside it, not a forecast of ours
// and not a direction. Wording and rules: shared/impliedRange.ts.
import LevelSetChip from "@/components/levels/LevelSetChip";
import { EXPOSURE_MAP_DTE, MAP_LEVEL_WORDS } from "@shared/tickerHeatmap";
import { nextAskMs } from "@shared/retrySoon";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import UnavailablePanel from "@/components/UnavailablePanel";
import DataStateChip from "@/components/DataStateChip";
import { etDayTimeLabel } from "@shared/etTime";
import { notSavedLine, rangeRead, roughLine, savedRangeLine, type RangeBucket, type RangeRecordSummary } from "@shared/impliedRange";

interface Resp {
  state: "ok" | "demo" | "unsupported" | "unavailable";
  symbol: string; reason: string | null; spot: number | null;
  expiry: string | null; expiryLabel: string | null; sessionsLeft: number | null;
  implied: { state: "ok" | "unavailable"; reason: string | null; step: number | null; strikes: number; buckets: RangeBucket[]; series?: string | null; rough?: number | null };
  strikesSeen?: { all: number; lo: number | null; hi: number | null; quoted: number; quotedLo: number | null; quotedHi: number | null; plan: string | null; sent: number | null } | null;
  straddle: number | null;
  chain: { asOfMs: number | null; stale: boolean; staleReason: string | null; lastSession: boolean } | null;
  saved: { takenDay: string; readMs: number; spot: number; q10: number | null; q25: number | null; q75: number | null; q90: number | null } | null;
  record: { ticker: RangeRecordSummary; all: RangeRecordSummary } | null;
  basis: string;
}
interface Heat { levels?: { callWall: number | null; putWall: number | null; gammaFlip: number | null }; chain?: { asOfMs: number | null; stale?: boolean; lastSession?: boolean } | null }

/** The strip: the middle 80% as a light band, the middle half darker, a tick at the price. */
function Strip({ q10, q25, q50, q75, q90, spot }: { q10: number; q25: number | null; q50: number | null; q75: number | null; q90: number; spot: number }) {
  const pad = (q90 - q10) * 0.12 || 1;
  const lo = Math.min(q10, spot) - pad, hi = Math.max(q90, spot) + pad;
  const at = (v: number) => `${(((v - lo) / (hi - lo)) * 100).toFixed(2)}%`;
  const w = (a: number, b: number) => `${(((b - a) / (hi - lo)) * 100).toFixed(2)}%`;
  const f = (n: number) => (spot >= 1000 ? n.toLocaleString("en-US", { maximumFractionDigits: 0 }) : n.toFixed(2));
  return (
    <div className="pt-1" data-testid="ticker-range-strip" role="img" aria-label={`Priced 8 times in 10: ${f(q10)} to ${f(q90)}; price now ${f(spot)}`}>
      <div className="relative h-6 rounded bg-background/60">
        <div className="absolute inset-y-1 rounded bg-sky-500/25" style={{ left: at(q10), width: w(q10, q90) }} />
        {q25 != null && q75 != null && <div className="absolute inset-y-1 rounded bg-sky-500/50" style={{ left: at(q25), width: w(q25, q75) }} />}
        {q50 != null && <div className="absolute inset-y-0 w-px bg-sky-200/80" style={{ left: at(q50) }} />}
        <div className="absolute inset-y-0 w-0.5 bg-foreground" style={{ left: at(spot) }} />
      </div>
      <div className="relative mt-1 h-4 font-mono text-[11px] tabular-nums text-muted-foreground">
        <span className="absolute -translate-x-1/2" style={{ left: at(q10) }}>{f(q10)}</span>
        <span className="absolute -translate-x-1/2" style={{ left: at(q90) }}>{f(q90)}</span>
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground" aria-hidden="true">Light band: 8 times in 10. Dark band: half the time. Thin line: the centre. Solid line: the price now, {f(spot)}.</p>
    </div>
  );
}

// Asks again soon while a read is empty for a passing reason (shared/retrySoon.ts).
// A failed request's own message is the reason; an answer that is empty without saying why is not retried early.
const askAgain = (normalMs: number, isRead: (d: any) => boolean) => (q: { state: { data: unknown; error: unknown; status: string; dataUpdateCount: number; errorUpdateCount: number } }) => {
  const failed = q.state.status === "error";
  const reason = failed ? String((q.state.error as any)?.message ?? "") : (q.state.data as any)?.reason ?? (q.state.data as any)?.note ?? null;
  return nextAskMs({ read: !failed && isRead(q.state.data), reason, asks: q.state.dataUpdateCount + q.state.errorUpdateCount, normalMs, spread: Math.random() });
};

export default function TickerRangeCard({ symbol }: { symbol: string }) {
  // The first chain request for a ticker after the server restarts is sized from a default volatility and
  // can stop short of a volatile name's range; the next request, a minute later, is sized from the chain's
  // own figure (seen live 2026-12-03 on SNDK: unplaceable when cold, placed when warm). So a range that
  // could not be placed is asked for again after a minute instead of after five.
  // At most two quick retries per ticker: a chain that really does end inside the range must not be polled
  // four times as often for as long as the card is open (each retry is up to four feed requests).
  const [soon, setSoon] = useState(false);
  const quick = useRef<{ symbol: string; left: number }>({ symbol, left: 2 });
  const q = useQuery<Resp>({
    queryKey: ["/api/ticker-range", symbol],
    queryFn: async () => (await apiRequest("GET", `/api/ticker-range?symbol=${encodeURIComponent(symbol)}`)).json(),
    refetchInterval: (query) => Math.min(soon ? 75_000 : 5 * 60_000, askAgain(5 * 60_000, (d) => d?.state === "ok")(query)),
    staleTime: 2 * 60_000,
    retry: false,
  });
  // The gamma map's own request (same key, so no second request): its levels are priced below.
  const heat = useQuery<Heat>({
    queryKey: ["/api/heatmap/thermal", symbol, "gex", EXPOSURE_MAP_DTE],
    queryFn: async () => (await apiRequest("GET", `/api/heatmap/thermal?symbol=${encodeURIComponent(symbol)}&greek=gex&dte=${EXPOSURE_MAP_DTE}`)).json(),
    refetchInterval: 5 * 60_000,
    staleTime: 2 * 60_000,
    retry: false,
  });
  const d = q.data;
  const read = useMemo(() => {
    if (!d || d.state !== "ok" || d.spot == null || !d.expiryLabel) return null;
    const lv = heat.data?.levels;
    const levels = [
      { name: MAP_LEVEL_WORDS.up, price: lv?.callWall ?? NaN }, { name: MAP_LEVEL_WORDS.turn, price: lv?.gammaFlip ?? NaN }, { name: MAP_LEVEL_WORDS.down, price: lv?.putWall ?? NaN },
    ].filter((l) => Number.isFinite(l.price) && l.price > 0).sort((a, b) => b.price - a.price);
    return rangeRead({ symbol: d.symbol.replace(/^\$/, ""), spot: d.spot, expiryLabel: d.expiryLabel, sessionsLeft: d.sessionsLeft ?? 1, state: d.implied.state, reason: d.implied.reason, buckets: d.implied.buckets, straddle: d.straddle, levels });
  }, [d, heat.data]);
  const unplaced = !!read && read.state === "ok" && !!read.range && (read.range.q10 == null || read.range.q90 == null);
  useEffect(() => {
    if (quick.current.symbol !== symbol) quick.current = { symbol, left: 2 };
    if (!unplaced) { setSoon(false); return; }
    if (quick.current.left <= 0) { setSoon(false); return; }
    quick.current.left -= 1;
    setSoon(true);
    // Each new answer that is still unplaced spends one retry: keyed on the answer's own time.
  }, [unplaced, symbol, q.dataUpdatedAt]);
  const name = symbol.replace(/^\$/, "");
  return (
    <Card data-testid="ticker-range-card">
      <CardHeader className="pb-2">
        <CardTitle className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm font-semibold">
          <span data-testid="ticker-range-heading">{read ? read.heading : `Where options price ${name} to finish this week`}</span>
          {d?.chain && <DataStateChip state={d.chain.stale ? "stale" : "ok"} reason={d.chain.staleReason} asOf={d.chain.asOfMs} stale={d.chain.stale} lastSession={d.chain.lastSession} source="option chain" testId="ticker-range-state" />}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {q.isLoading ? (
          <p className="text-sm text-muted-foreground">Reading the option chain…</p>
        ) : q.isError || !d ? (
          <UnavailablePanel title="Priced range" error={q.error} testId="ticker-range-unavailable" />
        ) : d.state !== "ok" || !read ? (
          <p className="text-sm text-amber-300" data-testid="ticker-range-reason">Not shown: {d.reason ?? "no range could be read"}.</p>
        ) : (
          <>
            {read.range && read.range.q10 != null && read.range.q90 != null && d.spot != null && (
              <Strip q10={read.range.q10} q25={read.range.q25} q50={read.range.q50} q75={read.range.q75} q90={read.range.q90} spot={d.spot} />
            )}
            {/* One plain line and how it is used (owner review, Dec 20, 2026, R-C14); the full lines, the saved range and
                the record are behind Details. */}
            {read.plain ? (
              <>
                <p className="text-sm font-medium leading-snug text-foreground" data-testid="ticker-range-plain">{read.plain.line}</p>
                <p className="text-[13px] leading-snug text-muted-foreground" data-testid="ticker-range-use">{read.plain.use}</p>
              </>
            ) : (
              <ul className="space-y-1 text-sm" data-testid="ticker-range-lines">
                {read.lines.map((l, i) => <li key={i} className={read.state === "ok" ? "text-foreground" : "text-amber-200"}>{l}</li>)}
              </ul>
            )}
            {d.implied.state === "ok" && roughLine(d.implied.rough) && <p className="text-[12px] text-amber-200/90" data-testid="ticker-range-rough">{roughLine(d.implied.rough)}</p>}
            {d.implied.state === "ok" && d.implied.series && <p className="text-[12px] text-amber-200/90" data-testid="ticker-range-series">This was {d.implied.series}.</p>}
            {heat.data?.levels && <div data-testid="ticker-range-set"><LevelSetChip set="exposureMap" takenAtMs={heat.data?.chain?.asOfMs ?? null} state={heat.data?.chain?.lastSession ? "last_session" : heat.data?.chain?.stale ? "stale" : "ok"} testId="ticker-range-set-chip" /></div>}
            <span className="inline-block rounded-full border border-border/50 px-2 py-0.5 text-[11px] text-muted-foreground" data-testid="ticker-range-saved-chip">{d.saved ? `saved ${etDayTimeLabel(d.saved.readMs)}` : "record: not saved yet"}</span>
            <details className="text-[12px] text-muted-foreground" data-testid="ticker-range-about">
              <summary className="bc-sum flex min-h-[44px] cursor-pointer items-center lg:min-h-0">Details</summary>
              {read.plain && (
                <ul className="mt-1 space-y-1" data-testid="ticker-range-lines">
                  {read.lines.map((l, i) => <li key={i}>{l}</li>)}
                  <li>"8 times in 10" is the middle 80% of the pricing: options price one finish in ten below it and one in ten above it. "Half the time" is the middle half.</li>
                </ul>
              )}
              <p className="mt-1" data-testid="ticker-range-saved">
                {d.saved ? savedRangeLine(d.saved, etDayTimeLabel(d.saved.readMs)) : notSavedLine(d.chain, read.state === "ok", !!read.range && (read.range.q10 != null || read.range.q90 != null || (read.range.q25 != null && read.range.q75 != null)))}
              </p>
              {d.record && <p className="mt-1" data-testid="ticker-range-record">{d.record.ticker.sentence}</p>}
              {d.record && d.record.all.logged > d.record.ticker.logged && <p className="mt-1" data-testid="ticker-range-record-all">{d.record.all.sentence}</p>}
              <p className="mt-1">{d.basis}</p>
              {d.strikesSeen && <p className="mt-1" data-testid="ticker-range-strikes">Strikes the chain returned for this expiry: {d.strikesSeen.all}{d.strikesSeen.lo != null ? `, from ${d.strikesSeen.lo} to ${d.strikesSeen.hi}` : ""}. With a two-sided quote: {d.strikesSeen.quoted}{d.strikesSeen.quotedLo != null ? `, from ${d.strikesSeen.quotedLo} to ${d.strikesSeen.quotedHi}` : ""}.{d.strikesSeen.sent != null ? ` Strikes asked for: ${d.strikesSeen.sent}.` : ""}{d.strikesSeen.plan ? ` How the request was sized: ${d.strikesSeen.plan}.` : ""}</p>}
              <p className="mt-1">A chance shown beside a level is the priced chance of the close on that day being past it, not of the price touching it on the way. The levels are the gamma map's, counted over every expiry it read (to 45 days); the range is this one expiry. Ranges are saved only for tickers someone opened, and ranges from the same week move together, so the counts are not independent tries. {d.implied.state === "ok" ? (d.implied.series ? `This one was ${d.implied.series}.` : `Read from ${d.implied.strikes} strikes.`) : ""}</p>
            </details>
          </>
        )}
      </CardContent>
    </Card>
  );
}
