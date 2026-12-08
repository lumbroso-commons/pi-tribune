/**
 * Reads `tribune.magistrateModel` / `tribune.appellateModel` from `.pi/tribune.json`
 * (ADR-0001 §Decision item 3: "user-overridable via `tribune.magistrateModel` /
 * `tribune.appellateModel`"). Kept separate from `src/statute/rules.ts` —
 * that loader parses Tier-1 permission rules, not Tier-2/3 bench config.
 */
import * as fs from "node:fs";
import * as path from "node:path";

export interface MagistrateConfig {
  magistrateModel?: string;
  appellateModel?: string;
}

export function loadMagistrateConfig(cwd: string): MagistrateConfig {
  let text: string;
  try {
    text = fs.readFileSync(path.join(cwd, ".pi", "tribune.json"), "utf8");
  } catch {
    return {};
  }
  try {
    const parsed = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null) return {};
    const record = parsed as Record<string, unknown>;
    const config: MagistrateConfig = {};
    if (typeof record.magistrateModel === "string") config.magistrateModel = record.magistrateModel;
    if (typeof record.appellateModel === "string") config.appellateModel = record.appellateModel;
    return config;
  } catch {
    // Malformed JSON is already surfaced as a warning by loadStatuteConfig's
    // own read of the same file; silently returning {} here just means
    // Tier 2 falls back to auto-selection instead of double-warning.
    return {};
  }
}
