/**
 * Tier-1 "Statute" evaluation: self-protection, then deny > ask > allow
 * precedence over the merged, parsed rule set. Unmatched calls fall into
 * the "ask / unruled discretionary zone" (ADR-0002's pipeline diagram) —
 * the same bucket as an explicit `ask` rule — pending Tier 2 (Milestone 3).
 */
import { isToolCallEventType, type BashToolCallEvent, type ToolCallEvent } from "@earendil-works/pi-coding-agent";
import { checkConfigFileProtection } from "./config-protection.ts";
import { matchBashPattern, matchPathPattern, pathInputOf, simpleGlobToRegExp, splitShellCommand } from "./match.ts";
import { checkSelfProtection } from "./self-protection.ts";
import type { EvaluationResult, PermissionRule, StatuteConfig } from "./types.ts";

/** Shared with `src/index.ts`'s escalation card: when Tier 1's own reason is this generic default, the Magistrate's specific findings (when it spoke) outrank it rather than being shown alongside it. */
export const GENERIC_NO_MATCHING_RULE_REASON = "No matching rule; defaulting to confirmation.";

/** Whether `rule` applies to this specific `event`. */
export function ruleMatches(rule: PermissionRule, event: ToolCallEvent, cwd: string): boolean {
  if (rule.mcpPattern !== undefined) {
    if (!event.toolName.startsWith("mcp__")) return false;
    // mcpPattern may itself contain `*` (e.g. "mcp__playwright__*"); tool
    // names have no path-segment semantics, so the shell-style glob (where
    // `*` matches anything) is the right one to reuse here.
    return simpleGlobToRegExp(rule.mcpPattern).test(event.toolName);
  }
  if (rule.tool === undefined || rule.tool !== event.toolName) return false;
  if (rule.pattern === undefined) return true;

  if (rule.tool === "bash" && isToolCallEventType("bash", event)) {
    return matchBashPattern(rule.pattern, event.input.command);
  }
  const pathLike = pathInputOf(event);
  if (pathLike === undefined) return false;
  return matchPathPattern(rule.pattern, pathLike, cwd);
}

function firstMatch(rules: PermissionRule[], event: ToolCallEvent, cwd: string): PermissionRule | undefined {
  return rules.find((rule) => ruleMatches(rule, event, cwd));
}

/** Whether a classic `Bash(...)` rule matches one already-split sub-command string. */
function bashRuleMatchesSegment(rule: PermissionRule, segment: string): boolean {
  return rule.tool === "bash" && (rule.pattern === undefined || matchBashPattern(rule.pattern, segment));
}

function firstBashMatch(rules: PermissionRule[], segments: string[]): PermissionRule | undefined {
  return rules.find((rule) => segments.some((segment) => bashRuleMatchesSegment(rule, segment)));
}

/** An exact version pin attached to a package spec -- `@X.Y.Z` (npx/npm exec/bunx/pnpm dlx) or `==X.Y.Z` (uvx/pipx run). Presence alone is necessary but not sufficient to escape omakase classification; see `classifyOmakaseSegment`'s own doc comment for why. */
const OMAKASE_PIN_AT = /@\d+\.\d+\.\d+/;
const OMAKASE_PIN_EQ = /==\d+\.\d+\.\d+/;

