import { describe, expect, it } from "vitest";
import { subsequentMoves } from "../../src/ledger/counterfactual.ts";
import type { AnyLedgerRecord, CaseLedgerRecord, PostExecutionOutcomeRecord } from "../../src/ledger/types.ts";

function call(toolCallId: string, overrides: Partial<CaseLedgerRecord> = {}): CaseLedgerRecord {
  return {
    id: `tribune-${toolCallId}`,
    timestamp: "2026-12-10T00:00:00.000Z",
    sessionId: "s1",
    toolCallId,
    tool: "bash",
    input: { command: "echo hi" },
    tier1Disposition: "allow",
    tier1Reason: "no matching rule",
    ...overrides,
  };
}

function outcome(toolCallId: string): PostExecutionOutcomeRecord {
  return {
    kind: "post_execution_outcome",
    id: `tribune-outcome-${toolCallId}`,
    timestamp: "2026-12-10T00:00:01.000Z",
    sessionId: "s1",
    toolCallId,
    tool: "bash",
    isError: false,
  };
}

describe("subsequentMoves", () => {
  it("returns an empty array when the blocked toolCallId isn't in the records at all", () => {
    const records: AnyLedgerRecord[] = [call("t1"), call("t2")];
    expect(subsequentMoves(records, "nonexistent", 5)).toEqual([]);
  });

  it("returns an empty array for an empty ledger", () => {
    expect(subsequentMoves([], "t1", 5)).toEqual([]);
  });

  it("returns the up-to-n tool-call evaluations that follow the blocked call, in order", () => {
    const blocked = call("t1", { tier1Disposition: "deny", tier1Reason: "matched deny rule" });
    const records: AnyLedgerRecord[] = [blocked, call("t2"), call("t3"), call("t4")];

    expect(subsequentMoves(records, "t1", 2).map((r) => r.toolCallId)).toEqual(["t2", "t3"]);
  });

  it("stops at the end of the ledger when fewer than n moves follow the block", () => {
    const blocked = call("t1", { tier1Disposition: "deny" });
    const records: AnyLedgerRecord[] = [blocked, call("t2")];

    expect(subsequentMoves(records, "t1", 5).map((r) => r.toolCallId)).toEqual(["t2"]);
  });

  it("never includes records before the blocked call", () => {
    const blocked = call("t2", { tier1Disposition: "deny" });
    const records: AnyLedgerRecord[] = [call("t1"), blocked, call("t3")];

    expect(subsequentMoves(records, "t2", 5).map((r) => r.toolCallId)).toEqual(["t3"]);
  });

  it("skips post_execution_outcome lines rather than counting them as moves -- they report what happened to an already-counted call, not a new one", () => {
    const blocked = call("t1", { tier1Disposition: "deny" });
    // t2's own outcome line interleaves between t2's evaluation and t3's --
    // exactly how src/index.ts actually writes the ledger (tool_call, then
    // tool_result once the call executes).
    const records: AnyLedgerRecord[] = [blocked, call("t2"), outcome("t2"), call("t3"), outcome("t3")];

    const moves = subsequentMoves(records, "t1", 2);
    expect(moves.map((r) => r.toolCallId)).toEqual(["t2", "t3"]);
  });

  describe("Regression tests", () => {
    it("excludeTools skips a named tool's own calls without consuming a slot in the window (fixes a filing tool polluting its own counterfactual trace, Graphite 4's live Pi v1.8.0 catch 2026-12-10)", () => {
      // The regression this guards: src/exceptions/exception-tool.ts's own
      // tribune_exception call used to get logged right after the block it
      // responded to, so the Worker's "first move" was reported as
      // filing the exception itself -- never a real subsequent action.
      const blocked = call("t1", { tier1Disposition: "deny" });
      const records: AnyLedgerRecord[] = [blocked, call("t-exception", { tool: "tribune_exception" }), call("t2"), call("t3")];

      const moves = subsequentMoves(records, "t1", 2, { excludeTools: ["tribune_exception"] });

      expect(moves.map((r) => r.toolCallId)).toEqual(["t2", "t3"]);
    });

    it("excludeTools absent (the default) behaves exactly as before -- no exclusion", () => {
      const blocked = call("t1", { tier1Disposition: "deny" });
      const records: AnyLedgerRecord[] = [blocked, call("t-exception", { tool: "tribune_exception" }), call("t2")];

      expect(subsequentMoves(records, "t1", 2).map((r) => r.toolCallId)).toEqual(["t-exception", "t2"]);
    });
  });
});
