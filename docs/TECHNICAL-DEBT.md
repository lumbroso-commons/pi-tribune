# Technical Debt

Architectural issues, workarounds, and design compromises discovered during development. See `CLAUDE.md`'s Technical Debt Tracking section for the process.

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

## TD-0008: Observed flake — a real-`git`-subprocess test occasionally fails only under the full parallel suite run

- **Discovered**: 2026-12-07, during Milestone 3b, while verifying the full suite after adding the `tool_result` hook
- **Location**: `tests/witnesses/probes.test.ts` ("reports an empty index on a fresh repo...") and `tests/magistrate/engine.test.ts` ("runs a real witness probe when requested...") — both spawn a real `git` subprocess against a real temporary repo.
- **Issue**: One `npx vitest run` of the full suite failed these two tests (git probe calls returning `ok: false` / an empty result where a real git repo should have produced data); both files pass cleanly in isolation, and a second full-suite run immediately after was 130/130 green. Likely cause: Vitest's default parallel pool running many real-subprocess-spawning test files concurrently under transient resource contention (not yet root-caused — this is a first observation, not a diagnosis).
- **Impact**: Low — reproduced once in this session, not reliably; a real flake is still worse than a deterministic test, but nothing so far suggests a correctness bug in the probes themselves. Worth tracking even at low observed frequency, since these specific probes are what a future Magistrate/Appellate pass trusts for ground truth.
- **Workaround**: Re-running the full suite is enough to confirm green; this was not blocking.
- **Fix**: If this recurs, consider running the git-subprocess-backed test files in Vitest's `forks` pool (process isolation) rather than default threads, or add a retry specifically for these two tests rather than the whole suite.
- **Priority**: Low — revisit only if it recurs; logged now so a second occurrence isn't mistaken for a brand-new issue.

---

## TD-0009: `/vigil-review` makes one sidecar completion call per reviewable pair, not a real batch call

- **Discovered**: 2026-12-07, during Milestone 3b (Appellate review core, `src/appellate/engine.ts`)
- **Location**: `src/appellate/engine.ts` — `reviewSession()` loops `reviewPair()` once per pair, each its own `ctx.modelRegistry.complete()` exchange.
- **Issue**: ADR-0002 names "Frontier Model Batch Review" and ADR-0001 §Decision item 3 explicitly wants "Batch API support for Tier 3" (Anthropic Message Batches / OpenAI Batch / Vertex Batch) — an async, much-cheaper mechanism for reviewing many pairs at once. This milestone implements the review *logic* (pairing, prompt, judgment) correctly, but transports every pair through Pi's existing synchronous `complete()`, one call each, same as the Magistrate. For a session with many Tier-2-judged calls, `/vigil-review` is as slow and as expensive per-pair as Tier 2 itself, with none of batch pricing's savings.
- **Impact**: Low today (no production session has generated enough Tier-2-judged volume yet to make this costly), but it's the specific scoping gap this slice left open, not a silent one — this IS the item TD-0007/README's "not built yet" list already names, now named with its own tracking number.
- **Workaround**: `/vigil-review` is still fully correct, just not cost-optimal; nothing here blocks using it on a session of any size today.
- **Fix**: Add a real Batch API adapter (verify what Pi's `ModelRegistry`/`complete()` exposes toward this first, if anything, before assuming raw provider-HTTP calls bypassing Pi's own credential handling are even the right shape) and have `reviewSession` prefer it when available, falling back to today's one-call-per-pair loop otherwise.
- **Priority**: Low — revisit once a real session's Tier-2-judged call volume makes the cost/latency difference actually matter, or when Batch API work is explicitly scheduled.

---

## TD-0010: A flagged `precedentProposal` is reported, never persisted or ratified

- **Discovered**: 2026-12-07, during Milestone 3b (Appellate review core)
- **Location**: `src/appellate/types.ts`'s `PrecedentProposal`; `/vigil-review`'s output in `src/index.ts`.
- **Issue**: `QST-APPELLATE-CADENCE`'s accepted answer (Option B) specifies tightening precedents auto-apply (capped at K=5 unratified rules) and loosening precedents require human ratification via `/vigil-review` before taking effect. This slice gets as far as the Appellate model *proposing* a `precedentProposal` in its JSON output, written into `vigil-review-<session-id>.json` for a human to read — but nothing writes `vigil-precedents.json`, nothing auto-applies a tightening precedent, nothing offers a ratify/reject interaction for a loosening one, and nothing feeds a precedent back into the Magistrate's own prompt (`src/magistrate/prompt.ts`) so it could actually act on one.
- **Impact**: Low — a real gap against the ADR's full design, not a silent one; `/vigil-review`'s findings are still useful read directly even without this machinery.
- **Workaround**: Read `vigil-review-<session-id>.json` directly; there is no automation yet.
- **Fix**: The next Milestone 3b slice: design and implement `vigil-precedents.json`'s schema, the K=5 unratified-tightening cap (ADR-0002's own "flipping excess to a different option if exceeded" — needs its own interpretive call about which option to flip to), the ratify/reject interaction (extending `/vigil-review` or a new command), and wiring an accepted precedent into `buildMagistrateSystemPrompt()`/`buildMagistrateUserMessage()`.
- **Priority**: Medium — this is the part of Milestone 3b that actually closes the feedback loop back to Tier 2; everything built so far is groundwork for it.
