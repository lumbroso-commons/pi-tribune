import { describe, expect, it } from "vitest";
import { findReviewablePairs } from "../../src/appellate/pairing.ts";
import type { AnyLedgerRecord, PostExecutionOutcomeRecord, CaseLedgerRecord } from "../../src/ledger/types.ts";

function evaluation(overrides: Partial<CaseLedgerRecord>): CaseLedgerRecord {
  return {
    id: "tribune-eval",
    timestamp: "2026-12-07T12:00:00.000Z",
    sessionId: "s1",
    toolCallId: "t1",
    tool: "bash",
    input: {},
    tier1Disposition: "ask",
    tier1Reason: "test",
    ...overrides,
  };
}

function outcome(overrides: Partial<PostExecutionOutcomeRecord>): PostExecutionOutcomeRecord {
  return {
    kind: "post_execution_outcome",
    id: "tribune-outcome",
    timestamp: "2026-12-07T12:00:01.000Z",
    sessionId: "s1",
    toolCallId: "t1",
    tool: "bash",
    isError: false,
    ...overrides,
  };
}

describe("findReviewablePairs", () => {
  it("pairs a Magistrate-judged evaluation with its matching outcome by toolCallId", () => {
    const records: AnyLedgerRecord[] = [evaluation({ toolCallId: "t1", magistrateVerdict: "allow" }), outcome({ toolCallId: "t1" })];

    const pairs = findReviewablePairs(records);

    expect(pairs).toHaveLength(1);
    expect(pairs[0]?.evaluation.toolCallId).toBe("t1");
    expect(pairs[0]?.outcome.toolCallId).toBe("t1");
  });

  it("skips a call Tier 1 allowed or denied directly — one never judged by the Magistrate has no claim to fact-check", () => {
    const records: AnyLedgerRecord[] = [evaluation({ toolCallId: "t2", tier1Disposition: "allow" }), outcome({ toolCallId: "t2" })];

    expect(findReviewablePairs(records)).toHaveLength(0);
  });

  it("skips a Magistrate-judged call that never executed (inquire/deny) — there's no outcome line to pair it with", () => {
    const records: AnyLedgerRecord[] = [evaluation({ toolCallId: "t3", magistrateVerdict: "inquire" })];

    expect(findReviewablePairs(records)).toHaveLength(0);
  });

  it("pairs each call in a mixed session independently, by its own toolCallId, in outcome order", () => {
    const records: AnyLedgerRecord[] = [
      evaluation({ toolCallId: "t1", magistrateVerdict: "allow" }),
      evaluation({ toolCallId: "t2", magistrateVerdict: "escalate" }),
      outcome({ toolCallId: "t2", isError: true }),
      outcome({ toolCallId: "t1", isError: false }),
    ];

    const pairs = findReviewablePairs(records);

    expect(pairs.map((p) => p.outcome.toolCallId)).toEqual(["t2", "t1"]);
    expect(pairs.find((p) => p.outcome.toolCallId === "t2")?.evaluation.magistrateVerdict).toBe("escalate");
  });
});
