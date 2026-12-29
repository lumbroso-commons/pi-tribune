import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildResolvedRecipeAtHeadText, detectRecipeInvocations } from "../../src/magistrate/recipe-prefetch.ts";

describe("detectRecipeInvocations (ADR-0002#QST-JUSTFILE-PREFETCH, Option B)", () => {
  const cwd = "/repo";

  it("detects a plain `just <recipe>` invocation in cwd", () => {
    expect(detectRecipeInvocations("just tag-release v1.0.0", cwd)).toEqual([{ kind: "just", name: "tag-release", repoCwd: cwd }]);
  });

  it("detects an explicit --justfile target, resolving its DIRECTORY as the recipe's own repoCwd", () => {
    expect(detectRecipeInvocations("just --justfile ~/Programming/pi-soundings/justfile safe-commit msg", cwd)).toEqual([
      { kind: "just", name: "safe-commit", repoCwd: path.join(os.homedir(), "Programming/pi-soundings") },
    ]);
  });

  it("detects an explicit --working-directory target", () => {
    expect(detectRecipeInvocations("just --working-directory ~/Programming/pi-gear stamp", cwd)).toEqual([
      { kind: "just", name: "stamp", repoCwd: path.join(os.homedir(), "Programming/pi-gear") },
    ]);
  });

  it("tracks a `cd <dir> &&` prefix as the carry-over repoCwd for a later just invocation in the same compound command", () => {
    expect(detectRecipeInvocations("cd ~/Programming/pi-soundings && just stamp", cwd)).toEqual([
      { kind: "just", name: "stamp", repoCwd: path.join(os.homedir(), "Programming/pi-soundings") },
    ]);
  });

  it("detects a plain `npm run <script>` invocation", () => {
    expect(detectRecipeInvocations("npm run test", cwd)).toEqual([{ kind: "npm-run", name: "test", repoCwd: cwd }]);
  });

  it("returns [] for a command naming neither just nor npm run", () => {
    expect(detectRecipeInvocations("git status", cwd)).toEqual([]);
  });

  it("returns [] for a compound command with an opaque substitution -- same fail-safe caution as the Tier-1 statute engine's own omakase/redirection checks", () => {
    expect(detectRecipeInvocations("just $(echo tag-release)", cwd)).toEqual([]);
  });

  it("skips an unrecognized flag conservatively rather than mistaking its value for the recipe name", () => {
    // "--color" isn't a flag this detector knows takes a value, so it's
    // skipped outright; the first genuinely bare token is the recipe.
    expect(detectRecipeInvocations("just --color always tag-release", cwd)).toEqual([{ kind: "just", name: "always", repoCwd: cwd }]);
  });
});

describe("buildResolvedRecipeAtHeadText (live, real just/git subprocess calls)", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-recipe-prefetch-test-"));
    execFileSync("git", ["init", "--quiet"], { cwd: tmpDir });
    execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: tmpDir });
    execFileSync("git", ["config", "user.name", "Test"], { cwd: tmpDir });
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("resolves a just recipe's committed body when the pending command names it directly", () => {
    fs.writeFileSync(path.join(tmpDir, "justfile"), "release version:\n    echo \"releasing {{version}}\"\n");
    execFileSync("git", ["add", "justfile"], { cwd: tmpDir });
    execFileSync("git", ["commit", "--quiet", "-m", "add justfile"], { cwd: tmpDir });

    const text = buildResolvedRecipeAtHeadText("just release v1.0.0", tmpDir);
    expect(text).toContain("just release");
    expect(text).toContain('echo "releasing {{version}}"');
  });

  it("resolves an npm script's committed body from package.json", () => {
    fs.writeFileSync(path.join(tmpDir, "package.json"), JSON.stringify({ name: "x", scripts: { test: "vitest run" } }));
    execFileSync("git", ["add", "package.json"], { cwd: tmpDir });
    execFileSync("git", ["commit", "--quiet", "-m", "add package.json"], { cwd: tmpDir });

    const text = buildResolvedRecipeAtHeadText("npm run test", tmpDir);
    expect(text).toContain("npm run test");
    expect(text).toContain("vitest run");
  });

  it("returns undefined (never throws) when the named recipe doesn't exist in the justfile", () => {
    fs.writeFileSync(path.join(tmpDir, "justfile"), "build:\n    echo building\n");
    execFileSync("git", ["add", "justfile"], { cwd: tmpDir });
    execFileSync("git", ["commit", "--quiet", "-m", "add justfile"], { cwd: tmpDir });

    expect(buildResolvedRecipeAtHeadText("just does-not-exist", tmpDir)).toBeUndefined();
  });

  it("returns undefined (never throws) when there is no justfile at all", () => {
    expect(buildResolvedRecipeAtHeadText("just anything", tmpDir)).toBeUndefined();
  });

  it("returns undefined for a command that names no just/npm run invocation", () => {
    expect(buildResolvedRecipeAtHeadText("git status", tmpDir)).toBeUndefined();
  });

  it("truncates with a clear note rather than an unbounded dump when the resolved recipe body is very large", () => {
    const hugeBody = Array.from({ length: 500 }, (_, i) => `    echo "line ${i}"`).join("\n");
    fs.writeFileSync(path.join(tmpDir, "justfile"), `big:\n${hugeBody}\n`);
    execFileSync("git", ["add", "justfile"], { cwd: tmpDir });
    execFileSync("git", ["commit", "--quiet", "-m", "add huge justfile"], { cwd: tmpDir });

    const text = buildResolvedRecipeAtHeadText("just big", tmpDir);
    expect(text).toBeDefined();
    expect((text as string).length).toBeLessThan(3072 + 200);
    expect(text).toContain("truncated -- remaining recipes inspectable via justfile_recipe_get");
  });
});
