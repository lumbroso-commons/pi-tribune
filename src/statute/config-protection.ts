/**
 * Human-overridable harness-config protection (`QST-CONFIG-SACROSANCTITAS`
 * → Option A with explicit human override, Jérémie Lumbroso's ruling,
 * `ADR-0003`, 2026-12-11).
 *
 * A guardrail whose own rulebook is writable by the Worker it's guarding
 * violates the whole point of *sacrosanctitas* — this protects `<cwd>/.pi/
 * tribune.json`, `<cwd>/.claude/settings.json`, and `<cwd>/.claude/
 * settings.local.json` against agent-driven `write`/`edit`/bash mutation
 * by default, while keeping `read` open by default too (so an agent can
 * still honestly see why a call was blocked).
 *
 * Deliberately a *separate* module from `self-protection.ts`, not folded
 * into it: everything in `self-protection.ts` is absolutely
 * non-overridable by design (that file's own header comment says so), but
 * Jérémie's ruling here is explicitly the opposite — a human **can** grant
 * an agent access to one of these exact files, provided the allowing rule
 * names the literal filename (`Edit(.claude/settings.json)`), never a
 * broad directory wildcard (`Edit(./.claude/**)` or `Write(**)`). Mixing a
 * conditionally-overridable protection into a file whose whole contract is
 * "nothing overrides this" would blur an invariant `self-protection.ts`
 * depends on staying crisp.
 *
 * Chases symlinks via `self-protection.ts`'s own `resolveRealish` (shared,
 * not re-derived) and checks a path *suffix* rather than requiring the
 * call to land inside `cwd` — `Write("innocent-link.json")`, where that
 * name is a symlink pointing at `.pi/tribune.json`, previously bypassed
 * protection entirely just by never literally spelling the real file's
 * name; so did any sibling repo's own `.pi/tribune.json`/`.claude/
 * settings*.json` reached via an absolute path or a `../`-escaping
 * relative one, since the old check discarded anything outside `cwd`
 * outright (Lumen 4's live stress-test catch, `ADR-0004#QST-TIER1-BYPASS-
 * FIXES`, 2026-12-11). The ADR-0003 ruling was scoped to these three exact
 * filenames, never to "only inside this project."
 */
import * as path from "node:path";
import { isToolCallEventType, type ToolCallEvent } from "@earendil-works/pi-coding-agent";
import { pathInputOf } from "./match.ts";
import { resolveRealish } from "./self-protection.ts";
import type { PermissionRule, PermissionRuleSet } from "./types.ts";

/** Relative to `cwd`, POSIX-style (matching `matchPathPattern`'s own `relPath` convention). */
const PROTECTED_CONFIG_PATHS: readonly string[] = [".pi/tribune.json", ".claude/settings.json", ".claude/settings.local.json"];

/**
 * True only for a rule that names `protectedPath` *exactly* — no glob, no
 * directory wildcard, no bare basename, and no `?` single-character
 * wildcard either (`simpleGlobToRegExp` treats `?` as a wildcard too).
 * `Edit(.claude/settings.json)` qualifies; `Edit(./.claude/**)`,
 * `Write(**)`, `Edit(settings.json)` (ambiguous — could be any
 * `settings.json` anywhere), and `Edit(settings?json)` do not.
 */
function namesExactly(rule: PermissionRule, protectedPath: string): boolean {
  if (rule.pattern === undefined || rule.pattern.includes("*") || rule.pattern.includes("?")) return false;
  const normalized = rule.pattern.startsWith("./") ? rule.pattern.slice(2) : rule.pattern;
  return normalized === protectedPath;
}

/**
 * True when `rules.ask`/`rules.allow` (never `rules.deny` — a `deny` rule
 * for one tool must never be read as granting an override for a *different*
 * tool against the same file) hold a rule that both names `protectedPath`
 * exactly AND matches the tool actually being invoked: a file-tool call
 * (`read`/`write`/`edit`) needs a same-tool rule naming the file exactly
 * (Jérémie's own wording, `ADR-0003#QST-CONFIG-SACROSANCTITAS`: "a specific
 * rule for that file containing the file name needs to exist **with a
 * corresponding read or write rule**"); a `bash` call needs a `bash` rule
 * whose pattern is a *command* pattern, so it can only be checked by
 * literal-substring containment of `protectedPath`, not exact equality.
 */
function hasExplicitOverride(rules: PermissionRuleSet, protectedPath: string, toolName: string): boolean {
  const candidates = [...rules.ask, ...rules.allow];
  if (toolName === "bash") {
    return candidates.some((rule) => rule.tool === "bash" && rule.pattern !== undefined && rule.pattern.includes(protectedPath));
  }
  return candidates.some((rule) => rule.tool === toolName && namesExactly(rule, protectedPath));
}

/** POSIX-separated, matching `PROTECTED_CONFIG_PATHS`' own convention. */
function toPosix(p: string): string {
  return p.split(path.sep).join("/");
}

/**
 * The exact `PROTECTED_CONFIG_PATHS` entry `absPath` resolves onto —
 * checked against both the naive path and its symlink-resolved real path
 * (`resolveRealish`), and as a path *suffix* rather than requiring `cwd`
 * containment, so a symlink alias and a sibling repo's own config file are
 * both caught. `undefined` when `absPath` doesn't land on any of them.
 */
function matchedProtectedPath(absPath: string): string | undefined {
  const real = resolveRealish(absPath);
  for (const candidate of real === absPath ? [absPath] : [absPath, real]) {
    const posix = toPosix(candidate);
    const hit = PROTECTED_CONFIG_PATHS.find((p) => posix === p || posix.endsWith(`/${p}`));
    if (hit !== undefined) return hit;
  }
  return undefined;
}

/**
 * Returns a block reason when a protected harness config file is being
 * mutated (or read, if `allowHarnessSettingRead` is `false`) without an
 * explicit per-file override rule — else `undefined` (not protected here,
 * continue to ordinary rule evaluation).
 */
export function checkConfigFileProtection(event: ToolCallEvent, cwd: string, rules: PermissionRuleSet, allowHarnessSettingRead: boolean): string | undefined {
  const pathLike = pathInputOf(event);
  if (pathLike !== undefined) {
    const abs = path.isAbsolute(pathLike) ? pathLike : path.resolve(cwd, pathLike);
    const protectedPath = matchedProtectedPath(abs);
    if (protectedPath !== undefined) {
      const isRead = isToolCallEventType("read", event);
      if (isRead && allowHarnessSettingRead) return undefined;
      if (hasExplicitOverride(rules, protectedPath, event.toolName)) return undefined;
      return `${protectedPath} is a harness config file and is self-protected against ${event.toolName} by default; grant access explicitly with a rule naming this exact file (e.g. "${isRead ? "Read" : "Edit"}(${protectedPath})"), never a directory wildcard, if you really mean it.`;
    }
  }
  if (isToolCallEventType("bash", event)) {
    const command = event.input.command;
    for (const protectedPath of PROTECTED_CONFIG_PATHS) {
      if (!command.includes(protectedPath)) continue;
      if (hasExplicitOverride(rules, protectedPath, "bash")) continue;
      return `This command references ${protectedPath}, a harness config file self-protected by default; grant access explicitly with a rule naming this exact file, never a directory wildcard, if you really mean it.`;
    }
  }
  return undefined;
}
