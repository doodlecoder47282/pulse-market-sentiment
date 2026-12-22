// Insider filings (SEC Form 4) on the Chart tab, for the ticker on the chart (owner, 2026-12-12). Straight alpha:
// the headline read, the read time and state chips on the card; every row, the source, the window, amendments,
// derivative rows and footnotes in its one closed Details and in the tab's Copy for AI text. "Purchase" (code P) and
// "Sale" (code S) are the SEC's code words, the one approved exception to the house words; the other codes are
// named by what they are. Missing prices are n/a, never $0. States stay apart (shared/insiders.ts).
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ExternalLink } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import CardDetails from "@/components/CardDetails";
import { readAtChip, readAtText } from "@shared/signalsCompact";
import { fullDate } from "@shared/fullDate";
import {
  compactUsd, fmtPrice, fmtShares, fullUsd, insiderDetailLines, insiderHeadline, insiderStateChip, planChip, shortRole, tradeLine,
  type InsiderResponse,
} from "@shared/insiders";
import { leftOutChip, notableDetailLines, notableLine, notableTradeLine, type NotableRead } from "@shared/insiderNotable";
import { RULE_LINES, RULES_VERSION } from "@shared/insiderNotableRules";
import { aiStateLine, factLines, summaryShown } from "@shared/insiderSummary";

export function useInsiderFilings(symbol: string, months: 12 | 24) {
  return useQuery<InsiderResponse>({
    queryKey: ["/api/insiders", symbol, months],
    queryFn: async () => (await apiRequest("GET", `/api/insiders?symbol=${encodeURIComponent(symbol)}&months=${months}`)).json(),
    enabled: !!symbol,
    staleTime: 5 * 60_000,
    // A read still running (or an AI summary being written) asks again in a few seconds; a finished one every 15
    // minutes (the list's own cache).
    refetchInterval: (q) => {
      const d = q.state.data as InsiderResponse | undefined;
      return d?.state === "reading" || d?.summary?.ai.state === "writing" ? 3_000 : 15 * 60_000;
    },
    refetchOnWindowFocus: false,
    retry: 1,
  });
}

/** The reply the card draws: the server's, or a "not read" built from a failed request (never folded into "none"). */
export function insiderView(symbol: string, months: 12 | 24, data: InsiderResponse | undefined, error: unknown, loading: boolean): InsiderResponse | null {
  if (data) return data;
  if (loading) return null;
  const msg = error ? String((error as Error)?.message ?? error).replace(/\s+/g, " ").slice(0, 160) : "no reply";
  return {
    symbol, state: "not_read", reason: `the request to this server failed (${msg})`, months, windowStart: "", issuer: null, readAtMs: null,
    filingsInWindow: 0, filingsRead: 0, failed: [], trades: [], derivatives: [], footnotes: [], amendments: [],
    totals: { P: { count: 0, shares: 0, value: null, n: 0, unpriced: 0 }, S: { count: 0, shares: 0, value: null, n: 0, unpriced: 0 } },
    byCode: {}, plan: { sales: 0, checked: 0, unchecked: 0, notStated: 0 }, lastFiled: null,
  };
}

const CHIP = "inline-flex min-h-[24px] items-center rounded border px-1.5 py-0.5 text-[11px]";

/** The notable trades that the chart could not label (no room), by key, as the chart reports them. */
export type DroppedLabels = string[];

/** The rule set, one sentence per named rule (Details and Copy for AI). */
export const ruleLines = (): string[] => [
  `Notable-trade rules, version ${RULES_VERSION}: set by hand, not fitted to data; each threshold is named.`,
  ...RULE_LINES.map((r) => `${r.name} (${r.value}): ${r.text}`),
];

function droppedLine(n: NotableRead | null | undefined, dropped: DroppedLabels | undefined): string | null {
  if (!n || !dropped?.length) return null;
  const by = new Map(n.trades.map((t) => [t.key, t]));
  const names = dropped.map((k) => by.get(k)).filter((t): t is NonNullable<typeof t> => !!t).map((t) => `${t.label.wide} (traded ${fullDate(t.tradeDate)})`);
  return names.length ? `Notable trades: not labelled on the chart for lack of room, listed here instead: ${names.join("; ")}.` : null;
}

