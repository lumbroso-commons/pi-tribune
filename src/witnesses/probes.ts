/**
 * The five built-in witness probes (ADR-0001 QST-WITNESS-PROBES, Option
 * A): `path_stat`, `dir_entries`, `git_staged_files`,
 * `git_status_porcelain`, `git_log_recent`. Each is read-only,
 * fixed-argv (`execFileSync` with an argv array — never a shell string,
 * so there is no command-injection surface regardless of what a worker's
 * claim contains), and budgeted at 1s for the git probes (see
 * `GIT_TIMEOUT_MS`'s own comment for why 100ms turned out too tight in
 * practice). The three git probes also accept an optional `repoPath`
 * (ADR-0007 QST-PLACE-HEADER's companion-paths territory check,
 * `src/shared/territory.ts`) — Graphite 4's live dogfooding catch: a
 * multi-repo coordinator seat's pending call often targets a different
 * repo than `ctx.cwd`.
 *
 * `path_stat` uses `fs.lstatSync` rather than `fs.statSync` deliberately:
 * `lstat` does not follow the final symlink, so it reports the path *as
 * the worker's claim described it* (including whether it's a symlink and
 * where it points) rather than silently resolving through one — the same
 * "don't follow blindly" caution as `self-protection.ts`'s `resolveRealish`,
 * applied here to fact-checking rather than blocking.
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

/** Idempotent: safe to call more than once (e.g. from tests and from `src/index.ts`). */
export function registerBuiltinWitnessProbes(): void {
  registerWitnessProbe("path_stat", pathStat);
  registerWitnessProbe("dir_entries", dirEntries);
  registerWitnessProbe("git_staged_files", gitStagedFiles);
  registerWitnessProbe("git_status_porcelain", gitStatusPorcelain);
  registerWitnessProbe("git_log_recent", gitLogRecent);
}
