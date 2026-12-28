// Board E on the phone (owner, 2026-12-12, 10:30 PM ET): the strips above the tabs fold into one line under 768 px,
// the Today card at board E's density, the session pill on phones, the definition sheet and the bell panel in board
// E's look. Layout and styling only: what must stay true in the source. The words and the heat card's place are
// measured in CI (tests/ux/phone-layout-scan.mjs, Part C2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { contrastRatio, type Rgb } from "../../shared/glass";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const hex = (h: string): Rgb => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

test("the folded line: at every width, the strips mounted and shown in place on a tap, remembered per device with storage guarded", () => {
  const f = read("client/src/components/ShellFold.tsx");
  assert.match(f, /className="flex min-h-\[44px\] items-stretch gap-1 border-b border-border\/60 bc-glass-strip lg:min-h-\[36px\]" data-testid="shell-fold"/, "drawn at every width (X10, V14)");
  assert.doesNotMatch(f, /md:hidden|md:contents/);
  // The price from 768 to 1023 px, where the header has none: the tape's own SPY row, and nothing when it is not ok or stale.
  assert.match(f, /q\.symbol === "SPY" && \(!q\.dataState \|\| q\.dataState === "ok"\) && q\.stale !== true && q\.price != null/);
  assert.match(f, /className="whitespace-nowrap tabular-nums max-sm:-order-2 max-sm:font-medium sm:hidden md:inline md:font-mono lg:hidden" data-testid="shell-fold-price"/);
  assert.match(f, /<div id="shell-strips" className=\{open \|\| failed \? "contents" : "hidden"\} data-testid="shell-strips">\s*\{children\}/, "mounted while folded; shown if the line fails");
  // The line has its own guard: a fault in it drops the line and shows the strips, never takes them down.
  assert.match(f, /<FoldGuard onFail=\{\(\) => setFailed\(true\)\}>\s*<FoldLine /);
  assert.match(f, /static getDerivedStateFromError\(\) \{ return \{ failed: true \}; \}/);
  // A failed refresh keeps the last reply in the cache: the failure is checked first, so the old state never reads as current.
  assert.match(f, /if \(regime\.isError\) chips\.push\(\{ text: "regime unavailable"[^\n]*\n\s*else if \(regime\.data\) \{/);
  assert.match(f, /if \(env\.isError\) chips\.push\(\{ text: "environment unavailable"[^\n]*\n\s*else if \(env\.data\) \{/);
  // A read with no time says so.
  assert.match(f, /if \(at\) parts\.push\(at\);\s*else chips\.push\(\{ text: "read time unknown"/);
  assert.match(f, /const readOpen = \(\): boolean => \{ try \{ return window\.localStorage\.getItem\(KEY\) === "1"; \} catch \{ return false; \} \};/);
  assert.match(f, /const writeOpen = \(v: boolean\) => \{ try \{ window\.localStorage\.setItem\(KEY, v \? "1" : "0"\); \} catch/);
  assert.match(f, /aria-expanded=\{open\}/);
  assert.match(f, /aria-controls="shell-strips"/);
  // The same replies as the strips: no second request.
  for (const k of ['queryKey: ["/api/regime/headline"]', 'queryKey: ["/api/trade-environment"]']) assert.ok(f.includes(k), k);
  assert.match(f, /const tape = useMacroQuery\(\);/);
  // Every honest state is a chip: a state that is not quiet, degraded, a failed read, the tape's session, rows not ok.
  assert.match(f, /const QUIET: Partial<Record<TradeEnv\["state"\], string>> = \{ NORMAL: "Normal", CHOP: "Chop", STAND_DOWN: "Stand down" \};/);
  for (const t of ['"degraded"', '"environment unavailable"', '"regime unavailable"', '"tape failed"', '"tape stale"', "not ok`", "NOT_LIVE_LABEL[session]"]) assert.ok(f.includes(t), t);
  assert.doesNotMatch(f.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, ""), /\b(buy|sell|take|will)\b/i);
  const d = read("client/src/pages/dashboard.tsx");
  const fold = d.slice(d.indexOf("<ShellFold "), d.indexOf("</ShellFold>"));
  for (const c of ["<RegimeHeadline />", "<TradeEnvironmentStrip />", "<MacroTicker />"]) assert.ok(fold.includes(c), c);
  assert.match(fold, /<ShellFold copy=\{isPhone && activeTab === "signals" \? <AiContextButton testId="ai-context-copy-signals" compact \/> : null\}>/, "Signals' Copy for AI on the line");
  assert.match(d, /\{!isPhone && <div className="mb-2 ml-auto w-fit"><AiContextButton testId="ai-context-copy-signals" \/><\/div>\}/, "its own row only from 768 px");
  assert.match(d, /const q = "\(max-width: 767px\)";/);
  assert.doesNotMatch(d, /<ErrorBoundary compact label="ShellFold">/, "the line's guard is inside ShellFold, not around the strips");
  assert.match(read("client/src/components/AiContext.tsx"), /\$\{compact \? "min-h-\[44px\]" : "min-h-\[32px\]"\}/, "the compact button is 44 px tall");
});

test("the session pill: under the name on a phone, beside the controls from 640 to 767 px, the header as before from 768 px", () => {
  const d = read("client/src/pages/dashboard.tsx");
  assert.match(d, /<div className="mt-1 flex sm:hidden" data-testid="header-session-pill">\s*<MarketStatusPill status=\{marketStatus\} \/>/);
  assert.match(d, /<div className="hidden shrink-0 sm:flex md:hidden">\s*<MarketStatusPill status=\{marketStatus\} \/>/);
  assert.match(d, /<div className="hidden items-end gap-2 lg:flex">/);
  assert.equal(d.split("<MarketStatusPill status={marketStatus} />").length - 1, 3);
});

test("the Today card: one state chip, the level check only when it failed or did not run, S&P 500 in the hero", () => {
  const tc = read("client/src/components/TodayCard.tsx");
  assert.doesNotMatch(tc, /bc-plate bc-plate--text">\{m\.session\.state\}/, "the session chip is gone (the header pill)");
  assert.match(tc, /`Session \$\{m\.session\.state\} · \$\{m\.expiry\} chain\.`,/, "the session and expiry are in the Details");
  assert.match(tc, /const checkInView = m\.levelCheck\?\.state !== "match";/);
  assert.match(tc, /\{checkInView && <span/);
  assert.match(tc, /\{priced && \(checkInView \|\| compareChip \|\| unpricedChip\) && \(/, "the with-volume chip stays on the face (2026-12-08)");
  assert.match(tc, /\{sym === "SPX" \? "S&P 500" : sym\} \{lvl\(spot\)\}/);
  assert.match(tc, /\{!head\.headline\.toLowerCase\(\)\.includes\(head\.barLevel\.name\) && <span className="bc-poster bc-bar-name">/);
  for (const id of ["today-sheet-why", "today-morning-sheet", "today-record-summary"]) assert.ok(tc.includes(`data-testid="${id}"`), id);
});

test("the definition sheet in board E's look: Anton name, the price in the role colour, a 44 px Got it beside the X", () => {
  const dl = read("client/src/components/DefineLevel.tsx");
  assert.match(dl, /<SheetTitle className="bc-poster bc-define-name/);
  assert.match(dl, /className="bc-poster bc-define-price" data-testid="define-level-price"/);
  assert.match(dl, /<button type="button" onClick=\{\(\) => setOpen\(false\)\} className="bc-poster bc-define-ok mt-5" data-testid="define-level-got-it">Got it<\/button>/);
  for (const k of ["means", "from", "not"]) assert.ok(dl.includes(`{d.${k}}`), `keeps ${k}`);
  const css = read("client/src/index.css");
  assert.match(css, /\.bc-define-ok \{[^}]*width: 100%; min-height: 48px;/);
  // The price holds 4.5:1: the role colours on the dark sheet, their darker tones on the light theme's solid sheet.
  const dark = [...css.matchAll(/\n\.bc-define(?:--[a-z-]+)? \{[^}]*--bc-define-ink: (#[0-9A-F]{6});/g)].map((m) => m[1]);
  const light = [...css.matchAll(/\nhtml:not\(\.dark\) \.bc-define(?:--[a-z-]+)? \{ --bc-define-ink: (#[0-9A-F]{6}); \}/g)].map((m) => m[1]);
  assert.equal(dark.length, 3); assert.equal(light.length, 3);
  for (const c of dark) assert.ok(contrastRatio(hex(c), [18, 18, 18]) >= 4.5, `${c} on the dark sheet`);
  for (const c of light) assert.ok(contrastRatio(hex(c), [250, 250, 250]) >= 4.5, `${c} on the light sheet`);
  // Dark text on the accent button.
  for (const c of ["#FFB300", "#FF7A5C", "#6BF08A"]) assert.ok(contrastRatio(hex(c), [7, 7, 8]) >= 4.5, c);
});

test("the bell opens the Alerts sheet (#359): glass bottom sheet, and the desk log keeps #360's colour bar per item, sentence-size text and 44 px button", () => {
  const b = read("client/src/components/AlertBell.tsx");
  assert.match(b, /<AlertsSheet\b/);
  assert.doesNotMatch(b, /bg-background p-3/);
  assert.match(b, /min-h-\[44px\][^"]*" data-testid="alerts-allow"/);
  const s = read("client/src/components/AlertsSheet.tsx");
  assert.match(s, /<SheetContent side="bottom"/, "the shared sheet: bc-glass bc-glass--sheet (components/ui/sheet.tsx)");
  assert.match(s, /style=\{\{ backgroundColor: i\.kind === "rule_armed" \? "#FFB300" : "#A8A59C" \}\}/);
  assert.match(s, /text-\[14px\] font-semibold text-foreground">\{i\.title\}/);
});
