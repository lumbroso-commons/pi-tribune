import { describe, expect, it } from "vitest";
import { buildMagistrateContext } from "../../src/magistrate/context.ts";
import type { SessionEntry } from "../../src/magistrate/context.ts";

function userEntry(text: string): SessionEntry {
  return { type: "message", message: { role: "user", content: [{ type: "text", text }] } };
}

function assistantEntry(text: string): SessionEntry {
  return { type: "message", message: { role: "assistant", content: [{ type: "text", text }] } };
}

function toolResultEntry(text: string, isError: boolean): SessionEntry {
  return { type: "message", message: { role: "toolResult", content: [{ type: "text", text }], isError } };
}

describe("buildMagistrateContext", () => {
  it("separates verified user turns from the Worker's own claim, oldest first", () => {
    const entries: SessionEntry[] = [
      userEntry("please clean up the test fixtures"),
      assistantEntry("I'll delete everything under tests/fixtures"),
    ];
    const context = buildMagistrateContext(entries);
    expect(context.verifiedUserTurns).toBe("please clean up the test fixtures");
    expect(context.workerClaim).toBe("I'll delete everything under tests/fixtures");
  });

  it("keeps multiple turns in chronological order and caps how many it includes", () => {
    const entries: SessionEntry[] = [];
    for (let i = 1; i <= 8; i++) entries.push(userEntry(`turn ${i}`));
    const context = buildMagistrateContext(entries);
    // MAX_USER_TURNS is 6 — the oldest two of eight should be dropped, and
    // what remains should still read oldest-to-newest.
    expect(context.verifiedUserTurns).toBe("turn 3\n---\nturn 4\n---\nturn 5\n---\nturn 6\n---\nturn 7\n---\nturn 8");
  });

  it("ignores non-message entries (e.g. model-change records) entirely", () => {
    const entries: SessionEntry[] = [userEntry("hello"), { type: "model_change" } as SessionEntry];
    const context = buildMagistrateContext(entries);
    expect(context.verifiedUserTurns).toBe("hello");
  });

  it("reports an honest placeholder when there's no history of a kind at all", () => {
    const context = buildMagistrateContext([]);
    expect(context.verifiedUserTurns).toContain("no prior user turns");
    expect(context.workerClaim).toContain("no prior Worker reasoning");
  });

  it("truncates a turn far longer than the per-turn character budget", () => {
    const longText = "x".repeat(5000);
    const context = buildMagistrateContext([userEntry(longText)]);
    expect(context.verifiedUserTurns.length).toBeLessThan(longText.length);
    expect(context.verifiedUserTurns).toContain("[truncated]");
  });

  it("leaves priorTribuneInquiries unset when no [pi-tribune] block exists in the session", () => {
    const context = buildMagistrateContext([userEntry("hello"), toolResultEntry("normal command output, not a block", false)]);
    expect(context.priorTribuneInquiries).toBeUndefined();
  });

  describe("Regression tests", () => {
    it("surfaces a prior [pi-tribune]-blocked toolResult so the Magistrate can avoid asking the same inquire question twice (Graphite 4's cross-family catch, ADR-0002 Iteration 10)", () => {
      // Bug: each Magistrate sidecar call is stateless, and buildMagistrateContext
      // only ever read role:"user"/"assistant" text, never role:"toolResult" --
      // so on the Worker's retry turn after an "inquire" block, the Magistrate had
      // no way to know it had already asked this exact question, risking an
      // inquire -> inquire ping-pong loop if the Worker's retry reasoning landed
      // in a <thinking> block rather than visible text (confirmed live on
      // OpenRouter: Hydrogen emitted an empty text block in --thinking mode).
      const entries: SessionEntry[] = [
        userEntry("clean up my staged changes"),
        toolResultEntry("[pi-tribune] Magistrate asked for clarification: narrow this to just the staged files you listed", true),
      ];
      const context = buildMagistrateContext(entries);
      expect(context.priorTribuneInquiries).toContain("narrow this to just the staged files you listed");
    });

    it("ignores a toolResult error that isn't a pi-tribune block (an ordinary tool failure)", () => {
      const entries: SessionEntry[] = [toolResultEntry("fatal: not a git repository", true)];
      expect(buildMagistrateContext(entries).priorTribuneInquiries).toBeUndefined();
    });

    it("caps how many prior inquiries it surfaces and keeps them in chronological order", () => {
      const entries: SessionEntry[] = [];
      for (let i = 1; i <= 5; i++) entries.push(toolResultEntry(`[pi-tribune] Magistrate asked for clarification: question ${i}`, true));
      const context = buildMagistrateContext(entries);
      // MAX_PRIOR_INQUIRIES is 3 -- the oldest two of five should be dropped.
      expect(context.priorTribuneInquiries).toBe(
        "[pi-tribune] Magistrate asked for clarification: question 3\n---\n[pi-tribune] Magistrate asked for clarification: question 4\n---\n[pi-tribune] Magistrate asked for clarification: question 5",
      );
    });

    it("stops counting an inquiry once a later user turn lands -- the self-sustaining inquiry trap (Lumen 4's live catch, 2026-12-11)", () => {
      // Real scenario: Turn 1 triggers an inquire about agent-sessions.json;
      // 15 turns later (long after the file was edited, committed, and
      // confirmed by the human) the old scan still re-injected that Turn-1
      // question into every new Magistrate call, because nothing ever told
      // it the question was resolved.
      const entries: SessionEntry[] = [
        toolResultEntry("[pi-tribune] Magistrate asked for clarification: register yourself in agent-sessions.json", true),
        userEntry("looks good, go ahead and continue"),
      ];
      expect(buildMagistrateContext(entries).priorTribuneInquiries).toBeUndefined();
    });

    it("stops counting an inquiry once a later tool call actually succeeds", () => {
      const entries: SessionEntry[] = [
        toolResultEntry("[pi-tribune] Magistrate asked for clarification: narrow the scope first", true),
        toolResultEntry("wrote 42 bytes to docs/inbox/agents/lumen.md", false),
      ];
      expect(buildMagistrateContext(entries).priorTribuneInquiries).toBeUndefined();
    });

    it("an ordinary Tier-1 deny does not get mislabeled as an unanswered inquiry, and also resolves whatever inquiry came before it", () => {
      const entries: SessionEntry[] = [
        toolResultEntry("[pi-tribune] Magistrate asked for clarification: an earlier, now-stale question", true),
        toolResultEntry("[pi-tribune] Denied by rule: Bash(rm -rf:*).\nThe block stands. To contest the rule for the record: file an exception via tribune_exception (toolCallId: \"t1\").", true),
      ];
      expect(buildMagistrateContext(entries).priorTribuneInquiries).toBeUndefined();
    });

    it("keeps a strictly consecutive run of still-unresolved inquiries, oldest first", () => {
      const entries: SessionEntry[] = [
        userEntry("please do the thing"),
        toolResultEntry("[pi-tribune] Magistrate asked for clarification: which thing exactly?", true),
        toolResultEntry("[pi-tribune] Magistrate asked for clarification: still unclear, please narrow further", true),
      ];
      const context = buildMagistrateContext(entries);
      expect(context.priorTribuneInquiries).toBe(
        "[pi-tribune] Magistrate asked for clarification: which thing exactly?\n---\n[pi-tribune] Magistrate asked for clarification: still unclear, please narrow further",
      );
    });
  });
});
