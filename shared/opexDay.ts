// Is a given exchange day the monthly options expiration? Pure.
//
// Monthly options expire on the third Friday of the month. When the exchange is closed that Friday,
// they expire on the trading day before it. The day is the exchange's (Eastern), never the browser's:
// a user west of New York late in the evening, or east of it early in the morning, is on a different
// calendar day than the market.

import { isTradingDay } from "./exchangeCalendar";

const dayOfWeek = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();
const shift = (iso: string, days: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** The third Friday of `iso`'s month, as YYYY-MM-DD. */
export function thirdFriday(iso: string): string {
  const first = `${iso.slice(0, 8)}01`;
  const toFriday = (5 - dayOfWeek(first) + 7) % 7;
  return shift(first, toFriday + 14);
}

/** The month's expiration day: the third Friday, or the last trading day before it when that Friday is a holiday. */
export function monthlyExpirationDay(iso: string, open: (d: string) => boolean = isTradingDay): string {
  let d = thirdFriday(iso);
  for (let i = 0; i < 5 && !open(d); i++) d = shift(d, -1);
  return d;
}

/**
 * The monthly VIX expiration in `iso`'s month: the Wednesday 30 days before the next month's third Friday. When that
 * Wednesday or that Friday is an exchange holiday, the business day before the Wednesday. Cboe's rule:
 * https://www.cboe.com/tradable_products/vix/vix_options/specifications (read December 27, 2026). Checked on
 * Tuesday, May 19, 2026 (Cboe notice 59779) and Tuesday, May 18, 2027 (Cboe's August 2026 futures expirations file).
 */
export function vixExpirationDay(iso: string, open: (d: string) => boolean = isTradingDay): string {
  const friday = thirdFriday(shift(`${iso.slice(0, 8)}01`, 32));
  let d = shift(friday, -30);
  if (open(d) && open(friday)) return d;
  d = shift(d, -1);
  for (let i = 0; i < 5 && !open(d); i++) d = shift(d, -1);
  return d;
}

export const isMonthlyExpirationDay = (iso: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(iso) && monthlyExpirationDay(iso) === iso;

export interface ExpiryPick { label: string; date: string; tag?: string }

const shortDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const weekday = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });

/**
 * The expirations offered as one-tap picks, from the exchange's day `today` (YYYY-MM-DD): today when it
 * is a trading day, this week's Friday, next week's Friday, and the next monthly expiration. A Friday
 * the exchange is closed is replaced by the trading day before it. One pick per date; a pick that is also the monthly says so.
 */
export function expiryQuickPicks(today: string, open: (d: string) => boolean = isTradingDay): ExpiryPick[] {
  const settle = (d: string) => { for (let i = 0; i < 5 && !open(d); i++) d = shift(d, -1); return d; };
  const out: ExpiryPick[] = [];
  if (open(today)) out.push({ label: "Today (0DTE)", date: today, tag: "0DTE" });
  const friday = shift(today, (5 - dayOfWeek(today) + 7) % 7);
  const thisFri = settle(friday), nextFri = settle(shift(friday, 7));
  // The label names the day the pick really falls on (a Thursday when the Friday is closed) and carries the full date.
  if (thisFri >= today) out.push({ label: `This ${weekday(thisFri)} · ${shortDate(thisFri)}`, date: thisFri });
  out.push({ label: `Next ${weekday(nextFri)} · ${shortDate(nextFri)}`, date: nextFri });
  let monthly = monthlyExpirationDay(today, open);
  if (monthly < today) monthly = monthlyExpirationDay(shift(`${today.slice(0, 8)}01`, 32), open);
  // When the monthly falls on a day already offered, that pick is kept and says it is the monthly too.
  const same = out.find((e) => e.date === monthly);
  if (same) { same.label = `${same.label} · monthly`; same.tag = same.tag ?? "OPEX"; }
  else out.push({ label: `Monthly OPEX · ${shortDate(monthly)}`, date: monthly, tag: "OPEX" });
  const seen = new Set<string>();
  return out.filter((e) => (seen.has(e.date) ? false : (seen.add(e.date), true)));
}
