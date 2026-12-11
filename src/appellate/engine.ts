/**
 * Runs the Tier-3 Appellate review for one claim/outcome pair (ADR-0002,
 * Milestone 3b): one sidecar `ctx.modelRegistry.complete()` exchange, no
 * tool-loop (unlike the Magistrate — see `prompt.ts`'s header for why a
 * retrospective review never re-probes current state), ending in exactly
 * one `AppellateFinding` or an `AppellateUnavailable` fallback signal.
 *
 * Also implements the `/tribune review --batch`/`--collect` consumer
 * slice of `pi-gear` `ADR-0008`'s `QST-TRIBUNE-BATCH-CONTRACT` (closing
 * `docs/TECHNICAL-DEBT.md` TD-0009): `submitAppellateBatch` and
 * `collectAppellateBatch` share the exact same scoring logic
 * (`scoreAppellateResponse`) the synchronous `reviewPair` path already
 * uses, so a batched item and a synchronous one are judged identically —
 * only how the raw text got here differs.
 */
import * as crypto from "node:crypto";
import type { EventBus, ModelRegistry, UsageRecord } from "@earendil-works/pi-coding-agent";
import type { AssistantMessage, Message } from "@earendil-works/pi-ai";
import { BATCH_REQUEST_TIMEOUT_MS, CAPABILITIES_TIMEOUT_MS, emitWithReply, PI_TRIBUNE_CONSUMER } from "./batch-contract.ts";
import type { PiBatchCapabilitiesRequest, PiBatchCollectResult, PiBatchItemInput, PiBatchSubmitResult } from "./batch-contract.ts";
import { loadManifest, markCollected, saveManifest } from "../batches/store.ts";
import type { BatchManifest } from "../batches/types.ts";
import { readLedgerFile } from "../ledger/reader.ts";
import { ledgerFilePath } from "../ledger/paths.ts";
import type { MagistrateConfig } from "../magistrate/config.ts";
import { familyOf, parseModelRef } from "../shared/model-family.ts";
import { selectAppellateModel } from "./bench.ts";
import { buildAppellateSystemPrompt, buildAppellateUserMessage } from "./prompt.ts";
import { findReviewablePairs } from "./pairing.ts";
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

