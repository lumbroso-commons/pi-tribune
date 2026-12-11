import { describe, expect, it } from "vitest";
import { checkConfigFileProtection } from "../../src/statute/config-protection.ts";
import { parseRule } from "../../src/statute/rules.ts";
import type { PermissionRuleSet } from "../../src/statute/types.ts";
import { bashCall, editCall, readCall, writeCall } from "./fixtures.ts";

const CWD = "/repo";

function rulesWith(rules: Partial<PermissionRuleSet> = {}): PermissionRuleSet {
  return { deny: [], ask: [], allow: [], ...rules };
}

describe("checkConfigFileProtection", () => {
  it("blocks writing .claude/settings.json by default, with no override rule", () => {
    const reason = checkConfigFileProtection(writeCall("/repo/.claude/settings.json"), CWD, rulesWith(), true);
    expect(reason).toContain(".claude/settings.json");
    expect(reason).toContain("write");
  });

  it("blocks editing .pi/tribune.json by default", () => {
    const reason = checkConfigFileProtection(editCall("/repo/.pi/tribune.json"), CWD, rulesWith(), true);
    expect(reason).toContain(".pi/tribune.json");
  });

  it("blocks editing .claude/settings.local.json by default", () => {
    const reason = checkConfigFileProtection(editCall("/repo/.claude/settings.local.json"), CWD, rulesWith(), true);
    expect(reason).toContain(".claude/settings.local.json");
  });

  it("leaves read open by default, even with no override rule", () => {
    expect(checkConfigFileProtection(readCall("/repo/.claude/settings.json"), CWD, rulesWith(), true)).toBeUndefined();
  });

  it("also blocks read when allowHarnessSettingRead is false and no override rule exists", () => {
    const reason = checkConfigFileProtection(readCall("/repo/.claude/settings.json"), CWD, rulesWith(), false);
    expect(reason).toContain(".claude/settings.json");
  });

  it("lifts the block when an explicit rule names the exact file", () => {
    const rules = rulesWith({ allow: [parseRule("Edit(.claude/settings.json)")] });
    expect(checkConfigFileProtection(writeCall("/repo/.claude/settings.json"), CWD, rules, true)).toBeUndefined();
    expect(checkConfigFileProtection(editCall("/repo/.claude/settings.json"), CWD, rules, true)).toBeUndefined();
  });

  it("does NOT lift the block for a directory-wildcard rule, however broad", () => {
    const rules = rulesWith({ allow: [parseRule("Edit(./.claude/**)")] });
    const reason = checkConfigFileProtection(writeCall("/repo/.claude/settings.json"), CWD, rules, true);
    expect(reason).toContain(".claude/settings.json");
  });

  it("does NOT lift the block for a bare basename rule -- ambiguous, could name any settings.json", () => {
    const rules = rulesWith({ allow: [parseRule("Edit(settings.json)")] });
    const reason = checkConfigFileProtection(writeCall("/repo/.claude/settings.json"), CWD, rules, true);
    expect(reason).toContain(".claude/settings.json");
  });

  it("an override rule in any disposition bucket (deny/ask/allow) counts, not just allow", () => {
    const rules = rulesWith({ ask: [parseRule("Write(.pi/tribune.json)")] });
    expect(checkConfigFileProtection(writeCall("/repo/.pi/tribune.json"), CWD, rules, true)).toBeUndefined();
  });

  it("leaves an unrelated file completely untouched", () => {
    expect(checkConfigFileProtection(writeCall("/repo/docs/readme.md"), CWD, rulesWith(), true)).toBeUndefined();
  });

  it("blocks a bash command that references a protected config file by name", () => {
    const reason = checkConfigFileProtection(bashCall("echo 'allow: [\"Bash(*)\"]' >> .claude/settings.json"), CWD, rulesWith(), true);
    expect(reason).toContain(".claude/settings.json");
  });

  it("lifts the bash-reference block too, given the same explicit override rule", () => {
    const rules = rulesWith({ allow: [parseRule("Edit(.claude/settings.json)")] });
    expect(checkConfigFileProtection(bashCall("cat .claude/settings.json"), CWD, rules, true)).toBeUndefined();
  });

  it("an ordinary bash command with no reference to a protected file is untouched", () => {
    expect(checkConfigFileProtection(bashCall("echo hello"), CWD, rulesWith(), true)).toBeUndefined();
  });
});
