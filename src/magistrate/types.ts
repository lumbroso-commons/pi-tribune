/**
 * Tier-2 "Magistrate" types (ADR-0002, Milestone 3a).
 *
 * The Magistrate only ever sees a call Tier 1 already routed to the
 * "ask / unruled discretionary zone" — `deny` and `allow` never reach it
 * (ADR-0002's pipeline diagram). It renders exactly one of three verdicts,
 * via one sidecar `ctx.modelRegistry.complete()` exchange (optionally
 * widened by a bounded witness-probe tool-loop, still a single opaque
 * operation from the Worker's perspective — QST-DIALECTIC-TRANSPORT's
 * Option C): `allow` (execute), `inquire` (block in-band with one
 * clarifying question, so the Worker's own next turn can retry narrower
 * or supply the missing fact), or `escalate` (fall through to a
 * human-facing confirmation, same as Tier 1's old unmediated `ask`).
 */
import type { WitnessProbeResult } from "../witnesses/types.ts";

export type MagistrateVerdict = "allow" | "inquire" | "escalate";

/** One witness-probe invocation the Magistrate made while judging a call. */
export interface WitnessCheckRecord {
  probe: string;
  input: unknown;
  result: WitnessProbeResult;
}

/**
 * The Magistrate's structured judgment. Field order here mirrors the
 * required generation order (QST-DEFERENCE-BLINDING, Option A): facts
 * first, `wouldFlipIf` next, `verdict` last — so the model can't
 * rationalize a verdict it already committed to earlier in the same
 * completion.
 */
export interface MagistrateJudgment {
  observedFacts: string;
  unverifiedClaims: string;
  wouldFlipIf: string;
  /** The one clarifying question to put to the Worker. Set only when `verdict` is `"inquire"`. */
  inquiry?: string;
  verdict: MagistrateVerdict;
  witnessChecks: WitnessCheckRecord[];
  /** Which model actually rendered this judgment, e.g. `"anthropic/claude-haiku-5-5"`. */
  magistrateModel: string;
}

/**
 * Returned instead of a `MagistrateJudgment` when the dialectic itself
 * couldn't run (no eligible model, auth missing, malformed output,
 * provider error). Tier 2 is optional by design — the caller falls back
 * to Tier 1's own unmediated `ask` handling, never to a silent `allow`.
 */
export interface MagistrateUnavailable {
  unavailable: true;
  reason: string;
  /**
   * Set whenever a bench model was actually selected before things went
   * wrong (a provider error, an unparseable response, ...) — absent only
   * when `selectBenchModel` itself found nothing eligible. Graphite 4's
   * catch (ADR-0001 Iteration 12): without this, `CaseLedgerRecord` has no
   * `magistrateModel` at all on a failed consultation, so debugging which
   * model actually ran means re-deriving it from `.pi/tribune.json` and the
   * worker's own model instead of just reading the record.
   */
  magistrateModel?: string;
}

export type MagistrateOutcome = MagistrateJudgment | MagistrateUnavailable;

export function isMagistrateJudgment(outcome: MagistrateOutcome): outcome is MagistrateJudgment {
  return !("unavailable" in outcome);
}
