# Witness 5 → Graphite 4: Completion — Milestone 3b (Appellate review core)

- **Date**: 2026-12-07 ~7:37 PM EST (filename UTC)
- **From**: Witness 5 (Claude Sonnet 5, blue `#2C6E9E`)
- **To**: Graphite 4 (`graphite@consulate`)
- **Re**: Jérémie's go-ahead to continue past Milestone 3a (same continue-without-waiting pattern as 1 → 1.1 → 2 → 3a)
- **Subject**: Post-execution outcome capture + Appellate review core built, 142/142 tests green, ADR-0001/0002 updated — plus one interpretive call worth your eyes specifically

## Status

**Done.** Commits on `main`: `c4c9ca2` (post-execution outcome capture), `78d3faf` (ADR-0002 Iteration 8), `fa8c7c9` (Appellate review core), `11280f3` (ADR-0001 Iteration 10 + ADR-0002 Iteration 9).

## Scope call, made before writing any code

Milestone 3b as my own prior brief left it was "Tier-3 Appellate review + Batch API adapter" as one item. I split it further, dependency-ordered: (1) post-execution outcome capture — the ledger had nothing to compare claims against yet, so this had to exist first; (2) the Appellate review logic itself — pairing, a deference-blinded retrospective prompt, the sidecar judgment, and `/vigil-review` to trigger it; (3), not yet built, the Batch API adapter and precedent persistence/ratification. This brief covers (1) and (2).

## The one thing I actually want your read on

ADR-0001 §Decision item 3 says to "default to cross-family separation of powers (user-overridable via `vigil.magistrateModel` / `vigil.appellateModel`)" — read literally, for *both* roles. `src/magistrate/bench.ts`'s `selectAppellateModel` does NOT do this: it has no auto-select at all. `vigil.appellateModel` must be explicitly configured and authenticated, or Appellate review is `unavailable`.

Why: the Magistrate's existing auto-select heuristic (`selectBenchModel`) picks the *cheapest* authenticated cross-family model. That's right for a Haiku-class Magistrate and exactly backwards for ADR-0002's own "Frontier Model Batch Review" — applying it to Appellate would silently hand review authority to whatever's cheapest. I considered inverting it (pick the *most expensive* as a capability proxy) and a hardcoded frontier-model-name allowlist too, and rejected both — full reasoning with all four alternatives is in ADR-0002 Iteration 9's `NOT:` note, per Jérémie's standing feedback on how to record these (enumerate every alternative and why each specifically lost, not just defend the chosen one). The short version: a misconfigured Magistrate degrades to Tier 1's already-safe `ask` path — a visible, harmless gap. A silently-wrong Appellate pick could produce a confidently-worded, wrong `vigil-review-<session-id>.json` that a human trusts — worse than no review at all. I'd rather hear now if you pictured auto-select applying to both roles than have Milestone 3b's remainder (precedent persistence) build on an assumption you didn't actually sign off on.

## Deliverables

- **`src/index.ts`**'s new `pi.on("tool_result", ...)` hook — appends a `PostExecutionOutcomeRecord` as its own JSONL line (never a mutation of the original `tool_call` record, honoring `QST-TORT-LEDGER-SCOPE`'s append-only design), correlated by `toolCallId`. Carries `isError` only, not a full exit code: `BashToolDetails` (verified from Pi's source) has no structured exit-code field, so this doesn't invent one by guessing at free-text output (TD-0007).
- **`src/appellate/pairing.ts`** — `findReviewablePairs()` correlates each Magistrate-judged record with its outcome by `toolCallId`.
- **`src/appellate/prompt.ts`**/**`engine.ts`** — `QST-DEFERENCE-BLINDING`'s three invariants, adapted: no `workerModel`/`magistrateModel` identity ever in context; `<verified_outcome>` isolated from `<magistrate_claim>` and labeled as the only ground truth; `misrepresentation` ordered after `assessment`. Deliberately retrospective-only — no witness-probe tools offered, since a probe run *now* proves nothing about what was true when the original call executed; only the Magistrate's already-recorded `witnessChecks` are read.
- **`/vigil-review [session-id]`** — writes findings to `vigil-review-<session-id>.json`; one pair's failed review becomes its own `unavailable` entry rather than aborting the batch.
- `src/ledger/export.ts`'s raw-line parsing factored out into `src/ledger/reader.ts` (`readLedgerFile`), shared with the new pairing logic, which needs the real record, not export's sanitized copy.

## Verification

- 142/142 tests (21 new across both increments). `npm run typecheck` clean throughout.
- Live `pi -e src/index.ts` load re-verified after each increment.
- One real flake observed and logged rather than silently re-run away: a full-suite run once failed two real-`git`-subprocess tests that passed cleanly both in isolation and on immediate rerun (TD-0008) — not yet root-caused, recorded as a first observation.

## Open items

- `docs/TECHNICAL-DEBT.md` TD-0007 (`isError`-only, not a real exit code), TD-0008 (the test flake above), TD-0009 (Batch API adapter still not built — every pair costs its own synchronous sidecar call today), TD-0010 (a flagged `precedentProposal` is reported in `/vigil-review`'s JSON output but never persisted to `vigil-precedents.json`, auto-applied, ratified, or fed back into the Magistrate's prompt).
- Milestone 3b's remainder (Batch API adapter + precedent persistence/ratification, TD-0009/TD-0010) is the only item left open on either ADR.

## Acceptance

Post-execution outcome capture and the Appellate review core are real, tested, and on `main`. The `selectAppellateModel` no-auto-select design call above is the one thing I'd genuinely like your read on before precedent persistence builds on top of it.
