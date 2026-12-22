// Contract chart for any stored contract (HMDI-2, docs/HMDI_FRAMEWORK.md section 9). Panel contract: { ticker,
// instanceId, size }. Lists the ticker's contracts in the five-minute record (latest session, busiest by premium)
// and draws the chosen one with OdteContractChart's stored source: volume per step at the ask, at the bid and
// between, the price line, open interest and premium. Reuses the chart; nothing is forked.
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { livePoll } from "@/lib/pollInterval";
import CardDetails from "@/components/CardDetails";
import ErrorBoundary from "@/components/ErrorBoundary";
import OdteContractChart from "@/components/OdteContractChart";
import { etTimeLabel } from "@shared/etTime";
import { fullDate } from "@shared/fullDate";
import { strikeText } from "@shared/flowRead";
import { CONTRACT_CHART_EXACT, usdShort, type StoredChartResponse, type StoredContract, type StoredContractsResponse } from "@shared/netPremium";
import { etDate, expiryPassed } from "@shared/exchangeCalendar";
import { PRINT_SIDE_RULE } from "@shared/printSide";
import { volumeAccount } from "@shared/volumeAccount";
import { Chip, PanelFrame, PanelImageButton, usePanelVisible, type PanelProps } from "./panelKit";
import { sameOcc, sameTicker, takeContract, useContractIntent } from "@/lib/contractIntent";
import { ContractChip, useWatched } from "@/components/flow/FlowBits";

const contractName = (c: Pick<StoredContract, "strike" | "side" | "expiry">) => `${strikeText(c.strike)}${c.side} ${fullDate(c.expiry)}`;

/**
 * The picker: the ticker's busiest contracts as a coloured list (the contract chip with its DTE, open interest, premium
 * and the share of contracts at the ask), the chosen one marked. A listbox with arrow keys; `data-value` is the
 * chosen contract (tests read it as they read a select's value).
 */
