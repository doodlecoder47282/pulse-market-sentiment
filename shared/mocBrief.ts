// Two rules for the Trade Desk's play brief (seen live 2026-12-03, a brief generated at 3:48 PM ET).
//
// 1. A target is on the far side of the entry. The brief offered a long from the put wall at 7394 with a
//    first target of "zero-gamma 7392", two points BELOW the entry. Targets are now only the named levels
//    beyond the entry in the trade's direction, nearest first.
// 2. The brief's own invalidation list says "Hard cutoff 3:45 PM ET: no new entries, manage only", and the
//    3:48 brief still printed an entry trigger. From the cutoff to the close the brief says so first.
// 3. (2026-12-07) Targets and spread strikes are held to the move options still price for the time left, and
//    the brief names the time it was read in place of relative phrases.
// 4. (2026-12-07) The enhancers' system prompt and message carry the move still priced and the rule
//    (server/eodEnhancer.ts).
// 5. (2026-12-07, follow-up) A play whose spread cannot fit inside the move still priced is not printed and not saved
//    (spreadGate); the enhancers' text check skips counts ("6,000 contracts") and reads "7.4k" prices.
// 6. (2026-12-07, second follow-up) Both spread strikes sit on the listed strike grid (spreadStrikes), the fit is
//    judged on those strikes and carried with the structure (a credit spread's short strike rounds away from the
//    price, so never through the wall it fades); the text check skips "6,500 0DTE contracts" and "7k".
// Pure, no I/O.
import { etDate, sessionCloseMs } from "./exchangeCalendar";
import { etTime } from "./etTime";

export interface NamedLevel { name: string; price: number }

/** The levels beyond `entry` in the trade's direction (by at least a point), nearest first, at most two; a plain sentence when there is none. */
export function targetsBeyond(entry: number, direction: "long" | "short", levels: readonly NamedLevel[]): string {
  const ok = levels
    .filter((l) => l && Number.isFinite(l.price) && (direction === "long" ? l.price >= entry + 1 : l.price <= entry - 1))
    .sort((a, b) => Math.abs(a.price - entry) - Math.abs(b.price - entry));
  const seen = new Set<number>(), out: string[] = [];
  for (const l of ok) { const k = Math.round(l.price); if (seen.has(k)) continue; seen.add(k); out.push(`${l.name} ${l.price.toFixed(0)}`); if (out.length === 2) break; }
  return out.length ? out.join(" / ") : `no named level ${direction === "long" ? "above" : "below"} the entry: manage by the stop and the time limit`;
}

/** Minutes before the close from which the brief allows no new entry. */
export const NO_NEW_ENTRY_MINUTES = 15;

/** The line that leads the setup once the cutoff has passed in a regular session; null before it, after the close, and on a day with no session. */
export function cutoffLine(nowMs: number): string | null {
  const close = sessionCloseMs(etDate(nowMs));
  if (close == null) return null;
  const left = (close - nowMs) / 60_000;
  if (left < 0 || left > NO_NEW_ENTRY_MINUTES) return null;
  return `- PAST THE CUTOFF: ${Math.max(0, Math.round(left))} minutes to the close. No new entry from this brief; the setup below is for managing a position already open.`;
}

/** The nearest level beyond the entry in the play's direction, as a number; null when none lies beyond. */
export function firstTargetBeyond(entry: number, direction: "long" | "short", levels: ReadonlyArray<{ name: string; price: number }>): number | null {
  const ok = levels.filter((l) => Number.isFinite(l.price) && (direction === "long" ? l.price >= entry + 1 : l.price <= entry - 1)).sort((a, b) => Math.abs(a.price - entry) - Math.abs(b.price - entry));
  return ok.length ? ok[0].price : null;
}

/**
 * The last entry time and the close for the session `nowMs` is in, with the time the brief was read: "Last entry
 * time 3:45 PM Eastern; the session closes at 4:00 PM Eastern. Read at 3:33 PM Eastern, 12 minutes before the
 * last entry time." Read from the session calendar, so an early close says 12:45 PM and 1:00 PM. Null on a day
 * with no session and after the close. Replaces the fixed "enter 2:30-3:00 ET" lines, which were printed at any
 * hour and read as an instruction. No relative phrase ("from now"): the brief stays on the screen after it is built.
 */
