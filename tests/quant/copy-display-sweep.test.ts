// Review item 7: instruction-style copy, `?? 0` reaching the screen, asOf never
// shown, the legibility floor only on desktop, the DEX flip fallback unmarked,
// "MOPEX max pain" over every expiry in the window, vomma "normal" on a missing VIX.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { asOfMs, asOfText } from "../../client/src/lib/asOf";
import { computeDEX } from "../../server/chainAudit";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("AsOfNote: ms, seconds and ISO parse; missing reads unknown, never now", () => {
  const now = Date.parse("2026-11-08T15:00:00Z");
  assert.equal(asOfMs(now - 5000), now - 5000);
  assert.equal(asOfMs(Math.floor((now - 120_000) / 1000)), Math.floor((now - 120_000) / 1000) * 1000, "epoch seconds are converted");
  assert.equal(asOfMs("2026-11-08T14:00:00Z"), Date.parse("2026-11-08T14:00:00Z"));
  assert.equal(asOfMs(null), null); assert.equal(asOfMs(0), null); assert.equal(asOfMs("not a date"), null);
  assert.equal(asOfText(null, now), "read time unknown");
  assert.match(asOfText(now - 120_000, now), /· 2 min ago$/);
  assert.match(asOfText(now - 5 * 3600_000, now), /· 5\.0 h ago$/);
});

test("copy: no instruction-style phrases in the swept panels", () => {
  const files = ["EdgeInfo", "DailyPlaybookChart", "MLProjectionPanel", "TradeDesk", "TickerOutlookCard", "ExposurePanel", "SeasonalityPanel", "CanaryStrip"];
  const banned = /: "no edge"|kill thesis|70%\+ win rate preferred|Re-check before every entry|moves accelerate\.|fade pushes|don't fade|respect momentum|Expect momentum|Expect mean-reversion|buy dips, sell rips|buy-the-dip|long entry|short entry|sizing should|should be combined|RISK-ON CONFIRMED|Dealers sell rallies|Dealers buy dips/;
  for (const f of files) assert.doesNotMatch(read(`client/src/components/${f}.tsx`), banned, f);
  assert.doesNotMatch(read("server/discordBatcaveCard.ts"), /MOPEX MAX PAIN|strikes pulling toward expiry/);
});

test("display: null numbers read n/a or unknown, not 0 or now", () => {
  const cp = read("client/src/components/CryptoPanel.tsx");
  assert.doesNotMatch(cp, /feed\.asOf \?\? Date\.now\(\)/);
  assert.doesNotMatch(cp, /fmtUsd\(ok\.stress\.top10ValueUsd \?\? 0\)|fmtUsd\(ok\.stress\.quoteReserveUsd \?\? 0\)|Math\.round\(c\.fomoScore \?\? 0\)|\(f\.takerBuyShare \?\? 0\)/);
  assert.doesNotMatch(read("client/src/components/ThermalHeatmap.tsx"), /hover\.callVolume \?\? 0/);
  assert.doesNotMatch(read("client/src/components/SchwabSettings.tsx"), /formatDuration\(status\?\.expiresIn \?\? 0\)|formatDuration\(status\?\.refreshExpiresIn \?\? 0\)/);
  assert.doesNotMatch(read("client/src/components/ChainAudit.tsx"), /staleAgeSec \?\? 0/);
  assert.doesNotMatch(read("client/src/components/PositionSizer.tsx"), /fmtCents\(r\.maxLossDollars \?\? 0\)/);
  for (const f of ["Mag7Panel", "JPMCollarPanel", "OdteForward", "DailyPlaybookChart", "RegimeHeadline", "TickerOutlookCard", "DepthSkewFlow"]) {
    assert.match(read(`client/src/components/${f}.tsx`), /<AsOfNote asOf=/, `${f} shows its asOf`);
  }
  // The floors are scoped to .batcave-shell, which must be on the dashboard root (it had been dropped, so both floors were dead).
  assert.match(read("client/src/pages/dashboard.tsx"), /className="batcave-shell min-h-screen bg-background"/);
  // The 0DTE map shows the CHAIN's time, not the computation's.
  // Compact on the Wiener map (word budget): "chain 12m ago", the read time in its title (review, 2026-12-08).
  assert.match(read("client/src/components/OdteForward.tsx"), /<AsOfNote asOf=\{data\.chainAsOfMs \?\? null\} label="chain" compact showLabel=\{!data\.chainStale\} \/>/);
  assert.match(read("client/src/components/AsOfNote.tsx"), /whitespace-nowrap/);
  const css = read("client/src/index.css");
  assert.match(css, /@media \(max-width: 1023px\) \{\s*\.batcave-shell \[class~="text-\[8px\]"\],\s*\.batcave-shell \[class~="text-\[9px\]"\],\s*\.batcave-shell \[class~="text-\[10px\]"\] \{ font-size: 11px;/);
});

test("models: DEX flip fallback is named, max pain says its window, vomma on a missing VIX is unavailable", () => {
  const ca = read("server/chainAudit.ts");
  assert.match(ca, /flipMethod: "sign_change" \| "peak_fallback" \| "none";/);
  assert.match(ca, /if \(flipStrike != null\) flipMethod = "peak_fallback";/);
  // Behaviour: all-positive net DEX above spot never changes sign, so the peak |DEX| strike is shown AND named as a fallback
  // (the old seed Math.abs(-Infinity) made this branch unreachable: the card showed a dash).
  const mk = (strike: number, side: "call" | "put", delta: number, oi: number) => ({ strike, side, expiry: "2026-11-13", dte: 5, style: "PM" as const, tYears: 5 / 365, delta, gamma: 0.001, theta: -1, vega: 1, oi, volume: 0, mid: 1, bid: 0.9, ask: 1.1, iv: 0.2 } as any);
  const peak = computeDEX([mk(6000, "call", 0.4, 100), mk(6050, "call", 0.3, 900), mk(6100, "call", 0.2, 200)], 5990);
  assert.equal(peak.flipMethod, "peak_fallback"); assert.equal(peak.flipStrike, 6050);
  const flip = computeDEX([mk(5900, "put", -0.5, 1000), mk(6000, "call", 0.4, 100), mk(6050, "call", 0.5, 2000)], 5990);
  assert.equal(flip.flipMethod, "sign_change"); assert.equal(flip.flipStrike, 6050);
  const none = computeDEX([mk(5900, "put", -0.5, 1000)], 5990);
  assert.equal(none.flipMethod, "none"); assert.equal(none.flipStrike, null);
  assert.match(read("client/src/components/ChainAudit.tsx"), /DEX Peak Strike \(no flip\)/);
  const m = read("server/models.ts");
  assert.match(m, /label: `WINDOW MAX PAIN \$\{fmtK\(mp\)\}`,/);
  assert.match(m, /kind: "mopexMaxPain",/, "the persistent kind id is unchanged");
  assert.match(m, /vomma: "elevated" \| "normal" \| "unavailable" = vix == null \? "unavailable" : vix > 20 \? "elevated" : "normal";/);
  assert.match(read("client/src/components/ModelsPanel.tsx"), /VIX not read, so no word on volatility/);
});
