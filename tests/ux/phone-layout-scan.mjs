// Phone layout scan (owner's iPhone, 2026-12-07: "some tabs and areas where drop down presents itself is just
// out of wack"). Run by CI against the sample edition (DEMO_BASE), with type stripping so the rules come from
// shared/phoneLayout.ts and are the same ones the unit tests check.
//
//   Part A (gate)   The Chart tab's "Unusual option activity" list at 390 px, on fixed sample contracts that
//                   include the owner's row (723 put, 236,135 traded, $76.74M). Every row: under 160 px tall,
//                   no text element narrower than 80 px holding more than 3 words, no text over other text.
//                   Also measured at 768 and 1232 px (no sideways scroll, no overlap).
//   Part B (report) Every tab at 390 px with every "More detail" section, row expander and <details> opened: each
//                   text element under 80 px wide that holds more than 3 words on 3 or more lines, and each
//                   pair of texts drawn over each other, is listed with a cropped screenshot. Written to
//                   SCAN_OUT/phone-sweep.json. Reported, not gated: the sample data does not fill every panel.
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { judgeRow, isStarvedText } from "../../shared/phoneLayout.ts";

const base = process.env.DEMO_BASE;
const OUT = process.env.SCAN_OUT || "rep/demo";
const SWEEP = `${OUT}/phone-sweep`;
mkdirSync(SWEEP, { recursive: true });
const tabs = ["signals", "outlook", "chart", "models", "heatseeker", "tradedesk", "regime", "cosmos", "news", "takefive", "edgelab", "crypto"];

// The owner's row first; then the longest wording each part can take, a four-figure strike with a fraction, and a call.
const day = new Date().toISOString().slice(0, 10);
const FLOW_SAMPLE = {
  provider: "schwab", symbol: "SPY", spot: 724.1, asOf: Math.floor(Date.now() / 1000), dataState: "ok",
  contracts: [
    { type: "P", strike: 723, expiration: day, dte: 0, volume: 236135, openInterest: 4107, volOiRatio: 57.5, isNewStrike: false, notional: 76743875, tag: "BELOW_BID", sideKnown: true },
    { type: "C", strike: 6825.5, expiration: "2027-01-15", dte: 39, volume: 1204550, openInterest: 0, volOiRatio: 0, isNewStrike: true, notional: 1234567890, tag: "ABOVE_ASK", sideKnown: true },
    { type: "C", strike: 725, expiration: day, dte: 0, volume: 188020, openInterest: 9120, volOiRatio: 20.6, isNewStrike: false, notional: 41364400, tag: "AT_ASK", sideKnown: true },
    { type: "P", strike: 720, expiration: "2026-12-18", dte: 11, volume: 72240, openInterest: 12040, volOiRatio: 6.0, isNewStrike: false, notional: 31063200, tag: "AT_BID", sideKnown: true },
    { type: "C", strike: 730, expiration: "2026-12-31", dte: 24, volume: 31877, openInterest: 15020, volOiRatio: 2.1, isNewStrike: false, notional: 9881870, tag: "AT_BID", sideKnown: true },
    { type: "P", strike: 700, expiration: "2027-02-19", dte: 74, volume: 1200, openInterest: 410, volOiRatio: 2.9, isNewStrike: false, notional: 912000, tag: "BELOW_BID", sideKnown: false },
  ],
};

const b = await chromium.launch();
let failed = false;

