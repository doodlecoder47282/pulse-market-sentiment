// Time-decay hedging by hour, one line under the Signals Today card (master list V21; shared/charmByTime.ts,
// server/charmByTime.ts). Straight alpha, like the VIX line: the read on one line with its state chips; the hours, what
// the figure is and what it is not are in its Details and in the tab's Copy for AI. It reads the 0DTE map the Today card
// already fetches (one request). When there are no hours to show it says which it is: the map not read, and why, or no
// session hour left (shared/charmByTime.ts charmState).
import { useOdteMapRead } from "@/components/tradedesk/deskData";
import CardDetails from "@/components/CardDetails";
import type { OdteMap } from "@shared/odteMap";
import { etDate } from "@shared/exchangeCalendar";
import { fullDate } from "@shared/fullDate";
import { readAtChip, readAtText } from "@shared/signalsCompact";
import { parseUnavailableError } from "@shared/unavailable";
import { CHARM_LIMITS, CHARM_WHAT, charmBasis, charmNoLine, charmShortLine, charmState, charmWindowLines } from "@shared/charmByTime";

export default function CharmLineCard({ active = true }: { active?: boolean }) {
  const q = useOdteMapRead<OdteMap>("$SPX", { enabled: active, poll: active });
  const m = q.data, now = Date.now();
  const st = charmState(m, q.isError, now, q.isError ? parseUnavailableError(q.error)?.reason ?? null : null);
  if (st.kind !== "ok" || !m) {
    const no = st.kind === "ok" ? { kind: "reading" as const } : st;
    const line = charmNoLine(no), why = no.kind === "not-read" ? no.reason : null;
    const past = no.kind === "no-hours" && no.hours ? no.hours : null;
    return (
      <div className="mt-2 flex flex-wrap items-center gap-x-2 px-1" data-testid="today-charm-line" data-state={no.kind} data-card="today-charm">
        <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span data-testid="today-charm-short">{line}</span>
          {why && <span className="rounded border border-amber-500/40 px-1.5 py-0.5 text-[11px] text-amber-300" data-testid="today-charm-why">{why}</span>}
        </p>
        {no.kind !== "reading" && (
          <CardDetails id="today-charm" className="!border-t-0 !pt-0 data-[open=1]:basis-full [&>button]:w-auto" lines={[...(past ? ["That session's hours, as last read:", ...charmWindowLines(past)] : []), CHARM_WHAT, CHARM_LIMITS, past && charmBasis(past)]} ai={{
            title: "Time-decay hedging by hour", order: 32, read: why ? `${line}: ${why}` : line, readAt: readAtText(m?.chainAsOfMs ?? null) ?? null, states: [no.kind === "not-read" ? "not read" : "no session hours left"],
          }} />
        )}
      </div>
    );
  }
  const c = st.hours;
  const stale = q.isError || m.chainStale === true || m.dataState === "stale";
  const next = c.day !== etDate(now);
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