function ContractPicker({ id, symbol, contracts, chosen, extra, onPick, short }: { id: string; symbol: string; contracts: StoredContract[]; chosen: StoredContract | null; extra: StoredContract | null; onPick: (occ: string) => void; /** On a board: three rows tall, so the chart under it fits the panel. */ short?: boolean }) {
  const watched = useWatched();
  const items = extra ? [extra, ...contracts] : contracts;
  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const i = Math.max(0, items.findIndex((x) => x.occ === chosen?.occ));
    const next = items[Math.min(items.length - 1, Math.max(0, i + (e.key === "ArrowDown" ? 1 : -1)))];
    if (next) onPick(next.occ);
  };
  return (
    <div role="listbox" tabIndex={0} aria-label={`Contract of ${symbol}`} aria-activedescendant={chosen ? `${id}-opt-${chosen.occ}` : undefined} onKeyDown={onKey}
      className={`${short ? "max-h-[112px]" : "max-h-[180px]"} overflow-y-auto rounded-lg border border-border/50 bg-background/40 p-1 focus:outline-none focus-visible:ring-1 focus-visible:ring-foreground/40`}
      data-testid={`${id}-pick`} data-value={chosen?.occ ?? ""} data-word-budget="data">
      {items.map((x) => {
        const on = x.occ === chosen?.occ;
        return (
          <button key={x.occ} type="button" role="option" id={`${id}-opt-${x.occ}`} aria-selected={on} data-value={x.occ} tabIndex={-1} onClick={() => onPick(x.occ)}
            className={`flex min-h-[44px] w-full flex-wrap items-center justify-between gap-x-2 gap-y-0.5 rounded-md px-2 py-1 text-left text-[12px] tabular-nums lg:min-h-[34px] ${on ? "bg-foreground/[0.08]" : "hover:bg-foreground/[0.04]"}`}>
            <span className="flex min-w-0 items-center gap-1.5">
              <ContractChip symbol={symbol} type={x.side} strike={x.strike} expiry={x.expiry} watched={watched} />
              {x === extra && <span className="text-[11px] text-muted-foreground">from a flow row</span>}
            </span>
            <span className="flex shrink-0 items-center gap-3 font-mono text-muted-foreground">
              <span title="open interest at the last read that carried it">OI {x.oi != null ? (x.oi >= 10_000 ? `${(x.oi / 1000).toFixed(1)}K` : x.oi.toLocaleString("en-US")) : "n/a"}</span>
              <span className="text-foreground">{usdShort(x.premium)}</span>
              <span className="bc-ask-ink" title={`share of ${(x.sided ?? 0).toLocaleString("en-US")} timed contracts whose step sat at the ask`}>{x.askShare != null ? `${Math.round(x.askShare * 100)}% ask` : "ask n/a"}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function ContractChartPanelInner({ ticker, instanceId, size, aiTab = "Chart" }: PanelProps & { aiTab?: string }) {
  const symbol = (ticker || "SPY").toUpperCase();
  const [frameRef, visible] = usePanelVisible<HTMLElement>();
  // One expiry of the record, or the busiest contracts of every expiry (R-C15: the list stopped at the near dates).
  const [expiry, setExpiry] = useState<string | null>(null);
  const list = useQuery<StoredContractsResponse>({
    queryKey: expiry ? ["/api/net-premium/contracts", symbol, expiry] : ["/api/net-premium/contracts", symbol],
    queryFn: async () => (await apiRequest("GET", `/api/net-premium/contracts?symbol=${encodeURIComponent(symbol)}${expiry ? `&expiry=${expiry}` : ""}`)).json(),
    // The list stays up while one expiry is read; never another ticker's contracts.
    placeholderData: (prev) => (prev && prev.symbol.replace(/^\$/, "") === symbol.replace(/^\$/, "") ? prev : undefined),
    refetchInterval: visible ? livePoll(60_000) : false,
    staleTime: 30_000,
    retry: 1,
  });
  const contracts = list.data?.contracts ?? [];
  const [occ, setOcc] = useState<string | null>(null);
  // A contract a flow row asked for (HMDI-4 row menu) that is not in the list: charted from its own latest session.
  const [extra, setExtra] = useState<StoredContract | null>(null);
  // A new ticker (or a list without the chosen contract) starts on its busiest contract.
  useEffect(() => { setOcc(null); setExtra(null); setExpiry(null); }, [symbol]);
  // "Contract chart" from a flow row's menu: this panel shows that contract once its ticker is this panel's.
  const intent = useContractIntent(instanceId);
  useEffect(() => {
    // Once the list has answered (or failed): a contract it does not hold is still charted from its own record.
    if (!intent || !sameTicker(intent.symbol, symbol) || (!list.data && !list.isError)) return;
    const hit = intent.occ ? contracts.find((c) => sameOcc(c.occ, intent.occ)) : contracts.find((c) => c.side === intent.type && c.strike === intent.strike && c.expiry === intent.expiry);
    if (hit) { setExtra(null); setOcc(hit.occ); }
    else if (intent.occ) {
      setExtra({ occ: intent.occ.replace(/\s+/g, ""), expiry: intent.expiry, strike: intent.strike, side: intent.type, volume: 0, baseline: 0, premium: 0, lastStepMs: 0 });
      setOcc(intent.occ.replace(/\s+/g, ""));
    }
    takeContract(instanceId, intent.at);
  }, [intent, symbol, list.data, list.isError, contracts, instanceId]);
  const chosen = useMemo(() => contracts.find((c) => c.occ === occ) ?? (extra && extra.occ === occ ? extra : null) ?? contracts[0] ?? null, [contracts, occ, extra]);
  const isExtra = !!chosen && chosen === extra;
  // The list's session for a listed contract; the contract's own latest session for one asked for from a flow row.
  const day = isExtra ? null : list.data?.day ?? null;
  // The chosen contract's figures for the card and Details (the chart reads the same reply by its own key).
  const chart = useQuery<StoredChartResponse>({
    queryKey: ["/api/net-premium/contract", chosen?.occ ?? "", day, 5 * 60_000],
    queryFn: async () => (await apiRequest("GET", `/api/net-premium/contract?occ=${encodeURIComponent(chosen!.occ)}&bucketMs=${5 * 60_000}${day ? `&day=${day}` : ""}`)).json(),
    enabled: !!chosen,
    refetchInterval: visible ? livePoll(60_000) : false,
    staleTime: 30_000,
    retry: 1,
  });
  const c = chart.data;
  const id = `${instanceId}-contract-chart`;
  // A contract opened from a flow row is drawn from its own record even when the ticker's list was not read.
  const state = isExtra ? c?.state ?? (chart.isError ? "not_read" : "loading") : list.isError ? "not_read" : !list.data ? "loading" : list.data.state === "not_read" ? "not_read" : c?.state ?? "loading";
  const sample = !!list.data?.sample;
  const total = c ? c.atAsk + c.atBid + c.between + c.noQuote : 0;
  const lines: string[] = [];
  if (sample) lines.push("Sample data: made-up contract steps for the demo edition. Not real trades.");
  if (list.isError) lines.push(`Not read: the request to this server failed (${String((list.error as Error)?.message ?? list.error).slice(0, 120)}).`);
  if (list.data?.state === "not_read") lines.push(`Not read: ${list.data.reason ?? "no record"}. Contracts are recorded only while their chain is read.`);
  const expiries = list.data?.expiries ?? [];
  const today = etDate(Date.now());
  if (list.data && list.data.state === "ok" && list.data.day) lines.push(`${list.data.total.toLocaleString("en-US")} ${symbol} contracts in the record for ${fullDate(list.data.day)}${expiry ? ` expiring ${fullDate(expiry)}` : ""}; the list shows the ${contracts.length} with the most premium.`);
  if (expiries.length) lines.push(`Expiries in the record for that session (n=${expiries.length}): ${expiries.map((e) => `${fullDate(e.expiry)} (${e.contracts} contract${e.contracts === 1 ? "" : "s"}${expiryPassed(e.expiry, Date.now()) ? ", expired" : ""})`).join("; ")}. The record holds only the expiries whose chain the server read, and a contract only once it traded 250 contracts that day; a later expiry not listed was not recorded, not absent from the market.`);
  if (list.data?.day && list.data.day < today) lines.push(`The session drawn is ${fullDate(list.data.day)}, the latest one in the record for ${symbol}: its chain has not been recorded in a session since.`);
  lines.push(CONTRACT_CHART_EXACT);
  if (isExtra && chosen) lines.push(`${contractName(chosen)} was opened from a flow row; it is not among the listed contracts, so its own latest session in the record is drawn${c && c.state !== "ok" ? ` (${c.reason ?? "nothing recorded"}; the record keeps a contract once it trades 250 contracts in a day while its chain is read)` : ""}.`);
  if (c && chosen) {
    lines.push(`${contractName(chosen)} (${c.occ}), ${c.day ? fullDate(c.day) : "no session"}: ${c.steps} steps with contracts added; at the ask ${c.atAsk.toLocaleString("en-US")}, at the bid ${c.atBid.toLocaleString("en-US")}, between ${c.between.toLocaleString("en-US")}, no quote ${c.noQuote.toLocaleString("en-US")} contracts.`);
    // The day's account (shared/volumeAccount.ts): its untimed part is capped by the day's running total.
    const account = volumeAccount({ baseline: c.baseline, atAsk: c.atAsk, atBid: c.atBid, between: c.between, noQuote: c.noQuote, dayVolume: c.dayVolume ?? null }, c.firstTs != null ? etTimeLabel(c.firstTs) : null);
    lines.push(`Premium added: ${usdShort(c.premium)}. Before recording: ${account.baseline.toLocaleString("en-US")} contracts (no timing, no side).`);
    lines.push(...account.details);
    lines.push(`Open interest at the last read that carried it: ${c.oi != null ? c.oi.toLocaleString("en-US") : "not read"}. Last price ${c.last != null ? `$${c.last.toFixed(2)}` : "not read"}, quote ${c.bid != null && c.ask != null ? `$${c.bid.toFixed(2)} by $${c.ask.toFixed(2)}` : "not read"}${c.lastTs != null ? `, last step ${etTimeLabel(c.lastTs)}` : ""}.`);
  }
  lines.push("Price line: the last price at each step's last read (one price per five minutes, so the high and low of a step are not known).");
  lines.push(PRINT_SIDE_RULE);
  lines.push("Source: the terminal's own five-minute contract record (contract_vol_5m), built from the Schwab option chains the server reads. A contract is kept once it has traded 250 contracts that day.");

  return (
    <PanelFrame instanceId={instanceId} cardId={id} title="Contract chart" aiTab={`${aiTab} · Contract chart ${symbol}`} state={state} testId={`panel-${id}`} frameRef={frameRef} size={size}
      sub={<span className="font-mono text-[13px] text-muted-foreground" data-word-budget="data">{symbol}</span>}>
      <div className="flex flex-wrap items-center gap-1.5">
        <Chip tone="quiet">estimate</Chip>
        {sample ? <Chip tone="sample" testId={`${id}-state`}>sample data</Chip>
          : state === "not_read" || (isExtra && state === "none") ? <Chip tone="bad" testId={`${id}-state`}>{isExtra ? "not recorded" : "not read"}</Chip>
          : day ? <Chip tone="quiet" testId={`${id}-state`}>{`session ${fullDate(day)}`}</Chip> : null}
      </div>
      {expiries.length > 1 && (
        <div className="hscroll-contain flex items-center gap-1.5 overflow-x-auto pb-0.5" role="group" aria-label={`Expiry of ${symbol} contracts`} data-testid={`${id}-expiries`} data-word-budget="data" data-bc-image-controls="">
          {[null, ...expiries.map((e) => e.expiry)].map((e) => (
            <button key={e ?? "all"} type="button" aria-pressed={expiry === e} onClick={() => { setExpiry(e); setOcc(null); setExtra(null); }} data-testid={`${id}-expiry-${e ?? "all"}`}
              className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-full border px-3 text-[12px] tabular-nums lg:min-h-[30px] ${expiry === e ? "border-foreground/50 bg-foreground/[0.10] text-foreground" : "border-border/50 text-muted-foreground hover:text-foreground"}`}>
              {e ? `${fullDate(e)}${expiryPassed(e, Date.now()) ? " · expired" : ""}` : "Busiest, any expiry"}
            </button>
          ))}
        </div>
      )}
      {state === "not_read" && !isExtra ? (
        <p className="text-[13px] leading-snug text-muted-foreground" data-testid={`${id}-not-read`}>Not read: no {symbol} contract was recorded in the last ten sessions.</p>
      ) : contracts.length || isExtra ? (
        <>
          <ContractPicker id={id} symbol={symbol} contracts={contracts} chosen={chosen} extra={isExtra ? chosen : null} onPick={setOcc} short={!!size} />
          {/* A contract opened from a flow row that the record does not hold, or holds with no step that added
              contracts: said so, the picker kept, no empty chart drawn. */}
          {isExtra && (state === "not_read" || state === "none") ? (
            <p className="text-[13px] leading-snug text-muted-foreground" data-testid={`${id}-not-recorded`}>{state === "none" ? "Not in the record: no five-minute step added contracts for this contract." : "Not in the record: no five-minute steps for this contract in the last ten sessions."}</p>
          ) : chosen && (
            <OdteContractChart key={chosen.occ} embedded idPrefix={instanceId} priceH={size ? Math.max(120, Math.min(260, size.heightPx - (size.cls === "phone" ? 560 : 640) - (expiries.length > 1 ? (size.cls === "phone" ? 54 : 40) : 0))) : undefined}
              source={{ kind: "stored", occ: chosen.occ, day }}
              meta={{ key: chosen.occ, label: `${chosen.strike}${chosen.side} · ${symbol}`, strike: chosen.strike, side: chosen.side === "C" ? "call" : "put", expiry: chosen.expiry,
                last: c?.last ?? null, spot: NaN, bid: c?.bid ?? null, ask: c?.ask ?? null, mid: c?.bid != null && c?.ask != null ? (c.bid + c.ask) / 2 : null,
                volume: chosen.volume + chosen.baseline, openInterest: c?.oi ?? undefined, notional: c?.premium }} />
          )}
          {c && total > 0 && (
            <p className="text-[13px] leading-snug text-muted-foreground" data-testid={`${id}-summary`}>
              premium <span data-word-budget="data">{usdShort(c.premium)}</span> · OI <span data-word-budget="data">{c.oi != null ? c.oi.toLocaleString("en-US") : "not read"}</span>
            </p>
          )}
        </>
      ) : (
        <div className="h-[120px] animate-pulse rounded-md bg-muted/20" aria-hidden="true" />
      )}
      <CardDetails id={id} lines={lines} className="[&>button]:min-h-[44px] lg:[&>button]:min-h-[32px]"
        extra={size ? null : <PanelImageButton title={"Contract chart"} ticker={symbol} panelKey={"contract-chart"} testId={`card-image-${id}`} />}
        ai={{ title: `Contract chart · ${symbol}${chosen ? ` · ${contractName(chosen)}` : ""}`, read: c && chosen ? `${contractName(chosen)}: at the ask ${c.atAsk.toLocaleString("en-US")}, at the bid ${c.atBid.toLocaleString("en-US")}, between ${c.between.toLocaleString("en-US")} contracts; premium ${usdShort(c.premium)} (estimate).` : state === "not_read" ? "not read" : null,
          readAt: c?.lastTs != null ? etTimeLabel(c.lastTs) : null, states: [sample ? "sample data" : state, "estimate"],
          figures: c ? [{ label: "At ask (contracts)", value: c.atAsk.toLocaleString("en-US"), n: c.steps }, { label: "At bid (contracts)", value: c.atBid.toLocaleString("en-US"), n: c.steps }, { label: "Premium added", value: usdShort(c.premium) }, { label: "Open interest", value: c.oi != null ? c.oi.toLocaleString("en-US") : "not read" }] : [] }} />
    </PanelFrame>
  );
}

/** The panel in its own error boundary: a fault in it shows a small error card here and never takes down the tab. */
export default function ContractChartPanel(props: PanelProps & { aiTab?: string }) {
  return <ErrorBoundary compact label="Contract chart"><ContractChartPanelInner {...props} /></ErrorBoundary>;
}
