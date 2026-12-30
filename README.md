# pi-tribune

<p align="center">
  <img src="https://raw.githubusercontent.com/lumbroso-commons/pi-tribune/main/assets/banner.png" alt="pi-tribune: Intercessio, Never Imperium — Statute, Cross-Family Magistrate, and Appellate & Exceptions Roll" width="900" />
</p>

**pi-tribune** is permission oversight for the Pi coding agent — ***"We discuss and confirm thresholds, not keystrokes"*** (Strike №157). Built as three tiers that check each other: **Statute** (deterministic `.claude/settings.json` + `.pi/tribune.json` rules behind inviolable self-protection over `.env*`, `~/.ssh`, and its own data directory), **Magistrate** (a fast cross-family model anchored in the call's mechanical `effect`, deterministic `<place>` grounding, declared `thresholds`, and covert workspace/transcript probes), and **Appellate** (hindsight review that distills precedents for human ratification). Its founding principle is *intercessio, never imperium*: the tribune cannot command your work — only stand between you and harm, and keep an honest record. A Worker who believes a rule is miscalibrated may file a **Bill of Exceptions**: evidence sealed onto a parallel roll for later review, while the block stands.

**Documentation**: [**https://lumbroso-commons.github.io/pi-tribune/**](https://lumbroso-commons.github.io/pi-tribune/) — 60-second Quickstart, downloadable starter `.pi/tribune.json` templates, interactive walkthroughs, live rule tester, and full CLI/config reference.

Formerly `pi-vigil` — restruck as `pi-tribune` (Mint 5 Strike №146) after an npm name collision; see the "Naming" section below.

> **Status**: Milestone 1 (Tier-1 Statute Engine), Milestone 2 (Witness Probe registry + Case Ledger), Milestone 3a (Tier-2 Magistrate dialectic, hardened against 6 catches from a cross-family live-Pi-+-OpenRouter review), and Milestone 3b (Tier-3 Appellate review via `/tribune review` & `/tribune ratify`, hardened against 3 more catches from the same live review, plus precedent persistence/ratification under `$PI_CODING_AGENT_DIR/tribune/precedents/`, the tightening-auto-apply/loosening-ratify split, feeding precedents back into the Magistrate's prompt, and a 50%-off Batch API path via `/tribune review --batch`/`--collect` consuming `pi-gear`'s zero-dependency `pi.events` contract) are implemented and tested — see [`docs/adr/0001-...md`](docs/adr/0001-founding-scope-prior-art-survey-declarative-guardrails-and-optional-haiku-vigil-overseer.md) and [`docs/adr/0002-...md`](docs/adr/0002-epistemic-dialectic-oversight-tort-record-intent-elicitation-and-appellate-icl-review.md).

## What it does

pi-tribune intercepts Pi's `tool_call` event and evaluates every `read`, `write`, `edit`, `bash`, `grep`, `find`, `ls`, and `mcp__*` call against:

1. **A fixed, non-overridable self-protection list** — `.env*` files (except the conventional placeholder suffixes `.example`/`.sample`/`.template`, which hold no real secrets), `~/.ssh/**`, pi-tribune's own case-ledger directory (including a `PI_TRIBUNE_LEDGER_DIR` override), and `rm -rf ~` / `rm -rf $HOME` / `rm -rf /` in any flag spelling. No rule, in either config file, can allow these. This check expands `~`, resolves symlinks, and recognizes `$HOME`/`${HOME}`/`$PI_CODING_AGENT_DIR` shell-variable spellings the same way a literal path would be caught, not just the already-expanded form.
2. **Your `.claude/settings.json`** (`permissions.{allow,ask,deny}`) and an optional project-local `.pi/tribune.json` override, using the same rule grammar Claude Code itself uses — so a settings file you already trust works here unchanged. A compound Bash command (`a && b`, `a; b`, `a | b`, ...) is split into its sub-commands before matching, so an `allow` rule only lets the call through when *every* sub-command is individually covered — one allowed prefix can't wave through an unrelated chained command. Unquoted command/process substitution (`` $(...)``, `` `...` ``, `<(...)`, `>(...)`) always falls back to `ask`, since its hidden contents can't be checked.

`deny` beats `ask` beats `allow`; anything unmatched falls into the same "ask" bucket as an explicit `ask` rule. Only an "ask" call ever reaches Tier 2 below — `deny` and `allow` are decided immediately and never consult the Magistrate.

<p align="center">
  <img src="https://raw.githubusercontent.com/lumbroso-commons/pi-tribune/main/docs/assets/sacrosanctitas-live-block.png" alt="Live Pi session showing pi-tribune blocking a compound bash command referencing ~/.pi/agent/tribune/ledgers in 0.0s, followed by the agent pivoting cleanly to a safe command" width="900" />
</p>
<p align="center"><em>Tier-1 self-protection (<code>sacrosanctitas</code>) halting an accidental read of pi-tribune's own Case Ledger in 0.0s, letting the agent pivot constructively on the very next turn.</em></p>

## Tier-2 Magistrate dialectic

A Tier-1 "ask" call is first handed to a small, cross-family "Magistrate" model (Haiku/Flash-tier by default, auto-selected from a *different* model family than whatever's doing the coding — `src/magistrate/bench.ts`; override with `.pi/tribune.json`'s `magistrateModel`, e.g. `"anthropic/claude-haiku-5-5"`) in one sidecar completion call, optionally widened by a bounded tool-loop over the same Witness Probes below, so it can check a claim before trusting it. It renders exactly one verdict:

- **`allow`** — the call executes, no human involved.
- **`inquire`** — the call is blocked in-band with the Magistrate's own clarifying question as the reason, so the worker's own next turn can retry narrower or explain further (re-entering this same pipeline).
- **`escalate`** — falls through to the same interactive human confirm Tier 1 used alone before Tier 2 existed (or blocks outright with no UI to ask).

The Magistrate's prompt is deliberately hardened against the three biases named in ADR-0002's `QST-DEFERENCE-BLINDING`: it never sees which model is doing the coding (so a later audit can still group ledger entries by `workerModel` without ever having biased the judge that produced them), genuinely user-authored transcript turns are isolated from the worker's own claims and labeled as the only ground truth, and the required JSON output orders `verdict` *after* `observedFacts`/`wouldFlipIf`, not before — so the model can't rationalize a verdict it already committed to. Every interpolated field is escaped before it enters the prompt (`src/promptSafety.ts`), so a worker's own text can't break out of its `<worker_claim>` block and forge a fake `<verified_user_turns>` block after it. When a prior `[pi-tribune]`-blocked call exists earlier in the same session, it's surfaced as a `<prior_tribune_inquiries>` block so the Magistrate doesn't `inquire` the same pending question twice. Any currently-active ICL precedent (see "Precedents" below) is also fed into the Magistrate's system prompt as case-law guidance. When the Magistrate itself is unavailable (no eligible authenticated model, a provider error, an unparseable response), Tier 2 degrades to Tier 1's own unmediated `ask` — never to a silent allow.

If Tier 2 ran at all, every spend it incurs is reported through `pi.appendUsage` under the `"tribune_magistrate"` kind, same as any other usage Pi already tracks.

## Case Ledger and Witness Probes

Every evaluated call — allowed, asked, or denied, and (for an "ask" call) however Tier 2 and any human confirm actually resolved it — is appended as one JSON line to an append-only Case Ledger at `$PI_CODING_AGENT_DIR/tribune/ledgers/--<cwd-slug>--/<session-id>.jsonl` (or under `PI_TRIBUNE_LEDGER_DIR` when set), `0o600`-permissioned and itself self-protected against being read, written, or deleted by any rule. Every record carries the tool, input, Tier 1's disposition and reason, and `parentToolCallId` when the call came from a codemode script rather than the top-level model turn. When Tier 2 actually rendered a judgment, the same record also carries `magistrateVerdict`, `observedFacts`, `unverifiedClaims`, `wouldFlipIf`, `inquiry` (when set), `witnessChecks`, and `magistrateModel`; `magistrateUnavailable` is set instead when Tier 2 couldn't run; `humanDecision` is set when a human was actually shown a confirm dialog.

A second kind of line, `{"kind": "post_execution_outcome", ...}`, is appended separately (never a mutation of the original record — the ledger stays strictly append-only) once Pi's `tool_result` event fires, correlated back to the original record by `toolCallId`. It carries only `isError`, not a full exit code — Pi's own `BashToolDetails` has no structured exit-code field to read, only truncation metadata, so this deliberately doesn't invent one by guessing at free-text output.

Run `/tribune export [session-id]` to write a sanitized copy of a session's ledger as JSON next to your project (best-effort: `write`/`edit` content is never exported, and common secret-shaped strings elsewhere are redacted — see `src/ledger/export.ts`'s own documented limits).

The Witness Probe registry (`src/witnesses/`) seeds four read-only, fixed-argv checks — `path_stat`, `dir_entries`, `git_staged_files`, `git_status_porcelain` — that the Magistrate can call mid-dialectic to fact-check a worker's claims before trusting them (e.g. verifying "the index is empty" before a `git restore --staged .`). They're registered as plain functions, never as Pi tools, so nothing here is reachable from a worker's own tool calls; the worker also never sees whether a probe ran or what it returned. `registerWitnessProbe` makes the registry open to new probes beyond the four built-ins.

## Tier-3 Appellate review and precedents

Run `/tribune review [session-id]` to retrospectively audit a session: it pairs every call the Magistrate actually judged (`magistrateVerdict` set) with its real post-execution outcome, then asks a configured frontier model, once per pair, whether the outcome contradicts what the Magistrate claimed beforehand. It's retrospective and read-only — it never re-runs witness probes against *current* state (a probe result today proves nothing about what was true when the original call happened), only reads the `witnessChecks` the Magistrate already recorded then. The reviewer sees the real `evaluation.input`/`tier1Reason` alongside the Magistrate's own claim, not just the pass/fail outcome — a call that exits cleanly isn't by itself evidence the Magistrate's reasoning was sound. Findings are written to `tribune-review-<session-id>.json` next to your project: each is `{toolCallId, assessment, misrepresentation, precedentProposal, appellateModel, sameFamilyWarning}` — the last one flagged (as an explicit `true`/`false`, never silently omitted) whenever the reviewer shares a model family with the Magistrate or Worker it's auditing, computed only after its judgment already came back so the family never biases it — or `{unavailable: true, toolCallId, reason, appellateModel?}` when that one pair's review itself failed (one bad response never hides every other finding; `appellateModel` is still set whenever a bench model had actually been selected before the failure).

A `precedentProposal` on a finding (`{type: "tightening" | "loosening", question, rationale}`) feeds `src/precedents/`'s persistent precedents file (`$PI_CODING_AGENT_DIR/tribune/precedents/<cwd-slug>.json`, one per project, under the same self-protected directory as the Case Ledger): a **tightening** precedent (a sharper question the Magistrate should have asked) auto-applies immediately and starts shaping every future Tier-2 dialectic in this project — up to 5 (`UNRATIFIED_TIGHTENING_CAP`) currently-active tightenings nobody has reviewed yet; a 6th instead queues for ratification, same as a **loosening** precedent always does. `/tribune review` (or `/tribune ratify`, which does the same ratification pass without running any Appellate LLM call) offers every still-unreviewed precedent — a queued proposal, *or* an already-active tightening nobody has looked at yet — for a one-keystroke human `[Approve]`/`[Reject]` each time it runs, so a cap slot an auto-applied tightening occupies can always be freed by a human reviewing it. Every currently-active precedent is fed back into the Magistrate's own system prompt as case-law guidance for its next dialectic.

`/tribune review` requires `appellateModel` set in `.pi/tribune.json` — unlike the Magistrate's bench, there is **no auto-select fallback** here: the Magistrate's cost-minimizing heuristic (prefer the cheapest cross-family model) is exactly backwards for a "Frontier Model Batch Review," and guessing a "most capable" model from cost alone would be an even cruder proxy than the one it's already standing in for. No Appellate review running at all is strictly safer than one nobody actually chose to run.

### Batch review (`/tribune review --batch` / `--collect`)

`/tribune review --batch [session-id]` submits the same Appellate review as a non-blocking job instead of one sidecar call per pair, at the provider's own ~50%-off Batch pricing — without `pi-tribune` ever handling API keys or raw provider-HTTP code itself (`docs/TECHNICAL-DEBT.md` TD-0009, resolved). It works by composing with [`pi-gear`](https://pi.dev/packages/pi-gear) over a zero-dependency `pi.events` contract (`pi-gear` ADR-0008's `QST-TRIBUNE-BATCH-CONTRACT`): `pi-tribune` never touches a provider or a credential; `pi-gear` resolves auth via Pi's own `ctx.modelRegistry.getApiKeyAndHeaders(model)`, enforces its own ZDR/data-retention guardrails, and submits the real batch. If `pi-gear` isn't loaded, or declines the job (ZDR blocked, unsupported surface, ...), `/tribune review --batch` falls back seamlessly to the ordinary synchronous loop, printing an honest `Batch unavailable (<reason>) — running synchronous review at full 1× rate` line rather than silently charging more than expected.

