import { describe, expect, it } from "vitest";
import { familyOf, selectBenchModel } from "../../src/magistrate/bench.ts";
import { fakeModel, fakeModelRegistry } from "./fixtures.ts";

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
});

describe("selectBenchModel", () => {
  it("uses the explicitly configured model when it exists and has auth", () => {
    const configured = fakeModel({ provider: "anthropic", id: "claude-haiku-5-5", costInput: 1 });
    const registry = fakeModelRegistry({ available: [configured], findResult: configured, authedIds: ["claude-haiku-5-5"] });

    const selection = selectBenchModel(registry, undefined, "anthropic/claude-haiku-5-5");
    expect(selection?.model.id).toBe("claude-haiku-5-5");
    expect(selection?.reason).toContain("configured explicitly");
  });

  it("falls through to auto-selection when the configured ref has no usable auth", () => {
    const configured = fakeModel({ provider: "anthropic", id: "claude-opus-5-5", costInput: 20 });
    const fallback = fakeModel({ provider: "google", id: "gemini-flash", costInput: 0.5 });
    const registry = fakeModelRegistry({ available: [fallback], findResult: configured, authedIds: [] });

    const selection = selectBenchModel(registry, undefined, "anthropic/claude-opus-5-5");
    expect(selection?.model.id).toBe("gemini-flash");
  });

  it("returns undefined when no model is available at all", () => {
    const registry = fakeModelRegistry({ available: [], findResult: undefined, authedIds: [] });
    expect(selectBenchModel(registry, undefined, undefined)).toBeUndefined();
  });

  it("prefers a cross-family candidate over a same-family one", () => {
    const sameFamily = fakeModel({ provider: "anthropic", id: "claude-sonnet-5-5", costInput: 2 });
    const crossFamily = fakeModel({ provider: "google", id: "gemini-pro", costInput: 5 });
    const worker = fakeModel({ provider: "anthropic", id: "claude-opus-5-5" });
    const registry = fakeModelRegistry({ available: [sameFamily, crossFamily], findResult: undefined, authedIds: [] });

    const selection = selectBenchModel(registry, worker, undefined);
    expect(selection?.model.id).toBe("gemini-pro");
    expect(selection?.reason).toContain("cross-family");
  });

  it("prefers a small/cheap well-known candidate (haiku/flash/mini/...) within the cross-family pool", () => {
    const expensiveButCheaper = fakeModel({ provider: "google", id: "gemini-pro", costInput: 1 });
    const smallKnown = fakeModel({ provider: "google", id: "gemini-flash", costInput: 3 });
    const worker = fakeModel({ provider: "anthropic", id: "claude-opus-5-5" });
    const registry = fakeModelRegistry({ available: [expensiveButCheaper, smallKnown], findResult: undefined, authedIds: [] });

    // gemini-flash costs more than gemini-pro here, but it's in the
    // preferred-name pool, so it should still win over the cheaper-but-
    // unrecognized candidate.
    const selection = selectBenchModel(registry, worker, undefined);
    expect(selection?.model.id).toBe("gemini-flash");
  });

  it("falls back to a same-family candidate when no cross-family model is available", () => {
    const onlyCandidate = fakeModel({ provider: "anthropic", id: "claude-haiku-5-5", costInput: 1 });
    const worker = fakeModel({ provider: "anthropic", id: "claude-opus-5-5" });
    const registry = fakeModelRegistry({ available: [onlyCandidate], findResult: undefined, authedIds: [] });

    const selection = selectBenchModel(registry, worker, undefined);
    expect(selection?.model.id).toBe("claude-haiku-5-5");
    expect(selection?.reason).toContain("same-family fallback");
  });
});
