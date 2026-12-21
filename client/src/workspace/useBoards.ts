// client/src/workspace/useBoards.ts
//
// The Workspace boards and their saving (docs/HMDI_FRAMEWORK.md section 6; the rules in shared/workspaceSync.ts):
//   - Read from GET /api/workspace/boards. A server with no boards yet gets the four presets, saved once (as creates,
//     version 0: a second device seeding at the same moment is refused and adopts the first one's boards).
//   - Every change saves after 800 ms of stillness, naming the version it was made from. The server refuses a save
//     from an older version with 409 and its stored copy: the copy is adopted, the boards are read again, and a
//     notice says the last change was not saved. A refused save is never retried.
//   - Network failures, 408, 429 and 5xx retry (2, 5, 10, 20, then every 30 seconds) with "not saved, retrying".
//     Any other refusal (a 4xx) is final for that board: its reason stays on screen and the other boards save on.
//   - A read that lands takes the server's copy of every board without a change waiting to be saved; the iPhone and
//     the Mac show the same boards. Leaving the page asks first only while a change is waiting to be retried.
//   - Demo edition: the presets come from the shared seed and nothing is ever written (a card added from another tab's
//     Customize during the visit is on its board: handoff.ts).
//   - The edition read retries with backoff; if the server has not answered in 5 seconds, or the boards read fails,
//     the presets are shown read-only with a line saying why, until the read lands. A board on the server is never
//     overwritten by a copy that was never read.
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiJson, apiRequest, queryClient } from "@/lib/queryClient";
import { parseEdition, type Edition } from "@shared/edition";
import { PRESETS, isPanelKey, presetBoard, upgradeSavedPanels, type Board } from "@shared/workspacePanels";
import { canCreateBoard, conflictNotice, keptAddNotice, errorBody, errorStatus, errorWords, leaveAction, mergeRead, saveOutcome } from "@shared/workspaceSync";
import { withDemoChanges } from "./handoff";

export type SaveState = "loading" | "saved" | "saving" | "retrying" | "demo" | "notread" | "refused";
export const SAVE_DEBOUNCE_MS = 800;
const RETRY_MS = [2_000, 5_000, 10_000, 20_000, 30_000];
const EDITION_WAIT_MS = 5_000;
const BOARDS_KEY = ["/api/workspace/boards"];

export function seedBoards(): Board[] {
  return PRESETS.map((p) => presetBoard(p.key)!).filter(Boolean);
}

/** The body the server checks (shared/workspacePanels.ts checkBoard). */
function bodyOf(b: Board) {
  return { name: b.name, preset: b.preset, ticker: b.ticker, panels: b.panels, version: b.version };
}

/** The edition, read with retries (a failed /api/health is not cached as "unknown" for long). Also used by the fixed
 *  tabs' Customize stacks (widgetLayoutStore.ts), which send nothing until it is known. */
export function useWorkspaceEdition(): Edition | null {
  const { data } = useQuery<Edition>({
    queryKey: ["/api/health", "edition", "workspace"],
    queryFn: async () => {
      const r = await apiRequest("GET", "/api/health");
      const e = parseEdition((await r.json())?.edition);
      if (!e) throw new Error("no edition in /api/health");
      return e;
    },
    staleTime: 10 * 60_000,
    retry: 6,
    retryDelay: (n) => Math.min(15_000, 1_000 * 2 ** n),
    refetchInterval: (q) => (q.state.status === "error" ? 20_000 : false),
  });
  return data ?? null;
}

