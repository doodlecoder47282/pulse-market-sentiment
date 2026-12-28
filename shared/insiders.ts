// Insider filings (SEC Form 4) for the Chart tab (owner, 2026-12-12: "make an insider buy and sell tracker for chart
// tab. So any stock we look up, it's going to be able to show when insiders were buying and selling and with the most
// accurate data"). Source: SEC EDGAR Form 4 and 4/A, approved by the owner on 2026-12-12 for insider filings only
// (AGENTS.md); every other equity and option figure stays Schwab only.
//
// This module is the shared, pure side: the response shape the server sends, the SEC's own word for each
// transaction code, the totals with their n, and the compact text the card, its Details and its "Copy for AI" text
// show. Words: "Purchase" (code P) and "Sale" (code S) are the SEC's code words and the one approved exception to the
// house rule; no other text here uses the words the house rule keeps out. Nothing here is advice.
//
// States are kept apart and never folded into each other:
//   not_connected  the SEC contact (SEC_USER_AGENT) is not set, so the server never called SEC
//   not_read       a request failed (the reason is kept)
//   none           SEC answered and no Form 4 was filed in the window (a real empty)
//   not_filer      the symbol is not a US issuer that files Form 4 (an ETF, an index, a fund, a foreign issuer, crypto)
//   partial        some filings in the window could not be read (with the count)
//   ok             every filing in the window was read
//   reading        the read is still running (the page asks again)
import { fullDate } from "./fullDate";
import type { NotableRead } from "./insiderNotable";
import type { InsiderSummaryView } from "./insiderSummary";

export type InsiderState = "ok" | "partial" | "none" | "not_filer" | "not_read" | "not_connected" | "reading";

export const INSIDER_NOT_CONNECTED = "SEC contact not set; insider filings not read";
/** Why the declared SEC contact cannot be used, and the variable that holds it (null when none is set). Never its value. */
export interface SecContactGap { kind: "not_set" | "no_email" | "bad_form"; variable: string | null }
/** What is missing, in one plain clause. */
export function secContactMissing(g: SecContactGap): string {
  return g.kind === "no_email" ? `the SEC contact (${g.variable}) is set, but it has no email address`
    : g.kind === "bad_form" ? `the SEC contact (${g.variable}) is set, but it is over 200 characters or on more than one line`
      : "no SEC contact is set on the server (neither SEC_USER_AGENT nor BATCAVE_SEC_USER_AGENT)";
}
/** The card's face line for it. */
export function insiderNotConnected(g?: SecContactGap | null): string {
  return g?.kind === "no_email" ? "SEC contact has no email address; insider filings not read"
    : g?.kind === "bad_form" ? "SEC contact is not usable as written; insider filings not read" : INSIDER_NOT_CONNECTED;
}

/** The SEC's own words for each Form 4 transaction code (Form 4 General Instructions, item 8). */
export const CODE_LABELS: Record<string, string> = {
  P: "Purchase",
  S: "Sale",
  V: "Reported early (voluntary)",
  A: "Grant or award",
  D: "Disposition to the issuer",
  F: "Tax or exercise-price withholding",
  I: "Discretionary transaction",
  M: "Option exercise or conversion",
  C: "Conversion of derivative",
  E: "Expiration of short derivative",
  H: "Expiration of long derivative",
  O: "Out-of-the-money exercise",
  X: "In-the-money or at-the-money exercise",
  G: "Gift",
  L: "Small acquisition",
  W: "Inheritance or descent",
  Z: "Voting trust deposit or withdrawal",
  J: "Other (see footnote)",
  K: "Equity swap",
  U: "Tender in a change of control",
};

export function codeLabel(code: string | null | undefined): string {
  const c = String(code ?? "").trim().toUpperCase();
  return CODE_LABELS[c] ?? (c ? `Code ${c}` : "Code not given");
}

