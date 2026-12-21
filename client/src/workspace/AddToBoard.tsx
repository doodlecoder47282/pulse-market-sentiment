// client/src/workspace/AddToBoard.tsx
//
// "Add to a board" (docs/HMDI_FRAMEWORK.md section 4.3): from a fixed tab's Customize card, the card's panel goes onto
// a Workspace board the user picks, or onto a new one, without searching the Workspace's panel list.
//   - The boards come from the Workspace's own read (GET /api/workspace/boards, the same react-query key as
//     useBoards), and a save is the Workspace's own PUT naming the version it was made from: a board changed on another
//     device since is refused with 409, never overwritten; the boards are read again and the card says so.
//   - The board's rules hold: at most 40 panels, at most 30 boards, the 8-chain Schwab budget (shared/widgetStack.ts).
//   - A server with no boards yet gets the four presets first (as the Workspace would on its first visit), so adding a
//     card never stops the presets from being created.
//   - Demo edition: nothing is written; the card is on its board for this visit (handoff.ts) and the line says so.
//   - The result is said in words, with "Open on Workspace", which opens that board.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, LayoutGrid, Plus, X } from "lucide-react";
import { apiJson, queryClient } from "@/lib/queryClient";
import { useTickers } from "@/components/TickerContext";
import { isPanelKey, panelMeta, upgradeSavedPanels, type Board } from "@shared/workspacePanels";
import { addPanelToBoard, newBoardWith } from "@shared/widgetStack";
import { errorBody, errorStatus, errorWords, saveOutcome } from "@shared/workspaceSync";
import { seedBoards } from "./useBoards";
import { keepDemoBoard, requestBoard, withDemoChanges } from "./handoff";

const BOARDS_KEY = ["/api/workspace/boards"];
/** Controls: 44 px under 1024 px; text 13 px from 1024 px. */
const BTN = "inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border border-border/60 px-3 text-[13px] text-foreground/90 transition hover:border-emerald-500/50 hover:text-emerald-200 disabled:opacity-40 lg:min-h-[36px]";

type Outcome = { ok: true; boardId: string; boardName: string; text: string } | { ok: false; text: string };

const bodyOf = (b: Board) => ({ name: b.name, preset: b.preset, ticker: b.ticker, panels: b.panels, version: b.version });

export default function AddToBoard({ panelKey, onClose }: { panelKey: string; onClose: () => void }) {
  const { setActiveTab } = useTickers();
  const title = panelMeta(panelKey)?.title ?? panelKey;
  const read = useQuery<{ boards?: Board[]; demo?: boolean }>({
    queryKey: BOARDS_KEY,
    queryFn: () => apiJson("GET", "/api/workspace/boards"),
    staleTime: 30_000,
    retry: 1,
  });
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<Outcome | null>(null);
  const demo = read.data?.demo === true;
  const server = (Array.isArray(read.data?.boards) ? read.data!.boards! : []).map((b) => ({ ...b, panels: upgradeSavedPanels(b.preset, b.panels, b).filter((p) => isPanelKey(p.key)) }));
  // A server with no boards yet: the presets (created on the first save, as the Workspace's first visit would).
  const unseeded = !demo && read.isSuccess && server.length === 0;
  const boards: Board[] | null = demo ? withDemoChanges(seedBoards()) : read.isSuccess ? (unseeded ? seedBoards() : server) : null;

  const save = async (b: Board): Promise<Board> => {
    const r = await apiJson<{ board: Board }>("PUT", `/api/workspace/boards/${encodeURIComponent(b.id)}`, bodyOf(b));
    return { ...b, version: r.board.version, updatedAt: r.board.updatedAt };
  };

  const add = async (target: Board | "new") => {
    if (!boards || busy) return;
    const res = target === "new" ? newBoardWith(boards, panelKey, Date.now()) : addPanelToBoard(target, panelKey);
    if (!res.ok) { setOut({ ok: false, text: res.error }); return; }
    const name = res.board.name;
    if (demo) {
      keepDemoBoard(res.board);
      setOut({ ok: true, boardId: res.board.id, boardName: name, text: `${title} is on ${name} for this visit. Demo: boards are not saved.` });
      return;
    }
    setBusy(true);
    try {
      // The presets first on a server that has none (a create each, version 0; one another device made is kept).
      if (unseeded) {
        for (const seed of seedBoards()) {
          if (seed.id === res.board.id) continue;
          try { await save(seed); } catch (e) { if (saveOutcome(errorStatus(e)) !== "conflict") throw e; }
        }
      }
      const stored = await save(res.board);
      queryClient.setQueryData<{ boards?: Board[] }>(BOARDS_KEY, (cur) => {
        const list = Array.isArray(cur?.boards) ? cur!.boards!.filter((b) => b.id !== stored.id) : [];
        return { ...(cur ?? {}), boards: [...list, stored] };
      });
      setOut({ ok: true, boardId: stored.id, boardName: name, text: `${title} added to ${name}. Saved.` });
    } catch (e) {
      const outcome = saveOutcome(errorStatus(e));
      if (outcome === "conflict") {
        const deleted = !(errorBody(e)?.board);
        setOut({ ok: false, text: deleted ? `${name} was deleted on another device. The boards were read again; pick one.` : `${name} changed on another device. The boards were read again; try once more.` });
      } else {
        setOut({ ok: false, text: `Not saved: ${errorWords(e)}${outcome === "retry" ? ". Try again in a moment." : ""}` });
      }
    } finally {
      setBusy(false);
      void queryClient.invalidateQueries({ queryKey: BOARDS_KEY });
    }
  };

  return (
    <div className="mt-1.5 space-y-2 rounded-md border border-border/50 bg-background/60 p-2" data-testid={`widget-board-menu-${panelKey}`} role="group" aria-label={`Add ${title} to a Workspace board`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] text-muted-foreground">Add {title} to a board</span>
        <button type="button" aria-label="Close" onClick={onClose} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:text-foreground lg:h-8 lg:w-8"><X className="h-4 w-4" aria-hidden="true" /></button>
      </div>
      {!boards ? (
        <p className="text-[13px] text-muted-foreground" data-testid={`widget-board-state-${panelKey}`}>{read.isError ? `Boards not read: ${errorWords(read.error)}` : "Reading boards"}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {boards.map((b) => {
            const has = b.panels.some((p) => p.key === panelKey);
            return (
              <button key={b.id} type="button" className={BTN} disabled={busy} onClick={() => add(b)} data-testid={`widget-board-pick-${b.id}`}>
                <LayoutGrid className="h-4 w-4 shrink-0" aria-hidden="true" />
                {b.name}
                {has && <span className="text-[13px] text-muted-foreground">(has one)</span>}
              </button>
            );
          })}
          <button type="button" className={BTN} disabled={busy} onClick={() => add("new")} data-testid="widget-board-new">
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" /> New board
          </button>
        </div>
      )}
      {busy && <p className="text-[13px] text-muted-foreground" role="status">Saving</p>}
      {out && (
        <div role="status" className={`flex flex-wrap items-center gap-2 text-[13px] ${out.ok ? "text-emerald-200" : "text-amber-200"}`} data-testid={`widget-board-result-${panelKey}`} data-ok={out.ok ? "1" : "0"}>
          {out.ok && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
          <span className="min-w-0 flex-1">{out.text}</span>
          {out.ok && (
            <button type="button" className={BTN} data-testid="widget-board-open"
              onClick={() => { requestBoard(out.boardId); onClose(); setActiveTab("workspace"); }}>
              Open on Workspace
            </button>
          )}
        </div>
      )}
    </div>
  );
}
