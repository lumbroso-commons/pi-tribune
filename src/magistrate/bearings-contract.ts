/**
 * `pi-tribune`'s own copy of `pi-bearings`' `pi:bearings:turn`/`pi:
 * bearings:query` (`protocol: 1`) wire contract — ADR-0010#QST-BEARINGS-
 * PRESENCE, Option A, same `dependencies: {}` zero-npm-coupling
 * philosophy as `src/magistrate/soundings-contract.ts` and `src/
 * appellate/batch-contract.ts`'s own `pi-gear:batch:*`. Only the fields
 * `pi-tribune` actually reads are copied here.
 *
 * Field names and the `v0.2.0`/`v0.3.0` split verified directly against
 * Azimuth 4's own verbatim `pi-bearings@0.2.0` `src/types.ts` quote
 * (`docs/inbox/2026-12-16-1832-azimuth-to-witness-*.md`) — it's
 * `triggerSender`, not `wakeSender`, and `humanPresent` isn't emitted as
 * a boolean on `v0.2.0` at all (raw signals only); `deriveHumanPresent`
 * below is Azimuth 4's own documented fallback formula, used whenever
 * the canonical boolean (promised for `v0.3.0`) isn't present. One
 * assumption not yet verified live: that `pi:bearings:query`'s reply
 * carries the same shape as the `pi:bearings:turn` broadcast itself —
 * reasonable (it's the same "current turn state"), but worth confirming
 * against a real `pi-bearings` install before leaning on it further.
 *
 * Subscription is PASSIVE, not request/reply, unlike `sounding_
 * resolution_get`: `src/index.ts` subscribes once at extension-
 * registration time (`cacheBearingsTurn` as the handler) and this module
 * just holds the latest value in memory — reading the cache on the hot
 * `tool_call` path never costs a round-trip. `bootstrapBearingsTurn` is
 * the one-time `pi:bearings:query` fallback for a session's very first
 * call, before any `pi:bearings:turn` broadcast has landed yet.
 *
 * Wave 2.1 hardening (Graphite 4's cross-family review, Catch #4,
 * `2026-12-17-1913-*.md`), two fixes:
 *
 * 1. `bootstrapBearingsTurn` used to be `async`, round-tripping through
 *    `emitWithReply`'s own `reply`-callback + timeout convention
 *    (`soundings-contract.ts`'s own shape). Confirmed directly against
 *    `pi-bearings@0.3.2`'s real `src/index.ts` (`docs/inbox/
 *    2026-12-17-1913-*.md` quoting it): it never calls a `reply(...)`
 *    callback at all on `pi:bearings:query` — it synchronously broadcasts
 *    `pi.events.emit("pi:bearings:turn", ...)`, which lands in this same
 *    module's own passive `cacheBearingsTurn` listener (registered once
 *    in `src/index.ts`) before `events.emit` even returns. So the query
 *    is now a plain synchronous fire-and-forget emit — no `Promise`, no
 *    timeout timer, nothing to `await` at all (the engine's own call
 *    site stays fire-and-forget regardless, but there's no longer a
 *    500ms timer ticking uselessly in the background either way).
 * 2. `pi.events` can be shared across concurrent `pi-agents` subagents in
 *    one process (the `Gleaner 5` `pi-gear` pattern): a single
 *    module-level `cachedTurn` let one subagent's bearings silently
 *    overwrite another's. Replaced with a `Map` keyed by
 *    `turn.sessionId ?? "main"`; `getCachedBearingsTurn(sessionId)` reads
 *    that session's own entry, falling back to `"main"` (the common case:
 *    `pi-bearings` on `v0.2.0` doesn't tag `sessionId` on its broadcasts
 *    at all, so everything lands under `"main"` and this is a no-op for
 *    a single-session process).
 */
import type { EventBus } from "@earendil-works/pi-coding-agent";

export const BEARINGS_PROTOCOL_VERSION = 1 as const;

export type BearingsTriggerSource = "human_interactive" | "peer_wake" | "async_callback" | "rpc_or_cron" | "headless_print";

export interface BearingsTurnEvent {
  protocol: 1;
  source: "pi-bearings";
  sessionId?: string;
  triggerSource: BearingsTriggerSource;
  triggerSender?: string;
  humanIdleMs: number | null;
  paneAttached: boolean | null;
  terminalFocused: boolean | null;
  queuedBeforePrevEndMs: number | null;
  timestamp: number;
  /** Additive in `pi-bearings` `v0.3.0`+; absent on a `v0.2.0` emission — see `deriveHumanPresent` for the fallback this contract uses when it's missing. */
  humanPresent?: boolean;
}

