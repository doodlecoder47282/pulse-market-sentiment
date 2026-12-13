// client/src/components/widgetLayoutStore.ts
//
// The fixed tabs' Customize layouts and their saving (docs/HMDI_FRAMEWORK.md section 6), shared by WidgetStack and
// any tab that needs to know what its stack shows (Outlook's Copy for AI says when a card is hidden or collapsed).
//   - Read from GET /api/layout/:tab (one react-query key per tab, so every reader shares one request).
//   - A change shows at once and is held here, per tab, until the server has it: it saves after 800 ms of stillness;
//     a failed save (network, 408, 429, 5xx) says "not saved, retrying" and tries again (2, 5, 10, 20, then every
//     30 seconds); a refusal (any other 4xx) says "not saved" with the server's reason and keeps the change on screen.
//     Nothing is lost silently, and leaving the page while a change waits asks first.
//   - Demo edition: the server is read-only, so a change stays on this screen for the visit ("demo: not saved") and
//     nothing is sent.
//   - The held change lives outside the component, so switching tabs before the 800 ms are up still saves it.
import { useMemo, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useEdition } from "@/lib/useEdition";
import { effectiveLayout, type StackLayout } from "@shared/widgetStack";
import { errorStatus, errorWords, saveOutcome } from "@shared/workspaceSync";

export type StackSaveState = "saved" | "saving" | "retrying" | "refused" | "demo";
export const STACK_SAVE_TEXT: Record<StackSaveState, string> = {
  saved: "saved",
  saving: "saving",
  retrying: "not saved, retrying",
  refused: "not saved",
  demo: "demo: not saved",
};
export const STACK_SAVE_DEBOUNCE_MS = 800;
const RETRY_MS = [2_000, 5_000, 10_000, 20_000, 30_000];

type Pending = { kind: "put"; layout: StackLayout } | { kind: "reset" };
interface TabState { pending: Pending | null; state: StackSaveState; error: string | null; attempt: number; timer: ReturnType<typeof setTimeout> | null; inflight: boolean; demo: boolean }

const tabs = new Map<string, TabState>();
const subs = new Set<() => void>();
let version = 0;
const emit = () => { version++; subs.forEach((f) => f()); };
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

const layoutKey = (tab: string) => ["/api/layout", tab] as const;

function st(tab: string): TabState {
  let s = tabs.get(tab);
  if (!s) { s = { pending: null, state: "saved", error: null, attempt: 0, timer: null, inflight: false, demo: false }; tabs.set(tab, s); }
  return s;
}

function schedule(tab: string, ms: number) {
  const s = st(tab);
  if (s.timer) clearTimeout(s.timer);
  s.timer = setTimeout(() => { s.timer = null; void flush(tab); }, ms);
}

async function flush(tab: string) {
  const s = st(tab);
  if (s.demo || s.inflight || !s.pending) return;
  const p = s.pending;
  s.inflight = true;
  s.state = s.attempt > 0 ? "retrying" : "saving";
  emit();
  try {
    if (p.kind === "reset") await apiRequest("DELETE", `/api/layout/${tab}`);
    else await apiRequest("PUT", `/api/layout/${tab}`, p.layout);
    queryClient.setQueryData(layoutKey(tab), p.kind === "reset" ? null : p.layout);
    if (s.pending === p) s.pending = null;
    s.attempt = 0;
    s.error = null;
    s.state = s.pending ? "saving" : "saved";
    s.inflight = false;
    emit();
    if (s.pending) schedule(tab, STACK_SAVE_DEBOUNCE_MS);
  } catch (e) {
    s.inflight = false;
    const outcome = saveOutcome(errorStatus(e));
    s.error = errorWords(e);
    if (outcome === "retry") {
      const wait = RETRY_MS[Math.min(s.attempt, RETRY_MS.length - 1)];
      s.attempt += 1;
      s.state = "retrying";
      emit();
      schedule(tab, wait);
    } else {
      // Refused for good: the change stays on screen with the reason; the next change tries again.
      s.attempt = 0;
      s.state = "refused";
      emit();
    }
  }
}

function change(tab: string, next: Pending, demo: boolean) {
  const s = st(tab);
  s.pending = next;
  s.demo = demo;
  if (demo) { s.state = "demo"; s.error = null; emit(); return; }
  if (s.state !== "retrying") s.state = "saving";
  s.error = s.state === "retrying" ? s.error : null;
  emit();
  // A retry already waiting keeps its own clock; anything else waits for 800 ms of stillness.
  if (s.state !== "retrying") schedule(tab, STACK_SAVE_DEBOUNCE_MS);
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", (e) => {
    for (const s of tabs.values()) if (!s.demo && s.pending) { e.preventDefault(); e.returnValue = ""; return; }
  });
}

/** The layout a tab's stack shows, its save state, and the actions that change it. */
export function useWidgetLayout(tab: string, defaults: readonly string[]) {
  const demo = useEdition() === "demo";
  const { data: saved } = useQuery<StackLayout | null>({
    queryKey: layoutKey(tab),
    queryFn: async () => {
      const r = await apiRequest("GET", `/api/layout/${tab}`);
      return r.json();
    },
    staleTime: 60_000,
  });
  const v = useSyncExternalStore(subscribe, () => version, () => version);
  const s = tabs.get(tab);
  const pending = s?.pending ?? null;
  const layout = useMemo(
    () => effectiveLayout(pending ? (pending.kind === "reset" ? null : pending.layout) : saved, defaults),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pending, saved, defaults, v],
  );
  // The demo never saves: its state says so whether or not a change is waiting.
  const state: StackSaveState = demo ? "demo" : s?.state ?? "saved";
  return {
    layout,
    state,
    error: s?.error ?? null,
    demo,
    /** A change is on screen that the server does not have (waiting, retrying, refused, or the demo's). */
    changed: !!pending,
    /** Show and save this layout. */
    set: (next: StackLayout) => change(tab, { kind: "put", layout: next }, demo),
    /** Back to the tab's defaults (the saved layout is deleted). */
    reset: () => change(tab, { kind: "reset" }, demo),
  };
}
