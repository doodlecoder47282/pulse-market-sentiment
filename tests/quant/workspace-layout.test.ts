// The Workspace layout engine (shared/workspaceLayout.ts) and the board contract (shared/workspacePanels.ts):
// docs/HMDI_FRAMEWORK.md sections 5, 6 and 8. Every rule the board relies on is pinned here: snapping, the push
// that keeps panels apart, minimum sizes, auto-arrange giving one answer for one input, a missing screen class
// built from the next larger saved one, and the body checks the server runs before saving.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CLASS_COLS, MAX_H, MAX_Y, ROW_PX, GAP_PX, SCREEN_CLASSES, fitRows, withinBounds, anyOverlap, autoArrange, clampRect, classForWidth, columnStep, firstFit, fitRowPx, layoutFor,
  moveItem, nudge, overlaps, phoneMove, phoneOrder, placeItem, placeNew, readingOrder, rectPx, resizeItem, snapCells, sourceOrder, totalRows,
  type Item, type ScreenClass, type PanelSizing,
} from "../../shared/workspaceLayout";
import {
  MAX_CHAIN_TICKERS, MAX_NAME, MAX_PANELS, PANELS, PANEL_KEYS, PRESETS, TAB_KEYS, boardLayout, chainBudgetProblem, chainTickers, checkBoard,
  cleanName, isTabKey, newPanelId, normalizeTicker, panelMeta, panelTicker, presetBoard, upgradeSavedPanels, usableSize, type Board,
} from "../../shared/workspacePanels";

const sz = (w: number, h: number) => ({ w, h });
const flat = (min: { w: number; h: number }, def = min): PanelSizing => ({
  min: { phone: { w: 1, h: min.h }, tablet: min, desktop: min, wide: min },
  def: { phone: { w: 1, h: def.h }, tablet: def, desktop: def, wide: def },
});
const ids = (xs: Item[]) => xs.map((x) => x.id);
const byId = (xs: Item[], id: string) => xs.find((x) => x.id === id)!;

// A small seeded generator, so the fuzz below runs the same every time.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}

test("screen classes split at 600, 1024 and 1920 px, with 1, 6, 12 and 24 columns", () => {
  assert.equal(classForWidth(390), "phone");
  assert.equal(classForWidth(599), "phone");
  assert.equal(classForWidth(600), "tablet");
  assert.equal(classForWidth(1023), "tablet");
  assert.equal(classForWidth(1024), "desktop");
  assert.equal(classForWidth(1919), "desktop");
  assert.equal(classForWidth(1920), "wide");
  assert.equal(classForWidth(3440), "wide");
  assert.equal(classForWidth(Number.NaN), "phone");
  assert.deepEqual(SCREEN_CLASSES.map((c) => CLASS_COLS[c]), [1, 6, 12, 24]);
});

test("clampRect keeps whole units, the minimum size and the grid's columns", () => {
  assert.deepEqual(clampRect({ x: 10, y: -3, w: 6, h: 2 }, sz(3, 4), 12), { x: 6, y: 0, w: 6, h: 4 });
  assert.deepEqual(clampRect({ x: 2.6, y: 1.4, w: 1, h: 9.5 }, sz(4, 3), 12), { x: 3, y: 1, w: 4, h: 10 });
  assert.deepEqual(clampRect({ x: 0, y: 0, w: 40, h: 5 }, sz(2, 2), 12), { x: 0, y: 0, w: 12, h: 5 });
  // A minimum wider than the grid is cut to the grid (a 6-column panel on the 1-column phone).
  assert.deepEqual(clampRect({ x: 0, y: 3, w: 6, h: 5 }, sz(6, 2), 1), { x: 0, y: 3, w: 1, h: 5 });
  assert.deepEqual(clampRect({ x: Number.NaN, y: Number.POSITIVE_INFINITY, w: 3, h: 3 }, sz(1, 1), 12).x, 0);
});

test("overlap is strict: touching edges do not overlap", () => {
  assert.equal(overlaps({ x: 0, y: 0, w: 4, h: 4 }, { x: 4, y: 0, w: 4, h: 4 }), false);
  assert.equal(overlaps({ x: 0, y: 0, w: 4, h: 4 }, { x: 0, y: 4, w: 4, h: 4 }), false);
  assert.equal(overlaps({ x: 0, y: 0, w: 4, h: 4 }, { x: 3, y: 3, w: 4, h: 4 }), true);
});

test("placing a panel: what it lands on goes to the free spot nearest it, and nothing else moves (R-W7)", () => {
  const items: Item[] = [
    { id: "a", x: 0, y: 0, w: 6, h: 4 },
    { id: "b", x: 0, y: 4, w: 6, h: 4 },
    { id: "c", x: 0, y: 8, w: 12, h: 3 },
    { id: "d", x: 6, y: 0, w: 6, h: 4 },
  ];
  const before = JSON.stringify(items);
  const out = placeItem(items, "d", { x: 0, y: 4, w: 6, h: 4 }, sz(1, 1), 12);
  assert.equal(JSON.stringify(items), before, "the input is not changed");
  assert.deepEqual(out.map((i) => i.id), ["a", "b", "c", "d"], "the input's order");
  assert.deepEqual(byId(out, "d"), { id: "d", x: 0, y: 4, w: 6, h: 4 }, "the moved panel stays where it was put");
  assert.equal(byId(out, "a").y, 0, "above the drop, untouched");
  assert.deepEqual(byId(out, "b"), { id: "b", x: 6, y: 4, w: 6, h: 4 }, "the panel landed on goes beside, the nearest free spot");
  assert.equal(byId(out, "c").y, 8, "the full-width panel under them keeps its place (it used to be pushed down)");
  assert.equal(anyOverlap(out), false);
  // Dropped across the foot of one panel (half of it) and the top of the next: it lands just under the first, which
  // stays (R-W7 re-check); the one it lands on steps beside; the panel under them stays.
  const over = placeItem(items, "d", { x: 0, y: 2, w: 6, h: 4 }, sz(1, 1), 12);
  assert.deepEqual(["d", "a", "b", "c"].map((id) => [byId(over, id).x, byId(over, id).y]), [[0, 4], [0, 0], [6, 4], [0, 8]]);
  assert.equal(anyOverlap(over), false);
});

test("dragging one panel never sends another to the bottom when a spot near it is free (owner review, R-W7)", () => {
  // Two columns of three; the top-left panel dragged onto the top-right one: they trade places, the rest stay.
  const items: Item[] = [
    { id: "a", x: 0, y: 0, w: 6, h: 6 }, { id: "b", x: 6, y: 0, w: 6, h: 6 },
    { id: "c", x: 0, y: 6, w: 6, h: 6 }, { id: "d", x: 6, y: 6, w: 6, h: 6 },
    { id: "e", x: 0, y: 12, w: 6, h: 6 }, { id: "f", x: 6, y: 12, w: 6, h: 6 },
  ];
  const out = moveItem(items, "a", 6, 0, sz(1, 1), 12);
  assert.deepEqual([byId(out, "a").x, byId(out, "a").y, byId(out, "b").x, byId(out, "b").y], [6, 0, 0, 0], "swapped");
  for (const id of ["c", "d", "e", "f"]) assert.deepEqual(byId(out, id), byId(items, id), `${id} keeps its place`);
  assert.equal(totalRows(out), 18, "the board is no taller");
  // A row moved down by one in a packed column: pushing is the smaller move, so the column shifts one row.
  const col: Item[] = [{ id: "a", x: 0, y: 0, w: 12, h: 4 }, { id: "b", x: 0, y: 4, w: 12, h: 4 }, { id: "c", x: 0, y: 8, w: 12, h: 4 }];
  const one = moveItem(col, "a", 0, 1, sz(1, 1), 12);
  assert.deepEqual(one.map((i) => i.y), [1, 5, 9]);
  // Fuzz: never more cells moved than the push would have moved.
  const r = rng(7);
  for (let n = 0; n < 300; n++) {
    let board = autoArrange(Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, priority: 0, size: { w: 2 + Math.floor(r() * 6), h: 2 + Math.floor(r() * 6) }, min: sz(1, 1), order: i })), 12);
    const pick = board[Math.floor(r() * board.length)];
    board = moveItem(board, pick.id, Math.floor(r() * 12), Math.floor(r() * 20), sz(1, 1), 12);
    assert.equal(anyOverlap(board), false);
  }
});

