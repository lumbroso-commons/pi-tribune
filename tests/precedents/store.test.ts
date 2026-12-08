import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PrecedentProposal } from "../../src/appellate/types.ts";
import { precedentsFilePath } from "../../src/precedents/paths.ts";
import { UNRATIFIED_TIGHTENING_CAP, activePrecedents, loadPrecedents, pendingPrecedents, proposePrecedent, ratifyPrecedent, unreviewedPrecedents } from "../../src/precedents/store.ts";

const SOURCE = { sessionId: "s1", toolCallId: "t1" };

function proposal(overrides: Partial<PrecedentProposal> = {}): PrecedentProposal {
  return { type: "tightening", question: "Does this bash command write to any path under .ssh or .env?", rationale: "a read-only claim didn't check for redirection targets", ...overrides };
}

describe("proposePrecedent / loadPrecedents", () => {
  let tmpDir: string;
  const originalAgentDir = process.env.PI_CODING_AGENT_DIR;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-precedents-test-"));
    process.env.PI_CODING_AGENT_DIR = path.join(tmpDir, "agent-dir");
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (originalAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = originalAgentDir;
  });

  it("returns an empty list when no precedents file exists yet", () => {
    const cwd = path.join(tmpDir, "repo");
    expect(loadPrecedents(cwd)).toEqual([]);
  });

  it("auto-applies a tightening proposal immediately", () => {
    const cwd = path.join(tmpDir, "repo");
    const entry = proposePrecedent(cwd, proposal(), SOURCE);

    expect(entry.active).toBe(true);
    expect(entry.ratified).toBeUndefined();
    expect(activePrecedents(cwd)).toHaveLength(1);
    expect(pendingPrecedents(cwd)).toHaveLength(0);
  });

  it("queues a loosening proposal pending human ratification, never auto-applying it", () => {
    const cwd = path.join(tmpDir, "repo");
    const entry = proposePrecedent(cwd, proposal({ type: "loosening", question: "Is `just safe-commit`'s internal `git restore --staged .` actually benign?" }), SOURCE);

    expect(entry.active).toBe(false);
    expect(activePrecedents(cwd)).toHaveLength(0);
    expect(pendingPrecedents(cwd)).toHaveLength(1);
  });

  it("writes the precedents file with 0o600 permissions", () => {
    const cwd = path.join(tmpDir, "repo");
    proposePrecedent(cwd, proposal(), SOURCE);
    const mode = fs.statSync(precedentsFilePath(cwd)).mode & 0o777;
    expect(mode).toBe(0o600);
  });

  describe("Regression tests", () => {
    it("queues a tightening proposal instead of auto-applying once UNRATIFIED_TIGHTENING_CAP unratified tightenings are already active (ADR-0002 QST-APPELLATE-CADENCE's own flagged interpretive gap, closed in ADR-0001 Iteration 13)", () => {
      // The ADR's Recommendation only specifies the contingency ("cap
      // active unratified tightenings at K=5 and flip excess proposals to
      // human-ratified") without saying what counts against the cap.
      // Chosen reading: a tightening counts for as long as it is active
      // AND unreviewed -- so the 6th straight auto-applying proposal must
      // queue instead of silently exceeding the cap.
      const cwd = path.join(tmpDir, "repo");
      for (let i = 0; i < UNRATIFIED_TIGHTENING_CAP; i++) {
        const entry = proposePrecedent(cwd, proposal({ question: `question ${i}` }), SOURCE);
        expect(entry.active).toBe(true);
      }
      expect(activePrecedents(cwd)).toHaveLength(UNRATIFIED_TIGHTENING_CAP);

      const overCap = proposePrecedent(cwd, proposal({ question: "one too many" }), SOURCE);

      expect(overCap.active).toBe(false);
      expect(pendingPrecedents(cwd)).toHaveLength(1);
      expect(activePrecedents(cwd)).toHaveLength(UNRATIFIED_TIGHTENING_CAP);
    });

    it("frees a cap slot once a human ratifies an already-active, previously-unratified tightening — not just once one is rejected", () => {
      const cwd = path.join(tmpDir, "repo");
      const entries = [];
      for (let i = 0; i < UNRATIFIED_TIGHTENING_CAP; i++) {
        entries.push(proposePrecedent(cwd, proposal({ question: `question ${i}` }), SOURCE));
      }
      // A human reviews the backlog and explicitly approves one that was
      // already active -- this should count as "reviewed" even though it
      // never went through the pending queue.
      ratifyPrecedent(cwd, entries[0]!.id, "approve");

      const freed = proposePrecedent(cwd, proposal({ question: "fits now" }), SOURCE);

      expect(freed.active).toBe(true);
    });

    it("unreviewedPrecedents surfaces an auto-applied, unratified tightening, which pendingPrecedents alone misses (Graphite 4's cross-family catch on c4ddd00, ADR-0001 Iteration 14)", () => {
      // Bug: the ratification UI looped pendingPrecedents(cwd), which by
      // definition excludes every already-active entry -- so once
      // UNRATIFIED_TIGHTENING_CAP tightenings auto-applied, their cap
      // slots stayed permanently full with no command able to review or
      // free them, since nothing ever surfaced them to a human.
      const cwd = path.join(tmpDir, "repo");
      const autoApplied = proposePrecedent(cwd, proposal(), SOURCE);
      expect(autoApplied.active).toBe(true);

      expect(pendingPrecedents(cwd)).toHaveLength(0);
      expect(unreviewedPrecedents(cwd)).toHaveLength(1);
      expect(unreviewedPrecedents(cwd)[0]!.id).toBe(autoApplied.id);
    });

    it("unreviewedPrecedents excludes an already-ratified active tightening and a rejected proposal alike", () => {
      const cwd = path.join(tmpDir, "repo");
      const ratifiedTightening = proposePrecedent(cwd, proposal(), SOURCE);
      ratifyPrecedent(cwd, ratifiedTightening.id, "approve");
      const rejectedLoosening = proposePrecedent(cwd, proposal({ type: "loosening" }), SOURCE);
      ratifyPrecedent(cwd, rejectedLoosening.id, "reject");

      expect(unreviewedPrecedents(cwd)).toHaveLength(0);
    });

    it("never auto-applies a loosening proposal even when the tightening cap has room to spare", () => {
      const cwd = path.join(tmpDir, "repo");
      const entry = proposePrecedent(cwd, proposal({ type: "loosening" }), SOURCE);
      expect(entry.active).toBe(false);
    });

    it("degrades to an empty list, not a thrown error, when the precedents file is corrupt JSON", () => {
      const cwd = path.join(tmpDir, "repo");
      const filePath = precedentsFilePath(cwd);
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, "{not valid json");

      expect(loadPrecedents(cwd)).toEqual([]);
    });
  });
});

