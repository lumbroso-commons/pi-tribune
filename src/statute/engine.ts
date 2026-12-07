/**
 * Tier-1 "Statute" evaluation: self-protection, then deny > ask > allow
 * precedence over the merged, parsed rule set. Unmatched calls fall into
 * the "ask / unruled discretionary zone" (ADR-0002's pipeline diagram) —
 * the same bucket as an explicit `ask` rule — pending Tier 2 (Milestone 3).
 */
import { isToolCallEventType, type ToolCallEvent } from "@earendil-works/pi-coding-agent";
import { matchBashPattern, matchPathPattern, pathInputOf, simpleGlobToRegExp } from "./match.ts";
import { checkSelfProtection } from "./self-protection.ts";
import type { EvaluationResult, PermissionRule, StatuteConfig } from "./types.ts";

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

export function evaluatePermission(event: ToolCallEvent, config: StatuteConfig, cwd: string): EvaluationResult {
  const selfProtectionReason = checkSelfProtection(event, cwd);
  if (selfProtectionReason !== undefined) {
    return { disposition: "deny", reason: selfProtectionReason, selfProtected: true };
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

  return { disposition: "ask", reason: "No matching rule; defaulting to confirmation." };
}