/** One non-derivative transaction row, as filed (after amendments are applied). */
export interface InsiderTrade {
  /** accession + row index, stable. */
  key: string;
  accession: string;
  formType: "4" | "4/A";
  /** When the 4/A replaced an original: that original's accession and filing date. */
  amends: { accession: string | null; filedDate: string | null } | null;
  filedDate: string;
  /** SEC acceptance time of the filing (Eastern wall clock "YYYY-MM-DDTHH:MM:SS", shared/insiderNotable.ts parseAcceptance); not the trade time. */
  acceptedAt?: string | null;
  tradeDate: string;
  owner: string;
  ownerCik: string | null;
  role: string;
  /** True when one of the reporting owners is a 10% owner. */
  tenPct: boolean;
  /** The filing's relationship flags (reportingOwnerRelationship): any reporting owner a director, an officer. */
  isDirector?: boolean;
  isOfficer?: boolean;
  /** Shares of this security owned after this row, over every ownership line in Table I (the filing-end total less later rows); null when not known. */
  holdingAfter?: number | null;
  security: string;
  code: string;
  codeLabel: string;
  /** "A" acquired, "D" disposed. */
  acqDisp: "A" | "D" | null;
  shares: number | null;
  /** Price per share; null when missing or zero (grants, gifts): the value is then n/a, never 0. */
  price: number | null;
  value: number | null;
  ownedAfter: number | null;
  direct: "D" | "I" | null;
  nature: string | null;
  /** The filing's Rule 10b5-1 checkbox: true checked, false not checked, null not on the form. */
  plan10b51: boolean | null;
  footnoteIds: string[];
  url: string;
}

/** A derivative row (options, units), summarised. */
export interface InsiderDerivative {
  key: string;
  accession: string;
  filedDate: string;
  tradeDate: string | null;
  owner: string;
  role: string;
  code: string;
  codeLabel: string;
  acqDisp: "A" | "D" | null;
  /** Shares of the underlying. */
  underlyingShares: number | null;
  underlying: string | null;
  exercisePrice: number | null;
  url: string;
}

export interface InsiderFootnote { accession: string; filedDate: string; id: string; text: string }

export interface InsiderAmendment {
  accession: string; filedDate: string; owner: string; replaces: string | null; replacesFiled: string | null; originalInWindow: boolean;
  /** More than one filing could be the original (same owner, same day, no single matching period): none was replaced. */
  unidentified?: number;
}

export interface InsiderTotals {
  /** Rows with this code. */
  count: number;
  /** Shares over rows that state shares. */
  shares: number;
  /** Dollar value over rows with a price; null when no row has one (n/a, never 0). */
  value: number | null;
  /** Rows the dollar value rests on (rows with both shares and a price). */
  n: number;
  /** Rows without a price. */
  unpriced: number;
}

export interface InsiderPlanShare {
  /** Sale rows (code S). */
  sales: number;
  /** On filings with the Rule 10b5-1 box checked. */
  checked: number;
  /** On filings with the box present and not checked. */
  unchecked: number;
  /** On filings without the box (filed before the form had it). */
  notStated: number;
}

export interface InsiderResponse {
  symbol: string;
  state: InsiderState;
  /** Why, for not_read, not_filer, partial, not_connected. */
  reason: string | null;
  /** For not_connected: what is wrong with the SEC contact. Absent on an older reply. */
  contactGap?: SecContactGap;
  months: 12 | 24;
  /** First trade date in the window (Eastern), "YYYY-MM-DD". */
  windowStart: string;
  issuer: { cik: string; name: string } | null;
  /** When the filings list was read from SEC (epoch ms); null when nothing was read. */
  readAtMs: number | null;
  filingsInWindow: number;
  filingsRead: number;
  failed: Array<{ accession: string; reason: string }>;
  trades: InsiderTrade[];
  derivatives: InsiderDerivative[];
  footnotes: InsiderFootnote[];
  amendments: InsiderAmendment[];
  totals: { P: InsiderTotals; S: InsiderTotals };
  /**
   * The same in trades, the face's unit (one filing's rows with the same code and trade date are one trade: a sale
   * filled at six prices is one sale): count = trades, n = trades with a price. Rows stay in Details.
   */
  tradeTotals?: { P: InsiderTotals; S: InsiderTotals };
  /** Rows per code, every code in the window. */
  byCode: Record<string, number>;
  plan: InsiderPlanShare;
  lastFiled: string | null;
  /** Demo edition: written fixtures, not real filings. */
  sample?: boolean;
  progress?: { done: number; total: number } | null;
  /** The newest filings read when the window held more than the read cap; `from` is the first trade date they cover in full. */
  capped?: { read: number; total: number; from: string } | null;
  /**
   * The rows cover trades from `from` only (later than the window's start): the read was capped, or an older SEC list
   * could not be read. The headline then opens "Since <date>:" and the totals are for that span.
   */
  coverage?: { from: string; note: string } | null;
  /** Notable trades under the hand-set rule set (shared/insiderNotable.ts), for ok and partial reads. */
  notable?: NotableRead | null;
  /** The fact summary and the AI summary state (shared/insiderSummary.ts), for ok and partial reads. */
  summary?: InsiderSummaryView | null;
}

