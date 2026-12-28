// tests/quant/chart-picture.test.ts: a failed picture and a blank chart are told apart, and neither passes; and the
// horizon boards hold their cards' room while they read (shared/boardRoom.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CHART_MIN_LIT, chartPicture } from "../ux/chart-picture.mjs";
import { BOARD_ROOM_PHONE, boardRoom, keepRoom, roomKey } from "../../shared/boardRoom.ts";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("each way a chart's picture can go wrong has its own words, and the floor is still 1%", () => {
  assert.equal(CHART_MIN_LIT, 0.01);
  const drawn = { h: 280, lines: 4, lit: 0.05, flat: false, movedPx: 0, shotError: null };
  assert.deepEqual(chartPicture(drawn), { ok: true, words: "280 px tall, 4 lines, 5.0% lit" });
  const cases: Array<[object, RegExp]> = [[{ shotError: "Timeout 30000ms" }, /PICTURE FAILED.*Timeout/], [{ lit: 0, flat: true }, /BLANK.*not painted/], [{ lit: 0.0099 }, /BLANK.*almost nothing/], [{ lit: 0.05, lines: 0 }, /NO LINES/], [{ h: 0 }, /not on the page/]];
  for (const [x, re] of cases) { const r = chartPicture({ ...drawn, ...x }); assert.equal(r.ok, false); assert.match(r.words, re); }
  assert.doesNotMatch(chartPicture({ ...drawn, shotError: "x" }).words, /BLANK|% lit/);
  const scan = read("tests/ux/phone-layout-scan.mjs");
  assert.match(scan, /chartPicture\(/); assert.match(scan, /shotError = String/);
});

test("a board card that is reading holds the height it drew last, else a phone's usual height, else none", () => {
  const card = "models-quarter-levels", kept = keepRoom(null, card, 390, 322.6);
  assert.equal(boardRoom(kept, card, "levels", 390), 323);
  assert.equal(boardRoom(kept, card, "levels", 412), BOARD_ROOM_PHONE.levels, "another width wraps differently");
  assert.equal(boardRoom(null, card, "levels", 390), BOARD_ROOM_PHONE.levels);
  assert.equal(boardRoom(null, card, "levels", 1024), null);
  assert.equal(boardRoom("not json", card, "trend", 390), BOARD_ROOM_PHONE.trend);
  assert.equal(boardRoom(JSON.stringify({ [roomKey(card, 390)]: 99999 }), card, "levels", 390), BOARD_ROOM_PHONE.levels, "an impossible height is not used");
  assert.match(read("client/src/components/models/HorizonBoardCards.tsx"), /style=\{room && !failed \? \{ minHeight: room \} : undefined\}/);
});