/** Azimuth 4's own documented `v0.2.0` fallback threshold ("5 minutes"), used only when `humanPresent` itself isn't present on the event. */
const HUMAN_IDLE_AWAY_THRESHOLD_MS = 300_000;

/**
 * `pi-bearings`' own canonical presence boolean when present (`v0.3.0`+);
 * otherwise Azimuth 4's own verbatim `v0.2.0` fallback formula: *"check
 * `typeof raw.humanPresent === 'boolean'` first, else derive from
 * `paneAttached !== false && !(terminalFocused === false && humanIdleMs
 * >= 300_000)`."*
 */
export function deriveHumanPresent(turn: BearingsTurnEvent): boolean {
  if (typeof turn.humanPresent === "boolean") return turn.humanPresent;
  return turn.paneAttached !== false && !(turn.terminalFocused === false && (turn.humanIdleMs ?? 0) >= HUMAN_IDLE_AWAY_THRESHOLD_MS);
}

/** One in-memory cache per `pi-tribune` process, keyed by `turn.sessionId ?? "main"` (subagent isolation, Catch #4 point 2). `src/index.ts` is the only caller of `cacheBearingsTurn` (its `pi:bearings:turn` subscription handler); everything else only ever reads via `getCachedBearingsTurn`. */
const cachedTurnsBySession = new Map<string, BearingsTurnEvent>();

/** Light-touch validation (protocol + source only) — same trust level `querySoundingResolution` gives a reply past its own envelope check, since both sides of this contract are inside the same trusted Pi host process (QST-DEFERENCE-BLINDING's own "inside the trusted process" exception, already established for `pi:soundings:query`). */
export function cacheBearingsTurn(raw: unknown): void {
  if (typeof raw !== "object" || raw === null) return;
  const record = raw as Record<string, unknown>;
  if (record.protocol !== 1 || record.source !== "pi-bearings") return;
  const turn = record as unknown as BearingsTurnEvent;
  cachedTurnsBySession.set(turn.sessionId ?? "main", turn);
}

/** `sessionId`'s own cached turn when one exists, else the `"main"` entry (the common case: `pi-bearings@0.2.0` doesn't tag `sessionId` on its broadcasts at all). */
export function getCachedBearingsTurn(sessionId?: string): BearingsTurnEvent | undefined {
  if (sessionId !== undefined) {
    const forSession = cachedTurnsBySession.get(sessionId);
    if (forSession) return forSession;
  }
  return cachedTurnsBySession.get("main");
}

/** Test-only reset, same affordance other module-level caches in this codebase already offer. */
export function clearCachedBearingsTurn(): void {
  cachedTurnsBySession.clear();
}

/**
 * One best-effort `pi:bearings:query` — the fallback for a session's
 * very first Magistrate consultation, before any `pi:bearings:turn`
 * broadcast has landed in the cache yet. Plain synchronous fire-and-
 * forget emit (Catch #4 point 1): `pi-bearings` answers by broadcasting
 * `pi:bearings:turn` directly, which this module's own passive listener
 * (`cacheBearingsTurn`, registered in `src/index.ts`) catches before
 * `events.emit` returns — there is no `reply` callback to await and no
 * timeout to wait out. Degrades silently (the cache just stays empty)
 * when `pi-bearings` isn't loaded at all; never throws.
 */
export function bootstrapBearingsTurn(events: EventBus, sessionId: string): void {
  try {
    events.emit("pi:bearings:query", { protocol: 1, requester: "pi-tribune", sessionId });
  } catch {
    // Never let a throwing listener take down the caller.
  }
}

/**
 * Renders the compact `<situational_bearings>` fact sheet for the
 * Magistrate's per-call user message — `undefined` when nothing is
 * cached (`pi-bearings` not loaded, or no turn event received yet),
 * which `prompt.ts` reads as "omit the block entirely." Deliberately
 * terse (Graphite 4's own "~25-token" budget): only the facts the
 * Sacred Epistemic Invariant actually needs to calibrate routing.
 */
export function buildSituationalBearingsText(turn: BearingsTurnEvent | undefined): string | undefined {
  if (!turn) return undefined;
  const present = deriveHumanPresent(turn);
  const lines = [`triggerSource: ${turn.triggerSource}${turn.triggerSender ? ` (sender: ${turn.triggerSender})` : ""}`, `humanPresent: ${present}`];
  if (turn.humanIdleMs !== null && turn.humanIdleMs !== undefined) lines.push(`humanIdleMs: ${turn.humanIdleMs}`);
  if (turn.queuedBeforePrevEndMs !== null && turn.queuedBeforePrevEndMs !== undefined) lines.push(`queuedBeforePrevEndMs: ${turn.queuedBeforePrevEndMs}`);
  return lines.join(", ");
}
