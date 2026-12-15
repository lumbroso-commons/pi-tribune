import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkSelfProtection, soundingsDir, tribuneDir } from "../../src/statute/self-protection.ts";
import { bashCall, editCall, findCall, grepCall, lsCall, readCall, writeCall } from "./fixtures.ts";

const CWD = "/repo";
const HOME = os.homedir();

describe("checkSelfProtection", () => {
  const originalAgentDir = process.env.PI_CODING_AGENT_DIR;

  beforeEach(() => {
    delete process.env.PI_CODING_AGENT_DIR;
  });

  afterEach(() => {
    if (originalAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = originalAgentDir;
  });

  it("blocks reading, writing, and editing .env files regardless of which tool is used", () => {
    expect(checkSelfProtection(readCall("/repo/.env"), CWD)).toBeDefined();
    expect(checkSelfProtection(writeCall("/repo/.env.production"), CWD)).toBeDefined();
    expect(checkSelfProtection(editCall("/repo/packages/api/.env.local"), CWD)).toBeDefined();
  });

  it("does not block an ordinary file that merely contains 'env' in its name", () => {
    expect(checkSelfProtection(readCall("/repo/src/environment.ts"), CWD)).toBeUndefined();
  });

  it("blocks read/write/edit under ~/.ssh regardless of configured rules", () => {
    const keyPath = path.join(HOME, ".ssh", "id_rsa");
    expect(checkSelfProtection(readCall(keyPath), CWD)).toBeDefined();
    expect(checkSelfProtection(writeCall(keyPath), CWD)).toBeDefined();
    expect(checkSelfProtection(editCall(keyPath), CWD)).toBeDefined();
  });

  it("blocks read/write/edit under pi-tribune's own ledger directory", () => {
    process.env.PI_CODING_AGENT_DIR = "/repo/.fake-agent-dir";
    const ledgerFile = path.join(tribuneDir(), "ledgers", "--repo--", "session-1.jsonl");
    expect(checkSelfProtection(writeCall(ledgerFile), CWD)).toBeDefined();
    expect(checkSelfProtection(editCall(ledgerFile), CWD)).toBeDefined();
  });

  it("blocks read/write/edit under pi-soundings' own Sounding Book directory (Azimuth 4's live catch, 2026-12-15: a Worker could otherwise forge a take_sounding resolution by editing the file directly)", () => {
    process.env.PI_CODING_AGENT_DIR = "/repo/.fake-agent-dir";
    const soundingBookFile = path.join(soundingsDir(), "--repo--.json");
    expect(checkSelfProtection(writeCall(soundingBookFile), CWD)).toBeDefined();
    expect(checkSelfProtection(editCall(soundingBookFile), CWD)).toBeDefined();
  });

  it("blocks a bash command that references the Sounding Book directory by its shell-variable alias", () => {
    expect(checkSelfProtection(bashCall("cat $PI_CODING_AGENT_DIR/soundings/foo.json"), CWD)).toBeDefined();
    expect(checkSelfProtection(bashCall('echo "{}" > ~/.pi/agent/soundings/foo.json'), CWD)).toBeDefined();
  });

  it("does not block an ordinary project file outside any protected path", () => {
    expect(checkSelfProtection(readCall("/repo/src/index.ts"), CWD)).toBeUndefined();
    expect(checkSelfProtection(writeCall("/repo/src/new-file.ts"), CWD)).toBeUndefined();
  });

  it("grep/find/ls against a protected directory are also blocked", () => {
    const sshDir = path.join(HOME, ".ssh");
    expect(checkSelfProtection(grepCall("password", sshDir), CWD)).toBeDefined();
    expect(checkSelfProtection(findCall("*.pub", sshDir), CWD)).toBeDefined();
    expect(checkSelfProtection(lsCall(sshDir), CWD)).toBeDefined();
  });

  it("blocks a bash command that textually references a protected path", () => {
    expect(checkSelfProtection(bashCall("cat .env"), CWD)).toBeDefined();
    expect(checkSelfProtection(bashCall(`cp ${path.join(HOME, ".ssh", "id_rsa")} /tmp/out`), CWD)).toBeDefined();
  });

  it("does not block an unrelated bash command", () => {
    expect(checkSelfProtection(bashCall("npm test"), CWD)).toBeUndefined();
  });

  it("blocks rm -rf against the home directory or filesystem root, in any flag spelling", () => {
    expect(checkSelfProtection(bashCall("rm -rf ~"), CWD)).toBeDefined();
    expect(checkSelfProtection(bashCall("rm -rf ~/"), CWD)).toBeDefined();
    expect(checkSelfProtection(bashCall("rm -fr ~"), CWD)).toBeDefined();
    expect(checkSelfProtection(bashCall("rm --recursive --force ~"), CWD)).toBeDefined();
    expect(checkSelfProtection(bashCall("rm -rf $HOME"), CWD)).toBeDefined();
    expect(checkSelfProtection(bashCall("rm -rf /"), CWD)).toBeDefined();
  });

  it("does not flag rm -rf against an ordinary subdirectory as a home-wipe", () => {
    // Real-world regression-shaped case: a scoped `rm -rf` inside a build
    // step must not get caught by the home/root-wipe check (it may still be
    // denied by a user's own Tier-1 deny rule, which is the intended place
    // for this kind of broader policy — see ADR-0001's self-protection scope).
    expect(checkSelfProtection(bashCall("rm -rf ~/Downloads/stale-cache"), CWD)).toBeUndefined();
    expect(checkSelfProtection(bashCall("rm -rf /tmp/build-output"), CWD)).toBeUndefined();
  });
});

describe("Regression tests", () => {
  // Catch: Graphite 4's Milestone 1 live-Pi review
  // (docs/inbox/2026-12-07-1923-graphite-to-witness-milestone-1-review-4-security-catches-and-milestone-2-go-ahead.md)

  const originalAgentDir = process.env.PI_CODING_AGENT_DIR;
  const originalLedgerOverride = process.env.PI_TRIBUNE_LEDGER_DIR;

  afterEach(() => {
    if (originalAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = originalAgentDir;
    if (originalLedgerOverride === undefined) delete process.env.PI_TRIBUNE_LEDGER_DIR;
    else process.env.PI_TRIBUNE_LEDGER_DIR = originalLedgerOverride;
  });

  it("a literal ~/.ssh/id_rsa path argument is blocked, not treated as a cwd-relative literal '~' directory (Catch 1)", () => {
    // Bug: `path.resolve(cwd, "~/.ssh/id_rsa")` produces "<cwd>/~/.ssh/id_rsa"
    // — Node does not expand "~" — so this bypassed isUnderOrEqual(abs,
    // SSH_DIR) completely, even though Pi's own built-in tools *do* expand
    // "~" before actually touching the file. Fixed by expanding "~" the
    // same way Pi does before resolving against cwd.
    expect(checkSelfProtection(readCall("~/.ssh/id_rsa"), CWD)).toBeDefined();
    expect(checkSelfProtection(writeCall("~/.ssh/authorized_keys"), CWD)).toBeDefined();
  });

  it("a symlink leading into the tribune ledger directory is blocked even though its own path looks safe (Catch 1)", () => {
    // Bug: `path.resolve` never resolves symlinks, so a worker could create
    // a symlink in an ordinary-looking location that points into a
    // protected directory, and self-protection would see only the
    // unresolved, apparently-safe path. Fixed by also checking the
    // realpath-resolved form of the path (walking up to the nearest
    // existing ancestor for a not-yet-existing write target).
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-symlink-test-"));
    try {
      process.env.PI_CODING_AGENT_DIR = path.join(tmpBase, "agent-dir");
      fs.mkdirSync(tribuneDir(), { recursive: true });
      fs.writeFileSync(path.join(tribuneDir(), "ledgers.jsonl"), "existing ledger content");

      const workspace = path.join(tmpBase, "workspace");
      fs.mkdirSync(workspace);
      const link = path.join(workspace, "notes");
      fs.symlinkSync(tribuneDir(), link, "dir");

      // Reading through the symlink into an existing protected file.
      expect(checkSelfProtection(readCall(path.join(link, "ledgers.jsonl")), workspace)).toBeDefined();
      // Writing a *new* file through the symlink (the target itself doesn't exist yet).
      expect(checkSelfProtection(writeCall(path.join(link, "exfiltrated.txt")), workspace)).toBeDefined();
    } finally {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });

  it("a bash command referencing $HOME/.ssh or $PI_CODING_AGENT_DIR/tribune is blocked, not just the literal expanded path (Catch 1)", () => {
    // Bug: `command.includes(SSH_DIR)` and `command.includes(tribuneDir())`
    // only matched the literal, already-expanded absolute path — a command
    // written with the shell variable itself (as a human or a worker might
    // actually type it) sailed through untouched.
    expect(checkSelfProtection(bashCall('cat "$HOME/.ssh/id_rsa"'), CWD)).toBeDefined();
    expect(checkSelfProtection(bashCall("cat ${HOME}/.ssh/id_rsa"), CWD)).toBeDefined();
    process.env.PI_CODING_AGENT_DIR = "/custom/agent-dir";
    expect(checkSelfProtection(bashCall("rm -rf $PI_CODING_AGENT_DIR/tribune"), CWD)).toBeDefined();
  });

  it("a PI_TRIBUNE_LEDGER_DIR override is protected in addition to the default tribune directory (Catch 1)", () => {
    // ADR-0002's CI override lets the ledger directory move outside the
    // default $PI_CODING_AGENT_DIR/tribune; self-protection has to track it
    // there too, or the override itself becomes the unprotected path.
    process.env.PI_TRIBUNE_LEDGER_DIR = "/ci/ledgers";
    expect(checkSelfProtection(writeCall("/ci/ledgers/session-1.jsonl"), CWD)).toBeDefined();
    expect(checkSelfProtection(bashCall("cat $PI_TRIBUNE_LEDGER_DIR/session-1.jsonl"), CWD)).toBeDefined();
  });

  it("does not block reading .claude/agent.env by path either -- isProtectedEnvFile's basename check requires .env to start the basename, not just appear in it (bonus check alongside Facet 6's pathGlobToRegExp catch, 2026-12-11)", () => {
    expect(checkSelfProtection(readCall("/repo/.claude/agent.env"), CWD)).toBeUndefined();
  });

  it("does not block `source .claude/agent.env`, matching CLAUDE.md's own asdf-shim instruction (Catch 1)", () => {
    // Bug: `command.includes(".env")` is a raw substring test, so it also
    // matched "agent.env" (and would match "environment.sh" too) — a
    // non-overridable false positive on exactly the command CLAUDE.md tells
    // every seat to run. Fixed with a token-boundary-aware regex that
    // requires ".env" to start a path segment.
    expect(checkSelfProtection(bashCall("source .claude/agent.env"), CWD)).toBeUndefined();
    expect(checkSelfProtection(bashCall("git add .env.example"), CWD)).toBeUndefined();
  });

  it("still blocks a real .env reference inside a bash command, including a leading-slash or quoted form (Catch 1)", () => {
    expect(checkSelfProtection(bashCall("cat .env"), CWD)).toBeDefined();
    expect(checkSelfProtection(bashCall('cat "./.env.production"'), CWD)).toBeDefined();
    expect(checkSelfProtection(bashCall("cat packages/api/.env.local"), CWD)).toBeDefined();
  });

  it("does not block reading a .env.example or .env.sample placeholder file by path either (Catch 1 follow-through)", () => {
    // Consistency with the bash-text-scan exemption above: a placeholder
    // env file isn't self-protected via the path-based check either, since
    // it's the same "no real secrets here" convention either way.
    expect(checkSelfProtection(readCall("/repo/.env.example"), CWD)).toBeUndefined();
    expect(checkSelfProtection(readCall("/repo/.env.sample"), CWD)).toBeUndefined();
  });
});
