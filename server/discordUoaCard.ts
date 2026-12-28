// ─────────────────────────────────────────────────────────────────────────────
// discordUoaCard.ts — Discord embed for UOA cluster fires.
// One embed per cluster trigger. Routes to the "uoa" channel (falls back to whale).
// ─────────────────────────────────────────────────────────────────────────────

import { postToDiscord } from "./discord";
import { safeErrorSummary } from "./webhookConfig";
import { SIZE_WORD, type UoaCluster } from "./uoaScanner";

const COLOR_BULL = 0x16a34a;
const COLOR_BEAR = 0xdc2626;
const COLOR_NEUTRAL = 0x3b82f6;

function fmt$M(d: number): string {
  return `$${(d / 1_000_000).toFixed(2)}M`;
}
function fmt$K(d: number): string {
  return `$${(d / 1_000).toFixed(0)}K`;
}
function fmtPrem(d: number): string {
  return d >= 1_000_000 ? fmt$M(d) : fmt$K(d);
}

export async function postUoaClusterAlert(c: UoaCluster): Promise<boolean> {
  try {
    const color =
      c.sentiment === "BULLISH" ? COLOR_BULL :
      c.sentiment === "BEARISH" ? COLOR_BEAR : COLOR_NEUTRAL;

    const sideLabel = c.type === "C" ? "CALLS" : "PUTS";
    const distStr = c.distFromSpotPct !== undefined ? `${c.distFromSpotPct >= 0 ? "+" : ""}${c.distFromSpotPct.toFixed(1)}%` : "—";
    const beStr = c.breakevenPct !== undefined ? `${c.breakevenPct >= 0 ? "+" : ""}${c.breakevenPct.toFixed(1)}%` : "—";

    // avgIv is already in percent (Schwab chain volatility is quoted in percent).
    // Multiplying by 100 again printed "IV 1850%".
    const fields = [
      { name: "Cluster",  value: `${c.hitCount} hits • ${fmtPrem(c.totalPremium)} total\n${c.sentiment}`, inline: true },
      { name: "Contract", value: `${c.symbol} ${c.strike}${c.type} ${c.expiration.slice(5)}\n${c.dte}DTE • Δ${(c.avgDelta || 0).toFixed(2)} • IV ${(c.avgIv || 0).toFixed(0)}%`, inline: true },
      { name: "Levels",   value: `bid/ask ${c.bid.toFixed(2)}/${c.ask.toFixed(2)} (mid ${c.mid.toFixed(2)})\nspread ${c.spreadPct.toFixed(1)}% • spot ${c.spot ? c.spot.toFixed(2) : "—"}`, inline: true },
      { name: "Strike vs spot", value: distStr, inline: true },
      { name: "Breakeven %",    value: beStr, inline: true },
      { name: "Average volume to open interest",     value: `${c.avgVolOiRatio.toFixed(1)}x`, inline: true },
    ];

    const payload = {
      embeds: [{
        title: `Repeat volume · ${c.symbol} ${sideLabel} cluster fired`,
        description: c.reason,
        color,
        fields,
        footer: { text: `Pulse Batcave · repeat-volume scanner · ${c.size.basis === "index" ? "index product or fund" : c.size.bucket ? `${SIZE_WORD[c.size.bucket]} cap` : "company size not read"}` },
        timestamp: new Date(c.firedAt ?? Date.now()).toISOString(),
      }],
    };

    return await postToDiscord(payload, "uoa");
  } catch (e: any) {
    console.warn(`[discordUoaCard] failed: ${safeErrorSummary(e)}`);
    return false;
  }
}
