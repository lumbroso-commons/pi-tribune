/**
 * pi-vigil extension entry point.
 *
 * Wires the Tier-1 Statute Engine (`src/statute/`) into Pi's `tool_call`
 * event, logging every evaluated call to the Tort Ledger and registering
 * the Witness Probe registry + `/vigil-export` (Milestone 2, ADR-0002).
 * Tiers 2 (Magistrate dialectic) and 3 (Appellate review) are not built
 * yet (Milestone 3) — until then, Tier 1's own `ask` fallback mediates the
 * "ask / unruled discretionary zone" directly, and the ledger only carries
 * what Tier 1 itself knows (`src/ledger/types.ts`'s header explains why).
 */
import * as fs from "node:fs";
import * as path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { exportLedgerFile } from "./ledger/export.ts";
import { ledgerFilePath } from "./ledger/paths.ts";
import type { TortLedgerRecord } from "./ledger/types.ts";
import { appendLedgerRecord, newLedgerRecordId } from "./ledger/writer.ts";
import { evaluatePermission } from "./statute/engine.ts";
import { loadStatuteConfig } from "./statute/rules.ts";
import { registerBuiltinWitnessProbes } from "./witnesses/probes.ts";

export default function (pi: ExtensionAPI) {
  registerBuiltinWitnessProbes();

  pi.registerCommand("vigil-export", {
    description: "Export a session's Tort Ledger as sanitized JSON (secrets best-effort redacted; write/edit content never included)",
    handler: async (args, ctx) => {
      const sessionId = args.trim() || ctx.sessionManager.getSessionId();
      const sourcePath = ledgerFilePath(ctx.cwd, sessionId);
      if (!fs.existsSync(sourcePath)) {
        if (ctx.hasUI) ctx.ui.notify(`[pi-vigil] No ledger found for session "${sessionId}" at ${sourcePath}`, "warning");
        return;
      }
      const sanitized = exportLedgerFile(sourcePath);
      const outPath = path.join(ctx.cwd, `vigil-export-${sessionId}.json`);
      fs.writeFileSync(outPath, JSON.stringify(sanitized, null, 2));
      if (ctx.hasUI) ctx.ui.notify(`[pi-vigil] Exported ${sanitized.length} record(s) to ${outPath}`, "info");
    },
  });

  pi.on("tool_call", async (event, ctx) => {
    const config = loadStatuteConfig(ctx.cwd);
    for (const warning of config.warnings) {
      if (ctx.hasUI) ctx.ui.notify(`[pi-vigil] ${warning}`, "warning");
    }

    const result = evaluatePermission(event, config, ctx.cwd);

    try {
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
      appendLedgerRecord(record, ctx.cwd);
    } catch (err) {
      // A ledger-write failure (full disk, permissions) must never block the
      // worker's actual tool call — Tier 1's own deny/ask/allow verdict
      // already happened above and stands regardless.
      if (ctx.hasUI) {
        ctx.ui.notify(`[pi-vigil] Failed to write Tort Ledger entry: ${err instanceof Error ? err.message : String(err)}`, "warning");
      }
    }

    if (result.disposition === "deny") {
      if (ctx.hasUI) ctx.ui.notify(`[pi-vigil] Blocked: ${result.reason}`, "error");
      return { block: true, reason: `[pi-vigil] ${result.reason}` };
    }

    if (result.disposition === "allow") {
      return undefined;
    }

    // "ask": no Tier 2 yet, so Tier 1 mediates directly — matching the
    // bundled permission-gate.ts example's pattern (block by default with no
    // UI to confirm against).
    if (!ctx.hasUI) {
      return { block: true, reason: `[pi-vigil] ${result.reason} (no UI available to confirm)` };
    }
    const allowed = await ctx.ui.confirm("pi-vigil", `${result.reason}\n\nAllow this "${event.toolName}" call?`);
    if (!allowed) {
      return { block: true, reason: "[pi-vigil] Blocked by user" };
    }
    return undefined;
  });
}
