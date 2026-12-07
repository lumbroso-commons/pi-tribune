import { describe, expect, it } from "vitest";
import { buildMagistrateContext } from "../../src/magistrate/context.ts";
import type { SessionEntry } from "../../src/magistrate/context.ts";

function userEntry(text: string): SessionEntry {
  return { type: "message", message: { role: "user", content: [{ type: "text", text }] } };
}

function assistantEntry(text: string): SessionEntry {
  return { type: "message", message: { role: "assistant", content: [{ type: "text", text }] } };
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
});
