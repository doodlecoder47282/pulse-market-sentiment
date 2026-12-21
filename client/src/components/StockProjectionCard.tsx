// A ticker's projection on the Models tab: the stock's own priced bands, three paths tied to the market,
// and its gamma map's levels, in one chart (build list P1 to P3, docs/MASTER_FIX_LIST.md).
// Everything shown is computed on the server (server/stockProjection.ts, shared/stockProjection.ts);
// this file only draws it.

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { nextAskMs } from "@shared/retrySoon";
import { etTimeLabel } from "@shared/etTime";
import { fullDate } from "@shared/fullDate";
import { projectionHeadlines } from "@shared/projectionHeadlines";
import QuickDetails from "@/components/QuickDetails";

interface Band { day: number; date: string; q10: number; q25: number; q50: number; q75: number; q90: number }
interface PathPoint { day: number; date: string; strong: number; middle: number; weak: number }
interface Resp {
  state: "ok" | "unavailable"; reason: string | null; symbol: string; market: string; spot: number | null; asOfMs: number; priceAsOfMs: number | null; priceIsLastClose: boolean;
  widthFrom: string | null; bands: Band[]; beta: { beta: number; r2: number; n: number; line: string } | null; betaWhy: string | null;
  paths: PathPoint[]; levels: Array<{ name: string; price: number; from: string }>;
  figures: { range: string; strong: string; weak: string } | null; figuresDay: number; notes: string[];
  sector?: { fund: string; name: string; beta: number; r2: number; n: number; line: string } | null;
  sides?: { state: "ok" | "unknown"; expiry: string | null; downPct: number | null; upPct: number | null; line: string } | null;
  gamma?: { tiltPct: number; sharePct: number | null; line: string } | null;
  earnings?: { date: string; timingLabel: string; day: number | null; jumpPct: number | null; typicalPct?: number | null; line: string } | null;
  record?: { ticker: string; all: string } | null;
}

const PRESETS = ["NVDA", "TSLA", "AAPL", "SNDK", "QQQ", "IWM"];
const W = 760, H = 320, L = 56, R = 132, T = 16, B = 34;

