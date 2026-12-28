// heatseekerLevels.ts
// Server-side persistence for user-editable Heatseeker sticky levels.
// File-based JSON store (NO localStorage — sandboxed iframe blocks it).
// Single user, single file: data/heatseeker-levels.json

import fs from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NONE_SAVED_REASON, SAVED_FILE_REASON, type SavedLevelsState } from "../shared/savedLevels";

const FILE = path.resolve(process.cwd(), "data", "heatseeker-levels.json");

export type LevelKind = "upside" | "downside" | "pin" | "vomma";

export interface StickyLevel {
  id: string;             // stable client-supplied or server-generated key
  value: number;          // SPX strike
  label: string;          // short label e.g. "T2 UP"
  kind: LevelKind;
  updatedAt: number;      // unix ms
}

export interface LevelsFile {
  version: 1;
  updatedAt: number;
  levels: StickyLevel[];
  /** Why `levels` is empty, when it is ("not read" is said with this reason; shared/savedLevels.ts). */
  state: SavedLevelsState;
  reason: string | null;
}

// THERE ARE NO DEFAULT LEVELS (owner review 2026-12-20, R-W12 step 1 and R-W20). With no file this returned eleven
// fixed prices from an old week, and every reader drew them as levels. Those same eleven could also be written into
// the file: opening the editor listed them, and Save kept every row. A row that is still one of them, untouched (same
// id and price, and no save time), was never entered by the owner, so it is left out. This list only removes.
const OLD_DEFAULTS: Readonly<Record<string, number>> = {
  "t2-up": 7270, "upper-vomma": 7265, "upside": 7140, "charm": 7128, "neg-gamma": 7100, "vanna": 7089,
  "zomma": 7070, "mopex": 7025, "lower-vomma": 6960, "downside": 6950, "t2-down": 6885,
};
const untouchedDefault = (l: StickyLevel) => !l.updatedAt && OLD_DEFAULTS[l.id] === l.value;

const empty = (state: SavedLevelsState, reason: string, updatedAt = 0): LevelsFile => ({ version: 1, updatedAt, levels: [], state, reason });

/** The file's text as saved levels: never a price that is not in it. */
export function parseLevelsFile(raw: string): LevelsFile {
  let parsed: any;
  try { parsed = JSON.parse(raw); } catch { return empty("not_read", SAVED_FILE_REASON); }
  if (!parsed || !Array.isArray(parsed.levels)) return empty("not_read", SAVED_FILE_REASON);
  const updatedAt = typeof parsed.updatedAt === "number" ? parsed.updatedAt : 0;
  const levels = (parsed.levels as StickyLevel[]).filter((l) => l && !untouchedDefault(l));
  return levels.length ? { version: 1, updatedAt, levels, state: "ok", reason: null } : empty("none_saved", NONE_SAVED_REASON, updatedAt);
}
/** No file: nothing was ever saved. Any other failure: the file is there and was not read. */
const readFailure = (e: unknown): LevelsFile =>
  (e as NodeJS.ErrnoException)?.code === "ENOENT" ? empty("none_saved", NONE_SAVED_REASON) : empty("not_read", SAVED_FILE_REASON);

async function ensureDir() {
  await fs.mkdir(path.dirname(FILE), { recursive: true }).catch(() => {});
}

export async function readLevels(file: string = FILE): Promise<LevelsFile> {
  try { return parseLevelsFile(await fs.readFile(file, "utf8")); } catch (e) { return readFailure(e); }
}

// Sync snapshot for callers that can't await (gammaLevels userTargets). The same answer as readLevels.
export function readLevelsSync(file: string = FILE): LevelsFile {
  try { return parseLevelsFile(readFileSync(file, "utf8")); } catch (e) { return readFailure(e); }
}

export async function writeLevels(levels: StickyLevel[]): Promise<LevelsFile> {
  const sanitized = sanitizeLevels(levels);
  const out = { version: 1 as const, updatedAt: Date.now(), levels: sanitized };
  try {
    await ensureDir();
    await fs.writeFile(FILE, JSON.stringify(out, null, 2), "utf8");
  } catch (e: any) {
    throw new Error(`failed to write heatseeker levels: ${e?.message ?? e}`);
  }
  return parseLevelsFile(JSON.stringify(out));
}

const KIND_SET: Set<LevelKind> = new Set(["upside", "downside", "pin", "vomma"]);

export function sanitizeLevels(input: unknown): StickyLevel[] {
  if (!Array.isArray(input)) return [];
  const now = Date.now();
  const out: StickyLevel[] = [];
  const seenIds = new Set<string>();
  for (const raw of input) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as any;
    const value = Number(r.value);
    if (!Number.isFinite(value) || value <= 0 || value > 100_000) continue;
    const label = String(r.label ?? "").trim().slice(0, 24);
    if (!label) continue;
    const kind: LevelKind = KIND_SET.has(r.kind) ? r.kind : "pin";
    let id = String(r.id ?? "").trim().slice(0, 48);
    if (!id || seenIds.has(id)) {
      id = `lvl-${value}-${Math.random().toString(36).slice(2, 7)}`;
    }
    seenIds.add(id);
    out.push({
      id,
      value: Math.round(value * 100) / 100,
      label,
      kind,
      updatedAt: typeof r.updatedAt === "number" ? r.updatedAt : now,
    });
    if (out.length >= 30) break; // hard cap
  }
  return out;
}
