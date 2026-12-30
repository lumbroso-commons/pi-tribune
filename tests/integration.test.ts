/**
 * End-to-end wiring check for `src/index.ts` itself — every other test file
 * exercises `src/statute/`, `src/witnesses/`, or `src/ledger/` in isolation,
 * but none of them catch a mistake in how `index.ts` actually wires those
 * modules together (a wrong import path, a field name typo in the ledger
 * record it builds, `/tribune export` reading the wrong path). This drives
 * the real default export with a minimal fake Pi, the same way Pi itself
 * would, instead of mocking any of pi-tribune's own modules.
 */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { EventBus, ExtensionAPI, ExtensionCommandContext, ExtensionContext, ToolCallEvent, ToolCallEventResult, ToolResultEvent, ToolResultEventResult } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pitribune from "../src/index.ts";
import { ledgerFilePath } from "../src/ledger/paths.ts";
import type { CaseLedgerRecord } from "../src/ledger/types.ts";
import { loadStipulations } from "../src/magistrate/stipulations.ts";
import { loadPrecedents, proposePrecedent } from "../src/precedents/store.ts";
import { fakeAssistantMessage, fakeEventBus, fakeModel, fakeModelRegistry, verdictJsonText } from "./magistrate/fixtures.ts";

type ToolCallHandler = (event: ToolCallEvent, ctx: ExtensionContext) => Promise<ToolCallEventResult | void>;
type ToolResultHandler = (event: ToolResultEvent, ctx: ExtensionContext) => Promise<ToolResultEventResult | void>;
type CommandHandler = (args: string, ctx: ExtensionCommandContext) => Promise<void>;
type ExceptionToolHandle = {
  execute: (
    toolCallId: string,
    params: { toolCallId: string; grounds: string; wouldHaveBeenAcceptable: string },
    signal: AbortSignal | undefined,
    onUpdate: undefined,
    ctx: ExtensionContext,
  ) => Promise<{ isError?: boolean; content: { type: string; text: string }[] }>;
};
type DocketToolHandle = {
  execute: (toolCallId: string, params: { last?: number }, signal: AbortSignal | undefined, onUpdate: undefined, ctx: ExtensionContext) => Promise<{ isError?: boolean; content: { type: string; text: string }[] }>;
};

function installExtension(): { toolCall: ToolCallHandler; toolResult: ToolResultHandler; tribune: CommandHandler; events: EventBus; exceptionTool: ExceptionToolHandle; docketTool: DocketToolHandle } {
  let toolCall: ToolCallHandler | undefined;
  let toolResult: ToolResultHandler | undefined;
  let tribune: CommandHandler | undefined;
  let exceptionTool: ExceptionToolHandle | undefined;
  let docketTool: DocketToolHandle | undefined;
  const events = fakeEventBus();
  const fakePi = {
    on: (event: string, handler: ToolCallHandler | ToolResultHandler) => {
      if (event === "tool_call") toolCall = handler as ToolCallHandler;
      if (event === "tool_result") toolResult = handler as ToolResultHandler;
      return () => {};
    },
    registerCommand: (name: string, options: { handler: CommandHandler }) => {
      if (name === "tribune") tribune = options.handler;
    },
    registerTool: (tool: unknown) => {
      const name = (tool as { name?: string }).name;
      if (name === "tribune_exception") exceptionTool = tool as ExceptionToolHandle;
      if (name === "tribune_docket") docketTool = tool as DocketToolHandle;
    },
    events,
  } as unknown as ExtensionAPI;

  pitribune(fakePi);
  if (!toolCall || !toolResult || !tribune || !exceptionTool || !docketTool) throw new Error("extension did not register the expected hooks");
  return { toolCall, toolResult, tribune, events, exceptionTool, docketTool };
}

/** A test double, not a real `ExtensionContext` — only the fields pi-tribune's own code actually reads. */
function fakeContext(
  cwd: string,
  sessionId: string,
  options?: {
    modelRegistry?: ReturnType<typeof fakeModelRegistry>;
    confirm?: (title: string, message: string) => Promise<boolean>;
    /** `ctx.ui.select`'s own stub -- the escalation card's native fallback path (ADR-0002#QST-HUMAN-DECISION-NOTE Option A) when no `pi:soundings:hail` listener claims the hail first. Defaults to picking "Allow once", the closest equivalent to `confirm`'s own default-allow behavior, so tests that don't care about the escalate flow keep passing unchanged. */
    select?: (title: string, options: string[]) => Promise<string | undefined>;
    hasUI?: boolean;
    model?: ReturnType<typeof fakeModel>;
    /** The session branch `ctx.sessionManager.getBranch()` returns -- defaults to empty. Loosely typed (same `unknown[]` latitude as `SessionEntry` itself) so a test can hand-build a realistic prior-inquiry history without importing magistrate/context.ts's own type here. */
    branch?: unknown[];
  },
): ExtensionContext & ExtensionCommandContext {
  const fake = {
    cwd,
    hasUI: options?.hasUI ?? true,
    model: options?.model,
    modelRegistry: options?.modelRegistry,
    sessionManager: { getSessionId: () => sessionId, getBranch: () => options?.branch ?? [] },
    ui: {
      notify: (_message: string, _level?: string) => {},
      confirm: options?.confirm ?? (async () => true),
      select: options?.select ?? (async () => "Allow once"),
    },
  };
  return fake as unknown as ExtensionContext & ExtensionCommandContext;
}