export function playWindowLine(nowMs: number): string | null {
  const close = sessionCloseMs(etDate(nowMs));
  if (close == null || nowMs >= close) return null;
  const last = close - NO_NEW_ENTRY_MINUTES * 60_000, left = Math.round((last - nowMs) / 60_000);
  const when = left > 0 ? `${left} ${left === 1 ? "minute" : "minutes"} before the last entry time` : left === 0 ? "at the last entry time" : "after the last entry time";
  return `Last entry time ${etTime(last)} Eastern; the session closes at ${etTime(close)} Eastern. Read at ${etTime(nowMs)} Eastern, ${when}.`;
}

export const LONG_DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long", month: "long", day: "numeric", year: "numeric" });
/** "Read at 3:30 PM Eastern on Monday, December 7, 2026." The brief's first line and the card's build time. */
export function briefReadLine(nowMs: number): string {
  return `Read at ${etTime(nowMs)} Eastern on ${LONG_DAY.format(new Date(nowMs))}. This brief does not update on its own; every level and time in it is as of then.`;
}

// ---- The move still priced: targets and spread strikes (rules 2, review of 2026-12-07) ----
// The time-left gate (shared/mocPlay.ts) checks the level a play is built on. Its target and the far strike of
// its spread were not checked: a FLIP BREAKOUT with the S&P 500 at 7,200, the flip at 7,205 (in reach, 12
// points priced) and the call wall at 7,412 printed "SPX 7200/7412 call debit spread" and "Target: call wall
// 7412". Targets and far strikes are now held to the edge of the move still priced, and a named level past it
// is said with how far past it lies.

export const whole = (n: number) => Math.round(n).toLocaleString("en-US");
export const pts = (n: number) => { const r = Math.round(n); return `${r.toLocaleString("en-US")} ${r === 1 ? "point" : "points"}`; };
export const okNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x > 0;

/** The edge of the move still priced on one side: price + move upward, price - move downward. Null when either is missing. */
export function moveEdge(spot: number, up: boolean, move: number | null | undefined): number | null {
  return okNum(spot) && okNum(move) ? (up ? spot + move : spot - move) : null;
}

/** How far a level lies past the edge of the move still priced, in points; null when inside it or not measured. */
export function pointsPastMove(price: number, spot: number, move: number | null | undefined): number | null {
  if (!okNum(price) || !okNum(spot) || !okNum(move)) return null;
  const over = Math.abs(price - spot) - move;
  return over > 0 ? over : null;
}
/** "200 points past the move still priced". */
export const pastMovePhrase = (over: number) => `${pts(over)} past the move still priced`;
/** "call wall 7,412 lies 200 points past the move still priced"; null when the level is inside the move. */
export function pastMoveText(name: string, price: number, spot: number, move: number | null | undefined): string | null {
  const over = pointsPastMove(price, spot, move);
  return over == null ? null : `${name} ${whole(price)} lies ${pastMovePhrase(over)}`;
}

/**
 * The play's targets held to the move still priced: the named levels beyond `entry` in the play's direction (by
 * at least a point), nearest first, at most two, inside the edge of the move. When a named level lies past the
 * edge it is said with how far past. When none lies inside but one lies past the edge, the target is the edge
 * itself (the target held to the move). When no named level lies beyond the entry at all, there is no target:
 * the edge is never invented on its own (re-review of 2026-12-07). `first` is the number graded. With no move
 * given, the rules 1 behaviour (targetsBeyond, firstTargetBeyond).
 */
