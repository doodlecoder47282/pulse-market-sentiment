// Liquid glass, the systematic guard: every text colour on every translucent background in client/src, in every
// place it can sit, at every slider step, over every backdrop the pools can make, in the dark themes and the light
// one, against the same box at Solid. The model (what is under what) is in tests/quant/glass-pairs.ts; the layering
// it uses is parsed from the selectors in client/src/index.css, so a change there is a change here.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AA, BASE, SEL, THEME, allPairs, elementFor, layeringOf, matches, required, stackingTokens, worstPair, paintsOf,
  type PairRow, type ThemeName,
} from "./glass-pairs";
import { contrastRatio, over, type Rgb } from "../../shared/glass";

// Boxes the static model cannot place, each checked by hand and named here with the reason. Each entry must still
// match at least one pair below the rule (else it is stale and the test fails), and nothing else may.
const KNOWN: { file: string; cls: string; themes: ThemeName[]; why: string }[] = [
  {
    file: "client/src/components/WhaleFlowPanel.tsx", cls: "bg-card/20 px-3 py-2 text-xs space-y-1 opacity-80",
    themes: ["black", "navy", "navy-glow", "graphite", "light"],
    why: "a closed position row: drawn only inside its closed-group box (bg-card/20, which has its own plate), never straight on a card or the page; its opacity-80 makes it a stacking context, so it has no plate of its own",
  },
  {
    file: "client/src/components/SectorWeb.tsx", cls: "bg-cyan-500/10 px-3 py-1.5 text-[11px] text-cyan-200 backdrop-blur",
    themes: ["light"], why: "the focus banner over the sector graph: cyan-200 on a light page is 1.1:1 at Solid already (a dark-theme colour)",
  },
  {
    file: "client/src/components/AlphaNewsOverlay.tsx", cls: "bg-zinc-950/95 p-3 shadow-2xl backdrop-blur-sm",
    themes: ["light"], why: "the news panel floating over the chart (z-30): a near-black panel in every theme; at Solid the light theme's own text on it is 1.0 to 3.2:1 already",
  },
  {
    file: "client/src/components/MacroCarousel.tsx", cls: "bc-glass-strip",
    themes: ["light"], why: "the tape: a black gradient on its strip, made for the dark themes; grey label text on it in the light theme is 2.0 to 3.6:1 at Solid already",
  },
  {
    file: "client/src/components/TradeEnvironmentStrip.tsx", cls: "bg-rose-950/70 text-rose-300 border-rose-800 animate-pulse",
    themes: ["light"], why: "the STRIKE chip pulses (an animation, so a stacking context, so no underlay): a near-black chip; in the light theme 3.49:1 at Solid, 3.44 at worst on glass",
  },
];
const known = (r: PairRow) => KNOWN.find((k) => k.themes.includes(r.theme) && r.at.every((a) => a.file === k.file && a.cls.includes(k.cls)));

const { literals, rows } = allPairs();
const fmt = (r: PairRow) => `${r.glass.toFixed(2)} on glass (${r.where}) against ${r.solid.toFixed(2)} at Solid: ${r.text} on ${r.at[0].file.replace("client/src/", "")}:${r.at[0].line} ${r.at[0].kind} "${r.at[0].cls.slice(0, 80)}" ${r.theme} ${r.place}${r.at.length > 1 ? ` (and ${r.at.length - 1} more with the same figure)` : ""}`;

