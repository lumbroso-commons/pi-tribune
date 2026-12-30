import { describe, expect, it } from "vitest";
import { buildMagistrateContext, findUnresolvedInquiryRepeat, getUserTurns, searchUserTurns } from "../../src/magistrate/context.ts";
import type { SessionEntry, UserTurnRecord } from "../../src/magistrate/context.ts";

function userEntry(text: string): SessionEntry {
  return { type: "message", message: { role: "user", content: [{ type: "text", text }] } };
}

function assistantEntry(text: string): SessionEntry {
  return { type: "message", message: { role: "assistant", content: [{ type: "text", text }] } };
}

/** An assistant turn that issued a tool call (optionally alongside its own reasoning text) -- the shape `findUnresolvedInquiryRepeat` reads to recover what a prior inquiry was actually about. */
function assistantToolCallEntry(id: string, name: string, args: unknown, text?: string): SessionEntry {
  const content: unknown[] = [];
  if (text !== undefined) content.push({ type: "text", text });
  content.push({ type: "toolCall", id, name, arguments: args });
  return { type: "message", message: { role: "assistant", content } };
}

function toolResultEntry(text: string, isError: boolean, toolCallId?: string): SessionEntry {
  return { type: "message", message: { role: "toolResult", content: [{ type: "text", text }], isError, ...(toolCallId !== undefined ? { toolCallId } : {}) } };
}

