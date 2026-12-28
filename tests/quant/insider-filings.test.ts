// Insider filings (SEC Form 4) for the Chart tab (owner, 2026-12-12). No live SEC here or in CI: every request is
// answered from the written fixtures in server/fixtures/sec (Form 4 XML in the SEC's ownership-document format, with
// codes P, S, M, A, F and G, a 4/A, the Rule 10b5-1 box and footnotes; a submissions JSON; a ticker list).
// Reference for the codes and fields: SEC Form 4 General Instructions (transaction codes) and the EDGAR Ownership XML
// Technical Specification (X0508: aff10b5One, dateOfOriginalSubmission).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { buildRows, digestSubmissions, form4Entries, humanUrl, listCovers, mergeOlder, parseForm4, parseXml, rawXmlName, resolveAmendments, scanAttrs, validCik, xmlUrl, type Form4Doc, type ParsedFiling } from "../../server/secForm4";
import { createInsiderReader, memoryStore, nonIssuerReason, readCapped, SecRateLimiter, secContact, secContactGap, MAX_XML_BYTES, type FetchLike, type FetchReply } from "../../server/secEdgar";
import { ANSWERS_MAX, keepAnswer } from "../../server/insiderRoute";
import { FIXTURE_TODAY_MS, readSample, shiftSample } from "../../server/insiderSample";
import {
  CODE_LABELS, INSIDER_NOT_CONNECTED, codeLabel, compactUsd, insiderDetailLines, insiderHeadline, insiderMarkers, insiderStateChip,
  markerSize, markerTooltip, markerTooltipCompact, planChip, totalsFor, tradeLine, tradeValue, windowStartFor, type InsiderResponse, type InsiderTrade,
} from "../../shared/insiders";
import { CARD_WORD_BUDGET, formatAiCard, wordCount } from "../../shared/aiContext";

const DIR = path.resolve("server/fixtures/sec");
const CIK = "9999999999";
const read = (f: string) => readFileSync(path.join(DIR, f), "utf8");
const SUB = JSON.parse(read(`submissions-CIK${CIK}.json`));
const entryFor = (acc: string) => {
  const r = SUB.filings.recent;
  const i = r.accessionNumber.indexOf(acc);
  return { accession: acc, form: r.form[i], filedDate: r.filingDate[i], reportDate: r.reportDate[i] || null, primaryDocument: r.primaryDocument[i] };
};
const doc = (acc: string) => parseForm4(read(`form4-${acc.replace(/-/g, "")}.xml`));
const allFilings = (): ParsedFiling[] => readdirSync(DIR).filter((f) => /^form4-\d+\.xml$/.test(f)).map((f) => {
  const d = f.replace(/^form4-|\.xml$/g, "");
  const acc = `${d.slice(0, 10)}-${d.slice(10, 12)}-${d.slice(12)}`;
  return { entry: entryFor(acc), doc: parseForm4(read(f)) };
});

type Call = { url: string; headers: Record<string, string> };
function fixtureFetch(over: Record<string, { status: number; body?: string; reply?: () => FetchReply }> = {}): { fetch: FetchLike; calls: Call[] } {
  const calls: Call[] = [];
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, headers: { ...(init?.headers ?? {}) } });
    const o = Object.entries(over).find(([k]) => url.includes(k));
    if (o?.[1].reply) return o[1].reply();
    if (o) return { ok: o[1].status < 400, status: o[1].status, text: async () => o[1].body ?? "" };
    const u = new URL(url);
    let body: string | null = null;
    if (u.pathname === "/files/company_tickers.json") body = read("company_tickers.json");
    else if (u.pathname === `/submissions/CIK${CIK}.json`) body = read(`submissions-CIK${CIK}.json`);
    else if (u.pathname.startsWith(`/Archives/edgar/data/${Number(CIK)}/`)) { try { body = read(path.basename(u.pathname)); } catch { body = null; } }
    return { ok: body != null, status: body != null ? 200 : 404, text: async () => body ?? "" };
  };
  return { fetch, calls };
}
const UA = "Batcave test-contact@example.invalid";
function reader(opts: { fetch?: FetchLike; contact?: string | null; now?: number } = {}) {
  const f = opts.fetch ?? fixtureFetch().fetch;
  return createInsiderReader({ fetch: f, contact: () => (opts.contact === undefined ? UA : opts.contact), store: memoryStore(), now: () => opts.now ?? FIXTURE_TODAY_MS, limiter: new SecRateLimiter(1000) });
}

// ── Parsing ────────────────────────────────────────────────────────────────

test("XML reader: entities, CDATA, comments, self-closing tags, attributes; a mismatched tag throws", () => {
  const x = parseXml(`<?xml version="1.0"?><!-- c --><a k="1 &amp; 2"><b>x &lt; y &#36;5</b><c/><d><![CDATA[<raw>]]></d></a>`);
  const a = x.children[0];
  assert.equal(a.attrs.k, "1 & 2");
  assert.equal(a.children[0].text, "x < y $5");
  assert.equal(a.children[1].name, "c");
  assert.equal(a.children[2].text, "<raw>");
  assert.throws(() => parseXml("<a><b></a>"));
  assert.throws(() => parseXml("<a>"));
  assert.throws(() => parseForm4("<html><body>not a form</body></html>"), /not an ownership document/);
});

test("Form 4 codes: S rows with the 10b5-1 box checked and footnotes; owner name, role and ownership as filed", () => {
  const d = doc("0009999999-26-000101");
  assert.equal(d.documentType, "4");
  assert.equal(d.plan10b51, true);
  assert.equal(d.owners[0].name, "Rivera Dana");
  assert.equal(d.owners[0].isDirector, true);
  assert.equal(d.owners[0].officerTitle, "Chief Executive Officer");
  assert.equal(d.nonDerivative.length, 2);
  const [a, b] = d.nonDerivative;
  assert.deepEqual([a.code, a.date, a.shares, a.price, a.acqDisp, a.ownedAfter, a.direct], ["S", "2026-12-05", 30000, 152.31, "D", 612450, "D"]);
  assert.deepEqual(a.footnoteIds.sort(), ["F1", "F2"]);
  assert.equal(b.price, 153.02);
  assert.equal(d.footnotes.length, 2);
  assert.match(d.footnotes.find((f) => f.id === "F2")!.text, /weighted average price/);
});

