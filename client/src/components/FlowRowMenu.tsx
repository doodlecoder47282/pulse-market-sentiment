// client/src/components/FlowRowMenu.tsx
//
// The row menu on options flow rows (HMDI-4, docs/HMDI_FRAMEWORK.md section 2 "Flow row actions" and section 7):
//   isolate the ticker   on a Workspace board: sets the board ticker; on the fixed tabs: the Chart tab on that ticker,
//                        at its Active Flow section (focusChart);
//   isolate the contract the table this row is in shows that contract only (again: every contract);
//   open on the chart    the Chart tab on that ticker, at its chart;
//   net premium          on a board: a Net premium panel on that ticker (one already there, else one added and pinned);
//                        on the fixed tabs: the Chart tab's Net premium card under the flow cards;
//   contract chart       the same, with the Contract chart showing this row's contract;
//   Copy for AI          this row's text, for the owner's own AI.
// No trade action, ever. A button opens it (44 px under 1024 px); the menu is a list of 44 px items, opened by a tap,
// a click, Enter, Space or the down arrow; arrows, Home and End move in it; Escape or Tab closes it and returns focus
// to the row's button.
// It is drawn over the page (a portal), so a table that scrolls in its own box or a board panel never clips it.
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as RKeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, MoreHorizontal } from "lucide-react";
import { useTickers } from "@/components/TickerContext";
import { copyText, type CopyPath } from "@/components/AiContext";
import { formatAiContext } from "@shared/aiContext";
import { fullDate } from "@shared/fullDate";
import { etDate } from "@shared/exchangeCalendar";
import { etTimeLabel } from "@shared/etTime";
import { tickerSpelling } from "@shared/tickerFlow";
import { requestContract, scrollWhenReady } from "@/lib/contractIntent";
import { requestReveal } from "@/lib/stackReveal";

/** One flow row as the menu needs it. */
export interface FlowRow {
  /** The underlying ticker as the row names it ("SPY", "SPX", "$SPX"). */
  symbol: string;
  occ: string | null;
  type: "C" | "P";
  strike: number;
  /** YYYY-MM-DD */
  expiry: string;
  /** Where the row is ("Active flow alert", "Unusual option activity", "Whale flow"). */
  source: string;
  /** The row in one line, as shown, for Copy for AI. */
  read: string;
  /** When the row's data was read, with its full date ("Dec 11, 2026, 3:55 PM ET"). */
  readAt?: string | null;
  details?: string[];
}

export interface FlowActionHost {
  where: "workspace" | "tab";
  isolateTicker: (symbol: string) => void;
  openChart: (symbol: string) => void;
  openNetPremium: (symbol: string) => void;
  openContractChart: (row: FlowRow) => void;
}

/** What a Workspace board does itself; "open on the Chart tab" stays the menu's own everywhere. */
export type BoardFlowActions = Omit<FlowActionHost, "openChart">;
const HostCtx = createContext<BoardFlowActions | null>(null);
/** A Workspace board gives its own actions to the panels on it (set the board ticker, add or use a panel). */
export function FlowActionsProvider({ host, children }: { host: BoardFlowActions; children: ReactNode }) {
  return <HostCtx.Provider value={host}>{children}</HostCtx.Provider>;
}

/** The Chart tab's places the fixed-tab actions open (its Customize stack, client/src/components/ChartPanel.tsx: the chart
 *  column's frame, the Active Flow card, and the Net premium and Contract chart cards under the One ticker). */
export const CHART_TARGETS = {
  chart: '[data-testid="chart-panel"]',
  flow: '[data-section="chart-active-flow"]',
  netPremium: '[data-testid="panel-desk-premium-net-premium"]',
  contract: '[data-testid="panel-desk-contract-contract-chart"]',
  contractInstance: "desk-contract",
} as const;
/** The Chart tab's Customize card behind each target (its registry key), for when that card is collapsed or hidden. */
export const CHART_TARGET_CARDS = { chart: "chart-price", flow: "chart-active-flow", netPremium: "net-premium", contract: "contract-chart" } as const;
type ChartTarget = keyof typeof CHART_TARGET_CARDS;
/** The target, then the card's place in the stack while it is drawn as its header or its controls. */
export const chartTargetSelectors = (t: ChartTarget): string[] => [CHART_TARGETS[t], `[data-widget="${CHART_TARGET_CARDS[t]}"]:not([hidden])`];
/** Opens a place on the Chart tab: its card is expanded there if collapsed (said so if hidden), then scrolled to. */
function openOnChart(t: ChartTarget): void {
  const targets = chartTargetSelectors(t);
  requestReveal("chart", CHART_TARGET_CARDS[t], targets);
  scrollWhenReady(targets);
}

