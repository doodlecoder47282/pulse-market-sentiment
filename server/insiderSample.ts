// server/insiderSample.ts
//
// The sample edition's insider filings (BATCAVE_EDITION=demo): the real reader (server/secEdgar.ts) runs on the
// written fixtures in server/fixtures/sec, with no network, for any stock symbol, labelled as sample filings. The
// fixture dates are moved forward by whole weeks (weekdays stay weekdays) so the rows sit in the last months.
// ETFs, indexes and crypto answer "not a filer" here too. No database or network package is imported.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { etDate } from "../shared/exchangeCalendar";
import { countByCode, planShare, sortRows, totalsFor, tradeTotalsFor, windowStartFor, type InsiderResponse } from "../shared/insiders";
import { createInsiderReader, memoryStore, SecRateLimiter, type FetchLike } from "./secEdgar";

type Months = 12 | 24;

export const FIXTURE_TODAY_MS = Date.parse("2026-12-12T17:00:00Z");
const SAMPLE_CIK = "9999999999";

export function fixtureDir(): string | null {
  const here = typeof __dirname === "string" ? __dirname : null;
  const tries = [path.resolve(process.cwd(), "server/fixtures/sec"), ...(here ? [path.resolve(here, "../server/fixtures/sec"), path.resolve(here, "fixtures/sec")] : [])];
  return tries.find((d) => existsSync(path.join(d, `submissions-CIK${SAMPLE_CIK}.json`))) ?? null;
}

/** A fetch that answers SEC URLs from the fixtures: any symbol maps to the sample issuer. */
export function fixtureFetch(dir: string, symbol: string): FetchLike {
  return async (url) => {
    const u = new URL(url);
    let body: string | null = null;
    if (u.pathname === "/files/company_tickers.json") body = JSON.stringify({ 0: { cik_str: Number(SAMPLE_CIK), ticker: symbol, title: "Sample Issuer Corp" } });
    else if (u.pathname.startsWith("/submissions/")) { const b = path.basename(u.pathname); const f = path.join(dir, /^CIK\d{10}\.json$/.test(b) ? `submissions-${b}` : b); body = existsSync(f) ? readFileSync(f, "utf8") : null; }
    else if (u.pathname.startsWith("/Archives/edgar/data/")) { const f = path.join(dir, path.basename(u.pathname)); body = existsSync(f) ? readFileSync(f, "utf8") : null; }
    return { ok: body != null, status: body != null ? 200 : 404, text: async () => body ?? "" };
  };
}

const shift = (iso: string | null, days: number) => (iso ? new Date(Date.parse(`${iso}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10) : iso);

/** Move a sample reply's dates forward by whole weeks (weekdays stay weekdays) and re-cut it to today's window. */
export function shiftSample(r: InsiderResponse, nowMs: number): InsiderResponse {
  const days = Math.max(0, Math.floor((nowMs - FIXTURE_TODAY_MS) / (7 * 86_400_000)) * 7);
  const windowStart = windowStartFor(etDate(nowMs), r.months);
  const trades = r.trades.map((t) => ({ ...t, tradeDate: shift(t.tradeDate, days)!, filedDate: shift(t.filedDate, days)!, acceptedAt: t.acceptedAt ? `${shift(t.acceptedAt.slice(0, 10), days)}${t.acceptedAt.slice(10)}` : null, amends: t.amends ? { ...t.amends, filedDate: shift(t.amends.filedDate, days) } : null })).filter((t) => t.tradeDate >= windowStart);
  const keep = new Set(trades.map((t) => t.accession));
  return {
    ...r, windowStart, trades: sortRows(trades),
    derivatives: r.derivatives.map((d) => ({ ...d, tradeDate: shift(d.tradeDate, days), filedDate: shift(d.filedDate, days)! })).filter((d) => !d.tradeDate || d.tradeDate >= windowStart),
    footnotes: r.footnotes.filter((f) => keep.has(f.accession)).map((f) => ({ ...f, filedDate: shift(f.filedDate, days)! })),
    amendments: r.amendments.map((a) => ({ ...a, filedDate: shift(a.filedDate, days)!, replacesFiled: shift(a.replacesFiled, days) })).filter((a) => keep.has(a.accession) || a.filedDate >= windowStart),
    totals: { P: totalsFor(trades, "P"), S: totalsFor(trades, "S") }, tradeTotals: { P: tradeTotalsFor(trades, "P"), S: tradeTotalsFor(trades, "S") }, byCode: countByCode(trades), plan: planShare(trades),
    lastFiled: shift(r.lastFiled, days), readAtMs: nowMs, sample: true,
    issuer: r.issuer ? { ...r.issuer, name: `${r.issuer.name}, a sample fixture` } : null,
  };
}

export async function readSample(symbol: string, months: Months, nowMs: number = Date.now()): Promise<InsiderResponse> {
  const dir = fixtureDir();
  const rd = createInsiderReader({
    fetch: dir ? fixtureFetch(dir, symbol) : (async () => ({ ok: false, status: 404, text: async () => "" })),
    contact: () => "Batcave sample edition (fixtures, no network)",
    store: memoryStore(), now: () => FIXTURE_TODAY_MS, limiter: new SecRateLimiter(1000),
  });
  const r = await rd.read(symbol, months);
  if (!dir && r.state === "not_read") return { ...r, reason: "the sample filings (server/fixtures/sec) are not on this server", sample: true };
  return r.state === "ok" || r.state === "partial" || r.state === "none" ? shiftSample(r, nowMs) : { ...r, sample: true };
}
