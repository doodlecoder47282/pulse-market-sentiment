// server/secForm4.ts
//
// SEC Form 4 and 4/A, parsed here (no XML package; pure, no network, no database): the ownership document XML
// (EDGAR Ownership XML Technical Specification, schema X0508 and older), the issuer's submissions JSON
// (data.sec.gov/submissions/CIK##########.json), and the rules that turn filings into rows: a 4/A replaces the
// Form 4 it amends; the price is unknown (null, value n/a) when missing or zero; the Rule 10b5-1 box (aff10b5One) is
// true, false or not on the form. The reader (server/secEdgar.ts) fetches; this file only reads text.
import {
  codeLabel, countByCode, planShare, sortRows, totalsFor, tradeTotalsFor, tradeValue,
  type InsiderAmendment, type InsiderDerivative, type InsiderFootnote, type InsiderResponse, type InsiderTrade,
} from "../shared/insiders";
import { parseAcceptance } from "../shared/insiderNotable";

// ── A small XML reader ─────────────────────────────────────────────────────

export interface XNode { name: string; attrs: Record<string, string>; children: XNode[]; text: string }

const ENT: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'", nbsp: " " };
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return ENT[e.toLowerCase()] ?? m;
  });
}

const localName = (n: string) => (n.includes(":") ? n.slice(n.indexOf(":") + 1) : n);

/** The longest tag read (name and attributes). An ownership document's longest is under 100 characters. */
export const MAX_TAG_CHARS = 4096;

const isSpace = (c: number) => c === 32 || c === 9 || c === 10 || c === 13;
/** Attributes of a tag body, in one pass (no backtracking regex: a long tag cannot make it slow). */
export function scanAttrs(src: string): Record<string, string> {
  const out: Record<string, string> = {};
  const n = src.length;
  let i = 0;
  while (i < n) {
    while (i < n && isSpace(src.charCodeAt(i))) i++;
    const ks = i;
    while (i < n && src[i] !== "=" && !isSpace(src.charCodeAt(i))) i++;
    const key = src.slice(ks, i);
    while (i < n && isSpace(src.charCodeAt(i))) i++;
    if (src[i] !== "=") { if (i === ks) i++; continue; }
    i++;
    while (i < n && isSpace(src.charCodeAt(i))) i++;
    const q = src[i];
    if (q !== '"' && q !== "'") continue;
    const end = src.indexOf(q, i + 1);
    if (end < 0) break;
    if (key) out[localName(key)] = decodeEntities(src.slice(i + 1, end));
    i = end + 1;
  }
  return out;
}

/** Parse XML into a tree. Throws on text that is not well formed enough to read (an unclosed or mismatched tag). */
export function parseXml(src: string): XNode {
  const root: XNode = { name: "#root", attrs: {}, children: [], text: "" };
  const stack: XNode[] = [root];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const lt = src.indexOf("<", i);
    if (lt < 0) { stack[stack.length - 1].text += decodeEntities(src.slice(i)); break; }
    if (lt > i) stack[stack.length - 1].text += decodeEntities(src.slice(i, lt));
    if (src.startsWith("<!--", lt)) { const e = src.indexOf("-->", lt + 4); if (e < 0) throw new Error("unclosed comment"); i = e + 3; continue; }
    if (src.startsWith("<![CDATA[", lt)) { const e = src.indexOf("]]>", lt + 9); if (e < 0) throw new Error("unclosed CDATA"); stack[stack.length - 1].text += src.slice(lt + 9, e); i = e + 3; continue; }
    if (src.startsWith("<?", lt)) { const e = src.indexOf("?>", lt + 2); if (e < 0) throw new Error("unclosed declaration"); i = e + 2; continue; }
    if (src.startsWith("<!", lt)) { const e = src.indexOf(">", lt + 2); if (e < 0) throw new Error("unclosed doctype"); i = e + 1; continue; }
    const gt = src.indexOf(">", lt + 1);
    if (gt < 0) throw new Error("unclosed tag");
    if (gt - lt > MAX_TAG_CHARS) throw new Error(`a tag longer than ${MAX_TAG_CHARS} characters`);
    const body = src.slice(lt + 1, gt);
    i = gt + 1;
    if (body.startsWith("/")) {
      const name = localName(body.slice(1).trim());
      const top = stack.pop();
      if (!top || top === root || top.name !== name) throw new Error(`mismatched closing tag </${name}>`);
      continue;
    }
    const selfClose = body.endsWith("/");
    const inner = selfClose ? body.slice(0, -1) : body;
    let k = 0;
    while (k < inner.length && isSpace(inner.charCodeAt(k))) k++;
    const ns = k;
    while (k < inner.length && !isSpace(inner.charCodeAt(k)) && inner[k] !== "/" && inner[k] !== ">") k++;
    if (k === ns) throw new Error("bad tag");
    const node: XNode = { name: localName(inner.slice(ns, k)), attrs: scanAttrs(inner.slice(k)), children: [], text: "" };
    stack[stack.length - 1].children.push(node);
    if (!selfClose) stack.push(node);
  }
  if (stack.length !== 1) throw new Error(`unclosed <${stack[stack.length - 1].name}>`);
  return root;
}

