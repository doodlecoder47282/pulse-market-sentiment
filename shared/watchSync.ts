// The watchlist's sync with the server (TickerContext uses it; tests/quant/watchlist.test.ts drives it). Pure: the
// requests and the timer are passed in.
//
// Rules (review of #369):
// - Nothing is saved before the saved list has been read. A failed read is tried again with backoff (2 s doubling to
//   60 s) and never followed by a save: the defaults shown meanwhile are never written over the saved list.
// - Changes made before the list is in hand are queued and applied to the server's list once it arrives.
// - Every save carries the version it was based on. A save the server refuses as stale (409: changed on another
//   device) is not retried: the server's list is adopted and a short notice says so.
// - One save at a time; changes made while one is in flight go in the next.

import { WATCHLIST_MAX, type WatchEntry } from "./watchlist";

export type WatchOp = { kind: "add"; entry: WatchEntry } | { kind: "remove"; symbol: string };

export function applyWatchOps(list: readonly WatchEntry[], ops: readonly WatchOp[]): WatchEntry[] {
  let out = list.slice();
  for (const op of ops) {
    if (op.kind === "add") { if (!out.some((e) => e.symbol === op.entry.symbol) && out.length < WATCHLIST_MAX) out.push(op.entry); }
    else out = out.filter((e) => e.symbol !== op.symbol);
  }
  return out;
}

/** Wait before the next try after `attempt` failures: 2 s doubling, at most 60 s. */
export function watchRetryMs(attempt: number): number { return Math.min(60_000, 2_000 * 2 ** Math.max(0, attempt)); }

export type WatchSyncPhase = "loading" | "not_read" | "default" | "saved" | "saving" | "not_saved" | "demo";
export interface WatchSyncState { list: WatchEntry[]; phase: WatchSyncPhase; reason: string | null; notice: string | null; version: number | null; updatedAtMs: number | null }
export interface WatchServerList { symbols: WatchEntry[]; saved: boolean; version: number; updatedAtMs: number | null; storedIn: "server" | "demo" }
export type PutResult = { status: 200; body: WatchServerList } | { status: 409; body: WatchServerList } | { status: "error"; reason: string };

export interface WatchSyncIo {
  get(): Promise<WatchServerList>;
  put(body: { symbols: WatchEntry[]; baseVersion: number }): Promise<PutResult>;
  schedule(fn: () => void, ms: number): () => void;
  onState(s: WatchSyncState): void;
}

export const STALE_NOTICE = "The list changed on another device: this is the saved list now. Your last change was not saved.";

export function createWatchSync(defaults: readonly WatchEntry[], io: WatchSyncIo) {
  let server: { list: WatchEntry[]; version: number } | null = null;
  let demo = false;
  let pending: WatchOp[] = [];
  let inFlight = false;
  let getTries = 0, putTries = 0;
  let cancelTimer: (() => void) | null = null;
  let phase: WatchSyncPhase = "loading";
  let reason: string | null = null, notice: string | null = null, updatedAtMs: number | null = null;
  let stopped = false;

  const list = () => applyWatchOps(server ? server.list : defaults, pending);
  const emit = () => { if (!stopped) io.onState({ list: list(), phase, reason, notice, version: server?.version ?? null, updatedAtMs }); };
  const later = (fn: () => void, ms: number) => { cancelTimer?.(); cancelTimer = io.schedule(() => { cancelTimer = null; fn(); }, ms); };

  async function load(): Promise<void> {
    if (stopped) return;
    try {
      const r = await io.get();
      if (stopped) return;
      getTries = 0;
      demo = r.storedIn === "demo";
      server = { list: r.symbols.slice(), version: r.version };
      updatedAtMs = r.updatedAtMs;
      phase = demo ? "demo" : r.saved ? "saved" : "default";
      reason = demo ? "the sample edition saves nothing" : null;
      emit();
      void flush();
    } catch (e) {
      if (stopped) return;
      phase = "not_read";
      reason = `the saved list was not read (${String((e as Error)?.message ?? e).replace(/\s+/g, " ").slice(0, 100)}); trying again`;
      emit();
      later(() => void load(), watchRetryMs(getTries++));
    }
  }

  async function flush(): Promise<void> {
    if (stopped || !server || demo || inFlight || !pending.length) return;
    inFlight = true;
    const sent = pending.slice();
    const base = server.version;
    phase = "saving"; reason = null; emit();
    const r = await io.put({ symbols: applyWatchOps(server.list, sent), baseVersion: base });
    inFlight = false;
    if (stopped) return;
    if (r.status === 200) {
      putTries = 0;
      server = { list: r.body.symbols.slice(), version: r.body.version };
      pending = pending.slice(sent.length);
      updatedAtMs = r.body.updatedAtMs;
      phase = "saved"; emit();
      void flush();
    } else if (r.status === 409) {
      putTries = 0;
      server = { list: r.body.symbols.slice(), version: r.body.version };
      pending = [];
      updatedAtMs = r.body.updatedAtMs;
      phase = "saved"; notice = STALE_NOTICE; emit();
    } else {
      phase = "not_saved"; reason = r.reason; emit();
      later(() => void flush(), watchRetryMs(putTries++));
    }
  }

  return {
    start() { emit(); void load(); },
    stop() { stopped = true; cancelTimer?.(); },
    /** Apply a change now; it is saved once the list is in hand. Returns false when the list is full. */
    change(op: WatchOp): boolean {
      const before = list();
      if (op.kind === "add" && !before.some((e) => e.symbol === op.entry.symbol) && before.length >= WATCHLIST_MAX) return false;
      pending.push(op);
      notice = null;
      if (demo) { phase = "demo"; reason = "the sample edition saves nothing"; }
      emit();
      void flush();
      return true;
    },
    /** Try again now: the read when the list is not in hand, else the save. */
    retry() { cancelTimer?.(); cancelTimer = null; if (!server) void load(); else { putTries = 0; void flush(); } },
    dismissNotice() { notice = null; emit(); },
    list,
  };
}