test("Form 4 codes: M exercise, F withholding and S in one filing, with the derivative row summarised", () => {
  const d = doc("0009999999-26-000094");
  assert.deepEqual(d.nonDerivative.map((r) => [r.code, r.shares, r.price, r.acqDisp]), [["M", 20000, 48, "A"], ["F", 7812, 149.1, "D"], ["S", 12188, 149.85, "D"]]);
  assert.equal(d.derivative.length, 1);
  assert.deepEqual([d.derivative[0].code, d.derivative[0].exercisePrice, d.derivative[0].underlyingShares, d.derivative[0].underlying], ["M", 48, 20000, "Common Stock"]);
  assert.equal(codeLabel("M"), "Option exercise or conversion");
  assert.equal(codeLabel("F"), "Tax or exercise-price withholding");
});

test("Form 4 codes: P direct and indirect (by spouse); A grant at $0 and G gift with no price are n/a, never $0", () => {
  const p = doc("0009999999-26-000072");
  assert.deepEqual(p.nonDerivative.map((r) => [r.code, r.direct, r.nature]), [["P", "D", null], ["P", "I", "By spouse"]]);
  assert.equal(p.plan10b51, false);
  const g = doc("0009999999-26-000061");
  const [grant, gift] = g.nonDerivative;
  assert.equal(grant.code, "A");
  assert.equal(grant.price, null, "a $0 grant price is unknown, not zero");
  assert.equal(gift.code, "G");
  assert.equal(gift.price, null);
  assert.equal(tradeValue(grant.shares, grant.price), null);
  assert.equal(tradeValue(1000, 0), null);
  assert.equal(compactUsd(null), "n/a");
  assert.equal(codeLabel("A"), "Grant or award");
  assert.equal(codeLabel("G"), "Gift");
  assert.equal(CODE_LABELS.P, "Purchase");
  assert.equal(CODE_LABELS.S, "Sale");
});

test("10b5-1 box absent (forms before X0508) is 'not stated', not 'no'", () => {
  const old = read("form4-000999999926000012.xml").replace(/<aff10b5One>\d<\/aff10b5One>/, "").replace("X0508", "X0407");
  assert.equal(parseForm4(old).plan10b51, null);
});

test("URLs: the raw XML drops the stylesheet folder; the link opens the rendered form on sec.gov", () => {
  const e = entryFor("0009999999-26-000101");
  assert.equal(rawXmlName(e.primaryDocument), "form4-000999999926000101.xml");
  assert.equal(xmlUrl(CIK, e), "https://www.sec.gov/Archives/edgar/data/9999999999/000999999926000101/form4-000999999926000101.xml");
  assert.equal(humanUrl(CIK, e), "https://www.sec.gov/Archives/edgar/data/9999999999/000999999926000101/xslF345X05/form4-000999999926000101.xml");
  assert.equal(humanUrl(CIK, { accession: "0009999999-26-000101", primaryDocument: "form4.xml" }), "https://www.sec.gov/Archives/edgar/data/9999999999/000999999926000101/0009999999-26-000101-index.htm");
});

test("submissions: only Form 4 and 4/A are listed; older files merge in", () => {
  const { digest } = digestSubmissions(SUB);
  assert.equal(digest.form4.length, 11);
  assert.ok(digest.form4.every((e) => e.form === "4" || e.form === "4/A"));
  assert.equal(digest.periodic, true);
  assert.equal(digest.coveredFrom, null, "no older files: the list covers the whole history");
  const withOlder = digestSubmissions({ ...SUB, filings: { ...SUB.filings, files: [{ name: `CIK${CIK}-submissions-001.json`, filingFrom: "2023-01-03", filingTo: "2025-08-29" }] } }).digest;
  assert.equal(withOlder.coveredFrom, "2025-09-02");
  assert.equal(listCovers(withOlder, "2025-12-12"), true);
  assert.equal(listCovers(withOlder, "2024-12-12"), false);
  const older = { accessionNumber: ["0009999999-24-000001"], filingDate: ["2024-12-20"], form: ["4"], primaryDocument: ["form4.xml"], reportDate: ["2024-12-18"] };
  const m = mergeOlder(withOlder, older, `CIK${CIK}-submissions-001.json`);
  assert.equal(m.form4.length, 12);
  assert.equal(m.coveredFrom, null, "every older file read: complete");
  assert.equal(listCovers(m, "2020-01-01"), true);
});

// ── Amendments, totals ─────────────────────────────────────────────────────

test("amendment: the 4/A replaces the Form 4 it amends (same owner, filed on its date of original submission)", () => {
  const fs = allFilings();
  const { replacedBy } = resolveAmendments(fs);
  assert.equal(replacedBy.get("0009999999-26-000088"), "0009999999-26-000089");
  const rows = buildRows(CIK, fs, "2025-12-12");
  const brandtNov = rows.trades.filter((t) => t.owner === "Brandt Tomas" && t.tradeDate === "2026-11-02");
  assert.equal(brandtNov.length, 1, "the original's row is not counted beside the amended one");
  assert.equal(brandtNov[0].price, 138.04);
  assert.equal(brandtNov[0].formType, "4/A");
  assert.deepEqual(brandtNov[0].amends, { accession: "0009999999-26-000088", filedDate: "2026-11-04" });
  assert.equal(rows.amendments.length, 1);
  assert.match(insiderDetailLines({ ...base(), ...rows, state: "ok" }).join("\n"), /Form 4\/A filed Nov 6, 2026 \(0009999999-26-000089\) for Brandt Tomas replaces the Form 4 filed Nov 4, 2026/);
  // An amendment whose original is outside the window stands alone, said so.
  const alone = buildRows(CIK, fs.filter((f) => f.entry.accession !== "0009999999-26-000088"), "2025-12-12");
  assert.equal(alone.amendments[0].replaces, null);
  assert.equal(alone.trades.filter((t) => t.owner === "Brandt Tomas" && t.tradeDate === "2026-11-02").length, 1);
});

