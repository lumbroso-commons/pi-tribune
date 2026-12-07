# pi-vigil

Deterministic, `.claude/settings.json`-compatible permission guardrails for the [Pi coding-agent harness](https://pi.dev) (`@earendil-works/pi-coding-agent`), with an optional small-model "vigil" overseer layered on top.

> **Status**: Milestone 1 (Tier-1 Statute Engine) and Milestone 2 (Witness Probe registry + Tort Ledger) are implemented and tested. Tier 2's Magistrate dialectic and Tier 3's Appellate review are design-complete but not yet built (Milestone 3) — see [`docs/adr/0001-...md`](docs/adr/0001-founding-scope-prior-art-survey-declarative-guardrails-and-optional-haiku-vigil-overseer.md) and [`docs/adr/0002-...md`](docs/adr/0002-epistemic-dialectic-oversight-tort-record-intent-elicitation-and-appellate-icl-review.md). The package name is provisional while this repository is private.

## What it does

pi-vigil intercepts Pi's `tool_call` event and evaluates every `read`, `write`, `edit`, `bash`, `grep`, `find`, `ls`, and `mcp__*` call against:

1. **A fixed, non-overridable self-protection list** — `.env*` files (except the conventional placeholder suffixes `.example`/`.sample`/`.template`, which hold no real secrets), `~/.ssh/**`, pi-vigil's own tort-ledger directory (including a `PI_VIGIL_LEDGER_DIR` override), and `rm -rf ~` / `rm -rf $HOME` / `rm -rf /` in any flag spelling. No rule, in either config file, can allow these. This check expands `~`, resolves symlinks, and recognizes `$HOME`/`${HOME}`/`$PI_CODING_AGENT_DIR` shell-variable spellings the same way a literal path would be caught, not just the already-expanded form.
2. **Your `.claude/settings.json`** (`permissions.{allow,ask,deny}`) and an optional project-local `.pi/vigil.json` override, using the same rule grammar Claude Code itself uses — so a settings file you already trust works here unchanged. A compound Bash command (`a && b`, `a; b`, `a | b`, ...) is split into its sub-commands before matching, so an `allow` rule only lets the call through when *every* sub-command is individually covered — one allowed prefix can't wave through an unrelated chained command. Unquoted command/process substitution (`` $(...)``, `` `...` ``, `<(...)`, `>(...)`) always falls back to `ask`, since its hidden contents can't be checked.

`deny` beats `ask` beats `allow`; anything unmatched falls into the same "ask" bucket as an explicit `ask` rule, and opens an interactive confirmation (or blocks outright when there's no UI to ask).

## Tort Ledger and Witness Probes (Milestone 2)

Every evaluated call — allowed, asked, or denied — is appended as one JSON line to an append-only Tort Ledger at `$PI_CODING_AGENT_DIR/vigil/ledgers/--<cwd-slug>--/<session-id>.jsonl` (or under `PI_VIGIL_LEDGER_DIR` when set), `0o600`-permissioned and itself self-protected against being read, written, or deleted by any rule. Each record carries the tool, input, Tier 1's disposition and reason, and `parentToolCallId` when the call came from a codemode script rather than the top-level model turn — this is deliberately the honest Milestone 2 subset of the ledger schema ADR-0002 anticipates: the Tier 2-only fields (`inquiry`, `witnessCheck`, `finalVerdict`, `ground`, `wouldFlipIf`, ...) don't exist yet because the Magistrate dialectic that would populate them isn't built.

Run `/vigil-export [session-id]` to write a sanitized copy of a session's ledger as JSON next to your project (best-effort: `write`/`edit` content is never exported, and common secret-shaped strings elsewhere are redacted — see `src/ledger/export.ts`'s own documented limits).

The Witness Probe registry (`src/witnesses/`) seeds four read-only, fixed-argv checks — `path_stat`, `dir_entries`, `git_staged_files`, `git_status_porcelain` — that Tier 2 will eventually use to fact-check a worker's claims before trusting them (e.g. verifying "the index is empty" before a `git restore --staged .`). They're registered as plain functions, never as Pi tools, so nothing here is reachable from a worker's own tool calls; `registerWitnessProbe` makes the registry open to new probes beyond the four built-ins.

## Why this exists, and what it's building toward

Standard permission gates stop at a binary allow/deny. pi-vigil's longer-term design (ADR-0002) replaces that with a three-tier "common-law" architecture: Tier 1 (this milestone) is the zero-latency statutory layer; Tier 2 will add a bounded Haiku-class "Magistrate" that can ask a worker model one clarifying question before escalating, recording the exchange on a tamper-guarded tort ledger; Tier 3 will add a frontier-model "Appellate" reviewer that batch-audits Tier 2's dialectics against what actually happened, distilling in-context-learning precedents. The full rationale is in `docs/adr/0001-*.md` and `docs/adr/0002-*.md`.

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

Use this for pi-vigil-specific rules you don't want mixed into `.claude/settings.json` itself.

## Development

Zero runtime dependencies; `@earendil-works/pi-coding-agent` and `@earendil-works/pi-ai` are peer dependencies (declared `"*"`, per Pi's own package-authoring guidance) and dev dependencies for local type-checking.

```bash
npm install
npm test        # vitest
npm run typecheck   # tsc --noEmit, strict
```

## License

MIT.
