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

  describe("regression tests (Wave 2.1, Graphite 4's cross-family review Catch #1, 2026-12-17-1913-*.md)", () => {
    let tmpDir: string;
    let home: string;

    beforeEach(() => {
      tmpDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-territory-regress-")));
      home = os.homedir();
    });

    afterEach(() => {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    });

    it("expands a ~-prefixed companion path instead of silently failing to match anything (fixes: path.isAbsolute('~/x') is false, so a tilde path used to skip path.resolve entirely and never match)", () => {
      const companion = path.join(tmpDir, "companion-repo");
      fs.mkdirSync(companion);
      const tildeCompanion = `~${companion.slice(home.length)}`; // e.g. "~/Programming/companion-repo", only meaningful when tmpDir is under $HOME -- see fallback below
      if (companion.startsWith(home)) {
        expect(isInTerritory(path.join(companion, "file.txt"), tmpDir, [tildeCompanion])).toBe(true);
      } else {
        // On a machine where the OS temp dir isn't under $HOME (common in CI sandboxes), fall back to
        // exercising expandTilde's own well-known case directly: "~" alone must resolve to $HOME.
        expect(isInTerritory(home, "/does-not-matter", ["~"])).toBe(true);
      }
    });

    it("matches a companion path declared with a trailing slash against an abs path that has none (fixes: an absolute root with a trailing slash used to skip path.resolve's own normalization)", () => {
      const companion = path.join(tmpDir, "sibling");
      fs.mkdirSync(companion);
      expect(isInTerritory(path.join(companion, "README.md"), tmpDir, [`${companion}/`])).toBe(true);
    });

    it("resolves a symlink inside cwd that points OUTSIDE declared territory, and correctly reports it as out-of-territory (fixes: a lexical-only check treated a symlink's literal location as its effective location)", () => {
      const outside = path.join(tmpDir, "outside-territory");
      fs.mkdirSync(outside);
      fs.writeFileSync(path.join(outside, "secret.txt"), "shh");
      const insideCwd = path.join(tmpDir, "project");
      fs.mkdirSync(insideCwd);
      const link = path.join(insideCwd, "escape-link");
      fs.symlinkSync(outside, link);
      // The symlink's own literal path is inside cwd, but it resolves outside both cwd and companionPaths.
      expect(isInTerritory(path.join(link, "secret.txt"), insideCwd, [])).toBe(false);
    });

    it("resolves a symlink inside cwd that points to another declared companion path as correctly in-territory", () => {
      const companion = path.join(tmpDir, "real-companion");
      fs.mkdirSync(companion);
      const insideCwd = path.join(tmpDir, "project");
      fs.mkdirSync(insideCwd);
      const link = path.join(insideCwd, "link-to-companion");
      fs.symlinkSync(companion, link);
      expect(isInTerritory(path.join(link, "file.txt"), insideCwd, [companion])).toBe(true);
    });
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