export function targetsInMove(entry: number, direction: "long" | "short", levels: readonly NamedLevel[], spot: number, move: number | null | undefined): { text: string; first: number | null } {
  const edge = moveEdge(spot, direction === "long", move);
  if (edge == null) return { text: targetsBeyond(entry, direction, levels), first: firstTargetBeyond(entry, direction, levels) };
  const beyond = levels
    .filter((l) => l && Number.isFinite(l.price) && l.price > 0 && (direction === "long" ? l.price >= entry + 1 : l.price <= entry - 1))
    .sort((a, b) => Math.abs(a.price - entry) - Math.abs(b.price - entry));
  const seen = new Set<number>(), uniq: NamedLevel[] = [];
  for (const l of beyond) { const k = Math.round(l.price); if (!seen.has(k)) { seen.add(k); uniq.push(l); } }
  const inside = uniq.filter((l) => (direction === "long" ? l.price <= edge : l.price >= edge));
  const past = uniq.find((l) => (direction === "long" ? l.price > edge : l.price < edge));
  const pastNote = past ? pastMoveText(past.name, past.price, spot, move) : null;
  if (inside.length) {
    const named = inside.slice(0, 2).map((l) => `${l.name} ${whole(l.price)}`).join(" / ");
    return { text: `${named}${inside.length < 2 && pastNote ? `; ${pastNote}` : ""}`, first: inside[0].price };
  }
  if (!past) return { text: NO_LEVEL_BEYOND, first: null };
  // A named level lies past the edge: the target is held at the edge, rounded toward the price so it stays inside the move.
  const e = direction === "long" ? Math.floor(edge) : Math.ceil(edge);
  if (direction === "long" ? e >= entry + 1 : e <= entry - 1) {
    return { text: `the edge of the move still priced, ${whole(e)} (${pastNote})`, first: e };
  }
  return { text: `no target inside the move still priced (${pastNote})`, first: null };
}

/** Said when no named level lies beyond the entry in the play's direction. */
export const NO_LEVEL_BEYOND = "no named level beyond the entry";

/**
 * A stop as words, with how far past the move still priced it lies when it does: "close above 7,260 (1D EM upper;
 * 52 points past the move still priced)". `what` names the level the stop is at, or null.
 */
export function stopText(side: "above" | "below", price: number, what: string | null, spot: number, move: number | null | undefined): string {
  const over = pointsPastMove(price, spot, move);
  const notes = [what, over != null ? pastMovePhrase(over) : null].filter(Boolean);
  return `close ${side} ${whole(price)}${notes.length ? ` (${notes.join("; ")})` : ""}`;
}

/**
 * A light check on the enhancers' text before it is shown: every price in it (a four-digit number within 20% of
 * the index, so dates and times are left alone, or a "7.4k" / "7.41K" figure) that lies past the move still priced
 * gets a note after the text: "7,412 mentioned above lies 200 points past the move still priced." The text itself
 * is not changed. Unchanged when the move was not read. A number followed by contracts, shares, lots, trades or the
 * word "traded" is a count, not a price, and is skipped: "6,000 contracts at the 7200 strike" checks 7200 only. Before
 * contracts, shares or lots one word may stand between ("6,500 0DTE contracts"), unless that word is strike, call or
 * put ("7,300 calls" names the strike); trades and traded count only directly after the number ("7,260 was traded" is
 * checked). A thousands figure needs its decimal ("7.4k"); a bare "7k" is skipped.
 */
export function flagPastMove(text: string, spot: number, move: number | null | undefined): string {
  if (!text || !okNum(spot) || !okNum(move)) return text;
  const seen = new Map<number, number>();
  for (const m of text.matchAll(PRICE_IN_TEXT)) {
    const p = m[1] != null ? Number(m[1].replace(/,/g, "") + (m[2] ?? "")) : Number(m[3]) * 1000;
    if (!(Math.abs(p - spot) / spot <= 0.2)) continue;
    const over = pointsPastMove(p, spot, move);
    const k = Math.round(p);
    if (over != null && !seen.has(k)) seen.set(k, over);
  }
  if (!seen.size) return text;
  const notes = Array.from(seen.entries()).sort((a, b) => a[0] - b[0]).map(([p, over]) => `- ${whole(p)} mentioned above lies ${pastMovePhrase(over)} (about ${pts(move as number)} by the close).`);
  return `${text.trimEnd()}\n\n**Checked against the move still priced:**\n${notes.join("\n")}`;
}
/**
 * A price in free text: "7,412", "7412", "7395.5" (groups 1 and 2) or "7.4k", "7.41K" (group 3, in thousands; the
 * decimal is required, so "7k" is not read). Not part of a longer number on either side, and not followed by a word
 * that makes it a count: contracts, shares or lots directly or after one other word that is not strike, call or put;
 * trades or traded only directly ("7,260 was traded" and "7,300 level trades" name prices).
 */
