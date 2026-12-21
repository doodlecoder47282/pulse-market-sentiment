// Watchlist (HMDI-2, docs/HMDI_FRAMEWORK.md section 9): the TickerContext watchlist, saved on the server, with each
// symbol's last price, change and state (live, stale, closed, not read) from Schwab quotes only. Panel contract:
// { ticker, instanceId, size }; a `fixed` panel: it keeps its own list and ignores the ticker it is given. A tap on
// a row puts that symbol on the chart. Replaces the Chart tab's in-memory rail list.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { livePoll } from "@/lib/pollInterval";
import CardDetails from "@/components/CardDetails";
import ErrorBoundary from "@/components/ErrorBoundary";
import { useTickers } from "@/components/TickerContext";
import { etTimeLabel } from "@shared/etTime";
import { QUOTE_STATE_WORD, WATCHLIST_MAX, watchPrice, type WatchQuoteRow, type WatchQuotesReply } from "@shared/watchlist";
import { Chip, PanelFrame, PanelImageButton, usePanelVisible, type ChipTone, type PanelProps } from "./panelKit";
import { useWhaleAlertsToday } from "@/components/flow/FlowBits";

const fmtPrice = watchPrice;

function WatchlistPanelInner({ instanceId, size, aiTab = "Chart", legacyTestIds = false }: WatchlistProps) {
  // Row and control test ids carry the instanceId, so two watchlists on one board stay apart. The Chart tab's rail
  // keeps the plain ids ("watchlist-SPY", "input-add-ticker") that existing CI checks use.
  const tid = (x: string) => (legacyTestIds ? x : `${instanceId}-${x}`);
  const { watchlist, activeChart, setActiveChart, addTicker, removeTicker, watchSave, retryWatchSave } = useTickers();
  const [newSymbol, setNewSymbol] = useState("");
  const [frameRef, visible] = usePanelVisible<HTMLElement>();
  const key = watchlist.map((w) => w.symbol).join(",");
  const q = useQuery<WatchQuotesReply>({
    queryKey: ["/api/watchlist/quotes", key],
    // The page's own list, so a ticker just added is quoted before its save lands.
    queryFn: async () => (await apiRequest("GET", `/api/watchlist/quotes?symbols=${encodeURIComponent(key)}`)).json(),
    refetchInterval: visible ? livePoll(15_000) : false,
    staleTime: 10_000,
    retry: 1,
    enabled: key.length > 0,
  });
  const bySymbol = new Map<string, WatchQuoteRow>((q.data?.rows ?? []).map((r) => [r.symbol, r]));
  const rows = watchlist.map((w) => bySymbol.get(w.symbol) ?? null);
  const counts = { live: 0, stale: 0, closed: 0, not_read: 0 };
  for (const r of rows) counts[r?.state ?? "not_read"]++;
  const sample = !!q.data?.sample;
  const id = `${instanceId}-watchlist`;

  // One status line for the quotes, one for the save.
  let quoteLine: { text: string; tone: ChipTone };
  if (q.isError) quoteLine = { text: "quotes not read", tone: "bad" };
  else if (!q.data) quoteLine = { text: "reading quotes", tone: "quiet" };
  else if (sample) quoteLine = { text: "sample prices", tone: "sample" };
  else if (!q.data.marketOpen) quoteLine = { text: counts.not_read === rows.length ? "not read" : "market closed · last prices", tone: counts.not_read === rows.length ? "bad" : "quiet" };
  else if (counts.live === rows.length) quoteLine = { text: `live · ${etTimeLabel(q.data.asOfMs)}`, tone: "live" };
  else quoteLine = { text: `${counts.live} live · ${counts.stale} stale · ${counts.not_read} not read`, tone: counts.live ? "stale" : "bad" };
  const save = watchSave.state === "not_saved" ? { text: "not saved", tone: "bad" as const }
    : watchSave.state === "demo" ? { text: "demo: not saved", tone: "sample" as const }
    : watchSave.state === "saving" ? { text: "saving", tone: "quiet" as const }
    : watchSave.state === "loading" ? { text: "reading list", tone: "quiet" as const }
    : watchSave.state === "not_read" ? { text: "list not read", tone: "bad" as const }
    : watchSave.state === "default" ? { text: "default list", tone: "quiet" as const }
    : { text: "saved", tone: "quiet" as const };

  const handleAdd = () => {
    if (!newSymbol.trim()) return;
    addTicker(newSymbol);
    setNewSymbol("");
  };

  const whales = useWhaleAlertsToday(visible);
  const lines: string[] = [
    `The watchlist is saved on the server, so the iPhone app and the Mac show the same list: ${watchlist.length} of at most ${WATCHLIST_MAX} tickers. Save state: ${save.text}${watchSave.reason ? ` (${watchSave.reason})` : ""}${watchSave.notice ? `. ${watchSave.notice}` : ""}${watchSave.updatedAtMs ? `, last saved ${etTimeLabel(watchSave.updatedAtMs)}` : ""}.`,
    "Prices: Schwab quotes only, asked every 15 seconds in the session while this list is on screen. Live: a quote under two minutes old in the session. Stale: older, or of unknown age. Closed: the market is shut, so the price is the latest, not live. Not read: Schwab gave no quote; never shown as zero.",
    ...(sample ? ["Sample prices: the demo edition's simulated market, not real quotes."] : []),
    whales.n == null ? "Whale today: the whale alert record was not read." : `Whale today: a whale alert fired today on ${[...whales.symbols].filter((x) => watchlist.some((w) => w.symbol.replace(/^[$^]/, "").toUpperCase() === x)).join(", ") || "none of these tickers"} (${whales.n} alert${whales.n === 1 ? "" : "s"} today across the whale scan list).`,
    ...rows.map((r, i) => {
      const w = watchlist[i];
      if (!r) return `${w.symbol}: not read (no quote reply yet).`;
      return r.state === "not_read" || r.last == null ? `${w.symbol}: not read (${r.reason ?? "no quote"}).`
        : `${w.symbol}: ${fmtPrice(r.last!)}${r.changePct != null ? `, ${r.changePct >= 0 ? "+" : ""}${r.changePct.toFixed(2)}% on the day` : ""}, ${QUOTE_STATE_WORD[r.state]}${r.ageSec != null ? `, quote ${r.ageSec} s old` : ""}.`;
    }),
  ];

  return (
    <PanelFrame instanceId={instanceId} cardId={id} title="Watchlist" aiTab={`${aiTab} · Watchlist`} state={q.data ? "ok" : q.isError ? "not_read" : "loading"} testId={`panel-${id}`} frameRef={frameRef} size={size}
      sub={<span className="rounded border border-border/50 px-1.5 text-[12px] text-muted-foreground" data-word-budget="data">{watchlist.length}</span>}>
      <div className="flex gap-1">
        <input
          placeholder="Add ticker"
          aria-label="Add ticker"
          value={newSymbol}
          maxLength={17}
          onChange={(e) => setNewSymbol(e.target.value.toUpperCase())}
          onKeyDown={(e) => { if (e.key === "Enter") handleAdd(); }}
          className="min-h-[44px] min-w-0 flex-1 rounded-md border border-border/60 bg-background/60 px-2 text-xs lg:min-h-[32px]"
          data-testid={tid("input-add-ticker")}
        />
        <button type="button" onClick={handleAdd} aria-label="Add the ticker to the watchlist"
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border border-border/60 lg:min-h-[32px] lg:min-w-[32px]" data-testid={tid("button-add-ticker")}>
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Chip tone={quoteLine.tone} testId={`${id}-quotes`}>{quoteLine.text}</Chip>
        <Chip tone={save.tone} testId={`${id}-save`}>{save.text}</Chip>
        {(watchSave.state === "not_saved" || watchSave.state === "not_read") && (
          <button type="button" onClick={retryWatchSave} className="min-h-[44px] rounded-md border border-border/60 px-2 text-[12px] text-muted-foreground hover:text-foreground lg:min-h-[28px]" data-testid={`${id}-retry`}>Retry</button>
        )}
      </div>
      {watchSave.notice && <p className="text-[12px] leading-snug text-amber-200" role="status" data-testid={`${id}-notice`}>Changed on another device: showing the saved list.</p>}
      {watchSave.full && <p className="text-[12px] text-amber-200" data-testid={`${id}-full`}>List full at {WATCHLIST_MAX}: remove one to add another.</p>}

      {/* The list is data (symbols, prices, states), like a table: phone and tablet two or three up, the desktop rail one. */}
      <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-1" data-word-budget="data" data-testid={`${id}-rows`}>
        {watchlist.map((w, i) => {
          const r = rows[i];
          const isActive = w.symbol === activeChart;
          const st = r?.state ?? "not_read";
          const up = (r?.changePct ?? 0) > 0, down = (r?.changePct ?? 0) < 0;
          return (
            <div
              key={w.symbol}
              role="button"
              tabIndex={0}
              onClick={() => setActiveChart(w.symbol)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setActiveChart(w.symbol); } }}
              aria-pressed={isActive}
              className={["group flex min-h-[44px] min-w-0 cursor-pointer items-center gap-1 rounded-md border px-2 py-1 transition",
                isActive ? "border-cyan-500/50 bg-cyan-500/10" : "border-border/40 hover:border-border"].join(" ")}
              data-testid={tid(`watchlist-${w.symbol}`)}
              data-quote-state={st}
            >
              <div className="min-w-0 flex-1 leading-tight">
                <div className="flex items-baseline gap-1">
                  <span className={`truncate text-xs font-semibold ${isActive ? "text-cyan-300" : ""}`}>{w.label}</span>
                  {whales.symbols.has(w.symbol.replace(/^[$^]/, "").toUpperCase()) && <span className="shrink-0 rounded-full bg-foreground/10 px-1.5 text-[10px] leading-4 text-foreground" title="a whale alert fired on this ticker today (whale scan)" data-testid={tid(`watchlist-whale-${w.symbol}`)}>whale today</span>}
                  {r && (st === "stale" || st === "not_read") && <span className={`shrink-0 text-[11px] ${st === "stale" ? "text-amber-300" : "text-muted-foreground"}`} data-testid={tid(`watchlist-state-${w.symbol}`)}>{QUOTE_STATE_WORD[st]}</span>}
                </div>
                {/* Always a second line, so the rows keep their height when the quotes arrive (no layout shift). */}
                {r && r.last != null ? (
                  <div className="flex items-baseline gap-1.5 font-mono text-[12px] tabular-nums">
                    <span>{fmtPrice(r.last)}</span>
                    <span className={up ? "text-emerald-400" : down ? "text-rose-400" : "text-muted-foreground"}>{r.changePct != null ? `${up ? "+" : ""}${r.changePct.toFixed(2)}%` : "n/a"}</span>
                  </div>
                ) : (
                  <div className="font-mono text-[12px] text-muted-foreground">{r ? "no price" : q.isError ? "not read" : "reading"}</div>
                )}
              </div>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); removeTicker(w.symbol); }}
                aria-label={`Remove ${w.label}`}
                className="flex h-11 w-11 shrink-0 items-center justify-center text-muted-foreground opacity-100 hover:text-rose-400 lg:h-7 lg:w-7 lg:opacity-0 lg:group-hover:opacity-100 lg:focus:opacity-100"
                data-testid={tid(`remove-${w.symbol}`)}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
      <CardDetails id={id} lines={lines} className="[&>button]:min-h-[44px] lg:[&>button]:min-h-[32px]"
        extra={size ? null : <PanelImageButton title={"Watchlist"} ticker={null} panelKey={"watchlist"} testId={`card-image-${id}`} />}
        ai={{ title: "Watchlist", read: `${watchlist.length} tickers: ${watchlist.map((w) => w.symbol).join(", ")}.`, readAt: q.data ? etTimeLabel(q.data.asOfMs) : null,
          states: [quoteLine.text, save.text], figures: rows.flatMap((r, i) => (r && r.last != null ? [{ label: watchlist[i].symbol, value: `${fmtPrice(r.last)}${r.changePct != null ? ` (${r.changePct >= 0 ? "+" : ""}${r.changePct.toFixed(2)}%)` : ""}`, tag: QUOTE_STATE_WORD[r.state] }] : [])) }} />
    </PanelFrame>
  );
}

/** The panel in its own error boundary: a fault in it shows a small error card here and never takes down the tab. */
type WatchlistProps = PanelProps & { aiTab?: string; /** The Chart tab's rail only: keep the unprefixed test ids existing checks use. */ legacyTestIds?: boolean };
export default function WatchlistPanel(props: WatchlistProps) {
  return <ErrorBoundary compact label="Watchlist"><WatchlistPanelInner {...props} /></ErrorBoundary>;
}
