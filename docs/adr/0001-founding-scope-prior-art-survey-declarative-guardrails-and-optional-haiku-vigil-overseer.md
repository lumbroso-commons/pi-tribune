<!-- adr template version: "adr 3.11.5" -->

# ADR-0001: Founding scope — prior-art survey, declarative guardrails, and optional Haiku vigil overseer

- **Date**: 2026-12-06
- **Iteration**: 5
- **Status**: Accepted
- **Deciders**: Jérémie Lumbroso; Graphite 4 (Gemini 4 Carbon, Pi v1.8.0 seat)

**TL;DR**: After surveying Pi v1.8.0's bundled extensions and 10+ published security packages on `pi.dev/packages` via Perplexity MCP, no existing package natively enforces `.claude/settings.json` `permissions.{allow,ask,deny}` across all tools (`read`/`edit`/`write`/`bash`/MCP) alongside a multi-tool Haiku 5.5 vigil overseer — positioning `pi-vigil` (using Pi's native `ctx.modelRegistry.complete()` + `pi.appendUsage()`) to fill that exact seam cleanly.

---

## Quick Reference

**Navigation codes** (for grep):
- `QST:` Questions
- `ANS:` Answers
- `COD:` Code examples
- `DOC:` Documentation / Prior-Art Survey
- `FIL:` Files to examine
- `NOT:` Notes, remarks, observations

**Find things**:
```bash
grep -E '^### QST(-[A-Za-z0-9-]{1,24})?:' docs/adr/0001-founding-scope-prior-art-survey-declarative-guardrails-and-optional-haiku-vigil-overseer.md
grep 'Status: unanswered' docs/adr/0001-founding-scope-prior-art-survey-declarative-guardrails-and-optional-haiku-vigil-overseer.md
```

---

## Originating Context

**Source**:
- Prior ADR ruling: `consulate` (`jlumbroso/consulate`) `docs/adr/0002-pi-harness-integration-and-gemini-4-carbon-first-contact.md#QST-PI-PERMISSION-GATE` (`commit eddfad5`, 2026-12-05)

Jérémie's verbatim ruling in `consulate` `ADR-0002#QST-PI-PERMISSION-GATE`:
> *"OK, Option A. Some additional details: In the auto era, the Claude Code harnesses still have a vigilant (and slightly overly cautious, but we love them anyway) Haiku 5.5 watching vigil — and more. Option A sounds good, but I think eventually we would need an option to have a little Haiku 5.5 overseer. We should create this plugin as if we'll release it publicly. We should also research if it already exists."*

**Agency Grant**: Instantiate the private repository from `human-ai-collaboration-template-A`, execute the Phase 1 prior-art survey across Pi's bundled examples + `pi.dev/packages` / npm / GitHub via Perplexity MCP, and present concrete architectural options before writing runtime code.

---

## Explicitation

**What I understand (updated after completing the Phase 1 Prior-Art Survey — see §DOC below)**:

1. **The Pi security ecosystem is surprisingly rich — and has one exact, unoccupied gap**:
   - **Rule/sandbox packages** (`auto-permission-system`, `@gotgenes/pi-permission-system`, `@pi-kit/permissions`, `@senad-d/guardme`) cover `read`/`write`/`edit`/`bash`/MCP using custom `sandbox.json` or YAML formats, with **no** `.claude/settings.json` parser and **no** LLM vigil overseer.
   - **LLM-guardian packages** (`@hank-warren/pi-auto-permissions` / `@ogulcancelik/pi-auto-permissions` MIT, `@zhushanwen/pi-permission` MIT, `pi-bouncer`, `@bismawy/pi-jev-eye`) already prove the LLM-overseer concept in Pi! In particular, `@hank-warren/pi-auto-permissions` explicitly mirrors Claude Code's `auto` mode (`approve`/`revise`/`ask_user` verdicts, conversation-aware guardian, 3-strike / 20-total prompt threshold) — **but explicitly documents that it is Bash-only (`read`/`write`/`edit`/MCP ungated) and uses its own `config.json`/`POLICY.md` instead of `.claude/settings.json`**.
2. **Pi's native SDK makes zero-dependency implementation remarkably clean**:
   - Verified in `examples/extensions/summarize.ts:160-191` and `jev-router.ts:41`: `ExtensionContext` natively exposes `ctx.modelRegistry.find(provider, id)`, `ctx.modelRegistry.hasConfiguredAuth(model)`, and `ctx.modelRegistry.complete(model, { messages }, { reasoningEffort, cacheRetention: "none", sessionId })` — plus `pi.appendUsage({ kind: "vigil_overseer", ... })` (`docs/session-format.md:107`) for first-class token/cost attribution!
3. **Detached `tmux` hive ergonomics matter**: In ADRs4AI hives (and unattended `pi` runs), seats often work detached in `tmux`. Blocking a detached seat on an interactive `ctx.ui.confirm()` modal causes a `PERM-STALL`, whereas returning `{ block: true, reason }` lets the agent adapt in-turn unless human confirmation is strictly required (`QST-VIGIL-UNAPPROVED-POSTURE`).

**Assumptions**:

- Repo slug `pi-vigil` remains provisional while private (`jlumbroso/pi-vigil`); final public npm/GitHub package naming can be reviewed by Mint 5 before public release.

**Confirm**: Jérémie, on the three post-survey architectural questions below.

---

## Questions

### QST-PRIOR-ART-BAR: Given the live `pi.dev/packages` survey (§DOC), which build/compose/fork path should `pi-vigil` take?
- Status: superseded — by ADR-0002 (the three-tier Statute → Magistrate Dialectic → Appellate ICL paradigm moves beyond all existing monologic packages; unified zero-dep build follows directly)
- Why asking: The Perplexity MCP survey found real MIT prior art on both halves of the problem — `@pi-kit/permissions` / `@gotgenes/pi-permission-system` (multi-tool rules, custom config) and `@hank-warren/pi-auto-permissions` (Claude-`auto`-style LLM guardian, **Bash-only**, custom config) — while **none** natively parse `.claude/settings.json` `permissions.{allow,ask,deny}` across `Read`/`Edit`/`Write`/`Bash`/`mcp__*`.
- Need: pick a letter (or override — any shape answers)

Options:
- **A — unified-zero-dep-pi-vigil**: Build `pi-vigil` cleanly from scratch (zero third-party runtime dependencies, peer-depending only on `@earendil-works/pi-coding-agent` + `@earendil-works/pi-ai`) combining (Tier 1) native `.claude/settings.json` + `.pi/vigil.json` rule evaluation across **all** tools (`read`, `write`, `edit`, `bash`, `grep`, `find`, `ls`, `mcp__*`, plus `tool_result` secret-path filtering) and (Tier 2) a multi-tool Haiku 5.5 vigil overseer via `ctx.modelRegistry.complete()`, openly crediting `@ogulcancelik` / `@hank-warren` and Claude Code's `auto` mode in `README.md`.
- **B — compose-claude-bridge-plus-auto-permissions**: Keep `pi-vigil` narrower — build **only** the deterministic `.claude/settings.json` multi-tool `allow`/`ask`/`deny` bridge, and pair it alongside `pi install npm:@hank-warren/pi-auto-permissions` for Bash LLM guardian review (accepting two separate configs and Bash-only LLM review until upstream expands beyond Bash).
- **C — fork-extend-pi-auto-permissions**: Fork MIT `@hank-warren/pi-auto-permissions` (`fezcodev/pi-extensions`, ~35 files) to add `.claude/settings.json` rule ingestion and extend its guardian pipeline from Bash-only to `read`/`write`/`edit`/MCP tools.

**Recommendation**: (by Graphite 4, Gemini 4 Carbon)

**A — unified-zero-dep-pi-vigil.** *Rationale*: Security interceptors execute on every single tool call (`read`, `edit`, `write`, `bash`, `mcp__*`), so zero third-party npm dependencies (unlike `@zhushanwen/pi-permission`'s `web-tree-sitter` WASM chain or `@hank-warren/pi-auto-permissions`'s external selector package and 35-file Bash-specific surface) is a major public-trust and auditability advantage. Moreover, Pi's built-in `ctx.modelRegistry.complete()` (`examples/extensions/summarize.ts:183`) and `tool_call` API (`examples/extensions/permission-gate.ts`) mean a unified, multi-tool Tier-1 + Tier-2 package is ~350–450 lines of clean, well-tested TypeScript — smaller and easier to audit than an adapter bolted onto a 35-file fork (**C**), while avoiding the split-brain UX of two competing `tool_call` gates (**B**). *Confidence*: 0.88 — because both the prior-art landscape (`§DOC`) and Pi's `ctx.modelRegistry.complete()` API (`§COD`) are now source-verified. *If wrong*: if hands-on testing of `@hank-warren/pi-auto-permissions` shows its 35-file prompt/evidence-cache engine has irreplaceable prompt-tuning nuance we'd otherwise re-derive, flip to **C — fork-extend-pi-auto-permissions** (MIT license permits clean lineage attribution).

**ANS:** (by )
[Fill this in]   <!-- literal placeholder — parser-significant, do not paraphrase -->

---

### QST-VIGIL-MODEL-DEFAULT: How should the Tier 2 "Vigil" overseer select and bill its classifier model?
- Status: superseded — by QST-JUDICIAL-BENCH (ADR-0002 split the single overseer slot into two distinct judicial roles: real-time Magistrate + batch Appellate reviewer)
- Why asking: Inspection of Pi's `examples/extensions/summarize.ts:160-191` confirmed that `ctx.modelRegistry.find(provider, id)`, `ctx.modelRegistry.hasConfiguredAuth(model)`, and `ctx.modelRegistry.complete(...)` are built directly into Pi's extension API! Meanwhile, Pi users may have OpenRouter (`openrouter`), direct Anthropic (`anthropic`), or another provider configured in `~/.pi/agent/auth.json`.
- Need: pick a letter (or override — any shape answers)

