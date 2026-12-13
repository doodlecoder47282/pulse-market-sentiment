// server/insiderSummaryAi.ts
//
// The AI summary of insider positioning on the Chart tab's insider card (owner, 2026-12-12: "The app's AI,
// facts-first"). The fact summary (shared/insiderSummary.ts) is computed first and always shown when there is no
// checked AI text. The AI is the app's existing one, called the way Edge Lab and the news briefs call it
// (server/edgeLabBrief.ts, server/alphaNews.ts): ANTHROPIC_API_KEY with claude-sonnet-4-20250514, else
// OPENAI_API_KEY with gpt-4o-mini; no other provider or key. With neither key set nothing is called.
//
// The AI writes 2 or 3 sentences from the facts JSON only. Its text is checked before it shows, and rejected (the
// reason logged and shown in Details) when any check fails: the house words and the repo's no-advice checker
// (server/edgeBriefText.ts bannedKinds), every number in the facts and of the same kind (dollars, percentages, years,
// counts; $1.2M and 1,200,000 normalised; number words read, and those it cannot read rejected), at most 90 words
// (and at most AI_BLOCK_WORDS words that hold a letter, so the summary block keeps its 70-word budget), 2 or 3
// sentences, no links.
//
// Calls: at most one per ticker per facts hash at a time, the answer kept 24 hours (the attempt is written before the
// call). A rejected text and an authentication failure are kept the full 24 hours; a transient failure (rate limited,
// timed out, HTTP 5xx, network) is tried again after 15 minutes, then 30, then every hour. At most AI_CALLS_PER_HOUR
// calls app-wide, retries included. Failures are logged and shown by class, never the provider's own text. The store is the SQLite insider cache in the
// app (server/insiderStore.ts) and memory in tests; the model call is injected, so tests make no AI call.
import { createHash } from "node:crypto";
import { bannedKinds } from "./edgeBriefText";
import { aiPrompt, type AiSummaryView, type InsiderFacts } from "../shared/insiderSummary";

export const AI_TTL_MS = 24 * 60 * 60_000;
export const AI_CALLS_PER_HOUR = 30;
/** A call reserved this long ago with nothing running (the server restarted mid-call) may be made again. */
export const AI_PENDING_MS = 2 * 60_000;
/** At most this many words, every token counted (the owner's rule). */
export const AI_MAX_WORDS = 90;
/** At most this many words that hold a letter, so the summary block (chip and toggle included) stays within 70. */
export const AI_BLOCK_WORDS = 55;

export const ANTHROPIC_MODEL = "claude-sonnet-4-20250514";
export const OPENAI_MODEL = "gpt-4o-mini";

export type AiProvider = "anthropic" | "openai";
/** The provider the app's AI uses: Anthropic when its key is set, else OpenAI, else none. */
export function aiProvider(env: Record<string, string | undefined> = process.env): AiProvider | null {
  if ((env.ANTHROPIC_API_KEY ?? "").trim()) return "anthropic";
  if ((env.OPENAI_API_KEY ?? "").trim()) return "openai";
  return null;
}

/**
 * The cache key's facts hash. A partial read's count of filings not parsed is left out (it can change from one read to
 * the next while the trades read do not), so it does not start a new AI call by itself.
 */
export function factsHash(f: InsiderFacts): string {
  return createHash("sha256").update(JSON.stringify({ ...f, partialNote: f.partialNote ? "partial" : null })).digest("hex").slice(0, 32);
}

// ── Checks ─────────────────────────────────────────────────────────────────

/**
 * The house words (buy and sell in every form; the SEC's "Purchase" and "Sale" are other words) and words of advice,
 * prediction or causal reading the facts do not give.
 */
const AI_BANNED = /\b(buy\w*|bought|sell\w*|sold off|take|takes|taking|took|taken|will|should|recommend\w*|advice|advis\w*|consider\w*|predict\w*|forecast\w*|expect\w*|target\w*|bullish|bearish|upside|downside|rally|undervalued|overvalued|opportunit\w*|you|your|confiden\w*|optimis\w*|pessimis\w*|signal\w*|signs?|outlook|because|outweigh\w*|suggest\w*|indicat\w*)\b/i;
const URL_RE = /https?:\/\/|\bwww\.|\b[a-z0-9-]+\.(com|gov|org|net|io|ai|co)\b/i;
const EMOJI_RE = /\p{Extended_Pictographic}/u;

