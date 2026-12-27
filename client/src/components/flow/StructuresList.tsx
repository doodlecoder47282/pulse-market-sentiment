// client/src/components/flow/StructuresList.tsx
//
// Inferred two-leg structures (shared/structures.ts), one grouped card each: a header line (the contracts in the call or
// put colour, the date, the size, the tier as a small pill), the legs indented on a hairline with where each traded,
// then the net line in full weight, the net delta in plain words and the next day's open interest as a quiet tag.
// "inferred" is always on the row. Unclear sides are drawn grey and kept to Details. Used by Active Flow (Chart tab)
// and the Workspace "Structures" panel.
import { fullDate } from "@shared/fullDate";
import { strikeText, monthDay } from "@shared/flowRead";
import { basisText, deltaLine, eachText, kindText, netLine, oiChip, structureHeader, type Structure } from "@shared/structures";
import { SideTag, QuietTag } from "./FlowBits";
import { byHorizon } from "@shared/bigOrders";
import { etDate } from "@shared/exchangeCalendar";
import "./flow.css";

const ink = (t: "C" | "P") => (t === "C" ? "text-[rgb(var(--bc-call))]" : "text-[rgb(var(--bc-put))]");

/** The contracts, each strike in its own colour: "730/740C", "740C/720P", "750C Dec 15 to 750C". */
function Names({ s }: { s: Structure }) {
  const [a, b] = s.legs;
  const k = (l: Structure["legs"][number], date = false) => <span className={ink(l.type)}>{strikeText(l.strike)}{l.type}{date ? <span className="font-normal text-muted-foreground"> {monthDay(l.expiry)}</span> : null}</span>;
  if (s.kind === "vertical") return <span className={ink(a.type)}>{strikeText(a.strike)}/{strikeText(b.strike)}{a.type}</span>;
  if (s.kind === "calendar") return k(a);
  if (a.expiry !== b.expiry) {
    const [from, to] = s.roll ? [s.legs.find((l) => l.occ === s.roll!.from) ?? a, s.legs.find((l) => l.occ === s.roll!.to) ?? b] : [a, b];
    return <>{k(from, true)}<span className="text-muted-foreground">{s.roll ? " to " : " / "}</span>{k(to)}</>;
  }
  return <>{k(a)}<span className="text-muted-foreground">/</span>{k(b)}</>;
}

function dateText(s: Structure): string {
  const [a, b] = s.legs;
  if (s.kind === "calendar") return `${monthDay(a.expiry)} / ${fullDate(b.expiry)}`;
  return fullDate(b.expiry);
}

export function StructureCard({ s }: { s: Structure }) {
  const off = !s.face;
  const diffExp = s.legs[0].expiry !== s.legs[1].expiry;
  const net = netLine(s);
  const [netHead, ...netRest] = net.split("; ");
  return (
    <li className={`bc-struct ${off ? "bc-struct--off" : ""} list-none`} data-testid="structure-row" data-kind={s.kind} data-tier={s.tier} data-face={s.face ? "1" : "0"} data-basis={s.basis} aria-label={structureHeader(s)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 text-[13px] leading-5">
          <div className="font-semibold tabular-nums" data-testid="structure-name">
            <span className="text-foreground">{s.symbol}</span> <Names s={s} />
            <span className="font-normal text-muted-foreground"> · {dateText(s)} · {eachText(s.size)}</span>
          </div>
          <div className="text-[12px] text-muted-foreground" data-testid="structure-kind">{kindText(s)}</div>
        </div>
        <span className={`bc-tier bc-tier--${s.tier} shrink-0`} data-testid="structure-tier" title={`tier ${s.tier}: ${s.points} points (Details)`}>tier {s.tier}</span>
      </div>
      <ul className="bc-struct__legs space-y-1" data-testid="structure-legs">
        {s.legs.map((l) => (
          <li key={l.occ} className="flex items-center justify-between gap-2 text-[12px] leading-5 tabular-nums">
            <span className="flex min-w-0 items-center gap-2">
              <span className={`font-semibold ${off ? "text-muted-foreground" : ink(l.type)}`}>{strikeText(l.strike)}{l.type}{diffExp ? <span className="font-normal text-muted-foreground"> {monthDay(l.expiry)}</span> : null}</span>
              <SideTag side={l.side} />
            </span>
            <span className="font-mono text-foreground/90">{Math.round(l.contracts).toLocaleString("en-US")}{l.price != null ? <span className="text-muted-foreground"> @ </span> : null}{l.price != null ? l.price.toFixed(2) : ""}</span>
          </li>
        ))}
      </ul>
      <div className="text-[13px] leading-5 tabular-nums" data-testid="structure-net">
        <span className="font-semibold text-foreground">{netHead}</span>
        {netRest.length ? <span className="text-muted-foreground"> · {netRest.join(" · ")}</span> : null}
      </div>
      <div className="mt-0.5 text-[12px] leading-5 text-muted-foreground" data-testid="structure-delta">{deltaLine(s)}</div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        <QuietTag testId="structure-oi">{oiChip(s)}</QuietTag>
        <span title={basisText(s)} aria-label={basisText(s)}><QuietTag testId="structure-basis">{s.basis === "read" ? (s.sameRead ? "same chain read" : "by chain read") : "by 5-minute step"}</QuietTag></span>
      </div>
      {s.why && <div className="mt-1 text-[12px] leading-5 text-muted-foreground" data-testid="structure-why">Details only: {s.why}</div>}
    </li>
  );
}

/**
 * The structures grouped by horizon, the largest first in each (owner review, Dec 20, 2026, R-C8: "large long-dated
 * spreads, grouped, the biggest per horizon"). A structure goes by its latest leg's expiry; empty horizons are left out.
 */
export function StructuresByHorizon({ rows, per = 2, day, testId = "structures-horizons" }: { rows: Structure[]; per?: number; day?: string; testId?: string }) {
  const groups = byHorizon([], rows, day ?? etDate(), per).filter((g) => g.structures.length);
  const all = byHorizon([], rows, day ?? etDate(), 1e6);
  return (
    <div className="space-y-3" data-testid={testId}>
      {groups.map((g) => {
        const n = all.find((x) => x.id === g.id)?.structures.length ?? g.structures.length;
        return (
          <section key={g.id} className="space-y-1.5" data-testid={`${testId}-${g.id}`} data-count={n}>
            <header className="flex min-w-0 items-baseline justify-between gap-2 border-b border-border/30 pb-1">
              <span className="min-w-0 truncate"><span className="text-[13px] font-semibold text-foreground">{g.label}</span><span className="ml-1.5 text-[11px] tabular-nums text-muted-foreground">{g.span}</span></span>
              <span className="flex-none text-[12px] tabular-nums text-muted-foreground">{n > g.structures.length ? `${g.structures.length} of ${n}` : n}</span>
            </header>
            <StructuresList rows={g.structures} testId={`${testId}-${g.id}-list`} />
          </section>
        );
      })}
    </div>
  );
}

export function StructuresList({ rows, testId = "structures-list" }: { rows: Structure[]; testId?: string }) {
  return (
    <ul className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(min(100%,320px),1fr))]" data-testid={testId} data-word-budget="data">
      {rows.map((s) => <StructureCard key={s.id} s={s} />)}
    </ul>
  );
}
