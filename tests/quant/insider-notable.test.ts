// Notable insider trades and the insider positioning summary (owner, 2026-12-12, 10:17 PM ET). No live SEC and no
// live AI here or in CI: the rows are written here or read from the fixtures in server/fixtures/sec, and every AI call
// is a stub that counts its calls.
import test from "node:test";
import assert from "node:assert/strict";
import {
  filedLabel, findClusters, holdingsBefore, labelMarkers, layoutLabels, leftOutChip, nameLabels, notableDetailLines, notableLine,
  notableRead, officerTitle, parseAcceptance, type NotableRead,
} from "../../shared/insiderNotable";
import { RULE_LINES, RULES, RULES_VERSION } from "../../shared/insiderNotableRules";
import { AI_CHIP, FACT_CHIP, aiPrompt, aiStateLine, factLines, factSummary, insiderFacts, summaryShown, type InsiderFacts } from "../../shared/insiderSummary";
import { codeLabel, insiderHeadline, insiderMarkers, insiderStateChip, tradeValue, type InsiderDerivative, type InsiderResponse, type InsiderTrade } from "../../shared/insiders";
import { CARD_WORD_BUDGET, wordCount } from "../../shared/aiContext";
import {
  AI_CALLS_PER_HOUR, AI_TTL_MS, aiProvider, checkAiSummary, createAiSummarizer, factNumbers, factsHash, memoryAiStore, numberTokens, type ModelCall,
} from "../../server/insiderSummaryAi";
import { withSummary } from "../../server/insiderRoute";
import { FIXTURE_TODAY_MS, readSample } from "../../server/insiderSample";
import { digestSubmissions, buildRows, parseForm4 } from "../../server/secForm4";
import { readFileSync } from "node:fs";
import path from "node:path";

// ── Rows written here ──────────────────────────────────────────────────────

let seq = 0;
function row(p: Partial<InsiderTrade> & { code: string; owner: string; tradeDate: string }): InsiderTrade {
  const shares = p.shares ?? 1000, price = p.price === undefined ? 100 : p.price;
  const acc = p.accession ?? `0000000000-26-${String(++seq).padStart(6, "0")}`;
  return {
    key: p.key ?? `${acc}#0`, accession: acc, formType: "4", amends: null, filedDate: p.filedDate ?? p.tradeDate, acceptedAt: p.acceptedAt ?? null,
    tradeDate: p.tradeDate, owner: p.owner, ownerCik: p.ownerCik ?? null, role: p.role ?? "Director", tenPct: false, security: "Common Stock",
    code: p.code, codeLabel: codeLabel(p.code), acqDisp: p.acqDisp ?? (p.code === "S" || p.code === "F" || p.code === "G" ? "D" : "A"),
    shares, price, value: tradeValue(shares, price), ownedAfter: p.ownedAfter === undefined ? 100_000 : p.ownedAfter,
    direct: p.direct ?? "D", nature: p.nature ?? null, plan10b51: p.plan10b51 === undefined ? false : p.plan10b51, footnoteIds: [], url: "https://www.sec.gov/x",
  };
}
const read = (trades: InsiderTrade[], derivatives: InsiderDerivative[] = [], windowStart = "2025-12-12") => notableRead({ trades, derivatives, windowStart });
const only = (n: NotableRead) => n.trades.map((t) => t.owner);

// ── Purchases ──────────────────────────────────────────────────────────────

test("P: every open-market purchase is notable; officer and director tags; Vice President and Vice Chair are not officers", () => {
  const n = read([
    row({ code: "P", owner: "Rivera Dana", role: "Director · Chief Executive Officer", tradeDate: "2026-11-02" }),
    row({ code: "P", owner: "Whitcombe Jonah", role: "President and Chief Operating Officer", tradeDate: "2026-06-02" }),
    row({ code: "P", owner: "Lee Ana", role: "Executive Vice President, Sales", tradeDate: "2026-03-02" }),
    row({ code: "P", owner: "Moss Kai", role: "Director · Vice Chairman", tradeDate: "2026-01-05" }),
    row({ code: "P", owner: "Small Pat", role: "Director", tradeDate: "2026-02-02", shares: 1, price: 10 }),
  ]);
  assert.equal(n.trades.length, 5, "even a $10 purchase is notable");
  const tag = (o: string) => n.trades.find((t) => t.owner === o)!.tags;
  assert.ok(tag("Rivera Dana").includes("officer purchase"));
  assert.ok(tag("Whitcombe Jonah").includes("officer purchase"));
  assert.ok(!tag("Lee Ana").includes("officer purchase") && !tag("Lee Ana").includes("director purchase"));
  assert.ok(tag("Moss Kai").includes("director purchase") && !tag("Moss Kai").includes("officer purchase"));
  assert.equal(officerTitle("Chairman of the Board"), "Chair");
  assert.equal(officerTitle("Senior Vice President"), null);
  assert.equal(officerTitle("SVP, Finance"), null);
  assert.equal(officerTitle("Co-CEO"), "CEO");
  assert.equal(officerTitle("Chief Financial Officer"), "CFO");
  assert.equal(n.counts.officerPurchases, 2);
  assert.equal(n.counts.directorPurchases, 2);
});

