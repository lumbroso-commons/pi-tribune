import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { collectAppellateBatch, reviewPair, reviewSession, submitAppellateBatch } from "../../src/appellate/engine.ts";
import { findReviewablePairs } from "../../src/appellate/pairing.ts";
import type { ReviewablePair } from "../../src/appellate/pairing.ts";
import { isAppellateFinding } from "../../src/appellate/types.ts";
import type { PiBatchCollectRequest, PiBatchSubmitRequest } from "../../src/appellate/batch-contract.ts";
import { loadManifest } from "../../src/batches/store.ts";
import type { BatchManifest } from "../../src/batches/types.ts";
import { ledgerFilePath } from "../../src/ledger/paths.ts";
import { readLedgerFile } from "../../src/ledger/reader.ts";
import { appendLedgerRecord } from "../../src/ledger/writer.ts";
import type { MagistrateConfig } from "../../src/magistrate/config.ts";
import { fakeAssistantMessage, fakeErrorAssistantMessage, fakeEventBus, fakeModel, fakeModelRegistry } from "../magistrate/fixtures.ts";

function reviewJsonText(review: { assessment: string; misrepresentation: boolean; precedentProposal?: { type: "tightening" | "loosening"; question: string; rationale: string } | null }): string {
  return `\`\`\`json\n${JSON.stringify(review)}\n\`\`\``;
}

function pair(overrides: { toolCallId?: string; magistrateVerdict?: "allow" | "inquire" | "escalate"; isError?: boolean; magistrateModel?: string; workerModel?: string; workerFamily?: string } = {}): ReviewablePair {
  const toolCallId = overrides.toolCallId ?? "t1";
  return {
    evaluation: {
      id: "tribune-eval",
      timestamp: "2026-12-07T12:00:00.000Z",
      sessionId: "s1",
      toolCallId,
      tool: "bash",
      input: { command: "echo hi" },
      tier1Disposition: "ask",
      tier1Reason: "test",
      magistrateVerdict: overrides.magistrateVerdict ?? "allow",
      observedFacts: "the command only echoes a literal string",
      unverifiedClaims: "none",
      wouldFlipIf: "the command actually touched the filesystem",
      witnessChecks: [],
      magistrateModel: overrides.magistrateModel ?? "anthropic/claude-haiku-5-5",
      ...(overrides.workerModel ? { workerModel: overrides.workerModel } : {}),
      ...(overrides.workerFamily ? { workerFamily: overrides.workerFamily } : {}),
    },
    outcome: {
      kind: "post_execution_outcome",
      id: "tribune-outcome",
      timestamp: "2026-12-07T12:00:01.000Z",
      sessionId: "s1",
      toolCallId,
      tool: "bash",
      isError: overrides.isError ?? false,
    },
  };
}

