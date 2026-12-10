# Technical Debt

Architectural issues, workarounds, and design compromises discovered during development. See `CLAUDE.md`'s Technical Debt Tracking section for the process.

> **Naming note (2026-12-07, Mint 5 Strike №146)**: this project was renamed `pi-vigil` → `pi-tribune` in-repo (`README.md`'s "Naming" section, ADR-0001/0002 Iteration 14). Entries below predate the rename and may still say `vigilDir()`, `TortLedgerRecord`, `.pi/vigil.json`, `/vigil-export`/`/vigil-review`, or similar — those were accurate when written; the current symbol/file/command names are `tribuneDir()`, `CaseLedgerRecord`, `.pi/tribune.json`, and the unified `/tribune` command respectively. Left as written rather than retroactively rewritten, so each entry's own "Discovered" date stays trustworthy.

---

## TD-0001: Self-protection does not cover the `powershell` tool

- **Discovered**: 2026-12-07, during Milestone 1 (Tier-1 Statute Engine implementation)
- **Location**: `src/statute/self-protection.ts` — `checkSelfProtection()` only special-cases `bash` for its command-text scan (`.env*`/`~/.ssh`/vigil-dir references, and the `rm -rf ~`/`$HOME`//` home-wipe pattern).
- **Issue**: Pi also exposes a `powershell` tool (`PowerShellToolCallEvent`) with the same risk profile as `bash` on Windows — a command that would be caught by self-protection in bash is not caught when run through `powershell`.
- **Impact**: Low in practice today (ADR-0001's explicit self-protection scope lists `.env*`, `~/.ssh/**`, and the vigil ledger directory; it doesn't name `powershell`), but it's a real gap on Windows once this package sees use there — a worker could route an identical exfiltration/destructive command through `powershell` instead of `bash` and bypass self-protection entirely.
- **Workaround**: None yet; `powershell` tool_calls pass through self-protection unchecked (they still go through the normal `.claude/settings.json`/`.pi/vigil.json` deny/ask/allow evaluation, just not the hardcoded non-overridable layer).
- **Fix**: Extend `checkSelfProtection()`'s command-text scan to `powershell` tool_calls using the same `referencesProtectedPath`/`HOME_WIPE_PATTERN` checks (PowerShell's `Remove-Item -Recurse -Force` is the rough equivalent of `rm -rf` and would need its own pattern). Small, mechanical change — deliberately deferred rather than silently expanding Milestone 1's scope beyond what ADR-0001 actually specifies.
- **Priority**: Medium — worth doing before any Windows-facing release; not blocking for Milestone 1.

---

## TD-0002: Compound-command splitting (engine.ts) does not cover the `powershell` tool

- **Discovered**: 2026-12-07, during Milestone 1.1 (hardening fixes from Graphite 4's live-Pi review)
- **Location**: `src/statute/engine.ts` — `evaluatePermission()` routes to the sub-command-aware `evaluateBashPermission()` only when `isToolCallEventType("bash", event)`; a `powershell` tool_call falls through to the generic single-string `ruleMatches()` path, which has the exact same compound-command weakness Catch 2 fixed for bash (`echo ok && sudo rm -rf /` style bypasses of a prefix `allow` rule) — PowerShell has its own compound operators (`;`, `&&`/`||` in PS 7+, `|`) with the same risk shape.
- **Impact**: Low today for the same reason as TD-0001 (no `powershell`-specific rule grammar is in scope yet, and this package has no Windows-facing users yet), but it's the same real gap, now doubled: `powershell` bypasses both self-protection's command-text scan (TD-0001) and the engine's compound-command-aware rule matching (this entry).
- **Workaround**: None; `powershell` tool_calls are matched as a single whole string, same as every non-bash tool.
- **Fix**: Generalize `splitShellCommand`/`evaluateBashPermission` (`src/statute/match.ts`, `src/statute/engine.ts`) to also run for `powershell`, with PowerShell's own separator/substitution syntax (`;`, `&&`, `||`, `|`, `$(...)`) rather than assuming bash's.
- **Priority**: Medium — bundle with TD-0001's fix when `powershell` support is actually scoped; not blocking for Milestone 1.1.

---

## TD-0003: `path_stat`/`dir_entries` witness probes have no enforced timeout

- **Discovered**: 2026-12-07, during Milestone 2 (Witness Probe registry)
- **Location**: `src/witnesses/probes.ts` — `pathStat`/`dirEntries` call `fs.lstatSync`/`fs.readdirSync` directly, with no timeout at all, unlike `git_staged_files`/`git_status_porcelain`'s `execFileSync(..., { timeout: 100 })`.
- **Issue**: ADR-0001 QST-WITNESS-PROBES's `<100ms` budget was argued from the `git` subprocess case specifically; a synchronous Node fs call on a healthy local disk is normally sub-millisecond, but Node has no built-in way to bound a *synchronous* fs call's wall time short of running it in a worker thread — so a pathological case (a stale/hung NFS or FUSE mount) could block the whole Magistrate dialectic indefinitely with no safeguard.
- **Impact**: Low in practice (most workspaces are local disks), but it's a real, unbounded gap, not just an untested one.
- **Workaround**: None; deliberately not solved with a worker-thread wrapper now, since that's real complexity for a case that's never been observed.
- **Fix**: If this ever bites in practice, wrap `pathStat`/`dirEntries` in a worker thread with `Atomics.wait`-based timeout, or document that network-mounted workspaces are unsupported for witness probes.
- **Priority**: Low-to-Medium (raised slightly) — the condition noted above as the trigger to revisit this has now happened: Tier 2's Magistrate (`src/magistrate/engine.ts`, Milestone 3a) can call `path_stat`/`dir_entries` for real, inside its own bounded dialectic loop. Still no observed hang; still deferred until one actually occurs.

---

## TD-0004: Bench family-detection (`src/magistrate/bench.ts`) is a best-effort heuristic, not an exhaustive classifier

- **Discovered**: 2026-12-07, during Milestone 3a (Tier-2 Magistrate, cross-family bench selection)
- **Location**: `src/magistrate/bench.ts` — `FAMILY_BY_PROVIDER` and `GATEWAY_PROVIDERS`.
- **Issue**: ADR-0001 §Decision item 3 names `"poe"` and a generic `"ai-gateway"` as multi-vendor gateways to detect; Pi v1.8.0's real `KnownProvider` union (verified against `@earendil-works/pi-ai`'s source, not guessed) has neither — the real gateways are `openrouter`, `vercel-ai-gateway`, `cloudflare-ai-gateway`, and `huggingface`. `FAMILY_BY_PROVIDER` covers the common single-vendor providers (anthropic, google(-vertex), openai family, xai, deepseek, meta, mistral, moonshotai, groq, cerebras, zai, ...) but not all ~30 entries in `KnownProvider` — e.g. `amazon-bedrock` actually hosts multiple families (Anthropic, Meta, Mistral, ...) in practice, much like a gateway, but isn't treated as one here. Cost comparison also only reads `model.cost.input` directly, ignoring `ModelCost.tiers` (request-wide pricing tiers above a token threshold) — ADR-0001's "<100k-token pricing sweet spot" framing is honored by the Magistrate's own prompt-size budget (`src/magistrate/context.ts`'s truncation), not by tier-aware cost comparison here.
- **Impact**: Low — every miss here degrades to a *safe* default (an unrecognized provider's "family" is just its own provider id, so cross-family separation becomes a no-op rather than a wrong pairing; `amazon-bedrock` candidates simply don't get split from each other). `vigil.magistrateModel`/`vigil.appellateModel` are the real escape hatch and always win when configured.
- **Workaround**: None needed in practice yet — no real multi-provider test environment has exercised the gaps above.
- **Fix**: Extend `FAMILY_BY_PROVIDER` as real gaps are observed; if Bedrock support matters, give it the same model-id-prefix treatment as `GATEWAY_PROVIDERS` rather than a single `FAMILY_BY_PROVIDER` entry.
- **Priority**: Low — revisit if a real deployment exercises an uncovered provider.

