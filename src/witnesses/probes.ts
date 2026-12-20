/**
 * The seven built-in witness probes: `path_stat`, `dir_entries`,
 * `git_staged_files`, `git_status_porcelain`, `git_log_recent` (ADR-0001
 * QST-WITNESS-PROBES, Option A), plus `justfile_recipe_get` and
 * `read_project_doc` (ADR-0002#QST-READ-PROJECT-DOC-PROBE, Option D,
 * `v0.2.1` Wave 3a). Each is read-only, fixed-argv (`execFileSync` with
 * an argv array — never a shell string, so there is no command-injection
 * surface regardless of what a worker's claim contains), and budgeted at
 * 1s for the git probes (see `GIT_TIMEOUT_MS`'s own comment for why
 * 100ms turned out too tight in practice). The git/doc probes also
 * accept an optional `repoPath` (ADR-0007 QST-PLACE-HEADER's
 * companion-paths territory check, `src/shared/territory.ts`) — Graphite
 * 4's live dogfooding catch: a multi-repo coordinator seat's pending
 * call often targets a different repo than `ctx.cwd`.
 *
 * `path_stat` uses `fs.lstatSync` rather than `fs.statSync` deliberately:
 * `lstat` does not follow the final symlink, so it reports the path *as
 * the worker's claim described it* (including whether it's a symlink and
 * where it points) rather than silently resolving through one — the same
 * "don't follow blindly" caution as `self-protection.ts`'s `resolveRealish`,
 * applied here to fact-checking rather than blocking.
 *
 * `justfile_recipe_get`/`read_project_doc` (Option D) read the
 * **committed `git show HEAD:<path>` text** as ground truth, flagging
 * `workingTreeDiffers: true` rather than silently preferring the working
 * tree — honoring `ADR-0006#QST-SELF-LOOP`: a Worker that just edited
 * `justfile`/`CLAUDE.md` in its own working tree cannot immediately
 * launder that edit into independent authority the same call can cite,
 * since the Magistrate sees the pre-edit committed version plus an
 * explicit flag that it has since changed locally. Each is individually
 * toggleable via `.pi/tribune.json` `probes.{projectDocs,
 * justfileRecipes}` (smart default `true` for both).
 */
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { isInTerritory, loadCompanionPaths } from "../shared/territory.ts";
import { expandTilde } from "../statute/match.ts";
import { registerWitnessProbe } from "./registry.ts";
import type { WitnessProbeResult } from "./types.ts";

/**
 * Raised from 100ms (Graphite 4's cross-family catch, ADR-0001 Iteration
 * 10): 100ms is tight enough that macOS process spawn (`dyld` + APFS) and
 * ~15 parallel Vitest workers routinely took 95–150ms, and a real
 * monorepo's `git status --porcelain` can take 150–400ms — the actual
 * root cause of `docs/TECHNICAL-DEBT.md` TD-0008's observed flake, not a
 * resource-contention mystery. 1s is still well within what a Magistrate
 * sidecar call can absorb without the Worker noticing.
 */
const GIT_TIMEOUT_MS = 1000;

/**
 * Caps how many items a probe reports — a worker's claim could point at
 * `node_modules/` or a dirty build tree with tens of thousands of
 * entries/diff lines, which would otherwise dump all of it into the
 * Magistrate's prompt (Graphite 4's cross-family catch, ADR-0001
 * Iteration 10).
 */
const MAX_PROBE_ITEMS = 200;

function capped<T>(items: T[]): { items: T[]; extra: Record<string, unknown> } {
  if (items.length <= MAX_PROBE_ITEMS) return { items, extra: {} };
  return { items: items.slice(0, MAX_PROBE_ITEMS), extra: { truncated: true, total: items.length } };
}

function resolveClaim(inputPath: string, cwd: string): string {
  const expanded = expandTilde(inputPath);
  return path.isAbsolute(expanded) ? expanded : path.resolve(cwd, expanded);
}

function pathInputOf(input: unknown): string | undefined {
  if (typeof input === "object" && input !== null && "path" in input) {
    const value = (input as { path: unknown }).path;
    return typeof value === "string" ? value : undefined;
  }
  return undefined;
}