test("P: holdings before = owned after minus shares purchased; the 'adds X%' tag from 10% exactly", () => {
  // 1,000 purchased, 11,000 owned after: 10,000 before, 10% exactly.
  const at = read([row({ code: "P", owner: "A B", tradeDate: "2026-11-02", shares: 1000, ownedAfter: 11_000 })]).trades[0];
  assert.equal(at.holdingsBefore, 10_000);
  assert.equal(at.pctOfHoldings, 10);
  assert.ok(at.tags.includes("adds 10% to holdings"));
  // 10,001 before: under 10%.
  const under = read([row({ code: "P", owner: "A B", tradeDate: "2026-11-02", shares: 1000, ownedAfter: 11_001 })]).trades[0];
  assert.ok(!under.tags.some((t) => t.startsWith("adds")), under.tags.join());
  // None owned before: "first holding".
  const first = read([row({ code: "P", owner: "A B", tradeDate: "2026-11-02", shares: 1000, ownedAfter: 1000 })]).trades[0];
  assert.ok(first.tags.includes("first holding"));
  // Not stated: no tag, holdings n/a.
  const ns = read([row({ code: "P", owner: "A B", tradeDate: "2026-11-02", ownedAfter: null })]).trades[0];
  assert.equal(ns.holdingsBefore, null);
  // Two holding lines in one filing (direct and a trust): summed per line, the last row's owned-after each.
  const acc = "0000000000-26-900001";
  const lines = [
    row({ code: "P", owner: "A B", tradeDate: "2026-11-02", accession: acc, key: `${acc}#0`, shares: 1000, ownedAfter: 9000 }),
    row({ code: "P", owner: "A B", tradeDate: "2026-11-02", accession: acc, key: `${acc}#1`, shares: 500, ownedAfter: 9500 }),
    row({ code: "P", owner: "A B", tradeDate: "2026-11-02", accession: acc, key: `${acc}#2`, shares: 2000, ownedAfter: 2000, direct: "I", nature: "By trust" }),
  ];
  assert.equal(holdingsBefore(lines, "P"), 8000, "direct 9,500 - 1,500 = 8,000; trust 2,000 - 2,000 = 0");
  const g = read(lines).trades;
  assert.equal(g.length, 1, "one filing, one code, one day: one trade");
  assert.equal(g[0].shares, 3500);
  assert.ok(g[0].tags.includes("adds 44% to holdings"));
  // Sales: owned after plus shares sold.
  assert.equal(holdingsBefore([row({ code: "S", owner: "A B", tradeDate: "2026-11-02", shares: 2000, ownedAfter: 8000 })], "S"), 10_000);
});

test("P: 'first purchase in N months' looks back 12 months and needs 3 months of filings read", () => {
  const n = read([
    row({ code: "P", owner: "A B", ownerCik: "1", tradeDate: "2026-11-20" }),
    row({ code: "P", owner: "A B", ownerCik: "1", tradeDate: "2025-11-20" }),
  ], [], "2024-12-12");
  const nov26 = n.trades.find((t) => t.tradeDate === "2026-11-20")!;
  assert.ok(nov26.tags.includes("first purchase in 12 months") === false, "a purchase exactly 12 months before counts as within the look-back");
  const n2 = read([
    row({ code: "P", owner: "A B", ownerCik: "1", tradeDate: "2026-11-20" }),
    row({ code: "P", owner: "A B", ownerCik: "1", tradeDate: "2025-11-19" }),
  ], [], "2024-12-12");
  assert.ok(n2.trades.find((t) => t.tradeDate === "2026-11-20")!.tags.includes("first purchase in 12 months"), "12 months and a day before: outside");
  // Few months read: N is the months read; under 3 no tag.
  const short = read([row({ code: "P", owner: "A B", tradeDate: "2026-02-13" })], [], "2025-12-12");
  assert.ok(!short.trades[0].tags.some((t) => t.startsWith("first purchase")), "2 months read: no tag");
  const three = read([row({ code: "P", owner: "A B", tradeDate: "2026-03-12" })], [], "2025-12-12");
  assert.ok(three.trades[0].tags.includes("first purchase in 3 months"));
});

test("P: the '$X' tag from $100K exactly", () => {
  assert.ok(read([row({ code: "P", owner: "A B", tradeDate: "2026-11-02", shares: 1000, price: 100 })]).trades[0].tags.includes("$100K"));
  assert.ok(!read([row({ code: "P", owner: "A B", tradeDate: "2026-11-02", shares: 1000, price: 99.999 })]).trades[0].tags.some((t) => t.startsWith("$")));
});

// ── Sales ──────────────────────────────────────────────────────────────────

test("S: discretionary and $1M or more; $999,999 alone is not", () => {
  assert.deepEqual(only(read([row({ code: "S", owner: "A B", tradeDate: "2026-11-02", shares: 10_000, price: 100, ownedAfter: 1_000_000 })])), ["A B"]);
  assert.deepEqual(only(read([row({ code: "S", owner: "A B", tradeDate: "2026-11-02", shares: 9_999.99, price: 100, ownedAfter: 1_000_000 })])), []);
  const t = read([row({ code: "S", owner: "A B", tradeDate: "2026-11-02", shares: 10_000, price: 100, ownedAfter: 1_000_000 })]).trades[0];
  assert.deepEqual(t.tags, ["discretionary", "sold 1.0% of holdings"]);
  assert.ok(t.reasons.includes("S_VALUE_MIN_USD"));
});

