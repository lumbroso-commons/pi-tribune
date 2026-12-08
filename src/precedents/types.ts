/**
 * Persisted ICL precedent types (ADR-0002 `QST-APPELLATE-CADENCE`, Option
 * B: tightening precedents auto-apply immediately; loosening precedents
 * always require human ratification via `/tribune review`).
 *
 * `active`/`ratified`/`rejectedAt` are three independent booleans/fields,
 * not a single enum, because the asymmetric design genuinely has four
 * reachable states a `"pending" | "active" | "rejected"` enum would blur
 * together:
 *   - an auto-applied tightening: `active: true`, `ratified` absent —
 *     already influencing the Magistrate, nobody has looked at it yet;
 *   - a human-approved tightening or loosening: `active: true,
 *     ratified: true` — influencing the Magistrate AND reviewed;
 *   - a pending proposal (every loosening, or a tightening proposed while
 *     the unratified-tightening cap below is full): `active: false`,
 *     `ratified`/`rejectedAt` absent — awaiting a human's first look;
 *   - a rejected proposal: `active: false`, `rejectedAt` set — a human
 *     said no; kept for provenance, never reconsidered automatically.
 */
import type { PrecedentType } from "../appellate/types.ts";

export interface Precedent {
  id: string;
  type: PrecedentType;
  question: string;
  rationale: string;
  proposedAt: string;
  sourceSessionId: string;
  sourceToolCallId: string;
  /** Currently fed into the Magistrate's system prompt. */
  active: boolean;
  /** Set once a human has explicitly approved this precedent. Absent for an auto-applied tightening nobody has reviewed yet — see `store.ts`'s unratified-tightening cap, which counts exactly this absence. */
  ratified?: boolean;
  /** Set when a human explicitly rejected a pending proposal. Stays `active: false` forever once set. */
  rejectedAt?: string;
}

export interface PrecedentsFile {
  precedents: Precedent[];
}