function base(): InsiderResponse {
  return {
    symbol: "SMPL", state: "ok", reason: null, months: 12, windowStart: "2025-12-12", issuer: { cik: CIK, name: "Sample Issuer Corp" }, readAtMs: FIXTURE_TODAY_MS,
    filingsInWindow: 8, filingsRead: 8, failed: [], trades: [], derivatives: [], footnotes: [], amendments: [],
    totals: { P: { count: 0, shares: 0, value: null, n: 0, unpriced: 0 }, S: { count: 0, shares: 0, value: null, n: 0, unpriced: 0 } },
    byCode: {}, plan: { sales: 0, checked: 0, unchecked: 0, notStated: 0 }, lastFiled: null,
  };
}

test("totals with n, the headline and the 10b5-1 chip (last 12 months on the fixtures)", async () => {
  const r = await reader().read("SMPL", 12);
  assert.equal(r.state, "ok");
  assert.equal(r.filingsInWindow, 10);
  assert.deepEqual(r.totals.P, { count: 6, shares: 18000, value: 6500 * 138.04 + 1000 * 131.9 + 2000 * 131.75 + 4000 * 109.5 + 3000 * 146.2 + 1500 * 145.1, n: 6, unpriced: 0 });
  assert.equal(r.totals.S.count, 4);
  assert.equal(r.totals.S.n, 4);
  assert.equal(Math.round(r.totals.S.value!), Math.round(30000 * 152.31 + 12500 * 153.02 + 12188 * 149.85 + 250000 * 118.6));
  assert.equal(insiderHeadline(r), "Last 12 months: 5 purchases ($2.4M, n=5) · 3 sales ($38.0M, n=3)");
  assert.equal(planChip(r.plan), "10b5-1: 3 of 4 sales");
  assert.deepEqual(r.byCode, { S: 4, M: 1, F: 1, P: 6, A: 1, G: 1 });
  // Rows: largest value first, n/a rows last.
  assert.equal(r.trades[0].owner, "Northfield Capital Partners LP");
  assert.equal(r.trades[0].tenPct, true);
  assert.deepEqual(r.trades.slice(-2).map((t) => t.value), [null, null]);
  // 24 months adds the October 2025 sale.
  const r24 = await reader().read("SMPL", 24);
  assert.equal(r24.totals.S.count, 5);
  assert.match(insiderHeadline(r24), /^Last 24 months: 5 purchases \(\$2\.4M, n=5\) · 4 sales \(\$42\.1M, n=4\)$/);
});

test("totals: a purchase row without a price counts as a row, adds no value, and lowers n", () => {
  const t = (code: string, shares: number | null, price: number | null): InsiderTrade => ({ key: Math.random().toString(), accession: "a", formType: "4", amends: null, filedDate: "2026-12-01", tradeDate: "2026-11-28", owner: "X", ownerCik: null, role: "Director", tenPct: false, security: "Common Stock", code, codeLabel: codeLabel(code), acqDisp: "A", shares, price, value: tradeValue(shares, price), ownedAfter: null, direct: "D", nature: null, plan10b51: null, footnoteIds: [], url: "u" });
  const tot = totalsFor([t("P", 100, 10), t("P", 50, null), t("S", 10, 5)], "P");
  assert.deepEqual(tot, { count: 2, shares: 150, value: 1000, n: 1, unpriced: 1 });
  const none = totalsFor([t("P", 50, null)], "P");
  assert.equal(none.value, null, "no priced row: value n/a, never $0");
  assert.equal(insiderHeadline({ ...base(), totals: { P: none, S: totalsFor([], "S") } }), "Last 12 months: 1 purchase (value n/a, n=0) · 0 sales (value n/a, n=0)");
});

// ── States ─────────────────────────────────────────────────────────────────

test("state not_connected: no SEC contact means no request at all", async () => {
  const f = fixtureFetch();
  for (const contact of [null, ""]) {
    const r = await reader({ fetch: f.fetch, contact }).read("SMPL", 12);
    assert.equal(r.state, "not_connected");
    assert.equal(insiderHeadline(r), INSIDER_NOT_CONNECTED);
    assert.equal(insiderHeadline(r), "SEC contact not set; insider filings not read");
  }
  assert.equal(f.calls.length, 0, "fetch was never called");
  // The contact is read from SEC_USER_AGENT only, and must hold an email.
  assert.equal(secContact({}), null);
  assert.equal(secContact({ SEC_USER_AGENT: "Batcave" }), null);
  assert.equal(secContact({ SEC_USER_AGENT: "Batcave a@b.example\r\nX: y" }), null);
  assert.equal(secContact({ SEC_USER_AGENT: " Batcave yourname@yourdomain " }), "Batcave yourname@yourdomain");
});