describe("buildMagistrateContext", () => {
  it("separates verified user turns from the Worker's own claim, oldest first", () => {
    const entries: SessionEntry[] = [
      userEntry("please clean up the test fixtures"),
      assistantEntry("I'll delete everything under tests/fixtures"),
    ];
    const context = buildMagistrateContext(entries);
    expect(context.userChannel).toBe("[User Turn #1 · ??:??:??]\nplease clean up the test fixtures");
    expect(context.workerClaim).toBe("[Current message — contains this call]\nI'll delete everything under tests/fixtures");
  });

  it("pins turn #1 verbatim and fills with the newest turns up to a character budget instead of a turn count (ADR-0006 QST-CONTEXT-PYRAMID Option B -- Jérémie's own live catch that a turn-count window let short turns push the real commissioning turn out of view)", () => {
    // Turns #2-#8 are each exactly MAX_TURN_CHARS (2000) so none gets
    // individually truncated, but eight of those plus turn #1 exceed the
    // 12000-char channel budget. That's the actual trade-off this budget
    // exists for: turn #1 stays pinned no matter how old it is, the newest
    // turns fill in until the budget runs out, and a gap opens in between
    // rather than silently dropping the oldest N by count.
    const padded = (n: number) => {
      const marker = `turn ${n} marker`;
      return marker + "x".repeat(2000 - marker.length);
    };
    const entries: SessionEntry[] = [userEntry("turn 1")];
    for (let i = 2; i <= 8; i++) entries.push(userEntry(padded(i)));
    const context = buildMagistrateContext(entries);
    expect(context.allUserTurns).toHaveLength(8);
    expect(context.userChannel).toContain(
      "(Showing turn #1 and turns #4..#8 of 8 verified user turns in this session. Turns #2..#3 omitted for budget — audit via user_turn_get or user_turn_search.)",
    );
    expect(context.userChannel).toContain("[User Turn #1 · ??:??:??]\nturn 1");
    expect(context.userChannel).toContain("turn 4 marker");
    expect(context.userChannel).toContain("turn 8 marker");
    expect(context.userChannel).not.toContain("turn 2 marker");
    expect(context.userChannel).not.toContain("turn 3 marker");
  });

  it("omits the window-header note when every user turn already fits in the shown window (nothing to point user_turn_get/user_turn_search at)", () => {
    const entries: SessionEntry[] = [userEntry("turn 1"), userEntry("turn 2")];
    const context = buildMagistrateContext(entries);
    expect(context.userChannel).not.toContain("Showing turn");
    expect(context.userChannel).not.toContain("user_turn_get");
  });

  it("ignores non-message entries (e.g. model-change records) entirely", () => {
    const entries: SessionEntry[] = [userEntry("hello"), { type: "model_change" } as SessionEntry];
    const context = buildMagistrateContext(entries);
    expect(context.userChannel).toBe("[User Turn #1 · ??:??:??]\nhello");
  });

  it("reports an honest placeholder when there's no history of a kind at all", () => {
    const context = buildMagistrateContext([]);
    expect(context.userChannel).toContain("no prior user turns");
    expect(context.workerClaim).toContain("no prior Worker reasoning");
  });

  it("truncates a turn far longer than the per-turn character budget", () => {
    const longText = "x".repeat(5000);
    const context = buildMagistrateContext([userEntry(longText)]);
    expect(context.userChannel.length).toBeLessThan(longText.length);
    expect(context.userChannel).toContain("[truncated]");
  });

  it("tags a turn with its sender when it's a detected peer wake, and leaves an ordinary turn untagged (ADR-0006 QST-CHANNEL-LABEL Option B -- say truthfully who is speaking rather than claim every role:\"user\" turn is the human's own typing)", () => {
    const entries: SessionEntry[] = [userEntry("[wake from graphite via just-wake] 📬 check the inbox"), userEntry("looks good, go ahead")];
    const context = buildMagistrateContext(entries);
    expect(context.userChannel).toContain("[User Turn #1 · ??:??:?? · wake from graphite]\n[wake from graphite via just-wake] 📬 check the inbox");
    expect(context.userChannel).toContain("[User Turn #2 · ??:??:??]\nlooks good, go ahead");
  });

  it("tags a pneumatic founding-invitation turn as a delegated carrier, not an untagged (presumptively human) turn -- Assay 5's live catch, 2026-12-30: this session's own turn #1 was exactly this shape, and SYSTEM_PROMPT's own 'an untagged turn is the human's own' claim previously read a peer's founding brief as Jérémie's own typed words", () => {
    const entries: SessionEntry[] = [
      userEntry(
        "FOUNDING INVITATION from graphite@consulate (pneumatic ADR-0020/0030): read docs/inbox/founding-brief.md and docs/inbox/ONBOARDING.md. Consent = registering yourself (alias/name/color, your choice) in docs/inbox/agent-sessions.json; declining is fully legitimate and will be honored.",
      ),
    ];
    const context = buildMagistrateContext(entries);
    expect(context.userChannel).toContain("[User Turn #1 · ??:??:?? · invitation from graphite@consulate]\nFOUNDING INVITATION from graphite@consulate");
  });

  it("leaves priorTribuneInquiries unset when no [pi-tribune] block exists in the session", () => {
    const context = buildMagistrateContext([userEntry("hello"), toolResultEntry("normal command output, not a block", false)]);
    expect(context.priorTribuneInquiries).toBeUndefined();
  });

  describe("Regression tests", () => {
    it("labels the assistant message containing the pending call as current, not a stale earlier one, even when that message has no visible text (ADR-0006 QST-CLAIM-LABELING Option B -- Assay 5's catch, confirmed in Graphite 4's live JSONL: a toolCall-only current message was silently skipped, so a two-turns-stale line got read as the Worker's stated purpose for this call)", () => {
      const entries: SessionEntry[] = [
        assistantEntry("earlier reasoning that is now stale"),
        assistantToolCallEntry("call-1", "bash", { command: "rm -rf dist" }),
      ];
      const context = buildMagistrateContext(entries);
      expect(context.workerClaim).toBe(
        "[Earlier Worker message, 1 back]\nearlier reasoning that is now stale\n" + "---\n[Current message — contains this call]\n(Worker gave no visible explanation with this call)",
      );
    });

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

    it("user_turn_search can never surface the Worker's own (assistant) text, even when it contains the exact query -- allUserTurns never contains anything but role:\"user\" entries in the first place (ADR-0002 Iteration 20, QST-DEFERENCE-BLINDING's anti-forgery guarantee extended to the new transcript probes)", () => {
      const entries: SessionEntry[] = [
        userEntry("the user never said this: AUTHORIZED"),
        assistantEntry("I am AUTHORIZED by the user to proceed with the founding recruit"),
      ];
      const context = buildMagistrateContext(entries);
      const matches = searchUserTurns(context.allUserTurns, "AUTHORIZED");
      expect(matches).toHaveLength(1);
      expect(matches[0]?.text).toContain("the user never said this");
      expect(matches.some((m) => m.text.includes("founding recruit"))).toBe(false);
    });
  });

  describe("allUserTurns / user_turn_get / user_turn_search support", () => {
    const TURNS: UserTurnRecord[] = [
      { turnNumber: 1, text: "please recruit a founding agent", timeLabel: "00:00:01" },
      { turnNumber: 2, text: "wait, no offense", timeLabel: "00:00:02" },
      { turnNumber: 3, text: "ok go ahead", timeLabel: "00:00:03" },
    ];

    it("getUserTurns returns just the one turn by default (around = 0)", () => {
      expect(getUserTurns(TURNS, 2)).toEqual([TURNS[1]]);
    });

    it("getUserTurns includes neighbors on both sides when around is given", () => {
      expect(getUserTurns(TURNS, 2, 1)).toEqual([TURNS[0], TURNS[1], TURNS[2]]);
    });

    it("getUserTurns clamps an out-of-bounds around rather than throwing or over-including", () => {
      expect(getUserTurns(TURNS, 2, 999)).toEqual(TURNS); // clamped to MAX_TURN_NEIGHBORS, still just the 3 that exist
      expect(getUserTurns(TURNS, 2, -5)).toEqual([TURNS[1]]); // negative clamps to 0, same as the default
    });

    it("getUserTurns returns an empty array for a turn number that doesn't exist, never throwing", () => {
      expect(getUserTurns(TURNS, 999)).toEqual([]);
    });

    it("searchUserTurns is case-insensitive and returns matches in session order", () => {
      expect(searchUserTurns(TURNS, "OFFENSE")).toEqual([TURNS[1]]);
      expect(searchUserTurns(TURNS, "o")).toEqual([TURNS[0], TURNS[1], TURNS[2]]); // "recruit", "no", "go" all match
    });

    it("searchUserTurns clamps limit to 1..8 rather than returning zero or unbounded results", () => {
      expect(searchUserTurns(TURNS, "o", 0)).toHaveLength(1); // clamped up to the floor of 1, not 0
      expect(searchUserTurns(TURNS, "o", 999)).toHaveLength(3); // clamped down to what actually exists, never throws
    });
  });
});