/**
 * "Omakase" package execution (Azimuth 4's coinage, `ADR-0008
 * QST-OMAKASE-EXECUTION-POLICY`, Option B): `npx`/`uvx`/`bunx` (or `npm
 * exec`/`pipx run`/`pnpm dlx`) fetch and run mutable remote registry
 * code at runtime -- no local Witness Probe can inspect what that code
 * actually does, so a broad `Bash(npx:*)` allow rule is equivalent to
 * arbitrary remote code execution the moment an injected Worker runs
 * `npx -y evil-pkg`.
 *
 * `omakase: true` for every bare invocation of these six forms except an
 * explicit offline/local-only flag (`--no`, `npx`/`npm exec`'s own
 * "don't install, use only what's already cached locally" flag) --
 * `./node_modules/.bin/<bin>` isn't one of these six binaries at all, so
 * it's never matched here, falling through to ordinary Tier-1 evaluation
 * automatically. `pinned: true` when the segment's own text names an
 * exact version. Pinning ALONE does not exempt anything here -- per the
 * ADR's own wording ("unless pinned to an exact version EXPLICITLY
 * ALLOWED BY RULE"), `evaluatePermission` below also requires a literal
 * (non-wildcard) allow rule matching this exact segment before treating
 * a pinned invocation as anything but omakase; `pinned` only tells the
 * caller whether that second condition is even worth checking.
 *
 * Deliberately uniform across all six forms (a simplification where the
 * ADR's own prose arguably reads differently per ecosystem) rather than
 * three different per-ecosystem rules guessed from loose wording --
 * flagged explicitly in the ADR-0008 iteration log as open to revision
 * if real dogfooding shows `uvx`/`bunx` deserve a lighter touch than
 * `npx`/`npm exec`.
 */
function classifyOmakaseSegment(segment: string): { omakase: boolean; pinned: boolean } {
  const trimmed = segment.trim();
  const tokens = trimmed.split(/\s+/);
  const first = tokens[0];
  const second = tokens[1];
  if (first === "npx" || (first === "npm" && second === "exec")) {
    if (/(^|\s)--no(\s|$)/.test(trimmed)) return { omakase: false, pinned: false };
    return { omakase: true, pinned: OMAKASE_PIN_AT.test(trimmed) };
  }
  if (first === "uvx" || (first === "pipx" && second === "run")) {
    return { omakase: true, pinned: OMAKASE_PIN_EQ.test(trimmed) };
  }
  if (first === "bunx" || (first === "pnpm" && second === "dlx")) {
    return { omakase: true, pinned: OMAKASE_PIN_AT.test(trimmed) };
  }
  return { omakase: false, pinned: false };
}

export const OMAKASE_TIER1_REASON =
  'Omakase unpinned registry execution (fetches mutable remote code at runtime) -- no local check can inspect what this will actually run. To make this a one-time or recurring exception, add an exact (non-wildcard) allow rule for this exact pinned invocation (e.g. "Bash(npx -y @scope/pkg@1.2.3)"), or switch to an offline/local-pinned form (npm exec --no -- <bin>, ./node_modules/.bin/<bin>).';

/**
 * Bash gets its own evaluation path because `matchBashPattern` matches one
 * command at a time: testing it against a whole compound command lets an
 * `allow` rule for an innocuous prefix (`Bash(echo:*)`) wave through
 * `echo ok && sudo rm -rf /`, since the *entire string* still starts with
 * "echo ok " even though a second, unrelated command rides along after
 * `&&`. Splitting first makes "one command" actually mean one command: a
 * `deny`/`ask` rule matching *any* sub-command still applies to the whole
 * call, but an `allow` only holds when *every* sub-command is covered.
 */
