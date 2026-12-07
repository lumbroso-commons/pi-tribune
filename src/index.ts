/**
 * pi-vigil extension entry point.
 *
 * Wires the Tier-1 Statute Engine (`src/statute/`) into Pi's `tool_call`
 * event. Tiers 2 (Magistrate dialectic) and 3 (Appellate review) are not
 * built yet (Milestone 3, ADR-0002) — until then, Tier 1's own `ask`
 * fallback mediates the "ask / unruled discretionary zone" directly.
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { evaluatePermission } from "./statute/engine.ts";
import { loadStatuteConfig } from "./statute/rules.ts";

export default function (pi: ExtensionAPI) {
  pi.on("tool_call", async (event, ctx) => {
    const config = loadStatuteConfig(ctx.cwd);
    for (const warning of config.warnings) {
      if (ctx.hasUI) ctx.ui.notify(`[pi-vigil] ${warning}`, "warning");
    }

    const result = evaluatePermission(event, config, ctx.cwd);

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