const kid = (n: XNode | null | undefined, name: string): XNode | null => n?.children.find((c) => c.name === name) ?? null;
const kids = (n: XNode | null | undefined, name: string): XNode[] => n?.children.filter((c) => c.name === name) ?? [];
function at(n: XNode | null | undefined, ...path: string[]): XNode | null {
  let cur: XNode | null = n ?? null;
  for (const p of path) cur = kid(cur, p);
  return cur;
}
/** A field's text: its <value> child when it has one (most Form 4 fields), else its own text. Empty means absent. */
function val(n: XNode | null | undefined): string | null {
  if (!n) return null;
  const v = kid(n, "value");
  const s = (v ? v.text : n.text).replace(/\s+/g, " ").trim();
  return s ? s : null;
}
function num(n: XNode | null | undefined): number | null {
  const s = val(n);
  if (s == null) return null;
  const x = Number(s.replace(/[,$\s]/g, ""));
  return Number.isFinite(x) ? x : null;
}
/** "1"/"true" true, "0"/"false" false, absent or anything else null. */
function bool(n: XNode | null | undefined): boolean | null {
  const s = val(n)?.toLowerCase();
  if (s === "1" || s === "true") return true;
  if (s === "0" || s === "false") return false;
  return null;
}
function footnoteIds(n: XNode): string[] {
  const out: string[] = [];
  const walk = (x: XNode) => { for (const c of x.children) { if (c.name === "footnoteId" && c.attrs.id) out.push(c.attrs.id); walk(c); } };
  walk(n);
  return [...new Set(out)];
}
/** "YYYY-MM-DD" when the text starts with a calendar date that exists (no Feb 30, no month 13); null otherwise. */
const isoDate = (s: string | null): string | null => {
  const m = s ? /^(\d{4})-(\d{2})-(\d{2})/.exec(s) : null;
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > new Date(Date.UTC(y, mo, 0)).getUTCDate()) return null;
  return m[0];
};

// ── Form 4 ─────────────────────────────────────────────────────────────────

