import { etTimeLabel } from "../../../shared/etTime";
// client/src/lib/asOf.ts
//
// Pure helpers behind AsOfNote: accepts epoch ms, epoch seconds or an ISO
// string; a missing or unparsable asOf reads "read time unknown", never now.

export function asOfMs(v: number | string | null | undefined): number | null {
  if (v == null) return null;
  if (typeof v === "number") {
    if (!Number.isFinite(v) || v <= 0) return null;
    return v < 1e12 ? v * 1000 : v; // seconds vs ms
  }
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : null;
}

export function asOfText(v: number | string | null | undefined, nowMs: number = Date.now()): string {
  const t = asOfMs(v);
  if (t == null) return "read time unknown";
  const age = Math.max(0, nowMs - t);
  const ago = age < 60_000 ? `${Math.round(age / 1000)} s ago`
    : age < 3600_000 ? `${Math.round(age / 60_000)} min ago`
    : age < 86_400_000 ? `${(age / 3600_000).toFixed(1)} h ago`
    : `${Math.round(age / 86_400_000)} d ago`;
  // Eastern time the normal way ("3:17 AM ET"): it had been the viewer's own time zone with a leading zero.
  return `read ${etTimeLabel(t)} · ${ago}`;
}


const ET_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const ET_MD = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" });

/**
 * The read time and its age in the fewest words, shown on the card (phones have no hover): "4:00 PM ET · 11.7h",
 * with the day when the read is not from today in New York: "4:00 PM ET Dec 7 · 11.7h". A missing or unparsable
 * asOf reads "read time unknown".
 */
export function asOfStampText(v: number | string | null | undefined, nowMs: number = Date.now()): string {
  const t = asOfMs(v);
  if (t == null) return "read time unknown";
  const age = Math.max(0, nowMs - t);
  const short = age < 60_000 ? `${Math.round(age / 1000)}s`
    : age < 3600_000 ? `${Math.round(age / 60_000)}m`
    : age < 86_400_000 ? `${(age / 3600_000).toFixed(1)}h`
    : `${Math.round(age / 86_400_000)}d`;
  const day = ET_DAY.format(new Date(t)) !== ET_DAY.format(new Date(nowMs)) ? ` ${ET_MD.format(new Date(t))}` : "";
  return `${etTimeLabel(t)}${day} · ${short}`;
}