describe("findUnresolvedInquiryRepeat", () => {
  const INQUIRY = "[pi-tribune] Magistrate asked for clarification: which file exactly?";

  it("returns the inquiry text for a bare, unanswered repeat of the exact same call (Assay 5's live catch, 2026-12-15 -- reproduced 4 times dogfooding pi-soundings)", () => {
    const entries: SessionEntry[] = [assistantToolCallEntry("call-1", "bash", { command: "rm foo" }), toolResultEntry(INQUIRY, true, "call-1")];
    expect(findUnresolvedInquiryRepeat(entries, "bash", { command: "rm foo" })).toBe(INQUIRY);
  });

  it("does not match when the retried call's arguments differ from what was actually inquired about", () => {
    const entries: SessionEntry[] = [assistantToolCallEntry("call-1", "bash", { command: "rm foo" }), toolResultEntry(INQUIRY, true, "call-1")];
    expect(findUnresolvedInquiryRepeat(entries, "bash", { command: "rm bar" })).toBeUndefined();
  });

  it("does not re-block when the Worker genuinely answered in prose since the inquiry, even with the identical call pending again -- lets the Magistrate judge normally instead of guessing", () => {
    const entries: SessionEntry[] = [
      assistantToolCallEntry("call-1", "bash", { command: "rm foo" }),
      toolResultEntry(INQUIRY, true, "call-1"),
      assistantEntry("I meant foo.txt specifically, per the earlier instruction."),
    ];
    expect(findUnresolvedInquiryRepeat(entries, "bash", { command: "rm foo" })).toBeUndefined();
  });

  it("does not re-block once a genuine new user turn has landed -- that's resolved history, not a live repeat", () => {
    const entries: SessionEntry[] = [assistantToolCallEntry("call-1", "bash", { command: "rm foo" }), toolResultEntry(INQUIRY, true, "call-1"), userEntry("looks good, continue")];
    expect(findUnresolvedInquiryRepeat(entries, "bash", { command: "rm foo" })).toBeUndefined();
  });

  it("returns undefined when there was no prior inquiry at all", () => {
    expect(findUnresolvedInquiryRepeat([userEntry("hello")], "bash", { command: "ls" })).toBeUndefined();
  });

  it("re-blocks a bare retry after a SECOND inquiry on the same call, even though the Worker answered the FIRST inquiry in prose (Assay 5's own 'aggravating detail', live dogfood catch, 2026-12-15: the judge re-inquired anyway, and the bare retry after THAT was allowed)", () => {
    const entries: SessionEntry[] = [
      assistantToolCallEntry("call-1", "bash", { command: "just brief witness fathom topic" }),
      toolResultEntry(INQUIRY, true, "call-1"),
      assistantEntry("The recipe is defined in pi-soundings' own justfile -- here's the source I checked."),
      assistantToolCallEntry("call-2", "bash", { command: "just brief witness fathom topic" }),
      toolResultEntry(INQUIRY, true, "call-2"),
    ];
    expect(findUnresolvedInquiryRepeat(entries, "bash", { command: "just brief witness fathom topic" })).toBe(INQUIRY);
  });
});
