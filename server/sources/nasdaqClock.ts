// server/sources/nasdaqClock.ts
//
// Nasdaq's economic-calendar API (undocumented) sends each row's time in a field named "gmt". Seen live on
// 2026-12-01: fields gmt, country, eventName, actual, consensus, previous, description, and no "time" field,
// so the reader (which looked for "time") gave every one of 108 US rows no clock time.
//
// The name says GMT; whether the values are GMT or Eastern is not documented, and guessing wrong would print
// every release five hours off. So the basis is DECIDED FROM THE DATA each read: releases whose Eastern time
// is fixed and public (jobless claims 8:30 AM, ISM 10:00 AM, payrolls 8:30 AM ...) are looked up in the rows.
// If their values equal the Eastern times, the field is Eastern; if they are ahead by the day's UTC offset,
// it is GMT; if no anchor is found or the anchors disagree, the basis is unknown and no time is printed.
// Pure, no I/O.

export type NasdaqClockBasis = "et" | "gmt" | "unknown";

/** Releases with a fixed, public Eastern release time (minutes after midnight ET). */
const ANCHORS: Array<[RegExp, number]> = [
  [/^initial jobless claims\b/i, 8 * 60 + 30],
  [/^continuing jobless claims\b/i, 8 * 60 + 30],
  [/^ism manufacturing pmi\b/i, 10 * 60],
  [/^ism (services|non-manufacturing) pmi\b/i, 10 * 60],
  [/^non-?farm payrolls\b/i, 8 * 60 + 30],
  [/^unemployment rate\b/i, 8 * 60 + 30],
  [/^jolts job openings\b/i, 10 * 60],
  [/^adp (nonfarm )?employment change\b/i, 8 * 60 + 15],
  [/^(core )?cpi\b|^consumer price index\b/i, 8 * 60 + 30],
  [/^(core )?ppi\b|^producer price index\b/i, 8 * 60 + 30],
  [/^(core )?retail sales\b/i, 8 * 60 + 30],
  [/^fed interest rate decision\b/i, 14 * 60],
  [/^michigan consumer sentiment\b/i, 10 * 60],
  [/^(existing|new) home sales\b/i, 10 * 60],
];

/**
 * "10:00", "9:45", "13:30:00", "03:00 PM" and the time part of "2026-12-01T13:30:00Z" -> minutes after
 * midnight; null for "24H", "All Day", "" and anything else.
 */
export function clockMinutes(raw: string | null | undefined): number | null {
  const text = String(raw ?? "").replace(/&nbsp;|&#160;|\u00a0/g, " ").trim().replace(/^\d{4}-\d{2}-\d{2}[T ]/, "").replace(/(\.\d+)?(Z|[+-]\d{2}:?\d{2})$/i, "");
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*([AP])\.?M\.?)?$/i.exec(text);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  if (m[3]) h = (h % 12) + (m[3].toUpperCase() === "P" ? 12 : 0);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/** Minutes New York is behind UTC on a date: 300 in winter, 240 in summer. */
export function etOffsetMinutes(date: string): number {
  const noon = new Date(`${date}T17:00:00Z`);
  const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", hourCycle: "h23" }).format(noon));
  return (17 - h) * 60;
}

/** A US row, exactly. "Australia", "Russia" and "Belarus" contain "us" and are not; a row with no country is not assumed US. */
export const isUs = (c: string | null | undefined) => /^(US|USA|United States)$/i.test(String(c ?? "").trim());

export interface NasdaqClockRead { basis: NasdaqClockBasis; etVotes: number; gmtVotes: number; otherVotes: number; note: string }

/** Decides the basis of the "gmt" field from the anchor releases in the rows. */
export function nasdaqClockBasis(rows: ReadonlyArray<{ date: string; raw: string; eventName: string; country: string }>): NasdaqClockRead {
  let etVotes = 0, gmtVotes = 0, otherVotes = 0;
  for (const r of rows) {
    if (!isUs(r.country)) continue;
    const got = clockMinutes(r.raw);
    if (got == null) continue;
    const hit = ANCHORS.find(([re]) => re.test(String(r.eventName ?? "").trim()));
    if (!hit) continue;
    const want = hit[1];
    if (got === want) etVotes++;
    else if (got === want + etOffsetMinutes(r.date)) gmtVotes++;
    else otherVotes++;
  }
  const basis: NasdaqClockBasis = etVotes > 0 && gmtVotes === 0 && otherVotes <= etVotes ? "et"
    : gmtVotes > 0 && etVotes === 0 && otherVotes <= gmtVotes ? "gmt" : "unknown";
  const total = etVotes + gmtVotes + otherVotes;
  const note = total === 0 ? "no release with a known time was found to tell whether the calendar's times are Eastern or GMT, so none is printed"
    : basis === "et" ? `times read as Eastern: ${etVotes} of ${total} known releases sit at their Eastern time`
    : basis === "gmt" ? `times read as GMT and converted: ${gmtVotes} of ${total} known releases sit at their GMT time`
    : `times not printed: known releases disagree (${etVotes} at Eastern, ${gmtVotes} at GMT, ${otherVotes} at neither)`;
  return { basis, etVotes, gmtVotes, otherVotes, note };
}

/** One row's time as Eastern "HH:MM", or "" when it has no clock time or the basis is unknown. */
export function nasdaqEtTime(raw: string, date: string, basis: NasdaqClockBasis): string {
  const got = clockMinutes(raw);
  if (got == null || basis === "unknown") return "";
  const et = basis === "et" ? got : got - etOffsetMinutes(date);
  // A GMT time before the offset is the evening before in New York: not a release on this date, so not printed.
  if (et < 0 || et >= 24 * 60) return "";
  return `${String(Math.floor(et / 60)).padStart(2, "0")}:${String(et % 60).padStart(2, "0")}`;
}
