// Expanded coin card: every fact a meme-coin trader checks, the rule-book exit
// plan sized from the owner's bankroll, and a prompt to paste into their own AI.
// Rendered outside the card's toggle button (it holds an input and buttons).
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Copy, Check, Target, ExternalLink } from "lucide-react";
import type { CardBundle } from "@shared/cryptoBundle";
import { bundleLine } from "@shared/cryptoBundle";
import { CRYPTO_RULES } from "@shared/cryptoRules";
import { buildTradePrompt, type PlanSummary, type PromptCoin } from "@shared/exitPlan";
import { capOf } from "@shared/cryptoCap";
import { planEntryCap, planLines, poolLimit, ruleSize } from "@shared/cryptoSteps";
import { cryptoPlan, EXAMPLE_HEADING } from "@shared/cryptoPlan";
import { tierOddsLine, type TierId } from "@shared/cryptoTiers";
import { VERDICT_CODE_TEXT } from "@shared/cryptoVerdict";
import type { CryptoReplay } from "@shared/cryptoReplay";
import { fomoTokenUrl, FOMO_TOKEN_LINK_STATUS } from "@shared/fomoLink";

export type DeskCoin = PromptCoin & {
  fdv?: number | null;
  bundle?: CardBundle | null;
  socialScore?: number | null;
  bskyMentions1h?: number | null;
  pumpReplies?: number | null;
  risk: { maxPositionUsd: number } | null;
  verdictCode?: string | null;
};

const BANKROLL_KEY = "batcave.crypto.bankroll";

export function useBankroll(): [number | null, (n: number | null) => void] {
  const [v, setV] = useState<number | null>(() => {
    try { const n = Number(localStorage.getItem(BANKROLL_KEY)); return n > 0 ? n : null; } catch { return null; }
  });
  useEffect(() => {
    const on = (e: StorageEvent) => { if (e.key === BANKROLL_KEY) { const n = Number(e.newValue); setV(n > 0 ? n : null); } };
    window.addEventListener("storage", on);
    return () => window.removeEventListener("storage", on);
  }, []);
  return [v, (n) => {
    try { n && n > 0 ? localStorage.setItem(BANKROLL_KEY, String(n)) : localStorage.removeItem(BANKROLL_KEY); } catch { /* private mode */ }
    setV(n && n > 0 ? n : null);
  }];
}

