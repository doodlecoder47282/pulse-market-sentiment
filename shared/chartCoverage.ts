// One line for the ticker: which sections of the Chart tab were read for it, which found nothing, and which were not
// read and why (owner review, Dec 20, 2026, R-C11: "some tickers show no active flow or other sections; say why").
// Pure: built from the replies the cards already hold, so it adds no request. A failed read is never shown as "none".
import { darkStateText, whaleStateLine, type ActiveFlowResponse } from "./activeFlow";
import { structuresStateLine } from "./structures";

export type CoverageState = "read" | "none" | "not_read" | "reading";
export interface CoverageChip { key: string; name: string; state: CoverageState; chip: string; reason: string }

const WORD: Record<CoverageState, string> = { read: "read", none: "none", not_read: "not read", reading: "reading" };
const mk = (key: string, name: string, state: CoverageState, reason: string): CoverageChip => ({ key, name, state, chip: `${name}: ${WORD[state]}`, reason });
const FAILED = "the request to this server failed";

export interface CoverageInput {
  symbol: string;
  flow?: ActiveFlowResponse | null; flowFailed?: boolean;
  /** The gamma map's reply (/api/heatmap/thermal): its cells and why there are none. */
  heat?: { cells?: unknown[] | null; reason?: string | null; dataState?: string | null } | null; heatFailed?: boolean;
  /** Unusual-volume areas (/api/volume-areas). */
  areas?: { state: string; reason?: string | null; areas?: unknown[]; sessions?: number } | null; areasFailed?: boolean;
  /** Net premium (/api/net-premium, 1D). */
  premium?: { state: string; reason?: string | null } | null; premiumFailed?: boolean;
}

export function chartCoverage(i: CoverageInput): CoverageChip[] {
  const s = i.symbol.replace(/^\$/, "");
  const out: CoverageChip[] = [];
  const f = i.flow;
  if (i.flowFailed || !f) {
    const st: CoverageState = i.flowFailed ? "not_read" : "reading";
    const why = i.flowFailed ? `Not read: ${FAILED}.` : "Reading.";
    out.push(mk("whales", "Whales", st, why), mk("structures", "Structures", st, why), mk("dark", "Dark pool", st, why));
  } else {
    const w = f.whales, wl = whaleStateLine(f);
    out.push(w.state === "ok" ? mk("whales", "Whales", "read", `${w.alerts.length} live alert${w.alerts.length === 1 ? "" : "s"} and ${w.rows.length} whale${w.rows.length === 1 ? "" : "s"} still open in the last ${f.windowDays} days.`)
      : w.state === "none" ? mk("whales", "Whales", "none", wl.text ?? `No whales on ${s} in the last ${f.windowDays} days.`)
      : w.state === "not_scanned" ? { ...mk("whales", "Whales", "not_read", `Not read: ${s} is not on the whale scan list (the scan covers the indexes and the largest names). Big orders reads every expiry for it instead.`), chip: "Whales: not scanned" }
      : mk("whales", "Whales", "not_read", wl.text ?? `Not read (${w.reason ?? "no reason given"}).`));
    const st = f.structures;
    out.push(st.state === "ok" ? mk("structures", "Structures", "read", `${st.rows.filter((r) => r.face).length} inferred structure${st.rows.filter((r) => r.face).length === 1 ? "" : "s"} from ${st.readsRead.toLocaleString("en-US")} chain reads.`)
      : st.state === "none" ? mk("structures", "Structures", "none", structuresStateLine(st) ?? "None inferred.")
      : mk("structures", "Structures", "not_read", structuresStateLine(st) ?? "Structures not read."));
    const d = f.darkPool;
    out.push(d.state === "ok" || d.state === "lagged" ? mk("dark", "Dark pool", "read", `${d.levels.length} level${d.levels.length === 1 ? "" : "s"} from ${d.daysUsed} sessions of FINRA's daily files${d.state === "lagged" ? `; the newest file is late (${d.reason})` : ""}.`)
      : d.state === "none" ? mk("dark", "Dark pool", "none", darkStateText(f))
      : mk("dark", "Dark pool", "not_read", darkStateText(f)));
  }
  const h = i.heat;
  out.push(i.heatFailed ? mk("gamma", "Gamma map", "not_read", `Not read: ${FAILED}.`)
    : !h ? mk("gamma", "Gamma map", "reading", "Reading.")
    : Array.isArray(h.cells) && h.cells.length > 0 ? mk("gamma", "Gamma map", "read", "Read from the option chain, expiries within 45 days.")
    : mk("gamma", "Gamma map", "not_read", `Not read: ${h.reason ?? (h.dataState === "no_iv" ? "the chain has no usable implied volatility" : "no strike near the price carries open interest in these expiries")}.`));
  const a = i.areas;
  out.push(i.areasFailed ? mk("areas", "Volume areas", "not_read", `Not read: ${FAILED}.`)
    : !a ? mk("areas", "Volume areas", "reading", "Reading.")
    : a.state === "ok" ? ((a.areas?.length ?? 0) > 0 ? mk("areas", "Volume areas", "read", `${a.areas!.length} area${a.areas!.length === 1 ? "" : "s"} from the last ${a.sessions ?? 10} sessions.`) : mk("areas", "Volume areas", "none", `None: no five-minute bar in the last ${a.sessions ?? 10} sessions traded 3 times its usual volume.`))
    : mk("areas", "Volume areas", "not_read", `Not read: ${a.reason ?? "no reason given"}.`));
  const p = i.premium;
  out.push(i.premiumFailed ? mk("premium", "Net premium", "not_read", `Not read: ${FAILED}.`)
    : !p ? mk("premium", "Net premium", "reading", "Reading.")
    : p.state === "ok" ? mk("premium", "Net premium", "read", "Read from the five-minute contract record.")
    : p.state === "none" ? mk("premium", "Net premium", "none", "None: contracts were recorded, but none were added after their first read.")
    : mk("premium", "Net premium", "not_read", `Not read: ${p.reason ?? "no contract record"}. A ticker's contracts are recorded only while its option chain is being read.`));
  return out;
}

/** "NVDA: 4 of 6 sections read." for the strip's lead and Copy for AI. */
export function coverageLead(symbol: string, chips: readonly CoverageChip[]): string {
  const n = chips.filter((c) => c.state === "read").length;
  return `${symbol.replace(/^\$/, "")}: ${n} of ${chips.length} sections read.`;
}
