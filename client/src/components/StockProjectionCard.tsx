// client/src/components/StockProjectionCard.tsx
//
// Priced paths on the Models tab (owner review of Sunday, December 20, 2026, R-M3): top, middle and bottom lines from option
// prices for SPX, SPY, QQQ, IWM, NDX and VIX, read again through the session (server/pricedPaths.ts), beside today's
// candles; and the same three for any ticker, from its own bands (server/stockProjection.ts). They were lines to the
// ceiling, the turning point and the floor. The market link, the levels, the record and the notes are in the Details.
// Everything shown is computed on the server or in shared/; this file only draws it.

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { nextAskMs } from "@shared/retrySoon";
import { livePoll } from "@/lib/pollInterval";
import PricedPathsChart, { type TapeCandle } from "@/components/PricedPathsChart";
import { MARK_NAME, PATHS_DETAIL_LABEL, PATHS_NAME, PATH_HOLD_MS, PATH_SYMBOLS, PROJECTION_ASK_MS, READING_WHY, figureMark, marksFromBands, notReadPath, pathPending, pathPx, pathsLine, pathsReadLine, pathsWhyLine, type PricedPath, type PricedPathsReply } from "@shared/pricedPaths";
import { projectionHeadlines } from "@shared/projectionHeadlines";
import QuickDetails from "@/components/QuickDetails";

interface Band { day: number; date: string; q10: number; q25: number; q50: number; q75: number; q90: number }
interface PathPoint { day: number; date: string; strong: number; middle: number; weak: number }
interface Resp {
  state: "ok" | "unavailable"; reason: string | null; symbol: string; market: string; spot: number | null; asOfMs: number; priceAsOfMs: number | null; priceIsLastClose: boolean; priceStale?: boolean; priceLastSession?: boolean;
  widthFrom: string | null; bands: Band[]; beta: { beta: number; r2: number; n: number; line: string } | null; betaWhy: string | null;
  paths: PathPoint[]; levels: Array<{ name: string; price: number; from: string }>;
  figures: { range: string; strong: string; weak: string } | null; figuresDay: number; notes: string[];
  sector?: { fund: string; name: string; beta: number; r2: number; n: number; line: string } | null;
  sides?: { state: "ok" | "unknown"; expiry: string | null; downPct: number | null; upPct: number | null; line: string } | null;
  gamma?: { tiltPct: number; sharePct: number | null; line: string } | null;
  earnings?: { date: string; timingLabel: string; day: number | null; jumpPct: number | null; typicalPct?: number | null; line: string } | null;
  record?: { ticker: string; all: string } | null;
}

const isSix = (name: string) => PATH_SYMBOLS.find((s) => s.name === name) ?? null;

/** One of the six: its price and its three marks a week of sessions out. Tapping it draws it. */
function PathTile({ p, on, pick }: { p: PricedPath; on: boolean; pick: () => void }) {
  const m = p.state === "ok" ? figureMark(p.marks) : null;
  return (
    <button type="button" onClick={pick} aria-pressed={on} data-testid={`stock-projection-preset-${p.name}`} data-state={p.state} data-word-budget="data"
      className={`min-h-[44px] rounded-xl border p-2.5 text-left transition-colors ${on ? "border-sky-400/60 bg-sky-400/10" : "border-border/50 bg-background/30 hover:border-border"}`}>
      <span className="flex items-baseline justify-between gap-2">
        <span className="text-[13px] font-semibold text-foreground">{p.name}</span>
        {p.spot != null && <span className="font-mono text-[13px] tabular-nums text-foreground">{pathPx(p.spot, p.spot)}</span>}
      </span>
      {m && p.spot != null ? (
        <span className="mt-1.5 block space-y-0.5 text-[12px] leading-snug">
          {([[MARK_NAME.upper, m.upper, "text-emerald-300"], [MARK_NAME.base, m.base, "text-foreground/90"], [MARK_NAME.lower, m.lower, "text-rose-300"]] as const).map(([t, v, c]) => (
            <span key={t} className="flex justify-between gap-2"><span className="text-muted-foreground">{t}</span><span className={`font-mono tabular-nums ${c}`}>{pathPx(v, p.spot as number)}</span></span>
          ))}
        </span>
      ) : <span className="mt-1.5 block text-[12px] leading-snug text-amber-200/90">{p.reason === READING_WHY ? "reading…" : "not read"}</span>}
    </button>
  );
}

