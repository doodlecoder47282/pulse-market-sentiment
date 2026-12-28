// Time-decay hedging by hour, one line under the Signals Today card (master list V21; shared/charmByTime.ts,
// server/charmByTime.ts). Straight alpha, like the VIX line: the read on one line with its state chips; the hours, what
// the figure is and what it is not are in its Details and in the tab's Copy for AI. It reads the 0DTE map the Today card
// already fetches (one request), and draws nothing when that map has no hours to show.
import { useOdteMapRead } from "@/components/tradedesk/deskData";
import CardDetails from "@/components/CardDetails";
import type { OdteMap } from "@shared/odteMap";
import { etDate } from "@shared/exchangeCalendar";
import { fullDate } from "@shared/fullDate";
import { readAtChip, readAtText } from "@shared/signalsCompact";
import { CHARM_LIMITS, CHARM_WHAT, charmBasis, charmShortLine, charmWindowLines } from "@shared/charmByTime";

export default function CharmLineCard({ active = true }: { active?: boolean }) {
  const q = useOdteMapRead<OdteMap>("$SPX", { enabled: active, poll: active });
  const m = q.data, c = m?.charmByTime ?? null;
  if (!m || !c) return null;
  const stale = m.chainStale === true || m.dataState === "stale";
  const next = c.day !== etDate(Date.now());
  const at = readAtChip(m.chainAsOfMs);
  const states = [stale ? "not current" : null, next ? `for ${fullDate(c.day)}` : null].filter((x): x is string => !!x);
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-2 px-1" data-testid="today-charm-line" data-state={stale ? "stale" : "ok"} data-card="today-charm">
      <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <span className="tabular-nums text-foreground/90" data-testid="today-charm-short">{charmShortLine(c)}</span>
        {next && <span className="rounded border border-border/50 px-1.5 py-0.5 text-[11px]" data-testid="today-charm-day">for {fullDate(c.day)}</span>}
        {stale && <span className="rounded border border-amber-500/40 px-1.5 py-0.5 text-[11px] text-amber-300" data-testid="today-charm-stale">not current</span>}
        {at && <span className="text-[11px]" data-testid="today-charm-read-at">{at}</span>}
      </p>
      <CardDetails id="today-charm" className="!border-t-0 !pt-0 data-[open=1]:basis-full [&>button]:w-auto" lines={[...charmWindowLines(c), CHARM_WHAT, CHARM_LIMITS, charmBasis(c)]} ai={{
        title: "Time-decay hedging by hour", order: 32, read: charmShortLine(c), readAt: readAtText(m.chainAsOfMs) ?? null, states,
      }} />
    </div>
  );
}
