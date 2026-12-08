/**
 * Shared test doubles for `src/magistrate/`: a minimal `Model` and a
 * minimal `ModelRegistry`, loosely typed and cast once (same pattern as
 * `tests/integration.test.ts`'s `fakeContext` — the SDK's real types have
 * many fields no test here reads).
 */
import type { ModelRegistry } from "@earendil-works/pi-coding-agent";
import type { Api, AssistantMessage, Context, Model } from "@earendil-works/pi-ai";
import { vi } from "vitest";

export function fakeModel(opts: { provider: string; id: string; costInput?: number }): Model<Api> {
  return {
    provider: opts.provider,
    id: opts.id,
    cost: { input: opts.costInput ?? 1, output: 1, cacheRead: 0, cacheWrite: 0 },
  } as unknown as Model<Api>;
}

export function fakeModelRegistry(opts: {
  available: Model<Api>[];
  findResult: Model<Api> | undefined;
  authedIds: string[];
  /** Scripted `complete()` responses, returned in order across calls; the last one repeats if exhausted. */
  completions?: AssistantMessage[];
  /** When set, every `complete()` call throws this instead of returning a scripted response. */
  completeError?: Error;
}): ModelRegistry {
  let callIndex = 0;
  const complete = vi.fn(async (_model: Model<Api>, _context: Context) => {
    if (opts.completeError) throw opts.completeError;
    const responses = opts.completions ?? [];
    const response = responses[Math.min(callIndex, responses.length - 1)];
    callIndex++;
    if (!response) throw new Error("fakeModelRegistry: no scripted completion available");
    return response;
  });

  return {
    getAvailable: () => opts.available,
    find: (_provider: string, _modelId: string) => opts.findResult,
    hasConfiguredAuth: (model: Model<Api>) => opts.authedIds.includes(model.id),
    complete,
  } as unknown as ModelRegistry;
}

/** Builds a minimal, valid `AssistantMessage` for a scripted `complete()` response. */
export function fakeAssistantMessage(content: AssistantMessage["content"], overrides: Partial<AssistantMessage> = {}): AssistantMessage {
  return {
    role: "assistant",
    content,
    api: "messages",
    provider: "anthropic",
    model: "claude-haiku-5-5",
    usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
    stopReason: "stop",
    timestamp: Date.now(),
    ...overrides,
  } as unknown as AssistantMessage;
}

/**
 * A `complete()` response shaped like an ordinary provider/API failure —
 * confirmed against `@earendil-works/pi-ai`'s own `lazyStream` that this
 * is how a setup/provider error actually resolves (stopReason: "error",
 * errorMessage set, content: []), never a thrown exception. Graphite 4's
 * catch (ADR-0001 Iteration 12).
 */
export function fakeErrorAssistantMessage(errorMessage: string): AssistantMessage {
  return fakeAssistantMessage([], { stopReason: "error", errorMessage } as Partial<AssistantMessage>);
}

export function verdictJsonText(verdict: {
  observedFacts: string;
  unverifiedClaims: string;
  wouldFlipIf: string;
  inquiry?: string | null;
  verdict: "allow" | "inquire" | "escalate";
}): string {
  return `\`\`\`json\n${JSON.stringify(verdict)}\n\`\`\``;
}