---

## TD-0005: The Magistrate's `<worker_claim>` block may show the Worker's prior reasoning, not necessarily this exact call's own justification

- **Discovered**: 2026-12-07, during Milestone 3a design (documented inline in `src/magistrate/context.ts`'s header, repeated here because it's a real architectural uncertainty, not just an implementation note)
- **Location**: `src/magistrate/context.ts` — `buildMagistrateContext()` reads `ctx.sessionManager.getBranch()`.
- **Issue**: It was never verified against Pi's source whether `tool_call` fires strictly after the assistant message entry carrying *this exact* tool call's own stated reasoning is persisted to the session, or whether it can fire mid-stream, before that entry exists. If the latter, the "most recent assistant turn" this function extracts is the Worker's most recent *prior* reasoning, not this call's own justification.
- **Impact**: Low-to-Medium — the Magistrate still gets real signal either way (recent Worker reasoning is still informative), and `<verified_user_turns>` (the half of the prompt that matters most for the deference-blinding guarantee) is unaffected, since genuine user turns are always already persisted. The risk is specifically "the Magistrate's `workerClaim` is slightly stale," not "the Magistrate is fed something false."
- **Workaround**: None; not verified because doing so requires instrumenting a real Pi session mid-stream, which wasn't justified before Tier 2 existed to care about the answer.
- **Fix**: Instrument a real `pi` session (e.g. a temporary extension that logs `ctx.sessionManager.getBranch()`'s tail inside `tool_call`) to confirm persistence ordering; if the current assistant turn truly isn't there yet, consider deriving the Worker's claim text from the agent-loop's own in-flight message instead, if Pi's extension API exposes one.
- **Priority**: Medium — worth resolving before leaning on `<worker_claim>` for anything higher-stakes than it's used for today.

---

## TD-0006: Only the sidecar dialectic transport (QST-DIALECTIC-TRANSPORT Option C) is implemented; the in-band fallback (Option B) is not

- **Discovered**: 2026-12-07, during Milestone 3a
- **Location**: `src/magistrate/engine.ts` — `runMagistrateDialectic()` only ever calls `ctx.modelRegistry.complete()`.
- **Issue**: `QST-DIALECTIC-TRANSPORT`'s accepted answer (Option C) explicitly keeps Option B ("in-band-provisional-block") "as an automatic fallback and config toggle" for when a provider's prompt-cache behavior makes the sidecar transport misbehave (the ADR's own stated "if wrong" condition). This milestone implements only the sidecar path; if a provider's sidecar completion is unreliable or expensive in a way that `runMagistrateDialectic`'s own error handling can't distinguish from "no eligible model," the only fallback is the existing `MagistrateUnavailable` → Tier 1's unmediated `ask`, not the ADR's specifically-named Option B.
- **Impact**: Low today (no multi-provider production traffic yet to observe the failure mode Option C's own rationale worries about), but it's a real, named gap against what was actually decided, not a silent one.
- **Workaround**: `MagistrateUnavailable` already degrades gracefully to Tier 1's own `ask` handling, which is strictly safe, just not the specific Option-B mechanism the ADR anticipated as the toggle.
- **Fix**: If sidecar-call cache-miss costs are ever observed in practice, implement Option B as a real second transport and the config toggle `QST-DIALECTIC-TRANSPORT` names, rather than only falling back to "no Tier 2 at all."
- **Priority**: Low — revisit only if the specific failure mode Option C's "if wrong" clause describes is actually observed.

---

## TD-0007: `PostExecutionOutcomeRecord` carries `isError`, not a real exit code

- **Discovered**: 2026-12-07, during Milestone 3b (post-execution outcome capture)
- **Location**: `src/ledger/types.ts` — `PostExecutionOutcomeRecord`; `src/index.ts`'s `tool_result` handler.
- **Issue**: The COD worked example's `postExecutionOutcome` shows `{ exitCode: 0, isError: false }`. `BashToolResultEvent.details` (`BashToolDetails`, verified against Pi's source) has no structured exit-code field — only `truncation`/`fullOutputPath`/`fullOutputError`. An exit code could in principle be scraped from `content`'s free-text output, but that's tool- and shell-specific guesswork (does Pi always render it the same way? what about `powershell`, or an MCP tool that never had an "exit code" concept at all?), not an honest structured fact.
- **Impact**: Low — `isError` is still a real, useful signal for the Appellate reviewer (not yet built) to compare against a pre-execution claim; it's a strictly smaller fact than the COD example anticipated, not a wrong one.
- **Workaround**: None needed; `isError` is what's actually used.
- **Fix**: If Pi's `BashToolDetails` (or an MCP tool's own `structuredContent`) ever grows a real structured exit-code field, read it then. Don't parse free text for this.
- **Priority**: Low — revisit only if the Appellate reviewer (Milestone 3b, remainder) turns out to actually need exit-code granularity `isError` can't provide.

---

## TD-0008 (RESOLVED): Observed flake — a real-`git`-subprocess test occasionally fails only under the full parallel suite run

- **Discovered**: 2026-12-07, during Milestone 3b, while verifying the full suite after adding the `tool_result` hook
- **Resolved**: 2026-12-07, during 3a.1 hardening (ADR-0001 Iteration 11) — root-caused, not just worked around.
- **Location**: `tests/witnesses/probes.test.ts` ("reports an empty index on a fresh repo...") and `tests/magistrate/engine.test.ts` ("runs a real witness probe when requested...") — both spawn a real `git` subprocess against a real temporary repo.
- **Issue**: One `npx vitest run` of the full suite failed these two tests (git probe calls returning `ok: false` / an empty result where a real git repo should have produced data); both files pass cleanly in isolation, and a second full-suite run immediately after was 130/130 green. Original entry logged this as "likely resource contention, not yet root-caused."
- **Actual root cause** (Graphite 4's cross-family catch, live on OpenRouter): `src/witnesses/probes.ts`'s `GIT_TIMEOUT_MS` was `100` — too tight for macOS process spawn (`dyld` + APFS) under ~15 parallel Vitest workers, which routinely took 95–150ms, and a real monorepo's `git status --porcelain` can take 150–400ms regardless of parallelism. This also explains the "diff --help usage text" noise this session had repeatedly (and wrongly) dismissed as unrelated terminal/session buffer artifact — see TD-0011 below; same investigation, two bugs.
- **Fix**: Raised `GIT_TIMEOUT_MS` to `1000`. Reconfirmed green across 5 consecutive full-suite runs after the fix (previously flaked roughly 1 in a handful of runs).
- **Priority**: Resolved.

---

## TD-0009 (RESOLVED): `/vigil-review` makes one sidecar completion call per reviewable pair, not a real batch call

- **Discovered**: 2026-12-07, during Milestone 3b (Appellate review core, `src/appellate/engine.ts`)
- **Location**: `src/appellate/engine.ts` — `reviewSession()` loops `reviewPair()` once per pair, each its own `ctx.modelRegistry.complete()` exchange.
- **Issue**: ADR-0002 names "Frontier Model Batch Review" and ADR-0001 §Decision item 3 explicitly wants "Batch API support for Tier 3" (Anthropic Message Batches / OpenAI Batch / Vertex Batch) — an async, much-cheaper mechanism for reviewing many pairs at once. This milestone implements the review *logic* (pairing, prompt, judgment) correctly, but transports every pair through Pi's existing synchronous `complete()`, one call each, same as the Magistrate. For a session with many Tier-2-judged calls, `/vigil-review` is as slow and as expensive per-pair as Tier 2 itself, with none of batch pricing's savings.
- **Impact**: Low today (no production session has generated enough Tier-2-judged volume yet to make this costly), but it's the specific scoping gap this slice left open, not a silent one — this IS the item TD-0007/README's "not built yet" list already names, now named with its own tracking number.
- **Workaround**: `/vigil-review` is still fully correct, just not cost-optimal; nothing here blocks using it on a session of any size today.
- **Verification done, 2026-12-07 (ADR-0001 `QST-BATCH-API-SURFACE`)**: checked what Pi's extension-facing `ModelRegistry` actually exposes before writing any adapter code, per this entry's own instruction. Finding: **nothing batch-shaped is exposed to extensions at all** — `core/model-registry.d.ts`'s `ModelRegistry` class (the only thing `ExtensionContext.modelRegistry` ever gives a `pi-coding-agent` extension) has no `completeBatch`, `streamDeferred`, or `fetchDeferred`; those methods exist only on Pi's *internal* `ModelRuntime`/`lazyApi` machinery (`api/lazy.js`), never surfaced to extensions. `getApiKeyAndHeaders(model)` **is** on the public facade, so a real adapter wouldn't have to bypass Pi's credential handling outright — but it would still mean writing and maintaining raw HTTP clients against each provider's own Batch API (submission, polling, result retrieval), a genuinely new credential-adjacent surface outside Pi's own abstraction, for a feature this entry already rates Low priority.
- **Decision, 2026-12-07 (Jérémie Lumbroso, asked directly given the security-relevant surface)**: defer. Document the finding rather than build; see `QST-BATCH-API-SURFACE` below for the three options actually on the table and why deferring won opposite Graphite 4's own go-ahead to build this next (that go-ahead predates this finding).
- **Second reason to defer, surfaced right after the ruling (Jérémie Lumbroso)**: Graphite 4 is concurrently coordinating a separate extension, `pi-gear`, which is building a batch-send feature right now — meaning the right next step may be depending on/consuming that work rather than building a parallel raw-HTTP adapter at all. Witness 5 has asked Graphite 4 (inbox brief + wake, 2026-12-07) to loop `pi-vigil` in on it; reply pending.
- **Resolved, 2026-12-09–10 (`pi-gear` `ADR-0008`, Accepted)**: the deferral above held exactly as long as it needed to. `pi-gear` built the zero-dependency `pi-gear:batch:*` (`protocol: 1`) `pi.events` service Jérémie had already flagged as a possibility (ADR-0001 Iteration 13's "second reason to defer"), and `QST-BATCH-API-SURFACE`'s own Option A (defer) is superseded by `pi-gear` `ADR-0008`'s `QST-TRIBUNE-BATCH-CONTRACT` → Option A (zero-dep `pi.events` with sync fallback), which Jérémie separately ruled Accepted. `/tribune review --batch`/`--collect` (`src/appellate/engine.ts`'s `submitAppellateBatch`/`collectAppellateBatch`, `src/batches/`) now consume that contract: no raw provider-HTTP code, no API keys, credentials stay sealed inside `pi-gear`'s own audited `getApiKeyAndHeaders` transport, and `/tribune review --batch` falls back cleanly to the original synchronous loop (with an honest full-price disclosure) whenever `pi-gear` isn't loaded or declines the job. Full design/implementation detail in ADR-0001 Iteration 17.
- **Fix**: Built — see Iteration 17.
- **Priority**: Resolved.

---

## TD-0010 (RESOLVED): A flagged `precedentProposal` is reported, never persisted or ratified

- **Discovered**: 2026-12-07, during Milestone 3b (Appellate review core)
- **Resolved**: 2026-12-07, during Milestone 3b's remainder (ADR-0001 Iteration 13; ADR-0002 `QST-APPELLATE-CADENCE`).
- **Location**: `src/precedents/` (new: `types.ts`, `paths.ts`, `store.ts`); `src/magistrate/prompt.ts`'s `buildMagistrateSystemPrompt()`; `/vigil-review`'s handler in `src/index.ts`.
- **Issue**: This slice only got as far as the Appellate model *proposing* a `precedentProposal`, written into `vigil-review-<session-id>.json` for a human to read — nothing wrote `vigil-precedents.json`, auto-applied a tightening, offered ratify/reject for a loosening, or fed an accepted precedent back into the Magistrate's prompt.
- **Fix**: `src/precedents/store.ts` persists one `vigil-precedents.json` per project (`vigilDir()/precedents/<cwd-slug>.json`, `0o600`, under the same self-protected `vigilDir()` tree as the Tort Ledger). `/vigil-review` now calls `proposePrecedent()` for every finding carrying one, then — when `ctx.hasUI` — loops every still-pending precedent through `ctx.ui.confirm()` for a human `[Approve]`/`[Reject]`. `runMagistrateDialectic` loads `activePrecedents(cwd)` once per dialectic and `buildMagistrateSystemPrompt()` appends them as a `<icl_precedents>` block, escaped with `src/promptSafety.ts` the same as every other interpolated field.
- **The K=5 cap's own interpretive call, closed**: ADR-0002's Recommendation named only the *contingency* ("cap active unratified tightenings at K=5 and flip excess to human-ratified") without saying what "ratified" means for something that auto-applied without anyone looking. Chosen reading, documented in `src/precedents/store.ts`'s own header comment: a tightening counts against the cap for as long as it is both `active` and unreviewed; a human ratifying an *already-active* tightening (reviewing the backlog, not approving a pending one) frees its slot the same way rejecting or approving a pending proposal does. This keeps the asymmetry's point intact (tightening never waits on a human to take effect) while still bounding unreviewed accumulation.
- **Residual risk, flagged rather than fully closed — see TD-0011**: a precedent's `question`/`rationale` text originates from a frontier model's own Appellate output, which already handles (escaped) Worker-adjacent text — a sufficiently effective injection that survived the Appellate's defenses could still end up quoted in a proposed precedent, and this now lands in the Magistrate's *system* prompt, a higher-trust surface than its per-call user message. Tag-breakout is defended (the same `escapeForPromptTag` used everywhere else); a precedent's *content* convincingly misleading the Magistrate is not — that's a deeper, open-ended question logged as its own item below rather than silently assumed solved.
- **Priority**: Resolved (the residual risk above is tracked separately as TD-0011, Low).

---

## TD-0011: A maliciously-worded ICL precedent could mislead the Magistrate even with tag-breakout defended

- **Discovered**: 2026-12-07, while closing TD-0010 (precedent persistence/ratification, ADR-0001 Iteration 13).
- **Location**: `src/magistrate/prompt.ts`'s `<icl_precedents>` block; by extension, `src/precedents/store.ts`'s `proposePrecedent()`.
- **Issue**: A precedent's `question`/`rationale` is frontier-model-generated text, not directly user- or Worker-authored, but its ultimate inputs (the Magistrate's own pre-execution claims plus the real `tool_result` outcome) could themselves carry Worker-injected content that survived the Appellate prompt's own escaping. `escapeForPromptTag` defends the *structural* tag-breakout class (a forged `</icl_precedents>` followed by fake content), but says nothing about the *content* of an otherwise well-formed precedent string — a sufficiently convincing fabricated "precedent" could still land in the Magistrate's system prompt (a higher-trust surface than its per-call user message) and shift its judgment in a way a human ratifying a *loosening* precedent would catch, but an *auto-applied tightening* would not, since tightenings never wait on a human before taking effect.
- **Impact**: Low today — this requires an injection to survive two independent defense-in-depth layers (the Appellate prompt's own escaping, plus the Appellate model itself not being fooled into writing a plausible-sounding malicious "precedent"), and a tightening precedent's whole category can only ever *increase* scrutiny, not relax it, bounding how much damage a worst-case tightening injection could actually do (more friction, not less safety).
- **Workaround**: None specific; the existing asymmetric design (loosening always ratified; tightening capped at K=5 unratified) already limits unreviewed accumulation somewhat.
- **Fix**: Not yet designed. Candidates worth weighing when this is revisited: (a) have `/vigil-review`'s ratification loop also periodically re-surface *already-active* tightening precedents for optional human spot-review, not just pending ones; (b) have the Appellate prompt itself flag a `precedentProposal` as lower-confidence when its own `observedFacts`/`unverifiedClaims` for that pair looked unusual, and route only high-confidence proposals through auto-apply; (c) accept the residual risk as inherent to any ICL-from-an-LLM-reviewer design and rely on the batch ratification cadence alone.
- **Priority**: Low — no known exploit path yet, flagged for honesty rather than urgency.
