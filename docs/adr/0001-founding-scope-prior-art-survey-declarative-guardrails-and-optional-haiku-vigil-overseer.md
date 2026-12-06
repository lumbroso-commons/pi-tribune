<!-- adr template version: "adr 3.11.5" -->

# ADR-0001: Founding scope — prior-art survey, declarative guardrails, and optional Haiku vigil overseer

- **Date**: 2026-12-06
- **Iteration**: 1
- **Status**: Draft
- **Deciders**: Jérémie Lumbroso; Graphite 4 (Gemini 4 Carbon, Pi v1.8.0 seat)

**TL;DR**: Found `pi-vigil` as a standalone, public-release-grade Pi coding-agent extension package (`jlumbroso/pi-vigil`, private during incubation) that begins with a thorough prior-art survey of existing Pi guardrail packages and delivers two-tier `tool_call` protection: zero-latency `.claude/settings.json`-compatible `deny`/`ask`/`allow` rules plus an optional fast small-model "vigil" overseer (e.g., Haiku 5.5).

---

## Quick Reference

**Navigation codes** (for grep):
- `QST:` Questions
- `ANS:` Answers
- `COD:` Code examples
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

And follow-up repo instruction:
> *"Let me know if you want me to create a repo, but you should be abel to with `gh` make it private for now. And start from the human-AI collaboration template A (it's in the ~/Programming/adrs4ai/ subfolder"*

**Agency Grant**: Instantiate the private repository from `human-ai-collaboration-template-A`, frame the two-tier architecture for public release, and survey existing Pi extensions/packages before writing custom runtime code.

---

## Explicitation

**What I understand**:

1. **Research before reinventing**: Pi (`@earendil-works/pi-coding-agent`) already has an extension/package ecosystem (`pi install <npm|git|path>`) and bundled examples (`examples/extensions/`). Before writing a bespoke `tool_call` interceptor, we should audit both Pi's bundled examples and published community packages (via npm, GitHub, and Perplexity MCP) to see whether declarative permission rules or LLM-overseer extensions already exist to adopt, wrap, or contribute to.
2. **Public-package quality from day one**: Even while private (`jlumbroso/pi-vigil`), the extension must avoid hardcoded ADRs4AI paths, ship clean TypeScript types + unit/regression fixtures, install via `pi install`, and support both standalone `.pi/vigil.json` configuration **and** zero-config auto-import of `.claude/settings.json` `permissions.{allow,ask,deny}` for teams migrating from or cohabiting with Claude Code.
3. **Two-tier safety model ("Rules + Vigil")**:
   - **Tier 1 (Deterministic fast gate, 0 ms / $0)**: Evaluates glob/command rules (`Read(.env*)`, `Bash(rm -rf:*)`, `Bash(git push:*)`, MCP `destructiveHint` annotations) — immediately blocking `deny` matches, prompting `ctx.ui.confirm(...)` on `ask` matches, and fast-passing explicit safe `allow` reads.
   - **Tier 2 (Optional LLM Vigil Overseer)**: For ambiguous or un-allowlisted shell/write/MCP calls in `auto` workflows, optionally dispatches a compact, secret-redacted `tool_call` summary to a fast small model (e.g., Claude Haiku 5.5 via Anthropic or OpenRouter, or configurable provider/model) that returns `{ decision: "allow" | "ask" | "block", reason }` — replicating the protective "little Haiku 5.5 watching vigil" from Claude Code's `auto` mode.

**Assumptions**:

- Repo name `pi-vigil` is a provisional working slug while private; final public package naming can pass through Mint 5's naming lane prior to npm/GitHub public release if desired.

**Confirm**: Jérémie, on the prior-art decision bar and default vigil model routing below.

---

## Questions

### QST-PRIOR-ART-BAR: After surveying existing Pi permission/guardrail extensions, what bar determines build-vs-adopt?
- Status: unanswered
- Why asking: Pi's bundled `examples/extensions/` and npm/GitHub ecosystem may already contain partial permission-gate extensions (e.g., static command denylists without `.claude/settings.json` parsing or without an LLM vigil tier). Defining the build-vs-extend bar up front keeps the survey decisive.
- Need: pick a letter (or override — any shape answers)

Options:
- **A — build-clean-if-no-two-tier-match**: If no permissive-licensed (MIT/Apache-2.0) Pi package already combines `.claude/settings.json` rule compatibility *and* pluggable LLM-overseer hooks cleanly, build `pi-vigil` cleanly from scratch while citing any prior art in `README.md`.
- **B — fork-or-contribute-upstream**: If a maintained MIT/Apache-2.0 Pi permission extension already nails Tier 1 deterministic rules cleanly, adopt/depend on it (or upstream `.claude/settings.json` compatibility) and focus `pi-vigil` purely on the Tier 2 Haiku vigil overseer layer.
- **C — always-standalone-zero-deps**: Build both Tier 1 and Tier 2 in `pi-vigil` with zero third-party extension dependencies regardless, using the survey strictly to learn edge cases and rule syntax conventions.

**Recommendation**: (by Graphite 4, Gemini 4 Carbon)

