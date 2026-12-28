// Copy image on every card (owner, Sunday, December 13, 2026): the words and sizes around a card's picture
// (shared/cardImage.ts), and where the buttons sit and how the capture is loaded (client/src).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import * as require_fs from "node:fs";
import * as require_path from "node:path";
import { join } from "node:path";
import {
  CARD_IMAGE_AS_TEXT, CARD_IMAGE_CUT, CARD_IMAGE_MAX_BYTES, CARD_IMAGE_MAX_H, CARD_IMAGE_MAX_PIXELS, CARD_IMAGE_SAID, CARD_IMAGE_SAMPLE,
  CARD_IMAGE_NOTICE, CARD_IMAGE_SCHWAB_ONLY, CARD_IMAGE_SOURCES, CARD_IMAGE_TAB_SOURCES, cardImageSource,
  cardImageAsOf, cardImageFile, cardImageFooter, cardImageMaxH, cardImageOpens, cardImageScale, cardImageSmaller, cardImageTextLines, cardImageTitle,
} from "../../shared/cardImage.ts";
import { BANNED_WORDS_RE } from "../../shared/gamePlanRules.ts";
import { PANEL_KEYS, PANELS } from "../../shared/workspacePanels.ts";
const PANEL_TITLES = PANELS.map((p) => p.title);

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("the header's time is Eastern with the full date and year", () => {
  // 05:04 UTC on Monday, December 14, 2026 is 12:04 AM in New York.
  assert.equal(cardImageAsOf(Date.UTC(2026, 11, 14, 5, 4)), "As of 12:04 AM ET, Dec 14, 2026");
  // Across the summer offset: 18:30 UTC on July 1, 2027 is 2:30 PM EDT.
  assert.equal(cardImageAsOf(Date.UTC(2027, 6, 1, 18, 30)), "As of 2:30 PM ET, Jul 1, 2027");
  // The Eastern date, not the UTC one: 03:00 UTC on January 1, 2027 is still December 31, 2026 in New York.
  assert.equal(cardImageAsOf(Date.UTC(2027, 0, 1, 3, 0)), "As of 10:00 PM ET, Dec 31, 2026");
});

test("the title, the file name and the footer", () => {
  assert.equal(cardImageTitle("Net premium", "spy"), "Net premium · SPY");
  assert.equal(cardImageTitle("SPY levels", "SPY"), "SPY levels");
  assert.equal(cardImageFile("Flow Tide", Date.UTC(2026, 11, 14, 5, 4)), "batcave-flow-tide-2026-12-14-0004.png");
  assert.equal(cardImageFile("Depth · Skew · Flow", Date.UTC(2026, 11, 14, 20, 15)), "batcave-depth-skew-flow-2026-12-14-1515.png");
  assert.equal(cardImageFooter({ key: "flow-tide" }), "Schwab data · Not financial advice.");
  assert.equal(cardImageFooter({ key: "flow-tide", sample: true }), "Sample data · Not financial advice.");
  assert.equal(cardImageFooter({ key: "chart-insiders" }), "SEC EDGAR filings · Not financial advice.");
  assert.equal(cardImageFooter({ key: "chart-active-flow" }), "Schwab and FINRA data · Not financial advice.");
  for (const s of [CARD_IMAGE_CUT, CARD_IMAGE_AS_TEXT, CARD_IMAGE_SAMPLE, ...Object.values(CARD_IMAGE_SAID), cardImageFooter({}), cardImageAsOf(Date.now())]) assert.ok(!BANNED_WORDS_RE.test(s), s);
});

