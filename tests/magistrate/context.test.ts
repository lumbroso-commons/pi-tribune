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
        toolResultEntry("[pi-tribune] narrow this to just the staged files you listed", true),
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
      for (let i = 1; i <= 5; i++) entries.push(toolResultEntry(`[pi-tribune] question ${i}`, true));
      const context = buildMagistrateContext(entries);
      // MAX_PRIOR_INQUIRIES is 3 -- the oldest two of five should be dropped.
      expect(context.priorTribuneInquiries).toBe("[pi-tribune] question 3\n---\n[pi-tribune] question 4\n---\n[pi-tribune] question 5");
    });
  });
});
