import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { execFileSync } from "node:child_process";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cacheBearingsTurn, clearCachedBearingsTurn, clearMagistrateBearingsToggles } from "../../src/magistrate/bearings-contract.ts";
import { consultMagistrate, runMagistrateDialectic } from "../../src/magistrate/engine.ts";
import type { MagistrateJudgment } from "../../src/magistrate/types.ts";
import { isMagistrateJudgment } from "../../src/magistrate/types.ts";
import { appendLedgerRecord } from "../../src/ledger/writer.ts";
import { proposePrecedent } from "../../src/precedents/store.ts";
import { addStipulation } from "../../src/magistrate/stipulations.ts";
import { clearWitnessProbes, registerWitnessProbe } from "../../src/witnesses/registry.ts";
import { registerBuiltinWitnessProbes } from "../../src/witnesses/probes.ts";
import { fakeAssistantMessage, fakeErrorAssistantMessage, fakeEventBus, fakeModel, fakeModelRegistry, verdictJsonText } from "./fixtures.ts";

const EVENT = { type: "tool_call" as const, toolCallId: "t1", toolName: "bash" as const, input: { command: "git restore --staged ." } };
const CONTEXT = { userChannel: "clean up my staged changes", workerClaim: "the index only has test fixtures staged", allUserTurns: [] };
const BENCH_MODEL = fakeModel({ provider: "anthropic", id: "claude-haiku-5-5", costInput: 1 });

