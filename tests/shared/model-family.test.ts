import { describe, expect, it } from "vitest";
import { familyOf, isBatchOrNonChatVariant, isFreeOrZeroCost, parseModelRef } from "../../src/shared/model-family.ts";
import { fakeModel } from "../magistrate/fixtures.ts";

describe("familyOf", () => {
  it("uses the provider itself for a known single-vendor provider", () => {
    expect(familyOf(fakeModel({ provider: "anthropic", id: "claude-haiku-5-5" }))).toBe("anthropic");
  });

  it("maps google-vertex onto the same family as google", () => {
    expect(familyOf(fakeModel({ provider: "google-vertex", id: "gemini-4-carbon" }))).toBe("google");
  });

  it("reads a gateway-routed model's family from the model id's first segment, not the gateway provider", () => {
    // Matches CLAUDE.md's own recorded model id for Graphite 4:
    // "openrouter/google/gemini-4-carbon" — provider "openrouter", id
    // "google/gemini-4-carbon".
    expect(familyOf(fakeModel({ provider: "openrouter", id: "google/gemini-4-carbon" }))).toBe("google");
    expect(familyOf(fakeModel({ provider: "openrouter", id: "anthropic/claude-haiku-5-5" }))).toBe("anthropic");
  });

  it("falls back to the provider id itself for an unrecognized provider", () => {
    expect(familyOf(fakeModel({ provider: "some-new-provider", id: "whatever" }))).toBe("some-new-provider");
  });

  describe("Regression tests", () => {
    it("strips a leading ~ from an OpenRouter always-latest alias id (Lumen 4's live catch, ADR-0003, 2026-12-11)", () => {
      // Verified directly against this package's bundled
      // providers/data/openrouter.json: "~anthropic/claude-haiku-latest",
      // "~google/gemini-hydrogen-latest", etc. Without stripping the "~",
      // familyOf returned "~anthropic" instead of "anthropic", missing
      // TRUSTED_JUDICIAL_FAMILIES and every cross-family equality check
      // for any alias id.
      expect(familyOf(fakeModel({ provider: "openrouter", id: "~anthropic/claude-haiku-latest" }))).toBe("anthropic");
      expect(familyOf(fakeModel({ provider: "openrouter", id: "~google/gemini-hydrogen-latest" }))).toBe("google");
    });
  });
});

describe("isFreeOrZeroCost", () => {
  it("flags a :free-suffixed id regardless of its reported cost", () => {
    expect(isFreeOrZeroCost(fakeModel({ provider: "openrouter", id: "some-vendor/model:free", costInput: 1 }))).toBe(true);
  });

  it("flags a $0-input-cost model even without a :free suffix", () => {
    expect(isFreeOrZeroCost(fakeModel({ provider: "openrouter", id: "some-vendor/model", costInput: 0 }))).toBe(true);
  });

  it("does not flag an ordinary paid model", () => {
    expect(isFreeOrZeroCost(fakeModel({ provider: "anthropic", id: "claude-haiku-5-5", costInput: 1 }))).toBe(false);
  });
});

describe("isBatchOrNonChatVariant", () => {
  it("flags a :batch-suffixed id", () => {
    expect(isBatchOrNonChatVariant(fakeModel({ provider: "openrouter", id: "anthropic/claude-haiku-5.5:batch" }))).toBe(true);
  });

  it("flags a non-chat id segment (audio/realtime/tts/transcribe/embedding)", () => {
    expect(isBatchOrNonChatVariant(fakeModel({ provider: "openrouter", id: "openai/gpt-audio-mini" }))).toBe(true);
  });

  it("does not flag an ordinary synchronous chat model", () => {
    expect(isBatchOrNonChatVariant(fakeModel({ provider: "openrouter", id: "anthropic/claude-haiku-5.5" }))).toBe(false);
  });

  it("does not false-positive on a model id that merely contains a non-chat word as a substring, not a whole segment", () => {
    // "embedding" must match as its own delimited segment, not as a raw
    // substring -- same discipline idSegments already applies elsewhere
    // (e.g. "mini" vs. "gemini").
    expect(isBatchOrNonChatVariant(fakeModel({ provider: "openrouter", id: "some-vendor/notembeddingatall" }))).toBe(false);
  });
});

describe("parseModelRef", () => {
  it("splits a <provider>/<model-id> ref on the first slash", () => {
    expect(parseModelRef("anthropic/claude-haiku-5-5")).toEqual({ provider: "anthropic", modelId: "claude-haiku-5-5" });
  });

  it("keeps every slash after the first as part of the model id (gateway-routed refs)", () => {
    expect(parseModelRef("openrouter/google/gemini-4-carbon")).toEqual({ provider: "openrouter", modelId: "google/gemini-4-carbon" });
  });

  it("returns undefined for a ref with no slash at all", () => {
    expect(parseModelRef("claude-haiku-5-5")).toBeUndefined();
  });

  it("returns undefined for a ref that's only a provider with a trailing slash", () => {
    expect(parseModelRef("anthropic/")).toBeUndefined();
  });
});
