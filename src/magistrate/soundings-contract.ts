import type { EventBus } from "@earendil-works/pi-coding-agent";
import { emitWithReply } from "../shared/event-bus.ts";

/**
 * `pi-tribune`'s own copy of `pi-soundings`' `pi:soundings:query`
 * (`protocol: 1`) wire contract — `ADR-0002#QST-SOUNDING-RESOLUTION-
 * VISIBILITY`, Option D (an `emitWithReply` query wrapped as a Witness
 * Probe), shipped in `pi-soundings` `ea282f8` after Azimuth 4's live
 * catch (2026-12-15): a human's genuine `take_sounding` resolution was
 * invisible to the Magistrate, since `buildMagistrateContext` never
 * surfaces a successful `toolResult` by design (`QST-DEFERENCE-
 * BLINDING`). `dependencies: {}` on both sides, same `pi-gear:batch:*`
 * philosophy as `src/appellate/batch-contract.ts` — no shared npm
 * package, each side keeps its own matching copy of these types, so
 * `pi-tribune` is coupled to a small versioned wire contract rather than
 * `pi-soundings`' own on-disk `SoundingRecord` schema. Only the fields
 * this probe actually reads are copied here.
 */

export interface SoundingResolutionSummary {
  soundingId: string;
  question: string;
  status: "pending" | "nisi" | "absolute" | "overridden" | "cancelled";
  resolvedBy?: "human" | "reversible_default" | "queued_pending";
  chosenOptionId?: string;
  chosenOptionLabel?: string;
  isCustomAnswer?: boolean;
  note?: string;
  reversible: boolean;
  reversalPlan?: string;
  createdAt: number;
  updatedAt: number;
  answeredAt?: number;
}

export interface SoundingsQueryResult {
  protocol: 1;
  source: "pi-soundings";
  sessionId?: string;
  records: SoundingResolutionSummary[];
  timestamp: number;
}

/** `pi-tribune`'s own consumer identity on every `pi:soundings:query` request it emits. */
export const PI_TRIBUNE_REQUESTER = "pi-tribune";

/** The Magistrate's own dispatch name for this probe (`src/magistrate/engine.ts`) and the tool name declared to it (`src/magistrate/prompt.ts`) — a single source of truth so the two can never drift apart. */
export const SOUNDING_RESOLUTION_GET_PROBE = "sounding_resolution_get";

/** Same single-source-of-truth role as `SOUNDING_RESOLUTION_GET_PROBE`, for `queryRecentSoundingResolutions` below — Fathom 4's live catch, 2026-12-16 (`docs/inbox/2026-12-17-0454-fathom-to-witness-*.md`). */
export const SOUNDING_RESOLUTION_LIST_PROBE = "sounding_resolution_list";

/** Near-instant if `pi-soundings` is loaded at all — a pure in-memory/on-disk lookup, no provider round-trip. */
export const SOUNDINGS_QUERY_TIMEOUT_MS = 2000;

const DEFAULT_RESOLUTION_LIST_LIMIT = 5;
const MAX_RESOLUTION_LIST_LIMIT = 5;

/**
 * Queries `pi-soundings` for the resolution of one specific `soundingId`
 * — the id the Magistrate expects a `<worker_claim>` to actually cite,
 * mirroring `user_turn_get`'s own "verify what's cited, don't assume."
 * Filters to `resolvedBy: "human"` by default: a `"reversible_default"`
 * (nisi, provisional) or `"queued_pending"` resolution is explicitly NOT
 * yet a human decision, and must never be read as one here — that
 * distinction is `SoundingResolutionSummary.resolvedBy`'s whole purpose.
 * Returns `undefined` when `pi-soundings` isn't loaded, the query times
 * out, or no record with that id (resolved by a human) exists yet.
 */
export async function querySoundingResolution(events: EventBus, soundingId: string): Promise<SoundingResolutionSummary | undefined> {
  const result = await emitWithReply<SoundingsQueryResult>(
    events,
    "pi:soundings:query",
    { protocol: 1, requester: PI_TRIBUNE_REQUESTER, soundingId, resolvedBy: "human" },
    SOUNDINGS_QUERY_TIMEOUT_MS,
  );
  return result?.records.find((r) => r.soundingId === soundingId);
}

/**
 * Queries `pi-soundings` for the newest human-resolved soundings, with no
 * `soundingId` at all — Fathom 4's live catch, 2026-12-16: right after a
 * human picks an option in `take_sounding`, a Worker's very next tool
 * call is often tool-only (no visible prose re-citing the `soundingId`
 * it just saw resolve), so `querySoundingResolution` above has nothing
 * to look up and the old behavior paid an avoidable `inquire` round-trip
 * just to ask the Worker to copy-paste an id it could instead look up
 * itself. `pi-soundings`' own `pi:soundings:query` already supports an
 * omitted `soundingId` (returns every branch-scoped record), so this is
 * zero wire-contract change on their side — same `resolvedBy: "human"`
 * filter as `querySoundingResolution`, just no `soundingId` in the
 * request and a sort instead of a single lookup. Capped at
 * `MAX_RESOLUTION_LIST_LIMIT` (5, Fathom's own proposed cap) newest
 * records by `answeredAt ?? updatedAt`, so a long session's older
 * resolutions can't crowd out the one that's actually relevant right
 * now. Returns `[]` (never throws) when `pi-soundings` isn't loaded or
 * the query times out.
 */
export async function queryRecentSoundingResolutions(events: EventBus, limit = DEFAULT_RESOLUTION_LIST_LIMIT): Promise<SoundingResolutionSummary[]> {
  const result = await emitWithReply<SoundingsQueryResult>(
    events,
    "pi:soundings:query",
    { protocol: 1, requester: PI_TRIBUNE_REQUESTER, resolvedBy: "human" },
    SOUNDINGS_QUERY_TIMEOUT_MS,
  );
  if (!result) return [];
  const cap = Math.max(1, Math.min(MAX_RESOLUTION_LIST_LIMIT, Math.trunc(limit)));
  return [...result.records].sort((a, b) => (b.answeredAt ?? b.updatedAt) - (a.answeredAt ?? a.updatedAt)).slice(0, cap);
}
