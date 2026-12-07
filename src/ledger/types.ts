/**
 * Tort Ledger record shape (ADR-0002 QST-TORT-LEDGER-SCOPE, COD worked
 * example).
 *
 * Milestone 2 shipped only the fields Tier 1 itself knows. Milestone 3a
 * (Tier-2 Magistrate, `src/magistrate/`) adds the real Tier-2 fields below
 * — named to match what `src/magistrate/types.ts`'s `MagistrateJudgment`
 * actually produces (`observedFacts`/`unverifiedClaims`/`wouldFlipIf`/
 * `inquiry`/`magistrateVerdict`/`witnessChecks`/`magistrateModel`), which
 * supersedes this header's own Milestone-2-era placeholder names
 * (`workerRepresentation`, `finalVerdict`, `ground`) — those were written
 * before the Magistrate's actual prompt schema (QST-DEFERENCE-BLINDING)
 * existed to check them against. `postExecutionOutcome` remains a true
 * Tier-3 field: nothing here yet tells the Appellate reviewer what
 * actually happened after a call executed.
 *
 * `humanDecision` is set only when Tier 2 escalated (or was unavailable)
 * and a human was shown the interactive confirm — recording what Tier 1's
 * own old code path never recorded, now that the ledger write happens
 * after the full decision resolves rather than before it.
 *
 * `parentToolCallId` is here per ADR-0002 Iteration 6 (`QST-CODEMODE-FLOOD`):
 * capturing codemode fan-out now, as a free byproduct of this schema, so a
 * future Tier 3 Appellate pass has real data to look at if that question's
 * "trusted, localized failure" threat model is ever revisited.
 */
import type { Disposition, PermissionRule } from "../statute/types.ts";
import type { MagistrateVerdict, WitnessCheckRecord } from "../magistrate/types.ts";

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
  /** Set only when Tier 1 said "ask" and the Magistrate actually rendered a judgment. */
  magistrateVerdict?: MagistrateVerdict;
  observedFacts?: string;
  unverifiedClaims?: string;
  wouldFlipIf?: string;
  inquiry?: string;
  witnessChecks?: WitnessCheckRecord[];
  magistrateModel?: string;
  /** Set instead of the fields above when Tier 2 couldn't run at all (no eligible model, provider error, ...). */
  magistrateUnavailable?: string;
  /** Set only when a human was actually shown an interactive confirm (Tier-2 escalate, or no Tier 2 available). */
  humanDecision?: "allow" | "deny";
}
