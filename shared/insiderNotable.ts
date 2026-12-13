// Notable insider trades (owner, 2026-12-12): which Form 4 purchases and sales are notable under the hand-set rule set
// in shared/insiderNotableRules.ts, their strength tags, the person, role, trade date and the SEC acceptance time of
// the filing ("filed 4:12 PM ET Dec 9, 2026"; Form 4 has no time of day for the trade itself), and the short labels
// the chart draws beside their markers. Pure: no network, no database; the server and the page both use it.
//
// Words: "Purchase" (P) and "Sale" (S) are the SEC's code words, the one approved exception to the house rule.
// Nothing here is advice; the rules are set by hand, not fitted.
import { etClock, etDate } from "./exchangeCalendar";
import { fullDate } from "./fullDate";
import { CODE_LABELS, compactUsd, shortRole, type InsiderMarker, type InsiderResponse, type InsiderTrade } from "./insiders";
import { EXERCISE_CODES, RULES, RULES_VERSION } from "./insiderNotableRules";

// ── The filing time (SEC acceptance) ───────────────────────────────────────

/**
 * The SEC acceptance time of a filing, as an Eastern wall-clock "YYYY-MM-DDTHH:MM:SS", or null.
 * The submissions JSON writes it as "2026-12-09T16:12:44.000Z", but EDGAR's acceptance clock is Eastern time and the
 * "Z" is not a real UTC mark (a filing accepted "18:08:27.000Z" carries the next business day's filing date, which
 * only an Eastern 6:08 PM can give). So a trailing Z, or no zone at all, is read as Eastern wall time; an explicit
 * offset ("-05:00") is converted to Eastern; the filing header's compact "20261209161244" is read as Eastern too.
 */