/** A trade's dollar value: shares x price, or null (n/a) when either is missing or the price is zero. */
export function tradeValue(shares: number | null | undefined, price: number | null | undefined): number | null {
  if (shares == null || price == null || !Number.isFinite(shares) || !Number.isFinite(price) || price <= 0 || shares <= 0) return null;
  return shares * price;
}

/** Totals in trades: one filing's rows with the same code and trade date are one trade; n = trades with a price. */
export function tradeTotalsFor(trades: InsiderTrade[], code: "P" | "S"): InsiderTotals {
  const by = new Map<string, InsiderTrade[]>();
  for (const t of trades) if (t.code === code) { const k = `${t.accession}|${t.tradeDate}`; by.set(k, [...(by.get(k) ?? []), t]); }
  let shares = 0, value = 0, n = 0, unpriced = 0;
  for (const rows of by.values()) {
    for (const t of rows) if (t.shares != null && Number.isFinite(t.shares)) shares += t.shares;
    const priced = rows.filter((t) => t.value != null);
    if (priced.length) { value += priced.reduce((s, t) => s + (t.value as number), 0); n++; } else unpriced++;
  }
  return { count: by.size, shares, value: n > 0 ? value : null, n, unpriced };
}

export function totalsFor(trades: InsiderTrade[], code: "P" | "S"): InsiderTotals {
  const rows = trades.filter((t) => t.code === code);
  let shares = 0, value = 0, n = 0, unpriced = 0;
  for (const t of rows) {
    if (t.shares != null && Number.isFinite(t.shares)) shares += t.shares;
    if (t.value != null) { value += t.value; n++; } else unpriced++;
  }
  return { count: rows.length, shares, value: n > 0 ? value : null, n, unpriced };
}

export function planShare(trades: InsiderTrade[]): InsiderPlanShare {
  const sales = trades.filter((t) => t.code === "S");
  return {
    sales: sales.length,
    checked: sales.filter((t) => t.plan10b51 === true).length,
    unchecked: sales.filter((t) => t.plan10b51 === false).length,
    notStated: sales.filter((t) => t.plan10b51 == null).length,
  };
}

export function countByCode(trades: InsiderTrade[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of trades) out[t.code] = (out[t.code] ?? 0) + 1;
  return out;
}

/** Rows in the order the table lists them: largest dollar value first, rows with no value (n/a) last, newest first. */
export function sortRows(trades: InsiderTrade[]): InsiderTrade[] {
  return [...trades].sort((a, b) => {
    if (a.value != null && b.value != null && a.value !== b.value) return b.value - a.value;
    if ((a.value == null) !== (b.value == null)) return a.value == null ? 1 : -1;
    if (a.tradeDate !== b.tradeDate) return a.tradeDate < b.tradeDate ? 1 : -1;
    return a.key < b.key ? -1 : 1;
  });
}

// ── Number formats ─────────────────────────────────────────────────────────

