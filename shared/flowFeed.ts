// shared/flowFeed.ts
// What the put/call strip on the Chart tab says when it has no ratio (master list C6): the feed's own reason, never a guess.
// It used to say "feed offline: no options prints, resumes with live session" whatever had happened. Pure.
export type FlowFeedError = "schwab_required" | "schwab_unavailable" | "schwab_delayed";
export interface FeedTicker { label: string; dataState?: "ok" | "unavailable"; chainError?: string | null; chainReason?: string | null }
export interface FeedState { label: string; reason: string }

const tidy = (s: string) => { const t = s.replace(/\s+/g, " ").trim().replace(/[.;]+$/, ""); return t.length > 140 ? `${t.slice(0, 139)}…` : t; };

/** `requestError`: this server's own reply failed. Null when the feed has a ratio to show. */
export function flowFeedState(x: { indexPcr: number | null; mag7Pcr: number | null; tickers: readonly FeedTicker[] } | null, requestError?: unknown): FeedState | null {
  if (!x) return { label: "not read", reason: `The request to this server failed${requestError ? `: ${tidy(String((requestError as Error)?.message ?? requestError))}` : ""}.` };
  if (x.indexPcr != null || x.mag7Pcr != null) return null;
  const failed = x.tickers.filter((t) => t.dataState === "unavailable");
  if (x.tickers.length && !failed.length) return { label: "no volume yet", reason: "Schwab's chains were read and show no call volume." };
  if (failed.some((t) => t.chainError === "schwab_required")) return { label: "not connected", reason: "Schwab is not connected. Settings connects it." };
  // The reason most tickers gave; the count when some were read.
  const by = new Map<string, number>();
  for (const t of failed) if (t.chainReason) by.set(tidy(t.chainReason), (by.get(tidy(t.chainReason)) ?? 0) + 1);
  const top = Array.from(by.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];
  return { label: "not read", reason: `${top ?? "Schwab returned no chain and gave no reason"}${failed.length < x.tickers.length ? ` (${failed.length} of ${x.tickers.length} tickers)` : ""}.` };
}
