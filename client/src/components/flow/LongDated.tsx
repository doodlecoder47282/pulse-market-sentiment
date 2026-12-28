// client/src/components/flow/LongDated.tsx
//
// Long-dated positions followed from day to day (shared/longFlow.ts, /api/flow/long-dated; owner review, Dec 20, 2026,
// R-S6). One row per position: the contract, the dollars on the day it was seen, where it stands (still open, smaller,
// closed, not known), how much of what was opened is left, a small line of its open interest since, and the price then
// and now. Everything about where it stands is inferred from the open interest posted once a day; the card says so.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { livePoll } from "@/lib/pollInterval";
import CardDetails from "@/components/CardDetails";
import { fullDate } from "@shared/fullDate";
import { etTimeLabel } from "@shared/etTime";
import { premiumText } from "@shared/bigOrders";
import {
  expiriesText, KIND_WORD, leftText, longDetailLines, longLine, LONG_FACE_NOTE, LONG_FACE_ROWS, nowPrice, priceChange, rangeLine, rangeText, seenPrice, STATE_WORD, strikesText,
  type LongFlowResponse, type LongState, type LongView,
} from "@shared/longFlow";
import { ContractChip, QuietTag, SizeBar } from "./FlowBits";
import "./flow.css";

export function useLongFlow(symbol: string | null, enabled = true) {
  return useQuery<LongFlowResponse>({
    queryKey: ["/api/flow/long-dated", symbol ?? "all"],
    queryFn: async () => (await apiRequest("GET", `/api/flow/long-dated${symbol ? `?symbol=${encodeURIComponent(symbol)}` : ""}`)).json(),
    enabled, staleTime: 60_000, refetchInterval: enabled ? livePoll(5 * 60_000) : false, refetchOnWindowFocus: false, retry: 1,
  });
}

/** Where it stands: a gauge of what is left and the word, in ink weight, never a call, put, up or down colour. */
export function StateTag({ state }: { state: LongState }) {
  return <span className={`bc-lstate bc-lstate--${state}`} data-testid="long-state" data-state={state}><i aria-hidden="true" />{STATE_WORD[state]}</span>;
}

/** Open interest by session since it was seen, on its own scale; the first point is the morning of the busy day. */
function OiLine({ v }: { v: LongView }) {
  const p = v.oiDays, ink = `rgb(var(--bc-${(v.legs[v.expiredLegs] ?? v.legs[0]).type === "C" ? "call" : "put"}))`, W = 96, H = 26;
  if (p.length < 2) return <span className="inline-block h-[26px] w-[96px] flex-none rounded border border-dashed border-foreground/15" aria-hidden="true" />;
  const lo = Math.min(...p.map((d) => d.oi)), hi = Math.max(...p.map((d) => d.oi)), y = (o: number) => H - 3 - ((o - lo) / Math.max(1, hi - lo)) * (H - 6), x = (i: number) => 3 + (i / (p.length - 1)) * (W - 6);
  let d = `M${x(0)} ${y(p[0].oi).toFixed(1)}`;
  for (let i = 1; i < p.length; i++) d += `H${x(i).toFixed(1)}V${y(p[i].oi).toFixed(1)}`;
  const last = p[p.length - 1];
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="flex-none" role="img" data-testid="long-oi-line"
      aria-label={`Open interest ${p[0].oi.toLocaleString("en-US")} on ${fullDate(p[0].day)}, ${last.oi.toLocaleString("en-US")} on ${fullDate(last.day)}`}>
      <path d={`${d}V${H - 1}H3Z`} fill={ink} opacity={0.1} />
      <path d={d} fill="none" stroke={ink} strokeWidth={1.6} strokeLinejoin="round" opacity={0.9} />
      <circle cx={x(p.length - 1)} cy={y(last.oi)} r={2.6} fill={ink} />
    </svg>
  );
}

export function LongRow({ v, max, showSymbol }: { v: LongView; max: number; showSymbol: boolean }) {
  const ch = priceChange(v), left = leftText(v), l = v.legs[0];
  return (
    <li className={`bc-big min-w-0 ${v.done ? "opacity-75" : ""}`} data-testid="long-row" data-symbol={v.symbol} data-state={v.state} data-kind={v.kind} data-premium={Math.round(v.premium)} aria-label={longLine(v)}>
      <div className="flex min-w-0 items-center gap-2">
        {showSymbol && <span className="w-[3.25rem] flex-none truncate text-[14px] font-semibold text-foreground" data-testid="long-symbol">{v.symbol}</span>}
        {v.legs.length === 1
          ? <ContractChip symbol={v.symbol} type={l.type} strike={l.strike} expiry={l.expiry} />
          : <span className={`bc-chip bc-chip--${l.type} min-w-0`} data-testid="long-spread" title={longLine(v)}><span className="bc-chip__k">{strikesText(v)}</span><span className="bc-chip__sep" aria-hidden="true">·</span><span className="bc-chip__d truncate">{expiriesText(v)}</span></span>}
        <span className="ml-auto flex-none text-[14px] font-semibold tabular-nums text-foreground" data-testid="long-premium">{premiumText(v.premium)}</span>
      </div>
      <div className="mt-1.5 flex min-w-0 items-center gap-2.5">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px]">
            <StateTag state={v.state} />
            {left && <span className="tabular-nums text-foreground/85" data-testid="long-left">{left}</span>}
            {v.legs.length > 1 && <QuietTag testId="long-kind">inferred {KIND_WORD[v.kind]}</QuietTag>}
            {v.expiredLegs > 0 && v.state !== "expired" && <QuietTag testId="long-leg-expired">one leg expired</QuietTag>}
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 text-[12px] tabular-nums text-muted-foreground">
            <span className="whitespace-nowrap" data-testid="long-seen">seen {fullDate(v.seenDay)}</span>
            <span className="whitespace-nowrap" data-testid="long-price">{v.priceNow === v.priceSeen || !ch ? `price ${seenPrice(v)}` : <>{seenPrice(v)} → <span className="text-foreground">{nowPrice(v)}</span> ({ch})</>}</span>
            {rangeText(v) && <span className="whitespace-nowrap" data-testid="long-range" title={rangeLine(v) ?? undefined}>{rangeText(v)}</span>}
          </div>
        </div>
        <OiLine v={v} />
      </div>
      <SizeBar value={v.premium} max={max} type={l.type} className="mt-1.5" />
    </li>
  );
}