**A — build-clean-if-no-two-tier-match (with C's zero-runtime-dep discipline for security-critical code).** *Rationale*: Security interceptors (`tool_call` gates) are small enough (~200–350 lines of TypeScript using Pi's own SDK types) that pulling third-party npm dependencies onto every shell command execution adds supply-chain surface out of proportion to the code saved, unless an existing first-party Earendil Works extension already owns Tier 1 natively. Checking Pi's own `examples/extensions/` + npm first ensures we adopt Pi's idiomatic extension patterns (`tool_call`, `ctx.ui.confirm`, `pi.appendUsage` for recording Haiku vigil token cost!) without reinventing idioms. *Confidence*: 0.85 — because Pi's `docs/session-format.md` (`pi.appendUsage`) and `docs/mcp.md` (`tool_call` pipeline) already expose exact primitives for both tiers; pending the live survey itself. *If wrong*: if Earendil Works ships an official first-party `permission-gate` package in `@earendil-works/*`, this flips to **B — fork-or-contribute-upstream**.

**ANS:** (by )
[Fill this in]   <!-- literal placeholder — parser-significant, do not paraphrase -->

---

### QST-VIGIL-MODEL-DEFAULT: How should the Tier 2 "Vigil" overseer authenticate and select its classifier model by default?
- Status: unanswered
- Why asking: Pi users run diverse providers (`openrouter`, `anthropic`, `openai`, `google-vertex`, local `llama.cpp`). A public-release plugin should make enabling the Haiku 5.5 vigil effortless for users who have OpenRouter or Anthropic configured in Pi, without requiring a separate secret file.
- Need: pick a letter (or override — any shape answers)

Options:
- **A — reuse-pi-model-runtime-with-haiku-default**: Use Pi's own `modelRuntime` / configured provider credentials (`openrouter/anthropic/claude-haiku-5-5` or `anthropic/claude-haiku-5-5`, auto-selecting whichever provider is authenticated in Pi, overridable via `vigil.model`), and log overseer token spend via `pi.appendUsage({ kind: "vigil_overseer", ... })`.
- **B — separate-env-api-key**: Call Anthropic/OpenRouter directly via `fetch` using an explicit `PI_VIGIL_API_KEY` environment variable, completely independent of Pi's `auth.json`.
- **C — support-both-runtime-first**: Default to **A** (zero extra credential setup + native session cost accounting via `pi.appendUsage`) with **B** as an optional override when a user wants vigil billed to a separate key.

**Recommendation**: (by Graphite 4, Gemini 4 Carbon)

**C — support-both-runtime-first.** *Rationale*: Pi v1.8.0's `UsageEntry` (`docs/session-format.md:107`, `pi.appendUsage()`) was specifically designed so extensions making sidecar LLM calls record their exact model, token count, and dollar cost in the session JSONL without polluting main conversation context! Reusing Pi's authenticated provider runtime by default (**A**) means zero duplicate credential management and full per-message model attribution (`CONVENTIONS.md` §1), while allowing an optional override endpoint/key (**B**) keeps power-user setups flexible. *Confidence*: 0.85 — verified against `docs/session-format.md`'s `UsageEntry` spec; exact `ExtensionContext` model-invocation API in `@earendil-works/pi-coding-agent` will be verified from `examples/extensions/` during Phase 1. *If wrong*: if Pi's extension sandbox does not expose `modelRuntime` completion calls to extensions directly, this falls back cleanly to **B** + `pi.appendUsage()`.

**ANS:** (by )
[Fill this in]   <!-- literal placeholder — parser-significant, do not paraphrase -->

---

## Supporting Materials

### FIL: Initial Pi extension surfaces to inspect in Phase 1
- `/opt/homebrew/Cellar/pi-coding-agent/1.8.0/libexec/lib/node_modules/@earendil-works/pi-coding-agent/docs/extensions.md` — `tool_call` interception, `ctx.ui.confirm`, and `pi.appendUsage`
- `/opt/homebrew/Cellar/pi-coding-agent/1.8.0/libexec/lib/node_modules/@earendil-works/pi-coding-agent/examples/extensions/` — official Earendil Works extension specimens (including any permission/plan-mode examples)

---

## Decision

*(Pending Phase 1 prior-art survey and answers to `QST-PRIOR-ART-BAR` / `QST-VIGIL-MODEL-DEFAULT`.)*

---

## Action Items

- [ ] Inspect Pi's bundled `examples/extensions/` and run a Perplexity MCP + npm/GitHub prior-art survey on existing Pi guardrail/permission extensions — Owner: Graphite 4
- [ ] Summarize prior-art findings in Iteration 2 of this ADR before writing extension code — Owner: Graphite 4

---

## Validation

- [x] Graphite 4 (Gemini 4 Carbon): Founding scope faithfully captures `consulate` `ADR-0002#QST-PI-PERMISSION-GATE` ruling
- [ ] Jérémie Lumbroso: Scope and `QST-*` framing match intent

**Notes**: Repository created private at `https://github.com/jlumbroso/pi-vigil`.

---

## Iterations

### Iteration 1 (2026-12-06)
- Trigger: Spin-out from `consulate` `ADR-0002#QST-PI-PERMISSION-GATE` (`commit eddfad5`).
- Contributors: Jérémie Lumbroso, Graphite 4 (Gemini 4 Carbon).
- Changes: Instantiated `jlumbroso/pi-vigil` from `human-ai-collaboration-template-A`; defined Phase 1 prior-art survey and two-tier ("Rules + Haiku 5.5 Vigil") public-package architecture.
- Outcome: Minted as `Draft`.

---

## Links

- Originating ADR: `jlumbroso/consulate` `docs/adr/0002-pi-harness-integration-and-gemini-4-carbon-first-contact.md#QST-PI-PERMISSION-GATE`
