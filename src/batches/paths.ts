/**
 * Batch manifest file layout: `tribuneDir()/batches/<job-id>.json`, one
 * file per job, under the same self-protected tree as the Case Ledger
 * and the precedents file (`tribuneDir()`'s own coverage in
 * `src/statute/self-protection.ts` already protects this subtree
 * recursively — confirmed directly, no self-protection changes needed,
 * same as when `src/precedents/` was added).
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { tribuneDir } from "../statute/self-protection.ts";

export function batchesDir(): string {
  return path.join(tribuneDir(), "batches");
}

export function batchManifestPath(jobId: string): string {
  return path.join(batchesDir(), `${jobId}.json`);
}

/**
 * `jobId` ultimately comes from `pi-gear`'s own reply (trusted, since
 * it's in-process data from a loaded extension, not user input) when
 * freshly submitted, but a human can also type one directly into
 * `/tribune review --collect <job-id>` — same path-traversal shape
 * `src/ledger/paths.ts`'s `isSafeSessionId` guards against, applied to
 * a different identifier.
 */
export function isSafeJobId(jobId: string): boolean {
  return jobId.length > 0 && !/[/\\]/.test(jobId) && !jobId.includes("..");
}

/** Every manifest filed under `batchesDir()`, regardless of `cwd` or collection state — callers filter further. */
export function listAllManifestPaths(): string[] {
  const dir = batchesDir();
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .map((name) => path.join(dir, name));
}
