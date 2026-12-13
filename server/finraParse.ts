// server/finraParse.ts
//
// Pure helpers for FINRA's free off-exchange data (server/finraOffExchange.ts): the daily Reg SHO file parser, the
// weekly OTC Transparency summary, and the "no key, nothing called" view. No imports beyond types, so the tests run
// them without a database or the network.
import { finraSymbol, type DarkWeekly } from "../shared/activeFlow";

export interface FinraRow { symbol: string; shortVol: number; shortExemptVol: number; totalVol: number; market: string }

/** Parse one daily file. Header names are matched loosely ("ShortExemptVolume" or "Short Exempt Volume"); rows that do not parse are skipped. Pure. */
export function parseFinraDaily(text: string): { day: string | null; rows: FinraRow[] } {
  const lines = String(text ?? "").split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return { day: null, rows: [] };
  const head = lines[0].split("|").map((h) => h.replace(/\s+/g, "").toLowerCase());
  const at = (n: string) => head.indexOf(n);
  const iDate = at("date"), iSym = at("symbol"), iShort = at("shortvolume"), iEx = at("shortexemptvolume"), iTot = at("totalvolume"), iMkt = at("market");
  if (iSym < 0 || iTot < 0) return { day: null, rows: [] };
  let day: string | null = null;
  const rows: FinraRow[] = [];
  for (const l of lines.slice(1)) {
    const f = l.split("|");
    const sym = (f[iSym] ?? "").trim().toUpperCase();
    const tot = Number(f[iTot]);
    if (!/^[A-Z0-9.\-/]{1,12}$/.test(sym) || !Number.isFinite(tot) || tot < 0) continue;
    if (iDate >= 0 && !day) { const m = /^(\d{4})(\d{2})(\d{2})$/.exec((f[iDate] ?? "").trim()); if (m) day = `${m[1]}-${m[2]}-${m[3]}`; }
    rows.push({ symbol: finraSymbol(sym), shortVol: Number(f[iShort]) || 0, shortExemptVol: iEx >= 0 ? Number(f[iEx]) || 0 : 0, totalVol: Math.round(tot), market: iMkt >= 0 ? (f[iMkt] ?? "").trim() : "" });
  }
  return { day, rows };
}


const num = (x: any) => { const n = Number(x); return Number.isFinite(n) ? n : null; };
/** Pure: the latest week's ATS and non-ATS totals from weeklySummary rows (ATS_W_SMBL and OTC_W_SMBL). */
export function weeklyFromRows(rows: any[]): Omit<DarkWeekly, "state" | "reason"> {
  const week = (r: any) => String(r.weekStartDate ?? r.weekstartdate ?? "").slice(0, 10);
  const type = (r: any) => String(r.summaryTypeCode ?? r.summarytypecode ?? r.summarytype ?? "").replace(/\s+/g, "").toUpperCase();
  const qty = (r: any) => num(r.totalWeeklyShareQuantity ?? r.totalShareQuantitySum ?? r.totalsharequantitysum ?? r.totalweeklysharequantity);
  const ok = rows.filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(week(r)));
  const weekOf = ok.map(week).sort().pop() ?? null;
  if (!weekOf) return { weekOf: null, atsShares: null, otcShares: null, atsShare: null, tier: null };
  const sum = (t: string) => { const xs = ok.filter((r) => week(r) === weekOf && type(r) === t).map(qty).filter((x): x is number => x != null); return xs.length ? xs.reduce((a, b) => a + b, 0) : null; };
  const ats = sum("ATS_W_SMBL"), otc = sum("OTC_W_SMBL");
  const tier = ok.find((r) => week(r) === weekOf)?.tierIdentifier ?? null;
  return { weekOf, atsShares: ats, otcShares: otc, atsShare: ats != null && otc != null && ats + otc > 0 ? ats / (ats + otc) : null, tier: tier ? String(tier) : null };
}


/** The weekly view when the FINRA API key is not set (both FINRA_API_CLIENT_ID and FINRA_API_CLIENT_SECRET are needed): null when it is set. */
export function weeklyNotConnected(env: Record<string, string | undefined>): DarkWeekly | null {
  if (env.FINRA_API_CLIENT_ID && env.FINRA_API_CLIENT_SECRET) return null;
  return { state: "not_connected", reason: "no FINRA API key is set on the server (FINRA_API_CLIENT_ID and FINRA_API_CLIENT_SECRET); nothing was called", weekOf: null, atsShares: null, otcShares: null, atsShare: null, tier: null };
}
