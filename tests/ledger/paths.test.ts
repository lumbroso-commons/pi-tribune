import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cwdSlug, ledgerBaseDir, ledgerDirFor, ledgerFilePath } from "../../src/ledger/paths.ts";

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
  const originalOverride = process.env.PI_VIGIL_LEDGER_DIR;
  const originalAgentDir = process.env.PI_CODING_AGENT_DIR;

  afterEach(() => {
    if (originalOverride === undefined) delete process.env.PI_VIGIL_LEDGER_DIR;
    else process.env.PI_VIGIL_LEDGER_DIR = originalOverride;
    if (originalAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = originalAgentDir;
  });

  it("defaults to vigilDir()/ledgers", () => {
    delete process.env.PI_VIGIL_LEDGER_DIR;
    process.env.PI_CODING_AGENT_DIR = "/fake/agent-dir";
    expect(ledgerBaseDir()).toBe(path.join("/fake/agent-dir", "vigil", "ledgers"));
  });

  it("honors PI_VIGIL_LEDGER_DIR when set, per ADR-0002's CI override", () => {
    process.env.PI_VIGIL_LEDGER_DIR = "/ci/artifacts/vigil-ledgers";
    expect(ledgerBaseDir()).toBe("/ci/artifacts/vigil-ledgers");
  });

  it("nests the cwd-slug and session file under the base dir", () => {
    process.env.PI_VIGIL_LEDGER_DIR = "/ci/ledgers";
    expect(ledgerDirFor("/repo")).toBe(path.join("/ci/ledgers", "--repo--"));
    expect(ledgerFilePath("/repo", "session-123")).toBe(path.join("/ci/ledgers", "--repo--", "session-123.jsonl"));
  });
});
