/**
 * ShellFold.tsx: the three strips above every tab (the market state strip, the trade environment strip and the
 * ticker tape) fold into one tappable line, so the tab starts near the top of the screen (owner, 2026-12-12: "fold
 * the strips above the cards into one line on phones"). From December 28, 2026 the same line stands above every tab
 * at every width (master list X10, less page furniture: the strips held about 120 px on a desktop; and V14, one shared
 * header strip: the price, the state and the time of the read in the same place on every tab).
 *
 * - The line reads the strips' own replies (the same react-query keys, so no second request) and says them in
 *   their own words: the trade environment state, the market state label, the VIX and the read time.
 * - Every honest state stays on the line as a short chip: a state that is not quiet (LOADED, STRIKE, PARTIAL,
 *   UNAVAILABLE), "degraded", a read that failed, the tape's session when it is not live, and quotes not ok.
 * - A tap opens the full strips in place, under the line. Open or closed is remembered on this device.
 * - The strips stay mounted while folded (hidden), so Copy for AI still holds them.
 * - The price is in the header from 1024 px and from 640 to 767 px (LiveQuoteStrip). At the other widths the header has
 *   no room for it, so under 640 px and from 768 to 1023 px the line leads with SPY's price from the tape's own reply (its
 *   change too, from 768 px). Never both: the two come from different reads and could differ by a tick.
 * - The line has its own error guard: if it fails, it is dropped and the strips are shown open at every width,
 *   so a fault in the line never takes the strips down with it.
 */
import { Component, useEffect, useState, type ErrorInfo, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { marketStateFace } from "@shared/stripRead";
import { readAtChip } from "@shared/signalsCompact";
import { stockSessionAt } from "@shared/stockSession";
import { useIsDemo } from "@/lib/useEdition";
import { asOfText } from "@/lib/asOf";
import { useMacroQuery, NOT_LIVE_LABEL } from "@/components/MacroCarousel";
import { STATE_STYLE, STATE_MEANING, type TradeEnv } from "@/components/TradeEnvironmentStrip";
import type { HeadlineResponse } from "@/components/RegimeHeadline";

const KEY = "batcave:shell-fold";
const readOpen = (): boolean => { try { return window.localStorage.getItem(KEY) === "1"; } catch { return false; } };
const writeOpen = (v: boolean) => { try { window.localStorage.setItem(KEY, v ? "1" : "0"); } catch { /* per-device convenience only */ } };

// The quiet states read as words on the line; the rest are chips in the strip's own colours.
const QUIET: Partial<Record<TradeEnv["state"], string>> = { NORMAL: "Normal", CHOP: "Chop", STAND_DOWN: "Stand down" };
const WARN = "border-amber-500/50 text-amber-300";
const PLAIN = "border-border/60 text-muted-foreground";

type Chip = { text: string; cls: string; title?: string; testId: string };

/** The line's own guard: on a fault the line is dropped and the parent shows the strips as they were. */
class FoldGuard extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error("[ShellFold]", error, info.componentStack); this.props.onFail(); }
  render() { return this.state.failed ? null : this.props.children; }
}

