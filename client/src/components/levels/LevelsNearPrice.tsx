// The 0DTE plan board (owner review, December 20, 2026, R-W15: "bring the bands, the Models levels, dark pool levels and
// VIX conditions into one plan, drawn well"). A Workspace panel of its own (key "levels-near-price", S&P 500), beside the
// Game plan on the Confluence board. One ladder from the level book (GET /api/level-book): the levels above and below one
// price line, each with its set's colour, the bands of one kind in a row on one line; the off-exchange levels apart, in
// their own prices; the VIX line beside them. Read-only: nothing is worked out, averaged or converted here. A set that was
// not read says why. Rules: shared/planBoard.ts; words: shared/levelBook.ts.
import { useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import CardDetails from "@/components/CardDetails";
import DefineLevel from "@/components/DefineLevel";
import LevelSetChip from "./LevelSetChip";
import { useLevelBook } from "./useLevelBook";
import { levelSetChip, vixFace, NEAR_LEFT_OUT, NEAR_PRICE_PCT, NEAR_TITLE, type LevelBookSet } from "@shared/levelBook";
import { apartWords, planBoard, planHow, planReadTime, pointsText, type Rung } from "@shared/planBoard";
import { fullDate } from "@shared/fullDate";
import { LEVEL_SETS, type LevelSetId } from "@shared/levelPlainName";

const px = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: n % 1 === 0 ? 0 : 1, maximumFractionDigits: 2 });
/** One colour a set, on its chip's mark and on every level it holds. */
const LANE: Partial<Record<LevelSetId, string>> = { session: "bg-sky-400", week: "bg-violet-400", expiryMap: "bg-amber-400", month45: "bg-teal-400", offExchange: "bg-fuchsia-400" };
const Mark = ({ set }: { set: LevelSetId }) => <span className={`inline-block h-3 w-1 shrink-0 rounded-full ${LANE[set] ?? "bg-slate-400"}`} aria-hidden="true" />;
const GLASS = "rounded-2xl border border-white/[0.07] bg-white/[0.025] shadow-[inset_0_1px_0_rgb(255_255_255/0.05)]";

function SetChip({ s }: { s: LevelBookSet }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1.5">
      <Mark set={s.set} />
      {/* Under 1280 px the chip is the set's name (its tap has the time): the read time is said once, on the line above. */}
      <LevelSetChip set={s.set} takenAtMs={s.takenAtMs} state={s.state} reason={s.reason} expiry={s.expiry} className="max-xl:hidden" />
      <LevelSetChip set={s.set} takenAtMs={s.takenAtMs} state={s.state} reason={s.reason} expiry={s.expiry} nameOnly className="xl:hidden" testId="level-set-chip-phone" />
    </span>
  );
}

function RungRow({ r, widest }: { r: Rung; widest: number }) {
  const up = r.side === "above";
  return (
    <li className="relative flex items-baseline gap-2 px-3 py-1 sm:gap-3 sm:py-1.5" data-testid="plan-rung" data-side={r.side} data-level-value={r.value}>
      {/* The distance to scale: the furthest level's bar is the full width. */}
      <span aria-hidden="true" className={`absolute inset-y-0.5 left-0 rounded-r-md ${up ? "bg-emerald-400/[0.09]" : "bg-rose-400/[0.09]"}`} style={{ width: `${Math.max(1, (Math.abs(r.points) / widest) * 100)}%` }} />
      <span className="relative w-[78px] shrink-0 font-mono text-[15px] font-semibold tabular-nums text-foreground">{px(r.value)}</span>
      <span className="relative min-w-0 flex-1">
        {r.levels.map((l) => (
          <span key={`${l.set}-${l.name}`} className="flex items-center gap-2 text-[13px] leading-5 text-foreground/90" title={l.basis} data-level-name={l.name} data-level-set={l.set}>
            <Mark set={l.set} />
            <span className="min-w-0"><DefineLevel label={l.name.replace(/ \d+$/, "")} value={px(r.value)} dense>{l.name}</DefineLevel>{l.range && <span className="ml-2 whitespace-nowrap tabular-nums text-muted-foreground" title={l.range}>{l.range.split(", ")[0]}<span className="max-sm:hidden">, {l.range.split(", ")[1]}</span></span>}</span>
          </span>
        ))}
      </span>
      <span className={`relative shrink-0 text-right font-mono text-[13px] tabular-nums ${up ? "text-emerald-300" : "text-rose-300"}`}>{pointsText(r.points)}</span>
    </li>
  );
}

