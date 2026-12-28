/**
 * TickerScanCard.tsx: scan any ticker (server/tickerScan.ts).
 *
 * Type a symbol; get five reads, each with its own state: the instrument,
 * the quote, volume against its 20-session average (paced to the session,
 * with the quiet-volume and block-print reads named by what they measure),
 * per-name dealer gamma, and the chain's most active contracts. The last
 * symbol is remembered per viewer. Descriptive only.
 */
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import DataStateChip, { dataStateChipView } from "@/components/DataStateChip";
import CardDetails from "@/components/CardDetails";
import { useTickers } from "@/components/TickerContext";
import { flipNear } from "@shared/flipNear";
import { tickerProblem, tickerSpelling } from "@shared/tickerFlow";
import { quoteAge, readAtChip, readAtText } from "@shared/signalsCompact";
import { Search } from "lucide-react";
import { levelCalcName, levelCalcWord, levelTermFor } from "@shared/levelPlainName";
import LevelSetChip from "@/components/levels/LevelSetChip";

// The desk's level names (shared/levelPlainName.ts: one table for every tab). This scan's two walls are the call-side and
// put-side strikes (server/tickerScan.ts structure.callWall, putWall), the Chart banner's numbers under the same names.
const NAMES = { up: levelCalcWord("call-side-above"), turning: levelCalcWord("net-zero"), down: levelCalcWord("put-side-below") };
const TURNING_TERM = levelTermFor(levelCalcName("net-zero")) ?? "";
const both = (name: string, term: string) => (term ? `${name} (${term})` : name);

/** Schwab's feed word for the reader: "rest" is a polled quote, "stream" a streamed one. */
const feedWord = (f: string | null | undefined) => (f === "rest" ? "polled" : f === "stream" ? "streamed" : f ?? "—");

interface Section { dataState: string; reason: string | null }
interface Scan {
  symbol: string; asOf: number; edition: string; session: "open" | "closed";
  instrument: Section & { description: string | null; assetType: string | null; exchange: string | null; found: boolean | null };
  quote: Section & { last: number | null; changePct: number | null; bid: number | null; ask: number | null; spreadPct: number | null; volume: number | null; feed: string | null; ageMs: number | null };
  volume: Section & {
    relative: { todayVolume: number | null; avg20: number | null; rel: number | null; relPaced: number | null; sessionFraction: number | null; sessions: number; dataState: string; reason: string | null };
    quiet: { flag: boolean | null; note: string };
    blocks: { available: boolean; prints: number; shareOfVolume: number | null; threshold: number | null; largest: { size: number; price: number | null; t: number } | null; note: string };
  };
  structure: Section & { spot: number | null; callWall: number | null; putWall: number | null; gammaFlip: number | null; maxPain: number | null; regime: string; distToCallWallPct: number | null; distToPutWallPct: number | null; pcrOi: number | null; pcrVol: number | null; atmIv: number | null; ivSkew25d: number | null; warnings: string[] };
  chain: Section & { contracts: Array<{ occ: string; type: "C" | "P"; strike: number; expiration: string; dte: number; volume: number; openInterest: number; volOiRatio: number; isNewStrike: boolean; mid: number; notional: number; tag: string; delta: number }>; asOf: number | null; stale: boolean };
  note: string;
}

const KEY = "batcave.scan.symbol";
const px = (n: number | null | undefined, d = 2) => (n == null ? "—" : n.toLocaleString("en-US", { maximumFractionDigits: d }));
const pct = (f: number | null | undefined, d = 2) => (f == null ? "—" : `${f > 0 ? "+" : ""}${(f * 100).toFixed(d)}%`);
const big = (n: number | null | undefined) => (n == null ? "—" : n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(Math.round(n)));
const x = (n: number | null | undefined) => (n == null ? "—" : `${n.toFixed(1)}x`);

function Stat({ label, alt, value, title, cls, sub }: { label: string; alt?: string; value: string; title?: string; cls?: string; sub?: string }) {
  return (
    <div className="rounded border border-border/40 bg-muted/10 px-2 py-1.5" title={title}>
      <div className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">{label}</div>
      {/* The trade's term for the level, on its own short line (it wrapped the label to three lines on a phone). */}
      {alt && <div className="font-mono text-[10px] text-muted-foreground/80">{alt}</div>}
      <div className={`break-words font-mono text-sm font-semibold tabular-nums ${cls ?? ""}`}>{value}</div>
      {sub && <div className="font-mono text-[10px] text-muted-foreground">{sub}</div>}
    </div>
  );
}

