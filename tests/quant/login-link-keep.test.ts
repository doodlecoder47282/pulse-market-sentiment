// The Schwab login link survives a reload of the tab (master list X17).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readKeptLoginLink, keepLoginLink, forgetLoginLink, LOGIN_LINK_KEY, type KeyValueStore } from "../../shared/loginLinkKeep";

function store(): KeyValueStore & { data: Record<string, string> } {
  const data: Record<string, string> = {};
  return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = v; }, removeItem: (k) => { delete data[k]; } };
}
const URL_A = "https://api.schwabapi.com/v1/oauth/authorize?client_id=x&state=abc123";
const KEEP = 14 * 60_000;

test("a kept link is returned inside its window and for the same return target only", () => {
  const s = store();
  keepLoginLink(s, { url: URL_A }, 1_000);
  assert.equal(readKeptLoginLink(s, "web", 1_000 + 60_000, KEEP)?.url, URL_A);
  assert.equal(readKeptLoginLink(s, "app", 1_000 + 60_000, KEEP), null, "a web link is not handed to the app flow");
  assert.equal(readKeptLoginLink(s, "web", 1_000 + KEEP, KEEP), null, "expired at the end of the window");
  assert.equal(readKeptLoginLink(s, "web", 500, KEEP), null, "a link from the future is not trusted");
});

test("forgetting removes it; broken or unsafe stored values give nothing", () => {
  const s = store();
  keepLoginLink(s, { url: URL_A }, 1_000);
  forgetLoginLink(s);
  assert.equal(readKeptLoginLink(s, "web", 2_000, KEEP), null);
  s.data[LOGIN_LINK_KEY] = "not json";
  assert.equal(readKeptLoginLink(s, "web", 2_000, KEEP), null);
  s.data[LOGIN_LINK_KEY] = JSON.stringify({ url: "http://example.com/?state=1", at: 1_000 });
  assert.equal(readKeptLoginLink(s, "web", 2_000, KEEP), null, "only an https link is kept");
  s.data[LOGIN_LINK_KEY] = JSON.stringify({ url: "https://api.schwabapi.com/v1/oauth/authorize", at: 1_000 });
  assert.equal(readKeptLoginLink(s, "web", 2_000, KEEP), null, "a link with no state cannot match a callback");
  assert.equal(readKeptLoginLink(null, "web", 2_000, KEEP), null);
  const throwing: KeyValueStore = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => { throw new Error("blocked"); } };
  assert.equal(readKeptLoginLink(throwing, "web", 2_000, KEEP), null);
  keepLoginLink(throwing, { url: URL_A }, 1_000);
  forgetLoginLink(throwing);
});

test("the panel reads the kept link first, drops it for a fresh one, and never stores the callback", () => {
  const p = readFileSync(new URL("../../client/src/components/SchwabSettings.tsx", import.meta.url), "utf8");
  assert.match(p, /const kept = readKeptLoginLink\(tabStore\(\)/);
  assert.match(p, /const freshAuthUrl = \(\) => \{ forgetLoginLink\(tabStore\(\)\); return refetchAuthUrl\(\); \}/);
  assert.ok(!/void refetchAuthUrl\(\)/.test(p), "every fresh-link path forgets the kept link first");
  assert.ok(!/sessionStorage\.setItem|localStorage\.setItem\([^)]*redirectedUrl/.test(p));
  const k = readFileSync(new URL("../../shared/loginLinkKeep.ts", import.meta.url), "utf8");
  assert.ok(!/code=|redirectedUrl/.test(k.replace(/\/\/[^\n]*/g, "")), "the keeper handles the login address only");
});

test("a return from Schwab with a result forgets the kept link before the panel can read it", () => {
  const app = readFileSync(new URL("../../client/src/App.tsx", import.meta.url), "utf8");
  assert.match(app, /useState\(\(\) => \{\s*try \{ if \(new URLSearchParams\(window\.location\.search\)\.get\("schwab"\)\) forgetLoginLink\(window\.sessionStorage\)/);
  assert.ok(app.indexOf("forgetLoginLink(window.sessionStorage)") < app.indexOf("window.history.replaceState"), "forgotten before the address bar is cleaned");
  const p = readFileSync(new URL("../../client/src/components/SchwabSettings.tsx", import.meta.url), "utf8");
  const onReturn = p.slice(p.indexOf("onReturn: (r) => {"), p.indexOf("onSheetClosed"));
  assert.ok(onReturn.indexOf("forgetLoginLink(tabStore())") >= 0 && onReturn.indexOf("forgetLoginLink(tabStore())") < onReturn.indexOf('r.result === "connected"'), "both results forget it");
});