test("S: 20% of holdings or more, from the holdings-before math", () => {
  // 2,000 sold, 8,000 owned after: 10,000 before, 20% exactly.
  const at = read([row({ code: "S", owner: "A B", tradeDate: "2026-11-02", shares: 2000, price: 10, ownedAfter: 8000 })]);
  assert.equal(at.trades.length, 1);
  assert.ok(at.trades[0].tags.includes("sold 20% of holdings"));
  assert.ok(at.trades[0].reasons.includes("S_PCT_OF_HOLDINGS_MIN"));
  assert.equal(read([row({ code: "S", owner: "A B", tradeDate: "2026-11-02", shares: 2000, price: 10, ownedAfter: 8001 })]).trades.length, 0);
});

test("S: an officer (CEO, CFO, COO, President, Chair) and $250K or more; a director at $250K is not", () => {
  const sale = (role: string, price: number) => read([row({ code: "S", owner: "A B", role, tradeDate: "2026-11-02", shares: 1000, price, ownedAfter: 1_000_000 })]);
  const cfo = sale("Chief Financial Officer", 250);
  assert.equal(cfo.trades.length, 1);
  assert.deepEqual(cfo.trades[0].tags, ["discretionary", "sold 0.1% of holdings", "officer sale"]);
  assert.equal(sale("Chief Financial Officer", 249.999).trades.length, 0);
  assert.equal(sale("Director", 250).trades.length, 0);
  assert.equal(sale("Vice President, Finance", 250).trades.length, 0);
  assert.equal(sale("Chair of the Board", 250).trades.length, 1);
});

test("S: a planned (10b5-1) sale is never notable, even at $5M; a filing without the box counts as not planned", () => {
  const big = { code: "S", owner: "A B", tradeDate: "2026-11-02", shares: 50_000, price: 100, ownedAfter: 1_000_000 } as const;
  const planned = read([row({ ...big, plan10b51: true })]);
  assert.equal(planned.trades.length, 0);
  assert.equal(planned.saleTrades.planned, 1);
  assert.equal(leftOutChip(planned), "left out: 1 planned (n=1)");
  assert.equal(read([row({ ...big, plan10b51: null })]).trades.length, 1);
});

test("S: exercise-and-sale (code M or X, same filer, same day, at least the shares sold) is left out; otherwise not", () => {
  const sale = row({ code: "S", owner: "Okafor Lena", tradeDate: "2026-11-18", shares: 12_000, price: 150, ownedAfter: 64_500 });
  const ex = (p: Partial<InsiderTrade>) => row({ code: "M", owner: "Okafor Lena", tradeDate: "2026-11-18", shares: 12_000, price: 48, ...p });
  const covered = read([sale, ex({})]);
  assert.equal(covered.trades.length, 0);
  assert.equal(covered.saleTrades.exercise, 1);
  assert.match(covered.leftOut[0].reasons.join(), /exercise-and-sale/);
  assert.equal(leftOutChip(covered), "left out: 1 exercise (n=1)");
  assert.equal(read([sale, ex({ shares: 11_999 })]).trades.length, 1, "the exercise covers fewer shares than were sold");
  assert.equal(read([sale, ex({ tradeDate: "2026-11-17" })]).trades.length, 1, "another day");
  assert.equal(read([sale, ex({ owner: "Someone Else" })]).trades.length, 1, "another filer");
  assert.equal(read([sale, ex({ code: "X" })]).trades.length, 0, "code X is an exercise too");
  // The exercise shown only in the derivative table still counts.
  const d: InsiderDerivative = { key: "d", accession: "a", filedDate: "2026-11-20", tradeDate: "2026-11-18", owner: "Okafor Lena", role: "CFO", code: "M", codeLabel: "x", acqDisp: "D", underlyingShares: 20_000, underlying: "Common Stock", exercisePrice: 48, url: "u" };
  assert.equal(read([sale], [d]).trades.length, 0);
  // Both reasons: counted once, as planned.
  const both = read([row({ ...sale, key: undefined, accession: undefined, plan10b51: true }), ex({})]);
  assert.deepEqual([both.saleTrades.planned, both.saleTrades.exercise], [1, 0]);
  assert.equal(both.leftOut[0].reasons.length, 2);
});

test("codes A, M, F, G and the rest are never notable, however large", () => {
  const n = read(["A", "M", "F", "G", "J", "C", "W"].map((code) => row({ code, owner: `X ${code}`, tradeDate: "2026-11-02", shares: 1_000_000, price: 100 })));
  assert.equal(n.trades.length, 0);
  assert.equal(notableLine(n, 12), "Notable: none in 12 months");
  assert.equal(notableLine(n, 12, "2026-11-05"), "Notable: none since Nov 5, 2026");
});

// ── Clusters ───────────────────────────────────────────────────────────────

