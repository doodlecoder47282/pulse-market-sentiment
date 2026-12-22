// client/src/components/flow/BigOrders.tsx
//
// Big orders (shared/bigOrders.ts, /api/flow/big-orders): unusual option activity on every expiry, ranked by premium.
// One body for the Workspace panel (every ticker, with a ticker search that reads that ticker now) and for the Chart
// tab's Active Flow (the chart ticker). Each row: the ticker, the contract chip, the premium, the size, where the trade
// sat (at ask, at bid, between), the rule it met, "×N today" and the next day's open interest. Spreads across expiries
// come from the same flags through the structures reader, each "inferred". The coverage line says plainly how often
// each ticker was read.
import { useMemo, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import CardDetails from "@/components/CardDetails";
import { fullDate } from "@shared/fullDate";
import { etTimeLabel } from "@shared/etTime";
import {
  BIG_RULES, BUCKET_LABEL, DTE_BUCKETS, bigDetailLines, byHorizon, coverageLine, rotationDetail, rotationState, oiNextText, orderLine, premiumText, ruleNames,
  type BigOrder, type BigOrdersResponse, type DteBucket,
} from "@shared/bigOrders";
import { structureLine } from "@shared/structures";
import { ContractChip, QuietTag, SideTag, SizeBar, useWatched } from "./FlowBits";
import { StructuresList } from "./StructuresList";
import "./flow.css";

export function useBigOrders(symbol: string | null, opts: { enabled?: boolean; scan?: boolean } = {}) {
  const enabled = opts.enabled ?? true;
  return useQuery<BigOrdersResponse>({
    queryKey: ["/api/flow/big-orders", symbol ?? "all", opts.scan ? "scan" : ""],
    queryFn: async () => (await apiRequest("GET", `/api/flow/big-orders${symbol ? `?symbol=${encodeURIComponent(symbol)}${opts.scan ? "&scan=1" : ""}` : ""}`)).json(),
    enabled,
    staleTime: 20_000,
    refetchInterval: enabled ? 60_000 : false,
    refetchOnWindowFocus: false,
    retry: 1,
  });
}

const count = (n: number) => Math.round(n).toLocaleString("en-US");
/** The largest read of each contract (rows come ranked, largest first). */
const oncePerContract = (rows: readonly BigOrder[]) => { const seen = new Set<string>(); return rows.filter((o) => { if (seen.has(o.occ)) return false; seen.add(o.occ); return true; }); };
const bucketCounts = (rows: readonly BigOrder[]) => {
  const m = new Map<DteBucket, number>();
  for (const r of rows) m.set(r.bucket, (m.get(r.bucket) ?? 0) + 1);
  return m;
};

function OrderRow({ o, max, watched, showSymbol, horizon }: { o: BigOrder; max: number; watched: Set<string>; showSymbol: boolean; horizon?: string }) {
  return (
    <li className="bc-big min-w-0" data-testid="big-orders-row" data-horizon={horizon ?? ""} data-occ={o.occ} data-bucket={o.bucket} data-side={o.side} data-premium={Math.round(o.premium)} data-rules={o.rules.map((h) => h.id).join(",")} aria-label={orderLine(o)}>
      <div className="flex min-w-0 items-center gap-2">
        {showSymbol && <span className="w-[3.25rem] flex-none truncate text-[13px] font-semibold text-foreground" data-testid="big-orders-symbol">{o.symbol}</span>}
        <ContractChip symbol={o.symbol} type={o.type} strike={o.strike} expiry={o.expiry} spot={o.spot} watched={watched} today={o.day} shortOnPhone testId="contract-chip" />
        <span className="ml-auto flex-none text-[13px] font-semibold tabular-nums text-foreground" data-testid="big-orders-premium">{premiumText(o.premium)}</span>
      </div>
      <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-[12px] text-muted-foreground">
        <span className="tabular-nums text-foreground/85" data-testid="big-orders-size">{count(o.size)}</span>
        <SideTag side={o.side} testId="big-orders-side" />
        <QuietTag testId="big-orders-rules">{ruleNames(o)}</QuietTag>
        {o.hits > 1 && <QuietTag testId="big-orders-repeat">×{o.hits} today</QuietTag>}
        {o.oiNext && <QuietTag testId="big-orders-oi">{oiNextText(o)}</QuietTag>}
      </div>
      <SizeBar value={o.premium} max={max} type={o.type} className="mt-1.5" />
    </li>
  );
}

/** The Big orders body: coverage, the DTE filter, the ranked rows, spreads across expiries, Details and Copy for AI. */
export function BigOrdersBody({ data, cardId, face, title, showSymbol, search }: {
  data: BigOrdersResponse; cardId: string; face: number; title: string; showSymbol: boolean;
  search?: { value: string; onSearch: (s: string | null) => void };
}) {
  const watched = useWatched();
  const [off, setOff] = useState<ReadonlySet<DteBucket>>(new Set());
  // By horizon is the default (owner review, Dec 20, 2026, R-S6, R-C8, R-W5): the biggest orders and spreads this week,
  // this month, this year and beyond; Ranked is every order by premium.
  const [view, setView] = useState<"horizon" | "ranked">("horizon");
  const [draft, setDraft] = useState(search?.value ?? "");
  const lastMode = data.rows.length === 0 && !!data.last?.rows.length;
  const all = lastMode ? data.last!.rows : data.rows;
  const counts = useMemo(() => bucketCounts(all), [all]);
  const rows = all.filter((o) => !off.has(o.bucket));
  const max = rows.reduce((m, o) => Math.max(m, o.premium), 0);
  const structs = data.structures.filter((s) => s.face);
  const per = face > 5 ? 3 : 2;
  const groups = useMemo(() => byHorizon(rows, structs, lastMode ? data.last!.day : data.day, per), [rows, structs, lastMode, data, per]);
  // Details holds what the face does not: past the face in Ranked, past each horizon's few in By horizon.
  // By horizon is one row per contract (its other reads count in "×N today"), in Details too; Ranked lists every read.
  const shownIds = new Set(view === "horizon" ? groups.flatMap((g) => g.orders.map((o) => o.id)) : rows.slice(0, face).map((o) => o.id));
  const shownOccs = new Set(view === "horizon" ? groups.flatMap((g) => g.orders.map((o) => o.occ)) : []);
  const more = (view === "horizon" ? oncePerContract(rows) : rows).filter((o) => !shownIds.has(o.id) && !shownOccs.has(o.occ)).slice(0, 60);
  const cover = coverageLine(data.coverage, data.sample);
  const readAt = `${fullDate(data.day)}, ${etTimeLabel(data.asOfMs)}`;
  const toggle = (b: DteBucket) => setOff((cur) => { const n = new Set(cur); if (n.has(b)) n.delete(b); else n.add(b); return n; });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const s = draft.trim().toUpperCase();
    search?.onSearch(s ? s : null);
  };
  return (
    <div className="min-w-0 space-y-2.5" data-testid="big-orders-body" data-state={data.state} data-last={lastMode ? "1" : "0"}>
      <p className={`text-[12px] leading-snug ${rotationState(data.coverage) === "slow" ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground"}`} data-testid="big-orders-coverage" data-rotation={rotationState(data.coverage)}>{cover}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        {/* One line that scrolls, with a fade at the right edge as the cue, until there is room for all five (1280 px). */}
        <div className="-mx-1 flex max-w-full flex-nowrap gap-1 overflow-x-auto px-1 pr-6 [mask-image:linear-gradient(to_right,black_calc(100%-2rem),transparent)] xl:flex-wrap xl:overflow-visible xl:pr-1 xl:[mask-image:none]" role="group" aria-label="Days to expiry" data-scroll-x="" data-testid="big-orders-buckets">
          {DTE_BUCKETS.map((b) => {
            const on = !off.has(b);
            return (
              // A 44 px target on a phone around a slim pill: the tap area stays, the pill does not look oversized.
              <button key={b} type="button" aria-pressed={on} onClick={() => toggle(b)} data-testid={`big-orders-bucket-${b}`} data-count={counts.get(b) ?? 0}
                className="group flex min-h-[44px] shrink-0 items-center lg:min-h-[32px]">
                <span className={`bc-bucket inline-flex h-[28px] items-center gap-1 whitespace-nowrap rounded-full border px-2.5 text-[12px] tabular-nums transition-colors ${on ? "border-foreground/25 bg-foreground/[0.06] text-foreground" : "border-dashed border-border/50 text-muted-foreground"}`}>
                  {BUCKET_LABEL[b]} <span className="text-muted-foreground">{counts.get(b) ?? 0}</span>
                </span>
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-0.5" role="group" aria-label="Order of the list" data-testid="big-orders-view">
        {([["horizon", "By horizon"], ["ranked", "Ranked"]] as const).map(([k, label]) => (
          <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)} data-testid={`big-orders-view-${k}`}
            className="flex min-h-[44px] items-center lg:min-h-[30px]">
            <span className={`inline-flex h-[28px] items-center rounded-md px-2.5 text-[12px] transition-colors ${view === k ? "bg-foreground/10 text-foreground" : "text-muted-foreground hover:text-foreground"}`}>{label}</span>
          </button>
        ))}
        </div>
        {search && (
          <form className="ml-auto flex items-center gap-1" onSubmit={submit} data-testid="big-orders-search-form">
            <label className="sr-only" htmlFor={`${cardId}-search`}>Ticker to read now</label>
            <input id={`${cardId}-search`} value={draft} onChange={(e) => setDraft(e.target.value.toUpperCase().slice(0, 10))} placeholder="Ticker"
              className="h-[44px] w-[5.25rem] rounded-md border border-border/40 bg-foreground/[0.03] px-2 text-[14px] uppercase tabular-nums placeholder:text-muted-foreground/70 focus:border-foreground/40 focus:outline-none lg:h-[32px] lg:text-[13px]" data-testid="big-orders-search" autoComplete="off" spellCheck={false} />
            <button type="submit" className="h-[44px] rounded-md border border-border/40 px-2.5 text-[13px] text-foreground/90 lg:h-[32px]" data-testid="big-orders-scan">Read</button>
            {search.value && <button type="button" className="h-[44px] rounded-md px-2 text-[13px] text-muted-foreground lg:h-[32px]" onClick={() => { setDraft(""); search.onSearch(null); }} data-testid="big-orders-all">All</button>}
          </form>
        )}
      </div>
      {data.searchNote && <p className="text-[12px] text-amber-700 dark:text-amber-300" data-testid="big-orders-search-note">{data.searchNote}.</p>}
      {lastMode && <p className="text-[12px] text-muted-foreground" data-testid="big-orders-last-label">None today yet. Last session, {fullDate(data.last!.day)}, with the next day's open interest:</p>}
      {rows.length && view === "horizon" ? (
        <div className="space-y-3" data-testid="big-orders-horizons">
          {groups.filter((g) => g.count > 0).map((g) => (
            <section key={g.id} className="bc-horizon space-y-1.5" data-testid={`big-orders-horizon-${g.id}`} data-count={g.count} aria-label={`${g.label}, ${g.span}`}>
              <header className="flex min-w-0 items-baseline justify-between gap-2 border-b border-border/30 pb-1">
                <span className="min-w-0 truncate">
                  <span className="text-[13px] font-semibold text-foreground">{g.label}</span>
                  <span className="ml-1.5 text-[11px] tabular-nums text-muted-foreground">{g.span}</span>
                </span>
                <span className="flex-none text-[12px] tabular-nums text-muted-foreground">{g.count ? `${g.count} · ${premiumText(g.premium)}` : "none"}</span>
              </header>
              {g.orders.length > 0 && (
                <ol className="space-y-2.5">
                  {g.orders.map((o) => <OrderRow key={o.id} o={o} max={max} watched={watched} showSymbol={showSymbol} horizon={g.id} />)}
                </ol>
              )}
              {g.structures.length > 0 && <StructuresList rows={g.structures} testId={`big-orders-structures-${g.id}`} />}
            </section>
          ))}
          {groups.some((g) => g.count === 0) && (
            <p className="text-[12px] text-muted-foreground" data-testid="big-orders-horizons-none">None flagged {groups.filter((g) => g.count === 0).map((g) => `${g.label.toLowerCase()} (${g.span})`).join("; ")}.</p>
          )}
          {/* Every horizon stays in the reading order for the scan and Copy for AI. */}
          {groups.filter((g) => g.count === 0).map((g) => <span key={g.id} hidden data-testid={`big-orders-horizon-${g.id}`} data-count={0} />)}
        </div>
      ) : rows.length ? (
        <ol className="space-y-2.5" data-testid="big-orders-list">
          {rows.slice(0, face).map((o) => <OrderRow key={o.id} o={o} max={max} watched={watched} showSymbol={showSymbol} />)}
        </ol>
      ) : (
        <p className="text-[13px] leading-snug text-foreground/90" data-testid="big-orders-state-text">
          {data.state === "not_read" ? `Not read (${data.reason ?? "no reason given"}).` : all.length ? "None in the expiries shown." : `None flagged${data.symbol ? ` on ${data.symbol}` : ""} today.`}
        </p>
      )}
      {structs.length > 0 && view === "ranked" && (
        <div className="space-y-1.5" data-testid="big-orders-structures-block">
          <p className="text-[12px] text-muted-foreground">Spreads among these, every expiry · inferred</p>
          <StructuresList rows={structs.slice(0, 2)} testId="big-orders-structures" />
        </div>
      )}
      <CardDetails
        id={`${cardId}-details`}
        className="[&>button]:min-h-[44px] lg:[&>button]:min-h-[32px]"
        lines={bigDetailLines(data)}
        ai={{
          title, order: 41,
          read: `${cover} ${rows.length} flag${rows.length === 1 ? "" : "s"} shown of ${all.length}${off.size ? ` (hidden: ${Array.from(off).map((b) => BUCKET_LABEL[b]).join(", ")})` : ""}; ${structs.length} inferred spread${structs.length === 1 ? "" : "s"}.`,
          readAt,
          states: [data.sample ? "sample data" : null, lastMode ? `last session ${fullDate(data.last!.day)}` : null, data.state !== "ok" ? data.state.replace("_", " ") : null, "structures inferred, not confirmed orders"].filter((x): x is string => !!x),
          rules: BIG_RULES.map((r) => `${r.name}: ${r.text}`),
        }}
        aiExtra={[
          rotationDetail(data.coverage),
          `Coverage: ${data.coverage.readToday} of ${data.coverage.tickers} list tickers read on every expiry today, ${count(data.coverage.contracts)} contracts on ${count(data.coverage.expiries)} expiries in the latest reads; on screen: ${data.coverage.onScreen.join(", ") || "none"}; scanner ${data.coverage.requestsLastMin} of ${data.coverage.budgetPerMin} requests in the last minute.`,
          ...groups.map((g) => `Horizon ${g.label} (${g.span}): ${g.count} order${g.count === 1 ? "" : "s"}, ${premiumText(g.premium)}${g.orders[0] ? `; largest ${orderLine(g.orders[0])}` : ""}${g.structures[0] ? `; largest spread ${structureLine(g.structures[0])}` : ""}.`),
          ...rows.map((o) => `Big order: ${orderLine(o, Date.now())}`),
          ...data.structures.map((s) => `Structure${s.face ? "" : " (Details only)"}: ${structureLine(s)}`),
        ]}
      >
        {more.length > 0 && (
          <ol className="space-y-2.5" data-testid="big-orders-more">
            {more.map((o) => <OrderRow key={o.id} o={o} max={max} watched={watched} showSymbol={showSymbol} />)}
          </ol>
        )}
        {view === "ranked" && structs.length > 2 && <StructuresList rows={structs.slice(2)} testId="big-orders-structures-more" />}
      </CardDetails>
    </div>
  );
}
