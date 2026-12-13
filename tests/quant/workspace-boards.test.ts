// Workspace boards on the server (server/workspaceBoards.ts) and the fixed tabs' layout body check
// (shared/workspacePanels.ts checkWidgetLayout): docs/HMDI_FRAMEWORK.md section 6. The store runs on an in-memory
// database; every write goes through the same body check the route uses.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { sqliteWorkspaceStore } from "../../server/workspaceBoards";
import { MAX_BOARDS, STACK_KEYS, checkWidgetLayout, presetBoard } from "../../shared/workspacePanels";

async function memoryDb(): Promise<any> {
  try { const D = createRequire(import.meta.url)("better-sqlite3"); return new D(":memory:"); }
  catch { const { DatabaseSync } = await import("node:sqlite" as string); return new DatabaseSync(":memory:"); }
}

test("boards save, list in creation order, version up on each save, and delete", async () => {
  const st = sqliteWorkspaceStore(await memoryDb());
  assert.deepEqual(st.list(), []);
  const g = presetBoard("gex-sniper")!;
  const a = st.save(g.id, g, 1000);
  assert.equal(a.ok, true);
  assert.equal(a.ok && a.board.version, 1);
  const f = presetBoard("flow")!;
  st.save(f.id, f, 2000);
  const again = st.save(g.id, { ...g, version: 1, ticker: "qqq", name: "GEX Sniper QQQ" }, 3000);
  assert.equal(again.ok && again.board.version, 2);
  const list = st.list();
  assert.deepEqual(list.map((b) => [b.id, b.ticker, b.version, b.updatedAt]), [["preset-gex-sniper", "QQQ", 2, 3000], ["preset-flow", "SPY", 1, 2000]]);
  assert.deepEqual(list[0].panels, g.panels, "panels come back as saved");
  assert.equal(st.remove("preset-flow"), true);
  assert.deepEqual(st.list().map((b) => b.id), ["preset-gex-sniper"]);
  assert.equal(st.remove("DROP TABLE"), false);
});

test("a bad body is refused with the reason and nothing is written", async () => {
  const st = sqliteWorkspaceStore(await memoryDb());
  const r = st.save("b1", { name: "x", ticker: "SPY", panels: [{ id: "a", key: "nope", pin: null, pos: {} }] }, 1);
  assert.equal(r.ok, false);
  assert.equal(!r.ok && r.status, 400);
  assert.match(!r.ok ? r.error : "", /unknown panel/);
  assert.deepEqual(st.list(), []);
});

test("at most 30 boards: the 31st new board is refused, saving an existing one still works", async () => {
  const st = sqliteWorkspaceStore(await memoryDb());
  const body = { name: "b", ticker: "SPY", panels: [] };
  for (let i = 0; i < MAX_BOARDS; i++) assert.equal(st.save(`b${i}`, body, i).ok, true);
  const over = st.save("one-more", body, 99);
  assert.equal(over.ok, false);
  assert.equal(!over.ok && over.status, 422);
  assert.equal(st.save("b3", { ...body, name: "renamed", version: 1 }, 100).ok, true);
  assert.equal(st.list().length, MAX_BOARDS);
});

test("names and ids that try to inject SQL are stored as text or refused", async () => {
  const db = await memoryDb();
  const st = sqliteWorkspaceStore(db);
  const r = st.save("b1", { name: "x'); DROP TABLE workspace_boards;--", ticker: "SPY", panels: [] }, 1);
  assert.equal(r.ok, true);
  assert.equal(st.list()[0].name, "x'); DROP TABLE workspace_boards;--");
  assert.equal(st.save("b1'; --", { name: "x", ticker: "SPY", panels: [] }, 2).ok, false);
});

test("a stored row with a panel key since removed still loads, without that panel", async () => {
  const db = await memoryDb();
  const st = sqliteWorkspaceStore(db);
  const g = presetBoard("flow")!;
  st.save(g.id, g, 1);
  const panels = [...g.panels, { id: "zz1", key: "retired-panel", pin: null, pos: {} }];
  db.prepare("UPDATE workspace_boards SET panels_json = ? WHERE id = ?").run(JSON.stringify(panels), g.id);
  const back = st.list()[0];
  assert.deepEqual(back.panels.map((p) => p.id), g.panels.map((p) => p.id));
});

