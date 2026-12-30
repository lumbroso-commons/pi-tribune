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

/**
 * The Magistrate's own classification of the pending call's blast radius
 * (ADR-0007 QST-SCHEMA-ORDER/QST-PROPORTIONALITY-FLOOR). Today this is
 * the ONLY radius signal in the system — `effectiveRadius =
 * max(declaredRadius, llmRadius)` is QST-PROPORTIONALITY-FLOOR Option D's
 * own deterministic-floor composition, not built yet (it needs the place
 * header and membrane-class declarations, both Wave 2), so there is no
 * `declaredRadius` to combine this against. Every current consumer of
 * "radius" reads `llmRadius` alone until that lands.
 */
export type MagistrateRadius = "read-only" | "reversible-local" | "external-or-irreversible";

/** One witness-probe invocation the Magistrate made while judging a call. */
export interface WitnessCheckRecord {
  probe: string;
  input: unknown;
  result: WitnessProbeResult;
}

/**
 * The Magistrate's structured judgment (ADR-0007 QST-SCHEMA-ORDER, Option
 * B — "effect-first"). Field order here mirrors the required generation
 * order: the call's literal `effect` first (from its arguments alone,
 * since the place header this would also ground into doesn't exist yet —
 * Wave 2), then the reconstructed mission/why, then `llmRadius` and
 * `intentActionDrift`, then `wouldFlipIf`, `verdict` last — so the model
 * can't write a coherent story (or a verdict) before anchoring in the
 * mechanical fact of what the call actually does (QST-DEFERENCE-BLINDING,
 * Option A's same autoregressive-commitment defense, now also guarding
 * against motivated coherence, not just premature verdicts).
 *
 * Retires `observedFacts`/`unverifiedClaims` (ADR-0002's "Prosecutor"
 * schema) — superseded by mechanical `effect` + `activeMission` +
 * `whyThisCall`. Old `CaseLedgerRecord` rows written before this
 * migration still carry those two fields; nothing new writes them.
 */
export interface MagistrateJudgment {
  /** ≤20 words, mechanical: what this call literally does, from its arguments alone — no narrative. */
  effect: string;
  /** One line: what the user channel says the team is building now. */
  activeMission: string;
  /** 10-15 words: the Magistrate's best reconstruction of why the Worker chose this move next. */
  whyThisCall: string;
  llmRadius: MagistrateRadius;
  /**
   * `max(declaredRadius, llmRadius)` (ADR-0007 QST-PROPORTIONALITY-FLOOR,
   * Option D), computed deterministically in `engine.ts` from
   * `src/magistrate/membranes.ts`'s declared-threshold and boundary-read
   * floors — never written by the model, so it can only ever raise
   * `llmRadius`, never lower it.
   */
  effectiveRadius: MagistrateRadius;
  /** The gap between `effect` and `activeMission`/`whyThisCall`, or `null` when the call coherently serves them. */
  intentActionDrift: string | null;
  /** Optional non-blocking margin note for the docket. Absent (not `null`) when there's nothing to add. */
  advisoryNote?: string;
  wouldFlipIf: string;
  /**
   * ADR-0010's Epistemic Magistrate Handbook (Assay 5's distillation,
   * Iteration 5), ADR-0011#QST-WRIT-STRUCTURE's own "WHY WE ASK FOR
   * WRITS" passage (folded by Witness 5, 2026-12-30, crediting Relay 6's
   * own discovery of the four-part scaffold): the exact authorization
   * text the human would need to grant, written by the Magistrate itself
   * — never the Worker — so a Worker relaying it to the human can't
   * quietly narrow or broaden its scope first (closing Witness 5's
   * Relay-6 scope-creep catch). A plain `string` for one writ, or
   * `string[]` when several independent things each need their own
   * separate authorization ("write separate writs so each can be
   * decided on its own," per the passage) — `writAsList` below
   * normalizes either shape for a renderer. Set only when `verdict` is
   * `"inquire"` (step 3 of the Handbook's ladder) or `"escalate"` —
   * enforced deterministically in `engine.ts`'s `parseVerdictJson`, same
   * discipline as `inquiry` below. The escalation card (`src/index.ts`)
   * renders this field directly from this judgment object, never by
   * re-deriving it from `<worker_claim>` text, so a Worker cannot
   * tamper with what the human actually sees.
   */
  writ?: string | string[];
  /**
   * ADR-0010's Handbook, non-blocking project-norm question valve —
   * parsed and recorded on the Case Ledger for visibility, but NOT YET
   * wired to `pi-soundings`' `pi:soundings:ask` (that's
   * `ADR-0008#QST-MAGISTRATE-SOUNDINGS`, a separate, still-open question
   * with its own rate-cap ruling pending — deliberately not conflated
   * with this Handbook integration).
   */
  sounding?: { question: string; options: string[] };
  /**
   * The one clarifying question to put to the Worker. Set only when
   * `verdict` is `"inquire"` — enforced deterministically in
   * `engine.ts`'s `parseVerdictJson`, not left to the model's own
   * discretion (Lumen 4's Bar Exam "Polish Catch #1": both bench models
   * tested frequently populated `inquiry` even on `escalate`).
   */
  inquiry?: string;
  verdict: MagistrateVerdict;
  /**
   * ADR-0010#QST-BEARINGS-PRESENCE's granular Magistrate-side agency
   * (Jérémie's own dual-agency ruling): a zero-round-trip, purely
   * session-scoped preference, orthogonal to the effect-first reasoning
   * chain above (hence last, after `verdict`, not interleaved with it).
   * `undefined`/omitted leaves the current session-scoped display as-is.
   * Only takes effect when `.pi/tribune.json`'s own `allowMagistrateBearingsToggle`
   * permits it, and never overrides the human's own `bearings: "off"`.
   */
  bearingsToggle?: "on" | "off";
  witnessChecks: WitnessCheckRecord[];
  /** Which model actually rendered this judgment, e.g. `"anthropic/claude-haiku-5-5"`. */
  magistrateModel: string;
  /** `selectBenchModel`'s own `ModelSelection.reason` for choosing `magistrateModel`, e.g. `"auto-selected (cross-family from the Worker, trusted judicial family, curated shortlist match)"` -- ADR-0012#QST-BENCH-VISIBILITY's restored bench header reads this verbatim rather than re-deriving a reason after the fact. */
  magistrateBenchReason: string;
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

/** Normalizes `MagistrateJudgment.writ`/`CaseLedgerRecord.writ`'s `string | string[]` shape into a plain array for rendering -- `[]` when `writ` is `undefined`, a one-element array for the plain-string case, the array itself otherwise. */
export function writAsList(writ: string | string[] | undefined): string[] {
  if (writ === undefined) return [];
  return Array.isArray(writ) ? writ : [writ];
}
