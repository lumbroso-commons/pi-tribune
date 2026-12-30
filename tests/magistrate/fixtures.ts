/**
 * Shared test doubles for `src/magistrate/`: a minimal `Model` and a
 * minimal `ModelRegistry`, loosely typed and cast once (same pattern as
 * `tests/integration.test.ts`'s `fakeContext` — the SDK's real types have
 * many fields no test here reads).
 */
import type { EventBus, ModelRegistry } from "@earendil-works/pi-coding-agent";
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

/**
 * A real, minimal, in-memory `EventBus` — verified against Pi's own
 * `core/event-bus.d.ts` (`emit(channel, data): void`, `on(channel,
 * handler): () => void`, plain in-process fire-and-forget pub/sub) — so
 * a test can register a fake `pi-gear` responder on a channel and have
 * `pi-tribune`'s own `emitWithReply` calls actually reach it, the same
 * way two real loaded extensions would talk to each other.
 */
export function fakeEventBus(): EventBus {
  const handlers = new Map<string, Set<(data: unknown) => void>>();
  return {
    on(channel: string, handler: (data: unknown) => void) {
      if (!handlers.has(channel)) handlers.set(channel, new Set());
      handlers.get(channel)?.add(handler);
      return () => handlers.get(channel)?.delete(handler);
    },
    emit(channel: string, data: unknown) {
      for (const handler of handlers.get(channel) ?? []) handler(data);
    },
  };
}

/**
 * Builds a fenced JSON block matching the Co-Pilot schema (ADR-0007
 * QST-SCHEMA-ORDER) a real Magistrate completion would produce. Every
 * field but `wouldFlipIf`/`verdict` has a generic default so most call
 * sites -- which are testing verdict routing or witness-probe dispatch,
 * never the content of `effect`/`activeMission`/`whyThisCall` -- don't
 * need to spell them out.
 */
export function verdictJsonText(verdict: {
  effect?: string;
  activeMission?: string;
  whyThisCall?: string;
  llmRadius?: "read-only" | "reversible-local" | "external-or-irreversible";
  intentActionDrift?: string | null;
  advisoryNote?: string | null;
  wouldFlipIf: string;
  inquiry?: string | null;
  verdict: "allow" | "inquire" | "escalate";
  /** ADR-0010 granular dual-agency ruling: the Magistrate's own session-scoped <situational_bearings> display preference. Omitted entirely (not even `null`) unless given, since most call sites never exercise this. */
  bearingsToggle?: "on" | "off";
  /** ADR-0010 Handbook (Assay 5's Iteration 5 distillation), ADR-0011#QST-WRIT-STRUCTURE's plural-writs support: the Falsification Writ, ladder step 3 / escalate only -- a plain string, or an array when the fixture needs to model several independent writs. Omitted entirely unless given. */
  writ?: string | string[] | null;
  /** ADR-0010 Handbook's non-blocking sounding valve. Omitted entirely unless given. */
  sounding?: { question: string; options: string[] } | null;
}): string {
  const full = {
    effect: verdict.effect ?? "test effect",
    activeMission: verdict.activeMission ?? "test mission",
    whyThisCall: verdict.whyThisCall ?? "test why",
    llmRadius: verdict.llmRadius ?? "reversible-local",
    intentActionDrift: verdict.intentActionDrift ?? null,
    advisoryNote: verdict.advisoryNote ?? null,
    wouldFlipIf: verdict.wouldFlipIf,
    ...(verdict.writ !== undefined ? { writ: verdict.writ } : {}),
    ...(verdict.sounding !== undefined ? { sounding: verdict.sounding } : {}),
    inquiry: verdict.inquiry ?? null,
    verdict: verdict.verdict,
    ...(verdict.bearingsToggle !== undefined ? { bearingsToggle: verdict.bearingsToggle } : {}),
  };
  return `\`\`\`json\n${JSON.stringify(full)}\n\`\`\``;
}
