// What a busy contract's volume did to open interest by the next session. Pure.
//
// Volume says how many contracts changed hands. It does not say whether those trades opened positions
// or closed them. Open interest, posted the next morning, does: it is the count of contracts still open.
//
//   open interest rose by X   at least X of the contracts traded were new positions (the rise is net:
//                             some trades may also have closed positions, so the true number opened is
//                             X or more)
//   open interest fell by X   at least X were positions being closed
//   it barely moved           the trading mostly turned over within the day, or opening and closing
//                             offset each other; the two cannot be told apart from these figures
//
// What this never says: who traded, whether the opener bought or sold, or why. A rise in open interest
// on a call is as consistent with someone selling calls as with someone buying them.

import { fullDate } from "./fullDate";

/** A change this share of the volume or more, either way, is called opened or closed; under it, turned over. */
export const FOLLOW_SHARE = 0.25;
export const FOLLOW_MAX_ROWS = 12;

export interface OiNextRow { expiry: string; strike: number; side: "C" | "P"; prevDay: string; prevVol: number; prevOi: number | null; oi: number }

export type FollowKind = "opened" | "closed" | "turned_over" | "unknown";

export interface FollowLine {
  expiry: string; strike: number; side: "C" | "P";
  volume: number; oiBefore: number | null; oiAfter: number;
  /** oiAfter - oiBefore; null when the earlier figure is not known. */
  change: number | null;
  kind: FollowKind;
  text: string;
}

export interface FollowThrough {
  /** The busy session, and the session the open interest was read in. */
  busyDay: string | null; readDay: string | null;
  lines: FollowLine[];
  counts: Record<FollowKind, number>;
  /** Contracts read in all (the list shows the busiest FOLLOW_MAX_ROWS). */
  n: number;
  summary: string;
  note: string;
}

const int = (v: number) => Math.round(v).toLocaleString("en-US");
const strikeText = (k: number) => `$${Number.isInteger(k) ? k.toFixed(0) : k.toFixed(2).replace(/0$/, "")}`;

export function followKind(volume: number, change: number | null): FollowKind {
  if (change == null || !(volume > 0)) return "unknown";
  if (change >= FOLLOW_SHARE * volume) return "opened";
  if (change <= -FOLLOW_SHARE * volume) return "closed";
  return "turned_over";
}

export function followLine(name: string, r: OiNextRow): FollowLine {
  const change = r.prevOi == null ? null : r.oi - r.prevOi;
  const kind = followKind(r.prevVol, change);
  const what = `${name} ${fullDate(r.expiry)} ${strikeText(r.strike)} ${r.side === "C" ? "call" : "put"}`;
  const traded = `${int(r.prevVol)} traded on ${fullDate(r.prevDay)}`;
  const text = change == null
    ? `${what}: ${traded}; open interest is now ${int(r.oi)}, and the figure before is not known, so what the volume did cannot be read. It may be a strike with no open interest before that day, in which case all of the ${int(r.oi)} now open are new positions.`
    : kind === "opened" ? `${what}: ${traded}; open interest went from ${int(r.prevOi!)} to ${int(r.oi)} (+${int(change)}): at least ${int(Math.min(change, r.prevVol))} of those contracts were new positions.`
    : kind === "closed" ? `${what}: ${traded}; open interest went from ${int(r.prevOi!)} to ${int(r.oi)} (-${int(-change)}): at least ${int(Math.min(-change, r.prevVol))} were positions being closed.`
    : `${what}: ${traded}; open interest went from ${int(r.prevOi!)} to ${int(r.oi)} (${change >= 0 ? "+" : "-"}${int(Math.abs(change))}): it mostly turned over within the day, or opening and closing offset.`;
  return { expiry: r.expiry, strike: r.strike, side: r.side, volume: r.prevVol, oiBefore: r.prevOi, oiAfter: r.oi, change, kind, text };
}

/** `rows`: one read session's rows for one symbol. `readDay`: that session (YYYY-MM-DD). */
export function followThrough(name: string, rows: readonly OiNextRow[], readDay: string | null): FollowThrough {
  const note = "Open interest is the exchange's count of contracts still open, posted the morning after. It says whether volume opened or closed positions; contracts exercised or assigned count as closed. It does not say who traded, whether the opener bought or sold, or why, so a rise is not bullish or bearish by itself.";
  const counts: Record<FollowKind, number> = { opened: 0, closed: 0, turned_over: 0, unknown: 0 };
  if (!rows.length) return { busyDay: null, readDay, lines: [], counts, n: 0, note, summary: `No next-morning open interest has been read for ${name}'s busy contracts yet. It is read in the first session after a contract trades at least 1,000.` };
  // One busy session per read: the latest one, if the rows ever hold more than one.
  const busyDay = rows.reduce((d, r) => (r.prevDay > d ? r.prevDay : d), rows[0].prevDay);
  const all = rows.filter((r) => r.prevDay === busyDay).map((r) => followLine(name, r));
  for (const l of all) counts[l.kind]++;
  const lines = [...all].sort((a, b) => b.volume - a.volume).slice(0, FOLLOW_MAX_ROWS);
  const known = all.length - counts.unknown;
  const summary = known === 0
    ? `Of ${name}'s ${all.length} busiest contracts on ${fullDate(busyDay)}, none had an earlier open interest figure to compare with.`
    : `Of ${name}'s ${all.length} busiest contracts on ${fullDate(busyDay)}, read again on ${readDay ? fullDate(readDay) : "the next session"}: ${counts.opened} added to open interest by at least a quarter of their volume, ${counts.closed} cut it by at least a quarter, ${counts.turned_over} changed it by less${counts.unknown ? `, ${counts.unknown} had no earlier figure to compare` : ""}.`;
  return { busyDay, readDay, lines, counts, n: all.length, summary, note };
}
