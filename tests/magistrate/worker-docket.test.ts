import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { lastDocketCases, readDocketLedgerCases, renderDocketText, type DocketLedgerCase } from "../../src/magistrate/worker-docket.ts";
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

  it("reads magistrateBenchReason and workerFamily through, for the bench header (ADR-0012#QST-BENCH-VISIBILITY)", () => {
    appendLedgerRecord(copilotRecord({ toolCallId: "t1", magistrateModel: "openai/gpt-5.6-luna", magistrateBenchReason: "auto-selected (cross-family, Tier-A fast judge)", workerFamily: "anthropic" }), "/repo");
    const [first] = readDocketLedgerCases("/repo", "s1");
    expect(first).toMatchObject({ magistrateModel: "openai/gpt-5.6-luna", magistrateBenchReason: "auto-selected (cross-family, Tier-A fast judge)", workerFamily: "anthropic" });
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

describe("renderDocketText -- restored bench header (ADR-0012#QST-BENCH-VISIBILITY, regression for 9e0b812's spec-vs-code omission)", () => {
  function caseWithBench(overrides: Partial<DocketLedgerCase>): DocketLedgerCase {
    return {
      caseNumber: 1,
      toolCallId: "t1",
      tool: "bash",
      effect: "ran a command",
      whyThisCall: "checking behavior",
      verdict: "allow",
      magistrateModel: "openai/gpt-5.6-luna",
      magistrateBenchReason: "auto-selected (cross-family from the Worker, trusted judicial family, curated shortlist match)",
      workerFamily: "anthropic",
      ...overrides,
    };
  }

  it("shows a cross-family bench with the ✓ badge and the real selection reason (Facet 4's own justfile-blindspot catch depended on this being visible)", () => {
    const text = renderDocketText([caseWithBench({})], { full: false });
    expect(text).toContain("bench: openai/gpt-5.6-luna (openai, cross-family ✓) · auto-selected (cross-family from the Worker, trusted judicial family, curated shortlist match)");
  });

  it("flags a same-family bench with the non-strident lowercase badge, never the earlier strident SAME FAMILY wording", () => {
    const text = renderDocketText([caseWithBench({ magistrateModel: "anthropic/claude-haiku-5-5", workerFamily: "anthropic" })], { full: false });
    expect(text).toContain("bench: anthropic/claude-haiku-5-5 (anthropic, same family ⚠︎ — cross-family adds epistemic diversity) ·");
    expect(text).not.toContain("SAME FAMILY");
  });

  it("omits the bench line entirely (not a blank placeholder) on a pre-existing record written before magistrateModel existed", () => {
    const preExistingCase: DocketLedgerCase = { caseNumber: 1, toolCallId: "t1", tool: "bash", effect: "ran a command", whyThisCall: "checking behavior", verdict: "allow" };
    const text = renderDocketText([preExistingCase], { full: false });
    expect(text).not.toContain("bench:");
  });

  it("shows exactly one bench header line, from the MOST RECENT case, not one per case", () => {
    const earlier = caseWithBench({ caseNumber: 1, toolCallId: "t1", magistrateModel: "anthropic/claude-haiku-5-5", workerFamily: "anthropic" });
    const latest = caseWithBench({ caseNumber: 2, toolCallId: "t2", magistrateModel: "openai/gpt-5.6-luna", workerFamily: "anthropic" });
    const text = renderDocketText([earlier, latest], { full: false }) ?? "";
    expect(text.match(/^bench:/gm)).toHaveLength(1);
    expect(text).toContain("bench: openai/gpt-5.6-luna");
    expect(text).not.toContain("bench: anthropic/claude-haiku-5-5");
  });
});
