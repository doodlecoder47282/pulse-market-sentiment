import { etDate } from "../shared/exchangeCalendar";
import { monthlyExpirationDay, vixExpirationDay } from "../shared/opexDay";
import { CPI_RELEASES, FED_DECISIONS, JOBS_REPORT } from "../shared/releaseDates";
// server/volCalendar.ts
//
// Volatility event calendar — computes upcoming OPEX, VIX expirations,
// triple witching, FOMC meetings, CPI releases, and NFP dates.
//
// Monthly OPEX and VIX expirations follow the exchange rule and the holiday calendar (shared/opexDay.ts);
// NFP, FOMC and CPI dates are copies of the official schedules (shared/releaseDates.ts).
// Vol calendar is recomputed per request (cheap date math, no external calls).

export type EventType = "monthly_opex" | "vix_exp" | "quad_witching" | "fomc" | "cpi" | "nfp";
export type Importance = "high" | "medium" | "low";

export type EventGateAction =
  | "SUPPRESS_VRP_GATE"
  | "EXPIRE_VILKOV_AT_1330"
  | "ANNOTATE_WHALE_EVENT_DAY";

export interface VolEvent {
  date: string;        // YYYY-MM-DD
  type: EventType;
  label: string;
  daysAway: number;
  importance: Importance;
  expectedMoveBps?: number;          // Londono & Samadi 2025 Table 1
  gateActions?: EventGateAction[];
}

export interface VolCalendarResponse {
  events: VolEvent[];
  asOf: string;
  warnings?: string[];
  // Last hardcoded date in each schedule — used by clients to know when the
  // calendar will go stale. If today > lastFomc / lastCpi, we won't surface
  // events of that type and a warning is emitted.
  bounds: {
    lastFomc: string;
    lastCpi: string;
    fomcStale: boolean;
    cpiStale: boolean;
  };
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
                     "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Whole days from today's date to an event's date, both as calendar dates. (This compared noon UTC on the
 * event's date with local midnight today: on a server whose clock is UTC that is always a half day more, and
 * the half rounded up, so an event today read "1 day away" and every count was one too many.)
 */
export function daysAway(dateStr: string, today: Date): number {
  return Math.round((Date.parse(`${dateStr}T12:00:00Z`) - Date.parse(`${toDateStr(today)}T12:00:00Z`)) / 86400000);
}

function isQuadWitching(year: number, month: number): boolean {
  // March=2, June=5, September=8, December=11 (0-indexed)
  return [2, 5, 8, 11].includes(month);
}

// Fed, CPI and jobs report dates: shared/releaseDates.ts, the desk's one copy, with each source and read date.
const FOMC_DATES = FED_DECISIONS.dates;
const CPI_DATES = CPI_RELEASES.dates;
export const NFP_DATES = JOBS_REPORT.dates;

// ─── Event-day context helper (Papers I+J) ─────────────────────────────────
// Returns the most significant macro event today (by expectedMoveBps), or
// null fields if today is not an event day. Consumed by odteAlertEngine via
// routes.ts and discordScheduler.ts to suppress VRP gate + expire Vilkov tilt.
export function getTodayEventContext(): {
  eventDayKind: string | null;
  eventGateActions: string[];
  expectedMoveBps: number;
} {
  const todayStr = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
  const cal = buildVolCalendar();
  const todayEvents = (cal.events ?? []).filter((e) => e.date === todayStr);
  // Priority by expectedMoveBps (highest = most market-moving); gate threshold = 45
  const sig = todayEvents
    .filter((e) => typeof e.expectedMoveBps === "number" && (e.expectedMoveBps as number) >= 45)
    .sort((a, b) => (b.expectedMoveBps ?? 0) - (a.expectedMoveBps ?? 0))[0];
  if (!sig) return { eventDayKind: null, eventGateActions: [], expectedMoveBps: 0 };
  return {
    eventDayKind: String(sig.type ?? "EVENT").toUpperCase(),
    eventGateActions: (sig.gateActions ?? []) as string[],
    expectedMoveBps: sig.expectedMoveBps ?? 0,
  };
}