function Chart({ d }: { d: Resp }) {
  const spot = d.spot as number;
  const n = d.bands[d.bands.length - 1].day;
  const inView = d.levels.filter((l) => Math.abs(l.price / spot - 1) < 0.35);
  const ys = [spot, ...d.bands.flatMap((b) => [b.q10, b.q90]), ...d.paths.flatMap((p) => [p.strong, p.weak]), ...inView.map((l) => l.price)];
  const lo = Math.min(...ys), hi = Math.max(...ys), pad = (hi - lo) * 0.06 || spot * 0.01;
  const y = (v: number) => T + (H - T - B) * (1 - (v - (lo - pad)) / (hi - lo + 2 * pad));
  const x = (day: number) => L + ((W - L - R) * day) / n;
  const fx = (v: number) => (spot >= 1000 ? v.toLocaleString("en-US", { maximumFractionDigits: 0 }) : v.toFixed(2));
  const area = (up: (b: Band) => number, dn: (b: Band) => number) =>
    `M ${x(0)} ${y(spot)} ` + d.bands.map((b) => `L ${x(b.day)} ${y(up(b))}`).join(" ") + " " + [...d.bands].reverse().map((b) => `L ${x(b.day)} ${y(dn(b))}`).join(" ") + " Z";
  const line = (get: (p: PathPoint) => number) => `M ${x(0)} ${y(spot)} ` + d.paths.map((p) => `L ${x(p.day)} ${y(get(p))}`).join(" ");
  const last = d.paths[d.paths.length - 1];
  const tone = (end: number) => (end >= spot ? { fill: "fill-emerald-300", stroke: "stroke-emerald-300" } : { fill: "fill-rose-300", stroke: "stroke-rose-300" });
  const ticks = [lo, (lo + hi) / 2, hi];
  // Right-edge labels are kept from sitting on each other: sorted by height and pushed apart to 13px.
  const labels: Array<{ at: number; text: string; cls: string }> = [
    // The number is this stock's price under that market outcome; the colour follows where the STOCK ends
    // (above or below today's price), so a stock that moves against the market is not coloured backwards.
    ...(last ? [
      { at: y(last.strong), text: `if ${d.market} strong: ${fx(last.strong)}`, cls: tone(last.strong).fill },
      { at: y(last.weak), text: `if ${d.market} weak: ${fx(last.weak)}`, cls: tone(last.weak).fill },
    ] : []),
    ...inView.map((l) => ({ at: y(l.price), text: `${l.name} ${fx(l.price)}`, cls: "fill-amber-200" })),
  ].sort((a, b) => a.at - b.at);
  for (let k = 1; k < labels.length; k++) if (labels[k].at - labels[k - 1].at < 13) labels[k].at = labels[k - 1].at + 13;
  // Kept inside the plot: if the push ran past the bottom, the whole stack is lifted by the overshoot.
  const over = labels.length ? labels[labels.length - 1].at - (H - B - 4) : 0;
  if (over > 0) for (const l of labels) l.at = Math.max(T + 6, l.at - over);
  const day5 = d.bands.find((b) => b.day === d.figuresDay);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="bc-chart w-full 3xl:max-w-4xl" role="img" data-testid="stock-projection-chart"
      aria-label={`${d.symbol} over the next ${n} sessions: the range its own options price${d.paths.length ? `, and three paths tied to ${d.market}` : ""}${inView.length ? `, with ${inView.map((l) => l.name).join(", ")} marked` : ""}`}>
      {ticks.map((t, k) => (
        <g key={k}>
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="stroke-border/40" strokeWidth={1} />
          <text x={L - 6} y={y(t) + 4} textAnchor="end" className="fill-muted-foreground font-mono text-[11px]">{fx(t)}</text>
        </g>
      ))}
      <path d={area((b) => b.q90, (b) => b.q10)} className="fill-sky-400/10" />
      <path d={area((b) => b.q75, (b) => b.q25)} className="fill-sky-400/20" />
      <line x1={x(0)} x2={x(n)} y1={y(spot)} y2={y(spot)} className="stroke-foreground/40" strokeWidth={1} strokeDasharray="2 4" />
      {inView.map((l) => <line key={l.name} x1={L} x2={W - R} y1={y(l.price)} y2={y(l.price)} className="stroke-amber-300/60" strokeWidth={1} strokeDasharray="6 4" />)}
      {d.paths.length > 0 && (
        <>
          <path d={line((p) => p.strong)} className={tone(last.strong).stroke} strokeWidth={2} fill="none" />
          <path d={line((p) => p.middle)} className="stroke-foreground/70" strokeWidth={1.5} fill="none" />
          <path d={line((p) => p.weak)} className={tone(last.weak).stroke} strokeWidth={2} fill="none" strokeDasharray="7 4" />
        </>
      )}
      <circle cx={x(0)} cy={y(spot)} r={4} className="fill-foreground" />
      <text x={x(0) + 8} y={y(spot) - 8} className="fill-foreground font-mono text-[12px]">{fx(spot)}</text>
      {labels.map((l, k) => <text key={k} x={W - R + 8} y={l.at + 4} className={`${l.cls} text-[11px]`}>{l.text}</text>)}
      {day5 && <line x1={x(day5.day)} x2={x(day5.day)} y1={T} y2={H - B} className="stroke-border/60" strokeWidth={1} />}
      {d.bands.filter((b) => b.day === 1 || b.day === d.figuresDay || b.day === n).map((b) => (
        <text key={b.day} x={x(b.day)} y={H - 12} textAnchor="middle" className="fill-muted-foreground text-[11px]">{fullDate(b.date)}</text>
      ))}
      <text x={x(0)} y={H - 12} textAnchor="middle" className="fill-muted-foreground text-[11px]">now</text>
      {/* The session whose close first shows the earnings report (build list P4). */}
      {d.earnings?.day != null && d.earnings.day >= 1 && d.earnings.day <= n && (
        <g data-testid="stock-projection-earnings-mark">
          <line x1={x(d.earnings.day)} x2={x(d.earnings.day)} y1={T} y2={H - B} className="stroke-amber-300/70" strokeDasharray="3 3" strokeWidth={1} />
          <text x={x(d.earnings.day)} y={T + 9} textAnchor="middle" className="fill-amber-300 text-[10px]">earnings</text>
        </g>
      )}
    </svg>
  );
}

