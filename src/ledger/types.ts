/**
 * Tort Ledger record shape (ADR-0002 QST-TORT-LEDGER-SCOPE, COD worked
 * example).
 *
 * This is deliberately the *Milestone 2* subset of that worked example:
 * `inquiry`, `workerRepresentation`, `witnessCheck`, `finalVerdict`,
 * `ground`, `wouldFlipIf`, and `postExecutionOutcome` are Tier 2 fields —
 * they don't exist yet because the Magistrate dialectic that would
 * populate them isn't built (Milestone 3). Writing fake placeholders for
 * them now would make the ledger lie about what actually happened; the
 * honest move is to only record what Tier 1 itself knows.
 *
 * `parentToolCallId` is here per ADR-0002 Iteration 6 (`QST-CODEMODE-FLOOD`):
 * capturing codemode fan-out now, as a free byproduct of this schema, so a
 * future Tier 3 Appellate pass has real data to look at if that question's
 * "trusted, localized failure" threat model is ever revisited.
 */
import type { Disposition, PermissionRule } from "../statute/types.ts";

export interface TortLedgerRecord {
  /** `vigil-<8 hex chars>`, matching the COD worked example's shape. */
  id: string;
  /** ISO-8601. */
  timestamp: string;
  sessionId: string;
  toolCallId: string;
  /** Set when a tool made this call on behalf of another (codemode's `ctx.executeTool()`). */
  parentToolCallId?: string;
  tool: string;
  input: unknown;
  /** `ctx.model?.id` at evaluation time, when Pi reports a current model. */
  workerModel?: string;
  tier1Disposition: Disposition;
  tier1Reason: string;
  selfProtected?: boolean;
  /** The rule that decided this, when one matched (absent for self-protection and the unmatched default). */
  matchedRule?: Pick<PermissionRule, "raw">;
}
