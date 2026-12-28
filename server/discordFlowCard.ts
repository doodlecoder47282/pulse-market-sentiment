// ─────────────────────────────────────────────────────────────────────────────
// discordFlowCard.ts — WHALE flow (heavy contracts) alert formatter for Discord
//
// A "whale" here is a heavy contract: large cumulative day premium on one
// contract (can be many small trades), not a block print. Side is the
// last-print side (latest print vs quote), not trade-by-trade aggressor data.
//
// One embed per ticker. Hits ranked by premium desc.
// Title: "🐋 WHALE FLOW — $TICKER" (no emoji per project rules — replaced w/ text)
// Color: bullish=green / bearish=red / mixed=blue
// ─────────────────────────────────────────────────────────────────────────────

import { postToDiscord } from "./discord";
import { safeErrorSummary } from "./webhookConfig";
import type { WhaleHit } from "./flowAlertEngine";
import { getFlowConfig } from "./flowConfig";
import { HEAVY_CONTRACT_NOTE } from "@shared/flowLabels";
import { openingText } from "./flowIntent";

const COLOR_BULL = 0x16a34a;
const COLOR_BEAR = 0xdc2626;
const COLOR_MIXED = 0x3b82f6;

function fmtMoney(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}K`;
  return `$${n.toFixed(0)}`;
}

function fmtHit(h: WhaleHit): string {
  // e.g. "$NVDA 145C 5/16 (11d) — $1.84M • vol/OI 14.2x • ABOVE_ASK"
  const side = h.type === "C" ? "C" : "P";
  // "05-16" -> "5/16" (strip the leading zero so it matches the UI's formatting)
  const exp = h.expiration.slice(5).replace("-", "/").replace(/^0/, "");
  const ratioPart = h.isNewStrike && h.openInterest === 0
    ? "NEW STRIKE"
    : `volume ${h.volOiRatio.toFixed(1)}x open interest`;
  const parts = [
    `**${h.strike}${side}** ${exp} (${h.dte}d)`,
    `${fmtMoney(h.premium)}`,
    ratioPart,
    h.sideDetail || `last print only (${String(h.tag).toLowerCase()})`,
    h.premiumBasis === "observed-prices" ? "premium at observed prices" : "premium = day volume x current mid",
  ];
  // Intent read (review item 4.6, flowIntent.ts): the opening share is a
  // bound from volume vs prior-day OI, and the direction score is a hand-set
  // heuristic shown as a 0-1 score, never as a percentage.
  const opening = openingText(h.volumeOverOiShare ?? null);
  if (opening) parts.push(opening);
  if (h.spreadLegLikely) parts.push("spread leg?");
  if (h.directionalConfidence != null) parts.push(`dir score ${h.directionalConfidence.toFixed(2)} (heuristic)`);
  return parts.join(" • ");
}

/**
 * postWhaleFlowAlert — fire one Discord embed for a single ticker's whale prints.
 */
export async function postWhaleFlowAlert(
  ticker: string,
  hits: WhaleHit[],
): Promise<boolean> {
  try {
    if (hits.length === 0) return false;

    // Determine net sentiment for color
    const callPrem = hits.filter(h => h.type === "C").reduce((s, h) => s + h.premium, 0);
    const putPrem  = hits.filter(h => h.type === "P").reduce((s, h) => s + h.premium, 0);
    const netRatio = callPrem / Math.max(putPrem, 1);
    const color =
      netRatio > 1.5 ? COLOR_BULL :
      netRatio < 0.67 ? COLOR_BEAR :
      COLOR_MIXED;

    const totalPrem = callPrem + putPrem;
    const callCount = hits.filter(h => h.type === "C").length;
    const putCount  = hits.filter(h => h.type === "P").length;

    // Header summary line
    const summary = [
      `**Total heavy-contract premium:** ${fmtMoney(totalPrem)}`,
      `**Calls:** ${callCount} (${fmtMoney(callPrem)})  •  **Puts:** ${putCount} (${fmtMoney(putPrem)})`,
      `**C/P ratio:** ${netRatio.toFixed(2)}x`,
    ].join("\n");

    // Hit list — top 8 to stay under embed char limit
    const top = hits.slice(0, 8);
    const list = top.map((h, i) => `\`${String(i + 1).padStart(2)}.\` ${fmtHit(h)}`).join("\n");
    const moreLine = hits.length > 8 ? `\n_+ ${hits.length - 8} more heavy contract(s)_` : "";

    const description = `${summary}\n\n${list}${moreLine}\n\n_${HEAVY_CONTRACT_NOTE}_`;

    return await postToDiscord({
      username: "Pulse Batcave — Whale Flow",
      embeds: [{
        title: `WHALE FLOW — $${ticker}`,
        description,
        color,
        // Footer built from the live config; it was hardcoded "$1M / 10x / ABOVE_ASK / dte>=1"
        // while the runtime gate was $2.5M / 15x / 1-3 DTE.
        footer: { text: (() => {
          const cfg = getFlowConfig();
          const tag = cfg.requiredTag === "AT_ASK" ? "AT/ABOVE_ASK" : cfg.requiredTag;
          return `heavy-contract gate: ${fmtMoney(cfg.premiumFloor)}+ day premium (observed prices once scanned across intervals) • volume ${cfg.volOiRatio}x+ open interest OR new-strike • ask side by attributed prints, else last print ${tag} • dte ${cfg.minDte}-${cfg.maxDte} • snapshot estimates, no prints visible`;
        })() },
        timestamp: new Date().toISOString(),
      }],
    }, "whale");
  } catch (e: any) {
    console.warn(`[discordFlowCard] post ${ticker} failed: ${safeErrorSummary(e)}`);
    return false;
  }
}