function SectionHead({ label, s, testId }: { label: string; s: Section; testId: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">{label}</span>
      <DataStateChip state={s.dataState} reason={s.reason} testId={testId} />
    </div>
  );
}

export default function TickerScanCard(_props: { ticker?: string | null } = {}) {
  // One box, two actions (straight alpha, owner 2026-12-08; it replaces the separate "Look up a ticker" box):
  // "Chart" shows the ticker on the Chart tab, where its read, levels and play card are; "Scan" reads it here.
  // The card sits at the top of the Chart tab (owner review, December 20, 2026, R-S4; it was on Signals).
  const { focusChart } = useTickers();
  const [draft, setDraft] = useState("");
  const [symbol, setSymbol] = useState<string>(() => { try { return localStorage.getItem(KEY) ?? ""; } catch { return ""; } });
  useEffect(() => { try { if (symbol) localStorage.setItem(KEY, symbol); else localStorage.removeItem(KEY); } catch { /* per-viewer convenience */ } }, [symbol]);
  // The scan's reads start folded to one line (review of #388: a ticker scanned once came back 980 px tall above the
  // chart on a phone at every later visit); the reader opens them, and Clear takes the scan away.
  const [open, setOpen] = useState(false);
  const clear = () => { setSymbol(""); setOpen(false); };

  const q = useQuery<Scan>({
    queryKey: ["/api/scan", symbol],
    queryFn: async () => (await apiRequest("GET", `/api/scan?symbol=${encodeURIComponent(symbol)}`)).json(),
    enabled: !!symbol,
    refetchInterval: 60_000,
    staleTime: 30_000,
    retry: false,
  });
  const d = q.data;
  // A submit that cannot be used says why, and typing clears it: never a dead button (owner review, R-S9).
  const [problem, setProblem] = useState<string | null>(null);
  const submit = () => {
    const bad = tickerProblem(draft); setProblem(bad); if (bad) return;
    const s = draft.trim().toUpperCase().replace(/^[$^]/, "");
    if (!/^[A-Z][A-Z0-9.\-]{0,9}$/.test(s)) { setProblem("Scan reads stocks, ETFs and cash indexes, for example NVDA or SPX."); return; }
    setSymbol(s); setDraft(""); setOpen(true);
  };
  // With the box empty, Chart opens the ticker already scanned here (review of #351).
  const chartSym = tickerSpelling(draft) || (symbol ? tickerSpelling(symbol) : "");
  const openChart = () => {
    const bad = tickerProblem(draft, symbol); setProblem(bad);
    if (bad || !chartSym) return;
    focusChart(chartSym);
    setDraft("");
    // The chart can be a screen below this box (on a phone the watchlist is between them): bring it into view, clear of
    // the pinned header, so pressing Chart shows what it did.
    window.setTimeout(() => {
      const el = document.querySelector<HTMLElement>('[data-testid="text-chart-symbol"]');
      if (!el) return;
      const head = document.querySelector("header")?.getBoundingClientRect().bottom ?? 0;
      const top = el.getBoundingClientRect().top;
      if (top < head + 8 || top > window.innerHeight * 0.6) window.scrollTo({ top: Math.max(0, top + window.scrollY - head - 16), behavior: "auto" });
    }, 60);
  };

  // Everything the card used to print under its tables (the method notes, the volume notes, the server's note)
  // is in its one Details, word for word, and in the tab's Copy for AI text.
  const details = [
    !symbol ? "Type a symbol Schwab serves. Five reads come back, each with its own state: instrument, quote, volume against its 20-session pace, per-name dealer gamma, and the chain's most active contracts." : null,
    "Chart shows the ticker on the chart and brings the chart into view: the read, every mapped level, where options price the week, and what followed past moves. Scan reads it here; Show scan opens its reads and Clear removes them.",
    d?.instrument.description ? `Instrument: ${d.symbol} · ${d.instrument.description}${d.instrument.exchange ? ` · ${d.instrument.exchange}` : ""}.` : null,
    d?.instrument.found === false ? `Schwab lists no instrument called ${d.symbol}; the reads below are for whatever the quote service returned, if anything.` : null,
    symbol && q.isError ? `scan unavailable: ${String((q.error as any)?.message ?? "error").slice(0, 120)}` : null,
    d ? `${d.volume.quiet.note} ${d.volume.blocks.note}` : null,
    d ? "ATM IV = nearest-strike IV (4 samples, 0-45 DTE). Skew = 8% OTM put IV minus 8% OTM call IV, all expiries, in pp (percentage points)." : null,
    d && d.structure.warnings.length > 0 ? d.structure.warnings.join("; ") : null,
    d ? d.note : null,
  ];
  const sectionStates = d ? (["quote", "volume", "structure", "chain"] as const).map((k) => `${k}: ${dataStateChipView({ state: d[k].dataState, reason: d[k].reason }, Date.now()).text}`) : [];
  return (
    <Card data-testid="ticker-scan-card" data-card="ticker-scan">
      <CardHeader className="pb-2">
        {/* The title and the box stay together at every width (review of #388: at 2560 px the title sat 2,300 px from the
            input). Controls are 44 px tall at every width (h-[44px], a set
            height: the site's 24 px floor for buttons from 1024 px, index.css, wins over a min-height class). */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="flex items-center gap-2">
            <Search className="h-4 w-4 text-amber-400" />
            <CardTitle className="text-sm font-semibold tracking-tight">Look up a ticker</CardTitle>
          </div>
          <form className="flex w-full items-center gap-2 sm:w-auto" onSubmit={(e) => { e.preventDefault(); openChart(); }}>
            <input value={draft} onChange={(e) => { setDraft(e.target.value); setProblem(null); }} placeholder={symbol || "NVDA"} aria-label="ticker" aria-invalid={!!problem} aria-describedby={problem ? "ticker-problem" : undefined} autoCapitalize="characters"
              className="min-h-[44px] w-full min-w-0 flex-1 rounded-md border border-border/60 bg-background px-3 font-mono text-sm uppercase sm:w-32 sm:flex-none" data-testid="ticker-scan-input" maxLength={10} />
            {/* Enter shows the ticker on the chart and brings the chart into view; Scan is the second action. */}
            <button type="submit" className="h-[44px] rounded-md border border-border/60 px-4 text-xs font-semibold text-foreground hover:bg-card disabled:opacity-50" data-testid="ticker-lookup-go" title="Show it on the chart">Chart</button>
            <button type="button" onClick={submit} className="h-[44px] rounded-md border border-amber-500/40 bg-amber-500/10 px-4 text-xs font-semibold text-amber-300" data-testid="ticker-scan-go" title="Scan it here">Scan</button>
          </form>
          {problem && <p id="ticker-problem" role="status" className="w-full text-[12px] text-amber-300" data-testid="ticker-problem">{problem}</p>}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {symbol && q.isLoading && <p className="text-[11px] text-muted-foreground">scanning {symbol}…</p>}
        {symbol && q.isError && (
          <p className="flex flex-wrap items-center gap-2 text-[12px] text-rose-300" data-testid="ticker-scan-error">scan unavailable for {symbol}
            <button type="button" onClick={clear} className="h-[44px] rounded-md border border-border/60 px-3 text-xs font-semibold text-foreground" data-testid="ticker-scan-clear">Clear</button>
          </p>
        )}
        {/* The scan in one line: the ticker, its last price and change, and when it was read; the reads open on a tap. */}
        {d && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="ticker-scan-line">
            <span className="min-w-0 font-mono text-[13px] text-foreground" title={d.instrument.description ?? undefined}>
              <span className="font-semibold">{d.symbol}</span> {px(d.quote.last)} <span className={d.quote.changePct == null ? "text-muted-foreground" : d.quote.changePct >= 0 ? "text-emerald-300" : "text-rose-300"}>{pct(d.quote.changePct)}</span>
              <span className="text-[11px] text-muted-foreground" data-testid="ticker-scan-read-at"> · {d.session} · {readAtChip(d.asOf)}</span>
            </span>
            <span className="ml-auto flex items-center gap-2">
              <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="ticker-scan-reads" className="h-[44px] rounded-md border border-border/60 px-3 text-xs font-semibold text-foreground hover:bg-card" data-testid="ticker-scan-toggle">{open ? "Hide scan" : "Show scan"}</button>
              <button type="button" onClick={clear} className="h-[44px] rounded-md border border-border/60 px-3 text-xs font-semibold text-muted-foreground hover:text-foreground" data-testid="ticker-scan-clear">Clear</button>
            </span>
          </div>
        )}
        {d && open && (
          <div id="ticker-scan-reads" className="space-y-4" data-testid="ticker-scan-reads">
            {d.instrument.found === false && <p className="text-[11px] text-amber-300" data-testid="ticker-scan-notfound">no such instrument at Schwab</p>}

            <div className="space-y-1.5" data-testid="ticker-scan-quote">
              <SectionHead label="quote" s={d.quote} testId="ticker-scan-quote-state" />
              <div data-word-budget="data" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                <Stat label="last" value={px(d.quote.last)} cls={d.quote.changePct == null ? "" : d.quote.changePct >= 0 ? "text-emerald-300" : "text-rose-300"} />
                <Stat label="change" value={pct(d.quote.changePct)} />
                <Stat label="bid / ask" value={`${px(d.quote.bid)} / ${px(d.quote.ask)}`} />
                <Stat label="spread" value={pct(d.quote.spreadPct, 3)} title="round-trip cost model for the underlying" />
                <Stat label="volume" value={big(d.quote.volume)} />
                <Stat label="quote" value={[feedWord(d.quote.feed), quoteAge(d.quote.ageMs)].filter(Boolean).join(" · ")} title="How Schwab served this quote, and how old it was when read" />
              </div>
            </div>

            <div className="space-y-1.5" data-testid="ticker-scan-volume">
              <SectionHead label="volume" s={d.volume} testId="ticker-scan-volume-state" />
              <div data-word-budget="data" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                <Stat label="20d avg" value={big(d.volume.relative.avg20)} title={`${d.volume.relative.sessions} sessions`} />
                <Stat label="rel. volume" value={x(d.volume.relative.rel)} title="today / 20-session average, raw" />
                <Stat label="paced" value={x(d.volume.relative.relPaced)} title="today / (average x share of the session elapsed)" cls={d.volume.relative.relPaced != null && d.volume.relative.relPaced >= 1.8 ? "text-amber-300" : ""} />
                <Stat label="quiet volume" value={d.volume.quiet.flag == null ? "—" : d.volume.quiet.flag ? "yes" : "no"} title={d.volume.quiet.note} cls={d.volume.quiet.flag ? "text-amber-300" : ""} />
                <Stat label="block prints" value={d.volume.blocks.available ? String(d.volume.blocks.prints) : "n/a"} title={d.volume.blocks.note} />
                <Stat label="block share" value={d.volume.blocks.shareOfVolume == null ? "—" : `${(d.volume.blocks.shareOfVolume * 100).toFixed(1)}%`} title={d.volume.blocks.note} />
              </div>
            </div>

            <div className="space-y-1.5" data-testid="ticker-scan-structure">
              <SectionHead label="gamma (45 DTE)" s={d.structure} testId="ticker-scan-structure-state" />
              <div data-testid="ticker-scan-set"><LevelSetChip set="month45" takenAtMs={d.chain.asOf ?? null} replyAtMs={d.asOf} testId="ticker-scan-set-chip" /></div>
              <div data-word-budget="data" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                <Stat label={NAMES.up} value={px(d.structure.callWall)} sub={d.structure.distToCallWallPct != null ? `${d.structure.distToCallWallPct.toFixed(2)}% from spot` : undefined} cls="text-rose-300" />
                <Stat label={NAMES.turning} alt={TURNING_TERM} value={px(d.structure.gammaFlip)} cls="text-amber-200" />
                <Stat label={NAMES.down} value={px(d.structure.putWall)} sub={d.structure.distToPutWallPct != null ? `${d.structure.distToPutWallPct.toFixed(2)}% from spot` : undefined} cls="text-emerald-300" />
                <Stat label="regime" value={d.structure.regime === "positive" ? "long γ" : d.structure.regime === "negative" ? "short γ" : "unknown"} title="positive = dealer hedging dampens moves; negative = dealer hedging adds to moves" sub={d.structure.regime === "positive" || d.structure.regime === "negative" ? flipNear(d.structure.spot, d.structure.gammaFlip) : undefined} />
                <Stat label="P/C OI · vol" value={`${px(d.structure.pcrOi)} · ${px(d.structure.pcrVol)}`} />
                <Stat label="ATM IV · skew" value={`${d.structure.atmIv == null ? "—" : (d.structure.atmIv * 100).toFixed(0) + "%"} · ${d.structure.ivSkew25d == null ? "—" : (d.structure.ivSkew25d * 100).toFixed(1) + "pp"}`} title="nearest-strike IV (4 samples, 0-45 DTE); 8% OTM put IV minus 8% OTM call IV, all expiries" />
              </div>
              {d.structure.warnings.length > 0 && <p className="text-[11px] text-amber-300/90" data-testid="ticker-scan-warnings">{d.structure.warnings.length} {d.structure.warnings.length === 1 ? "warning" : "warnings"} in Details</p>}
            </div>

            <div className="space-y-1.5" data-testid="ticker-scan-chain">
              <SectionHead label="most active (45 DTE)" s={d.chain} testId="ticker-scan-chain-state" />
              {d.chain.contracts.length > 0 && (
                <div className="hscroll-contain" data-word-budget="data">
                  <div className="sticky left-0 pb-1 text-[11px] text-muted-foreground sm:hidden" data-testid="ticker-scan-swipe-hint">swipe sideways for more columns</div>
                  <table className="w-full min-w-[560px] text-[11px]">
                    <thead className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                      <tr><th className="text-left">contract</th><th className="text-right">vol</th><th className="text-right">OI</th><th className="text-right">volume / open</th><th className="text-right">mid</th><th className="text-right">premium</th><th className="text-right">Δ</th><th className="text-right">tag</th></tr>
                    </thead>
                    <tbody className="font-mono tabular-nums">
                      {d.chain.contracts.slice(0, 12).map((c) => (
                        <tr key={c.occ} className="border-t border-border/30">
                          <td className="py-0.5">{d.symbol} {px(c.strike, 2)}{c.type} {c.expiration} <span className="text-muted-foreground">{c.dte}d</span></td>
                          <td className="text-right">{big(c.volume)}</td>
                          <td className="text-right">{big(c.openInterest)}</td>
                          <td className="text-right">{c.isNewStrike ? "new" : c.volOiRatio.toFixed(1)}</td>
                          <td className="text-right">{px(c.mid)}</td>
                          <td className="text-right">${big(c.notional)}</td>
                          <td className="text-right">{c.delta.toFixed(2)}</td>
                          <td className="text-right text-muted-foreground">{c.tag.toLowerCase().replace("_", " ")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

          </div>
        )}
        <CardDetails id="ticker-scan" lines={details} ai={{
          title: "Look up a ticker", order: 70,
          read: d ? `${d.symbol}${d.instrument.description ? ` (${d.instrument.description})` : ""}: last ${px(d.quote.last)} (${pct(d.quote.changePct)}), ${NAMES.up} ${px(d.structure.callWall)}, ${both(NAMES.turning, TURNING_TERM)} ${px(d.structure.gammaFlip)}, ${NAMES.down} ${px(d.structure.putWall)}` : symbol ? `${symbol}: ${q.isLoading ? "scanning" : q.isError ? "scan unavailable" : "no reply"}` : "no ticker scanned yet",
          readAt: d ? readAtText(d.asOf) : null,
          states: [d ? `session ${d.session}` : null, ...sectionStates].filter((x): x is string => !!x),
          figures: d ? [
            { label: "Last", value: px(d.quote.last) }, { label: "Change", value: pct(d.quote.changePct) },
            { label: "Volume vs 20-session average (paced)", value: x(d.volume.relative.relPaced), n: d.volume.relative.sessions },
            { label: NAMES.up, value: px(d.structure.callWall) }, { label: both(NAMES.turning, TURNING_TERM), value: px(d.structure.gammaFlip) }, { label: NAMES.down, value: px(d.structure.putWall) },
            { label: "Most active contracts", value: d.chain.contracts.slice(0, 5).map((c) => `${px(c.strike, 2)}${c.type} ${c.expiration} vol ${big(c.volume)} OI ${big(c.openInterest)}`).join("; ") || "none" },
          ] : [],
        }} />
      </CardContent>
    </Card>
  );
}
