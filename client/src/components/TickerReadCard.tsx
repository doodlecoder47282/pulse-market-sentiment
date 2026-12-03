// client/src/components/TickerReadCard.tsx
//
// TR2 (owner, 2026-12-01): the read for one ticker. Every level on one list tagged by its source (gamma map,
// option pricing, chart, off-exchange), ordered by distance, with the priced chance of the week finishing
// past it and a mark where two sources agree; then the short sentences in a fixed order. No score and no
// direction: shared/tickerRead.ts. It reuses the requests the cards below already make (same query keys).
import React, { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { etDayTimeLabel } from "@shared/etTime";
import { rangeOf, roughLine, ROUGH_HIDE_FROM, type RangeBucket } from "@shared/impliedRange";
import { OFF_EXCHANGE_MIN_PRINTS } from "@shared/offExchange";
import { activeFlow, type FlowContractIn } from "@shared/tickerFlow";
import { mapShape, playCard, type HeatCells, type PlaySide } from "@shared/tickerPlay";
import { levelLine, macroLine, tickerRead, READ_BASIS, type MacroTie, type SourcedLevel, type StrengthRow } from "@shared/tickerRead";

interface RangeResp { state: string; spot: number | null; expiry: string | null; expiryLabel: string | null; sessionsLeft: number | null; implied: { state: "ok" | "unavailable"; step: number | null; buckets: RangeBucket[]; rough?: number | null } }
interface Heat extends Partial<HeatCells> { levels?: { callWall: number | null; putWall: number | null; gammaFlip: number | null } }
interface OffEx { state: string; levels: Array<{ price: number }>; sample?: { offExchangePrints: number } }
interface Ctx { state: string; reason: string | null; spot: number | null; priceTimeMs: number | null; priceDay?: string | null; chartLevels: SourcedLevel[]; strength: StrengthRow[]; market: string; afterHours?: { price: number; timeMs: number | null } | null; averageRange?: number | null; macro?: MacroTie[] }
interface Cal { nextEarnings: { date: string; timingLabel: string } | null; macro?: Array<{ date: string; label: string; importance: string; daysOut: number }> }

const get = (url: string) => async () => (await apiRequest("GET", url)).json();
const shortDay = (iso: string) => { const d = new Date(`${iso}T12:00:00Z`); return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" }); };

const SIDE = {
  up: { title: "Upside", ring: "border-emerald-400/25 bg-emerald-400/[0.06]", dot: "bg-emerald-300", word: "above", back: "under" },
  down: { title: "Downside", ring: "border-rose-400/25 bg-rose-400/[0.06]", dot: "bg-rose-300", word: "below", back: "over" },
} as const;

/** One side of the play card: trigger, stop, targets. */
function Side({ s, fx, pending }: { s: PlaySide; fx: (n: number) => string; pending: boolean }) {
  const k = SIDE[s.side];
  const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <div className="grid grid-cols-[4.5rem_1fr] items-baseline gap-2"><dt className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</dt><dd className="text-sm text-foreground">{children}</dd></div>
  );
  return (
    <div className={`rounded-lg border p-3 ${k.ring}`} data-testid={`ticker-play-${s.side}`}>
      <div className="mb-2 flex items-center gap-2 text-[12px] font-semibold text-foreground"><span className={`h-1.5 w-1.5 rounded-full ${k.dot}`} />{k.title}</div>
      <dl className="space-y-1.5">
        <Row label="Trigger">1-hour close {k.word} <span className="font-mono font-semibold tabular-nums">{fx(s.trigger.price)}</span> <span className="text-[12px] text-muted-foreground">({s.trigger.what}{s.trigger.agrees ? "; two sources agree" : ""})</span></Row>
        <Row label="Stop">{s.stop != null ? <>back {k.back} <span className="font-mono tabular-nums">{fx(s.stop)}</span></> : <span className="text-muted-foreground">{pending ? "still reading the daily bars…" : "not set: too few daily bars for an average range"}</span>}</Row>
        <Row label="Targets">{s.targets.length ? s.targets.map((t, j) => (
          <span key={j} className="mr-3 inline-block"><span className="font-mono tabular-nums">{fx(t.price)}</span> <span className="text-[12px] text-muted-foreground">({t.what}{t.chance != null ? `; priced ${Math.round(t.chance * 100)}% to finish ${k.word} it this week` : ""})</span></span>
        )) : <span className="text-muted-foreground">no level mapped beyond the trigger</span>}</Row>
      </dl>
    </div>
  );
}

export default function TickerReadCard({ symbol }: { symbol: string }) {
  const s = encodeURIComponent(symbol);
  const common = { refetchInterval: 5 * 60_000, staleTime: 2 * 60_000, retry: false } as const;
  const ctx = useQuery<Ctx>({ queryKey: ["/api/ticker-context", symbol], queryFn: get(`/api/ticker-context?symbol=${s}`), refetchInterval: 60_000, staleTime: 30_000, retry: false });
  const range = useQuery<RangeResp>({ queryKey: ["/api/ticker-range", symbol], queryFn: get(`/api/ticker-range?symbol=${s}`), ...common });
  const heat = useQuery<Heat>({ queryKey: ["/api/heatmap/thermal", symbol, "gex", 45], queryFn: get(`/api/heatmap/thermal?symbol=${s}&greek=gex&dte=45`), ...common });
  const offx = useQuery<OffEx>({ queryKey: ["/api/offexchange/levels", symbol], queryFn: get(`/api/offexchange/levels?symbol=${s}&days=30`), refetchInterval: 30_000, staleTime: 15_000, retry: false });
  // The flow card's own request (same key): the play card's flow line reads it.
  const flow = useQuery<{ dataState?: string; note?: string | null; contracts?: FlowContractIn[] }>({ queryKey: ["/api/flow/unusual", symbol], queryFn: get(`/api/flow/unusual?symbol=${s}`), refetchInterval: 5 * 60_000, staleTime: 2 * 60_000, retry: false });
  const flowLine = flow.data && flow.data.dataState !== "unavailable" && flow.data.dataState !== "delayed" && Array.isArray(flow.data.contracts) ? `${activeFlow(flow.data.contracts).line}${flow.data.note ? ` Note from the scan: ${flow.data.note}` : ""}` : null;
  const rec = useQuery<{ state: string; saved: Array<{ side: "up" | "down"; readMs: number; trigger: number; stop: number; target: number; outcome: string | null }>; record: { ticker: { sentence: string; saved: number }; all: { sentence: string; saved: number } } | null }>({ queryKey: ["/api/ticker-play-record", symbol], queryFn: get(`/api/ticker-play-record?symbol=${s}`), refetchInterval: 5 * 60_000, staleTime: 2 * 60_000, retry: false });
  const lean = useQuery<{ state: string; reason: string | null; lean: { score: number; direction: "up" | "down" | "none"; grade: string | null; headline: string; note: string; votes: Array<{ key: string; name: string; weight: number; vote: number | null; why: string }> } | null; saved: { readMs: number; score: number; direction: string; grade: string | null; outcome: string | null } | null; record: { ticker: string; all: string } | null; history?: { state: string; lines: string[]; priceScore: number } | null }>({ queryKey: ["/api/ticker-lean", symbol], queryFn: get(`/api/ticker-lean?symbol=${s}`), refetchInterval: 5 * 60_000, staleTime: 2 * 60_000, retry: false });
  const cal = useQuery<Cal>({ queryKey: ["/api/ticker-calendar", symbol], queryFn: get(`/api/ticker-calendar?symbol=${s}`), staleTime: 30 * 60_000, retry: false });

  const name = symbol.replace(/^\$/, "");
  const view = useMemo(() => {
    // Levels are placed against the latest price: the after-hours trade when there is one, else the session's.
    const spot = ctx.data?.afterHours?.price ?? ctx.data?.spot ?? range.data?.spot ?? heat.data?.spot ?? null;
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
    const tooRough = (range.data?.implied.rough ?? 0) >= ROUGH_HIDE_FROM;
    const when = ok && range.data!.expiryLabel ? (sl != null && sl <= 0 ? "at today's close" : `by the close on ${range.data!.expiryLabel}`) : null;
    const ties = ctx.data?.state === "ok" ? ctx.data.macro ?? [] : [];
    const macro = macroLine(name, ties);
    // The next market-wide release is named only for a ticker tied to the market or to bonds.
    const next = ties.some((t) => t.tied && (t.key === "market" || t.key === "bonds")) ? (cal.data?.macro ?? []).filter((m) => m.importance === "HIGH" && m.daysOut >= 0).sort((a, b) => a.daysOut - b.daysOut)[0] : undefined;
    const watch = [...scheduled, ...(next ? [`${next.label} on ${shortDay(next.date)} (a market-wide release, and ${name} has moved with ${ties.find((t) => t.tied && t.key === "market") ? "the market" : "bonds"})`] : [])];
    const read = tickerRead({
      // Chances beside levels are left out when the option quotes are too rough to print one bare.
      symbol: name, spot, levels, step: ok ? range.data!.implied.step : null, buckets: ok && !(tooRough) ? range.data!.implied.buckets : null,
      when, range: r, turningPoint: lv?.gammaFlip ?? null, strength: ctx.data?.state === "ok" ? ctx.data.strength : null, marketName: ctx.data?.market, scheduled,
    });
    const h = heat.data;
    const shape = h && h.strikes && h.expiries && h.cells ? mapShape({ spot, strikes: h.strikes, expiries: h.expiries, cells: h.cells }) : null;
    return { ...read, macro, watch, shape, play: playCard({ spot, levels: read.levels, averageRange: ctx.data?.state === "ok" ? ctx.data.averageRange ?? null : null }) };
  }, [ctx.data, range.data, heat.data, offx.data, cal.data, name]);

  const spot = ctx.data?.afterHours?.price ?? ctx.data?.spot ?? range.data?.spot ?? heat.data?.spot ?? null;
  const ah = ctx.data?.afterHours ?? null;
  const rough = range.data?.state === "ok" && range.data.implied.state === "ok" ? range.data.implied.rough ?? null : null;
  const roughNote = rough != null && rough >= ROUGH_HIDE_FROM
    ? `No priced chance is shown beside the levels: this week's option quotes are too rough (lining them up moved a chance by as much as ${Math.round(rough * 100)} points). The range card below has the figures with that caveat.`
    : roughLine(rough);
  const fx = (n: number) => ((spot ?? 0) >= 1000 ? n.toLocaleString("en-US", { maximumFractionDigits: 0 }) : n.toFixed(2));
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
          {ah && ctx.data?.spot ? <span className="text-[11px] font-normal text-amber-200/90" data-testid="ticker-read-afterhours">latest trade outside regular hours{ah.timeMs ? `, ${etDayTimeLabel(ah.timeMs)}` : ""}; the regular session closed at {ctx.data.spot >= 1000 ? ctx.data.spot.toLocaleString("en-US", { maximumFractionDigits: 0 }) : ctx.data.spot.toFixed(2)}. Levels below are placed against the latest price.</span> : null}
          {!ah && ctx.data?.priceTimeMs ? <span className="text-[11px] font-normal text-muted-foreground" data-testid="ticker-read-asof">price read {etDayTimeLabel(ctx.data.priceTimeMs)}</span> : !ah && ctx.data?.priceDay ? <span className="text-[11px] font-normal text-muted-foreground" data-testid="ticker-read-asof">price from the {ctx.data.priceDay} session</span> : null}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {loading ? (
          <p className="text-sm text-muted-foreground">Putting the read together…</p>
        ) : !view || view.lines.length === 0 ? (
          <p className="text-sm text-amber-300" data-testid="ticker-read-empty">Nothing to read for {name} just now: no price or no levels came back.</p>
        ) : (
          <>
            {lean.isLoading ? <p className="text-sm text-muted-foreground" data-testid="ticker-lean-loading">Working out the direction call…</p> : lean.data?.lean ? (
              <section className={`rounded-xl border p-4 ${lean.data.lean.direction === "up" ? "border-emerald-400/30 bg-emerald-400/[0.06]" : lean.data.lean.direction === "down" ? "border-rose-400/30 bg-rose-400/[0.06]" : "border-border/50 bg-background/40"}`} data-testid="ticker-lean" aria-label={`Direction call for ${name}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-base font-semibold tracking-tight text-foreground" data-testid="ticker-lean-headline">{lean.data.lean.headline}</h3>
                  <span className="text-[11px] text-muted-foreground">a score from stated rules, not a probability</span>
                </div>
                {lean.data.lean.gradeCap && <p className="mt-1 text-[12px] text-amber-200/90" data-testid="ticker-lean-cap">{lean.data.lean.gradeCap}</p>}
                <div className="mt-2 h-1.5 w-full rounded-full bg-background/70" role="img" aria-label={`Score ${lean.data.lean.score} of 100`}>
                  <div className={`h-1.5 rounded-full ${lean.data.lean.direction === "down" ? "bg-rose-300/80" : lean.data.lean.direction === "up" ? "bg-emerald-300/80" : "bg-muted-foreground/60"}`} style={{ width: `${Math.max(2, Math.min(100, lean.data.lean.score))}%` }} />
                </div>
                {lean.data.history && (
                  <div className="mt-3 rounded-lg bg-background/40 p-3" data-testid="ticker-lean-history">
                    <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">How calls like this have gone</div>
                    <p className="mt-1 text-sm leading-relaxed text-foreground">{lean.data.history.lines[0]}</p>
                    {lean.data.history.lines.slice(1).map((l, k) => <p key={k} className="mt-1 text-[12px] text-muted-foreground">{l}</p>)}
                  </div>
                )}
                <ul className="mt-3 grid gap-x-6 gap-y-1 text-[12px] md:grid-cols-2" data-testid="ticker-lean-votes">
                  {lean.data.lean.votes.map((v) => (
                    <li key={v.key} className="flex items-baseline gap-2">
                      <span className={`w-10 shrink-0 font-mono text-[11px] ${v.vote == null ? "text-muted-foreground" : v.vote > 0.05 ? "text-emerald-300" : v.vote < -0.05 ? "text-rose-300" : "text-muted-foreground"}`}>{v.vote == null ? "n/a" : v.vote > 0.05 ? "up" : v.vote < -0.05 ? "down" : "flat"}</span>
                      <span className="text-foreground">{v.name}</span>
                      <span className="text-muted-foreground">{v.why}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-3 space-y-1 text-[12px] text-muted-foreground" data-testid="ticker-lean-record">
                  {lean.data.saved && <p>Saved for the record today at {etDayTimeLabel(lean.data.saved.readMs)}: {lean.data.saved.direction === "none" ? "no lean" : `leans ${lean.data.saved.direction}`}, {lean.data.saved.score} of 100{lean.data.saved.outcome ? ` (${lean.data.saved.outcome})` : ""}. The saved call is what gets graded against the next session's close.</p>}
                  {lean.data.record && <p>{lean.data.record.ticker}</p>}
                  {lean.data.record && lean.data.record.all !== lean.data.record.ticker && <p>{lean.data.record.all}</p>}
                </div>
                <details className="mt-1 text-[12px] text-muted-foreground"><summary className="flex min-h-[44px] cursor-pointer items-center lg:min-h-0">What this score is, and what it is not</summary><p className="mt-1">{lean.data.lean.note}</p></details>
              </section>
            ) : lean.data?.reason ? <p className="text-[12px] text-amber-200/90" data-testid="ticker-lean-reason">No direction call: {lean.data.reason}.</p> : null}
            <ul className="space-y-1.5 text-sm" data-testid="ticker-read-lines">
              {view.lines.filter((l) => l.key !== "ifthen").map((l) => <li key={l.key} data-testid={`ticker-read-${l.key}`} className={l.key === "ifthen" ? "border-t border-border/50 pt-1.5 text-foreground" : "text-foreground"}>{l.text}</li>)}
            </ul>
            {roughNote && <p className="text-[12px] text-amber-200/90" data-testid="ticker-read-rough">{roughNote}</p>}
            {view.macro && <p className="text-sm text-foreground" data-testid="ticker-read-macro">{view.macro}</p>}
            {(view.play.up || view.play.down) && (
              <section className="rounded-xl border border-border/50 bg-gradient-to-b from-background/70 to-background/30 p-4" data-testid="ticker-read-plan" aria-label={`How to play ${name}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold tracking-tight text-foreground">How to play {name}</h3>
                  <span className="text-[11px] text-muted-foreground">both sides, by rule · record below{view.play.range ? ` · average daily range ${fx(view.play.range)}` : ""}</span>
                </div>
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  {view.play.up && <Side s={view.play.up} fx={fx} pending={ctx.isLoading} />}
                  {view.play.down && <Side s={view.play.down} fx={fx} pending={ctx.isLoading} />}
                </div>
                {view.shape && (
                  <div className="mt-3 space-y-2 rounded-lg bg-background/40 p-3" data-testid="ticker-read-shape">
                    <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Gamma map</div>
                    <p className="text-sm leading-relaxed text-foreground">{view.shape.path.join(" ")}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {view.shape.chips.map((c) => <span key={c} className="rounded-full border border-border/50 bg-card/60 px-2.5 py-0.5 text-[11px] text-muted-foreground">{c}</span>)}
                    </div>
                  </div>
                )}
                {flowLine && <p className="mt-3 text-[12px] leading-relaxed text-foreground" data-testid="ticker-read-flow">{flowLine}</p>}
                {view.watch.length > 0 && <p className="mt-3 text-[12px] text-foreground" data-testid="ticker-read-watch"><span className="text-muted-foreground">What could change this: </span>{view.watch.join("; ")}.</p>}
                {rec.data?.record && (
                  <div className="mt-3 space-y-1 text-[12px] text-muted-foreground" data-testid="ticker-read-record">
                    {rec.data.saved.length > 0 && <p>Saved for the record today at {etDayTimeLabel(rec.data.saved[0].readMs)}: {rec.data.saved.map((p) => `${p.side === "up" ? "upside" : "downside"} trigger ${fx(p.trigger)}, stop ${fx(p.stop)}, first target ${fx(p.target)}${p.outcome ? ` (${p.outcome})` : ""}`).join("; ")}. The saved plan is what gets graded, not a later one.</p>}
                    <p>{rec.data.record.ticker.sentence}</p>
                    {rec.data.record.all.saved > rec.data.record.ticker.saved && <p>{rec.data.record.all.sentence}</p>}
                  </div>
                )}
                <details className="mt-2 text-[12px] text-muted-foreground">
                  <summary className="flex min-h-[44px] cursor-pointer items-center lg:min-h-0">How these are set</summary>
                  {view.play.notes.map((n, k) => <p key={k} className="mt-1">{n}</p>)}
                  <p className="mt-1">Gamma map words: a node is a strike holding at least a quarter of the largest strike's hedging dollars; positive gamma means calls outweigh puts there in the model, negative the reverse; stacked means the largest strike of more than one expiry.</p>
                </details>
              </section>
            )}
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
