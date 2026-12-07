/**
 * Pattern-matching primitives for Tier-1 rule evaluation.
 *
 * These approximate Claude Code's `.claude/settings.json` permission-rule
 * grammar closely enough to be genuinely compatible for the common cases
 * observed in real settings files (including this repo's own), while
 * erring toward over-matching (more things end up "ask"/"deny" than fewer)
 * rather than under-matching, since this is a security boundary.
 */
import * as path from "node:path";
import { isToolCallEventType, type ToolCallEvent } from "@earendil-works/pi-coding-agent";

const REGEX_SPECIAL = /[.+^${}()|[\]\\]/;

/**
 * Convert a path-style glob to an anchored RegExp: a single `*` matches
 * within one path segment (no `/`); `**` matches across segments, including
 * zero segments — so `docs/**` also matches `docs/x`, and a leading `**`
 * followed by a slash also matches with nothing before the slash (so it
 * matches bare `x`, not just `a/x`).
 */
export function pathGlobToRegExp(pattern: string): RegExp {
  let out = "";
  let i = 0;
  while (i < pattern.length) {
    const c = pattern[i];
    if (c === "*" && pattern[i + 1] === "*") {
      out += ".*";
      i += 2;
      if (pattern[i] === "/") i++;
      continue;
    }
    if (c === "*") {
      out += "[^/]*";
      i++;
      continue;
    }
    if (c === "?") {
      out += "[^/]";
      i++;
      continue;
    }
    out += REGEX_SPECIAL.test(c as string) ? `\\${c}` : c;
    i++;
  }
  return new RegExp(`^${out}$`);
}

/** Convert a shell-command-style glob to an anchored RegExp: `*` matches anything, including `/`. */
export function simpleGlobToRegExp(pattern: string): RegExp {
  let out = "";
  for (const c of pattern) {
    out += c === "*" ? ".*" : REGEX_SPECIAL.test(c) ? `\\${c}` : c;
  }
  return new RegExp(`^${out}$`);
}

/**
 * Match a Bash rule's parenthesized pattern against a command.
 *
 * - `"<prefix>:*"` — Claude Code's prefix-wildcard sugar: matches `<prefix>`
 *   exactly, or `<prefix>` followed by a space and anything.
 * - No `*` at all — exact match against the trimmed command.
 * - Any other `*` — a shell-glob match against the whole trimmed command.
 */
export function matchBashPattern(pattern: string, command: string): boolean {
  const trimmed = command.trim();
  if (pattern.endsWith(":*")) {
    const prefix = pattern.slice(0, -2);
    return trimmed === prefix || trimmed.startsWith(`${prefix} `);
  }
  if (!pattern.includes("*")) {
    return trimmed === pattern;
  }
  return simpleGlobToRegExp(pattern).test(trimmed);
}

/**
 * The path-like argument a given tool_call carries, if any.
 *
 * Narrows via `isToolCallEventType` rather than a `switch` on `toolName`:
 * `CustomToolCallEvent.toolName` is typed as plain `string`, which overlaps
 * every literal case label, so a direct `switch`/`===` narrow does not
 * actually exclude it (the Pi SDK documents this caveat on the type guard
 * itself).
 */
export function pathInputOf(event: ToolCallEvent): string | undefined {
  if (isToolCallEventType("read", event)) return event.input.path;
  if (isToolCallEventType("write", event)) return event.input.path;
  if (isToolCallEventType("edit", event)) return event.input.path;
  if (isToolCallEventType("grep", event)) return event.input.path;
  if (isToolCallEventType("find", event)) return event.input.path;
  if (isToolCallEventType("ls", event)) return event.input.path;
  return undefined;
}

/** Resolve a (possibly relative) tool input path into a matchable `{ relPath, basename }` pair. */
export function toMatchablePath(inputPath: string, cwd: string): { relPath: string; basename: string } {
  const abs = path.isAbsolute(inputPath) ? inputPath : path.resolve(cwd, inputPath);
  const relPath = path.relative(cwd, abs).split(path.sep).join("/");
  const basename = path.basename(abs);
  return { relPath, basename };
}

/**
 * Match a classic path-tool rule's pattern against a tool input path.
 *
 * A pattern containing `/` is matched against the path relative to `cwd`
 * (after stripping a leading `./`); a bare pattern with no `/` (e.g.
 * `.env*`, `package-lock.json`) is matched against the basename alone, so it
 * catches the file anywhere in the tree — the safer reading for a guardrail.
 */
export function matchPathPattern(pattern: string, inputPath: string, cwd: string): boolean {
  const normalized = pattern.startsWith("./") ? pattern.slice(2) : pattern;
  const { relPath, basename } = toMatchablePath(inputPath, cwd);
  if (normalized.includes("/")) {
    return pathGlobToRegExp(normalized).test(relPath);
  }
  return pathGlobToRegExp(normalized).test(basename);
}
