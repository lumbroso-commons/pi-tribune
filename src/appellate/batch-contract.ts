import type { EventBus } from "@earendil-works/pi-coding-agent";

/**
 * `pi-tribune`'s own copy of the zero-dependency `pi-gear:batch:*`
 * (`protocol: 1`) wire contract (`pi-gear` ADR-0008 `QST-TRIBUNE-BATCH-
 * CONTRACT` → Option A, `885ff1a`, Accepted). `dependencies: {}` on both
 * sides by design — there is no shared npm package (Option B was
 * rejected specifically to avoid that version-skew tax), so each side
 * keeps its own matching copy of these types, verified byte-for-byte
 * against `pi-gear`'s own `COD` block rather than reinvented from
 * memory. Only the four channels `pi-tribune` actually calls are copied
 * here — `pi-gear:batch:status` exists for `pi-gear`'s own `/async
 * status` command, not something this consumer slice needs.
 */

export interface PiBatchCapabilitiesRequest {
  protocol: 1;
  reply: (caps: { protocols: number[]; surfaces: string[]; maxItemsPerJob: number }) => void;
}

export interface PiBatchItemInput {
  customId: string;
  userMessage: string;
  maxOutputTokens?: number;
}

export interface PiBatchSubmitRequest {
  protocol: 1;
  consumer: string;
  idempotencyKey?: string;
  modelRef: string;
  systemPrompt?: string;
  items: PiBatchItemInput[];
  reply: (result: PiBatchSubmitResult) => void;
}

export type PiBatchSubmitResult =
  | {
      ok: true;
      deduped?: boolean;
      jobId: string;
      providerJobId: string;
      surface: string;
      wireMechanism: "batch" | "deferred";
      itemCount: number;
      estimatedColdCostUsd?: number;
    }
  | {
      ok: false;
      code: "unsupported_surface" | "zdr_blocked" | "auth_missing" | "provider_error" | "protocol_mismatch";
      reason: string;
      incidentCode?: string;
    };

export type PiBatchCollectedItem = { customId: string; ok: true; text: string; usage?: { input: number; output: number; costUsd?: number } } | { customId: string; ok: false; code: string; reason: string };

export interface PiBatchCollectRequest {
  protocol: 1;
  consumer: string;
  jobId: string;
  reply: (result: PiBatchCollectResult) => void;
}

export type PiBatchCollectResult =
  | { ok: true; status: "pending" | "running"; completedCount?: number; totalCount: number }
  | {
      ok: true;
      status: "completed";
      modelRef: string;
      wireMechanism: "batch" | "deferred";
      originSessionId?: string;
      submittedAt: number;
      gitHeadAtSubmit?: string;
      items: PiBatchCollectedItem[];
    }
  | { ok: false; code: "not_found" | "expired" | "provider_error"; reason: string };

/** Channel: `"pi-gear:batch:completed"` — one-way in-process broadcast, fired once per job at completion-observed. */
export interface PiBatchCompletedEvent {
  protocol: 1;
  jobId: string;
  providerJobId: string;
  consumer: string;
  cwd: string;
  originSessionId?: string;
  gitHeadAtSubmit?: string;
  modelRef: string;
  surface: string;
  wireMechanism: "batch" | "deferred";
  itemCount: number;
  succeededCount: number;
  failedCount: number;
  completedAt: number;
}

/** `pi-tribune`'s own consumer identity on every request it emits. */
export const PI_TRIBUNE_CONSUMER = "pi-tribune";

/**
 * Pi's real `EventBus` (`emit(channel, data): void`, `on(channel,
 * handler): () => void`) is a plain in-process, fire-and-forget pub/sub
 * primitive — verified directly against `core/event-bus.d.ts` rather
 * than assumed. The request/reply shape every channel above uses is
 * `pi-gear`'s own convention layered on top: the payload itself carries
 * a `reply` callback the listener invokes whenever it's ready, sync or
 * async. If nothing is subscribed to `channel` at all (`pi-gear` isn't
 * loaded), `reply` is simply never called — so this wraps that in a
 * `Promise` with a timeout, resolving to `undefined` on timeout rather
 * than hanging forever. `timeoutMs` is a real judgment call, not a spec
 * value: short enough that a human isn't kept waiting when `pi-gear`
 * genuinely isn't present, long enough to allow a real round-trip when
 * the far side needs one (`submit`/`collect` may need to actually talk
 * to a provider before replying; `capabilities` should not).
 */
export function emitWithReply<TResult>(events: EventBus, channel: string, payload: Record<string, unknown>, timeoutMs: number): Promise<TResult | undefined> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(undefined);
      }
    }, timeoutMs);
    events.emit(channel, {
      ...payload,
      reply: (result: TResult) => {
        if (settled) return; // a late reply after our own timeout already resolved -- ignore, don't resolve twice.
        settled = true;
        clearTimeout(timer);
        resolve(result);
      },
    });
  });
}

/** Near-instant if `pi-gear` is loaded at all -- no provider round-trip needed to answer `capabilities`. */
export const CAPABILITIES_TIMEOUT_MS = 2000;
/** `submit`/`collect` may need a real provider round-trip (submitting a batch, checking/fetching status) before replying. */
export const BATCH_REQUEST_TIMEOUT_MS = 30000;
