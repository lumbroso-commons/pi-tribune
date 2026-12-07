/**
 * Append-only JSONL Tort Ledger writer (ADR-0002 QST-TORT-LEDGER-SCOPE).
 *
 * This module itself may throw (a full disk, a permissions error) — it's
 * kept pure and testable rather than swallowing failures internally.
 * `src/index.ts`'s `tool_call` handler is the layer responsible for making
 * sure a ledger-write failure never blocks the worker's actual tool call;
 * see the comment there.
 */
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { ledgerFilePath } from "./paths.ts";
import type { TortLedgerRecord } from "./types.ts";

export function newLedgerRecordId(): string {
  return `vigil-${crypto.randomBytes(4).toString("hex")}`;
}

export function appendLedgerRecord(record: TortLedgerRecord, cwd: string): void {
  const filePath = ledgerFilePath(cwd, record.sessionId);
  fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
  fs.appendFileSync(filePath, `${JSON.stringify(record)}\n`, { encoding: "utf-8", mode: 0o600 });
  // `appendFileSync`'s `mode` only applies when the file doesn't exist yet;
  // force it on every write so a file created before a permissions fix
  // shipped doesn't stay world/group-readable forever.
  fs.chmodSync(filePath, 0o600);
}
