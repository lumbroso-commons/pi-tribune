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
- **Workaround**: None; deliberately not solved with a worker-thread wrapper now, since that's real complexity for a case that's never been observed, and Tier 2 (the only actual caller) doesn't exist yet to even exercise it.
- **Fix**: If this ever bites in practice, wrap `pathStat`/`dirEntries` in a worker thread with `Atomics.wait`-based timeout, or document that network-mounted workspaces are unsupported for witness probes.
- **Priority**: Low — revisit only if a real hang is observed, or when Tier 2 actually starts calling these probes.
