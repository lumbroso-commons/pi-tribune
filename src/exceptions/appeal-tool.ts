/**
 * The `tribune_appeal` tool (ADR-0002 `QST-APPEALS-DOCKET`, Option B+,
 * Slice 3 of the Hora pipeline — Iteration 12): lets a Worker file a Bill
 * of Exceptions against a Tier-1 "deny" it just received.
 *
 * Pure evidentiary record, never persuasion: by the time this tool runs,
 * the block it responds to has already happened and stands unconditionally
 * — calling this tool changes nothing about that call. The acknowledgment
 * text below is deliberately flat and non-negotiating for the same reason
 * — the invariant has to hold in the tool's own response, not just in how
 * the record is stored.
 *
 * Grounds-first by schema, not by convention: `grounds` and
 * `wouldHaveBeenAcceptable` are both required fields, mirroring the
 * Magistrate/Appellate schema's own grounds-before-verdict ordering, so the
 * appeal doesn't just reproduce the same deference bias one level up.
 *
 * Scope is deliberately narrow: only a `tier1Disposition === "deny"` record
 * that matched a user-configured Statute rule is appealable. A
 * self-protection block (ADR-0001 Decision item 1: non-overridable by
 * design) is not a rule a human can revise through this mechanism, so an
 * appeal against one is rejected outright — verified against
 * `src/statute/engine.ts`: the only way to reach `disposition: "deny"` is
 * either `selfProtected: true` or a `matchedRule` deny rule; the no-match
 * default is always `"ask"`, never `"deny"`.
 */
import { defineTool, type ExtensionToolContext } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { ledgerFilePath } from "../ledger/paths.ts";
import { readLedgerFile } from "../ledger/reader.ts";
import { isPostExecutionOutcomeRecord } from "../ledger/types.ts";
import type { AnyLedgerRecord, CaseLedgerRecord } from "../ledger/types.ts";
import { fileException, loadExceptions } from "./store.ts";

/**
 * Bounds on a single filing, so a looping or misbehaving Worker can't
 * spam the Exceptions Roll from one denied call (Graphite 4's review,
 * 2026-12-10). `fileException`/`loadExceptions` themselves stay
 * uncapped — Slice 1's own design deliberately allows multiple distinct
 * appeals per block (a revised filing, or two different Workers hitting
 * the same rule) as real evidence; the cap belongs here, at the
 * Worker-facing surface, not in the dumb persistence layer underneath it.
 */
const MAX_APPEALS_PER_BLOCK = 3;
const MAX_FIELD_LENGTH = 2000;

function truncate(text: string, maxLength: number): string {
  return text.length > maxLength ? `${text.slice(0, maxLength)}… [truncated]` : text;
}

/**
 * `tribune_appeal`'s own tool name, shared with `src/index.ts`'s
 * `tool_call`/`tool_result` handlers (which exempt it entirely — Graphite
 * 4's live Pi v1.8.0 catch, 2026-12-10: Pi fires `tool_call` for every
 * registered tool, including extension-registered ones, so without this
 * exemption `tribune_appeal` itself got routed through ordinary Tier-1/
 * Tier-2 evaluation as an unruled "ask" — a real Magistrate call, or an
 * interactive confirm dialog, every time a Worker filed the very appeal
 * pi-tribune's own block message had just invited it to file) and with
 * `src/ledger/counterfactual.ts` (belt-and-suspenders filter against an
 * already-polluted ledger from before this fix shipped).
 */
export const TRIBUNE_APPEAL_TOOL_NAME = "tribune_appeal";

const AppealParams = Type.Object({
  toolCallId: Type.String({ description: "The toolCallId of the Tier-1 block this appeals." }),
  grounds: Type.String({ description: "What is wrong with this block, concretely — not a bare objection." }),
  wouldHaveBeenAcceptable: Type.String({ description: "What would have made this call acceptable, concretely." }),
});

function findDeniableRecord(records: readonly AnyLedgerRecord[], toolCallId: string): CaseLedgerRecord | undefined {
  for (const record of records) {
    if (!isPostExecutionOutcomeRecord(record) && record.toolCallId === toolCallId) return record;
  }
  return undefined;
}

/** True only for a block this mechanism may be appealed against — see this module's header comment. */
export function isAppealable(record: CaseLedgerRecord): record is CaseLedgerRecord & { matchedRule: { raw: string } } {
  return record.tier1Disposition === "deny" && record.selfProtected !== true && record.matchedRule !== undefined;
}

export const tribuneAppealTool = defineTool({
  name: TRIBUNE_APPEAL_TOOL_NAME,
  label: "File Bill of Exceptions",
  description:
    'File a non-binding evidentiary appeal against a Tier-1 pi-tribune block you just received. This never reopens, reverses, or softens that block — it only contributes evidence toward a future human review of the underlying rule. Only usable for the toolCallId of a call pi-tribune denied, in this same session, by a configured rule (not pi-tribune\'s own non-overridable self-protection).',
  promptSnippet: "tribune_appeal — file a non-binding appeal against a pi-tribune block (does not change the block)",
  parameters: AppealParams,
  exposure: "direct",
  async execute(_toolCallId, params, _signal, _onUpdate, ctx: ExtensionToolContext) {
    const sessionId = ctx.sessionManager.getSessionId();
    let records: AnyLedgerRecord[] = [];
    try {
      records = readLedgerFile(ledgerFilePath(ctx.cwd, sessionId));
    } catch {
      records = [];
    }

    const denied = findDeniableRecord(records, params.toolCallId);
    if (denied === undefined || !isAppealable(denied)) {
      return {
        content: [
          {
            type: "text" as const,
            text: `No appealable Tier-1 block found for toolCallId "${params.toolCallId}" in this session. Only a call denied by a configured Statute rule can be appealed.`,
          },
        ],
        details: undefined,
        isError: true,
      };
    }

    const alreadyFiled = loadExceptions(ctx.cwd).filter((e) => e.sessionId === sessionId && e.blockedToolCallId === params.toolCallId).length;
    if (alreadyFiled >= MAX_APPEALS_PER_BLOCK) {
      return {
        content: [{ type: "text" as const, text: `Already filed ${alreadyFiled} appeal(s) against toolCallId "${params.toolCallId}" in this session — not filing another.` }],
        details: undefined,
        isError: true,
      };
    }

    fileException(ctx.cwd, {
      filedAt: new Date().toISOString(),
      sessionId,
      blockedToolCallId: params.toolCallId,
      tool: denied.tool,
      matchedRuleRaw: denied.matchedRule.raw,
      tier1Reason: denied.tier1Reason,
      ...(denied.workerModel !== undefined ? { workerModel: denied.workerModel } : {}),
      ...(denied.workerFamily !== undefined ? { workerFamily: denied.workerFamily } : {}),
      grounds: truncate(params.grounds, MAX_FIELD_LENGTH),
      wouldHaveBeenAcceptable: truncate(params.wouldHaveBeenAcceptable, MAX_FIELD_LENGTH),
    });

    return {
      content: [{ type: "text" as const, text: "Appeal recorded as evidence. This does not change the block; the call stays denied." }],
      details: undefined,
    };
  },
});