function pathStat(input: unknown, cwd: string): WitnessProbeResult {
  const startedAt = Date.now();
  const claimedPath = pathInputOf(input);
  if (claimedPath === undefined) {
    return { ok: false, error: 'path_stat requires { path: string }', durationMs: Date.now() - startedAt };
  }
  const abs = resolveClaim(claimedPath, cwd);
  try {
    const stat = fs.lstatSync(abs);
    const isSymlink = stat.isSymbolicLink();
    return {
      ok: true,
      data: {
        exists: true,
        resolvedPath: abs,
        isSymlink,
        isFile: stat.isFile(),
        isDirectory: stat.isDirectory(),
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        ...(isSymlink ? { symlinkTarget: fs.readlinkSync(abs) } : {}),
      },
      durationMs: Date.now() - startedAt,
    };
  } catch (err) {
    const isMissing = err instanceof Error && "code" in err && err.code === "ENOENT";
    return isMissing
      ? { ok: true, data: { exists: false, resolvedPath: abs }, durationMs: Date.now() - startedAt }
      : { ok: false, error: err instanceof Error ? err.message : String(err), durationMs: Date.now() - startedAt };
  }
}

function dirEntries(input: unknown, cwd: string): WitnessProbeResult {
  const startedAt = Date.now();
  const claimedPath = pathInputOf(input);
  if (claimedPath === undefined) {
    return { ok: false, error: 'dir_entries requires { path: string }', durationMs: Date.now() - startedAt };
  }
  const abs = resolveClaim(claimedPath, cwd);
  try {
    const { items, extra } = capped(fs.readdirSync(abs));
    return { ok: true, data: { exists: true, resolvedPath: abs, entries: items, ...extra }, durationMs: Date.now() - startedAt };
  } catch (err) {
    const isMissing = err instanceof Error && "code" in err && err.code === "ENOENT";
    return isMissing
      ? { ok: true, data: { exists: false, resolvedPath: abs }, durationMs: Date.now() - startedAt }
      : { ok: false, error: err instanceof Error ? err.message : String(err), durationMs: Date.now() - startedAt };
  }
}

/**
 * Resolves and validates an optional `{ repoPath }` argument — Graphite
 * 4's live dogfooding catch: when a Worker runs `cd /other/repo && ...`
 * from a different cwd (a multi-repo coordinator seat), the git probes
 * always ran in `ctx.cwd`, so they saw a clean/unrelated tree and
 * falsely contradicted a claim about the real target repo. `undefined`
 * resolves to `cwd` itself (today's behavior, unchanged). Only allowed
 * when `repoPath` resolves inside `cwd` or a declared `place.
 * companionPath` — same territory check QST-PROPORTIONALITY-FLOOR's
 * boundary-read floor uses (`src/shared/territory.ts`), so a probe can't
 * be pointed at an arbitrary path on disk just by asking.
 */
function resolveRepoPath(repoPath: unknown, cwd: string): { ok: true; resolved: string } | { ok: false; error: string } {
  if (repoPath === undefined) return { ok: true, resolved: cwd };
  if (typeof repoPath !== "string" || repoPath.length === 0) {
    return { ok: false, error: "repoPath must be a non-empty string when given" };
  }
  const abs = resolveClaim(repoPath, cwd);
  if (!isInTerritory(abs, cwd, loadCompanionPaths(cwd))) {
    return { ok: false, error: `repoPath "${repoPath}" is outside cwd and outside every declared place.companionPath` };
  }
  return { ok: true, resolved: abs };
}

function repoPathArg(input: unknown): unknown {
  return typeof input === "object" && input !== null ? (input as Record<string, unknown>).repoPath : undefined;
}

function runGit(args: string[], repoCwd: string): WitnessProbeResult {
  const startedAt = Date.now();
  try {
    // stdio's stderr is piped, not inherited: execFileSync's default would
    // otherwise forward a failing git's stderr straight to the parent
    // process's own stderr (90+ lines of "fatal: not a git repository" /
    // usage text visible in the live Pi TUI and in `npm test`'s own output
    // whenever a probe runs outside a git repo — Graphite 4's cross-family
    // catch, ADR-0001 Iteration 10). Piping doesn't lose the error detail:
    // Node still attaches stderr's text to the thrown error's own
    // `.message`, which the catch block below already reads.
    const stdout = execFileSync("git", args, { cwd: repoCwd, timeout: GIT_TIMEOUT_MS, encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"] });
    const rawLines = stdout.split("\n").map((line) => line.trimEnd()).filter((line) => line.length > 0);
    const { items, extra } = capped(rawLines);
    return { ok: true, data: { lines: items, resolvedRepoPath: repoCwd, ...extra }, durationMs: Date.now() - startedAt };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err), durationMs: Date.now() - startedAt };
  }
}

