// server/levelAlertStore.ts
//
// Storage for level alerts (shared/levelAlerts.ts, shared/levelAlertWords.ts), in the app's SQLite database:
//   push_devices        the iPhones that turned push on: APNs device token, the environment it last worked in,
//                       last success and last error. A token APNs reports as invalid is deleted.
//   level_alert_rules   one row: the levels, events, daily limit and alert hours the owner chose.
//   level_alert_log     every alert sent and every one held back, with its words and what push did with it.
//   level_alert_state   one row: the decision core's state (sides, holds, what was sent this session), so a
//                       restart in the middle of a session neither repeats nor forgets an alert.
// The database is passed in, so the shape is tested on an in-memory database; the server passes its own.
// The demo edition writes nothing (it serves server/levelAlertSample.ts).

import type { LevelAlertState } from "../shared/levelAlerts";
import { emptyLevelAlertState } from "../shared/levelAlerts";
import { defaultAlertRules, parseAlertRules, type AlertRules, type LevelAlertRow, type PushDelivery } from "../shared/levelAlertWords";

export const LEVEL_ALERT_DDL = `
  CREATE TABLE IF NOT EXISTS push_devices (
    token TEXT PRIMARY KEY,          -- APNs device token (hex)
    platform TEXT NOT NULL,          -- ios
    env TEXT,                        -- sandbox | production: where it last worked; null until then
    created_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL,   -- last registration from the app
    last_ok_at INTEGER,              -- last push APNs accepted
    last_error TEXT                  -- APNs reason or network error of the last failed push
  );
  CREATE TABLE IF NOT EXISTS level_alert_rules (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    rules_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS level_alert_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at INTEGER NOT NULL,             -- the price sample's time, epoch ms
    session TEXT NOT NULL,           -- the trade date the alert counts against
    status TEXT NOT NULL,            -- sent | held
    reason TEXT,                     -- why held (shared/levelAlerts.ts HeldBackReason)
    symbol TEXT NOT NULL,
    price REAL NOT NULL,
    events_json TEXT NOT NULL,       -- [{ kind, direction, back, levelKey, levelName, levelPrice }]
    title TEXT NOT NULL,             -- the push title, as sent
    body TEXT NOT NULL,              -- the push body, as sent
    push_json TEXT,                  -- { delivery, line }
    source_json TEXT                 -- { expiry, asOfMs } of the option map the levels came from
  );
  CREATE INDEX IF NOT EXISTS level_alert_log_session ON level_alert_log (session, status);
  CREATE TABLE IF NOT EXISTS level_alert_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    state_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );
`;

/** Rows older than this are dropped. */
export const LOG_KEEP_MS = 90 * 86_400_000;
/** iPhones that can have push on at once; a sixth is refused, not swapped in. */
export const DEVICES_MAX = 5;
/** Held-back rows kept per session at most (a level the price sits on all day cannot fill the log). */
export const HELD_PER_SESSION_MAX = 200;

export interface DeviceRow { token: string; platform: string; env: "sandbox" | "production" | null; createdAt: number; lastSeenAt: number; lastOkAt: number | null; lastError: string | null }

interface Db { exec(sql: string): unknown; prepare(sql: string): { run(...a: unknown[]): { lastInsertRowid: number | bigint }; get(...a: unknown[]): unknown; all(...a: unknown[]): unknown[] } }

export interface LevelAlertStore {
  rules(): AlertRules;
  setRules(r: AlertRules, nowMs: number): void;
  state(): LevelAlertState;
  setState(s: LevelAlertState, nowMs: number): void;
  addRow(row: Omit<LevelAlertRow, "id">): number;
  setPush(id: number, push: { delivery: PushDelivery; line: string }): void;
  /** Newest first. */
  rows(opts: { status?: "sent" | "held"; session?: string; limit: number }): LevelAlertRow[];
  count(session: string, status: "sent" | "held"): number;
  /** Sent rows whose push was still queued (a restart came before it ran), oldest first. */
  queuedRows(): LevelAlertRow[];
  /** The newest session with any row, or null. */
  latestSession(): string | null;
  devices(): DeviceRow[];
  /** "full" when DEVICES_MAX other iPhones are registered already: nothing is written. */
  upsertDevice(token: string, platform: string, nowMs: number): "added" | "updated" | "full";
  removeDevice(token: string): boolean;
  hasDevice(token: string): boolean;
  markDevice(token: string, r: { ok: boolean; env: "sandbox" | "production" | null; error: string | null; nowMs: number }): void;
  prune(nowMs: number): void;
}

const rowOf = (r: any): LevelAlertRow => ({
  id: Number(r.id), atMs: Number(r.at), session: String(r.session), status: r.status === "held" ? "held" : "sent", reason: r.reason ?? null,
  symbol: String(r.symbol), price: Number(r.price), events: safeJson(r.events_json, []), title: String(r.title), body: String(r.body),
  push: safeJson(r.push_json, null), source: safeJson(r.source_json, null),
});
function safeJson<T>(s: unknown, fallback: T): T {
  if (typeof s !== "string" || !s) return fallback;
  try { return JSON.parse(s) as T; } catch { return fallback; }
}

