import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkSelfProtection, vigilDir } from "../../src/statute/self-protection.ts";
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

  it("blocks read/write/edit under pi-vigil's own ledger directory", () => {
    process.env.PI_CODING_AGENT_DIR = "/repo/.fake-agent-dir";
    const ledgerFile = path.join(vigilDir(), "ledgers", "--repo--", "session-1.jsonl");
    expect(checkSelfProtection(writeCall(ledgerFile), CWD)).toBeDefined();
    expect(checkSelfProtection(editCall(ledgerFile), CWD)).toBeDefined();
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