test("clusters: 3 different insiders within 30 calendar days; 31 days, 2 insiders or one insider three times is not", () => {
  const it = (owner: string, d: string) => ({ key: `${owner}${d}`, ownerKey: owner, owner, tradeDate: d });
  assert.equal(findClusters([it("A", "2026-11-01"), it("B", "2026-11-15"), it("C", "2026-12-01")], 3, 30).clusters.length, 1, "Nov 1 to Dec 1: 30 days");
  assert.equal(findClusters([it("A", "2026-11-01"), it("B", "2026-11-15"), it("C", "2026-12-02")], 3, 30).clusters.length, 0, "31 days");
  assert.equal(findClusters([it("A", "2026-11-01"), it("B", "2026-11-02"), it("A", "2026-11-03")], 3, 30).clusters.length, 0, "2 insiders");
  assert.equal(findClusters([it("A", "2026-11-01"), it("A", "2026-11-02"), it("A", "2026-11-03")], 3, 30).clusters.length, 0, "one insider");
  // Overlapping runs are one cluster; a far purchase stays out.
  const c = findClusters([it("A", "2026-10-01"), it("B", "2026-10-20"), it("C", "2026-10-25"), it("D", "2026-11-15"), it("E", "2026-06-01")], 3, 30);
  assert.equal(c.clusters.length, 1);
  assert.deepEqual([c.clusters[0].from, c.clusters[0].to, c.clusters[0].insiders.length], ["2026-10-01", "2026-11-15", 4]);
  assert.ok(!c.inCluster.has("E2026-06-01"));
  // In the read: purchases tagged; small discretionary sales in a cluster become notable; planned ones never join one.
  const n = read([
    row({ code: "P", owner: "A", tradeDate: "2026-11-01" }), row({ code: "P", owner: "B", tradeDate: "2026-11-10" }), row({ code: "P", owner: "C", tradeDate: "2026-11-30" }),
    row({ code: "S", owner: "D", tradeDate: "2026-09-01", shares: 10 }), row({ code: "S", owner: "E", tradeDate: "2026-09-02", shares: 10 }), row({ code: "S", owner: "F", tradeDate: "2026-09-03", shares: 10 }),
    row({ code: "S", owner: "G", tradeDate: "2026-07-01", shares: 10 }), row({ code: "S", owner: "H", tradeDate: "2026-07-02", shares: 10 }), row({ code: "S", owner: "I", tradeDate: "2026-07-03", shares: 10, plan10b51: true }),
  ]);
  assert.ok(n.trades.filter((t) => t.code === "P").every((t) => t.tags.includes("cluster")));
  assert.deepEqual(n.trades.filter((t) => t.code === "S").map((t) => t.owner).sort(), ["D", "E", "F"]);
  assert.ok(n.trades.filter((t) => t.code === "S").every((t) => t.tags.includes("cluster") && t.reasons.includes("S_CLUSTER")));
  assert.deepEqual(n.clusters.map((x) => x.code), ["P", "S"]);
});

// ── The filing time ────────────────────────────────────────────────────────

test("acceptance time: SEC's 'Z' is Eastern wall time; offsets convert; labelled 'filed', never as the trade time", () => {
  assert.equal(parseAcceptance("2026-12-09T16:12:44.000Z"), "2026-12-09T16:12:44");
  assert.equal(parseAcceptance("2026-12-09T16:12:44"), "2026-12-09T16:12:44");
  assert.equal(parseAcceptance("20261209161244"), "2026-12-09T16:12:44");
  assert.equal(parseAcceptance("2026-12-09T21:12:44+00:00"), "2026-12-09T16:12:44", "an explicit UTC offset is converted (EST, UTC-5)");
  assert.equal(parseAcceptance("2026-07-09T20:12:44-00:00"), "2026-07-09T16:12:44", "EDT, UTC-4");
  for (const bad of ["", null, "yesterday", "2026-13-09T16:12:44Z", "2026-12-09T25:00:00Z"]) assert.equal(parseAcceptance(bad), null, String(bad));
  assert.equal(filedLabel("2026-12-09T16:12:44", "2026-12-09"), "filed 4:12 PM ET Dec 9, 2026");
  assert.equal(filedLabel("2026-12-09T00:05:00", "2026-12-09"), "filed 12:05 AM ET Dec 9, 2026");
  assert.equal(filedLabel("2026-12-09T12:30:00", "2026-12-09"), "filed 12:30 PM ET Dec 9, 2026");
  assert.equal(filedLabel(null, "2026-12-09"), "filed Dec 9, 2026 (time not read)");
  // From the submissions list to the rows.
  const DIR = path.resolve("server/fixtures/sec");
  const sub = JSON.parse(readFileSync(path.join(DIR, "submissions-CIK9999999999.json"), "utf8"));
  const e = digestSubmissions(sub).digest.form4.find((x) => x.accession === "0009999999-26-000101")!;
  assert.equal(e.acceptedAt, "2026-12-09T16:12:44");
  const doc = parseForm4(readFileSync(path.join(DIR, "form4-000999999926000101.xml"), "utf8"));
  const rows = buildRows("9999999999", [{ entry: e, doc }], "2025-12-12");
  assert.ok(rows.trades.every((t) => t.acceptedAt === "2026-12-09T16:12:44"));
  // A list without acceptanceDateTime: null, said so.
  const old = { ...sub, filings: { ...sub.filings, recent: { ...sub.filings.recent, acceptanceDateTime: undefined } } };
  assert.equal(digestSubmissions(old).digest.form4[0].acceptedAt, null);
});

// ── The sample edition (the demo) ──────────────────────────────────────────

async function sample(): Promise<InsiderResponse> { return withSummary(await readSample("NVDA", 12, FIXTURE_TODAY_MS), "sample"); }

