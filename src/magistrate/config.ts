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
  /**
   * Explicit escape hatch (default `false`): let a configured
   * `magistrateModel` stand even when it shares the Worker's own family,
   * for a deliberately single-provider offline/enterprise setup. Default
   * `false` means `selectBenchModel` falls through to a cross-family
   * candidate instead — a pinned `magistrateModel` left over from a
   * single-family repo (Assay 5's live catch, 2026-12-11: `anthropic/
   * claude-haiku-5.5` pinned as Magistrate over an `anthropic/
   * claude-opus-5.5` Worker the moment a same-family teammate opened the
   * same project) would otherwise silently defeat cross-family
   * separation for anyone sharing that committed config.
   */
  allowSameFamilyMagistrate?: boolean;
  /**
   * ADR-0007 QST-ROLLING-DOCKET, Option B: how many of this session's own
   * prior Co-Pilot cases to show ambiently as `[#n · tool · effect ·
   * whyThisCall]`. `0` degrades cleanly to Option C (fully stateless —
   * no ambient docket at all, though `docket_case_get`/`docket_case_search`
   * stay available on demand regardless). Defaults to
   * `DEFAULT_ROLLING_DOCKET_WINDOW` (`src/magistrate/docket.ts`) when unset.
   */
  rollingDocketWindow?: number;
  /**
   * ADR-0010#QST-BEARINGS-PRESENCE, Jérémie's own granular dual-agency
   * ruling: the human's own outer gate on `<situational_bearings>`.
   * `"off"` turns it off entirely — unconditionally, not subordinate to
   * the Magistrate's own `bearingsToggle` field. Unset (the default)
   * means "surfaced when `pi-bearings` is installed," same as `"on"`.
   */
  bearings?: "on" | "off";
  /**
   * Whether the Magistrate itself may flip its own per-session
   * `<situational_bearings>` display via `MagistrateJudgment`'s optional
   * `bearingsToggle` field (`src/magistrate/bearings-contract.ts`'s
   * `resolveBearingsDisplayMode`). Default `true` — Jérémie's own ruling
   * explicitly defaults this to "Magistrate can make these changes,"
   * with `bearings: "off"` above as the human's own override that stays
   * absolute regardless of this setting.
   */
  allowMagistrateBearingsToggle?: boolean;
  /**
   * ADR-0008#QST-STIPULATIONS-STORE, Option A (the opt-in "shallow end"):
   * whether to treat hierarchical `CLAUDE.md`/`AGENTS.md` files (repo root
   * down to `cwd`) as baseline Magistrate ground truth. Default `false`
   * per Jérémie's own ruling (Gloaguen et al., arXiv:2602.11988: generic
   * context files often add token cost without curation) -- read here,
   * but NOT YET ACTED ON anywhere: this field exists for a future
   * increment to consume once that ingestion is actually built.
   */
  trustContextFiles?: boolean;
  /**
   * ADR-0008#QST-STIPULATIONS-STORE, Explicitation item 3: default
   * `"attested-cache"` (unset counts as this) lets the Magistrate read
   * `<stipulations>` and `<icl_precedents>` as cached, hash-verified
   * claims. `"fresh-rederive"` (`"supersecure"`, or `/tribune mode
   * fresh-rederive`) SUSPENDS both blocks entirely from `SYSTEM_PROMPT`
   * for a high-assurance audit, forcing the Magistrate to re-derive
   * every tool/script fact itself via live Witness Probes
   * (`stipulation_diff_get`, `read_project_doc`, `justfile_recipe_get`,
   * `git_log_recent`, ...) instead of trusting any cached claim --
   * deliberately global, not per-Stipulation (Facet 4's catch,
   * 2026-12-30: a per-Stipulation flag that injected a referenced
   * file's own live bytes into the cached, maximally-trusted
   * `<stipulations>` block was itself a prompt-injection vector, not a
   * "high assurance" feature).
   */
  groundingMode?: "attested-cache" | "fresh-rederive";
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
    if (typeof record.allowSameFamilyMagistrate === "boolean") config.allowSameFamilyMagistrate = record.allowSameFamilyMagistrate;
    if (typeof record.rollingDocketWindow === "number") config.rollingDocketWindow = record.rollingDocketWindow;
    if (record.bearings === "on" || record.bearings === "off") config.bearings = record.bearings;
    if (typeof record.allowMagistrateBearingsToggle === "boolean") config.allowMagistrateBearingsToggle = record.allowMagistrateBearingsToggle;
    if (typeof record.trustContextFiles === "boolean") config.trustContextFiles = record.trustContextFiles;
    if (record.groundingMode === "attested-cache" || record.groundingMode === "fresh-rederive") config.groundingMode = record.groundingMode;
    return config;
  } catch {
    // Malformed JSON is already surfaced as a warning by loadStatuteConfig's
    // own read of the same file; silently returning {} here just means
    // Tier 2 falls back to auto-selection instead of double-warning.
    return {};
  }
}
