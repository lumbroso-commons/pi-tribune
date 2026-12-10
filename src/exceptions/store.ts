/**
 * Exceptions Roll persistence (ADR-0002 `QST-APPEALS-DOCKET`, Option B+,
 * Slice 1 of the Hora pipeline — Iteration 12).
 *
 * Mirrors `src/precedents/store.ts`'s exact pattern: one JSON file per
 * project, read failures (missing file, corrupt JSON) degrade to an empty
 * list rather than throwing — a project with no filed exceptions yet is a
 * normal, safe state, and nothing downstream should fail *because* this
 * optional evidentiary record couldn't be read. Write failures are NOT
 * swallowed; the caller decides how to degrade.
 */
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { exceptionsFilePath } from "./paths.ts";
import type { BillOfExceptionsRecord, ExceptionsRollFile } from "./types.ts";

export function newExceptionId(): string {
  return `tribune-${crypto.randomBytes(4).toString("hex")}`;
}

export function loadExceptions(cwd: string): BillOfExceptionsRecord[] {
  const filePath = exceptionsFilePath(cwd);
  if (!fs.existsSync(filePath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf-8")) as ExceptionsRollFile;
    return Array.isArray(parsed.exceptions) ? parsed.exceptions : [];
  } catch {
    return [];
  }
}

function saveExceptions(cwd: string, exceptions: BillOfExceptionsRecord[]): void {
  const filePath = exceptionsFilePath(cwd);
  fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
  const payload: ExceptionsRollFile = { exceptions };
  fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), { encoding: "utf-8", mode: 0o600 });
  fs.chmodSync(filePath, 0o600); // same belt-and-suspenders as the ledger/precedent writers: mode only applies on initial creation.
}

/**
 * Appends one filed exception. Deliberately does not deduplicate by
 * `blockedToolCallId` — a Worker revising its grounds, or two different
 * Workers independently hitting the same block, each produce distinct
 * evidence worth keeping, not a conflict to resolve.
 */
export function fileException(cwd: string, record: Omit<BillOfExceptionsRecord, "id">): BillOfExceptionsRecord {
  const exceptions = loadExceptions(cwd);
  const entry: BillOfExceptionsRecord = { id: newExceptionId(), ...record };
  exceptions.push(entry);
  saveExceptions(cwd, exceptions);
  return entry;
}

export interface ExceptionGroup {
  /** `matchedRuleRaw`, falling back to `tier1Reason` for the rare record with no matched rule. */
  ruleKey: string;
  count: number;
  /** Distinct `workerModel` values that filed against this rule, sorted — the raw model ids, for display next to each entry. Not the corroboration count; see `families`. */
  models: string[];
  /**
   * Distinct `workerFamily` values that filed against this rule, sorted
   * — the actual cross-model-family corroboration signal
   * `QST-APPEALS-DOCKET` asks for. Deliberately separate from `models`:
   * two different model ids can share one family (Graphite 4's live Pi
   * v1.8.0 catch, 2026-12-10 — counting distinct `models` and calling it
   * "model families" overcounts whenever that happens).
   */
  families: string[];
  entries: BillOfExceptionsRecord[];
}

/**
 * Per-rule aggregation (ADR-0002 `QST-APPEALS-DOCKET` point 2): a human
 * judges a pattern — how many appeals, how many distinct model families —
 * rather than a single anecdote.
 */
export function exceptionsByRule(cwd: string): ExceptionGroup[] {
  const exceptions = loadExceptions(cwd);
  const groups = new Map<string, BillOfExceptionsRecord[]>();
  for (const entry of exceptions) {
    const key = entry.matchedRuleRaw ?? entry.tier1Reason;
    const group = groups.get(key);
    if (group) group.push(entry);
    else groups.set(key, [entry]);
  }
  return [...groups.entries()].map(([ruleKey, entries]) => ({
    ruleKey,
    count: entries.length,
    models: [...new Set(entries.map((e) => e.workerModel).filter((m): m is string => m !== undefined))].sort(),
    families: [...new Set(entries.map((e) => e.workerFamily).filter((f): f is string => f !== undefined))].sort(),
    entries,
  }));
}
