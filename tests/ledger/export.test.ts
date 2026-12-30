import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { exportLedgerFile, sanitizeRecordForExport } from "../../src/ledger/export.ts";
import type { PostExecutionOutcomeRecord, CaseLedgerRecord } from "../../src/ledger/types.ts";

function record(overrides: Partial<CaseLedgerRecord>): CaseLedgerRecord {
  return {
    id: "tribune-00000001",
    timestamp: "2026-12-07T12:00:00.000Z",
    sessionId: "session-abc",
    toolCallId: "t1",
    tool: "bash",
    input: {},
    tier1Disposition: "allow",
    tier1Reason: "test",
    ...overrides,
  };
}

describe("sanitizeRecordForExport", () => {
  it("never exports write/edit content, even when it contains no secret-shaped text at all", () => {
    // The point isn't pattern-matching here: a write/edit's content IS the
    // thing a denied .env/SSH-key write would contain verbatim, so it's
    // dropped unconditionally rather than scanned-and-maybe-kept.
    const r = record({ tool: "write", input: { path: ".env", content: "just plain prose, nothing secret-shaped" } });
    const sanitized = sanitizeRecordForExport(r);
    expect(sanitized.input).toEqual({ contentDropped: true, secretsRedacted: false });
  });

  it("redacts an OpenAI-shaped key embedded in a bash command", () => {
    const r = record({ tool: "bash", input: { command: "curl -H 'Authorization: Bearer sk-abcdefghij1234567890' https://api.example.com" } });
    const sanitized = sanitizeRecordForExport(r);
    expect(sanitized.input.secretsRedacted).toBe(true);
    expect(sanitized.input.preview).not.toContain("sk-abcdefghij1234567890");
    expect(sanitized.input.preview).toContain("[REDACTED]");
  });

  it("redacts a GitHub personal access token", () => {
    const r = record({ tool: "bash", input: { command: "git remote set-url origin https://ghp_1234567890abcdefghij1234567890abcdef@github.com/x/y.git" } });
    const sanitized = sanitizeRecordForExport(r);
    expect(sanitized.input.secretsRedacted).toBe(true);
    expect(sanitized.input.preview).not.toContain("ghp_1234567890abcdefghij1234567890abcdef");
  });

  it("leaves an ordinary, secret-free read path untouched", () => {
    const r = record({ tool: "read", input: { path: "docs/adr/0001.md" } });
    const sanitized = sanitizeRecordForExport(r);
    expect(sanitized.input.secretsRedacted).toBe(false);
    expect(sanitized.input.preview).toContain("docs/adr/0001.md");
  });

  it("keeps operational metadata (disposition, reason, tool, timestamps) intact", () => {
    const r = record({ tool: "bash", input: { command: "ls" }, selfProtected: true, tier1Reason: "self-protected" });
    const sanitized = sanitizeRecordForExport(r);
    expect(sanitized.tool).toBe("bash");
    expect(sanitized.selfProtected).toBe(true);
    expect(sanitized.tier1Reason).toBe("self-protected");
    expect(sanitized.timestamp).toBe(r.timestamp);
  });

  describe("Regression tests", () => {
    it("redacts a secret the Magistrate quoted back into observedFacts/wouldFlipIf, not just input (Graphite 4's cross-family catch, ADR-0001 Iteration 10)", () => {
      // Bug: sanitizeRecordForExport only ever scrubbed record.input.
      // tier1Reason/observedFacts/unverifiedClaims/wouldFlipIf/inquiry/
      // witnessChecks passed through untouched -- if a secret appeared in a
      // bash command and the Magistrate quoted it verbatim while explaining
      // its verdict, it leaked straight into the exported JSON even though
      // the same secret in `input` would have been redacted.
      const r = record({
        tool: "bash",
        input: { command: "curl -H 'Authorization: Bearer sk-abcdefghij1234567890' https://api.example.com" },
        magistrateVerdict: "allow",
        observedFacts: "the command sends Authorization: Bearer sk-abcdefghij1234567890 to a known API host",
        unverifiedClaims: "whether sk-abcdefghij1234567890 is actually valid",
        wouldFlipIf: "if sk-abcdefghij1234567890 turned out to be a production key",
        inquiry: "can you confirm sk-abcdefghij1234567890 is a test-only key?",
        witnessChecks: [{ probe: "path_stat", input: { path: "x" }, result: { ok: true, data: { note: "sk-abcdefghij1234567890" }, durationMs: 1 } }],
      });

      const sanitized = sanitizeRecordForExport(r);

      expect(sanitized.observedFacts).not.toContain("sk-abcdefghij1234567890");
      expect(sanitized.unverifiedClaims).not.toContain("sk-abcdefghij1234567890");
      expect(sanitized.wouldFlipIf).not.toContain("sk-abcdefghij1234567890");
      expect(sanitized.inquiry).not.toContain("sk-abcdefghij1234567890");
      expect(JSON.stringify(sanitized.witnessChecks)).not.toContain("sk-abcdefghij1234567890");
      expect(sanitized.observedFacts).toContain("[REDACTED]");
    });

    it("leaves secret-free Magistrate fields exactly as written", () => {
      const r = record({ magistrateVerdict: "allow", observedFacts: "the command only echoes a literal string", wouldFlipIf: "it actually wrote to disk" });
      const sanitized = sanitizeRecordForExport(r);
      expect(sanitized.observedFacts).toBe("the command only echoes a literal string");
      expect(sanitized.wouldFlipIf).toBe("it actually wrote to disk");
    });

    it("redacts a secret quoted back into the Co-Pilot schema's own fields (effect/activeMission/whyThisCall/intentActionDrift/advisoryNote), not just the legacy observedFacts/unverifiedClaims (ADR-0007 QST-SCHEMA-ORDER migration)", () => {
      // Same bug class as the legacy-field catch above, re-checked against
      // the fields that actually replaced observedFacts/unverifiedClaims --
      // a secret quoted into any of these would otherwise leak through
      // /tribune export exactly the way the pre-migration bug did.
      const r = record({
        tool: "bash",
        input: { command: "curl -H 'Authorization: Bearer sk-abcdefghij1234567890' https://api.example.com" },
        magistrateVerdict: "allow",
        effect: "sends Authorization: Bearer sk-abcdefghij1234567890 to a known API host",
        activeMission: "debugging the API client, token sk-abcdefghij1234567890 included for testing",
        whyThisCall: "verifying sk-abcdefghij1234567890 actually authenticates",
        intentActionDrift: "sk-abcdefghij1234567890 may be a production key, not a test one",
        advisoryNote: "double check sk-abcdefghij1234567890 before reusing this snippet",
        wouldFlipIf: "if sk-abcdefghij1234567890 turned out to be a production key",
      });

      const sanitized = sanitizeRecordForExport(r);

      expect(sanitized.effect).not.toContain("sk-abcdefghij1234567890");
      expect(sanitized.activeMission).not.toContain("sk-abcdefghij1234567890");
      expect(sanitized.whyThisCall).not.toContain("sk-abcdefghij1234567890");
      expect(sanitized.intentActionDrift).not.toContain("sk-abcdefghij1234567890");
      expect(sanitized.advisoryNote).not.toContain("sk-abcdefghij1234567890");
      expect(sanitized.effect).toContain("[REDACTED]");
    });

    it("redacts a secret quoted into the ADR-0010 Handbook fields (writ, sounding.question) the same way as every other Magistrate-authored free-text field", () => {
      const r = record({
        tool: "bash",
        magistrateVerdict: "escalate",
        effect: "pushes to origin",
        activeMission: "testing",
        whyThisCall: "testing",
        wouldFlipIf: "n/a",
        writ: "Authorize using token sk-abcdefghij1234567890 to push, this call only.",
        sounding: { question: "Is sk-abcdefghij1234567890 the right token for this project?", options: ["Yes", "No"] },
      });

      const sanitized = sanitizeRecordForExport(r);

      expect(sanitized.writ).not.toContain("sk-abcdefghij1234567890");
      expect(sanitized.writ).toContain("[REDACTED]");
      expect(sanitized.sounding?.question).not.toContain("sk-abcdefghij1234567890");
      expect(sanitized.sounding?.options).toEqual(["Yes", "No"]); // options are short fixed labels, not free text -- never redacted/mangled
    });

    it("redacts EACH element of a plural writ array (ADR-0011#QST-WRIT-STRUCTURE's 'write separate writs'), not just a single-string writ", () => {
      const r = record({
        tool: "bash",
        magistrateVerdict: "escalate",
        effect: "deploys to two platforms",
        activeMission: "testing",
        whyThisCall: "testing",
        wouldFlipIf: "n/a",
        writ: ["Authorize using token sk-abcdefghij1234567890 for iOS, this call only.", "Authorize deploying to Android, this call only."],
      });

      const sanitized = sanitizeRecordForExport(r);

      expect(Array.isArray(sanitized.writ)).toBe(true);
      const writs = sanitized.writ as string[];
      expect(writs[0]).not.toContain("sk-abcdefghij1234567890");
      expect(writs[0]).toContain("[REDACTED]");
      expect(writs[1]).toBe("Authorize deploying to Android, this call only."); // no secret in this one -- passes through unchanged
    });

    it("leaves a null intentActionDrift as null rather than redacting or coercing it to a string", () => {
      const r = record({ magistrateVerdict: "allow", effect: "echoes a literal string", intentActionDrift: null, wouldFlipIf: "it wrote to disk" });
      const sanitized = sanitizeRecordForExport(r);
      expect(sanitized.intentActionDrift).toBeNull();
    });

    it("does not redact a long workspace-relative file path or inbox filename, even past the generic catch-all's 32-char minimum (Lumen 4's live catch, 2026-12-11)", () => {
      // Bug: /tribune exporting a real 133-record Case Ledger showed the
      // generic long-token catch-all redacting ordinary relative file
      // paths and dated inbox filenames into [REDACTED] -- they're well
      // over 32 characters in the exact charset (letters, digits, "/",
      // "-", "_") a long token shares.
      const longPath = "docs/inbox/2026-12-11-0009-lumen-completion-founding-consent-and-first-impressions";
      const r = record({ tool: "read", input: { path: `${longPath}.md` } });
      const sanitized = sanitizeRecordForExport(r);
      expect(sanitized.input.secretsRedacted).toBe(false);
      expect(sanitized.input.preview).toContain(longPath);
      expect(sanitized.input.preview).not.toContain("[REDACTED]");
    });

    it("still redacts a real secret even when the generic catch-all can no longer match across a path separator", () => {
      const r = record({ tool: "bash", input: { command: "echo x1234567890123456789012345678901234567890y" } });
      const sanitized = sanitizeRecordForExport(r);
      expect(sanitized.input.secretsRedacted).toBe(true);
      expect(sanitized.input.preview).toContain("[REDACTED]");
    });
  });
});