const PRICE_IN_TEXT = /(?<![\d.])(?<!\d,)(?:(\d{1,2},\d{3}|\d{4})(\.\d+)?(?!\d)(?!,\d)(?!\.\d)|(\d{1,2}\.\d{1,3})[kK](?![A-Za-z\d]))(?!\s*(?:(?:(?!(?:strikes?|calls?|puts?)\b)[A-Za-z\d][\w-]*\s+)?(?:contracts?|shares?|lots?)|trades?|traded)\b)/gi;

/**
 * The far strike of a spread held to the move still priced. `near` is the strike at the level, `far` the one
 * beyond it. Kept when it is inside the move; otherwise moved in to the last `step` strike inside the edge.
 * Null when no strike beyond `near` fits inside the move (or `near` itself is past it).
 */
export function farStrikeInMove(near: number, far: number, spot: number, move: number | null | undefined, step = 5): number | null {
  const up = far > near, edge = moveEdge(spot, up, move);
  if (edge == null) return far;
  if (up ? near > edge : near < edge) return null;
  if (up ? far <= edge : far >= edge) return far;
  const capped = up ? Math.floor(edge / step) * step : Math.ceil(edge / step) * step;
  return (up ? capped > near : capped < near) ? capped : null;
}

/**
 * A vertical spread's two strikes on the listed strike grid, held to the move still priced (review of 2026-12-07,
 * second follow-up). Seen in review: the call wall at 7,203 printed and saved "SPX 7203/7205 call credit spread", and
 * SPX lists no 7,203 strike. `step` is the listed strike increment (5 points for SPX near the money,
 * server/schwabDataPolicy.ts strikeSpacingFor). How the near strike is rounded depends on the spread:
 *  - debit: toward the price (down for a spread that runs up, up for one that runs down), the side that keeps the
 *    spread inside the move still priced;
 *  - credit: away from the price (a call strike up, a put strike down). The short strike of a credit spread at a wall
 *    is never rounded through the wall the play fades: rounded down, the call wall at 7,203 gave a short 7,200 call,
 *    3 points in the money at its own trigger ("tag of call wall 7203").
 * The far strike is rounded the same way as the near one, at least one step beyond it, then held inside the move
 * (farStrikeInMove). The fit is judged on these rounded strikes: `fits` is false, and `far` null, when no listed
 * pair fits (the call wall at 7,203 with SPX at 7,200 and 8 points priced: 7205/7210 runs past the 7,208 edge, so
 * the play is withheld). When the move was not read the strikes are only rounded.
 */
export interface SpreadStrikes { near: number; far: number | null; fits: boolean; /** The far strike on the grid before it was held inside the move. */ farOnGrid: number }
export function spreadStrikes(kind: "debit" | "credit", near: number, far: number, spot: number, move: number | null | undefined, step = 5): SpreadStrikes {
  const s = Number.isFinite(step) && step > 0 ? step : 5;
  const up = far > near;
  // A hair of slack so 7205 / 5 reads as 1441 and not 1440.9999.
  const down = (x: number) => Math.floor(x / s + 1e-9) * s, upTo = (x: number) => Math.ceil(x / s - 1e-9) * s;
  // A spread that runs up rounds down when it is a debit (toward the price) and up when it is a credit (away from it).
  const r = (x: number) => (up === (kind === "debit") ? down(x) : upTo(x));
  const n = r(near);
  const f = up ? Math.max(r(far), n + s) : Math.min(r(far), n - s);
  const held = farStrikeInMove(n, f, spot, move, s);
  return { near: n, far: held, fits: held != null, farOnGrid: f };
}