async function open(vp, routeFlow) {
  const ctx = await b.newContext({ viewport: vp, isMobile: vp.width < 1024, hasTouch: vp.width < 1024, deviceScaleFactor: 1 });
  if (routeFlow) await ctx.route("**/api/flow/unusual*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(FLOW_SAMPLE) }));
  const p = await ctx.newPage();
  await p.goto(`${base}/#/`, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
  await p.locator('[data-testid="button-premarket-acknowledge"]').click({ timeout: 8000 }).catch(() => {});
  return { ctx, p };
}
async function gotoTab(p, t) {
  const top = p.locator(`[data-testid="tab-${t}"]`).first(), bottom = p.locator(`[data-testid="bottomnav-${t}"]`).first();
  if (await top.isVisible().catch(() => false)) return top.click({ timeout: 5000 });
  if (await bottom.isVisible().catch(() => false)) return bottom.click({ timeout: 5000 });
  await p.locator('[data-testid="bottomnav-more"]').click({ timeout: 5000 });
  await p.locator(`[data-testid="moresheet-${t}"]`).click({ timeout: 5000 });
}

// Runs in the page. For every element under `root` that holds text of its own: the text, the element's width,
// and one box per drawn line of that text (Range rects), so a wrapped span is not taken for a block.
function collectTexts(rootSel) {
  const out = [];
  for (const root of Array.from(document.querySelectorAll(rootSel))) {
    const rr = root.getBoundingClientRect();
    const texts = [];
    for (const el of [root, ...Array.from(root.querySelectorAll("*"))]) {
      if (el.ownerSVGElement || el.tagName === "svg") continue;
      const nodes = Array.from(el.childNodes).filter((n) => n.nodeType === 3 && n.textContent.trim());
      if (!nodes.length) continue;
      if (typeof el.checkVisibility === "function" && !el.checkVisibility({ visibilityProperty: true })) continue;
      const boxes = [];
      for (const n of nodes) {
        const range = document.createRange();
        range.selectNodeContents(n);
        for (const r of Array.from(range.getClientRects())) if (r.width > 1 && r.height > 1) boxes.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
      }
      if (!boxes.length) continue;
      const er = el.getBoundingClientRect();
      texts.push({ text: nodes.map((n) => n.textContent).join(" ").replace(/\s+/g, " ").trim(), width: er.width, boxes, lines: new Set(boxes.map((x) => Math.round(x.top))).size, tid: el.closest("[data-testid]")?.getAttribute("data-testid") ?? null });
    }
    out.push({ height: rr.height, width: rr.width, right: rr.right, texts });
  }
  return { rows: out, overflowX: document.documentElement.scrollWidth > innerWidth, vw: innerWidth };
}

// ── Part A: the unusual-option-activity list ──────────────────────────────
for (const [name, vp] of [["phone", { width: 390, height: 844 }], ["tablet", { width: 768, height: 1024 }], ["laptop", { width: 1232, height: 800 }]]) {
  try {
    const { ctx, p } = await open(vp, true);
    await gotoTab(p, "chart");
    await p.locator('[data-testid="quick-details-toggle-ticker-flow"]').waitFor({ timeout: 60000 });
    if ((await p.locator('[data-testid="quick-details-ticker-flow"]').getAttribute("data-open")) !== "1") await p.locator('[data-testid="quick-details-toggle-ticker-flow"]').click();
    await p.locator('[data-testid="ticker-flow-row"]').first().waitFor({ timeout: 30000 });
    await p.locator('[data-testid="ticker-flow-card"]').scrollIntoViewIfNeeded();
    await p.waitForTimeout(800);
    const m = await p.evaluate(collectTexts, '[data-testid="ticker-flow-row"]');
    const verdicts = m.rows.map((r) => judgeRow(r));
    const bad = verdicts.filter((v) => !v.ok);
    const offRight = m.rows.filter((r) => r.right > m.vw + 1).length;
    // Later expirations come first, every row names the ticker, and the ticker's price is printed above the rows.
    const rowCtx = await p.evaluate(() => ({
      groups: Array.from(document.querySelectorAll('[data-testid^="ticker-flow-group-"]')).map((g) => g.getAttribute("data-testid").replace("ticker-flow-group-", "")),
      heads: Array.from(document.querySelectorAll('[data-testid="ticker-flow-row-head"]')).map((h) => h.textContent.trim()),
      price: (document.querySelector('[data-testid="ticker-flow-price"]') || {}).textContent || "",
      expiry: (document.querySelector('[data-testid="ticker-flow-row-expiry"]') || {}).textContent || "",
      notPick: !!document.querySelector('[data-testid="ticker-flow-not-a-pick"]'),
      tiers: Array.from(document.querySelectorAll('[data-testid="ticker-flow-row"]')).map((r) => r.getAttribute("data-tier")),
      standsOut: (document.querySelector('[data-tier="stands-out"] [data-testid="ticker-flow-row-tier"]') || {}).textContent || "",
      summary: (document.querySelector('[data-testid="ticker-flow-tier-summary"]') || {}).textContent || "",
    }));
    const ctxOk = rowCtx.groups.join(",") === "later,today" && rowCtx.heads.every((h) => /^SPY [\d,.]+ (call|put)$/.test(h)) && /SPY 724\.10/.test(rowCtx.price) && /(above|below) SPY 724\.10 \(\d+\.\d%\)/.test(rowCtx.expiry) && rowCtx.notPick
      && rowCtx.tiers.filter((t) => t === "stands-out").length === 1 && rowCtx.tiers.filter((t) => t === "routine").length === 4 && /^STANDS OUT/.test(rowCtx.standsOut) && /1 row stands out/.test(rowCtx.summary);
    // The stacking is a phone rule; wider screens are held to no overlap, no sideways scroll and the same height limit.
    const ok = ctxOk && m.rows.length === FLOW_SAMPLE.contracts.length && !m.overflowX && offRight === 0
      && (name === "phone" ? bad.length === 0 : verdicts.every((v) => v.overlaps.length === 0 && !v.tooTall));
    await p.locator('[data-testid="ticker-flow-card"]').screenshot({ path: `${OUT}/20-flow-rows-${name}.png` });
    console.log(`${ok ? "PASS" : "FAIL"} unusual option activity rows at ${vp.width}px: ${m.rows.length} rows, heights ${m.rows.map((r) => Math.round(r.height)).join("/")}px, starved ${verdicts.reduce((s, v) => s + v.starved.length, 0)}, overlaps ${verdicts.reduce((s, v) => s + v.overlaps.length, 0)}, too tall ${verdicts.filter((v) => v.tooTall).length}, off right ${offRight}, overflowX ${m.overflowX}, groups ${rowCtx.groups.join(">")}, ticker and price on rows ${ctxOk}${bad.length ? " " + JSON.stringify(bad.slice(0, 3)) : ""}`);
    if (!ok) failed = true;
    await ctx.close();
  } catch (e) { failed = true; console.log(`FAIL unusual option activity rows at ${vp.width}px: ` + String((e && e.message) || e).split("\n")[0]); }
}

// ── Part A2: the Models path chart on the 3-month view at 390 px ──────────
// The plot keeps at least 55% of the chart's width, no name runs off the chart or touches another, every
// name is a 24 px tap target, and two levels at one price share one label.
try {
  const { ctx, p } = await open({ width: 390, height: 844 }, false);
  await gotoTab(p, "models");
  await p.locator('[data-testid="batcave-chart"] svg').waitFor({ timeout: 60000 });
  await p.locator('[data-testid="btn-horizon-quarterly"]').click({ timeout: 8000 });
  await p.waitForTimeout(3000);
  let view = "3-month";
  // The sample data may not build a 3-month model: the rule is the same on every view, so measure the one that is there.
  if (!(await p.locator('[data-testid="batcave-chart"] svg').waitFor({ timeout: 25000 }).then(() => true).catch(() => false))) {
    view = "daily (3-month view not built on the sample data)";
    await p.locator('[data-testid="btn-horizon-daily"]').click({ timeout: 8000 });
    await p.locator('[data-testid="batcave-chart"] svg').waitFor({ timeout: 60000 });
  }
  await p.locator('[data-testid="batcave-chart"]').scrollIntoViewIfNeeded();
  await p.waitForTimeout(1200);
  const g = await p.evaluate(() => {
    const chart = document.querySelector('[data-testid="batcave-chart"]');
    const cr = chart.getBoundingClientRect();
    const plot = chart.querySelector('[data-testid="batcave-chart-plot"]').getBoundingClientRect();
    const boxes = Array.from(chart.querySelectorAll('[data-testid^="batcave-chart-level-"], [data-testid^="batcave-chart-end-"], [data-testid="batcave-chart-price"]')).map((el) => {
      const r = el.getBoundingClientRect();
      const kids = Array.from(el.querySelectorAll("span")).map((k) => k.getBoundingClientRect());
      return { id: el.getAttribute("data-testid"), top: r.top, bottom: r.bottom, right: Math.max(r.right, ...kids.map((k) => k.right)), textBottom: Math.max(...kids.map((k) => k.bottom)), text: el.innerText.replace(/\s+/g, " ") };
    }).sort((a, c) => a.top - c.top);
    let touching = 0, spill = 0;
    for (let i = 0; i < boxes.length; i++) { if (boxes[i].textBottom > boxes[i].bottom + 1) spill++; if (i && boxes[i].top < boxes[i - 1].bottom + 1) touching++; }
    const prices = boxes.filter((x) => x.id.startsWith("batcave-chart-level-")).map((x) => (x.text.match(/\d{1,3}(?:,\d{3})*(?:\.\d+)?(?= [+-])/) || [""])[0]);
    const buttons = Array.from(chart.querySelectorAll("button")).map((x) => x.getBoundingClientRect());
    return { chartW: Math.round(cr.width), plotW: Math.round(plot.width), share: plot.width / cr.width, labels: boxes.length, touching, spill,
      offRight: boxes.filter((x) => x.right > Math.min(innerWidth, cr.right) + 1).length, belowChart: boxes.filter((x) => x.bottom > cr.bottom + 1).length,
      small: buttons.filter((r) => r.width < 24 || r.height < 24).length, samePriceTwice: prices.length - new Set(prices).size,
      merged: boxes.filter((x) => x.id.includes("+")).map((x) => x.text), overflowX: document.documentElement.scrollWidth > innerWidth };
  });
  await p.locator('[data-testid="batcave-chart-block"]').screenshot({ path: `${OUT}/21-models-chart-3m-phone.png` });
  const note = await p.locator('[data-testid="models-scenario-footnote"]').first().innerText().catch(() => "");
  const ok = g.share >= 0.55 && g.touching === 0 && g.spill === 0 && g.offRight === 0 && g.belowChart === 0 && g.small === 0 && g.samePriceTwice === 0 && !g.overflowX;
  console.log(`${ok ? "PASS" : "FAIL"} models path chart at 390px, ${view} view: ` + JSON.stringify(g));
  console.log("models note on that view: " + note.replace(/\s+/g, " ").slice(0, 700));
  if (!ok) failed = true;
  await ctx.close();
} catch (e) { failed = true; console.log("FAIL models path chart at 390px (3-month view): " + String((e && e.message) || e).split("\n")[0]); }

// ── Part B: every tab, everything opened, at 390 px ───────────────────────
const sweep = [];
try {
  const { ctx, p } = await open({ width: 390, height: 844 }, true);
  for (const t of tabs) {
    const entry = { tab: t, opened: 0, details: 0, starved: [], overlaps: [], error: null };
    try {
      await gotoTab(p, t);
      await p.waitForTimeout(5000);
      // "More detail" sections can hold more of them: open until none is left closed (bounded).
      for (let pass = 0; pass < 3; pass++) {
        const closed = p.locator('[data-testid^="quick-details-toggle-"][aria-expanded="false"]:visible, [data-testid^="toggle-leaders-laggards-"]:visible:not([data-scan-opened])');
        const n = await closed.count().catch(() => 0);
        if (!n) break;
        for (let k = 0; k < n; k++) {
          const el = closed.first();
          await el.evaluate((x) => x.setAttribute("data-scan-opened", "1")).catch(() => {});
          await el.click({ timeout: 5000 }).catch(() => {});
          entry.opened++;
        }
        await p.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => {});
        await p.waitForTimeout(2000);
      }
      // Other collapsibles in the page body (row expanders, "more" lines, the regime headline): one pass, bounded.
      const others = p.locator('main button[aria-expanded="false"]:not([aria-haspopup]):not([data-testid^="quick-details-toggle-"]):visible');
      const nOthers = Math.min(40, await others.count().catch(() => 0));
      for (let k = 0; k < nOthers; k++) {
        const el = others.nth(0);
        if (!(await el.count().catch(() => 0))) break;
        await el.evaluate((x) => x.setAttribute("aria-haspopup", "scan-tried")).catch(() => {});
        await el.click({ timeout: 3000 }).catch(() => {});
        entry.expanders = (entry.expanders ?? 0) + 1;
      }
      if (nOthers) await p.waitForTimeout(1500);
      entry.details = await p.evaluate(() => { const d = Array.from(document.querySelectorAll("main details:not([open]), details:not([open])")); d.forEach((x) => { x.open = true; }); return d.length; });
      await p.waitForTimeout(1500);
      const found = await p.evaluate(() => {
        const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (typeof el.checkVisibility !== "function" || el.checkVisibility({ visibilityProperty: true })); };
        const fixedOrAbs = (el) => { for (let q = el; q && q !== document.body; q = q.parentElement) { const pos = getComputedStyle(q).position; if (pos === "fixed" || pos === "sticky") return true; /* page chrome and pinned headers; a badge positioned over text is kept */ } return false; };
        // Every box that cuts this element's drawing: its own (line clamp, truncate) and each ancestor's (scrollers, clipped cards).
        const clips = (el) => { const out = []; for (let q = el; q && q !== document.body; q = q.parentElement) { const cs = getComputedStyle(q); if (cs.overflowX !== "visible" || cs.overflowY !== "visible") out.push(q.getBoundingClientRect()); } return out; };
        const items = [];
        let n = 0;
        for (const el of Array.from(document.querySelectorAll("body *"))) {
          if (el.ownerSVGElement || el.tagName === "svg" || el.tagName === "SCRIPT" || el.tagName === "STYLE" || el.tagName === "OPTION") continue;
          const nodes = Array.from(el.childNodes).filter((x) => x.nodeType === 3 && x.textContent.trim());
          if (!nodes.length || !vis(el) || fixedOrAbs(el)) continue;
          // The macro tape is a marquee that runs under its own pinned "Sample" and "Details" chips by design
          // (it has its own check in the demo step): not a row to judge.
          if (el.closest('[data-testid="macro-ticker-tape"]')) continue;
          const cl = clips(el);
          const boxes = [];
          for (const x of nodes) {
            const range = document.createRange();
            range.selectNodeContents(x);
            for (const r of Array.from(range.getClientRects())) {
              let b = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
              for (const c of cl) b = { left: Math.max(b.left, c.left), top: Math.max(b.top, c.top), right: Math.min(b.right, c.right), bottom: Math.min(b.bottom, c.bottom) };
              if (b.right - b.left <= 2 || b.bottom - b.top <= 2) continue; // not drawn: scrolled or clamped out of its box
              // A line of text is drawn inside its font's box; tight leading lets two such boxes share a few px with no ink touching.
              const trim = (b.bottom - b.top) * 0.18;
              boxes.push({ left: b.left, top: b.top + trim + scrollY, right: b.right, bottom: b.bottom - trim + scrollY });
            }
          }
          if (!boxes.length) continue;
          const id = `scan-${n++}`;
          el.setAttribute("data-scan-id", id);
          const near = el.closest("[data-testid]");
          items.push({ id, text: nodes.map((x) => x.textContent).join(" ").replace(/\s+/g, " ").trim().slice(0, 140), width: el.getBoundingClientRect().width, boxes, lines: new Set(boxes.map((x) => Math.round(x.top))).size, tid: near ? near.getAttribute("data-testid") : null, tag: el.tagName.toLowerCase() });
        }
        return { items, overflowX: document.documentElement.scrollWidth - innerWidth, height: document.documentElement.scrollHeight };
      });
      entry.textElements = found.items.length;
      entry.docOverflowX = found.overflowX;
      entry.pageHeight = found.height;
      entry.starved = found.items.filter((it) => isStarvedText(it.width, it.text) && it.lines >= 3).map((it) => ({ id: it.id, in: it.tid, tag: it.tag, width: Math.round(it.width), lines: it.lines, text: it.text }));
      // Overlaps: sort by top, compare neighbours only (as tests/ux/ux-audit.mjs does).
      const sorted = found.items.map((it) => ({ it, top: Math.min(...it.boxes.map((x) => x.top)), bottom: Math.max(...it.boxes.map((x) => x.bottom)) })).sort((a, c) => a.top - c.top);
      const meet = (A, B) => A.boxes.some((a) => B.boxes.some((c) => Math.min(a.right, c.right) - Math.max(a.left, c.left) > 4 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 4));
      for (let i = 0; i < sorted.length && entry.overlaps.length < 30; i++) {
        for (let j = i + 1; j < sorted.length && sorted[j].top < sorted[i].bottom - 4; j++) {
          if (meet(sorted[i].it, sorted[j].it)) { entry.overlaps.push({ a: sorted[i].it.text.slice(0, 50), b: sorted[j].it.text.slice(0, 50), in: sorted[i].it.tid, ids: [sorted[i].it.id, sorted[j].it.id] }); if (entry.overlaps.length >= 30) break; }
        }
      }
      if (t === "regime") await p.locator('[data-testid^="toggle-leaders-laggards-"]').first().locator("xpath=ancestor::*[contains(@class,'rounded')][1]").screenshot({ path: `${OUT}/22-regime-leaders-phone.png`, timeout: 8000 }).catch(() => {});
      if (t === "signals") await p.locator('[data-testid="stat-net-gex"]').first().locator("xpath=..").screenshot({ path: `${OUT}/23-signals-gamma-tiles-phone.png`, timeout: 8000 }).catch(() => {});
      // A picture of each finding with the screen around it (full width, 60 px above and below), at most ten a tab.
      const byId = new Map(found.items.map((it) => [it.id, it]));
      const shots = [...entry.starved.map((s) => [s.id]), ...entry.overlaps.map((o) => o.ids)].slice(0, 10);
      await p.evaluate(() => window.scrollTo(0, 0));
      for (const [k, ids] of shots.entries()) {
        const bx = ids.flatMap((id) => byId.get(id)?.boxes ?? []);
        if (!bx.length) continue;
        const y0 = Math.max(0, Math.min(...bx.map((x) => x.top)) - 60), y1 = Math.min(found.height, Math.max(...bx.map((x) => x.bottom)) + 60);
        await p.screenshot({ path: `${SWEEP}/${t}-${k + 1}.png`, fullPage: true, clip: { x: 0, y: y0, width: 390, height: Math.max(40, y1 - y0) } }).catch(() => {});
      }
      await p.screenshot({ path: `${SWEEP}/${t}-open-390.png`, fullPage: true }).catch(() => {});
    } catch (e) { entry.error = String((e && e.message) || e).split("\n")[0]; }
    sweep.push(entry);
    console.log(`phone sweep ${t}: opened ${entry.opened} sections, ${entry.expanders ?? 0} expanders and ${entry.details} details, ${entry.textElements ?? 0} texts, starved ${entry.starved.length}, overlaps ${entry.overlaps.length}, overflowX ${entry.docOverflowX ?? "?"}${entry.error ? ", error " + entry.error : ""}`);
    for (const s of entry.starved.slice(0, 12)) console.log(`  starved ${s.width}px x ${s.lines} lines in [${s.in}] <${s.tag}> "${s.text.slice(0, 70)}"`);
    for (const o of entry.overlaps.slice(0, 12)) console.log(`  overlap in [${o.in}] "${o.a}" x "${o.b}"`);
  }
  await ctx.close();
} catch (e) { console.log("phone sweep stopped: " + String((e && e.message) || e).split("\n")[0]); }
writeFileSync(`${OUT}/phone-sweep.json`, JSON.stringify(sweep, null, 1));
await b.close();
process.exit(failed ? 1 : 0);
