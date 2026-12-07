import { describe, expect, it } from "vitest";
import { matchBashPattern, matchPathPattern, pathGlobToRegExp, simpleGlobToRegExp } from "../../src/statute/match.ts";

describe("pathGlobToRegExp", () => {
  it("a single * does not cross a path separator", () => {
    const re = pathGlobToRegExp("docs/*.md");
    expect(re.test("docs/readme.md")).toBe(true);
    expect(re.test("docs/inbox/readme.md")).toBe(false);
  });

  it("** crosses path separators, including matching zero segments", () => {
    const re = pathGlobToRegExp("docs/**");
    expect(re.test("docs/inbox/agent-sessions.json")).toBe(true);
    expect(re.test("docs/x")).toBe(true);
  });

  it("a leading **/ also matches with nothing before the slash", () => {
    const re = pathGlobToRegExp("**/id_rsa*");
    expect(re.test("id_rsa")).toBe(true);
    expect(re.test(".ssh/id_rsa.pub")).toBe(true);
  });
});

describe("simpleGlobToRegExp", () => {
  it("* matches across anything, including slashes", () => {
    const re = simpleGlobToRegExp("just safe-commit *");
    expect(re.test('just safe-commit "msg" docs/inbox/x.md')).toBe(true);
  });
});

describe("matchBashPattern", () => {
  it("exact pattern with no wildcard only matches the identical command", () => {
    expect(matchBashPattern("just --list", "just --list")).toBe(true);
    expect(matchBashPattern("just --list", "just --list extra")).toBe(false);
  });

  it("a `:*` suffix is a word-boundary-safe prefix match, not a raw substring prefix", () => {
    expect(matchBashPattern("rm:*", "rm -rf /tmp/x")).toBe(true);
    expect(matchBashPattern("rm:*", "rm")).toBe(true);
    // The real-world bug this guards against: "rm:*" must not match "rmdir",
    // or a settings.json entry meant to scope `rm` would silently also cover
    // an unrelated command that happens to start with the same letters.
    expect(matchBashPattern("rm:*", "rmdir -p foo")).toBe(false);
  });

  it("a multi-word prefix matches the command and anything after it", () => {
    expect(matchBashPattern("git push:*", "git push origin main")).toBe(true);
    expect(matchBashPattern("git push:*", "git push")).toBe(true);
    expect(matchBashPattern("git push:*", "git pushx")).toBe(false);
  });

  it("a bare trailing * (no colon) also works, matching this repo's own settings.json style", () => {
    expect(matchBashPattern("just safe-commit *", 'just safe-commit "msg" docs/x.md')).toBe(true);
    expect(matchBashPattern("just safe-commit *", "just safe-commit")).toBe(false);
  });
});

describe("matchPathPattern", () => {
  const cwd = "/repo";

  it("matches a recursive directory pattern against a nested relative path", () => {
    expect(matchPathPattern("./docs/**", "/repo/docs/inbox/agent-sessions.json", cwd)).toBe(true);
    expect(matchPathPattern("./docs/**", "/repo/src/index.ts", cwd)).toBe(false);
  });

  it("a bare pattern with no slash matches the basename anywhere in the tree", () => {
    expect(matchPathPattern(".env*", "/repo/.env", cwd)).toBe(true);
    expect(matchPathPattern(".env*", "/repo/packages/api/.env.local", cwd)).toBe(true);
    expect(matchPathPattern(".env*", "/repo/environment.ts", cwd)).toBe(false);
  });

  it("resolves a relative tool-input path against cwd before matching", () => {
    expect(matchPathPattern("./docs/inbox/*.md", "docs/inbox/example.md", cwd)).toBe(true);
  });
});