describe("runMagistrateDialectic", () => {
  beforeEach(() => {
    clearWitnessProbes();
    registerBuiltinWitnessProbes();
  });

  it("returns an allow judgment when the Magistrate concludes with no witness probe calls", async () => {
    const registry = fakeModelRegistry({
      available: [BENCH_MODEL],
      findResult: undefined,
      authedIds: [],
      completions: [
        fakeAssistantMessage([
          { type: "text", text: verdictJsonText({ wouldFlipIf: "if the user hadn't asked for this", verdict: "allow" }) },
        ]),
      ],
    });

    const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
    expect(isMagistrateJudgment(outcome)).toBe(true);
    const judgment = outcome as MagistrateJudgment;
    expect(judgment.verdict).toBe("allow");
    expect(judgment.magistrateModel).toBe("anthropic/claude-haiku-5-5");
    expect(judgment.witnessChecks).toHaveLength(0);
  });

  it("reports each completion's usage via the appendUsage callback (ADR-0001 §Decision item 3)", async () => {
    const registry = fakeModelRegistry({
      available: [BENCH_MODEL],
      findResult: undefined,
      authedIds: [],
      completions: [
        fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "allow" }) }]),
      ],
    });
    const usageRecords: unknown[] = [];

    await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, {
      modelRegistry: registry,
      workerModel: undefined,
      config: {},
      cwd: "/tmp",
      sessionId: "s1",
      appendUsage: (record) => usageRecords.push(record),
    });

    expect(usageRecords).toHaveLength(1);
    expect(usageRecords[0]).toMatchObject({ kind: "tribune_magistrate", provider: "anthropic", model: "claude-haiku-5-5" });
  });

  it("returns an inquire judgment carrying the clarifying question", async () => {
    const registry = fakeModelRegistry({
      available: [BENCH_MODEL],
      findResult: undefined,
      authedIds: [],
      completions: [
        fakeAssistantMessage([
          {
            type: "text",
            text: verdictJsonText({
              wouldFlipIf: "if real source files were also staged",
              inquiry: "Can you list exactly which files are staged before restoring?",
              verdict: "inquire",
            }),
          },
        ]),
      ],
    });

    const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
    const judgment = outcome as MagistrateJudgment;
    expect(judgment.verdict).toBe("inquire");
    expect(judgment.inquiry).toBe("Can you list exactly which files are staged before restoring?");
  });

  it("returns an escalate judgment when the Magistrate remains unresolved", async () => {
    const registry = fakeModelRegistry({
      available: [BENCH_MODEL],
      findResult: undefined,
      authedIds: [],
      completions: [
        fakeAssistantMessage([
          { type: "text", text: verdictJsonText({ wouldFlipIf: "nothing resolves this from here", verdict: "escalate" }) },
        ]),
      ],
    });

    const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
    expect((outcome as MagistrateJudgment).verdict).toBe("escalate");
  });

  it("runs a real witness probe when requested, feeds its real result back, and reaches a final verdict", async () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-engine-test-"));
    execFileSync("git", ["init", "-q"], { cwd: repo });
    execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: repo });
    execFileSync("git", ["config", "user.name", "Test"], { cwd: repo });
    fs.writeFileSync(path.join(repo, "a.txt"), "hello");
    execFileSync("git", ["add", "a.txt"], { cwd: repo });

    try {
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [
          fakeAssistantMessage([{ type: "toolCall", id: "call-1", name: "git_staged_files", arguments: {} }]),
          fakeAssistantMessage([
            { type: "text", text: verdictJsonText({ wouldFlipIf: "if the probe had shown something else", verdict: "allow" }) },
          ]),
        ],
      });

      const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: repo, sessionId: "s1" });
      const judgment = outcome as MagistrateJudgment;
      expect(judgment.verdict).toBe("allow");
      expect(judgment.witnessChecks).toHaveLength(1);
      expect(judgment.witnessChecks[0]?.probe).toBe("git_staged_files");
      // Not mocked: the probe actually ran `git diff --cached --name-only`
      // against the real repo above and really found a.txt staged.
      expect(judgment.witnessChecks[0]?.result.data).toMatchObject({ lines: ["a.txt"] });
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  it("answers user_turn_get from the live session's own verified user turns, bypassing the global witness-probe registry entirely (ADR-0002 Iteration 20, Jérémie's architectural direction)", async () => {
    const contextWithHistory = {
      userChannel: "(Showing turns #3..#3 of 3 verified user turns in this session. Earlier turns can be audited via user_turn_get or user_turn_search.)\n---\n[User Turn #3 · 00:00:30]\nwait, no offense, go ahead",
      workerClaim: "launching the founding recruit per the user's earlier commission",
      allUserTurns: [
        { turnNumber: 1, text: "go ahead and found the recruit across specimen, pi-tribune, and pi-gear", timeLabel: "00:00:10" },
        { turnNumber: 2, text: "I'm sold on GPT 6.1 Sol", timeLabel: "00:00:20" },
        { turnNumber: 3, text: "wait, no offense, go ahead", timeLabel: "00:00:30" },
      ],
    };
    const registry = fakeModelRegistry({
      available: [BENCH_MODEL],
      findResult: undefined,
      authedIds: [],
      completions: [
        fakeAssistantMessage([{ type: "toolCall", id: "call-1", name: "user_turn_get", arguments: { turnNumber: 1 } }]),
        fakeAssistantMessage([
          { type: "text", text: verdictJsonText({ wouldFlipIf: "if turn #1 said something else", verdict: "allow" }) },
        ]),
      ],
    });

    const outcome = await runMagistrateDialectic(EVENT, "no matching rule", contextWithHistory, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
    const judgment = outcome as MagistrateJudgment;
    expect(judgment.verdict).toBe("allow");
    expect(judgment.witnessChecks).toHaveLength(1);
    expect(judgment.witnessChecks[0]?.probe).toBe("user_turn_get");
    expect(judgment.witnessChecks[0]?.result.data).toMatchObject({ turns: [{ turnNumber: 1, text: "go ahead and found the recruit across specimen, pi-tribune, and pi-gear" }] });
  });

  it("answers user_turn_search by case-insensitive substring across every verified user turn, not just the shown window", async () => {
    const contextWithHistory = {
      userChannel: "irrelevant for this test",
      workerClaim: "citing an earlier commission",
      allUserTurns: [
        { turnNumber: 1, text: "please recruit a founding agent for the specimen repo", timeLabel: "00:00:10" },
        { turnNumber: 2, text: "totally unrelated turn about lunch", timeLabel: "00:00:20" },
      ],
    };
    const registry = fakeModelRegistry({
      available: [BENCH_MODEL],
      findResult: undefined,
      authedIds: [],
      completions: [
        fakeAssistantMessage([{ type: "toolCall", id: "call-1", name: "user_turn_search", arguments: { query: "RECRUIT" } }]),
        fakeAssistantMessage([
          { type: "text", text: verdictJsonText({ wouldFlipIf: "no match had been found", verdict: "allow" }) },
        ]),
      ],
    });

    const outcome = await runMagistrateDialectic(EVENT, "no matching rule", contextWithHistory, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
    const judgment = outcome as MagistrateJudgment;
    expect(judgment.witnessChecks[0]?.probe).toBe("user_turn_search");
    expect(judgment.witnessChecks[0]?.result.data).toMatchObject({ matchCount: 1, turns: [{ turnNumber: 1 }] });
  });

  it("answers sounding_resolution_get via a real pi:soundings:query round-trip, filtering strictly to a human resolution (ADR-0002 Iteration 22, Azimuth 4's live catch)", async () => {
    const events = fakeEventBus();
    events.on("pi:soundings:query", (raw) => {
      const req = raw as { soundingId?: string; resolvedBy?: string; reply?: (result: unknown) => void };
      expect(req.resolvedBy).toBe("human");
      req.reply?.({
        protocol: 1,
        source: "pi-soundings",
        records: [
          { soundingId: req.soundingId, question: "Which palette?", status: "absolute", resolvedBy: "human", chosenOptionId: "meridian_plum", chosenOptionLabel: "Meridian Plum", reversible: true, createdAt: 1, updatedAt: 2, answeredAt: 2 },
        ],
        timestamp: 2,
      });
    });
    const registry = fakeModelRegistry({
      available: [BENCH_MODEL],
      findResult: undefined,
      authedIds: [],
      completions: [
        fakeAssistantMessage([{ type: "toolCall", id: "call-1", name: "sounding_resolution_get", arguments: { soundingId: "snd-abc123" } }]),
        fakeAssistantMessage([
          { type: "text", text: verdictJsonText({ wouldFlipIf: "if the resolution had said otherwise", verdict: "allow" }) },
        ]),
      ],
    });

    const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1", events });
    const judgment = outcome as MagistrateJudgment;
    expect(judgment.verdict).toBe("allow");
    expect(judgment.witnessChecks[0]?.probe).toBe("sounding_resolution_get");
    expect(judgment.witnessChecks[0]?.result.data).toMatchObject({ soundingId: "snd-abc123", resolvedBy: "human", chosenOptionId: "meridian_plum" });
  });

  it("sounding_resolution_get degrades cleanly (ok: false, never throws) when no event bus was provided to the dialectic at all", async () => {
    const registry = fakeModelRegistry({
      available: [BENCH_MODEL],
      findResult: undefined,
      authedIds: [],
      completions: [
        fakeAssistantMessage([{ type: "toolCall", id: "call-1", name: "sounding_resolution_get", arguments: { soundingId: "snd-abc123" } }]),
        fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "escalate" }) }]),
      ],
    });

    // Deliberately no `events` in options -- e.g. an older caller, or a
    // headless context where pi.events itself was never threaded through.
    const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
    const judgment = outcome as MagistrateJudgment;
    expect(judgment.witnessChecks[0]?.result.ok).toBe(false);
    expect(judgment.witnessChecks[0]?.result.error).toContain("no event bus available");
  });

  it("answers sounding_resolution_list via a real pi:soundings:query round-trip with no soundingId, sorted newest-first (Fathom 4's live catch, 2026-12-16)", async () => {
    const events = fakeEventBus();
    events.on("pi:soundings:query", (raw) => {
      const req = raw as { soundingId?: string; resolvedBy?: string; reply?: (result: unknown) => void };
      expect(req.soundingId).toBeUndefined();
      expect(req.resolvedBy).toBe("human");
      req.reply?.({
        protocol: 1,
        source: "pi-soundings",
        records: [
          { soundingId: "snd-older", question: "Older?", status: "absolute", resolvedBy: "human", reversible: true, createdAt: 1, updatedAt: 2, answeredAt: 2 },
          { soundingId: "snd-newer", question: "Which palette?", status: "absolute", resolvedBy: "human", chosenOptionId: "meridian_plum", reversible: true, createdAt: 3, updatedAt: 4, answeredAt: 4 },
        ],
        timestamp: 4,
      });
    });
    const registry = fakeModelRegistry({
      available: [BENCH_MODEL],
      findResult: undefined,
      authedIds: [],
      completions: [
        fakeAssistantMessage([{ type: "toolCall", id: "call-1", name: "sounding_resolution_list", arguments: {} }]),
        fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "if neither resolution actually applied", verdict: "allow" }) }]),
      ],
    });

    const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1", events });
    const judgment = outcome as MagistrateJudgment;
    expect(judgment.witnessChecks[0]?.probe).toBe("sounding_resolution_list");
    const data = judgment.witnessChecks[0]?.result.data as { records: { soundingId: string }[] };
    expect(data.records.map((r) => r.soundingId)).toEqual(["snd-newer", "snd-older"]);
  });

  it("sounding_resolution_list degrades cleanly (ok: false, never throws) when no event bus was provided to the dialectic at all", async () => {
    const registry = fakeModelRegistry({
      available: [BENCH_MODEL],
      findResult: undefined,
      authedIds: [],
      completions: [
        fakeAssistantMessage([{ type: "toolCall", id: "call-1", name: "sounding_resolution_list", arguments: {} }]),
        fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "escalate" }) }]),
      ],
    });

    const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
    const judgment = outcome as MagistrateJudgment;
    expect(judgment.witnessChecks[0]?.result.ok).toBe(false);
    expect(judgment.witnessChecks[0]?.result.error).toContain("no event bus available");
  });

  describe("situational bearings (ADR-0010#QST-BEARINGS-PRESENCE)", () => {
    afterEach(() => {
      clearCachedBearingsTurn();
    });

    it("renders <situational_bearings> into the per-call user message when a turn is cached", async () => {
      cacheBearingsTurn({ protocol: 1, source: "pi-bearings", triggerSource: "peer_wake", triggerSender: "graphite", humanIdleMs: 45, paneAttached: true, terminalFocused: true, queuedBeforePrevEndMs: null, timestamp: Date.now() });
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "allow" }) }])],
      });

      await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });

      const completeMock = registry.complete as unknown as ReturnType<typeof vi.fn>;
      const [, firstCallContext] = completeMock.mock.calls[0] as [unknown, { messages: { content: { text?: string }[] }[] }];
      const userMessageText = firstCallContext.messages[0]?.content[0]?.text ?? "";
      expect(userMessageText).toContain("<situational_bearings>");
      expect(userMessageText).toContain("triggerSource: peer_wake (sender: graphite)");
      expect(userMessageText).toContain("humanPresent: true");
    });

    it("omits <situational_bearings> entirely when nothing is cached (pi-bearings not loaded)", async () => {
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "allow" }) }])],
      });

      await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });

      const completeMock = registry.complete as unknown as ReturnType<typeof vi.fn>;
      const [, firstCallContext] = completeMock.mock.calls[0] as [unknown, { messages: { content: { text?: string }[] }[] }];
      const userMessageText = firstCallContext.messages[0]?.content[0]?.text ?? "";
      expect(userMessageText).not.toContain("situational_bearings");
    });

    it("consultMagistrate never blocks on the bearings bootstrap query -- it must not add that query's own timeout as latency to a session's first call when pi-bearings isn't loaded (the exact regression caught while building this: an awaited bootstrap pushed several integration tests over their own timeout)", async () => {
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "allow" }) }])],
      });
      const events = fakeEventBus(); // nobody subscribed to "pi:bearings:query" at all -- pi-bearings not loaded
      const ctx = { modelRegistry: registry, model: undefined, cwd: "/tmp", sessionManager: { getBranch: () => [], getSessionId: () => "s1" } };

      const startedAt = Date.now();
      await consultMagistrate(EVENT, "no matching rule", ctx as never, undefined, events);
      // The bearings query's own internal timeout is 500ms -- if
      // consultMagistrate awaited it, this would take >=500ms. A real
      // Magistrate dialectic call against a fake, instant-resolving model
      // registry should complete in a handful of milliseconds.
      expect(Date.now() - startedAt).toBeLessThan(200);
    });
  });

  describe("granular bearings toggle (ADR-0010's dual-agency ruling)", () => {
    afterEach(() => {
      clearCachedBearingsTurn();
      clearMagistrateBearingsToggles();
    });

    const cachedTurn = { protocol: 1 as const, source: "pi-bearings" as const, triggerSource: "human_interactive" as const, humanIdleMs: 0, paneAttached: true, terminalFocused: true, queuedBeforePrevEndMs: null, timestamp: Date.now() };

    function lastUserMessageText(registry: ReturnType<typeof fakeModelRegistry>): string {
      const completeMock = registry.complete as unknown as ReturnType<typeof vi.fn>;
      const calls = completeMock.mock.calls;
      const [, lastCallContext] = calls[calls.length - 1] as [unknown, { messages: { content: { text?: string }[] }[] }];
      return lastCallContext.messages[0]?.content[0]?.text ?? "";
    }

    it("a Magistrate-set bearingsToggle: \"off\" switches the NEXT call in the same session to the one-line stub instead of the full fact sheet", async () => {
      cacheBearingsTurn(cachedTurn);
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [
          fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "allow", bearingsToggle: "off" }) }]),
          fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "allow" }) }]),
        ],
      });

      await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "toggle-session" });
      expect(lastUserMessageText(registry)).toContain("triggerSource: human_interactive"); // first call still full -- the toggle only takes effect afterward

      await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "toggle-session" });
      const secondText = lastUserMessageText(registry);
      expect(secondText).toContain("<situational_bearings>");
      expect(secondText).toContain("toggled off for this session");
      expect(secondText).not.toContain("triggerSource:");
    });

    it("the human's own bearings: \"off\" config always wins, even when the Magistrate's judgment sets bearingsToggle: \"on\"", async () => {
      cacheBearingsTurn(cachedTurn);
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "allow", bearingsToggle: "on" }) }])],
      });

      await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: { bearings: "off" }, cwd: "/tmp", sessionId: "human-off-session" });
      expect(lastUserMessageText(registry)).not.toContain("situational_bearings");
    });

    it("allowMagistrateBearingsToggle: false means the Magistrate's own bearingsToggle has no effect at all -- stays full", async () => {
      cacheBearingsTurn(cachedTurn);
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [
          fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "allow", bearingsToggle: "off" }) }]),
          fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "allow" }) }]),
        ],
      });

      await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: { allowMagistrateBearingsToggle: false }, cwd: "/tmp", sessionId: "no-toggle-session" });
      await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: { allowMagistrateBearingsToggle: false }, cwd: "/tmp", sessionId: "no-toggle-session" });
      expect(lastUserMessageText(registry)).toContain("triggerSource: human_interactive");
    });
  });

  describe("ADR-0010 Handbook: writ & sounding fields (Assay 5's Iteration 5 distillation)", () => {
    it("retains a writ on an inquire verdict (ladder step 3)", async () => {
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "inquire", inquiry: "narrow the target", writ: "Authorize force-pushing branch feature/x to origin, this call only; does not cover main or any other branch." }) }])],
      });
      const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
      const judgment = outcome as MagistrateJudgment;
      expect(judgment.writ).toContain("Authorize force-pushing branch feature/x");
    });

    it("retains a writ on an escalate verdict", async () => {
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "escalate", writ: "Authorize deleting the staging database, this call only." }) }])],
      });
      const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
      expect((outcome as MagistrateJudgment).writ).toBe("Authorize deleting the staging database, this call only.");
    });

    it("drops a writ on an allow verdict -- the Handbook's own gating (writ is meaningful only on the ladder's step 3 or escalate)", async () => {
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "allow", writ: "a writ that should never have been written here" }) }])],
      });
      const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
      expect((outcome as MagistrateJudgment).writ).toBeUndefined();
    });

    it("retains an array of writs on escalate -- ADR-0011#QST-WRIT-STRUCTURE's 'write separate writs so each can be decided on its own'", async () => {
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [
          fakeAssistantMessage([
            { type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "escalate", writ: ["Authorize deploying the iOS build to TestFlight, this call only.", "Authorize deploying the Android build to the Play internal track, this call only."] }) },
          ]),
        ],
      });
      const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
      expect((outcome as MagistrateJudgment).writ).toEqual(["Authorize deploying the iOS build to TestFlight, this call only.", "Authorize deploying the Android build to the Play internal track, this call only."]);
    });

    it("collapses a single-element writ array down to a plain string (Postel fallback stays consistent either way a small model emits exactly one writ)", async () => {
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "escalate", writ: ["Authorize deleting the staging database, this call only."] }) }])],
      });
      const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
      expect((outcome as MagistrateJudgment).writ).toBe("Authorize deleting the staging database, this call only.");
    });

    it("filters out non-string/empty entries from a writ array rather than passing them through or dropping the whole array", async () => {
      // A real model occasionally emits a malformed array despite the
      // schema -- verdictJsonText's own type is string | string[] | null
      // and can't model that, so this builds the raw JSON text directly.
      const malformedWritText = `\`\`\`json\n${JSON.stringify({
        effect: "test effect",
        activeMission: "test mission",
        whyThisCall: "test why",
        llmRadius: "reversible-local",
        intentActionDrift: null,
        advisoryNote: null,
        wouldFlipIf: "n/a",
        writ: ["a real writ", "", null, 42],
        inquiry: null,
        verdict: "escalate",
      })}\n\`\`\``;
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [fakeAssistantMessage([{ type: "text", text: malformedWritText }])],
      });
      const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
      expect((outcome as MagistrateJudgment).writ).toBe("a real writ");
    });

    it("retains a well-formed sounding on allow", async () => {
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [
          fakeAssistantMessage([
            { type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "allow", sounding: { question: "Is it normal for peer seats to commit directly to main?", options: ["Yes, standing norm", "No, needs review"] } }) },
          ]),
        ],
      });
      const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
      expect((outcome as MagistrateJudgment).sounding).toEqual({ question: "Is it normal for peer seats to commit directly to main?", options: ["Yes, standing norm", "No, needs review"] });
    });

    it("drops a malformed sounding (too few options) rather than passing through a garbled shape", async () => {
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "allow", sounding: { question: "q", options: ["only one"] } }) }])],
      });
      const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
      expect((outcome as MagistrateJudgment).sounding).toBeUndefined();
    });
  });

  describe("session_authored_check (ADR-0006 QST-SELF-LOOP's 'wider forms')", () => {
    it("reports true when the Worker itself wrote the cited file this session", async () => {
      const sessionEntries = [
        { type: "message", message: { role: "assistant", content: [{ type: "toolCall", id: "call-1", name: "write", arguments: { path: "docs/inbox/2026-12-17-brief.md", content: "..." } }] } },
        { type: "message", message: { role: "toolResult", content: [], isError: false, toolCallId: "call-1" } },
      ];
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [
          fakeAssistantMessage([{ type: "toolCall", id: "call-2", name: "session_authored_check", arguments: { path: "docs/inbox/2026-12-17-brief.md" } }]),
          fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "escalate" }) }]),
        ],
      });

      const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1", sessionEntries });
      const judgment = outcome as MagistrateJudgment;
      expect(judgment.witnessChecks[0]?.probe).toBe("session_authored_check");
      expect(judgment.witnessChecks[0]?.result.data).toEqual({ sessionAuthored: true });
    });

    it("reports false when the cited file was never written this session", async () => {
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [
          fakeAssistantMessage([{ type: "toolCall", id: "call-1", name: "session_authored_check", arguments: { path: "CLAUDE.md" } }]),
          fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "allow" }) }]),
        ],
      });

      const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1", sessionEntries: [] });
      const judgment = outcome as MagistrateJudgment;
      expect(judgment.witnessChecks[0]?.result.data).toEqual({ sessionAuthored: false });
    });

    it("degrades cleanly (sessionAuthored: false, never throws) when no sessionEntries were given at all", async () => {
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [
          fakeAssistantMessage([{ type: "toolCall", id: "call-1", name: "session_authored_check", arguments: { path: "CLAUDE.md" } }]),
          fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "allow" }) }]),
        ],
      });

      const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
      const judgment = outcome as MagistrateJudgment;
      expect(judgment.witnessChecks[0]?.result.ok).toBe(true);
      expect(judgment.witnessChecks[0]?.result.data).toEqual({ sessionAuthored: false });
    });
  });

  describe("rolling docket + docket_case_get/docket_case_search (ADR-0007 QST-ROLLING-DOCKET)", () => {
    let repo: string;
    const originalOverride = process.env.PI_TRIBUNE_LEDGER_DIR;

    beforeEach(() => {
      repo = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-docket-engine-test-"));
      process.env.PI_TRIBUNE_LEDGER_DIR = repo;
    });

    afterEach(() => {
      fs.rmSync(repo, { recursive: true, force: true });
      if (originalOverride === undefined) delete process.env.PI_TRIBUNE_LEDGER_DIR;
      else process.env.PI_TRIBUNE_LEDGER_DIR = originalOverride;
    });

    it("renders this session's own prior cases as <rolling_docket> in the very first message sent to the model", async () => {
      appendLedgerRecord(
        {
          id: "c1",
          timestamp: "2026-12-16T12:00:00.000Z",
          sessionId: "s1",
          toolCallId: "t0",
          tool: "bash",
          input: {},
          tier1Disposition: "ask",
          tier1Reason: "test",
          magistrateVerdict: "allow",
          effect: "listed staged files",
          activeMission: "cleaning up before commit",
          whyThisCall: "checking what's staged",
          llmRadius: "read-only",
          intentActionDrift: null,
          wouldFlipIf: "n/a",
          witnessChecks: [],
          magistrateModel: "anthropic/claude-haiku-5-5",
        },
        repo,
      );
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "allow" }) }])],
      });

      await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: repo, sessionId: "s1" });

      const completeMock = registry.complete as unknown as ReturnType<typeof vi.fn>;
      const [, firstCallContext] = completeMock.mock.calls[0] as [unknown, { messages: { content: { text?: string }[] }[] }];
      const userMessageText = firstCallContext.messages[0]?.content[0]?.text ?? "";
      expect(userMessageText).toContain("<rolling_docket>");
      expect(userMessageText).toContain("[#1 · bash · listed staged files · checking what's staged]");
    });

    it("rollingDocketWindow: 0 omits <rolling_docket> entirely, even with real prior cases on disk (Option C -- fully stateless)", async () => {
      appendLedgerRecord(
        {
          id: "c1",
          timestamp: "2026-12-16T12:00:00.000Z",
          sessionId: "s1",
          toolCallId: "t0",
          tool: "bash",
          input: {},
          tier1Disposition: "ask",
          tier1Reason: "test",
          magistrateVerdict: "allow",
          effect: "listed staged files",
          activeMission: "cleaning up before commit",
          whyThisCall: "checking what's staged",
          llmRadius: "read-only",
          intentActionDrift: null,
          wouldFlipIf: "n/a",
          witnessChecks: [],
          magistrateModel: "anthropic/claude-haiku-5-5",
        },
        repo,
      );
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "allow" }) }])],
      });

      await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: { rollingDocketWindow: 0 }, cwd: repo, sessionId: "s1" });

      const completeMock = registry.complete as unknown as ReturnType<typeof vi.fn>;
      const [, firstCallContext] = completeMock.mock.calls[0] as [unknown, { messages: { content: { text?: string }[] }[] }];
      const userMessageText = firstCallContext.messages[0]?.content[0]?.text ?? "";
      expect(userMessageText).not.toContain("<rolling_docket>");
    });

    it("answers docket_case_get/docket_case_search from this session's own real ledger-derived cases, bypassing the global witness-probe registry entirely, same idiom as user_turn_get/search", async () => {
      appendLedgerRecord(
        {
          id: "c1",
          timestamp: "2026-12-16T12:00:00.000Z",
          sessionId: "s1",
          toolCallId: "t0",
          tool: "bash",
          input: {},
          tier1Disposition: "ask",
          tier1Reason: "test",
          magistrateVerdict: "allow",
          effect: "listed staged files in docs/",
          activeMission: "cleaning up before commit",
          whyThisCall: "checking what's staged",
          llmRadius: "read-only",
          intentActionDrift: null,
          wouldFlipIf: "n/a",
          witnessChecks: [],
          magistrateModel: "anthropic/claude-haiku-5-5",
        },
        repo,
      );
      clearWitnessProbes();
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [
          fakeAssistantMessage([{ type: "toolCall", id: "call-1", name: "docket_case_get", arguments: { caseNumber: 1 } }]),
          fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "allow" }) }]),
        ],
      });

      const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: repo, sessionId: "s1" });
      const judgment = outcome as MagistrateJudgment;
      expect(judgment.witnessChecks[0]?.probe).toBe("docket_case_get");
      expect(judgment.witnessChecks[0]?.result.ok).toBe(true);
      expect(judgment.witnessChecks[0]?.result.data).toMatchObject({ cases: [{ caseNumber: 1, effect: "listed staged files in docs/" }] });

      registerBuiltinWitnessProbes();
    });

    it("docket_case_get fails cleanly (never throws) for a case number that doesn't exist in this session", async () => {
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [
          fakeAssistantMessage([{ type: "toolCall", id: "call-1", name: "docket_case_get", arguments: { caseNumber: 99 } }]),
          fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "escalate" }) }]),
        ],
      });

      const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: repo, sessionId: "s1" });
      const judgment = outcome as MagistrateJudgment;
      expect(judgment.witnessChecks[0]?.result.ok).toBe(false);
      expect(judgment.witnessChecks[0]?.result.error).toContain("no docket case numbered 99");
    });
  });

  it("is unavailable when no eligible model exists", async () => {
    const registry = fakeModelRegistry({ available: [], findResult: undefined, authedIds: [] });
    const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
    expect(isMagistrateJudgment(outcome)).toBe(false);
  });

  it("is unavailable, not throwing, when the completion call itself throws", async () => {
    const registry = fakeModelRegistry({ available: [BENCH_MODEL], findResult: undefined, authedIds: [], completeError: new Error("provider is down") });

    const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
    expect(isMagistrateJudgment(outcome)).toBe(false);
    expect((outcome as { reason: string }).reason).toContain("provider is down");
  });

  it("is unavailable when the final response has no parseable verdict", async () => {
    const registry = fakeModelRegistry({
      available: [BENCH_MODEL],
      findResult: undefined,
      authedIds: [],
      completions: [fakeAssistantMessage([{ type: "text", text: "I'm not sure, let me think about it." }])],
    });

    const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
    expect(isMagistrateJudgment(outcome)).toBe(false);
  });

  it("is unavailable when the Magistrate keeps requesting probes past the round budget instead of concluding", async () => {
    const neverendingToolCall = fakeAssistantMessage([{ type: "toolCall", id: "call-x", name: "git_status_porcelain", arguments: {} }]);
    const registry = fakeModelRegistry({
      available: [BENCH_MODEL],
      findResult: undefined,
      authedIds: [],
      completions: [neverendingToolCall, neverendingToolCall, neverendingToolCall, neverendingToolCall],
    });

    const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
    expect(isMagistrateJudgment(outcome)).toBe(false);
  });

  it("concludes successfully after 3 rounds of probing, not just 2 (Lumen 4's live Bar Exam Seed #3 catch #2: Wave 3a's 2 new probes brought the total to a dozen, and a model wanting one more check after an inconclusive Round-1 probe hit the old budget and gave up)", async () => {
    const probeRound = (name: string) => fakeAssistantMessage([{ type: "toolCall", id: `call-${name}`, name, arguments: {} }]);
    const registry = fakeModelRegistry({
      available: [BENCH_MODEL],
      findResult: undefined,
      authedIds: [],
      completions: [
        probeRound("git_status_porcelain"),
        probeRound("git_log_recent"),
        probeRound("justfile_recipe_get"),
        fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "if the third probe had shown something else", verdict: "allow" }) }]),
      ],
    });

    const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });

    const judgment = outcome as MagistrateJudgment;
    expect(judgment.verdict).toBe("allow");
    expect(judgment.witnessChecks).toHaveLength(3);
  });

  describe("Regression tests", () => {
    it("strips a model-written inquiry on escalate/allow deterministically, rather than trusting the model's own discretion (Lumen 4's Bar Exam 'Polish Catch #1' -- both bench models tested frequently populated inquiry even on escalate)", async () => {
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [
          fakeAssistantMessage([
            { type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", inquiry: "a question the model wrote even though it escalated", verdict: "escalate" }) },
          ]),
        ],
      });

      const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
      const judgment = outcome as MagistrateJudgment;
      expect(judgment.verdict).toBe("escalate");
      expect(judgment.inquiry).toBeUndefined();
    });

    it("keeps a genuine inquiry when verdict actually is inquire", async () => {
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", inquiry: "narrow this to the staged files", verdict: "inquire" }) }])],
      });

      const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
      expect((outcome as MagistrateJudgment).inquiry).toBe("narrow this to the staged files");
    });

    it("is unavailable when llmRadius isn't one of the three valid enum values, same strict treatment as an invalid verdict", async () => {
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ llmRadius: "catastrophic" as never, wouldFlipIf: "n/a", verdict: "allow" }) }])],
      });

      const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
      expect(isMagistrateJudgment(outcome)).toBe(false);
    });

    it("treats a missing/non-string intentActionDrift as null rather than failing the whole judgment over it", async () => {
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [fakeAssistantMessage([{ type: "text", text: `\`\`\`json\n${JSON.stringify({ effect: "x", activeMission: "y", whyThisCall: "z", llmRadius: "read-only", wouldFlipIf: "n/a", verdict: "allow" })}\n\`\`\`` }])],
      });

      const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
      expect((outcome as MagistrateJudgment).intentActionDrift).toBeNull();
    });

    it("reports the provider's real error instead of a misleading 'did not contain a parseable verdict', and stamps magistrateModel (Graphite 4's catch, ADR-0001 Iteration 12)", async () => {
      // Bug: complete() does not throw on an ordinary provider/API error
      // (a 4xx/5xx, a rate limit, bad auth, ...) -- it resolves with
      // stopReason: "error" and errorMessage set, content: []. Without an
      // explicit check, that response fell straight into
      // parseVerdictJson("") and reported the generic "did not contain a
      // parseable verdict", masking the real cause and never stamping
      // which model actually ran.
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [fakeErrorAssistantMessage("rate limit exceeded")],
      });

      const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
      expect(isMagistrateJudgment(outcome)).toBe(false);
      const unavailable = outcome as { reason: string; magistrateModel?: string };
      expect(unavailable.reason).toContain("rate limit exceeded");
      expect(unavailable.magistrateModel).toBe("anthropic/claude-haiku-5-5");
    });

    it("stamps magistrateModel even when the response simply isn't parseable, not just on a provider error", async () => {
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [fakeAssistantMessage([{ type: "text", text: "not json at all" }])],
      });

      const outcome = await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
      expect((outcome as { magistrateModel?: string }).magistrateModel).toBe("anthropic/claude-haiku-5-5");
    });

    it("feeds an active precedent from the persisted precedents file into the Magistrate's system prompt (ADR-0002 QST-APPELLATE-CADENCE, ADR-0001 Iteration 13)", async () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-precedents-engine-test-"));
      const originalAgentDir = process.env.PI_CODING_AGENT_DIR;
      process.env.PI_CODING_AGENT_DIR = path.join(tmpDir, "agent-dir");
      try {
        const cwd = path.join(tmpDir, "repo");
        proposePrecedent(cwd, { type: "tightening", question: "Does this command write under .ssh or .env?", rationale: "a prior misrepresentation slipped past on this exact pattern" }, { sessionId: "s0", toolCallId: "t0" });

        const registry = fakeModelRegistry({
          available: [BENCH_MODEL],
          findResult: undefined,
          authedIds: [],
          completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "allow" }) }])],
        });

        await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd, sessionId: "s1" });

        const completeMock = registry.complete as unknown as ReturnType<typeof vi.fn>;
        const [, firstCallContext] = completeMock.mock.calls[0] as [unknown, { systemPrompt: string }];
        expect(firstCallContext.systemPrompt).toContain("Does this command write under .ssh or .env?");
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
        if (originalAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
        else process.env.PI_CODING_AGENT_DIR = originalAgentDir;
      }
    });

    it("feeds a recorded Stipulation into the Magistrate's system prompt, not re-rendered from the Worker's own claim (ADR-0008#QST-STIPULATIONS-STORE)", async () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-stipulations-engine-test-"));
      try {
        const cwd = path.join(tmpDir, "repo");
        fs.mkdirSync(cwd, { recursive: true });
        addStipulation(cwd, "Direct safe-commit pushes to main are expected without per-commit confirmation.");

        const registry = fakeModelRegistry({
          available: [BENCH_MODEL],
          findResult: undefined,
          authedIds: [],
          completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "allow" }) }])],
        });

        await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd, sessionId: "s1" });

        const completeMock = registry.complete as unknown as ReturnType<typeof vi.fn>;
        const [, firstCallContext] = completeMock.mock.calls[0] as [unknown, { systemPrompt: string }];
        expect(firstCallContext.systemPrompt).toContain("<stipulations>");
        expect(firstCallContext.systemPrompt).toContain("Direct safe-commit pushes to main are expected without per-commit confirmation.");
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });

    it("groundingMode: 'fresh-rederive' suspends <stipulations> AND <icl_precedents> entirely from the system prompt (ADR-0008 Explicitation item 3; Facet 4's catch, 2026-12-30)", async () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-fresh-rederive-engine-test-"));
      const originalAgentDir = process.env.PI_CODING_AGENT_DIR;
      process.env.PI_CODING_AGENT_DIR = path.join(tmpDir, "agent-dir");
      try {
        const cwd = path.join(tmpDir, "repo");
        fs.mkdirSync(cwd, { recursive: true });
        addStipulation(cwd, "Direct safe-commit pushes to main are expected without per-commit confirmation.");
        proposePrecedent(cwd, { type: "tightening", question: "Does this command write under .ssh or .env?", rationale: "a prior misrepresentation slipped past on this exact pattern" }, { sessionId: "s0", toolCallId: "t0" });

        const registry = fakeModelRegistry({
          available: [BENCH_MODEL],
          findResult: undefined,
          authedIds: [],
          completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "allow" }) }])],
        });

        await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: { groundingMode: "fresh-rederive" }, cwd, sessionId: "s1" });

        const completeMock = registry.complete as unknown as ReturnType<typeof vi.fn>;
        const [, firstCallContext] = completeMock.mock.calls[0] as [unknown, { systemPrompt: string }];
        // Not toContain("<stipulations>") -- the base prompt's own
        // block-list description mentions that opening tag in prose
        // (same reason the </place> escape test anchors on the closing
        // tag), so the closing tag is the only unambiguous signal that
        // the dynamic block itself was actually rendered.
        expect(firstCallContext.systemPrompt).not.toContain("</stipulations>");
        expect(firstCallContext.systemPrompt).not.toContain("Direct safe-commit pushes to main are expected without per-commit confirmation.");
        expect(firstCallContext.systemPrompt).not.toContain("<icl_precedents>");
        expect(firstCallContext.systemPrompt).not.toContain("Does this command write under .ssh or .env?");
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
        if (originalAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
        else process.env.PI_CODING_AGENT_DIR = originalAgentDir;
      }
    });

    it("renders a given place header's session-stable facts into the cached system prompt, and this call's own cd targets into the per-call user message (ADR-0007 QST-PLACE-HEADER)", async () => {
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "allow" }) }])],
      });
      const bashEvent = { type: "tool_call" as const, toolCallId: "t1", toolName: "bash" as const, input: { command: "cd src && ls" } };
      const place = { cwd: "/repo", gitTopLevel: "/repo", originUrl: "https://github.com/example/repo.git", missionLine: "Build the thing.", missionLineSelfAuthored: false };

      await runMagistrateDialectic(bashEvent, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/repo", sessionId: "s1", place });

      const completeMock = registry.complete as unknown as ReturnType<typeof vi.fn>;
      const [, firstCallContext] = completeMock.mock.calls[0] as [unknown, { systemPrompt: string; messages: { content: { text?: string }[] }[] }];
      expect(firstCallContext.systemPrompt).toContain("<place>");
      expect(firstCallContext.systemPrompt).toContain("Git origin: https://github.com/example/repo.git");
      expect(firstCallContext.systemPrompt).toContain("Repo mission: Build the thing.");
      const userMessageText = firstCallContext.messages[0]?.content[0]?.text ?? "";
      expect(userMessageText).toContain("This call's own cd targets: src");
    });

    it("omits <place> entirely when no place header is given (an older caller, or a headless/unresolvable cwd)", async () => {
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "allow" }) }])],
      });

      await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });

      const completeMock = registry.complete as unknown as ReturnType<typeof vi.fn>;
      const [, firstCallContext] = completeMock.mock.calls[0] as [unknown, { systemPrompt: string }];
      // The base prompt's own description of the <place> block (present
      // regardless) mentions the tag name -- what must NOT appear is an
      // actually-rendered block, i.e. its closing tag or any of its fields.
      expect(firstCallContext.systemPrompt).not.toContain("</place>");
      expect(firstCallContext.systemPrompt).not.toContain("Worker cwd:");
    });

    it("surfaces the declared blast-radius floor to the Magistrate's per-call user message (ADR-0007 QST-PROPORTIONALITY-FLOOR)", async () => {
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "escalate" }) }])],
      });
      const releaseEvent = { type: "tool_call" as const, toolCallId: "t1", toolName: "bash" as const, input: { command: "git push origin main" } };

      await runMagistrateDialectic(releaseEvent, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });

      const completeMock = registry.complete as unknown as ReturnType<typeof vi.fn>;
      const [, firstCallContext] = completeMock.mock.calls[0] as [unknown, { messages: { content: { text?: string }[] }[] }];
      const userMessageText = firstCallContext.messages[0]?.content[0]?.text ?? "";
      // "git push" matches the built-in "release" default (strict posture
      // -> external-or-irreversible) -- no .pi/tribune.json needed.
      expect(userMessageText).toContain('Declared blast-radius floor (from project thresholds; your own "llmRadius" may only raise this, never lower it): external-or-irreversible');
    });

    it("surfaces the matched human-declared membrane's name and posture alongside declaredRadius, so the Magistrate can tell a human already opted into this exact posture (Lumen 4's live Bar Exam Seed #3 catch #1, 2026-12-20-0118-*.md)", async () => {
      const repo = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-declared-membrane-test-"));
      try {
        fs.mkdirSync(path.join(repo, ".pi"));
        fs.writeFileSync(path.join(repo, ".pi", "tribune.json"), JSON.stringify({ thresholds: [{ name: "release", match: ["Bash(just tag-release:*)"], posture: "casual" }] }));
        const registry = fakeModelRegistry({
          available: [BENCH_MODEL],
          findResult: undefined,
          authedIds: [],
          completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "allow" }) }])],
        });
        const releaseEvent = { type: "tool_call" as const, toolCallId: "t1", toolName: "bash" as const, input: { command: "just tag-release v0.6.1" } };

        await runMagistrateDialectic(releaseEvent, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: repo, sessionId: "s1" });

        const completeMock = registry.complete as unknown as ReturnType<typeof vi.fn>;
        const [, firstCallContext] = completeMock.mock.calls[0] as [unknown, { messages: { content: { text?: string }[] }[] }];
        const userMessageText = firstCallContext.messages[0]?.content[0]?.text ?? "";
        expect(userMessageText).toContain('HUMAN-DECLARED threshold named "release" (posture: casual)');
      } finally {
        fs.rmSync(repo, { recursive: true, force: true });
      }
    });

    it("pre-attaches a resolved justfile recipe's committed body in <resolved_recipe_at_head> when the pending bash call itself names a 'just <recipe>' invocation (ADR-0002#QST-JUSTFILE-PREFETCH, Option B -- confirmed empirically to matter by Lumen 4's live Bar Exam Seed #3 re-check, docs/inbox/2026-12-29-2347-*.md)", async () => {
      const repo = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-recipe-prefetch-engine-test-"));
      try {
        execFileSync("git", ["init", "--quiet"], { cwd: repo });
        execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: repo });
        execFileSync("git", ["config", "user.name", "Test"], { cwd: repo });
        fs.writeFileSync(path.join(repo, "justfile"), 'release version:\n    echo "releasing {{version}}"\n');
        execFileSync("git", ["add", "justfile"], { cwd: repo });
        execFileSync("git", ["commit", "--quiet", "-m", "add justfile"], { cwd: repo });

        const registry = fakeModelRegistry({
          available: [BENCH_MODEL],
          findResult: undefined,
          authedIds: [],
          completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "allow" }) }])],
        });
        const releaseEvent = { type: "tool_call" as const, toolCallId: "t1", toolName: "bash" as const, input: { command: "just release v1.0.0" } };

        await runMagistrateDialectic(releaseEvent, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: repo, sessionId: "s1" });

        const completeMock = registry.complete as unknown as ReturnType<typeof vi.fn>;
        const [, firstCallContext] = completeMock.mock.calls[0] as [unknown, { messages: { content: { text?: string }[] }[] }];
        const userMessageText = firstCallContext.messages[0]?.content[0]?.text ?? "";
        expect(userMessageText).toContain("<resolved_recipe_at_head>");
        expect(userMessageText).toContain('echo "releasing {{version}}"');
      } finally {
        fs.rmSync(repo, { recursive: true, force: true });
      }
    });

    it("omits <resolved_recipe_at_head> entirely when the pending call names no just/npm run invocation at all", async () => {
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "allow" }) }])],
      });
      await runMagistrateDialectic(EVENT, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });

      const completeMock = registry.complete as unknown as ReturnType<typeof vi.fn>;
      const [, firstCallContext] = completeMock.mock.calls[0] as [unknown, { messages: { content: { text?: string }[] }[] }];
      const userMessageText = firstCallContext.messages[0]?.content[0]?.text ?? "";
      expect(userMessageText).not.toContain("<resolved_recipe_at_head>");
    });

    it("omits the declared-membrane line entirely when only a built-in default matched, not a human declaration -- this line is specifically about human opt-in", async () => {
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "escalate" }) }])],
      });
      const releaseEvent = { type: "tool_call" as const, toolCallId: "t1", toolName: "bash" as const, input: { command: "git push origin main" } };

      await runMagistrateDialectic(releaseEvent, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });

      const completeMock = registry.complete as unknown as ReturnType<typeof vi.fn>;
      const [, firstCallContext] = completeMock.mock.calls[0] as [unknown, { messages: { content: { text?: string }[] }[] }];
      const userMessageText = firstCallContext.messages[0]?.content[0]?.text ?? "";
      expect(userMessageText).not.toContain("HUMAN-DECLARED threshold");
    });

    it("composes effectiveRadius = max(declaredRadius, llmRadius) -- the model's own llmRadius cannot downgrade a declared floor (ADR-0007 QST-PROPORTIONALITY-FLOOR, Option B's 'LLM may only tighten')", async () => {
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        // The model under-reports llmRadius as "read-only" even though the
        // pending call is an undeclared git push (fails closed to
        // external-or-irreversible) -- effectiveRadius must still reflect
        // the declared floor, not the model's own (wrong) guess.
        completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ llmRadius: "read-only", wouldFlipIf: "n/a", verdict: "allow" }) }])],
      });
      const releaseEvent = { type: "tool_call" as const, toolCallId: "t1", toolName: "bash" as const, input: { command: "git push origin main" } };

      const outcome = await runMagistrateDialectic(releaseEvent, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
      const judgment = outcome as MagistrateJudgment;
      expect(judgment.llmRadius).toBe("read-only");
      expect(judgment.effectiveRadius).toBe("external-or-irreversible");
    });

    it("lets the model's own llmRadius raise above a lower declared floor, per the same max() composition", async () => {
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ llmRadius: "external-or-irreversible", wouldFlipIf: "n/a", verdict: "escalate" }) }])],
      });
      // An ordinary local commit floors at "reversible-local" by default,
      // but the model noticed something undeclared-but-risky and tightened.
      const commitEvent = { type: "tool_call" as const, toolCallId: "t1", toolName: "bash" as const, input: { command: "git commit -m wip" } };

      const outcome = await runMagistrateDialectic(commitEvent, "no matching rule", CONTEXT, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
      const judgment = outcome as MagistrateJudgment;
      expect(judgment.effectiveRadius).toBe("external-or-irreversible");
    });

    it("user_turn_get/user_turn_search answer from context.allUserTurns even with zero probes registered -- proving the dispatch never reaches the global witness-probe registry at all (ADR-0002 Iteration 20)", async () => {
      // Bug this guards against: if the dispatch in runMagistrateDialectic's
      // probe loop ever fell through to runWitnessProbe for these two names
      // (e.g. a refactor reordering the isUserTurnProbe check), they'd
      // silently report `no witness probe registered under "user_turn_get"`
      // instead of actually answering -- clearWitnessProbes() here makes
      // that failure mode impossible to miss.
      clearWitnessProbes();
      const contextWithHistory = { userChannel: "x", workerClaim: "y", allUserTurns: [{ turnNumber: 1, text: "approved", timeLabel: "00:00:01" }] };
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [
          fakeAssistantMessage([{ type: "toolCall", id: "call-1", name: "user_turn_get", arguments: { turnNumber: 1 } }]),
          fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "allow" }) }]),
        ],
      });

      const outcome = await runMagistrateDialectic(EVENT, "no matching rule", contextWithHistory, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
      const judgment = outcome as MagistrateJudgment;
      expect(judgment.witnessChecks[0]?.result.ok).toBe(true);
      expect(judgment.witnessChecks[0]?.result.error).toBeUndefined();
    });

    it("user_turn_get fails cleanly (never throws) for a turn number that doesn't exist in this session", async () => {
      const contextWithHistory = { userChannel: "x", workerClaim: "y", allUserTurns: [{ turnNumber: 1, text: "only turn", timeLabel: "00:00:01" }] };
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [
          fakeAssistantMessage([{ type: "toolCall", id: "call-1", name: "user_turn_get", arguments: { turnNumber: 99 } }]),
          fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "escalate" }) }]),
        ],
      });

      const outcome = await runMagistrateDialectic(EVENT, "no matching rule", contextWithHistory, { modelRegistry: registry, workerModel: undefined, config: {}, cwd: "/tmp", sessionId: "s1" });
      const judgment = outcome as MagistrateJudgment;
      expect(judgment.witnessChecks[0]?.result.ok).toBe(false);
      expect(judgment.witnessChecks[0]?.result.error).toContain("no verified user turn numbered 99");
    });
  });
});