test("the fixed tabs' layout PUT takes only known tabs and stack keys", () => {
  assert.deepEqual(checkWidgetLayout("signals", { order: ["whale-flow", "pc-flow"], hidden: ["tracked-signals"] }), { ok: true, layout: { order: ["whale-flow", "pc-flow"], hidden: ["tracked-signals"], collapsed: [] } });
  assert.match((checkWidgetLayout("../etc", { order: [] }) as any).error, /unknown tab/);
  assert.match((checkWidgetLayout("Signals", { order: [] }) as any).error, /unknown tab/);
  assert.match((checkWidgetLayout("regime", { order: ["canary", "<img>"] }) as any).error, /unknown widget/);
  assert.match((checkWidgetLayout("regime", { order: ["net-premium"] }) as any).error, /unknown widget/, "a Workspace-only panel is not a stack widget");
  assert.match((checkWidgetLayout("regime", { order: "canary" }) as any).error, /order/);
  assert.match((checkWidgetLayout("regime", { order: [], hidden: "x" }) as any).error, /hidden/);
  assert.match((checkWidgetLayout("regime", { order: [5] }) as any).error, /unknown widget/);
  const dup = checkWidgetLayout("regime", { order: ["canary", "canary"], hidden: ["canary", "order-flow"] });
  assert.deepEqual(dup.ok && dup.layout, { order: ["canary"], hidden: ["order-flow"], collapsed: [] });
  // Every key a stack shows today is accepted.
  for (const k of ["whale-flow", "tracked-signals", "pc-flow", "mag7", "canary", "thermal-heatmap", "order-flow", "regime-panel", "depth-skew-flow", "odte-tracker", "ml-accuracy"]) assert.ok(STACK_KEYS.includes(k), k);
});

test("the routes check the tab, are registered under /api, and every statement is parameterized", () => {
  const routes = readFileSync(new URL("../../server/routes.ts", import.meta.url), "utf8");
  assert.match(routes, /app\.put\("\/api\/layout\/:tab"[\s\S]{0,200}checkWidgetLayout\(String\(req\.params\.tab\), req\.body\)/);
  assert.match(routes, /registerWorkspaceRoutes\(app\)/);
  const src = readFileSync(new URL("../../server/workspaceBoards.ts", import.meta.url), "utf8");
  for (const m of src.matchAll(/prepare\(("|`)([^"`]+)\1\)/g)) assert.ok(!/\$\{/.test(m[2]), `no string building in ${m[2]}`);
  assert.ok(/app\.(get|put|delete)\("\/api\/workspace\/boards/.test(src));
});

test("a save made from an older version is refused with the stored copy, never written over (two devices)", async () => {
  const st = sqliteWorkspaceStore(await memoryDb());
  const g = presetBoard("flow")!;
  assert.equal(st.save(g.id, g, 1).ok, true); // version 1 stored
  const mac = st.save(g.id, { ...g, version: 1, ticker: "QQQ" }, 2); // the Mac moves on from version 1 to 2
  assert.equal(mac.ok && mac.board.version, 2);
  const phone = st.save(g.id, { ...g, version: 1, ticker: "IWM" }, 3); // the iPhone still holds version 1
  assert.equal(phone.ok, false);
  if (!phone.ok) {
    assert.equal(phone.status, 409);
    assert.equal(phone.conflict, true);
    assert.equal(phone.current?.ticker, "QQQ", "the stored copy comes back so the client can adopt it");
    assert.equal(phone.current?.version, 2);
  }
  assert.equal(st.list()[0].ticker, "QQQ", "nothing was overwritten");
  // A save that names a version newer than the stored one is refused too.
  assert.equal(st.save(g.id, { ...g, version: 9 }, 4).ok, false);
});

test("the preset seeding race: two devices both seed on first view; the second is refused with the first's boards", async () => {
  const st = sqliteWorkspaceStore(await memoryDb());
  const a = presetBoard("gex-sniper")!, b = { ...presetBoard("gex-sniper")!, ticker: "QQQ" };
  assert.equal(st.save(a.id, a, 1).ok, true);
  const r = st.save(b.id, b, 2); // version 0: a create, but the row exists
  assert.equal(r.ok, false);
  if (!r.ok) { assert.equal(r.status, 409); assert.equal(r.current?.ticker, "$SPX"); }
  assert.equal(st.list().length, 1);
  assert.equal(st.list()[0].ticker, "$SPX");
});

test("a save to a board deleted on another device is refused (409, no stored copy), not recreated", async () => {
  const st = sqliteWorkspaceStore(await memoryDb());
  const g = presetBoard("flow")!;
  st.save(g.id, g, 1);
  st.remove(g.id);
  const r = st.save(g.id, { ...g, version: 1 }, 2);
  assert.equal(r.ok, false);
  if (!r.ok) { assert.equal(r.status, 409); assert.equal(r.current, null); }
  assert.deepEqual(st.list(), []);
});