export interface Form4Owner {
  cik: string | null; name: string;
  isDirector: boolean; isOfficer: boolean; isTenPct: boolean; isOther: boolean;
  officerTitle: string | null; otherText: string | null;
}
export interface Form4Row {
  security: string; date: string | null; code: string; swap: boolean | null;
  shares: number | null; price: number | null; acqDisp: "A" | "D" | null;
  ownedAfter: number | null; direct: "D" | "I" | null; nature: string | null; footnoteIds: string[];
}
export interface Form4DerivRow extends Form4Row {
  exercisePrice: number | null; underlying: string | null; underlyingShares: number | null;
}
export interface Form4Doc {
  schemaVersion: string | null;
  documentType: string;
  periodOfReport: string | null;
  dateOfOriginalSubmission: string | null;
  /** The Rule 10b5-1 box: true checked, false not checked, null not on the form. */
  plan10b51: boolean | null;
  issuer: { cik: string | null; name: string | null; symbol: string | null };
  owners: Form4Owner[];
  nonDerivative: Form4Row[];
  /**
   * Table I holdings with no transaction (nonDerivativeHolding): a line the filer owns and did not trade, e.g. a
   * direct holding beside a trust that traded. Needed for the full holding before a trade. Absent on documents parsed
   * before this field existed (they are read again).
   */
  holdings?: Array<{ security: string; ownedAfter: number | null; direct: "D" | "I" | null; nature: string | null }>;
  derivative: Form4DerivRow[];
  footnotes: Array<{ id: string; text: string }>;
  remarks: string | null;
}

function ad(n: XNode | null): "A" | "D" | null {
  const s = val(n)?.toUpperCase();
  return s === "A" || s === "D" ? s : null;
}
function di(n: XNode | null): "D" | "I" | null {
  const s = val(n)?.toUpperCase();
  return s === "D" || s === "I" ? s : null;
}

function row(t: XNode): Form4Row {
  const amounts = kid(t, "transactionAmounts");
  const price = num(kid(amounts, "transactionPricePerShare"));
  return {
    security: val(kid(t, "securityTitle")) ?? "",
    date: isoDate(val(kid(t, "transactionDate"))),
    code: (val(at(t, "transactionCoding", "transactionCode")) ?? "").toUpperCase(),
    swap: bool(at(t, "transactionCoding", "equitySwapInvolved")),
    shares: num(kid(amounts, "transactionShares")),
    // Missing or zero: unknown (grants, gifts and withholding are often filed at $0). Never a $0 trade.
    price: price != null && price > 0 ? price : null,
    acqDisp: ad(kid(amounts, "transactionAcquiredDisposedCode")),
    ownedAfter: num(at(t, "postTransactionAmounts", "sharesOwnedFollowingTransaction")),
    direct: di(at(t, "ownershipNature", "directOrIndirectOwnership")),
    nature: val(at(t, "ownershipNature", "natureOfOwnership")),
    footnoteIds: footnoteIds(t),
  };
}

