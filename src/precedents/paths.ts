/**
 * Precedents file layout: `tribuneDir()/precedents/<cwd-slug>.json`, one
 * file per project (not per session, unlike the Case Ledger) — a
 * precedent is meant to persist and keep guiding the Magistrate across
 * every future session in this project, not just the one that proposed
 * it. Reuses the exact same `cwdSlug` the Case Ledger uses
 * (`src/ledger/paths.ts`), so both land under the same per-project
 * naming Pi's own session directories already use.
 */
import * as path from "node:path";
import { cwdSlug } from "../ledger/paths.ts";
import { tribuneDir } from "../statute/self-protection.ts";

export function precedentsDir(): string {
  return path.join(tribuneDir(), "precedents");
}

export function precedentsFilePath(cwd: string): string {
  return path.join(precedentsDir(), `${cwdSlug(cwd)}.json`);
}
