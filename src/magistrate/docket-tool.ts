/**
 * The `tribune_docket` tool (ADR-0007#QST-DOCKET-SURFACE, Option D, Hora
 * Step 1): lets the Worker pull its own session's sealed Magistrate
 * docket — "rulings public, investigations sealed." Read-only,
 * pull-only (the house's pull-not-push doctrine), and always allowed at
 * Tier 1 without consultation (`src/index.ts` exempts it the same way it
 * exempts `tribune_exception`): it only ever reads the caller's own
 * session's own ledger, so there's no user-configurable rule to apply
 * and no risk a Magistrate consultation could reduce.
 */
import { defineTool, type ExtensionToolContext } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { lastDocketCases, readDocketLedgerCases, renderDocketText } from "./worker-docket.ts";

/** Shared with `src/index.ts`'s `tool_call`/`tool_result` exemptions, same reasoning as `TRIBUNE_EXCEPTION_TOOL_NAME`: no corresponding Tier-1/2 evaluation or post-execution-outcome line makes sense for a tool that only reads pi-tribune's own ledger. */
export const TRIBUNE_DOCKET_TOOL_NAME = "tribune_docket";

const DocketParams = Type.Object({
  last: Type.Optional(Type.Number({ description: "Show only the N most recent cases. Omit to show every case from this session." })),
});

export const tribuneDocketTool = defineTool({
  name: TRIBUNE_DOCKET_TOOL_NAME,
  label: "Read the Magistrate's docket",
  description:
    'Read the Magistrate\'s own readings of your past tool calls THIS session — "rulings public, investigations sealed." Shows, per case: tool, declared blast radius, effect, verdict, and any inquiry/advisory note. Never shows the witness probes it ran, the exact fact that would have flipped its verdict, or which case-law precedents it applied — those stay sealed (a human can see them via `/tribune docket --full`). Read-only, pull-only, always allowed.',
  promptSnippet: "tribune_docket — review the Magistrate's past readings of your calls this session (read-only, sealed)",
  parameters: DocketParams,
  exposure: "direct",
  async execute(_toolCallId, params, _signal, _onUpdate, ctx: ExtensionToolContext) {
    const sessionId = ctx.sessionManager.getSessionId();
    const cases = lastDocketCases(readDocketLedgerCases(ctx.cwd, sessionId), params.last);
    const text = renderDocketText(cases, { full: false }) ?? "No Magistrate-reviewed cases recorded yet this session.";
    return { content: [{ type: "text" as const, text }], details: undefined };
  },
});