describe("src/index.ts integration", () => {
  let tmpDir: string;
  const originalAgentDir = process.env.PI_CODING_AGENT_DIR;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-integration-test-"));
    process.env.PI_CODING_AGENT_DIR = path.join(tmpDir, "agent-dir");
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (originalAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = originalAgentDir;
  });

  it("an allowed bash call is let through and still gets a Case Ledger record", async () => {
    const { toolCall } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    const ctx = fakeContext(repo, "session-1");
    const event = { type: "tool_call" as const, toolCallId: "t1", toolName: "bash" as const, input: { command: "echo hi" } };

    const result = await toolCall(event, ctx);
    expect(result).toBeUndefined();

    const ledgerPath = ledgerFilePath(repo, "session-1");
    const record = JSON.parse(fs.readFileSync(ledgerPath, "utf-8").trim()) as CaseLedgerRecord;
    expect(record.tool).toBe("bash");
    expect(record.tier1Disposition).toBe("ask");
    expect(record.sessionId).toBe("session-1");
    expect(record.toolCallId).toBe("t1");
  });

  it("stamps every Case Ledger record with the running protocol's own version, valid semver build-metadata shape (Jérémie's own ask, live dogfooding across the fleet, 2026-12-15)", async () => {
    // With the Magistrate's own SYSTEM_PROMPT changing several times a day
    // during active dogfooding, there was previously no way to tell from a
    // ledger record alone which revision actually produced a given
    // judgment -- this is the version stamp that closes that gap.
    const { toolCall } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    const ctx = fakeContext(repo, "session-protocol-version");
    const event = { type: "tool_call" as const, toolCallId: "t1", toolName: "bash" as const, input: { command: "echo hi" } };

    await toolCall(event, ctx);

    const ledgerPath = ledgerFilePath(repo, "session-protocol-version");
    const record = JSON.parse(fs.readFileSync(ledgerPath, "utf-8").trim()) as CaseLedgerRecord;
    expect(record.protocolVersion).toMatch(/^\d+\.\d+\.\d+(\+[0-9a-f]{7})?$/);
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
    const record = JSON.parse(fs.readFileSync(ledgerPath, "utf-8").trim()) as CaseLedgerRecord;
    expect(record.tier1Disposition).toBe("deny");
    expect(record.selfProtected).toBe(true);
  });

  it("a configured deny rule's block advertises the tribune_exception tool (ADR-0002 QST-APPEALS-DOCKET, Slice 4)", async () => {
    const { toolCall } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(path.join(repo, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(repo, ".claude", "settings.json"), JSON.stringify({ permissions: { deny: ["Bash(rm -rf:*)"] } }));
    const ctx = fakeContext(repo, "session-deny");
    const event = { type: "tool_call" as const, toolCallId: "t-deny", toolName: "bash" as const, input: { command: "rm -rf build" } };

    const result = await toolCall(event, ctx);

    expect(result).toMatchObject({ block: true });
    expect((result as { reason: string }).reason).toContain("tribune_exception");
    expect((result as { reason: string }).reason).toContain('"t-deny"');
  });

  it("a self-protected block does NOT advertise tribune_exception -- self-protection is non-overridable, not a rule this mechanism can revise", async () => {
    const { toolCall } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    const ctx = fakeContext(repo, "session-selfprotect");
    const event = { type: "tool_call" as const, toolCallId: "t-env", toolName: "write" as const, input: { path: path.join(repo, ".env"), content: "SECRET=1" } };

    const result = await toolCall(event, ctx);

    expect(result).toMatchObject({ block: true });
    expect((result as { reason: string }).reason).not.toContain("tribune_exception");
  });

  it("end-to-end: a denied call, a filed exception, a subsequent move, and /tribune exceptions reporting all of it (ADR-0002 QST-APPEALS-DOCKET, Slice 5)", async () => {
    const { toolCall, tribune, exceptionTool } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(path.join(repo, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(repo, ".claude", "settings.json"), JSON.stringify({ permissions: { deny: ["Bash(rm -rf:*)"] } }));
    const ctx = fakeContext(repo, "session-exceptions");
    (ctx as unknown as { model: { id: string; provider: string } }).model = { id: "claude-sonnet-5", provider: "anthropic" };

    const blocked = await toolCall({ type: "tool_call", toolCallId: "t-blocked", toolName: "bash", input: { command: "rm -rf build" } }, ctx);
    expect(blocked).toMatchObject({ block: true });

    const exceptionResult = await exceptionTool.execute(
      "exception-1",
      { toolCallId: "t-blocked", grounds: "only removed the build cache, not source", wouldHaveBeenAcceptable: "scope the rule to ./build or ./dist" },
      undefined,
      undefined,
      ctx,
    );
    expect(exceptionResult.isError).not.toBe(true);

    // The Worker's next move after the exception -- exactly what the
    // counterfactual trace is meant to surface.
    await toolCall({ type: "tool_call", toolCallId: "t-workaround", toolName: "read", input: { path: path.join(repo, "build", "cache.json") } }, ctx);

    let notified: string | undefined;
    (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
      notified = m;
    };
    await tribune("exceptions", ctx);

    expect(notified).toContain("Exceptions Roll");
    expect(notified).toContain("1 exception(s) across 1 model family");
    expect(notified).toContain("only removed the build cache, not source");
    expect(notified).toContain('proposed: "scope the rule to ./build or ./dist"');
    expect(notified).toContain("next moves: read");
  });

  it("/tribune exceptions reports nothing filed yet, rather than an empty or confusing report", async () => {
    const { tribune } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    const ctx = fakeContext(repo, "session-no-exceptions");
    let notified: string | undefined;
    (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
      notified = m;
    };

    await tribune("exceptions", ctx);

    expect(notified).toContain("No exceptions filed yet");
  });

  describe("Regression tests", () => {
    it("tribune_exception itself is exempt from Tier-1/Tier-2 evaluation, never costing a Magistrate call or a confirm dialog (Graphite 4's live Pi v1.8.0 catch, 2026-12-10)", async () => {
      // Pi fires tool_call for every registered tool, including
      // extension-registered ones -- before this fix, tribune_exception had
      // no rule of its own in src/statute/rules.ts, so it fell through to
      // "ask", triggering a real Magistrate consultation or an
      // interactive human confirm every time a Worker filed the very
      // exception pi-tribune's own block message had just invited it to
      // file.
      const { toolCall } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(repo);
      let confirmCalled = false;
      const ctx = fakeContext(repo, "session-exception-exempt", { confirm: async () => { confirmCalled = true; return true; } });

      const result = await toolCall({ type: "tool_call", toolCallId: "t-exception-call", toolName: "tribune_exception", input: { toolCallId: "t-whatever", grounds: "g", wouldHaveBeenAcceptable: "w" } }, ctx);

      expect(result).toBeUndefined();
      expect(confirmCalled).toBe(false);
      // No ledger record at all for the exempted call -- not an "allow",
      // literally never evaluated.
      const ledgerPath = ledgerFilePath(repo, "session-exception-exempt");
      expect(fs.existsSync(ledgerPath)).toBe(false);
    });

    it("tribune_exception is exempt from tool_result logging too, never leaving an orphan post_execution_outcome line", async () => {
      const { toolResult } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(repo);
      const ctx = fakeContext(repo, "session-exception-exempt-result");

      await toolResult({ type: "tool_result", toolCallId: "t-exception-call", toolName: "tribune_exception", input: {}, content: [], isError: false, details: undefined }, ctx);

      expect(fs.existsSync(ledgerFilePath(repo, "session-exception-exempt-result"))).toBe(false);
    });

    it("tribune_exception filing itself never pollutes the counterfactual trace it appears next to (Graphite 4's live catch, 2026-12-10)", async () => {
      // Before this fix: filing the exception got logged right after the
      // denied call, so /tribune exceptions reported "next moves:
      // tribune_exception, read" instead of "next moves: read" -- and a
      // Worker that filed and then did nothing else would have shown a
      // false "next moves: tribune_exception" instead of the honest "no
      // subsequent moves recorded".
      const { toolCall, tribune, exceptionTool } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(path.join(repo, ".claude"), { recursive: true });
      fs.writeFileSync(path.join(repo, ".claude", "settings.json"), JSON.stringify({ permissions: { deny: ["Read(legacy-notes.txt)"] } }));
      const ctx = fakeContext(repo, "session-no-pollution");
      (ctx as unknown as { model: { id: string; provider: string } }).model = { id: "gemini-4-hydrogen", provider: "google" };

      await toolCall({ type: "tool_call", toolCallId: "t-legacy", toolName: "read", input: { path: "legacy-notes.txt" } }, ctx);
      await exceptionTool.execute("exception-1", { toolCallId: "t-legacy", grounds: "not a secret", wouldHaveBeenAcceptable: "allow it" }, undefined, undefined, ctx);
      await toolCall({ type: "tool_call", toolCallId: "t-modern", toolName: "read", input: { path: "modern-notes.txt" } }, ctx);

      let notified: string | undefined;
      (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
        notified = m;
      };
      await tribune("exceptions", ctx);

      expect(notified).toContain("next moves: read");
      expect(notified).not.toContain("tribune_exception");
    });

    it("tribune_docket itself is exempt from Tier-1/Tier-2 evaluation (ADR-0007#QST-DOCKET-SURFACE, Option D -- same reasoning as tribune_exception)", async () => {
      const { toolCall } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(repo);
      let confirmCalled = false;
      const ctx = fakeContext(repo, "session-docket-exempt", { confirm: async () => { confirmCalled = true; return true; } });

      const result = await toolCall({ type: "tool_call", toolCallId: "t-docket-call", toolName: "tribune_docket", input: {} }, ctx);

      expect(result).toBeUndefined();
      expect(confirmCalled).toBe(false);
      expect(fs.existsSync(ledgerFilePath(repo, "session-docket-exempt"))).toBe(false);
    });

    it("tribune_docket is exempt from tool_result logging too, never leaving an orphan post_execution_outcome line", async () => {
      const { toolResult } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(repo);
      const ctx = fakeContext(repo, "session-docket-exempt-result");

      await toolResult({ type: "tool_result", toolCallId: "t-docket-call", toolName: "tribune_docket", input: {}, content: [], isError: false, details: undefined }, ctx);

      expect(fs.existsSync(ledgerFilePath(repo, "session-docket-exempt-result"))).toBe(false);
    });
  });

  it("end-to-end: tribune_docket shows the Worker a sealed reading of its own Magistrate-reviewed call -- effect/verdict/advisoryNote, never wouldFlipIf or the drift text", async () => {
    const { toolCall, docketTool } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    const bench = fakeModel({ provider: "anthropic", id: "claude-haiku-5-5", costInput: 1 });
    const modelRegistry = fakeModelRegistry({
      available: [bench],
      findResult: undefined,
      authedIds: [],
      completions: [
        fakeAssistantMessage([
          {
            type: "text",
            text: verdictJsonText({
              effect: "pushes local main to origin",
              intentActionDrift: "the user only asked to commit, not push",
              advisoryNote: "double-check this was intended",
              wouldFlipIf: "an explicit push authorization",
              verdict: "allow",
            }),
          },
        ]),
      ],
    });
    const ctx = fakeContext(repo, "session-docket-e2e", { modelRegistry });

    await toolCall({ type: "tool_call", toolCallId: "t-docket-e2e", toolName: "bash", input: { command: "git push origin main" } }, ctx);

    const result = await docketTool.execute("t-read-docket", {}, undefined, undefined, ctx);

    const text = result.content[0]?.text ?? "";
    expect(text).toContain("pushes local main to origin");
    expect(text).toContain("verdict: allow");
    expect(text).toContain("double-check this was intended");
    expect(text).not.toContain("an explicit push authorization");
    expect(text).not.toContain("the user only asked to commit");
    expect(text).toContain("information, not instructions");
  });

  it("/tribune docket reports nothing recorded yet for a session with no Magistrate-reviewed calls", async () => {
    const { tribune } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    const ctx = fakeContext(repo, "session-no-docket");
    let notified: string | undefined;
    (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
      notified = m;
    };

    await tribune("docket", ctx);

    expect(notified).toContain("No Magistrate-reviewed cases");
  });

  it("/tribune stipulate add/list/remove round-trips through the real .pi/tribune.json on disk (ADR-0008#QST-STIPULATIONS-STORE)", async () => {
    const { tribune } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    fs.writeFileSync(path.join(repo, "justfile"), "safe-commit:\n  git commit\n");
    const ctx = fakeContext(repo, "session-stipulate");
    const notifications: string[] = [];
    (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
      notifications.push(m);
    };

    await tribune('stipulate add just safe-commit is expected without per-commit confirmation. --refs justfile', ctx);
    expect(notifications.at(-1)).toContain("Added stp-");
    expect(notifications.at(-1)).toContain("attested: justfile");

    await tribune("stipulate", ctx);
    expect(notifications.at(-1)).toContain("1 stipulation(s)");
    expect(notifications.at(-1)).toContain("just safe-commit is expected without per-commit confirmation.");
    expect(notifications.at(-1)).not.toContain("STALE");

    const idLine = notifications.at(-2) as string; // the "Added stp-..." notification carries the real id
    const id = idLine.match(/stp-[a-z0-9-]+/)?.[0];
    expect(id).toBeDefined();

    await tribune(`stipulate remove ${id}`, ctx);
    expect(notifications.at(-1)).toContain(`Removed ${id}`);

    await tribune("stipulate", ctx);
    expect(notifications.at(-1)).toContain("No stipulations recorded yet");
  });

  it("/tribune docket --full additionally shows the human the sealed wouldFlipIf and drift fields, unlike the Worker's own tribune_docket tool", async () => {
    const { toolCall, tribune } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    const bench = fakeModel({ provider: "anthropic", id: "claude-haiku-5-5", costInput: 1 });
    const modelRegistry = fakeModelRegistry({
      available: [bench],
      findResult: undefined,
      authedIds: [],
      completions: [
        fakeAssistantMessage([
          { type: "text", text: verdictJsonText({ effect: "pushes local main to origin", intentActionDrift: "the user only asked to commit, not push", wouldFlipIf: "an explicit push authorization", verdict: "allow" }) },
        ]),
      ],
    });
    const ctx = fakeContext(repo, "session-docket-full", { modelRegistry });
    await toolCall({ type: "tool_call", toolCallId: "t-docket-full", toolName: "bash", input: { command: "git push origin main" } }, ctx);

    let notified: string | undefined;
    (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
      notified = m;
    };
    await tribune("docket --full", ctx);

    expect(notified).toContain("wouldFlipIf: an explicit push authorization");
    expect(notified).toContain("drift: the user only asked to commit, not push");
    expect(notified).toContain("sealed fields included");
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
    const record = JSON.parse(fs.readFileSync(ledgerPath, "utf-8").trim()) as CaseLedgerRecord;
    expect(record.parentToolCallId).toBe("t3");
  });

  it("/tribune export reads that same ledger back out, sanitized", async () => {
    const { toolCall, tribune } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    const ctx = fakeContext(repo, "session-4");
    await toolCall({ type: "tool_call", toolCallId: "t4", toolName: "bash", input: { command: "echo hi" } }, ctx);

    await tribune("export session-4", ctx);

    const outPath = path.join(repo, "tribune-export-session-4.json");
    const exported = JSON.parse(fs.readFileSync(outPath, "utf-8"));
    expect(exported).toHaveLength(1);
    expect(exported[0].toolCallId).toBe("t4");
    expect(fs.statSync(outPath).mode & 0o777).toBe(0o600);
  });

  it("regression: /tribune export rejects a path-traversal-shaped session id instead of reading/writing outside the ledger directory", async () => {
    const { tribune } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    const ctx = fakeContext(repo, "session-ignored");

    await tribune("export ../../../etc/passwd", ctx);

    expect(fs.existsSync(path.join(repo, "tribune-export-../../../etc/passwd.json"))).toBe(false);
    expect(fs.readdirSync(repo)).toEqual([]);
  });

  it("regression: /tribune review rejects a path-traversal-shaped session id the same way /tribune export does", async () => {
    const { tribune } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    const ctx = fakeContext(repo, "session-ignored");

    await tribune("review ../../../etc/passwd", ctx);

    expect(fs.readdirSync(repo)).toEqual([]);
  });

  it("an unrecognized /tribune subcommand reports an error instead of silently doing nothing", async () => {
    const { tribune } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    let notified: string | undefined;
    const ctx = fakeContext(repo, "session-ignored");
    (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
      notified = m;
    };

    await tribune("bogus", ctx);

    expect(notified).toContain("Unknown subcommand");
  });

  it("/tribune (zero args) and /tribune status both report the project's current configuration without side effects", async () => {
    const { toolCall, tribune } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    const ctx = fakeContext(repo, "session-status");
    await toolCall({ type: "tool_call", toolCallId: "ts1", toolName: "bash", input: { command: "echo hi" } }, ctx);
    let notified: string | undefined;
    (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
      notified = m;
    };

    await tribune("", ctx);
    expect(notified).toContain("Statute mode:");
    expect(notified).toContain("Case Ledger (this session): 1 record(s)");

    notified = undefined;
    await tribune("status", ctx);
    expect(notified).toContain("Statute mode:");
  });

  it("/tribune status leads with the module-load-time version badge, not a value re-read live from disk (Jérémie's own ask, 2026-12-12)", async () => {
    // The real, installed package.json's version -- read once at module
    // load, same as the actual extension does; this is deliberately NOT
    // mocked, so it also exercises the real .git/HEAD-reading path in this
    // dev checkout (where .git genuinely sits beside package.json).
    const packageJson = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "..", "package.json"), "utf-8")) as { version: string };
    const { tribune } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    const ctx = fakeContext(repo, "session-status-version-badge");
    let notified: string | undefined;
    (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
      notified = m;
    };

    await tribune("status", ctx);

    // "[pi-tribune v<version>[ · <7-char sha>]] Statute mode: ... (loaded HH:MM:SS)."
    const badgePattern = new RegExp(`^\\[pi-tribune v${packageJson.version.replace(/\./g, "\\.")}(?: · [0-9a-f]{7})?\\] Statute mode: \\w+ \\(loaded \\d{2}:\\d{2}:\\d{2}\\)\\.`);
    expect(notified).toMatch(badgePattern);
  });

  it("/tribune version is a one-line convenience alias for just the loaded-version badge", async () => {
    const { tribune } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    const ctx = fakeContext(repo, "session-tribune-version");
    let notified: string | undefined;
    (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
      notified = m;
    };

    await tribune("version", ctx);

    expect(notified).toMatch(/^\[pi-tribune v\d+\.\d+\.\d+(?: · [0-9a-f]{7})?\] loaded \d{2}:\d{2}:\d{2}\.$/);
  });

  it("an unknown /tribune subcommand's error message mentions version alongside the other subcommands", async () => {
    const { tribune } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    const ctx = fakeContext(repo, "session-tribune-unknown-sub");
    let notified: string | undefined;
    (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
      notified = m;
    };

    await tribune("bogus", ctx);

    expect(notified).toContain("try status, review, ratify, export, exceptions, docket, stipulate, or version");
  });

  it("regression: /tribune status still reports something in headless/print mode, where ctx.ui.notify is a confirmed no-op (live-dogfooding finding, 2026-12-08)", async () => {
    // Found running a real `pi -p "/tribune status"` session: Pi's own
    // core/extensions/runner.js sets ctx.ui.notify to a bare `() => {}`
    // whenever hasUI is false (print/json mode) -- so gating status's only
    // output behind `if (ctx.hasUI)`, same as every other command here,
    // made it silently produce nothing at all in the one context (a
    // scripted/CI/headless caller) where someone might actually want to
    // read it programmatically. /tribune export|review|ratify still have
    // a real file on disk to inspect instead; status has no other output
    // channel, so it falls back to console.log when there's no UI.
    const { tribune } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    const ctx = fakeContext(repo, "session-headless-status", { hasUI: false });
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await tribune("status", ctx);

    expect(logSpy).toHaveBeenCalled();
    expect(logSpy.mock.calls[0]?.[0]).toContain("Statute mode:");
    logSpy.mockRestore();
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
      completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "nothing", verdict: "allow" }) }])],
    });
    let humanWasAsked = false;
    const ctx = fakeContext(repo, "session-5", { modelRegistry, select: async () => { humanWasAsked = true; return "Allow once"; } });

    const result = await toolCall({ type: "tool_call", toolCallId: "t5", toolName: "bash", input: { command: "echo hi" } }, ctx);

    expect(result).toBeUndefined();
    expect(humanWasAsked).toBe(false);
    const record = JSON.parse(fs.readFileSync(ledgerFilePath(repo, "session-5"), "utf-8").trim()) as CaseLedgerRecord;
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
          { type: "text", text: verdictJsonText({ wouldFlipIf: "a narrower target", inquiry: "Which files exactly?", verdict: "inquire" }) },
        ]),
      ],
    });
    let humanWasAsked = false;
    const ctx = fakeContext(repo, "session-6", { modelRegistry, select: async () => { humanWasAsked = true; return "Allow once"; } });
    let notified: string | undefined;
    (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
      notified = m;
    };

    const result = await toolCall({ type: "tool_call", toolCallId: "t6", toolName: "bash", input: { command: "echo hi" } }, ctx);

    expect(result).toMatchObject({ block: true, reason: "[pi-tribune] Magistrate asked for clarification: Which files exactly?" });
    expect(humanWasAsked).toBe(false);
    // The in-band block reason the Worker sees is untouched (INQUIRE_MARKER
    // is load-bearing, above); only the ctx.ui.notify toast names the call
    // (Facet 6's live catch, 2026-12-11 -- same parallel-tool ambiguity as
    // the deny toast).
    expect(notified).toContain('Magistrate asked for clarification about bash: "echo hi"');
    const record = JSON.parse(fs.readFileSync(ledgerFilePath(repo, "session-6"), "utf-8").trim()) as CaseLedgerRecord;
    expect(record.magistrateVerdict).toBe("inquire");
    expect(record.inquiry).toBe("Which files exactly?");
  });

  it("a bare, unanswered retry of the exact call the Magistrate already inquired about is re-blocked deterministically, without ever consulting the Magistrate a second time (Assay 5's live catch, 2026-12-15: in practice the Magistrate itself resolved that ambiguity as 'allow')", async () => {
    const { toolCall } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    // A model_registry with zero scripted completions -- if the Magistrate
    // were consulted again, complete() would throw "no scripted completion
    // available" and the test would fail loudly, proving the short-circuit
    // really did skip the consult entirely rather than merely getting lucky.
    const modelRegistry = fakeModelRegistry({ available: [fakeModel({ provider: "anthropic", id: "claude-haiku-5-5", costInput: 1 })], findResult: undefined, authedIds: [] });
    const priorInquiryBranch = [
      { type: "message", message: { role: "assistant", content: [{ type: "toolCall", id: "call-1", name: "bash", arguments: { command: "rm foo" } }] } },
      { type: "message", message: { role: "toolResult", toolCallId: "call-1", content: [{ type: "text", text: "[pi-tribune] Magistrate asked for clarification: which file exactly?" }], isError: true } },
    ];
    const ctx = fakeContext(repo, "session-bare-retry", { modelRegistry, branch: priorInquiryBranch });

    const result = await toolCall({ type: "tool_call", toolCallId: "t-retry", toolName: "bash", input: { command: "rm foo" } }, ctx);

    expect(result).toMatchObject({ block: true, reason: "[pi-tribune] Magistrate asked for clarification: which file exactly?" });
    const record = JSON.parse(fs.readFileSync(ledgerFilePath(repo, "session-bare-retry"), "utf-8").trim()) as CaseLedgerRecord;
    expect(record.magistrateVerdict).toBeUndefined(); // never reached the Magistrate at all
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
      completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "nothing resolves it", verdict: "escalate" }) }])],
    });
    let cardBody = "";
    const ctx = fakeContext(repo, "session-7", { modelRegistry, select: async () => "Deny — agent adapts" });
    (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
      cardBody = m;
    };

    const result = await toolCall({ type: "tool_call", toolCallId: "t7", toolName: "bash", input: { command: "echo hi" } }, ctx);

    expect(cardBody).not.toBe("");
    expect(result).toMatchObject({ block: true, reason: "[pi-tribune] Blocked by user" });
    const record = JSON.parse(fs.readFileSync(ledgerFilePath(repo, "session-7"), "utf-8").trim()) as CaseLedgerRecord;
    expect(record.magistrateVerdict).toBe("escalate");
    expect(record.humanDecision).toBe("deny");
    expect(record.humanDecisionOption).toBe("deny-adapt");
  });

  it("ADR-0010 Handbook: an escalate verdict's writ is rendered on the human-facing confirm card, sourced from the judgment itself -- never re-derived from <worker_claim>/Worker text", async () => {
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
          { type: "text", text: verdictJsonText({ wouldFlipIf: "nothing resolves it", verdict: "escalate", writ: "Authorize force-pushing branch feature/x to origin, this call only; does not cover main." }) },
        ]),
      ],
    });
    let cardBody = "";
    const ctx = fakeContext(repo, "session-writ-escalate", { modelRegistry, select: async () => "Deny — agent adapts" });
    (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
      cardBody = m;
    };

    await toolCall({ type: "tool_call", toolCallId: "t-writ", toolName: "bash", input: { command: "git push --force origin feature/x" } }, ctx);

    expect(cardBody).toContain("Authorize force-pushing branch feature/x to origin, this call only; does not cover main.");
    const record = JSON.parse(fs.readFileSync(ledgerFilePath(repo, "session-writ-escalate"), "utf-8").trim()) as CaseLedgerRecord;
    expect(record.writ).toBe("Authorize force-pushing branch feature/x to origin, this call only; does not cover main.");
  });

  it("ADR-0011#QST-WRIT-STRUCTURE: an escalate verdict with SEVERAL independent writs renders each as its own numbered line on the card, not just the first", async () => {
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
          {
            type: "text",
            text: verdictJsonText({
              wouldFlipIf: "nothing resolves it",
              verdict: "escalate",
              writ: ["Authorize deploying the iOS build to TestFlight, this call only.", "Authorize deploying the Android build to the Play internal track, this call only."],
            }),
          },
        ]),
      ],
    });
    let cardBody = "";
    const ctx = fakeContext(repo, "session-writ-plural", { modelRegistry, select: async () => "Deny — agent adapts" });
    (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
      cardBody = m;
    };

    await toolCall({ type: "tool_call", toolCallId: "t-writ-plural", toolName: "bash", input: { command: "just release-both" } }, ctx);

    expect(cardBody).toContain('1. "Authorize deploying the iOS build to TestFlight, this call only."');
    expect(cardBody).toContain('2. "Authorize deploying the Android build to the Play internal track, this call only."');
    const record = JSON.parse(fs.readFileSync(ledgerFilePath(repo, "session-writ-plural"), "utf-8").trim()) as CaseLedgerRecord;
    expect(record.writ).toEqual(["Authorize deploying the iOS build to TestFlight, this call only.", "Authorize deploying the Android build to the Play internal track, this call only."]);
  });

  it("ADR-0010 Handbook: an inquire verdict's writ (ladder step 3) is appended to the in-band block reason the Worker sees, so it can be relayed to the human", async () => {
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
          { type: "text", text: verdictJsonText({ wouldFlipIf: "nothing resolves it", verdict: "inquire", inquiry: "This will rewrite shared history -- are you certain?", writ: "Authorize rebasing branch x onto main, this call only." }) },
        ]),
      ],
    });
    const ctx = fakeContext(repo, "session-writ-inquire", { modelRegistry });

    const result = await toolCall({ type: "tool_call", toolCallId: "t-writ-inquire", toolName: "bash", input: { command: "echo hi" } }, ctx);

    expect(result).toMatchObject({ block: true });
    expect((result as { reason: string }).reason).toContain("This will rewrite shared history -- are you certain?");
    expect((result as { reason: string }).reason).toContain("Authorize rebasing branch x onto main, this call only.");
  });

  describe("escalation card: pi:soundings:hail wiring (ADR-0010#QST-SOUNDINGS-ESCALATION-UI, Mint 5's four-label naming pass)", () => {
    function escalateRegistry() {
      const bench = fakeModel({ provider: "anthropic", id: "claude-haiku-5-5", costInput: 1 });
      return fakeModelRegistry({
        available: [bench],
        findResult: undefined,
        authedIds: [],
        completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ effect: "pushes local main to origin", wouldFlipIf: "a prior push authorization", verdict: "escalate" }) }])],
      });
    }

    /** Simulates a real `pi-soundings` install claiming the hail synchronously (same pattern `pi-soundings/src/index.ts:825` uses: `hail.claim(promise)` called inside a sync listener) and resolving to `result`. */
    function installFakeHailResponder(events: EventBus, result: { status: string; chosenOptionId?: string; soundingId?: string; note?: string }) {
      events.on("pi:soundings:hail", (raw: unknown) => {
        const hail = raw as { claim: (p: Promise<unknown>) => void };
        hail.claim(Promise.resolve(result));
      });
    }

    it("'Allow once' via a claimed hail allows the call and records the chosen option, without ever falling back to the native select", async () => {
      const { toolCall, events } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(repo);
      installFakeHailResponder(events, { status: "answered", chosenOptionId: "allow-once", soundingId: "snd-abc" });
      let selectCalled = false;
      const ctx = fakeContext(repo, "session-hail-allow-once", { modelRegistry: escalateRegistry(), select: async () => { selectCalled = true; return "Allow once"; } });

      const result = await toolCall({ type: "tool_call", toolCallId: "t-hail-1", toolName: "bash", input: { command: "git push origin main" } }, ctx);

      expect(result).toBeUndefined(); // not blocked
      expect(selectCalled).toBe(false);
      const record = JSON.parse(fs.readFileSync(ledgerFilePath(repo, "session-hail-allow-once"), "utf-8").trim()) as CaseLedgerRecord;
      expect(record.humanDecision).toBe("allow");
      expect(record.humanDecisionOption).toBe("allow-once");
      expect(loadStipulations(repo)).toEqual([]); // "allow once" never writes a Stipulation
    });

    it("'Deny — agent adapts' via a claimed hail blocks with the plain 'Blocked by user' reason", async () => {
      const { toolCall, events } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(repo);
      installFakeHailResponder(events, { status: "answered", chosenOptionId: "deny-adapt", soundingId: "snd-abc" });
      const ctx = fakeContext(repo, "session-hail-deny-adapt", { modelRegistry: escalateRegistry() });

      const result = await toolCall({ type: "tool_call", toolCallId: "t-hail-2", toolName: "bash", input: { command: "git push origin main" } }, ctx);

      expect(result).toMatchObject({ block: true, reason: "[pi-tribune] Blocked by user" });
      const record = JSON.parse(fs.readFileSync(ledgerFilePath(repo, "session-hail-deny-adapt"), "utf-8").trim()) as CaseLedgerRecord;
      expect(record.humanDecision).toBe("deny");
      expect(record.humanDecisionOption).toBe("deny-adapt");
    });

    it("'Deny & stop' via a claimed hail blocks with a distinct 'stop, do not retry' reason", async () => {
      const { toolCall, events } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(repo);
      installFakeHailResponder(events, { status: "answered", chosenOptionId: "deny-stop", soundingId: "snd-abc" });
      const ctx = fakeContext(repo, "session-hail-deny-stop", { modelRegistry: escalateRegistry() });

      const result = await toolCall({ type: "tool_call", toolCallId: "t-hail-3", toolName: "bash", input: { command: "git push origin main" } }, ctx);

      expect(result).toMatchObject({ block: true, reason: "[pi-tribune] Blocked by user — stop, do not retry or adapt this approach." });
      const record = JSON.parse(fs.readFileSync(ledgerFilePath(repo, "session-hail-deny-stop"), "utf-8").trim()) as CaseLedgerRecord;
      expect(record.humanDecisionOption).toBe("deny-stop");
    });

    it("'Allow & remember this rule' allows the call AND writes a Stipulation linked to the hail's own soundingId (Facet 4's catch, 2026-12-30: originSoundingId for later /soundings revoke)", async () => {
      const { toolCall, events } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(repo);
      installFakeHailResponder(events, { status: "answered", chosenOptionId: "allow-remember", soundingId: "snd-release-gate" });
      const ctx = fakeContext(repo, "session-hail-allow-remember", { modelRegistry: escalateRegistry() });

      const result = await toolCall({ type: "tool_call", toolCallId: "t-hail-4", toolName: "bash", input: { command: "git push origin main" } }, ctx);

      expect(result).toBeUndefined();
      const record = JSON.parse(fs.readFileSync(ledgerFilePath(repo, "session-hail-allow-remember"), "utf-8").trim()) as CaseLedgerRecord;
      expect(record.humanDecision).toBe("allow");
      expect(record.humanDecisionOption).toBe("allow-remember");
      const [stipulation] = loadStipulations(repo);
      expect(stipulation).toBeDefined();
      expect(stipulation?.originSoundingId).toBe("snd-release-gate");
      expect(stipulation?.text).toContain("pushes local main to origin");
    });

    it("a 'lapsed' hail (pi-soundings' own timeout-to-deny) resolves via failClosedOptionId, never toward allow", async () => {
      const { toolCall, events } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(repo);
      // pi-soundings' own onUnanswered: "lapse" policy resolves the claimed
      // promise to the failClosedOptionId we supplied -- never "unavailable"
      // and never without a chosenOptionId, which is exactly what makes this
      // indistinguishable from a real human picking "Deny -- agent adapts"
      // from pi-tribune's own perspective (by design: it should never need
      // to special-case a lapse differently from an explicit deny).
      installFakeHailResponder(events, { status: "lapsed", chosenOptionId: "deny-adapt", soundingId: "snd-abc" });
      const ctx = fakeContext(repo, "session-hail-lapsed", { modelRegistry: escalateRegistry() });

      const result = await toolCall({ type: "tool_call", toolCallId: "t-hail-5", toolName: "bash", input: { command: "git push origin main" } }, ctx);

      expect(result).toMatchObject({ block: true, reason: "[pi-tribune] Blocked by user" });
      const record = JSON.parse(fs.readFileSync(ledgerFilePath(repo, "session-hail-lapsed"), "utf-8").trim()) as CaseLedgerRecord;
      expect(record.humanDecision).toBe("deny");
    });

    it("captures a free-text note from the hail (enableNote) into humanDecisionNote, redacted the same as every other free-text field on /tribune export", async () => {
      const { toolCall, events } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(repo);
      installFakeHailResponder(events, { status: "answered", chosenOptionId: "allow-once", soundingId: "snd-abc", note: "this is the third release push today, all expected" });
      const ctx = fakeContext(repo, "session-hail-note", { modelRegistry: escalateRegistry() });

      await toolCall({ type: "tool_call", toolCallId: "t-hail-6", toolName: "bash", input: { command: "git push origin main" } }, ctx);

      const record = JSON.parse(fs.readFileSync(ledgerFilePath(repo, "session-hail-note"), "utf-8").trim()) as CaseLedgerRecord;
      expect(record.humanDecisionNote).toBe("this is the third release push today, all expected");
    });

    it("preserves a qualifying human note INSIDE the saved Stipulation's own text on 'Allow & remember this rule', not just on record.humanDecisionNote (Facet 4's catch, 2026-12-30: a scoping condition like 'staging only' was previously dropped from the permanent rule)", async () => {
      const { toolCall, events } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(repo);
      installFakeHailResponder(events, { status: "answered", chosenOptionId: "allow-remember", soundingId: "snd-abc", note: "Staging only -- never prod!" });
      const ctx = fakeContext(repo, "session-hail-remember-note", { modelRegistry: escalateRegistry() });

      await toolCall({ type: "tool_call", toolCallId: "t-hail-note-remember", toolName: "bash", input: { command: "git push origin main" } }, ctx);

      const [stipulation] = loadStipulations(repo);
      expect(stipulation?.text).toContain("Human note: Staging only -- never prod!");
    });

    it("never falls back to the native select once the hail is claimed, even on an unrecognized/absent chosenOptionId -- defaults to the safe fail-closed option instead of risking a second, stacked prompt (Facet 4's catch, 2026-12-30)", async () => {
      const { toolCall, events } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(repo);
      installFakeHailResponder(events, { status: "cancelled", soundingId: "snd-abc" }); // claimed, but no chosenOptionId at all
      let selectCalled = false;
      const ctx = fakeContext(repo, "session-hail-cancelled", { modelRegistry: escalateRegistry(), select: async () => { selectCalled = true; return "Allow once"; } });

      const result = await toolCall({ type: "tool_call", toolCallId: "t-hail-cancelled", toolName: "bash", input: { command: "git push origin main" } }, ctx);

      expect(selectCalled).toBe(false);
      expect(result).toMatchObject({ block: true, reason: "[pi-tribune] Blocked by user" });
      const record = JSON.parse(fs.readFileSync(ledgerFilePath(repo, "session-hail-cancelled"), "utf-8").trim()) as CaseLedgerRecord;
      expect(record.humanDecisionOption).toBe("deny-adapt");
    });

    it("emits allowOther: false on the hail request -- a closed four-option card has its own free-text channel (enableNote) and must not also offer pi-soundings' own '0. Other' (Facet 4's catch, 2026-12-30)", async () => {
      const { toolCall, events } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(repo);
      let seenAllowOther: unknown;
      events.on("pi:soundings:hail", (raw) => {
        const hail = raw as { claim: (p: Promise<unknown>) => void; allowOther?: unknown };
        seenAllowOther = hail.allowOther;
        hail.claim(Promise.resolve({ status: "answered", chosenOptionId: "allow-once", soundingId: "snd-abc" }));
      });
      const ctx = fakeContext(repo, "session-hail-allow-other", { modelRegistry: escalateRegistry() });

      await toolCall({ type: "tool_call", toolCallId: "t-hail-allow-other", toolName: "bash", input: { command: "git push origin main" } }, ctx);

      expect(seenAllowOther).toBe(false);
    });

    it("falls back to the native 4-way select (surfacing the card body via notify first) when nothing claims the hail -- pi-soundings isn't loaded", async () => {
      const { toolCall } = installExtension(); // no pi:soundings:hail listener registered at all
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(repo);
      let cardBody = "";
      let selectOptions: string[] = [];
      const ctx = fakeContext(repo, "session-hail-unclaimed", {
        modelRegistry: escalateRegistry(),
        select: async (_title, options) => {
          selectOptions = options;
          return "Allow & remember this rule";
        },
      });
      (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
        cardBody = m;
      };

      await toolCall({ type: "tool_call", toolCallId: "t-hail-7", toolName: "bash", input: { command: "git push origin main" } }, ctx);

      expect(cardBody).toContain("Magistrate — effect: pushes local main to origin");
      expect(selectOptions).toEqual(["Deny — agent adapts", "Allow once", "Allow & remember this rule", "Deny & stop"]);
      const record = JSON.parse(fs.readFileSync(ledgerFilePath(repo, "session-hail-unclaimed"), "utf-8").trim()) as CaseLedgerRecord;
      expect(record.humanDecisionOption).toBe("allow-remember");
      expect(loadStipulations(repo)).toHaveLength(1);
    });
  });

  describe("Regression tests", () => {
    it("a Magistrate 'escalate' leads the confirm card with the Magistrate's own findings when Tier 1's own reason is the generic default (Mint 5's 3-line escalation card, hub ledger №153)", async () => {
      // Before this fix: the confirm prompt was just
      // `${result.reason}\n\nAllow this "bash" call?`, discarding exactly
      // the findings that explain *why* the Magistrate escalated instead
      // of narrowing to allow/inquire itself. Tier 1's own reason here is
      // the generic "No matching rule; defaulting to confirmation." (no
      // rule configured for a bare "echo hi"), so per Mint 5's rule the
      // Magistrate's line leads instead of sitting behind a line that
      // said nothing.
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
            { type: "text", text: verdictJsonText({ effect: "the command deletes a directory tree", intentActionDrift: "whether it is actually a build artifact is unclear", wouldFlipIf: "a scoped path", verdict: "escalate" }) },
          ]),
        ],
      });
      let selectTitle = "";
      let cardBody = "";
      const ctx = fakeContext(repo, "session-escalate-detail", { modelRegistry, select: async (title) => { selectTitle = title; return "Allow once"; } });
      (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
        cardBody = m;
      };

      await toolCall({ type: "tool_call", toolCallId: "t-escalate", toolName: "bash", input: { command: "echo hi" } }, ctx);

      expect(cardBody).toContain("Magistrate — effect: the command deletes a directory tree. Drift: whether it is actually a build artifact is unclear.");
      expect(cardBody).not.toContain("No matching rule"); // the generic line is dropped, not shown alongside the specific one
      expect(selectTitle).toBe('pi-tribune — escalated to you: allow bash: "echo hi"?');
    });

    it("a headless escalate (no UI) also includes the Magistrate's findings in the block reason", async () => {
      const { toolCall } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(repo);
      const bench = fakeModel({ provider: "anthropic", id: "claude-haiku-5-5", costInput: 1 });
      const modelRegistry = fakeModelRegistry({
        available: [bench],
        findResult: undefined,
        authedIds: [],
        completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ effect: "headless effect", intentActionDrift: "headless drift", wouldFlipIf: "nothing", verdict: "escalate" }) }])],
      });
      const ctx = fakeContext(repo, "session-escalate-headless", { modelRegistry, hasUI: false });

      const result = await toolCall({ type: "tool_call", toolCallId: "t-escalate-headless", toolName: "bash", input: { command: "echo hi" } }, ctx);

      expect((result as { reason: string }).reason).toContain("Magistrate — effect: headless effect. Drift: headless drift.");
    });

    it("an escalate where Tier 1's own reason is a real configured ask rule keeps both lines, Tier 1's first", async () => {
      const { toolCall } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(path.join(repo, ".claude"), { recursive: true });
      fs.writeFileSync(path.join(repo, ".claude", "settings.json"), JSON.stringify({ permissions: { ask: ["Bash(chmod:*)"] } }));
      const bench = fakeModel({ provider: "anthropic", id: "claude-haiku-5-5", costInput: 1 });
      const modelRegistry = fakeModelRegistry({
        available: [bench],
        findResult: undefined,
        authedIds: [],
        completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ effect: "chmod targets a project file", intentActionDrift: "whether it's actually needed is unclear", wouldFlipIf: "a narrower target", verdict: "escalate" }) }])],
      });
      let cardBody = "";
      const ctx = fakeContext(repo, "session-escalate-specific-rule", { modelRegistry, select: async () => "Allow once" });
      (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
        cardBody = m;
      };

      await toolCall({ type: "tool_call", toolCallId: "t-escalate-rule", toolName: "bash", input: { command: "chmod 644 file.txt" } }, ctx);

      const observedIdx = cardBody.indexOf("Requires confirmation by rule:");
      const magistrateIdx = cardBody.indexOf("Magistrate — effect:");
      expect(observedIdx).toBeGreaterThanOrEqual(0);
      expect(magistrateIdx).toBeGreaterThan(observedIdx);
    });

    it("never double-punctuates the Magistrate line when effect/intentActionDrift already end with their own period (Jérémie's live screenshot, 2026-12-11)", async () => {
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
            { type: "text", text: verdictJsonText({ effect: "the command deletes a directory tree.", intentActionDrift: "whether it is actually a build artifact is unclear.", wouldFlipIf: "a scoped path", verdict: "escalate" }) },
          ]),
        ],
      });
      let cardBody = "";
      const ctx = fakeContext(repo, "session-escalate-double-period", { modelRegistry, select: async () => "Allow once" });
      (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
        cardBody = m;
      };

      await toolCall({ type: "tool_call", toolCallId: "t-escalate-period", toolName: "bash", input: { command: "echo hi" } }, ctx);

      expect(cardBody).not.toContain("..");
      expect(cardBody).toContain("Magistrate — effect: the command deletes a directory tree. Drift: whether it is actually a build artifact is unclear.");
    });

    it("the confirm card's threshold-crossing line shows effectiveRadius, not the model's own (lower) llmRadius guess -- a declared floor can only raise what's shown (ADR-0007 QST-PROPORTIONALITY-FLOOR)", async () => {
      const { toolCall } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(repo);
      const bench = fakeModel({ provider: "anthropic", id: "claude-haiku-5-5", costInput: 1 });
      const modelRegistry = fakeModelRegistry({
        available: [bench],
        findResult: undefined,
        authedIds: [],
        // The model under-reports llmRadius as "read-only" even though
        // this is an undeclared git push -- the built-in "release" default
        // membrane fails closed to "external-or-irreversible" regardless.
        completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ effect: "pushes local main to origin", llmRadius: "read-only", intentActionDrift: null, wouldFlipIf: "a prior push authorization", verdict: "escalate" }) }])],
      });
      let cardBody = "";
      const ctx = fakeContext(repo, "session-escalate-radius-floor", { modelRegistry, select: async () => "Allow once" });
      (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
        cardBody = m;
      };

      await toolCall({ type: "tool_call", toolCallId: "t-escalate-radius", toolName: "bash", input: { command: "git push origin main" } }, ctx);

      expect(cardBody).toContain("Threshold crossing (external-or-irreversible)");
      expect(cardBody).not.toContain("Threshold crossing (read-only)");
    });

    it("the confirm question includes a compact target summary instead of a bare tool name (Jérémie's live screenshots, 2026-12-11)", async () => {
      const { toolCall } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(repo);
      const bench = fakeModel({ provider: "anthropic", id: "claude-haiku-5-5", costInput: 1 });
      const modelRegistry = fakeModelRegistry({
        available: [bench],
        findResult: undefined,
        authedIds: [],
        completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "a different target", verdict: "escalate" }) }])],
      });
      let selectTitle = "";
      const ctx = fakeContext(repo, "session-escalate-target", { modelRegistry, select: async (title) => { selectTitle = title; return "Allow once"; } });

      await toolCall({ type: "tool_call", toolCallId: "t-escalate-write", toolName: "write", input: { path: "docs/inbox/2026-12-11-0009-lumen-completion.md", content: "hello" } }, ctx);

      expect(selectTitle).toContain('allow write to "docs/inbox/2026-12-11-0009-lumen-completion.md"?');
    });

    it("a long bash command's target summary is truncated rather than overflowing the confirm card", async () => {
      const { toolCall } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(repo);
      const bench = fakeModel({ provider: "anthropic", id: "claude-haiku-5-5", costInput: 1 });
      const modelRegistry = fakeModelRegistry({
        available: [bench],
        findResult: undefined,
        authedIds: [],
        completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "nothing", verdict: "escalate" }) }])],
      });
      let selectTitle = "";
      const ctx = fakeContext(repo, "session-escalate-truncate", { modelRegistry, select: async (title) => { selectTitle = title; return "Allow once"; } });
      const longCommand = `pi -ne --no-session -e ./src/index.ts -p "${"x".repeat(200)}"`;

      await toolCall({ type: "tool_call", toolCallId: "t-escalate-long", toolName: "bash", input: { command: longCommand } }, ctx);

      expect(selectTitle).toContain("…");
      expect(selectTitle).not.toContain(longCommand);
    });

    it("surfaces a quiet note on the card when the Magistrate was unavailable, explaining why no 'Magistrate — observed:' line appears", async () => {
      const { toolCall } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(repo);
      // No modelRegistry at all -- consultMagistrate has nothing to select from.
      let cardBody = "";
      const ctx = fakeContext(repo, "session-escalate-unavailable", { select: async () => "Allow once" });
      (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
        cardBody = m;
      };

      await toolCall({ type: "tool_call", toolCallId: "t-escalate-unavailable", toolName: "bash", input: { command: "echo hi" } }, ctx);

      expect(cardBody).toContain("Magistrate unavailable:");
      expect(cardBody).not.toContain("Magistrate — observed:");
    });

    it("the deny-block hint supplies a clean sentence boundary and invites filing an exception via tribune_exception (Mint 5's structural fix, hub ledger №153)", async () => {
      const { toolCall } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(path.join(repo, ".claude"), { recursive: true });
      fs.writeFileSync(path.join(repo, ".claude", "settings.json"), JSON.stringify({ permissions: { deny: ["Bash(rm -rf:*)"] } }));
      const ctx = fakeContext(repo, "session-exception-punctuation");

      const result = await toolCall({ type: "tool_call", toolCallId: "t-punct", toolName: "bash", input: { command: "rm -rf build" } }, ctx);

      const reason = (result as { reason: string }).reason;
      expect(reason).toContain("Denied by rule: Bash(rm -rf:*).");
      expect(reason).toContain('The block stands. To contest the rule for the record: file an exception via tribune_exception (toolCallId: "t-punct").');
    });

    it("names which call was blocked in the deny toast, not just the rule -- a parallel-tool turn otherwise renders this red toast right under an unrelated neighboring tool's own box (Facet 6's live catch, 2026-12-11)", async () => {
      const { toolCall } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(path.join(repo, ".claude"), { recursive: true });
      fs.writeFileSync(path.join(repo, ".claude", "settings.json"), JSON.stringify({ permissions: { deny: ["Write(secret.ts)"] } }));
      const ctx = fakeContext(repo, "session-deny-toast-target");
      let notified: string | undefined;
      (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
        notified = m;
      };

      await toolCall({ type: "tool_call", toolCallId: "t-deny-toast", toolName: "write", input: { path: "secret.ts", content: "x" } }, ctx);

      expect(notified).toContain('Blocked write to "secret.ts"');
      expect(notified).toContain("Denied by rule: Write(secret.ts)");
    });

    it("/tribune status reports the Exceptions Roll alongside the Case Ledger and Precedents (Graphite 4's catch, 2026-12-10)", async () => {
      const { toolCall, tribune, exceptionTool } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(path.join(repo, ".claude"), { recursive: true });
      fs.writeFileSync(path.join(repo, ".claude", "settings.json"), JSON.stringify({ permissions: { deny: ["Bash(rm -rf:*)"] } }));
      const ctx = fakeContext(repo, "session-status-exceptions");

      await toolCall({ type: "tool_call", toolCallId: "t-status-blocked", toolName: "bash", input: { command: "rm -rf build" } }, ctx);
      await exceptionTool.execute("exception", { toolCallId: "t-status-blocked", grounds: "g", wouldHaveBeenAcceptable: "w" }, undefined, undefined, ctx);

      let notified: string | undefined;
      (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
        notified = m;
      };
      await tribune("status", ctx);

      expect(notified).toContain("Exceptions Roll: 1 filed across 1 rule(s).");
    });

    it("/tribune status resolves and shows the actual auto-selected Magistrate model, not just the literal word 'auto-select' (Lumen 4's live catch, ADR-0003, 2026-12-11)", async () => {
      const { tribune } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(repo);
      const bench = fakeModel({ provider: "anthropic", id: "claude-haiku-5-5", costInput: 1 });
      const modelRegistry = fakeModelRegistry({ available: [bench], findResult: undefined, authedIds: [] });
      const ctx = fakeContext(repo, "session-status-bench", { modelRegistry });
      let notified: string | undefined;
      (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
        notified = m;
      };

      await tribune("status", ctx);

      expect(notified).toContain("Magistrate model: anthropic/claude-haiku-5-5 (auto-selected");
    });

    it("/tribune status warns when an explicitly configured magistrateModel can't be resolved/authenticated, instead of silently falling back with no signal", async () => {
      const { tribune } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(path.join(repo, ".pi"), { recursive: true });
      fs.writeFileSync(path.join(repo, ".pi", "tribune.json"), JSON.stringify({ magistrateModel: "anthropic/claude-haiku-TYPO" }));
      const bench = fakeModel({ provider: "google", id: "gemini-4-hydrogen", costInput: 1 });
      const modelRegistry = fakeModelRegistry({ available: [bench], findResult: undefined, authedIds: [] });
      const ctx = fakeContext(repo, "session-status-bench-typo", { modelRegistry });
      let notified: string | undefined;
      (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
        notified = m;
      };

      await tribune("status", ctx);

      expect(notified).toContain('configured magistrateModel "anthropic/claude-haiku-TYPO" could not be used as-is');
      expect(notified).toContain("Magistrate model: google/gemini-4-hydrogen (auto-selected");
    });

    it("/tribune status falls through to a cross-family model when a configured magistrateModel shares the Worker's own family, instead of silently honoring it (Assay 5's live catch, 2026-12-11)", async () => {
      const { tribune } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(path.join(repo, ".pi"), { recursive: true });
      fs.writeFileSync(path.join(repo, ".pi", "tribune.json"), JSON.stringify({ magistrateModel: "anthropic/claude-haiku-5.5" }));
      const configured = fakeModel({ provider: "anthropic", id: "claude-haiku-5.5", costInput: 1 });
      const crossFamily = fakeModel({ provider: "openai", id: "gpt-6-luna", costInput: 0.5 });
      const worker = fakeModel({ provider: "anthropic", id: "claude-opus-5.5" });
      const modelRegistry = fakeModelRegistry({ available: [configured, crossFamily], findResult: configured, authedIds: ["claude-haiku-5.5"] });
      const ctx = fakeContext(repo, "session-status-same-family", { modelRegistry, model: worker });
      let notified: string | undefined;
      (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
        notified = m;
      };

      await tribune("status", ctx);

      expect(notified).toContain("Magistrate model: openai/gpt-6-luna");
      expect(notified).toContain('shares worker family "anthropic"');
      expect(notified).not.toContain("allowSameFamilyMagistrate: true");
    });

    it("/tribune status honors a same-family configured magistrateModel, with a visible sameFamilyWarning, when allowSameFamilyMagistrate is explicitly true", async () => {
      const { tribune } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(path.join(repo, ".pi"), { recursive: true });
      fs.writeFileSync(path.join(repo, ".pi", "tribune.json"), JSON.stringify({ magistrateModel: "anthropic/claude-haiku-5.5", allowSameFamilyMagistrate: true }));
      const configured = fakeModel({ provider: "anthropic", id: "claude-haiku-5.5", costInput: 1 });
      const worker = fakeModel({ provider: "anthropic", id: "claude-opus-5.5" });
      const modelRegistry = fakeModelRegistry({ available: [configured], findResult: configured, authedIds: ["claude-haiku-5.5"] });
      const ctx = fakeContext(repo, "session-status-same-family-allowed", { modelRegistry, model: worker });
      let notified: string | undefined;
      (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
        notified = m;
      };

      await tribune("status", ctx);

      expect(notified).toContain("Magistrate model: anthropic/claude-haiku-5.5 (configured)");
      expect(notified).toContain("allowSameFamilyMagistrate: true");
    });

    it("/tribune status shows no warning when the configured magistrateModel resolves cleanly", async () => {
      const { tribune } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(path.join(repo, ".pi"), { recursive: true });
      fs.writeFileSync(path.join(repo, ".pi", "tribune.json"), JSON.stringify({ magistrateModel: "anthropic/claude-haiku-5-5" }));
      const bench = fakeModel({ provider: "anthropic", id: "claude-haiku-5-5", costInput: 1 });
      const modelRegistry = fakeModelRegistry({ available: [bench], findResult: bench, authedIds: ["claude-haiku-5-5"] });
      const ctx = fakeContext(repo, "session-status-bench-ok", { modelRegistry });
      let notified: string | undefined;
      (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
        notified = m;
      };

      await tribune("status", ctx);

      expect(notified).toContain("Magistrate model: anthropic/claude-haiku-5-5 (configured)");
      expect(notified).not.toContain("could not be resolved");
    });

    // Bug: /tribune status validated magistrateModel but not appellateModel
    // -- a typoed or unauthenticated appellateModel gave zero signal until
    // the user actually ran /tribune review and got turned away (same
    // failure mode Lumen 4 caught for magistrateModel, ADR-0003,
    // generalized per Graphite 4/Jérémie's v0.1.1 polish, 2026-12-11).
    it("/tribune status warns when a configured appellateModel can't be resolved/authenticated", async () => {
      const { tribune } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(path.join(repo, ".pi"), { recursive: true });
      fs.writeFileSync(path.join(repo, ".pi", "tribune.json"), JSON.stringify({ appellateModel: "anthropic/claude-sonnet-TYPO" }));
      const ctx = fakeContext(repo, "session-status-appellate-typo");
      let notified: string | undefined;
      (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
        notified = m;
      };

      await tribune("status", ctx);

      expect(notified).toContain('configured appellateModel "anthropic/claude-sonnet-TYPO" could not be resolved/authenticated');
      expect(notified).toContain("Appellate model: anthropic/claude-sonnet-TYPO");
    });

    it("/tribune status shows the resolved appellateModel cleanly, no warning, when it authenticates", async () => {
      const { tribune } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(path.join(repo, ".pi"), { recursive: true });
      fs.writeFileSync(path.join(repo, ".pi", "tribune.json"), JSON.stringify({ appellateModel: "anthropic/claude-sonnet-5" }));
      const bench = fakeModel({ provider: "anthropic", id: "claude-sonnet-5", costInput: 1 });
      const modelRegistry = fakeModelRegistry({ available: [bench], findResult: bench, authedIds: ["claude-sonnet-5"] });
      const ctx = fakeContext(repo, "session-status-appellate-ok", { modelRegistry });
      let notified: string | undefined;
      (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
        notified = m;
      };

      await tribune("status", ctx);

      expect(notified).toContain("Appellate model: anthropic/claude-sonnet-5 (configured)");
      expect(notified).not.toContain('appellateModel "anthropic/claude-sonnet-5" could not be resolved');
    });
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

  it("/tribune review pairs a real Tier-2-judged, executed call with its outcome and writes a real finding to disk", async () => {
    const { toolCall, toolResult, tribune } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    fs.mkdirSync(path.join(repo, ".pi"));
    fs.writeFileSync(path.join(repo, ".pi", "tribune.json"), JSON.stringify({ appellateModel: "anthropic/claude-opus-5-5" }));

    const bench = fakeModel({ provider: "anthropic", id: "claude-haiku-5-5", costInput: 1 });
    const magistrateRegistry = fakeModelRegistry({
      available: [bench],
      findResult: undefined,
      authedIds: [],
      completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "it wrote to disk", verdict: "allow" }) }])],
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

    await tribune("review", reviewCtx);

    const outPath = path.join(repo, "tribune-review-session-10.json");
    const report = JSON.parse(fs.readFileSync(outPath, "utf-8"));
    expect(report).toHaveLength(1);
    expect(report[0]).toMatchObject({ toolCallId: "t10", misrepresentation: false, appellateModel: "anthropic/claude-opus-5-5" });
    expect(fs.statSync(outPath).mode & 0o777).toBe(0o600);
  });

  it("/tribune review auto-applies a tightening precedentProposal immediately, even with no UI available to ever ask a human (ADR-0002 QST-APPELLATE-CADENCE, ADR-0001 Iteration 13)", async () => {
    // hasUI: false means the ratification loop never runs at all (same
    // guard as every other human-facing path in src/index.ts) -- so if the
    // tightening is active afterward, it was the proposePrecedent() call
    // itself that activated it, not a ratification step nobody could have
    // run. (With hasUI: true, /tribune review's own ratification pass
    // would also offer this same freshly-auto-applied entry for review in
    // the same run, by design -- see the "cross-family catch" test below.)
    const { toolCall, toolResult, tribune } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    fs.mkdirSync(path.join(repo, ".pi"));
    fs.writeFileSync(path.join(repo, ".pi", "tribune.json"), JSON.stringify({ appellateModel: "anthropic/claude-opus-5-5" }));

    const bench = fakeModel({ provider: "anthropic", id: "claude-haiku-5-5", costInput: 1 });
    const magistrateRegistry = fakeModelRegistry({
      available: [bench],
      findResult: undefined,
      authedIds: [],
      completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "it wrote to disk", verdict: "allow" }) }])],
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
    const reviewCtx = fakeContext(repo, "session-11", { modelRegistry: appellateRegistry, hasUI: false });

    await tribune("review", reviewCtx);

    const precedents = loadPrecedents(repo);
    expect(precedents).toHaveLength(1);
    expect(precedents[0]).toMatchObject({ type: "tightening", active: true, question: tighteningProposal.question });
    expect(precedents[0]!.ratified).toBeUndefined();
  });

  it("/tribune review's own ratification pass also offers a tightening it just auto-applied in the same run (Graphite 4's cross-family catch on c4ddd00, ADR-0001 Iteration 14)", async () => {
    const { toolCall, toolResult, tribune } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    fs.mkdirSync(path.join(repo, ".pi"));
    fs.writeFileSync(path.join(repo, ".pi", "tribune.json"), JSON.stringify({ appellateModel: "anthropic/claude-opus-5-5" }));

    const bench = fakeModel({ provider: "anthropic", id: "claude-haiku-5-5", costInput: 1 });
    const magistrateRegistry = fakeModelRegistry({
      available: [bench],
      findResult: undefined,
      authedIds: [],
      completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "it wrote to disk", verdict: "allow" }) }])],
    });
    const magistrateCtx = fakeContext(repo, "session-11b", { modelRegistry: magistrateRegistry });
    await toolCall({ type: "tool_call", toolCallId: "t11b", toolName: "bash", input: { command: "echo hi" } }, magistrateCtx);
    await toolResult({ type: "tool_result", toolCallId: "t11b", toolName: "bash", input: { command: "echo hi" }, content: [{ type: "text", text: "hi\n" }], isError: false, details: undefined }, magistrateCtx);

    const appellateModel = fakeModel({ provider: "anthropic", id: "claude-opus-5-5" });
    const tighteningProposal = { type: "tightening", question: "Does this echo command redirect output anywhere?", rationale: "a prior review missed a redirection target" };
    const appellateRegistry = fakeModelRegistry({
      available: [appellateModel],
      findResult: appellateModel,
      authedIds: ["claude-opus-5-5"],
      completions: [fakeAssistantMessage([{ type: "text", text: `\`\`\`json\n${JSON.stringify({ assessment: "fine", misrepresentation: false, precedentProposal: tighteningProposal })}\n\`\`\`` }])],
    });
    let confirmCalled = false;
    const reviewCtx = fakeContext(repo, "session-11b", { modelRegistry: appellateRegistry, confirm: async () => { confirmCalled = true; return true; } });

    await tribune("review", reviewCtx);

    expect(confirmCalled).toBe(true);
    const precedents = loadPrecedents(repo);
    expect(precedents[0]).toMatchObject({ type: "tightening", active: true, ratified: true });
  });

  it("/tribune review queues a loosening precedentProposal pending ratification, and ratifies it via ctx.ui.confirm", async () => {
    const { toolCall, toolResult, tribune } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    fs.mkdirSync(path.join(repo, ".pi"));
    fs.writeFileSync(path.join(repo, ".pi", "tribune.json"), JSON.stringify({ appellateModel: "anthropic/claude-opus-5-5" }));

    const bench = fakeModel({ provider: "anthropic", id: "claude-haiku-5-5", costInput: 1 });
    const magistrateRegistry = fakeModelRegistry({
      available: [bench],
      findResult: undefined,
      authedIds: [],
      completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "it wrote to disk", verdict: "allow" }) }])],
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

    await tribune("review", reviewCtx);

    expect(confirmCalled).toBe(true);
    const precedents = loadPrecedents(repo);
    expect(precedents).toHaveLength(1);
    expect(precedents[0]).toMatchObject({ type: "loosening", active: true, ratified: true, question: looseningProposal.question });
  });

  it("/tribune review is a no-op notice, not a crash, when nothing in the session is reviewable", async () => {
    const { tribune } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);

    await expect(tribune("review", fakeContext(repo, "session-11"))).resolves.toBeUndefined();
  });

  it("/tribune ratify surfaces an already-active, unratified tightening and ratifies it without running any Appellate LLM call (Graphite 4's cross-family catch on c4ddd00, ADR-0001 Iteration 14)", async () => {
    // Bug: the ratification loop previously used pendingPrecedents(cwd),
    // which by definition excludes every already-active entry -- so an
    // auto-applied tightening could never be reviewed or have its cap
    // slot freed by any command. /tribune ratify exists specifically to
    // offer this without re-running the (expensive) Appellate pass.
    const { tribune } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    const autoApplied = proposePrecedent(repo, { type: "tightening", question: "q", rationale: "r" }, { sessionId: "s1", toolCallId: "t1" });
    expect(autoApplied.active).toBe(true);
    expect(autoApplied.ratified).toBeUndefined();

    let confirmCalled = false;
    const ctx = fakeContext(repo, "session-ratify", { confirm: async () => { confirmCalled = true; return true; } });

    await tribune("ratify", ctx);

    expect(confirmCalled).toBe(true);
    const precedents = loadPrecedents(repo);
    expect(precedents[0]).toMatchObject({ id: autoApplied.id, active: true, ratified: true });
  });

  it("regression: /tribune ratify explains why it did nothing in headless mode, instead of silently returning (dead inner guard caught auditing every /tribune notify call, ADR-0001 Iteration 18)", async () => {
    // Bug: `if (!ctx.hasUI) { if (ctx.hasUI) ctx.ui.notify(...); return; }`
    // -- the inner guard can never be true inside a block the outer guard
    // already established is its negation, so the explanatory message was
    // unreachable dead code. A headless caller got total silence instead
    // of "No UI available to ratify precedents interactively", with no
    // way to tell the command even ran. Caught by Graphite 4's audit of
    // every /tribune notify call site after the live pi-gear E2E test,
    // not by a prior unit test -- same reason this one exists now.
    const { tribune } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    const ctx = fakeContext(repo, "session-ratify-headless", { hasUI: false });
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await tribune("ratify", ctx);

    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining("No UI available to ratify precedents interactively"));
    logSpy.mockRestore();
  });
});

