/**
 * Parsing `.claude/settings.json` `permissions.{allow,ask,deny}` and the
 * optional `.pi/tribune.json` override, into `PermissionRule`s (ADR-0001
 * §Decision item 1).
 */
import * as fs from "node:fs";
import * as path from "node:path";
import type { PermissionMode, PermissionRule, PermissionRuleSet, PiToolName, StatuteConfig } from "./types.ts";

const CLASSIC_TOOL_MAP: Record<string, PiToolName> = {
  bash: "bash",
  read: "read",
  write: "write",
  edit: "edit",
  glob: "find",
  grep: "grep",
  ls: "ls",
};

const RULE_PATTERN = /^([A-Za-z_][A-Za-z0-9_]*)(?:\((.*)\))?$/;

/** Parse one raw rule string, e.g. `"Bash(rm:*)"` or `"mcp__playwright__browser_click"`. */
export function parseRule(raw: string): PermissionRule {
  const trimmed = raw.trim();
  // An mcp__ rule (bare, or with a trailing `*` wildcard) doesn't follow the
  // classic `Tool(pattern)` grammar at all, so it's handled before
  // RULE_PATTERN — whose head group excludes `*` and would otherwise fail
  // to match "mcp__playwright__*" entirely, silently dropping the wildcard.
  if (trimmed.startsWith("mcp__")) {
    return { raw: trimmed, mcpPattern: trimmed };
  }
  const match = RULE_PATTERN.exec(trimmed);
  if (!match) {
    return { raw: trimmed };
  }
  const head = match[1] as string;
  const pattern = match[2];
  const tool = CLASSIC_TOOL_MAP[head.toLowerCase()];
  if (!tool) {
    // Unrecognized tool name (e.g. a Claude-Code-only tool like WebFetch that
    // has no Pi tool_call equivalent): kept for provenance, never matches.
    return { raw: trimmed };
  }
  return pattern === undefined ? { raw: trimmed, tool } : { raw: trimmed, tool, pattern };
}

/**
 * `expandEditToWrite` implements `QST-EDIT-WRITE-COMPAT` -> Option A
 * (Jérémie's ruling, ADR-0003, 2026-12-11): Claude Code consolidated its
 * own `Write(...)` rule into `Edit(...)`, so a modern `.claude/
 * settings.json` (including this repo's own) has `Edit(...)` entries and
 * no `Write(...)` at all — every benign `write` call previously fell
 * through `allow` to Tier 2, and a configured `Edit(...)` `deny` rule
 * failed to block the exact same mutation via `write` instead. Scoped to
 * `.claude/settings.json` only (never `.pi/tribune.json`, which stays
 * surgical about `Edit` vs `Write` — deliberately not reflexively
 * adopting another vendor's own conflation into Pi's own native config
 * grammar, per Jérémie's own framing of the decision) and opt-outable via
 * `.pi/tribune.json`'s `"claudeEditImpliesWrite": false`.
 */
function parseRuleList(value: unknown, into: PermissionRule[], expandEditToWrite: boolean): void {
  if (!Array.isArray(value)) return;
  for (const entry of value) {
    if (typeof entry !== "string") continue;
    const rule = parseRule(entry);
    into.push(rule);
    if (expandEditToWrite && rule.tool === "edit") {
      into.push({ ...rule, tool: "write" });
    }
  }
}

function readJsonIfExists(file: string, warnings: string[]): Record<string, unknown> | undefined {
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return undefined;
  }
  try {
    const parsed = JSON.parse(text);
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : undefined;
  } catch (err) {
    warnings.push(`${file} is not valid JSON and was ignored: ${(err as Error).message}`);
    return undefined;
  }
}

/**
 * Load and merge `.claude/settings.json` and `.pi/tribune.json` from `cwd`.
 *
 * `.pi/tribune.json` may hold its rules either under a top-level `permissions`
 * key (matching `.claude/settings.json`'s shape) or flat at the top level
 * (`{ "deny": [...], "ask": [...], "allow": [...] }`); both are accepted.
 */
export function loadStatuteConfig(cwd: string): StatuteConfig {
  const warnings: string[] = [];
  const settings = readJsonIfExists(path.join(cwd, ".claude", "settings.json"), warnings);
  const tribune = readJsonIfExists(path.join(cwd, ".pi", "tribune.json"), warnings);

  // Default on (Jérémie's ruling expects zero-config Anthropic
  // compatibility); .pi/tribune.json can opt out explicitly.
  const claudeEditImpliesWrite = tribune?.claudeEditImpliesWrite !== false;

  const rules: PermissionRuleSet = { deny: [], ask: [], allow: [] };
  for (const [source, isClaudeSettings] of [
    [settings, true],
    [tribune, false],
  ] as const) {
    if (!source) continue;
    const permissions = (typeof source.permissions === "object" && source.permissions !== null ? source.permissions : source) as Record<
      string,
      unknown
    >;
    const expand = isClaudeSettings && claudeEditImpliesWrite;
    parseRuleList(permissions.deny, rules.deny, expand);
    parseRuleList(permissions.ask, rules.ask, expand);
    parseRuleList(permissions.allow, rules.allow, expand);
  }

  // .pi/tribune.json is pi-tribune's own, more specific config file, and
  // is documented elsewhere as the override layer on top of a possibly
  // shared/imported .claude/settings.json -- but permissionMode had the
  // precedence backwards, letting .claude/settings.json win whenever both
  // set it (Lumen 4's live catch, ADR-0003, 2026-12-11). Rule lists
  // themselves are unaffected: deny/ask/allow are merged from both files
  // above, never one replacing the other, so only this single scalar
  // setting needed the fix.
  const modeRaw = tribune?.permissionMode ?? settings?.permissionMode;
  const mode: PermissionMode = modeRaw === "auto" ? "auto" : "careful";

  // QST-CONFIG-SACROSANCTITAS (Jérémie's ruling, ADR-0003, 2026-12-11):
  // default true -- read stays open even without an explicit override
  // rule; ".pi/tribune.json"'s own "allowHarnessSettingRead": false also
  // requires one for read.
  const allowHarnessSettingRead = tribune?.allowHarnessSettingRead !== false;

  return { mode, rules, warnings, allowHarnessSettingRead };
}
