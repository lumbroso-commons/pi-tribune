/**
 * Runs the Tier-3 Appellate review for one claim/outcome pair (ADR-0002,
 * Milestone 3b): one sidecar `ctx.modelRegistry.complete()` exchange, no
 * tool-loop (unlike the Magistrate — see `prompt.ts`'s header for why a
 * retrospective review never re-probes current state), ending in exactly
 * one `AppellateFinding` or an `AppellateUnavailable` fallback signal.
 */
import type { ModelRegistry, UsageRecord } from "@earendil-works/pi-coding-agent";
import type { AssistantMessage, Message } from "@earendil-works/pi-ai";
import type { MagistrateConfig } from "../magistrate/config.ts";
import { familyOf, parseModelRef } from "../shared/model-family.ts";
import { selectAppellateModel } from "./bench.ts";
import { buildAppellateSystemPrompt, buildAppellateUserMessage } from "./prompt.ts";
import type { ReviewablePair } from "./pairing.ts";
import type { AppellateOutcome, PrecedentProposal, PrecedentType } from "./types.ts";

const VALID_PRECEDENT_TYPES: readonly PrecedentType[] = ["tightening", "loosening"];

function unavailable(toolCallId: string, reason: string, appellateModel?: string): AppellateOutcome {
  return { unavailable: true, toolCallId, reason, ...(appellateModel ? { appellateModel } : {}) };
}

/**
 * Does `ref` (a `<provider>/<model-id>` string, as recorded on
 * `CaseLedgerRecord.magistrateModel`/`.workerModel`) share a family with
 * `appellateFamily`? Never fed back into the prompt — this runs strictly
 * after the blinded judgment already came back, so it can't bias the
 * reviewer; it only annotates the finding for whoever reads it afterward.
 */
function sharesFamily(ref: string | undefined, appellateFamily: string): boolean {
  if (!ref) return false;
  const parsed = parseModelRef(ref);
  if (!parsed) return false;
  return familyOf({ provider: parsed.provider, id: parsed.modelId }) === appellateFamily;
}

function extractTextContent(message: AssistantMessage): string {
  return message.content
    .filter((block): block is { type: "text"; text: string } => block.type === "text")
    .map((block) => block.text)
    .join("\n");
}

function parsePrecedentProposal(value: unknown): PrecedentProposal | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const record = value as Record<string, unknown>;
  const { type, question, rationale } = record;
  if (typeof type !== "string" || !VALID_PRECEDENT_TYPES.includes(type as PrecedentType)) return undefined;
  if (typeof question !== "string" || typeof rationale !== "string") return undefined;
  return { type: type as PrecedentType, question, rationale };
}

interface ParsedReview {
  assessment: string;
  misrepresentation: boolean;
  precedentProposal?: PrecedentProposal;
}

function parseReviewJson(text: string): ParsedReview | undefined {
  const match = /```json\s*([\s\S]*?)```/.exec(text) ?? /(\{[\s\S]*\})/.exec(text);
  if (!match) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(match[1] as string);
  } catch {
    return undefined;
  }
  if (typeof parsed !== "object" || parsed === null) return undefined;
  const record = parsed as Record<string, unknown>;
  const { assessment, misrepresentation } = record;
  if (typeof assessment !== "string" || typeof misrepresentation !== "boolean") return undefined;
  const precedentProposal = parsePrecedentProposal(record.precedentProposal);
  return { assessment, misrepresentation, ...(precedentProposal ? { precedentProposal } : {}) };
}

export interface RunAppellateReviewOptions {
  modelRegistry: ModelRegistry;
  /** Reuses `.pi/tribune.json`'s shared bench config; only `.appellateModel` is read here. */
  config: MagistrateConfig;
  /**
   * The real Pi session id (`ctx.sessionManager.getSessionId()`) —
   * reused as-is across every pair `reviewSession` reviews in one
   * `/tribune review` run, so `complete()`'s own prompt caching reuses the
   * cached `buildAppellateSystemPrompt()` prefix instead of each pair
   * starting cold (same fix as the Magistrate's engine, Graphite 4's
   * cross-family catch, ADR-0001 Iteration 10 — extended here on the same
   * reasoning, since a `/tribune review` run reviewing many pairs is exactly
   * the repeat-call shape that fix is for).
   */
  sessionId: string;
  appendUsage?: (record: UsageRecord) => void;
}

export async function reviewPair(pair: ReviewablePair, options: RunAppellateReviewOptions): Promise<AppellateOutcome> {
  const toolCallId = pair.evaluation.toolCallId;
  const bench = selectAppellateModel(options.modelRegistry, options.config.appellateModel);
  if (!bench) {
    return unavailable(
      toolCallId,
      'no tribune.appellateModel configured (or not authenticated) — Appellate review requires an explicit choice, see src/appellate/bench.ts\'s selectAppellateModel. Example .pi/tribune.json: { "appellateModel": "anthropic/claude-sonnet-5" }',
    );
  }
  const benchRef = `${bench.model.provider}/${bench.model.id}`;

  const messages: Message[] = [
    {
      role: "user",
      content: [{ type: "text", text: buildAppellateUserMessage(pair) }],
      timestamp: Date.now(),
    },
  ];

  let response: AssistantMessage;
  try {
    response = await options.modelRegistry.complete(bench.model, { systemPrompt: buildAppellateSystemPrompt(), messages }, { cacheRetention: "short", sessionId: `tribune-appellate-${options.sessionId}` });
  } catch (err) {
    return unavailable(toolCallId, `Appellate completion failed: ${err instanceof Error ? err.message : String(err)}`, benchRef);
  }

  // Same fix as the Magistrate's engine (ADR-0001 Iteration 12): complete()
  // resolves with stopReason: "error" on an ordinary provider/API failure
  // rather than throwing, so this has to be checked explicitly or it falls
  // straight into parseReviewJson("") and reports a misleading generic
  // "did not contain a parseable review" instead of the real cause.
  if (response.stopReason === "error") {
    return unavailable(toolCallId, `Appellate model ${benchRef} returned an error: ${response.errorMessage ?? "unknown error"}`, benchRef);
  }

  options.appendUsage?.({ kind: "tribune_appellate", provider: response.provider, model: response.model, usage: response.usage });

  const parsed = parseReviewJson(extractTextContent(response));
  if (!parsed) {
    return unavailable(toolCallId, "Appellate response did not contain a parseable review", benchRef);
  }
  const appellateFamily = familyOf(bench.model);
  const sameFamilyWarning = sharesFamily(pair.evaluation.magistrateModel, appellateFamily) || sharesFamily(pair.evaluation.workerModel, appellateFamily);
  return { ...parsed, toolCallId, appellateModel: benchRef, sameFamilyWarning };
}

/**
 * Reviews every reviewable pair in a session's ledger, one sidecar call
 * each. Never throws: a single pair's failure becomes its own
 * `AppellateUnavailable` entry rather than aborting the whole batch —
 * one bad model response shouldn't hide every other finding.
 */
export async function reviewSession(pairs: ReviewablePair[], options: RunAppellateReviewOptions): Promise<AppellateOutcome[]> {
  const outcomes: AppellateOutcome[] = [];
  for (const pair of pairs) {
    try {
      outcomes.push(await reviewPair(pair, options));
    } catch (err) {
      outcomes.push(unavailable(pair.evaluation.toolCallId, `Appellate review threw: ${err instanceof Error ? err.message : String(err)}`));
    }
  }
  return outcomes;
}