export function LongDatedBody({ data, cardId, title, showSymbol, face = LONG_FACE_ROWS, image }: { data: LongFlowResponse; cardId: string; title: string; showSymbol: boolean; face?: number; image?: React.ReactNode }) {
  const [off, setOff] = useState<ReadonlySet<LongState>>(new Set());
  const states = (["open", "smaller", "closed", "unknown"] as const).map((s) => ({ s, n: data.rows.filter((v) => v.state === s).length })).filter((x) => x.n > 0);
  const rows = data.rows.filter((v) => !off.has(v.state)), max = Math.max(0, ...data.rows.map((v) => v.premium));
  const more = rows.slice(face);
  const readAt = `${fullDate(data.day)}, ${etTimeLabel(data.asOfMs)}`;
  return (
    <div className="min-w-0 space-y-2.5" data-testid="long-dated-body" data-state={data.state} data-followed={data.followed}>
      <p className="text-[13px] leading-snug text-muted-foreground" data-testid="long-note">{LONG_FACE_NOTE}</p>
      {states.length > 1 && (
        <div className="flex flex-wrap gap-x-1.5" role="group" aria-label="Where they stand" data-testid="long-filter" data-word-budget="data">
          {states.map(({ s, n }) => (
            <button key={s} type="button" aria-pressed={!off.has(s)} onClick={() => setOff((cur) => { const k = new Set(cur); if (k.has(s)) k.delete(s); else k.add(s); return k; })} data-testid={`long-filter-${s}`} className="flex min-h-[44px] items-center lg:min-h-[32px]">
              <span className={`inline-flex h-[28px] items-center gap-1 whitespace-nowrap rounded-full border px-2.5 text-[13px] tabular-nums transition-colors ${!off.has(s) ? "border-foreground/25 bg-foreground/[0.06] text-foreground" : "border-dashed border-border/50 text-muted-foreground"}`}>{STATE_WORD[s]} <span className="text-muted-foreground">{n}</span></span>
            </button>
          ))}
        </div>
      )}
      {rows.length ? (
        <ol className="bc-cols" data-testid="long-list" data-word-budget="data">{rows.slice(0, face).map((v) => <LongRow key={v.id} v={v} max={max} showSymbol={showSymbol} />)}</ol>
      ) : (
        <p className="text-[14px] leading-snug text-foreground/90" data-testid="long-state-text">{data.state === "not_read" ? `Not read (${data.reason ?? "no reason given"}).` : data.rows.length ? "None in the states shown." : `Nothing followed${data.symbol ? ` on ${data.symbol}` : ""} yet.${data.since ? "" : " The record starts with the next session's reads."}`}</p>
      )}
      <CardDetails id={`${cardId}-details`} className="[&>button]:min-h-[44px] lg:[&>button]:min-h-[32px]" lines={longDetailLines(data)} extra={image}
        ai={{ title, order: 41, readAt, read: data.state === "ok" ? `${data.followed} long-dated positions followed: ${states.map((x) => `${x.n} ${STATE_WORD[x.s].toLowerCase()}`).join(", ")}.` : `Nothing followed (${data.reason ?? "none yet"}).`,
          states: [data.sample ? "sample data" : null, "inferred from open interest, not confirmed orders"].filter((s): s is string => !!s) }}
        aiExtra={[...data.rows.map((v) => `Followed: ${longLine(v)}`), ...data.past.map((v) => `Finished: ${longLine(v)}`)]}>
        {more.length > 0 && <ol className="bc-cols" data-testid="long-more">{more.map((v) => <LongRow key={v.id} v={v} max={max} showSymbol={showSymbol} />)}</ol>}
        {data.past.length > 0 && (
          <div className="space-y-2 pt-1" data-testid="long-past">
            <p className="text-[13px] font-medium text-foreground/85">Finished in the last 30 days</p>
            <ol className="bc-cols">{data.past.map((v) => <LongRow key={v.id} v={v} max={max} showSymbol={showSymbol} />)}</ol>
          </div>
        )}
      </CardDetails>
    </div>
  );
}
