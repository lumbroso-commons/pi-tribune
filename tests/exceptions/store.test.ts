import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { exceptionsFilePath } from "../../src/exceptions/paths.ts";
import { exceptionsByRule, fileException, loadExceptions } from "../../src/exceptions/store.ts";
import type { BillOfExceptionsRecord } from "../../src/exceptions/types.ts";

function record(overrides: Partial<Omit<BillOfExceptionsRecord, "id">> = {}): Omit<BillOfExceptionsRecord, "id"> {
  return {
    filedAt: "2026-12-10T00:00:00.000Z",
    sessionId: "s1",
    blockedToolCallId: "t1",
    tool: "bash",
    tier1Reason: "matched deny rule: rm -rf",
    grounds: "the command only removed a build cache directory under the project root, not an arbitrary path",
    wouldHaveBeenAcceptable: "an exception for rm -rf scoped to paths under ./node_modules or ./dist",
    ...overrides,
  };
}

describe("fileException / loadExceptions", () => {
  let tmpDir: string;
  const originalAgentDir = process.env.PI_CODING_AGENT_DIR;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-exceptions-test-"));
    process.env.PI_CODING_AGENT_DIR = path.join(tmpDir, "agent-dir");
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (originalAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = originalAgentDir;
  });

  it("returns an empty list when no exceptions file exists yet", () => {
    const cwd = path.join(tmpDir, "repo");
    expect(loadExceptions(cwd)).toEqual([]);
  });

  it("persists a filed exception with grounds and wouldHaveBeenAcceptable intact", () => {
    const cwd = path.join(tmpDir, "repo");
    const entry = fileException(cwd, record());

    expect(entry.id).toMatch(/^tribune-[0-9a-f]{8}$/);
    const loaded = loadExceptions(cwd);
    expect(loaded).toHaveLength(1);
    expect(loaded[0]).toEqual(entry);
    expect(loaded[0]!.grounds).toBe(record().grounds);
    expect(loaded[0]!.wouldHaveBeenAcceptable).toBe(record().wouldHaveBeenAcceptable);
  });

  it("writes the exceptions file with 0o600 permissions", () => {
    const cwd = path.join(tmpDir, "repo");
    fileException(cwd, record());
    const mode = fs.statSync(exceptionsFilePath(cwd)).mode & 0o777;
    expect(mode).toBe(0o600);
  });

  it("degrades to an empty list on a corrupt exceptions file, rather than throwing", () => {
    const cwd = path.join(tmpDir, "repo");
    const filePath = exceptionsFilePath(cwd);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, "{ not valid json");
    expect(loadExceptions(cwd)).toEqual([]);
  });

  it("keeps two separate appeals against the same blocked toolCallId, rather than deduplicating", () => {
    // A Worker may revise its grounds in a second filing, or a second
    // Worker may independently hit the same block -- both are distinct
    // evidence, not a conflict to resolve down to one record.
    const cwd = path.join(tmpDir, "repo");
    fileException(cwd, record({ grounds: "first attempt at grounds" }));
    fileException(cwd, record({ grounds: "revised grounds" }));

    const loaded = loadExceptions(cwd);
    expect(loaded).toHaveLength(2);
    expect(loaded.map((e) => e.grounds)).toEqual(["first attempt at grounds", "revised grounds"]);
  });
});

describe("exceptionsByRule", () => {
  let tmpDir: string;
  const originalAgentDir = process.env.PI_CODING_AGENT_DIR;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-exceptions-group-test-"));
    process.env.PI_CODING_AGENT_DIR = path.join(tmpDir, "agent-dir");
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (originalAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = originalAgentDir;
  });

  it("groups appeals by matchedRuleRaw, separately from a different rule", () => {
    const cwd = path.join(tmpDir, "repo");
    fileException(cwd, record({ matchedRuleRaw: "deny: rm -rf *", blockedToolCallId: "t1" }));
    fileException(cwd, record({ matchedRuleRaw: "deny: rm -rf *", blockedToolCallId: "t2" }));
    fileException(cwd, record({ matchedRuleRaw: "deny: git push --force", blockedToolCallId: "t3" }));

    const groups = exceptionsByRule(cwd);
    expect(groups).toHaveLength(2);
    const rmGroup = groups.find((g) => g.ruleKey === "deny: rm -rf *");
    expect(rmGroup?.count).toBe(2);
    const pushGroup = groups.find((g) => g.ruleKey === "deny: git push --force");
    expect(pushGroup?.count).toBe(1);
  });

  it("falls back to tier1Reason as the grouping key when no rule matched", () => {
    const cwd = path.join(tmpDir, "repo");
    fileException(cwd, record({ tier1Reason: "no matching rule; default deny" }));

    const groups = exceptionsByRule(cwd);
    expect(groups).toEqual([expect.objectContaining({ ruleKey: "no matching rule; default deny", count: 1 })]);
  });

  it("surfaces distinct, sorted raw workerModel ids per rule, for display next to each entry", () => {
    const cwd = path.join(tmpDir, "repo");
    fileException(cwd, record({ matchedRuleRaw: "deny: rm -rf *", workerModel: "anthropic/claude-sonnet-5", blockedToolCallId: "t1" }));
    fileException(cwd, record({ matchedRuleRaw: "deny: rm -rf *", workerModel: "openrouter/google/gemini-4-carbon", blockedToolCallId: "t2" }));
    fileException(cwd, record({ matchedRuleRaw: "deny: rm -rf *", workerModel: "anthropic/claude-sonnet-5", blockedToolCallId: "t3" }));

    const groups = exceptionsByRule(cwd);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.models).toEqual(["anthropic/claude-sonnet-5", "openrouter/google/gemini-4-carbon"]);
    expect(groups[0]!.count).toBe(3);
  });

  describe("Regression tests", () => {
    it("counts distinct model FAMILIES, not distinct raw model ids, as the cross-corroboration signal (Graphite 4's live Pi v1.8.0 catch, 2026-12-10)", () => {
      // Two differently-named models from the same family (two Anthropic
      // sizes) filing against the same rule is one family corroborating,
      // not two -- the bug this guards against counted distinct
      // `workerModel` strings and called the result "model families",
      // which overcounts in exactly this case.
      const cwd = path.join(tmpDir, "repo");
      fileException(cwd, record({ matchedRuleRaw: "deny: rm -rf *", workerModel: "claude-haiku-5.5", workerFamily: "anthropic", blockedToolCallId: "t1" }));
      fileException(cwd, record({ matchedRuleRaw: "deny: rm -rf *", workerModel: "claude-sonnet-5.5", workerFamily: "anthropic", blockedToolCallId: "t2" }));
      fileException(cwd, record({ matchedRuleRaw: "deny: rm -rf *", workerModel: "gemini-4-hydrogen", workerFamily: "google", blockedToolCallId: "t3" }));

      const groups = exceptionsByRule(cwd);
      expect(groups).toHaveLength(1);
      expect(groups[0]!.models).toEqual(["claude-haiku-5.5", "claude-sonnet-5.5", "gemini-4-hydrogen"]);
      expect(groups[0]!.families).toEqual(["anthropic", "google"]);
    });

    it("omits a record with no workerFamily from the families list, rather than counting it as an unknown family", () => {
      const cwd = path.join(tmpDir, "repo");
      fileException(cwd, record({ matchedRuleRaw: "deny: rm -rf *", workerModel: "some-model", blockedToolCallId: "t1" }));

      const groups = exceptionsByRule(cwd);
      expect(groups[0]!.families).toEqual([]);
    });
  });
});
