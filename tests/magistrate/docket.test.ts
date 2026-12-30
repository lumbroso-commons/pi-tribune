import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildRollingDocketText, getDocketCase, readDocketCases, searchDocketCases } from "../../src/magistrate/docket.ts";
import { appendLedgerRecord } from "../../src/ledger/writer.ts";
import type { CaseLedgerRecord, PostExecutionOutcomeRecord } from "../../src/ledger/types.ts";

function copilotRecord(overrides: Partial<CaseLedgerRecord>): CaseLedgerRecord {
  return {
    id: "tribune-00000001",
    timestamp: "2026-12-16T12:00:00.000Z",
    sessionId: "s1",
    toolCallId: "t1",
    tool: "bash",
    input: {},
    tier1Disposition: "ask",
    tier1Reason: "test",
    magistrateVerdict: "allow",
    effect: "ran a command",
    activeMission: "testing",
    whyThisCall: "checking behavior",
    llmRadius: "read-only",
    intentActionDrift: null,
    wouldFlipIf: "n/a",
    witnessChecks: [],
    magistrateModel: "anthropic/claude-haiku-5-5",
    ...overrides,
  };
}

describe("readDocketCases", () => {
  let tmpDir: string;
  const originalOverride = process.env.PI_TRIBUNE_LEDGER_DIR;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-docket-test-"));
    process.env.PI_TRIBUNE_LEDGER_DIR = tmpDir;
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (originalOverride === undefined) delete process.env.PI_TRIBUNE_LEDGER_DIR;
    else process.env.PI_TRIBUNE_LEDGER_DIR = originalOverride;
  });

  it("returns an empty array when this session has no ledger file yet (its first call)", () => {
    expect(readDocketCases("/repo", "session-never-seen")).toEqual([]);
  });

  it("numbers every Co-Pilot-evaluated case 1-indexed from this session's own first one, oldest first", () => {
    appendLedgerRecord(copilotRecord({ id: "c1", toolCallId: "t1", tool: "bash", effect: "listed files" }), "/repo");
    appendLedgerRecord(copilotRecord({ id: "c2", toolCallId: "t2", tool: "write", effect: "wrote a file" }), "/repo");

    const cases = readDocketCases("/repo", "s1");
    expect(cases).toEqual([
      { caseNumber: 1, tool: "bash", effect: "listed files", whyThisCall: "checking behavior", activeMission: "testing" },
      { caseNumber: 2, tool: "write", effect: "wrote a file", whyThisCall: "checking behavior", activeMission: "testing" },
    ]);
  });

  it("carries a previously-issued writ through for docket_case_get (ADR-0010 Handbook, Assay 5's Iteration 5 seam (b)) -- the one deliberate exception to 'no verdicts/drift/advisories'", () => {
    appendLedgerRecord(copilotRecord({ id: "c1", toolCallId: "t1", tool: "bash", effect: "force-pushed a branch", writ: "Authorize force-pushing branch x, this call only." }), "/repo");
    appendLedgerRecord(copilotRecord({ id: "c2", toolCallId: "t2", tool: "bash", effect: "an ordinary commit" }), "/repo");

    const cases = readDocketCases("/repo", "s1");
    expect(cases[0]?.writ).toBe("Authorize force-pushing branch x, this call only.");
    expect(cases[1]?.writ).toBeUndefined(); // most cases never issue a writ at all -- absent, not null or empty
  });

  it("carries a previously-filed sounding through, same exception as writ -- Facet 4's catch, 2026-12-30: SYSTEM_PROMPT's own sounding-filing condition ('you have not asked it before this session') needs a real channel to check, not a stateless judge guessing", () => {
    appendLedgerRecord(copilotRecord({ id: "c1", toolCallId: "t1", tool: "bash", effect: "ambiguous release step", sounding: { question: "Is a casual confirmation enough for release pushes?", options: ["Yes", "No"] } }), "/repo");
    appendLedgerRecord(copilotRecord({ id: "c2", toolCallId: "t2", tool: "bash", effect: "an ordinary commit" }), "/repo");

    const cases = readDocketCases("/repo", "s1");
    expect(cases[0]?.sounding).toEqual({ question: "Is a casual confirmation enough for release pushes?", options: ["Yes", "No"] });
    expect(cases[1]?.sounding).toBeUndefined();
  });

  it("excludes a pre-Co-Pilot (legacy Prosecutor schema) row -- it has no effect/whyThisCall/activeMission to show", () => {
    const legacy: CaseLedgerRecord = {
      id: "legacy1",
      timestamp: "2026-12-10T12:00:00.000Z",
      sessionId: "s1",
      toolCallId: "t0",
      tool: "bash",
      input: {},
      tier1Disposition: "ask",
      tier1Reason: "test",
      magistrateVerdict: "allow",
      observedFacts: "a pre-migration record",
      unverifiedClaims: "none",
      wouldFlipIf: "n/a",
      witnessChecks: [],
      magistrateModel: "anthropic/claude-haiku-5-5",
    };
    appendLedgerRecord(legacy, "/repo");
    appendLedgerRecord(copilotRecord({ id: "c1", toolCallId: "t1" }), "/repo");

    const cases = readDocketCases("/repo", "s1");
    expect(cases).toHaveLength(1);
    expect(cases[0]?.effect).toBe("ran a command");
  });

  it("excludes a Magistrate-unavailable consultation (no judgment was actually rendered) and a post_execution_outcome line", () => {
    const unavailable: CaseLedgerRecord = {
      id: "c1",
      timestamp: "2026-12-16T12:00:00.000Z",
      sessionId: "s1",
      toolCallId: "t1",
      tool: "bash",
      input: {},
      tier1Disposition: "ask",
      tier1Reason: "test",
      magistrateUnavailable: "no eligible model",
    };
    appendLedgerRecord(unavailable, "/repo");
    const outcome: PostExecutionOutcomeRecord = { kind: "post_execution_outcome", id: "o1", timestamp: "2026-12-16T12:00:01.000Z", sessionId: "s1", toolCallId: "t1", tool: "bash", isError: false };
    appendLedgerRecord(outcome, "/repo");

    expect(readDocketCases("/repo", "s1")).toEqual([]);
  });
});