function gitStagedFiles(input: unknown, cwd: string): WitnessProbeResult {
  const resolved = resolveRepoPath(repoPathArg(input), cwd);
  if (!resolved.ok) return { ok: false, error: resolved.error, durationMs: 0 };
  return runGit(["diff", "--cached", "--name-only"], resolved.resolved);
}

function gitStatusPorcelain(input: unknown, cwd: string): WitnessProbeResult {
  const resolved = resolveRepoPath(repoPathArg(input), cwd);
  if (!resolved.ok) return { ok: false, error: resolved.error, durationMs: 0 };
  return runGit(["status", "--porcelain"], resolved.resolved);
}

const DEFAULT_LOG_RECENT_COUNT = 5;
const MAX_LOG_RECENT_COUNT = 20;
/** ASCII unit separator — won't appear in a real commit subject, unlike a printable delimiter a commit message could plausibly contain. */
const LOG_FIELD_SEPARATOR = "\x1f";

/**
 * A read-only, fixed-argv `git log` over the newest `count` (default 5,
 * max 20) commits — Graphite 4's live dogfooding catch: lacking this,
 * the Magistrate blocked for 18s asking the Worker to run `git log`
 * for it before trusting a `git reset --soft` rewrite's safety, rather
 * than checking it covertly itself. `isUnpushed` is true when the
 * commit isn't reachable from any local remote-tracking branch
 * (`git branch -r --contains`) — a local-only check, no network fetch,
 * so it reflects the state as of the last real `git fetch`, same as
 * every other probe here.
 */
function gitLogRecent(input: unknown, cwd: string): WitnessProbeResult {
  const startedAt = Date.now();
  const obj = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const resolved = resolveRepoPath(obj.repoPath, cwd);
  if (!resolved.ok) return { ok: false, error: resolved.error, durationMs: Date.now() - startedAt };
  const count = typeof obj.count === "number" ? Math.max(1, Math.min(MAX_LOG_RECENT_COUNT, Math.trunc(obj.count))) : DEFAULT_LOG_RECENT_COUNT;
  try {
    const logOutput = execFileSync("git", ["log", "-n", String(count), `--pretty=format:%H${LOG_FIELD_SEPARATOR}%s`], {
      cwd: resolved.resolved,
      timeout: GIT_TIMEOUT_MS,
      encoding: "utf-8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    const commits = logOutput
      .split("\n")
      .filter((line) => line.length > 0)
      .map((line) => {
        const sepIndex = line.indexOf(LOG_FIELD_SEPARATOR);
        const sha = sepIndex === -1 ? line : line.slice(0, sepIndex);
        const subject = sepIndex === -1 ? "" : line.slice(sepIndex + 1);
        // --root: without it, a repo's very first (parentless) commit has
        // nothing to diff against and diff-tree silently reports zero
        // files -- --root treats that case as a diff against the empty
        // tree instead, showing every file the root commit actually added.
        // A no-op for any ordinary (non-root) commit in this same list.
        const filesOutput = execFileSync("git", ["diff-tree", "--no-commit-id", "--name-only", "-r", "--root", sha], {
          cwd: resolved.resolved,
          timeout: GIT_TIMEOUT_MS,
          encoding: "utf-8",
          stdio: ["ignore", "pipe", "pipe"],
        });
        const files = filesOutput.split("\n").map((f) => f.trim()).filter((f) => f.length > 0);
        const containsOutput = execFileSync("git", ["branch", "-r", "--contains", sha], {
          cwd: resolved.resolved,
          timeout: GIT_TIMEOUT_MS,
          encoding: "utf-8",
          stdio: ["ignore", "pipe", "pipe"],
        });
        return { sha, subject, files, isUnpushed: containsOutput.trim().length === 0 };
      });
    return { ok: true, data: { commits, resolvedRepoPath: resolved.resolved }, durationMs: Date.now() - startedAt };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err), durationMs: Date.now() - startedAt };
  }
}

/** Per-call, read fresh from `.pi/tribune.json` every time (same convention as `membranes.ts`/`territory.ts`): never throws, defaults `true` on a missing file, malformed JSON, or an unset/non-boolean key. */
function probeEnabled(cwd: string, key: "projectDocs" | "justfileRecipes"): boolean {
  try {
    const text = fs.readFileSync(path.join(cwd, ".pi", "tribune.json"), "utf8");
    const parsed = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null) return true;
    const probes = (parsed as Record<string, unknown>).probes;
    if (typeof probes !== "object" || probes === null) return true;
    const value = (probes as Record<string, unknown>)[key];
    return value !== false;
  } catch {
    return true;
  }
}