describe("ratifyPrecedent", () => {
  let tmpDir: string;
  const originalAgentDir = process.env.PI_CODING_AGENT_DIR;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-precedents-test-"));
    process.env.PI_CODING_AGENT_DIR = path.join(tmpDir, "agent-dir");
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (originalAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = originalAgentDir;
  });

  it("approving a pending loosening proposal activates it", () => {
    const cwd = path.join(tmpDir, "repo");
    const entry = proposePrecedent(cwd, proposal({ type: "loosening" }), SOURCE);

    const ratified = ratifyPrecedent(cwd, entry.id, "approve");

    expect(ratified?.active).toBe(true);
    expect(ratified?.ratified).toBe(true);
    expect(activePrecedents(cwd)).toHaveLength(1);
    expect(pendingPrecedents(cwd)).toHaveLength(0);
  });

  it("rejecting a pending proposal leaves it inactive forever, with a rejection timestamp", () => {
    const cwd = path.join(tmpDir, "repo");
    const entry = proposePrecedent(cwd, proposal({ type: "loosening" }), SOURCE);

    const rejected = ratifyPrecedent(cwd, entry.id, "reject");

    expect(rejected?.active).toBe(false);
    expect(rejected?.rejectedAt).toBeDefined();
    expect(pendingPrecedents(cwd)).toHaveLength(0);
    expect(activePrecedents(cwd)).toHaveLength(0);
  });

  it("returns undefined for an id that doesn't exist, without throwing", () => {
    const cwd = path.join(tmpDir, "repo");
    expect(ratifyPrecedent(cwd, "tribune-nonexistent", "approve")).toBeUndefined();
  });
});
