# Batcave: resume here

User default: conserve Computer credits without skipping necessary correctness or security checks.

## Start

1. Read this file, then `docs/OPERATING_FRAMEWORK.md` (owner's standing framework, 2026-11-24: the reader, the nine steps, the tab order, the checklist, the four checks), then `docs/MASTER_FIX_LIST.md` (what is left, in three groups: can be built now, needs live data, needs the owner; the history is in `docs/archive/`), then `docs/BATCAVE_STATE.md`. Do not reread the entire chat.
2. Run `git status --short` and inspect the latest relevant commit. Check the remote head before changing shared code.
3. Follow the newest user request. Verify only the facts needed for that request; a checkpoint is not proof of live health.
4. Search specific symbols and read bounded file ranges. Load older discussions only to resolve a concrete missing decision.

## Work within bounds

- One small, reviewable objective at a time. No full audit, rewrite, model council, background AI loop, or subagent by default.
  Exception set by the owner (2026-11-24): the scope check, code review and acceptance check in `docs/OPERATING_FRAMEWORK.md` section 3 are independent read-only agents and are required for tab work.
- Use deterministic scripts for polling, calculations, source health, and data validation. Do not ask an LLM to supervise every normal poll.
- Reuse verified work and cached evidence. Recheck time-sensitive claims when they affect today's decision.
- Stop repeated attempts after two failures of the same approach. Diagnose once, then report a blocker or propose a different approach.
- Run focused tests first. Build once per meaningful code milestone; repeat only after a relevant change or failure.
- Documentation-only changes do not require a build, server restart, or app deployment.
- Ask before expanding scope, incurring a new paid service, enabling recurring AI work, publishing, or destructive history changes.
- No exact credit promises: these are work limits, not a billing meter or enforceable credit cap.

## Preserve the product

- Name: Batcave. No emojis. Be concise, explain the verdict, risk, and next action.
- Preserve tabs: Signals, Chart, Models, Heatseeker, Trade Desk, Regime, Cosmos, News, Take Five, Edge Lab, Crypto.
- Equities and options: Schwab only (user decision 2026-10-08); no CBOE, no Yahoo; unavailable when Schwab cannot answer.
  Exception approved by the owner on 2026-12-12, for insider filings only: SEC EDGAR Form 4 and 4/A (sec.gov,
  data.sec.gov), read with the declared contact in env `SEC_USER_AGENT` (or, when unset, `BATCAVE_SEC_USER_AGENT`, the news feeds'
  variable; set by the owner in Railway; never asked for
  in chat, never hard-coded), at most 10 requests a second (`server/secEdgar.ts`). Its transaction labels use the
  SEC's own words, "Purchase" (P) and "Sale" (S), the one approved exception to the rule against the words buy and
  sell; they describe what insiders filed, never advice. Everything else stays Schwab only.
  Exception approved by the owner on 2026-12-13, for the Chart tab's dark pool section only (Active Flow): FINRA's
  free, official off-exchange data (`server/finraOffExchange.ts`). The daily Reg SHO file (consolidated NMS,
  cdn.finra.org/equity/regsho/daily/CNMSshvolYYYYMMDD.txt, keyless, posted by 6 PM ET the trade day) and the weekly
  OTC Transparency summary (api.finra.org, about 2 to 4 weeks late), which needs a free FINRA API key in env
  `FINRA_API_CLIENT_ID` and `FINRA_API_CLIENT_SECRET` (set by the owner in Railway; never asked for in chat, never
  hard-coded; without both nothing is called and the card says "not connected"). Neither gives a trade's price, so
  the levels are labelled inferred and never shown as prints. Options data stays Schwab only.
  Approved in principle by the owner on 2026-12-20, vendor not yet chosen: one paid trade-by-trade options feed (every
  trade with price, size, time, exchange, condition code and the bid and ask at that moment) for the flow sections
  only: sweeps, blocks, fill side, long-dated spreads and repeat buying, which chain totals cannot show. Before any
  code calls it: the owner picks the vendor from a written price and licence comparison (personal use against
  showing the data to other users), subscribes himself, and sets the key in Railway (never asked for in chat, never
  hard-coded; without it nothing is called and the card says "not connected"). Every figure from it names the feed.
  Levels, gamma and quotes stay Schwab only.
- Personal for now, built as if public (owner, 2026-12-20, 7:58 PM ET): the terminal is the owner's personal tool as
  of this date, and every screen is held to the quality and ease of use of a product open to the public.
- Words buy, sell and watch on levels (owner decision 2026-12-20): allowed in the personal edition only
  (`shared/edition.ts`), as rule-based labels on a level ("rule: buy zone", with the rule and its record one tap
  away), never as an instruction to a person and never without the level's graded record once it has one. The
  investor edition stays descriptive and `tests/quant/no-advice-language.test.ts` keeps guarding it; each
  personal-edition file that uses the words is added to that test's exempt list with its reason. Showing buy and
  sell levels to other users is a separate decision with legal weight and is not approved by this line.
- Forward model on the Models tab (owner decision 2026-12-20): a machine-learning or language-model forecast is
  allowed there (bear, base and bull paths). It is labelled as a model's output with its inputs and read time, never
  blended silently into the rule-based levels; every path is saved and graded against what happened, and the
  record shows beside it; "not ML" stays the label on everything that is not. A model key lives in Railway only.
  Its running cost is stated in the pull request that turns it on. This replaces "the desk calls no LLM" for the
  Models tab only; no other tab gains a model call by this line, and no background AI loop is approved.
- Crypto: public keyless data unless the user separately approves a keyed service.
- Crypto desk (standing directive 2026-10-27): the goal is a professional-grade, profitable meme-coin system where "profitable" is a measured label on the graded record, never a claim. Read `docs/CRYPTO_DESK.md` before any change under the Crypto tab; thresholds live only in `shared/cryptoRules.ts` (versioned, pinned); every crypto change gets an independent review briefed with `docs/REVIEWER_BRIEF.md`; the desk never executes.
- Crypto exit plan and AI prompt (user decision 2026-11-03): every ENTER shows the rule-book exit plan (trims, stop, liquidity and time stops from `shared/cryptoRules.ts` `exitPlan`/`sizing`), sized from one owner-entered bankroll, and graded on the sampled path (`shared/exitPlan.ts`, `server/exitPlanBook.ts`) under the same 50-sample gate. A "Copy AI prompt" button packs the card into a prompt the owner pastes into their own AI; the desk itself calls no LLM and votes no trades. The prompt may use direct trader language; the desk's own copy stays descriptive.
- Railway (user decision 2026-11-03): required variables are SCHWAB_CLIENT_ID, SCHWAB_CLIENT_SECRET and BATCAVE_ACCESS_KEY. The callback defaults to `https://$RAILWAY_PUBLIC_DOMAIN/api/schwab/oauth/callback` and the token key is generated on the attached volume (`$RAILWAY_VOLUME_MOUNT_PATH/.batcave/token.key`, beside the database) when BATCAVE_TOKEN_KEY is unset. Setting either variable still wins.
- Missing, stale, blocked, partial, and observed-zero data are different states. Never label failed collection as zero activity or healthy coverage.
- Scores are heuristics, not calibrated probabilities. Fifty graded observations alone do not prove tradable edge.
- Never embed brokerage secrets in browser or iOS code. Never request that the user paste keys into chat; use a secure credential workflow.
- Do not stage runtime database files, WAL/SHM files, token files, logs, or unrelated work. Stage explicit paths and inspect the staged diff.
- Verify repository visibility; do not assume it is private. A clean working tree does not mean history contains no secrets.
- Before mobile distribution or additional brokerage users, read `SECURITY.md`.
  Shared-account architecture is not multi-user-safe; never claim full security or NIST conformance from a successful build.

## Stop and save

Update `docs/BATCAVE_STATE.md` with: completed objective, evidence, tests, blockers, known risks, and exactly one next step.
Commit the scoped change and push only within the user's existing backup authorization.
Report what changed, what was actually verified, and what remains unverified. Stop when the objective is complete.

## Resume prompt

“Read AGENTS.md and docs/BATCAVE_STATE.md, compare the current repo state,
and continue only the next approved objective. Conserve credits; do not repeat
the full audit or start background AI monitoring.”
