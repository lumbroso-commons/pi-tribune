import { beforeEach, describe, expect, it } from "vitest";
import { clearWitnessProbes, getWitnessProbe, listWitnessProbeNames, registerWitnessProbe, runWitnessProbe } from "../../src/witnesses/registry.ts";

describe("Witness Probe registry", () => {
  beforeEach(() => {
    clearWitnessProbes();
  });

  it("registers and runs a probe by name", () => {
    registerWitnessProbe("always_ok", () => ({ ok: true, data: { yes: true }, durationMs: 0 }));
    expect(listWitnessProbeNames()).toEqual(["always_ok"]);
    expect(getWitnessProbe("always_ok")).toBeDefined();
    const result = runWitnessProbe("always_ok", {}, "/repo");
    expect(result).toEqual({ ok: true, data: { yes: true }, durationMs: 0 });
  });

  it("is genuinely extensible: a second, independently registered probe coexists with the first", () => {
    // Directly exercises ADR-0001 QST-WITNESS-PROBES's answer — "design this
    // mechanism well enough to allow to be extended" — not just the four
    // built-ins.
    registerWitnessProbe("first", () => ({ ok: true, data: 1, durationMs: 0 }));
    registerWitnessProbe("second", () => ({ ok: true, data: 2, durationMs: 0 }));
    expect(listWitnessProbeNames().sort()).toEqual(["first", "second"]);
    expect(runWitnessProbe("first", {}, "/repo").data).toBe(1);
    expect(runWitnessProbe("second", {}, "/repo").data).toBe(2);
  });

  it("running an unregistered probe fails gracefully instead of throwing", () => {
    const result = runWitnessProbe("does_not_exist", {}, "/repo");
    expect(result.ok).toBe(false);
    expect(result.error).toContain("does_not_exist");
  });

  it("a probe that throws is caught, not propagated — one bad probe can't crash the caller", () => {
    registerWitnessProbe("explodes", () => {
      throw new Error("boom");
    });
    const result = runWitnessProbe("explodes", {}, "/repo");
    expect(result.ok).toBe(false);
    expect(result.error).toBe("boom");
  });
});
