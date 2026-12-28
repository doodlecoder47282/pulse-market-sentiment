// client/src/components/TickerHeatmapCard.tsx
//
// One ticker's dealer-gamma map on one screen (master list V15): strikes down, expiries across, the price as
// a line through the ladder, and the ceiling, floor and turning point named at the right edge. The numbers are
// the thermal endpoint's (server/thermalHeatmap.ts: open interest only, dollars of dealer delta change per 1%
// move, calls counted as dealer-long and puts as dealer-short: a model convention, said on the card).
// shared/tickerHeatmap.ts only chooses which rows and columns fit.
import LevelSetChip from "@/components/levels/LevelSetChip";
import { useMorningRecord } from "@/components/useMorningRecord";
import DefineLevel from "@/components/DefineLevel";
import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import UnavailablePanel from "@/components/UnavailablePanel";
import DataStateChip from "@/components/DataStateChip";
import { etDayTimeLabel } from "@shared/etTime";
import { keyLevel, tickerHeatView, heatMoney, heatMarkShort, HEAT_MAX_ROWS, HEAT_MAX_COLS, type HeatIn, EXPOSURE_MAP_DTE, MAP_LEVEL_WORDS } from "@shared/tickerHeatmap";
import { gammaMapShareCard } from "@shared/shareCard";
import { fullDate } from "@shared/fullDate";
import ShareImageButtons from "@/components/ShareImageButtons";

const sentenceCase = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);

interface Resp extends HeatIn {
  symbol: string; asOf: number; dataState?: "ok" | "no_iv" | "empty"; reason?: string | null;
  method?: { dealerSignNote?: string; contractsUsed?: number; contractsNoSigma?: number };
  chain?: { asOfMs: number | null; stale: boolean; staleReason: string | null; lastSession?: boolean };
  oiState?: { note: string | null } | null;
}

/** Expirations asked for, in calendar days. Stated on the shared picture. */
const MAP_DTE = EXPOSURE_MAP_DTE;
const PRESETS = ["SPY", "QQQ", "NVDA", "TSLA", "AAPL"];
const MARK_CLS: Record<string, string> = { [MAP_LEVEL_WORDS.up]: "border-emerald-400/70 text-emerald-300", [MAP_LEVEL_WORDS.down]: "border-rose-400/70 text-rose-300", [MAP_LEVEL_WORDS.turn]: "border-amber-400/70 text-amber-300" };
const px = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
/** "2026-12-04" -> "Dec 4, 2026": the full date, year included (shared/fullDate.ts). Anything else passes through. */
export const expiryLabel = (label: string) => fullDate(label);

/** Blue where the cell's net is positive (calls outweigh puts in the model's convention), amber where negative: the
 *  terminal's one call/put pair (--bc-call, --bc-put), in their darker shades (blue-600, amber-600) so the light text
 *  keeps its contrast on the deepest cell. Depth by size within the column; alpha stays at or under 0.5. */
function cellStyle(v: number | null, colMax: number): CSSProperties {
  if (v == null || v === 0 || !(colMax > 0)) return { borderRadius: 5 };
  const a = Math.min(1, Math.abs(v) / colMax);
  const alpha = 0.12 + 0.38 * Math.sqrt(a);
  const rgb = v > 0 ? "37,99,235" : "217,119,6";
  // Glass tiles (owner review, Dec 20, 2026, R-C17): the same fills as before, so the text keeps its contrast, with a
  // soft light from the top, a hairline rim in the cell's own colour and a top highlight, like the app's glass cards.
  return {
    backgroundColor: v > 0 ? `rgba(37,99,235,${alpha.toFixed(2)})` : `rgba(217,119,6,${alpha.toFixed(2)})`,
    backgroundImage: "linear-gradient(180deg, rgba(255,255,255,0.07), rgba(255,255,255,0) 60%)",
    boxShadow: `inset 0 1px 0 rgba(255,255,255,0.10), inset 0 0 0 1px rgba(${rgb},${(0.18 + 0.3 * a).toFixed(2)})`,
    borderRadius: 5,
  };
}

