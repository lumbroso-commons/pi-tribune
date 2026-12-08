# Changelog

All notable changes to `pi-tribune` (formerly `pi-vigil`) will be documented in this file. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.1.0] - Unreleased

### Changed

- **Restruck `pi-vigil` → `pi-tribune`** (Mint 5 Strike №146, 2026-12-07): `pi-vigil` was already taken on npm by an unrelated Pi extension. In-repo rename only so far — the unified `/tribune` command replaces `/vigil-export`/`/vigil-review`, `.pi/vigil.json` → `.pi/tribune.json`, the self-protected directory moves to `$PI_CODING_AGENT_DIR/tribune/`, and `TortLedgerRecord` is renamed `CaseLedgerRecord` in code (the Tort-Law framing stays in this document's and the ADRs' own prose, where it names the actual legal doctrine). See `README.md`'s "Naming" section.

### Added

- **Milestone 1 & 1.1 (`src/statute/`)**: Zero-dependency Tier-1 Statute Engine with `.claude/settings.json` + `.pi/tribune.json` parsing (`deny > ask > allow`), compound shell-command splitting, symlink/tilde/env-var non-overridable self-protection over `$PI_CODING_AGENT_DIR/tribune/**`, `.env*`, and `~/.ssh/**`.
- **Milestone 2 (`src/witnesses/`, `src/ledger/`)**: An extensible, covert Witness Probe registry (`path_stat`, `dir_entries`, `git_staged_files`, `git_status_porcelain`) invisible to the worker model, and an append-only JSONL Case Ledger writer with `/tribune export` sanitization.
- **Milestone 3a (`src/magistrate/`)**: The Tier-2 Magistrate dialectic — cross-family, cost-aware bench selection; a deference-blinded prompt (provenance-blind judging, isolated verified-user-turn envelope, grounds-first/verdict-last schema); a bounded sidecar completion loop that can call witness probes mid-dialectic; prompt-cache reuse across rounds and sessions.
- **Milestone 3b (`src/appellate/`, `src/precedents/`)**: The Tier-3 Appellate reviewer — pairing a Magistrate-judged call with its real post-execution outcome, a retrospective deference-blinded prompt, `/tribune review`; precedent persistence and ratification (`/tribune ratify`), with the tightening-auto-apply/loosening-ratify asymmetric rule and a K=5 unratified-tightening cap, feeding active precedents back into the Magistrate's own prompt.
- **`/tribune status`**: a zero-effect status line (Statute mode, configured Magistrate/Appellate models, Case Ledger count, precedent counts).

### Deferred

- **Batch API adapter** (`docs/TECHNICAL-DEBT.md` TD-0009): Pi's extension-facing `ModelRegistry` exposes no batch/deferred primitive today; a raw-HTTP adapter would be a new credential-adjacent surface for a feature not yet costing anyone anything. Revisit once real volume justifies it, or once `pi-gear`'s own batch-send work (coordinated separately) offers something `pi-tribune` could consume instead of building its own.
