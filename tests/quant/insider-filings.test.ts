// Insider filings (SEC Form 4) for the Chart tab (owner, 2026-12-12). No live SEC here or in CI: every request is
// answered from the written fixtures in server/fixtures/sec (Form 4 XML in the SEC's ownership-document format, with
// codes P, S, M, A, F and G, a 4/A, the Rule 10b5-1 box and footnotes; a submissions JSON; a ticker list).
// Reference for the codes and fields: SEC Form 4 General Instructions (transaction codes) and the EDGAR Ownership XML
// Technical Specification (X0508: aff10b5One, dateOfOriginalSubmission).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { buildRows, digestSubmissions, humanUrl, mergeOlder, parseForm4, parseXml, rawXmlName, resolveAmendments, xmlUrl, type ParsedFiling } from "../../server/secForm4";
import { createInsiderReader, memoryStore, nonIssuerReason, SecRateLimiter, secContact, type FetchLike } from "../../server/secEdgar";
import { FIXTURE_TODAY_MS, readSample, shiftSample } from "../../server/insiderSample";
import {
  CODE_LABELS, INSIDER_NOT_CONNECTED, codeLabel, compactUsd, insiderDetailLines, insiderHeadline, insiderMarkers, insiderStateChip,
  markerSize, markerTooltip, planChip, totalsFor, tradeLine, tradeValue, windowStartFor, type InsiderResponse, type InsiderTrade,
} from "../../shared/insiders";
import { formatAiCard } from "../../shared/aiContext";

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
function fixtureFetch(over: Record<string, { status: number; body?: string }> = {}): { fetch: FetchLike; calls: Call[] } {
  const calls: Call[] = [];
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, headers: { ...(init?.headers ?? {}) } });
    const o = Object.entries(over).find(([k]) => url.includes(k));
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
  assert.equal(digest.form4.length, 9);
  assert.ok(digest.form4.every((e) => e.form === "4" || e.form === "4/A"));
  assert.equal(digest.periodic, true);
  const older = { accessionNumber: ["0009999999-24-000001"], filingDate: ["2024-12-20"], form: ["4"], primaryDocument: ["form4.xml"], reportDate: ["2024-12-18"] };
  const m = mergeOlder(digest, older);
  assert.equal(m.form4.length, 10);
  assert.equal(m.coveredFrom, "2024-12-20");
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
  assert.equal(r.filingsInWindow, 8);
  assert.deepEqual(r.totals.P, { count: 4, shares: 13500, value: 6500 * 138.04 + 1000 * 131.9 + 2000 * 131.75 + 4000 * 109.5, n: 4, unpriced: 0 });
  assert.equal(r.totals.S.count, 4);
  assert.equal(r.totals.S.n, 4);
  assert.equal(Math.round(r.totals.S.value!), Math.round(30000 * 152.31 + 12500 * 153.02 + 12188 * 149.85 + 250000 * 118.6));
  assert.equal(insiderHeadline(r), "Last 12 months: 4 purchases ($1.7M, n=4) · 4 sales ($38.0M, n=4) · last filed Dec 9, 2026");
  assert.equal(planChip(r.plan), "10b5-1: 3 of 4 sales");
  assert.deepEqual(r.byCode, { S: 4, M: 1, F: 1, P: 4, A: 1, G: 1 });
  // Rows: largest value first, n/a rows last.
  assert.equal(r.trades[0].owner, "Northfield Capital Partners LP");
  assert.equal(r.trades[0].tenPct, true);
  assert.deepEqual(r.trades.slice(-2).map((t) => t.value), [null, null]);
  // 24 months adds the October 2025 sale.
  const r24 = await reader().read("SMPL", 24);
  assert.equal(r24.totals.S.count, 5);
  assert.match(insiderHeadline(r24), /^Last 24 months: 4 purchases \(\$1\.7M, n=4\) · 5 sales \(\$42\.1M, n=5\)/);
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
  assert.match(all.reason!, /none of the 8 filings/);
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
  assert.equal(r.filingsRead, 6);
  assert.equal(insiderStateChip(r).text, "partial: 2 of 8 not parsed");
  assert.match(r.failed.find((f) => f.accession === "0009999999-26-000072")!.reason, /not parsed/);
  assert.match(insiderDetailLines(r).join("\n"), /Not parsed \(2 of 8\)/);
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
  assert.equal(first, 2 + 8);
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
    ...insiderMarkers(r.trades).flatMap(markerTooltip), planChip(r.plan) ?? "",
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