export function useFlowActionHost(): FlowActionHost {
  const board = useContext(HostCtx);
  const { focusChart } = useTickers();
  const tab = useMemo<FlowActionHost>(() => {
    const go = (s: string) => { const t = tickerSpelling(s); if (t) focusChart(t); return t; };
    return {
      where: "tab",
      isolateTicker: (s) => { if (go(s)) openOnChart("flow"); },
      openChart: (s) => { if (go(s)) openOnChart("chart"); },
      openNetPremium: (s) => { if (go(s)) openOnChart("netPremium"); },
      openContractChart: (r) => {
        const t = go(r.symbol);
        if (!t) return;
        requestContract(CHART_TARGETS.contractInstance, { symbol: t, occ: r.occ, type: r.type, strike: r.strike, expiry: r.expiry });
        openOnChart("contract");
      },
    };
  }, [focusChart]);
  return useMemo(() => (board ? { ...tab, ...board } : tab), [board, tab]);
}

const fmtStrike = (k: number) => (Number.isInteger(k) ? String(k) : k.toFixed(k * 10 === Math.round(k * 10) ? 1 : 2));
/** "600C Dec 18, 2026". */
export const contractName = (r: Pick<FlowRow, "type" | "strike" | "expiry">) => `${fmtStrike(r.strike)}${r.type} ${fullDate(r.expiry)}`;
const displayTicker = (s: string) => s.replace(/^[$^]/, "").toUpperCase();

/** The text "Copy for AI" puts on the clipboard for one row (shared/aiContext.ts formatAiContext, one card). */
export function flowRowAiText(row: FlowRow, tab: string, nowMs = Date.now()): string {
  return formatAiContext({
    tab: `${tab} · one flow row`,
    copiedAt: `${etTimeLabel(nowMs)} on ${fullDate(etDate(nowMs))}`,
    cards: [{
      id: `flow-row-${row.occ ?? contractName(row)}`,
      title: `${row.source} · ${displayTicker(row.symbol)} ${contractName(row)}`,
      read: row.read,
      readAt: row.readAt ?? null,
      details: [
        `Contract: ${displayTicker(row.symbol)} ${row.strike} ${row.type === "C" ? "call" : "put"} expiring ${fullDate(row.expiry)}${row.occ ? ` (${row.occ.replace(/\s+/g, " ")})` : ""}.`,
        ...(row.details ?? []),
      ],
    }],
  });
}

const ITEM = "flex min-h-[44px] w-full items-center rounded px-3 text-left text-[14px] text-foreground outline-none transition hover:bg-muted/40 focus-visible:bg-muted/50 lg:min-h-[36px] lg:text-[13px]";

/**
 * The menu button and its menu. `isolated`: this row's table shows only this contract now; `onIsolate` switches it.
 * `aiTab`: the tab named in the copied text.
 */
