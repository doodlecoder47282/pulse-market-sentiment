// Net premium (one ticker) and Flow Tide (the put/call recorder's set): one card, two sources of rows, the same
// sums (shared/netPremium.ts, from the stored five-minute contract record; server/netPremium.ts). Net call and net
// put premium through the session with the price line, 1D and 5D. An estimate, and the card says so. The face
// holds the two net figures, the classified share with its n, the unclassified premium and the contracts before
// the first read; everything else is in Details and Copy for AI.
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { apiRequest } from "@/lib/queryClient";
import { livePoll } from "@/lib/pollInterval";
import CardDetails from "@/components/CardDetails";
import ErrorBoundary from "@/components/ErrorBoundary";
import type { Candle } from "@/components/CandlestickChart";
import { etTime, etTimeLabel } from "@shared/etTime";
import { fullDate } from "@shared/fullDate";
import { premiumChip, premiumDetailLines, usdShort, type NetPremiumResponse, type PremiumRange, type StoredContractsResponse } from "@shared/netPremium";
import { ContractChip, useWatched } from "@/components/flow/FlowBits";
import { barPct } from "@shared/flowRead";
import { gapFaceLine, historyChip, historyDetailLines, HISTORY_RANGES, HISTORY_RANGE_WORDS, isHistoryRange, type HistoryRange, type PremiumHistoryView } from "@shared/premiumHistory";
import { Mag7Spreads, useMag7Spreads } from "./Mag7Spreads";
import { spreadsDetailLines } from "@shared/structures";
import { Chip, PanelFrame, PanelImageButton, Segmented, usePanelVisible, type PanelProps } from "./panelKit";

const RANGES = ["1D", "5D"] as const;
const ALL_RANGES = [...RANGES, ...HISTORY_RANGES] as const;
const PRICE_INTERVAL: Record<PremiumRange, string> = { "1D": "5m", "5D": "30m" };
// The Board E call and put colours (client/src/index.css --bc-call, --bc-put).
const CALL = "rgb(var(--bc-call))";
const PUT = "rgb(var(--bc-put))";
const PRICE = "hsl(var(--muted-foreground))";

type OhlcReply = { candles?: Candle[] };

function failedView(kind: "ticker" | "tide", symbol: string | null, range: PremiumRange, err: unknown): NetPremiumResponse {
  const msg = String((err as Error)?.message ?? err ?? "no reply").replace(/\s+/g, " ").slice(0, 140);
  return { kind, symbol, symbols: symbol ? [symbol] : [], range, state: "not_read", freshness: null, sample: false, reason: `the request to this server failed (${msg})`,
    lastReadMs: null, asOfMs: Date.now(), rollup: null, missing: [], maxDte: null, priceSymbol: symbol ?? "SPY" };
}

