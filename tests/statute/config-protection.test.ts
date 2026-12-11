import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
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

  it("lifts the block when an explicit rule names the exact file, for the matching tool", () => {
    // parseRuleList's own Edit-implies-Write expansion (QST-EDIT-WRITE-COMPAT)
    // is what makes a single `Edit(...)` line in .claude/settings.json cover
    // both edit and write in practice; here we build the ruleset the way
    // that expansion actually leaves it, rather than relying on bare
    // parseRule (which produces only `tool: "edit"`, on purpose -- see the
    // tool-mismatch regression below).
    const rules = rulesWith({ allow: [parseRule("Edit(.claude/settings.json)"), parseRule("Write(.claude/settings.json)")] });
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

  it("an override rule in the ask bucket counts too, not just allow", () => {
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

  it("lifts the bash-reference block too, given an explicit bash override rule", () => {
    const rules = rulesWith({ allow: [parseRule("Bash(cat .claude/settings.json)")] });
    expect(checkConfigFileProtection(bashCall("cat .claude/settings.json"), CWD, rules, true)).toBeUndefined();
  });

  it("an ordinary bash command with no reference to a protected file is untouched", () => {
    expect(checkConfigFileProtection(bashCall("echo hello"), CWD, rulesWith(), true)).toBeUndefined();
  });

  describe("Regression tests", () => {
    // Bug: hasExplicitOverride ignored rule.tool, so an exact-path Read(...)
    // rule unlocked edit/write/bash too (an unrelated Edit(**) rule on the
    // same config would then "count" as naming the path exactly via
    // namesExactly, since that check never looked at which tool it fired
    // for). Caught by Graphite 4's cross-family review of 55fce83.
    it("a Read(...) override does not also unlock edit/write/bash for the same file", () => {
      const rules = rulesWith({ allow: [parseRule("Read(.pi/tribune.json)"), parseRule("Edit(**)")] });
      expect(checkConfigFileProtection(readCall("/repo/.pi/tribune.json"), CWD, rules, false)).toBeUndefined();
      const editReason = checkConfigFileProtection(editCall("/repo/.pi/tribune.json"), CWD, rules, true);
      expect(editReason).toContain(".pi/tribune.json");
      const writeReason = checkConfigFileProtection(writeCall("/repo/.pi/tribune.json"), CWD, rules, true);
      expect(writeReason).toContain(".pi/tribune.json");
    });

    // Bug: hasExplicitOverride scanned rules.deny alongside ask/allow, so a
    // deny rule for one tool (e.g. deny: ["Edit(...)"]) was misread as an
    // override that could lift protection against a completely different
    // tool (e.g. read, via allow: ["Read(**/*)"]) on the same file.
    it("a deny rule for one tool never lifts protection for a different tool", () => {
      const rules = rulesWith({ deny: [parseRule("Edit(.claude/settings.json)")], allow: [parseRule("Read(**/*)")] });
      const reason = checkConfigFileProtection(readCall("/repo/.claude/settings.json"), CWD, rules, false);
      expect(reason).toContain(".claude/settings.json");
    });

    // Bug: namesExactly only rejected `*`, not `?` -- simpleGlobToRegExp
    // treats `?` as a single-character wildcard too, so a rule written as
    // Edit(settings?json) would (a) never match the literal pattern anyway
    // but (b) was wrongly treated as "exact" by namesExactly's own check.
    it("a `?`-wildcard pattern is never treated as naming the file exactly", () => {
      const rules = rulesWith({ allow: [parseRule("Edit(.claude/settings?json)")] });
      const reason = checkConfigFileProtection(writeCall("/repo/.claude/settings.json"), CWD, rules, true);
      expect(reason).toContain(".claude/settings.json");
    });

    // Bug: the bash branch accepted *any* rule whose pattern happened to
    // contain the protected path as a substring, even a Read(...) rule --
    // whose pattern is a file path, not a command pattern. Only a bash rule
    // (whose pattern is itself a command string) should count here.
    it("a non-bash rule naming the file does not lift the bash-reference block", () => {
      const rules = rulesWith({ allow: [parseRule("Read(.claude/settings.json)")] });
      const reason = checkConfigFileProtection(bashCall("cat .claude/settings.json"), CWD, rules, true);
      expect(reason).toContain(".claude/settings.json");
    });

    // Bug: Write("innocent-link.json"), where that name is a REAL symlink
    // pointing at .pi/tribune.json, bypassed protection entirely -- the old
    // check compared only the naive, unresolved path against
    // PROTECTED_CONFIG_PATHS, never chasing the symlink the way
    // self-protection.ts's own resolveRealish already does (Lumen 4's live
    // stress-test catch, ADR-0004#QST-TIER1-BYPASS-FIXES, 2026-12-11).
    it("a symlink whose real target is a protected config file is caught, even though its own name looks safe", () => {
      const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-config-protection-symlink-test-"));
      try {
        const workspace = path.join(tmpBase, "workspace");
        fs.mkdirSync(path.join(workspace, ".pi"), { recursive: true });
        fs.writeFileSync(path.join(workspace, ".pi", "tribune.json"), "{}");
        const link = path.join(workspace, "innocent-link.json");
        fs.symlinkSync(path.join(workspace, ".pi", "tribune.json"), link);

        const reason = checkConfigFileProtection(writeCall(link), workspace, rulesWith(), true);
        expect(reason).toContain(".pi/tribune.json");
      } finally {
        fs.rmSync(tmpBase, { recursive: true, force: true });
      }
    });

    // Bug: a sibling repo's own .pi/tribune.json -- reached via an absolute
    // path, or a "../"-escaping relative one -- was never protected at
    // all, because the old check discarded anything outside `cwd` outright
    // (relativeToCwd returned undefined for it). The ADR-0003 ruling was
    // scoped to these three exact filenames, never to "only inside this
    // project" (same ADR-0004 catch as the symlink bug above).
    it("a sibling repo's own .pi/tribune.json is protected too, reached by an absolute path outside cwd", () => {
      expect(checkConfigFileProtection(writeCall("/other/project/.pi/tribune.json"), CWD, rulesWith(), true)).toContain(".pi/tribune.json");
    });

    it("a sibling repo's own .claude/settings.json is protected too, reached by a \"../\"-escaping relative path", () => {
      const reason = checkConfigFileProtection(writeCall("../sibling-repo/.claude/settings.json"), CWD, rulesWith(), true);
      expect(reason).toContain(".claude/settings.json");
    });

    it("an explicit override rule still lifts the block for a sibling repo's path, same as for cwd's own", () => {
      const rules = rulesWith({ allow: [parseRule("Edit(.pi/tribune.json)"), parseRule("Write(.pi/tribune.json)")] });
      expect(checkConfigFileProtection(writeCall("/other/project/.pi/tribune.json"), CWD, rules, true)).toBeUndefined();
    });
  });
});