export function FlowRowMenu({ row, isolated, onIsolate, aiTab = "Chart", testId }: { row: FlowRow; isolated: boolean; onIsolate: () => void; aiTab?: string; testId?: string }) {
  const host = useFlowActionHost();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<{ text: string; path: CopyPath } | null>(null);
  const [flash, setFlash] = useState<"ok" | "fail" | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const menuId = useId();
  const sym = displayTicker(row.symbol);
  const name = `${sym} ${contractName(row)}`;
  useEffect(() => { if (!flash) return; const t = setTimeout(() => setFlash(null), 3000); return () => clearTimeout(t); }, [flash]);

  const close = useCallback((refocus: boolean) => { setOpen(false); if (refocus) btnRef.current?.focus({ preventScroll: true }); }, []);
  const items: Array<{ key: string; label: string; run: () => void | Promise<void> }> = [
    { key: "isolate-ticker", label: host.where === "workspace" ? `Set board ticker to ${sym}` : `Isolate ${sym} flow (Chart tab)`, run: () => host.isolateTicker(row.symbol) },
    { key: "isolate-contract", label: isolated ? "Show every contract" : `Show only ${contractName(row)}`, run: onIsolate },
    { key: "open-chart", label: `Open ${sym} on the Chart tab`, run: () => host.openChart(row.symbol) },
    { key: "net-premium", label: `Net premium for ${sym}`, run: () => host.openNetPremium(row.symbol) },
    { key: "contract-chart", label: `Contract chart: ${contractName(row)}`, run: () => host.openContractChart(row) },
    {
      key: "copy", label: "Copy for AI (this row)", run: async () => {
        const text = flowRowAiText(row, aiTab);
        const path = await copyText(text);
        setCopied({ text, path });
        setFlash(path !== "none" ? "ok" : "fail");
      },
    },
  ];

  // Placed under the button, or over it when there is no room below; inside the screen with a 16 px gutter. Kept
  // beside the button while the page scrolls (the page scrolls smoothly, so a scroll can still be running when the
  // menu opens) or resizes; closed only once the button has left the screen.
  const place = useCallback(() => {
    const b = btnRef.current?.getBoundingClientRect();
    if (!b) return;
    const vw = window.innerWidth, vh = window.innerHeight;
    if (b.bottom < 0 || b.top > vh) { setOpen(false); return; }
    const width = Math.min(300, vw - 32);
    const h = menuRef.current?.offsetHeight ?? 6 * 44 + 8;
    const left = Math.max(16, Math.min(b.right - width, vw - 16 - width));
    const below = b.bottom + 4;
    const top = below + h <= vh - 8 || b.top - 4 - h < 8 ? below : Math.max(8, b.top - 4 - h);
    setPos((cur) => (cur && cur.top === top && cur.left === left && cur.width === width ? cur : { top, left, width }));
  }, []);
  useLayoutEffect(() => {
    if (!open) return;
    place();
    const raf = requestAnimationFrame(place);
    return () => cancelAnimationFrame(raf);
  }, [open, place]);
  // First item focused on open; a tap or click outside closes it.
  useEffect(() => {
    if (!open) return;
    const first = menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]');
    first?.focus({ preventScroll: true });
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (menuRef.current?.contains(t) || btnRef.current?.contains(t)) return;
      close(false);
    };
    document.addEventListener("pointerdown", onDown, true);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => { document.removeEventListener("pointerdown", onDown, true); window.removeEventListener("scroll", place, true); window.removeEventListener("resize", place); };
  }, [open, close, place]);

  const onMenuKey = (e: RKeyboardEvent) => {
    e.stopPropagation();
    const list = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const i = list.indexOf(document.activeElement as HTMLElement);
    const to = (n: number) => { e.preventDefault(); list[(n + list.length) % list.length]?.focus({ preventScroll: true }); };
    if (e.key === "ArrowDown") to(i + 1);
    else if (e.key === "ArrowUp") to(i - 1);
    else if (e.key === "Home") to(0);
    else if (e.key === "End") to(list.length - 1);
    else if (e.key === "Escape") { e.preventDefault(); close(true); }
    // Tab leaves the menu for the row's button (the menu lives in a portal at the end of the page, so the browser's
    // own next stop would be the page body).
    else if (e.key === "Tab") { e.preventDefault(); close(true); }
  };

  return (
    <span className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} data-testid={testId ?? "flow-row-menu"}>
      <button
        ref={btnRef} type="button" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined}
        aria-label={`Actions for ${name}`} title={`Actions for ${name}`}
        data-testid="flow-row-menu-button" data-occ={row.occ ?? ""} data-ai-copied={copied?.text} data-ai-path={copied?.path}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => { if (e.key === "ArrowDown" && !open) { e.preventDefault(); setOpen(true); } }}
        className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md border transition lg:h-8 lg:w-8 ${open || isolated ? "border-sky-400/60 text-sky-200" : "border-border/50 text-muted-foreground hover:text-foreground"}`}
      >
        {flash === "ok" ? <Check className="h-4 w-4" aria-hidden="true" /> : <MoreHorizontal className="h-4 w-4" aria-hidden="true" />}
      </button>
      {flash && <span role="status" className="whitespace-nowrap text-[12px] text-muted-foreground" data-testid="flow-row-menu-status">{flash === "ok" ? "Copied" : "Copy blocked"}</span>}
      {open && typeof document !== "undefined" && createPortal(
        <div
          ref={menuRef} id={menuId} role="menu" aria-label={`Actions for ${name}`} data-testid="flow-row-menu-list"
          onKeyDown={onMenuKey} onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}
          className="fixed z-[80] space-y-0.5 rounded-lg border border-border/70 bg-background/95 p-1 font-sans shadow-xl backdrop-blur"
          style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999, width: pos?.width ?? 300 }}
        >
          {items.map((it) => (
            <button
              key={it.key} type="button" role="menuitem" tabIndex={-1} className={ITEM} data-testid={`flow-row-action-${it.key}`}
              onClick={async () => { await it.run(); close(it.key === "copy" || it.key === "isolate-contract"); }}
            >
              {it.label}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </span>
  );
}

/** "Showing only 600C Dec 18, 2026" with a 44 px way back, above a table isolated to one contract. */
export function IsolatedNote({ row, onClear, testId }: { row: Pick<FlowRow, "symbol" | "type" | "strike" | "expiry"> | null; onClear: () => void; testId?: string }) {
  if (!row) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-sky-500/40 bg-sky-500/5 px-2 py-1 text-[13px] text-foreground" data-testid={testId ?? "flow-isolated"}>
      <span>Only {displayTicker(row.symbol)} {contractName(row)}</span>
      <button type="button" onClick={onClear} className="inline-flex min-h-[44px] items-center rounded border border-border/60 px-2.5 text-[13px] text-muted-foreground hover:text-foreground lg:min-h-[28px]" data-testid={`${testId ?? "flow-isolated"}-clear`}>
        Show every contract
      </button>
    </div>
  );
}