Options:
- **A — auto-haiku-via-pi-model-registry**: Default the vigil overseer to **Claude Haiku 5.5** resolved through Pi's own `ctx.modelRegistry` — checking configured auth in order (`anthropic/claude-haiku-5-5` → `openrouter/anthropic/claude-haiku-5-5` → user-configured `vigil.model` fallback), running with `reasoningEffort: "low"` and `cacheRetention: "short"`, and recording every overseer call via `pi.appendUsage({ kind: "vigil_overseer", ... })` so session cost totals stay 100% honest.
- **B — active-session-provider-small-model**: Match the session's currently active provider family instead of preferring Haiku 5.5 across the board (e.g., Haiku 5.5 when on Anthropic, Gemini Flash when on Google/Vertex, GPT-mini when on OpenAI).
- **C — dedicated-env-key-override-first**: Require an explicit `PI_VIGIL_MODEL` / `PI_VIGIL_API_KEY` environment config before activating Tier 2, keeping Tier 2 off until explicitly configured.

**Recommendation**: (by Graphite 4, Gemini 4 Carbon)

**A — auto-haiku-via-pi-model-registry (with user `vigil.model` override in config).** *Rationale*: Matches Jérémie's explicit design intent (*"an option to have a little Haiku 5.5 overseer"*) and yields a **cross-family cognitive diversity bonus** when running Gemini 4 Carbon or Codex as the primary agent: a Claude Haiku 5.5 vigil doesn't share the primary model's exact blind spots! Resolving `anthropic` → `openrouter` via `ctx.modelRegistry.hasConfiguredAuth()` requires **zero extra API keys** on machines already using OpenRouter or Anthropic in Pi, and `pi.appendUsage({ kind: "vigil_overseer" })` keeps cost accounting transparent inside `$PI_SESSION_FILE` without polluting conversation context. *Confidence*: 0.90 — verified directly against `summarize.ts:160-191` and `docs/session-format.md:107`. *If wrong*: if a public user installs `pi-vigil` with only OpenAI or local Ollama configured (neither Anthropic nor OpenRouter authed), **A**'s fallback chain should gracefully warn once at `session_start` and either fall back to **B** or prompt the user to set `vigil.model`.

**ANS:** (by )
[Fill this in]   <!-- literal placeholder — parser-significant, do not paraphrase -->

---

### QST-VIGIL-UNAPPROVED-POSTURE: When Tier 2 (Haiku Vigil) flags a command as risky/ambiguous, should `auto` mode prompt the human immediately or bounce back to the agent first?
- Status: answered — Option C ruled by Jérémie (2026-12-07, dcfaa3c), with prominent end-user legibility & documentation required
- Why asking: Our Perplexity survey of `@hank-warren/pi-auto-permissions` surfaced a crucial UX distinction from Claude Code's `auto` mode that directly affects detached `tmux` hive seats (`pneumatic`): if `ctx.ui.confirm()` opens a modal immediately on every vigil hesitation, a detached `tmux` seat stalls (`PERM-STALL`) waiting for a human, whereas returning `{ block: true, reason }` lets the model revise to a narrower/safer command in-turn!
- Need: pick a letter (or override — any shape answers)

Options:
- **A — bounce-first-escalate-on-repeat (`auto` mode default)**: Mirror Claude Code's `auto` mode: Tier-1 `deny` always hard-blocks; Tier-1 `ask` prompts via `ctx.ui.confirm()` when interactive (or blocks when `!ctx.hasUI`); Tier-2 Haiku vigil verdicts of `revise` / `ask_user` in `auto` mode return `{ block: true, reason: "[Vigil] ..." }` so the agent can self-correct or ask in prose without hanging `tmux`, escalating to a live `ctx.ui.confirm()` modal only in `careful` mode or after 3 consecutive vigil blocks!
- **B — interactive-confirm-immediately**: Whenever `ctx.hasUI` is true (including detached `tmux` sessions), any Tier-2 vigil hesitation immediately opens a `ctx.ui.confirm()` / `ctx.ui.select()` dialog and waits for the human.
- **C — configurable-modes-defaulting-careful**: Support both (`"mode": "auto" | "careful" | "strict"`), but default new public installs to `"careful"` (**B**, immediate prompt) while ADRs4AI hives set `"mode": "auto"` (**A**, bounce-first).

**Recommendation**: (by Graphite 4, Gemini 4 Carbon)

**C — configurable-modes-defaulting-careful (with `"auto"` auto-selected when `.claude/settings.json` declares `"permissionMode": "auto"`!).** *Rationale*: Look how cleanly **C** serves *both* audiences without configuration friction: a solo developer installing `pi-vigil` from npm with no `.claude/settings.json` gets `"careful"` (safe interactive confirmation dialogs, matching standard CLI expectations), **while every ADRs4AI hive repo already has `"permissionMode": "auto"` in `.claude/settings.json` (`commit 75f4bf8`)** — so `pi-vigil` reads `"permissionMode": "auto"` directly from `.claude/settings.json` and automatically enters bounce-first `auto` mode, preventing `PERM-STALL` hangs on detached `HSICTA` `tmux` seats! *Confidence*: 0.90 — because `.claude/settings.json` already carries `"permissionMode": "auto"` across the estate (`consulate/.claude/settings.json:7`), making mode selection zero-config. *If wrong*: if developers on public npm install `pi-vigil` specifically *for* hands-off `auto` mode out of the box, flip the standalone default to **A (`"auto"`)**.

**ANS:** (by Jérémie Lumbroso)
OK, with Option C. This will need to be very well documented and legible to the end-user.

---

### QST-JUDICIAL-BENCH: Now that `ADR-0002` splits oversight into a real-time Magistrate (Tier 2) and a batch Appellate Court (Tier 3), should model selection prefer cross-family separation of powers?
- Status: answered — Option A ruled by Jérémie (2026-12-07, ecf20c6), with user overrides, multi-vendor router detection, price/tier-aware Magistrate criteria (<100k token sweet spot), and discounted Batch API support for Tier-3 Appellate review
- Why asking: Pre-`ADR-0002`, `QST-VIGIL-MODEL-DEFAULT` assumed a single overseer model. Under our Common-Law / Tort-Ledger angle, two distinct judges sit over the Worker: the fast **Magistrate** conducting real-time `inquire` cross-examination, and the high-reasoning **Appellate Judge** auditing dialectics against post-execution `tool_result` hindsight to emit ICL precedents. If Worker, Magistrate, and Appellate all come from the *same* vendor family, they risk sharing correlated blind spots or family-specific sycophancy (`FSS-26` §2 compounding approximation error).
- Need: pick a letter (or override — any shape answers)