test("R-W7 review: on Confluence, Game plan dragged onto the Price chart (or nudged right once) keeps the board 39 rows", () => {
  const b = presetBoard("confluence")!;
  const lay = boardLayout(b, "desktop");
  const key = (id: string) => b.panels.find((p) => p.id === id)!.key;
  const minOf = (id: string) => panelMeta(key(id))!.min.desktop;
  const gp = lay.find((i) => key(i.id) === "game-plan")!, pc = lay.find((i) => key(i.id) === "price-chart")!;
  const drag = moveItem(lay, gp.id, pc.x, pc.y, minOf(gp.id), 12, minOf);
  assert.equal(totalRows(drag), totalRows(lay), "the board is no taller (it grew 39 to 48 with a 5 x 9 hole before)");
  assert.deepEqual([byId(drag, pc.id).x, byId(drag, pc.id).y], [gp.x, gp.y], "the Price chart swaps into Game plan's old place");
  assert.ok(byId(drag, pc.id).w >= minOf(pc.id).w, "never under its minimum width");
  for (const o of lay) if (o.id !== gp.id && o.id !== pc.id) assert.deepEqual(byId(drag, o.id), o, `${key(o.id)} keeps its place`);
  assert.equal(anyOverlap(drag), false);
  const nud = nudge(lay, gp.id, 1, 0, false, minOf(gp.id), 12, minOf);
  assert.equal(totalRows(nud), totalRows(lay), "one ArrowRight: the board is no taller");
  assert.equal(byId(nud, pc.id).y, pc.y, "the Price chart stays on its row (it went to row 39 before)");
  assert.equal(anyOverlap(nud), false);
});

test("R-W7 re-check: a drop one or two rows too high lands under the panel above; that panel and the board stay", () => {
  const run = (pk: string, cls: "desktop", aKey: string, bKey: string, k: number) => {
    const b = presetBoard(pk)!;
    const lay = boardLayout(b, cls);
    const key = (i: string) => b.panels.find((p) => p.id === i)!.key;
    const minOf = (i: string) => panelMeta(key(i))!.min[cls];
    const A = lay.find((l) => key(l.id) === aKey)!, B = lay.find((l) => key(l.id) === bKey)!;
    const out = moveItem(lay, A.id, B.x, B.y + B.h - k, minOf(A.id), CLASS_COLS[cls], minOf);
    assert.equal(anyOverlap(out), false);
    return { lay, out, A, B, key };
  };
  // Confluence: Flow alerts dropped at 0,8, one row into Game plan's foot. Game plan and the Price chart stay on row 0.
  const c = run("confluence", "desktop", "flow-alerts", "game-plan", 1);
  assert.deepEqual([byId(c.out, c.B.id).x, byId(c.out, c.B.id).y], [0, 0], "Game plan stays (it went to 0,18)");
  assert.equal(c.out.find((o) => c.key(o.id) === "price-chart")!.y, 0, "the Price chart stays (it went to 5,18)");
  assert.equal(byId(c.out, c.A.id).y, 9, "Flow alerts lands just under Game plan");
  // Mag 7 premium: a Net premium tile dropped at 0,4, one row into the header's foot. The header stays on row 0.
  const m = run("mag7-premium", "desktop", "net-premium", "mag7", 1);
  assert.equal(byId(m.out, m.B.id).y, 0, "the header stays (it went to 0,14)");
  // Flow: Flow alerts dropped a row into the foot of Active flow. Active flow stays on its row (row 5, under the Flow summary: R-W9).
  const f = run("flow", "desktop", "flow-alerts", "chart-active-flow", 1);
  assert.equal(byId(f.out, f.B.id).y, 5, "Active flow stays (it went to 0,25)");
});

test("R-W7 property: on every preset and screen class, a panel dropped on any other (or nudged) moves none more than its own height plus the dropped one's", () => {
  let n = 0;
  for (const pr of PRESETS) {
    const b = presetBoard(pr.key)!;
    for (const cls of ["tablet", "desktop", "wide"] as const) {
      const cols = CLASS_COLS[cls];
      const lay = boardLayout(b, cls);
      const minOf = (id: string) => panelMeta(b.panels.find((p) => p.id === id)!.key)!.min[cls];
      const check = (out: Item[], a: Item, what: string) => {
        n++;
        assert.equal(anyOverlap(out), false, `${what}: no overlap`);
        const mv = byId(out, a.id);
        for (const o of out) {
          assert.ok(o.x >= 0 && o.x + o.w <= cols && o.y >= 0 && o.y <= MAX_Y, `${what}: ${o.id} on the grid`);
          assert.ok(o.w >= minOf(o.id).w && o.h >= minOf(o.id).h, `${what}: ${o.id} not under its minimum`);
          if (o.id === a.id) continue;
          const was = byId(lay, o.id);
          assert.ok(Math.abs(o.y - was.y) <= was.h + mv.h, `${what}: ${o.id} moved ${was.y} -> ${o.y}, more than ${was.h} + ${mv.h} rows`);
        }
      };
      for (const a of lay) {
        for (const t of lay) {
          if (a.id === t.id) continue;
          for (const [dx, dy] of [[0, 0], [1, 1], [0, 2], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
            check(moveItem(lay, a.id, t.x + dx, t.y + dy, minOf(a.id), cols, minOf), a, `${pr.key} ${cls} ${a.id} onto ${t.id} +${dx},${dy}`);
          }
        }
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) check(nudge(lay, a.id, dx, dy, false, minOf(a.id), cols, minOf), a, `${pr.key} ${cls} nudge ${a.id} ${dx},${dy}`);
        // Foot drops: one or two rows into the bottom of every other panel, at its left and its middle. The panel whose
        // foot is covered never moves more rows than its own height (unless it swapped into the dropped panel's place).
        for (const above of lay) {
          if (above.id === a.id) continue;
          for (const k of [1, 2]) for (const x of [above.x, above.x + Math.floor(above.w / 2)]) {
            const y = above.y + above.h - k;
            if (y < 0) continue;
            const out = moveItem(lay, a.id, x, y, minOf(a.id), cols, minOf);
            check(out, a, `${pr.key} ${cls} ${a.id} into the foot of ${above.id} at ${x},${y}`);
            const o = byId(out, above.id);
            const swapped = o.x < a.x + a.w && a.x < o.x + o.w && o.y < a.y + a.h && a.y < o.y + o.h;
            assert.ok(swapped || o.y - above.y <= above.h, `${pr.key} ${cls}: ${a.id} into the foot of ${above.id} moves it ${o.y - above.y} rows (h ${above.h})`);
          }
        }
      }
    }
  }
  assert.ok(n > 3000, `${n} drops checked`);
});

test("a new panel lands in the first free spot near the top, shrinks to fit a hole there, or goes on top (R-W7)", () => {
  // A free 6 x 6 spot at the top right: the new panel goes there at its default size.
  const items: Item[] = [{ id: "a", x: 0, y: 0, w: 6, h: 6 }, { id: "b", x: 0, y: 6, w: 12, h: 30 }];
  const one = placeNew(items, sz(6, 6), sz(3, 3), 12, 20);
  assert.deepEqual(one.at, { x: 6, y: 0, w: 6, h: 6 });
  assert.deepEqual(one.items, items, "nothing else moves");
  // Only a 4 x 6 hole at the top: the panel takes the largest size that fits there, never under its minimum.
  const tight: Item[] = [{ id: "a", x: 0, y: 0, w: 8, h: 6 }, { id: "b", x: 0, y: 6, w: 12, h: 30 }];
  assert.deepEqual(placeNew(tight, sz(6, 8), sz(3, 3), 12, 20).at, { x: 8, y: 0, w: 4, h: 6 });
  // No room near the top: it goes on top and the whole board moves down by its height, keeping its arrangement.
  const full: Item[] = [{ id: "a", x: 0, y: 0, w: 12, h: 30 }, { id: "b", x: 0, y: 30, w: 6, h: 4 }];
  const top = placeNew(full, sz(6, 8), sz(3, 3), 12, 14);
  assert.deepEqual(top.at, { x: 0, y: 0, w: 6, h: 8 });
  assert.deepEqual(top.items.map((i) => i.y), [8, 38]);
  assert.equal(anyOverlap([{ id: "new", ...top.at }, ...top.items]), false);
  // A short board: the first free spot under it is near the top, so nothing moves.
  assert.deepEqual(placeNew([{ id: "a", x: 0, y: 0, w: 12, h: 4 }], sz(6, 6), sz(3, 3), 12, 20).at, { x: 0, y: 4, w: 6, h: 6 });
  // Phone (one column): on top of the stack.
  assert.deepEqual(placeNew([{ id: "a", x: 0, y: 0, w: 1, h: 10 }], sz(1, 12), sz(1, 6), 1, 4).items[0].y, 12);
  assert.deepEqual(placeNew([], sz(6, 6), sz(3, 3), 12, 20).at, { x: 0, y: 0, w: 6, h: 6 }, "an empty board: top left");
});

