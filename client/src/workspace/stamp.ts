// Read times on Workspace faces: the full date with its year, then the Eastern time ("Dec 13, 2026, 4:54 PM ET").
import { etDate } from "@shared/exchangeCalendar";
import { fullDate } from "@shared/fullDate";
import { etTimeLabel } from "@shared/etTime";

export function fullStamp(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return "";
  return `${fullDate(etDate(ms))}, ${etTimeLabel(ms)}`;
}
