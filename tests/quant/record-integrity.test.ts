// Graded records hold only what was really forecast, and no logged input holds part of its own outcome.
//   - the ML feature log (server/mlFeatureMath.ts featuresAtMinute, server/mlDataLog.ts): on a pure random walk no input
//     may say anything about the outcome beyond chance;
//   - the Discord card (server/discordBatcaveCard.ts): saved for grading only once Discord has it;
//   - the manual routes that could write a graded row.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { computeMlFeatures, featuresAtMinute, finishedMinutes, fiveMinuteBars, minuteEndAfter, type Bar5m, type DealerLevels } from "../../server/mlFeatureMath";
import { forwardReturnFromBars, type MinuteBar } from "../../server/validationMath";
import { nextTradingDay, sessionOpenMs } from "../../shared/exchangeCalendar";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const MIN = 60_000;
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const normal = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

/** Correlation of every input with the outcome over made-up sessions: one price a second, a pure random walk. */
function correlations(recipe: "v2" | "now", sessions: number): Map<string, { r: number; n: number }> {
  const g = rng(11), xs = new Map<string, number[][]>();
  let day = "2026-01-05";
  for (let d = 0; d < sessions; d++, day = nextTradingDay(day)) {
    const open = sessionOpenMs(day)!, p = new Float64Array(390 * 60);
    if (p.length !== 23_400) continue;
    let x = Math.log(6700);
    for (let i = 0; i < p.length; i++) { x += normal(g) * 0.01 / Math.sqrt(p.length); p[i] = Math.exp(x); }
    const at = (ms: number) => p[Math.max(0, Math.min(p.length - 1, Math.floor((ms - open) / 1000) - 1))];
    const bar = (from: number, to: number) => { let h = 0, l = Infinity; for (let i = from; i < to; i++) { h = Math.max(h, p[i]); l = Math.min(l, p[i]); } return { t: open + from * 1000, o: p[from], h, l, c: p[to - 1] }; };
    const minutes: Bar5m[] = Array.from({ length: 390 }, (_, m) => bar(m * 60, m * 60 + 60));
    const tape: MinuteBar[] = minutes.map((b) => ({ datetime: b.t, open: b.o, high: b.h, low: b.l, close: b.c }));
    const phase = g() * 300_000;
    for (let tick = open + 40 * MIN + phase; tick < open + 380 * MIN; tick += 5 * MIN) {
      // The quotes and the chain come back 20 seconds after the tick; the VIX moves against the price at that instant.
      const got = tick + 20_000, vix = 18 * (6700 / at(got)) ** 5;
      const dealer: DealerLevels = { underlying: "$SPX", source: "schwab", asOfMs: got, chainSpot: at(got), callWall: 6750, putWall: 6650, flip: 6690, maxPain: 6700, zomma: 6720, upVomma: 6800, dnVomma: 6600, vanna: 6730, charm: 6680, gexAtSpot: (at(got) - 6700) * 1e8, rowsUsed: 40 };
      const same = { spotUnderlying: "$SPX", vix, vixPrev: 18, dealer };
      let f: Record<string, number>, ts: number;
      if (recipe === "v2") {
        const s = Math.floor((got - open) / 1000), k = Math.floor(s / 300), bars = Array.from({ length: k }, (_, i) => bar(i * 300, i * 300 + 300));
        if (s > k * 300) bars.push(bar(k * 300, s));
        ts = tick; f = computeMlFeatures({ nowMs: got, bars, spot: at(got), ...same }).features;
      } else {
        const r = featuresAtMinute({ minuteBars: minutes, byMs: minuteEndAfter(got), vixAtMs: got, forRecord: true, ...same });
        assert.equal(r.spot, tape.find((b) => b.datetime + MIN === r.atMs)!.close, "the spot is the close the outcome starts from");
        assert.ok(Number.isFinite(r.features.vix_level) && Number.isFinite(r.features.net_gex_magnitude), "read before the minute ended: kept");
        ts = r.atMs!; f = r.features;
      }
      const y = forwardReturnFromBars(tape, ts, 5);
      if (y == null) continue;
      for (const [k, v] of Object.entries(f)) if (Number.isFinite(v)) (xs.get(k) ?? xs.set(k, []).get(k)!).push([v, y]);
    }
  }
  const out = new Map<string, { r: number; n: number }>();
  for (const [k, v] of xs) {
    const n = v.length, mx = v.reduce((a, b) => a + b[0], 0) / n, my = v.reduce((a, b) => a + b[1], 0) / n;
    let sxy = 0, sxx = 0, syy = 0;
    for (const [a, b] of v) { sxy += (a - mx) * (b - my); sxx += (a - mx) ** 2; syy += (b - my) ** 2; }
    if (sxx > 0) out.set(k, { r: sxy / Math.sqrt(sxx * syy), n });
  }
  return out;
}