/**
 * "SPX 7200/7210 call debit spread (far strike held inside the move still priced; 7,412, the far strike the picker
 * named, lies 200 points past the move still priced)", with whether a listed strike pair fits inside the move. The
 * fit travels with the structure, so a play built on it is gated on the flag, not on the words.
 */
export function verticalSpread(kind: "debit" | "credit", near: number, far: number, side: "call" | "put", spot: number, move: number | null | undefined, step = 5): { text: string; fits: boolean } {
  const k = spreadStrikes(kind, near, far, spot, move, step);
  if (k.far == null) return { text: `no ${side} spread with both strikes inside the move still priced (about ${pts(move as number)})`, fits: false };
  const base = `SPX ${k.near.toFixed(0)}/${k.far.toFixed(0)} ${side} ${kind} spread`;
  if (k.far === k.farOnGrid) return { text: base, fits: true };
  const over = pointsPastMove(far, spot, move);
  return { text: `${base} (far strike held inside the move still priced; ${over != null ? `${whole(far)}, the far strike the picker named, lies ${pastMovePhrase(over)}` : `the picker named ${whole(far)}`})`, fits: true };
}

/** The words of verticalSpread. */
export function spreadInMove(kind: "debit" | "credit", near: number, far: number, side: "call" | "put", spot: number, move: number | null | undefined, step = 5): string {
  return verticalSpread(kind, near, far, side, spot, move, step).text;
}

/** Whether a vertical spread from `near` toward `far` has a listed strike pair inside the move still priced (spreadStrikes). True when the move was not read: the play is withheld then anyway. */
export function spreadFitsMove(kind: "debit" | "credit", near: number, far: number, spot: number, move: number | null | undefined, step = 5): boolean {
  return spreadStrikes(kind, near, far, spot, move, step).fits;
}

/** "No play for the time left: no spread fits inside the move options price for the time left (about 8 points by the close, read at 3:40 PM Eastern)." `readAt` as shared/mocPlay.ts moveReadAt says it. */
export function noSpreadLine(move: number, readAt: string): string {
  return `No play for the time left: no spread fits inside the move options price for the time left (about ${pts(move)} by the close, ${readAt}).`;
}

/**
 * A play that passed the time-left gate, held also to its structure (review of 2026-12-07, follow-up). Seen at
 * 3:40 PM with the call wall at 7,205 and 8 points priced: WALL REJECTION and its FLIP BREAKOUT alternate both read
 * "Structure: no call spread with both strikes inside the move still priced" and still printed a trigger, target,
 * stop and size, and the primary was saved. When the spread does not fit, the play is withheld like any other:
 * not printed, not saved, the enhancers not asked. Unchanged when the gate already withholds or the spread fits.
 */
export function spreadGate<G extends { state: string; line: string; move: number | null }>(gate: G, fits: boolean, readAt: string): G {
  if (gate.state !== "play" || gate.move == null || fits) return gate;
  return { ...gate, state: "no_level", line: noSpreadLine(gate.move, readAt) } as G;
}

/**
 * One derived target's touch figure, said as what it is: a full-day rule of thumb from the walk-forward table
 * (a historical daily touch rate on `wfN` observations, adjusted for today's distance), not a count of the time left and
 * not a count on this desk. A level past the move still priced is marked with how far past.
 */
export function derivedTouchNote(t: { name: string; price: number; adjProb: number; wfTouchRate: number; wfN?: number | null }, spot: number, move: number | null | undefined, dealerLevelsTested: boolean | null = null): string {
  const n = typeof t.wfN === "number" && t.wfN > 0 ? `on ${t.wfN.toLocaleString("en-US")} observations` : "on a count the table did not give";
  const over = pointsPastMove(t.price, spot, move);
  return `about ${Math.round(t.adjProb * 100)}% to be touched within a full day, a rule of thumb (a walk-forward touch rate of ${(t.wfTouchRate * 100).toFixed(0)}% ${n}, adjusted for distance)${dealerLevelsTested === false ? ", measured on volatility-band stand-ins for this level, not on dealer levels" : ""}, not a count for the time left${over != null ? `; ${pastMovePhrase(over)}` : ""}`;
}
