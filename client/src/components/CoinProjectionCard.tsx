// The Majors model on the Crypto tab: BTC, ETH, SOL or LTC over the next day, week, month and 3 months.
// A range sized from the coin's own daily swings, the path its link to Bitcoin (for Bitcoin: to the stock
// market fund) would give, and the recent highs and lows, in one map. Every number and sentence is made on
// the server (server/coinProjection.ts, shared/coinProjection.ts); this file only draws it.
//
// Heights: the four range boxes and the map keep the same boxes while loading, unread and read, so the
// scanner below does not jump when the answer arrives.

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { nextAskMs } from "@shared/retrySoon";
import { COINS, COIN_NAME, HORIZON_DAYS, mapLevels, pctFrom, usd, type CoinModel, type CoinSymbol, type HorizonBand } from "@shared/coinProjection";
import { fullDate } from "@shared/fullDate";
import QuickDetails from "@/components/QuickDetails";

const HORIZON_TITLE: Record<number, string> = { 1: "Day", 7: "Week", 30: "Month", 90: "3 months" };
// Two tiles per row at every width. On a phone a tile holds the figures only; the full sentence shows from 640 px up and is always in the details.
const BOX = "min-h-[9.5rem] min-w-0 rounded-xl border p-2.5 sm:min-h-[7.5rem] sm:p-3";

interface Geometry { W: number; H: number; L: number; R: number; T: number; B: number; font: string; gap: number; ticks: number }
const WIDE: Geometry = { W: 760, H: 340, L: 64, R: 172, T: 16, B: 44, font: "text-[11px]", gap: 13, ticks: 5 };
const PHONE: Geometry = { W: 312, H: 380, L: 58, R: 132, T: 14, B: 28, font: "text-[10px]", gap: 12, ticks: 4 };

