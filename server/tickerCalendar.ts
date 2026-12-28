// server/tickerCalendar.ts
//
// Per-ticker catalyst calendar. Crosses earnings calendar + econ-week macro
// events with the active ticker so the Outlook card can headline upcoming
// catalysts (next earnings, macro, OPEX) instead of dumping the firehose.
//
// Output is intentionally trimmed: the SINGLE next earnings event (with days-
// out, EPS estimate, timing, IV expected move if available) + up to 3 closest
// macro events in the next 30 days.

import { addDays, etDate } from "../shared/exchangeCalendar";
import { BEA_MONTHLY, lastDate, listsEndedBefore } from "../shared/releaseDates";
import { buildVolCalendar, type EventType } from "./volCalendar";
import { getEarnings, type EarningsRow } from "./earnings";

export type TickerCatalystEarnings = {
  date: string;             // YYYY-MM-DD
  daysOut: number;
  timing: string;           // "BMO" / "AMC" / "DMH" / "UNK"
  timingLabel: string;      // "Before Open" / "After Close" / ...
  fiscalQuarter: string;
  epsForecast: number | null;
  lastYearEps: number | null;
  numEstimates: number | null;
  importance: "HIGH" | "MED" | "LOW";
  isMag7: boolean;
};

export type MacroCatalyst = {
  date: string;             // YYYY-MM-DD
  daysOut: number;
  label: string;            // "CPI", "FOMC", "NFP", etc.
  importance: "HIGH" | "MED" | "LOW";
  category: "macro" | "fed" | "opex" | "earnings_macro";
};

export type TickerCalendarResp = {
  ticker: string;
  asOf: string;
  nextEarnings: TickerCatalystEarnings | null;
  macro: MacroCatalyst[];   // closest 3 in next 30d
  warnings: string[];
};

function daysBetween(fromIso: string, toIso: string): number {
  const a = new Date(fromIso + "T00:00:00Z").getTime();
  const b = new Date(toIso + "T00:00:00Z").getTime();
  return Math.round((b - a) / 86400000);
}

/** Today in New York (the name is kept for its callers; the UTC date is tomorrow's from 7 or 8 PM ET). */
function todayIsoUtc(): string {
  return etDate(Date.now());
}

const VOL_CATEGORY: Partial<Record<EventType, MacroCatalyst["category"]>> = { fomc: "fed", cpi: "macro", nfp: "macro", monthly_opex: "opex", quad_witching: "opex" };

/**
 * The closest three market dates in the next 30 days, from the desk's published lists (server/volCalendar.ts and
 * shared/releaseDates.ts). The table that stood here was typed by hand, ended on July 29, 2026 and had some days wrong
 * (the May jobs report on a Saturday). A list that ends inside the window is named in `warnings`.
 */
export function macroCatalysts(nowMs: number = Date.now()): { macro: MacroCatalyst[]; warnings: string[] } {
  const today = etDate(nowMs);
  const cap = addDays(today, 30);
  const rows: Array<Omit<MacroCatalyst, "daysOut">> = [];
  for (const e of buildVolCalendar(nowMs).events) {
    const category = VOL_CATEGORY[e.type];
    if (category) rows.push({ date: e.date, label: e.label, importance: e.type === "monthly_opex" ? "MED" : "HIGH", category });
  }
  for (const date of BEA_MONTHLY.dates) rows.push({ date, label: "PCE and GDP", importance: "HIGH", category: "macro" });
  return {
    macro: rows.filter((r) => r.date >= today && r.date <= cap)
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
      .slice(0, 3)
      .map((r) => ({ ...r, daysOut: daysBetween(today, r.date) })),
    warnings: listsEndedBefore(cap).map((l) => `${l.name}: dates after ${lastDate(l)} are not known`),
  };
}

export async function buildTickerCalendar(ticker: string): Promise<TickerCalendarResp> {
  const t = ticker.trim().toUpperCase();
  const today = todayIsoUtc();
  const warnings: string[] = [];

  // ── Earnings: pull monthly window, find next entry for this ticker ─────
  // HARD TIMEOUT 8s — Nasdaq API can hang. Better to return null than wedge.
  let nextEarnings: TickerCatalystEarnings | null = null;
  try {
    const cal = await Promise.race([
      getEarnings("monthly"),
      new Promise<never>((_, rej) =>
        setTimeout(() => rej(new Error("earnings timeout 8s")), 8000),
      ),
    ]) as Awaited<ReturnType<typeof getEarnings>>;
    const allRows: EarningsRow[] = [];
    for (const wk of cal.weeks || []) {
      for (const day of wk.days || []) {
        for (const row of day.rows || []) {
          allRows.push(row);
        }
      }
    }
    const matches = allRows
      .filter((r) => r.ticker === t && r.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date));
    if (matches.length > 0) {
      const e = matches[0];
      nextEarnings = {
        date: e.date,
        daysOut: daysBetween(today, e.date),
        timing: e.timing,
        timingLabel: e.timingLabel,
        fiscalQuarter: e.fiscalQuarter,
        epsForecast: e.epsForecast,
        lastYearEps: e.lastYearEps,
        numEstimates: e.numEstimates,
        importance: e.importance,
        isMag7: e.isMag7,
      };
    }
  } catch (e: any) {
    warnings.push(`earnings lookup failed: ${e?.message ?? "unknown"}`);
  }

  const m = macroCatalysts();
  const macro = m.macro;
  warnings.push(...m.warnings);

  return {
    ticker: t,
    asOf: new Date().toISOString(),
    nextEarnings,
    macro,
    warnings,
  };
}
