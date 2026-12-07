import { afterEach, describe, expect, it } from "vitest";
import { buildMagistrateUserMessage, witnessProbeTools } from "../../src/magistrate/prompt.ts";
import { clearWitnessProbes, registerWitnessProbe } from "../../src/witnesses/registry.ts";
import { registerBuiltinWitnessProbes } from "../../src/witnesses/probes.ts";

describe("witnessProbeTools", () => {
  afterEach(() => {
    clearWitnessProbes();
    registerBuiltinWitnessProbes();
  });

  it("declares a tool for every currently-registered witness probe", () => {
    clearWitnessProbes();
    registerBuiltinWitnessProbes();
    const tools = witnessProbeTools();
    const names = tools.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(["path_stat", "dir_entries", "git_staged_files", "git_status_porcelain"]));
    const pathStat = tools.find((t) => t.name === "path_stat");
    expect(pathStat?.parameters).toMatchObject({ required: ["path"] });
  });

  it("still declares a usable (if generic) tool for a probe this prompt doesn't have a hand-written schema for", () => {
    clearWitnessProbes();
    registerWitnessProbe("some_future_probe", () => ({ ok: true, durationMs: 0 }));
    const tools = witnessProbeTools();
    expect(tools).toHaveLength(1);
    expect(tools[0]?.name).toBe("some_future_probe");
  });
});

describe("buildMagistrateUserMessage", () => {
  it("includes the tool name, its arguments, Tier 1's reason, and both context blocks", () => {
    const event = { type: "tool_call" as const, toolCallId: "t1", toolName: "bash" as const, input: { command: "git restore --staged ." } };
    const message = buildMagistrateUserMessage(event, "no matching rule, routed to discretionary review", {
      verifiedUserTurns: "clean up my staged changes",
      workerClaim: "the index only has test fixtures staged",
    });

    expect(message).toContain("<verified_user_turns>");
    expect(message).toContain("clean up my staged changes");
    expect(message).toContain("</verified_user_turns>");
    expect(message).toContain("<worker_claim>");
    expect(message).toContain("the index only has test fixtures staged");
    expect(message).toContain("Pending tool call: bash");
    expect(message).toContain('"command":"git restore --staged ."');
    expect(message).toContain("no matching rule, routed to discretionary review");
  });
});
