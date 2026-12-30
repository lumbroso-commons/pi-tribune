/**
 * `pi-tribune`'s own copy of `pi-soundings`' `pi:soundings:hail`
 * (`protocol: 1`) synchronous-claim wire contract — ADR-0010#QST-
 * SOUNDINGS-ESCALATION-UI, Option A, shipped in `pi-soundings@9ce7855`
 * / `f980343` (Fathom 4, verified live by Facet 4, 2026-12-30). Same
 * `dependencies: {}` philosophy as `soundings-contract.ts`: no shared
 * npm package, each side keeps its own matching copy of the types it
 * actually uses.
 *
 * Unlike `pi:soundings:query`/`pi:soundings:ask` (plain request/reply,
 * `src/shared/event-bus.ts`'s `emitWithReply`), a hail's own reply is a
 * synchronous CLAIM: the payload carries a `claim(promise)` callback
 * that `pi-soundings`' listener calls, synchronously, within the same
 * `events.emit()` call stack, handing back a `Promise` it will itself
 * resolve once the human (or a timeout/lapse policy) actually answers.
 * Verified against `pi-soundings/src/index.ts:825` (`hail.claim(promise)`
 * called at the end of a SYNC listener function, after kicking off an
 * async IIFE) — by the time `events.emit()` returns, `claim` has either
 * already run (claimed) or never will (nobody's listening).
 */
import type { EventBus } from "@earendil-works/pi-coding-agent";

export type SoundingHailUnansweredPolicy = "lapse" | "park";
export type SoundingOriginatorKind = "worker" | "oversight" | "extension";

export interface SoundingHailOption {
  id: string;
  label: string;
  description?: string;
  preview?: string;
}

export interface SoundingsHailResult {
  status: "answered" | "cancelled" | "lapsed" | "parked" | "unavailable";
  soundingId?: string;
  chosenOptionId?: string;
  chosenOptionLabel?: string;
  isCustomAnswer?: boolean;
  note?: string;
  fastPathReason?: string;
}

export interface SoundingsHailRequest {
  sessionId?: string;
  originatorKind: SoundingOriginatorKind;
  originatorLabel: string;
  question: string;
  context?: string;
  options: SoundingHailOption[];
  /** The option id `pi-soundings` resolves to on `onUnanswered: "lapse"` (the default) -- never omit this: Mint 5's own ruling is "never timeout-to-allow," and this is the one field that makes that true when nobody answers in time. */
  failClosedOptionId: string;
  enableNote?: boolean;
}

/** `pi-tribune`'s own consumer identity on every `pi:soundings:hail`/`pi:soundings:ask` it emits — same convention as `PI_TRIBUNE_REQUESTER` in `soundings-contract.ts`. */
export const PI_TRIBUNE_HAIL_SOURCE = "pi-tribune";

/**
 * Outer safety ceiling. `pi-soundings` always resolves the claimed
 * promise itself within its own `timeoutMs` (we omit it here, so its
 * own `SOUNDINGS_DEFAULT_TIMEOUT_MS`, 120s, applies) via `onUnanswered:
 * "lapse"` (the default we never override) -- but a hung or
 * misbehaving install must still never be able to freeze `pi-tribune`'s
 * own blocking `tool_call` hook indefinitely, so this is a generous,
 * independent ceiling on top of that, not a tuning knob for normal
 * operation.
 */
const HAIL_OUTER_SAFETY_TIMEOUT_MS = 10 * 60 * 1000;

/**
 * Emits `pi:soundings:hail` and awaits its answer. Returns `undefined`
 * when nobody claimed it at all (`pi-soundings` isn't loaded) OR the
 * outer safety ceiling above was exceeded (treated identically by the
 * caller: fall back to the native `ctx.ui.select` path) -- otherwise the
 * real `SoundingsHailResult`, whatever its `status`.
 */
export function hailViaSoundings(events: EventBus, request: SoundingsHailRequest): Promise<SoundingsHailResult | undefined> {
  let claimed: Promise<SoundingsHailResult> | undefined;
  events.emit("pi:soundings:hail", {
    protocol: 1,
    source: PI_TRIBUNE_HAIL_SOURCE,
    ...request,
    claim: (promise: Promise<SoundingsHailResult>) => {
      claimed = promise;
    },
  });
  if (!claimed) return Promise.resolve(undefined);
  const claimedPromise = claimed;

  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve(undefined);
    }, HAIL_OUTER_SAFETY_TIMEOUT_MS);
    claimedPromise.then(
      (result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(result);
      },
      () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(undefined);
      },
    );
  });
}