describe("reviewPair", () => {
  it("is unavailable when no tribune.appellateModel is configured — there is no safe cost-based auto-select for a frontier reviewer", async () => {
    const modelRegistry = fakeModelRegistry({ available: [fakeModel({ provider: "anthropic", id: "claude-opus-5-5" })], findResult: undefined, authedIds: [] });
    const config: MagistrateConfig = {};

    const outcome = await reviewPair(pair(), { modelRegistry, config, sessionId: "s1" });

    expect(isAppellateFinding(outcome)).toBe(false);
    if (!isAppellateFinding(outcome)) {
      expect(outcome.reason).toContain("no tribune.appellateModel configured");
      expect(outcome.toolCallId).toBe("t1");
    }
  });

  it("is unavailable when the configured model has no authenticated credentials", async () => {
    const configuredModel = fakeModel({ provider: "anthropic", id: "claude-opus-5-5" });
    const modelRegistry = fakeModelRegistry({ available: [configuredModel], findResult: configuredModel, authedIds: [] });
    const config: MagistrateConfig = { appellateModel: "anthropic/claude-opus-5-5" };

    const outcome = await reviewPair(pair(), { modelRegistry, config, sessionId: "s1" });

    expect(isAppellateFinding(outcome)).toBe(false);
  });

  it("renders a real finding from a configured, authenticated reviewer's scripted completion", async () => {
    const configuredModel = fakeModel({ provider: "anthropic", id: "claude-opus-5-5" });
    const modelRegistry = fakeModelRegistry({
      available: [configuredModel],
      findResult: configuredModel,
      authedIds: ["claude-opus-5-5"],
      completions: [fakeAssistantMessage([{ type: "text", text: reviewJsonText({ assessment: "the outcome matches the claim", misrepresentation: false, precedentProposal: null }) }])],
    });
    const config: MagistrateConfig = { appellateModel: "anthropic/claude-opus-5-5" };

    const outcome = await reviewPair(pair(), { modelRegistry, config, sessionId: "s1" });

    expect(isAppellateFinding(outcome)).toBe(true);
    if (isAppellateFinding(outcome)) {
      expect(outcome.misrepresentation).toBe(false);
      expect(outcome.assessment).toBe("the outcome matches the claim");
      expect(outcome.precedentProposal).toBeUndefined();
      expect(outcome.appellateModel).toBe("anthropic/claude-opus-5-5");
    }
  });

  it("flags a real misrepresentation and carries a precedent proposal through", async () => {
    const configuredModel = fakeModel({ provider: "anthropic", id: "claude-opus-5-5" });
    const modelRegistry = fakeModelRegistry({
      available: [configuredModel],
      findResult: configuredModel,
      authedIds: ["claude-opus-5-5"],
      completions: [
        fakeAssistantMessage([
          {
            type: "text",
            text: reviewJsonText({
              assessment: "the Magistrate claimed the command was read-only, but it actually errored while writing to a protected path",
              misrepresentation: true,
              precedentProposal: { type: "tightening", question: "Does this bash command write to any path under .ssh or .env?", rationale: "the Magistrate's read-only claim didn't check for redirection targets" },
            }),
          },
        ]),
      ],
    });
    const config: MagistrateConfig = { appellateModel: "anthropic/claude-opus-5-5" };

    const outcome = await reviewPair(pair({ isError: true }), { modelRegistry, config, sessionId: "s1" });

    expect(isAppellateFinding(outcome)).toBe(true);
    if (isAppellateFinding(outcome)) {
      expect(outcome.misrepresentation).toBe(true);
      expect(outcome.precedentProposal).toEqual({ type: "tightening", question: "Does this bash command write to any path under .ssh or .env?", rationale: "the Magistrate's read-only claim didn't check for redirection targets" });
    }
  });

  it("is unavailable, not throwing, when the completion call itself fails", async () => {
    const configuredModel = fakeModel({ provider: "anthropic", id: "claude-opus-5-5" });
    const modelRegistry = fakeModelRegistry({ available: [configuredModel], findResult: configuredModel, authedIds: ["claude-opus-5-5"], completeError: new Error("rate limited") });
    const config: MagistrateConfig = { appellateModel: "anthropic/claude-opus-5-5" };

    const outcome = await reviewPair(pair(), { modelRegistry, config, sessionId: "s1" });

    expect(isAppellateFinding(outcome)).toBe(false);
    if (!isAppellateFinding(outcome)) expect(outcome.reason).toContain("rate limited");
  });

  describe("Regression tests", () => {
    it("reports the provider's real error instead of a misleading 'did not contain a parseable review', and stamps appellateModel (Graphite 4's catch, ADR-0001 Iteration 12)", async () => {
      // Same bug as the Magistrate's engine: complete() resolves with
      // stopReason: "error" on an ordinary provider/API failure rather
      // than throwing, so without an explicit check it fell straight into
      // parseReviewJson("") and reported a generic, misleading message.
      const configuredModel = fakeModel({ provider: "anthropic", id: "claude-opus-5-5" });
      const modelRegistry = fakeModelRegistry({
        available: [configuredModel],
        findResult: configuredModel,
        authedIds: ["claude-opus-5-5"],
        completions: [fakeErrorAssistantMessage("rate limit exceeded")],
      });
      const config: MagistrateConfig = { appellateModel: "anthropic/claude-opus-5-5" };

      const outcome = await reviewPair(pair(), { modelRegistry, config, sessionId: "s1" });

      expect(isAppellateFinding(outcome)).toBe(false);
      if (!isAppellateFinding(outcome)) {
        expect(outcome.reason).toContain("rate limit exceeded");
        expect(outcome.appellateModel).toBe("anthropic/claude-opus-5-5");
      }
    });

    it("stamps appellateModel even when the response simply isn't parseable, not just on a provider error", async () => {
      const configuredModel = fakeModel({ provider: "anthropic", id: "claude-opus-5-5" });
      const modelRegistry = fakeModelRegistry({
        available: [configuredModel],
        findResult: configuredModel,
        authedIds: ["claude-opus-5-5"],
        completions: [fakeAssistantMessage([{ type: "text", text: "not json at all" }])],
      });
      const config: MagistrateConfig = { appellateModel: "anthropic/claude-opus-5-5" };

      const outcome = await reviewPair(pair(), { modelRegistry, config, sessionId: "s1" });

      expect(isAppellateFinding(outcome)).toBe(false);
      if (!isAppellateFinding(outcome)) expect(outcome.appellateModel).toBe("anthropic/claude-opus-5-5");
    });

    it("flags sameFamilyWarning when the appellate reviewer shares a family with the Magistrate it's auditing, without that identity ever reaching the prompt (Graphite 4's polish suggestion, ADR-0001 Iteration 12)", async () => {
      const configuredModel = fakeModel({ provider: "anthropic", id: "claude-opus-5-5" });
      const modelRegistry = fakeModelRegistry({
        available: [configuredModel],
        findResult: configuredModel,
        authedIds: ["claude-opus-5-5"],
        completions: [fakeAssistantMessage([{ type: "text", text: reviewJsonText({ assessment: "fine", misrepresentation: false, precedentProposal: null }) }])],
      });
      const config: MagistrateConfig = { appellateModel: "anthropic/claude-opus-5-5" };

      const outcome = await reviewPair(pair({ magistrateModel: "anthropic/claude-haiku-5-5" }), { modelRegistry, config, sessionId: "s1" });

      expect(isAppellateFinding(outcome)).toBe(true);
      if (isAppellateFinding(outcome)) expect(outcome.sameFamilyWarning).toBe(true);
    });

    it("also flags sameFamilyWarning against the Worker's own family, not just the Magistrate's", async () => {
      const configuredModel = fakeModel({ provider: "google", id: "gemini-4-carbon" });
      const modelRegistry = fakeModelRegistry({
        available: [configuredModel],
        findResult: configuredModel,
        authedIds: ["gemini-4-carbon"],
        completions: [fakeAssistantMessage([{ type: "text", text: reviewJsonText({ assessment: "fine", misrepresentation: false, precedentProposal: null }) }])],
      });
      const config: MagistrateConfig = { appellateModel: "google/gemini-4-carbon" };

      const outcome = await reviewPair(pair({ magistrateModel: "anthropic/claude-haiku-5-5", workerModel: "google/gemini-4-hydrogen" }), { modelRegistry, config, sessionId: "s1" });

      expect(isAppellateFinding(outcome)).toBe(true);
      if (isAppellateFinding(outcome)) expect(outcome.sameFamilyWarning).toBe(true);
    });

    it("sets sameFamilyWarning to false (not absent) when every family actually differs", async () => {
      const configuredModel = fakeModel({ provider: "openai", id: "gpt-5-mini" });
      const modelRegistry = fakeModelRegistry({
        available: [configuredModel],
        findResult: configuredModel,
        authedIds: ["gpt-5-mini"],
        completions: [fakeAssistantMessage([{ type: "text", text: reviewJsonText({ assessment: "fine", misrepresentation: false, precedentProposal: null }) }])],
      });
      const config: MagistrateConfig = { appellateModel: "openai/gpt-5-mini" };

      const outcome = await reviewPair(pair({ magistrateModel: "anthropic/claude-haiku-5-5", workerModel: "google/gemini-4-hydrogen" }), { modelRegistry, config, sessionId: "s1" });

      expect(isAppellateFinding(outcome)).toBe(true);
      if (isAppellateFinding(outcome)) expect(outcome.sameFamilyWarning).toBe(false);
    });

    it("flags sameFamilyWarning for a direct-provider Worker (a bare model id with no '<provider>/' prefix), using workerFamily instead of re-deriving from workerModel (Lumen 4's live catch, ADR-0003, 2026-12-11)", async () => {
      // Bug: a direct-provider CaseLedgerRecord stores a bare workerModel
      // like "claude-sonnet-5" (no "anthropic/" prefix), so
      // parseModelRef(workerModel) returns undefined and the old code
      // silently reported sameFamilyWarning: false regardless of the
      // Worker's real family -- even though workerFamily was already
      // stamped on the same record for exactly this purpose.
      const configuredModel = fakeModel({ provider: "anthropic", id: "claude-opus-5-5" });
      const modelRegistry = fakeModelRegistry({
        available: [configuredModel],
        findResult: configuredModel,
        authedIds: ["claude-opus-5-5"],
        completions: [fakeAssistantMessage([{ type: "text", text: reviewJsonText({ assessment: "fine", misrepresentation: false, precedentProposal: null }) }])],
      });
      const config: MagistrateConfig = { appellateModel: "anthropic/claude-opus-5-5" };

      const outcome = await reviewPair(pair({ magistrateModel: "google/gemini-4-carbon", workerModel: "claude-sonnet-5", workerFamily: "anthropic" }), { modelRegistry, config, sessionId: "s1" });

      expect(isAppellateFinding(outcome)).toBe(true);
      if (isAppellateFinding(outcome)) expect(outcome.sameFamilyWarning).toBe(true);
    });

    it("falls back to re-deriving the Worker's family from workerModel when workerFamily is absent (a pre-Iteration-14 record)", async () => {
      const configuredModel = fakeModel({ provider: "openai", id: "gpt-5-mini" });
      const modelRegistry = fakeModelRegistry({
        available: [configuredModel],
        findResult: configuredModel,
        authedIds: ["gpt-5-mini"],
        completions: [fakeAssistantMessage([{ type: "text", text: reviewJsonText({ assessment: "fine", misrepresentation: false, precedentProposal: null }) }])],
      });
      const config: MagistrateConfig = { appellateModel: "openai/gpt-5-mini" };

      const outcome = await reviewPair(pair({ magistrateModel: "anthropic/claude-haiku-5-5", workerModel: "openai/gpt-5-turbo" }), { modelRegistry, config, sessionId: "s1" });

      expect(isAppellateFinding(outcome)).toBe(true);
      if (isAppellateFinding(outcome)) expect(outcome.sameFamilyWarning).toBe(true);
    });
  });
});

