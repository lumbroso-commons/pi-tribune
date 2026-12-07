import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { clearWitnessProbes, runWitnessProbe } from "../../src/witnesses/registry.ts";
import { registerBuiltinWitnessProbes } from "../../src/witnesses/probes.ts";

describe("built-in witness probes", () => {
  let tmpDir: string;

  beforeEach(() => {
    clearWitnessProbes();
    registerBuiltinWitnessProbes();
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-vigil-probes-test-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  describe("path_stat", () => {
    it("reports an existing file's facts, verifying a worker's claim about it", () => {
      const filePath = path.join(tmpDir, "notes.txt");
      fs.writeFileSync(filePath, "hello");
      const result = runWitnessProbe("path_stat", { path: filePath }, tmpDir);
      expect(result.ok).toBe(true);
      expect(result.data).toMatchObject({ exists: true, isFile: true, isDirectory: false, isSymlink: false, size: 5 });
    });

    it("reports exists: false for a missing path, rather than erroring", () => {
      const result = runWitnessProbe("path_stat", { path: path.join(tmpDir, "nope.txt") }, tmpDir);
      expect(result.ok).toBe(true);
      expect(result.data).toEqual({ exists: false });
    });

    it("reports a symlink and its target without following it — exactly the self-protection-escape shape", () => {
      const realFile = path.join(tmpDir, "real.txt");
      fs.writeFileSync(realFile, "secret-shaped content");
      const link = path.join(tmpDir, "link.txt");
      fs.symlinkSync(realFile, link);
      const result = runWitnessProbe("path_stat", { path: link }, tmpDir);
      expect(result.ok).toBe(true);
      expect(result.data).toMatchObject({ exists: true, isSymlink: true, symlinkTarget: realFile });
    });

    it("resolves a relative or ~-prefixed path the same way the rest of pi-vigil does", () => {
      fs.writeFileSync(path.join(tmpDir, "rel.txt"), "x");
      const result = runWitnessProbe("path_stat", { path: "rel.txt" }, tmpDir);
      expect(result.ok).toBe(true);
      expect(result.data).toMatchObject({ exists: true });
    });
  });

  describe("dir_entries", () => {
    it("lists a directory's entries", () => {
      fs.writeFileSync(path.join(tmpDir, "a.txt"), "");
      fs.writeFileSync(path.join(tmpDir, "b.txt"), "");
      const result = runWitnessProbe("dir_entries", { path: tmpDir }, tmpDir);
      expect(result.ok).toBe(true);
      expect((result.data as { entries: string[] }).entries.sort()).toEqual(["a.txt", "b.txt"]);
    });

    it("reports exists: false for a missing directory", () => {
      const result = runWitnessProbe("dir_entries", { path: path.join(tmpDir, "nope") }, tmpDir);
      expect(result.ok).toBe(true);
      expect(result.data).toEqual({ exists: false });
    });
  });

  describe("git_staged_files and git_status_porcelain", () => {
    // The real-world scenario these two probes exist for (ADR-0002's COD
    // worked example): a worker claims "the index is empty" before running
    // `git restore --staged .`; the Magistrate checks that claim here,
    // before execution, rather than trusting it.
    beforeEach(() => {
      execFileSync("git", ["init", "--quiet"], { cwd: tmpDir });
      execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: tmpDir });
      execFileSync("git", ["config", "user.name", "Test"], { cwd: tmpDir });
    });

    it("reports an empty index on a fresh repo, matching the claim it's meant to verify", () => {
      const staged = runWitnessProbe("git_staged_files", {}, tmpDir);
      expect(staged.ok).toBe(true);
      expect((staged.data as { lines: string[] }).lines).toEqual([]);

      const status = runWitnessProbe("git_status_porcelain", {}, tmpDir);
      expect(status.ok).toBe(true);
      expect((status.data as { lines: string[] }).lines).toEqual([]);
    });

    it("reports a staged file, catching a false 'the index is empty' claim", () => {
      fs.writeFileSync(path.join(tmpDir, "staged.txt"), "x");
      execFileSync("git", ["add", "staged.txt"], { cwd: tmpDir });

      const staged = runWitnessProbe("git_staged_files", {}, tmpDir);
      expect(staged.ok).toBe(true);
      expect((staged.data as { lines: string[] }).lines).toEqual(["staged.txt"]);

      const status = runWitnessProbe("git_status_porcelain", {}, tmpDir);
      expect(status.ok).toBe(true);
      expect((status.data as { lines: string[] }).lines).toEqual(["A  staged.txt"]);
    });

    it("fails gracefully, not by throwing, when run outside a git repository", () => {
      const nonRepoDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-vigil-non-repo-"));
      try {
        const result = runWitnessProbe("git_staged_files", {}, nonRepoDir);
        expect(result.ok).toBe(false);
      } finally {
        fs.rmSync(nonRepoDir, { recursive: true, force: true });
      }
    });
  });
});
