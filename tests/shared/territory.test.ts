import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isInTerritory, loadCompanionPaths } from "../../src/shared/territory.ts";

describe("isInTerritory", () => {
  const cwd = "/repo";

  it("is true for cwd itself and anything inside it", () => {
    expect(isInTerritory("/repo", cwd, [])).toBe(true);
    expect(isInTerritory("/repo/src/index.ts", cwd, [])).toBe(true);
  });

  it("is false for a path outside cwd with no declared companion paths", () => {
    expect(isInTerritory("/Users/someone/Downloads/file.pdf", cwd, [])).toBe(false);
  });

  it("is true for a path inside a declared (absolute) companion path", () => {
    expect(isInTerritory("/sibling-repo/README.md", cwd, ["/sibling-repo"])).toBe(true);
  });

  it("resolves a relative companion path against cwd", () => {
    expect(isInTerritory("/Users/me/sibling-repo/README.md", "/Users/me/repo", ["../sibling-repo"])).toBe(true);
  });

  it("does not mistake a sibling directory sharing a path PREFIX for being inside cwd (/repo vs /repo-evil)", () => {
    expect(isInTerritory("/repo-evil/secret.txt", cwd, [])).toBe(false);
  });
});

describe("loadCompanionPaths", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-companion-paths-test-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("returns [] when .pi/tribune.json doesn't exist", () => {
    expect(loadCompanionPaths(tmpDir)).toEqual([]);
  });

  it("reads place.companionPaths when declared", () => {
    fs.mkdirSync(path.join(tmpDir, ".pi"));
    fs.writeFileSync(path.join(tmpDir, ".pi", "tribune.json"), JSON.stringify({ place: { companionPaths: ["../sibling-repo"] } }));
    expect(loadCompanionPaths(tmpDir)).toEqual(["../sibling-repo"]);
  });

  it("returns [] for malformed JSON instead of throwing", () => {
    fs.mkdirSync(path.join(tmpDir, ".pi"));
    fs.writeFileSync(path.join(tmpDir, ".pi", "tribune.json"), "{ not valid json");
    expect(loadCompanionPaths(tmpDir)).toEqual([]);
  });

  it("returns [] when companionPaths is malformed (not an array of strings)", () => {
    fs.mkdirSync(path.join(tmpDir, ".pi"));
    fs.writeFileSync(path.join(tmpDir, ".pi", "tribune.json"), JSON.stringify({ place: { companionPaths: [42] } }));
    expect(loadCompanionPaths(tmpDir)).toEqual([]);
  });
});
