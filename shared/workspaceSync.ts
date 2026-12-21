// shared/workspaceSync.ts
//
// How the Workspace client keeps its boards in step with the server (client/src/workspace/useBoards.ts), as pure
// functions so every case is tested (tests/quant/workspace-sync.test.ts):
//   - what a failed save means: retry it (network, 408, 429, 5xx), give it up and say why (any other 4xx), or adopt
//     the server's copy (409: the board changed, was created or was deleted on another device);
//   - how a fresh read of the server's boards merges with what is on screen: a board with a change still waiting to
//     be saved keeps the local copy, every other board takes the server's, a board deleted here stays deleted, a
//     board created here and not yet saved stays;
//   - the 30-board limit counted on the larger of the two lists;
//   - leaving the tab with a change still waiting sends it (leaveAction).
import { MAX_BOARDS, type Board } from "./workspacePanels";

export type SaveOutcome = "retry" | "final" | "conflict";

/** The HTTP status in an apiRequest error ("409: {...}"), or null for a network failure. */
export function errorStatus(e: unknown): number | null {
  const m = /^(\d{3}):/.exec(String((e as { message?: unknown })?.message ?? e ?? ""));
  return m ? Number(m[1]) : null;
}

/** The server's JSON body in an apiRequest error, when it has one. */
export function errorBody(e: unknown): Record<string, unknown> | null {
  const raw = String((e as { message?: unknown })?.message ?? e ?? "").replace(/^\d{3}:\s*/, "");
  try { const j = JSON.parse(raw); return j && typeof j === "object" ? j : null; } catch { return null; }
}

/** A request error as words: the server's message when it sent one. */
export function errorWords(e: unknown): string {
  const b = errorBody(e);
  if (b && typeof b.message === "string") return b.message.slice(0, 160);
  return String((e as { message?: unknown })?.message ?? e ?? "the request failed").replace(/^\d{3}:\s*/, "").slice(0, 160);
}

export function saveOutcome(status: number | null): SaveOutcome {
  if (status === 409) return "conflict";
  if (status == null || status === 408 || status === 429 || status >= 500) return "retry";
  if (status >= 400) return "final";
  return "retry";
}

/** A save refused because the board changed on another device, with the reader's new panel added again to that copy. */
export function keptAddNotice(name: string): string {
  return `Updated on another device; your new panel was added to that copy of ${name}.`;
}

export function conflictNotice(name: string, deleted: boolean): string {
  return deleted
    ? `${name} was deleted on another device; your last change to it was not saved.`
    : `Updated on another device; your last change to ${name} was not saved.`;
}

/**
 * A server read merged with the boards on screen. `waiting`: ids with a change not yet saved (or a save in flight):
 * they keep the local copy. `deletedHere`: deleted on this screen, the delete not yet saved: left out. A local board
 * missing from the server is kept only while it is waiting (created here, not saved yet); otherwise it was deleted
 * on another device and goes.
 */
export function mergeRead(local: readonly Board[] | null, server: readonly Board[], waiting: ReadonlySet<string>, deletedHere: ReadonlySet<string>): Board[] {
  const byId = new Map((local ?? []).map((b) => [b.id, b]));
  const out: Board[] = [];
  const seen = new Set<string>();
  for (const s of server) {
    if (deletedHere.has(s.id)) continue;
    const l = byId.get(s.id);
    out.push(l && waiting.has(s.id) ? l : s);
    seen.add(s.id);
  }
  for (const l of local ?? []) if (!seen.has(l.id) && waiting.has(l.id) && !deletedHere.has(l.id)) out.push(l);
  return out;
}

/** One more board fits: counted on the larger of the boards on screen and the boards the server last said it holds. */
export function canCreateBoard(localCount: number, serverCount: number | null): boolean {
  return Math.max(localCount, serverCount ?? 0) < MAX_BOARDS;
}

/**
 * Leaving the Workspace tab (the board unmounts) with changes still waiting (`waiting`: boards changed or deleted and
 * not yet saved): send them now rather than drop them with the 800 ms timer. The demo never sends.
 */
export function leaveAction(s: { demo: boolean; waiting: number }): "flush" | "none" {
  return !s.demo && s.waiting > 0 ? "flush" : "none";
}