/** Net premium: the ticker's three busiest contracts in the record by premium added, each with its at-ask share. */
function TopContracts({ symbol, id, visible }: { symbol: string; id: string; visible: boolean }) {
  const watched = useWatched();
  const q = useQuery<StoredContractsResponse>({
    queryKey: ["/api/net-premium/contracts", symbol],
    queryFn: async () => (await apiRequest("GET", `/api/net-premium/contracts?symbol=${encodeURIComponent(symbol)}`)).json(),
    enabled: visible,
    refetchInterval: visible ? livePoll(60_000) : false,
    staleTime: 30_000,
    retry: 1,
  });
  const top = (q.data?.contracts ?? []).slice(0, 3);
  if (!top.length) return null;
  return (
    <div className="space-y-1" data-testid={`${id}-top`}>
      <div className="text-[12px] text-muted-foreground">Top 3 contracts</div>
      <ul className="space-y-1" data-word-budget="data">
        {top.map((c) => (
          <li key={c.occ} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[12px] tabular-nums" data-testid={`${id}-top-row`}>
            <ContractChip symbol={symbol.replace(/^\$/, "")} type={c.side} strike={c.strike} expiry={c.expiry} watched={watched} />
            <span className="flex items-center gap-3 font-mono">
              <span className="text-foreground">{usdShort(c.premium)}</span>
              <span className="bc-ask-ink">{c.askShare != null ? `${Math.round(c.askShare * 100)}% ask` : "ask n/a"}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Flow Tide: each ticker's net call (blue) and net put (amber), largest gap first: which names drive the tide. */
function TideBySymbol({ rows, id }: { rows: NonNullable<NetPremiumResponse["bySymbol"]>; id: string }) {
  if (!rows.length) return null;
  const max = Math.max(1, ...rows.flatMap((r) => [Math.abs(r.netCall), Math.abs(r.netPut)]));
  return (
    <div className="space-y-1" data-testid={`${id}-by-symbol`}>
      <div className="text-[12px] text-muted-foreground">By ticker, net call and net put</div>
      <ul className="space-y-1" data-word-budget="data">
        {rows.slice(0, 8).map((r) => (
          <li key={r.symbol} className="grid grid-cols-[3.5rem_minmax(0,1fr)_minmax(0,1fr)] items-center gap-2 text-[12px] tabular-nums" data-testid={`${id}-by-symbol-row`}>
            <span className="font-mono text-foreground">{r.symbol.replace(/^\$/, "")}</span>
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="h-1.5 rounded-full" style={{ width: `${Math.max(2, barPct(r.netCall, max)) * 0.6}%`, background: CALL, opacity: r.netCall >= 0 ? 0.8 : 0.4 }} />
              <span className="font-mono" style={{ color: CALL }}>{usdShort(r.netCall, true)}</span>
            </span>
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="h-1.5 rounded-full" style={{ width: `${Math.max(2, barPct(r.netPut, max)) * 0.6}%`, background: PUT, opacity: r.netPut >= 0 ? 0.8 : 0.4 }} />
              <span className="font-mono" style={{ color: PUT }}>{usdShort(r.netPut, true)}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PremiumCardInner({ kind, ticker, instanceId, size, aiTab, set = "market" }: PanelProps & { kind: "ticker" | "tide"; aiTab: string; set?: "market" | "mag7" }) {
  const [range, setRange] = useState<PremiumRange>("1D");
  // The longer views (R-C16), one ticker only: drawn from the kept session rows, not the five-minute record.
  const [long, setLong] = useState<HistoryRange | null>(null);
  const [frameRef, visible] = usePanelVisible<HTMLElement>();
  const symbol = kind === "tide" ? null : (ticker || "SPY").toUpperCase();
  const url = kind === "tide" ? `/api/flow-tide?range=${range}${set === "mag7" ? "&set=mag7" : ""}` : `/api/net-premium?symbol=${encodeURIComponent(symbol!)}&range=${range}`;
  const q = useQuery<NetPremiumResponse>({
    queryKey: kind === "tide" ? ["/api/flow-tide", range, set] : ["/api/net-premium", symbol, range],
    queryFn: async () => (await apiRequest("GET", url)).json(),
    // The record grows every five minutes at most: a minute's pace in the session, paused off screen.
    refetchInterval: visible ? livePoll(60_000) : false,
    staleTime: 30_000,
    retry: 1,
  });
  const hist = useQuery<PremiumHistoryView>({
    queryKey: ["/api/net-premium/history", symbol, long],
    queryFn: async () => (await apiRequest("GET", `/api/net-premium/history?symbol=${encodeURIComponent(symbol!)}&range=${long}`)).json(),
    enabled: kind === "ticker" && !!long && visible,
    staleTime: 5 * 60_000,
    retry: 1,
  });
  const h = long ? hist.data ?? null : null;
  const histRows = useMemo(() => {
    const ds = h?.days ?? [];
    const years = new Set(ds.map((d) => d.day.slice(0, 4)));
    return ds.map((d) => ({ label: years.size > 1 ? fullDate(d.day) : fullDate(d.day).replace(/, \d{4}$/, ""), netCall: d.netCall, netPut: d.netPut, price: d.close }));
  }, [h]);
  const spreadsQ = useMag7Spreads(set === "mag7" && visible), spreads = spreadsQ.data ?? null;
  const r: NetPremiumResponse | null = q.data ?? (q.isError ? failedView(kind, symbol, range, q.error) : null);
  const priceSymbol = r?.priceSymbol ?? symbol ?? "SPY";
  // The price line from the same Schwab bars the Chart tab draws (shared query key: one fetch).
  const price = useQuery<OhlcReply>({
    queryKey: ["/api/ohlc", priceSymbol, range, PRICE_INTERVAL[range]],
    queryFn: async () => (await apiRequest("GET", `/api/ohlc?symbol=${encodeURIComponent(priceSymbol)}&tf=${range}&interval=${PRICE_INTERVAL[range]}`)).json(),
    enabled: !!r?.rollup,
    refetchInterval: visible ? livePoll(60_000) : false,
    staleTime: 30_000,
    retry: 1,
  });

  const rows = useMemo(() => {
    const pts = r?.rollup?.points ?? [];
    const bucket = r?.rollup?.bucketMs ?? 5 * 60_000;
    const px = new Map<number, number>();
    for (const c of price.data?.candles ?? []) if (Number.isFinite(c.c)) px.set(Math.floor((c.t * 1000) / bucket) * bucket, c.c);
    // 5D: "Dec 7 2:30 PM" with the year in the caption under the chart; across a year end the labels carry it.
    const years = new Set(pts.map((p) => p.day.slice(0, 4)));
    const dayLabel = (d: string) => (years.size > 1 ? fullDate(d) : fullDate(d).replace(/, \d{4}$/, ""));
    return pts.map((p) => ({ t: p.t, label: range === "1D" ? etTime(p.t) : `${dayLabel(p.day)} ${etTime(p.t)}`, netCall: p.netCall, netPut: p.netPut, price: px.get(p.t) ?? null }));
  }, [r, price.data, range]);
  const hasPrice = rows.some((x) => x.price != null);
  // The year for the 5D axis caption, when every session sits in one year (otherwise the labels carry it).
  const axisYears = new Set((r?.rollup?.points ?? []).map((p) => p.day.slice(0, 4)));
  const axisYear = range === "5D" && axisYears.size === 1 ? [...axisYears][0] : null;

  const chip = r ? premiumChip(r) : { text: "reading the record", tone: "quiet" as const };
  const t = r?.rollup ?? null;
  const id = `${instanceId}-${kind === "tide" ? (set === "mag7" ? "mag7-flow" : "flow-tide") : "net-premium"}`;
  const title = kind === "tide" ? (set === "mag7" ? "Mag 7 flow" : "Flow Tide") : "Net premium";
  const tideSet = kind === "tide" ? r?.symbols ?? [] : [];
  const flowLines = long ? (h ? historyDetailLines(h) : hist.isError ? [`Not read: the request to this server failed (${String((hist.error as Error)?.message ?? hist.error).slice(0, 120)}).`] : []) : r ? premiumDetailLines(r, tideSet) : [];
  const lines = set === "mag7" ? [...flowLines, ...spreadsDetailLines(spreads, spreadsQ.isError)] : flowLines;
  const state = long ? (h ? (h.state === "not_read" ? "not_read" : "ok") : hist.isError ? "not_read" : "loading") : !r ? "loading" : r.state;
  // On a board the chart takes what the body leaves after the figures, legend, summary and Details.
  // The top-contracts list (Net premium, about 90 px) or the by-ticker bars (Flow Tide, about 24 px a ticker) take their share.
  const extraH = kind === "tide" ? 28 + 24 * Math.min(8, r?.bySymbol?.length ?? 0) + (set === "mag7" ? 100 : 0) : 90;
  const chartH = size ? Math.max(120, Math.min(320, size.heightPx - 250 - extraH)) : 200;
  const before = t ? t.beforeFirstRead.calls + t.beforeFirstRead.puts : 0;
  const readText = long ? (h && h.state !== "not_read" ? `Net premium ${symbol}, ${HISTORY_RANGE_WORDS[long]} view (${historyChip(h)}): net call ${usdShort(h.netCall, true)}, net put ${usdShort(h.netPut, true)} (estimate). ${gapFaceLine(h)}` : `Net premium ${symbol}, ${HISTORY_RANGE_WORDS[long]} view: not read.`) : r && t ? `${title}${symbol ? ` ${symbol}` : ""}, ${range}: net call ${usdShort(t.netCall, true)}, net put ${usdShort(t.netPut, true)} (estimate).` : r?.state === "not_read" ? `${title}${symbol ? ` ${symbol}` : ""}: not read.` : null;

  return (
    <PanelFrame instanceId={instanceId} cardId={id} title={title} aiTab={kind === "tide" ? `${aiTab} · ${title}` : `${aiTab} · Net premium ${symbol}`} state={state} testId={`panel-${id}`} frameRef={frameRef} size={size}
      sub={symbol ? <span className="font-mono text-[13px] text-muted-foreground" data-word-budget="data">{symbol}</span> : null}
      controls={kind === "tide" ? <Segmented value={range} options={RANGES} onChange={setRange} testId={`${id}-range`} label="Range" /> : undefined}>
      <div className="flex flex-wrap items-center gap-1.5">
        <Chip tone="quiet" testId={`${id}-estimate`}>estimate</Chip>
        {long
          ? <Chip tone={h?.sample ? "sample" : h?.state === "ok" ? "quiet" : h ? "stale" : "quiet"} testId={`${id}-state`}>{h ? `${h.sample ? "sample data · " : ""}${historyChip(h)}` : hist.isError ? "not read" : "reading the history"}</Chip>
          : <Chip tone={chip.tone} testId={`${id}-state`}>{chip.text}</Chip>}
        {kind === "tide" && r?.missing.length ? <Chip tone="stale" testId={`${id}-missing`}>{`${r.missing.length} of ${r.symbols.length} not read`}</Chip> : null}
        {/* One group, 1D to 1Y: the first two from the five-minute record, the rest from the kept session rows. */}
        {kind === "ticker" && <span className="ml-auto"><Segmented value={long ?? range} options={ALL_RANGES} onChange={(v) => { if (isHistoryRange(v)) setLong(v); else { setLong(null); setRange(v); } }} testId={`${id}-range`} label="Range" /></span>}
      </div>

      {long ? (
        !h ? (hist.isError
          ? <p className="text-[13px] leading-snug text-muted-foreground" data-testid={`${id}-history-not-read`}>Not read: the request to this server failed.</p>
          : <div className="h-[120px] animate-pulse rounded-md bg-muted/20" aria-hidden="true" />)
        : h.state === "not_read" ? (
          <p className="text-[13px] leading-snug text-muted-foreground" data-testid={`${id}-history-not-read`}>Not read: no finished session of <span data-word-budget="data">{symbol}</span> is kept yet. The history starts with the first session recorded.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              <div className="min-w-0 rounded-md border border-border/40 px-2 py-1.5">
                <div className="text-[12px] text-muted-foreground">Net call</div>
                <div className="bc-poster text-[22px] tabular-nums" style={{ color: CALL }} data-word-budget="data" data-testid={`${id}-net-call`}>{usdShort(h.netCall, true)}</div>
              </div>
              <div className="min-w-0 rounded-md border border-border/40 px-2 py-1.5">
                <div className="text-[12px] text-muted-foreground">Net put</div>
                <div className="bc-poster text-[22px] tabular-nums" style={{ color: PUT }} data-word-budget="data" data-testid={`${id}-net-put`}>{usdShort(h.netPut, true)}</div>
              </div>
            </div>
            {histRows.length > 1 ? (
              <div className="w-full" style={{ height: chartH }} data-word-budget="data" role="img" aria-label={`Net premium by session over ${HISTORY_RANGE_WORDS[long]}: net call and net put, with the close`} data-testid={`${id}-history-chart`}>
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={histRows} margin={{ top: 6, right: 4, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.25} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={28} />
                    <YAxis yAxisId="p" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} width={52} tickFormatter={(v) => usdShort(Number(v))} />
                    <YAxis yAxisId="px" orientation="right" domain={["auto", "auto"]} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} width={44} tickFormatter={(v) => Number(v).toFixed(0)} />
                    <ReferenceLine yAxisId="p" y={0} stroke="hsl(var(--border))" />
                    <Tooltip contentStyle={{ background: "hsl(var(--background))", border: "1px solid hsl(var(--border))", borderRadius: 6, fontSize: 12 }}
                      formatter={(v: any, name: string) => (name === "price" ? [Number(v).toFixed(2), "close"] : [usdShort(Number(v), true), name === "netCall" ? "net call" : "net put"])} />
                    <Line yAxisId="p" type="monotone" dataKey="netCall" stroke={CALL} strokeWidth={2} dot={histRows.length < 30} isAnimationActive={false} name="netCall" />
                    <Line yAxisId="p" type="monotone" dataKey="netPut" stroke={PUT} strokeWidth={2} dot={histRows.length < 30} isAnimationActive={false} name="netPut" />
                    <Line yAxisId="px" type="monotone" dataKey="price" stroke={PRICE} strokeDasharray="4 3" strokeWidth={1.25} dot={false} connectNulls isAnimationActive={false} name="price" />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-[13px] text-muted-foreground" data-testid={`${id}-few-steps`}>One session kept: too few to draw yet.</p>
            )}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground" aria-hidden="true">
              <span className="inline-flex items-center gap-1"><span className="h-0.5 w-3" style={{ background: CALL }} />net call</span>
              <span className="inline-flex items-center gap-1"><span className="h-0.5 w-3" style={{ background: PUT }} />net put</span>
              <span className="inline-flex items-center gap-1"><span className="h-0.5 w-3 border-t border-dashed" style={{ borderColor: PRICE }} />close</span>
            </div>
            <p className="text-[13px] leading-snug text-muted-foreground" data-testid={`${id}-gap-record`}>{gapFaceLine(h)}</p>
          </>
        )
      ) : r?.state === "not_read" ? (
        <p className="text-[13px] leading-snug text-muted-foreground" data-testid={`${id}-not-read`}>{kind === "tide" ? "Not read: the set's option chains were not recorded in the last ten sessions." : `Not read: ${symbol}'s option chain was not recorded in the last ten sessions.`}</p>
      ) : !t ? (
        <div className="h-[120px] animate-pulse rounded-md bg-muted/20" aria-hidden="true" />
      ) : r?.state === "none" ? (
        // Contracts were recorded, but none were added after their first read: an observed nothing, not "not read".
        <p className="text-[13px] leading-snug text-muted-foreground" data-testid={`${id}-none`}>
          Contracts recorded; none added since their first read{before > 0 ? <> · <span data-word-budget="data">{before.toLocaleString("en-US")}</span> contracts before first read</> : null}.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <div className="min-w-0 rounded-md border border-border/40 px-2 py-1.5">
              <div className="text-[12px] text-muted-foreground">Net call</div>
              <div className="bc-poster text-[22px] tabular-nums" style={{ color: CALL }} data-word-budget="data" data-testid={`${id}-net-call`}>{usdShort(t.netCall, true)}</div>
            </div>
            <div className="min-w-0 rounded-md border border-border/40 px-2 py-1.5">
              <div className="text-[12px] text-muted-foreground">Net put</div>
              <div className="bc-poster text-[22px] tabular-nums" style={{ color: PUT }} data-word-budget="data" data-testid={`${id}-net-put`}>{usdShort(t.netPut, true)}</div>
            </div>
          </div>
          {rows.length > 1 ? (
            <div className="w-full" style={{ height: chartH }} data-word-budget="data" role="img" aria-label={`${title} through ${range}: net call and net put premium${hasPrice ? ` with ${priceSymbol} price` : ""}`} data-testid={`${id}-chart`}>
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={rows} margin={{ top: 6, right: hasPrice ? 4 : 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.25} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={28} />
                  <YAxis yAxisId="p" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} width={52} tickFormatter={(v) => usdShort(Number(v))} />
                  {hasPrice && <YAxis yAxisId="px" orientation="right" domain={["auto", "auto"]} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} width={44} tickFormatter={(v) => Number(v).toFixed(0)} />}
                  <ReferenceLine yAxisId="p" y={0} stroke="hsl(var(--border))" />
                  <Tooltip contentStyle={{ background: "hsl(var(--background))", border: "1px solid hsl(var(--border))", borderRadius: 6, fontSize: 12 }}
                    formatter={(v: any, name: string) => (name === "price" ? [Number(v).toFixed(2), priceSymbol] : [usdShort(Number(v), true), name === "netCall" ? "net call" : "net put"])} />
                  <Line yAxisId="p" type="monotone" dataKey="netCall" stroke={CALL} strokeWidth={2} dot={false} isAnimationActive={false} name="netCall" />
                  <Line yAxisId="p" type="monotone" dataKey="netPut" stroke={PUT} strokeWidth={2} dot={false} isAnimationActive={false} name="netPut" />
                  {hasPrice && <Line yAxisId="px" type="monotone" dataKey="price" stroke={PRICE} strokeDasharray="4 3" strokeWidth={1.25} dot={false} connectNulls isAnimationActive={false} name="price" />}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="text-[13px] text-muted-foreground" data-testid={`${id}-few-steps`}>Too few steps to draw yet.</p>
          )}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground" aria-hidden="true">
            <span className="inline-flex items-center gap-1"><span className="h-0.5 w-3" style={{ background: CALL }} />net call</span>
            <span className="inline-flex items-center gap-1"><span className="h-0.5 w-3" style={{ background: PUT }} />net put</span>
            {hasPrice && <span className="inline-flex items-center gap-1"><span className="h-0.5 w-3 border-t border-dashed" style={{ borderColor: PRICE }} /><span data-word-budget="data">{priceSymbol}</span> price</span>}
            {axisYear && <span data-testid={`${id}-axis-year`}>times ET, <span data-word-budget="data">{axisYear}</span></span>}
          </div>
          {kind === "ticker" && symbol ? <TopContracts symbol={symbol} id={id} visible={visible} /> : null}
          {kind === "tide" && r?.bySymbol?.length ? <TideBySymbol rows={r.bySymbol} id={id} /> : null}
          <p className="text-[13px] leading-snug text-muted-foreground" data-testid={`${id}-summary`}>
            {t.classifiedPct == null ? <>nothing added since first read</> : <>classified <span data-word-budget="data">{`${Math.round(t.classifiedPct)}% of ${usdShort(t.total)} (n=${t.steps.toLocaleString("en-US")})`}</span></>}
            {" · "}unclassified <span data-word-budget="data">{usdShort(t.unclassified)}</span>
            {before > 0 ? <>{" · "}<span data-word-budget="data">{before.toLocaleString("en-US")}</span> contracts before first read</> : null}
          </p>
        </>
      )}

      {/* Its own record: drawn whether or not the premium sums above were read. */}
      {set === "mag7" ? <Mag7Spreads data={spreads} failed={spreadsQ.isError} id={id} /> : null}
      <CardDetails id={id} lines={lines} className="[&>button]:min-h-[44px] lg:[&>button]:min-h-[32px]"
        extra={size ? null : <PanelImageButton title={title} ticker={symbol} panelKey={kind === "tide" ? (set === "mag7" ? "mag7-flow" : "flow-tide") : "net-premium"} testId={`card-image-${id}`} />}
        aiExtra={kind === "tide" && r?.bySymbol?.length ? r.bySymbol.map((b) => `By ticker, ${b.symbol.replace(/^\$/, "")}: net call ${usdShort(b.netCall, true)}, net put ${usdShort(b.netPut, true)}, of ${usdShort(b.total)} premium added`) : undefined}
        ai={{ title: kind === "tide" ? (set === "mag7" ? "Mag 7 flow (net option premium of the seven, summed)" : "Flow Tide (market-wide net option premium)") : `Net premium · ${symbol}`, read: readText,
          readAt: long ? (h?.to ? `sessions through ${fullDate(h.to)}` : null) : r?.lastReadMs != null ? etTimeLabel(r.lastReadMs) : null,
          states: long ? [h ? historyChip(h) : "not read", "estimate", "by session"] : [chip.text, "estimate", ...(r?.missing.length ? [`not read: ${r.missing.join(", ")}`] : [])],
          figures: long ? (h && h.state !== "not_read" ? [{ label: "Net call", value: usdShort(h.netCall, true), n: h.held }, { label: "Net put", value: usdShort(h.netPut, true), n: h.held }] : []) : t ? [
            { label: "Net call", value: usdShort(t.netCall, true) },
            { label: "Net put", value: usdShort(t.netPut, true) },
            { label: "Classified share of premium", value: t.classifiedPct == null ? "n/a" : `${Math.round(t.classifiedPct)}%`, n: t.steps },
            { label: "Unclassified premium", value: usdShort(t.unclassified) },
            { label: "Contracts before first read", value: before.toLocaleString("en-US") },
          ] : [] }} />
    </PanelFrame>
  );
}

/** The panel in its own error boundary: a fault in it shows a small error card here and never takes down the tab. */
export default function PremiumCard(props: PanelProps & { kind: "ticker" | "tide"; aiTab: string; set?: "market" | "mag7" }) {
  return <ErrorBoundary compact label={props.kind === "tide" ? "Flow Tide" : "Net premium"}><PremiumCardInner {...props} /></ErrorBoundary>;
}
