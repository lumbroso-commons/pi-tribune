import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildPlaceSystemText, computePlaceHeader, extractCdTargets, loadPlaceConfig } from "../../src/magistrate/place.ts";
import type { SessionEntry } from "../../src/magistrate/context.ts";

function assistantToolCallEntry(id: string, name: string, args: unknown): SessionEntry {
  return { type: "message", message: { role: "assistant", content: [{ type: "toolCall", id, name, arguments: args }] } };
}

function toolResultEntry(toolCallId: string, isError: boolean): SessionEntry {
  return { type: "message", message: { role: "toolResult", content: [], isError, toolCallId } };
}

describe("loadPlaceConfig", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-place-config-test-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("returns {} when .pi/tribune.json doesn't exist", () => {
    expect(loadPlaceConfig(tmpDir)).toEqual({});
  });

  it("reads visibility, mustNotContain, and companionPaths when declared", () => {
    fs.mkdirSync(path.join(tmpDir, ".pi"));
    fs.writeFileSync(
      path.join(tmpDir, ".pi", "tribune.json"),
      JSON.stringify({ place: { visibility: "public", mustNotContain: ["docs/notes/private-*"], companionPaths: ["../sibling-repo"] } }),
    );
    expect(loadPlaceConfig(tmpDir)).toEqual({ visibility: "public", mustNotContain: ["docs/notes/private-*"], companionPaths: ["../sibling-repo"] });
  });

  it("ignores an invalid visibility value rather than passing it through", () => {
    fs.mkdirSync(path.join(tmpDir, ".pi"));
    fs.writeFileSync(path.join(tmpDir, ".pi", "tribune.json"), JSON.stringify({ place: { visibility: "sort-of-public" } }));
    expect(loadPlaceConfig(tmpDir)).toEqual({});
  });

  it("returns {} for malformed JSON instead of throwing", () => {
    fs.mkdirSync(path.join(tmpDir, ".pi"));
    fs.writeFileSync(path.join(tmpDir, ".pi", "tribune.json"), "{ not valid json");
    expect(loadPlaceConfig(tmpDir)).toEqual({});
  });
});

describe("computePlaceHeader", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-place-header-test-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("reports cwd alone when there's no git repo, no CLAUDE.md, and no README.md", () => {
    const header = computePlaceHeader(tmpDir, []);
    expect(header.cwd).toBe(path.resolve(tmpDir));
    expect(header.gitTopLevel).toBeUndefined();
    expect(header.originUrl).toBeUndefined();
    expect(header.missionLine).toBeUndefined();
    expect(header.missionLineSelfAuthored).toBe(false);
  });

  it("finds the git top-level and the origin remote URL -- zero subprocess, reading .git/config directly", () => {
    execFileSync("git", ["init", "--quiet"], { cwd: tmpDir });
    execFileSync("git", ["remote", "add", "origin", "https://github.com/example/repo.git"], { cwd: tmpDir });
    const header = computePlaceHeader(tmpDir, []);
    expect(header.gitTopLevel).toBe(path.resolve(tmpDir));
    expect(header.originUrl).toBe("https://github.com/example/repo.git");
  });

  it("finds the git top-level from a subdirectory, walking up", () => {
    execFileSync("git", ["init", "--quiet"], { cwd: tmpDir });
    const subdir = path.join(tmpDir, "src", "nested");
    fs.mkdirSync(subdir, { recursive: true });
    const header = computePlaceHeader(subdir, []);
    expect(header.gitTopLevel).toBe(path.resolve(tmpDir));
  });

  it("extracts the mission line from CLAUDE.md's 'What we're building' section", () => {
    fs.writeFileSync(path.join(tmpDir, "CLAUDE.md"), "# CLAUDE.md\n\n## Project Context\n\n### What we're building:\nA tool that does the thing.\n\n### Current focus:\nSomething else.\n");
    const header = computePlaceHeader(tmpDir, []);
    expect(header.missionLine).toBe("A tool that does the thing.");
  });

  it("falls back to README.md's first real paragraph when CLAUDE.md has no mission section", () => {
    fs.writeFileSync(path.join(tmpDir, "README.md"), "# my-project\n\n![badge](https://example.com/badge.svg)\n\nA README-only mission statement.\n");
    const header = computePlaceHeader(tmpDir, []);
    expect(header.missionLine).toBe("A README-only mission statement.");
  });

  it("tags the mission line as self-authored when the Worker itself wrote CLAUDE.md this session (QST-SELF-LOOP's narrow slice)", () => {
    fs.writeFileSync(path.join(tmpDir, "CLAUDE.md"), "### What we're building:\nSomething the Worker just wrote.\n");
    const entries: SessionEntry[] = [assistantToolCallEntry("call-1", "write", { path: "CLAUDE.md", content: "..." }), toolResultEntry("call-1", false)];
    const header = computePlaceHeader(tmpDir, entries);
    expect(header.missionLineSelfAuthored).toBe(true);
  });

  it("does NOT tag the mission line as self-authored when CLAUDE.md predates this session (the ordinary case)", () => {
    fs.writeFileSync(path.join(tmpDir, "CLAUDE.md"), "### What we're building:\nSomething written before this session.\n");
    const header = computePlaceHeader(tmpDir, []);
    expect(header.missionLineSelfAuthored).toBe(false);
  });

  it("includes declared place config fields alongside the computed ones", () => {
    fs.mkdirSync(path.join(tmpDir, ".pi"));
    fs.writeFileSync(path.join(tmpDir, ".pi", "tribune.json"), JSON.stringify({ place: { visibility: "private" } }));
    const header = computePlaceHeader(tmpDir, []);
    expect(header.visibility).toBe("private");
  });
});

