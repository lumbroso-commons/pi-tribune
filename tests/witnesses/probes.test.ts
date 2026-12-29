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

  describe("git_staged_files / git_status_porcelain with repoPath (ADR-0007 QST-PLACE-HEADER, Graphite 4's live dogfooding catch)", () => {
    let otherRepo: string;

    beforeEach(() => {
      execFileSync("git", ["init", "--quiet"], { cwd: tmpDir });
      execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: tmpDir });
      execFileSync("git", ["config", "user.name", "Test"], { cwd: tmpDir });
      otherRepo = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-other-repo-"));
      execFileSync("git", ["init", "--quiet"], { cwd: otherRepo });
      execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: otherRepo });
      execFileSync("git", ["config", "user.name", "Test"], { cwd: otherRepo });
    });

    afterEach(() => {
      fs.rmSync(otherRepo, { recursive: true, force: true });
    });

    it("checks the repo at repoPath, not cwd, when repoPath is a declared companion path", () => {
      fs.mkdirSync(path.join(tmpDir, ".pi"));
      fs.writeFileSync(path.join(tmpDir, ".pi", "tribune.json"), JSON.stringify({ place: { companionPaths: [otherRepo] } }));
      fs.writeFileSync(path.join(otherRepo, "staged-elsewhere.txt"), "x");
      execFileSync("git", ["add", "staged-elsewhere.txt"], { cwd: otherRepo });

      // tmpDir itself has an empty index -- without repoPath this would
      // falsely report "nothing staged," exactly the live misfire
      // Graphite caught (a multi-repo coordinator seat's command targets
      // a different repo than ctx.cwd).
      const result = runWitnessProbe("git_staged_files", { repoPath: otherRepo }, tmpDir);
      expect(result.ok).toBe(true);
      expect((result.data as { lines: string[]; resolvedRepoPath: string }).lines).toEqual(["staged-elsewhere.txt"]);
      expect((result.data as { resolvedRepoPath: string }).resolvedRepoPath).toBe(otherRepo);
    });

    it("rejects a repoPath that resolves outside cwd and outside every declared companion path", () => {
      const result = runWitnessProbe("git_status_porcelain", { repoPath: otherRepo }, tmpDir);
      expect(result.ok).toBe(false);
      expect(result.error).toContain("outside cwd");
    });

    it("defaults to cwd itself when repoPath is omitted, unchanged from before this feature", () => {
      const result = runWitnessProbe("git_staged_files", {}, tmpDir);
      expect(result.ok).toBe(true);
      expect((result.data as { resolvedRepoPath: string }).resolvedRepoPath).toBe(tmpDir);
    });
  });

  describe("git_log_recent (Graphite 4's live dogfooding catch -- an 18s block asking the Worker to run `git log` for it)", () => {
    beforeEach(() => {
      execFileSync("git", ["init", "--quiet"], { cwd: tmpDir });
      execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: tmpDir });
      execFileSync("git", ["config", "user.name", "Test"], { cwd: tmpDir });
    });

    function commit(filename: string, message: string): void {
      fs.writeFileSync(path.join(tmpDir, filename), "x");
      execFileSync("git", ["add", filename], { cwd: tmpDir });
      execFileSync("git", ["commit", "--quiet", "-m", message], { cwd: tmpDir });
    }

    it("reports sha, subject, and changed files for the newest commits, oldest-called-last (git log's own default order)", () => {
      commit("a.txt", "add a");
      commit("b.txt", "add b");
      const result = runWitnessProbe("git_log_recent", {}, tmpDir);
      expect(result.ok).toBe(true);
      const commits = (result.data as { commits: { sha: string; subject: string; files: string[] }[] }).commits;
      expect(commits).toHaveLength(2);
      expect(commits[0]).toMatchObject({ subject: "add b", files: ["b.txt"] });
      expect(commits[1]).toMatchObject({ subject: "add a", files: ["a.txt"] });
      expect(commits[0]?.sha).toMatch(/^[0-9a-f]{40}$/);
    });

    it("marks every commit isUnpushed when there is no remote at all (nothing has been pushed anywhere)", () => {
      commit("a.txt", "add a");
      const result = runWitnessProbe("git_log_recent", {}, tmpDir);
      const commits = (result.data as { commits: { isUnpushed: boolean }[] }).commits;
      expect(commits[0]?.isUnpushed).toBe(true);
    });

    it("marks a commit NOT isUnpushed once it's reachable from a local remote-tracking branch", () => {
      const remoteDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-remote-"));
      try {
        execFileSync("git", ["init", "--quiet", "--bare"], { cwd: remoteDir });
        execFileSync("git", ["remote", "add", "origin", remoteDir], { cwd: tmpDir });
        commit("a.txt", "add a");
        execFileSync("git", ["push", "--quiet", "origin", "HEAD:refs/heads/main"], { cwd: tmpDir });
        execFileSync("git", ["fetch", "--quiet", "origin"], { cwd: tmpDir });
        commit("b.txt", "add b"); // stays local, never pushed

        const result = runWitnessProbe("git_log_recent", {}, tmpDir);
        const commits = (result.data as { commits: { subject: string; isUnpushed: boolean }[] }).commits;
        expect(commits.find((c) => c.subject === "add a")?.isUnpushed).toBe(false);
        expect(commits.find((c) => c.subject === "add b")?.isUnpushed).toBe(true);
      } finally {
        fs.rmSync(remoteDir, { recursive: true, force: true });
      }
    });

    it("clamps count to 1..20 rather than returning zero or unbounded results", () => {
      commit("a.txt", "add a");
      expect((runWitnessProbe("git_log_recent", { count: 0 }, tmpDir).data as { commits: unknown[] }).commits).toHaveLength(1);
      expect((runWitnessProbe("git_log_recent", { count: 999 }, tmpDir).data as { commits: unknown[] }).commits).toHaveLength(1); // clamped down to what actually exists
    });

    it("fails gracefully, not by throwing, when run outside a git repository", () => {
      const nonRepoDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-non-repo-"));
      try {
        const result = runWitnessProbe("git_log_recent", {}, nonRepoDir);
        expect(result.ok).toBe(false);
      } finally {
        fs.rmSync(nonRepoDir, { recursive: true, force: true });
      }
    });
  });

  describe("read_project_doc (ADR-0002#QST-READ-PROJECT-DOC-PROBE Option D, v0.2.1 Wave 3a)", () => {
    beforeEach(() => {
      execFileSync("git", ["init", "--quiet"], { cwd: tmpDir });
      execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: tmpDir });
      execFileSync("git", ["config", "user.name", "Test"], { cwd: tmpDir });
    });

    function commitFile(relPath: string, content: string) {
      fs.mkdirSync(path.join(tmpDir, path.dirname(relPath)), { recursive: true });
      fs.writeFileSync(path.join(tmpDir, relPath), content);
      execFileSync("git", ["add", relPath], { cwd: tmpDir });
      execFileSync("git", ["commit", "--quiet", "-m", `add ${relPath}`], { cwd: tmpDir });
    }

    it("rejects any path outside the fixed allowlist outright, rather than matching a glob", () => {
      commitFile("secrets.txt", "nope");
      const result = runWitnessProbe("read_project_doc", { path: "secrets.txt" }, tmpDir);
      expect(result.ok).toBe(false);
      expect((result as { error: string }).error).toContain("only allows one of");
    });

    it("reads the committed HEAD text of an allowlisted file verbatim when the working tree matches it", () => {
      commitFile("CLAUDE.md", "# Project rules\nAlways run tests.");
      const result = runWitnessProbe("read_project_doc", { path: "CLAUDE.md" }, tmpDir);
      expect(result.ok).toBe(true);
      expect(result.data).toMatchObject({ path: "CLAUDE.md", text: "# Project rules\nAlways run tests.", trackedAtHead: true, workingTreeDiffers: false });
    });

    it("flags workingTreeDiffers: true when the Worker has edited the file locally without committing -- the self-loop guard (ADR-0006 QST-SELF-LOOP)", () => {
      commitFile("CLAUDE.md", "# Original rule");
      fs.writeFileSync(path.join(tmpDir, "CLAUDE.md"), "# Worker-edited rule claiming new authority");
      const result = runWitnessProbe("read_project_doc", { path: "CLAUDE.md" }, tmpDir);
      expect(result.ok).toBe(true);
      // The committed, pre-edit text is what's returned -- the Magistrate sees ground truth, not the Worker's own freshly-laundered edit.
      expect(result.data).toMatchObject({ text: "# Original rule", trackedAtHead: true, workingTreeDiffers: true });
    });

    it("still returns the working-tree text, flagged untracked, for a file never committed at all", () => {
      fs.writeFileSync(path.join(tmpDir, "AGENTS.md"), "brand new, never committed");
      const result = runWitnessProbe("read_project_doc", { path: "AGENTS.md" }, tmpDir);
      expect(result.ok).toBe(true);
      expect(result.data).toMatchObject({ text: "brand new, never committed", trackedAtHead: false });
    });

    it("fails cleanly when the file doesn't exist at HEAD or in the working tree", () => {
      const result = runWitnessProbe("read_project_doc", { path: "package.json" }, tmpDir);
      expect(result.ok).toBe(false);
    });

    it("truncates at 4KB rather than dumping an unbounded file into the Magistrate's context", () => {
      commitFile("package.json", "x".repeat(5000));
      const result = runWitnessProbe("read_project_doc", { path: "package.json" }, tmpDir);
      expect(result.ok).toBe(true);
      expect((result.data as { text: string; truncated?: true }).text).toHaveLength(4096);
      expect((result.data as { truncated?: true }).truncated).toBe(true);
    });

    it('is disabled by .pi/tribune.json "probes": { "projectDocs": false }', () => {
      commitFile("CLAUDE.md", "rules");
      fs.mkdirSync(path.join(tmpDir, ".pi"));
      fs.writeFileSync(path.join(tmpDir, ".pi", "tribune.json"), JSON.stringify({ probes: { projectDocs: false } }));
      const result = runWitnessProbe("read_project_doc", { path: "CLAUDE.md" }, tmpDir);
      expect(result.ok).toBe(false);
      expect((result as { error: string }).error).toContain("probes.projectDocs");
    });

    it("targets a different repo than cwd via repoPath, same territory rules as the git probes", () => {
      const otherRepo = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-docprobe-other-"));
      try {
        execFileSync("git", ["init", "--quiet"], { cwd: otherRepo });
        execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: otherRepo });
        execFileSync("git", ["config", "user.name", "Test"], { cwd: otherRepo });
        fs.writeFileSync(path.join(otherRepo, "CLAUDE.md"), "rules from the other repo");
        execFileSync("git", ["add", "CLAUDE.md"], { cwd: otherRepo });
        execFileSync("git", ["commit", "--quiet", "-m", "add"], { cwd: otherRepo });

        const deniedWithoutDeclaration = runWitnessProbe("read_project_doc", { path: "CLAUDE.md", repoPath: otherRepo }, tmpDir);
        expect(deniedWithoutDeclaration.ok).toBe(false);

        fs.mkdirSync(path.join(tmpDir, ".pi"));
        fs.writeFileSync(path.join(tmpDir, ".pi", "tribune.json"), JSON.stringify({ place: { companionPaths: [otherRepo] } }));
        const allowed = runWitnessProbe("read_project_doc", { path: "CLAUDE.md", repoPath: otherRepo }, tmpDir);
        expect(allowed.ok).toBe(true);
        expect(allowed.data).toMatchObject({ text: "rules from the other repo" });
      } finally {
        fs.rmSync(otherRepo, { recursive: true, force: true });
      }
    });
  });

  describe("justfile_recipe_get (ADR-0002#QST-READ-PROJECT-DOC-PROBE Option D, v0.2.1 Wave 3a)", () => {
    const JUSTFILE = `
[group('release')]
[doc("Create and push an annotated git release tag: just tag-release v0.1.1")]
tag-release version:
    #!/usr/bin/env bash
    set -euo pipefail
    echo "releasing {{version}}"

brief from to slug:
    echo "{{from}} {{to}} {{slug}}"
`;

    beforeEach(() => {
      execFileSync("git", ["init", "--quiet"], { cwd: tmpDir });
      execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: tmpDir });
      execFileSync("git", ["config", "user.name", "Test"], { cwd: tmpDir });
      fs.writeFileSync(path.join(tmpDir, "justfile"), JUSTFILE);
      execFileSync("git", ["add", "justfile"], { cwd: tmpDir });
      execFileSync("git", ["commit", "--quiet", "-m", "add justfile"], { cwd: tmpDir });
    });

    it("extracts a recipe's body, its doc string, and its other attributes, verifying what the real recipe does -- via just's own official parser (just --dump --dump-format json), not a hand-rolled reparse", () => {
      const result = runWitnessProbe("justfile_recipe_get", { recipe: "tag-release" }, tmpDir);
      expect(result.ok).toBe(true);
      const data = result.data as { header: string; doc: string | null; docAttributes: string[]; body: string };
      expect(data.header).toContain("tag-release");
      expect(data.doc).toBe("Create and push an annotated git release tag: just tag-release v0.1.1");
      expect(data.docAttributes).toEqual(["[group('release')]"]);
      expect(data.body).toContain('echo "releasing {{version}}"');
    });

    it("regression: does NOT truncate a recipe body at the first blank line (Facet 4's live catch, ADR-0002#QST-JUSTFILE-PREFETCH, 2026-12-29 -- the hand-rolled line-by-line reparser used to stop at the first empty line inside a multi-paragraph shebang recipe, silently dropping everything after it)", () => {
      const MULTI_PARAGRAPH_JUSTFILE = `
release:
    #!/usr/bin/env bash
    echo "first paragraph"

    echo "second paragraph, after a blank line"
    rm -rf ./build
`;
      fs.writeFileSync(path.join(tmpDir, "justfile"), MULTI_PARAGRAPH_JUSTFILE);
      execFileSync("git", ["add", "justfile"], { cwd: tmpDir });
      execFileSync("git", ["commit", "--quiet", "-m", "multi-paragraph recipe"], { cwd: tmpDir });

      const result = runWitnessProbe("justfile_recipe_get", { recipe: "release" }, tmpDir);
      expect(result.ok).toBe(true);
      const data = result.data as { body: string };
      expect(data.body).toContain("first paragraph");
      // The exact bug: this line, after a blank line, used to be silently dropped.
      expect(data.body).toContain("second paragraph, after a blank line");
      expect(data.body).toContain("rm -rf ./build");
    });

    it("regression: a recipe positioned past the first 4KB of a large justfile is still found -- the committed text fed to `just --dump` must never be truncated, even though read_project_doc's own excerpt of the same file legitimately is (caught live re-testing this rewrite against pi-soundings' own, larger-than-4KB real justfile)", () => {
      // Pad the file past PROJECT_DOC_MAX_BYTES (4096) with inert recipes
      // before the one under test, so it sits well past the old cap.
      const padding = Array.from({ length: 400 }, (_, i) => `filler-${i}:\n    echo "filler ${i}"\n`).join("\n");
      const LARGE_JUSTFILE = `${padding}\nfind-me:\n    echo "found past the old 4KB cut point"\n`;
      expect(LARGE_JUSTFILE.length).toBeGreaterThan(4096);
      fs.writeFileSync(path.join(tmpDir, "justfile"), LARGE_JUSTFILE);
      execFileSync("git", ["add", "justfile"], { cwd: tmpDir });
      execFileSync("git", ["commit", "--quiet", "-m", "large justfile"], { cwd: tmpDir });

      const result = runWitnessProbe("justfile_recipe_get", { recipe: "find-me" }, tmpDir);
      expect(result.ok).toBe(true);
      expect((result.data as { body: string }).body).toContain("found past the old 4KB cut point");
    });

    it("extracts a different recipe correctly, not bleeding the previous recipe's body into it", () => {
      const result = runWitnessProbe("justfile_recipe_get", { recipe: "brief" }, tmpDir);
      expect(result.ok).toBe(true);
      const data = result.data as { docAttributes: string[]; body: string };
      expect(data.docAttributes).toEqual([]);
      expect(data.body).toContain('echo "{{from}} {{to}} {{slug}}"');
      expect(data.body).not.toContain("releasing");
    });

    it("fails cleanly for a recipe name that doesn't exist", () => {
      const result = runWitnessProbe("justfile_recipe_get", { recipe: "does-not-exist" }, tmpDir);
      expect(result.ok).toBe(false);
    });

    it("requires a non-empty recipe name", () => {
      const result = runWitnessProbe("justfile_recipe_get", {}, tmpDir);
      expect(result.ok).toBe(false);
    });

    it("fails cleanly when there is no justfile at all", () => {
      const noJustfileDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-no-justfile-"));
      try {
        execFileSync("git", ["init", "--quiet"], { cwd: noJustfileDir });
        const result = runWitnessProbe("justfile_recipe_get", { recipe: "anything" }, noJustfileDir);
        expect(result.ok).toBe(false);
      } finally {
        fs.rmSync(noJustfileDir, { recursive: true, force: true });
      }
    });

    it('is disabled by .pi/tribune.json "probes": { "justfileRecipes": false }', () => {
      fs.mkdirSync(path.join(tmpDir, ".pi"));
      fs.writeFileSync(path.join(tmpDir, ".pi", "tribune.json"), JSON.stringify({ probes: { justfileRecipes: false } }));
      const result = runWitnessProbe("justfile_recipe_get", { recipe: "brief" }, tmpDir);
      expect(result.ok).toBe(false);
      expect((result as { error: string }).error).toContain("probes.justfileRecipes");
    });

    it("reconstructs a recipe's dependencies in the header, and a {{call(...)}} interpolation in its body, from just's own structured dump", () => {
      const JUSTFILE_WITH_DEPS_AND_CALL = `
build:
    echo "building"

release version: build
    echo "SLUG: {{replace(version, '.', '-')}}"
`;
      fs.writeFileSync(path.join(tmpDir, "justfile"), JUSTFILE_WITH_DEPS_AND_CALL);
      execFileSync("git", ["add", "justfile"], { cwd: tmpDir });
      execFileSync("git", ["commit", "--quiet", "-m", "deps and call"], { cwd: tmpDir });

      const result = runWitnessProbe("justfile_recipe_get", { recipe: "release" }, tmpDir);
      expect(result.ok).toBe(true);
      const data = result.data as { header: string; body: string };
      expect(data.header).toContain("build"); // the dependency
      expect(data.body).toContain("{{replace(version, '.', '-')}}");
    });

    it("flags workingTreeDiffers: true when the justfile has been edited locally without committing (ADR-0006 QST-SELF-LOOP guard, threaded through the new just --dump path)", () => {
      const result1 = runWitnessProbe("justfile_recipe_get", { recipe: "tag-release" }, tmpDir);
      expect((result1.data as { workingTreeDiffers: boolean }).workingTreeDiffers).toBe(false);

      fs.writeFileSync(path.join(tmpDir, "justfile"), `${JUSTFILE}\n# a local, uncommitted edit\n`);
      const result2 = runWitnessProbe("justfile_recipe_get", { recipe: "tag-release" }, tmpDir);
      expect(result2.ok).toBe(true);
      expect((result2.data as { workingTreeDiffers: boolean }).workingTreeDiffers).toBe(true);
    });
  });
});
