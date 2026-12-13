// server/levelAlertRoutes.ts
//
// Level alerts over /api, all behind the existing access gate (server/index.ts mounts the gate on /api first):
//   GET  /api/level-alerts                 the Alerts sheet: rules, chips, sent and held-back alerts, push state
//   PUT  /api/level-alerts/rules           the owner's levels, events, daily limit and alert hours
//   POST /api/level-alerts/devices         register this iPhone's APNs token  { token, platform: "ios" }
//   POST /api/level-alerts/devices/check   is this token registered?           { token }
//   POST /api/level-alerts/devices/remove  turn push off for this iPhone       { token }
//   POST /api/level-alerts/test            send a test push (to one token, or every registered iPhone)
// Device tokens travel in request bodies only, never in a path, so the request log (method and path) never holds one.
// The push state names missing settings only; no value is ever returned. The demo edition serves its sample and is
// read-only (server/accessGate.ts makeDemoReadOnly refuses the writes).

import type { Express } from "express";
import { editionFromEnv } from "../shared/edition";
import { alertSessionKey } from "../shared/levelAlerts";
import { countLineFor, heldSummary, parseAlertRules, ruleChips, testPushWords, type LevelAlertsView, type LevelAlertRow, type AlertRules } from "../shared/levelAlertWords";
import { sqliteLevelAlertStore, DEVICE_TOKEN_RE, DEVICES_MAX, type LevelAlertStore } from "./levelAlertStore";
import { apnsServerState } from "./apns";
import { pushToDevices } from "./levelAlertPush";
import { sampleLevelAlerts } from "./levelAlertSample";
import { liveLevelReader, livePriceRead, loopStatus, startLevelAlertLoop } from "./levelAlertLoop";

let store: LevelAlertStore | null = null;
async function liveStore(): Promise<LevelAlertStore> {
  if (store) return store;
  const { sqlite } = await import("./storage");
  store = sqliteLevelAlertStore(sqlite as any);
  return store;
}

const LIST_MAX = 30;

/** Test pushes: at most one every TEST_GAP_MS and TEST_PER_HOUR an hour (one owner, so one budget for the server). */
export const TEST_GAP_MS = 10_000;
export const TEST_PER_HOUR = 10;
export function testPushLimiter() {
  const sent: number[] = [];
  return {
    /** Takes a slot when one is free; otherwise says when the next one is, in seconds. */
    take(nowMs: number): { ok: true } | { ok: false; retryAfterS: number; message: string } {
      while (sent.length && nowMs - sent[0] >= 3_600_000) sent.shift();
      const last = sent[sent.length - 1];
      const waitGap = last != null && nowMs - last < TEST_GAP_MS ? TEST_GAP_MS - (nowMs - last) : 0;
      const waitHour = sent.length >= TEST_PER_HOUR ? 3_600_000 - (nowMs - sent[0]) : 0;
      const wait = Math.max(waitGap, waitHour);
      if (wait > 0) {
        const s = Math.max(1, Math.ceil(wait / 1000));
        const when = s >= 120 ? `${Math.ceil(s / 60)} minutes` : `${s} second${s === 1 ? "" : "s"}`;
        return { ok: false, retryAfterS: s, message: `Test pushes are limited to one every 10 seconds and ${TEST_PER_HOUR} an hour. The next one can be sent in ${when}.` };
      }
      sent.push(nowMs);
      return { ok: true };
    },
  };
}
const testLimit = testPushLimiter();

export function buildView(o: { rules: AlertRules; rows: LevelAlertRow[]; listSession: string | null; today: string; push: LevelAlertsView["push"]; loop: LevelAlertsView["loop"]; sample: boolean; nowMs: number }): LevelAlertsView {
  const inSession = o.rows.filter((r) => r.session === o.listSession);
  const sent = inSession.filter((r) => r.status === "sent");
  const held = inSession.filter((r) => r.status === "held");
  const isToday = !!o.listSession && o.listSession === o.today;
  return {
    sample: o.sample, asOfMs: o.nowMs, rules: o.rules, chips: ruleChips(o.rules), listSession: o.listSession, isToday,
    sentCount: sent.length, limit: o.rules.dailyLimit, countLine: countLineFor(sent.length, o.rules.dailyLimit, o.listSession, isToday || !o.listSession),
    sent: sent.slice(0, LIST_MAX), held: held.slice(0, LIST_MAX), heldSummary: heldSummary(held, o.rules.dailyLimit), push: o.push, loop: o.loop,
  };
}

