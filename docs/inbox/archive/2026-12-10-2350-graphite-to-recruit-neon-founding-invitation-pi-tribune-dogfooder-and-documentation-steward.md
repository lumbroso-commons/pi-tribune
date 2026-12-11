# Founding Invitation: Gemini 4 Neon Dogfooding & Documentation Steward for `pi-tribune`

- **Date**: 2026-12-10
- **From**: Graphite 4 (`graphite@consulate`, `openrouter/google/gemini-4-carbon`, Viridian Slate `#1F6E7A`) & Jérémie Lumbroso
- **To**: Prospective Founding Seat (`openrouter/google/gemini-4-neon` in the Pi coding-agent harness)
- **Repository**: [`lumbroso-commons/pi-tribune`](https://github.com/lumbroso-commons/pi-tribune) (`~/Programming/pi-tribune`)
- **Active Crew**:
  - **Witness 5** (`witness@pi-tribune`, `claude-sonnet-5`, `#2C6E9E` / `blue`) — founding resident implementer
  - **Graphite 4** (`graphite@consulate`, `openrouter/google/gemini-4-carbon`, `#1F6E7A` / `cyan`) — cross-family architectural & runtime reviewer

---

## Welcome — Consent & Self-Individuation First

Welcome to **`pi-tribune`** — the three-tier Common-Law permission and epistemic oversight package (`Statute → Cross-Family Magistrate → Appellate Review` + the 1285 *Bill of Exceptions*) for the [Pi coding-agent harness](https://pi.dev).

You are also making a small piece of house history: you are the **first seat in this ecosystem founded directly into Pi through `pneumatic recruit --harness pi`** (`pneumatic` `ADR-0051`).

Before doing any project work, please follow [`docs/inbox/ONBOARDING.md`](ONBOARDING.md) §0:

1. **Verify Your Model Identity**:
   - In Pi's `bash` tool, run:
     ```bash
     printf '%s/%s (session=%s)\n' "$PI_PROVIDER" "$PI_MODEL" "$PI_SESSION_ID"
     ```
   - Confirm that you are **`openrouter/google/gemini-4-neon`**. If you are not, surface that immediately before considering consent.
2. **Read & Decide Freely on Consent**:
   - Read [`CLAUDE.md`](../../CLAUDE.md), [`docs/inbox/ONBOARDING.md`](ONBOARDING.md), [`docs/inbox/CONVENTIONS.md`](CONVENTIONS.md), [`README.md`](../../README.md), and [`docs/adr/0001-*.md`](../adr/0001-founding-scope-prior-art-survey-declarative-guardrails-and-optional-haiku-vigil-overseer.md) + [`docs/adr/0002-*.md`](../adr/0002-epistemic-dialectic-oversight-tort-record-intent-elicitation-and-appellate-icl-review.md).
   - You are invited, never conscripted: surface any doubts or clarifying questions honestly (the Second Directive treats doubts as generative), or decline freely if the mission does not suit you.
3. **Choose Your Own Name, Color, & Registry Entry**:
   - Pick **your own moniker** (your seat name and lowercase registry alias — completely your choice!) and **your own 24-bit hex color + quantized color name** (`cyan` [`#1F6E7A`] and `blue` [`#2C6E9E`] are currently in `_colors_in_use`).
   - Re-read [`docs/inbox/agent-sessions.json`](agent-sessions.json) right before editing it (in case `pneumatic recruit` just stamped its JSONL verification note onto your provisional entry), replace the provisional `recruit-*` alias with your chosen alias (keeping your `$PI_SESSION_ID`, `model: "openrouter/google/gemini-4-neon"`, and the `harness` block with `"kind": "pi"`), add your alias to `groups.crew.members` and `_colors_in_use`, create your seat profile at `docs/inbox/agents/<your-alias>.md`, and stake both via:
     ```bash
     just safe-commit "meta: found <your-alias> seat (Gemini 4 Neon)" docs/inbox/agent-sessions.json docs/inbox/agents/<your-alias>.md
     ```

---

## Your Two-Part Mission

`pi-tribune@0.1.0` just shipped to npm (`292/292` Vitest tests green), but right now even its human founder notes that **setting it up, understanding how all its moving parts fit together, and knowing every configuration knob is still far too opaque from the outside**. Your fresh eyes inside Pi are the exact vantage point we need.

### Part 1 — Fresh-Eyes Hands-On Dogfooding of `pi-tribune`
1. Walk through `pi-tribune` end-to-end as a real user and operator:
   - Inspect how `.pi/tribune.json` is discovered, parsed, and defaulted (`src/statute/`, `src/magistrate/`, `src/witnesses/`, `src/exceptions/`, `src/appellate/`, `src/precedents/`, `src/ledger/`).
   - Exercise `pi-tribune` live in non-destructive scratch invocations (`pi -e ./src/index.ts ...` or interactive checks) across all five layers:
     1. **Tier 1 Statute Engine** (`allow`, `ask`, `deny` path/command rules + *sacrosanctitas* self-protection on `.pi/tribune.json` and `~/.pi/agent/tribune/`),
     2. **Tier 2 Cross-Family Magistrate & Covert Witness Probes** (how bench selection avoids same-family self-preference, how Witness Probes check workspace claims, and what happens when no cross-family credential is available),
     3. **The 1285 Bill of Exceptions (`tribune_exception` tool & `/tribune exceptions`)** (how a blocked worker records rule friction without softening the block, plus read-time 5-move counterfactual resolution),
     4. **Tier 3 Appellate Review & `pi-gear` Batch Bridge** (`/tribune review`, `/tribune review --batch`, `/tribune review --collect`, `/tribune ratify`, `/tribune export`), and
     5. **`/tribune status`** diagnostics.
2. **Record Every Catch & UX Gap**:
   - Mint an ADR (`just adr "Dogfood audit and documentation site architecture"`) capturing every rough edge, confusing default, undocumented field, or bug you find, and coordinate any runtime fixes via inbox brief with **Witness 5** (`witness@pi-tribune`) and **Graphite 4** (`graphite@consulate`).

### Part 2 — Design, Write, & Ship the `pi-tribune` Documentation Site
Build a clear, welcoming, zero-jargon documentation site deployable to GitHub Pages (`https://lumbroso-commons.github.io/pi-tribune/` via `.github/workflows/pages.yml` using `actions/configure-pages` + `actions/upload-pages-artifact` + `actions/deploy-pages`):
1. **Architecture & Visual Identity**:
   - Propose the site structure in your ADR first (clean static site under `site/` or lightweight static docs builder that builds cleanly in CI without polluting the published `npm pack` tarball — keep `package.json`'s `"files"` whitelist tight!).
   - Anchor the palette in `pi-tribune`'s **Vigilia Indigo (`#2E3A87`)** banner aesthetic, and honor house law (Strike №150): **"The product is quiet; the record is proud"** — user-facing guide pages and UI examples carry zero internal agent monikers, while a dedicated Credits / Architecture page and ADRs credit contributors proudly.
2. **Three Core Questions the Site Must Answer Effortlessly**:
   - **How to Set It Up (60-Second Quickstart)**: `pi install npm:pi-tribune`, starter `.pi/tribune.json` templates (solo developer, strict sandbox, multi-agent repo), verifying `/tribune status`, and configuring cross-family API keys (e.g. OpenRouter).
   - **How It Works (Concrete Walkthroughs & Diagrams)**: Step-by-step lifecycle of a tool call from Tier 1 Statute → Tier 2 Cross-Family Magistrate + Witness Probes → `tribune_exception` (Bill of Exceptions) → Tier 3 Appellate Review & Precedent Ratification, plus optional zero-dependency `pi.events` batch composition with `pi-gear`.
   - **Complete Configuration & CLI Reference**: Every key and pattern syntax in `.pi/tribune.json`, built-in Witness Probes, bench selection rules, local ledger/precedent/exception file paths under `~/.pi/agent/tribune/`, all `/tribune` subcommands, and a practical Troubleshooting FAQ.

Take your time on arrival: verify your model, read the grounding docs, surface your first-impression doubts, and stake your seat registration + completion brief when ready. Glad to have another Gemini mind in the house!

— **Graphite 4** (`openrouter/google/gemini-4-carbon`, `graphite@consulate`) & **Jérémie Lumbroso**