test("demo: an officer purchase, a purchase cluster and a discretionary sale, each with person, role, dates and the filing time", async () => {
  const r = await sample();
  const n = r.notable!;
  assert.equal(n.version, RULES_VERSION);
  const lines = n.trades.map((t) => `${t.owner} | ${t.roleShort} | ${t.code} | ${t.tradeDate} | ${t.filed} | ${t.tags.join(", ")}`);
  assert.deepEqual(lines, [
    "Castellanos Rui | Director | P | 2026-11-24 | filed 5:48 PM ET Nov 25, 2026 | director purchase, cluster, adds 30% to holdings, first purchase in 11 months, $218K",
    "Whitcombe Jonah | COO | P | 2026-11-23 | filed 6:04 PM ET Nov 24, 2026 | officer purchase, cluster, adds 25% to holdings, first purchase in 11 months, $439K",
    "Brandt Tomas | Director | P | 2026-11-02 | filed 11:22 AM ET Nov 6, 2026 | director purchase, cluster, adds 15% to holdings, $897K",
    "Halvorsen Mia | Director | P | 2026-09-11 | filed 5:02 PM ET Sep 15, 2026 | director purchase, adds 38% to holdings, first purchase in 8 months, $395K",
    "Northfield Capital Partners LP | 10% owner | S | 2026-05-19 | filed 8:47 PM ET May 21, 2026 | discretionary, sold 2% of holdings",
    "Brandt Tomas | Director | P | 2026-02-13 | filed 4:58 PM ET Feb 18, 2026 | director purchase, adds 11% to holdings, $438K",
  ]);
  assert.equal(notableLine(n, 12), "Notable: 5 purchases (1 officer), 1 discretionary sale (n=6)");
  assert.equal(leftOutChip(n), "left out: 3 planned (n=4)", "Rivera's two planned rows and Okafor's planned exercise-and-sale row, of 4 sale rows");
  assert.deepEqual(n.clusters, [{ code: "P", from: "2026-11-02", to: "2026-11-24", insiders: ["Brandt Tomas", "Whitcombe Jonah", "Castellanos Rui"] }]);
  assert.deepEqual(n.trades.map((t) => t.label.short), ["RC · Nov 24", "JW · Nov 23", "TB · Nov 2", "MH · Sep 11", "NC · May 19", "TB · Feb 13"]);
  assert.equal(n.trades[1].label.wide, "Whitcombe J. · COO · Nov 23 · P");
  assert.equal(n.trades[4].label.wide, "Northfield Capital · 10% owner · May 19 · S");
  // The sample has no AI: the fact summary, chip "Fact summary".
  assert.equal(r.summary!.ai.state, "sample");
  assert.deepEqual(summaryShown(r.summary!).chip, FACT_CHIP);
});

test("fact summary: 2 or 3 sentences from the facts, by a fixed rule", async () => {
  const r = await sample();
  const text = factSummary(r.summary!.facts);
  assert.equal(text, "Last 12 months: 5 notable purchases by 4 insiders (1 by an officer), $2.4M, and 1 notable discretionary sale, $29.6M. Open-market purchases minus discretionary sales: -232,000 shares, -$27.3M (n=7). Purchase cluster: 3 insiders, Nov 2 to Nov 24, 2026; 3 of 4 sales were planned (10b5-1).");
  assert.equal(r.summary!.factText, text);
  const f = r.summary!.facts;
  assert.equal(f.net.shares, 6500 + 3000 + 4000 + 3000 + 1500 - 250_000);
  assert.equal(f.largestHolderChange!.name, "Halvorsen Mia");
  assert.equal(f.spanRead.from, "Dec 12, 2025");
  assert.deepEqual(f.sales_left_out, { saleRows: 4, planned: 3, exerciseAndSale: 0, discretionary: 1, plannedPct: 75 });
  // Quiet: no notable trade.
  const quiet = insiderFacts({ ...r, trades: r.trades.filter((t) => t.code !== "P" && t.code !== "S") }, notableRead({ ...r, trades: r.trades.filter((t) => t.code !== "P" && t.code !== "S") }));
  assert.equal(factSummary(quiet), "Last 12 months: no notable trades under rule set 1 (2026-12-12). Open-market purchases minus discretionary sales: +0 shares, value n/a (n=0).");
  assert.ok(factLines(f).every((l) => l.length > 0));
});

// ── The AI's text, checked ─────────────────────────────────────────────────

async function facts(): Promise<InsiderFacts> { return (await sample()).summary!.facts; }
const GOOD = "Insiders look to be accumulating: 5 notable purchases by 4 insiders, $2.4M, including a purchase cluster of 3 insiders from Nov 2 to Nov 24, 2026. The one notable discretionary sale, $29.6M by a 10% owner, outweighs them in dollars, and 3 of 4 sales were planned under Rule 10b5-1.";

test("AI check: a text from the facts passes", async () => {
  const chk = checkAiSummary(GOOD, await facts());
  assert.deepEqual(chk, { ok: true, text: GOOD });
});