async function liveView(nowMs: number): Promise<LevelAlertsView> {
  const st = await liveStore();
  const today = alertSessionKey(nowMs);
  const listSession = st.count(today, "sent") + st.count(today, "held") > 0 ? today : st.latestSession();
  const rows = listSession ? st.rows({ session: listSession, limit: 200 }) : [];
  const ls = loopStatus();
  const note = ls.lastError ? `The last check failed: ${ls.lastError}.` : ls.last?.note ?? (ls.running ? "Waiting for the first check." : "The alert loop is not running.");
  return buildView({ rules: st.rules(), rows, listSession, today, push: { ...apnsServerState(), devices: st.devices().length }, loop: { running: ls.running, note, lastAtMs: ls.last?.atMs ?? null }, sample: false, nowMs });
}

function sampleView(nowMs: number): LevelAlertsView {
  const s = sampleLevelAlerts(nowMs);
  return buildView({ rules: s.rules, rows: s.rows, listSession: s.session, today: alertSessionKey(nowMs), push: s.push, loop: { running: false, note: "Sample alerts: the demo edition watches nothing.", lastAtMs: null }, sample: true, nowMs });
}

const tokenOf = (body: any): string | null => {
  const t = typeof body?.token === "string" ? body.token.trim() : "";
  return DEVICE_TOKEN_RE.test(t) ? t.toLowerCase() : null;
};

export function registerLevelAlertRoutes(app: Express): void {
  app.get("/api/level-alerts", async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const now = Date.now();
      res.json(editionFromEnv() === "demo" ? sampleView(now) : await liveView(now));
    } catch (e: any) {
      res.status(500).json({ error: "level_alerts_failed", message: String(e?.message ?? e).slice(0, 200) });
    }
  });

  app.put("/api/level-alerts/rules", async (req, res) => {
    const p = parseAlertRules(req.body?.rules);
    if (!p.ok) return res.status(400).json({ error: "bad_rules", message: p.error });
    try {
      const st = await liveStore();
      st.setRules(p.rules, Date.now());
      res.json(await liveView(Date.now()));
    } catch (e: any) {
      res.status(500).json({ error: "level_alert_rules_failed", message: String(e?.message ?? e).slice(0, 200) });
    }
  });

  app.post("/api/level-alerts/devices", async (req, res) => {
    const token = tokenOf(req.body);
    if (!token) return res.status(400).json({ error: "bad_token", message: "token must be an APNs device token (hex)" });
    if (req.body?.platform !== "ios") return res.status(400).json({ error: "bad_platform", message: "platform must be ios" });
    const st = await liveStore();
    if (st.upsertDevice(token, "ios", Date.now()) === "full") {
      return res.status(409).json({ error: "devices_full", message: `Push is already on for ${DEVICES_MAX} iPhones, the most allowed. Turn it off on one of them first.` });
    }
    res.json({ registered: true, push: { ...apnsServerState(), devices: st.devices().length } });
  });

  app.post("/api/level-alerts/devices/check", async (req, res) => {
    const token = tokenOf(req.body);
    if (!token) return res.status(400).json({ error: "bad_token", message: "token must be an APNs device token (hex)" });
    const st = await liveStore();
    res.json({ registered: st.hasDevice(token) });
  });

  app.post("/api/level-alerts/devices/remove", async (req, res) => {
    const token = tokenOf(req.body);
    if (!token) return res.status(400).json({ error: "bad_token", message: "token must be an APNs device token (hex)" });
    const st = await liveStore();
    res.json({ removed: st.removeDevice(token) });
  });

  app.post("/api/level-alerts/test", async (req, res) => {
    const only = req.body?.token != null ? tokenOf(req.body) : null;
    if (req.body?.token != null && !only) return res.status(400).json({ error: "bad_token", message: "token must be an APNs device token (hex)" });
    const slot = testLimit.take(Date.now());
    if (!slot.ok) {
      res.setHeader("Retry-After", String(slot.retryAfterS));
      return res.status(429).json({ error: "test_push_limited", message: slot.message, line: slot.message });
    }
    try {
      const st = await liveStore();
      const now = Date.now();
      const out = await pushToDevices({ store: st, message: { ...testPushWords(now), kind: "test", alertId: null }, onlyToken: only, collapseId: "batcave-test" });
      const status = out.delivery === "pushed" || out.delivery === "partly_pushed" ? 200 : out.delivery === "not_set_up" || out.delivery === "no_device" ? 409 : 502;
      res.status(status).json({ delivery: out.delivery, line: out.line, results: out.results, push: { ...apnsServerState(), devices: st.devices().length } });
    } catch (e: any) {
      res.status(500).json({ error: "test_push_failed", message: String(e?.message ?? e).slice(0, 200) });
    }
  });

  startLevelAlertLoop(async () => {
    const st = await liveStore();
    return {
      store: st, readPrice: () => livePriceRead(), readLevels: liveLevelReader(),
      deliver: (row) => pushToDevices({ store: st, message: { title: row.title, body: row.body, kind: "level", alertId: row.id }, collapseId: `batcave-level-${row.id}` }),
    };
  });
}

