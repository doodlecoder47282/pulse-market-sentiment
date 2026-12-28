import { test } from "node:test";
import assert from "node:assert/strict";
import { gammaMapShareCard, SHARE_MAX_ROWS, type GammaShareIn } from "../../shared/shareCard";

const strikes = [90, 95, 100, 105, 110];
const base: GammaShareIn = {
  spot: 101.5, strikes,
  expiries: [{ label: "2026-12-11", dte: 5 }, { label: "2026-12-18", dte: 12 }],
  cells: [
    { strikeIdx: 0, expIdx: 0, exposure: -2_000_000 }, { strikeIdx: 1, expIdx: 0, exposure: -500_000 },
    { strikeIdx: 2, expIdx: 0, exposure: 0 }, { strikeIdx: 3, expIdx: 0, exposure: 1_500_000 },
    { strikeIdx: 4, expIdx: 0, exposure: 3_000_000 }, { strikeIdx: 4, expIdx: 1, exposure: 1_000_000 },
    { strikeIdx: 0, expIdx: 1, exposure: -250_000 },
    { strikeIdx: 2, expIdx: 1, exposure: 400_000 },
  ],
  levels: { callWall: 110, putWall: 90, gammaFlip: 99 },
  readLabel: "Dec 4, 4:00 PM ET", dteMax: 45,
};

test("the picture carries every strike, the price line in its place, and the levels by name", () => {
  const c = gammaMapShareCard("NVDA", base)!;
  const ladder = c.rows.filter((r) => r.kind === "row");
  assert.equal(ladder.length, 5);
  // Highest strike first; the price (101.5) sits between 105 and 100.
  assert.deepEqual(c.rows.map((r) => (r.kind === "price" ? "PRICE" : r.cells[0].text)), ["110", "105", "PRICE", "100", "95", "90"]);
  const top = c.rows[0] as Extract<typeof c.rows[number], { kind: "row" }>;
  assert.deepEqual(top.tags, [{ text: "calming above", tone: "up" }]);
  assert.deepEqual(top.cells.map((x) => x.text), ["110", "+$3.0M", "+$1.0M", "+$4.0M"]);
  assert.equal(top.cells[1].fill, "pos"); assert.equal(top.cells[1].depth, 1); assert.equal(top.cells[1].outline, true);
  assert.deepEqual(c.head.map((h) => h.text), ["Strike", "Dec 11, 2026", "Dec 18, 2026", "Total"]);
  assert.deepEqual(c.facts.map((f) => f.value).slice(0, 3), ["110", "90", "99"]);
  assert.equal(c.headline, "101.5");
});

test("a missing cell is blank and a zero is a zero: nothing is filled in", () => {
  const c = gammaMapShareCard("NVDA", base)!;
  const row100 = c.rows.find((r) => r.kind === "row" && r.cells[0].text === "100") as any;
  assert.equal(row100.cells[1].text, "0");
  assert.equal(row100.cells[1].fill, undefined);
  const row95 = c.rows.find((r) => r.kind === "row" && r.cells[0].text === "95") as any;
  assert.deepEqual([row95.cells[2].text, row95.cells[2].fill], ["", undefined]);
});

test("the read time, the settings and the limits travel with the picture; an old read says so", () => {
  const c = gammaMapShareCard("NVDA", base)!;
  assert.match(c.subtitle, /Dec 4, 4:00 PM ET/);
  assert.equal(c.warning, null);
  assert.ok(c.notes.some((n) => /open interest only/.test(n) && /45 days/.test(n) && /dealers are long the calls/.test(n)));
  assert.ok(c.notes.some((n) => /not a forecast/.test(n)));
  assert.match(gammaMapShareCard("NVDA", { ...base, lastSession: true })!.warning!, /last session/);
  assert.match(gammaMapShareCard("NVDA", { ...base, stale: true })!.warning!, /old/);
  assert.equal(gammaMapShareCard("NVDA", { ...base, levels: { callWall: null, putWall: 90, gammaFlip: null } })!.facts[0].value, "not found");
  // No emoji anywhere in the text.
  assert.equal(/\p{Extended_Pictographic}/u.test(JSON.stringify(c)), false);
});

