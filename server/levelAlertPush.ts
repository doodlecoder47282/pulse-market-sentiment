// server/levelAlertPush.ts
//
// Sends one notification to every registered iPhone (or one), through server/apns.ts, and keeps the device table
// honest: a token APNs accepts is marked with the environment it worked in, a token APNs reports as invalid is
// deleted, any other failure is written on the device row. Returns one line for the alert's Details.
// With the APNs settings missing nothing is sent and the line names what is missing (names only).

import { readApnsConfig, sendToToken, http2Transport, jwtCache, tokenId, type ApnsTransport, type PushMessage } from "./apns";
import type { LevelAlertStore } from "./levelAlertStore";
import { missingNames, type PushDelivery } from "../shared/levelAlertWords";
import { etTimeLabel } from "../shared/etTime";

type EnvLike = Record<string, string | undefined>;

export interface PushOutcome {
  delivery: PushDelivery;
  line: string;
  results: Array<{ device: string; ok: boolean; removed: boolean; reason: string | null }>;
}

let jwtFor: { fp: string; cache: ReturnType<typeof jwtCache> } | null = null;

export async function pushToDevices(o: {
  store: LevelAlertStore;
  message: PushMessage;
  nowMs?: number;
  env?: EnvLike;
  transport?: ApnsTransport;
  sleep?: (ms: number) => Promise<void>;
  /** Only this device (the test push from one iPhone). */
  onlyToken?: string | null;
  collapseId?: string | null;
  now?: () => number;
}): Promise<PushOutcome> {
  const now = o.now ?? (() => Date.now());
  const cfgR = readApnsConfig(o.env ?? process.env);
  if (!cfgR.ok) return { delivery: "not_set_up", line: `Not pushed: push is not set up on the server (${missingNames(cfgR)}).`, results: [] };
  const cfg = cfgR.cfg;
  const devices = o.store.devices().filter((d) => !o.onlyToken || d.token === o.onlyToken);
  if (!devices.length) return { delivery: "no_device", line: o.onlyToken ? "Not pushed: this iPhone is not registered for push." : "Not pushed: no iPhone has turned push on.", results: [] };
  const fp = `${cfg.keyId}|${cfg.teamId}`;
  if (!jwtFor || jwtFor.fp !== fp) jwtFor = { fp, cache: jwtCache(cfg) };
  const deps = { cfg, transport: o.transport ?? http2Transport(), jwt: jwtFor.cache, now, sleep: o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms))) };
  const results: PushOutcome["results"] = [];
  for (const d of devices) {
    const r = await sendToToken(deps, d.token, o.message, { env: d.env, collapseId: o.collapseId ?? null });
    const t = now();
    if (r.ok) o.store.markDevice(d.token, { ok: true, env: r.env, error: null, nowMs: t });
    else if (r.invalid) o.store.removeDevice(d.token);
    else o.store.markDevice(d.token, { ok: false, env: null, error: r.reason ?? (r.status ? `HTTP ${r.status}` : "no answer"), nowMs: t });
    results.push({ device: tokenId(d.token), ok: r.ok, removed: r.invalid, reason: r.ok ? null : r.reason ?? (r.status ? `HTTP ${r.status}` : "no answer") });
  }
  const ok = results.filter((r) => r.ok).length, removed = results.filter((r) => r.removed).length;
  const failed = results.filter((r) => !r.ok);
  const removedLine = removed ? ` ${removed} device token${removed === 1 ? "" : "s"} APNs no longer accepts ${removed === 1 ? "was" : "were"} removed.` : "";
  const plural = (n: number) => `${n} iPhone${n === 1 ? "" : "s"}`;
  if (ok === results.length) return { delivery: "pushed", line: `Pushed to ${plural(ok)} at ${etTimeLabel(now())}.`, results };
  const why = [...new Set(failed.map((f) => f.reason ?? "no answer"))].join(", ");
  if (ok > 0) return { delivery: "partly_pushed", line: `Pushed to ${ok} of ${plural(results.length)} at ${etTimeLabel(now())}; APNs answered ${why} for the rest.${removedLine}`, results };
  return { delivery: "not_pushed", line: `Not pushed: APNs answered ${why}.${removedLine}`, results };
}