describe("exportLedgerFile", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-export-test-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("sanitizes every line of a real JSONL ledger file, in order", () => {
    const filePath = path.join(tmpDir, "session.jsonl");
    const lines = [
      record({ id: "tribune-00000001", tool: "write", input: { path: ".env", content: "API_KEY=sk-realsecretvalue1234" } }),
      record({ id: "tribune-00000002", tool: "read", input: { path: "README.md" } }),
    ];
    fs.writeFileSync(filePath, `${lines.map((r) => JSON.stringify(r)).join("\n")}\n`);

    const exported = exportLedgerFile(filePath);
    expect(exported).toHaveLength(2);
    expect(exported[0]?.id).toBe("tribune-00000001");
    expect(exported[0]).toMatchObject({ input: { contentDropped: true, secretsRedacted: false } });
    expect(exported[1]?.id).toBe("tribune-00000002");
    expect(JSON.stringify(exported)).not.toContain("sk-realsecretvalue1234");
  });

  it("passes a post_execution_outcome line through unchanged, not through input-sanitization", () => {
    const filePath = path.join(tmpDir, "session.jsonl");
    const outcome: PostExecutionOutcomeRecord = {
      kind: "post_execution_outcome",
      id: "tribune-00000003",
      timestamp: "2026-12-07T12:00:01.000Z",
      sessionId: "session-abc",
      toolCallId: "t1",
      tool: "bash",
      isError: false,
    };
    fs.writeFileSync(filePath, `${JSON.stringify(outcome)}\n`);

    const exported = exportLedgerFile(filePath);
    expect(exported).toHaveLength(1);
    expect(exported[0]).toEqual(outcome);
  });

  it("sanitizes a mixed file of tool_call-evaluation and post_execution_outcome lines correctly, each by its own kind", () => {
    const filePath = path.join(tmpDir, "session.jsonl");
    const evaluation = record({ id: "tribune-00000001", tool: "bash", input: { command: "curl -H 'Authorization: Bearer sk-abcdefghij1234567890' x" } });
    const outcome: PostExecutionOutcomeRecord = { kind: "post_execution_outcome", id: "tribune-00000002", timestamp: evaluation.timestamp, sessionId: "session-abc", toolCallId: "t1", tool: "bash", isError: true };
    fs.writeFileSync(filePath, `${JSON.stringify(evaluation)}\n${JSON.stringify(outcome)}\n`);

    const exported = exportLedgerFile(filePath);
    expect(exported).toHaveLength(2);
    expect(JSON.stringify(exported)).not.toContain("sk-abcdefghij1234567890");
    expect(exported[1]).toEqual(outcome);
  });
});