export function parseAcceptance(raw: unknown): string | null {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  let m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(s);
  if (m) return wall(m[1], m[2], m[3], m[4], m[5], m[6]);
  m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d{1,6})?(Z|[+-]\d{2}:?\d{2})?$/i.exec(s);
  if (!m) return null;
  const zone = m[7];
  if (!zone || /^z$/i.test(zone)) return wall(m[1], m[2], m[3], m[4], m[5], m[6] ?? "00");
  const ms = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] ?? "00"}${zone.length === 5 ? `${zone.slice(0, 3)}:${zone.slice(3)}` : zone}`);
  if (!Number.isFinite(ms)) return null;
  const c = etClock(ms);
  return `${c.date}T${String(c.hh).padStart(2, "0")}:${String(c.mm).padStart(2, "0")}:${String(c.ss).padStart(2, "0")}`;
}
function wall(y: string, mo: string, d: string, h: string, mi: string, se: string): string | null {
  const n = [y, mo, d, h, mi, se].map(Number);
  if (n[1] < 1 || n[1] > 12 || n[2] < 1 || n[3] > 23 || n[4] > 59 || n[5] > 59) return null;
  // The day must exist in that month (no Feb 30, no Apr 31; Feb 29 only in a leap year).
  if (n[2] > new Date(Date.UTC(n[0], n[1], 0)).getUTCDate()) return null;
  return `${y}-${mo}-${d}T${h}:${mi}:${se}`;
}

/** "4:12 PM ET" for an Eastern wall-clock "YYYY-MM-DDTHH:MM:SS". */
export function etTimeLabel(et: string): string {
  const h = Number(et.slice(11, 13)), mi = et.slice(14, 16);
  return `${h % 12 === 0 ? 12 : h % 12}:${mi} ${h < 12 ? "AM" : "PM"} ET`;
}

/** "filed 4:12 PM ET Dec 9, 2026" (the SEC acceptance time); "filed Dec 9, 2026 (time not read)" without it. Never the trade time. */
export function filedLabel(acceptedAt: string | null | undefined, filedDate: string): string {
  if (acceptedAt && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(acceptedAt)) return `filed ${etTimeLabel(acceptedAt)} ${fullDate(acceptedAt.slice(0, 10))}`;
  return `filed ${fullDate(filedDate)} (time not read)`;
}

// ── Roles and names ────────────────────────────────────────────────────────

/**
 * The officer title the rules count (CEO, CFO, COO, President, Chair), or null. Read per part of the role as filed
 * ("Director · President and Chief Operating Officer"): "Vice President", "Vice Chair", a former title ("Former CEO")
 * and a committee chair ("Chair of the Audit Committee") are not counted; "Chief Executive" alone is.
 */
export function officerTitle(role: string): (typeof OFFICER_ORDER)[number] | null {
  const parts = role.split(/\s*(?:[·;,/]|\band\b|&)\s*/i).filter((x) => x && !/\bformer\b|\bex-|\bretired\b|\bemeritus\b/i.test(x));
  const r = ` ${parts.map((x) => (/committee/i.test(x) ? x.replace(/\bchair(man|woman|person)?\b/gi, " ") : x)).join(" | ")} `
    .replace(/\b(executive |senior |group |assistant )*vice[\s-]+president\b|\b(s?e)?vp\b|\bvice[\s-]+chair(man|woman|person)?\b/gi, " ");
  if (/\bchief executive( officer)?\b|\b(co-)?ceo\b/i.test(r)) return "CEO";
  if (/\bchief financial officer\b|\bcfo\b/i.test(r)) return "CFO";
  if (/\bchief operating officer\b|\bcoo\b/i.test(r)) return "COO";
  if (/\bpresident\b/i.test(r)) return "President";
  if (/\bchair(man|woman|person)?\b/i.test(r)) return "Chair";
  return null;
}
const OFFICER_ORDER = ["CEO", "CFO", "COO", "President", "Chair"] as const;
/** Director by the filing's relationship flag (isDirector); the role text only for a row without the flag. */
export const isDirector = (role: string, flag?: boolean) => (flag !== undefined ? flag : /\bdirector\b/i.test(role));

/** The role in a few characters for a label: the counted officer title, else the first role as filed (shortened). */
export function labelRole(role: string, director?: boolean): string {
  const o = officerTitle(role);
  if (o) return o;
  if (isDirector(role, director)) return "Director";
  if (/10% owner/i.test(role)) return "10% owner";
  const first = shortRole(role.split(/\s*[·;]\s*/)[0] ?? "").trim();
  return first.length > 14 ? `${first.slice(0, 13)}.` : first || "Insider";
}

const ENTITY = /\b(LP|L\.P\.|LLC|L\.L\.C\.|LLP|Inc|Corp|Corporation|Fund|Funds|Trust|Partners|Capital|Holdings|Ltd|Limited|Group|Management|Advisors|Advisers|Investors|Investments|Foundation|Company|Co|Bank|PLC|SA|AG|NV|BV)\b\.?/i;
const titleCase = (w: string) => (w === w.toUpperCase() && w.length > 1 ? w[0] + w.slice(1).toLowerCase() : w);

/** Label names: SEC writes people "Last First Middle". "Rivera Dana" is "Rivera D." and "DR"; a fund is its first two words. */
export function nameLabels(owner: string): { wide: string; short: string } {
  const owners = owner.split(/\s*;\s*/).filter(Boolean);
  const more = owners.length > 1 ? ` +${owners.length - 1}` : "";
  const words = (owners[0] ?? owner).replace(/[,]/g, " ").split(/\s+/).filter(Boolean).map(titleCase);
  if (!words.length) return { wide: "Name not given", short: "?" };
  if (ENTITY.test(owners[0] ?? "") || words.length === 1) {
    const two = words.slice(0, 2);
    return { wide: `${two.join(" ")}${more}`, short: two.map((w) => w[0]).join("").toUpperCase() + (more ? "+" : "") };
  }
  const last = words[0], first = words[1];
  return { wide: `${last} ${first[0].toUpperCase()}.${more}`, short: `${first[0]}${last[0]}`.toUpperCase() + (more ? "+" : "") };
}

/** "Dec 5" from "2026-12-05" in the current year, "Dec 5, 2025" in another (the chart label's date; the table and Details give the full date). */
export function monthDay(iso: string, currentYear?: string): string {
  const f = fullDate(iso);
  if (currentYear && iso.slice(0, 4) !== currentYear) return f;
  return f.includes(",") ? f.slice(0, f.indexOf(",")) : f;
}

// ── Trades ─────────────────────────────────────────────────────────────────

export interface NotableTrade {
  /** accession | code | trade date. */
  key: string;
  accession: string;
  owner: string;
  role: string;
  /** "CEO", "Director", "10% owner"... */
  roleShort: string;
  officer: boolean;
  director: boolean;
  code: "P" | "S";
  codeLabel: string;
  tradeDate: string;
  filedDate: string;
  /** SEC acceptance time of the filing, Eastern wall clock; null when the list did not give it. */
  acceptedAt: string | null;
  /** "filed 4:12 PM ET Dec 9, 2026". */
  filed: string;
  shares: number;
  /** Weighted average over priced rows; null when none had a price. */
  price: number | null;
  value: number | null;
  rows: number;
  /** Shares owned before the trade (owned after minus purchased, or plus sold), summed over the holding lines; null when not stated. */
  holdingsBefore: number | null;
  /** The trade's shares as a % of holdings before; null when not known (or none were owned before). */
  pctOfHoldings: number | null;
  tags: string[];
  /** The rule names that made it notable (Details). */
  reasons: string[];
  url: string;
  label: { wide: string; short: string };
}

export interface LeftOutSale {
  key: string; owner: string; role: string; tradeDate: string; shares: number; value: number | null; rows: number;
  /** Why the sale is not notable: planned (10b5-1 box) first, else a same-day exercise covering it. */
  why: "planned" | "exercise";
  /** Every reason that applies, as words (Details). */
  reasons: string[];
}

export interface NotableCluster { code: "P" | "S"; from: string; to: string; insiders: string[] }

export interface NotableRead {
  version: string;
  /** Newest first. */
  trades: NotableTrade[];
  counts: { purchases: number; officerPurchases: number; directorPurchases: number; sales: number };
  /** Sale trades (code S) in the read, and the ones left out as planned or as exercise-and-sale. */
  saleTrades: { total: number; planned: number; exercise: number; discretionary: number };
  /** The same in rows (Details only: "4 sale rows in 3 trades"). */
  saleRows: { total: number; planned: number; exercise: number; discretionary: number };
  /** Purchases and sales in trades (the face's unit): n = trades with a price. */
  tradeTotals: { P: { trades: number; shares: number; value: number | null; n: number }; S: { trades: number; shares: number; value: number | null; n: number } };
  /** Discretionary sale trades on filings without the 10b5-1 box (filed before April 1, 2023), counted as not planned. */
  noBoxSales: number;
  leftOut: LeftOutSale[];
  clusters: NotableCluster[];
  /** First trade date the read covers (the window start, or the coverage start when shorter). */
  from: string;
  /** Open-market purchases minus discretionary sales (shares over every such trade; dollars over the priced trades, n of them). */
  net: { shares: number; value: number | null; n: number };
}

interface Group {
  key: string; accession: string; owner: string; ownerKey: string; role: string; director: boolean; code: "P" | "S";
  tradeDate: string; filedDate: string; acceptedAt: string | null; rows: InsiderTrade[];
  shares: number; value: number | null; pricedShares: number; pricedRows: number; plan: boolean | null; url: string;
  holdingsBefore: number | null;
}


/**
 * Shares owned before a trade (one filing's same-code rows on one day): the filer's full holding of the security
 * after the trade's last row (server/secForm4.ts rowHoldingsAfter: the filing-end total over every ownership line in
 * Table I, less every later row of the filing), minus the shares purchased or plus the shares sold. Null when the
 * full holding is not known (a line without its owned-after, or a reply without it): then no % of holdings and no
 * "first holding" is said.
 */
export function holdingsBefore(rows: InsiderTrade[], code: "P" | "S"): number | null {
  const last = [...rows].sort((a, b) => rowIndex(a) - rowIndex(b)).pop();
  const after = last?.holdingAfter;
  if (after == null || !Number.isFinite(after)) return null;
  const sh = rows.reduce((s, t) => s + (t.shares ?? 0), 0);
  const before = code === "P" ? after - sh : after + sh;
  return before < 0 ? null : before;
}

const rowIndex = (t: InsiderTrade) => Number(/#(\d+)$/.exec(t.key)?.[1] ?? 0);

function groupTrades(trades: InsiderTrade[]): Group[] {
  const by = new Map<string, InsiderTrade[]>();
  for (const t of trades) {
    if (t.code !== "P" && t.code !== "S") continue;
    const k = `${t.accession}|${t.code}|${t.tradeDate}`;
    by.set(k, [...(by.get(k) ?? []), t]);
  }
  return [...by.entries()].map(([key, rows]) => {
    const t0 = rows[0];
    let shares = 0, value = 0, pricedShares = 0, pricedRows = 0;
    for (const t of rows) {
      shares += t.shares ?? 0;
      if (t.value != null && t.shares != null) { value += t.value; pricedShares += t.shares; pricedRows++; }
    }
    return {
      key, accession: t0.accession, owner: t0.owner, ownerKey: t0.ownerCik ?? t0.owner, role: t0.role, director: isDirector(t0.role, t0.isDirector), code: t0.code as "P" | "S",
      tradeDate: t0.tradeDate, filedDate: t0.filedDate, acceptedAt: t0.acceptedAt ?? null, rows,
      shares, value: pricedRows ? value : null, pricedShares, pricedRows, plan: t0.plan10b51, url: t0.url,
      holdingsBefore: holdingsBefore(rows, t0.code as "P" | "S"),
    };
  });
}

const DAY = 86_400_000;
const dayNum = (iso: string) => Math.round(Date.parse(`${iso}T12:00:00Z`) / DAY);

/**
 * Clusters: every run of items whose trade dates are at most `windowDays` apart (first to last) holding at least
 * `minInsiders` different insiders; the items in any such run are "in a cluster", and overlapping runs are one cluster.
 */
export function findClusters<T extends { key: string; ownerKey: string; owner: string; tradeDate: string }>(items: T[], minInsiders: number, windowDays: number): { inCluster: Set<string>; clusters: Array<{ from: string; to: string; insiders: string[] }> } {
  const s = [...items].sort((a, b) => (a.tradeDate < b.tradeDate ? -1 : a.tradeDate > b.tradeDate ? 1 : 0));
  const inCluster = new Set<string>();
  const runs: Array<[number, number]> = [];
  for (let i = 0, j = 0; i < s.length; i++) {
    if (j < i) j = i;
    while (j + 1 < s.length && dayNum(s[j + 1].tradeDate) - dayNum(s[i].tradeDate) <= windowDays) j++;
    const owners = new Set(s.slice(i, j + 1).map((x) => x.ownerKey));
    if (owners.size >= minInsiders) runs.push([i, j]);
  }
  const merged: Array<[number, number]> = [];
  for (const [a, b] of runs) {
    const last = merged[merged.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b); else merged.push([a, b]);
  }
  const clusters = merged.map(([a, b]) => {
    const part = s.slice(a, b + 1);
    for (const x of part) inCluster.add(x.key);
    // Insiders counted by CIK (ownerKey), named once each.
    const names: string[] = [], keys = new Set<string>();
    for (const x of part) if (!keys.has(x.ownerKey)) { keys.add(x.ownerKey); names.push(x.owner); }
    return { from: part[0].tradeDate, to: part[part.length - 1].tradeDate, insiders: names };
  });
  return { inCluster, clusters };
}

/** Whole months from `a` to `b` ("YYYY-MM-DD"). */
export function monthsBetween(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number), [by, bm, bd] = b.split("-").map(Number);
  return (by - ay) * 12 + (bm - am) - (bd < ad ? 1 : 0);
}
function minusMonths(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const back = new Date(Date.UTC(y, m - 1 - n, 1));
  const last = new Date(Date.UTC(back.getUTCFullYear(), back.getUTCMonth() + 1, 0)).getUTCDate();
  back.setUTCDate(Math.min(d, last));
  return back.toISOString().slice(0, 10);
}

/** "25%"; under 1% with one decimal ("0.4%"). */
export function pctText(p: number): string {
  return p < 1 ? `${(Math.round(p * 10) / 10).toFixed(1)}%` : `${Math.round(p)}%`;
}

/** Same-day exercise shares by filer and date (codes M and X): non-derivative rows acquired, else derivative rows' underlying shares. */
function exercisedByOwnerDay(r: Pick<InsiderResponse, "trades" | "derivatives">): Map<string, number> {
  const nd = new Map<string, number>(), dv = new Map<string, number>();
  const ex = new Set<string>(EXERCISE_CODES);
  for (const t of r.trades) if (ex.has(t.code) && t.acqDisp !== "D") nd.set(`${t.owner}|${t.tradeDate}`, (nd.get(`${t.owner}|${t.tradeDate}`) ?? 0) + (t.shares ?? 0));
  for (const d of r.derivatives ?? []) if (ex.has(d.code) && d.tradeDate) dv.set(`${d.owner}|${d.tradeDate}`, (dv.get(`${d.owner}|${d.tradeDate}`) ?? 0) + (d.underlyingShares ?? 0));
  const out = new Map<string, number>();
  for (const k of new Set([...nd.keys(), ...dv.keys()])) out.set(k, Math.max(nd.get(k) ?? 0, dv.get(k) ?? 0));
  return out;
}

/** The notable trades of a read, with tags, clusters, the sales left out and the net. */
export function notableRead(r: Pick<InsiderResponse, "trades" | "derivatives" | "windowStart"> & { coverage?: InsiderResponse["coverage"] }, currentYear: string = etDate().slice(0, 4)): NotableRead {
  const from = r.coverage?.from ?? r.windowStart;
  const groups = groupTrades(r.trades);
  const P = groups.filter((g) => g.code === "P");
  const S = groups.filter((g) => g.code === "S");

  // Sales: planned first, then a same-day exercise that covers every share the filer sold that day.
  const exercised = exercisedByOwnerDay(r);
  const soldByOwnerDay = new Map<string, number>();
  for (const g of S) soldByOwnerDay.set(`${g.owner}|${g.tradeDate}`, (soldByOwnerDay.get(`${g.owner}|${g.tradeDate}`) ?? 0) + g.shares);
  const leftOut: LeftOutSale[] = [];
  const discretionary: Group[] = [];
  for (const g of S) {
    const ex = exercised.get(`${g.owner}|${g.tradeDate}`) ?? 0;
    const covered = ex > 0 && ex >= (soldByOwnerDay.get(`${g.owner}|${g.tradeDate}`) ?? g.shares);
    const reasons: string[] = [];
    if (g.plan === true) reasons.push("planned: the filing's Rule 10b5-1 box is checked");
    if (covered) reasons.push(`exercise-and-sale: the same filer exercised ${ex.toLocaleString("en-US")} shares (code ${EXERCISE_CODES.join(" or ")}) on the same day`);
    if (reasons.length) leftOut.push({ key: g.key, owner: g.owner, role: g.role, tradeDate: g.tradeDate, shares: g.shares, value: g.value, rows: g.rows.length, why: g.plan === true ? "planned" : "exercise", reasons });
    else discretionary.push(g);
  }

  const pc = findClusters(P, RULES.P_CLUSTER_MIN_INSIDERS, RULES.P_CLUSTER_WINDOW_DAYS);
  const sc = findClusters(discretionary, RULES.S_CLUSTER_MIN_INSIDERS, RULES.S_CLUSTER_WINDOW_DAYS);
  const out: NotableTrade[] = [];

  for (const g of P) {
    const officer = officerTitle(g.role) != null, director = g.director;
    const tags: string[] = [], reasons = ["P_ALWAYS"];
    if (officer) { tags.push("officer purchase"); reasons.push("P_OFFICER"); } else if (director) tags.push("director purchase");
    if (pc.inCluster.has(g.key)) { tags.push("cluster"); reasons.push("P_CLUSTER"); }
    const pct = g.holdingsBefore != null && g.holdingsBefore > 0 ? (g.shares / g.holdingsBefore) * 100 : null;
    if (g.holdingsBefore === 0 && g.shares > 0) { tags.push("first holding"); reasons.push("P_ADDS_PCT_MIN"); }
    else if (pct != null && pct >= RULES.P_ADDS_PCT_MIN) { tags.push(`adds ${pctText(pct)} to holdings`); reasons.push("P_ADDS_PCT_MIN"); }
    const look = minusMonths(g.tradeDate, RULES.P_FIRST_LOOKBACK_MONTHS);
    const other = P.some((o) => o !== g && o.ownerKey === g.ownerKey && o.tradeDate < g.tradeDate && o.tradeDate >= look);
    const covered = Math.min(RULES.P_FIRST_LOOKBACK_MONTHS, monthsBetween(from, g.tradeDate));
    if (!other && covered >= RULES.P_FIRST_MIN_COVERED_MONTHS) { tags.push(`first purchase in ${covered} months`); reasons.push("P_FIRST_LOOKBACK_MONTHS"); }
    if (g.value != null && g.value >= RULES.P_VALUE_TAG_MIN_USD) { tags.push(compactUsd(g.value)); reasons.push("P_VALUE_TAG_MIN_USD"); }
    out.push(toNotable(g, officer, director, pct, tags, reasons, currentYear));
  }
  for (const g of discretionary) {
    const officer = officerTitle(g.role) != null, director = g.director;
    const pct = g.holdingsBefore != null && g.holdingsBefore > 0 ? (g.shares / g.holdingsBefore) * 100 : null;
    const reasons: string[] = [];
    if (g.value != null && g.value >= RULES.S_VALUE_MIN_USD) reasons.push("S_VALUE_MIN_USD");
    if (pct != null && pct >= RULES.S_PCT_OF_HOLDINGS_MIN) reasons.push("S_PCT_OF_HOLDINGS_MIN");
    if (officer && g.value != null && g.value >= RULES.S_OFFICER_VALUE_MIN_USD) reasons.push("S_OFFICER_VALUE_MIN_USD");
    if (sc.inCluster.has(g.key)) reasons.push("S_CLUSTER");
    if (!reasons.length) continue;
    const tags = ["discretionary"];
    if (pct != null) tags.push(`sold ${pctText(pct)} of holdings`);
    if (officer) tags.push("officer sale");
    if (sc.inCluster.has(g.key)) tags.push("cluster");
    // A filing from before the 10b5-1 box (April 1, 2023) cannot say whether the sale was planned: said on the trade.
    if (g.plan == null) tags.push("10b5-1 box not on filing");
    out.push(toNotable(g, officer, director, pct, tags, ["S_NOT_PLANNED", "S_NOT_EXERCISE", ...reasons], currentYear));
  }
  out.sort((a, b) => (a.tradeDate < b.tradeDate ? 1 : a.tradeDate > b.tradeDate ? -1 : a.key < b.key ? -1 : 1));

  // Net: every purchase minus every discretionary sale (shares), and over the priced trades (dollars, n of them).
  let netShares = 0, netValue = 0, n = 0;
  for (const g of P) { netShares += g.shares; if (g.value != null) { netValue += g.value; n++; } }
  for (const g of discretionary) { netShares -= g.shares; if (g.value != null) { netValue -= g.value; n++; } }

  const nP = out.filter((t) => t.code === "P");
  return {
    version: RULES_VERSION,
    trades: out,
    counts: { purchases: nP.length, officerPurchases: nP.filter((t) => t.officer).length, directorPurchases: nP.filter((t) => !t.officer && t.director).length, sales: out.length - nP.length },
    saleTrades: { total: S.length, planned: leftOut.filter((x) => x.why === "planned").length, exercise: leftOut.filter((x) => x.why === "exercise").length, discretionary: discretionary.length },
    saleRows: {
      total: S.reduce((k, g) => k + g.rows.length, 0),
      planned: leftOut.filter((x) => x.why === "planned").reduce((k, x) => k + x.rows, 0),
      exercise: leftOut.filter((x) => x.why === "exercise").reduce((k, x) => k + x.rows, 0),
      discretionary: discretionary.reduce((k, g) => k + g.rows.length, 0),
    },
    tradeTotals: { P: totalsOf(P), S: totalsOf(S) },
    noBoxSales: discretionary.filter((g) => g.plan == null).length,
    leftOut,
    clusters: [...pc.clusters.map((c) => ({ code: "P" as const, ...c })), ...sc.clusters.map((c) => ({ code: "S" as const, ...c }))],
    from,
    net: { shares: netShares, value: n ? netValue : null, n },
  };
}

function totalsOf(gs: Group[]): { trades: number; shares: number; value: number | null; n: number } {
  const priced = gs.filter((g) => g.value != null);
  return { trades: gs.length, shares: gs.reduce((k, g) => k + g.shares, 0), value: priced.length ? priced.reduce((k, g) => k + (g.value as number), 0) : null, n: priced.length };
}

function toNotable(g: Group, officer: boolean, director: boolean, pct: number | null, tags: string[], reasons: string[], currentYear?: string): NotableTrade {
  const name = nameLabels(g.owner);
  const roleShort = labelRole(g.role, director);
  return {
    key: g.key, accession: g.accession, owner: g.owner, role: g.role, roleShort, officer, director,
    code: g.code, codeLabel: CODE_LABELS[g.code], tradeDate: g.tradeDate, filedDate: g.filedDate, acceptedAt: g.acceptedAt,
    filed: filedLabel(g.acceptedAt, g.filedDate), shares: g.shares, price: g.pricedShares > 0 && g.value != null ? g.value / g.pricedShares : null,
    value: g.value, rows: g.rows.length, holdingsBefore: g.holdingsBefore, pctOfHoldings: pct, tags, reasons, url: g.url,
    label: { wide: `${name.wide} · ${roleShort} · ${monthDay(g.tradeDate, currentYear)} · ${g.code}`, short: `${name.short} · ${monthDay(g.tradeDate, currentYear)}` },
  };
}

// ── The card's words ───────────────────────────────────────────────────────

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "Notable: 2 officer purchases, 1 discretionary sale (n=3)"; "Notable: none in 12 months". */
export function notableLine(n: NotableRead, months: 12 | 24, coverageFrom?: string | null): string {
  const c = n.counts;
  if (!c.purchases && !c.sales) return `Notable: none ${coverageFrom ? `since ${fullDate(coverageFrom)}` : `in ${months} months`}`;
  const parts: string[] = [];
  if (c.purchases) parts.push(c.officerPurchases === c.purchases ? plural(c.purchases, "officer purchase", "officer purchases") : `${plural(c.purchases, "purchase", "purchases")}${c.officerPurchases ? ` (${c.officerPurchases} officer)` : ""}`);
  if (c.sales) parts.push(plural(c.sales, "discretionary sale", "discretionary sales"));
  return `Notable: ${parts.join(", ")} (n=${c.purchases + c.sales})`;
}

/** The quiet chip: "left out: 2 planned, 1 exercise (n=4)": sale trades left out as planned (10b5-1) or exercise-and-sale, n being every sale trade (the headline's "4 sales"); null when none was left out. */
export function leftOutChip(n: NotableRead): string | null {
  const s = n.saleTrades;
  if (!s.planned && !s.exercise) return null;
  return `left out: ${[s.planned ? `${s.planned} planned` : null, s.exercise ? `${s.exercise} exercise` : null].filter(Boolean).join(", ")} (n=${s.total})`;
}

/** One notable trade as a sentence (Details and the AI text). */
export function notableTradeLine(t: NotableTrade): string {
  return `${t.codeLabel} (${t.code}): ${t.owner} (${shortRole(t.role)}), traded ${fullDate(t.tradeDate)}, ${t.filed}, ${t.shares.toLocaleString("en-US")} shares${t.price != null ? ` at $${t.price.toFixed(2)}${t.rows > 1 ? " avg" : ""}` : ""}, value ${compactUsd(t.value)}${t.holdingsBefore != null ? `, ${t.holdingsBefore.toLocaleString("en-US")} shares owned before` : ", holdings before not stated"}; tags: ${t.tags.join(", ")}; rules: ${t.reasons.join(", ")}.`;
}

/** Details lines for the notable read: the rule version, what was left out and why, the clusters. */
export function notableDetailLines(n: NotableRead, months: 12 | 24 = 12): string[] {
  const out: string[] = [];
  out.push(`Notable trades: rule set ${n.version}, set by hand, not fitted to data. ${notableLine(n, months).replace(/^Notable: /, "Found: ")}.`);
  for (const c of n.clusters) out.push(`${c.code === "P" ? "Purchase" : "Sale"} cluster: ${c.insiders.length} insiders, ${fullDate(c.from)} to ${fullDate(c.to)} (${c.insiders.join("; ")}).`);
  if (n.saleTrades.total) {
    const both = (rows: number, trades: number) => `${plural(rows, "row", "rows")} (${plural(trades, "trade", "trades")})`;
    out.push(`Sales: ${plural(n.saleRows.total, "sale row", "sale rows")} in ${plural(n.saleTrades.total, "trade", "trades")}; left out as planned (10b5-1): ${both(n.saleRows.planned, n.saleTrades.planned)}; as exercise-and-sale: ${both(n.saleRows.exercise, n.saleTrades.exercise)}; discretionary: ${both(n.saleRows.discretionary, n.saleTrades.discretionary)}. Left-out sales still count in the totals; the card face counts trades.`);
  }
  if (n.noBoxSales) out.push(`S_NOT_PLANNED: ${n.noBoxSales} ${n.noBoxSales === 1 ? "sale" : "sales"} on filings without the 10b5-1 box (Form 4 has it from April 1, 2023) ${n.noBoxSales === 1 ? "is" : "are"} counted as not planned (n=${n.noBoxSales}).`);
  for (const x of n.leftOut.slice(0, 12)) out.push(`Left out: ${x.owner}, ${fullDate(x.tradeDate)}, ${x.shares.toLocaleString("en-US")} shares (${compactUsd(x.value)}): ${x.reasons.join("; ")}.`);
  if (n.leftOut.length > 12) out.push(`And ${n.leftOut.length - 12} more sales left out.`);
  return out;
}

// ── Chart labels ───────────────────────────────────────────────────────────

export type LabelledMarker = InsiderMarker & { label?: { wide: string; short: string; key: string } };

/** The chart's markers with a label on each one a notable trade sits on (same owner, trade date and code). Others stay plain. */
export function labelMarkers(markers: InsiderMarker[], n: NotableRead | null | undefined): LabelledMarker[] {
  if (!n?.trades.length) return markers;
  const by = new Map<string, NotableTrade>();
  for (const t of n.trades) { const k = `${t.tradeDate}|${t.code}|${t.owner}`; if (!by.has(k)) by.set(k, t); }
  return markers.map((m) => {
    const t = by.get(`${m.date}|${m.code}|${m.owner}`);
    return t ? { ...m, label: { wide: t.label.wide, short: t.label.short, key: t.key } } : m;
  });
}

/** Where a label sits: a box (px, in the chart pane) beside its marker. */
export interface LabelBox { key: string; x: number; y: number; w: number; h: number }

/**
 * Lay labels out without overlaps and inside the pane (never over the price axis): each label goes right of its
 * marker, else left of it; when that box hits a placed label or a marker it steps away from the bar (up for S above
 * the bar, down for P below it) a label height at a time (markers and `blocks`, such as level-name tags, kept clear too), up to `maxSteps`; a label with no free spot is dropped.
 * Pure (the chart measures text and gives the sizes); the page lists the dropped ones in the card's Details.
 */
export function layoutLabels(
  items: Array<{ key: string; x: number; y: number; r: number; w: number; h: number; up: boolean }>,
  pane: { width: number; height: number },
  opts: { maxSteps?: number; gap?: number; obstacles?: Array<{ x: number; y: number; r: number }>; blocks?: Array<{ x: number; y: number; w: number; h: number }> } = {},
): { placed: LabelBox[]; dropped: string[] } {
  const maxSteps = opts.maxSteps ?? 4, gap = opts.gap ?? 2;
  const placed: LabelBox[] = [];
  const dropped: string[] = [];
  const hit = (a: LabelBox, b: LabelBox) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
  const fits = (b: LabelBox) => b.x >= 0 && b.y >= 0 && b.x + b.w <= pane.width && b.y + b.h <= pane.height;
  // Every marker is kept clear too (the labelled ones and the plain ones).
  const dots: LabelBox[] = [...items, ...(opts.obstacles ?? [])].map((it, i) => ({ key: `dot:${i}`, x: it.x - it.r, y: it.y - it.r, w: 2 * it.r, h: 2 * it.r }));
  // And any box the chart reserves (the level-name tags at the plot's right edge).
  for (const [i, b] of (opts.blocks ?? []).entries()) dots.push({ key: `block:${i}`, x: b.x, y: b.y, w: b.w, h: b.h });
  for (const it of [...items].sort((a, b) => a.x - b.x)) {
    let done: LabelBox | null = null;
    for (let step = 0; step <= maxSteps && !done; step++) {
      const dy = (it.up ? -1 : 1) * step * (it.h + gap);
      for (const side of [1, -1]) {
        const x = side === 1 ? it.x + it.r + 4 : it.x - it.r - 4 - it.w;
        const b: LabelBox = { key: it.key, x: Math.round(x), y: Math.round(it.y - it.h / 2 + dy), w: Math.ceil(it.w), h: Math.ceil(it.h) };
        if (fits(b) && !placed.some((p) => hit(b, p)) && !dots.some((d) => hit(b, d))) { done = b; break; }
      }
    }
    if (done) placed.push(done); else dropped.push(it.key);
  }
  return { placed, dropped };
}