test("R-C10: a contact with no email address is not called \"not set\", and the card says what to do without asking for it", async () => {
  const f = fixtureFetch();
  const read = async (env: Record<string, string>) => createInsiderReader({ fetch: f.fetch, contact: () => secContact(env), contactGap: () => secContactGap(env), store: memoryStore() }).read("SMPL", 12);
  const said = (r: InsiderResponse) => insiderDetailLines(r).join(" ");
  const bad = await read({ SEC_USER_AGENT: "Batcave/1.0" });
  assert.equal(bad.state, "not_connected");
  assert.equal(insiderHeadline(bad), "SEC contact has no email address; insider filings not read");
  assert.match(said(bad), /What is missing: the SEC contact \(SEC_USER_AGENT\) is set, but it has no email address\./);
  assert.match(said(bad), /What the owner does: in Railway, open this app's Variables and set SEC_USER_AGENT to a name and an email address/);
  assert.doesNotMatch(JSON.stringify(bad) + said(bad), /Batcave\/1\.0/, "the value itself is never sent to the screen");
  assert.match(said(await read({ BATCAVE_SEC_USER_AGENT: "Batcave" })), /set BATCAVE_SEC_USER_AGENT to a name/);
  const unset = await read({});
  assert.equal(insiderHeadline(unset), INSIDER_NOT_CONNECTED);
  assert.match(said(unset), /What is missing: no SEC contact is set on the server \(neither SEC_USER_AGENT nor BATCAVE_SEC_USER_AGENT\)\./);
  assert.match(said(unset), /never here and never in a chat/);
  assert.equal(insiderHeadline(await read({ SEC_USER_AGENT: `a@b.example ${"x".repeat(200)}` })), "SEC contact is not usable as written; insider filings not read");
  assert.equal(secContactGap({ SEC_USER_AGENT: "Batcave yourname@yourdomain" }), null);
  assert.equal(f.calls.length, 0);
});

test("every SEC request carries the declared User-Agent", async () => {
  const f = fixtureFetch();
  await reader({ fetch: f.fetch }).read("SMPL", 12);
  assert.ok(f.calls.length >= 3);
  assert.ok(f.calls.every((c) => c.headers["User-Agent"] === UA));
  assert.ok(f.calls.some((c) => c.url === "https://www.sec.gov/files/company_tickers.json"));
  assert.ok(f.calls.some((c) => c.url === `https://data.sec.gov/submissions/CIK${CIK}.json`));
});

test("state not_read: a failed request keeps its reason and is never 'none'", async () => {
  const r = await reader({ fetch: fixtureFetch({ "/submissions/": { status: 503 } }).fetch }).read("SMPL", 12);
  assert.equal(r.state, "not_read");
  assert.match(r.reason!, /HTTP 503 from data\.sec\.gov/);
  assert.equal(insiderHeadline(r), "Insider filings not read: SEC answered HTTP 503");
  const t = await reader({ fetch: fixtureFetch({ "company_tickers": { status: 403 } }).fetch }).read("SMPL", 12);
  assert.equal(t.state, "not_read");
  assert.match(t.reason!, /ticker list not read: HTTP 403/);
  // Every filing document failing is "not read", not "none".
  const all = await reader({ fetch: fixtureFetch({ "/Archives/": { status: 500 } }).fetch }).read("SMPL", 12);
  assert.equal(all.state, "not_read");
  assert.match(all.reason!, /none of the 10 filings/);
});

test("state none: SEC answered and no Form 4 was filed in the window (a real empty)", async () => {
  const sub = JSON.parse(JSON.stringify(SUB));
  const r0 = sub.filings.recent;
  for (let i = 0; i < r0.form.length; i++) if (r0.form[i] === "4" || r0.form[i] === "4/A") r0.filingDate[i] = "2023-01-05";
  const r = await reader({ fetch: fixtureFetch({ [`/submissions/CIK${CIK}.json`]: { status: 200, body: JSON.stringify(sub) } }).fetch }).read("SMPL", 12);
  assert.equal(r.state, "none");
  assert.equal(insiderHeadline(r), "Last 12 months: no Form 4 filings");
  assert.equal(insiderStateChip(r).text, "none in window");
});

test("state not_filer: ETF, index and crypto without a request; a symbol the SEC does not list; a fund's filings", async () => {
  const f = fixtureFetch();
  const spy = await reader({ fetch: f.fetch }).read("SPY", 12);
  assert.equal(spy.state, "not_filer");
  assert.equal(insiderHeadline(spy), "SPY: not a US filer, so no insider filings (an ETF)");
  assert.equal((await reader({ fetch: f.fetch }).read("$SPX", 12)).state, "not_filer");
  assert.equal((await reader({ fetch: f.fetch }).read("BTC-USD", 12)).state, "not_filer");
  assert.equal(f.calls.length, 0, "known non-issuers need no request");
  assert.match(nonIssuerReason("QQQ")!, /ETF/);
  assert.equal(nonIssuerReason("NVDA"), null);
  const unknown = await reader().read("ZZZZ", 12);
  assert.equal(unknown.state, "not_filer");
  assert.match(unknown.reason!, /not in the SEC's company list/);
  const fund = { cik: CIK, name: "Sample Index Fund Trust", entityType: "other", filings: { recent: { accessionNumber: ["a-1", "a-2"], filingDate: ["2026-11-01", "2026-06-01"], form: ["N-CSR", "485BPOS"], primaryDocument: ["x.htm", "y.htm"], reportDate: ["", ""] }, files: [] } };
  const fr = await reader({ fetch: fixtureFetch({ [`/submissions/CIK${CIK}.json`]: { status: 200, body: JSON.stringify(fund) } }).fetch }).read("SMPL", 12);
  assert.equal(fr.state, "not_filer");
  assert.match(fr.reason!, /fund reports/);
  const foreign = { ...fund, name: "Sample Foreign Plc", filings: { recent: { ...fund.filings.recent, form: ["20-F", "6-K"] }, files: [] } };
  const fo = await reader({ fetch: fixtureFetch({ [`/submissions/CIK${CIK}.json`]: { status: 200, body: JSON.stringify(foreign) } }).fetch }).read("SMPL", 12);
  assert.equal(fo.state, "not_filer");
  assert.match(insiderHeadline(fo), /a foreign issuer/);
});

test("state partial: filings that fail to parse are counted and named; the rest are read", async () => {
  const broken = "<ownershipDocument><documentType>4</documentType><issuer>";
  const r = await reader({ fetch: fixtureFetch({ "form4-000999999926000072.xml": { status: 200, body: broken }, "form4-000999999926000043.xml": { status: 404 } }).fetch }).read("SMPL", 12);
  assert.equal(r.state, "partial");
  assert.equal(r.failed.length, 2);
  assert.equal(r.filingsRead, 8);
  assert.equal(insiderStateChip(r).text, "partial: 2 of 10 unparsed");
  assert.match(r.failed.find((f) => f.accession === "0009999999-26-000072")!.reason, /not parsed/);
  assert.match(insiderDetailLines(r).join("\n"), /Not parsed \(2 of 10\)/);
  // A filing that failed is not kept: the next read asks for it again.
  assert.equal(r.totals.S.count, 3);
});

test("every state has its own chip and headline; none folds into another", () => {
  const states: InsiderResponse["state"][] = ["ok", "partial", "none", "not_filer", "not_read", "not_connected", "reading"];
  const chips = states.map((s) => insiderStateChip({ ...base(), state: s, failed: s === "partial" ? [{ accession: "x", reason: "y" }] : [] }).text);
  assert.equal(new Set(chips).size, states.length, chips.join(" | "));
  const heads = states.filter((s) => s !== "ok" && s !== "partial").map((s) => insiderHeadline({ ...base(), state: s, reason: "HTTP 500 from data.sec.gov", progress: { done: 3, total: 9 } }));
  assert.equal(new Set(heads).size, heads.length, heads.join(" | "));
  assert.equal(insiderHeadline({ ...base(), state: "reading", progress: { done: 3, total: 9 } }), "Reading SEC filings: 3 of 9");
});

test("caches: a parsed Form 4 is kept by accession for good; the filings list for 15 minutes; the tickers for a day", async () => {
  const f = fixtureFetch();
  const store = memoryStore();
  let now = FIXTURE_TODAY_MS;
  const rd = createInsiderReader({ fetch: f.fetch, contact: () => UA, store, now: () => now, limiter: new SecRateLimiter(1000) });
  await rd.read("SMPL", 12);
  const first = f.calls.length;
  assert.equal(first, 2 + 10);
  await rd.read("SMPL", 12);
  assert.equal(f.calls.length, first, "a second read within 15 minutes asks nothing");
  now += 16 * 60_000;
  await rd.read("SMPL", 24);
  const extra = f.calls.slice(first).map((c) => c.url);
  assert.deepEqual(extra.filter((u) => u.includes("/submissions/")).length, 1, "the list is read again after 15 minutes");
  assert.equal(extra.filter((u) => u.includes("company_tickers")).length, 0, "the ticker list is kept a day");
  assert.deepEqual(extra.filter((u) => u.includes("/Archives/")), ["https://www.sec.gov/Archives/edgar/data/9999999999/000999999925000210/form4-000999999925000210.xml"], "only the filing not yet read is fetched");
});

// ── Rate limit ─────────────────────────────────────────────────────────────

test("rate limiter: at most 10 requests start in any one second, in order, through one queue", async () => {
  let clock = 0;
  const lim = new SecRateLimiter(10, () => clock, async (ms) => { clock += ms; });
  const starts: number[] = [];
  const order: number[] = [];
  await Promise.all(Array.from({ length: 35 }, (_, i) => lim.schedule(async () => { starts.push(clock); order.push(i); return i; })));
  assert.equal(starts.length, 35);
  assert.deepEqual(order, [...Array(35).keys()]);
  for (const s of starts) assert.ok(starts.filter((x) => x >= s && x < s + 1000).length <= 10, `window at ${s}`);
  assert.ok(clock >= 3000, "35 requests need at least 3 seconds");
  // A failing task does not stall the queue.
  const r = await Promise.allSettled([lim.schedule(async () => { throw new Error("x"); }), lim.schedule(async () => 7)]);
  assert.equal(r[1].status, "fulfilled");
});

// ── Words ──────────────────────────────────────────────────────────────────

const BANNED = /\b(buy|buys|buying|bought|sell|sells|selling|take|takes|taking|will)\b/i;
const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");

test("no 'buy', 'sell', 'take' or 'will' outside the approved code words, on screen or in the AI text", async () => {
  const r = await reader().read("SMPL", 24);
  const texts: string[] = [
    ...Object.values(CODE_LABELS), insiderHeadline(r), ...insiderDetailLines(r), ...r.trades.map(tradeLine),
    ...insiderMarkers(r.trades).flatMap(markerTooltip), ...insiderMarkers(r.trades).flatMap((m) => { const c = markerTooltipCompact(m); return [c.head, ...c.parts]; }), planChip(r.plan) ?? "",
    formatAiCard({ id: "chart-insiders", title: "Insider filings (SEC Form 4) · SMPL", read: insiderHeadline(r), details: insiderDetailLines(r) }),
  ];
  for (const s of ["ok", "partial", "none", "not_filer", "not_read", "not_connected", "reading"] as const) {
    const x = { ...base(), state: s, reason: s === "not_filer" ? nonIssuerReason("SPY") : "HTTP 503 from data.sec.gov" };
    texts.push(insiderHeadline(x), insiderStateChip(x).text, ...insiderDetailLines(x));
  }
  for (const t of texts) assert.doesNotMatch(t, BANNED, t);
  // The code words are the SEC's: Purchase and Sale, nothing else for P and S.
  assert.ok(texts.some((t) => /Purchase \(P\)/.test(t)) && texts.some((t) => /Sale \(S\)/.test(t)));
  // The screen's own words in the source (comments aside).
  for (const f of ["client/src/components/InsiderFilingsCard.tsx", "shared/insiders.ts", "server/secEdgar.ts", "server/secForm4.ts", "server/insiderSample.ts", "server/insiderRoute.ts"]) {
    const code = strip(readFileSync(f, "utf8"));
    const strings = [...code.matchAll(/"([^"\n]*)"|`([^`]*)`|>([^<>{}\n]+)</g)].map((m) => m[1] ?? m[2] ?? m[3] ?? "");
    for (const s of strings) assert.doesNotMatch(s, BANNED, `${f}: ${s}`);
  }
});

test("markers: P and S only, summed per owner and day, sized by value, tooltip names who, code, shares, price and filing date", async () => {
  const r = await reader().read("SMPL", 12);
  const m = insiderMarkers(r.trades);
  assert.ok(m.every((x) => x.code === "P" || x.code === "S"));
  const rivera = m.find((x) => x.owner === "Rivera Dana")!;
  assert.equal(rivera.rows, 2);
  assert.equal(rivera.shares, 42500);
  assert.deepEqual(markerTooltip(rivera), ["Sale (S) · Rivera Dana", "Director · CEO", "42,500 shares at $152.52 avg · $6.5M", "traded Dec 5, 2026 · filed Dec 9, 2026"]);
  // The chart's two-line form: the year once when both dates fall in one year, full dates otherwise.
  assert.deepEqual(markerTooltipCompact(rivera), { head: "Sale (S) · Rivera Dana, Director · CEO", parts: ["42,500 sh at $152.52 avg", "$6.5M", "traded Dec 5", "filed Dec 9, 2026"] });
  assert.deepEqual(markerTooltipCompact({ ...rivera, date: "2025-12-30", filedDate: "2026-01-02", rows: 1 }).parts.slice(0, 1).concat(markerTooltipCompact({ ...rivera, date: "2025-12-30", filedDate: "2026-01-02" }).parts.slice(2)), ["42,500 sh at $152.52", "traded Dec 30, 2025", "filed Jan 2, 2026"]);
  assert.ok(markerSize(29_650_000) > markerSize(438_000));
  assert.equal(markerSize(null), 1);
});

// ── Sample edition ─────────────────────────────────────────────────────────

test("sample edition: the fixtures for any stock, labelled sample, dates moved by whole weeks into today's window", async () => {
  const now = Date.parse("2027-03-03T15:00:00Z");
  const r = await readSample("NVDA", 12, now);
  assert.equal(r.sample, true);
  assert.equal(r.state, "ok");
  assert.equal(r.windowStart, windowStartFor("2027-03-03", 12));
  assert.ok(r.trades.every((t) => t.tradeDate >= r.windowStart && t.tradeDate <= "2027-03-03"));
  assert.ok(r.lastFiled! <= "2027-03-03");
  const moved = (Date.parse(`${r.lastFiled}T12:00:00Z`) - Date.parse("2026-12-09T12:00:00Z")) / 86_400_000;
  assert.equal(moved % 7, 0);
  assert.match(insiderDetailLines(r).join(" "), /not real filings/);
  const spy = await readSample("SPY", 12, now);
  assert.equal(spy.state, "not_filer");
  // On the fixture day itself nothing moves.
  const same = shiftSample(await reader().read("SMPL", 12), FIXTURE_TODAY_MS);
  assert.equal(same.lastFiled, "2026-12-09");
});

test("window: 12 and 24 calendar months back from today (Eastern)", () => {
  assert.equal(windowStartFor("2026-12-12", 12), "2025-12-12");
  assert.equal(windowStartFor("2026-12-12", 24), "2024-12-12");
  assert.equal(windowStartFor("2028-02-29", 12), "2027-02-28");
});

// ── Review of #354: limits, validation, amendments, coverage ───────────────

function streamReply(totalBytes: number, chunk = 64 * 1024): { reply: FetchReply; pulled: () => number; cancelled: () => boolean } {
  let sent = 0, cancelled = false;
  const reply: FetchReply = {
    ok: true, status: 200, headers: { get: () => null },
    body: { getReader: () => ({
      read: async () => { if (sent >= totalBytes) return { done: true }; const n = Math.min(chunk, totalBytes - sent); sent += n; return { done: false, value: new Uint8Array(n).fill(60) }; },
      cancel: async () => { cancelled = true; },
    }) },
    text: async () => { throw new Error("text() must not be used when a body stream exists"); },
  };
  return { reply, pulled: () => sent, cancelled: () => cancelled };
}

test("an oversize reply is not read: the byte counter stops past 2 MB for XML and 16 MB for JSON", async () => {
  const s3 = streamReply(3 * 1024 * 1024);
  await assert.rejects(readCapped(s3.reply, MAX_XML_BYTES, "www.sec.gov"), /larger than 2 MB/);
  assert.ok(s3.cancelled(), "the stream is cancelled");
  assert.ok(s3.pulled() <= MAX_XML_BYTES + 64 * 1024, `stopped after ${s3.pulled()} bytes`);
  const ok = streamReply(10_000);
  assert.equal((await readCapped(ok.reply, MAX_XML_BYTES, "h")).length, 10_000);
  // A declared length over the cap is refused before reading.
  const declared = streamReply(10);
  declared.reply.headers = { get: (k: string) => (k === "content-length" ? String(50 * 1024 * 1024) : null) };
  await assert.rejects(readCapped(declared.reply, MAX_XML_BYTES, "h"), /larger than/);
  assert.equal(declared.pulled(), 0);
  // Through the reader: one oversize Form 4 is a failed filing (partial), an oversize ticker list is "not read".
  const big = streamReply(3 * 1024 * 1024);
  const r = await reader({ fetch: fixtureFetch({ "form4-000999999926000043.xml": { status: 200, reply: () => big.reply } }).fetch }).read("SMPL", 12);
  assert.equal(r.state, "partial");
  assert.match(r.failed[0].reason, /larger than 2 MB/);
  const huge = "x".repeat(17 * 1024 * 1024);
  const t = await reader({ fetch: fixtureFetch({ company_tickers: { status: 200, body: huge } }).fetch }).read("SMPL", 12);
  assert.equal(t.state, "not_read");
  assert.match(t.reason!, /larger than 16 MB/);
});

test("a huge tag cannot make the XML reader slow: over 4,096 characters it throws at once; attributes scan in one pass", () => {
  const t0 = performance.now();
  assert.throws(() => parseXml(`<a ${"x".repeat(40_000)}>`), /longer than 4096/);
  assert.throws(() => parseXml(`<ownershipDocument><b ${"y ".repeat(30_000)}/></ownershipDocument>`), /longer than 4096/);
  assert.ok(performance.now() - t0 < 100, `took ${Math.round(performance.now() - t0)} ms`);
  const t1 = performance.now();
  const attrs = scanAttrs(`${"z".repeat(1_000_000)} k="v" ${"q ".repeat(500_000)}`);
  assert.ok(performance.now() - t1 < 500, `scan took ${Math.round(performance.now() - t1)} ms`);
  assert.equal(attrs.k, "v");
  assert.deepEqual(scanAttrs(` id="F1" b='x &amp; y' c = "3" bad x:y="n"`), { id: "F1", b: "x & y", c: "3", y: "n" });
  const t2 = performance.now();
  parseXml(`<a ${"w".repeat(4000)}></a>`);
  assert.ok(performance.now() - t2 < 50);
});

test("SEC values are checked before they go into a URL: bad accession, document or CIK entries are dropped", () => {
  const block = {
    accessionNumber: ["0009999999-26-000101", "../../etc/passwd", "0009999999-26-000102", "0009999999-26-000103", "0009999999-26-000104", "0009999999-26-000105"],
    filingDate: ["2026-12-09", "2026-12-08", "2026-12-07", "2026-12-06", "2026-12-05", "2026-12-04"],
    form: ["4", "4", "4", "4", "4/A", "4"],
    primaryDocument: ["xslF345X05/form4.xml", "form4.xml", "../evil.xml", "a/b/c.xml", "https://evil.example/x.xml", "x..y/form4.xml"],
    reportDate: ["", "", "", "", "", ""],
  };
  const r = form4Entries(block);
  assert.deepEqual(r.entries.map((e) => e.accession), ["0009999999-26-000101"]);
  assert.equal(r.dropped, 5);
  assert.throws(() => digestSubmissions({ ...SUB, cik: "12ab/../9" }), /CIK/);
  assert.throws(() => digestSubmissions({ ...SUB, cik: "12345678901" }), /CIK/);
  assert.equal(validCik(320193), "0000320193");
  assert.equal(validCik("1/../2"), null);
  assert.throws(() => xmlUrl(CIK, { accession: "0009999999-26-000101", primaryDocument: "../x.xml" }));
  assert.throws(() => humanUrl("12/34", { accession: "0009999999-26-000101", primaryDocument: "form4.xml" }));
});

test("a ticker list entry with a CIK that is not digits is skipped", async () => {
  const bad = JSON.stringify({ 0: { cik_str: "../9999999999", ticker: "SMPL", title: "x" }, 1: { cik_str: 1, ticker: "OK", title: "y" } });
  const f = fixtureFetch({ company_tickers: { status: 200, body: bad } });
  const r = await reader({ fetch: f.fetch }).read("SMPL", 12);
  assert.equal(r.state, "not_filer");
  assert.ok(f.calls.every((c) => !c.url.includes("..")));
});

function fakeFiling(acc: string, filed: string, period: string, type: "4" | "4/A", orig: string | null, price: number): ParsedFiling {
  const doc: Form4Doc = {
    schemaVersion: "X0508", documentType: type, periodOfReport: period, dateOfOriginalSubmission: orig, plan10b51: false,
    issuer: { cik: CIK, name: "Sample Issuer Corp", symbol: "SMPL" },
    owners: [{ cik: "9999900003", name: "Brandt Tomas", isDirector: true, isOfficer: false, isTenPct: false, isOther: false, officerTitle: null, otherText: null }],
    nonDerivative: [{ security: "Common Stock", date: period, code: "P", swap: false, shares: 100, price, acqDisp: "A", ownedAfter: 1000, direct: "D", nature: null, footnoteIds: [] }],
    derivative: [], footnotes: [], remarks: null,
  };
  return { entry: { accession: acc, form: type, filedDate: filed, reportDate: period, primaryDocument: "form4.xml" }, doc };
}

test("amendment: of two Form 4s filed the same day, the 4/A replaces the one with its period of report", () => {
  const A = fakeFiling("0009999999-26-000201", "2026-11-04", "2026-11-02", "4", null, 10);
  const B = fakeFiling("0009999999-26-000202", "2026-11-04", "2026-11-03", "4", null, 20);
  const fix = fakeFiling("0009999999-26-000203", "2026-11-06", "2026-11-02", "4/A", "2026-11-04", 11);
  const { replacedBy } = resolveAmendments([A, B, fix]);
  assert.equal(replacedBy.get(A.entry.accession), fix.entry.accession);
  assert.equal(replacedBy.has(B.entry.accession), false, "B is not the original");
  const rows = buildRows(CIK, [A, B, fix], "2025-12-12");
  assert.deepEqual(rows.trades.map((t) => t.price).sort(), [11, 20]);
  // Both same day and same period: the original cannot be told apart, so none is replaced and Details says so.
  const B2 = fakeFiling("0009999999-26-000204", "2026-11-04", "2026-11-02", "4", null, 30);
  const amb = buildRows(CIK, [A, B2, fix], "2025-12-12");
  assert.equal(amb.trades.length, 3, "nothing replaced");
  assert.equal(amb.amendments[0].replaces, null);
  assert.equal(amb.amendments[0].unidentified, 2);
  const lines = insiderDetailLines({ ...base(), ...amb }).join("\n");
  assert.match(lines, /original not identified\. 2 filings by the same owner filed Nov 4, 2026 could be the one it amends/);
  assert.doesNotMatch(lines, BANNED);
});

test("a capped read says how far back it covers: 'Since <date>:', never the whole window", async () => {
  const f = fixtureFetch();
  const rd = createInsiderReader({ fetch: f.fetch, contact: () => UA, store: memoryStore(), now: () => FIXTURE_TODAY_MS, limiter: new SecRateLimiter(1000), maxFilings: 5 });
  const r = await rd.read("SMPL", 12);
  assert.equal(r.state, "ok");
  assert.deepEqual(r.capped, { read: 5, total: 10, from: "2026-11-05" });
  assert.equal(r.coverage!.from, "2026-11-05");
  assert.ok(r.trades.every((t) => t.tradeDate >= "2026-11-05"));
  assert.equal(insiderHeadline(r), "Since Nov 5, 2026: 2 purchases ($656K, n=2) · 2 sales ($8.3M, n=2)");
  assert.equal(insiderStateChip(r).text, "newest 5 of 10 filings read");
  assert.match(insiderDetailLines(r).join("\n"), /Coverage: the rows and totals cover trades dated Nov 5, 2026 to today only/);
  assert.equal(f.calls.filter((c) => c.url.includes("/Archives/")).length, 5);
  // The face stays inside the word budget.
  const face = ["Insider filings (SEC Form 4)", "24 months", insiderHeadline(r), "read 4:54 PM ET on Dec 11, 2026", insiderStateChip(r).text, planChip(r.plan) ?? "", "1 amended (4/A)", "sample filings", "Details"].join(" ");
  assert.ok(wordCount(face) <= CARD_WORD_BUDGET, `${wordCount(face)} words`);
});

test("older submissions files: read only as far back as the window needs; one that fails is partial with a coverage note", async () => {
  const name = `CIK${CIK}-submissions-001.json`;
  const sub = { ...SUB, filings: { ...SUB.filings, files: [{ name, filingFrom: "2023-01-03", filingTo: "2025-08-29" }] } };
  const older = JSON.stringify({ accessionNumber: [], filingDate: [], form: [], primaryDocument: [], reportDate: [] });
  const f = fixtureFetch({ [`/submissions/CIK${CIK}.json`]: { status: 200, body: JSON.stringify(sub) }, [name]: { status: 200, body: older } });
  const store = memoryStore();
  const rd = createInsiderReader({ fetch: f.fetch, contact: () => UA, store, now: () => FIXTURE_TODAY_MS, limiter: new SecRateLimiter(1000) });
  await rd.read("SMPL", 12);
  assert.equal(f.calls.filter((c) => c.url.includes(name)).length, 0, "12 months: the recent block covers it");
  const r24 = await rd.read("SMPL", 24);
  assert.equal(f.calls.filter((c) => c.url.includes(name)).length, 1, "24 months: the older file is read once");
  assert.equal(r24.state, "ok");
  await rd.read("SMPL", 24);
  assert.equal(f.calls.filter((c) => c.url.includes(name)).length, 1, "and kept");
  // The recent block reaches back only to Feb 18, 2026 and the older file fails.
  const keep = (i: number) => SUB.filings.recent.filingDate[i] >= "2026-02-01";
  const cut = Object.fromEntries(Object.entries(SUB.filings.recent).map(([k, v]) => [k, (v as unknown[]).filter((_, i) => keep(i))]));
  const sub2 = { ...SUB, filings: { recent: cut, files: [{ name, filingFrom: "2023-01-03", filingTo: "2026-01-30" }] } };
  const g = await reader({ fetch: fixtureFetch({ [`/submissions/CIK${CIK}.json`]: { status: 200, body: JSON.stringify(sub2) }, [name]: { status: 503 } }).fetch }).read("SMPL", 12);
  assert.equal(g.state, "partial", "not 'not read'");
  assert.equal(g.coverage!.from, "2026-02-19");
  assert.match(g.reason!, /older SEC filings list .* was not read: HTTP 503/);
  assert.equal(insiderStateChip(g).text, "partial: older list not read");
  assert.match(insiderHeadline(g), /^Since Feb 19, 2026: 4 purchases/);
});

test("contact: SEC_USER_AGENT, else BATCAVE_SEC_USER_AGENT; the not-connected reason names both", async () => {
  assert.equal(secContact({ BATCAVE_SEC_USER_AGENT: "Batcave news@example.invalid" }), "Batcave news@example.invalid");
  assert.equal(secContact({ SEC_USER_AGENT: "A a@x.invalid", BATCAVE_SEC_USER_AGENT: "B b@x.invalid" }), "A a@x.invalid");
  assert.equal(secContact({ SEC_USER_AGENT: " ", BATCAVE_SEC_USER_AGENT: "" }), null);
  const r = await reader({ contact: null }).read("SMPL", 12);
  assert.match(r.reason!, /neither SEC_USER_AGENT nor BATCAVE_SEC_USER_AGENT/);
  assert.match(insiderDetailLines(r).join(" "), /BATCAVE_SEC_USER_AGENT/);
});

test("the route's kept answers: expired ones pruned on every write, never more than the cap", () => {
  const m = new Map<string, { atMs: number; resp: InsiderResponse }>();
  const ok = { ...base(), state: "ok" as const };
  keepAnswer(m, "OLD|12", ok, 0);
  keepAnswer(m, "NEW|12", ok, 120_000);
  assert.deepEqual([...m.keys()], ["NEW|12"]);
  for (let i = 0; i < ANSWERS_MAX + 50; i++) keepAnswer(m, `S${i}|12`, ok, 200_000);
  assert.equal(m.size, ANSWERS_MAX);
  assert.ok(m.has(`S${ANSWERS_MAX + 49}|12`) && !m.has("S0|12"));
});

test("a derivative row with no date keeps to the window (filing date stands in); code X named in full", () => {
  const old = fakeFiling("0009999999-24-000301", "2024-05-01", "", "4", null, 5);
  old.doc.periodOfReport = null;
  old.doc.nonDerivative = [];
  old.doc.derivative = [{ ...fakeFiling("x", "", "", "4", null, 1).doc.nonDerivative[0], date: null, code: "M", exercisePrice: 5, underlying: "Common Stock", underlyingShares: 100 }];
  assert.equal(buildRows(CIK, [old], "2025-12-12").derivatives.length, 0);
  assert.equal(buildRows(CIK, [old], "2024-01-01").derivatives[0].tradeDate, "2024-05-01");
  assert.equal(codeLabel("X"), "In-the-money or at-the-money exercise");
});

test("sample edition: amendments outside the window are trimmed", () => {
  const r = { ...base(), amendments: [
    { accession: "0009999999-25-000001", filedDate: "2025-06-01", owner: "X", replaces: null, replacesFiled: null, originalInWindow: false },
    { accession: "0009999999-26-000089", filedDate: "2026-11-06", owner: "Brandt Tomas", replaces: "0009999999-26-000088", replacesFiled: "2026-11-04", originalInWindow: true },
  ] };
  assert.deepEqual(shiftSample(r, FIXTURE_TODAY_MS).amendments.map((a) => a.accession), ["0009999999-26-000089"]);
});
