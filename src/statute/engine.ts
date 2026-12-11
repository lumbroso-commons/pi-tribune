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
