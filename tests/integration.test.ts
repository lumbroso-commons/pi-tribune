/**
 * End-to-end wiring check for `src/index.ts` itself — every other test file
 * exercises `src/statute/`, `src/witnesses/`, or `src/ledger/` in isolation,
 * but none of them catch a mistake in how `index.ts` actually wires those
 * modules together (a wrong import path, a field name typo in the ledger
 * record it builds, `/vigil-export` reading the wrong path). This drives
 * the real default export with a minimal fake Pi, the same way Pi itself
 * would, instead of mocking any of pi-vigil's own modules.
 */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { ExtensionAPI, ExtensionCommandContext, ExtensionContext, ToolCallEvent, ToolCallEventResult } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import pivigil from "../src/index.ts";
import { ledgerFilePath } from "../src/ledger/paths.ts";
import type { TortLedgerRecord } from "../src/ledger/types.ts";

type ToolCallHandler = (event: ToolCallEvent, ctx: ExtensionContext) => Promise<ToolCallEventResult | void>;
type CommandHandler = (args: string, ctx: ExtensionCommandContext) => Promise<void>;

function installExtension(): { toolCall: ToolCallHandler; vigilExport: CommandHandler } {
  let toolCall: ToolCallHandler | undefined;
  let vigilExport: CommandHandler | undefined;
  const fakePi = {
    on: (event: string, handler: ToolCallHandler) => {
      if (event === "tool_call") toolCall = handler;
      return () => {};
    },
    registerCommand: (name: string, options: { handler: CommandHandler }) => {
      if (name === "vigil-export") vigilExport = options.handler;
    },
  } as unknown as ExtensionAPI;

  pivigil(fakePi);
  if (!toolCall || !vigilExport) throw new Error("extension did not register the expected hooks");
  return { toolCall, vigilExport };
}

/** A test double, not a real `ExtensionContext` — only the fields pi-vigil's own code actually reads. */
function fakeContext(cwd: string, sessionId: string): ExtensionContext & ExtensionCommandContext {
  const fake = {
    cwd,
    hasUI: true,
    model: undefined,
    sessionManager: { getSessionId: () => sessionId },
    ui: {
      notify: (_message: string, _level?: string) => {},
      confirm: async () => true,
    },
  };
  return fake as unknown as ExtensionContext & ExtensionCommandContext;
}

describe("src/index.ts integration", () => {
  let tmpDir: string;
  const originalAgentDir = process.env.PI_CODING_AGENT_DIR;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-vigil-integration-test-"));
    process.env.PI_CODING_AGENT_DIR = path.join(tmpDir, "agent-dir");
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (originalAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = originalAgentDir;
  });

  it("an allowed bash call is let through and still gets a Tort Ledger record", async () => {
    const { toolCall } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    const ctx = fakeContext(repo, "session-1");
    const event = { type: "tool_call" as const, toolCallId: "t1", toolName: "bash" as const, input: { command: "echo hi" } };

    const result = await toolCall(event, ctx);
    expect(result).toBeUndefined();

    const ledgerPath = ledgerFilePath(repo, "session-1");
    const record = JSON.parse(fs.readFileSync(ledgerPath, "utf-8").trim()) as TortLedgerRecord;
    expect(record.tool).toBe("bash");
    expect(record.tier1Disposition).toBe("ask");
    expect(record.sessionId).toBe("session-1");
    expect(record.toolCallId).toBe("t1");
  });

  it("a self-protected .env write is blocked and the block is itself recorded on the ledger", async () => {
    const { toolCall } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    const ctx = fakeContext(repo, "session-2");
    const event = {
      type: "tool_call" as const,
      toolCallId: "t2",
      toolName: "write" as const,
      input: { path: path.join(repo, ".env"), content: "SECRET=1" },
    };

    const result = await toolCall(event, ctx);
    expect(result).toMatchObject({ block: true });

    const ledgerPath = ledgerFilePath(repo, "session-2");
    const record = JSON.parse(fs.readFileSync(ledgerPath, "utf-8").trim()) as TortLedgerRecord;
    expect(record.tier1Disposition).toBe("deny");
    expect(record.selfProtected).toBe(true);
  });

  it("a nested (codemode) call's parentToolCallId is captured on its ledger record", async () => {
    const { toolCall } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    const ctx = fakeContext(repo, "session-3");
    const event = {
      type: "tool_call" as const,
      toolCallId: "t3/0",
      parentToolCallId: "t3",
      toolName: "bash" as const,
      input: { command: "echo nested" },
    };

    await toolCall(event, ctx);

    const ledgerPath = ledgerFilePath(repo, "session-3");
    const record = JSON.parse(fs.readFileSync(ledgerPath, "utf-8").trim()) as TortLedgerRecord;
    expect(record.parentToolCallId).toBe("t3");
  });

  it("/vigil-export reads that same ledger back out, sanitized", async () => {
    const { toolCall, vigilExport } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    const ctx = fakeContext(repo, "session-4");
    await toolCall({ type: "tool_call", toolCallId: "t4", toolName: "bash", input: { command: "echo hi" } }, ctx);

    await vigilExport("session-4", ctx);

    const outPath = path.join(repo, "vigil-export-session-4.json");
    const exported = JSON.parse(fs.readFileSync(outPath, "utf-8"));
    expect(exported).toHaveLength(1);
    expect(exported[0].toolCallId).toBe("t4");
  });
});
