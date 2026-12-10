/**
 * Exceptions Roll file layout: `tribuneDir()/exceptions/<cwd-slug>.json`,
 * one file per project, peer to `precedents/` and `ledgers/` — same
 * `cwdSlug` encoding both already use. Already covered by
 * `src/statute/self-protection.ts`'s wholesale `tribuneDir()/**`
 * protection; no change needed there.
 */
import * as path from "node:path";
import { cwdSlug } from "../ledger/paths.ts";
import { tribuneDir } from "../statute/self-protection.ts";

export function exceptionsDir(): string {
  return path.join(tribuneDir(), "exceptions");
}

export function exceptionsFilePath(cwd: string): string {
  return path.join(exceptionsDir(), `${cwdSlug(cwd)}.json`);
}