export function buildVolCalendar(nowMs: number = Date.now()): VolCalendarResponse {
  // Today in New York, as a Date whose own year, month and day read that date wherever the server runs.
  const [ty, tm, td] = etDate(nowMs).split("-").map(Number);
  const today = new Date(ty, tm - 1, td, 12);
  const todayStr = toDateStr(today);
  const cutoffDate = new Date(today);
  cutoffDate.setDate(cutoffDate.getDate() + 90);
  const cutoffStr = toDateStr(cutoffDate);

  // #7: bounds check — hardcoded FOMC/CPI lists eventually run out.
  // If today is past the last hardcoded date, log + surface a warning so
  // callers know the calendar is stale and the lists need to be refreshed.
  const lastFomc = FOMC_DATES[FOMC_DATES.length - 1];
  const lastCpi = CPI_DATES[CPI_DATES.length - 1];
  const fomcStale = todayStr > lastFomc;
  const cpiStale = todayStr > lastCpi;
  const warnings: string[] = [];
  if (fomcStale) {
    const msg = `FOMC schedule stale: last hardcoded date ${lastFomc} is past today (${todayStr}). Refresh FED_MEETINGS (shared/releaseDates.ts) from the Fed calendar.`;
    warnings.push(msg);
    console.warn(`[volCalendar] ${msg}`);
  }
  if (cpiStale) {
    const msg = `CPI schedule stale: last hardcoded date ${lastCpi} is past today (${todayStr}). Refresh CPI_RELEASES (shared/releaseDates.ts) from the BLS release schedule.`;
    warnings.push(msg);
    console.warn(`[volCalendar] ${msg}`);
  }
  // The 90-day window can reach past the end of a list before today does:
  // say so, so an empty stretch is not read as "no FOMC/CPI in the window".
  if (!fomcStale && cutoffStr > lastFomc) warnings.push(`FOMC schedule ends ${lastFomc}: meetings after that date inside the next 90 days are not listed.`);
  if (!cpiStale && cutoffStr > lastCpi) warnings.push(`CPI schedule ends ${lastCpi}: releases after that date inside the next 90 days are not listed.`);
  const lastNfp = NFP_DATES[NFP_DATES.length - 1];
  if (todayStr > lastNfp) {
    const msg = `Jobs report schedule stale: last listed date ${lastNfp} is past today (${todayStr}). Refresh JOBS_REPORT (shared/releaseDates.ts) from the BLS release schedule.`;
    warnings.push(msg);
    console.warn(`[volCalendar] ${msg}`);
  }
  else if (cutoffStr > lastNfp) warnings.push(`Jobs report schedule ends ${lastNfp}: releases after that date inside the next 90 days are not listed.`);

  const events: VolEvent[] = [];

  // Generate OPEX/VIX for current month + next 7 months
  for (let offset = 0; offset <= 7; offset++) {
    const d = new Date(today.getFullYear(), today.getMonth() + offset, 1);
    const year = d.getFullYear();
    const month = d.getMonth(); // 0-indexed

    // Monthly OPEX: the third Friday, or the trading day before it when that Friday is a holiday (June 17, 2027)
    const monthIso = toDateStr(d);
    const opexStr = monthlyExpirationDay(monthIso);
    if (opexStr >= todayStr && opexStr <= cutoffStr) {
      const isQuad = isQuadWitching(year, month);
      events.push({
        date: opexStr,
        type: isQuad ? "quad_witching" : "monthly_opex",
        label: isQuad
          ? `${MONTH_NAMES[month]} Quad Witching`
          : `${MONTH_NAMES[month]} OPEX`,
        daysAway: daysAway(opexStr, today),
        importance: isQuad ? "high" : "medium",
      });
    }

    // VIX expiration (30 days before next month's third Friday, moved for holidays)
    const vixStr = vixExpirationDay(monthIso);
    if (vixStr >= todayStr && vixStr <= cutoffStr) {
      events.push({
        date: vixStr,
        type: "vix_exp",
        label: `VIX ${MONTH_NAMES[month]} Exp`,
        daysAway: daysAway(vixStr, today),
        importance: "medium",
      });
    }
  }

  // NFP dates (BLS schedule; no rule)
  for (const dateStr of NFP_DATES) {
    if (dateStr >= todayStr && dateStr <= cutoffStr) {
      events.push({
        date: dateStr,
        type: "nfp",
        label: `${MONTH_NAMES[Number(dateStr.slice(5, 7)) - 1]} Jobs Report (NFP)`,
        daysAway: daysAway(dateStr, today),
        importance: "medium",
        expectedMoveBps: 53,
        gateActions: ["SUPPRESS_VRP_GATE", "ANNOTATE_WHALE_EVENT_DAY"],
      });
    }
  }

  // FOMC dates
  for (const dateStr of FOMC_DATES) {
    if (dateStr >= todayStr && dateStr <= cutoffStr) {
      events.push({
        date: dateStr,
        type: "fomc",
        label: "FOMC Decision",
        daysAway: daysAway(dateStr, today),
        importance: "high",
        expectedMoveBps: 49,
        gateActions: ["SUPPRESS_VRP_GATE", "EXPIRE_VILKOV_AT_1330", "ANNOTATE_WHALE_EVENT_DAY"],
      });
    }
  }

  // CPI dates
  for (const dateStr of CPI_DATES) {
    if (dateStr >= todayStr && dateStr <= cutoffStr) {
      events.push({
        date: dateStr,
        type: "cpi",
        label: "CPI Release",
        daysAway: daysAway(dateStr, today),
        importance: "medium",
        expectedMoveBps: 45,
        gateActions: ["SUPPRESS_VRP_GATE", "ANNOTATE_WHALE_EVENT_DAY"],
      });
    }
  }

  // Deduplicate dates (FOMC can land on OPEX, etc.) — keep highest importance
  const deduped = new Map<string, VolEvent>();
  const importanceOrder: Record<Importance, number> = { high: 3, medium: 2, low: 1 };
  for (const ev of events) {
    const key = `${ev.date}-${ev.type}`;
    const existing = deduped.get(key);
    if (!existing || importanceOrder[ev.importance] > importanceOrder[existing.importance]) {
      deduped.set(key, ev);
    }
  }

  // Sort ascending by date
  const sorted = Array.from(deduped.values()).sort((a, b) => {
    if (a.date < b.date) return -1;
    if (a.date > b.date) return 1;
    return importanceOrder[b.importance] - importanceOrder[a.importance];
  });

  return {
    events: sorted,
    asOf: new Date().toISOString(),
    warnings: warnings.length > 0 ? warnings : undefined,
    bounds: {
      lastFomc,
      lastCpi,
      fomcStale,
      cpiStale,
    },
  };
}