/** "$48.6M", "$1.2B", "$820K", "$12.5K", "$540"; "n/a" for an unknown value (never $0). */
export function compactUsd(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "n/a";
  const a = Math.abs(v);
  const s = v < 0 ? "-" : "";
  if (a >= 1e9) return `${s}$${(a / 1e9).toFixed(a >= 1e10 ? 0 : 1)}B`;
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(a >= 1e8 ? 0 : 1)}M`;
  if (a >= 1e5) return `${s}$${Math.round(a / 1e3)}K`;
  if (a >= 1e3) return `${s}$${(a / 1e3).toFixed(1)}K`;
  return `${s}$${Math.round(a)}`;
}

/** "$1,234,567"; "n/a" for an unknown value. */
export function fullUsd(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "n/a";
  return `$${Math.round(v).toLocaleString("en-US")}`;
}

export function fmtShares(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "n/a";
  return (Math.round(v * 1000) / 1000).toLocaleString("en-US", { maximumFractionDigits: 3 });
}

export function fmtPrice(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v) || v <= 0) return "n/a";
  return `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: v < 1 ? 4 : 2 })}`;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function totalText(t: InsiderTotals, one: string, many: string): string {
  return `${plural(t.count, one, many)} (${t.value != null ? compactUsd(t.value) : "value n/a"}, n=${t.n})`;
}

// ── The card's text ────────────────────────────────────────────────────────

/**
 * The headline read, in trades (the Notable line's unit): "Last 12 months: 3 purchases ($1.2M, n=3) · 14 sales
 * ($48.6M, n=14)". The last filing date is in Details. Without trade totals (an older reply) the row totals stand in.
 */
export function insiderHeadline(r: Pick<InsiderResponse, "symbol" | "state" | "reason" | "months" | "totals" | "lastFiled" | "progress"> & { coverage?: InsiderResponse["coverage"]; tradeTotals?: InsiderResponse["tradeTotals"]; contactGap?: InsiderResponse["contactGap"] }): string {
  switch (r.state) {
    case "not_connected": return insiderNotConnected(r.contactGap);
    case "not_filer": return `${r.symbol}: not a US filer, so no insider filings${r.reason ? ` (${shortNotFiler(r.reason)})` : ""}`;
    case "not_read": return `Insider filings not read${r.reason ? `: ${shortReason(r.reason)}` : ""}`;
    case "reading": return r.progress && r.progress.total > 0 ? `Reading SEC filings: ${r.progress.done} of ${r.progress.total}` : "Reading SEC filings";
    case "none": return `Last ${r.months} months: no Form 4 filings`;
    default: {
      // A read that does not cover the whole window says how far back it does cover, never "Last 12 months".
      const span = r.coverage ? `Since ${fullDate(r.coverage.from)}` : `Last ${r.months} months`;
      const t = r.tradeTotals ?? r.totals;
      return `${span}: ${totalText(t.P, "purchase", "purchases")} · ${totalText(t.S, "sale", "sales")}`;
    }
  }
}

/** A failure reason short enough for the card face (the full one is in Details). */
export function shortReason(reason: string): string {
  const s = reason.replace(/\s+/g, " ").trim();
  const m = /HTTP (\d{3})/.exec(s);
  if (m) return `SEC answered HTTP ${m[1]}`;
  if (/timed? ?out|timeout|aborted/i.test(s)) return "SEC request timed out";
  if (/fetch failed|ENOTFOUND|ECONNREFUSED|ECONNRESET|network/i.test(s)) return "sec.gov not reachable";
  const words = s.split(" ");
  return words.length > 6 ? `${words.slice(0, 6).join(" ")}…` : s;
}

function shortNotFiler(reason: string): string {
  if (/\bETF\b|exchange-traded/i.test(reason)) return "an ETF";
  if (/index/i.test(reason)) return "an index";
  if (/crypto/i.test(reason)) return "crypto";
  if (/fund/i.test(reason)) return "a fund";
  if (/foreign|20-F|40-F/i.test(reason)) return "a foreign issuer";
  if (/company list/i.test(reason)) return "not in the SEC list";
  return "see Details";
}

/** The state chip. Every state its own words. */
export function insiderStateChip(r: Pick<InsiderResponse, "state" | "filingsInWindow" | "filingsRead" | "failed" | "capped"> & { coverage?: InsiderResponse["coverage"] }): { text: string; tone: "quiet" | "warn" } {
  switch (r.state) {
    case "ok": return r.capped ? { text: `newest ${r.capped.read} of ${r.capped.total} filings read`, tone: "warn" } : { text: `${plural(r.filingsRead, "filing", "filings")} read`, tone: "quiet" };
    case "partial": return r.failed.length ? { text: `partial: ${r.failed.length} of ${r.filingsInWindow} unparsed`, tone: "warn" } : { text: "partial: older list not read", tone: "warn" };
    case "none": return { text: "none in window", tone: "quiet" };
    case "not_filer": return { text: "not a filer", tone: "quiet" };
    case "not_read": return { text: "not read", tone: "warn" };
    case "not_connected": return { text: "not connected", tone: "warn" };
    case "reading": return { text: "reading", tone: "quiet" };
  }
}

/** The 10b5-1 share of sales: "10b5-1: 9 of 14 sales" (with "2 not stated" when some filings had no box). Null with no sales. */
export function planChip(p: InsiderPlanShare): string | null {
  if (!p.sales) return null;
  return `10b5-1: ${p.checked} of ${p.sales} ${p.sales === 1 ? "sale" : "sales"}${p.notStated ? ` · ${p.notStated} not stated` : ""}`;
}

const ROLE_SHORT: Array<[RegExp, string]> = [
  [/chief executive officer/i, "CEO"], [/chief financial officer/i, "CFO"], [/chief operating officer/i, "COO"],
  [/chief technology officer/i, "CTO"], [/general counsel/i, "GC"],
];
/** A role as filed, with the long officer titles shortened for the table. */
export function shortRole(role: string): string {
  let s = role;
  for (const [re, short] of ROLE_SHORT) s = s.replace(re, short);
  return s;
}

/** One row as a sentence (Details and the AI text). */
export function tradeLine(t: InsiderTrade): string {
  const owned = t.ownedAfter != null ? `, owned after ${fmtShares(t.ownedAfter)} (${t.direct === "I" ? `indirect${t.nature ? `: ${t.nature}` : ""}` : t.direct === "D" ? "direct" : "ownership not stated"})` : "";
  const plan = t.plan10b51 === true ? "10b5-1 box checked" : t.plan10b51 === false ? "10b5-1 box not checked" : "10b5-1 box not on the form";
  const amend = t.formType === "4/A" ? `, from Form 4/A${t.amends?.filedDate ? ` replacing the Form 4 filed ${fullDate(t.amends.filedDate)}` : ""}` : "";
  return `${t.codeLabel} (${t.code}): ${t.owner} (${t.role}), traded ${fullDate(t.tradeDate)}, filed ${fullDate(t.filedDate)}, ${fmtShares(t.shares)} shares ${t.acqDisp === "A" ? "acquired" : t.acqDisp === "D" ? "disposed" : ""} at ${fmtPrice(t.price)}, value ${fullUsd(t.value)}${owned}, ${plan}${amend}, ${t.url}`.replace(/ {2,}/g, " ");
}

function totalsLine(name: string, code: string, t: InsiderTotals): string {
  if (!t.count) return `${name} (code ${code}): none in the window.`;
  return `${name} (code ${code}): ${plural(t.count, "row", "rows")}, ${fmtShares(t.shares)} shares, ${fullUsd(t.value)} over ${plural(t.n, "row", "rows")} with a price (n=${t.n})${t.unpriced ? `; ${t.unpriced} without a price, value n/a` : ""}.`;
}

/** Everything the card's Details hold, as sentences (the same lines go into the Copy for AI text). */
export function insiderDetailLines(r: InsiderResponse): string[] {
  const out: string[] = [];
  out.push("Source: SEC EDGAR Form 4 and 4/A filings, read from sec.gov with a declared contact (SEC fair access). The owner approved this source on Dec 12, 2026 for insider filings only; prices and charts stay Schwab only.");
  if (r.sample) out.push("Sample edition: these rows come from written fixtures in the SEC's Form 4 format, with made-up names, dates moved to recent weeks. They are not real filings.");
  if (r.issuer) out.push(`Issuer: ${r.issuer.name} (CIK ${r.issuer.cik}).`);
  if (r.state === "not_connected") {
    const gap = r.contactGap ?? { kind: "not_set" as const, variable: null };
    out.push(`What is missing: ${secContactMissing(gap)}. The SEC asks every program that reads its filings to state a name and a contact email. Until this server has both, it sends no request to the SEC, so no filing here is read.`);
    out.push(`What the owner does: in Railway, open this app's Variables and set ${gap.variable ?? "SEC_USER_AGENT"} to a name and an email address on one line, for example "Batcave yourname@yourdomain". It is entered in Railway only, never here and never in a chat. The next read after that uses it.`);
  }
  if (r.reason && r.state !== "not_connected") out.push(`${r.state === "not_filer" ? "Why no filings" : r.state === "partial" ? "Why partial" : "Reason"}: ${r.reason}`);
  if (["ok", "partial", "none"].includes(r.state)) {
    out.push(`Window: trades dated ${fullDate(r.windowStart)} to today (Eastern), last ${r.months} months. Insiders have 2 business days to file, so each row shows the trade date and the filing date.`);
    if (r.coverage) out.push(`Coverage: the rows and totals cover trades dated ${fullDate(r.coverage.from)} to today only, not the whole window: ${r.coverage.note}.`);
    if (r.lastFiled) out.push(`Last filed: ${fullDate(r.lastFiled)}.`);
    out.push(totalsLine("Purchases", "P", r.totals.P));
    out.push(totalsLine("Sales", "S", r.totals.S));
    if (r.tradeTotals) out.push(`In trades, the card's unit (one filing's rows with the same code and trade date are one trade): ${plural(r.tradeTotals.P.count, "purchase", "purchases")} (${compactUsd(r.tradeTotals.P.value)}, n=${r.tradeTotals.P.n}) and ${plural(r.tradeTotals.S.count, "sale", "sales")} (${compactUsd(r.tradeTotals.S.value)}, n=${r.tradeTotals.S.n}), n being the trades with a price.`);
    const other = Object.entries(r.byCode).filter(([c]) => c !== "P" && c !== "S").sort((a, b) => b[1] - a[1]);
    if (other.length) out.push(`Other codes in the window: ${other.map(([c, n]) => `${codeLabel(c)} (${c}) ${plural(n, "row", "rows")}`).join("; ")}. These are not purchases or sales and are not in the totals.`);
    if (r.plan.sales) out.push(`Rule 10b5-1: ${r.plan.checked} of ${r.plan.sales} sales on filings with the box checked, ${r.plan.unchecked} not checked, ${r.plan.notStated} on filings without the box (not stated).`);
    out.push("Purchase and Sale are the SEC's words for codes P and S; the other codes are named by what they are. They describe what insiders filed, not advice.");
    out.push("Rows: largest dollar value first; rows without a price (grants, gifts, withholding at no stated price) last, value n/a.");
  }
  for (const a of r.amendments) {
    if (a.unidentified) { out.push(`Amendment: Form 4/A filed ${fullDate(a.filedDate)} (${a.accession}) for ${a.owner}: original not identified. ${a.unidentified} filings by the same owner${a.replacesFiled ? ` filed ${fullDate(a.replacesFiled)}` : ""} could be the one it amends and none matches its period of report alone, so none was replaced; the rows of all of them are counted.`); continue; }
    out.push(a.replaces
      ? `Amendment: Form 4/A filed ${fullDate(a.filedDate)} (${a.accession}) for ${a.owner} replaces the Form 4 filed ${a.replacesFiled ? fullDate(a.replacesFiled) : "earlier"} (${a.replaces}); only the amended rows are counted.`
      : `Amendment: Form 4/A filed ${fullDate(a.filedDate)} (${a.accession}) for ${a.owner}; the Form 4 it amends${a.replacesFiled ? ` (filed ${fullDate(a.replacesFiled)})` : ""} is not in this window, so its rows are counted as amended.`);
  }
  if (r.capped) out.push(`The window holds ${r.capped.total} Form 4 filings; the newest ${r.capped.read} were read, which cover every trade dated ${fullDate(r.capped.from)} or later.`);
  if (r.failed.length) out.push(`Not parsed (${r.failed.length} of ${r.filingsInWindow}): ${r.failed.slice(0, 8).map((f) => `${f.accession}: ${f.reason}`).join("; ")}${r.failed.length > 8 ? `; and ${r.failed.length - 8} more` : ""}.`);
  for (const d of r.derivatives.slice(0, 20)) {
    out.push(`Derivative row: ${d.owner} (${d.role}), ${d.codeLabel} (${d.code}), ${d.underlyingShares != null ? `${fmtShares(d.underlyingShares)} underlying shares` : "underlying shares not stated"}${d.underlying ? ` of ${d.underlying}` : ""}${d.exercisePrice != null ? `, exercise price ${fmtPrice(d.exercisePrice)}` : ""}${d.tradeDate ? `, ${fullDate(d.tradeDate)}` : ""}, filed ${fullDate(d.filedDate)}.`);
  }
  if (r.derivatives.length > 20) out.push(`And ${r.derivatives.length - 20} more derivative rows.`);
  for (const f of r.footnotes) out.push(`Footnote ${f.id}, filing ${f.accession} (filed ${fullDate(f.filedDate)}), in the filer's words: "${f.text}"`);
  return out;
}

