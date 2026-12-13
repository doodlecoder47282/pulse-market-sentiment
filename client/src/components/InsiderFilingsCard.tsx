// Insider filings (SEC Form 4) on the Chart tab, for the ticker on the chart (owner, 2026-12-12). Straight alpha:
// the headline read, the read time and state chips on the card; every row, the source, the window, amendments,
// derivative rows and footnotes in its one closed Details and in the tab's Copy for AI text. "Purchase" (code P) and
// "Sale" (code S) are the SEC's code words, the one approved exception to the house words; the other codes are
// named by what they are. Missing prices are n/a, never $0. States stay apart (shared/insiders.ts).
import { useQuery } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import CardDetails from "@/components/CardDetails";
import { readAtChip, readAtText } from "@shared/signalsCompact";
import { fullDate } from "@shared/fullDate";
import {
  compactUsd, fmtPrice, fmtShares, fullUsd, insiderDetailLines, insiderHeadline, insiderStateChip, planChip, shortRole, tradeLine,
  type InsiderResponse,
} from "@shared/insiders";

export function useInsiderFilings(symbol: string, months: 12 | 24) {
  return useQuery<InsiderResponse>({
    queryKey: ["/api/insiders", symbol, months],
    queryFn: async () => (await apiRequest("GET", `/api/insiders?symbol=${encodeURIComponent(symbol)}&months=${months}`)).json(),
    enabled: !!symbol,
    staleTime: 5 * 60_000,
    // A read still running asks again in a few seconds; a finished one every 15 minutes (the list's own cache).
    refetchInterval: (q) => ((q.state.data as InsiderResponse | undefined)?.state === "reading" ? 3_000 : 15 * 60_000),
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

export default function InsiderFilingsCard({ symbol, months, onMonths }: { symbol: string; months: 12 | 24; onMonths: (m: 12 | 24) => void }) {
  const q = useInsiderFilings(symbol, months);
  const r = insiderView(symbol, months, q.data, q.error, q.isLoading);
  const headline = r ? insiderHeadline(r) : "Reading SEC filings";
  const state = r ? insiderStateChip(r) : { text: "reading", tone: "quiet" as const };
  const plan = r && (r.state === "ok" || r.state === "partial") ? planChip(r.plan) : null;
  const at = r ? readAtChip(r.readAtMs) : "";
  const amended = r?.amendments.filter((a) => a.replaces).length ?? 0;
  const unidentified = r?.amendments.filter((a) => a.unidentified).length ?? 0;
  const states = [state.text, plan, amended ? `${amended} amended (4/A)` : null, unidentified ? `${unidentified} amendment original not identified` : null, r?.coverage ? `covers trades from ${fullDate(r.coverage.from)} only` : null, r?.sample ? "sample filings" : null].filter((x): x is string => !!x);
  const lines = r ? insiderDetailLines(r) : [];
  const rows = r?.trades ?? [];
  return (
    <section className="space-y-2 rounded-xl border border-border/60 bg-card/40 p-3" data-card="chart-insiders" data-testid="insider-card" data-state={r?.state ?? "loading"}>
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <h3 className="text-sm font-semibold">Insider filings (SEC Form 4)</h3>
        <button
          type="button"
          onClick={() => onMonths(months === 12 ? 24 : 12)}
          aria-pressed={months === 24}
          data-testid="insider-months-toggle"
          className="inline-flex min-h-[44px] items-center rounded-lg border border-border/40 px-3 text-[12px] text-muted-foreground transition-colors hover:text-foreground"
        >
          {months === 12 ? "Show 24 months" : "Show 12 months"}
        </button>
      </div>
      <p className="break-words text-[13px] leading-snug text-foreground/90" data-testid="insider-headline">
        {headline}
      </p>
      <div className="flex flex-wrap items-center gap-1.5" data-testid="insider-chips">
        {at && <span className="text-[11px] text-muted-foreground" data-testid="insider-read-at">{at}</span>}
        <span className={`${CHIP} ${state.tone === "warn" ? "border-amber-500/40 text-amber-300" : "border-border/50 text-muted-foreground"}`} data-testid="insider-state-chip">{state.text}</span>
        {plan && <span className={`${CHIP} border-border/50 text-muted-foreground`} data-testid="insider-plan-chip">{plan}</span>}
        {amended > 0 && <span className={`${CHIP} border-border/50 text-muted-foreground`} data-testid="insider-amended-chip">{amended} amended (4/A)</span>}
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
          ] : [],
        }}
        aiExtra={[...lines, ...rows.map((t) => `Row: ${tradeLine(t)}`)]}
      >
        {/* The rows first (what the card is for), then the source, window, amendments, derivative rows and footnotes. */}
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
