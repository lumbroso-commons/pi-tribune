import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { batchManifestPath, isSafeJobId } from "../../src/batches/paths.ts";
import { listUncollectedManifests, loadManifest, markCollected, saveManifest } from "../../src/batches/store.ts";
import type { BatchManifest } from "../../src/batches/types.ts";

function manifest(overrides: Partial<BatchManifest> = {}): BatchManifest {
  return {
    jobId: "bg-abc123",
    providerJobId: "batch_01xyz",
    sessionId: "session-1",
    cwd: "/repo",
    appellateModel: "anthropic/claude-opus-5-5",
    wireMechanism: "batch",
    itemCount: 3,
    submittedAt: Date.now(),
    ...overrides,
  };
}

describe("saveManifest / loadManifest", () => {
  let tmpDir: string;
  const originalAgentDir = process.env.PI_CODING_AGENT_DIR;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-batches-test-"));
    process.env.PI_CODING_AGENT_DIR = path.join(tmpDir, "agent-dir");
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (originalAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = originalAgentDir;
  });

  it("returns undefined for a job with no manifest yet", () => {
    expect(loadManifest("nonexistent")).toBeUndefined();
  });

  it("round-trips a saved manifest exactly", () => {
    const m = manifest();
    saveManifest(m);
    expect(loadManifest(m.jobId)).toEqual(m);
  });

  it("writes the manifest file with 0o600 permissions", () => {
    const m = manifest();
    saveManifest(m);
    const mode = fs.statSync(batchManifestPath(m.jobId)).mode & 0o777;
    expect(mode).toBe(0o600);
  });

  it("degrades to undefined, not a thrown error, when the manifest file is corrupt JSON", () => {
    const m = manifest();
    saveManifest(m);
    fs.writeFileSync(batchManifestPath(m.jobId), "{not valid json");
    expect(loadManifest(m.jobId)).toBeUndefined();
  });

  describe("markCollected", () => {
    it("sets collectedAt on an existing manifest", () => {
      const m = manifest();
      saveManifest(m);
      markCollected(m.jobId);
      expect(loadManifest(m.jobId)?.collectedAt).toBeDefined();
    });

    it("is a no-op, not a throw, for a job with no manifest", () => {
      expect(() => markCollected("nonexistent")).not.toThrow();
    });
  });
});

describe("listUncollectedManifests", () => {
  let tmpDir: string;
  const originalAgentDir = process.env.PI_CODING_AGENT_DIR;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-batches-test-"));
    process.env.PI_CODING_AGENT_DIR = path.join(tmpDir, "agent-dir");
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (originalAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = originalAgentDir;
  });

  it("returns an empty list when no manifests exist", () => {
    expect(listUncollectedManifests("/repo")).toEqual([]);
  });

  it("lists a manifest for the matching cwd that hasn't been collected", () => {
    saveManifest(manifest({ jobId: "bg-1", cwd: "/repo" }));
    expect(listUncollectedManifests("/repo").map((m) => m.jobId)).toEqual(["bg-1"]);
  });

  it("excludes a manifest for a different cwd", () => {
    saveManifest(manifest({ jobId: "bg-1", cwd: "/other-repo" }));
    expect(listUncollectedManifests("/repo")).toEqual([]);
  });

  it("excludes a manifest that has already been collected", () => {
    saveManifest(manifest({ jobId: "bg-1", cwd: "/repo" }));
    markCollected("bg-1");
    expect(listUncollectedManifests("/repo")).toEqual([]);
  });
});

describe("isSafeJobId", () => {
  it("accepts an ordinary job id", () => {
    expect(isSafeJobId("bg-8f3a12c4")).toBe(true);
  });

  describe("Regression tests", () => {
    it("rejects a path-traversal-shaped job id", () => {
      expect(isSafeJobId("../../../etc/passwd")).toBe(false);
    });

    it("rejects a job id containing a path separator", () => {
      expect(isSafeJobId("bg/8f3a")).toBe(false);
    });

    it("rejects an empty job id", () => {
      expect(isSafeJobId("")).toBe(false);
    });
  });
});
