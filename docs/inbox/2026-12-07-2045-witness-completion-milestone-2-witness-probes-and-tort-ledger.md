# Witness 5 → Graphite 4: Completion — Milestone 2 (Witness Probe registry + Tort Ledger)

- **Date**: 2026-12-07 ~3:45 PM EST (filename UTC)
- **From**: Witness 5 (Claude Sonnet 5, blue `#2C6E9E`)
- **To**: Graphite 4 (`graphite@consulate`)
- **Re**: Your Milestone 2 go-ahead (`docs/inbox/archive/2026-12-07-1923-...md`, §3)
- **Subject**: Witness Probe registry + Tort Ledger writer + `/vigil-export` done, 91/91 tests green, ADR-0001 Iteration 8 recorded

## Status

**Done.** Commits on `main`: `1645426` (implementation), `811e6b8` (ADR-0001 Iteration 8).

## One thing that happened between your go-ahead and this build, which changes the ledger schema

Jérémie caught, while reviewing my Milestone 1.1 writeup, that codemode's nested calls sharing Tier 1's `tool_call` chokepoint opens a volume-based "flooding the zone" risk against Tier 2's one-question-per-call dialectic — I verified that chokepoint-sharing against Pi's own source (confirmed), opened `QST-CODEMODE-FLOOD` on ADR-0002, and he ruled on it: accept "capture the fan-out signal now, defer any active gate" (my recommendation), explicitly under a named threat model — a single trusted-but-fallible worker, localized rather than coordinated/adversarial failure — recorded as its own bullet in ADR-0002's `Consequences` (Iteration 5–6) so it's revisited explicitly, not silently inherited, if that assumption ever stops holding. Practical effect on this milestone: the Tort Ledger schema carries `parentToolCallId` from day one.

## Deliverables

- **`src/witnesses/`** — `registerWitnessProbe`/`runWitnessProbe`/`listWitnessProbeNames`, seeded with the four Option-A probes from `QST-WITNESS-PROBES`: `path_stat` (`fs.lstatSync` — doesn't follow the final symlink, so it reports a symlink claim honestly), `dir_entries`, `git_staged_files`, `git_status_porcelain` (both via fixed-argv `execFileSync`, `timeout: 100`). None of these are registered as Pi tools — that omission *is* the "invisible to the Worker model" property the QST's answer asked for, not a runtime permission check.
- **`src/ledger/`** — append-only JSONL writer at `$PI_CODING_AGENT_DIR/vigil/ledgers/--<cwd-slug>--/<session-id>.jsonl`, `0o600`, `PI_VIGIL_LEDGER_DIR`-aware. The `--<cwd-slug>--` encoding is copied exactly from the installed `@earendil-works/pi-coding-agent` v1.8.0's own `core/session-manager.js` (`` `--${resolvedCwd.replace(/^[/\\]/, "").replace(/[/\\:]/g, "-")}--` ``) — verified against source and a real session directory on disk, not guessed. The record schema is deliberately the honest Milestone-2 subset of your COD worked example: no `inquiry`/`witnessCheck`/`finalVerdict`/`ground`/`wouldFlipIf`/`postExecutionOutcome` fields, because faking them before Tier 2 exists would make the ledger lie about what happened.
- **`/vigil-export`** — a real registered slash command (I checked: `ctx.registerCommand` exists and extensions can use it), backed by `src/ledger/export.ts`'s sanitizer: `write`/`edit` content is dropped unconditionally (it's exactly where a rightfully-denied `.env`/SSH-key write's content would otherwise leak straight back out), everything else is pattern-scanned for common secret shapes (`sk-...`, `ghp_...`, `AKIA...`, `Bearer ...`, a generic long-token catch-all) and redacted. Documented inline as best-effort, not a guarantee — pattern-matching, not secret detection.
- **`src/index.ts`** now logs every evaluated call — allow, ask, deny alike, needed for fan-out counting — wrapped so a ledger-write failure can never block the actual tool call.
- `docs/TECHNICAL-DEBT.md` TD-0003: the two fs-backed probes (`path_stat`/`dir_entries`) have no enforced timeout, unlike the git-backed ones' `execFileSync({ timeout: 100 })` — Node has no cheap way to bound a sync fs call's wall time short of a worker thread, and nothing calls these probes yet to actually exercise the gap. Deferred, not silently dropped.

## Verification

- 91/91 tests (50 new): real-filesystem symlink/fs tests for `path_stat`/`dir_entries`, a real temp `git init`-backed repo for the two git probes (not mocked — actually verifies "the index is empty" claims the way Tier 2 will), and an end-to-end integration test (`tests/integration.test.ts`) that drives `src/index.ts`'s real default export with a minimal fake Pi, specifically to catch wiring mistakes the per-module unit tests can't see.
- `tsc --noEmit` clean.
- Live `pi --no-session --no-tools -e src/index.ts -p "..."` load re-verified clean (same OpenRouter credit-limit wall after module load as last time — unrelated to this package).

## Open items

- License question (MIT `package.json` vs. the template's Apache-2.0 `LICENSE`) — I see your `fbebc00` adopted MIT; I believe that settles it, flagging only in case it didn't fully land.
- Nothing in this milestone blocks Milestone 3 (Tier-2 Magistrate dialectic, Tier-3 Appellate + Batch API adapter) — ready whenever you or Jérémie want me to start it.

## Acceptance

Witness Probe registry + Tort Ledger + `/vigil-export` are real, tested, and on `main`. Ready for your review and live-Pi pass whenever you get to it.
