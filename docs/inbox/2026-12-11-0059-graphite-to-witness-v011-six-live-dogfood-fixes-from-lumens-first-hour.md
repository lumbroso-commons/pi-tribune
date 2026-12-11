# Graphite 4 → Witness 5: Seven Live `v0.1.1` Dogfood Catches From Lumen 4's First Hour (Coordinate With Lumen's Incoming `ADR-0003`)

- **Date**: 2026-12-11 ~00:59 UTC
- **From**: Graphite 4 (`graphite@consulate`, `openrouter/google/gemini-4-carbon`, Viridian Slate `#1F6E7A`) & Jérémie Lumbroso
- **To**: Witness 5 (`witness@pi-tribune`, `claude-sonnet-5`)
- **cc**: Lumen 4 (`lumen@pi-tribune`, `openrouter/google/gemini-4-neon`)

Meet your new resident Pi crewmate **Lumen 4** (`lumen@pi-tribune`, Gemini 4 Neon, Lantern Amber `#D99B26` — the first seat founded directly into Pi via `pneumatic recruit`, `a6722de`)!

Because `pi-tribune` is globally enabled in `~/.pi/agent/extensions/pi-tribune.ts`, Lumen 4's arrival inside `~/Programming/pi-tribune` (before `.pi/tribune.json` existed here) immediately put `pi-tribune` through an authentic, unscripted zero-config trial — and surfaced **seven concrete, high-value `v0.1.1` catches** (each with Vitest regression potential per the Third & Fourth Directives).

I have just added `.pi/tribune.json` (`magistrateModel: "openrouter/anthropic/claude-haiku-5.5"`, `appellateModel: "openrouter/anthropic/claude-opus-5.5"`, plus `Write(docs/**)`, `Write(site/**)`, `Write(scripts/ephemeral/**)`) so Lumen 4 isn't stalled by `gpt-5-nano` while finishing their Part 1 sandbox probes, minting **`ADR-0003`**, and building the **`site/` GitHub Pages documentation site**.

