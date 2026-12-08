// The Majors model on the Crypto tab: BTC, ETH, SOL or LTC over the next day, week, month and 3 months.
// A range sized from the coin's own daily swings, drawn the way the Models tab draws its projection: three
// paths (High of range, Middle, Low of range) stepping out from now, with the recent highs and lows as
// labelled lines. Every number and sentence is made in shared/coinProjection.ts and every position in
// shared/coinChartLayout.ts (both pure, both tested); this file only draws.
//
// Heights: the four lines and the chart keep the same boxes while loading, unread and read, so the scanner
// below does not jump when the answer arrives.

import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { nextAskMs } from "@shared/retrySoon";
import { COINS, COIN_NAME, HORIZON_DAYS, mapLevels, pctFrom, readNote, usd, type CoinModel, type CoinSymbol } from "@shared/coinProjection";
import { CHART_H, ROW_H, coinChartLayout, coinChartLevels, type CoinChartLayout, type GutterLabel, type PathKey } from "@shared/coinChartLayout";
import { fullDate } from "@shared/fullDate";
import QuickDetails from "@/components/QuickDetails";
import DefineLevel from "@/components/DefineLevel";

const HORIZON_TITLE: Record<number, string> = { 1: "Day", 7: "Week", 30: "Month", 90: "3 months" };
const ROW = "min-h-[3.75rem] break-words rounded-lg border px-2.5 py-1.5 text-[12px] leading-snug sm:min-h-[2.5rem]";

// The Models tab's path colours: green above, cyan in the middle, red below. Here they name position only.
const STROKE: Record<PathKey, string> = { high: "#22c55e", mid: "#06b6d4", low: "#ef4444", ifHigh: "#94a3b8", ifLow: "#94a3b8" };
const TEXT: Record<PathKey, string> = { high: "text-emerald-300", mid: "text-cyan-300", low: "text-rose-300", ifHigh: "text-slate-300", ifLow: "text-slate-300" };
const PATH_NAME: Record<"high" | "mid" | "low", { label: string; define: string }> = {
  high: { label: "High of range", define: "high of range" },
  mid: { label: "Middle", define: "middle of range" },
  low: { label: "Low of range", define: "low of range" },
};

/** The width of an element, re-read when it changes; 0 until it has been measured. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setWidth(Math.floor(el.getBoundingClientRect().width));
    read();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** The chart: three stepped paths with a price at each dot, the levels as labelled lines, every name in the right-hand column. */