export default function ShellFold({ copy, children }: { copy?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(readOpen);
  const [failed, setFailed] = useState(false);
  const toggle = () => { const next = !open; setOpen(next); writeOpen(next); };
  return (
    <>
      <FoldGuard onFail={() => setFailed(true)}>
        <FoldLine open={open} onToggle={toggle} copy={copy} />
      </FoldGuard>
      {/* The strips themselves: always mounted (Copy for AI reads them); shown only when opened, or when the
          line failed. display: contents keeps them direct children of the page, so the tall-screen sticky strip still sticks. */}
      <div id="shell-strips" className={open || failed ? "contents" : "hidden"} data-testid="shell-strips">
        {children}
      </div>
    </>
  );
}

function FoldLine({ open, onToggle, copy }: { open: boolean; onToggle: () => void; copy?: ReactNode }) {
  // The same keys and timings as RegimeHeadline, TradeEnvironmentStrip and MacroTicker: one request each.
  const regime = useQuery<HeadlineResponse>({ queryKey: ["/api/regime/headline"], refetchInterval: 60_000, staleTime: 30_000 });
  const env = useQuery<TradeEnv>({ queryKey: ["/api/trade-environment"], refetchInterval: 60_000 });
  const tape = useMacroQuery();
  const isDemo = useIsDemo();
  const [session, setSession] = useState(() => stockSessionAt().state);
  useEffect(() => { const id = setInterval(() => setSession(stockSessionAt().state), 30_000); return () => clearInterval(id); }, []);

  const parts: string[] = [];
  const chips: Chip[] = [];
  // The trade environment state: a word when quiet, the strip's chip otherwise.
  // A failed refresh keeps the last reply in the cache: the failure is said first, never the old state as current.
  if (env.isError) chips.push({ text: "environment unavailable", cls: WARN, testId: "shell-fold-env-failed" });
  else if (env.data) {
    const quiet = QUIET[env.data.state];
    if (quiet) parts.push(quiet);
    else { const st = STATE_STYLE[env.data.state] ?? STATE_STYLE.UNAVAILABLE; chips.push({ text: st.label, cls: st.chip.replace(/\banimate-pulse\b/, ""), title: STATE_MEANING[env.data.state], testId: "shell-fold-env" }); }
    if (env.data.degraded) chips.push({ text: "degraded", cls: WARN, title: "some drivers are unavailable and score 0: the index is a lower bound", testId: "shell-fold-degraded" });
  }
  // The market state: its label, the VIX and the read time.
  // The age ("12 s ago") is in the line's title and the opened strip: on a 390 px phone it would wrap the line.
  let age = "", state = "";
  if (regime.isError) chips.push({ text: "regime unavailable", cls: WARN, testId: "shell-fold-regime-failed" });
  else if (regime.data) {
    state = marketStateFace(regime).label;
    parts.push(state);
    if (regime.data.inputs.vix != null) parts.push(`VIX ${regime.data.inputs.vix.toFixed(1)}`);
    const at = readAtChip(regime.data.asOf);
    if (at) parts.push(at);
    else chips.push({ text: "read time unknown", cls: WARN, testId: "shell-fold-read-unknown" });
    age = asOfText(regime.data.asOf);
  } else parts.push("loading regime read");
  // The tape: what its own label says when it is not live, and how many rows are not ok.
  if (tape.isError && !tape.data) chips.push({ text: "tape failed", cls: WARN, title: "Tape request failed; no prices to show", testId: "shell-fold-tape" });
  else if (tape.data) {
    if (isDemo) chips.push({ text: "Sample", cls: "border-indigo-400/40 text-indigo-200", title: "The tape's prices are simulated", testId: "shell-fold-tape" });
    else if (tape.isError) chips.push({ text: "tape stale", cls: WARN, title: "The latest tape request failed; these are the last prices received", testId: "shell-fold-tape" });
    else if (tape.data.sessionOpen === false) { const l = NOT_LIVE_LABEL[session]; chips.push({ text: l.charAt(0).toLowerCase() + l.slice(1), cls: PLAIN, title: "Regular stock session closed: stock and ETF rows show their regular-session close", testId: "shell-fold-tape" }); }
    const notOk = tape.data.tape.filter((q) => q.dataState && q.dataState !== "ok").length;
    if (notOk > 0) chips.push({ text: `${notOk} not ok`, cls: WARN, title: `${notOk} tape rows are not ok`, testId: "shell-fold-tape-not-ok" });
  }
  // The one price every tab shares: the S&P 500 fund's row on the tape, and nothing when that row is not ok or not there.
  const row = tape.data?.tape.find((q) => q.symbol === "SPY" && (!q.dataState || q.dataState === "ok") && q.stale !== true && q.price != null);
  const spy = row && row.price != null ? `SPY ${row.price.toFixed(2)}` : null;
  const spyPct = row?.changePct != null ? ` ${row.changePct >= 0 ? "+" : ""}${row.changePct.toFixed(2)}%` : "";
  const line = parts.join(" · ");

  return (
      <div className="flex min-h-[44px] items-stretch gap-1 border-b border-border/60 bc-glass-strip lg:min-h-[36px]" data-testid="shell-fold" data-open={open ? "1" : "0"}>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls="shell-strips"
          title={[line, ...chips.map((c) => c.text), age && `market state ${age}`].filter(Boolean).join(" · ")}
          className="flex min-h-[44px] min-w-0 flex-1 items-center gap-1.5 py-1 pl-3 pr-3 text-left text-[12px] max-md:pr-1 md:px-6 md:text-[13px] lg:min-h-[36px]"
          data-testid="shell-fold-toggle"
        >
          {/* Never clipped: on a narrow phone the parts wrap between themselves, each part kept whole. */}
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-foreground/90" data-testid="shell-fold-line">
            {/* On a phone the price and the market state share the first line, so the line stays two rows (V14): the environment
                word moves after the state and the change is left to the tape. */}
            {spy && <span className="whitespace-nowrap tabular-nums max-sm:-order-2 max-sm:font-medium sm:hidden md:inline md:font-mono lg:hidden" data-testid="shell-fold-price">{spy}<span className="max-sm:hidden">{spyPct}</span>{" "}·</span>}
            {parts.map((p, i) => <span key={p} className={`whitespace-nowrap${spy && p === state ? " max-sm:-order-1" : ""}`}>{p}{i < parts.length - 1 ? " ·" : ""}{" "}</span>)}
            {chips.map((c) => (
              <span key={c.testId + c.text} className={`whitespace-nowrap rounded border px-1.5 py-0.5 font-mono text-[11px] font-semibold leading-tight tracking-wide ${c.cls}`} title={c.title} data-testid={c.testId}>{c.text}</span>
            ))}
          </span>
          <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
        </button>
        {copy ? <div className="flex shrink-0 items-center pr-2">{copy}</div> : null}
      </div>
  );
}
