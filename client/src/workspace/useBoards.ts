// client/src/workspace/useBoards.ts
//
// The Workspace boards and their saving (docs/HMDI_FRAMEWORK.md section 6):
//   - Read from GET /api/workspace/boards. A server with no boards yet gets the four presets, saved once.
//   - Every change saves after 800 ms of stillness (PUT one board, DELETE a deleted one). A failed save shows
//     "not saved, retrying" and tries again (2, 5, 10, 20, then every 30 seconds); nothing is dropped silently, and
//     leaving the page with a change not yet saved asks first.
//   - Demo edition: the presets come from the shared seed (shared/workspacePanels.ts) and nothing is ever written.
//   - Boards not read (the read failed): the presets are shown, read-only, until the read succeeds, so a board on the
//     server is never overwritten by a copy that was never read.
// A read that lands while nothing is waiting to be saved replaces the boards on screen (the iPhone and the Mac
// show the same boards); while a change is waiting, the change wins and is saved.
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiJson } from "@/lib/queryClient";
import { useEdition } from "@/lib/useEdition";
import { PRESETS, presetBoard, type Board } from "@shared/workspacePanels";

export type SaveState = "loading" | "saved" | "saving" | "retrying" | "demo" | "notread";
export const SAVE_DEBOUNCE_MS = 800;
const RETRY_MS = [2_000, 5_000, 10_000, 20_000, 30_000];

/** A request error as words: "500: {"message":"..."}" becomes the message. */
function errorWords(e: unknown): string {
  const raw = String((e as any)?.message ?? e ?? "the request failed").replace(/^\d{3}:\s*/, "");
  try { const j = JSON.parse(raw); if (j && typeof j.message === "string") return j.message.slice(0, 160); } catch { /* not JSON */ }
  return raw.slice(0, 160);
}

export function seedBoards(): Board[] {
  return PRESETS.map((p) => presetBoard(p.key)!).filter(Boolean);
}

/** The body the server checks (shared/workspacePanels.ts checkBoard). */
function bodyOf(b: Board) {
  return { name: b.name, preset: b.preset, ticker: b.ticker, panels: b.panels, version: b.version };
}

export function useBoards() {
  const edition = useEdition();
  const demo = edition === "demo";
  const [boards, setBoards] = useState<Board[] | null>(null);
  const [state, setState] = useState<SaveState>("loading");
  const [error, setError] = useState<string | null>(null);
  const boardsRef = useRef<Board[] | null>(null);
  boardsRef.current = boards;
  // Ids changed since their last save, with a change counter so a save that lands after a newer change keeps it dirty.
  const dirty = useRef(new Map<string, number>());
  const deleted = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inflight = useRef(false);
  const attempt = useRef(0);

  const read = useQuery<{ boards: Board[] }>({
    queryKey: ["/api/workspace/boards"],
    queryFn: () => apiJson("GET", "/api/workspace/boards"),
    enabled: edition != null && !demo,
    retry: 2,
    retryDelay: 3_000,
    refetchOnWindowFocus: true,
    // While the read has failed, keep asking (the board is read-only until it lands).
    refetchInterval: (q) => (q.state.status === "error" ? 15_000 : false),
    staleTime: 30_000,
  });

  const pending = () => dirty.current.size > 0 || deleted.current.size > 0 || inflight.current;

  const flush = useCallback(async () => {
    if (demo || inflight.current) return;
    if (!pending()) { setState("saved"); return; }
    inflight.current = true;
    setState(attempt.current > 0 ? "retrying" : "saving");
    try {
      for (const id of [...deleted.current]) {
        await apiJson("DELETE", `/api/workspace/boards/${encodeURIComponent(id)}`);
        deleted.current.delete(id);
      }
      for (const [id, seq] of [...dirty.current]) {
        const b = boardsRef.current?.find((x) => x.id === id);
        if (!b) { dirty.current.delete(id); continue; }
        const r = await apiJson<{ board: Board }>("PUT", `/api/workspace/boards/${encodeURIComponent(id)}`, bodyOf(b));
        setBoards((cur) => cur?.map((x) => (x.id === id ? { ...x, version: r.board.version, updatedAt: r.board.updatedAt } : x)) ?? cur);
        if (dirty.current.get(id) === seq) dirty.current.delete(id);
      }
      attempt.current = 0;
      setError(null);
      inflight.current = false;
      if (pending()) { schedule(); } else setState("saved");
    } catch (e: any) {
      inflight.current = false;
      const wait = RETRY_MS[Math.min(attempt.current, RETRY_MS.length - 1)];
      attempt.current += 1;
      setError(errorWords(e));
      setState("retrying");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => { void flush(); }, wait);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo]);

  const schedule = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    if (attempt.current === 0) setState("saving");
    timer.current = setTimeout(() => { void flush(); }, SAVE_DEBOUNCE_MS);
  }, [flush]);

  // Demo: the presets from the shared seed, never written.
  useEffect(() => {
    if (demo) { setBoards((cur) => cur ?? seedBoards()); setState("demo"); }
  }, [demo]);

  // The server's boards: adopted whenever nothing is waiting to be saved.
  useEffect(() => {
    if (demo || !read.data || pending()) return;
    const server = Array.isArray(read.data.boards) ? read.data.boards : [];
    if (server.length === 0) {
      // A new server: the four presets, saved once.
      const seed = seedBoards();
      setBoards(seed);
      seed.forEach((b) => dirty.current.set(b.id, 1));
      schedule();
    } else {
      setBoards(server);
      setState("saved");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [read.data, demo]);

  // The read failed before any boards were read: show the presets, read-only.
  useEffect(() => {
    if (demo || read.data || !read.isError) return;
    setBoards((cur) => cur ?? seedBoards());
    setState("notread");
    setError(errorWords(read.error));
  }, [demo, read.data, read.isError, read.error]);

  // Leaving with a change not yet saved asks first.
  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent) => { if (!demo && pending()) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", onLeave);
    return () => { window.removeEventListener("beforeunload", onLeave); if (timer.current) clearTimeout(timer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo]);

  const readOnly = state === "notread" || state === "loading";

  const touch = useCallback((id: string) => {
    if (demo) return;
    dirty.current.set(id, (dirty.current.get(id) ?? 0) + 1);
    schedule();
  }, [demo, schedule]);

  const update = useCallback((id: string, fn: (b: Board) => Board) => {
    if (readOnly) return;
    setBoards((cur) => cur?.map((b) => (b.id === id ? fn(b) : b)) ?? cur);
    touch(id);
  }, [readOnly, touch]);

  const create = useCallback((b: Board) => {
    if (readOnly) return;
    setBoards((cur) => [...(cur ?? []), b]);
    deleted.current.delete(b.id);
    touch(b.id);
  }, [readOnly, touch]);

  const remove = useCallback((id: string) => {
    if (readOnly) return;
    setBoards((cur) => cur?.filter((b) => b.id !== id) ?? cur);
    dirty.current.delete(id);
    if (!demo) { deleted.current.add(id); schedule(); }
  }, [readOnly, demo, schedule]);

  return { boards, state, error, demo, readOnly, update, create, remove };
}