test("the footer names only the sources a card reads: Schwab alone only for the Schwab-only list, every key and tab decided", () => {
  const keys = PANEL_KEYS;
  // Every registered card key and every tab with no stack has a decided source (a string or null), and nothing else is listed.
  for (const k of keys) assert.ok(Object.prototype.hasOwnProperty.call(CARD_IMAGE_SOURCES, k), `no decided source for card ${k}`);
  for (const k of Object.keys(CARD_IMAGE_SOURCES)) assert.ok(keys.includes(k), `source for a card that is not registered: ${k}`);
  for (const t of ["cosmos", "news", "takefive", "edgelab", "crypto"]) assert.ok(Object.prototype.hasOwnProperty.call(CARD_IMAGE_TAB_SOURCES, t), `no decided source for tab ${t}`);
  // "Schwab data" alone only on the explicit Schwab-only list; any other mention of Schwab names its other sources too.
  for (const k of keys) {
    const f = cardImageFooter({ key: k });
    assert.equal(f.startsWith("Schwab data ·"), CARD_IMAGE_SCHWAB_ONLY.includes(k), `${k}: ${f}`);
    if (/Schwab/.test(f) && !CARD_IMAGE_SCHWAB_ONLY.includes(k)) assert.match(f, /^Schwab[^·]*( and |, )/, `${k}: ${f}`);
  }
  for (const [t, src] of Object.entries(CARD_IMAGE_TAB_SOURCES)) {
    const f = cardImageFooter({ tab: t });
    assert.ok(!f.startsWith("Schwab data ·"), `${t}: ${f}`);
    assert.equal(f, src ? `${src} · ${CARD_IMAGE_NOTICE}` : CARD_IMAGE_NOTICE);
  }
  // The tabs whose cards are not Schwab's: crypto, news and cosmos never say Schwab data alone; mixed cards name each source.
  assert.ok(!/^Schwab data/.test(cardImageFooter({ tab: "crypto" })) && /Coinbase/.test(cardImageFooter({ tab: "crypto" })));
  assert.match(cardImageFooter({ tab: "cosmos" }), /NOAA/);
  assert.match(cardImageFooter({ key: "chart-price" }), /FINRA/);
  assert.match(cardImageFooter({ key: "desk-events" }), /economic calendars/);
  assert.match(cardImageFooter({ key: "models-week-days" }), /economic calendars/);
  // A card with no known source (a key not registered, no key and no tab, Take Five): the notice alone.
  assert.equal(cardImageFooter({ key: "not-a-card" }), CARD_IMAGE_NOTICE);
  assert.equal(cardImageFooter({}), CARD_IMAGE_NOTICE);
  assert.equal(cardImageFooter({ tab: "takefive" }), CARD_IMAGE_NOTICE);
  assert.equal(cardImageSource({ key: "flow-tide", tab: "crypto" }), "Schwab data");
  // The demo prints its own source.
  assert.equal(cardImageFooter({ tab: "crypto", sample: true }), "Sample data · Not financial advice.");
  for (const k of keys) assert.ok(!BANNED_WORDS_RE.test(cardImageFooter({ key: k })), k);
  // The tab list passes its tab, a discovered card its own key (client/src/components/CardImageButton.tsx).
  const btn = read("client/src/components/CardImageButton.tsx");
  assert.ok(btn.includes(", undefined, tab)"), "TabImageBar passes its tab");
  assert.match(btn, /data-bc-image-key=\{source\.key/);
});

test("the picture's scale: 2x, more for a narrow card, less where it would pass the pixel cap", () => {
  assert.equal(cardImageScale(1000, 800), 2);
  // A phone card (398 layout px wide with its frame) is drawn up to 1,100 device px wide, at most 3x.
  assert.equal(cardImageScale(398, 700), 2.76);
  assert.equal(cardImageScale(300, 500), 3);
  // A tall wide card: under the cap.
  const s = cardImageScale(1400, 4200);
  assert.ok(s < 2 && 1400 * 4200 * s * s <= CARD_IMAGE_MAX_PIXELS, String(s));
  assert.equal(cardImageSmaller(2), 1.5);
  assert.equal(cardImageSmaller(0.6), null);
  assert.ok(CARD_IMAGE_MAX_BYTES < 8 * 1024 * 1024, "under Discord's 8 MB");
});

test("a long card shows its top and a large scroll box is drawn as it stands, so the picture reads about 550 px wide", () => {
  // A phone card (366 px) is drawn up to 1,400 px tall; a wide card up to 2,400 px.
  assert.equal(cardImageMaxH(366), 1400);
  assert.equal(cardImageMaxH(556), 1946);
  assert.equal(cardImageMaxH(964), CARD_IMAGE_MAX_H);
  assert.equal(CARD_IMAGE_MAX_H, 2400);
  // A list that hides a few rows is opened; the thermal map's strike grid (590 px shown of 3,200) is not.
  assert.equal(cardImageOpens("y", 320, 460), true);
  assert.equal(cardImageOpens("y", 590, 3200), false);
  assert.equal(cardImageOpens("y", 300, 300), false);
  // A table a little wider than a phone card is opened; the 0DTE map's 1,600 px on a 366 px card is not.
  assert.equal(cardImageOpens("x", 366, 480), true);
  assert.equal(cardImageOpens("x", 366, 1600), false);
  assert.equal(cardImageOpens("x", 964, 1600), false);
});

test("the text fallback wraps lines and says when it is cut", () => {
  const r = cardImageTextLines("## Flow Tide\nNet call +$197M, net put -$7.5M (estimate).\n\n" + "word ".repeat(60), 30, 100);
  assert.equal(r.cut, false);
  assert.ok(r.lines.every((l) => l.length <= 30));
  assert.equal(r.lines[0], "## Flow Tide");
  assert.ok(r.lines.includes(""), "a blank line kept between paragraphs");
  const long = cardImageTextLines("x".repeat(95), 30, 100);
  assert.deepEqual(long.lines.map((l) => l.length), [30, 30, 30, 5], "a long word is cut, never dropped");
  assert.equal(cardImageTextLines("a\n".repeat(50), 30, 10).cut, true);
});

test("Copy image sits in the stacks, the Workspace panels and the HMDI-2 cards, and costs nothing until pressed", () => {
  const btn = read("client/src/components/CardImageButton.tsx");
  assert.ok(btn.includes('return import("@/lib/cardImage").then((m) => m.madeForHandOver(target));'), "the capture is loaded at the press");
  assert.ok(btn.indexOf("const made = (src.prepare") < btn.indexOf("void handOverImage(made"), "the hand-over starts in the click");
  // Nothing in the client imports the capture module statically.
  const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : /\.(tsx?|mjs|js)$/.test(f) ? [p] : []; });
  const root = new URL("../../client/src", import.meta.url).pathname;
  for (const f of walk(root)) {
    const s = readFileSync(f, "utf8");
    assert.ok(!/^import [^;]*from "@\/lib\/cardImage";/m.test(s), `${f} imports the capture statically`);
    assert.ok(!/:has\(|has-\[/.test(s) || !/CardImage|cardImage|imageHandOff/.test(f), `${f}: no :has()`);
  }
  const stack = read("client/src/components/WidgetStack.tsx");
  assert.ok(stack.includes("<CardImageMenu tab={tab} entries={imageEntries} toolClass={TOOL} label={imageLabel} />"), "the toolbar's Image list");
  assert.ok(stack.includes("testId={`widget-image-${id}`}"), "each card's Customize row");
  const ws = read("client/src/workspace/Workspace.tsx");
  assert.ok(ws.includes("testId={`ws-panel-image-${panel.id}`}"), "each Workspace panel's header");
  for (const f of ["client/src/components/panels/PremiumCard.tsx", "client/src/components/panels/ContractChartPanel.tsx", "client/src/components/panels/WatchlistPanel.tsx"]) {
    assert.ok(read(f).includes("extra={size ? null : <PanelImageButton"), `${f}: the Details row on a fixed tab`);
  }
  const details = read("client/src/components/CardDetails.tsx");
  assert.ok(details.includes('{extra ? <div className="relative h-0" data-bc-image-skip=""><span className="absolute bottom-0 right-0 z-10 flex">{extra}</span></div> : null}'), "over the row, not in its flow");
});

test("the capture writes the card only, with no library, and keeps the picture under the limit", () => {
  const cap = read("client/src/lib/cardImage.ts");
  assert.ok(!/html2canvas|dom-to-image|html-to-image|modern-screenshot/.test(cap), "no capture library");
  assert.ok(cap.includes("<foreignObject"), "an SVG foreignObject");
  assert.ok(cap.includes('c.toDataURL("image/png")'), "a canvas becomes an image of its pixels");
  assert.ok(cap.includes("if (!sameOrigin(src)) { img.replaceWith(placeholder("), "an image from another site is left out");
  assert.ok(cap.includes("blob.size <= CARD_IMAGE_MAX_BYTES"), "drawn smaller until under the limit");
  assert.ok(cap.includes("const r = await textPicture(t, fr0, nodeText);"), "the text fallback");
  assert.ok(!/document\.(body|documentElement)\.(innerText|textContent|outerHTML)/.test(cap), "nothing outside the card is read");
  assert.ok(!/localStorage|sessionStorage|cookie/.test(cap), "no stored account data");
});

test("a desktop card is laid out at a chat's width, keeps its caveats, and its tab's Image list takes no row of its own", () => {
  const cap = read("client/src/lib/cardImage.ts");
  // Laid out again at REFLOW_W in an off-screen frame with the page's style sheets; charts redrawn at the new width.
  assert.match(cap, /export const REFLOW_W = (\d+);/);
  const w = Number(/export const REFLOW_W = (\d+);/.exec(cap)![1]);
  assert.ok(w >= 440 && w <= 720, `the chat width ${w}`);
  assert.ok(cap.includes("const rf = wide > REFLOW_MIN ? await reflow(shown, REFLOW_W"), "a wide card is reflowed");
  assert.ok(cap.includes(".recharts-responsive-container, [data-chart-engine='lightweight']"), "both chart libraries are redrawn");
  assert.ok(cap.includes("finally { await restore(); }"), "the page's chart gets its width back");
  // The text gate's measure: body text at 550 px wide, from font size times the picture's scale.
  assert.ok(cap.includes("const at550 = (v: number) => Math.round(v * k * (550 / W) * 10) / 10;"));
  // A caveat under the cut is drawn in the frame; the Models chart marks its two.
  assert.ok(cap.includes("const caveatsBelow = caveatAt.filter((c) => c.top > H - 4)"));
  const chart = read("client/src/components/models/ModelPathChart.tsx");
  assert.ok(chart.includes(`<span className="text-foreground" data-bc-image-caveat="">Routes through the model's levels, not a forecast.</span>`));
  assert.ok(chart.includes(`data-bc-image-caveat="">Projected ranges from option prices, not prices.</span>`));
  // Cosmos, News and Take Five: in the headline's row; Edge Lab and Crypto: in their first card's heading row.
  const dash = read("client/src/pages/dashboard.tsx");
  for (const t of ["cosmos", "news", "takefive"]) assert.ok(dash.includes(`<TabHeadline tab="${t}" aside={<TabImageBar tab="${t}" />} />`), t);
  assert.ok(dash.includes(`<EdgeLabPanel imageButton={<TabImageBar tab="edgelab" />} />`) && dash.includes(`<CryptoPanel imageButton={<TabImageBar tab="crypto" />} />`));
  assert.ok(!/^\s*<TabImageBar tab=/m.test(dash), "no Image row of its own");
  // Edge Lab lists its cards at every width (its two group boxes are split).
  assert.ok(read("client/src/components/edgelab/EdgeBriefing.tsx").includes('data-bc-image-group=""') && read("client/src/components/EdgeLabPanel.tsx").includes('data-bc-image-group=""'));
  // The scan's facts are left only on the demo edition and in a test browser.
  assert.ok(cap.includes("const keep = !!t.sample || (typeof navigator !== \"undefined\" && navigator.webdriver === true);"));
});

test("a Schwab-only card reads nothing but Schwab: its component draws no calendar, filing, flow, news or crypto read", () => {
  const ROOT = new URL("../../client/src", import.meta.url).pathname;
  const { existsSync } = require_fs;
  const { resolve, dirname } = require_path;
  const CAL = /\b(cal|calWarnings|events|nextChip|eventsChip|chartEventsChip|eventsLine|shownWindows|windows|calNotes|windowDetail)\b/;
  const BAD = /newsPlaybook|\/api\/(econ-week|vol-calendar|ticker-calendar|insiders|active-flow|news|crypto)\b/;
  const res = (spec, from) => { const p = spec.startsWith("@/") ? ROOT + "/" + spec.slice(2) : spec.startsWith(".") ? resolve(dirname(from), spec) : null; if (!p) return null; for (const e of ["", ".tsx", ".ts", "/index.tsx", "/index.ts"]) if (existsSync(p + e) && /\.tsx?$/.test(p + e)) return p + e; return null; };
  function bodyOf(src, name) {
    // A card made by wrapping another (const X = withOutlookData(ChartCard)): the inner one.
    const w = new RegExp(`const\\s+${name}\\s*=\\s*\\w+\\((\\w+)\\)\\s*;`).exec(src);
    if (w) return bodyOf(src, w[1]);
    const m = new RegExp(`(?:function\\s+${name}\\s*\\(|const\\s+${name}\\s*=\\s*(?:\\w+\\()?(?:function\\b|\\(|async\\b))`).exec(src);
    if (!m) return null;
    let i = src.indexOf("{", src.indexOf(")", m.index)); if (i < 0) return null;
    let d = 0, j = i;
    for (; j < src.length; j++) { if (src[j] === "{") d++; else if (src[j] === "}") { d--; if (!d) break; } }
    return src.slice(m.index, j + 1);
  }
  function scan(file, name, seen, depth) {
    const key = file + "#" + name; if (seen.has(key) || depth > 5) return []; seen.add(key);
    const src = readFileSync(file, "utf8");
    const body = name === "default" ? (() => { const m = /export default function\s+(\w+)/.exec(src); return m ? bodyOf(src, m[1]) : src; })() : bodyOf(src, name);
    if (!body) return [];
    const hits = BAD.test(body) ? [`${file.replace(ROOT + "/", "")}#${name}: ${body.match(BAD)[0]}`] : [];
    // The Outlook cards' one data hook reads /api/vol-calendar: a card that draws its calendar fields reads the calendar.
    if (/useOutlook\(\)/.test(body) && CAL.test(body)) hits.push(`${file.replace(ROOT + "/", "")}#${name}: useOutlook ${body.match(CAL)[0]}`);
    const imports = new Map();
    for (const m of src.matchAll(/import\s+(?:(\w+)\s*,?\s*)?(?:\{([^}]*)\})?\s*from\s*["']([^"']+)["']/g)) {
      const f = res(m[3], file); if (!f) continue;
      if (m[1]) imports.set(m[1], [f, "default"]);
      for (const n of (m[2] || "").split(",").map((x) => x.trim()).filter(Boolean)) { const [a, b] = n.split(/\s+as\s+/); imports.set((b || a).replace(/^type\s+/, ""), [f, a.replace(/^type\s+/, "")]); }
    }
    const used = new Set([...body.matchAll(/<([A-Z]\w*)/g), ...body.matchAll(/\b(use[A-Z]\w*)\(/g), ...body.matchAll(/=\{([A-Z]\w*)\}/g)].map((m) => m[1]));
    for (const u of used) {
      if (imports.has(u)) { const [f, n] = imports.get(u); hits.push(...scan(f, n, seen, depth + 1)); }
      else if (bodyOf(src, u)) hits.push(...scan(file, u, seen, depth + 1));
    }
    return hits;
  }
  const reg = readFileSync(ROOT + "/workspace/registry.tsx", "utf8");
  const found: string[] = [];
  let checked = 0;
  for (const line of reg.split("\n")) {
    const m = /^\s*"?([a-z0-9-]+)"?: panel\(\(\) => import\("([^"]+)"\)(.*)$/.exec(line);
    if (!m || !CARD_IMAGE_SCHWAB_ONLY.includes(m[1])) continue;
    const name = /"(\w+)"\)?,?\s*$/.exec(m[3])?.[1];
    const f = res(m[2], ROOT + "/workspace/registry.tsx");
    assert.ok(f, `${m[1]}: component file`);
    checked++;
    const hits = scan(f!, name || "default", new Set(), 0);
    if (hits.length) found.push(`${m[1]}: ${hits[0]}`);
  }
  assert.equal(checked, CARD_IMAGE_SCHWAB_ONLY.length, "every Schwab-only key's component was read");
  assert.deepEqual(found, [], "a Schwab-only card draws another source");
  // The guard itself finds a card that does (so a broken guard cannot pass quietly).
  const probe = scan(res("@/components/outlook/OutlookCards", ROOT + "/x.ts")!, "OutlookChartCard", new Set(), 0);
  assert.ok(probe.length > 0, "the guard finds Price and time's calendar");
});

test("our own card names (the registry titles a picture's header can carry) hold no house-banned word", () => {
  const titles = PANEL_TITLES;
  assert.ok(titles.length >= PANEL_KEYS.length);
  for (const t of titles) assert.ok(!BANNED_WORDS_RE.test(t), t);
  // And the words the picture's frame and the Image list say.
  for (const t of ["Copy a card as an image", "No card is drawn yet.", "Copy image", ...Object.values(CARD_IMAGE_TAB_SOURCES).filter((x): x is string => !!x), ...Object.values(CARD_IMAGE_SOURCES).filter((x): x is string => !!x)]) assert.ok(!BANNED_WORDS_RE.test(t), t);
});