export default function LevelsNearPrice({ symbol = "$SPX" }: { symbol?: string }) {
  const q = useLevelBook(symbol);
  const book = q.data;
  const p = useMemo(() => (book ? planBoard(book) : null), [book]);
  const details = useMemo(() => {
    if (!book || !p) return [];
    const sets = [...p.lanes, ...p.apart];
    return [
      ...planHow(p),
      ...sets.map((s) => `${levelSetChip(s.set, s.takenAtMs, s.state)} (${s.symbol}): ${LEVEL_SETS[s.set].rule}${s.expiry ? `, expiry ${fullDate(s.expiry)}` : ""}. ${s.recalc}${s.reason ? ` ${s.reason}` : ""} Source: ${s.source}.`),
      ...sets.flatMap((s) => s.levels.map((l) => `${s.label} · ${l.name} ${px(l.value)}: ${l.basis}.`)),
      NEAR_LEFT_OUT,
      book.vix.sentence,
      "A level is where the model's hedging changes, not a forecast, and the desk places no orders.",
    ];
  }, [book, p]);
  const rungs = p ? [...p.above, ...p.below] : [];
  const widest = Math.max(1, ...rungs.map((r) => Math.abs(r.points)));
  const read = p ? [...p.above.map((r) => `${r.levels.map((l) => l.name).join(" and ")} ${px(r.value)}`), p.price != null ? `price ${px(p.price)}` : "price not read", ...p.below.map((r) => `${r.levels.map((l) => l.name).join(" and ")} ${px(r.value)}`)].join(", ") : "";
  return (
    <Card data-card="levels-near-price" data-testid="levels-near-price" data-state={q.isLoading ? "loading" : book ? "ok" : "not_read"} >
      <CardContent className="space-y-2 p-3 sm:space-y-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          {/* The panel's own header carries the title; on the face, whose levels these are and the sets on the ladder. */}
          <span className="text-[13px] text-muted-foreground" data-testid="levels-near-sub" aria-label={NEAR_TITLE}>{symbol === "$SPX" ? "S&P 500" : symbol} · read-only{p && <span className="xl:hidden" data-testid="plan-read-time">{` · ${planReadTime(p)}`}</span>}</span>
          {/* On a phone the VIX stands up here, above the ladder: a full day's board is taller than the phone's panel. */}
          {book && <span className="w-full text-[13px] tabular-nums text-foreground/90 sm:hidden" data-testid="plan-vix-phone" data-state={book.vix.state} title={book.vix.sentence}>{vixFace(book.vix)}</span>}
          {p?.lanes.map((s) => <SetChip key={s.set} s={s} />)}
        </div>
        {!book || !p ? (
          <p className="min-h-[220px] text-[13px] text-muted-foreground" data-testid="levels-near-wait">{q.isLoading ? "Reading the level book…" : "Not read: the level book did not answer."}</p>
        ) : (
          <>
            <div className="grid items-start gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))]">
              {/* The ladder: highest first, the price across it. */}
              <div className={`${GLASS} overflow-hidden py-1.5`} data-testid="plan-ladder" data-word-budget="data">
                {p.price == null ? <p className="px-3 py-6 text-[13px] text-muted-foreground" aria-label="not read">&ndash;</p> : (
                  <>
                    <ul data-testid="plan-above">{p.above.map((r) => <RungRow key={r.value} r={r} widest={widest} />)}</ul>
                    <div className="my-1 flex items-center gap-3 px-3" data-testid="plan-price">
                      <span className="w-[78px] shrink-0 font-mono text-[15px] font-bold tabular-nums text-primary">{px(p.price)}</span>
                      <span className="h-px flex-1 bg-primary/60 shadow-[0_0_8px_hsl(var(--primary)/0.6)]" aria-hidden="true" />
                      <span className="shrink-0 text-[13px] font-medium text-primary">Price</span>
                    </div>
                    <ul data-testid="plan-below">{p.below.map((r) => <RungRow key={r.value} r={r} widest={widest} />)}</ul>
                  </>
                )}
              </div>
              <div className="flex min-w-0 flex-col gap-2 sm:gap-3">
                {/* The nearest line each side, large, where there is room beside the ladder. */}
                {p.price != null && (
                  <div className="hidden grid-cols-2 gap-3 lg:grid" data-word-budget="data" data-testid="plan-nearest">
                    {([["Next above", p.above[p.above.length - 1]], ["Next below", p.below[0]]] as const).map(([word, r]) => (
                      <div key={word} className={`${GLASS} min-w-0 p-3`}>
                        <div className="text-[13px] text-muted-foreground">{word}</div>
                        {r ? <>
                          <div className="mt-0.5 flex flex-wrap items-baseline gap-x-3"><span className="font-mono text-[26px] font-semibold leading-8 tabular-nums text-foreground">{px(r.value)}</span><span className={`font-mono text-[15px] tabular-nums ${r.side === "above" ? "text-emerald-300" : "text-rose-300"}`}>{pointsText(r.points)}</span></div>
                          <div className="mt-1 space-y-0.5">{r.levels.map((l) => <div key={`${l.set}-${l.name}`} className="flex items-center gap-2 text-[13px] text-foreground/90"><Mark set={l.set} />{l.name}</div>)}</div>
                        </> : <div className="mt-0.5 text-[13px] text-foreground/90">none within {NEAR_PRICE_PCT}%</div>}
                      </div>
                    ))}
                  </div>
                )}
                {p.apart.map((s) => (
                  <section key={s.set} className={`${GLASS} px-3 py-2 sm:py-3`} data-testid={`plan-apart-${s.set}`} data-state={s.state}>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><SetChip s={s} /><span className="text-[13px] text-muted-foreground">{apartWords(s)}</span></div>
                    {/* The chip says "not read"; the reason is its tap and a line in the Details. */}
                    {s.levels.length > 0 && (
                      <ul className="mt-1.5 max-sm:flex max-sm:flex-wrap max-sm:gap-x-4 sm:divide-y sm:divide-white/[0.05]" data-word-budget="data">
                        {s.levels.map((l) => (
                          <li key={l.name} className="flex items-baseline gap-3 py-1" title={l.basis} data-level-name={l.name} data-level-set={s.set} data-level-value={l.value}>
                            <span className="shrink-0 font-mono text-[15px] font-semibold tabular-nums text-foreground sm:w-[78px]">{px(l.value)}</span>
                            <span className="min-w-0 text-[13px] text-foreground/90 max-sm:sr-only">{l.name}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                ))}
                <p className={`${GLASS} px-3 py-2.5 text-[13px] max-sm:hidden leading-snug tabular-nums text-foreground/90`} data-testid="levels-near-vix" data-state={book.vix.state} title={book.vix.sentence}>{vixFace(book.vix)}</p>
              </div>
            </div>
            <CardDetails id="levels-near-price" lines={details} ai={{ title: NEAR_TITLE, order: 2, read }} />
          </>
        )}
      </CardContent>
    </Card>
  );
}
