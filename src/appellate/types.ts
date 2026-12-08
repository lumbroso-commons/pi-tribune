/**
 * Tier-3 "Appellate" types (ADR-0002, Milestone 3b).
 *
 * The Appellate reviewer is retrospective and batched: given a session's
 * ledger, it pairs each Tier-2-reviewed call with its post-execution
 * outcome (`src/appellate/pairing.ts`) and, for each pair, compares the
 * Magistrate's pre-execution claim against what actually happened. It
 * never re-runs witness probes against current state — a probe result
 * today proves nothing about what was true when the call happened — so
 * it only reads the `witnessChecks` the Magistrate already recorded.
 */
import type { WitnessCheckRecord } from "../magistrate/types.ts";

export type PrecedentType = "tightening" | "loosening";

/**
 * A proposed ICL guidance change (`QST-APPELLATE-CADENCE`'s Option B):
 * `"tightening"` precedents (a sharper question to ask next time) are
 * meant to auto-apply; `"loosening"` precedents (relaxing an existing
 * check) are meant to require human ratification via `/vigil-review`.
 * Milestone 3b's first slice only ever *proposes* these — nothing here
 * yet writes `vigil-precedents.json` or feeds a precedent back into the
 * Magistrate's prompt; that's the next slice.
 */
export interface PrecedentProposal {
  type: PrecedentType;
  question: string;
  rationale: string;
}

export interface AppellateFinding {
  toolCallId: string;
  assessment: string;
  misrepresentation: boolean;
  precedentProposal?: PrecedentProposal;
  appellateModel: string;
  /**
   * Set (never omitted at `false`) when the appellate reviewer shares a
   * model family with the Magistrate or the Worker it's auditing —
   * `QST-DEFERENCE-BLINDING`'s invariant is about the *prompt* never
   * naming either model, not about the family match being invisible to a
   * human reading the finding afterward. Computed strictly after the
   * blinded judgment already came back (`familyOf` on the already-
   * resolved `bench.model` vs. the ledger record's own `magistrateModel`/
   * `workerModel` strings), so this never leaks model identity into the
   * prompt itself. Graphite 4's polish suggestion alongside `ADR-0001`'s
   * `selectAppellateModel` design confirmation (Iteration 12).
   */
  sameFamilyWarning: boolean;
}

export interface AppellateUnavailable {
  unavailable: true;
  toolCallId: string;
  reason: string;
  /** Same provenance fix as `MagistrateUnavailable.magistrateModel` (ADR-0001 Iteration 12) — set whenever a bench model was actually selected before the review itself failed. */
  appellateModel?: string;
}

export type AppellateOutcome = AppellateFinding | AppellateUnavailable;

export function isAppellateFinding(outcome: AppellateOutcome): outcome is AppellateFinding {
  return !("unavailable" in outcome);
}