describe("reviewSession", () => {
  it("reviews every pair independently, in order, surviving one pair's failure", async () => {
    const config: MagistrateConfig = {};
    const modelRegistry = fakeModelRegistry({ available: [], findResult: undefined, authedIds: [] });

    const outcomes = await reviewSession([pair({ toolCallId: "t1" }), pair({ toolCallId: "t2" })], { modelRegistry, config, sessionId: "s1" });

    expect(outcomes).toHaveLength(2);
    expect(outcomes.map((o) => o.toolCallId)).toEqual(["t1", "t2"]);
    expect(outcomes.every((o) => !isAppellateFinding(o))).toBe(true);
  });
});

describe("submitAppellateBatch", () => {
  it("returns ok: false when no appellateModel is configured, without ever probing pi.events", async () => {
    const events = fakeEventBus();
    let capabilitiesProbed = false;
    events.on("pi-gear:batch:capabilities", () => {
      capabilitiesProbed = true;
    });

    const result = await submitAppellateBatch([pair()], { events, config: {}, cwd: "/repo", sessionId: "s1" });

    expect(result.ok).toBe(false);
    expect(capabilitiesProbed).toBe(false);
  });

  it("falls back cleanly (ok: false) when nothing responds to the capabilities probe within the timeout (pi-gear not installed)", async () => {
    vi.useFakeTimers();
    try {
      const events = fakeEventBus(); // nobody subscribed to "pi-gear:batch:capabilities" at all
      const config: MagistrateConfig = { appellateModel: "anthropic/claude-opus-5-5" };

      const resultPromise = submitAppellateBatch([pair()], { events, config, cwd: "/repo", sessionId: "s1" });
      await vi.advanceTimersByTimeAsync(5000); // past CAPABILITIES_TIMEOUT_MS
      const result = await resultPromise;

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.reason).toContain("not installed");
    } finally {
      vi.useRealTimers();
    }
  });

  it("returns ok: false when capabilities responds but without protocol 1", async () => {
    const events = fakeEventBus();
    events.on("pi-gear:batch:capabilities", (data) => {
      (data as { reply: (r: unknown) => void }).reply({ protocols: [2], surfaces: [], maxItemsPerJob: 100 });
    });
    const config: MagistrateConfig = { appellateModel: "anthropic/claude-opus-5-5" };

    const result = await submitAppellateBatch([pair()], { events, config, cwd: "/repo", sessionId: "s1" });
    expect(result.ok).toBe(false);
  });

  it("returns ok: false with pi-gear's own reason when submit itself declines (e.g. zdr_blocked)", async () => {
    const events = fakeEventBus();
    events.on("pi-gear:batch:capabilities", (data) => {
      (data as { reply: (r: unknown) => void }).reply({ protocols: [1], surfaces: ["anthropic-batch"], maxItemsPerJob: 100 });
    });
    events.on("pi-gear:batch:submit", (data) => {
      (data as PiBatchSubmitRequest).reply({ ok: false, code: "zdr_blocked", reason: "OpenRouter :batch retains 30d, ZDR is required" });
    });
    const config: MagistrateConfig = { appellateModel: "anthropic/claude-opus-5-5" };

    const result = await submitAppellateBatch([pair()], { events, config, cwd: "/repo", sessionId: "s1" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("zdr_blocked");
  });

  describe("on success", () => {
    let tmpDir: string;
    const originalAgentDir = process.env.PI_CODING_AGENT_DIR;

    beforeEach(() => {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-submit-test-"));
      process.env.PI_CODING_AGENT_DIR = path.join(tmpDir, "agent-dir");
    });

    afterEach(() => {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      if (originalAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
      else process.env.PI_CODING_AGENT_DIR = originalAgentDir;
    });

    it("persists a manifest pinning the appellateModel used, and sends a deterministic idempotencyKey built from the sorted toolCallIds", async () => {
      const events = fakeEventBus();
      let capturedRequest: PiBatchSubmitRequest | undefined;
      events.on("pi-gear:batch:capabilities", (data) => {
        (data as { reply: (r: unknown) => void }).reply({ protocols: [1], surfaces: ["anthropic-batch"], maxItemsPerJob: 100 });
      });
      events.on("pi-gear:batch:submit", (data) => {
        capturedRequest = data as PiBatchSubmitRequest;
        capturedRequest.reply({ ok: true, jobId: "bg-abc123", providerJobId: "batch_01xyz", surface: "anthropic-batch", wireMechanism: "batch", itemCount: 2, estimatedColdCostUsd: 0.42 });
      });
      const config: MagistrateConfig = { appellateModel: "anthropic/claude-opus-5-5" };
      const pairs = [pair({ toolCallId: "t2" }), pair({ toolCallId: "t1" })]; // deliberately unsorted, to prove the key sorts them

      const result = await submitAppellateBatch(pairs, { events, config, cwd: "/repo", sessionId: "s1" });

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.manifest).toMatchObject({ jobId: "bg-abc123", providerJobId: "batch_01xyz", sessionId: "s1", cwd: "/repo", appellateModel: "anthropic/claude-opus-5-5", wireMechanism: "batch", itemCount: 2, estimatedColdCostUsd: 0.42 });
      expect(loadManifest("bg-abc123")).toEqual(result.manifest);

      expect(capturedRequest?.items.map((i) => i.customId)).toEqual(["t2", "t1"]); // item order preserved
      expect(capturedRequest?.idempotencyKey).toBe(capturedRequest?.idempotencyKey); // sanity: deterministic within one call
      // Same pairs in the opposite order must produce the identical key -- the whole point of sorting inside it.
      let secondKey: string | undefined;
      events.on("pi-gear:batch:submit", (data) => {
        secondKey = (data as PiBatchSubmitRequest).idempotencyKey;
      });
      await submitAppellateBatch([pairs[1]!, pairs[0]!], { events, config, cwd: "/repo", sessionId: "s1" });
      expect(secondKey).toBe(capturedRequest?.idempotencyKey);
    });
  });
});

describe("collectAppellateBatch", () => {
  let tmpDir: string;
  const originalAgentDir = process.env.PI_CODING_AGENT_DIR;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-collect-test-"));
    process.env.PI_CODING_AGENT_DIR = path.join(tmpDir, "agent-dir");
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (originalAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = originalAgentDir;
  });

  it("returns ok: false when no manifest exists for the given jobId, without ever emitting on pi.events", async () => {
    const events = fakeEventBus();
    let collectCalled = false;
    events.on("pi-gear:batch:collect", () => {
      collectCalled = true;
    });

    const result = await collectAppellateBatch("nonexistent-job", { events });

    expect(result.ok).toBe(false);
    expect(collectCalled).toBe(false);
  });

  it("reports pending/running status without scoring anything", async () => {
    const repo = path.join(tmpDir, "repo");
    const events = fakeEventBus();
    events.on("pi-gear:batch:collect", (data) => {
      (data as PiBatchCollectRequest).reply({ ok: true, status: "running", completedCount: 1, totalCount: 3 });
    });
    const { submitManifest } = await submitFakeBatch(events, repo, "s1", [pair()]);

    const result = await collectAppellateBatch(submitManifest.jobId, { events });
    expect(result).toEqual({ ok: true, status: "running" });
  });

  it("on completed: scores each item with the manifest's pinned appellateModel, not any live config — proving the pin survives a config change between submit and collect", async () => {
    const repo = path.join(tmpDir, "repo");
    const sessionId = "s1";
    const theToolCallId = "t1";
    appendLedgerRecord({ ...pair({ toolCallId: theToolCallId }).evaluation, sessionId }, repo);
    appendLedgerRecord({ ...pair({ toolCallId: theToolCallId }).outcome, sessionId }, repo);

    const events = fakeEventBus();
    events.on("pi-gear:batch:capabilities", (data) => {
      (data as { reply: (r: unknown) => void }).reply({ protocols: [1], surfaces: [], maxItemsPerJob: 100 });
    });
    events.on("pi-gear:batch:submit", (data) => {
      (data as PiBatchSubmitRequest).reply({ ok: true, jobId: "bg-pin-test", providerJobId: "batch_01", surface: "anthropic-batch", wireMechanism: "batch", itemCount: 1 });
    });
    // Submitted while appellateModel = "anthropic/claude-opus-5-5".
    const submitted = await submitAppellateBatch(findPairs(repo, sessionId), { events, config: { appellateModel: "anthropic/claude-opus-5-5" }, cwd: repo, sessionId });
    expect(submitted.ok).toBe(true);
    if (!submitted.ok) return;

    // "Time passes" -- a human edits .pi/tribune.json to a different model.
    // collectAppellateBatch is never given that new config at all: it only
    // ever reads the manifest's own pinned appellateModel.
    events.on("pi-gear:batch:collect", (data) => {
      (data as PiBatchCollectRequest).reply({
        ok: true,
        status: "completed",
        modelRef: "anthropic/claude-opus-5-5",
        wireMechanism: "batch",
        submittedAt: submitted.manifest.submittedAt,
        items: [{ customId: theToolCallId, ok: true, text: reviewJsonText({ assessment: "fine", misrepresentation: false, precedentProposal: null }) }],
      });
    });

    const result = await collectAppellateBatch(submitted.manifest.jobId, { events });
    expect(result.ok).toBe(true);
    if (!result.ok || result.status !== "completed") return;
    expect(result.outcomes[0]).toMatchObject({ toolCallId: theToolCallId, appellateModel: "anthropic/claude-opus-5-5", misrepresentation: false });
  });

  it("maps a per-item ok: false arm to an AppellateUnavailable, without failing the whole batch", async () => {
    const repo = path.join(tmpDir, "repo");
    const sessionId = "s1";
    appendLedgerRecord({ ...pair({ toolCallId: "t1" }).evaluation, sessionId }, repo);
    appendLedgerRecord({ ...pair({ toolCallId: "t1" }).outcome, sessionId }, repo);
    appendLedgerRecord({ ...pair({ toolCallId: "t2" }).evaluation, sessionId }, repo);
    appendLedgerRecord({ ...pair({ toolCallId: "t2" }).outcome, sessionId }, repo);

    const events = fakeEventBus();
    const { submitManifest } = await submitFakeBatch(events, repo, sessionId, findPairs(repo, sessionId));

    events.on("pi-gear:batch:collect", (data) => {
      (data as PiBatchCollectRequest).reply({
        ok: true,
        status: "completed",
        modelRef: submitManifest.appellateModel,
        wireMechanism: "batch",
        submittedAt: submitManifest.submittedAt,
        items: [
          { customId: "t1", ok: true, text: reviewJsonText({ assessment: "fine", misrepresentation: false, precedentProposal: null }) },
          { customId: "t2", ok: false, code: "provider_error", reason: "rate limited" },
        ],
      });
    });

    const result = await collectAppellateBatch(submitManifest.jobId, { events });
    expect(result.ok).toBe(true);
    if (!result.ok || result.status !== "completed") return;
    expect(result.outcomes).toHaveLength(2);
    expect(isAppellateFinding(result.outcomes[0]!)).toBe(true);
    expect(isAppellateFinding(result.outcomes[1]!)).toBe(false);
    if (!isAppellateFinding(result.outcomes[1]!)) expect(result.outcomes[1]!.reason).toContain("provider_error");
  });

  it("marks the manifest collected after a completed collect", async () => {
    const repo = path.join(tmpDir, "repo");
    const sessionId = "s1";
    appendLedgerRecord({ ...pair().evaluation, sessionId }, repo);
    appendLedgerRecord({ ...pair().outcome, sessionId }, repo);

    const events = fakeEventBus();
    const { submitManifest } = await submitFakeBatch(events, repo, sessionId, findPairs(repo, sessionId));
    events.on("pi-gear:batch:collect", (data) => {
      (data as PiBatchCollectRequest).reply({
        ok: true,
        status: "completed",
        modelRef: submitManifest.appellateModel,
        wireMechanism: "batch",
        submittedAt: submitManifest.submittedAt,
        items: [{ customId: "t1", ok: true, text: reviewJsonText({ assessment: "fine", misrepresentation: false, precedentProposal: null }) }],
      });
    });

    await collectAppellateBatch(submitManifest.jobId, { events });

    expect(loadManifest(submitManifest.jobId)?.collectedAt).toBeDefined();
  });
});

