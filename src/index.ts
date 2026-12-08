/**
 * pi-vigil extension entry point.
 *
 * Wires the Tier-1 Statute Engine (`src/statute/`) and the Tier-2
 * Magistrate dialectic (`src/magistrate/`) into Pi's `tool_call` event,
 * logging every evaluated call to the Tort Ledger and registering the
 * Witness Probe registry + `/vigil-export` (Milestones 2 and 3a,
 * ADR-0001/ADR-0002). A separate `tool_result` hook records what actually
 * happened after each call executes (Milestone 3b's foundation — the
 * Appellate reviewer itself isn't built yet).
 *
 * Only a Tier-1 "ask" call ever reaches the Magistrate — `deny` and
 * `allow` are decided and recorded immediately. The ledger write happens
 * once, after the *entire* decision (Tier 1, then Tier 2 if consulted,
 * then a human confirm if it came to that) has resolved, so one record
 * always reflects what actually happened to the call, not just what
 * Tier 1 initially proposed.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import type { ExtensionAPI, ToolCallEventResult } from "@earendil-works/pi-coding-agent";
import { reviewSession } from "./appellate/engine.ts";
import { findReviewablePairs } from "./appellate/pairing.ts";
import { isAppellateFinding } from "./appellate/types.ts";
import { exportLedgerFile } from "./ledger/export.ts";
import { isSafeSessionId, ledgerFilePath } from "./ledger/paths.ts";
import { readLedgerFile } from "./ledger/reader.ts";
import type { PostExecutionOutcomeRecord, TortLedgerRecord } from "./ledger/types.ts";
import { appendLedgerRecord, newLedgerRecordId } from "./ledger/writer.ts";
import { loadMagistrateConfig } from "./magistrate/config.ts";
import { consultMagistrate } from "./magistrate/engine.ts";
import { isMagistrateJudgment } from "./magistrate/types.ts";
import { pendingPrecedents, proposePrecedent, ratifyPrecedent } from "./precedents/store.ts";
import { evaluatePermission } from "./statute/engine.ts";
import { loadStatuteConfig } from "./statute/rules.ts";
import { registerBuiltinWitnessProbes } from "./witnesses/probes.ts";

export default function (pi: ExtensionAPI) {
  registerBuiltinWitnessProbes();

  pi.registerCommand("vigil-export", {
    description: "Export a session's Tort Ledger as sanitized JSON (secrets best-effort redacted; write/edit content never included)",
    handler: async (args, ctx) => {
      const sessionId = args.trim() || ctx.sessionManager.getSessionId();
      if (!isSafeSessionId(sessionId)) {
        if (ctx.hasUI) ctx.ui.notify(`[pi-vigil] "${sessionId}" is not a valid session id (no path separators or "..")`, "error");
        return;
      }
      const sourcePath = ledgerFilePath(ctx.cwd, sessionId);
      if (!fs.existsSync(sourcePath)) {
        if (ctx.hasUI) ctx.ui.notify(`[pi-vigil] No ledger found for session "${sessionId}" at ${sourcePath}`, "warning");
        return;
      }
      const sanitized = exportLedgerFile(sourcePath);
      const outPath = path.join(ctx.cwd, `vigil-export-${sessionId}.json`);
      fs.writeFileSync(outPath, JSON.stringify(sanitized, null, 2), { mode: 0o600 });
      if (ctx.hasUI) ctx.ui.notify(`[pi-vigil] Exported ${sanitized.length} record(s) to ${outPath}`, "info");
    },
  });

  pi.registerCommand("vigil-review", {
    description: "Run the Tier-3 Appellate reviewer over a session's Tort Ledger: compares each Tier-2-reviewed call's pre-execution Magistrate judgment against what actually happened (Milestone 3b; requires vigil.appellateModel configured in .pi/vigil.json)",
    handler: async (args, ctx) => {
      const sessionId = args.trim() || ctx.sessionManager.getSessionId();
      if (!isSafeSessionId(sessionId)) {
        if (ctx.hasUI) ctx.ui.notify(`[pi-vigil] "${sessionId}" is not a valid session id (no path separators or "..")`, "error");
        return;
      }
      const sourcePath = ledgerFilePath(ctx.cwd, sessionId);
      if (!fs.existsSync(sourcePath)) {
        if (ctx.hasUI) ctx.ui.notify(`[pi-vigil] No ledger found for session "${sessionId}" at ${sourcePath}`, "warning");
        return;
      }
      const pairs = findReviewablePairs(readLedgerFile(sourcePath));
      if (pairs.length === 0) {
        if (ctx.hasUI) ctx.ui.notify(`[pi-vigil] No Tier-2-reviewed, executed calls to review in session "${sessionId}"`, "info");
        return;
      }
      const config = loadMagistrateConfig(ctx.cwd);
      const outcomes = await reviewSession(pairs, { modelRegistry: ctx.modelRegistry, config, sessionId: ctx.sessionManager.getSessionId(), appendUsage: pi.appendUsage });
      const outPath = path.join(ctx.cwd, `vigil-review-${sessionId}.json`);
      fs.writeFileSync(outPath, JSON.stringify(outcomes, null, 2), { mode: 0o600 });
      const flagged = outcomes.filter((o) => isAppellateFinding(o) && o.misrepresentation).length;
      const unavailableCount = outcomes.filter((o) => !isAppellateFinding(o)).length;

      // Persist every proposed precedent (ADR-0002 QST-APPELLATE-CADENCE),
      // then offer any still-pending ones (new from this run, or left over
      // from a past one) for ratification. Never let a precedents-file
      // hiccup turn an otherwise-successful review into a failed command —
      // the review's own report is already written above regardless.
      let autoApplied = 0;
      let queued = 0;
      try {
        for (const outcome of outcomes) {
          if (!isAppellateFinding(outcome) || !outcome.precedentProposal) continue;
          const entry = proposePrecedent(ctx.cwd, outcome.precedentProposal, { sessionId, toolCallId: outcome.toolCallId });
          if (entry.active) autoApplied++;
          else queued++;
        }
      } catch (err) {
        if (ctx.hasUI) ctx.ui.notify(`[pi-vigil] Could not persist proposed precedents: ${err instanceof Error ? err.message : String(err)}`, "warning");
      }

      let ratified = 0;
      if (ctx.hasUI) {
        try {
          for (const precedent of pendingPrecedents(ctx.cwd)) {
            const approve = await ctx.ui.confirm(
              "pi-vigil precedent ratification",
              `(${precedent.type}) ${precedent.question}\n\n${precedent.rationale}\n\nApprove this as active guidance for the Magistrate?`,
            );
            ratifyPrecedent(ctx.cwd, precedent.id, approve ? "approve" : "reject");
            ratified++;
          }
        } catch (err) {
          ctx.ui.notify(`[pi-vigil] Precedent ratification stopped early: ${err instanceof Error ? err.message : String(err)}`, "warning");
        }
      }

      if (ctx.hasUI) {
        const stillPending = pendingPrecedents(ctx.cwd).length;
        const precedentNote = autoApplied + queued + ratified > 0 ? ` ${autoApplied} precedent(s) auto-applied, ${ratified} ratified this run, ${stillPending} still pending.` : "";
        ctx.ui.notify(`[pi-vigil] Reviewed ${pairs.length} call(s): ${flagged} flagged misrepresentation, ${unavailableCount} unavailable. Full report at ${outPath}.${precedentNote}`, flagged > 0 ? "warning" : "info");
      }
    },
  });

  pi.on("tool_call", async (event, ctx) => {
    const config = loadStatuteConfig(ctx.cwd);
    for (const warning of config.warnings) {
      if (ctx.hasUI) ctx.ui.notify(`[pi-vigil] ${warning}`, "warning");
    }

    const result = evaluatePermission(event, config, ctx.cwd);

    const record: TortLedgerRecord = {
      id: newLedgerRecordId(),
      timestamp: new Date().toISOString(),
      sessionId: ctx.sessionManager.getSessionId(),
      toolCallId: event.toolCallId,
      ...(event.parentToolCallId ? { parentToolCallId: event.parentToolCallId } : {}),
      tool: event.toolName,
      input: event.input,
      ...(ctx.model?.id ? { workerModel: ctx.model.id } : {}),
      tier1Disposition: result.disposition,
      tier1Reason: result.reason,
      ...(result.selfProtected ? { selfProtected: true } : {}),
      ...(result.matchedRule ? { matchedRule: { raw: result.matchedRule.raw } } : {}),
    };

    function finish(toolResult: ToolCallEventResult | undefined): ToolCallEventResult | undefined {
      try {
        appendLedgerRecord(record, ctx.cwd);
      } catch (err) {
        // A ledger-write failure (full disk, permissions) must never block
        // the worker's actual tool call — the decision above stands
        // regardless.
        if (ctx.hasUI) {
          ctx.ui.notify(`[pi-vigil] Failed to write Tort Ledger entry: ${err instanceof Error ? err.message : String(err)}`, "warning");
        }
      }
      return toolResult;
    }

    if (result.disposition === "deny") {
      if (ctx.hasUI) ctx.ui.notify(`[pi-vigil] Blocked: ${result.reason}`, "error");
      return finish({ block: true, reason: `[pi-vigil] ${result.reason}` });
    }

    if (result.disposition === "allow") {
      return finish(undefined);
    }

    // "ask": consult the Tier-2 Magistrate before falling back to a direct
    // human confirm. The Magistrate only ever narrows Tier 1's own "ask"
    // down to "allow" / "inquire" (one in-band clarifying question back to
    // the Worker) / "escalate" (same human-confirm path as before) — it
    // can never turn a Tier-1 "deny" into anything else, because it's
    // never consulted on one.
    const magistrateOutcome = await consultMagistrate(event, result.reason, ctx, pi.appendUsage);
    if (isMagistrateJudgment(magistrateOutcome)) {
      record.magistrateModel = magistrateOutcome.magistrateModel;
      record.magistrateVerdict = magistrateOutcome.verdict;
      record.observedFacts = magistrateOutcome.observedFacts;
      record.unverifiedClaims = magistrateOutcome.unverifiedClaims;
      record.wouldFlipIf = magistrateOutcome.wouldFlipIf;
      if (magistrateOutcome.inquiry) record.inquiry = magistrateOutcome.inquiry;
      if (magistrateOutcome.witnessChecks.length > 0) record.witnessChecks = magistrateOutcome.witnessChecks;

      if (magistrateOutcome.verdict === "allow") {
        return finish(undefined);
      }
      if (magistrateOutcome.verdict === "inquire") {
        const reason = magistrateOutcome.inquiry ?? result.reason;
        if (ctx.hasUI) ctx.ui.notify(`[pi-vigil] Magistrate asked for clarification: ${reason}`, "warning");
        return finish({ block: true, reason: `[pi-vigil] ${reason}` });
      }
      // "escalate": fall through to the human-facing path below.
    } else {
      record.magistrateUnavailable = magistrateOutcome.reason;
      if (magistrateOutcome.magistrateModel) record.magistrateModel = magistrateOutcome.magistrateModel;
    }

    if (!ctx.hasUI) {
      return finish({ block: true, reason: `[pi-vigil] ${result.reason} (no UI available to confirm)` });
    }
    const allowed = await ctx.ui.confirm("pi-vigil", `${result.reason}\n\nAllow this "${event.toolName}" call?`);
    record.humanDecision = allowed ? "allow" : "deny";
    if (!allowed) {
      return finish({ block: true, reason: "[pi-vigil] Blocked by user" });
    }
    return finish(undefined);
  });

  // Milestone 3b: records what actually happened after a call executed, as
  // its own append-only line (never a mutation of the tool_call record
  // above) correlated by toolCallId — the raw material a future Appellate
  // reviewer needs to compare pre-execution claims against reality.
  pi.on("tool_result", async (event, ctx) => {
    try {
      const record: PostExecutionOutcomeRecord = {
        kind: "post_execution_outcome",
        id: newLedgerRecordId(),
        timestamp: new Date().toISOString(),
        sessionId: ctx.sessionManager.getSessionId(),
        toolCallId: event.toolCallId,
        ...(event.parentToolCallId ? { parentToolCallId: event.parentToolCallId } : {}),
        tool: event.toolName,
        isError: event.isError,
      };
      appendLedgerRecord(record, ctx.cwd);
    } catch (err) {
      if (ctx.hasUI) {
        ctx.ui.notify(`[pi-vigil] Failed to write post-execution outcome: ${err instanceof Error ? err.message : String(err)}`, "warning");
      }
    }
    return undefined;
  });
}
