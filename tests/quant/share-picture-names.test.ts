// The 16:9 share picture's level names (owner, December 28, 2026: "Now, turning point +1 more" and "Unusual-volume area"
// ran past the panel's edge). Every name the picture can draw is tried in the room it has, with the letters' real widths:
// alone, with other levels in the same pill, at the price now and pinned at the scale's edge. The whole picture is drawn
// with each name in tests/quant/horizon-board.test.ts.
import test from "node:test";
import assert from "node:assert/strict";
import { LEVEL_CALCS, LEVEL_TIGHT, levelCalcName, levelTightName, type LevelCalcId } from "../../shared/levelPlainName";
import { pillWords } from "../../shared/shareChart";
import { hasBannedWord } from "../../shared/activeFlow";
import { interWidth } from "./helpers-inter-widths";
import { SHARE_LEVEL_NAMES as NAMES } from "./helpers-share-names";

// The 16:9 card: a 336 px gutter, 24 px letters, the pill's price bold (client/src/lib/shareCardImage.ts nameRoom).
const ROOM = (price: string) => 336 - 10 - 7 - 18 - interWidth(price, 24, 600);

test("every level name fits beside its pill on the 16:9 picture: alone, with up to nine others, at the price and at the edge", () => {
  assert.ok(NAMES.length >= 60, `${NAMES.length} names`);
  for (const name of NAMES) for (const rest of [0, 1, 2, 9]) for (const [price, now] of [["7,488", false], ["10,888", false], ["↑ 7,488", false], ["7,488", true]] as const) {
    const room = ROOM(price), weight = now ? 600 : 400;
    const others = NAMES.filter((n) => n !== name).slice(-rest || NAMES.length);
    const w = pillWords([name, ...others.slice(0, rest)], (t) => interWidth(t, 24, weight) <= room, now);
    for (const words of [w.one, ...(w.two ?? [])]) {
      const at = `${name} (+${rest}, ${price}${now ? ", now" : ""}): "${words}"`;
      assert.ok(interWidth(words, 24, weight) <= room, `${at} is ${Math.round(interWidth(words, 24, weight))} px in ${Math.round(room)}`);
      assert.doesNotMatch(words, /…|\.\.\./, `${at}: never cut`);
      assert.ok(!hasBannedWord(words), at);
    }
    // The level always has its name, on one line or two; the others are named or counted with "more".
    const shown = (w.two ?? [w.one]).join(" ");
    assert.doesNotMatch(shown, /\d+ levels?$/, `${name} (+${rest}, ${price}): ${shown}`);
    if (rest && !shown.replace("Now, ", "").includes(",")) assert.match(shown, / \+\d+ more\b/, shown);
  }
});

test("the two names the owner saw, and a name that fits is left whole", () => {
  const fits = (now: boolean) => (t: string) => interWidth(t, 24, now ? 600 : 400) <= ROOM("7,488");
  assert.ok(interWidth("Now, turning point +1 more", 24, 600) > ROOM("7,488") && interWidth("Unusual-volume area", 24) > ROOM("7,488"), "both were too long");
  assert.deepEqual(pillWords(["Turning point", "Unusual-volume area"], fits(true), true), { one: "Now, on 2 levels", two: ["Now, turning point", "+1 more"] });
  assert.equal(pillWords(["Unusual-volume area"], fits(false)).one, "Volume area");
  assert.equal(pillWords(["Turning point"], fits(false)).one, "Turning point");
  assert.equal(pillWords(["Call wall", "Call wall"], fits(false)).one, "Call wall", "a name is said once");
  assert.equal(pillWords(["Floor", "Day pivot"], fits(false)).one, "Floor, Day pivot");
  assert.equal(pillWords([], fits(true), true).one, "Now");
  assert.deepEqual(pillWords(["Floor", "Ceiling"], () => false), { one: "2 levels", two: null }, "the last resort is a count, never a cut word");
});

test("the tight forms: each still its own level, none longer than the name, no trade shorthand", () => {
  const tight = Object.values(LEVEL_TIGHT).map((x) => x!.toLowerCase()), full = Object.entries(LEVEL_CALCS);
  assert.equal(new Set(tight).size, tight.length);
  for (const [calc, t] of Object.entries(LEVEL_TIGHT) as Array<[LevelCalcId, string]>) {
    assert.ok(t.length < levelCalcName(calc).length, `${calc}: ${t}`);
    assert.ok(!full.some(([c, w]) => c !== calc && w.name.toLowerCase() === t.toLowerCase()), `${t} is no other level's name`);
    assert.doesNotMatch(t, /gamma|GEX|vanna|charm|vomma|zomma/i);
  }
  assert.equal(levelTightName("Expiry max pain Dec 24, 2026"), "Expiry pain");
  assert.equal(levelTightName("Call wall Dec 24, 2026"), "Call wall");
});