const UNITS: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const SPECIAL: Record<string, number> = { dozen: 12, single: 1, once: 1, twice: 2 };
/** Fractions, read as a share in % (half 50%, a third 33.3%, a quarter 25%; "two thirds" 66.7%). */
const FRACTION_PCT: Record<string, number> = { half: 50, halves: 50, third: 100 / 3, thirds: 100 / 3, quarter: 25, quarters: 25 };
const SCALE: Record<string, number> = { hundred: 100, thousand: 1e3, million: 1e6, billion: 1e9 };
/** Number words the check does not read as a figure: rejected rather than let through unchecked. */
const UNPARSED = /^(dozens|hundreds|thousands|millions|billions|doubl\w*|tripl\w*|quadrupl\w*|halv(e|ed|ing)|\w+fold|second|fourth|fifth|sixth|seventh|eighth|ninth|tenth|fifths|sixths|tenths|zillion\w*)$/;
const MULT: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, mn: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9 };

/** What a number is: dollars, a percentage, a year, or a count (shares, trades, insiders, days). Each is matched only against facts of its kind. */
export type NumberKind = "usd" | "pct" | "year" | "count" | "unparsed";
/** A number as written: its value, how precisely it was written (for $1.2M against 1,234,567), and its kind. */
export interface NumberToken { raw: string; value: number; tol: number; kind: NumberKind }

/** Names that hold digits but are not figures: "10b5-1", "Form 4", "4/A". */
const NOT_FIGURES = /\b10b5-1\b|\bRule 10b5-1\b|\bForm 4\b|\b4\/A\b/gi;

/** Every number in a text: "1,200,000", "$1.2M", "-$27.3M", "$1.2-million", "25%", "25 percent", "three", "twenty-five", "two hundred", "a third". */
export function numberTokens(text: string): NumberToken[] {
  const t = text.replace(NOT_FIGURES, " ");
  const out: NumberToken[] = [];
  const re = /(\$)?(\d[\d,]*(?:\.\d+)?)(\s*-?\s*(?:%|percent\b|(?:thousand|million|billion|mn|bn)\b|[kmb]\b))?/gi;
  for (let m = re.exec(t); m; m = re.exec(t)) {
    const digits = m[2].replace(/,+$/, "").replace(/,/g, "");
    const x = Number(digits);
    if (!Number.isFinite(x)) continue;
    const dec = digits.includes(".") ? digits.length - digits.indexOf(".") - 1 : 0;
    const suf = (m[3] ?? "").replace(/[\s-]/g, "").toLowerCase();
    const pct = suf === "%" || suf === "percent";
    const mult = suf && !pct ? MULT[suf] ?? 1 : 1;
    const bare = m[2].replace(/,+$/, "");
    const kind: NumberKind = m[1] ? "usd" : pct ? "pct" : !suf && /^\d{4}$/.test(bare) && x >= 1900 && x <= 2100 ? "year" : "count";
    out.push({ raw: m[0].trim(), value: x * mult, tol: 0.5 * Math.pow(10, -dec) * mult + 1e-9, kind });
  }
  // Number words, read in runs: "twenty five", "two hundred", "three thousand", "two thirds".
  const words = t.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (UNPARSED.test(w)) { out.push({ raw: w, value: NaN, tol: 0, kind: "unparsed" }); continue; }
    if (w in SPECIAL) { out.push({ raw: w, value: SPECIAL[w], tol: 1e-9, kind: "count" }); continue; }
    if (w in FRACTION_PCT) { out.push({ raw: w, value: FRACTION_PCT[w], tol: 1, kind: "pct" }); continue; }
    if (w === "hundred") { out.push({ raw: w, value: 100, tol: 1e-9, kind: "count" }); continue; }
    if (!(w in UNITS) && !(w in TENS)) continue;
    const raw = [w];
    let v = w in TENS ? TENS[w] : UNITS[w];
    if (w in TENS && words[i + 1] in UNITS && UNITS[words[i + 1]] < 10) { v += UNITS[words[++i]]; raw.push(words[i]); }
    if (words[i + 1] === "hundred") { v *= 100; raw.push(words[++i]); }
    if (words[i + 1] in SCALE && words[i + 1] !== "hundred") { v *= SCALE[words[i + 1]]; raw.push(words[++i]); }
    if (words[i + 1] in FRACTION_PCT) { out.push({ raw: [...raw, words[i + 1]].join(" "), value: v * FRACTION_PCT[words[i + 1]], tol: 1, kind: "pct" }); i++; continue; }
    out.push({ raw: raw.join(" "), value: v, tol: 1e-9, kind: "count" });
  }
  return out;
}

