import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ledgerFilePath } from "../../src/ledger/paths.ts";
import type { CaseLedgerRecord } from "../../src/ledger/types.ts";
import { appendLedgerRecord, newLedgerRecordId } from "../../src/ledger/writer.ts";

function sampleRecord(overrides: Partial<CaseLedgerRecord> = {}): CaseLedgerRecord {
  return {
    id: newLedgerRecordId(),
    timestamp: new Date().toISOString(),
    sessionId: "session-abc",
    toolCallId: "t1",
    tool: "bash",
    input: { command: "echo hi" },
    tier1Disposition: "allow",
    tier1Reason: "Allowed by rule: Bash(echo:*)",
    ...overrides,
  };
}

describe("appendLedgerRecord", () => {
  let tmpDir: string;
  const originalAgentDir = process.env.PI_CODING_AGENT_DIR;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-ledger-test-"));
    process.env.PI_CODING_AGENT_DIR = path.join(tmpDir, "agent-dir");
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (originalAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = originalAgentDir;
  });

  it("creates the ledger directory and file, writing one JSON line", () => {
    const cwd = path.join(tmpDir, "repo");
    const record = sampleRecord();
    appendLedgerRecord(record, cwd);

    const filePath = ledgerFilePath(cwd, record.sessionId);
    const contents = fs.readFileSync(filePath, "utf-8");
    expect(contents.trimEnd().split("\n")).toHaveLength(1);
    expect(JSON.parse(contents.trimEnd())).toEqual(record);
  });

  it("appends a second record on a new line, rather than overwriting the first", () => {
    const cwd = path.join(tmpDir, "repo");
    const first = sampleRecord({ id: "tribune-00000001" });
    const second = sampleRecord({ id: "tribune-00000002" });
    appendLedgerRecord(first, cwd);
    appendLedgerRecord(second, cwd);

    const filePath = ledgerFilePath(cwd, first.sessionId);
    const lines = fs
      .readFileSync(filePath, "utf-8")
      .trimEnd()
      .split("\n")
      .map((line) => JSON.parse(line) as CaseLedgerRecord);
    expect(lines.map((r) => r.id)).toEqual(["tribune-00000001", "tribune-00000002"]);
  });

  it("the ledger file ends up 0o600 (owner read/write only), matching self-protection's own expectation", () => {
    const cwd = path.join(tmpDir, "repo");
    const record = sampleRecord();
    appendLedgerRecord(record, cwd);
    const filePath = ledgerFilePath(cwd, record.sessionId);
    const mode = fs.statSync(filePath).mode & 0o777;
    expect(mode).toBe(0o600);
  });
});
