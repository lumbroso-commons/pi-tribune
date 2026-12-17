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
 */
import type { EventBus } from "@earendil-works/pi-coding-agent";
import { emitWithReply } from "../shared/event-bus.ts";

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

/** One in-memory cache per `pi-tribune` process. `src/index.ts` is the only caller of `cacheBearingsTurn` (its `pi:bearings:turn` subscription handler); everything else only ever reads via `getCachedBearingsTurn`. */
let cachedTurn: BearingsTurnEvent | undefined;

/** Light-touch validation (protocol + source only) — same trust level `querySoundingResolution` gives a reply past its own envelope check, since both sides of this contract are inside the same trusted Pi host process (QST-DEFERENCE-BLINDING's own "inside the trusted process" exception, already established for `pi:soundings:query`). */
export function cacheBearingsTurn(raw: unknown): void {
  if (typeof raw !== "object" || raw === null) return;
  const record = raw as Record<string, unknown>;
  if (record.protocol !== 1 || record.source !== "pi-bearings") return;
  cachedTurn = record as unknown as BearingsTurnEvent;
}

export function getCachedBearingsTurn(): BearingsTurnEvent | undefined {
  return cachedTurn;
}

/** Test-only reset, same affordance other module-level caches in this codebase already offer. */
export function clearCachedBearingsTurn(): void {
  cachedTurn = undefined;
}

const BEARINGS_QUERY_TIMEOUT_MS = 500;

/**
 * One best-effort `pi:bearings:query` — the fallback for a session's
 * very first Magistrate consultation, before any `pi:bearings:turn`
 * broadcast has landed in the cache yet. Degrades silently (the cache
 * just stays empty) when `pi-bearings` isn't loaded or doesn't reply in
 * time; never throws.
 */
export async function bootstrapBearingsTurn(events: EventBus, sessionId: string): Promise<void> {
  try {
    const result = await emitWithReply<BearingsTurnEvent>(events, "pi:bearings:query", { protocol: 1, requester: "pi-tribune", sessionId }, BEARINGS_QUERY_TIMEOUT_MS);
    if (result) cacheBearingsTurn(result);
  } catch {
    // Never let a malformed reply or a throwing listener take down the caller.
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
