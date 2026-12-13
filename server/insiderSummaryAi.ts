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
// (server/edgeBriefText.ts bannedKinds), every number in the facts (after normalising $1.2M and 1,200,000), at most
// 90 words (and at most AI_BLOCK_WORDS words that hold a letter, so the summary block keeps its 70-word budget),
// 2 or 3 sentences, no links.
//
// Calls: at most one per ticker per facts hash, kept 24 hours (the attempt is written before the call, so a failure
// is kept too and not retried), and at most AI_CALLS_PER_HOUR app-wide. The store is the SQLite insider cache in the
// app (server/insiderStore.ts) and memory in tests; the model call is injected, so tests make no AI call.
import { createHash } from "node:crypto";
import { bannedKinds } from "./edgeBriefText";
import { aiPrompt, type AiSummaryView, type InsiderFacts } from "../shared/insiderSummary";

export const AI_TTL_MS = 24 * 60 * 60_000;
export const AI_CALLS_PER_HOUR = 30;
/** A call reserved but not answered within this long is counted as failed (no retry within the day). */
export const AI_PENDING_MS = 2 * 60_000;
/** At most this many words, every token counted (the owner's rule). */
export const AI_MAX_WORDS = 90;
/** At most this many words that hold a letter, so the summary block (chip and toggle included) stays within 70. */
export const AI_BLOCK_WORDS = 60;

export const ANTHROPIC_MODEL = "claude-sonnet-4-20250514";
export const OPENAI_MODEL = "gpt-4o-mini";

export type AiProvider = "anthropic" | "openai";
/** The provider the app's AI uses: Anthropic when its key is set, else OpenAI, else none. */
export function aiProvider(env: Record<string, string | undefined> = process.env): AiProvider | null {
  if ((env.ANTHROPIC_API_KEY ?? "").trim()) return "anthropic";
  if ((env.OPENAI_API_KEY ?? "").trim()) return "openai";
  return null;
}

export function factsHash(f: InsiderFacts): string {
  return createHash("sha256").update(JSON.stringify(f)).digest("hex").slice(0, 32);
}

// ── Checks ─────────────────────────────────────────────────────────────────

/** The house words (only the SEC's Purchase and Sale are allowed) and words of advice or prediction. */
const AI_BANNED = /\b(buy|buys|buying|bought|sell|sells|selling|take|takes|taking|took|taken|will|should|recommend\w*|advice|advis\w*|consider\w*|predict\w*|forecast\w*|expect\w*|target\w*|bullish|bearish|upside|downside|rally|undervalued|overvalued|opportunit\w*|you|your|confiden\w*|optimis\w*|pessimis\w*|signal\w*|outlook)\b/i;
const URL_RE = /https?:\/\/|\bwww\.|\b[a-z0-9-]+\.(com|gov|org|net|io|ai|co)\b/i;
const EMOJI_RE = /\p{Extended_Pictographic}/u;
const NUMBER_WORDS: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, dozen: 12, half: 0.5, single: 1, once: 1, twice: 2 };
const MULT: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, mn: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9 };

/** A number as written: its value, and how precisely it was written (for $1.2M against 1,234,567). */
export interface NumberToken { raw: string; value: number; tol: number }

/** Names that hold digits but are not figures: "10b5-1", "Form 4", "4/A". */
const NOT_FIGURES = /\b10b5-1\b|\bRule 10b5-1\b|\bForm 4\b|\b4\/A\b/gi;

/** Every number in a text: "1,200,000", "$1.2M", "-$27.3M", "25%", "1.5 million", "three". */
export function numberTokens(text: string): NumberToken[] {
  const t = text.replace(NOT_FIGURES, " ");
  const out: NumberToken[] = [];
  const re = /\$?(\d[\d,]*(?:\.\d+)?)(\s*(?:%|(?:thousand|million|billion|mn|bn)\b|[kmb]\b))?/gi;
  for (let m = re.exec(t); m; m = re.exec(t)) {
    const digits = m[1].replace(/,/g, "");
    const x = Number(digits);
    if (!Number.isFinite(x)) continue;
    const dec = digits.includes(".") ? digits.length - digits.indexOf(".") - 1 : 0;
    const suf = (m[2] ?? "").trim().toLowerCase();
    const mult = suf && suf !== "%" ? MULT[suf] ?? 1 : 1;
    out.push({ raw: m[0].trim(), value: x * mult, tol: 0.5 * Math.pow(10, -dec) * mult + 1e-9 });
  }
  for (const w of t.toLowerCase().match(/\b[a-z]+\b/g) ?? []) if (w in NUMBER_WORDS) out.push({ raw: w, value: NUMBER_WORDS[w], tol: 1e-9 });
  return out;
}

/** Every number in the facts: the numeric values and the numbers inside their strings (dates, tags). */
export function factNumbers(f: unknown): number[] {
  const out: number[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "number" && Number.isFinite(v)) out.push(Math.abs(v));
    else if (typeof v === "string") for (const n of numberTokens(v)) out.push(Math.abs(n.value));
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(f);
  return out;
}

