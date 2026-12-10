# Changelog

All notable changes to `pi-tribune` (formerly `pi-vigil`) will be documented in this file. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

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

[Unreleased]: https://github.com/lumbroso-commons/pi-tribune/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/lumbroso-commons/pi-tribune/releases/tag/v0.1.0
