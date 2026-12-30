import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadMagistrateConfig } from "../../src/magistrate/config.ts";

describe("loadMagistrateConfig", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-tribune-magistrate-config-test-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("returns {} when .pi/tribune.json doesn't exist", () => {
    expect(loadMagistrateConfig(tmpDir)).toEqual({});
  });

  it("reads magistrateModel and appellateModel when both are set", () => {
    fs.mkdirSync(path.join(tmpDir, ".pi"));
    fs.writeFileSync(
      path.join(tmpDir, ".pi", "tribune.json"),
      JSON.stringify({ magistrateModel: "anthropic/claude-haiku-5-5", appellateModel: "google/gemini-pro" }),
    );
    expect(loadMagistrateConfig(tmpDir)).toEqual({
      magistrateModel: "anthropic/claude-haiku-5-5",
      appellateModel: "google/gemini-pro",
    });
  });

  it("ignores non-string values for either field", () => {
    fs.mkdirSync(path.join(tmpDir, ".pi"));
    fs.writeFileSync(path.join(tmpDir, ".pi", "tribune.json"), JSON.stringify({ magistrateModel: 42, deny: ["Bash(rm:*)"] }));
    expect(loadMagistrateConfig(tmpDir)).toEqual({});
  });

  it("reads rollingDocketWindow, including an explicit 0 (ADR-0007 QST-ROLLING-DOCKET Option C -- fully stateless)", () => {
    fs.mkdirSync(path.join(tmpDir, ".pi"));
    fs.writeFileSync(path.join(tmpDir, ".pi", "tribune.json"), JSON.stringify({ rollingDocketWindow: 0 }));
    expect(loadMagistrateConfig(tmpDir)).toEqual({ rollingDocketWindow: 0 });
  });

  it("ignores a non-number rollingDocketWindow", () => {
    fs.mkdirSync(path.join(tmpDir, ".pi"));
    fs.writeFileSync(path.join(tmpDir, ".pi", "tribune.json"), JSON.stringify({ rollingDocketWindow: "eight" }));
    expect(loadMagistrateConfig(tmpDir)).toEqual({});
  });

  it("returns {} for malformed JSON instead of throwing", () => {
    fs.mkdirSync(path.join(tmpDir, ".pi"));
    fs.writeFileSync(path.join(tmpDir, ".pi", "tribune.json"), "{ not valid json");
    expect(loadMagistrateConfig(tmpDir)).toEqual({});
  });

  it("reads bearings: \"off\" and allowMagistrateBearingsToggle: false (ADR-0010 granular dual-agency ruling)", () => {
    fs.mkdirSync(path.join(tmpDir, ".pi"));
    fs.writeFileSync(path.join(tmpDir, ".pi", "tribune.json"), JSON.stringify({ bearings: "off", allowMagistrateBearingsToggle: false }));
    expect(loadMagistrateConfig(tmpDir)).toEqual({ bearings: "off", allowMagistrateBearingsToggle: false });
  });

  it("reads bearings: \"on\" and allowMagistrateBearingsToggle: true explicitly", () => {
    fs.mkdirSync(path.join(tmpDir, ".pi"));
    fs.writeFileSync(path.join(tmpDir, ".pi", "tribune.json"), JSON.stringify({ bearings: "on", allowMagistrateBearingsToggle: true }));
    expect(loadMagistrateConfig(tmpDir)).toEqual({ bearings: "on", allowMagistrateBearingsToggle: true });
  });

  it("ignores an invalid bearings value (anything other than \"on\"/\"off\") rather than defaulting silently to something unintended", () => {
    fs.mkdirSync(path.join(tmpDir, ".pi"));
    fs.writeFileSync(path.join(tmpDir, ".pi", "tribune.json"), JSON.stringify({ bearings: "maybe" }));
    expect(loadMagistrateConfig(tmpDir)).toEqual({});
  });

  it("reads groundingMode: \"fresh-rederive\" (ADR-0008 Explicitation item 3) -- a global setting, not per-Stipulation", () => {
    fs.mkdirSync(path.join(tmpDir, ".pi"));
    fs.writeFileSync(path.join(tmpDir, ".pi", "tribune.json"), JSON.stringify({ groundingMode: "fresh-rederive" }));
    expect(loadMagistrateConfig(tmpDir)).toEqual({ groundingMode: "fresh-rederive" });
  });

  it("ignores an invalid groundingMode value rather than defaulting silently to something unintended", () => {
    fs.mkdirSync(path.join(tmpDir, ".pi"));
    fs.writeFileSync(path.join(tmpDir, ".pi", "tribune.json"), JSON.stringify({ groundingMode: "yolo" }));
    expect(loadMagistrateConfig(tmpDir)).toEqual({});
  });
});
