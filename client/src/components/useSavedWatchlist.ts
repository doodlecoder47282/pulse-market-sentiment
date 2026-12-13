// The Chart tab's watchlist, saved on the server (HMDI-2). Kept apart from TickerContext so the context itself stays
// small: this hook owns the list, its sync (shared/watchSync.ts: no save before the saved list is read, queued
// changes, version checks with 409 adoption, retries with backoff) and its save state.
import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest, transportRequest } from "@/lib/queryClient";
import { DEFAULT_WATCHLIST, cleanLabel, normalizeWatchSymbol, type WatchEntry } from "@shared/watchlist";
import { createWatchSync, type PutResult, type WatchServerList, type WatchSyncState } from "@shared/watchSync";

/** Where the watchlist stands against the server, for the panel's chips. */
export type WatchSaveState = {
  state: WatchSyncState["phase"];
  reason: string | null;
  /** A short notice: the list changed on another device and was adopted. */
  notice: string | null;
  updatedAtMs: number | null;
  /** The last add was refused: the list is at its cap. */
  full: boolean;
};

async function putList(body: { symbols: WatchEntry[]; baseVersion: number }): Promise<PutResult> {
  try {
    // The raw response (a 409 carries the list as saved): transportRequest adds the access key and does not throw.
    const res = await transportRequest("PUT", "/api/watchlist", body);
    const json = await res.json().catch(() => null);
    if (res.status === 200 && json) return { status: 200, body: json as WatchServerList };
    if (res.status === 409 && json) return { status: 409, body: json as WatchServerList };
    return { status: "error", reason: `${res.status}: ${String(json?.message ?? res.statusText).slice(0, 120)}` };
  } catch (e) {
    return { status: "error", reason: String((e as Error)?.message ?? e).slice(0, 120) };
  }
}

export function useSavedWatchlist() {
  const [sync, setSync] = useState<WatchSyncState>({ list: DEFAULT_WATCHLIST.map((e) => ({ ...e })), phase: "loading", reason: null, notice: null, version: null, updatedAtMs: null });
  const [full, setFull] = useState(false);
  const ref = useRef<ReturnType<typeof createWatchSync> | null>(null);
  useEffect(() => {
    const s = createWatchSync(DEFAULT_WATCHLIST, {
      get: async () => (await apiRequest("GET", "/api/watchlist")).json(),
      put: putList,
      schedule: (fn, ms) => { const t = setTimeout(fn, ms); return () => clearTimeout(t); },
      onState: setSync,
    });
    ref.current = s;
    s.start();
    return () => s.stop();
  }, []);
  /** Adds the ticker and returns its spelling; null when it is not a ticker or the list is full. */
  const add = useCallback((sym: string, label?: string): string | null => {
    const s = normalizeWatchSymbol(sym);
    if (!s || !ref.current) return null;
    const ok = ref.current.change({ kind: "add", entry: { symbol: s, label: cleanLabel(label, s) } });
    setFull(!ok);
    return ok ? s : null;
  }, []);
  const remove = useCallback((sym: string) => { ref.current?.change({ kind: "remove", symbol: sym }); setFull(false); }, []);
  const retry = useCallback(() => ref.current?.retry(), []);
  const save: WatchSaveState = { state: sync.phase, reason: sync.reason, notice: sync.notice, updatedAtMs: sync.updatedAtMs, full };
  return { list: sync.list, save, add, remove, retry };
}
