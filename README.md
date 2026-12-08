# pi-vigil

Deterministic, `.claude/settings.json`-compatible permission guardrails for the [Pi coding-agent harness](https://pi.dev) (`@earendil-works/pi-coding-agent`), with an optional small-model "vigil" overseer layered on top.

> **Status**: Milestone 1 (Tier-1 Statute Engine), Milestone 2 (Witness Probe registry + Tort Ledger), Milestone 3a (Tier-2 Magistrate dialectic, hardened against 6 catches from a cross-family live-Pi-+-OpenRouter review — "3a.1"), and Milestone 3b (Tier-3 Appellate review via `/vigil-review`, hardened against 3 more catches from the same live review, plus precedent persistence/ratification — `vigil-precedents.json`, the tightening-auto-apply/loosening-ratify split, feeding precedents back into the Magistrate's prompt) are implemented and tested. The Batch API adapter is the only piece left design-complete but not yet built — see [`docs/adr/0001-...md`](docs/adr/0001-founding-scope-prior-art-survey-declarative-guardrails-and-optional-haiku-vigil-overseer.md) and [`docs/adr/0002-...md`](docs/adr/0002-epistemic-dialectic-oversight-tort-record-intent-elicitation-and-appellate-icl-review.md). The package name is provisional while this repository is private.

## What it does

pi-vigil intercepts Pi's `tool_call` event and evaluates every `read`, `write`, `edit`, `bash`, `grep`, `find`, `ls`, and `mcp__*` call against:

1. **A fixed, non-overridable self-protection list** — `.env*` files (except the conventional placeholder suffixes `.example`/`.sample`/`.template`, which hold no real secrets), `~/.ssh/**`, pi-vigil's own tort-ledger directory (including a `PI_VIGIL_LEDGER_DIR` override), and `rm -rf ~` / `rm -rf $HOME` / `rm -rf /` in any flag spelling. No rule, in either config file, can allow these. This check expands `~`, resolves symlinks, and recognizes `$HOME`/`${HOME}`/`$PI_CODING_AGENT_DIR` shell-variable spellings the same way a literal path would be caught, not just the already-expanded form.
2. **Your `.claude/settings.json`** (`permissions.{allow,ask,deny}`) and an optional project-local `.pi/vigil.json` override, using the same rule grammar Claude Code itself uses — so a settings file you already trust works here unchanged. A compound Bash command (`a && b`, `a; b`, `a | b`, ...) is split into its sub-commands before matching, so an `allow` rule only lets the call through when *every* sub-command is individually covered — one allowed prefix can't wave through an unrelated chained command. Unquoted command/process substitution (`` $(...)``, `` `...` ``, `<(...)`, `>(...)`) always falls back to `ask`, since its hidden contents can't be checked.

`deny` beats `ask` beats `allow`; anything unmatched falls into the same "ask" bucket as an explicit `ask` rule. Only an "ask" call ever reaches Tier 2 below — `deny` and `allow` are decided immediately and never consult the Magistrate.

## Tier-2 Magistrate dialectic (Milestone 3a)

A Tier-1 "ask" call is first handed to a small, cross-family "Magistrate" model (Haiku/Flash-tier by default, auto-selected from a *different* model family than whatever's doing the coding — `src/magistrate/bench.ts`; override with `.pi/vigil.json`'s `magistrateModel`, e.g. `"anthropic/claude-haiku-5-5"`) in one sidecar completion call, optionally widened by a bounded tool-loop over the same Witness Probes below, so it can check a claim before trusting it. It renders exactly one verdict:

- **`allow`** — the call executes, no human involved.
- **`inquire`** — the call is blocked in-band with the Magistrate's own clarifying question as the reason, so the worker's own next turn can retry narrower or explain further (re-entering this same pipeline).
- **`escalate`** — falls through to the same interactive human confirm Tier 1 used alone before this milestone (or blocks outright with no UI to ask).

The Magistrate's prompt is deliberately hardened against the three biases named in ADR-0002's `QST-DEFERENCE-BLINDING`: it never sees which model is doing the coding (so a later audit can still group ledger entries by `workerModel` without ever having biased the judge that produced them), genuinely user-authored transcript turns are isolated from the worker's own claims and labeled as the only ground truth, and the required JSON output orders `verdict` *after* `observedFacts`/`wouldFlipIf`, not before — so the model can't rationalize a verdict it already committed to. Every interpolated field is escaped before it enters the prompt (`src/promptSafety.ts`), so a worker's own text can't break out of its `<worker_claim>` block and forge a fake `<verified_user_turns>` block after it. When a prior `[pi-vigil]`-blocked call exists earlier in the same session, it's surfaced as a `<prior_vigil_inquiries>` block so the Magistrate doesn't `inquire` the same pending question twice. When the Magistrate itself is unavailable (no eligible authenticated model, a provider error, an unparseable response), Tier 2 degrades to Tier 1's own unmediated `ask` — never to a silent allow.

If Tier 2 ran at all, every spend it incurs is reported through `pi.appendUsage` under the `"vigil_magistrate"` kind, same as any other usage Pi already tracks.

## Tort Ledger and Witness Probes (Milestones 2, 3a, and 3b's foundation)

Every evaluated call — allowed, asked, or denied, and (for an "ask" call) however Tier 2 and any human confirm actually resolved it — is appended as one JSON line to an append-only Tort Ledger at `$PI_CODING_AGENT_DIR/vigil/ledgers/--<cwd-slug>--/<session-id>.jsonl` (or under `PI_VIGIL_LEDGER_DIR` when set), `0o600`-permissioned and itself self-protected against being read, written, or deleted by any rule. Every record carries the tool, input, Tier 1's disposition and reason, and `parentToolCallId` when the call came from a codemode script rather than the top-level model turn. When Tier 2 actually rendered a judgment, the same record also carries `magistrateVerdict`, `observedFacts`, `unverifiedClaims`, `wouldFlipIf`, `inquiry` (when set), `witnessChecks`, and `magistrateModel`; `magistrateUnavailable` is set instead when Tier 2 couldn't run; `humanDecision` is set when a human was actually shown a confirm dialog.

A second kind of line, `{"kind": "post_execution_outcome", ...}`, is appended separately (never a mutation of the original record — the ledger stays strictly append-only) once Pi's `tool_result` event fires, correlated back to the original record by `toolCallId`. It carries only `isError`, not a full exit code — Pi's own `BashToolDetails` has no structured exit-code field to read, only truncation metadata, so this deliberately doesn't invent one by guessing at free-text output.

Run `/vigil-export [session-id]` to write a sanitized copy of a session's ledger as JSON next to your project (best-effort: `write`/`edit` content is never exported, and common secret-shaped strings elsewhere are redacted — see `src/ledger/export.ts`'s own documented limits).

The Witness Probe registry (`src/witnesses/`) seeds four read-only, fixed-argv checks — `path_stat`, `dir_entries`, `git_staged_files`, `git_status_porcelain` — that the Magistrate can call mid-dialectic to fact-check a worker's claims before trusting them (e.g. verifying "the index is empty" before a `git restore --staged .`). They're registered as plain functions, never as Pi tools, so nothing here is reachable from a worker's own tool calls; the worker also never sees whether a probe ran or what it returned. `registerWitnessProbe` makes the registry open to new probes beyond the four built-ins.

## Tier-3 Appellate review (Milestone 3b)

Run `/vigil-review [session-id]` to retrospectively audit a session: it pairs every call the Magistrate actually judged (`magistrateVerdict` set) with its real post-execution outcome, then asks a configured frontier model, once per pair, whether the outcome contradicts what the Magistrate claimed beforehand. It's retrospective and read-only — it never re-runs witness probes against *current* state (a probe result today proves nothing about what was true when the original call happened), only reads the `witnessChecks` the Magistrate already recorded then. The reviewer sees the real `evaluation.input`/`tier1Reason` alongside the Magistrate's own claim, not just the pass/fail outcome — a call that exits cleanly isn't by itself evidence the Magistrate's reasoning was sound. Findings are written to `vigil-review-<session-id>.json` next to your project: each is `{toolCallId, assessment, misrepresentation, precedentProposal, appellateModel, sameFamilyWarning}` — the last one flagged (as an explicit `true`/`false`, never silently omitted) whenever the reviewer shares a model family with the Magistrate or Worker it's auditing, computed only after its judgment already came back so the family never biases it — or `{unavailable: true, toolCallId, reason, appellateModel?}` when that one pair's review itself failed (one bad response never hides every other finding; `appellateModel` is still set whenever a bench model had actually been selected before the failure).

A `precedentProposal` on a finding (`{type: "tightening" | "loosening", question, rationale}`) feeds `src/precedents/`'s persistent `vigil-precedents.json` (one per project, under the same self-protected directory as the Tort Ledger): a **tightening** precedent (a sharper question the Magistrate should have asked) auto-applies immediately and starts shaping every future Tier-2 dialectic in this project — up to 5 (`UNRATIFIED_TIGHTENING_CAP`) currently-active tightenings nobody has reviewed yet; a 6th instead queues for ratification, same as a **loosening** precedent always does. `/vigil-review` offers every still-pending precedent (new from this run, or left over from a past one) for a one-keystroke human `[Approve]`/`[Reject]` each time it runs — "batch ratification," matching how the human actually wants to review these. Every currently-active precedent is fed back into the Magistrate's own system prompt as case-law guidance for its next dialectic.

`/vigil-review` requires `vigil.appellateModel` set in `.pi/vigil.json` — unlike the Magistrate's bench, there is **no auto-select fallback** here: the Magistrate's cost-minimizing heuristic (prefer the cheapest cross-family model) is exactly backwards for a "Frontier Model Batch Review," and guessing a "most capable" model from cost alone would be an even cruder proxy than the one it's already standing in for. No Appellate review running at all is strictly safer than one nobody actually chose to run.

This is Milestone 3b's core; what's not built yet: persisting a flagged `precedentProposal` to `vigil-precedents.json`, the tightening-auto-apply/loosening-ratify split (`QST-APPELLATE-CADENCE`), feeding a ratified precedent back into the Magistrate's own prompt, and the async Batch API adapter for reviewing many pairs without one sidecar call each.

## Why this exists, and what it's building toward

Standard permission gates stop at a binary allow/deny. pi-vigil's longer-term design (ADR-0002) replaces that with a three-tier "common-law" architecture: Tier 1 is the zero-latency statutory layer; Tier 2 is the bounded Haiku-class "Magistrate" that can ask a worker model one clarifying question before escalating, recording the exchange on a tamper-guarded tort ledger; Tier 3 is the frontier-model "Appellate" reviewer that audits Tier 2's dialectics against what actually happened, distilling in-context-learning precedents. The full rationale is in `docs/adr/0001-*.md` and `docs/adr/0002-*.md`.

## Prior art

This package was built after a survey of Pi's package ecosystem (`docs/adr/0001-*.md` §DOC) found real, relevant MIT-licensed prior art, and deliberately took inspiration from it rather than ignoring it:

- **[`@hank-warren/pi-auto-permissions`](https://pi.dev/packages)** (and its upstream, `@ogulcancelik/pi-auto-permissions`) — proved the LLM-guardian concept for Pi, explicitly mirroring Claude Code's `auto` mode (`approve`/`revise`/`ask_user` verdicts, a 3-strike escalation threshold). pi-vigil's Tier 2/3 design builds on that same `auto`-mode lineage, extended to a bounded two-way dialectic and a tort-ledger record, and extended from Bash-only to every built-in tool plus MCP.
- **Claude Code's own `auto`-era small-model overseer** — the direct inspiration for Tier 2's Haiku-class "vigil" and for this package's bounce-first-escalate-on-repeat posture.
- **[`@gotgenes/pi-permission-system`](https://pi.dev/packages)** and **[`@pi-kit/permissions`](https://pi.dev/packages)** — proved that a deterministic, zero-or-near-zero-dependency `allow`/`ask`/`deny` matrix across built-in tools, Bash, and MCP is a clean, well-trodden shape in the Pi ecosystem; pi-vigil's Tier 1 differs mainly in parsing `.claude/settings.json` directly rather than a bespoke config format.

None of the above are dependencies of this package — pi-vigil has zero runtime dependencies, peer-depending only on `@earendil-works/pi-coding-agent` and `@earendil-works/pi-ai`.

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

### `.pi/vigil.json` (optional)

Same rule grammar, merged with `.claude/settings.json`. Rules may be nested under a `permissions` key (matching `.claude/settings.json`'s shape) or given flat at the top level:

```json
{ "deny": ["Bash(curl:*)"] }
```

Use this for pi-vigil-specific rules you don't want mixed into `.claude/settings.json` itself. It's also where Tier 2's bench is configured:

```json
{
  "magistrateModel": "anthropic/claude-haiku-5-5",
  "appellateModel": "anthropic/claude-opus-5-5"
}
```

`magistrateModel` is optional (`<provider>/<model-id>`, matching how Pi itself scopes a model) — left unset, `src/magistrate/bench.ts` auto-selects the cheapest authenticated model from a family *other* than whatever's doing the coding, preferring a trusted judicial family (`anthropic`/`google`/`openai`/`xai`) and a small well-known candidate name (haiku/flash/mini/nano/lite in the id) when either is available, and never a `:free`/`$0`-input endpoint or a `:batch`/non-chat (audio/realtime/tts/transcribe/embedding) variant (two real catches from live Pi + OpenRouter runs: among OpenRouter's 300+ listed models, "cheapest cross-family" first landed on an obscure free community endpoint, then on a `:batch` id that fails a normal synchronous call entirely). `appellateModel` is **not** optional in the same way: `/vigil-review` (Milestone 3b) requires it set to something authenticated, with no auto-select fallback (the error names the exact `.pi/vigil.json` shape to fix it) — see the Tier-3 section above for why a cost-minimizing auto-pick would be the wrong default for a frontier reviewer.

## Development

Zero runtime dependencies; `@earendil-works/pi-coding-agent` and `@earendil-works/pi-ai` are peer dependencies (declared `"*"`, per Pi's own package-authoring guidance) and dev dependencies for local type-checking.

```bash
npm install
npm test        # vitest
npm run typecheck   # tsc --noEmit, strict
```

## License

MIT.