/** Chart markers: one per owner, trade date and code (P or S), summed. */
export interface InsiderMarker {
  /** Trade date "YYYY-MM-DD". */
  date: string;
  code: "P" | "S";
  owner: string;
  role: string;
  shares: number;
  value: number | null;
  /** Weighted average price over priced rows; null when none. */
  price: number | null;
  filedDate: string;
  rows: number;
}

export function insiderMarkers(trades: InsiderTrade[]): InsiderMarker[] {
  const by = new Map<string, InsiderMarker & { pricedShares: number }>();
  for (const t of trades) {
    if (t.code !== "P" && t.code !== "S") continue;
    const k = `${t.tradeDate}|${t.code}|${t.owner}`;
    const m = by.get(k) ?? { date: t.tradeDate, code: t.code, owner: t.owner, role: t.role, shares: 0, value: null, price: null, filedDate: t.filedDate, rows: 0, pricedShares: 0 };
    m.rows++;
    m.shares += t.shares ?? 0;
    if (t.value != null && t.shares != null) { m.value = (m.value ?? 0) + t.value; m.pricedShares += t.shares; }
    if (t.filedDate > m.filedDate) m.filedDate = t.filedDate;
    by.set(k, m);
  }
  return [...by.values()].map(({ pricedShares, ...m }) => ({ ...m, price: m.value != null && pricedShares > 0 ? m.value / pricedShares : null })).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** Marker size from dollar value: 1 (small or n/a) to 3 (about $50M and up), on a log scale. */
export function markerSize(value: number | null): number {
  if (value == null || value <= 0) return 1;
  const s = 1 + (Math.log10(value) - 4) * (2 / 3.7);
  return Math.max(1, Math.min(3, Math.round(s * 10) / 10));
}

/** The tooltip lines for a marker: who, code, shares, price, filing date. */
export function markerTooltip(m: InsiderMarker): string[] {
  return [
    `${CODE_LABELS[m.code]} (${m.code}) · ${m.owner}`,
    shortRole(m.role),
    `${fmtShares(m.shares)} shares at ${m.price != null ? (m.rows > 1 ? `${fmtPrice(m.price)} avg` : fmtPrice(m.price)) : "n/a"} · ${compactUsd(m.value)}`,
    `traded ${fullDate(m.date)} · filed ${fullDate(m.filedDate)}`,
  ];
}

/**
 * The chart's tooltip in two short lines (owner, 2026-12-12): who, with the code and role; then shares, price, value
 * and the two dates, the year once when both fall in the same year ("traded Dec 5 · filed Dec 9, 2026", the
 * fullDates convention). The second line comes in parts the chart keeps whole, so a date never breaks.
 */
export function markerTooltipCompact(m: InsiderMarker): { head: string; parts: string[] } {
  const role = shortRole(m.role).trim();
  const sameYear = m.date.slice(0, 4) === m.filedDate.slice(0, 4);
  const traded = sameYear ? fullDate(m.date).replace(/, \d{4}$/, "") : fullDate(m.date);
  return {
    head: `${CODE_LABELS[m.code]} (${m.code}) · ${m.owner}${role ? `, ${role}` : ""}`,
    parts: [
      `${fmtShares(m.shares)} sh at ${m.price != null ? (m.rows > 1 ? `${fmtPrice(m.price)} avg` : fmtPrice(m.price)) : "n/a"}`,
      compactUsd(m.value),
      `traded ${traded}`,
      `filed ${fullDate(m.filedDate)}`,
    ],
  };
}

/** "2025-12-12" for a window of `months` ending on `today` (Eastern "YYYY-MM-DD"). */
export function windowStartFor(today: string, months: 12 | 24): string {
  const [y, m, d] = today.split("-").map(Number);
  const back = new Date(Date.UTC(y, m - 1 - months, 1));
  const last = new Date(Date.UTC(back.getUTCFullYear(), back.getUTCMonth() + 1, 0)).getUTCDate();
  back.setUTCDate(Math.min(d, last));
  return back.toISOString().slice(0, 10);
}
