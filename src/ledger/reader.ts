/**
 * Parses a ledger file's raw JSONL lines back into `AnyLedgerRecord`s, with
 * no sanitization — unlike `src/ledger/export.ts`'s `exportLedgerFile`,
 * which deliberately drops/redacts `input` for safe external sharing. This
 * is for pi-tribune's own internal consumers (the Appellate reviewer,
 * Milestone 3b) that need the real record, not a sanitized copy of it.
 */
import * as fs from "node:fs";
import type { AnyLedgerRecord } from "./types.ts";

export function readLedgerFile(filePath: string): AnyLedgerRecord[] {
  const raw = fs.readFileSync(filePath, "utf-8");
  return raw
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line) as AnyLedgerRecord);
}
