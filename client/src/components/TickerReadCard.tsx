// client/src/components/TickerReadCard.tsx
//
// TR2 (owner, 2026-12-01): the read for one ticker. Every level on one list tagged by its source (gamma map,
// option pricing, chart, off-exchange), ordered by distance, with the priced chance of the week finishing
// past it and a mark where two sources agree; then the short sentences in a fixed order. No score and no
// direction: shared/tickerRead.ts. It reuses the requests the cards below already make (same query keys).
import LevelSetChip from "@/components/levels/LevelSetChip";
import { EXPOSURE_MAP_DTE, MAP_LEVEL_WORDS } from "@shared/tickerHeatmap";
import { levelCalcName } from "@shared/levelPlainName";
import { readSteps } from "@shared/readSteps";
import { nextAskMs } from "@shared/retrySoon";
import React, { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { etDayTimeLabel } from "@shared/etTime";
import { rangeOf, roughLine, ROUGH_HIDE_FROM, type RangeBucket } from "@shared/impliedRange";
import { OFF_EXCHANGE_MIN_PRINTS } from "@shared/offExchange";
import { activeFlow, type FlowContractIn } from "@shared/tickerFlow";
import { mapShape, playCard, type HeatCells, type PlaySide } from "@shared/tickerPlay";
import { leanDisplay, leanLive, leanPlain, leanShareHead, LEAN_BAND, LEAN_REFETCH_LIVE_MS, LEAN_STRONG_DEFINITION, type Lean, type LeanWhen, type Vote } from "@shared/tickerLean";
import { isRegularSessionOpen } from "@shared/exchangeCalendar";
import { levelLine, macroLine, tickerRead, READ_BASIS, type MacroTie, type SourcedLevel, type StrengthRow } from "@shared/tickerRead";
import ShareImageButtons from "@/components/ShareImageButtons";
import { tickerReadShareCard } from "@shared/shareCard";

interface RangeResp { state: string; spot: number | null; expiry: string | null; expiryLabel: string | null; sessionsLeft: number | null; implied: { state: "ok" | "unavailable"; step: number | null; buckets: RangeBucket[]; rough?: number | null }; movePrice?: { state: string; reason: string | null; verdict: "rich" | "cheap" | "in line" | null; lines: string[] } | null }
interface Heat extends Partial<HeatCells> { chain?: { asOfMs: number | null; stale?: boolean; lastSession?: boolean } | null; levels?: { callWall: number | null; putWall: number | null; gammaFlip: number | null } }
interface OffEx { state: string; levels: Array<{ price: number }>; sample?: { offExchangePrints: number } }
interface Ctx { state: string; reason: string | null; spot: number | null; priceTimeMs: number | null; priceDay?: string | null; chartLevels: SourcedLevel[]; strength: StrengthRow[]; market: string; afterHours?: { price: number; timeMs: number | null } | null; averageRange?: number | null; macro?: MacroTie[] }
interface Cal { nextEarnings: { date: string; timingLabel: string } | null; macro?: Array<{ date: string; label: string; importance: string; daysOut: number }> }

// Asks again soon while a read is empty for a passing reason (shared/retrySoon.ts).
// A failed request's own message is the reason; an answer that is empty without saying why is not retried early.
const askAgain = (normalMs: number, isRead: (d: any) => boolean) => (q: { state: { data: unknown; error: unknown; status: string; dataUpdateCount: number; errorUpdateCount: number } }) => {
  const failed = q.state.status === "error";
  const reason = failed ? String((q.state.error as any)?.message ?? "") : (q.state.data as any)?.reason ?? (q.state.data as any)?.note ?? null;
  return nextAskMs({ read: !failed && isRead(q.state.data), reason, asks: q.state.dataUpdateCount + q.state.errorUpdateCount, normalMs, spread: Math.random() });
};

const get = (url: string) => async () => (await apiRequest("GET", url)).json();
const shortDay = (iso: string) => { const d = new Date(`${iso}T12:00:00Z`); return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }); };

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
        <Row label="Levels">{s.targets.length ? s.targets.map((t, j) => (
          <span key={j} className="mr-3 inline-block"><span className="font-mono tabular-nums">{fx(t.price)}</span> <span className="text-[12px] text-muted-foreground">({t.what}{t.chance != null ? `; priced ${Math.round(t.chance * 100)}% to finish ${k.word} it this week` : ""})</span></span>
        )) : <span className="text-muted-foreground">no level mapped beyond the trigger</span>}</Row>
      </dl>
    </div>
  );
}