test("random walk: the old recipe's inputs held part of the outcome, and now none says anything beyond chance", () => {
  const before = correlations("v2", 60), now = correlations("now", 120);
  const z = (c: { r: number; n: number }) => Math.abs(c.r) * Math.sqrt(c.n);
  // The old recipe is caught by the same measure, so the measure can see a leak of this size.
  assert.ok(before.get("trend_5m")!.r > 0.15 && z(before.get("trend_5m")!) > 8, JSON.stringify(before.get("trend_5m")));
  assert.ok(now.size >= 25);
  for (const [k, c] of now) {
    assert.ok(c.n > 6_000, `${k} ${c.n}`);
    assert.ok(z(c) < 4, `${k}: r=${c.r.toFixed(4)} on n=${c.n}`);
  }
});

const OPEN = sessionOpenMs("2026-12-14")!;
const flat = (n: number): Bar5m[] => Array.from({ length: n }, (_, i) => ({ t: OPEN + i * MIN, o: 100 + i, h: 101 + i, l: 99 + i, c: 100.5 + i }));

test("only finished minutes are read, and the time, the spot and the starting price are one minute's", () => {
  assert.equal(minuteEndAfter(OPEN + 1), OPEN + MIN);
  assert.equal(minuteEndAfter(OPEN), OPEN);
  assert.equal(finishedMinutes(flat(10), OPEN + 7 * MIN + 59_999).length, 7, "the minute still forming is left out");
  assert.deepEqual(fiveMinuteBars(flat(7)).map((b) => [(b.t - OPEN) / MIN, b.o, b.h, b.l, b.c]), [[0, 100, 105, 99, 104.5], [5, 105, 107, 104, 106.5]]);
  const base = { minuteBars: flat(60), spotUnderlying: "$SPX", vix: 18, vixPrev: 17, dealer: null, forRecord: true };
  const r = featuresAtMinute({ ...base, byMs: OPEN + 40 * MIN + 30_000, vixAtMs: OPEN + 40 * MIN });
  assert.deepEqual([r.atMs, r.spot, r.features.spx_spot, r.features.hour_of_day], [OPEN + 40 * MIN, 139.5, 139.5, 10 + 10 / 60]);
  assert.equal(r.features.vix_level, 18);
});

test("a row to be graded drops an input read after its starting minute, or at an unknown time; a band drawn now keeps it", () => {
  const base = { minuteBars: flat(60), byMs: OPEN + 40 * MIN, spotUnderlying: "$SPX", vix: 18, vixPrev: 17, dealer: { underlying: "$SPX", asOfMs: OPEN + 40 * MIN + 1, gexAtSpot: 1e9 } as DealerLevels };
  for (const vixAtMs of [OPEN + 40 * MIN + 1, null]) {
    const r = featuresAtMinute({ ...base, vixAtMs, forRecord: true });
    assert.ok(Number.isNaN(r.features.vix_level) && r.missing.includes("vix_level"));
    assert.deepEqual([r.reasons.vix_level, r.reasons.net_gex_sign], ["read_after_start_minute", "read_after_start_minute"]);
  }
  const drawn = featuresAtMinute({ ...base, vixAtMs: null, forRecord: false });
  assert.deepEqual([drawn.features.vix_level, drawn.features.net_gex_sign], [18, 1]);
});