export default function InsiderFilingsCard({ symbol, months, onMonths, droppedLabels }: { symbol: string; months: 12 | 24; onMonths: (m: 12 | 24) => void; droppedLabels?: DroppedLabels }) {
  const [summaryOpen, setSummaryOpen] = useState(true);
  const q = useInsiderFilings(symbol, months);
  const r = insiderView(symbol, months, q.data, q.error, q.isLoading);
  const headline = r ? insiderHeadline(r) : "Reading SEC filings";
  const state = r ? insiderStateChip(r) : { text: "reading", tone: "quiet" as const };
  const plan = r && (r.state === "ok" || r.state === "partial") ? planChip(r.plan) : null;
  // Notable trades and the summary: only a read that holds filings (ok, partial) has them.
  const notable = r && (r.state === "ok" || r.state === "partial") ? r.notable ?? null : null;
  const noteLine = notable ? notableLine(notable, months, r?.coverage?.from ?? null) : null;
  const leftOut = notable ? leftOutChip(notable) : null;
  const summary = notable ? r?.summary ?? null : null;
  const shown = summary ? summaryShown(summary) : null;
  const at = r ? readAtChip(r.readAtMs) : "";
  const amended = r?.amendments.filter((a) => a.replaces).length ?? 0;
  const unidentified = r?.amendments.filter((a) => a.unidentified).length ?? 0;
  const states = [state.text, plan, leftOut ? `sales ${leftOut}` : null, amended ? `${amended} amended (4/A)` : null, unidentified ? `${unidentified} amendment original not identified` : null, r?.coverage ? `covers trades from ${fullDate(r.coverage.from)} only` : null, r?.sample ? "sample filings" : null].filter((x): x is string => !!x);
  const notableLines = notable ? [
    ...notableDetailLines(notable, months),
    droppedLine(notable, droppedLabels),
    ...(summary ? [aiStateLine(summary), ...factLines(summary.facts)] : []),
    ...ruleLines(),
  ].filter((x): x is string => !!x) : [];
  const lines = r ? [...notableLines, ...insiderDetailLines(r)] : [];
  const rows = r?.trades ?? [];
  return (
    <section className="space-y-2 rounded-xl border border-border/60 bg-card/40 p-3" data-card="chart-insiders" data-testid="insider-card" data-state={r?.state ?? "loading"}>
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <h3 className="text-sm font-semibold">Insider filings (SEC Form 4)</h3>
        <button
          type="button"
          onClick={() => onMonths(months === 12 ? 24 : 12)}
          aria-pressed={months === 24}
          aria-label={months === 12 ? "Show 24 months" : "Show 12 months"}
          data-testid="insider-months-toggle"
          className="inline-flex min-h-[44px] items-center rounded-lg border border-border/40 px-3 text-[12px] text-muted-foreground transition-colors hover:text-foreground"
        >
          {months === 12 ? "24 months" : "12 months"}
        </button>
      </div>
      <p className="break-words text-[13px] leading-snug text-foreground/90" data-testid="insider-headline">
        {headline}
      </p>
      {noteLine && (
        <p className="break-words text-[13px] leading-snug text-foreground/90" data-testid="insider-notable-line">{noteLine}</p>
      )}
      {/* The summary: its own block with its own word budget (70, tests/ux/phone-layout-scan.mjs Part C4), open by
          default, closable. The AI text shows only after it passed every check; otherwise the fact summary. */}
      {summary && shown && (
        <div
          className="rounded-lg border border-border/40 bg-background/30 px-2.5 pb-2"
          data-card="chart-insiders-summary"
          data-testid="insider-summary"
          data-ai={shown.ai ? "1" : "0"}
          data-ai-state={summary.ai.state}
          data-open={summaryOpen ? "1" : "0"}
        >
          <div className="flex items-center justify-between gap-2">
            <span className={`${CHIP} ${shown.ai ? "border-sky-500/40 text-sky-200" : "border-border/50 text-muted-foreground"}`} data-testid="insider-summary-chip">{shown.chip}</span>
            <button
              type="button"
              onClick={() => setSummaryOpen((o) => !o)}
              data-ws-fold="" aria-expanded={summaryOpen}
              aria-controls="insider-summary-text"
              data-testid="insider-summary-toggle"
              className="inline-flex min-h-[44px] items-center gap-1 px-1 text-[12px] text-muted-foreground transition-colors hover:text-foreground"
            >
              {summaryOpen ? "Hide" : "Show"}
              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${summaryOpen ? "rotate-180" : ""}`} aria-hidden="true" />
            </button>
          </div>
          {summaryOpen && (
            <p id="insider-summary-text" className="break-words text-[13px] leading-snug text-foreground/90" data-testid="insider-summary-text">{shown.text}</p>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5" data-testid="insider-chips">
        {at && <span className="text-[11px] text-muted-foreground" data-testid="insider-read-at">{at}</span>}
        <span className={`${CHIP} ${state.tone === "warn" ? "border-amber-500/40 text-amber-300" : "border-border/50 text-muted-foreground"}`} data-testid="insider-state-chip">{state.text}</span>
        {/* The 10b5-1 row count and the 4/A count are in Details and Copy for AI; the face keeps the notable read's
            "left out" chip (planned and exercise-and-sale sales, with n) within its 40 words. */}
        {leftOut && <span className={`${CHIP} border-border/50 text-muted-foreground`} data-testid="insider-leftout-chip">{leftOut}</span>}
        {r?.sample && <span className={`${CHIP} border-sky-500/40 text-sky-300`} data-testid="insider-sample-chip">sample filings</span>}
      </div>
      <CardDetails
        id="chart-insiders"
        className="[&>button]:min-h-[44px]"
        ai={{
          title: `Insider filings (SEC Form 4) · ${symbol}`, order: 50, read: headline,
          readAt: r && readAtText(r.readAtMs) ? `${readAtText(r.readAtMs)} (when the filings list was read from SEC)` : null,
          states,
          figures: r && (r.state === "ok" || r.state === "partial") ? [
            { label: `Purchases (P), last ${months} months`, value: `${r.totals.P.count} rows, ${fmtShares(r.totals.P.shares)} shares, ${compactUsd(r.totals.P.value)}`, n: r.totals.P.n, tag: "rows with a price" },
            { label: `Sales (S), last ${months} months`, value: `${r.totals.S.count} rows, ${fmtShares(r.totals.S.shares)} shares, ${compactUsd(r.totals.S.value)}`, n: r.totals.S.n, tag: "rows with a price" },
            ...(r.plan.sales ? [{ label: "Sales on filings with the Rule 10b5-1 box checked", value: `${r.plan.checked} of ${r.plan.sales}`, n: r.plan.sales }] : []),
            ...(r.lastFiled ? [{ label: "Last filed", value: fullDate(r.lastFiled) }] : []),
            ...(noteLine ? [{ label: `Notable trades (rule set ${RULES_VERSION})`, value: noteLine.replace(/^Notable: /, ""), n: (notable?.counts.purchases ?? 0) + (notable?.counts.sales ?? 0) }] : []),
          ] : [],
        }}
        aiExtra={[
          ...(summary && shown ? [`${shown.ai ? "AI summary (from the filings, checked against the facts, not advice)" : "Fact summary"}: ${shown.text}`] : []),
          ...(notable?.trades ?? []).map((t) => `Notable: ${notableTradeLine(t)}`),
          ...lines,
          ...rows.map((t) => `Row: ${tradeLine(t)}`),
        ]}
      >
        {/* The notable trades first, then every row, then the rules, the source, window, amendments, derivative rows and footnotes. */}
        {notable && notable.trades.length > 0 && (
          <div className="space-y-1">
            <div className="text-[12px] font-medium text-foreground/90">Notable trades</div>
            <div className="hscroll-contain -mx-1 max-w-full rounded-md border border-border/40" data-testid="insider-notable-box">
              <table className="w-max min-w-full border-collapse text-[12px]" data-testid="insider-notable-table">
                <thead>
                  <tr className="text-left text-[11px] text-muted-foreground">
                    {["Name", "Role", "Traded", "Filed (SEC acceptance)", "Code", "Shares", "Value", "Tags"].map((h) => (
                      <th key={h} className="whitespace-nowrap px-2 py-1.5 font-medium">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {notable.trades.map((t) => (
                    <tr key={t.key} className="border-t border-border/30 align-top" data-testid="insider-notable-row" data-code={t.code}>
                      <td className="min-w-[9rem] px-2 py-1.5 font-medium text-foreground/90">{t.owner}</td>
                      <td className="min-w-[7rem] px-2 py-1.5 text-muted-foreground">{shortRole(t.role)}</td>
                      <td className="whitespace-nowrap px-2 py-1.5 tabular-nums">{fullDate(t.tradeDate)}</td>
                      <td className="whitespace-nowrap px-2 py-1.5 tabular-nums">{t.filed.replace(/^filed /, "")}</td>
                      <td className="whitespace-nowrap px-2 py-1.5">{t.codeLabel} ({t.code})</td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-right font-mono tabular-nums">{fmtShares(t.shares)}</td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-right font-mono tabular-nums" title={fullUsd(t.value)}>{compactUsd(t.value)}</td>
                      <td className="min-w-[12rem] px-2 py-1.5 text-muted-foreground">{t.tags.join(" · ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {rows.length > 0 && (
          <div className="hscroll-contain -mx-1 max-w-full rounded-md border border-border/40" data-testid="insider-table-box">
            <table className="w-max min-w-full border-collapse text-[12px]" data-testid="insider-table">
              <thead>
                <tr className="text-left text-[11px] text-muted-foreground">
                  {["Traded", "Filed", "Name and role", "Code", "Shares", "Price", "Value", "Owned after", "10b5-1", "Filing"].map((h) => (
                    <th key={h} className="whitespace-nowrap px-2 py-1.5 font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => (
                  <tr key={t.key} className="border-t border-border/30 align-top" data-testid="insider-row" data-code={t.code}>
                    <td className="whitespace-nowrap px-2 py-1.5 tabular-nums">{fullDate(t.tradeDate)}</td>
                    <td className="whitespace-nowrap px-2 py-1.5 tabular-nums">{fullDate(t.filedDate)}{t.formType === "4/A" ? <span className="ml-1 rounded border border-border/50 px-1 text-[10px]">4/A</span> : null}</td>
                    <td className="min-w-[11rem] px-2 py-1.5"><div className="font-medium text-foreground/90">{t.owner}</div><div className="text-muted-foreground">{shortRole(t.role)}</div></td>
                    <td className="whitespace-nowrap px-2 py-1.5">{t.codeLabel} ({t.code})</td>
                    <td className="whitespace-nowrap px-2 py-1.5 text-right font-mono tabular-nums">{fmtShares(t.shares)}</td>
                    <td className="whitespace-nowrap px-2 py-1.5 text-right font-mono tabular-nums">{fmtPrice(t.price)}</td>
                    <td className="whitespace-nowrap px-2 py-1.5 text-right font-mono tabular-nums" title={fullUsd(t.value)}>{compactUsd(t.value)}</td>
                    <td className="whitespace-nowrap px-2 py-1.5 text-right font-mono tabular-nums">{fmtShares(t.ownedAfter)}{t.direct === "I" ? <span className="ml-1 font-sans text-muted-foreground">indirect{t.nature ? `: ${t.nature}` : ""}</span> : null}</td>
                    <td className="whitespace-nowrap px-2 py-1.5">{t.plan10b51 === true ? "yes" : t.plan10b51 === false ? "no" : "not stated"}</td>
                    <td className="whitespace-nowrap px-1 py-0">
                      <a href={t.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] min-w-[44px] items-center gap-1 px-1 text-sky-300 underline-offset-2 hover:underline" data-testid="insider-row-link" aria-label={`Filing on sec.gov, ${t.accession}`}>
                        sec.gov <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {lines.length > 0 && (
          <ul className="space-y-1" data-testid="insider-detail-lines">
            {lines.map((l, i) => <li key={i} className="break-words">{l}</li>)}
          </ul>
        )}
      </CardDetails>
    </section>
  );
}
