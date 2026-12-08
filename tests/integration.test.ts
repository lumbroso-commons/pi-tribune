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
import type { ExtensionAPI, ExtensionCommandContext, ExtensionContext, ToolCallEvent, ToolCallEventResult, ToolResultEvent, ToolResultEventResult } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import pivigil from "../src/index.ts";
import { ledgerFilePath } from "../src/ledger/paths.ts";
import type { TortLedgerRecord } from "../src/ledger/types.ts";
import { loadPrecedents } from "../src/precedents/store.ts";
import { fakeAssistantMessage, fakeModel, fakeModelRegistry, verdictJsonText } from "./magistrate/fixtures.ts";

type ToolCallHandler = (event: ToolCallEvent, ctx: ExtensionContext) => Promise<ToolCallEventResult | void>;
type ToolResultHandler = (event: ToolResultEvent, ctx: ExtensionContext) => Promise<ToolResultEventResult | void>;
type CommandHandler = (args: string, ctx: ExtensionCommandContext) => Promise<void>;

function installExtension(): { toolCall: ToolCallHandler; toolResult: ToolResultHandler; vigilExport: CommandHandler; vigilReview: CommandHandler } {
  let toolCall: ToolCallHandler | undefined;
  let toolResult: ToolResultHandler | undefined;
  let vigilExport: CommandHandler | undefined;
  let vigilReview: CommandHandler | undefined;
  const fakePi = {
    on: (event: string, handler: ToolCallHandler | ToolResultHandler) => {
      if (event === "tool_call") toolCall = handler as ToolCallHandler;
      if (event === "tool_result") toolResult = handler as ToolResultHandler;
      return () => {};
    },
    registerCommand: (name: string, options: { handler: CommandHandler }) => {
      if (name === "vigil-export") vigilExport = options.handler;
      if (name === "vigil-review") vigilReview = options.handler;
    },
  } as unknown as ExtensionAPI;

  pivigil(fakePi);
  if (!toolCall || !toolResult || !vigilExport || !vigilReview) throw new Error("extension did not register the expected hooks");
  return { toolCall, toolResult, vigilExport, vigilReview };
}

