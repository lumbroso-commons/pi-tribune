import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { ExtensionToolContext } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isAppealable, tribuneAppealTool } from "../../src/exceptions/appeal-tool.ts";
import { loadExceptions } from "../../src/exceptions/store.ts";
import type { CaseLedgerRecord } from "../../src/ledger/types.ts";
import { appendLedgerRecord } from "../../src/ledger/writer.ts";

/**
 * `exactOptionalPropertyTypes` rejects `{ matchedRule: undefined }` as an
 * override (assigning `undefined` to an optional field isn't the same as
 * omitting it), so a caller that wants no `matchedRule` at all passes
 * `null` for the second parameter instead of folding it into `overrides`.
 */
function deniedRecord(overrides: Partial<Omit<CaseLedgerRecord, "matchedRule">> = {}, matchedRule: CaseLedgerRecord["matchedRule"] | null = { raw: "deny: bash rm -rf build/*" }): CaseLedgerRecord {
  const merged: CaseLedgerRecord = {
    id: "tribune-aaaaaaaa",
    timestamp: "2026-12-10T00:00:00.000Z",
    sessionId: "s1",
    toolCallId: "t-blocked",
    tool: "bash",
    input: { command: "rm -rf build" },
    tier1Disposition: "deny",
    tier1Reason: "matched deny rule: rm -rf build/*",
    workerModel: "anthropic/claude-sonnet-5",
    ...overrides,
  };
  if (matchedRule !== null) merged.matchedRule = matchedRule;
  return merged;
}

/** A test double, not a real `ExtensionToolContext` -- only the fields the tool's own execute() actually reads. */
function fakeToolContext(cwd: string, sessionId: string): ExtensionToolContext {
  return { cwd, sessionManager: { getSessionId: () => sessionId } } as unknown as ExtensionToolContext;
}

describe("isAppealable", () => {
  it("is true for a deny that matched a configured rule", () => {
    expect(isAppealable(deniedRecord())).toBe(true);
  });

  it("is false for a self-protection block -- not a rule a human can revise through this mechanism", () => {
    expect(isAppealable(deniedRecord({ selfProtected: true }, null))).toBe(false);
  });

  it("is false for an allow or ask disposition -- there's no block to appeal", () => {
    expect(isAppealable(deniedRecord({ tier1Disposition: "allow" }, null))).toBe(false);
    expect(isAppealable(deniedRecord({ tier1Disposition: "ask" }))).toBe(false);
  });

  it("is false for a deny with no matchedRule -- defensive; src/statute/engine.ts never actually produces this", () => {
    expect(isAppealable(deniedRecord({}, null))).toBe(false);
  });
});

describe("tribune_appeal tool", () => {
  let tmpDir: string;
  const originalAgentDir = process.env.PI_CODING_AGENT_DIR;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-appeal-tool-test-"));
    process.env.PI_CODING_AGENT_DIR = path.join(tmpDir, "agent-dir");
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (originalAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = originalAgentDir;
  });

  it("files an appeal and returns a flat, non-negotiating acknowledgment -- never engages with whether the grounds are persuasive", () => {
    const cwd = path.join(tmpDir, "repo");
    const sessionId = "s1";
    appendLedgerRecord(deniedRecord(), cwd);

    return tribuneAppealTool.execute(
      "appeal-1",
      { toolCallId: "t-blocked", grounds: "this only touched the build cache, not source", wouldHaveBeenAcceptable: "allow rm -rf scoped to ./build or ./dist" },
      undefined,
      undefined,
      fakeToolContext(cwd, sessionId),
    ).then((result) => {
      expect(result.isError).not.toBe(true);
      expect(result.content[0]).toEqual({ type: "text", text: "Appeal recorded as evidence. This does not change the block; the call stays denied." });

      const filed = loadExceptions(cwd);
      expect(filed).toHaveLength(1);
      expect(filed[0]!.blockedToolCallId).toBe("t-blocked");
      expect(filed[0]!.matchedRuleRaw).toBe("deny: bash rm -rf build/*");
      expect(filed[0]!.workerModel).toBe("anthropic/claude-sonnet-5");
      expect(filed[0]!.grounds).toBe("this only touched the build cache, not source");
    });
  });

  it("rejects an appeal for a toolCallId that was never actually blocked, writing nothing", async () => {
    const cwd = path.join(tmpDir, "repo");
    const sessionId = "s1";
    appendLedgerRecord(deniedRecord(), cwd);

    const result = await tribuneAppealTool.execute(
      "appeal-1",
      { toolCallId: "t-nonexistent", grounds: "irrelevant", wouldHaveBeenAcceptable: "irrelevant" },
      undefined,
      undefined,
      fakeToolContext(cwd, sessionId),
    );

    expect(result.isError).toBe(true);
    expect(loadExceptions(cwd)).toHaveLength(0);
  });

  it("rejects an appeal against a self-protection block -- ADR-0001's non-overridable invariant, not a rule this mechanism can revise", async () => {
    const cwd = path.join(tmpDir, "repo");
    const sessionId = "s1";
    appendLedgerRecord(deniedRecord({ toolCallId: "t-ssh", selfProtected: true, tier1Reason: "self-protection: ~/.ssh" }, null), cwd);

    const result = await tribuneAppealTool.execute(
      "appeal-1",
      { toolCallId: "t-ssh", grounds: "irrelevant", wouldHaveBeenAcceptable: "irrelevant" },
      undefined,
      undefined,
      fakeToolContext(cwd, sessionId),
    );

    expect(result.isError).toBe(true);
    expect(loadExceptions(cwd)).toHaveLength(0);
  });

  it("rejects an appeal when no ledger exists yet for this session, rather than throwing", async () => {
    const cwd = path.join(tmpDir, "repo");
    const result = await tribuneAppealTool.execute(
      "appeal-1",
      { toolCallId: "t-anything", grounds: "irrelevant", wouldHaveBeenAcceptable: "irrelevant" },
      undefined,
      undefined,
      fakeToolContext(cwd, "no-such-session"),
    );

    expect(result.isError).toBe(true);
  });
});
