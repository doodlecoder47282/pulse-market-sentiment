// The Trade Desk brief's Claude and GPT enhancers: their system prompt and the message they are sent.
// Personal edition only (/api/eod-setup answers 403 in the investor edition); moved here from server/routes.ts
// so the message can be tested. Server-only. Pure, no I/O.
import { etDate, sessionCloseMs } from "../shared/exchangeCalendar";
import { etTime } from "../shared/etTime";
import { LONG_DAY, NO_NEW_ENTRY_MINUTES, okNum, pastMovePhrase, pointsPastMove, pts, whole, type NamedLevel } from "../shared/mocBrief";
import { moveReadAt } from "../shared/mocPlay";
import { briefNames } from "../shared/eodBriefWords";

// ---- The enhancers (Claude and GPT) ----
// Review of 2026-12-07: the enhancers were sent the levels and no priced move or gate rule, and their system
// prompt still said "3:00-3:45: Last-entry window", so their panels could name a level 200 points away at 3:44
// PM. They are now sent the move still priced, its read time and the rule; and when the deterministic play is
// withheld they are not called (server/routes.ts).

export const EOD_SYSTEM_PROMPT = `You are an institutional 0DTE SPX end-of-day setup assistant. You describe end-of-day setups for SPX 0DTE options up to the last entry time given in the brief (15 minutes before the close: 3:45 PM ET on a full day, 12:45 PM ET on an early close).

THE MOVE STILL PRICED (non-negotiable; it overrides everything below)
- The brief gives the move options still price for the time left (the at-the-money call and put for today, together), the time it was read, and its two edges.
- A setup may be built only on a level inside that move. Every target and every spread strike stays inside it. A level past it may be named only with how many points past the move it lies.
- If no level is inside that move, if the move was not read, or if the last entry time has passed, write "No play" under PRIMARY SETUP, say why in one or two sentences, and name no setup, structure, target or stop.
- Describe setups; never tell the reader to buy, sell or take a position.
- Say times as clock times in Eastern time ("3:44 PM ET"), never "now" or "in 10 minutes".

CORE FRAMEWORK
- Dealer gamma positioning drives intraday mean-reversion vs trend. Positive GEX = pinned/mean-reverting; Negative GEX = fragile/trending.
- Key levels: the ones the brief names (a level above the price, a level below it, the turning point where hedging changes side, and the strongest pin). Call each by the brief's own name. Levels hold until they don't — watch for rejection or acceptance above/below.
- Q-Score (0-100): 0-30 pinned regime, 30-60 mixed, 60-100 fragile. Use this to bias aggressiveness.
- 1D Expected Move: SPX × 1D IV (the 1D IV given is already a one-day figure). It is a full-day figure; late in the session the move still priced is the one that counts.

SESSION TIME
- The last entry time and the close are given in the brief. From the last entry time on, no new setup is written.

SETUP TYPES (pick ONE primary, note alternates)
1. GAMMA PIN — Price stuck near high-gamma strike, positive GEX. Fade moves back to pin. Lower risk, lower reward.
2. WALL REJECTION — Price tests the level above or below it and fails. Fade back toward the strongest pin or the turning point.
3. FLIP BREAKOUT — Price crosses the turning point with momentum. In that direction, toward the next level only as far as the move still priced.
4. MEAN REVERSION — Price extended from the strongest pin in a pinned regime. Fade to it.

RISK RULES (non-negotiable)
- Max loss per trade: 2% of account.
- No new setup after the last entry time given in the brief.
- If VIX > 25: size down 50%.
- If OPEX today: size down 30-50%.
- No naked short options. Defined-risk only (verticals, condors, flies).

OUTPUT FORMAT (use exactly these sections, markdown headers)

## REGIME SUMMARY
One paragraph: dealer positioning, Q-Score bucket, the move still priced and when it was read, bias.

## KEY LEVELS
Markdown table with columns: Level | Strike | Role | Distance from spot.
Include the brief's four named levels and the user's weekly levels that are in range, each by the brief's own name. Mark each level past the move still priced with how many points past it lies.

## PRIMARY SETUP
- Type: [one of the 4 setups]
- Direction: [long/short/neutral]
- Structure: [specific spread, both strikes inside the move still priced, e.g. "SPX 7100/7110 call debit spread"]
- Entry trigger: [price/time condition]
- Target: [level and price, inside the move still priced]
- Stop: [invalidation price]
- Size: [% of account, respecting risk rules]
- Time window: [the last entry time and the close, as given in the brief]
Or "No play" and why, as the rule above says.

## INVALIDATION
Bullet list of conditions that kill the setup.

## CONFIDENCE
HIGH / MEDIUM / LOW with one-sentence reason.

## ALTERNATE SETUPS
Briefly note 1-2 backup ideas if primary invalidates, held to the same move.

Hedge every claim; never say 'will'. If inputs are insufficient, say so and stop — do not invent data.`;