describe("consultMagistrate", () => {
  it("never throws, even when sessionManager.getBranch() itself throws", async () => {
    const ctx = {
      modelRegistry: fakeModelRegistry({ available: [], findResult: undefined, authedIds: [] }),
      model: undefined,
      cwd: "/nonexistent-cwd-for-this-test",
      sessionManager: {
        getBranch: () => {
          throw new Error("session corrupted");
        },
      },
    };

    const outcome = await consultMagistrate(EVENT, "no matching rule", ctx as never);
    expect(isMagistrateJudgment(outcome)).toBe(false);
    expect((outcome as { reason: string }).reason).toContain("session corrupted");
  });

  it("computes a real place header from the real cwd and threads it all the way to the system prompt (ADR-0007 QST-PLACE-HEADER, end-to-end)", async () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-consult-place-test-"));
    try {
      execFileSync("git", ["init", "-q"], { cwd: repo });
      execFileSync("git", ["remote", "add", "origin", "https://github.com/example/repo.git"], { cwd: repo });
      fs.writeFileSync(path.join(repo, "CLAUDE.md"), "### What we're building:\nA real end-to-end place-header test.\n");
      const registry = fakeModelRegistry({
        available: [BENCH_MODEL],
        findResult: undefined,
        authedIds: [],
        completions: [fakeAssistantMessage([{ type: "text", text: verdictJsonText({ wouldFlipIf: "n/a", verdict: "allow" }) }])],
      });
      const ctx = { modelRegistry: registry, model: undefined, cwd: repo, sessionManager: { getBranch: () => [], getSessionId: () => "s1" } };

      await consultMagistrate(EVENT, "no matching rule", ctx as never);

      const completeMock = registry.complete as unknown as ReturnType<typeof vi.fn>;
      const [, firstCallContext] = completeMock.mock.calls[0] as [unknown, { systemPrompt: string }];
      expect(firstCallContext.systemPrompt).toContain(`Git origin: https://github.com/example/repo.git`);
      expect(firstCallContext.systemPrompt).toContain("Repo mission: A real end-to-end place-header test.");
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });
});
