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
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-probes-test-"));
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
      const missing = path.join(tmpDir, "nope.txt");
      const result = runWitnessProbe("path_stat", { path: missing }, tmpDir);
      expect(result.ok).toBe(true);
      expect(result.data).toEqual({ exists: false, resolvedPath: missing });
    });

    it("echoes the resolved absolute path alongside the fact, so a tilde/relative claim is never misread as unresolved (ADR-0007 QST-PLACE-HEADER Option D)", () => {
      fs.writeFileSync(path.join(tmpDir, "rel2.txt"), "x");
      const result = runWitnessProbe("path_stat", { path: "rel2.txt" }, tmpDir);
      expect(result.ok).toBe(true);
      expect(result.data).toMatchObject({ exists: true, resolvedPath: path.join(tmpDir, "rel2.txt") });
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

    it("resolves a relative or ~-prefixed path the same way the rest of pi-tribune does", () => {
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
      const missing = path.join(tmpDir, "nope");
      const result = runWitnessProbe("dir_entries", { path: missing }, tmpDir);
      expect(result.ok).toBe(true);
      expect(result.data).toEqual({ exists: false, resolvedPath: missing });
    });

    describe("Regression tests", () => {
      it("caps a directory with more entries than the probe budget, flagging the truncation rather than dumping everything (Graphite 4's cross-family catch, ADR-0001 Iteration 10)", () => {
        // Bug: a worker's claim could point dir_entries at node_modules/ or a
        // dirty build tree with tens of thousands of entries, which would
        // otherwise all land in the Magistrate's prompt uncapped. Fixed with
        // MAX_PROBE_ITEMS = 200, flagging truncated/total rather than
        // silently dropping the fact that entries were cut.
        for (let i = 0; i < 250; i++) fs.writeFileSync(path.join(tmpDir, `f${i}.txt`), "");
        const result = runWitnessProbe("dir_entries", { path: tmpDir }, tmpDir);
        expect(result.ok).toBe(true);
        const data = result.data as { entries: string[]; truncated?: boolean; total?: number };
        expect(data.entries).toHaveLength(200);
        expect(data.truncated).toBe(true);
        expect(data.total).toBe(250);
      });

      it("does not flag truncation at all when the directory is within budget", () => {
        fs.writeFileSync(path.join(tmpDir, "a.txt"), "");
        const result = runWitnessProbe("dir_entries", { path: tmpDir }, tmpDir);
        const data = result.data as { truncated?: boolean };
        expect(data.truncated).toBeUndefined();
      });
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

    it("caps a large git status to the same probe budget as dir_entries, flagging the truncation", () => {
      for (let i = 0; i < 250; i++) fs.writeFileSync(path.join(tmpDir, `f${i}.txt`), "");
      const status = runWitnessProbe("git_status_porcelain", {}, tmpDir);
      expect(status.ok).toBe(true);
      const data = status.data as { lines: string[]; truncated?: boolean; total?: number };
      expect(data.lines).toHaveLength(200);
      expect(data.truncated).toBe(true);
      expect(data.total).toBe(250);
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
      const nonRepoDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-non-repo-"));
      try {
        const result = runWitnessProbe("git_staged_files", {}, nonRepoDir);
        expect(result.ok).toBe(false);
      } finally {
        fs.rmSync(nonRepoDir, { recursive: true, force: true });
      }
    });

    it("regression: still surfaces git's real stderr text in the error, even though stdio no longer forwards it straight to the parent process's own stderr (Graphite 4's cross-family catch, ADR-0001 Iteration 10)", () => {
      // Bug: execFileSync's default stdio forwarded a failing git's stderr
      // straight to the parent process — 90+ lines of "fatal: not a git
      // repository" visible in the live Pi TUI and in npm test's own output
      // whenever a probe ran outside a git repo. Fixed by piping stderr
      // instead of inheriting it; this asserts the fix didn't also throw away
      // the error detail that stderr piping is still expected to preserve.
      const nonRepoDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-non-repo-"));
      try {
        const result = runWitnessProbe("git_staged_files", {}, nonRepoDir);
        expect(result.ok).toBe(false);
        // Not asserting exact wording -- it's genuinely git-version-dependent
        // (this environment's git rejects --cached outside a repo with
        // "unknown option" rather than "fatal: not a git repository"); the
        // fix under test is that piping stderr instead of inheriting it
        // didn't also throw away the error detail.
        expect(typeof result.error).toBe("string");
        expect((result.error as string).length).toBeGreaterThan(0);
      } finally {
        fs.rmSync(nonRepoDir, { recursive: true, force: true });
      }
    });
  });
});
