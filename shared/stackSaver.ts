// shared/stackSaver.ts
//
// How a fixed tab's Customize layout reaches the server (docs/HMDI_FRAMEWORK.md section 6), without React or the
// network, so every case is tested (tests/quant/widget-stack.test.ts). client/src/components/widgetLayoutStore.ts
// gives it the requests and the react-query cache.
//   - A change shows at once and is held per tab until the server has it: it is sent after 800 ms of stillness.
//   - Nothing is sent while the edition is unknown, nor ever on the demo (its line says "demo: not saved").
//   - A failed send (network, 408, 429, 5xx) says "not saved, retrying" and tries again (2, 5, 10, 20, then every
//     30 seconds). A refusal (any other 4xx) says "not saved" with the reason and keeps the change on screen; a newer
//     change made while the refused one was in flight is still sent.
//   - A send that lands writes the layout to the cache through `saved` (which first stops any read still in flight,
//     so an older order never comes back on screen); a newer change made meanwhile stays held and is sent next.
import type { Edition } from "./edition";
import type { StackLayout } from "./widgetStack";
import { errorStatus, errorWords, saveOutcome } from "./workspaceSync";

export type StackPending = { kind: "put"; layout: StackLayout } | { kind: "reset" };
export type StackSaveState = "saved" | "saving" | "retrying" | "refused" | "demo";
export const STACK_SAVE_DEBOUNCE_MS = 800;
export const STACK_RETRY_MS = [2_000, 5_000, 10_000, 20_000, 30_000];

export interface StackSaverDeps {
  /** PUT the layout, or DELETE it for a reset. Rejects with the request's error ("409: {...}", or a network error). */
  send(tab: string, p: StackPending): Promise<void>;
  /** The send landed: put it in the shared read (stopping a read in flight first). */
  saved(tab: string, p: StackPending): Promise<void> | void;
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
}

export interface StackTabState { pending: StackPending | null; state: StackSaveState; error: string | null }
interface TabState extends StackTabState { attempt: number; timer: unknown; inflight: boolean }

export function createStackSaver(deps: StackSaverDeps) {
  const tabs = new Map<string, TabState>();
  const subs = new Set<() => void>();
  let version = 0;
  let edition: "unknown" | "demo" | "live" = "unknown";
  const emit = () => { version++; subs.forEach((f) => f()); };

  const st = (tab: string): TabState => {
    let s = tabs.get(tab);
    if (!s) { s = { pending: null, state: "saved", error: null, attempt: 0, timer: null, inflight: false }; tabs.set(tab, s); }
    return s;
  };
  const schedule = (tab: string, ms: number) => {
    const s = st(tab);
    if (s.timer != null) deps.clearTimer(s.timer);
    s.timer = deps.setTimer(() => { s.timer = null; void flush(tab); }, ms);
  };

  async function flush(tab: string): Promise<void> {
    const s = st(tab);
    if (edition !== "live" || s.inflight || !s.pending) return;
    const p = s.pending;
    s.inflight = true;
    s.state = s.attempt > 0 ? "retrying" : "saving";
    emit();
    try {
      await deps.send(tab, p);
      await deps.saved(tab, p);
      if (s.pending === p) s.pending = null;
      s.attempt = 0;
      s.error = null;
      s.state = s.pending ? "saving" : "saved";
      s.inflight = false;
      emit();
      if (s.pending) schedule(tab, STACK_SAVE_DEBOUNCE_MS);
    } catch (e) {
      s.inflight = false;
      s.error = errorWords(e);
      if (saveOutcome(errorStatus(e)) === "retry") {
        const wait = STACK_RETRY_MS[Math.min(s.attempt, STACK_RETRY_MS.length - 1)];
        s.attempt += 1;
        s.state = "retrying";
        emit();
        schedule(tab, wait);
      } else {
        // Refused for good: the change stays on screen with the reason. A newer change made while this one was in
        // flight (its own flush returned early) is still sent.
        s.attempt = 0;
        s.state = "refused";
        emit();
        if (s.pending !== p) schedule(tab, STACK_SAVE_DEBOUNCE_MS);
      }
    }
  }

  return {
    /** The edition, once known: the demo never sends; the personal edition sends what waited for it. */
    setEdition(e: Edition | null): void {
      if (e == null) return;
      const next = e === "demo" ? "demo" : "live";
      if (next === edition) return;
      edition = next;
      for (const [tab, s] of tabs) {
        if (!s.pending) continue;
        if (next === "demo") { if (s.timer != null) { deps.clearTimer(s.timer); s.timer = null; } s.state = "demo"; s.error = null; }
        else if (!s.inflight) schedule(tab, STACK_SAVE_DEBOUNCE_MS);
      }
      emit();
    },
    /** Show this change and send it after 800 ms of stillness (never on the demo, never before the edition is known). */
    change(tab: string, p: StackPending): void {
      const s = st(tab);
      s.pending = p;
      if (edition === "demo") { s.state = "demo"; s.error = null; emit(); return; }
      if (s.state !== "retrying") { s.state = "saving"; s.error = null; }
      emit();
      // A retry already waiting keeps its own clock; anything else waits for 800 ms of stillness.
      if (s.state !== "retrying") schedule(tab, STACK_SAVE_DEBOUNCE_MS);
    },
    get(tab: string): StackTabState | null {
      const s = tabs.get(tab);
      return s ? { pending: s.pending, state: s.state, error: s.error } : null;
    },
    /** A change on screen the server does not have yet (the demo's never counts: it is never sent). */
    unsaved(): boolean {
      if (edition === "demo") return false;
      for (const s of tabs.values()) if (s.pending) return true;
      return false;
    },
    subscribe(f: () => void): () => void { subs.add(f); return () => { subs.delete(f); }; },
    version: () => version,
    flush,
  };
}
export type StackSaver = ReturnType<typeof createStackSaver>;