// A figure that rounds to zero prints as 0.0, never "-0.0" (seen live 2026-12-05).
const signed = (x: number) => { const r = Math.round(x * 10) / 10; return r === 0 ? "0.0" : `${r > 0 ? "+" : ""}${r.toFixed(1)}`; };

/** One figure of the summary, with what it is above it and where it comes from under it. */
function Tile({ label, value, sub, tone, wide }: { label: string; value: string; sub: string; tone?: "up" | "down"; wide?: boolean }) {
  return (
    <div className={`rounded-xl border border-border/50 bg-background/40 p-3 ${wide ? "col-span-2 lg:col-span-1" : ""}`}>
      <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={`mt-1 font-mono text-lg leading-tight ${tone === "up" ? "text-emerald-300" : tone === "down" ? "text-rose-300" : "text-foreground"}`}>{value}</div>
      <div className="mt-0.5 text-[12px] leading-snug text-muted-foreground">{sub}</div>
    </div>
  );
}

const voteWord = (v: Vote) => (v.vote == null ? "n/a" : v.vote > 0.05 ? "up" : v.vote < -0.05 ? "down" : "flat");
const voteTone = (v: Vote) => (v.vote == null ? "text-muted-foreground" : v.vote > 0.05 ? "text-emerald-300" : v.vote < -0.05 ? "text-rose-300" : "text-muted-foreground");