/** The price ladder: the bands widening over the four horizons, the two linked paths, and the named highs and lows. */
function LevelMap({ d, compact }: { d: CoinModel; compact: boolean }) {
  const g = compact ? PHONE : WIDE;
  const spot = d.spot as number;
  const hs = d.horizons;
  const last = hs[hs.length - 1];
  const hasPaths = hs.every((h) => h.strong != null && h.weak != null);
  // A high or low far outside the widest range would flatten the bands; it stays in the list under the map.
  const reach = 1.6 * Math.log(last.q90 / spot);
  const marks = mapLevels(d.levels);
  const inView = marks.filter((l) => Math.abs(Math.log(l.price / spot)) <= reach);
  const vals = [spot, ...hs.flatMap((h) => [h.q10, h.q90]), ...(hasPaths ? hs.flatMap((h) => [h.strong as number, h.weak as number]) : []), ...inView.map((l) => l.price)];
  const lo = Math.log(Math.min(...vals)), hi = Math.log(Math.max(...vals)), pad = (hi - lo) * 0.06 || 0.01;
  // A log scale: equal distances on the map are equal percentage moves.
  const y = (v: number) => g.T + (g.H - g.T - g.B) * (1 - (Math.log(v) - (lo - pad)) / (hi - lo + 2 * pad));
  const x = (stop: number) => g.L + ((g.W - g.L - g.R) * stop) / hs.length;
  const area = (up: (h: HorizonBand) => number, dn: (h: HorizonBand) => number) =>
    `M ${x(0)} ${y(spot)} ` + hs.map((h, k) => `L ${x(k + 1)} ${y(up(h))}`).join(" ") + " " + [...hs].reverse().map((h, k) => `L ${x(hs.length - k)} ${y(dn(h))}`).join(" ") + " Z";
  const line = (get: (h: HorizonBand) => number) => `M ${x(0)} ${y(spot)} ` + hs.map((h, k) => `L ${x(k + 1)} ${y(get(h))}`).join(" ");
  const tone = (end: number) => (end >= spot ? { fill: "fill-emerald-300", stroke: "stroke-emerald-300" } : { fill: "fill-rose-300", stroke: "stroke-rose-300" });
  const ticks = Array.from({ length: g.ticks }, (_, k) => Math.exp(lo + ((hi - lo) * k) / (g.ticks - 1)));
  const tie = d.link ? d.link.to : d.linkName;
  // Levels at one price share a label; it is shortened to fit the edge: "7/30/90-day high" ("7/30/90d high" on a phone).
  const shortName = (name: string) => { const joined = name.replace(/-, /g, "/").replace(/- and /g, "/"); return compact ? joined.replace(/-day/, "d") : joined; };
  // Right-edge labels, sorted by height and pushed apart so none sits on another.
  const labels: Array<{ at: number; text: string; cls: string }> = [
    ...(hasPaths ? [
      { at: y(last.strong as number), text: `${compact ? "" : "if "}${tie} strong ${usd(last.strong as number)}`, cls: tone(last.strong as number).fill },
      { at: y(last.weak as number), text: `${compact ? "" : "if "}${tie} weak ${usd(last.weak as number)}`, cls: tone(last.weak as number).fill },
    ] : []),
    ...inView.map((l) => ({ at: y(l.price), text: `${shortName(l.name)} ${usd(l.price)}`, cls: "fill-amber-200" })),
  ].sort((a, b) => a.at - b.at);
  for (let k = 1; k < labels.length; k++) if (labels[k].at - labels[k - 1].at < g.gap) labels[k].at = labels[k - 1].at + g.gap;
  const over = labels.length ? labels[labels.length - 1].at - (g.H - g.B - 4) : 0;
  if (over > 0) for (const l of labels) l.at = Math.max(g.T + 6, l.at - over);
  const stops = compact ? ["now", "day", "week", "month", "3 mo"] : ["now", "1 day", "1 week", "1 month", "3 months"];
  const label = `${d.name} (${d.coin}) from ${usd(spot)} today over the next day, week, month and 3 months, on a price scale. `
    + `The middle 80% of the range widens from ${usd(hs[0].q10)} to ${usd(hs[0].q90)} after a day to ${usd(last.q10)} to ${usd(last.q90)} after 3 months.`
    + (hasPaths ? ` If ${tie} is strong the linked path ends near ${usd(last.strong as number)}; if weak, near ${usd(last.weak as number)}.` : "")
    + (marks.length ? ` Marked: ${marks.map((l) => `${l.name} ${usd(l.price)}`).join(", ")}.` : "");
  return (
    <svg viewBox={`0 0 ${g.W} ${g.H}`} className="block w-full" role="img" aria-label={label}>
      {ticks.map((t, k) => (
        <g key={k}>
          <line x1={g.L} x2={g.W - g.R} y1={y(t)} y2={y(t)} className="stroke-border/40" strokeWidth={1} />
          <text x={g.L - 6} y={y(t) + 4} textAnchor="end" className={`fill-muted-foreground font-mono ${g.font}`}>{usd(t)}</text>
        </g>
      ))}
      {hs.map((h, k) => <line key={h.days} x1={x(k + 1)} x2={x(k + 1)} y1={g.T} y2={g.H - g.B} className="stroke-border/30" strokeWidth={1} />)}
      <path d={area((h) => h.q90, (h) => h.q10)} className="fill-sky-400/10" />
      <path d={area((h) => h.q75, (h) => h.q25)} className="fill-sky-400/20" />
      <line x1={x(0)} x2={x(hs.length)} y1={y(spot)} y2={y(spot)} className="stroke-foreground/40" strokeWidth={1} strokeDasharray="2 4" />
      {inView.map((l) => <line key={l.name} x1={g.L} x2={g.W - g.R} y1={y(l.price)} y2={y(l.price)} className="stroke-amber-300/60" strokeWidth={1} strokeDasharray="6 4" />)}
      {hasPaths && (
        <>
          <path d={line((h) => h.strong as number)} className={tone(last.strong as number).stroke} strokeWidth={2} fill="none" />
          <path d={line((h) => h.weak as number)} className={tone(last.weak as number).stroke} strokeWidth={2} fill="none" strokeDasharray="7 4" />
        </>
      )}
      <circle cx={x(0)} cy={y(spot)} r={4} className="fill-foreground" />
      {labels.map((l, k) => <text key={k} x={g.W - g.R + 6} y={l.at + 4} className={`${l.cls} ${g.font}`}>{l.text}</text>)}
      {stops.map((s, k) => <text key={s} x={x(k)} y={g.H - g.B + 14} textAnchor="middle" className={`fill-muted-foreground ${g.font}`}>{s}</text>)}
      {!compact && hs.map((h, k) => <text key={h.days} x={x(k + 1)} y={g.H - g.B + 30} textAnchor="middle" className={`fill-muted-foreground ${g.font}`}>{fullDate(h.date)}</text>)}
    </svg>
  );
}