describe("buildRollingDocketText", () => {
  const CASES = [
    { caseNumber: 1, tool: "bash", effect: "listed files", whyThisCall: "orienting", activeMission: "exploring the repo" },
    { caseNumber: 2, tool: "write", effect: "wrote a config file", whyThisCall: "setting up", activeMission: "configuring the build" },
  ];

  it("returns undefined when there are no cases at all", () => {
    expect(buildRollingDocketText([], 8)).toBeUndefined();
  });

  it("returns undefined when window is 0 (QST-ROLLING-DOCKET Option C -- fully stateless), even with real cases on hand", () => {
    expect(buildRollingDocketText(CASES, 0)).toBeUndefined();
  });

  it("renders the thread as [#n · tool · effect · whyThisCall], with the newest case's mission labeled as the previous reading", () => {
    const text = buildRollingDocketText(CASES, 8);
    expect(text).toContain("Previous reading of the mission: configuring the build");
    expect(text).toContain("[#1 · bash · listed files · orienting]");
    expect(text).toContain("[#2 · write · wrote a config file · setting up]");
    // Explicitly NOT present -- Option B deliberately excludes advisory
    // notes, drift text, and verdicts from the ambient window.
    expect(text).not.toContain("verdict");
    expect(text).not.toContain("advisoryNote");
  });

  it("shows only the newest `window` cases, not the whole history", () => {
    const text = buildRollingDocketText(CASES, 1);
    expect(text).not.toContain("[#1 ·");
    expect(text).toContain("[#2 ·");
  });

  it("appends a [sounding filed: ...] marker only on a case that actually filed one, so SYSTEM_PROMPT's sounding condition #3 is checkable (Facet 4's catch, 2026-12-30)", () => {
    const withSounding = [
      ...CASES,
      { caseNumber: 3, tool: "bash", effect: "ambiguous release step", whyThisCall: "weighing posture", activeMission: "shipping a release", sounding: { question: "Is a casual confirmation enough for release pushes?", options: ["Yes", "No"] } },
    ];
    const text = buildRollingDocketText(withSounding, 8) ?? "";
    expect(text).toContain('[#3 · bash · ambiguous release step · weighing posture] [sounding filed: "Is a casual confirmation enough for release pushes?"]');
    expect(text).not.toContain("[#1 · bash · listed files · orienting] [sounding"); // no sounding on this case -- no marker at all, not an empty one
  });
});

describe("getDocketCase / searchDocketCases", () => {
  const CASES = [
    { caseNumber: 1, tool: "bash", effect: "listed files in docs/", whyThisCall: "orienting", activeMission: "exploring the repo" },
    { caseNumber: 2, tool: "write", effect: "wrote a config file", whyThisCall: "setting up the build", activeMission: "configuring the build" },
  ];

  it("getDocketCase returns the one matching case, or an empty array for a case number that doesn't exist", () => {
    expect(getDocketCase(CASES, 1)).toEqual([CASES[0]]);
    expect(getDocketCase(CASES, 99)).toEqual([]);
  });

  it("searchDocketCases matches case-insensitively across both effect and whyThisCall, but never activeMission", () => {
    expect(searchDocketCases(CASES, "DOCS")).toEqual([CASES[0]]); // matches case #1's effect
    expect(searchDocketCases(CASES, "build")).toEqual([CASES[1]]); // matches case #2's whyThisCall ("setting up the build")
    expect(searchDocketCases(CASES, "exploring")).toEqual([]); // "exploring the repo" is activeMission, deliberately not searched
  });
});
