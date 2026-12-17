/**
 * "Is this absolute path inside the trusted territory (`cwd` or a
 * declared companion path)?" — shared between `src/magistrate/
 * membranes.ts` (ADR-0007 QST-PROPORTIONALITY-FLOOR's boundary-read
 * floor) and `src/witnesses/probes.ts` (the git/project-doc probes'
 * `repoPath` validation, Graphite 4's live dogfooding catch). Lives here
 * rather than in either module so `witnesses/` never has to depend on
 * `magistrate/` (or vice versa) just to share this one check.
 *
 * Wave 2.1 hardening (Graphite 4's cross-family review, Catch #1,
 * `2026-12-17-1913-*.md`): every root — `cwd`, every `companionPaths`
 * entry, and `abs` itself — is now run through `expandTilde` +
 * `resolveRealish` before comparison. Previously: (1) a `~/...`
 * companion path skipped `path.resolve` entirely (`path.isAbsolute("~/x")`
 * is `false`), producing a nonsense joined path that could never match,
 * silently failing every `~`-prefixed `place.companionPaths` entry; (2)
 * an absolute companion path with a trailing slash (`"/a/repo/"`) also
 * skipped `path.resolve` (which would otherwise normalize it), so
 * `withinRoot` compared an un-normalized root against a normalized `abs`
 * and returned `false`; (3) a symlink inside `cwd` pointing *out* of
 * territory (e.g. `./link -> ~/Downloads/untrusted`) was never resolved,
 * so `isInTerritory` reported "in territory" for a path that, once
 * followed, plainly wasn't — the same bypass class `self-protection.ts`'s
 * own `resolveRealish` exists to close for Tier-1 self-protection.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { expandTilde } from "../statute/match.ts";
import { resolveRealish } from "../statute/self-protection.ts";

function withinRoot(abs: string, root: string): boolean {
  return abs === root || abs.startsWith(root.endsWith(path.sep) ? root : `${root}${path.sep}`);
}

/** Expands `~`, resolves against `cwd` (a no-op when already absolute — `path.resolve`'s right-to-left rule), normalizes (strips trailing slashes etc.), and chases symlinks as far as the filesystem allows. */
function resolveRoot(root: string, cwd: string): string {
  return resolveRealish(path.resolve(cwd, expandTilde(root)));
}

/** `abs` must already be an absolute path (not necessarily symlink-resolved — this function resolves it). `companionPaths` entries may be relative (resolved against `cwd`), absolute, or `~`-prefixed. */
export function isInTerritory(abs: string, cwd: string, companionPaths: string[]): boolean {
  const realAbs = resolveRealish(path.resolve(abs));
  if (withinRoot(realAbs, resolveRoot(cwd, cwd))) return true;
  return companionPaths.some((p) => withinRoot(realAbs, resolveRoot(p, cwd)));
}

/**
 * Reads `.pi/tribune.json`'s `place.companionPaths` array directly — a
 * narrower, standalone read than `src/magistrate/place.ts`'s own
 * `loadPlaceConfig` (which also reads `visibility`/`mustNotContain` in
 * the same pass), kept here so `src/witnesses/probes.ts` can validate a
 * `repoPath` argument against companion paths without depending on
 * `magistrate/` at all (that module already depends on `witnesses/` via
 * the probe registry — this stays a one-way edge). Never throws: `[]`
 * on a missing file, malformed JSON, or a malformed value.
 */
export function loadCompanionPaths(cwd: string): string[] {
  let text: string;
  try {
    text = fs.readFileSync(path.join(cwd, ".pi", "tribune.json"), "utf8");
  } catch {
    return [];
  }
  try {
    const parsed = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null) return [];
    const place = (parsed as Record<string, unknown>).place;
    if (typeof place !== "object" || place === null) return [];
    const companionPaths = (place as Record<string, unknown>).companionPaths;
    if (!Array.isArray(companionPaths) || !companionPaths.every((p) => typeof p === "string")) return [];
    return companionPaths as string[];
  } catch {
    return [];
  }
}