/** The same boxes the read model fills, while it is loading or could not be read. */
function EmptyFrame({ boxText, mapText }: { boxText: string; mapText: string }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        {HORIZON_DAYS.map((days) => (
          <div key={days} className={`${BOX} border-dashed border-border/40 bg-background/20`} data-testid={`coin-projection-horizon-empty-${days}`}>
            <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{HORIZON_TITLE[days]}</div>
            <div className="mt-1 text-[12px] text-muted-foreground">{boxText}</div>
          </div>
        ))}
      </div>
      <div className="w-full max-w-4xl">
        <div className="flex aspect-[312/380] w-full items-center justify-center rounded-xl border border-dashed border-border/40 bg-background/20 p-4 text-center text-[12px] text-muted-foreground sm:aspect-[760/340]" data-testid="coin-projection-map-empty">{mapText}</div>
      </div>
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
  const outside = ok && d ? mapLevels(d.levels).filter((l) => Math.abs(Math.log(l.price / (d.spot as number))) > 1.6 * Math.log(d.horizons[d.horizons.length - 1].q90 / (d.spot as number))) : [];
  return (
    <section className="rounded-2xl border border-border/50 bg-card/60 p-4 sm:p-5" data-testid="coin-projection" aria-label="Majors model: ranges for Bitcoin, Ether, Solana and Litecoin">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold tracking-tight text-foreground">Majors model · {COIN_NAME[coin]} ({coin})</h3>
          <p className="break-words text-[12px] text-muted-foreground">the next day, week, month and 3 months: a range sized from the coin's own daily swings, and where its link to {tie} would take it</p>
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
            <EmptyFrame boxText="reading…" mapText={`The map for ${coin} is drawn once its daily history is read.`} />
            {/* Holds the room the levels, the link and the macro list take, so the scanner below moves little when they arrive. */}
            <div className="min-h-[13rem] rounded-xl border border-dashed border-border/40 bg-background/20 p-3 text-[12px] text-muted-foreground sm:min-h-[8rem]" data-testid="coin-projection-rest-empty">The link to {tie} follows here.</div>
          </>
        ) : !ok || !d ? (
          <>
            <p className="min-h-[5rem] break-words text-sm text-amber-300 sm:min-h-[3rem]" data-testid="coin-projection-reason">No model for {coin} just now: {d?.reason ?? failure}. Nothing is estimated in its place.</p>
            <EmptyFrame boxText="not read" mapText={`No map for ${coin}: its daily history was not read.`} />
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
            </div>
            <div className="grid grid-cols-2 gap-2" data-testid="coin-projection-horizons">
              {d.horizons.map((h) => (
                <div key={h.days} className={`${BOX} border-border/50 bg-background/40`} data-testid={`coin-projection-horizon-${h.days}`}>
                  <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{h.title}</div>
                  {/* Phone: the figures only. */}
                  <div className="sm:hidden">
                    <div className="break-words text-[11px] text-muted-foreground">to {fullDate(h.date)}</div>
                    <div className="mt-1 break-words text-[13px] font-medium leading-snug text-foreground">{usd(h.q10)} to {usd(h.q90)}</div>
                    <div className="break-words text-[11px] leading-snug text-muted-foreground">middle 80%; middle half {usd(h.q25)} to {usd(h.q75)}</div>
                    {/* "if Bitcoin is strong (what-if)" was measured at 375 px: 141 px against 133 px of room, so the short label stays; the legend and the details say it is a what-if. */}
                    {h.strong != null && h.weak != null ? <div className="mt-1 break-words text-[11px] leading-snug text-muted-foreground">if {d.linkName} strong {usd(h.strong)}, weak {usd(h.weak)}</div> : null}
                  </div>
                  <div className="hidden sm:block">
                    <p className="mt-1 break-words text-sm leading-snug text-foreground">{h.summary}</p>
                    {h.strong != null && h.weak != null ? (
                      <p className="mt-1 break-words text-[12px] leading-snug text-muted-foreground">If {d.linkName} is strong: {usd(h.strong)} ({pctFrom(h.strong, d.spot as number)}) · if weak: {usd(h.weak)} ({pctFrom(h.weak, d.spot as number)})</p>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
            <div className="w-full max-w-4xl" data-testid="coin-projection-map">
              <div className="sm:hidden"><LevelMap d={d} compact /></div>
              <div className="hidden sm:block"><LevelMap d={d} compact={false} /></div>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground" data-testid="coin-projection-legend">
              <span><span className="mr-1 inline-block h-2 w-4 rounded-sm bg-sky-400/30 align-middle" />middle half of the range</span>
              <span><span className="mr-1 inline-block h-2 w-4 rounded-sm bg-sky-400/10 align-middle ring-1 ring-sky-400/20" />middle 80%</span>
              {d.link ? <><span><span className="mr-1 inline-block h-0.5 w-4 bg-foreground align-middle" />solid: if {d.linkName} is strong</span>
                <span><span className="mr-1 inline-block h-0 w-4 border-t-2 border-dashed border-foreground align-middle" />dashed: if {d.linkName} is weak</span>
                <span>green ends above today's price, red below</span></> : null}
              {d.levels.length > 0 && <span><span className="mr-1 inline-block h-0 w-4 border-t border-dashed border-amber-300 align-middle" />recent highs and lows</span>}
              <span>equal distances are equal percentage moves</span>
            </div>
            <p className="break-words text-sm leading-relaxed text-foreground" data-testid="coin-projection-link">{d.linkShort}</p>
            <QuickDetails id="coin-projection-detail" startClosed label="the highs and lows with their dates, the link in full, macro conditions, and how the range is worked out">
              <div className="space-y-3">
                <div className="space-y-1 text-[12px] leading-snug text-muted-foreground" data-testid="coin-projection-summaries">
                  {d.horizons.map((h) => <p key={h.days} className="break-words"><span className="text-foreground">{h.title}.</span> {h.summary}{h.pathLine ? ` ${h.pathLine}` : ""}</p>)}
                </div>
                {d.levels.length > 0 && (
                  <ul className="grid gap-x-4 gap-y-0.5 text-[12px] leading-snug text-muted-foreground sm:grid-cols-2" data-testid="coin-projection-levels">
                    {d.levels.map((l) => <li key={l.key} className="break-words">{l.line}</li>)}
                    {outside.length > 0 && <li className="break-words sm:col-span-2">Too far from today's price to fit on the map: {outside.map((l) => l.name).join(", ")}.</li>}
                  </ul>
                )}
                <p className="break-words text-[13px] leading-relaxed text-foreground" data-testid="coin-projection-link-full">
                  {d.link ? d.link.line : `No link to ${d.linkName} is drawn: ${d.linkWhy ?? "it could not be measured"}.`}
                </p>
                <MacroList d={d} />
                <div className="space-y-2 text-[12px] leading-relaxed text-muted-foreground" data-testid="coin-projection-notes">
                  {d.notes.map((n, k) => <p key={k} className="break-words">{n}</p>)}
                  {d.volumeLine ? <p className="break-words">{d.volumeLine}</p> : null}
                  <p className="break-words">Source: {d.source}.</p>
                </div>
              </div>
            </QuickDetails>
          </>
        )}
      </div>
    </section>
  );
}
