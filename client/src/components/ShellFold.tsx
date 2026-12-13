/**
 * ShellFold.tsx: on a phone (under 768 px) the three strips above every tab (the market state strip, the
 * trade environment strip and the ticker tape) fold into one tappable line, so board E's heat starts near the
 * top of the screen (owner, 2026-12-12: "fold the strips above the cards into one line on phones").
 *
 * - The line reads the strips' own replies (the same react-query keys, so no second request) and says them in
 *   their own words: the trade environment state, the market state label, the VIX and the read time.
 * - Every honest state stays on the line as a short chip: a state that is not quiet (LOADED, STRIKE, PARTIAL,
 *   UNAVAILABLE), "degraded", a read that failed, the tape's session when it is not live, and quotes not ok.
 * - A tap opens the full strips in place, under the line. Open or closed is remembered on this device.
 * - The strips stay mounted while folded (hidden), so Copy for AI still holds them.
 * - From 768 px up the line is not drawn and the strips are as they were.
 */
import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { stripRead } from "@shared/stripRead";
import { readAtChip } from "@shared/signalsCompact";
import { stockSessionAt } from "@shared/stockSession";
import { useIsDemo } from "@/lib/useEdition";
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

export default function ShellFold({ copy, children }: { copy?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(readOpen);
  // The same keys and timings as RegimeHeadline, TradeEnvironmentStrip and MacroTicker: one request each.
  const regime = useQuery<HeadlineResponse>({ queryKey: ["/api/regime/headline"], refetchInterval: 60_000, staleTime: 30_000 });
  const env = useQuery<TradeEnv>({ queryKey: ["/api/trade-environment"], refetchInterval: 60_000 });
  const tape = useMacroQuery();
  const isDemo = useIsDemo();
  const [session, setSession] = useState(() => stockSessionAt().state);
  useEffect(() => { const id = setInterval(() => setSession(stockSessionAt().state), 30_000); return () => clearInterval(id); }, []);

  const toggle = () => { const next = !open; setOpen(next); writeOpen(next); };

  const parts: string[] = [];
  const chips: Chip[] = [];
  // The trade environment state: a word when quiet, the strip's chip otherwise.
  if (env.data) {
    const quiet = QUIET[env.data.state];
    if (quiet) parts.push(quiet);
    else { const st = STATE_STYLE[env.data.state] ?? STATE_STYLE.UNAVAILABLE; chips.push({ text: st.label, cls: st.chip.replace(/\banimate-pulse\b/, ""), title: STATE_MEANING[env.data.state], testId: "shell-fold-env" }); }
    if (env.data.degraded) chips.push({ text: "degraded", cls: WARN, title: "some drivers are unavailable and score 0: the index is a lower bound", testId: "shell-fold-degraded" });
  } else if (env.isError) chips.push({ text: "environment unavailable", cls: WARN, testId: "shell-fold-env-failed" });
  // The market state: its label, the VIX and the read time.
  if (regime.data) {
    parts.push(stripRead(regime.data.regime, regime.data.inputs).label);
    if (regime.data.inputs.vix != null) parts.push(`VIX ${regime.data.inputs.vix.toFixed(1)}`);
    const at = readAtChip(regime.data.asOf);
    if (at) parts.push(at);
  } else if (regime.isError) chips.push({ text: "regime unavailable", cls: WARN, testId: "shell-fold-regime-failed" });
  else parts.push("loading regime read");
  // The tape: what its own label says when it is not live, and how many rows are not ok.
  if (tape.isError && !tape.data) chips.push({ text: "tape failed", cls: WARN, title: "Tape request failed; no prices to show", testId: "shell-fold-tape" });
  else if (tape.data) {
    if (isDemo) chips.push({ text: "Sample", cls: "border-indigo-400/40 text-indigo-200", title: "The tape's prices are simulated", testId: "shell-fold-tape" });
    else if (tape.isError) chips.push({ text: "tape stale", cls: WARN, title: "The latest tape request failed; these are the last prices received", testId: "shell-fold-tape" });
    else if (tape.data.sessionOpen === false) { const l = NOT_LIVE_LABEL[session]; chips.push({ text: l.charAt(0).toLowerCase() + l.slice(1), cls: PLAIN, title: "Regular stock session closed: stock and ETF rows show their regular-session close", testId: "shell-fold-tape" }); }
    const notOk = tape.data.tape.filter((q) => q.dataState && q.dataState !== "ok").length;
    if (notOk > 0) chips.push({ text: `${notOk} not ok`, cls: WARN, title: `${notOk} tape rows are not ok`, testId: "shell-fold-tape-not-ok" });
  }
  const line = parts.join(" · ");

  return (
    <>
      <div className="flex min-h-[44px] items-stretch gap-1 border-b border-border/60 bc-glass-strip md:hidden" data-testid="shell-fold" data-open={open ? "1" : "0"}>
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-controls="shell-strips"
          title={[line, ...chips.map((c) => c.text)].join(" · ")}
          className="flex min-h-[44px] min-w-0 flex-1 items-center gap-1.5 py-1 pl-3 pr-1 text-left text-[12px]"
          data-testid="shell-fold-toggle"
        >
          {/* Never clipped: on a narrow phone the parts wrap between themselves, each part kept whole. */}
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-foreground/90" data-testid="shell-fold-line">
            {parts.map((p, i) => <span key={p} className="whitespace-nowrap">{p}{i < parts.length - 1 ? " ·" : ""}{" "}</span>)}
            {chips.map((c) => (
              <span key={c.testId + c.text} className={`whitespace-nowrap rounded border px-1.5 py-0.5 font-mono text-[11px] font-semibold leading-tight tracking-wide ${c.cls}`} title={c.title} data-testid={c.testId}>{c.text}</span>
            ))}
          </span>
          <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
        </button>
        {copy ? <div className="flex shrink-0 items-center pr-2">{copy}</div> : null}
      </div>
      {/* The strips themselves: always mounted (Copy for AI reads them); on a phone shown only when opened.
          display: contents keeps them direct children of the page, so the tall-screen sticky strip still sticks. */}
      <div id="shell-strips" className={open ? "contents" : "hidden md:contents"} data-testid="shell-strips">
        {children}
      </div>
    </>
  );
}
