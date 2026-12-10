/**
 * Batch manifest persistence. Read failures (missing file, corrupt
 * JSON) degrade to `undefined`/an empty list rather than throwing —
 * same discipline as `src/precedents/store.ts`'s `loadPrecedents`: a
 * project with no batches yet, or one stray unreadable manifest, is a
 * normal, safe state. Write failures are not swallowed here; the
 * caller (`src/index.ts`) decides how to degrade.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { batchesDir, batchManifestPath, listAllManifestPaths } from "./paths.ts";
import type { BatchManifest } from "./types.ts";

export function saveManifest(manifest: BatchManifest): void {
  const filePath = batchManifestPath(manifest.jobId);
  fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
  fs.writeFileSync(filePath, JSON.stringify(manifest, null, 2), { encoding: "utf-8", mode: 0o600 });
  fs.chmodSync(filePath, 0o600); // belt-and-suspenders, same as the ledger/precedents writers: mode only applies on initial creation.
}

export function loadManifest(jobId: string): BatchManifest | undefined {
  const filePath = batchManifestPath(jobId);
  if (!fs.existsSync(filePath)) return undefined;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf-8")) as BatchManifest;
  } catch {
    return undefined;
  }
}

function loadManifestFromPath(filePath: string): BatchManifest | undefined {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf-8")) as BatchManifest;
  } catch {
    return undefined;
  }
}

/** Every manifest for `cwd` that hasn't been collected yet — what `/tribune status` lists and `--collect` auto-selects from when exactly one exists. */
export function listUncollectedManifests(cwd: string): BatchManifest[] {
  return listAllManifestPaths()
    .map(loadManifestFromPath)
    .filter((m): m is BatchManifest => m !== undefined && m.cwd === cwd && m.collectedAt === undefined);
}

export function markCollected(jobId: string): void {
  const manifest = loadManifest(jobId);
  if (!manifest) return;
  saveManifest({ ...manifest, collectedAt: Date.now() });
}

// Re-exported for callers that only need path/validation helpers alongside the store.
export { batchesDir };