/** The direction call, plain first: one sentence, the dial, the reasons, what would change it; the rest behind a tap. */
function LeanBlock({ lean, name, when, history, saved, record }: {
  lean: Lean; name: string;
  /** When the price behind the call was read, now, and whether the latest request failed: the strong look needs a live read. */
  when: LeanWhen;
  history: { lines: string[] } | null;
  saved: { readMs: number; score: number; direction: string; outcome: string | null } | null;
  record: { ticker: string; all: string } | null;
}) {
  const show = leanDisplay(lean, name, when);
  // "Right now" only on a live read; otherwise the sentence is in the past and the read's full date and time is shown.
  const plain = leanPlain(lean, name, show.live);
  const tone = lean.direction === "up" ? "border-emerald-400/30 bg-emerald-400/[0.06]" : lean.direction === "down" ? "border-rose-400/30 bg-rose-400/[0.06]" : "border-border/50 bg-background/40";
  const dot = lean.direction === "up" ? "bg-emerald-300" : lean.direction === "down" ? "bg-rose-300" : "bg-foreground/70";
  const at = Math.max(1, Math.min(99, lean.score));
  // Three looks (shared/tickerLean.ts leanDisplay): a strong grade A lean on a live read with at least 8 inputs is a
  // poster headline with a heavy bar; any other lean is a smaller headline; no lean or too few inputs is quiet.
  const strong = show.tier === "strong", quiet = show.tier === "quiet";
  const ink = lean.direction === "up" ? "text-emerald-300" : lean.direction === "down" ? "text-rose-300" : "text-muted-foreground";
  return (
    <section className={`rounded-2xl border p-4 sm:p-5 ${tone}`} data-testid="ticker-lean" aria-label={`Direction call for ${name}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Direction call</span>
        {lean.grade && <span className="rounded-full border border-border/60 px-2 py-0.5 text-[11px] text-foreground" title="How much of the inputs agree with the call: A is 75% or more of their weight, B 55% or more, C less">Grade {lean.grade}</span>}
        <span className="text-[11px] text-muted-foreground">a score from stated rules, not a probability</span>
      </div>
      <div className="mt-2 flex flex-wrap items-end gap-x-3 gap-y-1" data-testid="ticker-lean-poster" data-tier={show.tier}>
        {quiet
          ? <span className="text-sm font-medium uppercase tracking-wider text-muted-foreground">{show.poster}</span>
          : <span className={`bc-poster ${strong ? `text-[2.5rem] sm:text-5xl ${ink}` : "text-2xl text-foreground"}`}>{show.poster}</span>}
        {!quiet && <span className={`font-mono tabular-nums ${strong ? `text-2xl font-semibold ${ink}` : "text-base text-foreground"}`}>{lean.score}<span className="text-[11px] font-normal text-muted-foreground"> of 100</span></span>}
        {show.badge && <span className="rounded-full border border-amber-400/60 bg-amber-400/10 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300" data-testid="ticker-lean-badge">{show.badge}</span>}
      </div>
      <h3 className={`mt-2 leading-snug tracking-tight ${quiet ? "text-sm text-muted-foreground" : "text-lg font-semibold text-foreground"}`} data-testid="ticker-lean-plain">{plain.sentence}</h3>
      <p className="mt-1 text-[12px] text-muted-foreground" data-testid="ticker-lean-counts">{show.counts}</p>
      {show.thin && <p className="mt-1 text-[12px] text-muted-foreground" data-testid="ticker-lean-thin">{show.thin}</p>}
      {(show.readAt || show.stale || show.held) && (
        <p className={`mt-1 text-[12px] ${show.live ? "text-muted-foreground" : "text-amber-200/90"}`} data-testid="ticker-lean-when" data-live={show.live}>
          {[show.readAt ? `${show.readAt}.` : null, show.stale, show.held].filter(Boolean).join(" ")}
        </p>
      )}
      <details className="text-[12px] text-muted-foreground" data-testid="ticker-lean-strong-def">
        <summary className="flex min-h-[44px] cursor-pointer items-center lg:min-h-[24px]">What the large headline needs</summary>
        <p className="mt-1">{LEAN_STRONG_DEFINITION}</p>
      </details>
      <p className="sr-only" data-testid="ticker-lean-headline">{lean.headline}</p>
      {lean.gradeCap && <p className="mt-1 text-[12px] text-amber-200/90" data-testid="ticker-lean-cap">{lean.gradeCap}</p>}

      {/* The dial: 0 to 100, the no-lean band shaded in the middle, a marker at the score. */}
      <div className="mt-4" role="img" aria-label={`Score ${lean.score} of 100; 50 is the middle, and ${50 - LEAN_BAND} to ${50 + LEAN_BAND} counts as no lean`} data-testid="ticker-lean-dial">
        <div className={`relative w-full rounded-full bg-gradient-to-r from-rose-400/35 via-background/60 to-emerald-400/35 ${strong ? "h-3.5" : quiet ? "h-1.5" : "h-2"}`}>
          <div className="absolute inset-y-0 rounded-full bg-foreground/10" style={{ left: `${50 - LEAN_BAND}%`, width: `${LEAN_BAND * 2}%` }} />
          <div className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-background ${strong ? "h-6 w-6" : quiet ? "h-3 w-3" : "h-4 w-4"} ${dot}`} style={{ left: `${at}%` }} />
        </div>
        <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground"><span>0 · down</span><span>50 · no lean</span><span>up · 100</span></div>
      </div>

      {(plain.forIt.length > 0 || plain.against) && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2" data-testid="ticker-lean-reasons">
          <div className="rounded-xl bg-background/40 p-3">
            <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{lean.direction === "none" ? "Pulling up" : "What is behind it"}</div>
            {plain.forIt.length ? <ul className="mt-1.5 space-y-1.5 text-sm">{plain.forIt.map((v) => <li key={v.key}><span className="text-foreground">{v.name}:</span> <span className="text-muted-foreground">{v.why}</span></li>)}</ul> : <p className="mt-1.5 text-sm text-muted-foreground">Nothing read is pulling up.</p>}
          </div>
          <div className="rounded-xl bg-background/40 p-3">
            <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{lean.direction === "none" ? "Pulling down" : "What is against it"}</div>
            {plain.against ? <p className="mt-1.5 text-sm"><span className="text-foreground">{plain.against.name}:</span> <span className="text-muted-foreground">{plain.against.why}</span></p> : <p className="mt-1.5 text-sm text-muted-foreground">{lean.direction === "none" ? "Nothing read is pulling down." : "Nothing read is pulling the other way."}</p>}
          </div>
        </div>
      )}
      {plain.change && <p className="mt-3 text-sm leading-relaxed text-foreground" data-testid="ticker-lean-change"><span className="text-muted-foreground">What would change it. </span>{plain.change}</p>}

      {history && (
        <div className="mt-4 rounded-xl bg-background/40 p-3" data-testid="ticker-lean-history">
          <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">How calls like this have gone</div>
          <p className="mt-1 text-sm leading-relaxed text-foreground">{history.lines[0]}</p>
          {/* The any-day count stays beside the call's count; only the note on how it was counted is behind a tap. */}
          {(history.lines.length >= 3 ? history.lines.slice(1, -1) : history.lines.slice(1)).map((l, k) => <p key={k} className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{l}</p>)}
          {history.lines.length >= 3 && (
            <details className="mt-1 text-[12px] text-muted-foreground"><summary className="flex min-h-[44px] cursor-pointer items-center lg:min-h-0">How this was counted</summary>
              <p className="mt-1">{history.lines[history.lines.length - 1]}</p>
            </details>
          )}
        </div>
      )}

      <details className="mt-2 text-[12px] text-muted-foreground" data-testid="ticker-lean-more">
        <summary className="flex min-h-[44px] cursor-pointer items-center lg:min-h-[24px]">Every input ({lean.read} of {lean.total} read), and the record of these calls</summary>
        <ul className="mt-1 grid gap-x-6 gap-y-1 md:grid-cols-2" data-testid="ticker-lean-votes">
          {lean.votes.map((v) => (
            <li key={v.key} className="flex items-baseline gap-2">
              <span className={`w-10 shrink-0 font-mono text-[11px] ${voteTone(v)}`}>{voteWord(v)}</span>
              <span className="text-foreground">{v.name}</span>
              <span>{v.why}</span>
            </li>
          ))}
        </ul>
        <div className="mt-3 space-y-1" data-testid="ticker-lean-record">
          {saved && <p>Saved for the record today at {etDayTimeLabel(saved.readMs)}: {saved.direction === "none" ? "no lean" : `leans ${saved.direction}`}, {saved.score} of 100{saved.outcome ? ` (${saved.outcome})` : ""}. The saved call is what gets graded against the next session's close.</p>}
          {record && <p>{record.ticker}</p>}
          {record && record.all !== record.ticker && <p>{record.all}</p>}
        </div>
        <p className="mt-3">{lean.note}</p>
      </details>
    </section>
  );
}