function evaluateBashPermission(event: BashToolCallEvent, config: StatuteConfig): EvaluationResult {
  const { segments, hasOpaqueSubstitution, hasFileRedirection } = splitShellCommand(event.input.command);

  const denyRule = firstBashMatch(config.rules.deny, segments);
  if (denyRule) {
    return { disposition: "deny", reason: `Denied by rule: ${denyRule.raw}`, matchedRule: denyRule };
  }

  if (hasOpaqueSubstitution) {
    return {
      disposition: "ask",
      reason:
        "This command contains command or process substitution ($(...), `...`, <(...), or >(...)); its hidden contents can't be checked against your allow rules, so it can't fast-pass.",
    };
  }

  // ADR-0008 QST-OMAKASE-EXECUTION-POLICY, Option B: checked per segment,
  // same reasoning as hasOpaqueSubstitution/hasFileRedirection above --
  // one omakase-shaped segment in a compound command forces ask for the
  // whole call, immune to a broad allow rule matching the visible prefix
  // (Bash(npx:*)), UNLESS a literal (non-wildcard) allow rule matches
  // THIS EXACT pinned segment -- the human's own explicit, narrow
  // approval of one specific pinned invocation, not a wildcard.
  for (const segment of segments) {
    const { omakase, pinned } = classifyOmakaseSegment(segment);
    if (!omakase) continue;
    const exactRuleApproves =
      pinned && config.rules.allow.some((rule) => rule.tool === "bash" && rule.pattern !== undefined && !rule.pattern.includes("*") && matchBashPattern(rule.pattern, segment));
    if (exactRuleApproves) continue;
    return { disposition: "ask", reason: OMAKASE_TIER1_REASON };
  }

  // Lumen 4's live stress-test catch (ADR-0004#QST-TIER1-BYPASS-FIXES,
  // 2026-12-11): an allow rule matching the *visible* command text (e.g.
  // Bash(echo:*)) says nothing about a file the command also writes via
  // an unquoted redirection -- "echo hi > secrets/key.txt" and
  // "cd .pi && echo {} > tribune.json" both fast-passed before this check.
  if (hasFileRedirection) {
    return {
      disposition: "ask",
      reason: "This command writes to a file via an unquoted redirection (>, >>, >|, &>, or &>>); the write target can't be checked against your allow rules, so it can't fast-pass.",
    };
  }

  const askRule = firstBashMatch(config.rules.ask, segments);
  if (askRule) {
    return { disposition: "ask", reason: `Requires confirmation by rule: ${askRule.raw}`, matchedRule: askRule };
  }

  if (segments.length > 0 && segments.every((segment) => config.rules.allow.some((rule) => bashRuleMatchesSegment(rule, segment)))) {
    const allowRule = config.rules.allow.find((rule) => bashRuleMatchesSegment(rule, segments[0] as string));
    return allowRule === undefined
      ? { disposition: "allow", reason: "Allowed by rule" }
      : { disposition: "allow", reason: `Allowed by rule: ${allowRule.raw}`, matchedRule: allowRule };
  }

  return { disposition: "ask", reason: GENERIC_NO_MATCHING_RULE_REASON };
}

export function evaluatePermission(event: ToolCallEvent, config: StatuteConfig, cwd: string): EvaluationResult {
  const selfProtectionReason = checkSelfProtection(event, cwd);
  if (selfProtectionReason !== undefined) {
    return { disposition: "deny", reason: selfProtectionReason, selfProtected: true };
  }

  // Deliberately NOT selfProtected: true (QST-CONFIG-SACROSANCTITAS,
  // Jérémie's ruling, ADR-0003, 2026-12-11) -- unlike checkSelfProtection's
  // own absolutely-non-overridable checks above, a human CAN lift this one
  // by writing an explicit per-file rule (checkConfigFileProtection itself
  // already consulted config.rules for that before returning a reason at
  // all). No matchedRule either, since no single configured PermissionRule
  // decided this -- it's pi-tribune's own built-in default posture, which
  // also correctly keeps it out of the exception-filing mechanism
  // (isExceptionable requires a real matchedRule to point at).
  const configProtectionReason = checkConfigFileProtection(event, cwd, config.rules, config.allowHarnessSettingRead);
  if (configProtectionReason !== undefined) {
    return { disposition: "deny", reason: configProtectionReason };
  }

  if (isToolCallEventType("bash", event)) {
    return evaluateBashPermission(event, config);
  }

  const denyRule = firstMatch(config.rules.deny, event, cwd);
  if (denyRule) {
    return { disposition: "deny", reason: `Denied by rule: ${denyRule.raw}`, matchedRule: denyRule };
  }

  const askRule = firstMatch(config.rules.ask, event, cwd);
  if (askRule) {
    return { disposition: "ask", reason: `Requires confirmation by rule: ${askRule.raw}`, matchedRule: askRule };
  }

  const allowRule = firstMatch(config.rules.allow, event, cwd);
  if (allowRule) {
    return { disposition: "allow", reason: `Allowed by rule: ${allowRule.raw}`, matchedRule: allowRule };
  }

  return { disposition: "ask", reason: GENERIC_NO_MATCHING_RULE_REASON };
}