export default function StockProjectionCard() {
  const [symbol, setSymbol] = useState("SPX");
  const [draft, setDraft] = useState("");
  const six = isSix(symbol);
  const pathsQ = useQuery<PricedPathsReply>({
    queryKey: ["/api/priced-paths"],
    queryFn: async () => (await apiRequest("GET", "/api/priced-paths")).json(),
    // Asked again soon while the first read is still coming in, then at the server's own pace.
    refetchInterval: (q) => ((q.state.data as PricedPathsReply | undefined)?.paths.some((p) => pathPending(p.reason)) ? 5_000 : livePoll(PATH_HOLD_MS)()),
    staleTime: 60_000,
  });
  // Today's candles for the symbol drawn: the chart's own shared read (SPX is the tape the model view already reads).
  const tapeSym = six?.candles ?? symbol;
  const tapeQ = useQuery<{ candles?: TapeCandle[]; lastSession?: boolean }>({
    queryKey: ["/api/ohlc", tapeSym, "1D", "5m"],
    queryFn: async () => (await apiRequest("GET", `/api/ohlc?symbol=${encodeURIComponent(tapeSym)}&tf=1D&interval=5m`)).json(),
    refetchInterval: livePoll(60_000), staleTime: 30_000,
  });
  const q = useQuery<Resp>({
    queryKey: ["/api/stock-projection", symbol],
    queryFn: async () => (await apiRequest("GET", `/api/stock-projection?symbol=${encodeURIComponent(symbol)}`)).json(),
    enabled: symbol !== "VIX",
    refetchInterval: (query) => {
      const failed = query.state.status === "error";
      const data = query.state.data as Resp | undefined;
      return nextAskMs({ read: !failed && data?.state === "ok", reason: failed ? String((query.state.error as any)?.message ?? "") : data?.reason ?? null, asks: query.state.dataUpdateCount + query.state.errorUpdateCount, normalMs: PROJECTION_ASK_MS, spread: Math.random() });
    },
    staleTime: 60_000, retry: false,
  });
  const d = q.data?.state === "ok" ? q.data : null;
  const paths = pathsQ.data?.paths ?? PATH_SYMBOLS.map((s) => notReadPath(s.name, pathsQ.isError ? "the read failed; it is asked again by itself" : READING_WHY));
  // The path drawn: one of the six, else the ticker's own bands.
  const shown = useMemo<PricedPath | null>(() => {
    if (six) return paths.find((p) => p.name === six.name) ?? null;
    if (!d || d.spot == null) return null;
    if (d.priceIsLastClose) return notReadPath(d.symbol, "it has no usable option chain, so no path is priced", d.spot);
    return { name: d.symbol, state: "ok", reason: null, spot: d.spot, priceAsOfMs: d.priceAsOfMs, stale: d.priceStale === true, lastSession: d.priceLastSession === true, marks: marksFromBands(d.bands), from: "at-the-money option volatility" };
  }, [six, paths, d]);
  const heads = d ? projectionHeadlines(d) : [];
  const go = (s: string) => { const c = s.trim().toUpperCase().replace(/[^A-Z0-9.$^/-]/g, ""); if (c) { setSymbol(isSix(c.replace(/^[$^]/, "")) ? c.replace(/^[$^]/, "") : c); setDraft(""); } };
  const m = shown?.state === "ok" ? figureMark(shown.marks) : null;
  const spot = shown?.spot ?? null;
  const why = shown?.state === "not_read" ? shown.reason : !six && !q.isLoading && !d ? q.data?.reason ?? (/^50[234]/.test(String((q.error as any)?.message ?? "")) ? "the server is busy; it is asked again by itself" : "the read failed; it is asked again by itself") : null;
  const reading = !shown ? !why : shown.reason === READING_WHY;
  return (
    <section className="rounded-2xl border border-border/50 bg-card/60 p-4 sm:p-5" data-testid="stock-projection" data-symbol={symbol} data-state={reading ? "loading" : m ? "ok" : "not_read"} aria-label="Priced paths">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-foreground">Priced paths · {symbol}</h2>
          <p className="text-[12px] text-muted-foreground" data-testid="stock-projection-line">{shown && (reading || m) ? pathsLine(shown) : `${PATHS_NAME}.`}</p>
        </div>
        <form className="flex items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); go(draft); }}>
          <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Any ticker" aria-label="Ticker to draw" data-testid="stock-projection-symbol"
            className="min-h-[44px] w-28 rounded-lg border border-border/60 bg-background/60 px-2 text-sm uppercase text-foreground placeholder:normal-case lg:min-h-0 lg:py-1" />
          <button type="submit" data-testid="stock-projection-go" className="min-h-[44px] rounded-lg border border-border/60 px-3 text-[12px] text-foreground lg:min-h-0 lg:py-1.5">Show</button>
        </form>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6" data-testid="stock-projection-six">
        {paths.map((p) => <PathTile key={p.name} p={p} on={symbol === p.name} pick={() => setSymbol(p.name)} />)}
      </div>

      {reading ? <p className="mt-4 text-sm text-muted-foreground" data-testid="stock-projection-loading">Reading {symbol}…</p>
        : !m || !shown || spot == null ? <p className="mt-4 text-sm text-amber-300" data-testid="stock-projection-reason">{pathsWhyLine(symbol, why ?? "no price or no paths came back")}</p>
        : (
          <div className="mt-3 space-y-3">
            {/* The three figures are on the symbol's tile and at the paths' ends: they are not repeated beside the chart. */}
            <div data-testid="stock-projection-picture"><PricedPathsChart name={shown.name} spot={spot} marks={shown.marks} candles={tapeQ.data?.candles ?? []} levels={d?.levels ?? []} earningsDay={d?.earnings?.day ?? null} /></div>
            <p className="text-[12px] text-muted-foreground" data-testid="stock-projection-read">{pathsReadLine({ six: !!six, name: shown.name, mark: m, spot, priceAsOfMs: shown.priceAsOfMs, nowMs: Date.now(), stale: shown.stale, candles: !!tapeQ.data?.candles?.length })}</p>
          </div>
        )}
      <div className="mt-3">
        <QuickDetails id="stock-projection-detail" startClosed label={PATHS_DETAIL_LABEL}>
          <div className="space-y-2 text-[12px] leading-snug text-muted-foreground 3xl:max-w-[96ch]" data-testid="stock-projection-notes">
            <p>{six
              ? `Each date's marks are read from that expiry's own option prices, strike by strike: 1 in 4 of the pricing is above ${MARK_NAME.upper}, 1 in 4 below ${MARK_NAME.lower}, and half on each side of ${MARK_NAME.base}. A chain that prices falls dearer than rises moves the lines apart unevenly. The lighter band is the middle 80%, where the strikes read reach it.`
              : `The width at each session's close is ${symbol}'s own at-the-money option volatility for that date, with fatter ends than a bell curve, so about 1 in 4 is past each outer line. The strikes away from the price are not read. The middle is set at the price now; it is not something the options price.`} Nothing is trained and nothing is a forecast.</p>
            {symbol === "VIX" && <p>VIX options are priced on VIX futures, not on the VIX now, so the middle bends to each expiry's futures price. They settle at the open of their last day: its marks are opening settlements.</p>}
            {paths.filter((p) => p.state !== "ok").map((p) => <p key={p.name} data-testid={`stock-projection-why-${p.name}`}>{p.name}: {p.reason === READING_WHY ? p.reason : `not read, ${p.reason}`}.</p>)}
            {!six && why && <p data-testid="stock-projection-why">{symbol}: not read, {why}.</p>}
            {d && heads.length > 0 && <ul className="space-y-0.5" data-testid="stock-projection-headlines">{heads.map((h) => <li key={h.key} data-testid={`stock-projection-headline-${h.key}`}>{h.text}</li>)}</ul>}
            {d?.levels.length ? <p data-testid="stock-projection-levels">Levels from the gamma map, a model of option positioning: {d.levels.map((l) => `${l.name} ${pathPx(l.price, d.spot as number)}`).join(", ")}.</p> : null}
            {d?.beta ? <p>{d.beta.line}</p> : d?.betaWhy ? <p>No market link is given: {d.betaWhy}.</p> : null}
            {d?.figures && d.paths.length > 0 && <p data-testid="stock-projection-link">Its usual link to {d.market}, over {d.figuresDay} sessions. If {d.market} finishes strong: {d.figures.strong}. If {d.market} finishes weak: {d.figures.weak}. The link does not say either is likely.</p>}
            {d?.earnings && <p className="text-amber-200/90" data-testid="stock-projection-earnings">{d.earnings.line}</p>}
            {d?.sector ? <p data-testid="stock-projection-sector"><span className="text-foreground">Against its sector fund.</span> {d.sector.line}</p> : null}
            {d?.sides ? <p data-testid="stock-projection-sides"><span className="text-foreground">Up side and down side, each by itself.</span> {d.sides.line}</p> : null}
            {d?.gamma ? <p data-testid="stock-projection-gamma"><span className="text-foreground">Option positioning, sized to this stock.</span> {d.gamma.line}</p> : null}
            {d?.record && <div className="space-y-1" data-testid="stock-projection-record"><p>{d.record.ticker}</p><p>{d.record.all}</p></div>}
            <p data-testid="stock-projection-cost">{pathsQ.data?.cost}{pathsQ.data?.putOff ? " The next read is put off for the screens." : ""}</p>
          </div>
        </QuickDetails>
      </div>
    </section>
  );
}
