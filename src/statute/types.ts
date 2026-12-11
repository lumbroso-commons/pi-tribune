/**
 * Tier-1 "Statute" types — the deterministic, zero-latency layer of pi-tribune's
 * oversight pipeline (ADR-0001, ADR-0002). See `docs/adr/0001-...md` and
 * `docs/adr/0002-...md` for the architecture these types operationalize.
 */

/** The seven built-in Pi tools this engine evaluates, per ADR-0001's scope. */
export type PiToolName = "bash" | "read" | "write" | "edit" | "grep" | "find" | "ls";

/**
 * A single parsed `.claude/settings.json` / `.pi/tribune.json` permission rule.
 *
 * Exactly one of (`tool` + optional `pattern`) or `mcpPattern` is set, matching
 * the two rule shapes Claude Code's grammar supports: a classic
 * `ToolName(pattern)` rule, or a bare/globbed `mcp__server__tool` name.
 */
export interface PermissionRule {
  /** The rule exactly as written, for error messages and ledger provenance. */
  raw: string;
  /** Set for a classic `Bash(...)` / `Read(...)` / etc. rule. */
  tool?: PiToolName;
  /** The parenthesized argument of a classic rule, if any (absent = matches any call to `tool`). */
  pattern?: string;
  /** Set for an `mcp__...` rule; may itself contain `*` wildcards. */
  mcpPattern?: string;
}

export interface PermissionRuleSet {
  deny: PermissionRule[];
  ask: PermissionRule[];
  allow: PermissionRule[];
}

/**
 * `"careful"` (default): Tier-1 `ask` rules open an interactive confirmation.
 * `"auto"`: declared via `.claude/settings.json`'s `"permissionMode": "auto"`
 * (ADR-0001 QST-VIGIL-UNAPPROVED-POSTURE). Tier 1's own `ask` handling is the
 * same in both modes; `mode` exists here for Tier 2 (Milestone 3) to read.
 */
export type PermissionMode = "auto" | "careful";

export interface StatuteConfig {
  mode: PermissionMode;
  rules: PermissionRuleSet;
  /** Non-fatal problems found while loading config (e.g. malformed JSON). */
  warnings: string[];
  /**
   * Default `true`: reading a protected harness config file (`.pi/
   * tribune.json`, `.claude/settings.json`, `.claude/settings.local.json`)
   * stays open even without an explicit override rule. Set to `false` via
   * `.pi/tribune.json`'s own `"allowHarnessSettingRead": false` to also
   * require an explicit rule for `read` (`QST-CONFIG-SACROSANCTITAS`,
   * Jérémie's ruling, ADR-0003, 2026-12-11). Mutation (`write`/`edit`/bash)
   * always needs an explicit override regardless of this flag.
   */
  allowHarnessSettingRead: boolean;
}

export type Disposition = "deny" | "ask" | "allow";

export interface EvaluationResult {
  disposition: Disposition;
  /** Human-readable reason, suitable for a block message or case-ledger entry. */
  reason: string;
  /** True when a hardcoded, non-overridable self-protection rule decided this. */
  selfProtected?: boolean;
  /** The user-configured rule that decided this, when one matched (absent for self-protection and the default). */
  matchedRule?: PermissionRule;
}
