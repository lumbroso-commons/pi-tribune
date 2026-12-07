import { describe, expect, it } from "vitest";
import { evaluatePermission, ruleMatches } from "../../src/statute/engine.ts";
import { parseRule } from "../../src/statute/rules.ts";
import type { StatuteConfig } from "../../src/statute/types.ts";
import { bashCall, readCall, writeCall } from "./fixtures.ts";

const CWD = "/repo";

function configWith(rules: Partial<StatuteConfig["rules"]>, mode: StatuteConfig["mode"] = "careful"): StatuteConfig {
  return { mode, warnings: [], rules: { deny: [], ask: [], allow: [], ...rules } };
}

describe("evaluatePermission", () => {
  it("self-protection wins even when an explicit allow rule matches the same call", () => {
    const config = configWith({ allow: [parseRule("Read(**/*)")] });
    const result = evaluatePermission(readCall("/repo/.env"), config, CWD);
    expect(result.disposition).toBe("deny");
    expect(result.selfProtected).toBe(true);
  });

  it("deny takes precedence over a matching allow rule", () => {
    const config = configWith({
      deny: [parseRule("Bash(rm -rf:*)")],
      allow: [parseRule("Bash(rm:*)")],
    });
    const result = evaluatePermission(bashCall("rm -rf /repo/build"), config, CWD);
    expect(result.disposition).toBe("deny");
    expect(result.matchedRule?.raw).toBe("Bash(rm -rf:*)");
  });

  it("ask takes precedence over a matching allow rule when both match", () => {
    const config = configWith({
      ask: [parseRule("Bash(chmod:*)")],
      allow: [parseRule("Bash(chmod 644:*)")],
    });
    const result = evaluatePermission(bashCall("chmod 644 script.sh"), config, CWD);
    expect(result.disposition).toBe("ask");
  });

  it("an explicit allow rule lets a call through", () => {
    const config = configWith({ allow: [parseRule("Read(./docs/**)")] });
    const result = evaluatePermission(readCall("/repo/docs/adr/0001.md"), config, CWD);
    expect(result.disposition).toBe("allow");
    expect(result.matchedRule?.raw).toBe("Read(./docs/**)");
  });

  it("an unmatched call defaults to ask (the discretionary zone, pending Tier 2)", () => {
    const config = configWith({});
    const result = evaluatePermission(writeCall("/repo/src/new-feature.ts"), config, CWD);
    expect(result.disposition).toBe("ask");
    expect(result.matchedRule).toBeUndefined();
  });
});

describe("ruleMatches — mcp__ wildcard rules", () => {
  it("a bare mcp__ rule matches only that exact tool", () => {
    const rule = parseRule("mcp__playwright__browser_click");
    const matchingCall = { type: "tool_call" as const, toolCallId: "x", toolName: "mcp__playwright__browser_click", input: {} };
    const otherCall = { type: "tool_call" as const, toolCallId: "y", toolName: "mcp__playwright__browser_close", input: {} };
    expect(ruleMatches(rule, matchingCall, CWD)).toBe(true);
    expect(ruleMatches(rule, otherCall, CWD)).toBe(false);
  });

  it("a wildcarded mcp__ rule matches every tool under that server", () => {
    const rule = parseRule("mcp__playwright__*");
    const call = { type: "tool_call" as const, toolCallId: "x", toolName: "mcp__playwright__browser_close", input: {} };
    const otherServer = { type: "tool_call" as const, toolCallId: "y", toolName: "mcp__other__tool", input: {} };
    expect(ruleMatches(rule, call, CWD)).toBe(true);
    expect(ruleMatches(rule, otherServer, CWD)).toBe(false);
  });

  it("an mcp__ rule never matches a built-in tool", () => {
    const rule = parseRule("mcp__playwright__*");
    expect(ruleMatches(rule, bashCall("ls"), CWD)).toBe(false);
  });
});

describe("Regression tests", () => {
  it("a wildcarded mcp__ rule's * actually matches anything (Milestone 1 implementation)", () => {
    // Bug: the mcp__ branch built its RegExp by escaping regex-special
    // characters, then replacing the already-escaped "\*" with ".*" — but
    // step one never escaped "*" (it's not regex-special on its own), so
    // step two's /\\\*/g never matched anything. A lone "*" reached the
    // RegExp constructor unexpanded, where it means "zero or more of the
    // preceding character" instead of "anything" — so
    // "mcp__playwright__*" compiled to /^mcp__playwright__*$/, which only
    // matches strings ending in zero or more underscores, not real tool
    // names like "mcp__playwright__browser_close". Fixed by reusing the
    // already-correct `simpleGlobToRegExp` instead of re-deriving the
    // escaping inline.
    const rule = parseRule("mcp__playwright__*");
    const call = { type: "tool_call" as const, toolCallId: "z", toolName: "mcp__playwright__browser_close", input: {} };
    expect(ruleMatches(rule, call, CWD)).toBe(true);
  });
});