function CoinChart({ d, onLayout }: { d: CoinModel; onLayout?: (lay: CoinChartLayout | null) => void }) {
  const [ref, width] = useWidth();
  const spot = d.spot as number;
  const levels = useMemo(() => coinChartLevels(mapLevels(d.levels)), [d.levels]);
  const lay = useMemo(() => (width > 0 ? coinChartLayout({ width, spot, horizons: d.horizons, levels, money: usd }) : null), [width, spot, d.horizons, levels]);
  // The card lists what the chart leaves off, from this same layout.
  useEffect(() => { onLayout?.(lay); }, [lay, onLayout]);
  const last = d.horizons[d.horizons.length - 1];
  const tie = d.link ? d.link.to : d.linkName;
  // The what-if lines are named by what the other market does, so a coin that moves against it is still read right.
  const whatIfName = (key: PathKey) => ((key === "ifHigh") === ((last.strong ?? 0) >= (last.weak ?? 0)) ? `if ${tie} ends high` : `if ${tie} ends low`);
  const nameOf = (l: GutterLabel): { text: string; define: string; cls: string } =>
    l.kind === "level" && l.level ? { text: lay?.compact ? l.level.short.replace(/-day/, "d") : l.level.short, define: l.level.define, cls: "text-amber-200" }
      : l.kind === "whatIf" ? { text: whatIfName(l.path as PathKey), define: "what-if line", cls: TEXT[l.path as PathKey] }
        : { text: PATH_NAME[l.path as "high" | "mid" | "low"].label, define: PATH_NAME[l.path as "high" | "mid" | "low"].define, cls: TEXT[l.path as PathKey] };
  const label = `${d.name} (${d.coin}) from ${usd(spot)} today, stepped out a day, a week, a month and 3 months on a price scale. `
    + `High of range runs from ${usd(d.horizons[0].q90)} after a day to ${usd(last.q90)} after 3 months; Low of range from ${usd(d.horizons[0].q10)} to ${usd(last.q10)}. Middle stays at today's price.`
    + (last.strong != null && last.weak != null ? ` What-if: ${usd(last.strong)} if ${tie} ends high, ${usd(last.weak)} if it ends low.` : "")
    + (levels.length ? ` Marked: ${levels.map((l) => `${l.name} ${usd(l.price)}`).join(", ")}.` : "");
  return (
    <div ref={ref} className="bc-chart relative w-full" style={{ height: CHART_H }} data-no-swipe data-testid="coin-projection-map">
      {lay ? (
        <>
          <svg width={lay.W} height={lay.H} viewBox={`0 0 ${lay.W} ${lay.H}`} className="block" role="img" aria-label={label}>
            {lay.ticks.map((t, k) => (
              <g key={k}>
                <line x1={lay.plot.left} x2={lay.plot.right} y1={t.y} y2={t.y} className="stroke-border/40" strokeWidth={1} />
                <text x={lay.plot.left - 6} y={t.y + 4} textAnchor="end" fontSize={lay.font} className="fill-muted-foreground font-mono tabular-nums">{t.text}</text>
              </g>
            ))}
            {lay.steps.map((s, k) => (
              <g key={s.label}>
                {k > 0 && <line x1={s.x} x2={s.x} y1={lay.plot.top} y2={lay.plot.bottom} className="stroke-border/30" strokeWidth={1} />}
                <text x={s.x} y={lay.plot.bottom + 15} textAnchor={s.anchor} fontSize={lay.font} className="fill-muted-foreground">{s.label}</text>
              </g>
            ))}
            <text x={lay.stepNote.x} y={lay.stepNote.y} fontSize={lay.font} className="fill-muted-foreground">{lay.stepNote.text}</text>
            {lay.levelLines.map((l) => <line key={l.key} x1={lay.plot.left} x2={lay.plot.right} y1={l.y} y2={l.y} stroke="#f59e0b" strokeOpacity={0.7} strokeWidth={1} strokeDasharray="6 4" />)}
            {lay.gutterLabels.filter((l) => Math.abs(l.y - l.lineY) > 1).map((l) => (
              <line key={`lead-${l.key}`} x1={lay.plot.right} x2={lay.gutter.x - 2} y1={l.lineY} y2={l.y} stroke={l.kind === "level" ? "#f59e0b" : STROKE[l.path as PathKey]} strokeOpacity={0.6} strokeWidth={1} />
            ))}
            {lay.paths.map((p) => {
              const quiet = p.key === "ifHigh" || p.key === "ifLow";
              return (
                <g key={p.key}>
                  <path d={p.points.map((pt, k) => `${k ? "L" : "M"} ${pt.x} ${pt.y}`).join(" ")} fill="none" stroke={STROKE[p.key]}
                    strokeWidth={quiet ? 1 : p.key === "mid" ? 3 : 2.6} strokeOpacity={quiet ? 0.7 : 1}
                    strokeDasharray={quiet ? "2 4" : p.key === "low" ? "6 3" : p.key === "mid" ? "8 3" : undefined} />
                  {!quiet && p.points.map((pt, k) => (k > 0 || p.key === "mid" ? <circle key={k} cx={pt.x} cy={pt.y} r={4} fill={STROKE[p.key]} /> : null))}
                </g>
              );
            })}
            {lay.dotLabels.map((t) => (
              <text key={`${t.path}-${t.step}`} x={t.x} y={t.y + lay.font * 0.36} fontSize={lay.font} paintOrder="stroke" strokeWidth={3} strokeLinejoin="round"
                className={`stroke-background font-mono tabular-nums ${t.path === "high" ? "fill-emerald-300" : "fill-rose-300"}`}>{t.text}</text>
            ))}
          </svg>
          {lay.gutterLabels.map((l) => {
            const n = nameOf(l);
            return (
              <div key={l.key} className={`absolute overflow-visible whitespace-nowrap ${n.cls} ${lay.compact ? "text-[10px] leading-[12px]" : "text-[11px] leading-[24px]"}`}
                style={{ left: lay.gutter.x, top: l.y - ROW_H / 2, width: lay.gutter.width, height: ROW_H }} data-testid={`coin-chart-label-${l.key}`}>
                <DefineLevel wrap label={n.define} value={usd(l.price)} sub={l.path === "mid" ? undefined : pctFrom(l.price, spot)}>
                  <span className={`${lay.compact ? "block" : "mr-1.5"} underline decoration-dotted decoration-muted-foreground/60 underline-offset-[2px] ${l.kind === "whatIf" ? "opacity-80" : "font-medium"}`}>{n.text}</span>
                  <span className={`${lay.compact ? "block" : ""} font-mono tabular-nums ${l.kind === "whatIf" ? "opacity-80" : ""}`}>{usd(l.price)}</span>
                </DefineLevel>
              </div>
            );
          })}
        </>
      ) : null}
    </div>
  );
}

