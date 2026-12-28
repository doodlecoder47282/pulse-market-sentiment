/**
 * WashoutCard.tsx: the first card of the Regime tab. The one market-state label with the rule that gave it, then the
 * washout read (shared/washout.ts): sectors at an RSI extreme, SPY against its 50-day average, and what SPY did after
 * earlier washouts with the count, or "no record yet". The rules, the named sectors and every dated case are in Details.
 */
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import CardDetails from "@/components/CardDetails";
import { useMarketState } from "@/components/MarketStateLabel";
import { readAtChip, readAtText } from "@shared/signalsCompact";
import { SECTOR_FUNDS, WASHOUT_SMALL_N, washoutFace, type WashoutRead } from "@shared/washout";

const CHIP = "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] leading-tight";
const WARN = `${CHIP} border-amber-500/40 bg-amber-500/10 text-amber-300`;

export default function WashoutCard() {
  const { face: state } = useMarketState();
  const q = useQuery<WashoutRead & { asOf: number }>({ queryKey: ["/api/regime/washout"], refetchInterval: 30 * 60_000, staleTime: 15 * 60_000 });
  // A failed refresh is said as failed; the last read is not shown as current.
  const read = q.isError ? null : q.data ?? null;
  const w = read ? washoutFace(read) : null;
  const word = w ? w.word : q.isError ? "Not read" : "Being read";
  const measured = w ? w.measured : q.isError ? "The server did not answer." : "Reading daily closes.";
  const n = read?.record?.n ?? 0;
  const small = n > 0 && n < WASHOUT_SMALL_N;
  const chip = readAtChip(read?.asOf ?? null);
  const hot = read?.state === "washed_out" || read?.state === "partly";
  return (
    <Card data-testid="washout-card" data-card="regime-washout" data-state={read?.state ?? (q.isError ? "failed" : "loading")}>
      <CardContent className="grid gap-x-8 gap-y-4 p-4 md:grid-cols-2 md:p-6">
        <section className="min-w-0 space-y-1">
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Market state</div>
          <h2 className="bc-rg-head text-xl font-semibold leading-tight md:text-[1.5rem]" data-testid="market-state-label-regime" title={state.rule}>{state.label}</h2>
        </section>
        <section className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] uppercase tracking-wider text-muted-foreground">Washout check</span>
            {read?.behind && <span className={WARN}>one session behind</span>}
            {chip && <span className="text-[11px] tabular-nums text-muted-foreground">{chip}</span>}
          </div>
          <div className={`bc-rg-head text-base font-semibold leading-tight ${hot ? "text-amber-300" : ""}`} data-testid="washout-word">{word}</div>
          {/* The 11 sectors as one row of marks: amber at the low extreme, blue at the high one, hollow when not read. */}
          {/* While the read is on its way the row and the last line keep their place, so nothing below moves when it arrives. */}
          {!read && !q.isError && <div className="h-2 max-w-[260px] rounded-sm bg-muted-foreground/15" aria-hidden="true" />}
          {read?.record && (
            <div className="flex max-w-[260px] gap-1" role="img" aria-label={`${read.low.length} of ${SECTOR_FUNDS.length} sectors at the low extreme, ${read.high.length} at the high extreme, ${read.unread.length} not read`}>
              {[...read.low.map(() => "bg-amber-400"), ...read.high.map(() => "bg-sky-400"), ...Array(SECTOR_FUNDS.length - read.low.length - read.high.length - read.unread.length).fill("bg-muted-foreground/30"), ...read.unread.map(() => "border border-dashed border-muted-foreground/60")]
                .map((cls, i) => <span key={i} className={`h-2 min-w-0 flex-1 rounded-sm ${cls}`} />)}
            </div>
          )}
          <p className="text-[13px] leading-snug text-muted-foreground tabular-nums" data-testid="washout-measured">{measured}</p>
          {w && <p className="text-[13px] leading-snug tabular-nums" data-testid="washout-followed">{w.followed}{small && <span className={`${WARN} ml-1.5`}>few cases</span>}</p>}
          {!w && !q.isError && <p className="text-[13px] leading-snug" aria-hidden="true">{"\u00a0"}</p>}
        </section>
        <CardDetails id="regime-washout" className="md:col-span-2" lines={[`Market state: ${state.sentence}`, ...state.facts, state.rule, ...(w?.details ?? [])]} ai={{
          title: "Market state and washout check", order: 5, read: `Market state: ${state.label}. Washout check: ${word}. ${measured}${w ? ` ${w.followed}` : ""}`,
          readAt: read ? readAtText(read.asOf) : null, states: [read?.behind ? "closes one session behind" : null, q.isError ? "unavailable" : null].filter((x): x is string => !!x),
        }} />
      </CardContent>
    </Card>
  );
}