test("nothing to draw gives no picture, and a long ladder says what it left out", () => {
  assert.equal(gammaMapShareCard("NVDA", { ...base, cells: [] }), null);
  assert.equal(gammaMapShareCard("NVDA", { ...base, spot: 0 }), null);
  const many = Array.from({ length: 90 }, (_, i) => 50 + i);
  const big = gammaMapShareCard("NVDA", { ...base, strikes: many, spot: 95, cells: many.map((_, i) => ({ strikeIdx: i, expIdx: 0, exposure: (i - 45) * 1000 || 1 })) })!;
  assert.ok(big.rows.filter((r) => r.kind === "row").length <= SHARE_MAX_ROWS);
  assert.ok(big.notes.some((n) => /^Not shown: \d+ strikes/.test(n)));
});

test("the card's own caveats travel onto the picture, and a bigger picture says it is bigger", () => {
  const c = gammaMapShareCard("NVDA", { ...base, oiNote: "held from the Dec 3 session", dealerSignNote: "Signs are a convention.", screen: { rows: 3, cols: 1 } })!;
  assert.ok(c.notes.includes("Open interest: held from the Dec 3 session"));
  assert.ok(c.notes.includes("Signs are a convention."));
  assert.ok(c.notes.some((n) => /more strikes and expirations than the grid on the site/.test(n)));
  assert.equal(gammaMapShareCard("NVDA", { ...base, screen: { rows: 36, cols: 6 } })!.notes.some((n) => /more strikes/.test(n)), false);
  assert.ok(c.notes.some((n) => /nearest the current one where the model's total changes sign/.test(n)));
});

test("the areas picture: highest area first, the price line between above and below, the card's own notes", async () => {
  const { volumeAreasShareCard } = await import("../../shared/shareCard");
  const area = (low: number, high: number, dollars: number, where: "above" | "below" | "at", awayPct: number) => ({ low, high, dollars, bars: 2, days: 2, dayList: ["2026-12-03", "2026-12-04"], where, awayPct, share: dollars / 6e6 });
  const c = volumeAreasShareCard("NVDA", {
    last: 100, sessions: 10, unusualBars: 7, unusualDollars: 6e6, allDollars: 9e7,
    areas: [area(96, 96.5, 1e6, "below", 3.5), area(104, 104.2, 4e6, "above", 4), area(101, 101.3, 1e6, "above", 1)],
    line: "The nearest area above NVDA is 101.00 to 101.30.", notes: ["Not a forecast."], readLabel: "Dec 4, 4:00 PM ET",
  })!;
  assert.deepEqual(c.rows.map((r) => (r.kind === "price" ? "PRICE" : r.cells[0].text)), ["104.00", "101.00", "PRICE", "96.00"]);
  assert.deepEqual(c.facts.map((f) => f.value), ["101.00 - 101.30", "96.00 - 96.50", "104.00 - 104.20", "$6M in 7 bars"]);
  assert.deepEqual(c.notes, ["The nearest area above NVDA is 101.00 to 101.30.", "Not a forecast."]);
  assert.equal(c.head.length, (c.rows[0] as any).cells.length);
  assert.deepEqual((c.rows[0] as any).tags, [{ text: "above", tone: "up" }, { text: "Dec 3, Dec 4, 2026", tone: "plain" }]);
  assert.equal(c.tagsHead, "Sessions it traded");
  assert.equal(volumeAreasShareCard("NVDA", { last: 100, sessions: 10, unusualBars: 0, unusualDollars: 0, allDollars: 1, areas: [], line: "", notes: [], readLabel: "" }), null);
  // All areas above the price: the price line goes last.
  const top = volumeAreasShareCard("NVDA", { last: 90, sessions: 10, unusualBars: 1, unusualDollars: 1e6, allDollars: 1e7, areas: [area(96, 96.5, 1e6, "above", 6.7)], line: "x", notes: [], readLabel: "" })!;
  assert.deepEqual(top.rows.map((r) => r.kind), ["row", "price"]);
});

test("the gamma picture marks unusual-volume areas on the strikes they cover, with dollars and dates", async () => {
  const { areaStrikes } = await import("../../shared/shareCard");
  assert.deepEqual(areaStrikes([90, 95, 100, 105, 110], { low: 94, high: 101 }), [95, 100]);
  // Between two strikes: the nearest to its middle. Outside the ladder: nowhere.
  assert.deepEqual(areaStrikes([90, 95, 100, 105, 110], { low: 101, high: 102 }), [100]);
  assert.deepEqual(areaStrikes([90, 95, 100, 105, 110], { low: 120, high: 121 }), []);
  assert.deepEqual(areaStrikes([], { low: 1, high: 2 }), []);
  const c = gammaMapShareCard("NVDA", { ...base, volumeAreas: { sessions: 10, areas: [{ low: 104.5, high: 105.5, dollars: 4.2e6, dayList: ["2026-12-01", "2026-12-04"] }, { low: 300, high: 301, dollars: 1e6, dayList: ["2026-12-02"] }] } })!;
  const row105 = c.rows.find((r) => r.kind === "row" && r.cells[0].text === "105") as any;
  assert.deepEqual(row105.tags, [{ text: "vol $4M · Dec 1, Dec 4, 2026", tone: "plain" }]);
  const row110 = c.rows.find((r) => r.kind === "row" && r.cells[0].text === "110") as any;
  assert.deepEqual(row110.tags, [{ text: "calming above", tone: "up" }]);
  assert.ok(c.notes.some((n) => /"vol" marks an unusual-volume area/.test(n) && /last 10 sessions/.test(n) && /does not say who traded/.test(n)));
  // No areas, no note.
  assert.equal(gammaMapShareCard("NVDA", base)!.notes.some((n) => /"vol" marks/.test(n)), false);
});

test("the ticker read picture: the call in plain words, what is behind and against it, the read's own lines", async () => {
  const { tickerReadShareCard } = await import("../../shared/shareCard");
  const c = tickerReadShareCard("NVDA", {
    price: 131.42, readLabel: "Dec 4, 4:00 PM ET", priceNote: "From the last session: the market is closed",
    call: { sentence: "NVDA leans up, clearly (68 of 100).", score: 68, direction: "up", grade: "B", read: 11, total: 14, forIt: ["above its 20-session average", "outrunning the market"], against: "options volume leans to puts", change: "Without the trend input the score would be 59." },
    lines: ["Next level up: 135.00 (ceiling, gamma map), 2.7% above.", "Options price it between 126.10 and 137.20 by Friday."], record: "Record: 3 of 5 graded calls right.",
  })!;
  assert.equal(c.lead, "NVDA leans up, clearly (68 of 100).");
  assert.deepEqual(c.facts.map((f) => f.value), ["up", "68 of 100", "B", "11 of 14"]);
  assert.deepEqual(c.notes.slice(0, 6), ["Behind it: above its 20-session average; outrunning the market.", "Against it: options volume leans to puts.", "Without the trend input the score would be 59.", "Next level up: 135.00 (ceiling, gamma map), 2.7% above.", "Options price it between 126.10 and 137.20 by Friday.", "Record: 3 of 5 graded calls right."]);
  assert.match(c.notes[c.notes.length - 1], /not a probability: 50 is no lean, and 68 does not mean a 68% chance/);
  assert.deepEqual([c.head.length, c.rows.length, c.warning, c.headline], [0, 0, "From the last session: the market is closed", "131.42"]);
  // No call but lines: still a picture, and it says the call was not made. Nothing at all: no picture.
  assert.equal(tickerReadShareCard("NVDA", { price: null, readLabel: "", call: null, lines: ["x"] })!.facts[0].value, "not made");
  assert.equal(tickerReadShareCard("NVDA", { price: 1, readLabel: "", call: null, lines: [] }), null);
  // A grade held down by the volatility rule says why, as the card does.
  const capped = tickerReadShareCard("NVDA", { price: 1, readLabel: "", call: { sentence: "s", score: 70, direction: "up", grade: "B", gradeCap: "Held at B: volatility is stressed.", read: 9, total: 14, forIt: [], against: null, change: null }, lines: [] })!;
  assert.equal(capped.notes[0], "Held at B: volatility is stressed.");
});