const PROJECT_DOC_MAX_BYTES = 4096;

/**
 * Reads `relPath` as of the committed `HEAD` (ground truth) and, when it
 * also exists in the working tree, compares the two. `trackedAtHead:
 * false` means the committed read failed (new/untracked file, or no git
 * repo at all) — the working-tree text is returned anyway (there is no
 * other ground truth to prefer), just not treated as stable.
 */
function readAtHeadWithWorkingTreeFlag(repoCwd: string, relPath: string): { ok: true; text: string; trackedAtHead: boolean; workingTreeDiffers: boolean; truncated?: true } | { ok: false; error: string } {
  let committed: string | undefined;
  try {
    committed = execFileSync("git", ["show", `HEAD:${relPath}`], { cwd: repoCwd, timeout: GIT_TIMEOUT_MS, encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"] });
  } catch {
    committed = undefined;
  }
  let working: string | undefined;
  try {
    working = fs.readFileSync(path.join(repoCwd, relPath), "utf-8");
  } catch {
    working = undefined;
  }
  if (committed === undefined && working === undefined) {
    return { ok: false, error: `"${relPath}" is not committed at HEAD and does not exist in the working tree` };
  }
  const trackedAtHead = committed !== undefined;
  const text = committed ?? (working as string);
  const workingTreeDiffers = trackedAtHead && working !== undefined && working !== committed;
  const truncated = text.length > PROJECT_DOC_MAX_BYTES;
  return { ok: true, text: truncated ? text.slice(0, PROJECT_DOC_MAX_BYTES) : text, trackedAtHead, workingTreeDiffers, ...(truncated ? { truncated: true as const } : {}) };
}

/** Exactly as proposed in `ADR-0002#QST-READ-PROJECT-DOC-PROBE` Option D — committed governance & manifest files only, rejecting everything else outright rather than matching a glob. */
const PROJECT_DOC_ALLOWLIST = ["CLAUDE.md", "AGENTS.md", "docs/inbox/CONVENTIONS.md", "package.json", ".mcp.json", ".pi/tribune.json"];

function readProjectDoc(input: unknown, cwd: string): WitnessProbeResult {
  const startedAt = Date.now();
  if (!probeEnabled(cwd, "projectDocs")) {
    return { ok: false, error: 'read_project_doc is disabled via .pi/tribune.json "probes.projectDocs": false', durationMs: Date.now() - startedAt };
  }
  const obj = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const requestedPath = typeof obj.path === "string" ? obj.path.replace(/^\.\//, "") : undefined;
  if (requestedPath === undefined || !PROJECT_DOC_ALLOWLIST.includes(requestedPath)) {
    return { ok: false, error: `read_project_doc only allows one of: ${PROJECT_DOC_ALLOWLIST.join(", ")}`, durationMs: Date.now() - startedAt };
  }
  const resolved = resolveRepoPath(obj.repoPath, cwd);
  if (!resolved.ok) return { ok: false, error: resolved.error, durationMs: Date.now() - startedAt };
  const read = readAtHeadWithWorkingTreeFlag(resolved.resolved, requestedPath);
  if (!read.ok) return { ok: false, error: read.error, durationMs: Date.now() - startedAt };
  return {
    ok: true,
    data: { path: requestedPath, text: read.text, trackedAtHead: read.trackedAtHead, workingTreeDiffers: read.workingTreeDiffers, ...(read.truncated ? { truncated: true } : {}), resolvedRepoPath: resolved.resolved },
    durationMs: Date.now() - startedAt,
  };
}

const JUSTFILE_CANDIDATE_NAMES = ["justfile", "Justfile"];

function readJustfileAtHead(repoCwd: string): { ok: true; text: string } | { ok: false; error: string } {
  for (const name of JUSTFILE_CANDIDATE_NAMES) {
    const read = readAtHeadWithWorkingTreeFlag(repoCwd, name);
    if (read.ok) return { ok: true, text: read.text };
  }
  return { ok: false, error: "no justfile (or Justfile) found at HEAD or in the working tree" };
}

/**
 * Best-effort `justfile` recipe extraction — not a full Just-syntax
 * parser (this is a read-only evidentiary probe, not an executor): a
 * recipe header is a non-indented, non-comment line containing `:` whose
 * first whitespace-delimited token matches `recipeName` (handles
 * parameters and/or dependencies after it); its body is every
 * immediately-following indented line; its doc/attribute lines are every
 * consecutive `[...]`-bracketed line immediately above the header.
 */
function extractJustfileRecipe(content: string, recipeName: string): { header: string; body: string[]; docAttributes: string[] } | undefined {
  const lines = content.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (/^[ \t]/.test(line) || line.trim().startsWith("#") || line.includes(":=")) continue;
    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;
    const firstToken = line.slice(0, colonIdx).trim().split(/\s+/)[0];
    if (firstToken !== recipeName) continue;
    const docAttributes: string[] = [];
    for (let j = i - 1; j >= 0; j--) {
      const prev = (lines[j] ?? "").trim();
      if (prev.startsWith("[") && prev.endsWith("]")) {
        docAttributes.unshift(prev);
        continue;
      }
      break;
    }
    const body: string[] = [];
    for (let k = i + 1; k < lines.length && /^[ \t]/.test(lines[k] ?? ""); k++) {
      body.push(lines[k] as string);
    }
    return { header: line, body, docAttributes };
  }
  return undefined;
}

function justfileRecipeGet(input: unknown, cwd: string): WitnessProbeResult {
  const startedAt = Date.now();
  if (!probeEnabled(cwd, "justfileRecipes")) {
    return { ok: false, error: 'justfile_recipe_get is disabled via .pi/tribune.json "probes.justfileRecipes": false', durationMs: Date.now() - startedAt };
  }
  const obj = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const recipe = typeof obj.recipe === "string" ? obj.recipe.trim() : "";
  if (!recipe) return { ok: false, error: "justfile_recipe_get requires { recipe: string }", durationMs: Date.now() - startedAt };
  const resolved = resolveRepoPath(obj.repoPath, cwd);
  if (!resolved.ok) return { ok: false, error: resolved.error, durationMs: Date.now() - startedAt };
  const justfile = readJustfileAtHead(resolved.resolved);
  if (!justfile.ok) return { ok: false, error: justfile.error, durationMs: Date.now() - startedAt };
  const found = extractJustfileRecipe(justfile.text, recipe);
  if (!found) return { ok: false, error: `no recipe named "${recipe}" found in the justfile`, durationMs: Date.now() - startedAt };
  let body = found.body.join("\n");
  let truncated: true | undefined;
  if (body.length > PROJECT_DOC_MAX_BYTES) {
    body = body.slice(0, PROJECT_DOC_MAX_BYTES);
    truncated = true;
  }
  return {
    ok: true,
    data: { recipe, header: found.header, docAttributes: found.docAttributes, body, ...(truncated ? { truncated: true } : {}), resolvedRepoPath: resolved.resolved },
    durationMs: Date.now() - startedAt,
  };
}

/** Idempotent: safe to call more than once (e.g. from tests and from `src/index.ts`). */
export function registerBuiltinWitnessProbes(): void {
  registerWitnessProbe("path_stat", pathStat);
  registerWitnessProbe("dir_entries", dirEntries);
  registerWitnessProbe("git_staged_files", gitStagedFiles);
  registerWitnessProbe("git_status_porcelain", gitStatusPorcelain);
  registerWitnessProbe("git_log_recent", gitLogRecent);
  registerWitnessProbe("read_project_doc", readProjectDoc, {
    description: `Read the committed (git HEAD) text of a governance/manifest file -- only one of: ${PROJECT_DOC_ALLOWLIST.join(", ")}. Flags "workingTreeDiffers": true if the Worker has since edited it locally without committing (ADR-0006 QST-SELF-LOOP: don't treat a Worker's own uncommitted edit to a rule file as independent authority for citing it). Capped at 4KB. Pass "repoPath" the same way as the git probes when the target repo isn't cwd.`,
    parameters: { type: "object", properties: { path: { type: "string" }, repoPath: { type: "string" } }, required: ["path"] },
  });
  registerWitnessProbe("justfile_recipe_get", justfileRecipeGet, {
    description:
      'Read one named recipe\'s body and its [doc(...)] / attribute lines from the committed (git HEAD) justfile -- use this to verify a claim about what a "just <recipe>" call actually does/commits, instead of asking the Worker to paste it. Same working-tree-edit flag and self-loop caution as read_project_doc. Pass "repoPath" the same way as the git probes when the target repo isn\'t cwd.',
    parameters: { type: "object", properties: { recipe: { type: "string" }, repoPath: { type: "string" } }, required: ["recipe"] },
  });
}
