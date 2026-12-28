// shared/worthALook.ts
//
// One list in place of three on the Whale Flow card (master list S6): the day's largest contracts ("fresh whales"), the
// contracts hit again and again (the cluster scanner) and the ones flagged on an earlier day and still followed. The three
// overlapped: a contract in two of them was two rows and a badge. Here a contract is one row that says why it is listed.
// Pure. It ranks by how many reasons a contract has, then by dollars; it is a reading order, never a score or a forecast.
import { fullDate } from "./fullDate";
import { etDate, isTradingDay, prevTradingDay, sessionOpenMs } from "./exchangeCalendar";

export interface LookWhale { symbol: string; occ: string; type: "C" | "P"; strike: number; expiration: string; premium: number; volume: number; openInterest: number; sentiment: string; spot?: number | null; isNewStrike: boolean; volOiRatio: number; detectedAt?: number | string | null }
export interface LookCluster { key: string; symbol: string; type: "C" | "P"; strike: number; expiration: string; hitCount: number; totalPremium: number; sentiment: string; spot: number | null; fired: boolean }
export interface LookFollow { occ: string; symbol: string; type: string; strike: number; expiration: string; side: string; entry: { mark: number; premium: number; detectedAt: number | string | null }; live: { mark: number; pctChange: number } }

export type LookWhy = "large" | "repeat" | "followed";
export interface LookRow<W extends LookWhale = LookWhale, C extends LookCluster = LookCluster, F extends LookFollow = LookFollow> {
  key: string; symbol: string; type: "C" | "P"; strike: number; expiry: string; spot: number | null;
  /** The larger of the day's dollars the lists carry; for a contract only followed, the dollars when it was flagged. */
  premium: number; premiumDay: "today" | "flagged";
  why: LookWhy[]; lean: string;
  /** "today", or the date of the session the scan read ("Dec 24, 2026"): a weekend's list is the last session's. */
  when: string;
  whale: W | null; cluster: C | null; follow: F | null;
}
export const lookKey = (s: string, t: string, k: number, e: string) => `${s}-${t}-${k}-${e}`;

/** When a contract was flagged, in epoch milliseconds. The server keeps it as a number; an ISO string also reads. Null when
 *  there is no readable time: one bad row must never take the card down. */
export function flagMs(at: number | string | null | undefined): number | null {
  const ms = typeof at === "number" ? at : typeof at === "string" ? Date.parse(at) : NaN;
  return Number.isFinite(ms) && ms > 0 && ms <= 8.64e15 ? ms : null;
}
/** The New York day of that time, or null. */
export function flagDay(at: number | string | null | undefined): string | null {
  const ms = flagMs(at);
  return ms == null ? null : etDate(ms);
}
/** The session a scan's day totals belong to: today from the open, else the last one. */
export function lookSession(nowMs: number): string {
  const d = etDate(nowMs);
  return isTradingDay(d) && nowMs >= (sessionOpenMs(d) ?? 0) ? d : prevTradingDay(d);
}
/** Every contract on any of the three lists, once. `session`: the day the scan's totals are for. */
export function worthALook<W extends LookWhale, C extends LookCluster, F extends LookFollow>(whales: readonly W[], clusters: readonly C[], follows: readonly F[], today: string = etDate(), session: string = isTradingDay(today) ? today : prevTradingDay(today)): Array<LookRow<W, C, F>> {
  const m = new Map<string, LookRow<W, C, F>>(), when = session === today ? "today" : fullDate(session);
  const at = (symbol: string, type: "C" | "P", strike: number, expiry: string, lean: string): LookRow<W, C, F> => {
    const key = lookKey(symbol, type, strike, expiry);
    let r = m.get(key);
    if (!r) { r = { key, symbol, type, strike, expiry, spot: null, premium: 0, premiumDay: "today", why: [], lean, when, whale: null, cluster: null, follow: null }; m.set(key, r); }
    return r;
  };
  for (const w of whales) { const r = at(w.symbol, w.type, w.strike, w.expiration, w.sentiment); if (r.whale) { if (w.premium > r.whale.premium) { r.whale = w; r.premium = Math.max(r.premium, w.premium); } continue; } r.whale = w; r.why.push("large"); r.premium = Math.max(r.premium, w.premium); r.spot = w.spot ?? r.spot; }
  for (const c of clusters) { const r = at(c.symbol, c.type, c.strike, c.expiration, c.sentiment); if (r.cluster) continue; r.cluster = c; r.why.push("repeat"); r.premium = Math.max(r.premium, c.totalPremium); r.spot = r.spot ?? c.spot; }
  for (const f of follows) {
    const r = at(f.symbol, f.type === "P" ? "P" : "C", f.strike, f.expiration, f.side);
    if (r.follow) continue;
    r.follow = f;
    // Flagged today is the "large" row itself, not a second reason; from an earlier day it is one.
    const day = flagDay(f.entry.detectedAt), earlier = day != null && day < session;
    if (earlier || !r.why.length) r.why.push("followed");
    if (!(r.premium > 0)) { r.premium = f.entry.premium; r.premiumDay = "flagged"; }
  }
  return Array.from(m.values()).sort((a, b) => b.why.length - a.why.length || Number(a.premiumDay === "flagged") - Number(b.premiumDay === "flagged") || b.premium - a.premium || (a.key < b.key ? -1 : 1));
}

const flagText = (day: string | null) => day ? `flagged ${fullDate(day)}` : "flag date not read";
/** Why a row is listed, in a few words each. */
export function whyText(r: Pick<LookRow, "why" | "when" | "cluster" | "whale" | "follow">): string[] {
  return r.why.map((w) => w === "large" ? `large ${r.when}`
    : w === "repeat" ? `volume rose ${r.cluster!.hitCount} time${r.cluster!.hitCount === 1 ? "" : "s"}`
    : flagText(flagDay(r.follow!.entry.detectedAt)));
}

/** Rows the list shows before "show all". */
export const LOOK_FACE_ROWS = 8;
/** What the list is, on the card. */
export const LOOK_NOTE = "One row a contract: large that day, volume rising again and again, or flagged earlier. Not a signal.";
/** The one line the list is folded behind (owner, Nov 30, 2026: a list without a good record says its record first). This
 *  list also holds repeat-volume and followed contracts, and no store grades it as one list, so it has no count of its own; the one
 *  count there is comes with whose it was and its date. */
export const LOOK_RECORD = "No record of its own yet. Its large contracts, counted Nov 24, 2026: 1 of 5 ahead after costs.";
/** The same count in full, for Details. */
export const LOOK_EARLIER_COUNT = "An earlier count, on Nov 24, 2026, was of the day's largest contracts alone, all flagged on one day: 5 had closed (n=5) and 1 finished ahead after costs.";
/** The limit of counting repeat volume from chain totals (R-W23). */
export const REPEAT_LIMIT = "Equal sizes traded again and again cannot be seen in chain totals.";
/** The gate in plain words for the card face (the full sentence is in "What the words on this panel mean"). */
export function gateFace(g: { premiumFloor: number; volOiRatio: number; minDte: number; maxDte: number }): string {
  return `Large: $${(g.premiumFloor / 1e6).toFixed(1).replace(/\.0$/, "")}M or more, ${g.volOiRatio} times open interest, ${g.minDte === g.maxDte ? g.minDte : `${g.minDte} to ${g.maxDte}`} day${g.maxDte === 1 ? "" : "s"} to expiry.`;
}
