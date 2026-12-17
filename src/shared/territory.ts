/**
 * "Is this absolute path inside the trusted territory (`cwd` or a
 * declared companion path)?" — shared between `src/magistrate/
 * membranes.ts` (ADR-0007 QST-PROPORTIONALITY-FLOOR's boundary-read
 * floor) and `src/witnesses/probes.ts` (the git/project-doc probes'
 * `repoPath` validation, Graphite 4's live dogfooding catch). Lives here
 * rather than in either module so `witnesses/` never has to depend on
 * `magistrate/` (or vice versa) just to share this one check.
 */
import * as fs from "node:fs";
import * as path from "node:path";

function withinRoot(abs: string, root: string): boolean {
  return abs === root || abs.startsWith(root.endsWith(path.sep) ? root : `${root}${path.sep}`);
}

/** `abs` must already be an absolute, resolved path. `companionPaths` entries may be relative (resolved against `cwd`) or absolute. */
export function isInTerritory(abs: string, cwd: string, companionPaths: string[]): boolean {
  if (withinRoot(abs, cwd)) return true;
  return companionPaths.some((p) => withinRoot(abs, path.isAbsolute(p) ? p : path.resolve(cwd, p)));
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