export type AiCheck = { ok: true; text: string } | { ok: false; reason: string };

/** Check an AI text against the facts before it shows. Rejected text is never shown. */
export function checkAiSummary(raw: unknown, facts: InsiderFacts): AiCheck {
  const src = String(raw ?? "");
  if (/^\s*([-*#>\u2022]|\d+[.)])\s/m.test(src) || /\*\*|__|`|^#/m.test(src)) return { ok: false, reason: "it is not plain sentences (list or markdown)" };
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
    const v = Math.abs(n.value);
    if (!known.some((k) => Math.abs(k - v) <= n.tol)) return { ok: false, reason: `the number "${n.raw}" is not in the facts` };
  }
  return { ok: true, text };
}

// ── Store and calls ────────────────────────────────────────────────────────

export interface AiRecord { state: "pending" | "ok" | "rejected" | "failed"; text?: string | null; reason?: string | null; provider?: string | null; model?: string | null; atMs: number }
export interface AiSummaryStore {
  get(key: string): AiRecord | null;
  put(key: string, rec: AiRecord): void;
  /** Calls started since `ms` (every record written in that time is one call). */
  callsSince(ms: number): number;
}

export function memoryAiStore(): AiSummaryStore {
  const m = new Map<string, AiRecord & { startedMs: number }>();
  return {
    get: (k) => m.get(k) ?? null,
    put: (k, rec) => { const prev = m.get(k); m.set(k, { ...rec, startedMs: rec.state === "pending" || !prev ? rec.atMs : prev.startedMs }); },
    callsSince: (ms) => [...m.values()].filter((r) => r.startedMs >= ms).length,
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

export function createAiSummarizer(deps: SummarizerDeps) {
  const now = deps.now ?? (() => Date.now());
  const call = deps.call ?? realModelCall;
  const env = deps.env ?? (() => process.env);
  const perHour = deps.perHour ?? AI_CALLS_PER_HOUR;
  const log = deps.log ?? ((m: string) => console.warn(`[insiderSummaryAi] ${m}`));
  const inflight = new Map<string, Promise<void>>();

  async function run(key: string, symbol: string, facts: InsiderFacts, provider: AiProvider): Promise<void> {
    const started = now();
    try {
      const r = await call(aiPrompt(facts), provider);
      const chk = checkAiSummary(r.text, facts);
      if (chk.ok) deps.store.put(key, { state: "ok", text: chk.text, provider, model: r.model, atMs: now() });
      else {
        log(`${symbol}: AI summary rejected: ${chk.reason}`);
        deps.store.put(key, { state: "rejected", reason: `the AI text failed a check (${chk.reason})`, provider, model: r.model, atMs: now() });
      }
    } catch (e) {
      const why = String((e as Error)?.message ?? e).replace(/\s+/g, " ").slice(0, 140);
      log(`${symbol}: AI call failed after ${now() - started} ms: ${why}`);
      deps.store.put(key, { state: "failed", reason: `the AI call failed (${why})`, provider, model: null, atMs: now() });
    }
  }

  /**
   * The AI state for these facts, now: a kept answer (ok, rejected or failed, for 24 hours), "writing" while a call
   * runs, "not_set_up" with no key, "budget" past the hourly cap; otherwise a call is started (and "writing" returned).
   */
  function summary(symbol: string, facts: InsiderFacts, hash: string = factsHash(facts)): AiSummaryView {
    const provider = aiProvider(env());
    if (!provider) return view("not_set_up", { reason: "no ANTHROPIC_API_KEY or OPENAI_API_KEY on the server" });
    const key = `${symbol}|${hash}`;
    const t = now();
    const kept = deps.store.get(key);
    if (kept && t - kept.atMs < AI_TTL_MS) {
      if (kept.state === "pending") {
        if (inflight.has(key) || t - kept.atMs < AI_PENDING_MS) return view("writing", { provider });
        return view("failed", { reason: "the AI did not answer within 2 minutes", provider });
      }
      return view(kept.state, { text: kept.state === "ok" ? kept.text ?? null : null, reason: kept.reason ?? null, provider: kept.provider ?? provider, model: kept.model ?? null, atMs: kept.atMs });
    }
    if (inflight.has(key)) return view("writing", { provider });
    if (deps.store.callsSince(t - 3_600_000) >= perHour) return view("budget", { reason: `the app-wide limit of ${perHour} AI summaries an hour is reached` });
    deps.store.put(key, { state: "pending", atMs: t, provider });
    const p = run(key, symbol, facts, provider).finally(() => inflight.delete(key));
    inflight.set(key, p);
    return view("writing", { provider });
  }

  /** Wait for a running call (tests). */
  async function settle(): Promise<void> { await Promise.all([...inflight.values()]); }

  return { summary, settle };
}