test("the scan finds every translucent background, and reads the stylesheet's own selectors", () => {
  assert.ok(literals.length >= 900, `${literals.length} class strings with a translucent background`);
  assert.ok(rows.length >= 3000, `${rows.length} distinct pairs`);
  // The selectors are read from index.css and understood.
  const badge = (cls: string) => elementFor("Badge", cls), button = (cls: string) => elementFor("Button", cls), card = (cls: string) => elementFor("Card", cls), plain = (cls: string) => elementFor("plain", cls);
  assert.match(BASE.Badge, /\bhover-elevate\b/);
  assert.match(BASE.Button, /\bhover-elevate active-elevate-2\b/);
  assert.match(BASE.Card, /\bbc-glass-card\b/);
  // A tinted Badge or Button gets the opaque underlay and is taken out of being a stacking context.
  for (const el of [badge("bg-red-500/20 text-red-400"), button("bg-orange-500/20 text-orange-400"), plain("rounded bg-amber-500/10 p-2")]) {
    assert.ok(matches(SEL.tint, el), el.cls);
    assert.deepEqual(layeringOf(el), { underlay: "tint", looseUnderlay: "tint", coversTint: false, inside: false, opacity: 1 }, el.cls);
  }
  assert.ok(matches(SEL.unstack, badge("bg-red-500/20 text-red-400")) && matches(SEL.unstack, button("bg-cyan-500/20 text-cyan-300")));
  assert.ok(!matches(SEL.unstack, badge("text-red-400")), "a Badge with no fill of its own keeps hover-elevate as it is");
  // A disabled button and a pressed one: no underlay (it would be drawn over the tint).
  assert.ok(!matches(SEL.tint, { ...button("bg-red-500/20"), disabled: true }));
  // A dark surface colour that holds no card: the plate under it. A card with its own background: the plate under it.
  assert.equal(layeringOf(plain("rounded bg-muted/20 p-2")).underlay, "surface");
  assert.equal(layeringOf(badge("bg-muted/20 text-muted-foreground")).underlay, "surface");
  assert.equal(layeringOf(card("bg-card/40")).underlay, "card");
  assert.equal(layeringOf(card("bg-muted/10 p-3")).underlay, "card");
  assert.equal(layeringOf(card("bg-amber-500/10")).underlay, "tint", "a tinted card is a tinted box");
  // Stacking contexts are left out, and found.
  assert.equal(layeringOf(plain("bg-amber-500/10 backdrop-blur")).underlay, null);
  assert.deepEqual(stackingTokens("bg-amber-500/10 z-10 opacity-80 disabled:opacity-50 hover:scale-105 backdrop-blur"), ["z-10", "opacity-80", "backdrop-blur"]);
  // The cases the review named are in the scan.
  const has = (file: string, cls: string) => rows.some((r) => r.at.some((a) => a.file.endsWith(file) && a.cls.includes(cls)));
  assert.ok(has("ChainAudit.tsx", "bg-red-500/20 text-red-400"), "ChainAudit IV rich / PUT badges");
  assert.ok(has("LiveOdteTracker.tsx", "bg-rose-500/10"), "LiveOdteTracker rose/10 button");
  assert.ok(has("edgelab/AnomalyPanel.tsx", "bg-rose-500/15 text-rose-500"), "AnomalyPanel badge");
  assert.ok(has("SeasonalityResearch.tsx", "bg-card/40"), "Seasonality research cards");
  assert.ok(has("RegimePredictPanel.tsx", "bg-muted/10"), "Regime predict card");
});

test("no underlay is ever drawn over a box's own tint (a tinted box that is a stacking context gets none)", () => {
  const bad = rows.filter((r) => r.layering.coversTint);
  assert.deepEqual(bad.map(fmt), []);
});

test("every text colour on every translucent background: never below 4.5:1 where it was 4.5 or more at Solid, never worse than at Solid where it was less", (t) => {
  const below = rows.filter((r) => r.glass < required(r));
  const unexplained = below.filter((r) => !known(r));
  assert.deepEqual(unexplained.map(fmt), [], "pairs the glass makes worse than the rule allows");
  for (const k of KNOWN) assert.ok(below.some((r) => known(r) === k), `stale entry in KNOWN: ${k.file} "${k.cls}"`);
  // The worst figures, for the PR and docs/MASTER_FIX_LIST.md.
  const dark = rows.filter((r) => r.theme !== "light" && !known(r) && r.solid >= AA).sort((a, b) => a.glass - b.glass);
  const light = rows.filter((r) => r.theme === "light" && !known(r) && r.solid >= AA).sort((a, b) => a.glass - b.glass);
  t.diagnostic(`${literals.length} class strings, ${rows.length} distinct pairs, ${below.length - unexplained.length} known exceptions`);
  t.diagnostic(`worst dark (pairs at 4.5+ at Solid): ${fmt(dark[0])}`);
  t.diagnostic(`worst light (pairs at 4.5+ at Solid): ${fmt(light[0])}`);
  assert.ok(dark[0].glass >= AA && light[0].glass >= AA);
});

