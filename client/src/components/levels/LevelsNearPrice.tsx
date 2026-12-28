// All levels near the price (owner review, December 20, 2026, R-W15: "bring the bands, the Models levels, dark pool
// levels and VIX conditions into one plan"). A Workspace panel of its own (key "levels-near-price", S&P 500), beside the
// Game plan on the Confluence board. A read-only list from the level book (GET /api/level-book): each set's
// levels within 3% of that set's own price, highest first, under the set's chip, with the VIX line last. Nothing is
// merged, averaged or converted between sets; a set that was not read says why. Words: shared/levelBook.ts.
import { useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import CardDetails from "@/components/CardDetails";
import LevelSetChip from "./LevelSetChip";
import { useLevelBook } from "./useLevelBook";
import { levelsNearPrice, levelSetChip, vixFace, NEAR_LEFT_OUT, NEAR_PRICE_PCT, NEAR_SETS, NEAR_TITLE, type NearGroup } from "@shared/levelBook";
import { fullDate } from "@shared/fullDate";
import { LEVEL_SETS } from "@shared/levelPlainName";

const px = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: n % 1 === 0 ? 0 : 1, maximumFractionDigits: 2 });
const pct = (n: number | null) => (n == null ? "" : `${n > 0 ? "+" : ""}${n.toFixed(2)}%`);

function Group({ g }: { g: NearGroup }) {
  return (
    <section className="min-w-0 rounded-xl border border-white/[0.07] bg-white/[0.025] p-2.5 shadow-[inset_0_1px_0_rgb(255_255_255/0.05)]" data-testid={`levels-near-${g.set}`} data-state={g.state}>
      <LevelSetChip set={g.set} takenAtMs={g.takenAtMs} state={g.state} reason={g.reason} expiry={g.expiry} />
      {g.rows.length === 0 ? (
        // The chip already says "not read"; the reason is its tap and a line in the Details.
        <p className="mt-1.5 font-mono text-[13px] text-muted-foreground" data-testid="levels-near-empty" title={g.state === "not_read" ? `Not read: ${g.reason ?? "no reason given"}.` : `No level within ${NEAR_PRICE_PCT}% of the price.`} aria-label={g.state === "not_read" ? "not read" : "none near the price"}>&ndash;</p>
      ) : (
        <ul className="mt-1.5 divide-y divide-white/[0.05]" data-word-budget="data">
          {g.rows.map((r) => (
            <li key={`${r.name}-${r.value}`} className="flex items-baseline gap-2 py-1" title={r.basis} data-level-name={r.name} data-level-set={g.set} data-level-value={r.value}>
              <span className="min-w-0 flex-1 text-[13px] leading-snug text-foreground/90">{r.name}</span>
              <span className="font-mono text-[14px] font-semibold tabular-nums text-foreground">{px(r.value)}</span>
              <span className={`w-[66px] shrink-0 text-right font-mono text-[13px] tabular-nums ${r.awayPct == null ? "text-muted-foreground" : r.awayPct > 0 ? "text-emerald-300" : r.awayPct < 0 ? "text-rose-300" : "text-muted-foreground"}`}>{pct(r.awayPct)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function LevelsNearPrice({ symbol = "$SPX" }: { symbol?: string }) {
  const q = useLevelBook(symbol);
  const book = q.data;
  const groups = useMemo(() => (book ? levelsNearPrice(book) : []), [book]);
  const details = useMemo(() => {
    if (!book) return [];
    return [
      `Read-only: each group is one set of levels as its own tab reads it, within ${NEAR_PRICE_PCT}% of that set's own price. Nothing is merged, averaged or converted between sets.`,
      ...book.sets.filter((s) => s.applies && NEAR_SETS.includes(s.set)).map((s) => `${levelSetChip(s.set, s.takenAtMs, s.state)} (${s.symbol}): ${LEVEL_SETS[s.set].rule}${s.expiry ? `, expiry ${fullDate(s.expiry)}` : ""}. ${s.recalc}${s.reason ? ` ${s.reason}` : ""} Source: ${s.source}.`),
      ...book.sets.filter((s) => s.applies && NEAR_SETS.includes(s.set)).flatMap((s) => s.levels.map((l) => `${s.label} · ${l.name} ${px(l.value)}: ${l.basis}.`)),
      NEAR_LEFT_OUT,
      book.vix.sentence,
      "A level is where the model's hedging changes, not a forecast, and the desk places no orders.",
    ];
  }, [book]);
  return (
    <Card data-card="levels-near-price" data-testid="levels-near-price" data-state={q.isLoading ? "loading" : book ? "ok" : "not_read"} >
      <CardContent className="space-y-2.5 p-3 sm:p-4">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          {/* The panel's own header carries the title; on the face, whose levels these are. */}
          <span className="text-[13px] text-muted-foreground" data-testid="levels-near-sub" aria-label={NEAR_TITLE}>{symbol === "$SPX" ? "S&P 500" : symbol} · read-only</span>
        </div>
        {!book ? (
          <p className="min-h-[220px] text-[13px] text-muted-foreground" data-testid="levels-near-wait">{q.isLoading ? "Reading the level book…" : "Not read: the level book did not answer."}</p>
        ) : (
          <>
            <div className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr))]">
              {groups.map((g) => <Group key={g.set} g={g} />)}
            </div>
            <p className="rounded-xl border border-white/[0.07] bg-white/[0.025] px-2.5 py-2 text-[13px] leading-snug tabular-nums text-foreground/90" data-testid="levels-near-vix" data-state={book.vix.state} title={book.vix.sentence}>{vixFace(book.vix)}</p>
            <CardDetails id="levels-near-price" lines={details} ai={{ title: "All levels near price", order: 2, read: groups.map((g) => `${g.chip}: ${g.rows.map((r) => `${r.name} ${px(r.value)}`).join(", ") || "none near the price"}`).join(" · ") }} />
          </>
        )}
      </CardContent>
    </Card>
  );
}
