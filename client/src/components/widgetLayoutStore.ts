// client/src/components/widgetLayoutStore.ts
//
// The fixed tabs' Customize layouts and their saving (docs/HMDI_FRAMEWORK.md section 6), shared by WidgetStack and
// any tab that needs to know what its stack shows (Outlook's Copy for AI says when a card is hidden or collapsed).
//   - Read from GET /api/layout/:tab (one react-query key per tab, so every reader shares one request). Until that read
//     has answered (a layout or none saved) and the edition is known, the stack cannot be changed: a change built on
//     the defaults would overwrite the layout saved on another device. A failed read says so and retries.
//   - Saving is shared/stackSaver.ts: 800 ms of stillness, retries, refusals kept on screen with their reason, nothing
//     sent while the edition is unknown or on the demo ("demo: not saved"). The held change lives outside the
//     component, so switching tabs before the 800 ms are up still saves it, and leaving the page while a change
//     waits asks first.
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useWorkspaceEdition } from "@/workspace/useBoards";
import { effectiveLayout, type StackLayout } from "@shared/widgetStack";
import { createStackSaver, type StackSaveState } from "@shared/stackSaver";

export type { StackSaveState } from "@shared/stackSaver";
export { STACK_SAVE_DEBOUNCE_MS } from "@shared/stackSaver";
export const STACK_SAVE_TEXT: Record<StackSaveState, string> = {
  saved: "saved",
  saving: "saving",
  retrying: "not saved, retrying",
  refused: "not saved",
  demo: "demo: not saved",
};

const layoutKey = (tab: string) => ["/api/layout", tab] as const;

const saver = createStackSaver({
  send: async (tab, p) => {
    if (p.kind === "reset") await apiRequest("DELETE", `/api/layout/${tab}`);
    else await apiRequest("PUT", `/api/layout/${tab}`, p.layout);
  },
  // A read still in flight is stopped first, so it cannot put the older order back on screen.
  saved: async (tab, p) => {
    await queryClient.cancelQueries({ queryKey: layoutKey(tab) });
    queryClient.setQueryData(layoutKey(tab), p.kind === "reset" ? null : p.layout);
  },
  setTimer: (fn, ms) => setTimeout(fn, ms),
  clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
});

if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", (e) => {
    if (saver.unsaved()) { e.preventDefault(); e.returnValue = ""; }
  });
}

/** The layout a tab's stack shows, whether it can be changed yet, its save state, and the actions that change it. */
export function useWidgetLayout(tab: string, defaults: readonly string[]) {
  // The same retrying edition read the Workspace boards use: nothing is sent until it is known.
  const edition = useWorkspaceEdition();
  useEffect(() => { saver.setEdition(edition); }, [edition]);
  const demo = edition === "demo";
  const read = useQuery<StackLayout | null>({
    queryKey: layoutKey(tab),
    queryFn: async () => {
      const r = await apiRequest("GET", `/api/layout/${tab}`);
      return r.json();
    },
    staleTime: 60_000,
    retry: 3,
    retryDelay: (n) => Math.min(15_000, 1_000 * 2 ** n),
    // While the read has failed, keep asking (the stack cannot be changed until it lands).
    refetchInterval: (q) => (q.state.status === "error" ? 20_000 : false),
  });
  // Answered: a layout, or null for none saved. A later failed refresh keeps the answer it had.
  const loaded = read.data !== undefined;
  const readFailed = !loaded && read.isError;
  const ready = loaded && edition != null;
  const v = useSyncExternalStore(saver.subscribe, saver.version, saver.version);
  const s = saver.get(tab);
  const pending = s?.pending ?? null;
  const layout = useMemo(
    () => effectiveLayout(pending ? (pending.kind === "reset" ? null : pending.layout) : read.data, defaults),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pending, read.data, defaults, v],
  );
  // The demo never saves: its state says so whether or not a change is waiting.
  const state: StackSaveState = demo ? "demo" : s?.state ?? "saved";
  return {
    layout,
    state,
    error: s?.error ?? null,
    demo,
    /** The saved layout has been read and the edition is known: the stack can be changed. */
    ready,
    /** The read failed and is being retried (the stack shows its defaults and cannot be changed). */
    readFailed,
    retryRead: () => { void read.refetch(); },
    /** A change is on screen that the server does not have (waiting, retrying, refused, or the demo's). */
    changed: !!pending,
    /** Show and save this layout (refused until ready). */
    set: (next: StackLayout) => { if (ready) saver.change(tab, { kind: "put", layout: next }); },
    /** Back to the tab's defaults (the saved layout is deleted; refused until ready). */
    reset: () => { if (ready) saver.change(tab, { kind: "reset" }); },
  };
}