test("the review's cases: tinted Badges and Buttons read as at Solid; cards with their own background hold 4.5:1", (t) => {
  const worst = (file: string, cls: string, text: string, themes: ThemeName[]) => {
    const rs = rows.filter((r) => themes.includes(r.theme) && r.text === text && r.at.some((a) => a.file.endsWith(file) && a.cls.includes(cls)));
    assert.ok(rs.length > 0, `${file} ${cls} ${text}`);
    return rs.reduce((a, b) => (b.glass < a.glass ? b : a));
  };
  const DARK: ThemeName[] = ["black", "navy", "navy-glow", "graphite"];
  const cases: [string, string, string, string, ThemeName[]][] = [
    ["ChainAudit IV rich / PUT badge", "ChainAudit.tsx", "bg-red-500/20 text-red-400", "text-red-400", DARK],
    ["LiveOdteTracker rose/20 badge", "LiveOdteTracker.tsx", "bg-rose-500/20 text-rose-400", "text-rose-400", DARK],
    ["LiveOdteTracker rose/10 button", "LiveOdteTracker.tsx", "bg-rose-500/10", "text-rose-400", DARK],
    ["Heatseeker orange/20 button", "Heatseeker.tsx", "bg-orange-500/20", "text-orange-400", DARK],
    ["AnomalyPanel rose/15 badge", "edgelab/AnomalyPanel.tsx", "bg-rose-500/15 text-rose-500", "text-rose-500", DARK],
    ["Seasonality research card bg-card/40, grey titles", "SeasonalityResearch.tsx", "bg-card/40", "grey label text", DARK],
    ["Seasonality research card bg-card/40, grey titles (light)", "SeasonalityResearch.tsx", "bg-card/40", "grey label text", ["light"]],
    ["Regime predict card bg-muted/10, grey text", "RegimePredictPanel.tsx", "bg-muted/10", "grey label text", DARK],
  ];
  for (const [name, file, cls, text, themes] of cases) {
    const r = worst(file, cls, text, themes);
    t.diagnostic(`${name}: ${r.glass.toFixed(2)} at worst on glass (${r.theme}, ${r.place}, ${r.where}), ${r.solid.toFixed(2)} at Solid`);
    assert.ok(r.glass >= required(r), name);
  }
  // A tinted box in a card reads exactly as at Solid at every step (its underlay is what was under it).
  for (const tn of ["black", "navy", "graphite", "light"] as ThemeName[]) {
    const p = paintsOf("bg-red-500/20 text-red-400", THEME[tn])[0];
    const r = worstPair(p, p.texts[0].col, "in a card", THEME[tn], layeringOf(elementFor("Badge", "bg-red-500/20 text-red-400")));
    assert.ok(Math.abs(r.glass - r.solid) < 1e-9, `${tn}: ${r.glass} against ${r.solid}`);
  }
  // The ChainAudit badges where they really are: a Card bg-card/60 inside a bg-black/30 box (ModelsPanel), in the black
  // theme. Under glass the badge's own underlay (the card colour, opaque: it is inside a card) is painted after the
  // card's plate, so under the badge are the card's 60% fill, the 30% black and that underlay, at every step.
  const t0 = THEME.black, red: Rgb = [248, 113, 113], tint: Rgb = [239, 68, 68];
  const w = contrastRatio(red, over(tint, 0.2, over(t0.card, 0.6, over([0, 0, 0], 0.3, t0.card))));
  const solid = contrastRatio(red, over(tint, 0.2, over(t0.card, 0.6, over([0, 0, 0], 0.3, t0.page))));
  t.diagnostic(`ChainAudit badge in its Card bg-card/60 in bg-black/30: ${w.toFixed(2)} on glass at every step, ${solid.toFixed(2)} at Solid`);
  assert.ok(w >= Math.min(AA, solid));
});
