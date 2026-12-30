/**
 * `/tribune export` sanitization (ADR-0002 QST-TORT-LEDGER-SCOPE's
 * "`/tribune export` for sanitized repo export").
 *
 * The ledger's `input` field is the whole point of a tort record (it's
 * what gets fact-checked), but it's also exactly where a real secret could
 * be sitting: a `write`/`edit` whose content pi-tribune self-protection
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
 * - The generic catch-all skips a match that looks like a benign path
 *   segment or dated slug rather than redacting it unconditionally
 *   (Lumen 4's live catch, 2026-12-11): `/tribune export`ing a real
 *   133-record Case Ledger showed it redacting ordinary relative file
 *   paths and inbox filenames (`docs/inbox/2026-12-11-...md`) into
 *   `[REDACTED]`, since this project's own dated, dash-separated slugs
 *   (no `/` required at all — the filename component alone is routinely
 *   60-100+ characters) run past the 32-character minimum in the same
 *   charset a long token does; merely excluding `/` from the character
 *   class (tried first) does not fix this, since the offending run is a
 *   single path *segment*, not something spanning a `/`. `isBenignSlugOrPath`
 *   skips a match immediately preceded by `/` (a path segment), one
 *   immediately followed by a recognized file extension (`.md`, `.ts`,
 *   ...), one shaped like this project's own `YYYY-MM-DD-...` dated
 *   filename convention, or a standard UUIDv4 — all identifiable from the
 *   match's own text and surrounding context, with no secret shape in
 *   common with any of them. Real secrets this pattern exists to catch
 *   (bearer tokens, hex hashes, contiguous base64 blobs) don't fit any of
 *   those shapes; the specific, prefix-anchored patterns above (`sk-...`,
 *   `ghp_...`, ...) are untouched regardless and still catch a key that
 *   happens to contain one of these same characters.
 * - The same pattern scan also runs over `tier1Reason`/`observedFacts`/
 *   `unverifiedClaims`/`wouldFlipIf`/`inquiry`/`witnessChecks` — not just
 *   `input`. Fixed after Graphite 4's cross-family catch (ADR-0001
 *   Iteration 10): if a secret appeared in a bash command and Tier 1 or
 *   the Magistrate quoted it back in one of these free-text fields, the
 *   original code exported it untouched — only `input` was ever scrubbed.
 */
import { readLedgerFile } from "./reader.ts";
import type { PostExecutionOutcomeRecord, CaseLedgerRecord } from "./types.ts";
import { isPostExecutionOutcomeRecord } from "./types.ts";

