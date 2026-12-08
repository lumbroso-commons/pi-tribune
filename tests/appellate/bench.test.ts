import { describe, expect, it } from "vitest";
import { selectAppellateModel } from "../../src/appellate/bench.ts";
import { fakeModel, fakeModelRegistry } from "../magistrate/fixtures.ts";

describe("selectAppellateModel", () => {
  it("returns undefined when nothing is configured — there is no cost-based auto-select fallback", () => {
    const registry = fakeModelRegistry({ available: [fakeModel({ provider: "anthropic", id: "claude-opus-5-5" })], findResult: undefined, authedIds: [] });
    expect(selectAppellateModel(registry, undefined)).toBeUndefined();
  });

  it("returns undefined when the configured model has no authenticated credentials", () => {
    const configured = fakeModel({ provider: "anthropic", id: "claude-opus-5-5" });
    const registry = fakeModelRegistry({ available: [configured], findResult: configured, authedIds: [] });
    expect(selectAppellateModel(registry, "anthropic/claude-opus-5-5")).toBeUndefined();
  });

  it("selects the explicitly configured, authenticated model regardless of its cost", () => {
    const configured = fakeModel({ provider: "anthropic", id: "claude-opus-5-5", costInput: 15 });
    const registry = fakeModelRegistry({ available: [configured], findResult: configured, authedIds: ["claude-opus-5-5"] });

    const selection = selectAppellateModel(registry, "anthropic/claude-opus-5-5");

    expect(selection?.model.id).toBe("claude-opus-5-5");
    expect(selection?.reason).toContain("configured explicitly");
  });
});