/** The family of an `appellateModel` string, however it arrived — a live-resolved `Model` (sync path) or a plain `<provider>/<model-id>` string pinned in a batch manifest (collect path). */
function familyOfRef(ref: string): string {
  const parsed = parseModelRef(ref);
  return parsed ? familyOf({ provider: parsed.provider, id: parsed.modelId }) : ref;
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

/**
 * Scores one Appellate response's raw text against one pair, regardless
 * of whether that text came from a synchronous `complete()` call or a
 * `pi-gear` batch item — the judgment is identical either way; only how
 * the text got here differs. `appellateModel` is a plain `<provider>/
 * <model-id>` string rather than a live `Model`, so both the synchronous
 * path (which has a real resolved `Model`) and the batch-collect path
 * (which only has a manifest's pinned string) can call this the same way.
 */
function scoreAppellateResponse(pair: ReviewablePair, text: string, appellateModel: string): AppellateOutcome {
  const toolCallId = pair.evaluation.toolCallId;
  const parsed = parseReviewJson(text);
  if (!parsed) {
    return unavailable(toolCallId, "Appellate response did not contain a parseable review", appellateModel);
  }
  const appellateFamily = familyOfRef(appellateModel);
  // Prefer the Worker's own workerFamily (stamped directly on the Case
  // Ledger record at evaluation time) over re-deriving it from
  // workerModel via parseModelRef, which returns undefined for a bare
  // direct-provider model id (e.g. "claude-sonnet-5", no "<provider>/"
  // prefix) -- silently reporting sameFamilyWarning: false for every
  // direct-provider Worker regardless of its real family (Lumen 4's live
  // catch, ADR-0003, 2026-12-11). Falls back to the old re-derivation
  // only for a pre-Iteration-14 record that never had workerFamily at all.
  const workerSharesFamily = pair.evaluation.workerFamily !== undefined ? pair.evaluation.workerFamily === appellateFamily : sharesFamily(pair.evaluation.workerModel, appellateFamily);
  const sameFamilyWarning = sharesFamily(pair.evaluation.magistrateModel, appellateFamily) || workerSharesFamily;
  return { ...parsed, toolCallId, appellateModel, sameFamilyWarning };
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

const NO_APPELLATE_MODEL_REASON =
  'no tribune.appellateModel configured (or not authenticated) — Appellate review requires an explicit choice, see src/appellate/bench.ts\'s selectAppellateModel. Example .pi/tribune.json: { "appellateModel": "anthropic/claude-sonnet-5" }';

export async function reviewPair(pair: ReviewablePair, options: RunAppellateReviewOptions): Promise<AppellateOutcome> {
  const toolCallId = pair.evaluation.toolCallId;
  const bench = selectAppellateModel(options.modelRegistry, options.config.appellateModel);
  if (!bench) {
    return unavailable(toolCallId, NO_APPELLATE_MODEL_REASON);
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

  return scoreAppellateResponse(pair, extractTextContent(response), benchRef);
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

// ---------------------------------------------------------------------------
// pi-gear ADR-0008 QST-TRIBUNE-BATCH-CONTRACT consumer slice (TD-0009)
// ---------------------------------------------------------------------------

export interface SubmitBatchOptions {
  events: EventBus;
  config: MagistrateConfig;
  cwd: string;
  sessionId: string;
}

export type SubmitBatchOutcome = { ok: true; manifest: BatchManifest } | { ok: false; reason: string };

/** `pi-tribune:<sessionId>:<appellateModel>:<sortedToolCallIdsHash>` (Graphite 4's spec) — lets a crash-resubmit of the exact same pairs dedupe to the existing job instead of double-billing. */
function idempotencyKeyFor(sessionId: string, appellateModel: string, toolCallIds: string[]): string {
  const hash = crypto.createHash("sha256").update([...toolCallIds].sort().join(",")).digest("hex").slice(0, 16);
  return `${PI_TRIBUNE_CONSUMER}:${sessionId}:${appellateModel}:${hash}`;
}

/**
 * Submits one Appellate batch over `pi-gear:batch:*`. Returns `{ ok:
 * false, reason }` — never throws — for every reason `/tribune review
 * --batch` should fall back to the existing synchronous loop: no
 * `appellateModel` configured, no `pi-gear` listener answered
 * `capabilities` within `CAPABILITIES_TIMEOUT_MS` (not installed, or
 * genuinely not responding), or `submit` itself came back `ok: false`
 * (e.g. `zdr_blocked`, `unsupported_surface`).
 */
export async function submitAppellateBatch(pairs: ReviewablePair[], options: SubmitBatchOptions): Promise<SubmitBatchOutcome> {
  if (!options.config.appellateModel) {
    return { ok: false, reason: NO_APPELLATE_MODEL_REASON };
  }
  const appellateModel = options.config.appellateModel;

  const caps = await emitWithReply<Parameters<PiBatchCapabilitiesRequest["reply"]>[0]>(options.events, "pi-gear:batch:capabilities", { protocol: 1 }, CAPABILITIES_TIMEOUT_MS);
  if (!caps || !caps.protocols.includes(1)) {
    return { ok: false, reason: "pi-gear is not installed (or did not respond to a capabilities probe)" };
  }

  const items: PiBatchItemInput[] = pairs.map((pair) => ({ customId: pair.evaluation.toolCallId, userMessage: buildAppellateUserMessage(pair) }));
  const idempotencyKey = idempotencyKeyFor(options.sessionId, appellateModel, items.map((i) => i.customId));

  const result = await emitWithReply<PiBatchSubmitResult>(
    options.events,
    "pi-gear:batch:submit",
    { protocol: 1, consumer: PI_TRIBUNE_CONSUMER, idempotencyKey, modelRef: appellateModel, systemPrompt: buildAppellateSystemPrompt(), items },
    BATCH_REQUEST_TIMEOUT_MS,
  );
  if (!result) {
    return { ok: false, reason: "pi-gear did not respond to the batch submission within the timeout" };
  }
  if (!result.ok) {
    return { ok: false, reason: `pi-gear batch submission failed (${result.code}): ${result.reason}` };
  }

  const manifest: BatchManifest = {
    jobId: result.jobId,
    providerJobId: result.providerJobId,
    sessionId: options.sessionId,
    cwd: options.cwd,
    appellateModel,
    wireMechanism: result.wireMechanism,
    itemCount: result.itemCount,
    ...(result.estimatedColdCostUsd !== undefined ? { estimatedColdCostUsd: result.estimatedColdCostUsd } : {}),
    submittedAt: Date.now(),
  };
  saveManifest(manifest);
  return { ok: true, manifest };
}

export type CollectBatchOutcome = { ok: true; status: "pending" | "running" } | { ok: true; status: "completed"; sessionId: string; outcomes: AppellateOutcome[] } | { ok: false; reason: string };

/**
 * Collects one previously-submitted batch. On `"completed"`, re-derives
 * the exact same `ReviewablePair[]` the submit side built — by re-reading
 * the *original* session's own append-only Case Ledger, not by having
 * `pi-gear` round-trip that context — and scores each returned item with
 * the same `scoreAppellateResponse` the synchronous path uses, using the
 * manifest's *pinned* `appellateModel` rather than re-reading live
 * config (which could have changed since submit).
 */
export async function collectAppellateBatch(jobId: string, options: { events: EventBus }): Promise<CollectBatchOutcome> {
  const manifest = loadManifest(jobId);
  if (!manifest) {
    return { ok: false, reason: `no batch manifest found for job "${jobId}"` };
  }

  const result = await emitWithReply<PiBatchCollectResult>(options.events, "pi-gear:batch:collect", { protocol: 1, consumer: PI_TRIBUNE_CONSUMER, jobId }, BATCH_REQUEST_TIMEOUT_MS);
  if (!result) {
    return { ok: false, reason: "pi-gear did not respond to the collect request within the timeout" };
  }
  if (!result.ok) {
    return { ok: false, reason: `pi-gear collect failed (${result.code}): ${result.reason}` };
  }
  if (result.status !== "completed") {
    return { ok: true, status: result.status };
  }

  const sourcePath = ledgerFilePath(manifest.cwd, manifest.sessionId);
  const pairsById = new Map(findReviewablePairs(readLedgerFile(sourcePath)).map((pair) => [pair.evaluation.toolCallId, pair]));

  const outcomes: AppellateOutcome[] = result.items.map((item) => {
    if (!item.ok) {
      return unavailable(item.customId, `pi-gear batch item failed (${item.code}): ${item.reason}`, manifest.appellateModel);
    }
    const pair = pairsById.get(item.customId);
    if (!pair) {
      return unavailable(item.customId, "collected a batch item with no matching reviewable pair in this session's ledger", manifest.appellateModel);
    }
    return scoreAppellateResponse(pair, item.text, manifest.appellateModel);
  });

  markCollected(jobId);
  return { ok: true, status: "completed", sessionId: manifest.sessionId, outcomes };
}
