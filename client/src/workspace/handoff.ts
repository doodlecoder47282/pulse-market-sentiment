// client/src/workspace/handoff.ts
//
// What another tab hands the Workspace ("Add to a board" on a fixed tab's Customize card, docs/HMDI_FRAMEWORK.md
// section 4.3): the board to open when the Workspace next mounts, and, on the demo edition (which never writes), the
// boards changed from another tab during this visit, so the card added there is on the board when the Workspace opens.
import type { Board } from "@shared/workspacePanels";

/** The board the Workspace opened last on this device (a per-device convenience; storage may be blocked). */
export const ACTIVE_BOARD_KEY = "batcave:workspace:board";

let requested: string | null = null;
const demoChanged = new Map<string, Board>();

/** The Workspace opens this board when it next mounts. */
export function requestBoard(id: string): void {
  requested = id;
  try { window.localStorage.setItem(ACTIVE_BOARD_KEY, id); } catch { /* the request above still holds for this visit */ }
}

/** The board asked for since the Workspace last mounted, once. */
export function takeRequestedBoard(): string | null {
  const r = requested;
  requested = null;
  return r;
}

/** Demo: a board changed from another tab, kept for this visit only (nothing is written). */
export function keepDemoBoard(b: Board): void {
  demoChanged.set(b.id, b);
}

/** Demo: the seeded boards with this visit's changes from other tabs over them (a new board after the seeds). */
export function withDemoChanges(seed: Board[]): Board[] {
  const out = seed.map((b) => demoChanged.get(b.id) ?? b);
  for (const b of demoChanged.values()) if (!out.some((x) => x.id === b.id)) out.push(b);
  return out;
}