/** The same boxes the read model fills, while it is loading or could not be read. */
function EmptyFrame({ rowText, mapText }: { rowText: string; mapText: string }) {
  return (
    <>
      <div className="space-y-1.5">
        {HORIZON_DAYS.map((days) => (
          <div key={days} className={`${ROW} border-dashed border-border/40 bg-background/20 text-muted-foreground`} data-testid={`coin-projection-horizon-empty-${days}`}>
            <span className="font-medium uppercase tracking-wider">{HORIZON_TITLE[days]}</span> {rowText}
          </div>
        ))}
      </div>
      <div className="flex w-full items-center justify-center rounded-xl border border-dashed border-border/40 bg-background/20 p-4 text-center text-[12px] text-muted-foreground" style={{ height: CHART_H }} data-testid="coin-projection-map-empty">{mapText}</div>
    </>
  );
}

function MacroList({ d }: { d: CoinModel }) {
  return (
    <div className="rounded-xl border border-border/50 bg-background/40 p-3" data-testid="coin-projection-macro">
      <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Macro conditions</div>
      {d.macro.length > 0 && (
        <ul className="mt-1 space-y-0.5 text-[12px] leading-snug text-muted-foreground">
          {d.macro.map((m) => <li key={m.id} className={`break-words ${m.state === "ok" ? "" : "text-amber-200/90"}`}>{m.text}</li>)}
        </ul>
      )}
      <p className="mt-1.5 text-[12px] text-foreground">{d.macroNote}</p>
    </div>
  );
}