/** `symbol`: when given, the card shows that ticker and has no picker of its own (client/src/components/TickerDesk.tsx owns it). */
export default function TickerHeatmapCard({ defaultSymbol = "SPY", symbol: controlled }: { defaultSymbol?: string; symbol?: string }) {
  const [typed, setTyped] = useState(defaultSymbol);
  const [own, setSymbol] = useState(defaultSymbol);
  const symbol = controlled ?? own;
  const q = useQuery<Resp>({
    queryKey: ["/api/heatmap/thermal", symbol, "gex", MAP_DTE],
    queryFn: async () => (await apiRequest("GET", `/api/heatmap/thermal?symbol=${encodeURIComponent(symbol)}&greek=gex&dte=${MAP_DTE}`)).json(),
    refetchInterval: 5 * 60_000,
    staleTime: 2 * 60_000,
    retry: false,
  });
  const record = useMorningRecord("map12", symbol);
  const d = q.data;
  // The ticker's unusual-volume areas (the same read the areas card makes), marked on the copied picture.
  const areasQ = useQuery<{ state: string; sessions: number; areas: Array<{ low: number; high: number; dollars: number; dayList: string[] }> }>({
    queryKey: ["/api/volume-areas", symbol],
    queryFn: async () => (await apiRequest("GET", `/api/volume-areas?symbol=${encodeURIComponent(symbol)}`)).json(),
    staleTime: 2 * 60_000,
    retry: false,
  });
  const view = useMemo(() => (d && Array.isArray(d.cells) ? tickerHeatView(d) : null), [d]);
  // The one level that matters most now, by a stated rule (shared/tickerHeatmap.ts keyLevel).
  const key = useMemo(() => (d?.levels && d.spot && view ? keyLevel({ spot: d.spot, levels: d.levels, largestStrike: view.largest?.strike ?? null }) : null), [d, view]);
  // Open the grid on the price row (seen live 2026-12-01: 36 rows are 961 px in a 564 px box, and it opened
  // at the highest strike with the price at the bottom edge). Once per ticker; never against the reader's scroll.
  const boxRef = useRef<HTMLDivElement | null>(null);
  const centred = useRef<string | null>(null);
  useEffect(() => {
    const box = boxRef.current;
    if (!box || !view || view.rows.length === 0 || centred.current === symbol) return;
    const row = box.querySelector<HTMLElement>('[data-testid="ticker-heatmap-price-row"]');
    if (!row) return;
    box.scrollTop = Math.max(0, row.offsetTop - box.clientHeight / 2);
    centred.current = symbol;
  }, [view, symbol]);
  // The picture is built at the click, from the same response the grid is showing.
  const shareCard = () => (d && Array.isArray(d.cells)
    ? gammaMapShareCard(symbol, {
        spot: d.spot, strikes: d.strikes, expiries: d.expiries, cells: d.cells, levels: d.levels,
        readLabel: etDayTimeLabel(d.chain?.asOfMs ?? d.asOf), stale: !!d.chain?.stale, lastSession: !!d.chain?.lastSession,
        dteMax: MAP_DTE, contractsNoSigma: d.method?.contractsNoSigma ?? null,
        oiNote: d.oiState?.note ?? null, dealerSignNote: d.method?.dealerSignNote ?? null, screen: { rows: HEAT_MAX_ROWS, cols: HEAT_MAX_COLS },
        volumeAreas: areasQ.data?.state === "ok" ? { sessions: areasQ.data.sessions, areas: areasQ.data.areas } : null,
      })
    : null);
  const pick = (s: string) => { const u = s.trim().toUpperCase(); if (u) { setTyped(u); setSymbol(u); } };
  return (
    <Card data-testid="ticker-heatmap-card">
      <CardHeader className="pb-2">
        <CardTitle className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm font-semibold">
          <span>Gamma map · {symbol}{d?.spot ? <span className="ml-2 font-mono font-normal text-muted-foreground">price {px(d.spot)}</span> : null}</span>
          {d?.chain && <DataStateChip state={d.chain.stale ? "stale" : "ok"} reason={d.chain.staleReason} asOf={d.chain.asOfMs ?? d.asOf} stale={d.chain.stale} lastSession={d.chain.lastSession ?? null} source="option chain" testId="ticker-heatmap-state" />}
          {controlled == null && <form className="ml-auto flex flex-wrap items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); pick(typed); }}>
            {PRESETS.map((s) => (
              <button key={s} type="button" onClick={() => pick(s)} aria-pressed={symbol === s} data-testid={`ticker-heatmap-preset-${s}`}
                className={`min-h-[44px] rounded border px-2 font-mono text-[11px] lg:min-h-0 lg:py-1 ${symbol === s ? "border-foreground/60 text-foreground" : "border-border/50 text-muted-foreground hover:text-foreground"}`}>{s}</button>
            ))}
            <Input value={typed} onChange={(e) => setTyped(e.target.value.toUpperCase())} className="h-9 w-24 font-mono text-xs" aria-label="Ticker" data-testid="ticker-heatmap-symbol" maxLength={10} />
            <button type="submit" className="min-h-[44px] rounded border border-border/60 px-3 text-xs text-muted-foreground hover:text-foreground lg:min-h-0 lg:py-1.5" data-testid="ticker-heatmap-go">show</button>
          </form>}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {q.isLoading ? (
          <p className="text-sm text-muted-foreground">Reading the option chain…</p>
        ) : q.isError || !d ? (
          <UnavailablePanel title={`Gamma map · ${symbol}`} error={q.error} testId="ticker-heatmap-unavailable" />
        ) : !view || view.rows.length === 0 ? (
          <p className="text-sm text-amber-300" data-testid="ticker-heatmap-empty">Nothing to draw for {symbol}: {d.reason ?? (d.dataState === "no_iv" ? "the chain has no usable implied volatility" : "no strike near the price carries open interest in these expiries")}.</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <ShareImageButtons testId="ticker-heatmap-share" card={shareCard} />
              <span className="text-xs text-muted-foreground 3xl:max-w-[66ch]">One picture of the whole ladder, with the read time, the settings and {symbol}'s unusual-volume areas and their dates marked on it.</span>
            </div>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] leading-snug text-muted-foreground" data-testid="ticker-heatmap-legend">
              <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2 w-3 rounded-sm bg-[rgb(37_99_235/0.6)]" aria-hidden="true" />calls outweigh</span>
              <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2 w-3 rounded-sm bg-[rgb(217_119_6/0.6)]" aria-hidden="true" />puts outweigh</span>
              <span>darker is larger · dashed line: price</span>
            </p>
            <div data-testid="ticker-heatmap-set"><LevelSetChip set="exposureMap" takenAtMs={d.chain?.asOfMs ?? null} state={d.chain?.lastSession ? "last_session" : d.chain?.stale ? "stale" : "ok"} testId="ticker-heatmap-set-chip" /></div>
            {key && (
              <p className="flex" data-testid="ticker-heatmap-key">
                <span className="inline-flex min-w-0 items-center gap-2 rounded-full border border-amber-400/60 bg-amber-400/10 px-3 py-1 text-[13px] font-semibold text-amber-200 shadow-[inset_0_1px_0_rgb(255_255_255/0.08)]">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-amber-300" aria-hidden="true" />
                  <span className="min-w-0 tabular-nums">{key.chip}</span>
                </span>
              </p>
            )}
            <div ref={boxRef} className="relative hscroll-contain max-h-[calc(100vh-7rem)] w-fit max-w-full overflow-y-auto rounded border border-border/40" data-testid="ticker-heatmap-grid">
              <table className="w-auto min-w-[560px] border-separate font-mono text-[11px]" style={{ borderSpacing: 2 }}>
                {/* Under the site header (z-10): at the same level the column heads drew over it when the grid scrolled beneath (seen live 2026-12-06). */}
                <thead className="sticky top-0 z-[5] bg-card">
                  <tr>
                    <th className="px-1.5 py-1 text-left font-semibold text-muted-foreground">Strike</th>
                    {view.expiries.map((e) => (
                      <th key={e.label} className="px-3 py-1 text-center font-semibold text-foreground">
                        <div className={`text-[10px] font-normal ${e.net >= 0 ? "text-[rgb(var(--bc-call))]" : "text-[rgb(var(--bc-put))]"}`}>{heatMoney(e.net)}</div>
                        {expiryLabel(e.label)}
                      </th>
                    ))}
                    <th className="px-1.5 py-1 text-left font-normal text-muted-foreground">Level</th>
                  </tr>
                </thead>
                <tbody>
                  {view.priceAfterRow === -1 && <PriceRow cols={view.expiries.length} spot={d.spot} />}
                  {view.rows.map((r, i) => (
                    <Fragment key={r.strike}>
                      <tr data-testid={`ticker-heatmap-row-${r.strike}`} data-key-level={key && (view.marks[String(r.strike)] ?? []).includes(key.name) ? key.name : undefined}>
                        <td className={`px-1.5 py-0 leading-tight tabular-nums ${view.largest?.strike === r.strike ? "font-bold text-foreground" : "text-muted-foreground"} ${key && (view.marks[String(r.strike)] ?? []).includes(key.name) ? "rounded-[5px] !text-amber-200 outline outline-1 outline-amber-400/70" : ""}`}>{px(r.strike)}</td>
                        {r.cells.map((v, ci) => (
                          <td key={ci} className={`px-3 py-0 leading-tight text-center tabular-nums text-foreground ${view.expiries[ci].peakStrike === r.strike ? "outline outline-1 outline-foreground/50" : ""}`} style={cellStyle(v, view.expiries[ci].maxAbs)}>{v === 0 ? "–" : heatMoney(v)}</td>
                        ))}
                        <td className="px-1.5 py-0 leading-tight text-left">
                          {(view.marks[String(r.strike)] ?? []).map((m) => <span key={m} className={`mr-1 whitespace-nowrap rounded border px-1 font-sans text-[10px] ${key?.name === m ? "border-amber-400/80 bg-amber-400/15 text-amber-200" : MARK_CLS[m] ?? "border-border text-muted-foreground"}`}><DefineLevel dense label={m} value={String(r.strike)}>{heatMarkShort(m) === m ? m : <><span className="sm:hidden">{heatMarkShort(m)}</span><span className="hidden sm:inline">{m}</span></>}</DefineLevel></span>)}
                        </td>
                      </tr>
                      {i === view.priceAfterRow && <PriceRow cols={view.expiries.length} spot={d.spot} />}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-muted-foreground" data-testid="ticker-heatmap-basis">
              Outlined cell: the largest figure in that expiry. Bold strike: the largest total across the expiries shown{view.largest ? ` (${px(view.largest.strike)}, ${heatMoney(view.largest.total)})` : ""}.
              {(view.leftOut.strikes > 0 || view.leftOut.expiries > 0) ? ` Not shown: ${view.leftOut.strikes} strike${view.leftOut.strikes === 1 ? "" : "s"} further from the price and ${view.leftOut.expiries} later expir${view.leftOut.expiries === 1 ? "y" : "ies"}.` : ""}
              {" "}Read {etDayTimeLabel(d.chain?.asOfMs ?? d.asOf)}. Open interest only; today's trading is not in these figures.
            </p>
            <details className="text-xs text-muted-foreground" data-testid="ticker-heatmap-method">
              <summary className="bc-sum inline-flex min-h-[44px] cursor-pointer items-center underline underline-offset-2 lg:min-h-[28px]">What the levels mean, and what this cannot say</summary>
              <div className="mt-1 space-y-1.5">
                {key && <p data-testid="ticker-heatmap-key-why">{key.why}</p>}
                <p>{sentenceCase(MAP_LEVEL_WORDS.up)}: the strike at or above the price with the largest positive total across every expiry read (up to twelve; six are shown). {sentenceCase(MAP_LEVEL_WORDS.down)}: the strike at or below the price with the most negative total, counted the same way; hedging adds to moves there, the opposite of a floor. Because they count more expiries than are shown, they can differ from the bold strike, which counts only the six shown. {sentenceCase(MAP_LEVEL_WORDS.turn)}: the price nearest the current one where the model's total changes sign; it is marked on the nearest strike. A level whose strike is not among the rows shown is not marked.</p>
                <p>In the cells, blue: calls outweigh puts at that strike and expiry; amber: puts outweigh calls; darker is larger within its expiry; each figure is the net dollars of dealer hedging per 1% move, in the model's convention (dealers long calls, short puts). The dashed line is the price.</p>
                <p>Who holds each contract is not known. The signs assume dealers are long the calls and short the puts customers trade; where that is wrong for a ticker, the colours are wrong with it. This is a map of positioning, not a forecast.</p>
                {record.map((l) => <p key={l} data-testid="ticker-heatmap-record">{l}</p>)}
                {d.method?.dealerSignNote && <p>{d.method.dealerSignNote}</p>}
                {d.oiState?.note && <p>Open interest: {d.oiState.note}</p>}
                {d.method?.contractsNoSigma ? <p>{d.method.contractsNoSigma.toLocaleString("en-US")} contracts with open interest had no usable implied volatility and are not in the figures.</p> : null}
              </div>
            </details>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function PriceRow({ cols, spot }: { cols: number; spot: number }) {
  return (
    <tr data-testid="ticker-heatmap-price-row" aria-label={`price ${spot}`}>
      <td colSpan={cols + 2} className="p-0">
        <div className="flex items-center gap-2">
          <span className="rounded bg-foreground px-1 font-mono text-[10px] font-semibold text-background">price {px(spot)}</span>
          <span className="h-0 flex-1 border-t border-dashed border-foreground/60" />
        </div>
      </td>
    </tr>
  );
}