export function useBoards() {
  const edition = useWorkspaceEdition();
  const demo = edition === "demo";
  const [boards, setBoards] = useState<Board[] | null>(null);
  const [state, setState] = useState<SaveState>("loading");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [refused, setRefused] = useState<Record<string, string>>({});
  const [serverCount, setServerCount] = useState<number | null>(null);
  const [late, setLate] = useState(false);
  const boardsRef = useRef<Board[] | null>(null);
  boardsRef.current = boards;
  // Ids changed since their last save, with a change counter so a save that lands after a newer change keeps it dirty.
  const dirty = useRef(new Map<string, number>());
  const deleted = useRef(new Set<string>());
  const flying = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inflight = useRef(false);
  const attempt = useRef(0);
  // The tab was left (unmounted) with a change still to send: when it lands, the boards are read again.
  const left = useRef(false);
  // Changes to make again on the adopted copy when a save is refused with 409 (update's `again`), by board id.
  const redo = useRef(new Map<string, Array<(b: Board) => Board | null>>());

  useEffect(() => { const t = setTimeout(() => setLate(true), EDITION_WAIT_MS); return () => clearTimeout(t); }, []);

  const read = useQuery<{ boards: Board[] }>({
    queryKey: BOARDS_KEY,
    queryFn: () => apiJson("GET", "/api/workspace/boards"),
    enabled: edition != null && !demo,
    retry: 2,
    retryDelay: 3_000,
    refetchOnWindowFocus: true,
    // While the read has failed, keep asking (the board is read-only until it lands).
    refetchInterval: (q) => (q.state.status === "error" ? 15_000 : false),
    staleTime: 30_000,
  });

  const waiting = () => new Set<string>([...dirty.current.keys(), ...flying.current]);
  const retryable = () => dirty.current.size > 0 || deleted.current.size > 0;

  const flush = useCallback(async () => {
    if (demo || inflight.current) return;
    if (!retryable()) { setState("saved"); return; }
    inflight.current = true;
    setState(attempt.current > 0 ? "retrying" : "saving");
    let retry: unknown = null;
    let reread = false;
    for (const id of [...deleted.current]) {
      try {
        await apiJson("DELETE", `/api/workspace/boards/${encodeURIComponent(id)}`);
        deleted.current.delete(id);
      } catch (e) {
        if (saveOutcome(errorStatus(e)) === "retry") retry = e;
        else deleted.current.delete(id);
      }
    }
    for (const [id, seq] of [...dirty.current]) {
      const b = boardsRef.current?.find((x) => x.id === id);
      if (!b) { dirty.current.delete(id); continue; }
      flying.current.add(id);
      try {
        const r = await apiJson<{ board: Board }>("PUT", `/api/workspace/boards/${encodeURIComponent(id)}`, bodyOf(b));
        setBoards((cur) => cur?.map((x) => (x.id === id ? { ...x, version: r.board.version, updatedAt: r.board.updatedAt } : x)) ?? cur);
        // The next save of this board names the version just stored.
        if (boardsRef.current) boardsRef.current = boardsRef.current.map((x) => (x.id === id ? { ...x, version: r.board.version } : x));
        if (dirty.current.get(id) === seq) { dirty.current.delete(id); redo.current.delete(id); }
        setRefused((cur) => { if (!(id in cur)) return cur; const n = { ...cur }; delete n[id]; return n; });
      } catch (e) {
        const outcome = saveOutcome(errorStatus(e));
        if (outcome === "retry") retry = e;
        else if (outcome === "conflict") {
          // Changed, created or deleted on another device: adopt the stored copy, say so, never retry this save.
          dirty.current.delete(id);
          const stored = (errorBody(e)?.board ?? null) as Board | null;
          // The changes marked to be made again (a new panel), once each, on the adopted copy; that copy is then saved.
          let kept = stored;
          for (const fn of stored ? redo.current.get(id) ?? [] : []) { const r = fn(kept!); if (r) kept = r; }
          redo.current.delete(id);
          setBoards((cur) => (cur ? (kept ? cur.map((x) => (x.id === id ? kept! : x)) : cur.filter((x) => x.id !== id)) : cur));
          if (kept && kept !== stored) {
            if (boardsRef.current) boardsRef.current = boardsRef.current.map((x) => (x.id === id ? kept! : x));
            dirty.current.set(id, 1);
            setNotice(keptAddNotice(b.name));
          } else setNotice(conflictNotice(b.name, !stored));
          reread = true;
        } else {
          // Refused for good (a 4xx): keep the board as it is on screen, keep the reason on screen, save the others.
          dirty.current.delete(id);
          setRefused((cur) => ({ ...cur, [id]: errorWords(e) }));
        }
      } finally {
        flying.current.delete(id);
      }
    }
    inflight.current = false;
    if (reread) void queryClient.invalidateQueries({ queryKey: BOARDS_KEY });
    if (retry) {
      const wait = RETRY_MS[Math.min(attempt.current, RETRY_MS.length - 1)];
      attempt.current += 1;
      setError(errorWords(retry));
      setState("retrying");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => { void flush(); }, wait);
      return;
    }
    attempt.current = 0;
    setError(null);
    if (retryable()) schedule(); else setState("saved");
    if (left.current && !retryable()) { left.current = false; void queryClient.invalidateQueries({ queryKey: BOARDS_KEY }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo]);

  const schedule = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    if (attempt.current === 0) setState("saving");
    timer.current = setTimeout(() => { void flush(); }, SAVE_DEBOUNCE_MS);
  }, [flush]);

  // Demo: the presets from the shared seed, never written.
  useEffect(() => {
    // A card added from another tab's Customize during this visit is on its board (handoff.ts); nothing is written.
    if (demo) { setBoards((cur) => cur ?? withDemoChanges(seedBoards())); setState("demo"); setError(null); }
  }, [demo]);

  // The server's boards, merged: every board without a change waiting takes the server's copy.
  useEffect(() => {
    // Only once the edition is known and not the demo: the boards reply can already be in the cache (another tab's
    // "Add to a board" reads the same key), and the demo's reply (no boards, demo: true) is never merged or seeded.
    if (demo || edition == null || !read.data || (read.data as { demo?: boolean }).demo === true) return;
    // A panel key this build does not know (a retired slot, a board saved by a newer build) is upgraded or left out,
    // so one stale panel never breaks a board (shared/workspacePanels.ts upgradeSavedPanels).
    const server = (Array.isArray(read.data.boards) ? read.data.boards : []).map((b) => ({ ...b, panels: upgradeSavedPanels(b.preset, b.panels, b).filter((p) => isPanelKey(p.key)) }));
    setServerCount(server.length);
    const merged = mergeRead(boardsRef.current, server, waiting(), deleted.current);
    if (merged.length === 0) {
      // A new server (or every board deleted elsewhere): the four presets, saved once as creates.
      const seed = seedBoards();
      setBoards(seed);
      seed.forEach((b) => dirty.current.set(b.id, (dirty.current.get(b.id) ?? 0) + 1));
      schedule();
    } else {
      setBoards(merged);
      boardsRef.current = merged;
      if (!retryable() && !inflight.current) { setState("saved"); setError(null); }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [read.data, demo, edition]);

  // Not read: the boards read failed, or the server has not said what it is after 5 seconds. Read-only presets.
  const unread = !demo && !read.data && (read.isError || (edition == null && late));
  useEffect(() => {
    if (!unread) return;
    setBoards((cur) => cur ?? seedBoards());
    setState("notread");
    setError(read.isError ? errorWords(read.error) : "the server has not answered yet");
  }, [unread, read.isError, read.error]);

  // Leaving the page with a change waiting to be retried asks first. Leaving the tab (unmount) sends a change still
  // waiting for its 800 ms now, rather than dropping it with the timer (shared/workspaceSync.ts leaveAction); once
  // it lands the boards are read again, so the Workspace shows it when it opens next.
  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent) => { if (!demo && retryable()) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", onLeave);
    return () => {
      window.removeEventListener("beforeunload", onLeave);
      if (timer.current) { clearTimeout(timer.current); timer.current = null; }
      if (leaveAction({ demo, waiting: dirty.current.size + deleted.current.size }) === "flush") {
        left.current = true;
        void flush();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo]);

  const readOnly = state === "notread" || state === "loading";

  const touch = useCallback((id: string) => {
    if (demo) return;
    dirty.current.set(id, (dirty.current.get(id) ?? 0) + 1);
    setRefused((cur) => { if (!(id in cur)) return cur; const n = { ...cur }; delete n[id]; return n; });
    schedule();
  }, [demo, schedule]);

  // `again`: when this change's save is refused because the board changed on another device (409), it is made again,
  // once, on the copy adopted from the server (Add panel: the reader's new panel is not lost).
  const update = useCallback((id: string, fn: (b: Board) => Board, again?: (b: Board) => Board | null) => {
    if (readOnly) return;
    setBoards((cur) => cur?.map((b) => (b.id === id ? fn(b) : b)) ?? cur);
    if (again) redo.current.set(id, [...(redo.current.get(id) ?? []), again]);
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

  const canCreate = canCreateBoard(boards?.length ?? 0, demo ? null : serverCount);

  return { boards, state, error, notice, clearNotice: () => setNotice(null), refused, demo, readOnly, canCreate, update, create, remove };
}
