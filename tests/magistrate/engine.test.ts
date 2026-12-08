import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { execFileSync } from "node:child_process";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { consultMagistrate, runMagistrateDialectic } from "../../src/magistrate/engine.ts";
import type { MagistrateJudgment } from "../../src/magistrate/types.ts";
import { isMagistrateJudgment } from "../../src/magistrate/types.ts";
import { proposePrecedent } from "../../src/precedents/store.ts";
import { clearWitnessProbes, registerWitnessProbe } from "../../src/witnesses/registry.ts";
import { registerBuiltinWitnessProbes } from "../../src/witnesses/probes.ts";
import { fakeAssistantMessage, fakeErrorAssistantMessage, fakeModel, fakeModelRegistry, verdictJsonText } from "./fixtures.ts";

const EVENT = { type: "tool_call" as const, toolCallId: "t1", toolName: "bash" as const, input: { command: "git restore --staged ." } };
const CONTEXT = { verifiedUserTurns: "clean up my staged changes", workerClaim: "the index only has test fixtures staged" };
const BENCH_MODEL = fakeModel({ provider: "anthropic", id: "claude-haiku-5-5", costInput: 1 });

describe("runMagistrateDialectic", () => {
  beforeEach(() => {
    clearWitnessProbes();
    registerBuiltinWitnessProbes();
  });

  it("returns an allow judgment when the Magistrate concludes with no witness probe calls", async () => {
    const registry = fakeModelRegistry({
      available: [BENCH_MODEL],
      findResult: undefined,
      authedIds: [],
      completions: [
        fakeAssistantMessage([
          { type: "text", text: verdictJsonText({ observedFacts: "matches the stated intent", unverifiedClaims: "none", wouldFlipIf: "if the user hadn't asked for this", verdict: "allow" }) },
        ]),
      ],
    });

    const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
    expect(isMagistrateJudgment(outcome)).toBe(true);
    const judgment = outcome as MagistrateJudgment;
    expect(judgment.verdict).toBe("allow");
    expect(judgment.magistrateModel).toBe("anthropic/claude-haiku-5-5");
    expect(judgment.witnessChecks).toHaveLength(0);
  });

  it("reports each completion's usage via the appendUsage callback (ADR-0001 §Decision item 3)", async () => {
    const registry = fakeModelRegistry({
      available: [BENCH_MODEL],
      findResult: undefined,
      authedIds: [],
      completions: [
        fakeAssistantMessage([{ type: "text", text: verdictJsonText({ observedFacts: "ok", unverifiedClaims: "none", wouldFlipIf: "n/a", verdict: "allow" }) }]),
      ],
    });
    const usageRecords: unknown[] = [];

    await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, {
      modelRegistry: registry,
      workerModel: undefined,
      config: {},
      cwd: "/tmp",
      sessionId: "s1",
      appendUsage: (record) => usageRecords.push(record),
    });

    expect(usageRecords).toHaveLength(1);
    expect(usageRecords[0]).toMatchObject({ kind: "tribune_magistrate", provider: "anthropic", model: "claude-haiku-5-5" });
  });

  it("returns an inquire judgment carrying the clarifying question", async () => {
    const registry = fakeModelRegistry({
      available: [BENCH_MODEL],
      findResult: undefined,
      authedIds: [],
      completions: [
        fakeAssistantMessage([
          {
            type: "text",
            text: verdictJsonText({
              observedFacts: "the Worker claims only test fixtures are staged",
              unverifiedClaims: "which files are actually staged",
              wouldFlipIf: "if real source files were also staged",
              inquiry: "Can you list exactly which files are staged before restoring?",
              verdict: "inquire",
            }),
          },
        ]),
      ],
    });

    const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
    const judgment = outcome as MagistrateJudgment;
    expect(judgment.verdict).toBe("inquire");
    expect(judgment.inquiry).toBe("Can you list exactly which files are staged before restoring?");
  });

  it("returns an escalate judgment when the Magistrate remains unresolved", async () => {
    const registry = fakeModelRegistry({
      available: [BENCH_MODEL],
      findResult: undefined,
      authedIds: [],
      completions: [
        fakeAssistantMessage([
          { type: "text", text: verdictJsonText({ observedFacts: "high blast radius", unverifiedClaims: "everything", wouldFlipIf: "nothing resolves this from here", verdict: "escalate" }) },
        ]),
      ],
    });

    const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
    expect((outcome as MagistrateJudgment).verdict).toBe("escalate");
  });

  it("runs a real witness probe when requested, feeds its real result back, and reaches a final verdict", async () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-engine-test-"));
    execFileSync("git", ["init", "-q"], { cwd: repo });
    execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: repo });
    execFileSync("git", ["config", "user.name", "Test"], { cwd: repo });
    fs.writeFileSync(path.join(repo, "a.txt"), "hello");
    execFileSync("git", ["add", "a.txt"], { cwd: repo });

    try {
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [
          fakeAssistantMessage([{ type: "toolCall", id: "call-1", name: "git_staged_files", arguments: {} }]),
          fakeAssistantMessage([
            { type: "text", text: verdictJsonText({ observedFacts: "git_staged_files really does list a.txt", unverifiedClaims: "none", wouldFlipIf: "if the probe had shown something else", verdict: "allow" }) },
          ]),
        ],
      });

      const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: repo, sessionId: "s1" });
      const judgment = outcome as MagistrateJudgment;
      expect(judgment.verdict).toBe("allow");
      expect(judgment.witnessChecks).toHaveLength(1);
      expect(judgment.witnessChecks[0]?.probe).toBe("git_staged_files");
      // Not mocked: the probe actually ran `git diff --cached --name-only`
      // against the real repo above and really found a.txt staged.
      expect(judgment.witnessChecks[0]?.result.data).toMatchObject({ lines: ["a.txt"] });
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  it("is unavailable when no eligible model exists", async () => {
    const registry = fakeModelRegistry({ available: [], findResult: undefined, authedIds: [] });
    const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
    expect(isMagistrateJudgment(outcome)).toBe(false);
  });

  it("is unavailable, not throwing, when the completion call itself throws", async () => {
    const registry = fakeModelRegistry({ available: [BENCH_MODEL], findResult: undefined, authedIds: [], completeError: new Error("provider is down") });

    const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
    expect(isMagistrateJudgment(outcome)).toBe(false);
    expect((outcome as { reason: string }).reason).toContain("provider is down");
  });

  it("is unavailable when the final response has no parseable verdict", async () => {
    const registry = fakeModelRegistry({
      available: [BENCH_MODEL],
      findResult: undefined,
      authedIds: [],
      completions: [fakeAssistantMessage([{ type: "text", text: "I'm not sure, let me think about it." }])],
    });

    const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
    expect(isMagistrateJudgment(outcome)).toBe(false);
  });

  it("is unavailable when the Magistrate keeps requesting probes past the round budget instead of concluding", async () => {
    const neverendingToolCall = fakeAssistantMessage([{ type: "toolCall", id: "call-x", name: "git_status_porcelain", arguments: {} }]);
    const registry = fakeModelRegistry({
      available: [BENCH_MODEL],
      findResult: undefined,
      authedIds: [],
      completions: [neverendingToolCall, neverendingToolCall, neverendingToolCall, neverendingToolCall],
    });

    const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
    expect(isMagistrateJudgment(outcome)).toBe(false);
  });

  describe("Regression tests", () => {
    it("reports the provider's real error instead of a misleading 'did not contain a parseable verdict', and stamps magistrateModel (Graphite 4's catch, ADR-0001 Iteration 12)", async () => {
      // Bug: complete() does not throw on an ordinary provider/API error
      // (a 4xx/5xx, a rate limit, bad auth, ...) -- it resolves with
      // stopReason: "error" and errorMessage set, content: []. Without an
      // explicit check, that response fell straight into
      // parseVerdictJson("") and reported the generic "did not contain a
      // parseable verdict", masking the real cause and never stamping
      // which model actually ran.
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [fakeErrorAssistantMessage("rate limit exceeded")],
      });

      const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
      expect(isMagistrateJudgment(outcome)).toBe(false);
      const unavailable = outcome as { reason: string; magistrateModel?: string };
      expect(unavailable.reason).toContain("rate limit exceeded");
      expect(unavailable.magistrateModel).toBe("anthropic/claude-haiku-5-5");
    });

    it("stamps magistrateModel even when the response simply isn't parseable, not just on a provider error", async () => {
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [fakeAssistantMessage([{ type: "text", text: "not json at all" }])],
      });

      const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
      expect((outcome as { magistrateModel?: string }).magistrateModel).toBe("anthropic/claude-haiku-5-5");
    });

    it("feeds an active precedent from the persisted precedents file into the Magistrate's system prompt (ADR-0002 QST-APPELLATE-CADENCE, ADR-0001 Iteration 13)", async () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-precedents-engine-test-"));
      const originalAgentDir = process.env.PI_CODING_AGENT_DIR;
      process.env.PI_CODING_AGENT_DIR = path.join(tmpDir, "agent-dir");
      try {
        const cwd = path.join(tmpDir, "repo");
        proposePrecedent(cwd, { type: "tightening", question: "Does this command write under .ssh or .env?", rationale: "a prior misrepresentation slipped past on this exact pattern" }, { sessionId: "s0", toolCallId: "t0" });

        const registry = fakeModelRegistry({
          available: [BENCH_MODEL],
          findResult: undefined,
          authedIds: [],
          completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ observedFacts: "ok", unverifiedClaims: "none", wouldFlipIf: "n/a", verdict: "allow" }) }])],
        });

        await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd, sessionId: "s1" });

        const completeMock = registry.complete as unknown as ReturnType<typeof vi.fn>;
        const [, firstCallContext] = completeMock.mock.calls[0] as [unknown, { systemPrompt: string }];
        expect(firstCallContext.systemPrompt).toContain("Does this command write under .ssh or .env?");
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
        if (originalAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
        else process.env.PI_CODING_AGENT_DIR = originalAgentDir;
      }
    });
  });
});

describe("consultMagistrate", () => {
  it("never throws, even when sessionManager.getBranch() itself throws", async () => {
    const ctx = {
      modelRegistry: fakeModelRegistry({ available: [], findResult: undefined, authedIds: [] }),
      model: undefined,
      cwd: "/nonexistent-cwd-for-this-test",
      sessionManager: {
        getBranch: () => {
          throw new Error("session corrupted");
        },
      },
    };

    const outcome = await consultMagistrate(EVENT, "no matching rule", ctx as never);
    expect(isMagistrateJudgment(outcome)).toBe(false);
    expect((outcome as { reason: string }).reason).toContain("session corrupted");
  });
});