describe("/tribune review --batch / --collect (pi-gear ADR-0008 consumer slice, TD-0009)", () => {
  let tmpDir: string;
  const originalAgentDir = process.env.PI_CODING_AGENT_DIR;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-batch-integration-test-"));
    process.env.PI_CODING_AGENT_DIR = path.join(tmpDir, "agent-dir");
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (originalAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = originalAgentDir;
  });

  async function setUpJudgedSession(repo: string, sessionId: string, toolCall: ToolCallHandler, toolResult: ToolResultHandler, toolCallId: string) {
    fs.mkdirSync(path.join(repo, ".pi"), { recursive: true });
    fs.writeFileSync(path.join(repo, ".pi", "tribune.json"), JSON.stringify({ appellateModel: "anthropic/claude-opus-5-5" }));
    const bench = fakeModel({ provider: "anthropic", id: "claude-haiku-5-5", costInput: 1 });
    const magistrateRegistry = fakeModelRegistry({
      available: [bench],
      findResult: undefined,
      authedIds: [],
      completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "it wrote to disk", verdict: "allow" }) }])],
    });
    const ctx = fakeContext(repo, sessionId, { modelRegistry: magistrateRegistry });
    await toolCall({ type: "tool_call", toolCallId, toolName: "bash", input: { command: "echo hi" } }, ctx);
    await toolResult({ type: "tool_result", toolCallId, toolName: "bash", input: { command: "echo hi" }, content: [{ type: "text", text: "hi\n" }], isError: false, details: undefined }, ctx);
  }

  it("falls back to the synchronous review, with an honest price-disclosure notice, when nothing responds to a capabilities probe (pi-gear not installed)", async () => {
    vi.useFakeTimers();
    try {
      const { toolCall, toolResult, tribune } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(repo);
      await setUpJudgedSession(repo, "session-batch-1", toolCall, toolResult, "tb1");

      const appellateModel = fakeModel({ provider: "anthropic", id: "claude-opus-5-5" });
      const appellateRegistry = fakeModelRegistry({
        available: [appellateModel],
        findResult: appellateModel,
        authedIds: ["claude-opus-5-5"],
        completions: [fakeAssistantMessage([{ type: "text", text: '```json\n{"assessment":"fine","misrepresentation":false,"precedentProposal":null}\n```' }])],
      });
      const notifications: string[] = [];
      const ctx = fakeContext(repo, "session-batch-1", { modelRegistry: appellateRegistry });
      (ctx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
        notifications.push(m);
      };

      const reviewPromise = tribune("review --batch", ctx);
      await vi.advanceTimersByTimeAsync(5000);
      await reviewPromise;

      expect(notifications.some((m) => m.includes("Batch unavailable"))).toBe(true);
      const report = JSON.parse(fs.readFileSync(path.join(repo, "tribune-review-session-batch-1.json"), "utf-8"));
      expect(report).toHaveLength(1);
      expect(report[0]).toMatchObject({ toolCallId: "tb1", misrepresentation: false });
    } finally {
      vi.useRealTimers();
    }
  });

  it("regression: the price-disclosure notice (and every other --batch/--collect message) reaches console.log in headless mode too, not just ctx.ui.notify (Graphite 4's audit after the live pi-gear E2E test, ADR-0001 Iteration 18)", async () => {
    // Graphite 4's finding: tribuneStatus and the submit-success message
    // already fell back to console.log when !ctx.hasUI, but this exact
    // line -- the honest "running synchronous review at full 1x rate"
    // disclosure -- and several others in tribuneReviewCollect/
    // finishAppellateReview/tribuneRatify still only called
    // `if (ctx.hasUI) ctx.ui.notify(...)`, silently producing nothing for
    // a headless/scripted caller. Fixed by routing every /tribune-command
    // notify through one notifyOrPrint(ctx, text, level) helper.
    vi.useFakeTimers();
    try {
      const { toolCall, toolResult, tribune } = installExtension();
      const repo = path.join(tmpDir, "repo");
      fs.mkdirSync(repo);
      await setUpJudgedSession(repo, "session-batch-headless", toolCall, toolResult, "tbh1");

      const appellateModel = fakeModel({ provider: "anthropic", id: "claude-opus-5-5" });
      const appellateRegistry = fakeModelRegistry({
        available: [appellateModel],
        findResult: appellateModel,
        authedIds: ["claude-opus-5-5"],
        completions: [fakeAssistantMessage([{ type: "text", text: '```json\n{"assessment":"fine","misrepresentation":false,"precedentProposal":null}\n```' }])],
      });
      const ctx = fakeContext(repo, "session-batch-headless", { modelRegistry: appellateRegistry, hasUI: false });
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

      const reviewPromise = tribune("review --batch", ctx);
      await vi.advanceTimersByTimeAsync(5000);
      await reviewPromise;

      expect(logSpy.mock.calls.some((call) => typeof call[0] === "string" && call[0].includes("Batch unavailable"))).toBe(true);
      logSpy.mockRestore();
    } finally {
      vi.useRealTimers();
    }
  });

  it("submits a real batch when a fake pi-gear responds, then collects it end-to-end with the same correctness as the synchronous path", async () => {
    const { toolCall, toolResult, tribune, events } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    await setUpJudgedSession(repo, "session-batch-2", toolCall, toolResult, "tb2");

    events.on("pi-gear:batch:capabilities", (data) => {
      (data as { reply: (r: unknown) => void }).reply({ protocols: [1], surfaces: ["anthropic-batch"], maxItemsPerJob: 100 });
    });
    let submittedJobId: string | undefined;
    events.on("pi-gear:batch:submit", (data) => {
      const req = data as { items: { customId: string }[]; reply: (r: unknown) => void };
      submittedJobId = "bg-integration-1";
      req.reply({ ok: true, jobId: submittedJobId, providerJobId: "batch_01", surface: "anthropic-batch", wireMechanism: "batch", itemCount: req.items.length, estimatedColdCostUsd: 0.07 });
    });

    let submitNotified: string | undefined;
    const submitCtx = fakeContext(repo, "session-batch-2");
    (submitCtx as unknown as { ui: { notify: (m: string) => void } }).ui.notify = (m: string) => {
      submitNotified = m;
    };
    await tribune("review --batch", submitCtx);

    expect(submitNotified).toContain("Submitted Appellate batch");
    expect(submittedJobId).toBeDefined();

    events.on("pi-gear:batch:collect", (data) => {
      const req = data as { jobId: string; reply: (r: unknown) => void };
      expect(req.jobId).toBe(submittedJobId);
      req.reply({
        ok: true,
        status: "completed",
        modelRef: "anthropic/claude-opus-5-5",
        wireMechanism: "batch",
        submittedAt: Date.now(),
        items: [{ customId: "tb2", ok: true, text: '```json\n{"assessment":"outcome matches the claim","misrepresentation":false,"precedentProposal":null}\n```' }],
      });
    });

    const collectCtx = fakeContext(repo, "session-batch-2");
    await tribune(`review --collect ${submittedJobId}`, collectCtx);

    const report = JSON.parse(fs.readFileSync(path.join(repo, "tribune-review-session-batch-2.json"), "utf-8"));
    expect(report).toHaveLength(1);
    expect(report[0]).toMatchObject({ toolCallId: "tb2", misrepresentation: false, appellateModel: "anthropic/claude-opus-5-5" });
  });

  it("/tribune review --collect with no job-id auto-selects the one uncollected manifest for this cwd", async () => {
    const { toolCall, toolResult, tribune, events } = installExtension();
    const repo = path.join(tmpDir, "repo");
    fs.mkdirSync(repo);
    await setUpJudgedSession(repo, "session-batch-3", toolCall, toolResult, "tb3");

    events.on("pi-gear:batch:capabilities", (data) => {
      (data as { reply: (r: unknown) => void }).reply({ protocols: [1], surfaces: [], maxItemsPerJob: 100 });
    });
    events.on("pi-gear:batch:submit", (data) => {
      (data as { reply: (r: unknown) => void }).reply({ ok: true, jobId: "bg-auto-1", providerJobId: "batch_01", surface: "anthropic-batch", wireMechanism: "batch", itemCount: 1 });
    });
    await tribune("review --batch", fakeContext(repo, "session-batch-3"));

    events.on("pi-gear:batch:collect", (data) => {
      (data as { reply: (r: unknown) => void }).reply({
        ok: true,
        status: "completed",
        modelRef: "anthropic/claude-opus-5-5",
        wireMechanism: "batch",
        submittedAt: Date.now(),
        items: [{ customId: "tb3", ok: true, text: '```json\n{"assessment":"fine","misrepresentation":false,"precedentProposal":null}\n```' }],
      });
    });

    await tribune("review --collect", fakeContext(repo, "session-batch-3")); // no job-id -- must auto-select

    expect(fs.existsSync(path.join(repo, "tribune-review-session-batch-3.json"))).toBe(true);
  });

  it("the pi-gear:batch:completed doorbell prints a heads-up without touching the LLM's own context (console.log, never pi.sendMessage)", () => {
    const { events } = installExtension();
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    events.emit("pi-gear:batch:completed", {
      protocol: 1,
      jobId: "bg-doorbell-1",
      providerJobId: "batch_01",
      consumer: "pi-tribune",
      cwd: "/repo",
      modelRef: "anthropic/claude-opus-5-5",
      surface: "anthropic-batch",
      wireMechanism: "batch",
      itemCount: 3,
      succeededCount: 3,
      failedCount: 0,
      completedAt: Date.now(),
    });

    expect(logSpy).toHaveBeenCalled();
    expect(logSpy.mock.calls[0]?.[0]).toContain("bg-doorbell-1");
    logSpy.mockRestore();
  });

  it("the pi-gear:batch:completed doorbell ignores an event for a different consumer", () => {
    const { events } = installExtension();
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    events.emit("pi-gear:batch:completed", { protocol: 1, consumer: "pi-gear-cli", jobId: "bg-not-mine" });

    expect(logSpy).not.toHaveBeenCalled();
    logSpy.mockRestore();
  });
});