test("AI check: a number not in the facts is rejected; $1.2M and 1,200,000 normalise", async () => {
  const f = await facts();
  const bad = checkAiSummary(GOOD.replace("$2.4M", "$3.1M"), f);
  assert.equal(bad.ok, false);
  assert.match((bad as { reason: string }).reason, /"\$3\.1M" is not in the facts/);
  assert.equal(checkAiSummary(GOOD.replace("$2.4M", "$2,386,910"), f).ok, true, "the full figure");
  assert.equal(checkAiSummary(GOOD.replace("$2.4M", "$2.39 million"), f).ok, true, "written out");
  assert.equal(checkAiSummary(GOOD.replace("$2.4M", "$2,400,000"), f).ok, false, "a full figure claims every digit");
  assert.equal(checkAiSummary(GOOD.replace("4 insiders", "four insiders"), f).ok, true, "number words count too");
  assert.equal(checkAiSummary(GOOD.replace("4 insiders", "nine insiders"), f).ok, false);
  assert.equal(checkAiSummary(GOOD.replace("3 of 4 sales", "75% of sales"), f).ok, true, "75% is in the facts");
  assert.equal(checkAiSummary(GOOD.replace("3 of 4 sales", "80% of sales"), f).ok, false);
  assert.deepEqual(numberTokens("$1.2M, 1,200,000 and 25%").map((n) => n.value), [1_200_000, 1_200_000, 25]);
  assert.ok(factNumbers(f).includes(27_263_090));
  assert.equal(numberTokens("Rule 10b5-1 on Form 4 and 4/A").length, 0, "names with digits are not figures");
});

test("AI check: the house words and advice or prediction words are rejected", async () => {
  const f = await facts();
  for (const [w, re] of [["Insiders buy.", /"buy"/], ["Insiders will add more.", /"will"/], ["Insiders sell into strength.", /"sell"/], ["Holders should take note.", /"should"|"take"/], ["A rally is likely.", /rally|likely/], ["This is bullish.", /bullish/]] as const) {
    const chk = checkAiSummary(`${GOOD.split(". ")[0]}. ${w}`, f);
    assert.equal(chk.ok, false, w);
    assert.match((chk as { reason: string }).reason, re as RegExp);
  }
  // The repo's no-advice checker (server/edgeBriefText.ts) runs too.
  const odds = checkAiSummary(`${GOOD.split(". ")[0]}. The odds favour holders.`, f);
  assert.equal(odds.ok, false);
  // "Purchase" and "Sale" as the SEC's words are fine.
  assert.equal(checkAiSummary("Insiders filed 5 notable purchases, each a Purchase (code P). One notable Sale (code S) by a 10% owner was discretionary.", f).ok, true);
});

