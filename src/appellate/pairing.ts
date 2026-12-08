/**
 * Pairs a Tier-2-reviewed `TortLedgerRecord` with its matching
 * `PostExecutionOutcomeRecord` by `toolCallId`, from a session's raw
 * ledger lines (ADR-0002, Milestone 3b).
 *
 * Only calls the Magistrate actually judged are reviewable: a Tier-1
 * `deny` or an un-mediated `allow` never produced a claim worth
 * fact-checking, and a call that never executed (`deny`, or Tier 2's own
 * `inquire`/a human's `deny`) never produced a matching outcome line
 * either — both are correctly absent from the result, not a bug.
 */
import { isPostExecutionOutcomeRecord } from "../ledger/types.ts";
import type { AnyLedgerRecord, PostExecutionOutcomeRecord, TortLedgerRecord } from "../ledger/types.ts";

export interface ReviewablePair {
  evaluation: TortLedgerRecord;
  outcome: PostExecutionOutcomeRecord;
}

export function findReviewablePairs(records: AnyLedgerRecord[]): ReviewablePair[] {
  const evaluationsByToolCallId = new Map<string, TortLedgerRecord>();
  for (const record of records) {
    if (!isPostExecutionOutcomeRecord(record) && record.magistrateVerdict !== undefined) {
      evaluationsByToolCallId.set(record.toolCallId, record);
    }
  }

  const pairs: ReviewablePair[] = [];
  for (const record of records) {
    if (!isPostExecutionOutcomeRecord(record)) continue;
    const evaluation = evaluationsByToolCallId.get(record.toolCallId);
    if (evaluation) pairs.push({ evaluation, outcome: record });
  }
  return pairs;
}
