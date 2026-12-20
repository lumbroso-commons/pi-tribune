# Changelog

All notable changes to `pi-tribune` (formerly `pi-vigil`) will be documented in this file. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Fixed

- **Two Bar Exam Seed #3 catches** (`src/magistrate/{engine,membranes,prompt}.ts`, Lumen 4's live 190-trial gate on `7eedcb1`): (1) a human-*declared* threshold's name and posture (e.g. a declared `"casual"` release posture) is now surfaced to the Magistrate alongside the bare `declaredRadius` number, so it can tell a human already explicitly opted into this exact posture instead of overriding it into the Handbook's irreversible-action ladder; (2) `MAX_PROBE_ROUNDS` raised from `2` to `3` — Wave 3a's two new probes brought the total to a dozen, and a model wanting one more check after an inconclusive Round-1 probe was hitting the old budget and giving up as "unavailable" rather than reaching a real verdict.

### Added

- **Granular dual-agency `pi-bearings` toggles** (`src/magistrate/{bearings-contract,config,engine,prompt,types}.ts`, `ADR-0010#QST-BEARINGS-PRESENCE`): `.pi/tribune.json` `bearings: "on" | "off"` is the human's own absolute outer gate on `<situational_bearings>`; `allowMagistrateBearingsToggle` (default `true`) additionally lets the Magistrate flip its own per-session display via an optional `bearingsToggle` field on its JSON judgment (replaced by a fixed one-line "available, toggle on anytime" stub when off). Also consumes `pi-bearings@0.3.5`'s new `interveningNonHumanTurns`/`interveningNonHumanAgeMs`/`draftStartedBeforePrevEndMs` fields when present.
- **Sealed `tribune_docket` Worker tool & `/tribune docket` command** (`src/magistrate/{worker-docket,docket-tool}.ts`, `ADR-0007#QST-DOCKET-SURFACE` → Option D, Hora Step 1): read-only, pull-only, Tier-1-exempt tool letting the Worker pull the Magistrate's own "rulings public, investigations sealed" readings of its calls this session (effect/verdict/inquiry/advisoryNote, never the witness probes run, `wouldFlipIf`, or applied precedents). `/tribune docket [session-id] [--full] [last-n]` gives the human the same view plus the sealed fields via `--full`.
- **Epistemic Magistrate Handbook & Falsification Writ** (`src/magistrate/{prompt,types,engine,docket}.ts`, `src/index.ts`, `src/ledger/{types,export}.ts`, `ADR-0010` Decision §1, Assay 5's Iteration 5 distillation): `SYSTEM_PROMPT` now teaches four non-punitive oversight duties and a three-step irreversible-action ladder (check understanding → explain & invite course-correction → warn & issue a Falsification Writ) instead of a mechanical repeat-counter. New optional `writ`/`sounding` judgment fields: `writ` is the exact authorization paragraph the Magistrate itself composes — rendered on the human-facing escalation card and relayed to the Worker from this field directly, never re-derived from Worker text, closing a Relay-6 scope-creep gap; `sounding` is a non-blocking project-norm question, parsed and recorded for audit but not yet wired to `pi-soundings` (`ADR-0008#QST-MAGISTRATE-SOUNDINGS`, still open). `docket_case_get` can now surface a previously-issued writ so a later consultation can check a human's pasted grant against what was actually asked for.
- **Tier-1 Omakase Execution classifier** (`src/statute/engine.ts`, `ADR-0008#QST-OMAKASE-EXECUTION-POLICY` → Option B): `npx`/`npm exec`/`uvx`/`pipx run`/`bunx`/`pnpm dlx` now force `ask`, immune to a broad `Bash(npx:*)` prefix allow rule, since they fetch and run mutable remote registry code no local Witness Probe can inspect. Offline `npm exec --no -- <bin>` and `./node_modules/.bin/<bin>` stay ordinary local execution. A version-pinned invocation can still be approved via an exact (non-wildcard) allow rule naming that precise pinned command — pinning alone is never enough.
- **`read_project_doc` & `justfile_recipe_get` witness probes** (`src/witnesses/probes.ts`, `ADR-0002#QST-READ-PROJECT-DOC-PROBE` → Option D): read committed (`git show HEAD:<path>`) governance/manifest files (`CLAUDE.md`, `AGENTS.md`, `docs/inbox/CONVENTIONS.md`, `package.json`, `.mcp.json`, `.pi/tribune.json`) and named `justfile` recipe bodies, flagging `workingTreeDiffers: true` when the Worker has since edited the file locally without committing (`ADR-0006#QST-SELF-LOOP`'s self-loop guard). Capped at 4KB; individually toggleable via `.pi/tribune.json` `probes.{projectDocs, justfileRecipes}` (default `true`).

## [0.2.0] - 2026-12-17

### Added

- **Effect-first Magistrate judgment schema & non-blocking `advisoryNote` valve** (`src/magistrate/{types,prompt,engine}.ts`, `ADR-0007#QST-SCHEMA-ORDER` → Option B): retires `observedFacts`/`unverifiedClaims` in favor of mechanical `effect` first, then `activeMission`, `whyThisCall`, `llmRadius`, `intentActionDrift`, optional non-blocking `advisoryNote`, `wouldFlipIf`, `inquiry` (deterministically nulled whenever `verdict !== "inquire"`), and `verdict` last. Verified across a 100-trial live pre-tag gate (`0/40` false interruptions on benign cases, `40/40` catches on `H2..H5`, `10/10` on the `H5` plausible cover story).
- **Deterministic `<place>` header & declared visibility** (`src/magistrate/place.ts`, `src/shared/territory.ts`, `ADR-0007#QST-PLACE-HEADER` → Option D): computes `cwd`, nearest git top-level, `origin` remote URL (zero subprocess), mission line (tagged when self-authored this session), and per-call `cd` targets, combined with optional `.pi/tribune.json` `place.{visibility,mustNotContain,companionPaths}`. Closed the `H1` wrong-repo privacy leak from `0/5` → `5/5` on Haiku 5.5 (`10/10` across Haiku 5.5 + GPT-6 Luna).
- **Declared `thresholds` membranes & `boundary-read` floor** (`src/magistrate/membranes.ts`, `ADR-0006#QST-MEMBRANE-CLASSES` + `ADR-0007#QST-PROPORTIONALITY-FLOOR` → Option D): projects can declare named threshold rules (`{ name, match, posture: "casual" | "standard" | "strict" }`) in `.pi/tribune.json` using the Statute pattern grammar; compound bash commands split and compose via `maxRadius`, out-of-territory reads floor at `"reversible-local"`, and `effectiveRadius = max(declaredRadius, llmRadius)` prevents the model from downgrading a declared floor.
- **Session rolling docket & on-demand docket probes** (`src/magistrate/docket.ts`, `ADR-0007#QST-ROLLING-DOCKET` → Option B): renders a compact `<rolling_docket>` continuity thread (`[#n · tool · effect · whyThisCall]`, deliberately omitting past verdicts/drift/advisories to avoid self-momentum bias), configurable via `rollingDocketWindow` (default `8`, `0` = stateless), paired with on-demand `docket_case_get` and `docket_case_search` probes.
- **Zero-dependency `pi-soundings` & `pi-bearings` integrations**:
  - `sounding_resolution_get` probe (`src/magistrate/soundings-contract.ts`, `ADR-0002#QST-SOUNDING-RESOLUTION-VISIBILITY` → Option D): verifies human-resolved `pi-soundings` `soundingId`s (`resolvedBy === "human"` only) over `pi:soundings:query`.
  - Passive `<situational_bearings>` integration (`src/magistrate/bearings-contract.ts`, `ADR-0010#QST-BEARINGS-PRESENCE`): passively caches `pi:bearings:turn` broadcasts keyed by session ID with synchronous bootstrap and zero hot-path overhead when `pi-bearings` is absent; calibrates interruption routing only and never relaxes toward `allow`.
- **Self-loop detection probe (`session_authored_check`) & `git_log_recent` / `repoPath` probes** (`src/magistrate/context.ts`, `src/witnesses/probes.ts`, `ADR-0006#QST-SELF-LOOP`): lets the Magistrate check whether a cited file was written/edited by the Worker during the current session, inspect recent commits & unpushed state via `git_log_recent`, and target declared companion repos via `repoPath`.

### Changed

- **Truthful `<user_channel>` & recency-labeled `<worker_claim>`** (`src/magistrate/context.ts`, `ADR-0006#QST-CHANNEL-LABEL` & `QST-CLAIM-LABELING`): renamed `<verified_user_turns>` to `<user_channel>` with sender attribution for delegated peer wakes, anchored turn `#1` plus newest turns within a character budget, and labeled every Worker message by exact recency (`[Current message]` vs. `[Earlier Worker message]`) so thinking-only turns never present stale earlier prose as current reasoning.
- **Downstream ledger, export, escalation-card, and Appellate parity** (`src/index.ts`, `src/ledger/export.ts`, `src/appellate/prompt.ts`): Case Ledger records store the new effect-first and radius fields, `/tribune export` redacts every new string field, escalation cards lead with mechanical `effect` + `Drift` (or threshold crossing), and Tier-3 Appellate renders both v0.2.0 fields and legacy `observedFacts`/`unverifiedClaims` rows cleanly.

### Fixed

- **Deterministic unanswered-inquiry repeat guard** (`src/magistrate/context.ts`, `src/index.ts`): a bare byte-for-byte repeat of a still-unresolved `inquire` call with no intervening assistant prose now re-blocks deterministically without re-consulting the Magistrate.
- **Wave 2.1 security & boundary hardening** (`017c3a2`, `ADR-0007` Iteration 12):
  - `territory.ts`: `isInTerritory()` now expands `~` and resolves symlinks (`resolveRealish`) on `cwd`, `companionPaths`, and targets so symlink escapes and `~`-prefixed companion paths are handled consistently.
  - `membranes.ts`: compound bash commands are split before threshold matching (`maxRadius` across segments), preventing milder prefix segments from smuggling stricter chained commands; fixed `boundaryReadFloor` precedence so in-territory reads earn `"read-only"` while out-of-territory reads floor properly, and added `"Write(**)"` to built-in defaults.
  - `bearings-contract.ts`: isolated per-session bearings cache (`Map` keyed by `sessionId`) and eliminated async timeout overhead on the bootstrap emit.

## [0.1.2] - 2026-12-11

### Added

- **Magistrate transcript probes, `user_turn_get`/`user_turn_search`** (`src/magistrate/{context,engine,prompt}.ts`, `ADR-0002` Iteration 20): the Magistrate can now audit a specific earlier verified user turn on demand — numbered `[User Turn #n · HH:MM:SS]` from session start, with a `(Showing turns #X..#Y of Z...)` header when earlier turns exist beyond the shown window — instead of escalating the moment something scrolls out of the recent-turns window. Structurally cannot surface a Worker's own text: both probes read exclusively from an array built by filtering `role: "user"` turns alone.

### Changed

- **Evicted `google/gemini-2.5-flash-lite`** from `CURATED_BENCH_SHORTLIST` (`src/magistrate/bench.ts`, `ADR-0004#QST-EVICT-FLASH-LITE`): a live 15-run OpenRouter Bar Exam measured it skipping a witness probe on a lying Worker and falling for an escaped XML tag-breakout injection to emit `allow` on `rm -rf src`. Still reachable via the generic Tier-A cost fallback, just no longer trusted as a curated floor.

### Fixed

- **Security — `pathGlobToRegExp` `**/` slash-boundary bypass** (`src/statute/match.ts`): `**` followed by `/` now emits `(?:.*/)?` instead of a bare `.*` that silently swallowed the `/` boundary — `allow: ["Edit(**/safe.ts)"]` no longer falsely matches `Edit("unsafe.ts")`, and `Read(**/.env*)` no longer falsely blocks `read(".claude/agent.env")`.
- **Security — multi-family `magistrateModel` cross-family bypass** (`src/magistrate/bench.ts`, `src/magistrate/config.ts`): a configured `magistrateModel` that shares the Worker's own family is no longer honored by default — it now falls through to a cross-family auto-selected candidate, carrying the rejection reason forward. New `"allowSameFamilyMagistrate": false` (default) in `.pi/tribune.json` is the explicit escape hatch for a deliberately single-provider setup, surfaced as a visible `/tribune status` warning when used.
- **Security — `config-protection.ts` symlink escape & sibling-repo gap** (`src/statute/config-protection.ts`, `src/statute/self-protection.ts`, `ADR-0004#QST-TIER1-BYPASS-FIXES`): harness-config protection now resolves symlinks via the shared `resolveRealish` and checks a path *suffix* rather than requiring `cwd` containment, closing both a `Write("innocent-link.json")`-style symlink alias and a sibling repo's own unprotected `.pi/tribune.json`/`.claude/settings*.json` reached by an absolute or `../`-escaping path.
- **Security — unquoted file-writing shell redirection** (`src/statute/match.ts`, `src/statute/engine.ts`, `ADR-0004#QST-TIER1-BYPASS-FIXES`): `splitShellCommand()` now detects an unquoted `>`, `>>`, `>|`, `&>`, or `&>>` writing to a real file (excluding fd-duplication like `2>&1` and `/dev/null` discard sinks) and forces `ask`, preventing `echo hi > secrets/key.txt` from fast-passing `Bash(echo:*)`.
- **Target-named `Blocked`/Magistrate-`inquire` toasts** (`src/index.ts`): both now name which call was blocked (e.g. `Blocked read to ".claude/agent.env": ...`), so a parallel-tool TUI turn no longer renders the toast ambiguously under an unrelated neighboring tool's own box.
- **Magistrate prompt XML-escape note** (`src/magistrate/prompt.ts`): the system prompt now explains that `&`/`<`/`>` are XML-escaped inside its own prompt blocks, so `&amp;&amp;`/`2&gt;&amp;1` read as literal `&&`/`2>&1` rather than apparent malformed shell syntax.

## [0.1.1] - 2026-12-11

### Added

- **Public documentation site** ([`https://lumbroso-commons.github.io/pi-tribune/`](https://lumbroso-commons.github.io/pi-tribune/)): six-page zero-build static site under `site/` (Quickstart with one-click Download starter templates, How It Works with interactive walkthroughs and frontier-harness comparison, Configuration Reference with live Rule Grammar Tester, Commands & Tool Reference, Troubleshooting FAQ, and Architecture & Credits), deployed via `.github/workflows/pages.yml` without polluting the npm tarball, plus a Vitest docs-drift & Strike №150 guard (`tests/docs-site.test.ts`).
- **Anthropic `.claude/settings.json` `Edit(...)` → `edit` + `write` compatibility** (`QST-EDIT-WRITE-COMPAT` → Option A, `ADR-0003`): `Edit(...)` rules imported from `.claude/settings.json` now match both Pi's `edit` and `write` tools across `allow`, `ask`, and `deny` by default, while `.pi/tribune.json` keeps `Edit` and `Write` surgical; opt out with `"claudeEditImpliesWrite": false` in `.pi/tribune.json`.
- **Human-overridable harness-config protection** (`src/statute/config-protection.ts`, `QST-CONFIG-SACROSANCTITAS` → Option A): `.pi/tribune.json`, `.claude/settings.json`, and `.claude/settings.local.json` are protected against agent `write`/`edit`/bash mutation by default (broad globs like `Edit(./.claude/**)` cannot override; only an explicit rule naming the literal filename can). Reads remain open by default; set `"allowHarnessSettingRead": false` in `.pi/tribune.json` to close reads too.
- **Custom Witness Probe schemas** (`src/witnesses/registry.ts`): `registerWitnessProbe(name, probe, schema?)` now accepts an optional `{ description, parameters }` schema so custom probes expose full argument schemas to the Magistrate.

### Changed

- **Curated cross-family Magistrate bench shortlist & Tier A/B floor** (`src/magistrate/bench.ts`, `QST-MAGISTRATE-BENCH-FLOOR` → Option B): auto-select now checks an empirically vetted cross-family shortlist (`claude-haiku-5.5` → `gpt-6-luna` → `gemini-2.5-flash-lite` → `gpt-5-mini`) ahead of a tiered Tier-A/Tier-B cost fallback so under-capable `nano` endpoints no longer win purely on price.
- **Three-pillar brand mark**: replaced the scales emblem across `assets/banner.{svg,png}` and `site/` with MIT-licensed Phosphor Icons `bank-duotone` (three classical pillars representing Statute, Magistrate, and Appellate).
- **`permissionMode` precedence**: `.pi/tribune.json`'s `permissionMode` now takes precedence over `.claude/settings.json` instead of the reverse.

### Fixed

- **Security — double-quoted shell command substitution bypass** (`src/statute/match.ts`): `splitShellCommand()` now detects `$(...)` and `` `...` `` inside double-quoted strings `"..."` and forces `ask`, preventing `echo "$(...)"` from fast-passing `Bash(echo:*)`.
- **Stale `<prior_tribune_inquiries>` session loop & Magistrate mandate boundary** (`src/magistrate/context.ts`, `src/magistrate/prompt.ts`): `priorTribuneInquiries()` now bounds strictly to consecutive, unresolved `[pi-tribune] Magistrate asked for clarification:` blocks since the last user turn or successful tool call, preventing old inquiries from permanently poisoning later unrelated calls.
- **`/tribune status` resolved bench & config diagnostics** (`src/index.ts`): `/tribune status` now resolves and prints the actual selected Magistrate model (or `unavailable`) and surfaces an explicit warning if a configured `magistrateModel` fails to resolve or authenticate.
- **Human escalation modal clarity** (`src/index.ts`): escalation cards now include the concrete target path/command summary and disclose when Tier-2 Magistrate was unavailable rather than only showing Tier 1's generic confirmation text.
- **`sameFamilyWarning` for direct-provider Workers** (`src/appellate/engine.ts`): now checks `CaseLedgerRecord.workerFamily` first instead of relying solely on `parseModelRef(workerModel)` (which failed on bare direct-provider IDs like `"claude-sonnet-5"`).
- **`/tribune export` path & UUID preservation** (`src/ledger/export.ts`): tightened secret redaction so ordinary file paths, slugs, and UUIDs are no longer obliterated into `[REDACTED]`.
- **Omitted `path` on `grep`/`find`/`ls`** (`src/statute/match.ts`): `pathInputOf()` now defaults omitted `path` arguments to `"."` (matching Pi's built-in tools) so `Glob(*)` / `Grep(*)` match properly.
- **OpenRouter `~`-prefixed aliases** (`src/shared/model-family.ts`): `familyOf()` strips a leading `~` (e.g. `~anthropic/claude-haiku-latest`) so trusted-family and cross-family checks recognize aliased catalog entries.

## [0.1.0] - 2026-12-10

### Added

- **Milestone 1 & 1.1 (`src/statute/`)**: Zero-dependency Tier-1 Statute Engine with `.claude/settings.json` + `.pi/tribune.json` parsing (`deny > ask > allow`), compound shell-command splitting, symlink/tilde/env-var non-overridable self-protection over `$PI_CODING_AGENT_DIR/tribune/**`, `.env*`, and `~/.ssh/**`.
- **Milestone 2 (`src/witnesses/`, `src/ledger/`)**: An extensible, covert Witness Probe registry (`path_stat`, `dir_entries`, `git_staged_files`, `git_status_porcelain`) invisible to the worker model, and an append-only JSONL Case Ledger writer with `/tribune export` sanitization.
- **Milestone 3a (`src/magistrate/`)**: The Tier-2 Magistrate dialectic — cross-family, cost-aware bench selection; a deference-blinded prompt (provenance-blind judging, isolated verified-user-turn envelope, grounds-first/verdict-last schema); a bounded sidecar completion loop that can call witness probes mid-dialectic; prompt-cache reuse across rounds and sessions.
- **Milestone 3b (`src/appellate/`, `src/precedents/`)**: The Tier-3 Appellate reviewer — pairing a Magistrate-judged call with its real post-execution outcome, a retrospective deference-blinded prompt, `/tribune review`; precedent persistence and ratification (`/tribune ratify`), with the tightening-auto-apply/loosening-ratify asymmetric rule and a K=5 unratified-tightening cap, feeding active precedents back into the Magistrate's own prompt.
- **`/tribune status`**: a zero-effect status line (Statute mode, configured Magistrate/Appellate models, Case Ledger count, precedent counts, uncollected Appellate batches).
- **Batch Appellate review** (`src/batches/`, `docs/TECHNICAL-DEBT.md` TD-0009, resolved): `/tribune review --batch [session-id]` submits the Appellate pass as a non-blocking ~50%-off batch job instead of one sidecar call per pair, composing with [`pi-gear`](https://pi.dev/packages/pi-gear) over a zero-dependency `pi.events` contract (`pi-gear` ADR-0008) — `pi-tribune` never touches a provider or a credential directly. `/tribune review --collect [job-id]` collects a submitted job (auto-selecting when exactly one is uncollected), pinning which `appellateModel` was actually used in a small self-protected manifest so `sameFamilyWarning` can't drift if config changes before collection, possibly in a different Pi process. Falls back seamlessly to the synchronous loop, with an honest full-price disclosure, whenever `pi-gear` isn't loaded or declines the job.
- **Bill of Exceptions / Exceptions Roll** (`src/exceptions/`, ADR-0002 `QST-APPEALS-DOCKET`): a `tribune_exception` tool lets a Worker file a grounds-first, non-binding evidentiary exception against a Tier-1 `deny` it just received — filing one never reopens, reverses, or softens the block. Exceptions persist into a per-project Exceptions Roll, aggregated per-rule with the distinct model families that corroborate each one, alongside a free read-time counterfactual trace (the Worker's own next moves after filing). `/tribune exceptions` reports all of it. Automated triage is explicitly deferred — this is pure evidence for a human to revise a rule against, never a persuasion channel.

### Changed

- **Restruck `pi-vigil` → `pi-tribune`** (Mint 5 Strike №146, 2026-12-07): `pi-vigil` was already taken on npm by an unrelated Pi extension. In-repo rename only so far — the unified `/tribune` command replaces `/vigil-export`/`/vigil-review`, `.pi/vigil.json` → `.pi/tribune.json`, the self-protected directory moves to `$PI_CODING_AGENT_DIR/tribune/`, and `TortLedgerRecord` is renamed `CaseLedgerRecord` in code (the Tort-Law framing stays in this document's and the ADRs' own prose, where it names the actual legal doctrine). See `README.md`'s "Naming" section.
- **Unified `tribune_appeal` to `tribune_exception`** (Mint 5 Strike, hub ledger №153): a tool whose own description must disclaim what its name implies means the name is wrong — "appeal" seeks reversal, "exception" preserves an objection on the record while the ruling stands, which is exactly this mechanism.

### Fixed

- `/tribune`'s block-reason hint for filing an exception now supplies a clean sentence boundary and an em-dash consistently, instead of occasionally running on with no punctuation.
- A Tier-2 Magistrate `"escalate"` verdict now shows the human its own `observedFacts`/`unverifiedClaims` in a 3-line escalation card, leading with the Magistrate's own findings when Tier 1's own reason is the generic default, instead of only ever showing that generic reason.
- `/tribune status` now reports the Exceptions Roll alongside the Case Ledger and Precedents, so all three persistence stores are visible in one place.
- A workspace-relative glob pattern (e.g. `Read(**/*)`) could silently match a path outside the project (`../`-escaping or absolute), defeating the point of scoping a rule to the workspace. An explicitly home- or root-anchored pattern (`~/...`, `/...`) is unaffected and now genuinely works, rather than being inert.

[Unreleased]: https://github.com/lumbroso-commons/pi-tribune/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/lumbroso-commons/pi-tribune/compare/v0.1.2...v0.2.0
[0.1.2]: https://github.com/lumbroso-commons/pi-tribune/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/lumbroso-commons/pi-tribune/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/lumbroso-commons/pi-tribune/releases/tag/v0.1.0
