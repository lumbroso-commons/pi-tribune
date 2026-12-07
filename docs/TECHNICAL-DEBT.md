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