test("no minute finished in the last three: no spot, no price inputs and no time, never an old one", () => {
  const r = featuresAtMinute({ minuteBars: flat(20), byMs: OPEN + 24 * MIN, spotUnderlying: "$SPX", vix: null, vixPrev: null, dealer: null, forRecord: true });
  assert.deepEqual([r.atMs, r.spot], [null, null]);
  for (const k of ["spx_spot", "trend_5m", "atr_5m"]) assert.ok(Number.isNaN(r.features[k]), k);
});

test("the logger reads its inputs first, lets that minute finish, and stamps the row with the minute's end", () => {
  const s = read("server/mlDataLog.ts"), f = s.slice(s.indexOf("export async function logMlSnapshot"), s.indexOf("// ─── 3/4. Scoring"));
  const order = ["await resolveInputs()", "minuteEndAfter(Date.now())", "await wait(", "buildMlFeaturesFromInputs(inputs, { byMs: start, forRecord: true })", "const now = prov.minuteEndMs;", "INSERT OR IGNORE INTO ml_feature_log"].map((x) => f.indexOf(x));
  assert.ok(order.every((x, i) => x >= 0 && (i === 0 || x > order[i - 1])), String(order));
  assert.doesNotMatch(f, /now = Date\.now\(\)/);
});

// ── The Discord card ────────────────────────────────────────────────────────

/** The card's end (everything from the save on), run with a stand-in Discord and record. */
function cardEnd(webhook: string | null, answer: () => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>) {
  const s = read("server/discordBatcaveCard.ts"), from = s.indexOf("  // The prediction is saved for grading only once"), end = s.indexOf("\n}\n", from);
  assert.ok(from > 0 && end > from);
  const saved: any[] = [];
  const run = new Function("opts", "sp", "st", "spot", "oneDayEM", "audit", "final", "recordPrediction", "webhookOrWarn", "fetch", "safeErrorSummary", "console",
    `return (async () => {${stripTypeScriptTypes(`async function f() {${s.slice(from, end)}\n}`, { mode: "transform" })}\nreturn f(); })();`);
  return { saved, run: (opts: unknown) => run(opts, { bull: 20, base: 50, bear: 30 }, { bull: 7040, base: 7000, bear: 6960 }, 7000, 40, {}, "card", (p: any) => saved.push(p), () => webhook, answer, String, { warn() {} }) };
}

test("the card is saved for grading only when Discord accepted it", async () => {
  const yes = async () => ({ ok: true, status: 204, text: async () => "" }), no = async () => ({ ok: false, status: 500, text: async () => "no" });
  const preview = cardEnd("https://x", yes);
  assert.deepEqual(await preview.run({ dryRun: true }), { ok: true, preview: "card" });
  assert.equal(preview.saved.length, 0, "a preview saves nothing");
  const unset = cardEnd(null, yes); await unset.run({}); assert.equal(unset.saved.length, 0, "no webhook: nothing was posted");
  const refused = cardEnd("https://x", no); assert.equal((await refused.run({})).ok, false); assert.equal(refused.saved.length, 0);
  const down = cardEnd("https://x", async () => { throw new Error("down"); }); await down.run({}); assert.equal(down.saved.length, 0);
  const sent = cardEnd("https://x", yes); await sent.run({ slot: "daily" });
  assert.deepEqual(sent.saved.map((p) => [p.spot, p.probBull, p.source]), [[7000, 0.2, "daily"]]);
});

test("manual routes: the 0DTE tick by hand saves nothing, and a session that has not closed cannot be settled", () => {
  const r = read("server/routes.ts"), body = (p: string) => { const a = r.indexOf(`"${p}"`); return r.slice(a, r.indexOf("\n  });", a)); };
  assert.doesNotMatch(body("/api/odte/manual-tick"), /persistOdte/);
  assert.match(body("/api/odte/manual-tick"), /diagnoseOdte\(args, \{ readOnly: true \}\)/);
  const settle = body("/api/calibration/settle");
  assert.ok(settle.indexOf("Date.now() < closedAt") > 0 && settle.indexOf("Date.now() < closedAt") < settle.indexOf("settleDay("));
  assert.match(read("server/discordScheduler.ts"), /persistOdteAuditOnReject\(alert, reason\);/, "the scheduler still keeps its own");
});