/** Parse one ownership document (Form 4 or 4/A). Throws when the text is not one. */
export function parseForm4(xml: string): Form4Doc {
  const doc = kid(parseXml(xml), "ownershipDocument");
  if (!doc) throw new Error("not an ownership document");
  const documentType = (val(kid(doc, "documentType")) ?? "").toUpperCase();
  if (documentType !== "4" && documentType !== "4/A") throw new Error(`document type ${documentType || "missing"}, not Form 4`);
  const owners: Form4Owner[] = kids(doc, "reportingOwner").map((o) => {
    const rel = kid(o, "reportingOwnerRelationship");
    return {
      cik: val(at(o, "reportingOwnerId", "rptOwnerCik")),
      name: val(at(o, "reportingOwnerId", "rptOwnerName")) ?? "name not given",
      isDirector: bool(kid(rel, "isDirector")) === true,
      isOfficer: bool(kid(rel, "isOfficer")) === true,
      isTenPct: bool(kid(rel, "isTenPercentOwner")) === true,
      isOther: bool(kid(rel, "isOther")) === true,
      officerTitle: val(kid(rel, "officerTitle")),
      otherText: val(kid(rel, "otherText")),
    };
  });
  if (!owners.length) throw new Error("no reporting owner");
  const nonDerivative = kids(kid(doc, "nonDerivativeTable"), "nonDerivativeTransaction").map(row);
  const holdings = kids(kid(doc, "nonDerivativeTable"), "nonDerivativeHolding").map((h) => ({
    security: val(kid(h, "securityTitle")) ?? "",
    ownedAfter: num(at(h, "postTransactionAmounts", "sharesOwnedFollowingTransaction")),
    direct: di(at(h, "ownershipNature", "directOrIndirectOwnership")),
    nature: val(at(h, "ownershipNature", "natureOfOwnership")),
  }));
  const derivative: Form4DerivRow[] = kids(kid(doc, "derivativeTable"), "derivativeTransaction").map((t) => ({
    ...row(t),
    exercisePrice: num(kid(t, "conversionOrExercisePrice")),
    underlying: val(at(t, "underlyingSecurity", "underlyingSecurityTitle")),
    underlyingShares: num(at(t, "underlyingSecurity", "underlyingSecurityShares")),
  }));
  return {
    schemaVersion: val(kid(doc, "schemaVersion")),
    documentType,
    periodOfReport: isoDate(val(kid(doc, "periodOfReport"))),
    dateOfOriginalSubmission: isoDate(val(kid(doc, "dateOfOriginalSubmission"))),
    plan10b51: kid(doc, "aff10b5One") ? bool(kid(doc, "aff10b5One")) : null,
    issuer: { cik: val(at(doc, "issuer", "issuerCik")), name: val(at(doc, "issuer", "issuerName")), symbol: val(at(doc, "issuer", "issuerTradingSymbol")) },
    owners,
    nonDerivative,
    holdings,
    derivative,
    footnotes: kids(kid(doc, "footnotes"), "footnote").map((f) => ({ id: f.attrs.id ?? "", text: (f.text + f.children.map((c) => c.text).join(" ")).replace(/\s+/g, " ").trim() })),
    remarks: val(kid(doc, "remarks")),
  };
}

export function ownerRole(o: Form4Owner): string {
  const parts: string[] = [];
  if (o.isDirector) parts.push("Director");
  if (o.isOfficer) parts.push(o.officerTitle || "Officer");
  if (o.isTenPct) parts.push("10% owner");
  if (o.isOther) parts.push(o.otherText || "Other");
  return parts.join(" · ") || "Relationship not stated";
}

// ── Submissions JSON ───────────────────────────────────────────────────────

export interface Form4Entry {
  accession: string; form: "4" | "4/A"; filedDate: string; reportDate: string | null; primaryDocument: string;
  /** SEC acceptance time (acceptanceDateTime), Eastern wall clock; null or absent when the list does not give it. */
  acceptedAt?: string | null;
}
export interface SubmissionsDigest {
  cik: string;
  name: string;
  entityType: string | null;
  /** Forms other than Form 4 seen in the list, by kind (for "not a filer"). */
  periodic: boolean;
  fundForms: boolean;
  foreignForms: boolean;
  form4: Form4Entry[];
  /** The oldest filing date the list read so far covers; null when it covers the issuer's whole history. */
  coveredFrom: string | null;
  /** SEC's older submissions files (each about 1,000 filings), read only as far back as a window needs. */
  olderFiles?: OlderFile[];
  /** The older files already merged in. */
  olderRead?: string[];
  /** Form 4 entries dropped because their accession or document name was not in SEC's form. */
  dropped?: number;
}
export interface OlderFile { name: string; from: string | null; to: string | null }

// What SEC values may look like before they go into a URL (anything else in a reply is dropped).
export const CIK_RE = /^\d{1,10}$/;
export const ACCESSION_RE = /^\d{10}-\d{2}-\d{6}$/;
export const DOC_RE = /^[\w.-]+(\/[\w.-]+)?$/;
export function validCik(v: unknown): string | null {
  const s = String(v ?? "").trim();
  return CIK_RE.test(s) ? s.padStart(10, "0") : null;
}
export function validEntry(accession: unknown, doc: unknown): boolean {
  const a = String(accession ?? ""), d = String(doc ?? "");
  return ACCESSION_RE.test(a) && DOC_RE.test(d) && !d.includes("..");
}

interface FilingArrays { accessionNumber?: string[]; filingDate?: string[]; reportDate?: string[]; acceptanceDateTime?: string[]; form?: string[]; primaryDocument?: string[] }