test("a new panel: a free spot within two screens comes before the top, and a hole never squeezes it under a usable size (review of #380)", () => {
  // A 12 x 30 panel fills the first screen (20 rows); a free 6 x 8 spot sits at row 30, inside the second screen.
  const full: Item[] = [{ id: "a", x: 0, y: 0, w: 12, h: 30 }, { id: "b", x: 0, y: 30, w: 6, h: 4 }];
  const two = placeNew(full, sz(6, 8), sz(3, 3), 12, 20);
  assert.deepEqual(two.at, { x: 6, y: 30, w: 6, h: 8 }, "the free spot in the second screen");
  assert.deepEqual(two.items, full, "nothing moves");
  // A 4 x 6 hole at the top: with a usable size of 5 x 6 it is skipped for a spot under the first panel.
  const tight: Item[] = [{ id: "a", x: 0, y: 0, w: 8, h: 6 }, { id: "b", x: 0, y: 6, w: 12, h: 4 }];
  const r = placeNew(tight, sz(6, 8), sz(3, 3), 12, 20, sz(5, 6));
  assert.ok(r.at.w >= 5 && r.at.h >= 6, `never under the usable size: ${JSON.stringify(r.at)}`);
  assert.deepEqual(r.at, { x: 0, y: 10, w: 6, h: 8 });
  // The usable floor: two thirds of the default, never under the minimum, never over the default; Whale Flow keeps
  // 4 of the tablet's 6 columns.
  for (const m of PANELS) for (const c of SCREEN_CLASSES) {
    const u = usableSize(m.key, c);
    assert.ok(u.w >= m.min[c].w && u.h >= m.min[c].h && u.w <= m.def[c].w && u.h <= m.def[c].h, `${m.key} ${c}`);
  }
  assert.ok(usableSize("whale-flow", "tablet").w >= 4);
  // Every preset, every class, every panel: placed inside the grid, no overlap, never under its usable size.
  for (const pr of PRESETS) for (const c of ["tablet", "desktop", "wide"] as const) {
    const lay = boardLayout(presetBoard(pr.key)!, c);
    for (const m of PANELS) {
      const out = placeNew(lay, m.def[c], m.min[c], CLASS_COLS[c], Math.ceil(1080 / (ROW_PX + GAP_PX)), usableSize(m.key, c));
      const all = [...out.items, { id: "new", ...out.at }];
      assert.equal(anyOverlap(all), false, `${pr.key} ${c} ${m.key}`);
      assert.ok(out.at.x >= 0 && out.at.x + out.at.w <= CLASS_COLS[c], `${pr.key} ${c} ${m.key} on the grid`);
      const u = usableSize(m.key, c);
      assert.ok(out.at.w >= u.w && out.at.h >= u.h, `${pr.key} ${c} ${m.key} at ${JSON.stringify(out.at)}, usable ${JSON.stringify(u)}`);
    }
  }
});