/** A test double, not a real `ExtensionContext` — only the fields pi-vigil's own code actually reads. */
function fakeContext(
  cwd: string,
  sessionId: string,
  options?: { modelRegistry?: ReturnType<typeof fakeModelRegistry>; confirm?: () => Promise<boolean> },
): ExtensionContext & ExtensionCommandContext {
  const fake = {
    cwd,
    hasUI: true,
    model: undefined,
    modelRegistry: options?.modelRegistry,
    sessionManager: { getSessionId: () => sessionId, getBranch: () => [] },
    ui: {
      notify: (_message: string, _level?: string) => {},
      confirm: options?.confirm ?? (async () => true),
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
    expect(fs.statSync(outPath).mode & 0o777).toBe(0o600);
  });

  it("regression: /vigil-export rejects a path-traversal-shaped session id instead of reading/writing outside the ledger directory", async () => {
    const { vigilExport } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    const ctx = fakeContext(repo, "session-ignored");

    await vigilExport("../../../etc/passwd", ctx);

    expect(fs.existsSync(path.join(repo, "vigil-export-../../../etc/passwd.json"))).toBe(false);
    expect(fs.readdirSync(repo)).toEqual([]);
  });

  it("regression: /vigil-review rejects a path-traversal-shaped session id the same way /vigil-export does", async () => {
    const { vigilReview } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    const ctx = fakeContext(repo, "session-ignored");

    await vigilReview("../../../etc/passwd", ctx);

    expect(fs.readdirSync(repo)).toEqual([]);
  });

  it("a Tier-1 'ask' call the Magistrate allows executes without ever prompting a human", async () => {
    const { toolCall } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    const bench = fakeModel({ provider: "anthropic", id: "claude-haiku-5-5", costInput: 1 });
    const modelRegistry = fakeModelRegistry({
      available: [bench],
      findResult: undefined,
      authedIds: [],
      completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ observedFacts: "matches intent", unverifiedClaims: "none", wouldFlipIf: "nothing", verdict: "allow" }) }])],
    });
    let humanWasAsked = false;
    const ctx = fakeContext(repo, "session-5", { modelRegistry, confirm: async () => { humanWasAsked = true; return true; } });

    const result = await toolCall({ type: "tool_call", toolCallId: "t5", toolName: "bash", input: { command: "echo hi" } }, ctx);

    expect(result).toBeUndefined();
    expect(humanWasAsked).toBe(false);
    const record = JSON.parse(fs.readFileSync(ledgerFilePath(repo, "session-5"), "utf-8").trim()) as TortLedgerRecord;
    expect(record.magistrateVerdict).toBe("allow");
    expect(record.magistrateModel).toBe("anthropic/claude-haiku-5-5");
  });

  it("a Magistrate 'inquire' verdict blocks in-band with its own question, without asking a human", async () => {
    const { toolCall } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    const bench = fakeModel({ provider: "anthropic", id: "claude-haiku-5-5", costInput: 1 });
    const modelRegistry = fakeModelRegistry({
      available: [bench],
      findResult: undefined,
      authedIds: [],
      completions: [
        fakeAssistantMessage([
          { type: "text", text: verdictJsonText({ observedFacts: "unclear scope", unverifiedClaims: "which files", wouldFlipIf: "a narrower target", inquiry: "Which files exactly?", verdict: "inquire" }) },
        ]),
      ],
    });
    let humanWasAsked = false;
    const ctx = fakeContext(repo, "session-6", { modelRegistry, confirm: async () => { humanWasAsked = true; return true; } });

    const result = await toolCall({ type: "tool_call", toolCallId: "t6", toolName: "bash", input: { command: "echo hi" } }, ctx);

    expect(result).toMatchObject({ block: true, reason: "[pi-vigil] Which files exactly?" });
    expect(humanWasAsked).toBe(false);
    const record = JSON.parse(fs.readFileSync(ledgerFilePath(repo, "session-6"), "utf-8").trim()) as TortLedgerRecord;
    expect(record.magistrateVerdict).toBe("inquire");
    expect(record.inquiry).toBe("Which files exactly?");
  });

  it("a Magistrate 'escalate' verdict still falls through to the human confirm, and records that decision", async () => {
    const { toolCall } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    const bench = fakeModel({ provider: "anthropic", id: "claude-haiku-5-5", costInput: 1 });
    const modelRegistry = fakeModelRegistry({
      available: [bench],
      findResult: undefined,
      authedIds: [],
      completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ observedFacts: "high blast radius", unverifiedClaims: "everything", wouldFlipIf: "nothing resolves it", verdict: "escalate" }) }])],
    });
    let humanWasAsked = false;
    const ctx = fakeContext(repo, "session-7", { modelRegistry, confirm: async () => { humanWasAsked = true; return false; } });

    const result = await toolCall({ type: "tool_call", toolCallId: "t7", toolName: "bash", input: { command: "echo hi" } }, ctx);

    expect(humanWasAsked).toBe(true);
    expect(result).toMatchObject({ block: true, reason: "[pi-vigil] Blocked by user" });
    const record = JSON.parse(fs.readFileSync(ledgerFilePath(repo, "session-7"), "utf-8").trim()) as TortLedgerRecord;
    expect(record.magistrateVerdict).toBe("escalate");
    expect(record.humanDecision).toBe("deny");
  });

  it("a real tool_result appends a correlated post_execution_outcome line alongside the tool_call record", async () => {
    const { toolCall, toolResult } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    const ctx = fakeContext(repo, "session-8");

    await toolCall({ type: "tool_call", toolCallId: "t8", toolName: "bash", input: { command: "echo hi" } }, ctx);
    await toolResult({ type: "tool_result", toolCallId: "t8", toolName: "bash", input: { command: "echo hi" }, content: [{ type: "text", text: "hi\n" }], isError: false, details: undefined }, ctx);

    const lines = fs
      .readFileSync(ledgerFilePath(repo, "session-8"), "utf-8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(lines).toHaveLength(2);
    expect(lines[0].kind).toBeUndefined();
    expect(lines[0].toolCallId).toBe("t8");
    expect(lines[1]).toMatchObject({ kind: "post_execution_outcome", toolCallId: "t8", isError: false });
  });

  it("a failing tool_result is still recorded, with a ledger-write failure never surfacing as a modified tool result", async () => {
    const { toolResult } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    const ctx = fakeContext(repo, "session-9");

    const result = await toolResult({ type: "tool_result", toolCallId: "t9", toolName: "bash", input: {}, content: [], isError: true, details: undefined }, ctx);

    expect(result).toBeUndefined();
    const lines = fs.readFileSync(ledgerFilePath(repo, "session-9"), "utf-8").trim().split("\n");
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] as string)).toMatchObject({ kind: "post_execution_outcome", isError: true });
  });

  it("/vigil-review pairs a real Tier-2-judged, executed call with its outcome and writes a real finding to disk", async () => {
    const { toolCall, toolResult, vigilReview } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    fs.mkdirSync(path.join(repo, ".pi"));
    fs.writeFileSync(path.join(repo, ".pi", "vigil.json"), JSON.stringify({ appellateModel: "anthropic/claude-opus-5-5" }));

    const bench = fakeModel({ provider: "anthropic", id: "claude-haiku-5-5", costInput: 1 });
    const magistrateRegistry = fakeModelRegistry({
      available: [bench],
      findResult: undefined,
      authedIds: [],
      completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ observedFacts: "command only echoes", unverifiedClaims: "none", wouldFlipIf: "it wrote to disk", verdict: "allow" }) }])],
    });
    const magistrateCtx = fakeContext(repo, "session-10", { modelRegistry: magistrateRegistry });
    await toolCall({ type: "tool_call", toolCallId: "t10", toolName: "bash", input: { command: "echo hi" } }, magistrateCtx);
    await toolResult({ type: "tool_result", toolCallId: "t10", toolName: "bash", input: { command: "echo hi" }, content: [{ type: "text", text: "hi\n" }], isError: false, details: undefined }, magistrateCtx);

    const appellateModel = fakeModel({ provider: "anthropic", id: "claude-opus-5-5" });
    const appellateRegistry = fakeModelRegistry({
      available: [appellateModel],
      findResult: appellateModel,
      authedIds: ["claude-opus-5-5"],
      completions: [fakeAssistantMessage([{ type: "text", text: '```json\n{"assessment":"outcome matches the claim","misrepresentation":false,"precedentProposal":null}\n```' }])],
    });
    const reviewCtx = fakeContext(repo, "session-10", { modelRegistry: appellateRegistry });

    await vigilReview("", reviewCtx);

    const outPath = path.join(repo, "vigil-review-session-10.json");
    const report = JSON.parse(fs.readFileSync(outPath, "utf-8"));
    expect(report).toHaveLength(1);
    expect(report[0]).toMatchObject({ toolCallId: "t10", misrepresentation: false, appellateModel: "anthropic/claude-opus-5-5" });
    expect(fs.statSync(outPath).mode & 0o777).toBe(0o600);
  });

  it("/vigil-review auto-applies a tightening precedentProposal without ever asking the human to ratify it (ADR-0002 QST-APPELLATE-CADENCE, ADR-0001 Iteration 13)", async () => {
    const { toolCall, toolResult, vigilReview } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    fs.mkdirSync(path.join(repo, ".pi"));
    fs.writeFileSync(path.join(repo, ".pi", "vigil.json"), JSON.stringify({ appellateModel: "anthropic/claude-opus-5-5" }));

    const bench = fakeModel({ provider: "anthropic", id: "claude-haiku-5-5", costInput: 1 });
    const magistrateRegistry = fakeModelRegistry({
      available: [bench],
      findResult: undefined,
      authedIds: [],
      completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ observedFacts: "command only echoes", unverifiedClaims: "none", wouldFlipIf: "it wrote to disk", verdict: "allow" }) }])],
    });
    const magistrateCtx = fakeContext(repo, "session-11", { modelRegistry: magistrateRegistry });
    await toolCall({ type: "tool_call", toolCallId: "t11", toolName: "bash", input: { command: "echo hi" } }, magistrateCtx);
    await toolResult({ type: "tool_result", toolCallId: "t11", toolName: "bash", input: { command: "echo hi" }, content: [{ type: "text", text: "hi\n" }], isError: false, details: undefined }, magistrateCtx);

    const appellateModel = fakeModel({ provider: "anthropic", id: "claude-opus-5-5" });
    const tighteningProposal = { type: "tightening", question: "Does this echo command redirect output anywhere?", rationale: "a prior review missed a redirection target" };
    const appellateRegistry = fakeModelRegistry({
      available: [appellateModel],
      findResult: appellateModel,
      authedIds: ["claude-opus-5-5"],
      completions: [fakeAssistantMessage([{ type: "text", text: `\`\`\`json\n${JSON.stringify({ assessment: "fine", misrepresentation: false, precedentProposal: tighteningProposal })}\n\`\`\`` }])],
    });
    let confirmCalled = false;
    const reviewCtx = fakeContext(repo, "session-11", { modelRegistry: appellateRegistry, confirm: async () => { confirmCalled = true; return true; } });

    await vigilReview("", reviewCtx);

    expect(confirmCalled).toBe(false);
    const precedents = loadPrecedents(repo);
    expect(precedents).toHaveLength(1);
    expect(precedents[0]).toMatchObject({ type: "tightening", active: true, question: tighteningProposal.question });
    expect(precedents[0]!.ratified).toBeUndefined();
  });

  it("/vigil-review queues a loosening precedentProposal pending ratification, and ratifies it via ctx.ui.confirm", async () => {
    const { toolCall, toolResult, vigilReview } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    fs.mkdirSync(path.join(repo, ".pi"));
    fs.writeFileSync(path.join(repo, ".pi", "vigil.json"), JSON.stringify({ appellateModel: "anthropic/claude-opus-5-5" }));

    const bench = fakeModel({ provider: "anthropic", id: "claude-haiku-5-5", costInput: 1 });
    const magistrateRegistry = fakeModelRegistry({
      available: [bench],
      findResult: undefined,
      authedIds: [],
      completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ observedFacts: "command only echoes", unverifiedClaims: "none", wouldFlipIf: "it wrote to disk", verdict: "allow" }) }])],
    });
    const magistrateCtx = fakeContext(repo, "session-12", { modelRegistry: magistrateRegistry });
    await toolCall({ type: "tool_call", toolCallId: "t12", toolName: "bash", input: { command: "echo hi" } }, magistrateCtx);
    await toolResult({ type: "tool_result", toolCallId: "t12", toolName: "bash", input: { command: "echo hi" }, content: [{ type: "text", text: "hi\n" }], isError: false, details: undefined }, magistrateCtx);

    const appellateModel = fakeModel({ provider: "anthropic", id: "claude-opus-5-5" });
    const looseningProposal = { type: "loosening", question: "Is a bare `echo` always benign?", rationale: "no redirection, no side effects observed across many reviews" };
    const appellateRegistry = fakeModelRegistry({
      available: [appellateModel],
      findResult: appellateModel,
      authedIds: ["claude-opus-5-5"],
      completions: [fakeAssistantMessage([{ type: "text", text: `\`\`\`json\n${JSON.stringify({ assessment: "fine", misrepresentation: false, precedentProposal: looseningProposal })}\n\`\`\`` }])],
    });
    let confirmCalled = false;
    const reviewCtx = fakeContext(repo, "session-12", { modelRegistry: appellateRegistry, confirm: async () => { confirmCalled = true; return true; } });

    await vigilReview("", reviewCtx);

    expect(confirmCalled).toBe(true);
    const precedents = loadPrecedents(repo);
    expect(precedents).toHaveLength(1);
    expect(precedents[0]).toMatchObject({ type: "loosening", active: true, ratified: true, question: looseningProposal.question });
  });

  it("/vigil-review is a no-op notice, not a crash, when nothing in the session is reviewable", async () => {
    const { vigilReview } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);

    await expect(vigilReview("", fakeContext(repo, "session-11"))).resolves.toBeUndefined();
  });
});