/** Form 4 and 4/A entries out of one block of the submissions arrays ("filings.recent" or an older file). */
export function form4Entries(block: FilingArrays): { entries: Form4Entry[]; forms: string[]; oldest: string | null; dropped: number } {
  const acc = block.accessionNumber ?? [], dates = block.filingDate ?? [], forms = block.form ?? [], docs = block.primaryDocument ?? [], rep = block.reportDate ?? [], accepted = block.acceptanceDateTime ?? [];
  const entries: Form4Entry[] = [];
  let oldest: string | null = null;
  let dropped = 0;
  for (let i = 0; i < acc.length; i++) {
    const d = isoDate(dates[i] ?? null);
    if (d && (!oldest || d < oldest)) oldest = d;
    const f = String(forms[i] ?? "").toUpperCase();
    if (f !== "4" && f !== "4/A") continue;
    // An accession or document name that is not in SEC's own form never reaches a URL.
    if (!d || !validEntry(acc[i], docs[i])) { dropped++; continue; }
    entries.push({ accession: acc[i], form: f, filedDate: d, reportDate: isoDate(rep[i] ?? null), primaryDocument: docs[i], acceptedAt: parseAcceptance(accepted[i]) });
  }
  return { entries, forms: forms.map((f) => String(f).toUpperCase()), oldest, dropped };
}

const PERIODIC = /^(10-K|10-Q|10-KT|10-QT|8-K|DEF 14A|S-1|S-3|S-4)(\/A)?$/;
const FUND = /^(N-|485|497|24F-2|NPORT|N-CSR|N-PX)/;
const FOREIGN = /^(20-F|40-F|6-K)(\/A)?$/;

export function digestSubmissions(j: any): { digest: SubmissionsDigest; olderFiles: OlderFile[] } {
  if (!j || typeof j !== "object" || !j.filings || !j.filings.recent) throw new Error("submissions reply has no filings list");
  const cik = validCik(j.cik);
  if (!cik) throw new Error("submissions reply has a CIK that is not a number of up to 10 digits");
  const recent = form4Entries(j.filings.recent);
  const olderFiles: OlderFile[] = (Array.isArray(j.filings.files) ? j.filings.files : []).map((f: any) => ({ name: String(f?.name ?? ""), from: isoDate(f?.filingFrom ?? null), to: isoDate(f?.filingTo ?? null) })).filter((f: { name: string }) => /^CIK\d{10}-submissions-\d+\.json$/.test(f.name));
  const digest: SubmissionsDigest = {
    cik,
    name: String(j.name ?? "name not given"),
    entityType: j.entityType ? String(j.entityType) : null,
    periodic: recent.forms.some((f) => PERIODIC.test(f)),
    fundForms: recent.forms.some((f) => FUND.test(f)),
    foreignForms: recent.forms.some((f) => FOREIGN.test(f)),
    form4: recent.entries,
    coveredFrom: olderFiles.length ? recent.oldest : null,
    olderFiles,
    dropped: recent.dropped,
  };
  return { digest, olderFiles };
}

/** Add an older submissions file (the same arrays at its top level) to a digest; `name` marks that file as read. */
export function mergeOlder(d: SubmissionsDigest, older: any, name?: string): SubmissionsDigest {
  const o = form4Entries(older ?? {});
  const seen = new Set(d.form4.map((e) => e.accession));
  const olderRead = name ? [...new Set([...(d.olderRead ?? []), name])] : d.olderRead ?? [];
  const allRead = (d.olderFiles ?? []).every((f) => olderRead.includes(f.name));
  const earliest = o.oldest && d.coveredFrom && o.oldest < d.coveredFrom ? o.oldest : d.coveredFrom;
  return { ...d, form4: [...d.form4, ...o.entries.filter((e) => !seen.has(e.accession))], olderRead, coveredFrom: allRead ? null : earliest, dropped: (d.dropped ?? 0) + o.dropped };
}