// Now, ticking, so a read that goes stale while the page sits open drops the strong look without a new request.
function useNow(ms: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(id); }, [ms]);
  return now;
}

export default function TickerReadCard({ symbol }: { symbol: string }) {
  const s = encodeURIComponent(symbol);
  const now = useNow(15_000);
  const common = { refetchInterval: 5 * 60_000, staleTime: 2 * 60_000, retry: false } as const;
  const ctx = useQuery<Ctx>({ queryKey: ["/api/ticker-context", symbol], queryFn: get(`/api/ticker-context?symbol=${s}`), refetchInterval: askAgain(60_000, (d) => d?.state === "ok"), staleTime: 30_000, retry: false });
  const range = useQuery<RangeResp>({ queryKey: ["/api/ticker-range", symbol], queryFn: get(`/api/ticker-range?symbol=${s}`), ...common, refetchInterval: askAgain(5 * 60_000, (d) => d?.state === "ok") });
  const heat = useQuery<Heat>({ queryKey: ["/api/heatmap/thermal", symbol, "gex", EXPOSURE_MAP_DTE], queryFn: get(`/api/heatmap/thermal?symbol=${s}&greek=gex&dte=${EXPOSURE_MAP_DTE}`), ...common, refetchInterval: askAgain(5 * 60_000, (d) => Array.isArray(d?.cells) && d.cells.length > 0) });
  const offx = useQuery<OffEx>({ queryKey: ["/api/offexchange/levels", symbol], queryFn: get(`/api/offexchange/levels?symbol=${s}&days=30`), refetchInterval: 30_000, staleTime: 15_000, retry: false });
  // The flow card's own request (same key): the play card's flow line reads it.
  const flow = useQuery<{ dataState?: string; note?: string | null; contracts?: FlowContractIn[] }>({ queryKey: ["/api/flow/unusual", symbol], queryFn: get(`/api/flow/unusual?symbol=${s}`), refetchInterval: 5 * 60_000, staleTime: 2 * 60_000, retry: false });
  const flowLine = flow.data && flow.data.dataState !== "unavailable" && flow.data.dataState !== "delayed" && Array.isArray(flow.data.contracts) ? `${activeFlow(flow.data.contracts).line}${flow.data.note ? ` Note from the scan: ${flow.data.note}` : ""}` : null;
  const rec = useQuery<{ state: string; saved: Array<{ side: "up" | "down"; readMs: number; trigger: number; stop: number; target: number; outcome: string | null }>; record: { ticker: { sentence: string; saved: number }; all: { sentence: string; saved: number } } | null }>({ queryKey: ["/api/ticker-play-record", symbol], queryFn: get(`/api/ticker-play-record?symbol=${s}`), refetchInterval: 5 * 60_000, staleTime: 2 * 60_000, retry: false });
  // In the session the call is asked for every 45 seconds; the server holds it 20 seconds and builds it on a quote at
  // most 20 seconds old, so with time for the build and the answer a live read stays inside the 2-minute limit
  // (leanCacheAgeWorstMs). Outside it, every 5 minutes. A tab brought back to the front asks at once: the interval
  // pauses while the tab is hidden, and the app's default is not to ask on focus.
  const lean = useQuery<{ state: string; reason: string | null; spot: number | null; priceTimeMs: number | null; lean: Lean | null; saved: { readMs: number; score: number; direction: string; grade: string | null; outcome: string | null } | null; record: { ticker: string; all: string } | null; history?: { state: string; lines: string[]; priceScore: number } | null }>({ queryKey: ["/api/ticker-lean", symbol], queryFn: get(`/api/ticker-lean?symbol=${s}`), refetchInterval: askAgain(isRegularSessionOpen(now) ? LEAN_REFETCH_LIVE_MS : 5 * 60_000, (d) => d?.state === "ok"), refetchOnWindowFocus: true, staleTime: 30_000, retry: false });
  // A failed later request leaves the earlier answer on screen: say so, with that answer's time.
  const leanWhen: LeanWhen = { priceTimeMs: lean.data?.priceTimeMs ?? null, nowMs: now, heldFromMs: lean.data && lean.isError ? lean.dataUpdatedAt : null };
  const cal = useQuery<Cal>({ queryKey: ["/api/ticker-calendar", symbol], queryFn: get(`/api/ticker-calendar?symbol=${s}`), staleTime: 30 * 60_000, retry: false });

  const name = symbol.replace(/^\$/, "");
  const view = useMemo(() => {
    // Levels are placed against the latest price: the after-hours trade when there is one, else the session's.
    const spot = ctx.data?.afterHours?.price ?? ctx.data?.spot ?? range.data?.spot ?? heat.data?.spot ?? null;
    if (spot == null || !(spot > 0)) return null;
    const levels: SourcedLevel[] = [];
    const lv = heat.data?.levels;
    if (lv?.callWall) levels.push({ price: lv.callWall, name: MAP_LEVEL_WORDS.up, source: "gamma map" });
    if (lv?.putWall) levels.push({ price: lv.putWall, name: MAP_LEVEL_WORDS.down, source: "gamma map" });
    if (lv?.gammaFlip) levels.push({ price: lv.gammaFlip, name: MAP_LEVEL_WORDS.turn, source: "gamma map" });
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
    // The summary tiles: the same facts as the sentences below, as numbers a reader can take in at a glance.
    const up = read.levels.filter((l) => l.side === "above").sort((a, b) => a.distance - b.distance)[0] ?? null;
    const dn = read.levels.filter((l) => l.side === "below").sort((a, b) => a.distance - b.distance)[0] ?? null;
    const s5 = ctx.data?.state === "ok" ? ctx.data.strength.find((x) => x.label === "5 sessions") ?? null : null;
    const tiles = {
      up, dn,
      band: r && when && r.q10 != null && r.q90 != null ? { lo: r.q10, hi: r.q90, when } : null,
      // Too rough to print bare: the tile says so, as the line beside the levels does; it is not "not read".
      rough: tooRough,
      s5: s5 && s5.ticker != null && s5.market != null ? { ticker: s5.ticker, market: s5.market } : null,
      market: ctx.data?.market ?? "SPY",
      // SPY and the S&P 500 index are what the others are compared with: no comparison applies, and none failed.
      isMarket: name === (ctx.data?.market ?? "SPY") || name === "SPX",
      flip: lv?.gammaFlip ?? null,
    };
    return { ...read, tiles, macro, watch, shape, play: playCard({ spot, levels: read.levels, averageRange: ctx.data?.state === "ok" ? ctx.data.averageRange ?? null : null }) };
  }, [ctx.data, range.data, heat.data, offx.data, cal.data, name]);

  const spot = ctx.data?.afterHours?.price ?? ctx.data?.spot ?? range.data?.spot ?? heat.data?.spot ?? null;
  const ah = ctx.data?.afterHours ?? null;
  // The read as one picture, built at the click from what the card is showing (shared/shareCard.ts).
  const readShare = () => {
    const L = lean.data?.lean ?? null;
    const live = leanLive({ ...leanWhen, nowMs: Date.now() });
    const pl = L ? leanPlain(L, name, live) : null;
    // The call's own price and full read time head the picture; the note says which price the levels are measured
    // from when that differs (shared/tickerLean.ts leanShareHead).
    const head = leanShareHead({ callSpot: L ? lean.data?.spot ?? null : null, callTimeMs: lean.data?.priceTimeMs ?? null, cardSpot: spot, cardTimeMs: ah?.timeMs ?? ctx.data?.priceTimeMs ?? null, afterHours: ah != null });
    return tickerReadShareCard(name, {
      ...head,
      call: L && pl ? { sentence: pl.sentence, score: L.score, direction: L.direction, grade: L.grade, gradeCap: L.gradeCap ?? null, read: L.read, total: L.total, forIt: pl.forIt.map((v) => `${v.name}: ${v.why}`), against: pl.against ? `${pl.against.name}: ${pl.against.why}` : null, change: pl.change } : null,
      lines: (view?.lines ?? []).filter((l) => l.key !== "ifthen").map((l) => l.text),
      record: lean.data?.record?.ticker ?? null,
    });
  };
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
          <span className="ml-auto"><ShareImageButtons testId="ticker-read-share" card={readShare} /></span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {loading ? (
          <p className="text-sm text-muted-foreground">Putting the read together…</p>
        ) : !view || view.lines.length === 0 ? (
          <p className="text-sm text-amber-300" data-testid="ticker-read-empty">Nothing to read for {name} just now: no price or no levels came back.</p>
        ) : (
          <>
            {/* How to use the tab, in three steps (owner review, Dec 20, 2026, R-C12): the same numbers as below. */}
            {(() => {
              const L = lean.data?.lean ?? null, b = view.tiles.band && !view.tiles.rough ? view.tiles.band : null;
              const st = readSteps({ name, lean: L ? { direction: L.direction, score: L.score } : null, leanPending: lean.isLoading, up: view.tiles.up ? fx(view.tiles.up.price) : null, down: view.tiles.dn ? fx(view.tiles.dn.price) : null,
                band: b ? { lo: fx(b.lo), hi: fx(b.hi), when: b.when } : null, bandPending: range.isLoading });
              return (
                <section className="rounded-2xl border border-border/50 bg-gradient-to-b from-background/70 to-background/30 p-3 shadow-[inset_0_1px_0_rgb(255_255_255/0.06)] sm:p-4" data-testid="ticker-read-steps" aria-label={st.heading}>
                  <h3 className="text-sm font-semibold tracking-tight text-foreground">{st.heading}</h3>
                  <ol className="mt-2 grid gap-2 md:grid-cols-3">
                    {st.steps.map((t, k) => (
                      <li key={k} className="flex items-start gap-2 rounded-xl bg-background/40 px-2.5 py-2" data-testid={`ticker-read-step-${k + 1}`}>
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-foreground/10 font-mono text-[11px] font-semibold text-foreground" aria-hidden="true">{k + 1}</span>
                        <span className="min-w-0 text-[13px] leading-snug text-foreground tabular-nums">{t}</span>
                      </li>
                    ))}
                  </ol>
                  <details className="mt-1 text-[12px] text-muted-foreground" data-testid="ticker-read-steps-how">
                    <summary className="bc-sum flex min-h-[44px] cursor-pointer items-center lg:min-h-[24px]">Details: how to use this tab, step by step</summary>
                    <ol className="mt-1 space-y-1.5">{st.how.map((t) => <li key={t}>{t}</li>)}</ol>
                  </details>
                </section>
              );
            })()}
            {lean.isLoading ? <p className="text-sm text-muted-foreground" data-testid="ticker-lean-loading">Working out the direction call…</p> : lean.data?.lean ? (
              <LeanBlock lean={lean.data.lean} name={name} when={leanWhen} history={lean.data.history ?? null} saved={lean.data.saved} record={lean.data.record} />
            ) : lean.data?.reason ? <p className="text-[12px] text-amber-200/90" data-testid="ticker-lean-reason">No direction call: {lean.data.reason}.</p> : null}
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-5" data-testid="ticker-read-tiles">
              {(["up", "dn"] as const).map((side) => { const l = view.tiles[side]; return (
                <Tile key={side} label={side === "up" ? "Next level up" : "Next level down"} value={l ? fx(l.price) : "none mapped"}
                  sub={l ? `${l.parts[0]?.name ?? "level"} (${l.parts[0]?.source ?? "source not named"})${l.agrees ? " · two sources agree" : ""} · ${l.distancePct.toFixed(1)}% ${side === "up" ? "above" : "below"}` : `no labelled level ${side === "up" ? "above" : "below"} the price`} />
              ); })}
              <Tile label="Options see it finishing"
                value={view.tiles.band && !view.tiles.rough ? `${fx(view.tiles.band.lo)} to ${fx(view.tiles.band.hi)}` : range.isLoading ? "reading…" : view.tiles.rough ? "too rough" : "not read"}
                sub={view.tiles.band && !view.tiles.rough ? `${view.tiles.band.when} · priced 8 times in 10` : range.isLoading ? "waiting for this week's option prices" : view.tiles.rough ? "this week's option quotes are too rough to print a range bare; the full range below has it with that caveat" : range.data?.state === "ok" && range.data.implied.state === "ok" ? "the 8-in-10 range could not be placed from this week's strikes" : "this week's option pricing did not come back"} />
              {(() => {
                const t = view.tiles, d = t.s5 ? Math.round((t.s5.ticker - t.s5.market) * 10) / 10 : null;
                if (t.isMarket) return <Tile label="Against the market" value="the market" sub={`${name} is what the other tickers here are compared with`} />;
                return <Tile label={`Against ${t.market}, 5 sessions`} value={d != null ? `${signed(d)} points` : ctx.isLoading ? "reading…" : "not read"}
                  sub={t.s5 ? `percentage points: ${name} ${signed(t.s5.ticker)}% against ${signed(t.s5.market)}%` : ctx.isLoading ? "waiting for the daily bars" : ctx.data?.state === "ok" ? `the sessions of ${name} and ${t.market} could not be lined up` : "the comparison did not come back"} tone={d == null || d === 0 ? undefined : d > 0 ? "up" : "down"} />;
              })()}
              <Tile wide label={`${levelCalcName("net-zero")} (gamma map)`} value={view.tiles.flip != null ? fx(view.tiles.flip) : heat.isLoading ? "reading…" : "not read"}
                sub={view.tiles.flip != null && spot ? `where the model's dealer hedging switches sides · ${Math.abs((view.tiles.flip / spot - 1) * 100).toFixed(1)}% ${view.tiles.flip >= spot ? "above" : "below"} the price · a model, not a measurement` : heat.isLoading ? "waiting for the gamma map" : heat.isError ? "the gamma map did not come back" : "the gamma map gave no turning point"} />
            </div>
            {heat.data?.levels && <div data-testid="ticker-read-set"><LevelSetChip set="exposureMap" takenAtMs={heat.data?.chain?.asOfMs ?? null} state={heat.data?.chain?.lastSession ? "last_session" : heat.data?.chain?.stale ? "stale" : "ok"} testId="ticker-read-set-chip" /></div>}
            {/* Anything scheduled (earnings before this week's options expire, above all) stays in view whether or not a plan is drawn. */}
            {view.lines.filter((l) => l.key === "scheduled").map((l) => <p key={l.key} className="text-sm text-foreground" data-testid="ticker-read-scheduled-line">{l.text}</p>)}
            <details className="text-sm" data-testid="ticker-read-sentences">
              <summary className="flex min-h-[44px] cursor-pointer items-center text-[12px] text-muted-foreground lg:min-h-0">The same in full sentences, with the gamma map's turning point and macro ties</summary>
              <ul className="mt-2 space-y-1.5" data-testid="ticker-read-lines">
                {view.lines.filter((l) => l.key !== "ifthen" && l.key !== "scheduled").map((l) => <li key={l.key} data-testid={`ticker-read-${l.key}`} className="text-foreground">{l.text}</li>)}
              </ul>
              {view.macro && <p className="mt-2 text-foreground" data-testid="ticker-read-macro">{view.macro}</p>}
            </details>
            {roughNote && <p className="text-[12px] text-amber-200/90" data-testid="ticker-read-rough">{roughNote}</p>}
            {(view.play.up || view.play.down) && (
              <section className="rounded-xl border border-border/50 bg-gradient-to-b from-background/70 to-background/30 p-4" data-testid="ticker-read-plan" aria-label={`How to play ${name}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold tracking-tight text-foreground">How to play {name}</h3>
                  <span className="text-[11px] text-muted-foreground">both sides, by rule · record in the notes{view.play.range ? ` · average daily range ${fx(view.play.range)}` : ""}</span>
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
                {range.data?.movePrice && (range.data.movePrice.state === "ok" ? (
                  <div className="mt-3 space-y-1.5 rounded-lg bg-background/40 p-3" data-testid="ticker-read-moveprice">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">What options cost here</span>
                      <span className={`rounded-full border px-2 py-0.5 text-[11px] ${range.data.movePrice.verdict === "rich" ? "border-amber-400/40 text-amber-200" : range.data.movePrice.verdict === "cheap" ? "border-emerald-400/40 text-emerald-200" : "border-border/60 text-muted-foreground"}`}>
                        {range.data.movePrice.verdict === "rich" ? "priced large" : range.data.movePrice.verdict === "cheap" ? "priced small" : "about in line"}
                      </span>
                    </div>
                    <p className="text-sm leading-relaxed text-foreground">{range.data.movePrice.lines[0]}</p>
                    <p className="text-[13px] leading-relaxed text-muted-foreground">{range.data.movePrice.lines[1]}</p>
                    <details className="text-[12px] text-muted-foreground"><summary className="flex min-h-[44px] cursor-pointer items-center lg:min-h-0">How this was counted</summary><p className="mt-1">{range.data.movePrice.lines[2]}</p></details>
                  </div>
                ) : range.data.movePrice.reason ? <p className="mt-3 text-[12px] text-muted-foreground" data-testid="ticker-read-moveprice-off">What options cost here: not read ({range.data.movePrice.reason}).</p> : null)}
                {flowLine && <p className="mt-3 text-[12px] leading-relaxed text-foreground" data-testid="ticker-read-flow">{flowLine}</p>}
                {view.watch.length > 0 && <p className="mt-3 text-[12px] text-foreground" data-testid="ticker-read-watch"><span className="text-muted-foreground">What could change this: </span>{view.watch.join("; ")}.</p>}
                <details className="mt-2 text-[12px] text-muted-foreground">
                  <summary className="flex min-h-[44px] cursor-pointer items-center lg:min-h-0">How these are set, and the record</summary>
                  {/* Straight alpha (owner review, December 20, 2026, R-X3): the record sits here, one tap away, word for word. */}
                  {rec.data?.record && (
                    <div className="mt-1 space-y-1" data-testid="ticker-read-record">
                      {rec.data.saved.length > 0 && <p>Saved for the record today at {etDayTimeLabel(rec.data.saved[0].readMs)}: {rec.data.saved.map((p) => `${p.side === "up" ? "upside" : "downside"} trigger ${fx(p.trigger)}, invalidation ${fx(p.stop)}, first level ${fx(p.target)}${p.outcome ? ` (${p.outcome})` : ""}`).join("; ")}. The saved plan is what gets graded, not a later one.</p>}
                      <p>{rec.data.record.ticker.sentence}</p>
                      {rec.data.record.all.saved > rec.data.record.ticker.saved && <p>{rec.data.record.all.sentence}</p>}
                    </div>
                  )}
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
