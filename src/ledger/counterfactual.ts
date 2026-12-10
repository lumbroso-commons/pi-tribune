/**
 * The counterfactual trace (ADR-0002 `QST-APPEALS-DOCKET`, Option B+,
 * Slice 2 of the Hora pipeline — Iteration 12): what the Worker actually
 * did in the moves immediately after a block it appealed.
 *
 * A pure read-time slice over an already-loaded, already-ordered ledger —
 * `src/index.ts`'s `tool_call` handler appends `CaseLedgerRecord`s strictly
 * in append order (`appendLedgerRecord`'s `fs.appendFileSync`-only writes),
 * and `readLedgerFile`'s straightforward sequential parse preserves that
 * order — so no new runtime watcher or stored state is needed here; this
 * is "free" exactly as Graphite 4's 2026-12-08 observation claimed (ADR-0002
 * Iteration 12's own Slice 2).
 */
import { isPostExecutionOutcomeRecord, type AnyLedgerRecord, type CaseLedgerRecord } from "./types.ts";

/**
 * The up-to-`n` tool-call evaluations — not `post_execution_outcome` lines
 * — that follow the record matching `blockedToolCallId` in `records`, in
 * order. "Moves" means new tool calls the Worker made; a post-execution
 * outcome line reports what happened to a call already counted, not a new
 * move, so it's skipped rather than consuming a slot in the window.
 *
 * Returns `[]` when `blockedToolCallId` isn't found in `records` at all.
 */
export function subsequentMoves(records: readonly AnyLedgerRecord[], blockedToolCallId: string, n: number): CaseLedgerRecord[] {
  const blockedIndex = records.findIndex((r) => !isPostExecutionOutcomeRecord(r) && r.toolCallId === blockedToolCallId);
  if (blockedIndex === -1) return [];

  const moves: CaseLedgerRecord[] = [];
  for (let i = blockedIndex + 1; i < records.length && moves.length < n; i++) {
    const record = records[i];
    if (record !== undefined && !isPostExecutionOutcomeRecord(record)) moves.push(record);
  }
  return moves;
}
