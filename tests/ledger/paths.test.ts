import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cwdSlug, isSafeSessionId, ledgerBaseDir, ledgerDirFor, ledgerFilePath } from "../../src/ledger/paths.ts";

describe("cwdSlug", () => {
  it("matches Pi's own session-directory encoding exactly", () => {
    // Verified against the installed @earendil-works/pi-coding-agent v1.8.0
    // source (core/session-manager.js) and against a real session directory
    // on disk for /Users/jlumbroso/Programming/consulate:
    // "--Users-jlumbroso-Programming-consulate--".
    expect(cwdSlug("/Users/jlumbroso/Programming/consulate")).toBe("--Users-jlumbroso-Programming-consulate--");
  });

  it("resolves a relative path before slugging it", () => {
    expect(cwdSlug(".")).toBe(cwdSlug(process.cwd()));
  });
});

describe("ledgerBaseDir / ledgerDirFor / ledgerFilePath", () => {
  const originalOverride = process.env.PI_TRIBUNE_LEDGER_DIR;
  const originalAgentDir = process.env.PI_CODING_AGENT_DIR;

  afterEach(() => {
    if (originalOverride === undefined) delete process.env.PI_TRIBUNE_LEDGER_DIR;
    else process.env.PI_TRIBUNE_LEDGER_DIR = originalOverride;
    if (originalAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = originalAgentDir;
  });

  it("defaults to tribuneDir()/ledgers", () => {
    delete process.env.PI_TRIBUNE_LEDGER_DIR;
    process.env.PI_CODING_AGENT_DIR = "/fake/agent-dir";
    expect(ledgerBaseDir()).toBe(path.join("/fake/agent-dir", "tribune", "ledgers"));
  });

  it("honors PI_TRIBUNE_LEDGER_DIR when set, per ADR-0002's CI override", () => {
    process.env.PI_TRIBUNE_LEDGER_DIR = "/ci/artifacts/tribune-ledgers";
    expect(ledgerBaseDir()).toBe("/ci/artifacts/tribune-ledgers");
  });

  it("nests the cwd-slug and session file under the base dir", () => {
    process.env.PI_TRIBUNE_LEDGER_DIR = "/ci/ledgers";
    expect(ledgerDirFor("/repo")).toBe(path.join("/ci/ledgers", "--repo--"));
    expect(ledgerFilePath("/repo", "session-123")).toBe(path.join("/ci/ledgers", "--repo--", "session-123.jsonl"));
  });
});

describe("isSafeSessionId", () => {
  it("accepts a real-shaped session id", () => {
    expect(isSafeSessionId("session-abc123")).toBe(true);
    expect(isSafeSessionId("018f3e2a-7b4c-7d1e-9f0a-123456789abc")).toBe(true);
  });

  describe("Regression tests", () => {
    it("rejects a path-traversal attempt via /tribune export's or /tribune review's session-id argument (Graphite 4's cross-family catch, ADR-0001 Iteration 10)", () => {
      // Bug: ledgerFilePath/the export-output filename both path.join() the
      // raw command argument straight in -- a crafted "../../../etc/passwd"-
      // shaped sessionId could read a ledger (or write an export file)
      // outside the intended directory. Neither /tribune export nor
      // /tribune review rejected this before calling ledgerFilePath.
      expect(isSafeSessionId("../../../etc/passwd")).toBe(false);
      expect(isSafeSessionId("..")).toBe(false);
      expect(isSafeSessionId("foo/../bar")).toBe(false);
    });

    it("rejects any path separator, forward or backslash", () => {
      expect(isSafeSessionId("a/b")).toBe(false);
      expect(isSafeSessionId("a\\b")).toBe(false);
    });

    it("rejects an empty session id", () => {
      expect(isSafeSessionId("")).toBe(false);
    });
  });
});
