import { describe, expect, it } from "vitest";
import { reviewPair, reviewSession } from "../../src/appellate/engine.ts";
import type { ReviewablePair } from "../../src/appellate/pairing.ts";
import { isAppellateFinding } from "../../src/appellate/types.ts";
import type { MagistrateConfig } from "../../src/magistrate/config.ts";
import { fakeAssistantMessage, fakeModel, fakeModelRegistry } from "../magistrate/fixtures.ts";

function reviewJsonText(review: { assessment: string; misrepresentation: boolean; precedentProposal?: { type: "tightening" | "loosening"; question: string; rationale: string } | null }): string {
  return `\`\`\`json\n${JSON.stringify(review)}\n\`\`\``;
}

function pair(overrides: { toolCallId?: string; magistrateVerdict?: "allow" | "inquire" | "escalate"; isError?: boolean } = {}): ReviewablePair {
  const toolCallId = overrides.toolCallId ?? "t1";
  return {
    evaluation: {
      id: "vigil-eval",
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
      magistrateModel: "anthropic/claude-haiku-5-5",
    },
    outcome: {
      kind: "post_execution_outcome",
      id: "vigil-outcome",
      timestamp: "2026-12-07T12:00:01.000Z",
      sessionId: "s1",
      toolCallId,
      tool: "bash",
      isError: overrides.isError ?? false,
    },
  };
}

describe("reviewPair", () => {
  it("is unavailable when no vigil.appellateModel is configured — there is no safe cost-based auto-select for a frontier reviewer", async () => {
    const modelRegistry = fakeModelRegistry({ available: [fakeModel({ provider: "anthropic", id: "claude-opus-5-5" })], findResult: undefined, authedIds: [] });
    const config: MagistrateConfig = {};

    const outcome = await reviewPair(pair(), { modelRegistry, config, sessionId: "s1" });

    expect(isAppellateFinding(outcome)).toBe(false);
    if (!isAppellateFinding(outcome)) {
      expect(outcome.reason).toContain("no vigil.appellateModel configured");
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
