// client/src/components/flow/FlowBits.tsx
//
// The pieces every flow row shares (shared/flowRead.ts): the contract chip, the side tag, the thin notional bar and the
// quiet tags. One look across Options flow, Unusual activity, Whale flow, Active Flow, the 0DTE tracker and map, the
// Contract chart and the Structures panel: calls blue, puts amber, at ask teal, at bid violet, between grey.
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { etDate } from "@shared/exchangeCalendar";
import { barPct, contractChip, SIDE_LABEL, watchedKeys, watchKey, type SideWord } from "@shared/flowRead";
import "./flow.css";

/** The contracts followed in Tracked signals ("SYM|C|740|2026-12-14"): the query the flow cards already share. */
export function useWatched(): Set<string> {
  const q = useQuery<unknown>({
    queryKey: ["/api/signals/tracked"],
    queryFn: async () => (await apiRequest("GET", "/api/signals/tracked")).json(),
    refetchInterval: 30_000,
    staleTime: 25_000,
  });
  return useMemo(() => watchedKeys(q.data), [q.data]);
}

/** Today's whale alerts (whale_alerts, /api/flow/history): hits per contract today and the symbols with one. */
export function useWhaleAlertsToday(enabled = true): { byOcc: Map<string, number>; symbols: Set<string>; n: number | null } {
  const q = useQuery<{ alerts?: Array<{ occ: string; symbol: string; detectedAt: number | string }> }>({
    queryKey: ["/api/flow/history", "today"],
    queryFn: async () => (await apiRequest("GET", "/api/flow/history?days=1&limit=1000")).json(),
    enabled,
    staleTime: 60_000,
    refetchInterval: enabled ? 2 * 60_000 : false,
    refetchOnWindowFocus: false,
    retry: false,
  });
  return useMemo(() => {
    const byOcc = new Map<string, number>(), symbols = new Set<string>();
    if (!q.data?.alerts) return { byOcc, symbols, n: null };
    const today = etDate();
    let n = 0;
    for (const a of q.data.alerts) {
      const ms = typeof a.detectedAt === "number" ? a.detectedAt : Date.parse(String(a.detectedAt));
      if (!Number.isFinite(ms) || etDate(ms) !== today) continue;
      n++;
      const k = String(a.occ ?? "").replace(/\s+/g, "");
      byOcc.set(k, (byOcc.get(k) ?? 0) + 1);
      symbols.add(String(a.symbol ?? "").toUpperCase());
    }
    return { byOcc, symbols, n };
  }, [q.data]);
}

export interface ContractChipProps {
  symbol?: string;
  type: "C" | "P";
  strike: number;
  expiry: string;
  spot?: number | null;
  watched?: Set<string>;
  /** Short date ("Dec 14") where the card's sub-line carries the year. */
  short?: boolean;
  /** Short on phones only: the full date from 640 px. */
  shortOnPhone?: boolean;
  today?: string;
  className?: string;
  testId?: string;
}

/** "740C · Dec 14, 2026 · 0DTE": the strike in the contract's colour, a dot when at the price, a ring when it expires today, a dashed outline when watched. */
export function ContractChip({ symbol, type, strike, expiry, spot, watched, short = false, shortOnPhone = false, today, className = "", testId = "contract-chip" }: ContractChipProps) {
  const day = today ?? etDate();
  const watching = !!(symbol && watched && watched.has(watchKey(symbol, type, strike, expiry)));
  const c = contractChip({ type, strike, expiry, today: day, spot, watching, nowMs: Date.now() });
  const cls = `bc-chip bc-chip--${type}${c.today ? " bc-chip--today" : ""}${watching ? " bc-chip--watch" : ""} ${className}`;
  return (
    <span className={cls} data-testid={testId} data-type={type} data-at-price={c.atPrice ? "1" : "0"} data-today={c.today ? "1" : "0"} data-watching={watching ? "1" : "0"} aria-label={c.aria} title={c.aria}>
      {c.atPrice && <span className="bc-chip__atm" aria-hidden="true" />}
      <span className="bc-chip__k" data-testid="contract-chip-strike">{c.strike}</span>
      <span className="bc-chip__sep" aria-hidden="true">·</span>
      {short ? <span className="bc-chip__d">{c.dateShort}</span>
        : shortOnPhone ? <span className="bc-chip__d"><span className="sm:hidden">{c.dateShort}</span><span className="hidden sm:inline">{c.date}</span></span>
        : <span className="bc-chip__d">{c.date}</span>}
      <span className="bc-chip__sep" aria-hidden="true">·</span>
      <span className="bc-chip__d bc-chip__dte">{c.dte}</span>
    </span>
  );
}

/** "at ask", "at bid", "between", "no quote": teal, violet, grey. */
export function SideTag({ side, label, testId = "side-tag" }: { side: SideWord; label?: string; testId?: string }) {
  return <span className={`bc-side bc-side--${side}`} data-testid={testId} data-side={side}>{label ?? SIDE_LABEL[side]}</span>;
}

/** A thin, low-contrast bar: this row's dollars against the largest row's. */
export function SizeBar({ value, max, type, className = "" }: { value: number; max: number; type: "C" | "P"; className?: string }) {
  return <div className={`bc-nbar bc-nbar--${type} ${className}`} data-testid="size-bar" aria-hidden="true"><i style={{ width: `${barPct(value, max).toFixed(1)}%` }} /></div>;
}

/** "largest", "×3 today": small and quiet. */
export function QuietTag({ children, testId }: { children: React.ReactNode; testId?: string }) {
  return <span className="bc-qtag" data-testid={testId}>{children}</span>;
}