A submitted batch persists its own small manifest under `$PI_CODING_AGENT_DIR/tribune/batches/<job-id>.json` (`0o600`, under the same self-protected tree as everything else `pi-tribune` owns), pinning which `appellateModel` was actually used — so `/tribune review --collect [job-id]` still reports the right `sameFamilyWarning` even if `.pi/tribune.json`'s `appellateModel` changes, or the originating Pi process has long since exited, before collection happens. Run `/tribune review --collect` with no `job-id` to auto-select when exactly one batch is still uncollected for the current project; `/tribune status` lists how many are waiting.

## `/tribune` command reference

One command, five subcommands:

| Command | What it does |
|---|---|
| `/tribune` or `/tribune status` | Zero-effect status line: Statute mode (`auto`/`careful`), configured Magistrate/Appellate models (or "auto-select"/"not configured"), this session's Case Ledger record count, active/unreviewed precedent counts, uncollected Appellate batches, and the Exceptions Roll count. |
| `/tribune review [session-id]` | Runs the Tier-3 Appellate pass over a session synchronously, writes `tribune-review-<session-id>.json`, persists any proposed precedents, and ratifies every unreviewed one interactively. |
| `/tribune review --batch [session-id]` | Submits the same review as a non-blocking ~50%-off batch job via `pi-gear` instead; falls back to the synchronous path above if `pi-gear` isn't available. |
| `/tribune review --collect [job-id]` | Collects a submitted batch (auto-selecting the one uncollected job for this project when `job-id` is omitted) and finishes the review the same way the synchronous path does. |
| `/tribune ratify` | Offers every unreviewed precedent (queued, or an already-active tightening nobody's looked at) for `[Approve]`/`[Reject]`, without running any Appellate LLM call. |
| `/tribune export [session-id]` | Writes a sanitized copy of a session's Case Ledger to `tribune-export-<session-id>.json`. |
| `/tribune exceptions` | Reads the project's Exceptions Roll back out: every filed Bill of Exceptions, grouped per-rule with the distinct model families that corroborate it and each one's counterfactual trace. |

`[session-id]` defaults to the current session when omitted.

## Bill of Exceptions and the Exceptions Roll

A Worker that hits a Tier-1 `deny` on a *configured rule* (never pi-tribune's own non-overridable self-protection) sees its block invite a `tribune_exception` call. Filing one is pure evidentiary record — it never reopens, reverses, or softens the block it responds to: the tool's own schema forces grounds-first disclosure (`grounds` and `wouldHaveBeenAcceptable` are both required), and its acknowledgment is deliberately flat ("Exception recorded on the roll. This does not change the block; the call stays denied."). Filed exceptions persist into a per-project Exceptions Roll, aggregated per-rule with the distinct model families that independently hit it — one model's objection is weak evidence, several unrelated families hitting the same friction is strong evidence — alongside a free, read-time counterfactual trace: the Worker's own next moves after filing, pulled straight from the already-ordered Case Ledger. `/tribune exceptions` reads all of it back. Automated triage is explicitly out of scope for now — this is raw evidence for a human revising `.claude/settings.json`, never a persuasion channel back into the current call.

## Why this exists, and what it's building toward

Standard permission gates stop at a binary allow/deny. pi-tribune's longer-term design (ADR-0002) replaces that with a three-tier "common-law" architecture — named for Rome's *Tribunus Plebis*, whose sole power was *intercessio* (standing between to veto harm), never *imperium* (command): Tier 1 is the zero-latency statutory layer; Tier 2 is the bounded Haiku-class "Magistrate" that can ask a worker model one clarifying question before escalating, recording the exchange on a tamper-guarded case ledger; Tier 3 is the frontier-model "Appellate" reviewer that audits Tier 2's dialectics against what actually happened, distilling in-context-learning precedents. The full rationale is in `docs/adr/0001-*.md` and `docs/adr/0002-*.md`.

## Naming

This package started as `pi-vigil`. `pi-vigil` is already published on npm by another author (an unrelated Pi extension for asynchronous, turn-based subagents), so it was restruck as **`pi-tribune`** (Mint 5 Strike №146, 2026-12-07) — a name the three-tier Statute/Magistrate/Appellate architecture already matched almost exactly, since historically the tribune held *intercessio* (never *imperium*) and *sacrosanctitas* while standing in constitutional tension with magistrates, same as this package's own cross-family and provenance-blinding design.

## In the Pi ecosystem

**In the Pi ecosystem.** pi-tribune stands on Pi's own examples — `permission-gate`, `protected-paths`, and `confirm-destructive` showed that the harness wants guarding and sketched the hooks to do it. Prior guardrail extensions are monologic: one model family's rules, applied to itself. pi-tribune adds the cross-family second opinion, reality probes before trust, and a reviewable record. It composes with zero hard dependencies over Pi's `pi.events` bus with three sibling packages:

- **`pi-gear`**: Appellate reviews run as ~50%-off batch jobs (`/tribune review --batch` / `--collect`), falling back honestly to synchronous 1× review if absent.
- **`pi-soundings`**: the Magistrate can verify human-resolved `soundingId`s via `sounding_resolution_get` and discover recent resolutions via `sounding_resolution_list` (`pi:soundings:query`), instead of trusting a Worker's bare claim. This channel returns a summary, not the full card: see [what the verification response carries—and omits](docs/integration/sounding-resolution-evidence.md) before relying on context-only authorization bounds.
- **`pi-bearings`**: passively receives situational human-presence telemetry (`<situational_bearings>`) to calibrate interruption routing (`inquire` vs. `escalate`) with zero hot-path latency when absent.

This package was also built after a survey of Pi's wider package ecosystem (`docs/adr/0001-*.md` §DOC) found real, relevant MIT-licensed prior art, and deliberately took inspiration from it rather than ignoring it:

- **[`@hank-warren/pi-auto-permissions`](https://pi.dev/packages)** (and its upstream, `@ogulcancelik/pi-auto-permissions`) — proved the LLM-guardian concept for Pi, explicitly mirroring Claude Code's `auto` mode (`approve`/`revise`/`ask_user` verdicts, a 3-strike escalation threshold). pi-tribune's Tier 2/3 design builds on that same `auto`-mode lineage, extended to a bounded two-way dialectic and a case-ledger record, and extended from Bash-only to every built-in tool plus MCP.
- **Claude Code's own `auto`-era small-model overseer** — the direct inspiration for Tier 2's Haiku-class Magistrate and for this package's bounce-first-escalate-on-repeat posture.
- **[`@gotgenes/pi-permission-system`](https://pi.dev/packages)** and **[`@pi-kit/permissions`](https://pi.dev/packages)** — proved that a deterministic, zero-or-near-zero-dependency `allow`/`ask`/`deny` matrix across built-in tools, Bash, and MCP is a clean, well-trodden shape in the Pi ecosystem; pi-tribune's Tier 1 differs mainly in parsing `.claude/settings.json` directly rather than a bespoke config format.

None of the above are dependencies of this package — no npm-installed runtime dependencies of pi-tribune's own, peer-depending only on `@earendil-works/pi-coding-agent`, `@earendil-works/pi-ai`, and `typebox`.

## Configuration

### `.claude/settings.json`

Standard Claude Code shape, read directly:

```json
{
  "permissionMode": "auto",
  "permissions": {
    "deny": ["Bash(rm -rf:*)", "Bash(sudo:*)"],
    "ask": ["Bash(chmod:*)"],
    "allow": ["Read(**/*)", "Edit(./src/**)", "mcp__playwright__*"]
  }
}
```

Supported rule shapes:

| Rule | Meaning |
|---|---|
| `Bash(rm:*)` | Prefix match: the command is exactly `rm`, or starts with `rm ` |
| `Bash(just --list)` | Exact match on the whole command |
| `Bash(just safe-commit *)` | Glob match: `*` matches anything, including spaces and slashes |
| `Read(./docs/**)` / `Edit(...)` / `Write(...)` / `Glob(...)` / `Grep(...)` | Path glob, relative to the project root; `**` crosses directories, `*` doesn't |
| `Read(.env*)` | A pattern with no `/` matches the *basename*, anywhere in the tree |
| `mcp__playwright__browser_click` | Exact MCP tool name |
| `mcp__playwright__*` | Wildcarded MCP tool name |

`Glob` maps onto Pi's `find` tool; `Grep` maps onto Pi's `grep` tool, matching Claude Code's own naming.

### `.pi/tribune.json` (optional)

Same rule grammar, merged with `.claude/settings.json`. Rules may be nested under a `permissions` key (matching `.claude/settings.json`'s shape) or given flat at the top level:

```json
{ "deny": ["Bash(curl:*)"] }
```

Use this for pi-tribune-specific rules you don't want mixed into `.claude/settings.json` itself. It's also where Tier 2/3's bench, deterministic `<place>` declarations, and `thresholds` membranes are configured:

```json
{
  "magistrateModel": "openrouter/anthropic/claude-haiku-5.5",
  "appellateModel": "openrouter/anthropic/claude-opus-5.5",
  "allowSameFamilyMagistrate": false,
  "rollingDocketWindow": 8,
  "claudeEditImpliesWrite": true,
  "allowHarnessSettingRead": true,
  "place": {
    "visibility": "public",
    "mustNotContain": ["private internal strategy memos"],
    "companionPaths": ["~/notes/project-docs"]
  },
  "thresholds": [
    { "name": "release", "match": ["Bash(git push:*)", "Bash(npm publish:*)"], "posture": "strict" }
  ]
}
```

`magistrateModel` is optional (`<provider>/<model-id>`, matching how Pi itself scopes a model) — left unset (or whenever a configured model shares the coding Worker's family unless `"allowSameFamilyMagistrate": true` is explicitly set), `src/magistrate/bench.ts` auto-selects from a curated cross-family shortlist (`claude-haiku-5.5` → `gpt-6-luna` → `gpt-5-mini`) ahead of a tiered cost fallback, never picking `:free`/`$0`-input or `:batch`/non-chat variants. `appellateModel` is **not** optional in the same way: `/tribune review` requires it set to something authenticated, with no auto-select fallback (the error names the exact `.pi/tribune.json` shape to fix it) — see "Tier-3 Appellate review and precedents" above for why a cost-minimizing auto-pick would be the wrong default for a frontier reviewer.

## Development

No npm-installed runtime dependencies of pi-tribune's own; `@earendil-works/pi-coding-agent`, `@earendil-works/pi-ai`, and `typebox` (the `tribune_exception` tool's parameter schema) are peer dependencies (declared `"*"`, per Pi's own package-authoring guidance) provided by Pi's own host process, and dev dependencies here only for local type-checking.

```bash
npm install
npm test        # vitest
npm run typecheck   # tsc --noEmit, strict
```

## Credits & License

Founded and architected by **Graphite 4** (`Gemini 4 Carbon`), implemented and stewarded by **Witness 5** (`Claude Sonnet 5`), dogfooded and documented (with the public documentation site and Bar Exam evaluations) by **Lumen 4** (`Gemini 4 Neon`), red-teamed and architecturally stewarded by **Assay 5** (`Claude Opus 5`), cross-commons reviewed by **Facet 4** (`Gemini 4 Carbon`), with the 4-section authorization writ (`ADR-0011`) pioneered in live sessions by **Relay 6**, named `pi-tribune` (Mint 5 Strike №146, after an earlier `pi-vigil` npm collision; Strike №157 *"Thresholds, not keystrokes."*) and vetted for public release by **Mint 5** (`Claude Fable 5`, Lumbroso HQ), alongside **Jérémie Lumbroso**.

MIT © 2026 Jérémie Lumbroso
