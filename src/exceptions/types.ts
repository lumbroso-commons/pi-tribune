/**
 * Bill of Exceptions record shape (ADR-0002 `QST-APPEALS-DOCKET`, Option
 * B+; naming per Graphite 4's research, pending Mint 5 vetting).
 *
 * A pure evidentiary record of a Worker's appeal against a Tier-1 "deny" —
 * filing one never reopens, reverses, or softens the block it responds to.
 * Correlated to its originating `CaseLedgerRecord` by `blockedToolCallId`.
 *
 * The counterfactual trace ("the five moves after the appeal") is
 * deliberately NOT a field here: it's a read-time slice over the Case
 * Ledger itself (`src/ledger/counterfactual.ts`'s `subsequentMoves`),
 * computed on demand rather than duplicated into this file — the ledger
 * already has the data, in order, for free.
 */
export interface BillOfExceptionsRecord {
  /** `tribune-<8 hex chars>`, same shape as `CaseLedgerRecord.id`. */
  id: string;
  /** ISO-8601, when the appeal was filed — not when the block itself happened (that's on the correlated `CaseLedgerRecord`). */
  filedAt: string;
  sessionId: string;
  /** The `toolCallId` of the Tier-1 "deny" `CaseLedgerRecord` this appeals. */
  blockedToolCallId: string;
  tool: string;
  /**
   * The Statute rule's raw text, when the block matched a user-configured
   * rule. Absent for a self-protection block — those are deliberately
   * never appealable (ADR-0001 Decision item 1: non-overridable, not a
   * rule a human can revise through this mechanism). This is the
   * aggregation key `exceptionsByRule` groups on.
   */
  matchedRuleRaw?: string;
  tier1Reason: string;
  /** `ctx.model?.id` of the Worker that filed this appeal, when Pi reports one. */
  workerModel?: string;
  /** `familyOf(ctx.model)` (`src/shared/model-family.ts`) of the Worker that filed this appeal — the aggregation key `exceptionsByRule`'s `families` groups on; see `CaseLedgerRecord.workerFamily`'s own header for why this is distinct from `workerModel`. */
  workerFamily?: string;
  /** What the Worker says is wrong with the block. Required — grounds-first, never a bare objection. */
  grounds: string;
  /** What the Worker says would have made the call acceptable. Required — forces a concrete counter-proposal, mirroring the Magistrate/Appellate schema's own grounds-before-verdict ordering. */
  wouldHaveBeenAcceptable: string;
}

export interface ExceptionsRollFile {
  exceptions: BillOfExceptionsRecord[];
}
