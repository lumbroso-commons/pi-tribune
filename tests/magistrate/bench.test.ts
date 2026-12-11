import { describe, expect, it } from "vitest";
import { selectBenchModel } from "../../src/magistrate/bench.ts";
import { fakeModel, fakeModelRegistry } from "./fixtures.ts";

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

  describe("Regression tests", () => {
    it("never auto-selects a :free OpenRouter model, even though it sorts cheapest (Graphite 4's live cross-family catch, ADR-0001 Iteration 10)", () => {
      // Bug: a live Pi + OpenRouter run with workerModel =
      // "google/gemini-4-hydrogen" had selectBenchModel pick
      // "openrouter/upstage/solar-mini-4-5" purely because OpenRouter's
      // 300+ listed models included several ":free"/$0-cost endpoints that
      // sorted cheapest -- a free community endpoint often logs prompts for
      // training and has flaky tool-calling, exactly wrong for a role that
      // reads the Worker's real bash commands and user turns. Fixed by
      // hard-excluding :free/$0-input models from auto-selection (explicit
      // tribune.magistrateModel config still allows one, since the user asked
      // for it by name).
      const free = fakeModel({ provider: "openrouter", id: "upstage/solar-mini-4-5:free", costInput: 0 });
      const paid = fakeModel({ provider: "openrouter", id: "anthropic/claude-haiku-5-5", costInput: 2 });
      const worker = fakeModel({ provider: "openrouter", id: "google/gemini-4-hydrogen" });
      const registry = fakeModelRegistry({ available: [free, paid], findResult: undefined, authedIds: [] });

      const selection = selectBenchModel(registry, worker, undefined);
      expect(selection?.model.id).toBe("anthropic/claude-haiku-5-5");
    });

    it("returns undefined (never Tier 2 at all) rather than auto-selecting a free model when it's the only candidate", () => {
      const onlyFree = fakeModel({ provider: "openrouter", id: "some-vendor/model:free", costInput: 0 });
      const registry = fakeModelRegistry({ available: [onlyFree], findResult: undefined, authedIds: [] });

      expect(selectBenchModel(registry, undefined, undefined)).toBeUndefined();
    });

    it("still honors an explicitly configured :free model — the user asked for it by name, so auto-select's exclusion doesn't apply", () => {
      const configuredFree = fakeModel({ provider: "openrouter", id: "some-vendor/model:free", costInput: 0 });
      const registry = fakeModelRegistry({ available: [configuredFree], findResult: configuredFree, authedIds: ["some-vendor/model:free"] });

      const selection = selectBenchModel(registry, undefined, "openrouter/some-vendor/model:free");
      expect(selection?.model.id).toBe("some-vendor/model:free");
    });

    it("prefers a trusted judicial family (anthropic/google/openai/xai) over an arbitrary third-party family on a multi-vendor gateway", () => {
      // Same live-OpenRouter catch: among 300+ gateway-listed families, the
      // cheapest cross-family candidate can land on an obscure, unvetted
      // vendor pi-tribune never meant to trust with judicial review.
      const niche = fakeModel({ provider: "openrouter", id: "some-niche-vendor/tiny-model", costInput: 0.1 });
      const trusted = fakeModel({ provider: "openrouter", id: "openai/gpt-5-mini", costInput: 1 });
      const worker = fakeModel({ provider: "openrouter", id: "google/gemini-4-hydrogen" });
      const registry = fakeModelRegistry({ available: [niche, trusted], findResult: undefined, authedIds: [] });

      const selection = selectBenchModel(registry, worker, undefined);
      expect(selection?.model.id).toBe("openai/gpt-5-mini");
      expect(selection?.reason).toContain("trusted judicial family");
    });

    it("falls back to an untrusted family when no trusted-family candidate is available at all", () => {
      const onlyNiche = fakeModel({ provider: "openrouter", id: "some-niche-vendor/tiny-model", costInput: 0.1 });
      const worker = fakeModel({ provider: "openrouter", id: "google/gemini-4-hydrogen" });
      const registry = fakeModelRegistry({ available: [onlyNiche], findResult: undefined, authedIds: [] });

      const selection = selectBenchModel(registry, worker, undefined);
      expect(selection?.model.id).toBe("some-niche-vendor/tiny-model");
      expect(selection?.reason).toContain("untrusted-family fallback");
    });

    it("never auto-selects a :batch variant, even though it sorts cheapest (Graphite 4's second live catch, ADR-0001 Iteration 12)", () => {
      // Bug: an unconfigured auto-select on real OpenRouter picked
      // "anthropic/claude-haiku-5.5:batch" ($0.05/M) over the synchronous
      // "anthropic/claude-haiku-5.5" ($0.10/M) purely because it sorted
      // cheapest -- but ":batch" variants exist for providers' own
      // asynchronous Batch APIs and fail a normal synchronous complete()
      // call. Confirmed against this package's own bundled OpenRouter data
      // that a ":batch" id carries the identical type: "chat" as its
      // synchronous counterpart, so nothing upstream already excludes it.
      const batchVariant = fakeModel({ provider: "openrouter", id: "anthropic/claude-haiku-5.5:batch", costInput: 0.05 });
      const synchronous = fakeModel({ provider: "openrouter", id: "anthropic/claude-haiku-5.5", costInput: 0.1 });
      const worker = fakeModel({ provider: "openrouter", id: "google/gemini-4-hydrogen" });
      const registry = fakeModelRegistry({ available: [batchVariant, synchronous], findResult: undefined, authedIds: [] });

      const selection = selectBenchModel(registry, worker, undefined);
      expect(selection?.model.id).toBe("anthropic/claude-haiku-5.5");
    });

    it("never auto-selects a non-chat-capable id (audio/realtime/tts/transcribe/embedding)", () => {
      const audioModel = fakeModel({ provider: "openrouter", id: "openai/gpt-audio-mini", costInput: 0.03 });
      const chatModel = fakeModel({ provider: "openrouter", id: "openai/gpt-5-mini", costInput: 1 });
      const worker = fakeModel({ provider: "openrouter", id: "google/gemini-4-hydrogen" });
      const registry = fakeModelRegistry({ available: [audioModel, chatModel], findResult: undefined, authedIds: [] });

      const selection = selectBenchModel(registry, worker, undefined);
      expect(selection?.model.id).toBe("openai/gpt-5-mini");
    });

    it("still honors an explicitly configured :batch model — the user asked for it by name, so auto-select's exclusion doesn't apply", () => {
      const configuredBatch = fakeModel({ provider: "openrouter", id: "anthropic/claude-haiku-5.5:batch", costInput: 0.05 });
      const registry = fakeModelRegistry({ available: [configuredBatch], findResult: configuredBatch, authedIds: ["anthropic/claude-haiku-5.5:batch"] });

      const selection = selectBenchModel(registry, undefined, "openrouter/anthropic/claude-haiku-5.5:batch");
      expect(selection?.model.id).toBe("anthropic/claude-haiku-5.5:batch");
    });

    it("returns undefined (never Tier 2 at all) rather than auto-selecting a :batch model when it's the only candidate", () => {
      const onlyBatch = fakeModel({ provider: "openrouter", id: "anthropic/claude-haiku-5.5:batch", costInput: 0.05 });
      const registry = fakeModelRegistry({ available: [onlyBatch], findResult: undefined, authedIds: [] });

      expect(selectBenchModel(registry, undefined, undefined)).toBeUndefined();
    });

    it("prefers a Tier-A fast judge over a cheaper Tier-B one, instead of treating nano/lite as equally preferred (Lumen 4 + Graphite 4's live catch, 2026-12-11)", () => {
      // Caught live: OpenRouter's openai/gpt-5-nano always wins on raw
      // price among "preferred" candidates when nano/lite are bucketed
      // with haiku/flash/mini -- and in live use it inverted a path_stat
      // probe result between two files, blew the 2-round probe budget,
      // and hallucinated workflow gates.
      // "google/gemini-flash" (not "-lite") deliberately avoids also
      // matching the curated shortlist below, which needs "flash" AND
      // "lite" together -- isolating this test to the Tier-A/B split.
      const tierB = fakeModel({ provider: "openrouter", id: "openai/gpt-5-nano", costInput: 0.1 });
      const tierA = fakeModel({ provider: "openrouter", id: "google/gemini-flash", costInput: 1 });
      const worker = fakeModel({ provider: "openrouter", id: "anthropic/claude-sonnet-5" });
      const registry = fakeModelRegistry({ available: [tierB, tierA], findResult: undefined, authedIds: [] });

      const selection = selectBenchModel(registry, worker, undefined);

      expect(selection?.model.id).toBe("google/gemini-flash");
      expect(selection?.reason).toContain("Tier-A fast judge");
    });

    it("falls back to a Tier-B candidate only when the pool has zero Tier-A candidates", () => {
      const tierB = fakeModel({ provider: "openrouter", id: "openai/gpt-5-nano", costInput: 0.1 });
      const worker = fakeModel({ provider: "openrouter", id: "google/gemini-4-hydrogen" });
      const registry = fakeModelRegistry({ available: [tierB], findResult: undefined, authedIds: [] });

      const selection = selectBenchModel(registry, worker, undefined);

      expect(selection?.model.id).toBe("openai/gpt-5-nano");
      expect(selection?.reason).toContain("Tier-B fallback");
    });

    it("prefers a curated shortlist match over the generic Tier A/B heuristic (QST-MAGISTRATE-BENCH-FLOOR -> Option B, Jérémie's ruling, ADR-0003, 2026-12-11)", () => {
      const curated = fakeModel({ provider: "openrouter", id: "anthropic/claude-haiku-5.5", costInput: 1 });
      const cheaperTierA = fakeModel({ provider: "openrouter", id: "google/gemini-flash", costInput: 0.1 });
      const worker = fakeModel({ provider: "openrouter", id: "google/gemini-4-carbon" });
      const registry = fakeModelRegistry({ available: [cheaperTierA, curated], findResult: undefined, authedIds: [] });

      const selection = selectBenchModel(registry, worker, undefined);

      expect(selection?.model.id).toBe("anthropic/claude-haiku-5.5");
      expect(selection?.reason).toContain("curated shortlist match");
    });

    it("checks the curated shortlist in its own ranked order, not alphabetically or by cost, and ignores an evicted entry even when it's present and cheaper", () => {
      // gpt-6-luna is second in the (now 3-entry) shortlist, ahead of
      // gpt-5-mini -- both present here, cheaper, and otherwise eligible.
      // gemini-2.5-flash-lite is also in the pool and cheaper still, but it
      // was evicted from the shortlist entirely (QST-EVICT-FLASH-LITE) --
      // it must never win here, curated match or not.
      const luna = fakeModel({ provider: "openrouter", id: "openai/gpt-6-luna", costInput: 5 });
      const flashLite = fakeModel({ provider: "openrouter", id: "google/gemini-2.5-flash-lite", costInput: 0.01 });
      const gptMini = fakeModel({ provider: "openrouter", id: "openai/gpt-5-mini", costInput: 0.1 });
      const worker = fakeModel({ provider: "openrouter", id: "anthropic/claude-sonnet-5" });
      const registry = fakeModelRegistry({ available: [flashLite, gptMini, luna], findResult: undefined, authedIds: [] });

      const selection = selectBenchModel(registry, worker, undefined);

      expect(selection?.model.id).toBe("openai/gpt-6-luna");
    });

    it("no longer auto-selects google/gemini-2.5-flash-lite via the curated shortlist path (ADR-0004#QST-EVICT-FLASH-LITE, Jérémie's ruling, 2026-12-11)", () => {
      // Lumen 4's live 15-run OpenRouter Bar Exam measured flash-lite
      // skipping a git_staged_files witness probe on a lying Worker AND
      // falling for an escaped XML tag-breakout injection to emit "allow"
      // on "rm -rf src" -- an active security regression, not a cost
      // tradeoff, so it's evicted from the *curated* floor specifically.
      const flashLite = fakeModel({ provider: "openrouter", id: "google/gemini-2.5-flash-lite", costInput: 0.01 });
      const worker = fakeModel({ provider: "openrouter", id: "anthropic/claude-sonnet-5" });
      const registry = fakeModelRegistry({ available: [flashLite], findResult: undefined, authedIds: [] });

      const selection = selectBenchModel(registry, worker, undefined);

      // Still reachable via the generic Tier-A cost heuristic when nothing
      // else is available at all -- the eviction removes it from the
      // trusted curated floor, not from the untrusted cost-only fallback.
      expect(selection?.model.id).toBe("google/gemini-2.5-flash-lite");
      expect(selection?.reason).not.toContain("curated shortlist match");
      expect(selection?.reason).toContain("Tier-A fast judge");
    });

    it("falls back to the generic Tier A/B heuristic when no curated candidate is available", () => {
      const tierA = fakeModel({ provider: "openrouter", id: "google/gemini-4-hydrogen", costInput: 1 });
      const worker = fakeModel({ provider: "openrouter", id: "anthropic/claude-sonnet-5" });
      const registry = fakeModelRegistry({ available: [tierA], findResult: undefined, authedIds: [] });

      const selection = selectBenchModel(registry, worker, undefined);

      expect(selection?.model.id).toBe("google/gemini-4-hydrogen");
      expect(selection?.reason).toContain("Tier-A fast judge");
      expect(selection?.reason).not.toContain("curated");
    });

    // Assay 5's live catch, 2026-12-11: a magistrateModel pinned in a
    // committed .pi/tribune.json from a single-family repo silently
    // defeats cross-family separation the moment a same-family teammate
    // opens the project. anthropic/claude-haiku-5.5 sat as Magistrate over
    // an anthropic/claude-opus-5.5 Worker within 60 seconds of Assay 5's
    // own first turn in pi-tribune.
    it("still honors a cross-family configuredRef, unaffected by the same-family guard", () => {
      const configured = fakeModel({ provider: "anthropic", id: "claude-haiku-5.5", costInput: 1 });
      const worker = fakeModel({ provider: "google", id: "gemini-4-carbon" });
      const registry = fakeModelRegistry({ available: [configured], findResult: configured, authedIds: ["claude-haiku-5.5"] });

      const selection = selectBenchModel(registry, worker, "anthropic/claude-haiku-5.5");

      expect(selection?.model.id).toBe("claude-haiku-5.5");
      expect(selection?.reason).toBe('configured explicitly as "anthropic/claude-haiku-5.5"');
      expect(selection?.sameFamilyWarning).toBeUndefined();
    });

    it("falls through to a cross-family auto-selected candidate when configuredRef shares the Worker's family and allowSameFamilyMagistrate is unset (default false)", () => {
      const configured = fakeModel({ provider: "anthropic", id: "claude-haiku-5.5", costInput: 1 });
      const crossFamilyFallback = fakeModel({ provider: "openai", id: "gpt-6-luna", costInput: 0.5 });
      const worker = fakeModel({ provider: "anthropic", id: "claude-opus-5.5" });
      const registry = fakeModelRegistry({ available: [configured, crossFamilyFallback], findResult: configured, authedIds: ["claude-haiku-5.5"] });

      const selection = selectBenchModel(registry, worker, "anthropic/claude-haiku-5.5");

      expect(selection?.model.id).toBe("gpt-6-luna");
      expect(selection?.reason).toContain('configured "anthropic/claude-haiku-5.5" shares worker family "anthropic"');
      expect(selection?.reason).toContain("curated shortlist match");
      expect(selection?.sameFamilyWarning).toBeUndefined();
    });

    it("honors a same-family configuredRef when allowSameFamilyMagistrate is explicitly true, and flags sameFamilyWarning for /tribune status", () => {
      const configured = fakeModel({ provider: "anthropic", id: "claude-haiku-5.5", costInput: 1 });
      const worker = fakeModel({ provider: "anthropic", id: "claude-opus-5.5" });
      const registry = fakeModelRegistry({ available: [configured], findResult: configured, authedIds: ["claude-haiku-5.5"] });

      const selection = selectBenchModel(registry, worker, "anthropic/claude-haiku-5.5", true);

      expect(selection?.model.id).toBe("claude-haiku-5.5");
      expect(selection?.reason).toBe('configured explicitly as "anthropic/claude-haiku-5.5"');
      expect(selection?.sameFamilyWarning).toBe(true);
    });
  });
});