describe("buildPlaceSystemText", () => {
  it("renders every present field, in a stable shape", () => {
    const text = buildPlaceSystemText({
      cwd: "/repo",
      gitTopLevel: "/repo",
      originUrl: "https://github.com/example/repo.git",
      missionLine: "Build the thing.",
      missionLineSelfAuthored: false,
      visibility: "public",
      mustNotContain: ["docs/notes/private-*"],
      companionPaths: ["../sibling"],
    });
    expect(text).toContain("Worker cwd: /repo");
    expect(text).toContain("Git top-level: /repo");
    expect(text).toContain("Git origin: https://github.com/example/repo.git");
    expect(text).toContain("Declared visibility: public");
    expect(text).toContain("Must never contain: docs/notes/private-*");
    expect(text).toContain("Declared companion paths (trusted siblings): ../sibling");
    expect(text).toContain("Repo mission: Build the thing.");
    expect(text).not.toContain("modified by this Worker");
  });

  it("tags a self-authored mission line so the Magistrate can't be steered by a Worker's own CLAUDE.md edit", () => {
    const text = buildPlaceSystemText({ cwd: "/repo", missionLine: "Something the Worker just wrote.", missionLineSelfAuthored: true });
    expect(text).toContain("modified by this Worker this session");
  });

  it("omits fields that weren't computed or declared, rather than printing empty placeholders", () => {
    const text = buildPlaceSystemText({ cwd: "/repo", missionLineSelfAuthored: false });
    expect(text).not.toContain("Git top-level");
    expect(text).not.toContain("Git origin");
    expect(text).not.toContain("Declared visibility");
    expect(text).not.toContain("Repo mission");
  });
});

describe("extractCdTargets", () => {
  it("returns an empty array for a command with no cd", () => {
    expect(extractCdTargets("ls -la")).toEqual([]);
  });

  it("finds a single cd target", () => {
    expect(extractCdTargets("cd src && ls")).toEqual(["src"]);
  });

  it("finds multiple cd targets across && -joined segments", () => {
    expect(extractCdTargets("cd ../sibling && cd nested && ls")).toEqual(["../sibling", "nested"]);
  });

  it("doesn't mistake a quoted 'cd' inside an unrelated argument for a real cd command (reuses the same quote-aware splitter Tier 1 trusts)", () => {
    expect(extractCdTargets('echo "please cd somewhere" && ls')).toEqual([]);
  });
});