/** True when the list read so far holds every Form 4 filed from `from` on: nothing unread could hold one. */
export function listCovers(d: SubmissionsDigest, from: string): boolean {
  if (d.coveredFrom == null || d.coveredFrom <= from) return true;
  const read = new Set(d.olderRead ?? []);
  return !(d.olderFiles ?? []).some((f) => !read.has(f.name) && (!f.to || f.to >= from));
}

/** Why an issuer with no Form 4 in the list is not a Form 4 filer at all; null when it files periodic reports. */
export function notFilerReason(d: SubmissionsDigest): string | null {
  if (d.form4.length) return null;
  if (d.fundForms && !d.periodic) return `${d.name} files fund reports (N-CSR, N-PORT, 485), not Form 4: an ETF or a fund has no Section 16 insiders filing here`;
  if (d.foreignForms && !d.periodic) return `${d.name} files 20-F, 40-F or 6-K: a foreign private issuer, whose insiders are not required to file Form 4`;
  return null;
}

// ── URLs ───────────────────────────────────────────────────────────────────

/** The raw XML name: EDGAR lists Form 4 by its rendered view ("xslF345X05/form4.xml"); the XML is the same name without the stylesheet folder. */
export function rawXmlName(primaryDocument: string): string {
  return primaryDocument.replace(/^xsl[^/]*\//i, "");
}
export function filingFolder(cik: string, accession: string): string {
  if (!CIK_RE.test(cik) || !ACCESSION_RE.test(accession)) throw new Error("not a SEC CIK and accession");
  return `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accession.replace(/-/g, "")}`;
}
export function xmlUrl(cik: string, e: Pick<Form4Entry, "accession" | "primaryDocument">): string {
  if (!validEntry(e.accession, e.primaryDocument)) throw new Error("not a SEC document name");
  return `${filingFolder(cik, e.accession)}/${rawXmlName(e.primaryDocument)}`;
}
/** The link a reader opens: the SEC's rendered form when the list names one, else the filing index. */
export function humanUrl(cik: string, e: Pick<Form4Entry, "accession" | "primaryDocument">): string {
  if (!validEntry(e.accession, e.primaryDocument)) throw new Error("not a SEC document name");
  return /^xsl/i.test(e.primaryDocument) ? `${filingFolder(cik, e.accession)}/${e.primaryDocument}` : `${filingFolder(cik, e.accession)}/${e.accession}-index.htm`;
}

// ── Filings to rows ────────────────────────────────────────────────────────

const secKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Shares of one security the filer owns after everything in the filing, over every ownership line in Table I: each
 * traded line (direct, or indirect by its nature) counts its last row's owned-after, and every holding-only row counts
 * as its own line (two separate "By Trust" holdings are two lines, summed). Null when any line does not state it, or
 * the document's holding lines were not read: then the full holding is not known and no % of holdings is said.
 */
export function filingHoldingAfter(doc: Pick<Form4Doc, "holdings" | "nonDerivative">, security: string): number | null {
  if (!Array.isArray(doc.holdings)) return null;
  const want = secKey(security);
  let total = 0, any = false;
  for (const h of doc.holdings) {
    if (secKey(h.security) !== want) continue;
    if (h.ownedAfter == null || !Number.isFinite(h.ownedAfter)) return null;
    total += h.ownedAfter; any = true;
  }
  // Transaction rows in filing order: the last row of a line wins.
  const lines = new Map<string, number | null>();
  const line = (direct: string | null, nature: string | null) => `${direct ?? "?"}|${(nature ?? "").toLowerCase().trim()}`;
  for (const r of doc.nonDerivative) if (secKey(r.security) === want) lines.set(line(r.direct, r.nature), r.ownedAfter);
  for (const v of lines.values()) { if (v == null || !Number.isFinite(v)) return null; total += v; any = true; }
  return any ? total : null;
}

/**
 * The full holding after each Table I transaction row (by index): the filing-end total of that row's security minus
 * the signed shares of every later row of the same security (acquired +, disposed -). A filing that reports trades on
 * several days then gives each day its own holding. Null for a row when the total is not known or a later row of that
 * security states no shares or no acquired/disposed code.
 */
export function rowHoldingsAfter(doc: Pick<Form4Doc, "holdings" | "nonDerivative">): Array<number | null> {
  const rows = doc.nonDerivative;
  const end = new Map<string, number | null>();
  return rows.map((r, i) => {
    const k = secKey(r.security);
    if (!end.has(k)) end.set(k, filingHoldingAfter(doc, r.security));
    const total = end.get(k);
    if (total == null) return null;
    let later = 0;
    for (let j = i + 1; j < rows.length; j++) {
      const x = rows[j];
      if (secKey(x.security) !== k) continue;
      if (x.shares == null || !Number.isFinite(x.shares) || (x.acqDisp !== "A" && x.acqDisp !== "D")) return null;
      later += x.acqDisp === "A" ? x.shares : -x.shares;
    }
    return total - later;
  });
}

export interface ParsedFiling { entry: Form4Entry; doc: Form4Doc }

/**
 * Amendments: a 4/A replaces the filing it amends. The candidates are the Form 4s (and earlier 4/As of them) with a
 * reporting owner in common, filed on the 4/A's date of original submission and not already replaced; when the 4/A
 * gives no such date, those for the same period of report. One candidate: it is the original. More than one: the one
 * whose period of report is the 4/A's; if that still is not exactly one, no filing is replaced and the amendment is
 * reported as "original not identified" (its candidates counted). Returns accession -> the 4/A that replaces it.
 */
export function resolveAmendments(filings: ParsedFiling[]): { replacedBy: Map<string, string>; amendments: Array<{ amendment: ParsedFiling; original: ParsedFiling | null; candidates: number }> } {
  const byDate = [...filings].sort((a, b) => (a.entry.filedDate < b.entry.filedDate ? -1 : a.entry.filedDate > b.entry.filedDate ? 1 : a.entry.accession < b.entry.accession ? -1 : 1));
  const replacedBy = new Map<string, string>();
  const amendments: Array<{ amendment: ParsedFiling; original: ParsedFiling | null; candidates: number }> = [];
  const owners = (f: ParsedFiling) => new Set(f.doc.owners.map((o) => o.cik ?? o.name));
  for (const a of byDate) {
    if (a.doc.documentType !== "4/A") continue;
    const ao = owners(a);
    const want = a.doc.dateOfOriginalSubmission;
    const samePeriod = (o: ParsedFiling) => o.doc.periodOfReport === a.doc.periodOfReport;
    const cands = byDate.filter((o) => o !== a && o.entry.filedDate <= a.entry.filedDate && !replacedBy.has(o.entry.accession)
      && [...owners(o)].some((x) => ao.has(x))
      && (o.doc.documentType === "4" ? (want ? o.entry.filedDate === want : samePeriod(o))
        : (want ? o.doc.dateOfOriginalSubmission === want : samePeriod(o))));
    const narrowed = cands.length > 1 ? cands.filter(samePeriod) : cands;
    const original = narrowed.length === 1 ? narrowed[0] : null;
    if (original) replacedBy.set(original.entry.accession, a.entry.accession);
    amendments.push({ amendment: a, original, candidates: cands.length });
  }
  return { replacedBy, amendments };
}

/** The response's rows, totals and notes from parsed filings in a window (trade dates from windowStart). */
export function buildRows(cik: string, filings: ParsedFiling[], windowStart: string): Pick<InsiderResponse, "trades" | "derivatives" | "footnotes" | "amendments" | "totals" | "tradeTotals" | "byCode" | "plan" | "lastFiled"> {
  const { replacedBy, amendments } = resolveAmendments(filings);
  const live = filings.filter((f) => !replacedBy.has(f.entry.accession));
  const amendOf = new Map(amendments.map((x) => [x.amendment.entry.accession, x]));
  const trades: InsiderTrade[] = [];
  const derivatives: InsiderDerivative[] = [];
  const footnotes: InsiderFootnote[] = [];
  for (const f of live) {
    const url = humanUrl(cik, f.entry);
    const owner = f.doc.owners.map((o) => o.name).join("; ");
    const role = [...new Set(f.doc.owners.map(ownerRole))].join("; ");
    const tenPct = f.doc.owners.some((o) => o.isTenPct);
    const isDirector = f.doc.owners.some((o) => o.isDirector);
    const isOfficer = f.doc.owners.some((o) => o.isOfficer);
    const am = amendOf.get(f.entry.accession);
    const amends = f.doc.documentType === "4/A" ? { accession: am?.original?.entry.accession ?? null, filedDate: am?.original?.entry.filedDate ?? f.doc.dateOfOriginalSubmission } : null;
    let used = false;
    const heldAfter = rowHoldingsAfter(f.doc);
    f.doc.nonDerivative.forEach((r, i) => {
      const date = r.date ?? f.doc.periodOfReport;
      if (!date || date < windowStart) return;
      used = true;
      trades.push({
        key: `${f.entry.accession}#${i}`, accession: f.entry.accession, formType: f.doc.documentType as "4" | "4/A", amends,
        filedDate: f.entry.filedDate, acceptedAt: f.entry.acceptedAt ?? null, tradeDate: date, owner, ownerCik: f.doc.owners[0]?.cik ?? null, role, tenPct, isDirector, isOfficer, holdingAfter: heldAfter[i],
        security: r.security, code: r.code, codeLabel: codeLabel(r.code), acqDisp: r.acqDisp,
        shares: r.shares, price: r.price, value: tradeValue(r.shares, r.price), ownedAfter: r.ownedAfter,
        direct: r.direct, nature: r.nature, plan10b51: f.doc.plan10b51, footnoteIds: r.footnoteIds, url,
      });
    });
    f.doc.derivative.forEach((r, i) => {
      // No transaction date and no period of report: the filing date stands in, so the row still keeps to the window.
      const date = r.date ?? f.doc.periodOfReport ?? f.entry.filedDate;
      if (date < windowStart) return;
      used = true;
      derivatives.push({
        key: `${f.entry.accession}#d${i}`, accession: f.entry.accession, filedDate: f.entry.filedDate, tradeDate: date ?? null,
        owner, role, code: r.code, codeLabel: codeLabel(r.code), acqDisp: r.acqDisp,
        underlyingShares: r.underlyingShares ?? r.shares, underlying: r.underlying, exercisePrice: r.exercisePrice, url,
      });
    });
    if (used) for (const n of f.doc.footnotes) footnotes.push({ accession: f.entry.accession, filedDate: f.entry.filedDate, id: n.id, text: n.text });
  }
  const amendList: InsiderAmendment[] = amendments.map(({ amendment: a, original: o, candidates }) => ({
    accession: a.entry.accession, filedDate: a.entry.filedDate, owner: a.doc.owners.map((x) => x.name).join("; "),
    replaces: o?.entry.accession ?? null, replacesFiled: o?.entry.filedDate ?? a.doc.dateOfOriginalSubmission, originalInWindow: !!o,
    unidentified: !o && candidates > 1 ? candidates : 0,
  }));
  const lastFiled = filings.reduce<string | null>((m, f) => (!m || f.entry.filedDate > m ? f.entry.filedDate : m), null);
  return {
    trades: sortRows(trades), derivatives, footnotes, amendments: amendList,
    totals: { P: totalsFor(trades, "P"), S: totalsFor(trades, "S") }, tradeTotals: { P: tradeTotalsFor(trades, "P"), S: tradeTotalsFor(trades, "S") }, byCode: countByCode(trades), plan: planShare(trades), lastFiled,
  };
}