const usd = (n: number | null | undefined, d = 1) => n == null || !Number.isFinite(n) ? "—"
  : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(d)}K` : `$${n.toFixed(0)}`;
const pct = (n: number | null | undefined, d = 0) => n == null || !Number.isFinite(n) ? "—" : `${n >= 0 ? "+" : ""}${n.toFixed(d)}%`;
const age = (m: number | null) => m == null ? "—" : m < 60 ? `${Math.round(m)}m` : m < 2880 ? `${(m / 60).toFixed(1)}h` : `${Math.round(m / 1440)}d`;
const auth = (b: boolean | null) => b == null ? "unread" : b ? "ACTIVE" : "revoked";

function Fact({ k, v, tone }: { k: string; v: string; tone?: "bad" | "good" | "warn" }) {
  const cls = tone === "bad" ? "text-rose-300" : tone === "good" ? "text-emerald-300" : tone === "warn" ? "text-amber-300" : "text-foreground";
  return (
    <div className="min-w-0 rounded bg-muted/25 px-1.5 py-1">
      <div className="truncate text-[10px] uppercase tracking-wide text-muted-foreground">{k}</div>
      <div className={`break-words font-mono text-[12px] leading-tight tabular-nums ${cls}`}>{v}</div>
    </div>
  );
}

async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select(); const ok = document.execCommand("copy"); ta.remove(); return ok;
  } catch { return false; }
}

export default function CoinDesk({ c }: { c: DeskCoin }) {
  const [bankroll, setBankroll] = useBankroll();
  const [draft, setDraft] = useState("");
  const [copied, setCopied] = useState<"ok" | "fail" | null>(null);
  const [fomo, setFomo] = useState<"ok" | "fail" | null>(null);
  // One tap into FOMO: the <a> navigates inside the gesture (window.open after
  // an await is refused by Safari and the Capacitor shell), and the mint is
  // copied best-effort so it can be pasted into FOMO's search if the per-token
  // pattern (shared/fomoLink.ts, unverified) lands on the home page. A link,
  // not an order: the desk never executes.
  const onOpenFomo = () => {
    void copyText(c.tokenAddress).then((ok) => { setFomo(ok ? "ok" : "fail"); setTimeout(() => setFomo(null), 4000); });
  };
  type PlanRecord = PlanSummary & { currentVersion?: string; versions?: Array<PlanSummary & { version: string }> };
  const sig = useQuery<{ exitPlan?: PlanRecord | null }>({ queryKey: ["/api/crypto/signals"], refetchInterval: 120_000 });
  const rec = sig.data?.exitPlan ?? null;
  const earlier = (rec?.versions ?? []).filter((v) => v.closed > 0 || v.open > 0 || v.noData > 0);

  const b = c.bundle;
  // The same cap the server scored and recorded the entry on (marketCap, else FDV): the plan levels and the liq/cap read stay on that number.
  const cap = capOf({ marketCap: c.marketCap, fdv: c.fdv ?? null });
  const liqToCap = c.liquidityUsd != null && cap.cap ? (c.liquidityUsd / cap.cap) * 100 : null;
  // Counted from the same entry cap as the card's face (the entry ceiling when the coin is above it).
  const levels = planLines(planEntryCap(c));
  // The rules give the size; a saved bankroll can only make it smaller. Nothing has to be typed (Build K, K1).
  const size = ruleSize(bankroll, poolLimit(c.risk?.maxPositionUsd, c.liquidityUsd));
  const sizeText = size.sizeUsd != null ? `$${size.sizeUsd.toLocaleString("en-US")} (${size.why})` : size.why;
  const showPlan = c.verdict === "ENTER" || c.verdict === "WATCH";
  const bLine = b ? bundleLine(b) : null;

  const onCopy = async () => {
    const social = c.socialScore != null ? `social score ${Math.round(c.socialScore)} (Bluesky ${c.bskyMentions1h ?? "unread"} mentions/1h, pump.fun ${c.pumpReplies ?? "unread"} replies)` : null;
    const ok = await copyText(buildTradePrompt({ ...c, bundleLine: bLine, socialLine: social }, sizeText));
    setCopied(ok ? "ok" : "fail");
    setTimeout(() => setCopied(null), 2500);
  };

  return (
    <div className="mt-1 space-y-2 rounded-xl border border-border/50 bg-card/40 p-3" data-testid="crypto-coin-desk">
      {showPlan ? (
        <div className="space-y-1" data-testid="crypto-exit-plan">
          <div className="flex items-center gap-1.5 text-[12px] font-semibold">
            <Target className="h-3.5 w-3.5 text-lime-300" />
            The plan{c.verdict === "WATCH" ? ", if it clears every rule" : ""}
          </div>
          <ul className="space-y-0.5 text-[12px] leading-snug">
            {levels.map((l) => (
              <li key={l.text} className={l.kind === "stop" ? "text-rose-300" : "text-foreground"}>{l.text}</li>
            ))}
          </ul>
          <p className="text-[12px]" data-testid="crypto-plan-size">
            <span className="text-muted-foreground">Size </span>
            {size.sizeUsd != null ? <><span className="font-mono font-semibold">${size.sizeUsd.toLocaleString("en-US")}</span><span className="text-muted-foreground"> · {size.why}</span></> : <span className="text-amber-300">{size.why}</span>}
          </p>
          <details data-testid="crypto-bankroll-box">
            <summary className="flex min-h-[44px] cursor-pointer items-center text-[12px] text-muted-foreground underline underline-offset-2">{bankroll ? `Change the saved bankroll, $${bankroll.toLocaleString("en-US")}` : "Size it from a bankroll instead (optional)"}</summary>
            <form className="flex items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); const n = Number(draft.replace(/[$,\s]/g, "")); if (n > 0) { setBankroll(n); setDraft(""); } }}>
              <input inputMode="decimal" placeholder="bankroll $" value={draft} onChange={(e) => setDraft(e.target.value)}
                className="h-11 w-32 rounded-md border border-border bg-background px-2 font-mono text-[13px]" aria-label="Bankroll in dollars" data-testid="crypto-bankroll-input" />
              <button type="submit" className="h-11 rounded-md bg-muted px-4 text-[12px] font-semibold">Save</button>
              {bankroll && <button type="button" className="h-11 px-2 text-[12px] text-muted-foreground underline" onClick={() => setBankroll(null)}>Clear</button>}
            </form>
          </details>
          <div className="pt-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">5 · Record</div>
          <div className="text-[11px] text-muted-foreground" data-testid="crypto-plan-record">
            plan record{rec?.currentVersion ? ` (rules ${rec.currentVersion})` : ""}: {rec ? rec.label : sig.isLoading ? "loading" : "unavailable (record not read)"}{rec?.ready && rec.medianPct != null ? ` · median ${pct(rec.medianPct, 1)} per $100 net` : ""}
          </div>
          {earlier.length > 0 && (
            <div className="text-[11px] text-muted-foreground" data-testid="crypto-plan-record-earlier">
              earlier rule versions, kept separately: {earlier.map((v) => `${v.version}: ${v.closed} closed, ${v.open} open${v.noData > 0 ? `, ${v.noData} no data` : ""}${v.ready && v.medianPct != null ? `, median ${pct(v.medianPct, 1)}` : ""}`).join(" · ")}
            </div>
          )}
        </div>
      ) : (
        <div className="text-[12px] text-muted-foreground">No plan: the desk reads this as PASS.</div>
      )}

      {showPlan && <LossLimitExample c={c} size={size} />}

      <button onClick={onCopy} className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-lime-400/40 bg-lime-400/10 text-[13px] font-semibold text-lime-200" data-testid="crypto-copy-prompt">
        {copied === "ok" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        {copied === "ok" ? "Copied. Paste it into your AI" : copied === "fail" ? "Copy blocked by the browser" : "Copy AI prompt"}
      </button>
      {c.chain === "solana" && c.tokenAddress && (
        <a href={fomoTokenUrl(c.tokenAddress)} target="_blank" rel="noopener noreferrer" onClick={onOpenFomo}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-sky-400/40 bg-sky-400/10 text-[13px] font-semibold text-sky-200" data-testid="crypto-open-fomo">
          <ExternalLink className="h-4 w-4" />
          {fomo === "ok" ? "Opening FOMO; mint copied for its search" : fomo === "fail" ? "Opening FOMO; clipboard blocked, use Address below" : "Open in FOMO (copies mint)"}
        </a>
      )}
      {c.chain === "solana" && c.tokenAddress && (
        <div className="text-[11px] text-muted-foreground">
          FOMO's per-token page pattern is {FOMO_TOKEN_LINK_STATUS}; if it lands on FOMO's home page, paste the copied mint into its search. Any order is yours to place there; the desk places none.
        </div>
      )}
      {/* Every reading in one grid, after the plan and the record: reference, not the first thing to read. */}
      <div className="pt-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Readings</div>
      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6" data-testid="crypto-coin-facts">
        <Fact k={cap.basis === "fdv" ? "cap (FDV)" : "cap"} v={usd(cap.cap)} />
        <Fact k="liq" v={usd(c.liquidityUsd)} />
        <Fact k="liq/cap" v={liqToCap == null ? "—" : `${liqToCap.toFixed(1)}%`} tone={liqToCap != null && liqToCap < 5 ? "warn" : undefined} />
        <Fact k="age" v={age(c.ageMinutes)} />
        <Fact k="vol 5m" v={usd(c.vol5m, 1)} />
        <Fact k="vol 24h" v={usd(c.vol24h, 0)} />
        <Fact k="buys/sells 5m" v={c.buys5m == null && c.sells5m == null ? "—" : `${c.buys5m ?? "?"}/${c.sells5m ?? "?"}`} />
        <Fact k="chg 5m" v={pct(c.chg5m)} tone={c.chg5m != null ? (c.chg5m >= 0 ? "good" : "bad") : undefined} />
        <Fact k="chg 24h" v={pct(c.chg24h)} tone={c.chg24h != null ? (c.chg24h >= 0 ? "good" : "bad") : undefined} />
        <Fact k="mint auth" v={auth(c.mintAuthorityActive)} tone={c.mintAuthorityActive ? "bad" : c.mintAuthorityActive === false ? "good" : "warn"} />
        <Fact k="freeze auth" v={auth(c.freezeAuthorityActive)} tone={c.freezeAuthorityActive ? "bad" : c.freezeAuthorityActive === false ? "good" : "warn"} />
        <Fact k="top 10" v={c.top10Pct == null ? "unread" : `${c.top10Pct.toFixed(1)}%`} tone={c.top10Pct == null ? "warn" : c.top10Pct > 45 ? "bad" : undefined} />
        <Fact k="LP locked" v={c.rcLpLockedPct == null ? "unread" : `${c.rcLpLockedPct}%`} tone={c.rcLpLockedPct == null ? "warn" : c.rcLpLockedPct < 50 ? "bad" : "good"} />
        <Fact k="creator buy" v={b?.state === "ok" && b.creatorBoughtPct != null ? `${b.creatorBoughtPct.toFixed(1)}%` : "unread"} tone={b?.state === "ok" ? undefined : "warn"} />
        <Fact k="launch block" v={b?.state === "ok" && b.sameBlockPct != null ? `${b.sameBlockWallets ?? "?"}w ${b.sameBlockPct.toFixed(1)}%` : "unread"} tone={b?.state === "ok" ? ((b.sameBlockPct ?? 0) >= 20 ? "bad" : undefined) : "warn"} />
        <Fact k="still held" v={b?.state === "ok" && b.stillHeldPct != null ? `${b.stillHeldPct.toFixed(1)}%` : "unread"} tone={b?.state === "ok" ? ((b.stillHeldPct ?? 0) >= 10 ? "bad" : undefined) : "warn"} />
        <Fact k="jupiter" v={c.jupState ?? "unchecked"} tone={c.jupState === "agree" ? "good" : c.jupState === "diverge" || c.jupState === "no-reliable-price" ? "bad" : "warn"} />
        <Fact k="boost" v={c.boosted ? "paid" : "none"} tone={c.boosted ? "warn" : undefined} />
      </div>
    </div>
  );
}

/** The owner's example at the plan's own size (shared/cryptoPlan.ts). Below the plan, and never called the plan. */
function LossLimitExample({ c, size }: { c: DeskCoin; size: { sizeUsd: number | null; why: string } }) {
  const code = c.verdictCode ? VERDICT_CODE_TEXT[c.verdictCode as keyof typeof VERDICT_CODE_TEXT] : null;
  const p = cryptoPlan(c, c.symbol, { cleared: c.verdict === "ENTER", heldWhy: c.verdict === "ENTER" ? null : `the desk's verdict is ${c.verdict}${code ? `: ${code}` : ""}`, size });
  // The graded record for coins with this much attention (the same read the record section makes; held five minutes).
  const rec = useQuery<CryptoReplay>({ queryKey: ["/api/crypto/replay"], staleTime: 5 * 60_000, retry: false });
  const odds = tierOddsLine(((rec.data as any)?.tiers?.tiers ?? null) as Array<{ id: TierId; line: string }> | null, c);
  return (
    <div data-testid="crypto-card-plan" className="rounded-md border border-border/50 bg-muted/20 p-2">
      <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{EXAMPLE_HEADING}</div>
      <p className="text-[12px] leading-snug text-foreground" data-testid="crypto-card-plan-summary">{p.summary}</p>
      {p.state === "ok" && (
        <div className="mt-1.5 space-y-1 text-[11px] leading-snug text-muted-foreground">
          <p><span className="text-foreground">Size.</span> {p.sizeLine}</p>
          <p><span className="text-foreground">Risk.</span> {p.riskLine}</p>
          <p><span className="text-foreground">Exit.</span> {p.exitLine}</p>
          {p.warnings.map((w) => <p key={w} className="text-amber-300" data-testid="crypto-card-plan-warning">{w}</p>)}
          {odds && <p data-testid="crypto-card-plan-odds"><span className="text-foreground">Coins like this one.</span> {odds}</p>}
          <p>Arithmetic on this coin's live numbers. Not a forecast; the desk places no orders.</p>
        </div>
      )}
    </div>
  );
}