/** Every number in the facts with its kind: numeric fields by their name (…value → dollars, …pct → %), and the numbers inside their strings (dates, tags). */
export function factNumbers(f: unknown): Array<{ value: number; kind: NumberKind }> {
  const out: Array<{ value: number; kind: NumberKind }> = [];
  const walk = (v: unknown, key: string) => {
    if (typeof v === "number" && Number.isFinite(v)) out.push({ value: Math.abs(v), kind: /value/i.test(key) ? "usd" : /pct/i.test(key) ? "pct" : "count" });
    else if (typeof v === "string") for (const n of numberTokens(v)) { if (n.kind !== "unparsed") out.push({ value: Math.abs(n.value), kind: n.kind }); }
    else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, k);
  };
  walk(f, "");
  return out;
}

export type AiCheck = { ok: true; text: string } | { ok: false; reason: string };

/** Check an AI text against the facts before it shows. Rejected text is never shown. */
export function checkAiSummary(raw: unknown, facts: InsiderFacts): AiCheck {
  const src = String(raw ?? "");
  if (/^\s*([-*#>•]|\d+[.)])\s/m.test(src) || /\*\*|__|`|^#/m.test(src)) return { ok: false, reason: "it is not plain sentences (list or markdown)" };
  const text = src.replace(/\s+/g, " ").trim().replace(/^["']|["']$/g, "");
  if (!text) return { ok: false, reason: "the AI returned no text" };
  if (URL_RE.test(text)) return { ok: false, reason: "it holds a link" };
  if (EMOJI_RE.test(text)) return { ok: false, reason: "it holds an emoji" };
  const house = AI_BANNED.exec(text);
  if (house) return { ok: false, reason: `it uses the word "${house[0]}", which the house rule keeps out` };
  const kinds = bannedKinds(text);
  if (kinds.length) return { ok: false, reason: `the no-advice check found ${kinds.join(", ")} language` };
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length > AI_MAX_WORDS) return { ok: false, reason: `${words.length} words, more than ${AI_MAX_WORDS}` };
  const letterWords = words.filter((w) => /\p{L}/u.test(w)).length;
  if (letterWords > AI_BLOCK_WORDS) return { ok: false, reason: `${letterWords} words, more than the summary block's ${AI_BLOCK_WORDS}` };
  const sentences = text.split(/(?<=[.!?])\s+(?=[A-Z0-9$"])/).filter((s) => /\p{L}/u.test(s));
  if (sentences.length < 2 || sentences.length > 3) return { ok: false, reason: `${sentences.length} sentences, not 2 or 3` };
  const known = factNumbers(facts);
  for (const n of numberTokens(text)) {
    if (n.kind === "unparsed") return { ok: false, reason: `the number word "${n.raw}" cannot be checked against the facts` };
    const v = Math.abs(n.value);
    if (!known.some((k) => k.kind === n.kind && Math.abs(k.value - v) <= n.tol)) return { ok: false, reason: `the ${n.kind === "usd" ? "dollar figure" : n.kind === "pct" ? "percentage" : n.kind === "year" ? "year" : "number"} "${n.raw}" is not in the facts` };
  }
  return { ok: true, text };
}

// ── Failures ───────────────────────────────────────────────────────────────

/** A failed call in plain words, never the provider's own text (an OpenAI 401 carries a masked key tail). */
export type AiErrorClass = "rate limited" | "timed out" | "HTTP 5xx" | "network error" | "authentication" | "request refused" | "unknown error";

export function classifyAiError(e: unknown): { cls: AiErrorClass; status: number | null; transient: boolean } {
  const x = e as { status?: unknown; statusCode?: unknown; response?: { status?: unknown }; name?: unknown; code?: unknown; message?: unknown; cause?: { code?: unknown } } | null;
  const st = Number(x?.status ?? x?.statusCode ?? x?.response?.status);
  const status = Number.isFinite(st) && st >= 100 && st < 600 ? st : null;
  const text = `${String(x?.name ?? "")} ${String(x?.code ?? "")} ${String(x?.cause?.code ?? "")} ${String(x?.message ?? "")}`;
  if (status === 401 || status === 403) return { cls: "authentication", status, transient: false };
  if (status === 408) return { cls: "timed out", status, transient: true };
  if (status === 429) return { cls: "rate limited", status, transient: true };
  if (status != null && status >= 500) return { cls: "HTTP 5xx", status, transient: true };
  if (status != null && status >= 400) return { cls: "request refused", status, transient: false };
  if (/timeout|timed out|ETIMEDOUT|aborted|AbortError/i.test(text)) return { cls: "timed out", status, transient: true };
  if (/ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|EPIPE|fetch failed|network|socket|APIConnectionError/i.test(text)) return { cls: "network error", status, transient: true };
  return { cls: "unknown error", status, transient: false };
}

/** A transient failure is tried again after 15 minutes, then 30, then every hour; an authentication failure and a rejected text are kept 24 hours. */
export function retryDelayMs(attempts: number): number {
  return Math.min(60 * 60_000, 15 * 60_000 * Math.pow(2, Math.max(0, attempts - 1)));
}

// ── Store and calls ────────────────────────────────────────────────────────

export interface AiRecord {
  state: "pending" | "ok" | "rejected" | "failed";
  text?: string | null; reason?: string | null; provider?: string | null; model?: string | null; atMs: number;
  /** A transient failure: when it may be tried again (epoch ms); null or absent for one kept the full 24 hours. */
  retryAt?: number | null;
  /** Calls made for this key so far (the back-off grows with it). */
  attempts?: number;
}
export interface AiSummaryStore {
  get(key: string): AiRecord | null;
  put(key: string, rec: AiRecord): void;
  /** Note one AI call made at `ms` (the hourly cap counts these, retries included). */
  noteCall(ms: number): void;
  /** Calls made since `ms`. */
  callsSince(ms: number): number;
}

export function memoryAiStore(): AiSummaryStore {
  const m = new Map<string, AiRecord>();
  const calls: number[] = [];
  return {
    get: (k) => m.get(k) ?? null,
    put: (k, rec) => { m.set(k, rec); },
    noteCall: (ms) => { calls.push(ms); },
    callsSince: (ms) => calls.filter((c) => c >= ms).length,
  };
}

export type ModelCall = (prompt: { system: string; user: string }, provider: AiProvider) => Promise<{ text: string; model: string }>;

/** The app's AI, as Edge Lab and the news briefs call it. Loaded only when a key is set. */
export const realModelCall: ModelCall = async (prompt, provider) => {
  if (provider === "anthropic") {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const client = new Anthropic({ maxRetries: 0, timeout: 20_000 });
    const msg = await client.messages.create({ model: ANTHROPIC_MODEL, max_tokens: 300, system: prompt.system, messages: [{ role: "user", content: prompt.user }] });
    const block = msg.content.find((b: any) => b.type === "text") as any;
    return { text: String(block?.text ?? ""), model: ANTHROPIC_MODEL };
  }
  const { default: OpenAI } = await import("openai" as string);
  const client = new OpenAI({ maxRetries: 0, timeout: 20_000 });
  const r: any = await (client.responses as any).create({ model: OPENAI_MODEL, input: `${prompt.system}\n\n---\n\n${prompt.user}` });
  return { text: String(r.output_text ?? ""), model: OPENAI_MODEL };
};

export interface SummarizerDeps {
  store: AiSummaryStore;
  call?: ModelCall;
  env?: () => Record<string, string | undefined>;
  now?: () => number;
  perHour?: number;
  log?: (msg: string) => void;
}

const view = (state: AiSummaryView["state"], extra: Partial<AiSummaryView> = {}): AiSummaryView => ({ state, text: null, reason: null, provider: null, model: null, atMs: null, ...extra });
const minutes = (ms: number) => `${Math.round(ms / 60_000)} minutes`;

export function createAiSummarizer(deps: SummarizerDeps) {
  const now = deps.now ?? (() => Date.now());
  const call = deps.call ?? realModelCall;
  const env = deps.env ?? (() => process.env);
  const perHour = deps.perHour ?? AI_CALLS_PER_HOUR;
  const log = deps.log ?? ((m: string) => console.warn(`[insiderSummaryAi] ${m}`));
  const inflight = new Map<string, Promise<void>>();

  async function run(key: string, symbol: string, facts: InsiderFacts, provider: AiProvider, attempts: number): Promise<void> {
    try {
      const r = await call(aiPrompt(facts), provider);
      const chk = checkAiSummary(r.text, facts);
      if (chk.ok) deps.store.put(key, { state: "ok", text: chk.text, provider, model: r.model, atMs: now(), attempts });
      else {
        log(`${symbol}: AI summary rejected: ${chk.reason}`);
        deps.store.put(key, { state: "rejected", reason: `the AI text failed a check (${chk.reason})`, provider, model: r.model, atMs: now(), attempts });
      }
    } catch (e) {
      const c = classifyAiError(e);
      const t = now();
      const retryAt = c.transient ? t + retryDelayMs(attempts) : null;
      log(`${symbol}: AI call failed: ${c.cls}${c.status ? ` (HTTP ${c.status})` : ""}${retryAt ? `; tried again after ${minutes(retryAt - t)}` : "; not tried again for 24 hours"}`);
      deps.store.put(key, { state: "failed", reason: `the AI call failed (${c.cls}${c.status ? `, HTTP ${c.status}` : ""})${retryAt ? `; tried again after ${minutes(retryAt - t)}` : ""}`, provider, model: null, atMs: t, retryAt, attempts });
    }
  }

  function start(key: string, symbol: string, facts: InsiderFacts, provider: AiProvider, attempts: number, t: number): AiSummaryView {
    if (deps.store.callsSince(t - 3_600_000) >= perHour) return view("budget", { reason: `the app-wide limit of ${perHour} AI summaries an hour is reached` });
    deps.store.put(key, { state: "pending", atMs: t, provider, attempts });
    deps.store.noteCall(t);
    const p = run(key, symbol, facts, provider, attempts).finally(() => inflight.delete(key));
    inflight.set(key, p);
    return view("writing", { provider });
  }

  /**
   * The AI state for these facts, now: a kept answer (ok, rejected, or a failure that is not tried again, for 24
   * hours), "writing" while a call runs, "not_set_up" with no key, "budget" past the hourly cap. A transient failure
   * past its retry time, or a call reserved long ago with nothing running (a restart), is tried once more.
   */
  function summary(symbol: string, facts: InsiderFacts, hash: string = factsHash(facts)): AiSummaryView {
    const provider = aiProvider(env());
    if (!provider) return view("not_set_up", { reason: "no ANTHROPIC_API_KEY or OPENAI_API_KEY on the server" });
    const key = `${symbol}|${hash}`;
    const t = now();
    if (inflight.has(key)) return view("writing", { provider });
    const kept = deps.store.get(key);
    if (kept && t - kept.atMs < AI_TTL_MS) {
      const attempts = kept.attempts ?? 1;
      if (kept.state === "pending") {
        if (t - kept.atMs < AI_PENDING_MS) return view("writing", { provider });
        return start(key, symbol, facts, provider, attempts + 1, t);
      }
      if (kept.state === "failed" && kept.retryAt != null && t >= kept.retryAt) return start(key, symbol, facts, provider, attempts + 1, t);
      return view(kept.state, { text: kept.state === "ok" ? kept.text ?? null : null, reason: kept.reason ?? null, provider: kept.provider ?? provider, model: kept.model ?? null, atMs: kept.atMs });
    }
    return start(key, symbol, facts, provider, 1, t);
  }

  /** Wait for a running call (tests). */
  async function settle(): Promise<void> { await Promise.all([...inflight.values()]); }

  return { summary, settle };
}