test("AI check: length, sentences, links and markdown are enforced", async () => {
  const f = await facts();
  const long = `${GOOD} ${"Insiders filed 4 notable purchases. ".repeat(10)}`;
  assert.match((checkAiSummary(long, f) as { reason: string }).reason, /words, more than|sentences/);
  const many = Array.from({ length: 70 }, () => "insiders").join(" ");
  assert.match((checkAiSummary(`${many}. Insiders filed 4 notable purchases.`, f) as { reason: string }).reason, /more than the summary block's 60/);
  assert.match((checkAiSummary("Insiders filed 4 notable purchases.", f) as { reason: string }).reason, /1 sentences, not 2 or 3/);
  assert.match((checkAiSummary("A one. B two. C three. D four.", f) as { reason: string }).reason, /4 sentences/);
  assert.match((checkAiSummary(`${GOOD} See https://www.sec.gov/x for more.`, f) as { reason: string }).reason, /link/);
  assert.match((checkAiSummary(`- ${GOOD}`, f) as { reason: string }).reason, /markdown|list/);
  assert.equal(checkAiSummary("", f).ok, false);
});

test("AI prompt: the facts as JSON with strict rules", async () => {
  const p = aiPrompt(await facts());
  assert.match(p.system, /Use ONLY the facts given/);
  assert.match(p.system, /accumulating, distributing, mixed or quiet/);
  assert.match(p.system, /Never use the words buy, sell, take or will/);
  assert.match(p.user, /^FACTS \(rule set 1 \(2026-12-12\)\):\n\{"symbol":"NVDA"/);
  assert.ok(JSON.parse(p.user.slice(p.user.indexOf("\n") + 1)).notable.trades.length === 6);
});

// ── Calls, cache, budget ───────────────────────────────────────────────────

function stub(text: string | (() => Promise<string>)): { call: ModelCall; calls: number[] } {
  const calls: number[] = [];
  const call: ModelCall = async () => { calls.push(Date.now()); return { text: typeof text === "string" ? text : await text(), model: "stub-model" }; };
  return { call, calls };
}
const KEY = () => ({ ANTHROPIC_API_KEY: "test-key" });

test("no key: no AI call at all, the fact summary with the chip 'Fact summary'", async () => {
  const s = stub(GOOD);
  const ai = createAiSummarizer({ store: memoryAiStore(), call: s.call, env: () => ({}) });
  const f = await facts();
  const v = ai.summary("NVDA", f);
  await ai.settle();
  assert.equal(v.state, "not_set_up");
  assert.equal(s.calls.length, 0);
  assert.equal(aiProvider({}), null);
  assert.equal(aiProvider({ OPENAI_API_KEY: "k" }), "openai");
  assert.equal(aiProvider({ ANTHROPIC_API_KEY: "k", OPENAI_API_KEY: "k" }), "anthropic");
  const r = await sample();
  const view = { ...r.summary!, ai: v };
  assert.deepEqual(summaryShown(view), { chip: FACT_CHIP, text: r.summary!.factText, ai: false });
  assert.match(aiStateLine(view), /not set up \(no ANTHROPIC_API_KEY or OPENAI_API_KEY/);
});

test("cache: one AI call per ticker per facts hash, kept 24 hours; a rejected text is kept too and never shown", async () => {
  let now = FIXTURE_TODAY_MS;
  const store = memoryAiStore();
  const s = stub(GOOD);
  const ai = createAiSummarizer({ store, call: s.call, env: KEY, now: () => now, log: () => {} });
  const f = await facts();
  assert.equal(ai.summary("NVDA", f).state, "writing");
  assert.equal(ai.summary("NVDA", f).state, "writing", "a second ask while it runs starts nothing");
  await ai.settle();
  const ok = ai.summary("NVDA", f);
  assert.deepEqual([ok.state, ok.text, ok.model], ["ok", GOOD, "stub-model"]);
  now += AI_TTL_MS - 1;
  assert.equal(ai.summary("NVDA", f).state, "ok");
  assert.equal(s.calls.length, 1);
  // Other facts (a new filing), another hash: one more call. Another ticker: one more.
  ai.summary("NVDA", { ...f, notable: { ...f.notable, purchases: 6 } });
  ai.summary("AAPL", f);
  await ai.settle();
  assert.equal(s.calls.length, 3);
  assert.notEqual(factsHash(f), factsHash({ ...f, notable: { ...f.notable, purchases: 6 } }));
  // After 24 hours the same facts are written again.
  now += 2;
  ai.summary("NVDA", f);
  await ai.settle();
  assert.equal(s.calls.length, 4);
  // Rejected: kept, not retried, the reason logged and shown in Details.
  const logs: string[] = [];
  const bad = stub(GOOD.replace("$2.4M", "$9.9M"));
  const ai2 = createAiSummarizer({ store: memoryAiStore(), call: bad.call, env: KEY, now: () => now, log: (m) => logs.push(m) });
  ai2.summary("NVDA", f); await ai2.settle();
  const rej = ai2.summary("NVDA", f);
  assert.equal(rej.state, "rejected");
  assert.equal(rej.text, null);
  assert.match(rej.reason!, /"\$9\.9M" is not in the facts/);
  assert.match(logs[0], /NVDA: AI summary rejected/);
  ai2.summary("NVDA", f); await ai2.settle();
  assert.equal(bad.calls.length, 1);
  const r = await sample();
  assert.equal(summaryShown({ ...r.summary!, ai: rej }).chip, FACT_CHIP);
  assert.match(aiStateLine({ ...r.summary!, ai: rej }), /^AI summary not shown: the AI text failed a check/);
  assert.equal(summaryShown({ ...r.summary!, ai: ok }).chip, AI_CHIP);
  // A failed call: kept, not retried.
  const boom = createAiSummarizer({ store: memoryAiStore(), call: async () => { throw new Error("HTTP 529 overloaded"); }, env: KEY, now: () => now, log: () => {} });
  boom.summary("NVDA", f); await boom.settle();
  assert.deepEqual([boom.summary("NVDA", f).state, /529/.test(boom.summary("NVDA", f).reason!)], ["failed", true]);
});

test("budget: at most 30 AI calls an hour, app-wide", async () => {
  let now = FIXTURE_TODAY_MS;
  const s = stub(GOOD);
  const ai = createAiSummarizer({ store: memoryAiStore(), call: s.call, env: KEY, now: () => now });
  const f = await facts();
  for (let i = 0; i < AI_CALLS_PER_HOUR; i++) ai.summary(`T${i}`, f);
  await ai.settle();
  const over = ai.summary("ONE-MORE", f);
  assert.equal(over.state, "budget");
  assert.match(over.reason!, /30 AI summaries an hour/);
  assert.equal(s.calls.length, AI_CALLS_PER_HOUR);
  now += 3_600_001;
  assert.equal(ai.summary("ONE-MORE", f).state, "writing");
  await ai.settle();
  assert.equal(s.calls.length, AI_CALLS_PER_HOUR + 1);
});

test("states: not connected, not read, not a filer and none carry no summary; the sample says it", async () => {
  const r = await sample();
  for (const state of ["not_connected", "not_read", "not_filer", "none", "reading"] as const) {
    const x = withSummary({ ...r, state, notable: undefined, summary: undefined }, () => { throw new Error("no AI for this state"); });
    assert.equal(x.summary, undefined, state);
    assert.equal(x.notable, undefined, state);
  }
  const live = withSummary({ ...r, notable: undefined, summary: undefined, sample: false }, (_s, _f, hash) => ({ state: "ok", text: GOOD, reason: null, provider: "anthropic", model: "m", atMs: 1, ...(hash ? {} : {}) }));
  assert.equal(summaryShown(live.summary!).text, GOOD);
});

// ── Chart labels ───────────────────────────────────────────────────────────

test("chart labels: notable markers carry a label, others stay plain; labels never overlap and stay in the pane", async () => {
  const r = await sample();
  const marks = labelMarkers(insiderMarkers(r.trades), r.notable);
  const labelled = marks.filter((m) => m.label);
  assert.equal(labelled.length, 6, "the six notable trades");
  assert.ok(marks.filter((m) => !m.label).every((m) => m.code === "S"), "the planned sales stay plain");
  // Crowded: ten labels on nearly the same spot in a small pane.
  const items = Array.from({ length: 10 }, (_, i) => ({ key: `k${i}`, x: 100 + i * 3, y: 100, r: 7, w: 120, h: 16, up: i % 2 === 0 }));
  const { placed, dropped } = layoutLabels(items, { width: 300, height: 200 });
  assert.equal(placed.length + dropped.length, 10);
  assert.ok(dropped.length > 0, "no room for all of them");
  for (let i = 0; i < placed.length; i++) {
    const a = placed[i];
    assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= 300 && a.y + a.h <= 200, "inside the pane (never over the price axis)");
    for (let j = i + 1; j < placed.length; j++) {
      const b = placed[j];
      assert.ok(!(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h), `${a.key} and ${b.key} overlap`);
    }
  }
  // Near the right edge, a label goes left of its marker rather than over the axis.
  const edge = layoutLabels([{ key: "e", x: 290, y: 50, r: 7, w: 120, h: 16, up: true }], { width: 300, height: 200 });
  assert.ok(edge.placed[0].x + edge.placed[0].w <= 300 && edge.placed[0].x < 290);
  // A plain marker right of a labelled one: the label goes left of its marker instead of over it.
  const dodge = layoutLabels([{ key: "a", x: 100, y: 50, r: 7, w: 60, h: 16, up: true }], { width: 300, height: 200 }, { obstacles: [{ x: 130, y: 50, r: 7 }] });
  assert.ok(dodge.placed[0].x + dodge.placed[0].w < 100);
  // A level-name tag at the plot's right edge ("Ceiling 7200") is kept clear: the label steps off its row.
  const tag = { x: 220, y: 40, w: 80, h: 20 };
  const lv = layoutLabels([{ key: "b", x: 200, y: 50, r: 7, w: 60, h: 16, up: false }], { width: 300, height: 200 }, { blocks: [tag] });
  const b0 = lv.placed[0];
  assert.ok(!(b0.x < tag.x + tag.w && tag.x < b0.x + b0.w && b0.y < tag.y + tag.h && tag.y < b0.y + b0.h));
  assert.deepEqual(nameLabels("RIVERA DANA M"), { wide: "Rivera D.", short: "DR" });
  assert.deepEqual(nameLabels("Rivera Dana; Brandt Tomas"), { wide: "Rivera D. +1", short: "DR+" });
});

// ── Words ──────────────────────────────────────────────────────────────────

const BANNED = /\b(buy|buys|buying|bought|sell|sells|selling|take|takes|taking|will)\b/i;

test("face: the notable line and the left-out chip keep the card at 40 words in the worst state; the summary block at 70", async () => {
  const r = await sample();
  // The longest face: a partial read of 148 filings, read yesterday, with the longest notable line and chip.
  const worst = { ...r, state: "partial" as const, filingsInWindow: 148, filingsRead: 145, failed: [1, 2, 3].map((i) => ({ accession: `a${i}`, reason: "x" })), totals: { P: { count: 13, shares: 1, value: 1.23e9, n: 12, unpriced: 1 }, S: { count: 114, shares: 1, value: 4.86e8, n: 114, unpriced: 0 } } };
  const n = { ...r.notable!, counts: { purchases: 12, officerPurchases: 3, directorPurchases: 9, sales: 9 }, saleRows: { total: 114, planned: 97, exercise: 8, discretionary: 9 } };
  const face = ["Insider filings (SEC Form 4)", "Show 24 months", insiderHeadline(worst), "read 8:08 PM ET on Dec 11, 2026", insiderStateChip(worst).text, notableLine(n, 12), leftOutChip(n)!, "sample filings", "Details"].join(" ");
  assert.ok(wordCount(face) <= CARD_WORD_BUDGET, `${wordCount(face)} words: ${face}`);
  // The summary block: chip, toggle and text, the fact summary and the longest AI text the check lets through.
  const fact = [FACT_CHIP, "Hide", r.summary!.factText].join(" ");
  assert.ok(wordCount(fact) <= 70, `${wordCount(fact)} words`);
  const longestAi = Array.from({ length: 60 }, () => "insiders").join(" ");
  assert.ok(wordCount([AI_CHIP, "Hide", longestAi].join(" ")) <= 70);
});

test("no 'buy', 'sell', 'take' or 'will' in the rules, the notable lines, labels, chips, the fact summary or the prompt rules", async () => {
  const r = await sample();
  const texts = [
    ...RULE_LINES.map((x) => `${x.name} ${x.text}`), ...notableDetailLines(r.notable!), notableLine(r.notable!, 12), leftOutChip(r.notable!) ?? "",
    ...r.notable!.trades.flatMap((t) => [t.label.wide, t.label.short, t.filed, ...t.tags]), r.summary!.factText, ...factLines(r.summary!.facts), AI_CHIP, FACT_CHIP,
    aiStateLine({ ...r.summary!, ai: { state: "ok", text: GOOD, reason: null, provider: null, model: "m", atMs: 1 } }),
  ];
  const bad = texts.filter((t) => BANNED.test(t));
  assert.deepEqual(bad, []);
  // The prompt names the house words only to forbid them.
  const p = aiPrompt(r.summary!.facts).system.split("\n").filter((l) => !/Never use the words/.test(l));
  assert.deepEqual(p.filter((l) => BANNED.test(l)), []);
  assert.ok(RULES.S_VALUE_MIN_USD === 1_000_000 && RULES.P_ADDS_PCT_MIN === 10 && RULES.S_PCT_OF_HOLDINGS_MIN === 20 && RULES.S_OFFICER_VALUE_MIN_USD === 250_000 && RULES.P_CLUSTER_WINDOW_DAYS === 30);
});