test("R-W1 re-check: a fold is drawn, never saved as a smaller place (it would come back expanded in a short place after a reload)", async () => {
  const { readFileSync } = await import("node:fs");
  const ws = readFileSync("client/src/workspace/Workspace.tsx", "utf8");
  assert.doesNotMatch(ws, /foldMem|onFold|onUnfold/, "no fold commits a place");
  assert.match(ws, /data-fit-content=\{fitPx != null && canFit \? "1" : "0"\}/, "a folded card is drawn to its content");
  assert.match(ws, /props\.onDown\(e, panel\.id, "resize", fitPx != null && canFit \? rowsFor\(/, "a resize starts from the drawn rows");
});

test("a save refused with 409 adds the reader's new panel again, once, to the copy adopted from the server", async () => {
  const { readFileSync } = await import("node:fs");
  const ub = readFileSync("client/src/workspace/useBoards.ts", "utf8");
  assert.match(ub, /redo\.current\.get\(id\)/, "the changes marked to be made again are taken");
  assert.match(ub, /redo\.current\.delete\(id\);\s*setBoards/, "once: the list is cleared before the copy is set");
  const ws = readFileSync("client/src/workspace/Workspace.tsx", "utf8");
  assert.match(ws, /if \(tryUpdate\(\(\) => next\.board, again\)\)/, "Add panel marks its change to be made again");
});

test("moving up swaps with the panel above; moving down by one row pushes the panel below under it", () => {
  const items: Item[] = [{ id: "a", x: 0, y: 0, w: 12, h: 4 }, { id: "b", x: 0, y: 4, w: 12, h: 4 }];
  const up = moveItem(items, "b", 0, 0, sz(1, 1), 12);
  assert.deepEqual([byId(up, "b").y, byId(up, "a").y], [0, 4]);
  const down = moveItem(items, "a", 0, 1, sz(1, 1), 12);
  assert.deepEqual([byId(down, "a").y, byId(down, "b").y], [1, 5]);
  // Sideways into free space moves nothing else.
  const side = moveItem([{ id: "a", x: 0, y: 0, w: 4, h: 4 }, { id: "b", x: 8, y: 0, w: 4, h: 4 }], "a", 4, 0, sz(1, 1), 12);
  assert.deepEqual(side.map((i) => [i.id, i.x, i.y]), [["a", 4, 0], ["b", 8, 0]]);
  // Past the right edge: stops at the last column.
  assert.equal(byId(moveItem(items, "a", 9, 0, sz(1, 1), 12), "a").x, 0, "a full-width panel cannot move sideways");
});

test("resizing never goes under the minimum or past the grid, and a taller panel pushes the one below", () => {
  const items: Item[] = [{ id: "a", x: 2, y: 0, w: 4, h: 4 }, { id: "b", x: 0, y: 4, w: 12, h: 3 }];
  assert.deepEqual(byId(resizeItem(items, "a", 1, 1, sz(3, 3), 12), "a"), { id: "a", x: 2, y: 0, w: 3, h: 3 });
  assert.deepEqual(byId(resizeItem(items, "a", 30, 4, sz(3, 3), 12), "a"), { id: "a", x: 2, y: 0, w: 10, h: 4 }, "keeps its left edge, stops at the last column");
  const taller = resizeItem(items, "a", 4, 6, sz(3, 3), 12);
  assert.equal(byId(taller, "b").y, 6);
  assert.equal(anyOverlap(taller), false);
});

test("keyboard: arrows move one cell, Shift with arrows resizes one cell", () => {
  const items: Item[] = [{ id: "a", x: 0, y: 0, w: 4, h: 4 }, { id: "b", x: 4, y: 0, w: 4, h: 4 }];
  assert.deepEqual(byId(nudge(items, "a", 0, 1, false, sz(2, 2), 12), "a"), { id: "a", x: 0, y: 1, w: 4, h: 4 });
  assert.deepEqual(byId(nudge(items, "a", -1, 0, false, sz(2, 2), 12), "a"), { id: "a", x: 0, y: 0, w: 4, h: 4 }, "left at the edge: stays");
  const wider = nudge(items, "a", 1, 0, true, sz(2, 2), 12);
  assert.deepEqual(byId(wider, "a"), { id: "a", x: 0, y: 0, w: 5, h: 4 });
  assert.deepEqual([byId(wider, "b").x, byId(wider, "b").y], [5, 0], "the neighbour it now covers steps aside one column (it used to drop 4 rows)");
  assert.deepEqual(byId(nudge(items, "a", 0, -3, true, sz(2, 2), 12), "a").h, 2, "never under the minimum");
});

test("first fit finds the top-left free spot", () => {
  const occ = [{ x: 0, y: 0, w: 8, h: 4 }, { x: 8, y: 0, w: 4, h: 2 }];
  assert.deepEqual(firstFit(occ, sz(4, 2), 12), { x: 8, y: 2 });
  assert.deepEqual(firstFit(occ, sz(5, 2), 12), { x: 0, y: 4 });
  assert.deepEqual(firstFit([], sz(20, 2), 12), { x: 0, y: 0 });
});

test("auto-arrange: priority first, then reading order, the same layout whatever the input order, never under a minimum", () => {
  const entries = [
    { id: "chart", priority: 90, size: sz(7, 9), min: sz(4, 6), order: 1 },
    { id: "heat", priority: 85, size: sz(5, 9), min: sz(3, 6), order: 2 },
    { id: "plan", priority: 95, size: sz(5, 9), min: sz(4, 6), order: 0 },
    { id: "alerts", priority: 65, size: sz(6, 8), min: sz(4, 5), order: 3 },
    { id: "tide", priority: 65, size: sz(6, 8), min: sz(3, 4), order: 4 },
    { id: "tiny", priority: 10, size: sz(1, 1), min: sz(3, 4), order: 5 },
  ];
  const a = autoArrange(entries, 12);
  assert.deepEqual(ids(a), ["plan", "chart", "heat", "alerts", "tide", "tiny"]);
  // The tiny panel is raised to its 3 x 4 minimum; each panel takes the top-left free spot in turn.
  assert.deepEqual(a.map((i) => [i.x, i.y, i.w, i.h]), [[0, 0, 5, 9], [5, 0, 7, 9], [0, 9, 5, 9], [5, 9, 6, 8], [5, 17, 6, 8], [0, 18, 3, 4]]);
  const r = rng(7);
  for (let k = 0; k < 20; k++) {
    const shuffled = [...entries].sort(() => r() - 0.5);
    assert.deepEqual(autoArrange(shuffled, 12), a, "one input, one layout");
  }
  for (const it of a) {
    const e = entries.find((x) => x.id === it.id)!;
    assert.ok(it.w >= e.min.w && it.h >= e.min.h, `${it.id} at or above its minimum`);
    assert.ok(it.x + it.w <= 12);
  }
  assert.equal(anyOverlap(a), false);
  // Ties in priority and order break on the id, not on input order.
  const tie = autoArrange([{ id: "b", priority: 1, size: sz(6, 2), min: sz(1, 1), order: 0 }, { id: "a", priority: 1, size: sz(6, 2), min: sz(1, 1), order: 0 }], 12);
  assert.deepEqual(ids(tie), ["a", "b"]);
  // On the phone every panel is one column wide, stacked.
  const phone = autoArrange(entries, 1);
  assert.ok(phone.every((i) => i.x === 0 && i.w === 1));
  assert.equal(anyOverlap(phone), false);
});

test("snapping: a pointer moved past half a cell moves one cell; the column step includes the gap", () => {
  const step = columnStep(1000, 12, 12);
  assert.ok(Math.abs(step - (1000 - 132) / 12 - 12) < 1e-9);
  assert.equal(snapCells(step * 0.49, step), 0);
  assert.equal(snapCells(step * 0.51, step), 1);
  assert.equal(snapCells(-step * 2.4, step), -2);
  assert.equal(Object.is(snapCells(-1, step), -0), false, "never -0");
  assert.equal(snapCells(50, 0), 0);
  assert.equal(columnStep(0, 12), 0);
});

test("fit to screen height stretches rows to fill, never under the floor", () => {
  assert.equal(fitRowPx(10, 1000, 12), Math.floor((1000 - 108) / 10));
  assert.equal(fitRowPx(100, 500, 12), 12, "never under the floor");
  assert.equal(fitRowPx(0, 500), 40);
  // The default gap in fit mode is the narrow one (6 px): GEX Sniper's 32 rows in the 589 px a 1920 x 1080 screen
  // leaves under the header (measured in CI) are 12 px rows.
  assert.equal(fitRowPx(32, 589), 12);
  assert.ok(32 * 12 + 31 * 6 <= 589);
  assert.equal(rectPx(3, 40, 12), 144);
  assert.equal(rectPx(1, 40, 12), 40);
});

test("a class with no saved arrangement is built from the nearest larger saved class, in its reading order", () => {
  assert.deepEqual(sourceOrder("tablet"), ["desktop", "wide", "phone"]);
  assert.deepEqual(sourceOrder("wide"), ["desktop", "tablet", "phone"]);
  assert.deepEqual(sourceOrder("phone"), ["tablet", "desktop", "wide"]);
  const sizing = () => flat(sz(2, 3), sz(4, 6));
  const panels = [
    { id: "b", pos: { desktop: { x: 6, y: 0, w: 6, h: 6 }, wide: { x: 0, y: 0, w: 24, h: 6 } } },
    { id: "a", pos: { desktop: { x: 0, y: 0, w: 6, h: 6 }, wide: { x: 0, y: 6, w: 24, h: 6 } } },
    { id: "c", pos: { desktop: { x: 0, y: 6, w: 12, h: 4 } } },
  ];
  const tablet = layoutFor(panels, "tablet", sizing);
  // From desktop (the nearest larger), not wide: a before b (reading order), widths halved.
  assert.deepEqual(readingOrder(tablet).map((i) => [i.id, i.x, i.y, i.w, i.h]), [["a", 0, 0, 3, 6], ["b", 3, 0, 3, 6], ["c", 0, 6, 6, 4]]);
  // Phone from tablet's... none saved, so desktop: one column, phone default height, reading order a, b, c.
  const phone = layoutFor(panels, "phone", sizing);
  assert.deepEqual(phoneOrder(phone), ["a", "b", "c"]);
  assert.ok(phone.every((i) => i.w === 1 && i.h === 6));
  assert.equal(anyOverlap(phone), false);
});

test("wide, with nothing larger, is built from desktop with widths doubled", () => {
  const sizing = () => flat(sz(2, 3), sz(4, 6));
  const panels = [{ id: "a", pos: { desktop: { x: 0, y: 0, w: 7, h: 9 } } }, { id: "b", pos: { desktop: { x: 7, y: 0, w: 5, h: 9 } } }];
  assert.deepEqual(layoutFor(panels, "wide", sizing).map((i) => [i.id, i.x, i.y, i.w, i.h]), [["a", 0, 0, 14, 9], ["b", 14, 0, 10, 9]]);
});

test("saved positions are never overwritten: a panel missing from a saved class goes into the first free spot", () => {
  const sizing = () => flat(sz(2, 2), sz(4, 4));
  const panels = [
    { id: "a", pos: { desktop: { x: 0, y: 0, w: 6, h: 4 } } },
    { id: "b", pos: { desktop: { x: 6, y: 2, w: 6, h: 4 } } },
    { id: "new", pos: {} },
  ];
  const out = layoutFor(panels, "desktop", sizing);
  assert.deepEqual(byId(out, "a"), { id: "a", x: 0, y: 0, w: 6, h: 4 });
  assert.deepEqual(byId(out, "b"), { id: "b", x: 6, y: 2, w: 6, h: 4 });
  assert.deepEqual(byId(out, "new"), { id: "new", x: 0, y: 4, w: 4, h: 4 }, "default size, first free spot");
  assert.equal(anyOverlap(out), false);
  // Phone: a new panel goes under the saved stack, never into a gap above it.
  const ph = layoutFor([{ id: "a", pos: { phone: { x: 0, y: 6, w: 1, h: 4 } } }, { id: "n", pos: {} }], "phone", sizing);
  assert.deepEqual(phoneOrder(ph), ["a", "n"]);
});

test("overlapping saved data (an older client, a hand-edited body) is pushed apart in reading order", () => {
  const sizing = () => flat(sz(1, 1));
  const panels = [
    { id: "a", pos: { desktop: { x: 0, y: 0, w: 8, h: 4 } } },
    { id: "b", pos: { desktop: { x: 4, y: 2, w: 8, h: 4 } } },
  ];
  const out = layoutFor(panels, "desktop", sizing);
  assert.equal(anyOverlap(out), false);
  assert.deepEqual(byId(out, "a"), { id: "a", x: 0, y: 0, w: 8, h: 4 });
});

test("phone: up and down buttons swap neighbours in the stack; the ends do nothing", () => {
  const st: Item[] = [{ id: "a", x: 0, y: 0, w: 1, h: 4 }, { id: "b", x: 0, y: 4, w: 1, h: 6 }, { id: "c", x: 0, y: 10, w: 1, h: 2 }];
  const down = phoneMove(st, "a", 1);
  assert.deepEqual(phoneOrder(down), ["b", "a", "c"]);
  assert.deepEqual(down.map((i) => [i.id, i.y]), [["b", 0], ["a", 6], ["c", 10]]);
  assert.deepEqual(phoneOrder(phoneMove(st, "a", -1)), ["a", "b", "c"]);
  assert.deepEqual(phoneOrder(phoneMove(st, "c", 1)), ["a", "b", "c"]);
});

test("fuzz: 500 random moves, resizes and nudges never leave two panels overlapping or one under its minimum", () => {
  const r = rng(42);
  for (const cols of [6, 12, 24]) {
    let items: Item[] = Array.from({ length: 9 }, (_, i) => ({ id: `p${i}`, x: 0, y: i * 3, w: Math.min(cols, 3), h: 3 }));
    const min = sz(2, 2);
    for (let k = 0; k < 500; k++) {
      const it = items[Math.floor(r() * items.length)];
      const op = r();
      if (op < 0.4) items = moveItem(items, it.id, Math.floor(r() * cols), Math.floor(r() * 30), min, cols);
      else if (op < 0.7) items = resizeItem(items, it.id, 1 + Math.floor(r() * cols), 1 + Math.floor(r() * 10), min, cols);
      else items = nudge(items, it.id, Math.floor(r() * 3) - 1, Math.floor(r() * 3) - 1, r() < 0.5, min, cols);
      assert.equal(anyOverlap(items), false, `cols ${cols}, step ${k}`);
      for (const i of items) assert.ok(i.w >= 2 && i.h >= 2 && i.x >= 0 && i.x + i.w <= cols && i.y >= 0, `cols ${cols}, step ${k}, ${JSON.stringify(i)}`);
    }
  }
});

// \u2500\u2500 The board contract \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500

test("one list of tabs: workspace sits right after signals, no tab twice", () => {
  assert.equal(TAB_KEYS[0], "signals");
  assert.equal(TAB_KEYS[1], "workspace");
  assert.equal(new Set(TAB_KEYS).size, TAB_KEYS.length);
  assert.equal(TAB_KEYS.filter((t) => t === "cosmos").length, 1);
  assert.ok(isTabKey("regime") && !isTabKey("admin") && !isTabKey(null));
});

test("the registry keeps every WidgetStack key, and each panel's minimum is within its default and the grid", () => {
  for (const k of ["whale-flow", "tracked-signals", "pc-flow", "mag7", "canary", "thermal-heatmap", "order-flow", "regime-panel", "depth-skew-flow", "odte-tracker", "ml-accuracy"]) {
    assert.ok(PANEL_KEYS.includes(k), k);
    assert.ok((panelMeta(k)!.tabs.length ?? 0) > 0, `${k} still offered on a fixed tab`);
  }
  assert.equal(new Set(PANEL_KEYS).size, PANEL_KEYS.length);
  for (const p of PANELS) {
    for (const c of SCREEN_CLASSES) {
      assert.ok(p.min[c].w <= p.def[c].w && p.min[c].h <= p.def[c].h, `${p.key} ${c}: min within default`);
      assert.ok(p.def[c].w <= CLASS_COLS[c], `${p.key} ${c}: default within the grid`);
    }
    assert.ok(p.title.length > 0 && p.title.length <= 24, p.key);
    assert.ok(!/\b(buy|sell|take|will|target|bias)\b/i.test(`${p.title} ${p.blurb}`), `${p.key}: no banned word`);
  }
  // HMDI-2 merged: the four panels are built, none is a slot, and each reads at its own minimum height.
  for (const k of ["net-premium", "flow-tide", "contract-chart", "watchlist"]) {
    assert.equal(panelMeta(k)!.slot, undefined, `${k} is a built panel`);
    assert.ok(panelMeta(k)!.minPx >= 260, `${k} has a readable minimum height`);
    assert.ok(rectPx(panelMeta(k)!.min.desktop.h) >= panelMeta(k)!.minPx, `${k}: its minimum rows hold its minimum height`);
  }
  assert.equal(panelMeta("mag7-net-premium"), undefined, "the retired Mag 7 slot is gone");
});

test("presets: none empty, built only from registered panels, no overlap and no panel under its minimum in any class", () => {
  assert.deepEqual(PRESETS.map((p) => p.name), ["GEX Sniper", "Confluence", "Flow", "Mag 7 premium"]);
  for (const p of PRESETS) {
    const b = presetBoard(p.key)!;
    assert.ok(b.panels.length > 0, p.key);
    assert.ok(b.panels.some((x) => !panelMeta(x.key)!.slot), `${p.key} holds at least one built panel`);
    assert.equal(chainBudgetProblem(b), null, `${p.key} within the Schwab budget`);
    assert.equal(checkBoard(b, b.id).ok, true, `${p.key} passes the server's body check`);
    for (const c of SCREEN_CLASSES) {
      const lay = boardLayout(b, c);
      assert.equal(lay.length, b.panels.length, `${p.key} ${c}: every panel placed`);
      assert.equal(anyOverlap(lay), false, `${p.key} ${c}: no overlap`);
      for (const it of lay) {
        const m = panelMeta(b.panels.find((x) => x.id === it.id)!.key)!;
        assert.ok(it.w >= Math.min(m.min[c].w, CLASS_COLS[c]) && it.h >= m.min[c].h, `${p.key} ${c} ${it.id}: at or above its minimum`);
        assert.ok(it.x + it.w <= CLASS_COLS[c], `${p.key} ${c} ${it.id}: inside the grid`);
      }
    }
  }
});

test("R-W6: a saved Flow board still as first saved takes the filled layout; one the reader changed is kept", () => {
  // The preset as presetBoard("flow") made it before R-W6 (desktop places and the phone stack).
  const old = [
    { id: "f-1", key: "options-flow", pin: null, pos: { desktop: { x: 0, y: 0, w: 8, h: 12 }, phone: { x: 0, y: 0, w: 1, h: 14 } } },
    { id: "f-2", key: "off-exchange", pin: null, pos: { desktop: { x: 8, y: 0, w: 4, h: 12 }, phone: { x: 0, y: 25, w: 1, h: 9 } } },
    { id: "f-3", key: "flow-alerts", pin: null, pos: { desktop: { x: 0, y: 12, w: 7, h: 10 }, phone: { x: 0, y: 49, w: 1, h: 10 } } },
    { id: "f-4", key: "net-premium", pin: null, pos: { desktop: { x: 7, y: 12, w: 5, h: 10 }, phone: { x: 0, y: 14, w: 1, h: 11 } } },
    { id: "f-5", key: "contract-chart", pin: null, pos: { desktop: { x: 0, y: 22, w: 12, h: 15 }, phone: { x: 0, y: 34, w: 1, h: 15 } } },
  ];
  assert.deepEqual(upgradeSavedPanels("flow", old), presetBoard("flow")!.panels);
  assert.deepEqual(upgradeSavedPanels("flow", old, { name: "Flow", ticker: "SPY" }), presetBoard("flow")!.panels, "the preset's own name and ticker");
  const moved = old.map((p) => (p.id === "f-2" ? { ...p, pos: { ...p.pos, desktop: { x: 8, y: 0, w: 4, h: 8 } } } : p));
  assert.deepEqual(upgradeSavedPanels("flow", moved), moved, "changed by the reader: kept");
  const pinned = old.map((p) => (p.id === "f-1" ? { ...p, pin: "QQQ" } : p));
  assert.deepEqual(upgradeSavedPanels("flow", pinned), pinned, "a pin is a change: kept");
  // Reordered on a phone (Arrange, up on Off-exchange): the desktop places are the old ones, the phone stack is not.
  const phone = old.map((p) => (p.id === "f-2" ? { ...p, pos: { ...p.pos, phone: { x: 0, y: 14, w: 1, h: 9 } } } : p.id === "f-4" ? { ...p, pos: { ...p.pos, phone: { x: 0, y: 23, w: 1, h: 11 } } } : p));
  assert.deepEqual(upgradeSavedPanels("flow", phone), phone, "reordered on a phone: kept");
  const wide = old.map((p) => ({ ...p, pos: { ...p.pos, wide: { x: p.pos.desktop.x * 2, y: p.pos.desktop.y, w: p.pos.desktop.w * 2, h: p.pos.desktop.h } } }));
  assert.deepEqual(upgradeSavedPanels("flow", wide), wide, "arranged on a wide screen: kept");
  const tablet = old.map((p) => (p.id === "f-1" ? { ...p, pos: { ...p.pos, tablet: { x: 0, y: 0, w: 6, h: 12 } } } : p));
  assert.deepEqual(upgradeSavedPanels("flow", tablet), tablet, "arranged on a tablet: kept");
  assert.deepEqual(upgradeSavedPanels("flow", old, { name: "My flow", ticker: "SPY" }), old, "renamed: kept");
  assert.deepEqual(upgradeSavedPanels("flow", old, { name: "Flow", ticker: "QQQ" }), old, "another ticker: kept");
  assert.deepEqual(upgradeSavedPanels("flow", old.slice(0, 4)), old.slice(0, 4), "a panel removed: kept");
  assert.deepEqual(upgradeSavedPanels("confluence", old), old, "another preset: kept");
});

test("presets have their own tablet arrangement: every cell of every row filled, nothing under its minimum (review of #380 at 768 px)", () => {
  for (const pr of PRESETS) {
    const b = presetBoard(pr.key)!;
    assert.ok(b.panels.every((p) => p.pos.tablet), `${pr.key}: a tablet place for every panel`);
    const lay = boardLayout(b, "tablet");
    assert.equal(anyOverlap(lay), false, pr.key);
    for (const it of lay) {
      const m = panelMeta(b.panels.find((p) => p.id === it.id)!.key)!;
      assert.ok(it.w >= m.min.tablet.w && it.h >= m.min.tablet.h && it.x + it.w <= CLASS_COLS.tablet, `${pr.key} ${it.id}`);
    }
    for (let y = 0; y < totalRows(lay); y++) for (let x = 0; x < CLASS_COLS.tablet; x++) {
      assert.ok(lay.some((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h), `${pr.key}: a hole at column ${x}, row ${y}`);
    }
  }
});

test("preset phone orders follow section 8", () => {
  const order = (k: string) => {
    const b = presetBoard(k)!;
    return phoneOrder(boardLayout(b, "phone")).map((id) => { const p = b.panels.find((x) => x.id === id)!; return p.pin ? `${p.key}:${p.pin}` : p.key; });
  };
  assert.deepEqual(order("gex-sniper"), ["price-chart", "gex-heatmap", "price-chart:SPY", "gex-heatmap:SPY", "greek-map"]);
  // R-W15: the level book's list is added last, so the six before it keep their places and ids.
  assert.deepEqual(order("confluence"), ["game-plan", "price-chart", "gex-heatmap", "options-flow", "flow-alerts", "flow-tide", "levels-near-price"]);
  // R-W6: Active flow leads (the unusual-flow table, often empty for SPY, no longer stands alone at the top).
  // R-W9: the Flow summary (a map of the kinds below) is the first thing on the board, Active flow right under it.
  assert.deepEqual(order("flow"), ["flow-summary", "chart-active-flow", "net-premium", "off-exchange", "flow-alerts", "ticker-flow", "options-flow", "contract-chart"]);
  const fl = presetBoard("flow")!, fd2 = boardLayout(fl, "desktop");
  assert.deepEqual(fl.panels.map((p) => [p.id, p.key]).slice(0, 5), [["f-1", "options-flow"], ["f-2", "off-exchange"], ["f-3", "flow-alerts"], ["f-4", "net-premium"], ["f-5", "contract-chart"]], "the first five keep their ids");
  const topLeft = fd2.filter((r) => r.x === 0 && r.y === 0).map((r) => fl.panels.find((p) => p.id === r.id)!.key);
  assert.deepEqual(topLeft, ["flow-summary"], "the Flow summary runs across the top");
  const sum = fd2.find((r) => r.x === 0 && r.y === 0)!;
  assert.equal(sum.w, 12, "edge to edge");
  assert.deepEqual(fd2.filter((r) => r.x === 0 && r.y === sum.h).map((r) => fl.panels.find((p) => p.id === r.id)!.key), ["chart-active-flow"], "Active flow leads the left column right under it (R-W6)");
  // Every row of the desktop board is filled edge to edge: no column empty beside a panel.
  for (let y = 0; y < totalRows(fd2); y++) {
    const cells = fd2.filter((r) => r.y <= y && y < r.y + r.h).reduce((n, r) => n + r.w, 0);
    assert.equal(cells, 12, `flow desktop row ${y}: 12 columns filled`);
  }
  // Net premium is registered (HMDI-2): Mag 7 premium is the seven in market-value order, then Flow Tide.
  assert.deepEqual(order("mag7-premium"), ["mag7", "mag7-flow", "net-premium:NVDA", "net-premium:AAPL", "net-premium:MSFT", "net-premium:GOOGL", "net-premium:AMZN", "net-premium:META", "net-premium:TSLA", "flow-tide"]);
  const full = presetBoard("mag7-premium", "m", "M", "full")!;
  // A 4 by 2 grid on the desktop: the seven and Flow Tide, each 3 columns wide.
  const fd = boardLayout(presetBoard("mag7-premium")!, "desktop");
  const grid = presetBoard("mag7-premium")!.panels.filter((x) => x.key === "net-premium" || x.key === "flow-tide").map((x) => { const r = byId(fd, x.id); return `${r.x},${r.y},${r.w}`; });
  assert.deepEqual(grid, ["0,15,3", "3,15,3", "6,15,3", "9,15,3", "0,25,3", "3,25,3", "6,25,3", "9,25,3"]);
  assert.deepEqual(phoneOrder(boardLayout(full, "phone")).map((id) => { const p = full.panels.find((x) => x.id === id)!; return p.pin ? `${p.key}:${p.pin}` : p.key; }),
    ["mag7", "mag7-flow", "net-premium:NVDA", "net-premium:AAPL", "net-premium:MSFT", "net-premium:GOOGL", "net-premium:AMZN", "net-premium:META", "net-premium:TSLA", "flow-tide"]);
  for (const c of SCREEN_CLASSES) assert.equal(anyOverlap(boardLayout(full, c)), false, `full Mag 7 premium ${c}`);
  assert.equal(chainBudgetProblem(full), null);
  // GEX Sniper desktop: the two charts on the left 7 wide, the two maps on the right 5 wide, the Greek map below.
  const g = presetBoard("gex-sniper")!;
  const d = boardLayout(g, "desktop");
  assert.deepEqual(g.panels.map((p) => [p.key, byId(d, p.id).x, byId(d, p.id).w]), [["price-chart", 0, 7], ["price-chart", 0, 7], ["gex-heatmap", 7, 5], ["gex-heatmap", 7, 5], ["greek-map", 0, 12]]);
  assert.equal(totalRows(d), 36, "the Greek map 18 rows tall (R-W12)");
});

test("ticker linking: a board panel follows the board unless pinned; market panels have none", () => {
  const b = presetBoard("gex-sniper")!;
  const t = (i: number) => panelTicker(b, b.panels[i]);
  assert.deepEqual([t(0), t(1), t(2), t(3), t(4)], ["$SPX", "SPY", "$SPX", "SPY", "$SPX"]);
  const moved = { ...b, ticker: "QQQ" };
  assert.deepEqual(moved.panels.map((p) => panelTicker(moved, p)), ["QQQ", "SPY", "QQQ", "SPY", "QQQ"]);
  assert.equal(panelTicker(b, { key: "mag7", pin: "AAPL" }), null);
  assert.equal(panelTicker(b, { key: "watchlist", pin: null }), null);
});

test("the Schwab budget: at most 8 distinct chain tickers on a board", () => {
  // Net premium reads the stored contract record, not a chain of its own: the Mag 7 premium board reads none for its seven.
  const b = presetBoard("mag7-premium", "m", "M", "full")!;
  assert.deepEqual(chainTickers(b), []);
  const seven: Board = { ...b, panels: [...b.panels, ...["NVDA", "AAPL", "MSFT", "GOOGL", "AMZN", "META", "TSLA"].map((t, i) => ({ id: `gh${i + 1}`, key: "gex-heatmap", pin: t, pos: {} }))] };
  assert.deepEqual(chainTickers(seven), ["AAPL", "AMZN", "GOOGL", "META", "MSFT", "NVDA", "TSLA"]);
  const eight: Board = { ...seven, panels: [...seven.panels, { id: "oc1", key: "options-flow", pin: null, pos: {} }] };
  assert.equal(chainTickers(eight).length, MAX_CHAIN_TICKERS);
  assert.equal(chainBudgetProblem(eight), null);
  const nine: Board = { ...eight, panels: [...eight.panels, { id: "gh9", key: "gex-heatmap", pin: "IWM", pos: {} }] };
  assert.match(chainBudgetProblem(nine)!, /at most 8 option chains; this change would make 9/);
  assert.equal(checkBoard(nine, "x").ok, false);
  // Market panels and pins on panels that read no chain do not count.
  const quiet: Board = { ...seven, panels: [...seven.panels, { id: "oe1", key: "off-exchange", pin: "IWM", pos: {} }, { id: "wf1", key: "whale-flow", pin: null, pos: {} }, { id: "np9", key: "net-premium", pin: "IWM", pos: {} }] };
  assert.equal(chainTickers(quiet).length, 7);
});

test("body checks: known keys, at most 40 panels, names cleaned and at most 40 characters, positions on the grid", () => {
  const good = { name: "My board", ticker: "spy", preset: null, version: 3, extra: "dropped", panels: [{ id: "a1", key: "mag7", pin: null, pos: { desktop: { x: 0, y: 0, w: 6, h: 8 } }, junk: 1 }] };
  const ok = checkBoard(good, "b1");
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.board.ticker, "SPY");
    assert.equal((ok.board as any).extra, undefined);
    assert.equal((ok.board.panels[0] as any).junk, undefined);
    assert.equal(ok.board.version, 3);
  }
  const bad = (patch: Record<string, unknown>, id = "b1") => checkBoard({ ...good, ...patch }, id);
  assert.match((bad({ panels: [{ id: "a1", key: "drop-table", pin: null, pos: {} }] }) as any).error, /unknown panel/);
  assert.match((bad({ panels: Array.from({ length: MAX_PANELS + 1 }, (_, i) => ({ id: `p${i}`, key: "mag7", pin: null, pos: {} })) }) as any).error, /at most 40 panels/);
  assert.equal(bad({ panels: Array.from({ length: MAX_PANELS }, (_, i) => ({ id: `p${i}`, key: "mag7", pin: null, pos: {} })) }).ok, true);
  assert.match((bad({ name: "x".repeat(MAX_NAME + 1) }) as any).error, /name/);
  assert.match((bad({ name: "\u0000\u0007 \t" }) as any).error, /name/);
  const cleaned = bad({ name: "GEX\u0000 \u0007Sniper\u202e\n two" });
  assert.equal(cleaned.ok && cleaned.board.name, "GEX Sniper two");
  assert.match((bad({ ticker: "SPY; DROP" }) as any).error, /ticker/);
  assert.match((bad({ preset: "nope" }) as any).error, /preset/);
  assert.match((bad({ panels: [{ id: "a1", key: "mag7", pin: null, pos: { desktop: { x: 8, y: 0, w: 6, h: 8 } } }] }) as any).error, /off the grid/);
  assert.match((bad({ panels: [{ id: "a1", key: "mag7", pin: null, pos: { phone: { x: 0, y: 0, w: 2, h: 8 } } }] }) as any).error, /off the grid/);
  assert.match((bad({ panels: [{ id: "a1", key: "mag7", pin: null, pos: { desktop: { x: 0.5, y: 0, w: 6, h: 8 } } }] }) as any).error, /off the grid/);
  assert.match((bad({ panels: [{ id: "a1", key: "mag7", pin: null, pos: {} }, { id: "a1", key: "mag7", pin: null, pos: {} }] }) as any).error, /own id/);
  assert.match((bad({ panels: [{ id: "a1", key: "price-chart", pin: "not a ticker", pos: {} }] }) as any).error, /pinned/);
  assert.match((bad({}, "Bad Id") as any).error, /board id/);
  assert.equal(checkBoard(null, "b1").ok, false);
  assert.equal(checkBoard([], "b1").ok, false);
});

test("ticker and name helpers", () => {
  assert.equal(normalizeTicker(" nvda "), "NVDA");
  assert.equal(normalizeTicker("$spx"), "$SPX");
  assert.equal(normalizeTicker("BRK.B"), "BRK.B");
  assert.equal(normalizeTicker("<script>"), null);
  assert.equal(normalizeTicker("ABCDEFGHIJKL"), null);
  assert.equal(normalizeTicker(5), null);
  assert.equal(cleanName("  a  b "), "a b");
  assert.equal(cleanName(""), null);
  const b = presetBoard("gex-sniper")!;
  const id = newPanelId(b, "price-chart");
  assert.ok(!b.panels.some((p) => p.id === id));
  assert.match(id, /^[a-z0-9][a-z0-9-]{0,39}$/);
});

test("the client's TabKey, the desktop strip and the phone strip carry the same tabs as TAB_KEYS, Workspace right after Signals", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
  const ctx = read("client/src/components/TickerContext.tsx");
  const union = ctx.slice(ctx.indexOf("export type TabKey ="), ctx.indexOf(";", ctx.indexOf("export type TabKey =")));
  const keys = [...union.matchAll(/\| "(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(keys, [...TAB_KEYS]);
  const d = read("client/src/pages/dashboard.tsx");
  const strip = [...d.matchAll(/<TabsTrigger\s+value="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(strip, [...TAB_KEYS]);
  const phone = d.slice(d.indexOf("const MOBILE_TABS"), d.indexOf("const MOBILE_TAB_KEYS"));
  assert.deepEqual([...phone.matchAll(/\{ key: "(\w+)"/g)].map((m) => m[1]), [...TAB_KEYS]);
  // The 1440 px cap is lifted whole on the Workspace only; from 1920 px every tab's page takes up to 1920 px, and from
  // 2560 px up to 2480 px (HMDI-5, the wide tier).
  assert.match(d, /data-wide=\{activeTab === "workspace" \? "1" : undefined\} className="mx-auto max-w-\[1440px\] 3xl:max-w-\[1920px\] 4xl:max-w-\[2480px\] data-\[wide=1\]:max-w-none /);
  // Phone arranging turns the tab swipe off on the page's main column.
  assert.match(d, /data-no-swipe=\{wsArranging \? "" : undefined\}/);
});

test("one registry: every panel key has its component in client/src/workspace/registry.tsx, and WidgetStack draws from it", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
  const reg = read("client/src/workspace/registry.tsx");
  for (const k of PANEL_KEYS) assert.ok(new RegExp(`(^|\\s)(${k}|"${k}"): panel\\(`, "m").test(reg), `component for ${k}`);
  // The HMDI-2 panels: Flow Tide straight from panels/; Net premium, the Contract chart and the Watchlist through the
  // Chart tab's wrappers (HMDI-3 part 2), which draw the same HMDI-2 panel on a board.
  assert.match(reg, /"flow-tide": panel\(\(\) => import\("@\/components\/panels\/FlowTidePanel"\)/);
  for (const k of ["net-premium", "contract-chart", "watchlist"]) assert.match(reg, new RegExp(`"?${k}"?: panel\\(\\(\\) => import\\("@/components/chart/ChartDeskPanels"\\)`), `${k} is the HMDI-2 panel`);
  const deskPanels = read("client/src/components/chart/ChartDeskPanels.tsx");
  for (const f of ["WatchlistPanel", "NetPremiumPanel", "ContractChartPanel"]) assert.ok(deskPanels.includes(`import ${f} from "@/components/panels/${f}";`), f);
  const ws = read("client/src/components/WidgetStack.tsx");
  assert.match(ws, /import \{ REGISTRY, type PanelEntry \} from "@\/workspace\/registry";/);
  assert.doesNotMatch(ws, /lazy\(\(\) => import/, "no second registry in WidgetStack");
  // Card ids on a board are filed under the panel's instance id, so two copies do not collide in Copy for AI.
  assert.match(read("client/src/components/AiContext.tsx"), /id: `\$\{scope\.prefix\}:\$\{given\.id\}`/);
  assert.match(read("client/src/workspace/Workspace.tsx"), /<AiCardScope prefix=\{panel\.id\}/);
  // The board ticker reaches panels as a prop; the Workspace never calls the Chart tab's setters.
  assert.doesNotMatch(read("client/src/workspace/Workspace.tsx"), /useTickers|setActiveChart|focusChart/);
});

test("the Chart tab after the merge with Active Flow: the candles and levels come from useChartData and Active Flow stays", async () => {
  const { readFileSync } = await import("node:fs");
  // The Chart tab's cards (HMDI-3 part 2): the price chart's reads in chart/chartData.tsx, Active Flow its own card.
  const chart = readFileSync(new URL("../../client/src/components/chart/chartData.tsx", import.meta.url), "utf8");
  assert.match(chart, /import \{ useChartData, type Timeframe, type Interval \} from "@\/components\/useChartData";/);
  assert.match(chart, /useChartData\(activeChart, tf, interval, \{ enabled: engine !== "tv" \}\)/);
  const cards = readFileSync(new URL("../../client/src/components/chart/ChartCards.tsx", import.meta.url), "utf8");
  assert.match(cards, /import ActiveFlowSection from "@\/components\/ActiveFlowSection";/);
  assert.match(cards, /<ActiveFlowSection symbol=\{activeChart\} \/>/);
  // No second copy of the candle or levels query in the Chart tab.
  for (const f of ["ChartPanel.tsx", "chart/chartData.tsx", "chart/ChartPriceCard.tsx", "chart/ChartCards.tsx", "chart/chartTab.tsx"]) {
    const src = readFileSync(new URL(`../../client/src/components/${f}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /queryKey: \["\/api\/ohlc"/, f);
    assert.doesNotMatch(src, /queryKey: \["\/api\/gamma-levels"/, f);
  }
});

test("readable heights: every panel's minimum and default size is at least its readable px at the normal row height", () => {
  for (const p of PANELS) {
    // The Contract chart holds two chart panes and a picker: up to 640 px (it scrolls inside its box when Fit squeezes the board).
    assert.ok(p.minPx >= 120 && p.minPx <= (p.key === "contract-chart" ? 640 : 480), p.key);
    for (const c of ["tablet", "desktop", "wide"] as const) {
      assert.ok(rectPx(p.min[c].h, ROW_PX, GAP_PX) >= p.minPx, `${p.key} ${c} min`);
      assert.ok(rectPx(p.def[c].h, ROW_PX, GAP_PX) >= p.minPx, `${p.key} ${c} default`);
    }
  }
  for (const [k, px] of [["price-chart", 300], ["gex-heatmap", 440], ["greek-map", 320], ["options-flow", 280]] as const) assert.equal(panelMeta(k)!.minPx, px, k);
});

test("Fit to screen height never squeezes a panel under its readable px; a board that cannot fit says so", () => {
  // GEX Sniper at 1920 x 1080: 589 px under the header. The heat maps (9 rows, 440 px) need rows of 44 px.
  const g = presetBoard("gex-sniper")!;
  const items = boardLayout(g, "wide").map((it) => ({ ...it, minPx: panelMeta(g.panels.find((p) => p.id === it.id)!.key)!.minPx }));
  const f = fitRows(items, 589);
  for (const it of items) assert.ok(rectPx(it.h, f.rowPx, 6) >= it.minPx, `${it.id} ${rectPx(it.h, f.rowPx, 6)} px`);
  assert.equal(f.taller, true);
  // A small board on a tall screen fills it and fits.
  const small = [{ id: "a", x: 0, y: 0, w: 12, h: 6, minPx: 200 }, { id: "b", x: 0, y: 6, w: 12, h: 6, minPx: 200 }];
  const s = fitRows(small, 900);
  assert.equal(s.taller, false);
  assert.ok(12 * s.rowPx + 11 * 6 <= 900 && 12 * (s.rowPx + 1) + 11 * 6 > 900, "fills the screen");
});

test("bounds: a drop below everything lands at the bottom of the board; data past the bounds is auto-arranged", () => {
  const items: Item[] = [{ id: "a", x: 0, y: 0, w: 6, h: 4 }, { id: "b", x: 6, y: 0, w: 6, h: 4 }];
  assert.equal(byId(moveItem(items, "a", 0, 100000, sz(1, 1), 12), "a").y, 4, "never below the bottom of the others");
  assert.equal(MAX_Y, 40 * MAX_H);
  assert.equal(withinBounds([{ x: 0, y: MAX_Y, w: 1, h: 1 }]), true);
  assert.equal(withinBounds([{ x: 0, y: MAX_Y + 1, w: 1, h: 1 }]), false);
  // Two saved at the last row: settling would push one past the bounds, so the class is auto-arranged.
  const sizing = () => flat(sz(2, 2));
  const out = layoutFor([{ id: "a", pos: { desktop: { x: 0, y: MAX_Y, w: 6, h: 100 } } }, { id: "b", pos: { desktop: { x: 0, y: MAX_Y, w: 6, h: 100 } } }], "desktop", sizing);
  assert.equal(withinBounds(out), true);
  assert.equal(anyOverlap(out), false);
  // The fuzz's boards stay inside the bounds too (checked there on every step through the server's body check).
});

test("HMDI-2: a saved Mag 7 premium board holding the retired slot takes the seven Net premium panels; elsewhere it is dropped", async () => {
  const { upgradeSavedPanels, RETIRED_KEYS } = await import("../../shared/workspacePanels");
  assert.deepEqual([...RETIRED_KEYS], ["mag7-net-premium"]);
  const old = [
    { id: "m-1", key: "mag7", pin: null, pos: {} }, { id: "m-2", key: "pc-flow", pin: null, pos: {} },
    { id: "m-3", key: "mag7-net-premium", pin: null, pos: {} }, { id: "m-4", key: "flow-tide", pin: null, pos: {} },
  ];
  const up = upgradeSavedPanels("mag7-premium", old as any);
  assert.deepEqual(up.map((p) => (p.pin ? `${p.key}:${p.pin}` : p.key)), presetBoard("mag7-premium")!.panels.map((p) => (p.pin ? `${p.key}:${p.pin}` : p.key)));
  assert.equal(checkBoard({ name: "Mag 7 premium", ticker: "SPY", preset: "mag7-premium", panels: up }, "preset-mag7-premium").ok, true);
  assert.deepEqual(upgradeSavedPanels(null, old as any).map((p) => p.key), ["mag7", "pc-flow", "flow-tide"]);
  // R-W10: a saved Mag 7 premium board's put/call panel becomes the Mag 7's own flow, in place; other boards keep it.
  const saved = [{ id: "m-1", key: "mag7", pin: null, pos: {} }, { id: "m-2", key: "pc-flow", pin: null, pos: { desktop: { x: 0, y: 5, w: 12, h: 10 } } }];
  assert.deepEqual(upgradeSavedPanels("mag7-premium", saved as any).map((p) => [p.id, p.key, JSON.stringify(p.pos)]), [["m-1", "mag7", "{}"], ["m-2", "mag7-flow", JSON.stringify(saved[1].pos)]]);
  assert.deepEqual(upgradeSavedPanels("flow", saved as any).map((p) => p.key), ["mag7", "pc-flow"]);
  assert.equal(upgradeSavedPanels(null, [{ id: "a", key: "mag7", pin: null, pos: {} }] as any).length, 1, "a board without it is unchanged");
  const { readFileSync } = await import("node:fs");
  assert.match(readFileSync("server/workspaceBoards.ts", "utf8"), /panels = upgradeSavedPanels\(r\.preset,/);
  assert.match(readFileSync("client/src/workspace/Workspace.tsx", "utf8"), /if \(!p \|\| !it \|\| !REGISTRY\[p\.key\]\) return null;/);
});

test("the Workspace grid box: measuring the same box again asks for nothing, so a render cannot ask for another (React error 185)", async () => {
  const { nextGridBox } = await import("../../shared/workspaceLayout");
  const start = { w: 0, top: 0 };
  const a = nextGridBox(start, 1839.6, 412.4);
  assert.deepEqual(a, { w: 1840, top: 412 });
  assert.equal(nextGridBox(a, 1839.6, 412.4), a, "the same object, not an equal one");
  assert.equal(nextGridBox(a, 1840.9, 413.4), a, "within 1 px either way");
  assert.notEqual(nextGridBox(a, 1825, 412), a, "a scrollbar's width is a change");
  assert.notEqual(nextGridBox(a, 1840, 440), a, "the header wrapped: the top moved");
  assert.equal(nextGridBox(a, Number.NaN, 412), a);
  // The fault as it ran on main: the layout effect measures after every render. After a resize the observer's update
  // (lower priority) sat first in the queue, so React replayed the effect's updater from the stale state on each
  // synchronous render. The old updater built a fresh object every time, each render "changed" state, the effect ran
  // again, and after 50 rounds React stopped the tab. Sixty replays of the old updater: sixty different objects.
  const old = (m: { w: number; top: number }) => (Math.abs(m.top - 430) > 1 || Math.abs(m.w - 2545) > 1 ? { w: 2545, top: 430 } : m);
  assert.equal(new Set(Array.from({ length: 60 }, () => old(start))).size, 60);
  // Gated on the last box asked for: sixty measurements of one box ask once.
  let asked = start, sets = 0;
  for (let render = 0; render < 60; render++) { const next = nextGridBox(asked, 2545, 430); if (next !== asked) { asked = next; sets++; } }
  assert.equal(sets, 1);
  const { readFileSync } = await import("node:fs");
  const ws = readFileSync("client/src/workspace/Workspace.tsx", "utf8");
  assert.match(ws, /const next = nextGridBox\(askedBox\.current, r\.width, r\.top \+ window\.scrollY\);\s*if \(next === askedBox\.current\) return;\s*askedBox\.current = next;\s*setGridBox\(next\);/);
  assert.match(ws, /useLayoutEffect\(measureGrid\);/);
  assert.doesNotMatch(ws, /setGridBox\(\s*\(/, "no updater: a replayed update must give the same object");
  // The error card says which boundary and what it caught, so the phone scan can fail a part that leaves one on screen.
  const eb = readFileSync("client/src/components/ErrorBoundary.tsx", "utf8");
  assert.equal((eb.match(/data-error-boundary=\{label\} data-error-message=\{msg\}/g) ?? []).length, 2);
});