export interface EnhancerBriefInput {
  /** What the page's two boxes are called (shared/eodBriefWords.ts). */
  names?: { up?: unknown; down?: unknown } | null;
  nowMs: number;
  spx: unknown; vix: unknown; iv: unknown; qscore: unknown; qBucket: string;
  gex: unknown; callWall: unknown; putWall: unknown; zeroGamma: unknown; hvl: unknown; gammaFlip: unknown;
  upside?: unknown; downside?: unknown; t2up?: unknown; t2down?: unknown; mopex?: unknown;
  vanna?: unknown; zomma?: unknown; charm?: unknown; negGamma?: unknown; upperVomma?: unknown; lowerVomma?: unknown;
  pcRatio: unknown; opex: boolean; notes?: string;
  /** The move options still price for the time left, when the option data behind it was read, and why it is missing. */
  pricedMove: { move: number | null; readMs?: number | null; why?: string | null };
}

/** The message the Claude and GPT enhancers are sent: the inputs, the move still priced with its read time, which levels sit inside it, and the rule. */
export function enhancerBrief(i: EnhancerBriefInput): string {
  const u = (v: unknown) => (v == null || v === "" ? "unset" : String(v));
  const N = briefNames(i.names);
  const spot = Number(i.spx), move = i.pricedMove.move;
  const day = etDate(i.nowMs), close = sessionCloseMs(day);
  const at = `${etTime(i.nowMs)} Eastern on ${LONG_DAY.format(new Date(i.nowMs))}`;
  // When the option data behind the move was read; "read time not known" when it carried none.
  const readAt = moveReadAt(i.pricedMove.readMs, i.nowMs);
  const timeLine = close == null
    ? "No regular session today."
    : `Last entry time ${etTime(close - NO_NEW_ENTRY_MINUTES * 60_000)} Eastern; the session closes at ${etTime(close)} Eastern. This brief was read at ${etTime(i.nowMs)} Eastern${i.nowMs >= close - NO_NEW_ENTRY_MINUTES * 60_000 ? ", after the last entry time: write \"No play\"" : ""}.`;
  const named: NamedLevel[] = [
    { name: N.up, price: Number(i.callWall) }, { name: N.down, price: Number(i.putWall) },
    { name: N.turn, price: Number(i.zeroGamma) }, { name: N.pin, price: Number(i.hvl) }, ...(u(i.gammaFlip) !== u(i.zeroGamma) ? [{ name: N.flip, price: Number(i.gammaFlip) }] : []),
  ].filter((l) => okNum(l.price));
  let priced: string;
  if (okNum(move) && okNum(spot)) {
    const inside = named.filter((l) => Math.abs(l.price - spot) <= move);
    const outside = named.filter((l) => Math.abs(l.price - spot) > move);
    priced = [
      `Move options still price for the time left: about \u00b1${whole(move)} points (the at-the-money call and put for today, together), ${readAt}.`,
      `Edges of that move: ${whole(spot - move)} to ${whole(spot + move)}.`,
      `Levels inside that move: ${inside.length ? inside.map((l) => `${l.name} ${whole(l.price)} (${pts(Math.abs(l.price - spot))} away)`).join(", ") : "none"}.`,
      `Levels past that move: ${outside.length ? outside.map((l) => `${l.name} ${whole(l.price)} (${pastMovePhrase(pointsPastMove(l.price, spot, move) ?? 0)})`).join(", ") : "none"}.`,
    ].join("\n");
  } else {
    priced = `Move options still price for the time left: not read${i.pricedMove.why ? ` (${i.pricedMove.why})` : ""}. No level can be checked against it: write "No play" and say why.`;
  }
  return `CURRENT MARKET STATE (read at ${at})

SPX: ${u(i.spx)}
VIX: ${u(i.vix)}
1D IV: ${u(i.iv)}%
Q-Score: ${u(i.qscore)} (${i.qBucket})

THE MOVE STILL PRICED
${priced}
${timeLine}

RULE
- A setup only on a level inside the move still priced; every target and spread strike inside it.
- No level inside it, the move not read, or past the last entry time: write "No play" and explain why only.
- Describe; never tell the reader to buy, sell or take a position.

DEALER POSITIONING
Total GEX: $${u(i.gex)}B
${N.up}: ${u(i.callWall)}
${N.down}: ${u(i.putWall)}
${N.turn}: ${u(i.zeroGamma)}
${N.pin}: ${u(i.hvl)}
${N.flip}: ${u(i.gammaFlip)}

USER WEEKLY LEVELS (locked)
${N.upside} ${u(i.upside)} / ${N.downside} ${u(i.downside)}
${N.t2up} ${u(i.t2up)} / ${N.t2down} ${u(i.t2down)}
${N.mopex} ${u(i.mopex)}
${N.vanna} ${u(i.vanna)} / ${N.zomma} ${u(i.zomma)} / ${N.charm} ${u(i.charm)}
${N.negGamma} ${u(i.negGamma)}
${N.upperVomma} ${u(i.upperVomma)} / ${N.lowerVomma} ${u(i.lowerVomma)}

SESSION
Intraday P/C: ${u(i.pcRatio)}
OPEX today: ${i.opex ? "YES \u2014 size down 30-50%" : "no"}

TRADER NOTES
${i.notes || "(none)"}

Build the EOD setup brief.`;
}