const SPECIFIC_SECRET_PATTERNS: RegExp[] = [
  /\bsk-[A-Za-z0-9_-]{10,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  /\bAKIA[0-9A-Z]{12,}\b/g,
  /\bAIza[0-9A-Za-z_-]{20,}\b/g,
  /\bBearer\s+\S+/gi,
  /\bAuthorization:\s*\S+/gi,
];

/** This project's own dated-filename/brief/ADR-slug convention (e.g. `2026-12-11-0009-lumen-completion-...`). */
const DATED_SLUG_PATTERN = /^\d{4}-\d{2}-\d{2}-/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FILE_EXTENSION_PATTERN = /^\.(?:md|ts|tsx|js|jsx|json|ya?ml|svg|png|txt|mjs)\b/;
const GENERIC_TOKEN_PATTERN = /\b[A-Za-z0-9+_-]{32,}={0,2}\b/g;

/**
 * True for a matched run that reads as a benign path segment or dated
 * slug rather than a secret — see this module's header comment.
 */
function isBenignSlugOrPath(match: string, offset: number, full: string): boolean {
  if (DATED_SLUG_PATTERN.test(match)) return true;
  if (UUID_PATTERN.test(match)) return true;
  if (full[offset - 1] === "/") return true;
  const following = full.slice(offset + match.length, offset + match.length + 6);
  return FILE_EXTENSION_PATTERN.test(following);
}

function redactSecrets(value: string): string {
  let result = value;
  for (const pattern of SPECIFIC_SECRET_PATTERNS) {
    result = result.replace(pattern, "[REDACTED]");
  }
  result = result.replace(GENERIC_TOKEN_PATTERN, (match, offset: number, full: string) => (isBenignSlugOrPath(match, offset, full) ? match : "[REDACTED]"));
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

export type SanitizedCaseLedgerRecord = Omit<CaseLedgerRecord, "input"> & { input: SanitizedInput };
export type SanitizedLedgerRecord = SanitizedCaseLedgerRecord | PostExecutionOutcomeRecord;

export function sanitizeRecordForExport(record: CaseLedgerRecord): SanitizedCaseLedgerRecord {
  const { input, ...rest } = record;
  return {
    ...rest,
    input: sanitizeInput(record.tool, input),
    tier1Reason: redactSecrets(record.tier1Reason),
    // Legacy "Prosecutor" schema fields (ADR-0002), present only on
    // records written before ADR-0007 QST-SCHEMA-ORDER's migration.
    ...(record.observedFacts !== undefined ? { observedFacts: redactSecrets(record.observedFacts) } : {}),
    ...(record.unverifiedClaims !== undefined ? { unverifiedClaims: redactSecrets(record.unverifiedClaims) } : {}),
    // Co-Pilot schema fields (ADR-0007 QST-SCHEMA-ORDER) -- every new
    // string field on the Magistrate's judgment needs the same redaction
    // pass as the fields it replaced, or /tribune export could leak a
    // command-line token echoed back inside `effect`/`intentActionDrift`.
    ...(record.effect !== undefined ? { effect: redactSecrets(record.effect) } : {}),
    ...(record.activeMission !== undefined ? { activeMission: redactSecrets(record.activeMission) } : {}),
    ...(record.whyThisCall !== undefined ? { whyThisCall: redactSecrets(record.whyThisCall) } : {}),
    ...(record.intentActionDrift !== undefined && record.intentActionDrift !== null ? { intentActionDrift: redactSecrets(record.intentActionDrift) } : {}),
    ...(record.advisoryNote !== undefined ? { advisoryNote: redactSecrets(record.advisoryNote) } : {}),
    ...(record.wouldFlipIf !== undefined ? { wouldFlipIf: redactSecrets(record.wouldFlipIf) } : {}),
    ...(record.inquiry !== undefined ? { inquiry: redactSecrets(record.inquiry) } : {}),
    // ADR-0002#QST-HUMAN-DECISION-NOTE: human-authored free text, but
    // still gets the same redaction pass -- a human can paste a token
    // into a note just as easily as a Worker can echo one back.
    ...(record.humanDecisionNote !== undefined ? { humanDecisionNote: redactSecrets(record.humanDecisionNote) } : {}),
    // ADR-0010's Handbook fields (Iteration 5), ADR-0011#QST-WRIT-
    // STRUCTURE's plural-writs support -- same redaction pass as every
    // other Magistrate-authored free-text field above, applied to each
    // element when writ is an array of several independent writs.
    ...(record.writ !== undefined ? { writ: Array.isArray(record.writ) ? record.writ.map(redactSecrets) : redactSecrets(record.writ) } : {}),
    ...(record.sounding !== undefined ? { sounding: { ...record.sounding, question: redactSecrets(record.sounding.question) } } : {}),
    ...(record.witnessChecks !== undefined ? { witnessChecks: JSON.parse(redactSecrets(JSON.stringify(record.witnessChecks))) } : {}),
  };
}

/**
 * A `PostExecutionOutcomeRecord` carries nothing a `write`/`edit`'s denied
 * content or a secret-shaped string could ever hide in — just an id,
 * timestamps, and `isError` — so it passes through unchanged rather than
 * through `sanitizeInput`, which assumes an `input`/`tool` shape this
 * record kind doesn't have.
 */
export function exportLedgerFile(filePath: string): SanitizedLedgerRecord[] {
  return readLedgerFile(filePath).map((record) => (isPostExecutionOutcomeRecord(record) ? record : sanitizeRecordForExport(record)));
}