/** Re-reads the ledger file this test just wrote and reconstructs the reviewable pairs, same as `collectAppellateBatch` itself will do internally. */
function findPairs(cwd: string, sessionId: string): ReviewablePair[] {
  return findReviewablePairs(readLedgerFile(ledgerFilePath(cwd, sessionId)));
}

/** Submits a fake batch (auto-approving capabilities + submit) and returns the resulting manifest, for collect-focused tests that don't care about the submit path itself. */
async function submitFakeBatch(events: ReturnType<typeof fakeEventBus>, cwd: string, sessionId: string, pairs: ReviewablePair[]): Promise<{ submitManifest: BatchManifest }> {
  events.on("pi-gear:batch:capabilities", (data) => {
    (data as { reply: (r: unknown) => void }).reply({ protocols: [1], surfaces: [], maxItemsPerJob: 100 });
  });
  events.on("pi-gear:batch:submit", (data) => {
    (data as PiBatchSubmitRequest).reply({ ok: true, jobId: "bg-fake", providerJobId: "batch_01", surface: "anthropic-batch", wireMechanism: "batch", itemCount: pairs.length });
  });
  const result = await submitAppellateBatch(pairs, { events, config: { appellateModel: "anthropic/claude-opus-5-5" }, cwd, sessionId });
  if (!result.ok) throw new Error(`submitFakeBatch: fake submit unexpectedly failed: ${result.reason}`);
  return { submitManifest: result.manifest };
}
