// Unusual volume, one row per contract, with how the volume built in five-minute steps.
// Replaces the per-strike rows that added every expiry together (so "48,000 vs 623 open interest" could
// be several contracts). Data: /api/flow/contract-alerts (server/contractVolume.ts).
import { useQuery } from "@tanstack/react-query";
import OiFollowBlock from "@/components/OiFollowBlock";
import { apiRequest } from "@/lib/queryClient";
import { etTime } from "@shared/etTime";
import { STEP_MS } from "@shared/contractBuild";
import { ContractChip, QuietTag } from "@/components/flow/FlowBits";
import { heavySteps, repeatTag } from "@shared/flowRead";

interface Step { step: number; volume: number }
interface Alert {
  occ: string; expiry: string; strike: number; side: "C" | "P";
  volume: number; openInterest: number | null; multiple: number | null; premium: number;
  steps: Step[];
  build: { line: string; baseline: number; timed: number; shape: string };
  sameDay?: boolean;
  burst?: { step: number; volume: number; usual: number; multiple: number } | null;
}
interface Resp { symbol: string; day: string; asOfMs: number | null; oiUnknown?: number; watchingSinceMs: number | null; watched?: { contracts: number; expiries: number; farthestExpiry: string | null; lowStrike: number | null; highStrike: number | null; sinceMs?: number } | null; rule: string; alerts: Alert[]; todayMostActive?: Alert[]; todayRule?: string; note: string }

const num = (v: number) => Math.round(v).toLocaleString("en-US");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2027-06-18" as "Jun 18, 2027". */
const expiryLong = (iso: string) => { const [y, m, dd] = iso.split("-").map(Number); return MONTHS[m - 1] ? `${MONTHS[m - 1]} ${dd}, ${y}` : iso; };
const money = (v: number) => (v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(0)}K` : `$${Math.round(v)}`);
const expLabel = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(m[2]) - 1]} ${Number(m[3])}` : iso;
};

/** The steps as bars on a shared five-minute grid from the first step to the last, empty steps included. */
function BuildBars({ steps, side }: { steps: Step[]; side: "C" | "P" }) {
  if (!steps.length) return null;
  const first = steps[0].step, last = steps[steps.length - 1].step;
  const count = Math.min(78, Math.round((last - first) / STEP_MS) + 1);
  const byStep = new Map(steps.map((s) => [s.step, s.volume]));
  const start = last - (count - 1) * STEP_MS;
  const cells = Array.from({ length: count }, (_, i) => ({ step: start + i * STEP_MS, volume: byStep.get(start + i * STEP_MS) ?? 0 }));
  const max = Math.max(...cells.map((c) => c.volume), 1);
  return (
    <div className="mt-1.5">
      <div className="flex h-10 items-end gap-px" role="img" aria-label={`Volume per five minutes from ${etTime(start)} to ${etTime(last)} Eastern`}>
        {cells.map((c) => (
          <div key={c.step} className="flex-1 min-w-[3px] max-w-[14px]" title={`${etTime(c.step)}: ${num(c.volume)} contracts`}>
            <div className={side === "C" ? "bg-[rgb(var(--bc-call)/0.8)]" : "bg-[rgb(var(--bc-put)/0.8)]"} style={{ height: `${c.volume > 0 ? Math.max(6, (c.volume / max) * 100) : 0}%`, minHeight: c.volume > 0 ? 2 : 0 }} />
            {c.volume === 0 && <div className="h-px bg-border" />}
          </div>
        ))}
      </div>
      <div className="mt-0.5 flex justify-between text-xs text-muted-foreground">
        <span>{etTime(start)}</span>
        <span>each bar is five minutes · tallest {num(max)}</span>
        <span>{etTime(last)}</span>
      </div>
    </div>
  );
}

function Row({ a }: { a: Alert }) {
  return (
    <li className="border-t border-border/40 pt-2 first:border-t-0 first:pt-0" data-testid={`contract-build-${a.occ}`}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <span className="inline-flex items-center gap-1.5" data-testid="contract-build-head">
          <ContractChip type={a.side} strike={a.strike} expiry={a.expiry} />
          {repeatTag(heavySteps(a.steps)) && <QuietTag testId="contract-build-repeat">{repeatTag(heavySteps(a.steps))}</QuietTag>}
        </span>
        <span className="text-sm">
          {a.sameDay
            ? `${num(a.volume)} traded today`
            : `${num(a.volume)} traded today vs ${a.openInterest != null ? num(a.openInterest) : "unknown"} open before today${a.multiple != null ? ` (${a.multiple >= 10 ? a.multiple.toFixed(0) : a.multiple.toFixed(1)} times)` : ""}`}
        </span>
        {a.premium > 0 && <span className="text-sm text-muted-foreground" title="Contracts added since the first read, times the last price at each read, times 100. Excludes volume from before the first read.">about {money(a.premium)} since first read</span>}
      </div>
      {a.burst && (
        <div className="text-sm text-amber-300" data-testid="contract-burst">
          Burst: {num(a.burst.volume)} in five minutes at {etTime(a.burst.step)} ET, about {a.burst.multiple >= 10 ? a.burst.multiple.toFixed(0) : a.burst.multiple.toFixed(1)} times this contract's usual five minutes ({num(a.burst.usual)}).
        </div>
      )}
      <div className="text-sm text-muted-foreground 3xl:max-w-[66ch]">{a.build.line}</div>
      <BuildBars steps={a.steps} side={a.side} />
    </li>
  );
}

