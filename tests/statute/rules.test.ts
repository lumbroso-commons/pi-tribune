import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { evaluatePermission } from "../../src/statute/engine.ts";
import { loadStatuteConfig, parseRule } from "../../src/statute/rules.ts";
import { readCall, writeCall } from "./fixtures.ts";

describe("parseRule", () => {
  it("parses a classic rule with a parenthesized pattern", () => {
    expect(parseRule("Bash(rm:*)")).toEqual({ raw: "Bash(rm:*)", tool: "bash", pattern: "rm:*" });
    expect(parseRule("Read(./docs/**)")).toEqual({ raw: "Read(./docs/**)", tool: "read", pattern: "./docs/**" });
  });

  it("maps Claude Code's Glob tool name onto Pi's find tool", () => {
    expect(parseRule("Glob(*)")).toEqual({ raw: "Glob(*)", tool: "find", pattern: "*" });
  });

  it("is case-insensitive on the tool name", () => {
    expect(parseRule("bash(git:*)")).toEqual({ raw: "bash(git:*)", tool: "bash", pattern: "git:*" });
  });

  it("parses a bare mcp__ rule, with or without a wildcard", () => {
    expect(parseRule("mcp__playwright__browser_click")).toEqual({
      raw: "mcp__playwright__browser_click",
      mcpPattern: "mcp__playwright__browser_click",
    });
    expect(parseRule("mcp__playwright__*")).toEqual({ raw: "mcp__playwright__*", mcpPattern: "mcp__playwright__*" });
  });

  it("keeps an unrecognized tool name for provenance, but it never matches anything", () => {
    const rule = parseRule("WebFetch(domain:claude.ai)");
    expect(rule.raw).toBe("WebFetch(domain:claude.ai)");
    expect(rule.tool).toBeUndefined();
    expect(rule.mcpPattern).toBeUndefined();
  });
});

