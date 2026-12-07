/**
 * The four built-in witness probes (ADR-0001 QST-WITNESS-PROBES, Option A):
 * `path_stat`, `dir_entries`, `git_staged_files`, `git_status_porcelain`.
 * Each is read-only, fixed-argv (`execFileSync` with an argv array — never
 * a shell string, so there is no command-injection surface regardless of
 * what a worker's claim contains), and budgeted at <100ms.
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
import { expandTilde } from "../statute/match.ts";
import { registerWitnessProbe } from "./registry.ts";
import type { WitnessProbeResult } from "./types.ts";

const GIT_TIMEOUT_MS = 100;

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
      ? { ok: true, data: { exists: false }, durationMs: Date.now() - startedAt }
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
    const entries = fs.readdirSync(abs);
    return { ok: true, data: { exists: true, entries }, durationMs: Date.now() - startedAt };
  } catch (err) {
    const isMissing = err instanceof Error && "code" in err && err.code === "ENOENT";
    return isMissing
      ? { ok: true, data: { exists: false }, durationMs: Date.now() - startedAt }
      : { ok: false, error: err instanceof Error ? err.message : String(err), durationMs: Date.now() - startedAt };
  }
}

function runGit(args: string[], cwd: string): WitnessProbeResult {
  const startedAt = Date.now();
  try {
    const stdout = execFileSync("git", args, { cwd, timeout: GIT_TIMEOUT_MS, encoding: "utf-8" });
    const lines = stdout.split("\n").map((line) => line.trimEnd()).filter((line) => line.length > 0);
    return { ok: true, data: { lines }, durationMs: Date.now() - startedAt };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err), durationMs: Date.now() - startedAt };
  }
}

function gitStagedFiles(_input: unknown, cwd: string): WitnessProbeResult {
  return runGit(["diff", "--cached", "--name-only"], cwd);
}

function gitStatusPorcelain(_input: unknown, cwd: string): WitnessProbeResult {
  return runGit(["status", "--porcelain"], cwd);
}

/** Idempotent: safe to call more than once (e.g. from tests and from `src/index.ts`). */
export function registerBuiltinWitnessProbes(): void {
  registerWitnessProbe("path_stat", pathStat);
  registerWitnessProbe("dir_entries", dirEntries);
  registerWitnessProbe("git_staged_files", gitStagedFiles);
  registerWitnessProbe("git_status_porcelain", gitStatusPorcelain);
}