export function sqliteLevelAlertStore(db: Db): LevelAlertStore {
  db.exec(LEVEL_ALERT_DDL);
  return {
    rules() {
      const r = db.prepare(`SELECT rules_json FROM level_alert_rules WHERE id = 1`).get() as { rules_json: string } | undefined;
      const p = r ? parseAlertRules(safeJson(r.rules_json, null)) : null;
      return p && p.ok ? p.rules : defaultAlertRules();
    },
    setRules(rules, nowMs) {
      db.prepare(`INSERT INTO level_alert_rules (id, rules_json, updated_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET rules_json = excluded.rules_json, updated_at = excluded.updated_at`).run(JSON.stringify(rules), nowMs);
    },
    state() {
      const r = db.prepare(`SELECT state_json FROM level_alert_state WHERE id = 1`).get() as { state_json: string } | undefined;
      const s = r ? safeJson<LevelAlertState | null>(r.state_json, null) : null;
      return s && typeof s === "object" && s.levels && typeof s.levels === "object" ? s : emptyLevelAlertState();
    },
    setState(s, nowMs) {
      db.prepare(`INSERT INTO level_alert_state (id, state_json, updated_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET state_json = excluded.state_json, updated_at = excluded.updated_at`).run(JSON.stringify(s), nowMs);
    },
    addRow(row) {
      if (row.status === "held" && this.count(row.session, "held") >= HELD_PER_SESSION_MAX) return 0;
      const r = db.prepare(`INSERT INTO level_alert_log (at, session, status, reason, symbol, price, events_json, title, body, push_json, source_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(row.atMs, row.session, row.status, row.reason, row.symbol, row.price, JSON.stringify(row.events), row.title, row.body, row.push ? JSON.stringify(row.push) : null, row.source ? JSON.stringify(row.source) : null);
      return Number(r.lastInsertRowid);
    },
    setPush(id, push) { db.prepare(`UPDATE level_alert_log SET push_json = ? WHERE id = ?`).run(JSON.stringify(push), id); },
    rows({ status, session, limit }) {
      const where: string[] = [], args: unknown[] = [];
      if (status) { where.push("status = ?"); args.push(status); }
      if (session) { where.push("session = ?"); args.push(session); }
      const sql = `SELECT * FROM level_alert_log ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY at DESC, id DESC LIMIT ?`;
      return (db.prepare(sql).all(...args, Math.max(1, Math.min(500, limit))) as any[]).map(rowOf);
    },
    queuedRows() {
      return (db.prepare(`SELECT * FROM level_alert_log WHERE status = 'sent' AND push_json LIKE '%"delivery":"queued"%' ORDER BY at ASC, id ASC LIMIT 100`).all() as any[]).map(rowOf);
    },
    count(session, status) {
      const r = db.prepare(`SELECT COUNT(*) AS n FROM level_alert_log WHERE session = ? AND status = ?`).get(session, status) as { n: number };
      return Number(r?.n ?? 0);
    },
    latestSession() {
      const r = db.prepare(`SELECT session FROM level_alert_log ORDER BY at DESC, id DESC LIMIT 1`).get() as { session: string } | undefined;
      return r?.session ?? null;
    },
    devices() {
      return (db.prepare(`SELECT * FROM push_devices ORDER BY created_at ASC`).all() as any[]).map((r) => ({
        token: String(r.token), platform: String(r.platform), env: r.env === "production" || r.env === "sandbox" ? r.env : null,
        createdAt: Number(r.created_at), lastSeenAt: Number(r.last_seen_at), lastOkAt: r.last_ok_at == null ? null : Number(r.last_ok_at), lastError: r.last_error ?? null,
      }));
    },
    upsertDevice(token, platform, nowMs) {
      const known = this.hasDevice(token);
      if (!known && this.devices().length >= DEVICES_MAX) return "full";
      db.prepare(`INSERT INTO push_devices (token, platform, env, created_at, last_seen_at) VALUES (?, ?, NULL, ?, ?) ON CONFLICT(token) DO UPDATE SET last_seen_at = excluded.last_seen_at, platform = excluded.platform`).run(token, platform, nowMs, nowMs);
      return known ? "updated" : "added";
    },
    removeDevice(token) {
      const before = this.hasDevice(token);
      db.prepare(`DELETE FROM push_devices WHERE token = ?`).run(token);
      return before;
    },
    hasDevice(token) { return !!db.prepare(`SELECT 1 FROM push_devices WHERE token = ?`).get(token); },
    markDevice(token, r) {
      if (r.ok) db.prepare(`UPDATE push_devices SET last_ok_at = ?, last_error = NULL, env = ? WHERE token = ?`).run(r.nowMs, r.env, token);
      else db.prepare(`UPDATE push_devices SET last_error = ? WHERE token = ?`).run((r.error ?? "failed").slice(0, 120), token);
    },
    prune(nowMs) { db.prepare(`DELETE FROM level_alert_log WHERE at < ?`).run(nowMs - LOG_KEEP_MS); },
  };
}

/** A device token as the app sends it: APNs tokens are hex (64 characters today; Apple allows them to grow). */
export const DEVICE_TOKEN_RE = /^[0-9a-fA-F]{64,200}$/;
