/**
 * The counterfactual trace (ADR-0002 `QST-APPEALS-DOCKET`, Option B+,
 * Slice 2 of the Hora pipeline — Iteration 12): what the Worker actually
 * did in the moves immediately after a block it filed an exception against.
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
 * `excludeTools` additionally skips calls to the named tools — this
 * module stays generic (no knowledge of any specific tool belongs here),
 * but a caller filing its own exceptions through a dedicated tool (as
 * `src/exceptions/exception-tool.ts`'s `tribune_exception` does) needs to
 * keep that tool's own call out of the Worker's counterfactual moves, or
 * the act of filing the exception would count as "move #1" of its own
 * trace — caught live against real Pi v1.8.0 (Graphite 4, 2026-12-10): exempting
 * the tool from the ledger entirely (see `src/index.ts`'s `tool_call`
 * handler) stops new pollution, and this filter defends an already-
 * polluted ledger written before that exemption shipped.
 *
 * Returns `[]` when `blockedToolCallId` isn't found in `records` at all.
 */
export function subsequentMoves(records: readonly AnyLedgerRecord[], blockedToolCallId: string, n: number, options?: { excludeTools?: readonly string[] }): CaseLedgerRecord[] {
  const excludeTools = new Set(options?.excludeTools ?? []);
  const blockedIndex = records.findIndex((r) => !isPostExecutionOutcomeRecord(r) && r.toolCallId === blockedToolCallId);
  if (blockedIndex === -1) return [];

  const moves: CaseLedgerRecord[] = [];
  for (let i = blockedIndex + 1; i < records.length && moves.length < n; i++) {
    const record = records[i];
    if (record !== undefined && !isPostExecutionOutcomeRecord(record) && !excludeTools.has(record.tool)) moves.push(record);
  }
  return moves;
}