describe("loadStatuteConfig", () => {
  let dir: string;

  afterEach(() => {
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  function makeProject(files: Record<string, unknown>): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-test-"));
    for (const [rel, content] of Object.entries(files)) {
      const full = path.join(root, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, typeof content === "string" ? content : JSON.stringify(content));
    }
    return root;
  }

  it("reads permissions.{allow,ask,deny} and permissionMode from .claude/settings.json", () => {
    dir = makeProject({
      ".claude/settings.json": {
        permissionMode: "auto",
        permissions: {
          deny: ["Bash(rm -rf:*)"],
          ask: ["Bash(chmod:*)"],
          allow: ["Read(**/*)"],
        },
      },
    });
    const config = loadStatuteConfig(dir);
    expect(config.mode).toBe("auto");
    expect(config.rules.deny).toHaveLength(1);
    expect(config.rules.ask).toHaveLength(1);
    expect(config.rules.allow).toHaveLength(1);
    expect(config.warnings).toEqual([]);
  });

  it("defaults permissionMode to careful when unset", () => {
    dir = makeProject({ ".claude/settings.json": { permissions: { allow: [] } } });
    expect(loadStatuteConfig(dir).mode).toBe("careful");
  });

  it("merges rules from .pi/tribune.json, in either the nested or flat shape", () => {
    dir = makeProject({
      ".claude/settings.json": { permissions: { allow: ["Read(**/*)"] } },
      ".pi/tribune.json": { deny: ["Bash(curl:*)"] },
    });
    const config = loadStatuteConfig(dir);
    expect(config.rules.allow).toHaveLength(1);
    expect(config.rules.deny).toHaveLength(1);
    expect(config.rules.deny[0]?.raw).toBe("Bash(curl:*)");
  });

  it("tolerates a project with neither config file", () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-test-"));
    const config = loadStatuteConfig(dir);
    expect(config.mode).toBe("careful");
    expect(config.rules).toEqual({ deny: [], ask: [], allow: [] });
    expect(config.warnings).toEqual([]);
  });

  it("records a warning and ignores the file when .claude/settings.json is malformed JSON, rather than throwing", () => {
    dir = makeProject({ ".claude/settings.json": "{ not valid json" });
    expect(() => loadStatuteConfig(dir)).not.toThrow();
    const config = loadStatuteConfig(dir);
    expect(config.warnings).toHaveLength(1);
    expect(config.warnings[0]).toContain(".claude/settings.json");
  });

  describe("Regression tests", () => {
    it(".pi/tribune.json's own permissionMode wins over .claude/settings.json's, not the other way around (Lumen 4's live catch, ADR-0003, 2026-12-11)", () => {
      // Bug: modeRaw = settings?.permissionMode ?? tribune?.permissionMode
      // let .claude/settings.json win whenever both files set it -- backwards
      // from .pi/tribune.json's own documented role as the more specific
      // override layer on top of a possibly shared/imported settings file.
      dir = makeProject({
        ".claude/settings.json": { permissionMode: "careful", permissions: { allow: [] } },
        ".pi/tribune.json": { permissionMode: "auto" },
      });
      expect(loadStatuteConfig(dir).mode).toBe("auto");
    });

    it("still falls back to .claude/settings.json's permissionMode when .pi/tribune.json doesn't set one", () => {
      dir = makeProject({ ".claude/settings.json": { permissionMode: "auto", permissions: { allow: [] } }, ".pi/tribune.json": {} });
      expect(loadStatuteConfig(dir).mode).toBe("auto");
    });

    it("a .claude/settings.json Edit(...) rule also matches write, by default (QST-EDIT-WRITE-COMPAT -> Option A, Jérémie's ruling, ADR-0003, 2026-12-11)", () => {
      dir = makeProject({ ".claude/settings.json": { permissions: { deny: ["Edit(./secrets/**)"], allow: ["Edit(./docs/**)"] } } });
      const config = loadStatuteConfig(dir);

      expect(config.rules.deny).toEqual(expect.arrayContaining([expect.objectContaining({ tool: "edit", pattern: "./secrets/**" }), expect.objectContaining({ tool: "write", pattern: "./secrets/**" })]));
      expect(config.rules.allow).toEqual(expect.arrayContaining([expect.objectContaining({ tool: "edit", pattern: "./docs/**" }), expect.objectContaining({ tool: "write", pattern: "./docs/**" })]));
    });

    it("does NOT expand Edit(...) to also match write inside .pi/tribune.json itself -- that file stays surgical", () => {
      dir = makeProject({ ".pi/tribune.json": { permissions: { allow: ["Edit(./docs/**)"] } } });
      const config = loadStatuteConfig(dir);

      expect(config.rules.allow).toEqual([expect.objectContaining({ tool: "edit", pattern: "./docs/**" })]);
      expect(config.rules.allow.some((r) => r.tool === "write")).toBe(false);
    });

    it("end-to-end: a write call to a path denied via Edit(...) in .claude/settings.json is actually blocked, not just represented in the parsed rule list", () => {
      dir = makeProject({ ".claude/settings.json": { permissions: { deny: ["Edit(./secrets/**)"], allow: ["Write(./docs/**)"] } } });
      const config = loadStatuteConfig(dir);

      const blocked = evaluatePermission(writeCall("/repo/secrets/key.txt"), config, "/repo");
      expect(blocked.disposition).toBe("deny");
    });

    it("honors .pi/tribune.json's claudeEditImpliesWrite: false opt-out", () => {
      dir = makeProject({
        ".claude/settings.json": { permissions: { allow: ["Edit(./docs/**)"] } },
        ".pi/tribune.json": { claudeEditImpliesWrite: false },
      });
      const config = loadStatuteConfig(dir);

      expect(config.rules.allow).toEqual([expect.objectContaining({ tool: "edit", pattern: "./docs/**" })]);
      expect(config.rules.allow.some((r) => r.tool === "write")).toBe(false);
    });

    it("end-to-end: a .claude/settings.json allow rule that blankets the whole project does NOT grant write access to .claude/settings.json itself (QST-CONFIG-SACROSANCTITAS -> Option A, Jérémie's ruling, ADR-0003, 2026-12-11)", () => {
      dir = makeProject({ ".claude/settings.json": { permissions: { allow: ["Write(**/*)"] } } });
      const config = loadStatuteConfig(dir);

      const blocked = evaluatePermission(writeCall("/repo/.claude/settings.json"), config, "/repo");
      expect(blocked.disposition).toBe("deny");
      expect(blocked.selfProtected).not.toBe(true); // overridable in principle, just not by this broad rule
      expect(blocked.matchedRule).toBeUndefined(); // no single configured rule decided this -- pi-tribune's own built-in default did
    });

    it("end-to-end: an explicit per-file rule does grant access, through the full loadStatuteConfig + evaluatePermission pipeline", () => {
      dir = makeProject({ ".claude/settings.json": { permissions: { allow: ["Edit(.claude/settings.json)"] } } });
      const config = loadStatuteConfig(dir);

      const allowed = evaluatePermission(writeCall("/repo/.claude/settings.json"), config, "/repo");
      expect(allowed.disposition).toBe("allow");
    });

    it("end-to-end: allowHarnessSettingRead: false in .pi/tribune.json blocks reading .pi/tribune.json itself, with no override rule", () => {
      dir = makeProject({ ".pi/tribune.json": { allowHarnessSettingRead: false } });
      const config = loadStatuteConfig(dir);

      const blocked = evaluatePermission(readCall("/repo/.pi/tribune.json"), config, "/repo");
      expect(blocked.disposition).toBe("deny");
    });
  });
});

describe("Regression tests", () => {
  it("parses a wildcarded mcp__ rule without dropping the wildcard (Milestone 1 implementation)", () => {
    // Bug: RULE_PATTERN's head group was [A-Za-z_][A-Za-z0-9_]*, which does
    // not include "*". "mcp__playwright__*" therefore failed to match
    // RULE_PATTERN at all, falling through to the "unrecognized rule" branch
    // and silently discarding the wildcard entirely (no tool, no mcpPattern
    // — a rule that could never match anything). Fixed by special-casing
    // "mcp__"-prefixed rules before RULE_PATTERN is applied, since they never
    // follow the classic Tool(pattern) grammar anyway.
    expect(parseRule("mcp__playwright__*")).toEqual({ raw: "mcp__playwright__*", mcpPattern: "mcp__playwright__*" });
  });
});