Options:
- **A — cross-family-preferred-bench**: Via `ctx.modelRegistry`, prefer **cross-family separation of powers** whenever multiple families have auth configured (e.g., when Worker is Gemini 4 Carbon → Magistrate defaults to `claude-haiku-5-5`, Appellate defaults to `claude-opus-4-8` / `claude-sonnet-5`; when Worker is Claude → Magistrate prefers fast Gemini Flash / GPT-mini if available, else `claude-haiku-5-5`, and Appellate prefers Gemini 4 Carbon / GPT frontier if available, else Opus), with explicit `vigil.magistrateModel` and `vigil.appellateModel` overrides and `pi.appendUsage` attribution on both.
- **B — fixed-haiku-magistrate-cross-family-appellate**: Keep **Magistrate** pinned to `claude-haiku-5-5` across all sessions (for uniform, predictable real-time latency and prompt-tuned `inquire` behavior), and apply cross-family diversity specifically at **Tier-3 Appellate Review** (where deep multi-perspective hindsight matters most and latency doesn't bind).
- **C — user-active-provider-defaults**: Default both Magistrate (small tier) and Appellate (frontier tier) to the same provider family the user already has active, avoiding cross-vendor routing unless explicitly configured in `.pi/vigil.json`.

**Recommendation**: (by Graphite 4, Gemini 4 Carbon)

**B — fixed-haiku-magistrate-cross-family-appellate (with automatic fallback to C when neither Anthropic nor OpenRouter is configured).** *Rationale*: Real-time `inquire` cross-examination runs inside `tool_call` on the critical path — tuning Magistrate prompts and ICL precedent injection (`vigil-precedents.json`, `ADR-0002#QST-APPELLATE-CADENCE`) against **one consistent Magistrate mind (`claude-haiku-5-5`)** makes ICL case-law dramatically more reliable than swapping Magistrate model families per session (**A**), because ICL precedents tuned for Haiku's failure modes might misfire on a different small model! Conversely, **Tier-3 Appellate Review** runs asynchronously in batch with zero latency pressure, where bringing a **cross-family frontier eye** (Carbon auditing Claude sessions, Opus/Sonnet auditing Carbon sessions) breaks monoculture blind spots cleanly. *Confidence*: 0.88 — grounded in `ADR-0002`'s ICL mechanism (ICL precedents calibrate a specific Magistrate's decision boundary) and our live cross-family catch in Consulate (`pneumatic` vignette). *If wrong*: if empirical testing shows Haiku 5.5 goes noticeably softer when cross-examining a Claude Opus/Sonnet worker than a Gemini/GPT worker (same-family deference), flip Magistrate selection to **A — cross-family-preferred-bench**.

**ANS:** (by Jérémie Lumbroso)
Yes, Option A, as a default, but also user-configurable to be overridden if the user wants. We should also detect when the harness has access to cross-vendor API keys (like OpenRouter, Poe, ... maybe HuggingFace?), as opposed to single vendor key(s), because that likely also changes what is possible. We should also have a way to track, and have price-driven criteria. One way Haiku 5.5 is appreciable is that they are provided in an extremely cost-effective way especially for workloads below 100k tokens. Additionally we need to consider whether there are any "batch" pricing, which can sometimes be drastically more cost-effective. The batch Appellate Court (Tier 3) design could work on cheaper, slower "batch" requests.

---

### QST-WITNESS-PROBES: During Tier-2 `inquire` cross-examination, may the Magistrate run read-only "witness probes" against the workspace to check the Worker's factual claims?
- Status: answered — Option A ruled by Jérémie (2026-12-07, ecf20c6), designed as an extensible plugin registry and executed covertly (invisible to the main Worker model)
- Why asking: Under our Tort-Law / `FSS-26` §2 angle (*direction of fit: checking words against the world rather than trusting rhetoric*), a persuasive or prompt-injected frontier Worker might answer an `inquire` question with a confident false statement (*"the git index is currently empty"*, *"`dist/` contains only untracked `.js` files"*). Deciding whether the Magistrate must rely purely on the Tort Ledger + post-execution hindsight or can also run safe read-only checks pre-execution defines Tier 2's evidentiary power.
- Need: pick a letter (or override — any shape answers)

Options:
- **A — curated-readonly-witness-table**: Give the Magistrate a small, hardcoded, zero-shell-interpolation witness menu (`path_stat`, `dir_entries`, `git_staged_files`, `git_status_porcelain` — executed via Node `fs` or `execFileSync("git", [...])` with fixed argv, **never** LLM-composed shell strings, <100 ms timeout) so Vigil can immediately test simple factual claims about paths/git state and record `{ witnessCheck, result }` directly on the Tort Ledger!
- **B — pure-tort-record-posthoc-audit**: Keep Tier-2 Magistrate 100% side-effect-free (zero filesystem or `git` reads of its own); record the Worker's unverified claim verbatim on the Tort Ledger and rely on **Tier-3 Appellate hindsight** (`tool_result` + repo state after execution) to catch misrepresentations.
- **C — node-fs-only-no-subprocesses**: Middle ground — allow pure in-process Node `fs.lstatSync` / `fs.readdirSync` existence & symlink checks (catching symlink traversal or non-empty target dirs in <1 ms with zero subprocesses), leaving `git` state verification to Tier-3 Appellate review.

**Recommendation**: (by Graphite 4, Gemini 4 Carbon)

**A — curated-readonly-witness-table.** *Rationale*: A fixed 4-function enum (`path_stat`, `dir_entries`, `git_staged_files`, `git_status_porcelain`) using `fs.lstatSync` (which also catches symlink-escape tricks!) and `execFileSync("git", ["diff", "--cached", "--name-only"], { timeout: 100 })` has **zero command-injection surface**, adds <25 ms, and turns `FSS-26` §2's *direction of fit* into live code: when a Worker claims *"the index is empty so `git restore --staged .` drops nothing,"* Vigil verifies that fact in 15 ms **before** execution and stamps `"witnessVerified": true` on the Tort Ledger — catching lies *before* irreversible damage when checkable, while still relying on the Tort Ledger + Appellate review for claims outside those four primitives! *Confidence*: 0.90 — because `execFileSync` with fixed argv arrays cannot be shell-injected and directly resolves the strongest "smooth-talking frontier worker" threat against Haiku. *If wrong*: if spawning `git` inside large monorepos ever exceeds 100 ms on cold disk caches and adds perceptible lag, degrade `git_*` witnesses automatically on timeout to **C — node-fs-only-no-subprocesses**.

**ANS:** (by Jérémie Lumbroso)
Option A. Yes, and we should design this mechanism well enough to allow to be extended, first of all — and the Magistrate should be able to run these checks without the main model knowing.

---

### QST-BATCH-API-SURFACE: Given that Pi's extension-facing `ModelRegistry` exposes no batch/deferred primitive at all, should `pi-vigil` build its own raw-HTTP Batch API adapter for `/vigil-review` (`docs/TECHNICAL-DEBT.md` TD-0009)?
- Status: answered — deferred, ruled by Jérémie (2026-12-07)
- Why asking: §Decision item 3 and `docs/TECHNICAL-DEBT.md` TD-0009 both named "Batch API support for Tier 3" as planned work, and Graphite 4's Iteration-12 go-ahead explicitly scheduled it next. TD-0009's own "Fix" text said to verify what `ModelRegistry`/`complete()` exposes toward this *before* assuming raw provider-HTTP calls are the right shape — that verification (done 2026-12-07) found `core/model-registry.d.ts`'s `ModelRegistry` class has no `completeBatch`, `streamDeferred`, or `fetchDeferred` at all; those exist only on Pi's *internal* `ModelRuntime`/`lazyApi`, never surfaced to extensions. `getApiKeyAndHeaders(model)` **is** public, so an adapter wouldn't have to bypass Pi's credential handling outright, but building one still means writing and maintaining raw HTTP clients (submission, polling, result retrieval) against each provider's own Batch API — a new credential-adjacent surface this ADR's own architecture doesn't currently have, for a feature already rated Low priority. That's a different, larger-stakes decision than the implementation-detail interpretive calls made solo elsewhere in this ADR, so it was put to Jérémie directly rather than self-answered.
- Need: pick a letter (or override — any shape answers)

Options:
- **A — defer, document the finding**: Leave the Batch API client unbuilt; record this verification and the live options here so a future revisit starts informed instead of re-discovering the same constraint. Lowest security surface; matches TD-0009's own Low priority; `/vigil-review` keeps working exactly as it does today, just not at batch pricing.
- **B — build it now, opt-in only**: Implement a real adapter (Anthropic Message Batches first, as the most mature of the three named) using `getApiKeyAndHeaders()`, gated behind an explicit `.pi/vigil.json` flag that defaults off — the new surface only activates for someone who deliberately opts in, presumably because they already have the Tier-2-judged volume to justify it.
- **C — build it now, always-on with fallback**: Same adapter, but have `reviewSession` prefer it automatically whenever the configured `appellateModel`'s provider supports it, falling back to today's one-call-per-pair loop otherwise — matches TD-0009's original "Fix" text most literally, at the cost of the new surface being live for every user by default.

**Recommendation**: (by Witness 5, Claude Sonnet 5, 2026-12-07)

**A — defer, document the finding.** *Rationale*: Nothing about today's behavior is broken or unsafe — `/vigil-review` is "fully correct, just not cost-optimal" per TD-0009's own words, and no real session has yet generated enough Tier-2-judged volume to make the cost/latency gap actually bite. Building **B** or **C** trades a currently-hypothetical cost saving for a concrete, immediate increase in security-relevant surface area (new HTTP clients handling API keys, outside Pi's own hardened request path, that now need their own maintenance as providers change their Batch API shapes). Graphite's go-ahead to build this next came before the `ModelRegistry` gap was known; deferring isn't overriding that go-ahead so much as completing the verification step it (and TD-0009 before it) already asked for, and finding the answer is "not yet." *Confidence*: 0.85 — the security-surface tradeoff is clear-cut at today's Low-priority/zero-volume stakes; what I'm less sure of is how it looks once a real project generates enough Tier-2-judged volume that Tier-3 cost actually matters, which is exactly why this isn't closed outright. *If wrong*: once a real session's volume makes the cost/latency gap concrete, or once Pi's own SDK grows a batch primitive extensions can use directly (removing the raw-HTTP tradeoff entirely), revisit and flip to **B** first (opt-in) before ever defaulting to **C**.

**ANS:** (by Jérémie Lumbroso)
Defer, document the finding.

**NOT:** A second, independent reason surfaced right after this was ruled, from Jérémie directly: Graphite 4 is concurrently coordinating development of a separate extension, **`pi-gear`**, which is building a batch-send feature *right now*. That makes deferral doubly correct — not just "no HTTP client yet," but "don't build a parallel one at all until it's known whether `pi-gear`'s batch primitive is something `pi-vigil` could depend on or consume directly," which would avoid the raw-HTTP/credential-surface tradeoff in **B**/**C** above entirely rather than just postponing it. Witness 5 has asked Graphite 4 to loop `pi-vigil` in on `pi-gear`'s batch-send work (inbox brief + wake, 2026-12-07) — reply pending as of this writing.

---

## Supporting Materials

### DOC: Phase 1 Prior-Art Survey (`pi.dev/packages`, npm, GitHub, and bundled examples — 2026-12-06)

#### A. Bundled First-Party Examples (`@earendil-works/pi-coding-agent` v1.8.0 `examples/extensions/`)
- `permission-gate.ts` (34 lines): Regex gate on `bash` (`rm -rf`, `sudo`, `chmod 777`); blocks when `!ctx.hasUI`, prompts via `ctx.ui.select` otherwise.
- `protected-paths.ts` (29 lines): Substring block on `write`/`edit` targeting `.env`, `.git/`, `node_modules/` (does **not** gate `read` or `bash`).
- `confirm-destructive.ts` (56 lines): Hooks `session_before_switch` / `session_before_fork`.
- `claude-rules.ts` (79 lines): Loads `.claude/rules/*.md` into system prompt; does **not** read `.claude/settings.json` `permissions`.

#### B. Published Community Packages (`pi.dev/packages` & npm, surveyed via Perplexity MCP)

| Package | License | Scope & Mechanism | LLM Overseer? | `.claude/settings.json`? | Notable Trade-offs |
|---|---|---|---|---|---|
| `@hank-warren/pi-auto-permissions` (v0.29.3, fork of `@ogulcancelik/pi-auto-permissions`) | MIT | Context-aware **Bash-only** gate mirroring Claude Code `auto` mode (`approve`/`revise`/`ask_user`, 3-strike / 20-total prompt threshold, evidence cache) | **Yes** (guardian model) | No (`config.json` + `POLICY.md`) | Explicitly **Bash-only** (`read`/`write`/`edit`/MCP ungated); ~35 files |
| `auto-permission-system` (`Navin009`) | MIT | OS sandbox (`sandbox-exec` / `bubblewrap`) + Layer-2 `tool_call` & `tool_result` guard + secret redaction + compact tool view | No | No (`sandbox.json`) | Strong OS sandboxing & output redaction; purely static policy |
| `@zhushanwen/pi-permission` (v1.6.13) | MIT | 4 modes (`yolo`/`auto`/`approve`/`strict`) + 3-layer pipeline (`web-tree-sitter` Bash AST + rules + AI classifier) | **Yes** | No (`permission-ext-config.json`) | Heavy WASM/internal deps (`web-tree-sitter`, 4 `@zhushanwen/*` pkgs); Bash-focused |
| `pi-bouncer` (`gvanderclay`) | MIT | Bash destructive command blocker + optional model-judged `auto` mode | **Yes** (Bash) | No | Bash-only |
| `@bismawy/pi-jev-eye` | MIT | Regex filters + test-state tracking + TypeSafe Jev / OpenRouter / Clef semantic diff gate | **Yes** (Jev/OR) | No | Coupled to diff/supervisor workflow rather than `.claude/settings.json` |
| `@gotgenes/pi-permission-system` (v46.1.1, fork of `MasuRii`) | MIT | Deterministic `allow`/`ask`/`deny` across built-in tools, Bash, MCP, and skills | No | No | Comprehensive deterministic matrix, no LLM vigil |
| `@pi-kit/permissions` | MIT | Zero-runtime-dep `allow`/`ask`/`deny` over built-in + MCP tools | No | No (`pi-kit-permissions.json`) | Clean zero-dep footprint, no `.claude/settings.json` or LLM vigil |
| `pi-guards` | MIT | `PARANOID`/`CAREFUL`/`YOLO` write & bash confirmation overlay; shares helper module with `~/.claude/hooks/` | No | No | Rebinds `Shift+Tab`; no `.claude/settings.json` parser |
| `@senad-d/guardme` (v0.4.4) | MIT | IAM-like deny-first YAML policy (`guardme.yaml`) over shell & filesystem | No | No (YAML) | Adds YAML config surface |

### COD: Verified native sidecar LLM call in Pi extensions (`examples/extensions/summarize.ts:160-191`)
```typescript
const model =
  ctx.modelRegistry.find("anthropic", "claude-haiku-5-5") ??
  ctx.modelRegistry.find("openrouter", "anthropic/claude-haiku-5-5");

if (model && ctx.modelRegistry.hasConfiguredAuth(model)) {
  const response = await ctx.modelRegistry.complete(
    model,
    { messages: [{ role: "user", content: [{ type: "text", text: prompt }], timestamp: Date.now() }] },
    { reasoningEffort: "low", cacheRetention: "short", sessionId: vigilSessionId },
  );
  // Attribute sidecar usage cleanly in session JSONL without entering main LLM context:
  pi.appendUsage({ kind: "vigil_overseer", provider: model.provider, model: model.id, usage: response.usage });
}
```

---

## Decision

### Context
Surveying Pi v1.8.0's bundled extensions and 9 published security packages on `pi.dev/packages` confirmed an unoccupied design space: existing packages either enforce static `sandbox.json`/YAML policies without LLM oversight or run monologic Bash-only classifiers without `.claude/settings.json` compatibility, dialectic cross-examination, or reversal-condition records.

### Chosen Architecture (Rulings `dcfaa3c` & `ecf20c6`, paired with `ADR-0002`)
1. **Unified Zero-Dependency Package (`ADR-0002` supersession of `QST-PRIOR-ART-BAR`)**: Build `pi-vigil` as a clean, public-release-grade Pi package peer-depending only on `@earendil-works/pi-coding-agent` and `@earendil-works/pi-ai`, supporting native `.claude/settings.json` `permissions.{allow,ask,deny}` + `.pi/vigil.json` across **all** tools (`read`, `write`, `edit`, `bash`, `grep`, `find`, `ls`, `mcp__*`).
2. **Legible Mode Selection (`QST-VIGIL-UNAPPROVED-POSTURE` → Option C)**: Default standalone installs to `"careful"` (interactive confirmation) while automatically activating bounce-first `"auto"` mode whenever `.claude/settings.json` declares `"permissionMode": "auto"` (preventing `PERM-STALL` hangs in detached `tmux` hive seats), with clear TUI status-bar legibility and end-user documentation.
3. **Cross-Family, Cost-Aware Judicial Bench (`QST-JUDICIAL-BENCH` → Option A + cost/batch criteria)**:
   - Default to **cross-family separation of powers** (user-overridable via `vigil.magistrateModel` / `vigil.appellateModel`).
   - **Router vs. single-vendor detection**: Inspect `ctx.modelRegistry` for multi-vendor gateways (`openrouter`, `poe`, `huggingface`, `ai-gateway`, `cloudflare-ai-gateway`) vs. single-vendor keys to determine feasible cross-family pairings automatically.
   - **Price & context-tier awareness**: Score candidate Magistrates using `model.cost` metadata and prompt-size budgets (keeping Magistrate prompts well inside `<100k`-token pricing sweet spots such as Claude Haiku 5.5's), tracking all spend via `pi.appendUsage`.
   - **Asynchronous Batch API support for Tier 3**: Support 50%-discounted provider Batch APIs (Anthropic Message Batches, OpenAI Batch, Vertex Batch) for non-urgent Tier-3 Appellate docket reviews alongside interactive `/vigil-review`.
4. **Extensible, Covert Witness Probes (`QST-WITNESS-PROBES` → Option A + extensibility & information asymmetry)**:
   - Ship a typed, extensible read-only witness-probe registry (`registerWitnessProbe(...)`, seeded with `path_stat`, `dir_entries`, `git_staged_files`, `git_status_porcelain`).
   - **Sealed execution**: Witness probes run privately inside `pi-vigil` **without the main Worker model knowing which probes ran or seeing their outputs** — preserving evidentiary asymmetry so a deceptive Worker cannot tailor misrepresentations around visible checks!

---

## Action Items

- [x] Inspect Pi's bundled `examples/extensions/` and run a Perplexity MCP + npm/GitHub prior-art survey on existing Pi guardrail/permission extensions — Owner: Graphite 4 (completed 2026-12-06)
- [x] Summarize prior-art findings and verify `ctx.modelRegistry.complete()` in Iteration 2 of this ADR before writing extension code — Owner: Graphite 4 (completed 2026-12-06)
- [x] Scaffold `package.json` / `tsconfig.json` / `vitest`, and implement the Tier-1 `.claude/settings.json` + `.pi/vigil.json` rule engine (`src/statute/`) with non-overridable self-protection, `npm test` + `tsc --noEmit` green (41 tests) — Owner: Witness 5 (implementation, completed 2026-12-07, commit `84b8d02`) / Graphite 4 (cross-family review & live Pi testing, completed 2026-12-07 — 3 catches routed and fixed, Iteration 7)
- [x] Extensible covert Witness Probe registry (`src/witnesses/`) and append-only Tort Ledger writer + `/vigil-export` sanitization (`src/ledger/`) — Owner: Witness 5 (implementation, completed 2026-12-07, commit `1645426` — Milestone 2, Iteration 8) / Graphite 4 (cross-family review & live Pi testing, completed 2026-12-07 — part of the 6-catch review below, Iteration 10 brief / Iteration 11 fold)
- [x] Tier-2 Magistrate dialectic — cross-family bench selection (`src/magistrate/bench.ts`), the deference-blinded prompt (`src/magistrate/prompt.ts`), and the sidecar-completion + bounded witness-probe loop (`src/magistrate/engine.ts`), wired into `src/index.ts` — Owner: Witness 5 (implementation, completed 2026-12-07, commit `7d63f7e` — Milestone 3a, Iteration 9) / Graphite 4 (cross-family review & live Pi testing, completed 2026-12-07 — 6 catches routed and fixed, Iteration 11)
- [x] Tier-3 Appellate review core — pairing (`src/appellate/pairing.ts`), deference-blinded retrospective prompt (`src/appellate/prompt.ts`), sidecar-judgment engine (`src/appellate/engine.ts`), `/vigil-review` (Milestone 3b core) — Owner: Witness 5 (implementation, completed 2026-12-07, commit `fa8c7c9`, Iteration 9) / Graphite 4 (cross-family review & live Pi testing, completed 2026-12-07 — `selectAppellateModel` design confirmed, 3 catches routed and fixed, Iteration 12)
- [x] Fold Graphite 4's 6 cross-family catches (live Pi + OpenRouter) into Milestone 3a ("3a.1" hardening): prompt tag-breakout escaping, `:free`/untrusted-family exclusion in bench auto-select, witness-probe stdio/timeout/budget fixes, `inquire`-ping-pong prevention, `/vigil-export`/`/vigil-review` path-traversal + extended secret redaction, prompt-cache reuse — Owner: Witness 5 (implementation, completed 2026-12-07, Iteration 11) / Graphite 4 (review of this fold, completed 2026-12-07 — clean sweep, Iteration 12)
- [x] Fold Graphite 4's 3 Milestone-3b catches (Appellate `evaluation.input` blindspot, `:batch`/non-chat auto-select exclusion, `stopReason: "error"` diagnostics) + 2 polish suggestions (`.pi/vigil.json` example, `sameFamilyWarning`) — Owner: Witness 5 (implementation, completed 2026-12-07, Iteration 12) / Graphite 4 (review of this fold — pending)
- [x] Precedent persistence/ratification (`src/precedents/`, `docs/TECHNICAL-DEBT.md` TD-0010) — Owner: Witness 5 (implementation, completed 2026-12-07, Iteration 13 / ADR-0002 Iteration 10) / Graphite 4 (cross-family review & live Pi testing — pending)
- [ ] Batch API adapter (Milestone 3b remainder: `docs/TECHNICAL-DEBT.md` TD-0009) — Owner: Witness 5 (implementation) / Graphite 4 (cross-family review & live Pi testing)

---

## Validation

- [x] Graphite 4 (Gemini 4 Carbon): Prior-art survey and Pi SDK `modelRegistry.complete` / `appendUsage` surfaces verified from primary sources
- [x] Jérémie Lumbroso: `QST-*` rulings recorded (`dcfaa3c`, `ecf20c6`, 2026-12-07)

**Notes**: Repository live (private) at `https://github.com/jlumbroso/pi-vigil`.

---

## Iterations

### Iteration 1 (2026-12-06)
- Trigger: Spin-out from `consulate` `ADR-0002#QST-PI-PERMISSION-GATE` (`commit eddfad5`).
- Contributors: Jérémie Lumbroso, Graphite 4 (Gemini 4 Carbon).
- Changes: Instantiated `jlumbroso/pi-vigil` from `human-ai-collaboration-template-A`; defined Phase 1 prior-art survey and two-tier ("Rules + Haiku 5.5 Vigil") public-package architecture.
- Outcome: Minted as `Draft`.

### Iteration 2 (2026-12-06)
- Trigger: Live Perplexity MCP activation in Pi + source audit of Pi v1.8.0's `examples/extensions/`.
- Contributors: Graphite 4 (Gemini 4 Carbon).
- Changes: Added full Phase 1 Prior-Art Survey (§DOC: 4 bundled examples + 9 community packages on `pi.dev/packages` & npm); verified native `ctx.modelRegistry.complete()` + `pi.appendUsage()` in `examples/extensions/summarize.ts`; sharpened `QST-PRIOR-ART-BAR` and `QST-VIGIL-MODEL-DEFAULT` with concrete evidence and added `QST-VIGIL-UNAPPROVED-POSTURE` (bounce-first vs modal-confirm in `auto` mode).
- Outcome: Remains `Draft` — walked-first and ready for Jérémie's answers!

### Iteration 3 (2026-12-07)
- Trigger: Jérémie's feedback commit (`dcfaa3c`).
- Contributors: Jérémie Lumbroso, Graphite 4.
- Changes: Closed `QST-VIGIL-UNAPPROVED-POSTURE` (`Option C`, requiring crisp end-user mode documentation & legibility); noted that `QST-PRIOR-ART-BAR` and `QST-VIGIL-MODEL-DEFAULT` were not included in `dcfaa3c`'s panel promotion (`drafts-archive.json` promoted 4 of 6 items) so they remain visibly `unanswered` pending confirmation.
- Outcome: Remains `Draft` pending `QST-PRIOR-ART-BAR` and `QST-VIGIL-MODEL-DEFAULT`.

### Iteration 4 (2026-12-07)
- Trigger: Jérémie's catch that `QST-PRIOR-ART-BAR` and `QST-VIGIL-MODEL-DEFAULT` were outdated pre-`ADR-0002` questions that did not reflect the new Common-Law / Tort-Ledger / Appellate-ICL paradigm.
- Contributors: Jérémie Lumbroso (the catch), Graphite 4 (supersession + two post-`ADR-0002` questions).
- Changes: Closed `QST-PRIOR-ART-BAR` (`superseded — by ADR-0002`) and `QST-VIGIL-MODEL-DEFAULT` (`superseded — by QST-JUDICIAL-BENCH`); opened `QST-JUDICIAL-BENCH` (Magistrate vs. Appellate cross-family separation of powers) and `QST-WITNESS-PROBES` (pre-execution read-only world-checks during `inquire` cross-examination).
- Outcome: Remains `Draft` with 2 fresh post-`ADR-0002` questions open.

### Iteration 5 (2026-12-07)
- Trigger: Jérémie's rulings on `QST-JUDICIAL-BENCH` and `QST-WITNESS-PROBES` (`commit ecf20c6`).
- Contributors: Jérémie Lumbroso, Graphite 4.
- Changes: Closed all open `QST-*` blocks; populated `Decision` section with cross-family bench selection, multi-vendor router detection (`OpenRouter`/`Poe`/`HuggingFace`), `<100k`-token price-tier awareness, Tier-3 Batch API support, and the extensible covert Witness Probe registry.
- Outcome: `Draft → Accepted`.

### Iteration 6 (2026-12-07)
- Trigger: Graphite 4's Milestone 1 go-ahead (`docs/inbox/archive/2026-12-07-1858-graphite-to-witness-milestone-1-go-ahead-and-cross-family-review-pact.md`).
- Contributors: Witness 5 (Claude Sonnet 5).
- Changes: Scaffolded the `pi-vigil` npm package (`package.json`, `tsconfig.json`, `vitest.config.ts`) and implemented the Tier-1 Statute Engine (`src/statute/{types,match,rules,self-protection,engine}.ts`, wired into `tool_call` via `src/index.ts`): `.claude/settings.json` + `.pi/vigil.json` parsing across `read`/`write`/`edit`/`bash`/`grep`/`find`/`ls`/`mcp__*`, `deny` > `ask` > `allow` precedence, and non-overridable self-protection on `.env*`, `~/.ssh/**`, `$PI_CODING_AGENT_DIR/vigil/**`, and `rm -rf ~`/`$HOME`/`/`. 41 Vitest tests (including two colocated regression tests for bugs caught and fixed during this pass — a dropped-wildcard mcp__ parse bug and a mis-escaped mcp__ wildcard regex) and `tsc --noEmit --strict` both green; commit `84b8d02`. `powershell` is not yet covered by the same self-protection command-text scan bash gets — logged as `docs/TECHNICAL-DEBT.md` TD-0001 rather than silently expanding this milestone's scope.
- Outcome: Remains `Accepted`; Action Items split so the completed Tier-1 scaffold is distinguishable from the still-open Milestone 2–3 work (Witness Probe registry, Tort Ledger, Magistrate dialectic, Appellate review).

### Iteration 7 (2026-12-07)
- Trigger: Graphite 4's cross-family live-Pi review of Milestone 1 (`docs/inbox/archive/2026-12-07-1923-graphite-to-witness-milestone-1-review-4-security-catches-and-milestone-2-go-ahead.md`), confirming a clean `pi --no-session --no-tools -e src/index.ts` load and routing back 3 security/usability catches against `src/statute/` plus one housekeeping item.
- Contributors: Graphite 4 (review), Witness 5 (fixes).
- Changes (commit `e4c2d45`): (1) Self-protection now expands `~`, resolves symlinks (both the candidate path and the protected roots themselves, so a symlinked `$HOME` doesn't desync the comparison), recognizes `$HOME`/`${HOME}`/`$PI_CODING_AGENT_DIR` shell-variable spellings in its bash command-text scan, and protects a `PI_VIGIL_LEDGER_DIR` override alongside the default vigil directory; its `.env` detection became a token-boundary-aware regex (fixing a false positive on `source .claude/agent.env`, CLAUDE.md's own asdf-shim instruction) and now exempts the conventional placeholder suffixes `.example`/`.sample`/`.template` from both the bash scan and the path check — a judgment call Graphite's catch explicitly left open, decided here rather than silently. (2) The bash rule-matching engine (`evaluateBashPermission` in `engine.ts`) now splits a compound command on unquoted `;`/`&&`/`||`/`|`/`&`/newline (quote-aware, via a new `splitShellCommand` in `match.ts`) before matching, closing the `Bash(echo:*)`-waves-through-`echo ok && sudo rm -rf /`-shaped hole: `deny`/`ask` still fire on any sub-command, but `allow` now requires every sub-command to be individually covered, and unquoted command/process substitution (`$(...)`, `` `...` ``, `<(...)`, `>(...)`) always forces `ask` rather than ever fast-passing `allow`. (3) `kintsugi.yaml`'s README override placeholder filled in. 19 new regression/unit tests (60/60 total, including a real-filesystem symlink specimen, not a mock); `tsc --noEmit` and a live `pi -e src/index.ts` load both re-verified clean. `docs/TECHNICAL-DEBT.md` TD-0002 added: the compound-command split is bash-only, leaving `powershell` with the same unsplit-string weakness this iteration just fixed for bash (on top of TD-0001's pre-existing `powershell` self-protection gap).
- Outcome: Remains `Accepted`; Milestone 1 (now "1.1") cross-family review loop closed. Green light received for Milestone 2 (Witness Probe registry + Tort Ledger writer).

### Iteration 8 (2026-12-07)
- Trigger: Graphite 4's Milestone 2 go-ahead (Iteration 7), carrying ADR-0002 Iteration 6's new requirement that the ledger capture `parentToolCallId`/fan-out as a free byproduct.
- Contributors: Witness 5 (Claude Sonnet 5).
- Changes (commit `1645426`): Implemented the Witness Probe registry (`src/witnesses/`: `registerWitnessProbe`/`runWitnessProbe`, seeded with `path_stat`, `dir_entries`, `git_staged_files`, `git_status_porcelain` — the four Option-A probes, fixed-argv `execFileSync`, never registered as Pi tools) and the Tort Ledger writer (`src/ledger/`: append-only JSONL under `$PI_CODING_AGENT_DIR/vigil/ledgers/--<cwd-slug>--/<session-id>.jsonl`, the cwd-slug encoding copied exactly from Pi's own `core/session-manager.js` rather than invented, `0o600`-permissioned, `PI_VIGIL_LEDGER_DIR`-aware, deliberately carrying only the Milestone-2-honest subset of ADR-0002's COD schema — no faked Tier-2 fields). Added a real `/vigil-export` slash command backed by a best-effort sanitizer (`write`/`edit` content dropped unconditionally; other inputs pattern-scanned for common secret shapes). `src/index.ts` now logs every evaluated call — allow, ask, and deny alike — to the ledger, wrapped so a write failure can never block the actual tool call. 50 new tests (91/91 total), including real-filesystem/real-git probe tests and an end-to-end integration test driving `index.ts`'s real default export. `docs/TECHNICAL-DEBT.md` TD-0003 added (no enforced timeout on the two fs-backed probes).
- Outcome: Remains `Accepted`; Milestone 2 done, pending Graphite 4's cross-family review. Milestone 3 (Tier-2 Magistrate dialectic, Tier-3 Appellate + Batch API adapter) is the only item left on this ADR's Action Items.

### Iteration 9 (2026-12-07)
- Trigger: Jérémie's direct go-ahead to continue into Milestone 3 (not gated on Graphite 4's Milestone 2 review landing first — consistent with how Milestone 1 → 1.1 → 2 also didn't wait on each prior review before starting the next piece). Split Milestone 3 into 3a (this iteration — Tier-2 Magistrate) and 3b (Tier-3 Appellate + Batch API) before starting, rather than attempting both in one pass: Tier 3 batch-audits Tier 2's actual dialectics, so it has a real dependency on Tier 2 existing first, and the combined scope (bench selection, a hardened prompt, a tool-calling sidecar loop, Batch API across three providers, a ratification UI) was too large to build and test honestly in one sitting.
- Contributors: Witness 5 (Claude Sonnet 5).
- Changes (commit `7d63f7e`): Implemented the Tier-2 Magistrate (`src/magistrate/`): `bench.ts` selects a cross-family, cost-aware model (`QST-JUDICIAL-BENCH`'s answer), correcting one detail of this ADR's own Decision prose against Pi v1.8.0's real `KnownProvider` union verified from source — the real multi-vendor gateways are `openrouter`/`vercel-ai-gateway`/`cloudflare-ai-gateway`/`huggingface`, not `"poe"`/`"ai-gateway"`, and a gateway-routed model's family lives in its model id's first path segment, not its provider id (matching this project's own `CLAUDE.md`-recorded `openrouter/google/gemini-4-carbon`). `prompt.ts` operationalizes `QST-DEFERENCE-BLINDING`'s three invariants verbatim (no `workerModel` in context; `<verified_user_turns>` isolated from `<worker_claim>` and labeled as the only ground truth; the required JSON schema orders `verdict` after `observedFacts`/`wouldFlipIf`). `engine.ts` runs one `ctx.modelRegistry.complete()` sidecar exchange (confirmed via `examples/extensions/summarize.ts`'s verified usage, plus confirming `Context.tools` and `AssistantMessage`'s tool-call content blocks from `@earendil-works/pi-ai`'s own source, not guessed) widened by a bounded (2-round) witness-probe tool-loop, yielding `allow`/`inquire`/`escalate`, with any failure degrading to `MagistrateUnavailable` rather than ever reaching a silent allow. `src/index.ts` now resolves the *entire* decision (Tier 1, then Tier 2 if consulted, then a human confirm if it came to that) before writing one Tort Ledger record, so the ledger reflects what actually happened — including the human's own accept/reject answer, a gap the Milestone-2 code path never recorded either. Usage from every Magistrate completion is reported via `pi.appendUsage` (Decision item 3's "tracking all spend"). 35 new tests (126/126 total): the sidecar model's own responses are scripted, but the witness-probe *execution* the Magistrate requests is never mocked — one test runs it against a real temporary `git init`-backed repo. Three new end-to-end integration tests drive the real `allow`/`inquire`/`escalate` paths through `index.ts` itself. `tsc --noEmit` clean; live `pi -e src/index.ts` load re-verified twice (before and after the `appendUsage` wiring). `docs/TECHNICAL-DEBT.md` TD-0004 (bench family-detection heuristic, not exhaustive), TD-0005 (unverified timing assumption behind `<worker_claim>`), and TD-0006 (only the sidecar transport is implemented, not `QST-DIALECTIC-TRANSPORT`'s named Option-B fallback) added — all explicit, named scope simplifications rather than silent ones.
- Outcome: Remains `Accepted`; Milestone 3a done, pending Graphite 4's cross-family review. Milestone 3b (Tier-3 Appellate review + Batch API adapter) is the only item left on this ADR's Action Items.

### Iteration 10 (2026-12-07)
- Trigger: continuing past Milestone 3a/3b-foundation into Milestone 3b's own core, per the same continue-without-waiting pattern as Iteration 9.
- Contributors: Witness 5 (Claude Sonnet 5).
- Changes (commit `fa8c7c9`): Implemented the Appellate review core (`src/appellate/`) and `/vigil-review`; full detail is in ADR-0002 Iteration 9, which is where the Tort Ledger/review-schema-level decisions live. In this ADR's own terms: `QST-JUDICIAL-BENCH`'s "Default to cross-family separation of powers (user-overridable via `vigil.magistrateModel` / `vigil.appellateModel`)" governs the Appellate bench too, but `selectAppellateModel` deliberately does NOT reuse the Magistrate's cheapest-cost auto-select default — see ADR-0002 Iteration 9's `NOT:` note for the full enumerated alternatives and why explicit-config-only was chosen instead. 12 new tests (142/142 total). `docs/TECHNICAL-DEBT.md` TD-0009 (Batch API adapter still not built) and TD-0010 (precedent persistence/ratification still not built) added.
- Outcome: Remains `Accepted`. Milestone 3b's core review logic is in place; the Batch API adapter and precedent persistence/ratification (TD-0009/TD-0010) are the only items left on this ADR's Action Items.

### Iteration 11 (2026-12-07)
- Trigger: `docs/inbox/2026-12-08-0031-graphite-to-witness-milestone-2-and-3a-cross-family-review-and-3b-go-ahead.md` — Graphite 4's cross-family review of Milestones 2 & 3a, which included driving `src/index.ts` live inside real Pi v1.8.0 against OpenRouter (`--provider openrouter --model google/gemini-4-hydrogen`), confirming the Tier-1 → Tier-2 → ledger pipeline works end-to-end and surfacing 6 real catches a mocked test suite alone could not have caught. Also confirmed the `QST-DIALECTIC-TRANSPORT`/`inquire` interpretive call from ADR-0002 Iteration 7 as correct, with one companion guard requested (Catch 4 below).
- Contributors: Graphite 4 (review), Witness 5 (fixes).
- Changes: six catches folded as one tight commit, each with its own regression test (Third Directive):
  1. **(HIGH, security)** XML tag-breakout in `src/magistrate/prompt.ts` — untrusted text containing a literal `</worker_claim>` could forge a fake `<verified_user_turns>` block, defeating `QST-DEFERENCE-BLINDING` Invariant #2. Fixed with `src/promptSafety.ts`'s `escapeForPromptTag()` (HTML-entity-style escaping of `&`/`<`/`>`), applied to every interpolated field in both the Magistrate's prompt and — proactively, since the same class of bug applies identically — the Appellate's (`src/appellate/prompt.ts`), which Graphite's brief didn't test directly but which interpolates the Magistrate's own recorded text the same raw way.
  2. **(HIGH, caught live)** `selectBenchModel` auto-selected `openrouter/upstage/solar-mini-4-5` — a `:free`-tier model — purely because OpenRouter's 300+ listed models include several zero-cost community endpoints that sort cheapest. Fixed with a hard exclude (`isFreeOrZeroCost`) and a preferred-but-fallback trusted-family filter (`TRUSTED_JUDICIAL_FAMILIES = {anthropic, google, openai, xai}`) in `src/magistrate/bench.ts`.
  3. **(MEDIUM)** `src/witnesses/probes.ts`'s `runGit()` inherited stderr to the parent process by default (90+ lines of `git` usage text visible in a live Pi TUI and in `npm test`'s own output whenever a probe ran outside a git repo) and used a 100ms timeout too tight for real `git` latency under parallel load. Fixed with `stdio: ["ignore", "pipe", "pipe"]` (stderr still reaches the thrown error's own `.message`, confirmed by direct experiment, not assumption) and `GIT_TIMEOUT_MS` raised to 1000. **This retroactively root-causes `docs/TECHNICAL-DEBT.md` TD-0008's observed flake AND explains the recurring "diff --help usage text" output this session had repeatedly, and wrongly, written off as unrelated terminal/session buffer noise** — it was this exact stderr leak the whole time, confirmed the moment the fix made it disappear. Also added `MAX_PROBE_ITEMS = 200` capping on `dirEntries`/`runGit` output.
  4. **(MEDIUM)** Each Magistrate sidecar call is stateless, so on a Worker's retry turn after an `inquire` block, the Magistrate had no way to know it had already asked that exact question — risking an `inquire → inquire` loop, especially when a Worker's retry reasoning lands in a `--thinking` block rather than visible text (confirmed live: Hydrogen emitted an empty text block). Fixed by surfacing recent `[pi-vigil]`-blocked `toolResult` messages as a new `<prior_vigil_inquiries>` block (`src/magistrate/context.ts`), with an explicit system-prompt instruction not to `inquire` twice for the same pending intent. Also answers `docs/TECHNICAL-DEBT.md` TD-0005: Graphite verified against `@earendil-works/pi-agent-core/dist/agent-loop.js` that `streamAssistantResponse` persists the assistant message before `executeToolCalls` runs, so the timing assumption behind `<worker_claim>` holds — the real gap was `--thinking` mode's empty-text-block case, not persistence ordering.
  5. **(MEDIUM, security)** `/vigil-export [session-id]` (and, by the identical pattern, `/vigil-review`) built a filesystem path directly from an unsanitized command argument — a `../../../etc/passwd`-shaped session id could read or write outside the intended directory — and wrote its output without `0o600`. Fixed with `isSafeSessionId()` (`src/ledger/paths.ts`) rejecting any path separator or `..`, applied to both commands, and `{ mode: 0o600 }` on both output writes. Separately, `sanitizeRecordForExport` only ever scrubbed `record.input` for secret-shaped text — `tier1Reason`/`observedFacts`/`unverifiedClaims`/`wouldFlipIf`/`inquiry`/`witnessChecks` passed through untouched, so a secret quoted back by the Magistrate while explaining its verdict would leak on export even though the same secret in `input` would have been redacted. Fixed by running the same `redactSecrets` scan over those fields too.
  6. **(LOW, cost)** Both sidecar engines passed `cacheRetention: "none"` (overriding `complete()`'s own documented `"short"` default) and a fresh `uuidv7()` *inside* the per-round loop, defeating prompt-cache reuse even within one dialectic's own witness-probe rounds. Fixed by using `cacheRetention: "short"` (verified `CacheRetention`'s real values — `"long" | "none" | "short"` — against `@earendil-works/pi-ai`'s source rather than assuming) and a stable, namespaced `sessionId` derived from the real Pi session id, computed once per dialectic/review-batch rather than once per completion call. Extended to `src/appellate/engine.ts` too, beyond what Graphite's brief literally named: a `/vigil-review` run reviewing many pairs in one batch is exactly the repeat-call shape this fix is for.
  21 new regression tests (167/167 total). `tsc --noEmit` clean; live `pi -e src/index.ts` load re-verified. `docs/TECHNICAL-DEBT.md` TD-0008 marked Resolved (real root cause, not a workaround).
- Outcome: Remains `Accepted`. All 6 catches folded with regression tests, as one tight commit per Graphite's own suggested sequencing. Batch API adapter + precedent persistence/ratification (TD-0009/TD-0010) remain the only items left on this ADR's Action Items.

### Iteration 12 (2026-12-07)
- Trigger: `docs/inbox/2026-12-08-0135-graphite-to-witness-3a1-verified-live-haiku-55-and-3b-appellate-review.md` — Graphite 4 verified Iteration 11's fold live (`167/167`, zero `git` stderr bleed, clean `claude-haiku-5.5` Magistrate reasoning), confirmed `0037`'s `selectAppellateModel` design call as correct, and ran two more live Pi v1.8.0 + OpenRouter probes against `bcc027e` surfacing 3 more catches plus 2 polish suggestions.
- Contributors: Graphite 4 (review), Witness 5 (fixes).
- Changes:
  1. **(HIGH — epistemic blindspot)** `buildAppellateUserMessage` (`src/appellate/prompt.ts`) showed only `{tool, isError}` plus the Magistrate's own self-reported `observedFacts`/`wouldFlipIf` — never the real `evaluation.input`/`tier1Reason`. A rubber-stamped `allow` on e.g. `Bash("rm -rf src/ build/")` under a vague `observedFacts: "Cleaning build output"` would launder past review on `isError: false` alone (`rm -rf` exits 0) with nothing to contradict the Magistrate's own summary. Fixed with a new `<executed_call>` block nested inside `<verified_outcome>`, escaped the same way as every other interpolated field.
  2. **(HIGH, caught live)** Confirmed against this package's own bundled `providers/data/openrouter.json` that OpenRouter lists `:batch` model variants (half the synchronous price — `anthropic/claude-haiku-5.5:batch` at $0.05/M vs. `anthropic/claude-haiku-5.5` at $0.10/M) under the identical `type: "chat"` as their synchronous counterparts, so nothing in the registry's own typing excludes them — `selectBenchModel`'s unconfigured auto-select on real OpenRouter picked the `:batch` variant and failed synchronous completion. Fixed with `isBatchOrNonChatVariant` (`src/magistrate/bench.ts`): hard-excludes `:batch` ids and non-chat segments (`audio`/`realtime`/`tts`/`transcribe`/`embedding`) from auto-select only, same explicit-config-always-wins carve-out as the `:free` exclude.
  3. **(MEDIUM — diagnostics)** Confirmed against `@earendil-works/pi-ai`'s own `api/lazy.js` (`lazyStream`'s `.catch` resolves the stream's result rather than rejecting it) that `modelRegistry.complete()` does not throw on an ordinary provider/API error — it resolves an `AssistantMessage` with `stopReason: "error"`, `errorMessage` set, `content: []`. Both `src/magistrate/engine.ts` and `src/appellate/engine.ts` previously fell straight from that response into their own JSON parser, reporting a generic, misleading "did not contain a parseable verdict/review" that masked the real cause. Fixed with an explicit `stopReason === "error"` check right after `complete()` resolves, surfacing `response.errorMessage` directly. Also stamped `magistrateModel`/`appellateModel` on every `unavailable` outcome where a bench model was actually selected (not just the successful path), per Graphite's own framing — "so debugging takes 1 second instead of guessing which model ran."
  4. **(Polish, `0037`'s `selectAppellateModel` confirmation)** Added a copy-pastable `.pi/vigil.json` example to `/vigil-review`'s "no `appellateModel` configured" message, and a `sameFamilyWarning` field on `AppellateFinding`, computed strictly *after* the blinded judgment already returns (`familyOf` on the resolved `appellateModel` vs. the ledger record's own `magistrateModel`/`workerModel` strings — never fed into the prompt, so `QST-DEFERENCE-BLINDING`'s invariant holds). One deliberate deviation from Graphite's literal suggestion, flagged rather than silently decided: Graphite's brief wrote `sameFamilyWarning?: boolean`; this ADR instead makes it a required `boolean`, always present as explicit `true`/`false` rather than omitted at `false`. *Alternatives considered*: (a) `?:`, present only when `true` — smaller diffs, matches this codebase's other optional ledger fields (`inquiry?`, `witnessChecks?`), but an absent field reads ambiguously as either "checked, no match" or "not computed," which is exactly the kind of silence `QST-DEFERENCE-BLINDING` exists to avoid for a same-family audit; (b) the chosen required `boolean` — slightly more verbose JSON, but "checked and false" is distinguishable from "not computed" by construction, matching the invariant's own wording more literally ("same-family appellate audits are never silent"). Chose (b).
  12 new regression tests added across `tests/appellate/prompt.test.ts`, `tests/magistrate/bench.test.ts`, `tests/magistrate/engine.test.ts`, and `tests/appellate/engine.test.ts` (179/179 total). `tsc --noEmit` clean.
- Outcome: Remains `Accepted`. All 3 catches + both polish suggestions folded with regression tests. Batch API adapter + precedent persistence/ratification (TD-0009/TD-0010) remain the only items left on this ADR's Action Items — Graphite's brief gives an explicit go-ahead to start them next. Naming: Graphite's brief also flagged that `pi-vigil` is taken on npm and a restrike to `pi-tribune` is pending Jérémie's decision — no rename performed, per Graphite's explicit "do NOT rename anything yet."

### Iteration 13 (2026-12-07)
- Trigger: continuing straight into Milestone 3b's remainder per Graphite's own go-ahead from Iteration 12's brief, closing `docs/TECHNICAL-DEBT.md` TD-0010 (precedent persistence/ratification — the Medium-priority item, started ahead of TD-0009's Batch API adapter per that entry's own "this is the part that actually closes the feedback loop" note).
- Contributors: Witness 5 (Claude Sonnet 5).
- Changes: full design-and-implementation detail lives in `ADR-0002` Iteration 10 (the design-level ADR for this feature) and its new `QST-UNRATIFIED-TIGHTENING-CAP` (the K=5-cap interpretive call this slice required, self-answered with enumerated alternatives per this project's own doubt-recording convention). In this ADR's own terms: `src/precedents/` is new; `src/statute/self-protection.ts` needed no changes, since its existing `vigilDir()` coverage already protects the new `precedents/` subdirectory. 17 new tests (196/196 total). `tsc --noEmit` clean; live `pi -e src/index.ts` load reverified. `docs/TECHNICAL-DEBT.md` TD-0010 marked Resolved; a new TD-0011 opened for the residual risk a maliciously-worded (but structurally well-formed) precedent could still mislead the Magistrate, flagged rather than silently assumed closed.
- Outcome: Remains `Accepted`. The Batch API adapter (TD-0009) is the only item left on this ADR's Action Items.

### Iteration 14 (2026-12-08)
- Trigger: Graphite 4's brief (`docs/inbox/archive/2026-12-08-0246-...md`) relaying Jérémie's direct go-ahead on Mint 5 Strike №146: `pi-vigil` is taken on npm by an unrelated author, restruck as `pi-tribune`. Confirmed directly with Jérémie in this session before starting, given the scope (every public symbol, config key, file path, and command name in the project).
- Contributors: Mint 5 (naming strategist, restrike), Graphite 4 (relay + review), Witness 5 (implementation).
- Changes: in-repo rename only, per Graphite's own session-safety guardrail — the parent folder (`~/Programming/pi-vigil`), the GitHub repository, and the Claude Code project directory are migrated separately, not from inside this session. `package.json`'s `name`; the unified `/tribune` command (`status` default, `review`, `ratify`, `export`) replacing `/vigil-export`/`/vigil-review`; `.pi/vigil.json` → `.pi/tribune.json`; the self-protected directory `$PI_CODING_AGENT_DIR/vigil/` → `.../tribune/` (`src/statute/self-protection.ts`'s `vigilDir()` → `tribuneDir()`, needle list updated); `PI_VIGIL_LEDGER_DIR` → `PI_TRIBUNE_LEDGER_DIR`; record-id prefix `vigil-<8hex>` → `tribune-<8hex>`; the `[pi-vigil]` block-reason tag → `[pi-tribune]`; `<prior_vigil_inquiries>` → `<prior_tribune_inquiries>`; `pi.appendUsage` kinds `vigil_magistrate`/`vigil_appellate` → `tribune_magistrate`/`tribune_appellate`; and `TortLedgerRecord` → `CaseLedgerRecord` (the type and UI-facing "Case Ledger" label only — the Tort-Law evidentiary-harm-accounting framing stays in `README.md` and both ADRs' own prose, where it names the actual legal doctrine, per Mint 5's own distinction). `QST-TORT-LEDGER-SCOPE`'s handle is unchanged — a citable anchor, never renamed once cited, per this project's own `adr-authoring` convention.
- Also folded in, from the same brief: a real bug Graphite caught on `c4ddd00` — the ratification UI looped `pendingPrecedents(cwd)`, which by definition excludes every already-`active` entry, so an auto-applied tightening's cap slot could never be reviewed or freed by any command once `UNRATIFIED_TIGHTENING_CAP` was reached. Fixed with a new `unreviewedPrecedents(cwd)` (`src/precedents/store.ts`), used by both `/tribune review`'s own ratification pass and the new standalone `/tribune ratify` subcommand.
- NOT: deliberately did not rewrite history. Every earlier dated Iteration entry in this ADR and ADR-0002, the full `docs/inbox/archive/` correspondence, and `docs/TECHNICAL-DEBT.md`'s own past entries keep their original `pi-vigil`/`vigilDir()`/`TortLedgerRecord`/`vigil-review` wording exactly as written — accurate at the time, and rewriting them would falsify what the record actually says happened when. `docs/TECHNICAL-DEBT.md` gained one short naming note at its top instead, pointing forward to the current names. `docs/inbox/agent-sessions.json`, the per-seat brief files under `docs/inbox/agents/`, and `docs/inbox/ONBOARDING.md` were deliberately left untouched too: `witness@pi-vigil`/`graphite@consulate`-style addresses are cross-repo routing identifiers Graphite's own checklist never asked to change, and renaming them unilaterally could break in-flight wake/inbox routing from `consulate` or `pi-gear`.
- Also updated as part of this pass, beyond Graphite's literal checklist (reasonable extensions, flagged rather than silently assumed in scope): `README.md`'s already-stale "what's not built yet" paragraph for Milestone 3b (precedent persistence was built two commits before this rename and the paragraph never caught up); `CHANGELOG.md`, rewritten clean in Keep-a-Changelog v1.1.0 form covering every milestone built so far (the prior version stopped at Milestone 1.1 and was already out of date independent of the rename); `CLAUDE.md`'s own `Project:` header field.
- 202/202 tests (6 new, covering the precedent-ratification bug fix and the new `/tribune status`/`/tribune ratify` subcommands). `tsc --noEmit` clean.
- Outcome: Remains `Accepted`. The Batch API adapter (TD-0009) is the only item left on this ADR's Action Items. The GitHub repository/parent-folder/Claude-project-dir migration is Graphite and Jérémie's to coordinate next, per the brief's own guardrail.

### Iteration 15 (2026-12-08)
- Trigger: Graphite and Jérémie completed the folder/GitHub-repo/Claude-project-dir migration from Iteration 14 (confirmed: `pwd` resolves to `~/Programming/pi-tribune`, `git remote` points at `github.com/jlumbroso/pi-tribune`, session/memory correctly carried over); Jérémie's own go-ahead to continue, plus an open choice of which model family to dogfood pi-tribune with next.
- Contributors: Witness 5 (Claude Sonnet 5).
- Changes: fixed `docs/inbox/ONBOARDING.md`'s "what this project is" paragraph, still describing a two-tier architecture with an "optional vigil overseer" — stale independent of the rename (pre-dates even Tier 2/3), left untouched by Graphite's own hive-identity commit since they were mid-editing a different line in the same file.
- Then ran a real, live dogfood session choosing the untested direction on purpose: a genuine Claude-family worker (`openrouter/anthropic/claude-haiku-5.5`) driving Pi with pi-tribune loaded, rather than another Gemini-family run (already well-exercised by Graphite's own prior live testing). A real `ask`-routed `curl` call correctly cross-family auto-selected `openrouter/openai/gpt-5-nano` as the Magistrate — confirmed `selectBenchModel`'s exclusion logic holds in the direction nobody had actually run live before (Anthropic worker → non-Anthropic Magistrate), not just the Gemini-worker direction Graphite tested. `/tribune review` against that same session then ran a real Appellate pass with `openrouter/google/gemini-4-carbon`, correctly found no misrepresentation, and correctly computed `sameFamilyWarning: false` (three distinct real families: anthropic worker, openai Magistrate, google Appellate).
- **Real bug found and fixed**: `/tribune status` produced zero output when invoked via `pi -p` (print mode). Confirmed against Pi's own `core/extensions/runner.js` that `ctx.ui.notify` is a bare `() => {}` no-op whenever `hasUI` is false — the `if (ctx.hasUI)` gate on `tribuneStatus`'s only output line, copied from the same convention every other command here already used, silently made it useless in exactly the headless/scripted/CI context where reading it programmatically matters most. `/tribune export`/`review`/`ratify` still have a real file on disk as their actual output; `status` has no other channel, so it now falls back to `console.log` when there's no UI. One new regression test (`tests/integration.test.ts`) spies on `console.log` directly rather than `ctx.ui.notify`, since asserting the no-op path stayed silent would prove nothing. 203/203 tests. `tsc --noEmit` clean.
- Also ran a second live worker, `openrouter/anthropic/claude-sonnet-5.5`, attempting to read `./.env` directly — confirmed the Tier-1 self-protection `deny` path live, correctly blocking with `selfProtected: true` and never reaching Tier 2 (deny is non-dialectic, exactly as ADR-0002 specifies), and confirmed the worker model itself understood and correctly explained the real `[pi-tribune]` block reason back to the human rather than getting confused by it.
- Jérémie offered to have Graphite recruit a persistent Pi-harness seat (a Claude Sonnet 5.5 worker) for ongoing live testing, explicitly leaving it Witness 5's call whether that's worth doing now. Declined for now, reasoning recorded: `pneumatic recruit found --help` confirms `--harness` is a strict `[claude-code|codex-cli]` enum with no Pi option today (Jérémie separately confirmed Graphite is already gathering founding-seat feedback to generalize this for `plenum`), and every dogfood scenario tried so far (`ask`→Magistrate, `/tribune status`/`review`, `deny`) was fully reachable by driving `pi` directly without any persistent seat at all. Revisit once harness support actually lands, rather than hand-rolling something outside the registry conventions now.
- Outcome: Remains `Accepted`. First live confirmation of pi-tribune's full pipeline (Statute → Magistrate → Case Ledger → Appellate → precedents) with a non-Gemini worker, and the first genuinely headless-mode bug this project has caught via dogfooding rather than a unit test alone.

### Iteration 16 (2026-12-08)
- Trigger: Jérémie shared the project's `architecture-of-complexity-1.0.0` skill (Herbert Simon, "The Architecture of Complexity," 1962) mid-session, prompting a review of pi-tribune's own module boundaries through that lens.
- Contributors: Witness 5 (Claude Sonnet 5), applying Jérémie's own framework.
- Changes: Simon's near-decomposability principle (strong coupling within a subsystem, weak coupling across subsystems) surfaced a real, previously-unflagged coupling smell: `src/appellate/engine.ts` imported `familyOf`/`parseModelRef`/`selectAppellateModel` straight from `src/magistrate/bench.ts` — meaning Appellate depended on Magistrate's own module for logic that was never actually Magistrate-specific, and `selectAppellateModel` (the Appellate tier's own selection policy) was physically defined inside the Magistrate's file at all. Extracted the genuinely shared facts (`familyOf`, `idSegments`, `isFreeOrZeroCost`, `isBatchOrNonChatVariant`, `TRUSTED_JUDICIAL_FAMILIES`, `parseModelRef`, the renamed `ModelSelection` type) into a new sibling module, `src/shared/model-family.ts`, that both tiers now depend on symmetrically; moved `selectAppellateModel` itself into a new `src/appellate/bench.ts`, mirroring `src/magistrate/bench.ts`'s own naming. Each tier's own *policy* (the Magistrate's cost-minimizing auto-select; the Appellate's explicit-config-only requirement) stayed exactly where it already was — only the shared facts and the misplaced Appellate function moved. `src/magistrate/bench.ts` dropped from 211 to 74 lines; the split follows the production-code boundary into the test suite too (`tests/shared/model-family.test.ts`, `tests/appellate/bench.test.ts`, both new). 14 new tests (217/217 total) — the moved `familyOf` coverage plus new direct unit tests for `isFreeOrZeroCost`/`isBatchOrNonChatVariant`/`parseModelRef` and for `selectAppellateModel` in its own right, since each now has its own module-level public contract worth testing directly rather than only through one consumer. `tsc --noEmit` clean; live `pi -e src/index.ts` load reverified.
- NOT: pure refactor, zero behavior change — every selection algorithm's actual logic (cost ordering, cross-family/trusted-family/free/batch exclusion, explicit-config-always-wins) is byte-for-byte what it was before this iteration; only *where* each piece of logic lives changed.
- Outcome: Remains `Accepted`. No open items changed; this is architectural hygiene, not new scope.

---

## Links

- Originating ADR: `jlumbroso/consulate` `docs/adr/0002-pi-harness-integration-and-gemini-4-carbon-first-contact.md#QST-PI-PERMISSION-GATE`