export default function ContractBuildList({ symbol, enabled }: { symbol: string; enabled: boolean }) {
  const q = useQuery<Resp>({
    queryKey: ["/api/flow/contract-alerts", symbol],
    queryFn: async () => (await apiRequest("GET", `/api/flow/contract-alerts?symbol=${encodeURIComponent(symbol)}`)).json(),
    refetchInterval: enabled ? 60_000 : false,
    staleTime: 30_000,
    enabled,
  });
  const d = q.data;
  return (
    <div className="rounded-md border border-border/50 p-3" data-testid="contract-build-list">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <div className="text-sm font-semibold">Unusual volume, contract by contract</div>
        {d?.asOfMs != null && <div className="text-xs text-muted-foreground">last recorded {etTime(d.asOfMs)} ET</div>}
      </div>
      <div className="text-xs text-muted-foreground 3xl:max-w-[66ch]">
        Listed when {d?.rule ?? "a contract has traded at least 3 times its own open interest and at least 500 contracts"}. Largest dollar amount first.
      </div>
      {d?.watched && d.watched.farthestExpiry && d.watched.lowStrike != null && d.watched.highStrike != null && (
        <div className="mt-1 text-xs text-muted-foreground 3xl:max-w-[66ch]" data-testid="contract-build-watched">
          Read so far today{d.watched.sinceMs ? ` (counted since ${etTime(d.watched.sinceMs)} ET, when the server last started or first read this symbol)` : ""}: {num(d.watched.contracts)} contracts across {d.watched.expiries} expirations, the farthest {expiryLong(d.watched.farthestExpiry)}. Across all of them the lowest strike read was {num(d.watched.lowStrike)} and the highest {num(d.watched.highStrike)}; a single expiration may cover less. A contract that was not read cannot show up here.
        </div>
      )}
      {q.isLoading && <div className="mt-2 text-sm text-muted-foreground">Reading…</div>}
      {q.isError && <div className="mt-2 text-sm text-rose-400">Not read: the request failed.</div>}
      {d && d.alerts.length === 0 && (
        <div className="mt-2 text-sm text-muted-foreground 3xl:max-w-[66ch]">
          {d.watchingSinceMs == null
            ? "Nothing recorded for this symbol today yet. Recording starts with the first option chain read after the open."
            : `Nothing unusual by these rules so far today (recording since ${etTime(d.watchingSinceMs)} ET).`}
        </div>
      )}
      {d && d.alerts.length > 0 && (
        <ul className="mt-2 space-y-3">
          {d.alerts.map((a) => <Row key={a.occ} a={a} />)}
        </ul>
      )}
      {d && (d.todayMostActive?.length ?? 0) > 0 && (
        <div className="mt-4 border-t border-border/50 pt-3" data-testid="contract-today-active">
          <div className="text-sm font-semibold">Expiring today: where the activity is</div>
          <div className="text-xs text-muted-foreground 3xl:max-w-[66ch]">{d.todayRule ? d.todayRule.charAt(0).toUpperCase() + d.todayRule.slice(1) + "." : ""}</div>
          <ul className="mt-2 space-y-3">
            {d.todayMostActive!.map((a) => <Row key={a.occ} a={a} />)}
          </ul>
        </div>
      )}
      {d && (d.oiUnknown ?? 0) > 0 && (
        <div className="mt-2 text-sm text-amber-400 3xl:max-w-[66ch]" data-testid="contract-build-oi-unknown">
          {d.oiUnknown} contract{d.oiUnknown === 1 ? "" : "s"} with 500 or more traded could not be checked: open interest is not posted for {d.oiUnknown === 1 ? "it" : "them"} yet.
        </div>
      )}
      {d && <div className="mt-2 text-xs text-muted-foreground 3xl:max-w-[66ch]">{d.note}</div>}
      <OiFollowBlock symbol={symbol} enabled={enabled} />
    </div>
  );
}