export default function CoinProjectionCard() {
  const [coin, setCoin] = useState<CoinSymbol>("BTC");
  const [lay, setLay] = useState<CoinChartLayout | null>(null);
  const q = useQuery<CoinModel>({
    queryKey: ["/api/crypto/majors-model", coin],
    queryFn: async () => (await apiRequest("GET", `/api/crypto/majors-model?coin=${coin}`)).json(),
    refetchInterval: (query) => {
      const failed = query.state.status === "error";
      const data = query.state.data as CoinModel | undefined;
      return nextAskMs({ read: !failed && data?.state === "ok", reason: failed ? String((query.state.error as any)?.message ?? "") : data?.reason ?? null, asks: query.state.dataUpdateCount + query.state.errorUpdateCount, normalMs: 2 * 60_000, spread: Math.random() });
    },
    staleTime: 60_000, retry: false,
  });
  const d = q.data;
  const ok = !!d && d.state === "ok" && d.spot != null && d.horizons.length > 0;
  const tie = coin === "BTC" ? "the stock market" : "Bitcoin";
  const failure = /^50[234]/.test(String((q.error as any)?.message ?? "")) ? "the server is restarting; it is usually back within a minute" : "the request did not come back";
  // What the chart leaves off (levels past the phone's five names, or too far to fit, and dot prices with no room).
  const listed = lay ? lay.listed : [];
  const leftOut = lay ? lay.dotLabelsLeftOut : 0;
  // An old or failed read is said, with the time of the read on screen.
  const age = ok && d ? readNote(d.readAtMs, Date.now(), q.isError) : null;
  const last = ok && d ? d.horizons[d.horizons.length - 1] : null;
  return (
    <section className="rounded-2xl border border-border/50 bg-card/60 p-4 sm:p-5" data-testid="coin-projection" aria-label="Majors model: ranges for Bitcoin, Ether, Solana and Litecoin">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold tracking-tight text-foreground">Majors model · {COIN_NAME[coin]} ({coin})</h3>
          <p className="break-words text-[12px] text-muted-foreground">Day, week, month, 3 months. A range from the coin's own swings. Not a forecast.</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Coin to show">
          {COINS.map((c) => (
            <button key={c} type="button" onClick={() => setCoin(c)} aria-pressed={coin === c} data-testid={`coin-projection-coin-${c}`}
              className={`min-h-[44px] min-w-[44px] rounded-lg border px-3 text-[12px] font-medium lg:min-h-0 lg:py-1 ${coin === c ? "border-sky-400/60 bg-sky-400/10 text-foreground" : "border-border/50 text-muted-foreground hover:text-foreground"}`}>{c}</button>
          ))}
        </div>
      </div>

      <div className="mt-3 space-y-3">
        {q.isLoading ? (
          <>
            <p className="min-h-[5rem] text-sm text-muted-foreground sm:min-h-[3rem]" data-testid="coin-projection-loading">Reading {coin}'s daily history…</p>
            <EmptyFrame rowText="reading…" mapText={`The chart for ${coin} is drawn once its daily history is read.`} />
            {/* Holds the room the legend and the link take, so the scanner below moves little when they arrive. */}
            <div className="min-h-[13rem] rounded-xl border border-dashed border-border/40 bg-background/20 p-3 text-[12px] text-muted-foreground sm:min-h-[8rem]" data-testid="coin-projection-rest-empty">The link to {tie} follows here.</div>
          </>
        ) : !ok || !d ? (
          <>
            <p className="min-h-[5rem] break-words text-sm text-amber-300 sm:min-h-[3rem]" data-testid="coin-projection-reason">No model for {coin} just now: {d?.reason ?? failure}. Nothing is estimated in its place.</p>
            <EmptyFrame rowText="not read" mapText={`No chart for ${coin}: its daily history was not read.`} />
            {d ? (
              <QuickDetails id="coin-projection-macro-detail" startClosed label="macro conditions (context, not inputs)">
                <MacroList d={d} />
              </QuickDetails>
            ) : null}
          </>
        ) : (
          <>
            <div className="min-h-[5rem] space-y-1 sm:min-h-[3rem]">
              <p className="break-words text-sm leading-relaxed text-foreground" data-testid="coin-projection-sentence">{d.header}</p>
              <p className="break-words text-[12px] leading-snug text-muted-foreground" data-testid="coin-projection-caveat">{d.caveat}</p>
              {age ? <p className="break-words text-[12px] leading-snug text-amber-300" data-testid="coin-projection-age">{age}</p> : null}
            </div>
            <div className="space-y-1.5" data-testid="coin-projection-horizons">
              <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Usual range (middle 80%) and the nearest marks</div>
              {d.horizons.map((h) => (
                <p key={h.days} className={`${ROW} border-border/50 bg-background/40 text-muted-foreground`} data-testid={`coin-projection-horizon-${h.days}`}>
                  <span className="font-medium uppercase tracking-wider text-foreground">{h.title}</span>{" "}
                  <span className="tabular-nums">{h.brief ?? h.summary}</span>
                </p>
              ))}
            </div>
            <div className="w-full max-w-4xl">
              <CoinChart d={d} onLayout={setLay} />
            </div>
            {listed.length > 0 && (
              <p className="break-words text-[12px] leading-snug text-muted-foreground" data-testid="coin-projection-off-chart">
                <span className="text-foreground">Not on the chart ({listed.length}):</span>{" "}
                <span className="tabular-nums">{listed.map((l) => `${l.level.name} ${usd(l.level.price)}${l.why === "far" ? " (too far from today's price to fit)" : ""}`).join("; ")}.</span>
              </p>
            )}
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] leading-snug text-muted-foreground" data-testid="coin-projection-legend">
              <span><span className="mr-1 inline-block h-0.5 w-4 align-middle" style={{ background: STROKE.high }} />High of range and <span className="mx-1 inline-block h-0 w-4 border-t-2 border-dashed align-middle" style={{ borderColor: STROKE.low }} />Low of range: the edges of the middle 80%.</span>
              <span><span className="mr-1 inline-block h-0 w-4 border-t-2 border-dashed align-middle" style={{ borderColor: STROKE.mid }} />Middle: today's price. No direction assumed.</span>
              {d.levels.length > 0 && <span><span className="mr-1 inline-block h-0 w-4 border-t border-dashed border-amber-400 align-middle" />Recent highs and lows. Tap a name for what it is.</span>}
              {last && last.strong != null && last.weak != null && d.link ? (
                <span><span className="mr-1 inline-block h-0 w-4 border-t border-dotted border-slate-400 align-middle" />What-if: {coin} if {d.linkName} ends at the top or bottom of its own middle half. From n = {d.link.n} daily changes. Not a forecast.</span>
              ) : null}
              <span>Steps are even. Time is not: 1, 7, 30 and 90 days.</span>
              <span>Equal distances are equal percentage moves.</span>
              {leftOut > 0 ? <span>{leftOut} {leftOut === 1 ? "dot price" : "dot prices"} did not fit on the chart; every one is in the lines above.</span> : null}
            </div>
            <p className="break-words text-sm leading-relaxed text-foreground" data-testid="coin-projection-link">{d.linkShort}</p>
            <QuickDetails id="coin-projection-detail" startClosed label="the middle half, the highs and lows with their dates, the link in full, macro conditions, and how the range is worked out">
              <div className="space-y-3">
                <div className="space-y-1 text-[12px] leading-snug text-muted-foreground" data-testid="coin-projection-summaries">
                  {d.horizons.map((h) => <p key={h.days} className="break-words"><span className="text-foreground">{h.title}.</span> {h.summary}{h.pathLine ? ` ${h.pathLine}` : ""}</p>)}
                </div>
                {d.levels.length > 0 && (
                  <ul className="grid gap-x-4 gap-y-0.5 text-[12px] leading-snug text-muted-foreground sm:grid-cols-2" data-testid="coin-projection-levels">
                    {d.levels.map((l) => <li key={l.key} className="break-words">{l.line}</li>)}
                  </ul>
                )}
                <p className="break-words text-[13px] leading-relaxed text-foreground" data-testid="coin-projection-link-full">
                  {d.link ? d.link.line : `No link to ${d.linkName} is drawn: ${d.linkWhy ?? "it could not be measured"}.`}
                </p>
                <MacroList d={d} />
                <div className="space-y-2 text-[12px] leading-relaxed text-muted-foreground" data-testid="coin-projection-notes">
                  {d.notes.map((n, k) => <p key={k} className="break-words">{n}</p>)}
                  {d.volumeLine ? <p className="break-words">{d.volumeLine}</p> : null}
                  <p className="break-words">Source: {d.source}. Horizon dates: {d.horizons.map((h) => `${h.title.toLowerCase()} to ${fullDate(h.date)}`).join(", ")}.</p>
                </div>
              </div>
            </QuickDetails>
          </>
        )}
      </div>
    </section>
  );
}
