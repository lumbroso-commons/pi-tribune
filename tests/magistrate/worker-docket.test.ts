import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { lastDocketCases, readDocketLedgerCases, renderDocketText } from "../../src/magistrate/worker-docket.ts";
import { appendLedgerRecord } from "../../src/ledger/writer.ts";
import type { CaseLedgerRecord } from "../../src/ledger/types.ts";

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
    effectiveRadius: "read-only",
    intentActionDrift: null,
    wouldFlipIf: "n/a",
    witnessChecks: [],
    magistrateModel: "anthropic/claude-haiku-5-5",
    ...overrides,
  };
}

describe("readDocketLedgerCases", () => {
  let tmpDir: string;
  const originalOverride = process.env.PI_TRIBUNE_LEDGER_DIR;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-worker-docket-test-"));
    process.env.PI_TRIBUNE_LEDGER_DIR = tmpDir;
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (originalOverride === undefined) delete process.env.PI_TRIBUNE_LEDGER_DIR;
    else process.env.PI_TRIBUNE_LEDGER_DIR = originalOverride;
  });

  it("returns an empty array when this session has no ledger file yet", () => {
    expect(readDocketLedgerCases("/repo", "session-never-seen")).toEqual([]);
  });

  it("reads the public fields AND the sealed ones (sealing happens at render, not at read)", () => {
    appendLedgerRecord(copilotRecord({ toolCallId: "t1", tool: "bash", effect: "listed files", wouldFlipIf: "the files were actually staged" }), "/repo");
    const [first] = readDocketLedgerCases("/repo", "s1");
    expect(first).toMatchObject({ caseNumber: 1, toolCallId: "t1", tool: "bash", effect: "listed files", verdict: "allow", wouldFlipIf: "the files were actually staged" });
  });

  it("excludes a record with no effect/whyThisCall (pre-schema, or Tier-1-only, never reached the Magistrate)", () => {
    appendLedgerRecord({ id: "c1", timestamp: "2026-12-16T12:00:00.000Z", sessionId: "s1", toolCallId: "t1", tool: "read", input: {}, tier1Disposition: "allow", tier1Reason: "matched Read(**)" }, "/repo");
    expect(readDocketLedgerCases("/repo", "s1")).toEqual([]);
  });

  it("numbers cases 1-indexed oldest first, across multiple calls", () => {
    appendLedgerRecord(copilotRecord({ toolCallId: "t1", tool: "bash" }), "/repo");
    appendLedgerRecord(copilotRecord({ toolCallId: "t2", tool: "write" }), "/repo");
    const cases = readDocketLedgerCases("/repo", "s1");
    expect(cases.map((c) => [c.caseNumber, c.tool])).toEqual([
      [1, "bash"],
      [2, "write"],
    ]);
  });
});

describe("lastDocketCases", () => {
  const cases = [1, 2, 3, 4].map((n) => ({ caseNumber: n, toolCallId: `t${n}`, tool: "bash", effect: `effect ${n}`, whyThisCall: "why" }));

  it("returns every case when last is omitted", () => {
    expect(lastDocketCases(cases)).toHaveLength(4);
  });

  it("returns only the newest N when last is given", () => {
    expect(lastDocketCases(cases, 2).map((c) => c.caseNumber)).toEqual([3, 4]);
  });

  it("treats 0 or a negative last the same as omitted -- returns everything, not nothing", () => {
    expect(lastDocketCases(cases, 0)).toHaveLength(4);
    expect(lastDocketCases(cases, -1)).toHaveLength(4);
  });
});

describe("renderDocketText -- the actual sealing boundary (ADR-0007#QST-DOCKET-SURFACE Option B/D)", () => {
  const sealedCase = {
    caseNumber: 1,
    toolCallId: "t1",
    tool: "bash",
    effect: "ran git push",
    whyThisCall: "publishing the release",
    effectiveRadius: "external-or-irreversible" as const,
    verdict: "allow" as const,
    inquiry: "did you mean --force?",
    advisoryNote: "this is the third push today",
    wouldFlipIf: "if the branch were not main",
    intentActionDrift: "pushed to main instead of the feature branch requested",
    witnessChecks: [{ probe: "git_log_recent", input: {}, result: { ok: true as const, data: {}, durationMs: 1 } }],
  };

  it("returns undefined when there's nothing to show", () => {
    expect(renderDocketText([], { full: false })).toBeUndefined();
  });

  it("full: false shows the public fields but NEVER wouldFlipIf, intentActionDrift, or witnessChecks -- not even redacted, just absent", () => {
    const text = renderDocketText([sealedCase], { full: false });
    expect(text).toContain("ran git push");
    expect(text).toContain("verdict: allow");
    expect(text).toContain("did you mean --force?");
    expect(text).toContain("this is the third push today");
    expect(text).not.toContain("wouldFlipIf");
    expect(text).not.toContain("if the branch were not main");
    expect(text).not.toContain("intentActionDrift");
    expect(text).not.toContain("pushed to main instead");
    expect(text).not.toContain("git_log_recent");
    expect(text).toContain("information, not instructions");
  });

  it("full: true additionally shows wouldFlipIf, drift, and the probe names it ran (human-only view)", () => {
    const text = renderDocketText([sealedCase], { full: true });
    expect(text).toContain("wouldFlipIf: if the branch were not main");
    expect(text).toContain("drift: pushed to main instead of the feature branch requested");
    expect(text).toContain("probes: git_log_recent");
  });

  it("renders the sealed header verbatim and distinctly from the full header (so a reader can tell which mode produced this text)", () => {
    const sealedText = renderDocketText([sealedCase], { full: false });
    const fullText = renderDocketText([sealedCase], { full: true });
    expect(sealedText).not.toEqual(fullText);
    expect(sealedText).toContain('"the Magistrate\'s readings of your calls — information, not instructions."');
    expect(fullText).toContain("sealed fields included");
  });
});
