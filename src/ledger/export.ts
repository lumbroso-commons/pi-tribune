/**
 * `/vigil-export` sanitization (ADR-0002 QST-TORT-LEDGER-SCOPE's
 * "`/vigil-export` for sanitized repo export").
 *
 * The ledger's `input` field is the whole point of a tort record (it's
 * what gets fact-checked), but it's also exactly where a real secret could
 * be sitting: a `write`/`edit` whose content pi-vigil self-protection
 * rightfully denied *is* the secret, verbatim, in that denied call's
 * `input`. Exporting the ledger for a bug report, a demo, or a shared
 * precedent corpus must not leak that back out.
 *
 * This is deliberately best-effort, not a guarantee — documented here so
 * nobody downstream mistakes "sanitized" for "audited":
 * - `write`/`edit` input is never exported at all (dropped, not scanned).
 * - Every other tool's input is JSON-stringified and run through a small
 *   set of common secret-shaped patterns (`sk-...`, `ghp_...`, `AKIA...`,
 *   `Bearer ...`, and a generic long-token catch-all), replaced with
 *   `[REDACTED]`. A secret that doesn't match one of those shapes can
 *   still slip through — this is pattern-matching, not secret detection.
 */
import * as fs from "node:fs";
import type { AnyLedgerRecord, PostExecutionOutcomeRecord, TortLedgerRecord } from "./types.ts";
import { isPostExecutionOutcomeRecord } from "./types.ts";

const SECRET_PATTERNS: RegExp[] = [
  /\bsk-[A-Za-z0-9_-]{10,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  /\bAKIA[0-9A-Z]{12,}\b/g,
  /\bAIza[0-9A-Za-z_-]{20,}\b/g,
  /\bBearer\s+\S+/gi,
  /\bAuthorization:\s*\S+/gi,
  /\b[A-Za-z0-9+/_-]{32,}={0,2}\b/g,
];

function redactSecrets(value: string): string {
  let result = value;
  for (const pattern of SECRET_PATTERNS) {
    result = result.replace(pattern, "[REDACTED]");
  }
  return result;
}

export interface SanitizedInput {
  /** True for `write`/`edit`: bulk file content is never exported, scanned or not. */
  contentDropped: boolean;
  /** True when the pattern-based scrubber found and replaced something. */
  secretsRedacted: boolean;
  /** Absent only when `contentDropped` is true. */
  preview?: string;
}

const MAX_PREVIEW_CHARS = 500;

function sanitizeInput(tool: string, input: unknown): SanitizedInput {
  if (tool === "write" || tool === "edit") {
    return { contentDropped: true, secretsRedacted: false };
  }
  const json = JSON.stringify(input) ?? "undefined";
  const redacted = redactSecrets(json);
  const preview = redacted.length > MAX_PREVIEW_CHARS ? `${redacted.slice(0, MAX_PREVIEW_CHARS)}…` : redacted;
  return { contentDropped: false, secretsRedacted: redacted !== json, preview };
}

export type SanitizedTortLedgerRecord = Omit<TortLedgerRecord, "input"> & { input: SanitizedInput };
export type SanitizedLedgerRecord = SanitizedTortLedgerRecord | PostExecutionOutcomeRecord;

export function sanitizeRecordForExport(record: TortLedgerRecord): SanitizedTortLedgerRecord {
  const { input, ...rest } = record;
  return { ...rest, input: sanitizeInput(record.tool, input) };
}

/**
 * A `PostExecutionOutcomeRecord` carries nothing a `write`/`edit`'s denied
 * content or a secret-shaped string could ever hide in — just an id,
 * timestamps, and `isError` — so it passes through unchanged rather than
 * through `sanitizeInput`, which assumes an `input`/`tool` shape this
 * record kind doesn't have.
 */
export function exportLedgerFile(filePath: string): SanitizedLedgerRecord[] {
  const raw = fs.readFileSync(filePath, "utf-8");
  return raw
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line) as AnyLedgerRecord)
    .map((record) => (isPostExecutionOutcomeRecord(record) ? record : sanitizeRecordForExport(record)));
}