export default function StockProjectionCard() {
  const [symbol, setSymbol] = useState("NVDA");
  const [draft, setDraft] = useState("");
  const q = useQuery<Resp>({
    queryKey: ["/api/stock-projection", symbol],
    queryFn: async () => (await apiRequest("GET", `/api/stock-projection?symbol=${encodeURIComponent(symbol)}`)).json(),
    refetchInterval: (query) => {
      const failed = query.state.status === "error";
      const data = query.state.data as Resp | undefined;
      return nextAskMs({ read: !failed && data?.state === "ok", reason: failed ? String((query.state.error as any)?.message ?? "") : data?.reason ?? null, asks: query.state.dataUpdateCount + query.state.errorUpdateCount, normalMs: 5 * 60_000, spread: Math.random() });
    },
    staleTime: 60_000, retry: false,
  });
  const d = q.data;
  // One short line per extra reading; each full sentence, with how it is worked out, is behind the tap under the chart.
  const heads = d && d.state === "ok" ? projectionHeadlines(d) : [];
  const go = (s: string) => { const c = s.trim().toUpperCase().replace(/[^A-Z0-9.$^/-]/g, ""); if (c) { setSymbol(c); setDraft(""); } };
  return (
    <section className="rounded-2xl border border-border/50 bg-card/60 p-4 sm:p-5" data-testid="stock-projection" aria-label="Projection for any ticker">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-foreground">Projection · {d?.symbol ?? symbol}</h2>
          <p className="text-[12px] text-muted-foreground">any ticker, next 10 sessions: the range its own options price, and where its link to the market would take it</p>
        </div>
        <form className="flex flex-wrap items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); go(draft); }}>
          {PRESETS.map((p) => (
            <button key={p} type="button" onClick={() => go(p)} data-testid={`stock-projection-preset-${p}`}
              className={`min-h-[44px] rounded-lg border px-2.5 text-[12px] lg:min-h-0 lg:py-1 ${symbol === p ? "border-sky-400/60 bg-sky-400/10 text-foreground" : "border-border/50 text-muted-foreground hover:text-foreground"}`}>{p}</button>
          ))}
          <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="ticker" aria-label="Ticker to project" data-testid="stock-projection-symbol"
            className="min-h-[44px] w-24 rounded-lg border border-border/60 bg-background/60 px-2 font-mono text-sm uppercase text-foreground lg:min-h-0 lg:py-1" />
          <button type="submit" data-testid="stock-projection-go" className="min-h-[44px] rounded-lg border border-border/60 px-3 text-[12px] text-foreground lg:min-h-0 lg:py-1">show</button>
        </form>
      </div>

      {q.isLoading ? <p className="mt-4 text-sm text-muted-foreground" data-testid="stock-projection-loading">Building the projection for {symbol}…</p>
        : !d || d.state !== "ok" || d.spot == null ? <p className="mt-4 text-sm text-amber-300" data-testid="stock-projection-reason">No projection for {symbol} just now: {d?.reason ?? (/^50[234]/.test(String((q.error as any)?.message ?? "")) ? "the server is restarting; it is usually back within a minute" : (q.error as any)?.message) ?? "the request did not come back"}.</p>
        : (
          <div className="mt-3 space-y-3">
            <p className="text-sm leading-relaxed text-foreground" data-testid="stock-projection-sentence">
              {d.figures ? (d.priceIsLastClose
                ? <>{d.symbol} has no usable option chain, so its range is sized from its last 30 sessions of movement: over {d.figuresDay === 1 ? "the next session" : `${d.figuresDay} sessions`}, {d.figures.range.split(" in ")[0]}, from its last close.</>
                : <>Over {d.figuresDay === 1 ? "the next session" : `${d.figuresDay} sessions`} {d.symbol}'s own options price it between {d.figures.range.split(" in ")[0].replace(" to ", " and ")}.</>) : null}
              {d.beta ? <> {d.beta.line}</> : d.betaWhy ? <> No market link is drawn: {d.betaWhy}.</> : null}
            </p>
            {heads.length ? (
              <ul className="space-y-0.5 text-[13px] leading-snug text-muted-foreground 3xl:max-w-[66ch]" data-testid="stock-projection-headlines">
                {heads.map((h) => <li key={h.key} data-testid={`stock-projection-headline-${h.key}`} className={h.key === "earnings" ? "text-amber-200/90" : undefined}>{h.text}</li>)}
              </ul>
            ) : null}
            {/* From 1920 px the chart (with its key) and the three figures sit side by side: the chart stops at 896 px,
                where its labels keep their size, and the figures take the rest of the card, one over the other. */}
            <div className="space-y-3 wide:grid wide:grid-cols-[minmax(0,56rem)_minmax(0,1fr)] wide:items-center wide:gap-x-8 wide:space-y-0" data-testid="stock-projection-picture">
            <div className="space-y-3">
            <Chart d={d} />
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground" data-testid="stock-projection-legend">
              <span><span className="mr-1 inline-block h-2 w-4 rounded-sm bg-sky-400/30 align-middle" />middle half of {d.priceIsLastClose ? "the range" : "the pricing"}</span>
              <span><span className="mr-1 inline-block h-2 w-4 rounded-sm bg-sky-400/10 align-middle ring-1 ring-sky-400/20" />middle 80%</span>
              {d.paths.length > 0 && <><span><span className="mr-1 inline-block h-0.5 w-4 bg-foreground align-middle" />solid: if {d.market} finishes strong</span>
                <span><span className="mr-1 inline-block h-0.5 w-4 bg-foreground/60 align-middle" />thin: if {d.market} finishes in the middle</span>
                <span><span className="mr-1 inline-block h-0 w-4 border-t-2 border-dashed border-foreground align-middle" />dashed: if {d.market} finishes weak</span>
                <span>green ends above today's price, red below</span></>}
              {d.levels.length > 0 && <span><span className="mr-1 inline-block h-0 w-4 border-t border-dashed border-amber-300 align-middle" />gamma map levels (a model)</span>}
            </div>
            </div>
            {d.figures && (
              <div className="grid gap-2 sm:grid-cols-3 wide:grid-cols-1 wide:gap-3" data-testid="stock-projection-figures">
                {[["The range", d.figures.range], [`If ${d.market} is strong`, d.figures.strong], [`If ${d.market} is weak`, d.figures.weak]].map(([label, text]) => (
                  <div key={label} className="rounded-xl border border-border/50 bg-background/40 p-3">
                    <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{label}</div>
                    <div className="mt-1 text-sm leading-snug text-foreground">{text}</div>
                  </div>
                ))}
              </div>
            )}
            </div>
            {(d.sector || d.sides || d.gamma || d.earnings) ? (
              <QuickDetails id="stock-projection-detail" startClosed label="how each of those lines is worked out, and its limits">
                {/* From 1920 px the notes sit side by side, each in a short line. */}
                <div className="space-y-2 wide:grid wide:grid-cols-3 wide:gap-x-6 wide:gap-y-2 wide:space-y-0">
                  {d.earnings && <p className="text-[12px] text-amber-200/90" data-testid="stock-projection-earnings">{d.earnings.line}</p>}
                  {d.sector ? <p className="text-xs text-muted-foreground" data-testid="stock-projection-sector"><span className="text-foreground">Against its sector fund.</span> {d.sector.line}</p> : null}
                  {d.sides ? <p className="text-xs text-muted-foreground" data-testid="stock-projection-sides"><span className="text-foreground">Up side and down side, each by itself.</span> {d.sides.line}{d.sides.state === "ok" ? " The shaded bands below stay even on both sides; this line is how the two sides differ." : ""}</p> : null}
                  {d.gamma ? <p className="text-xs text-muted-foreground" data-testid="stock-projection-gamma"><span className="text-foreground">Option positioning, sized to this stock.</span> {d.gamma.line}</p> : null}
                </div>
              </QuickDetails>
            ) : null}
            {d.record && (
              <div className="space-y-1 text-[12px] text-muted-foreground" data-testid="stock-projection-record">
                <p>{d.record.ticker}</p>
                <p>{d.record.all}</p>
              </div>
            )}
            <details className="text-[12px] text-muted-foreground" data-testid="stock-projection-notes">
              <summary className="flex min-h-[44px] cursor-pointer items-center lg:min-h-0">What this is, and what it is not · width from {d.widthFrom} · price {d.priceIsLastClose ? "is the last daily close" : `read ${etTimeLabel(d.priceAsOfMs ?? d.asOfMs)}`}</summary>
              {d.notes.map((n, k) => <p key={k} className="mt-1">{n}</p>)}
            </details>
          </div>
        )}
    </section>
  );
}