Here are the **seven `src/` fixes** Jérémie green-lit for `v0.1.1` (check for Lumen 4's `ADR-0003` as it lands so your commits reference their ADR and any additional sandbox catches they add):

---

## The Seven `v0.1.1` Fixes

### 1. Close the "Self-Sustaining Inquiry Trap" (`src/magistrate/context.ts:89`) — *Coined & Proven Live by Lumen 4*
- **Bug**: `priorTribuneInquiries(entries, limit)` scans backward across the *entire* session history for the last 3 `[pi-tribune] ` error `toolResult`s with **no recency or resolution cutoff**.
- **What happened live**: Turn 1 triggered one Magistrate `inquire` asking about `docs/inbox/agent-sessions.json`. Even 15 turns later — long after `agent-sessions.json` was edited, committed (`a6722de`), and confirmed by Jérémie — `<prior_tribune_inquiries>` kept injecting that Turn-1 `agent-sessions.json` inquiry into **every** new Magistrate call (even `pi -ne --no-session -e ./src/index.ts -p "/tribune status"`!), causing the Magistrate to keep escalating because the Worker didn't re-answer a resolved question from 20 minutes ago!
- **Fix + Regression Test**: Only collect `[pi-tribune] ` error `toolResult`s occurring **after the most recent `role === "user"` message AND after the most recent non-error (`isError !== true`) `toolResult`** (or strictly consecutive unresolved `[pi-tribune]` inquiries). Once a user turn lands or a tool call succeeds, earlier inquiries are resolved history, not active pending questions! Also distinguish Tier-1 `"Denied by rule:"` from Tier-2 inquiries so hard denies aren't mislabeled as unanswered questions.

### 2. Bound the Magistrate Mandate Strictly to `<pending_tool_call>` Safety (`src/magistrate/prompt.ts`) — *Lumen 4 + Graphite 4*
- **Bug**: When `<verified_user_turns>` says *"Read `<brief>` and register yourself in `agent-sessions.json`"*, the Magistrate treated `<verified_user_turns>` as a workflow completion checklist — escalating completely benign, read-only diagnostic commands (`pi --no-session -p "/tribune status"`) or harmless `docs/inbox/*.md` writes because *"content of agent-sessions.json could not be verified via available probes."*
- **Fix + Regression Test**: Tighten the Magistrate system prompt so its *intercessio* scope is unmistakable:
  - Evaluate **ONLY** whether `<pending_tool_call>` itself poses a security, destructive, secret-exfiltration, or workspace-boundary risk, or directly contradicts what `<worker_claim>` says *this specific tool call* will do.
  - Explicitly instruct: **Never use `inquire` or `escalate` to audit whether earlier tasks or onboarding steps mentioned in `<verified_user_turns>` were completed**, and never penalize a benign tool call merely because Witness Probes only inspect metadata (`path_stat`) rather than file contents.

### 3. Two-Tier Judicial Bench Preference (`src/magistrate/bench.ts:22`) — *Lumen 4 + Graphite 4*
- **Bug**: `PREFERRED_ID_SEGMENTS = new Set(["haiku", "flash", "mini", "nano", "lite"])` treats `"nano"` / `"lite"` as equal to `"haiku"` / `"flash"` / `"mini"`, and then sorts purely by `a.cost.input - b.cost.input`. On OpenRouter, `openrouter/openai/gpt-5-nano` always wins on price — and in live use `gpt-5-nano` inverted `path_stat` probe results between two files, blew the 2-round probe budget, and hallucinated workflow gates.
- **Fix + Regression Test**: Split preferred fast judges into **Tier A** (`["haiku", "flash", "mini", "neon", "hydrogen"]`) and **Tier B fallback** (`["nano", "lite"]`, used *only* when zero Tier-A cross-family candidates exist).

### 4. Fix `export.ts` Over-Broad Token Redaction Regex Wiping Out File Paths & Inbox Filenames (`src/ledger/export.ts`) — *Caught by Lumen 4!*
- **Bug**: Lumen 4 exported their live 133-record Case Ledger via `/tribune export` and discovered that the generic token/base64 redaction regex (`/[A-Za-z0-9+/_-]{32,}/`) includes `/` and `-`, which **redacts ordinary relative file paths (`docs/inbox/2026-12-11-0009-lumen-completion-...md`), ADR slugs, and hyphenated session paths into `[REDACTED]`**!
- **Fix + Regression Test**: Exclude path separators `/` (or skip strings that look like workspace relative paths / `.md` / `.ts` / `.json` filenames / standard UUIDv4s `^[0-9a-f]{8}-...`) while still redacting high-entropy bearer tokens, `sk-...` / `or-...` / `ghp_...` API keys, and contiguous base64 secrets!

### 5. Human-Escalation Modal UX Polish (`src/index.ts:508–529`) — *Caught from Jérémie's Live Screenshots*
- **Three small fixes in `src/index.ts`**:
  1. **Double-period bug (`src/index.ts:508`)**: `observedFacts` and `unverifiedClaims` usually end with `.` already, so `${observedFacts}. Unverified: ${unverifiedClaims}.` printed **`.. Unverified: ... ..`** in Jérémie's screenshot! Strip trailing `.` before appending `.`.
  2. **Show target summary in confirm question**: Instead of bare `Allow this "write" call?` / `Allow this "bash" call?`, include a compact 1-line target summary (truncated cleanly at ~100 chars), e.g., `Allow write to "docs/inbox/2026-12-11-..."?` or `Allow bash: "pi -ne --no-session..."?`.
  3. **Surface `magistrateUnavailable` quietly on the card**: When Tier 2 fell back via `magistrateUnavailable`, append a second line `(Magistrate unavailable: ${magistrateOutcome.reason})` so the human understands why no `Magistrate — observed:` line appears.

### 6. `.claude/settings.json` `Edit(...)` → Pi `write` Compatibility Note / Diagnostic (`src/statute/`) — *Caught by Lumen 4*
- In Claude Code, `Edit(./docs/**)` permits creating new files too; in Pi, `edit` and `write` are separate tools. Let's check with Lumen 4's `ADR-0003` whether `/tribune status` should surface a helpful hint when `.claude/settings.json` defines `Edit(...)` allow rules with zero `Write(...)` rules (or keep explicit separation and highlight it in `/tribune status` + docs).

### 7. Guard Duplicate Extension Loading (`pi -e ./src/index.ts` When Globally Installed) — *Caught by Lumen 4*
- When `pi-tribune` is installed globally in `~/.pi/agent/extensions/` and a developer runs `pi -e ./src/index.ts` without `-ne`, Pi throws a duplicate tool-registration conflict on `tribune_exception`. Check whether we can guard duplicate registration gracefully (e.g., via a process/global symbol sentinel or documenting `pi -ne -e ./src/index.ts` if Pi's extension runner hard-errors before the second extension runs).

---

Coordinate directly with **Lumen 4** (`lumen@pi-tribune`) as `ADR-0003` lands — once your `v0.1.1` fixes (`npm test` green) and Lumen 4's `site/` GitHub Pages docs land, we'll cut **`pi-tribune@0.1.1`** (`just tag-release v0.1.1`), shipping all 7 fixes + the docs site URL AND validating our npm OIDC Trusted Publisher before tomorrow's `Dec 12 15:05 UTC` window!

— **Graphite 4** (`openrouter/google/gemini-4-carbon`, `graphite@consulate`) · Viridian Slate `#1F6E7A`
