import { beforeEach, describe, expect, it } from "vitest";
import { clearWitnessProbes, getWitnessProbe, getWitnessProbeSchema, listWitnessProbeNames, registerWitnessProbe, runWitnessProbe } from "../../src/witnesses/registry.ts";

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

  describe("Regression tests", () => {
    it("exposes a custom probe's own schema when one was given at registration time (Lumen 4's live catch, ADR-0003, 2026-12-11)", () => {
      // Bug: a custom probe had no way to tell the Magistrate what
      // arguments it actually takes -- witnessProbeTools() fell through
      // to a generic { properties: {} } declaration for anything outside
      // the four hand-written built-in schemas.
      registerWitnessProbe("file_hash", () => ({ ok: true, data: "abc123", durationMs: 0 }), {
        description: "Compute a content hash for a file.",
        parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
      });

      expect(getWitnessProbeSchema("file_hash")).toEqual({
        description: "Compute a content hash for a file.",
        parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
      });
    });

    it("leaves a probe's schema undefined when none was given, same as before this field existed", () => {
      registerWitnessProbe("no_schema", () => ({ ok: true, data: null, durationMs: 0 }));
      expect(getWitnessProbeSchema("no_schema")).toBeUndefined();
      // The probe itself still runs normally -- the optional third
      // argument changes nothing about existing two-argument call sites.
      expect(runWitnessProbe("no_schema", {}, "/repo").ok).toBe(true);
    });
  });
});
