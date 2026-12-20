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
 *
 * `v0.2.1` additions (ADR-0010 Iteration 4, Azimuth 4's `pi-bearings@
 * 0.3.5` brief + Jérémie's granular dual-agency ruling on `QST-BEARINGS-
 * PRESENCE`):
 *
 * 1. Three new additive `BearingsTurnEvent` fields (`interveningNonHuman
 *    Turns`, `interveningNonHumanAgeMs`, `draftStartedBeforePrevEndMs`),
 *    rendered into `<situational_bearings>` when present — pure
 *    additional disambiguation signal, no change to the Sacred Epistemic
 *    Invariant (still routing/provenance only, never relaxing toward
 *    `allow`).
 * 2. `resolveBearingsDisplayMode`: the human's `.pi/tribune.json`
 *    `bearings` setting is the absolute outer gate (`"off"` means never
 *    rendered, full stop); otherwise, when `allowMagistrateBearingsToggle`
 *    (default `true`) permits it, the Magistrate's own per-session
 *    `bearingsToggle` choice (set via `MagistrateJudgment`, cached here
 *    by `setMagistrateBearingsToggle`) switches between the full fact
 *    sheet and a 1-line stub noting it can be re-enabled anytime — never
 *    "off" outright, since the human's own config already covers that.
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
  /** Additive in `pi-bearings@0.3.5`+: automated turns between the human's previous turn and this new `human_interactive` one, and how long ago the first of those started -- helps disambiguate which prior turn a terse human steer addresses. Absent on an older `pi-bearings`. */
  interveningNonHumanTurns?: number;
  interveningNonHumanAgeMs?: number | null;
  /** Additive in `pi-bearings@0.3.5`+: non-null when the human began typing before the preceding turn finished streaming, even if Enter wasn't pressed until later. */
  draftStartedBeforePrevEndMs?: number | null;
}

/** The human's own `.pi/tribune.json` setting (`bearings: "on" | "off"`) or absent/"on" (default surfaced); only meaningful alongside `allowMagistrateBearingsToggle` and the Magistrate's own cached per-session choice -- see `resolveBearingsDisplayMode`. */
export type BearingsDisplayMode = "full" | "stub" | "off";

/** Keyed by `sessionId ?? "main"`, same convention as `cachedTurnsBySession` -- the Magistrate's own last `bearingsToggle` choice for this session, set only when `allowMagistrateBearingsToggle` permitted it (`engine.ts`'s own gate). */
const magistrateBearingsToggleBySession = new Map<string, "on" | "off">();

/** Records the Magistrate's own `bearingsToggle` choice from a `MagistrateJudgment` for `sessionId`'s remaining calls. Callers gate this on `allowMagistrateBearingsToggle` themselves -- this function just stores whatever it's given. */
export function setMagistrateBearingsToggle(sessionId: string, choice: "on" | "off"): void {
  magistrateBearingsToggleBySession.set(sessionId ?? "main", choice);
}

function getMagistrateBearingsToggle(sessionId: string): "on" | "off" | undefined {
  return magistrateBearingsToggleBySession.get(sessionId ?? "main");
}

/**
 * The human's `bearings` config is the absolute outer gate: `"off"`
 * means `"off"` regardless of anything else. Otherwise (unset or
 * `"on"`), the Magistrate's own cached per-session toggle governs
 * between `"full"` and `"stub"` -- but only when `allowMagistrateToggle`
 * permits it; when it doesn't, the Magistrate's own past choice (if any)
 * is simply ignored and the display stays `"full"`.
 */
export function resolveBearingsDisplayMode(humanSetting: "on" | "off" | undefined, allowMagistrateToggle: boolean, sessionId: string): BearingsDisplayMode {
  if (humanSetting === "off") return "off";
  if (allowMagistrateToggle && getMagistrateBearingsToggle(sessionId) === "off") return "stub";
  return "full";
}

/** The fixed 1-line stub rendered in place of the full fact sheet when the Magistrate has toggled its own `<situational_bearings>` display off for this session. */
export const BEARINGS_STUB_TEXT = 'situational bearings are available but currently toggled off for this session -- set "bearingsToggle": "on" in your next judgment to re-enable.';

/** Test-only reset, paired with `clearCachedBearingsTurn`. */
export function clearMagistrateBearingsToggles(): void {
  magistrateBearingsToggleBySession.clear();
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
  if (turn.interveningNonHumanTurns !== undefined && turn.interveningNonHumanTurns > 0) {
    lines.push(`interveningNonHumanTurns: ${turn.interveningNonHumanTurns}${turn.interveningNonHumanAgeMs !== null && turn.interveningNonHumanAgeMs !== undefined ? ` (ageMs: ${turn.interveningNonHumanAgeMs})` : ""}`);
  }
  if (turn.draftStartedBeforePrevEndMs !== null && turn.draftStartedBeforePrevEndMs !== undefined) {
    lines.push(`draftStartedBeforePrevEndMs: ${turn.draftStartedBeforePrevEndMs}`);
  }
  return lines.join(", ");
}
