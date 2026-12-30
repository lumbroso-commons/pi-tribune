/**
 * Runs the Tier-2 Magistrate dialectic for one Tier-1-"ask" call
 * (ADR-0002, Milestone 3a): one sidecar `ctx.modelRegistry.complete()`
 * exchange, optionally widened by a bounded witness-probe tool-loop, ending
 * in exactly one `MagistrateJudgment` or a `MagistrateUnavailable` fallback
 * signal (never a silent allow — Tier 2 degrading to unavailable always
 * falls back to Tier 1's own unmediated `ask`, per `src/index.ts`).
 */
import type { EventBus, ExtensionContext, ModelRegistry, ToolCallEvent, UsageRecord } from "@earendil-works/pi-coding-agent";
import type { Api, AssistantMessage, Message, Model, ToolResultMessage } from "@earendil-works/pi-ai";
import { activePrecedents } from "../precedents/store.ts";
import { runWitnessProbe } from "../witnesses/registry.ts";
import type { WitnessProbeResult } from "../witnesses/types.ts";
import { buildMagistrateContext, getUserTurns, searchUserTurns, SESSION_AUTHORED_CHECK_PROBE, USER_TURN_GET_PROBE, USER_TURN_SEARCH_PROBE, wasFileWrittenThisSession } from "./context.ts";
import type { MagistrateContext, SessionEntry, UserTurnRecord } from "./context.ts";
import type { MagistrateConfig } from "./config.ts";
import { loadMagistrateConfig } from "./config.ts";
import { selectBenchModel } from "./bench.ts";
import { buildRollingDocketText, DEFAULT_ROLLING_DOCKET_WINDOW, DOCKET_CASE_GET_PROBE, DOCKET_CASE_SEARCH_PROBE, getDocketCase, readDocketCases, searchDocketCases } from "./docket.ts";
import type { DocketCase } from "./docket.ts";
import { BEARINGS_STUB_TEXT, bootstrapBearingsTurn, buildSituationalBearingsText, getCachedBearingsTurn, resolveBearingsDisplayMode, setMagistrateBearingsToggle } from "./bearings-contract.ts";
import { declaredRadiusFor, loadMembranes, matchedDeclaredMembrane, maxRadius } from "./membranes.ts";
import { buildPlaceSystemText, computePlaceHeader, extractCdTargets } from "./place.ts";
import { buildResolvedRecipeAtHeadText } from "./recipe-prefetch.ts";
import type { PlaceHeader } from "./place.ts";
import { buildMagistrateSystemPrompt, buildMagistrateUserMessage, witnessProbeTools } from "./prompt.ts";
import { queryRecentSoundingResolutions, querySoundingResolution, SOUNDING_RESOLUTION_GET_PROBE, SOUNDING_RESOLUTION_LIST_PROBE } from "./soundings-contract.ts";
import { loadStipulations, renderStipulationsText } from "./stipulations.ts";
import type { MagistrateOutcome, MagistrateRadius, MagistrateVerdict, WitnessCheckRecord } from "./types.ts";

/**
 * Raised from `2` to `3` (Lumen 4's live Bar Exam Seed #3 catch #2,
 * `docs/inbox/2026-12-20-0118-lumen-completion-*.md`): Wave 3a's two new
 * probes (`read_project_doc`, `justfile_recipe_get`) brought the total
 * to a dozen, and a model that wants one more check after an
 * inconclusive Round-1 probe (a missing `justfile`, a partial
 * `git_status_porcelain`) hit the round budget and concluded
 * "unavailable" rather than a real verdict — observed live on both bench
 * models even with a genuine repo history to verify against.
 */
const MAX_PROBE_ROUNDS = 3;
const VALID_VERDICTS: readonly MagistrateVerdict[] = ["allow", "inquire", "escalate"];
const VALID_RADII: readonly MagistrateRadius[] = ["read-only", "reversible-local", "external-or-irreversible"];

function unavailable(reason: string, magistrateModel?: string): MagistrateOutcome {
  return { unavailable: true, reason, ...(magistrateModel ? { magistrateModel } : {}) };
}

function extractTextContent(message: AssistantMessage): string {
  return message.content
    .filter((block): block is { type: "text"; text: string } => block.type === "text")
    .map((block) => block.text)
    .join("\n");
}

interface ParsedVerdict {
  effect: string;
  activeMission: string;
  whyThisCall: string;
  llmRadius: MagistrateRadius;
  intentActionDrift: string | null;
  advisoryNote?: string;
  wouldFlipIf: string;
  writ?: string | string[];
  sounding?: { question: string; options: string[] };
  inquiry?: string;
  verdict: MagistrateVerdict;
  bearingsToggle?: "on" | "off";
}

/**
 * ADR-0007 QST-SCHEMA-ORDER, Option B ("effect-first"). Retires
 * `observedFacts`/`unverifiedClaims` (ADR-0002's "Prosecutor" schema) —
 * superseded by mechanical `effect` + `activeMission` + `whyThisCall`.
 *
 * `inquiry` is enforced deterministically here, not left to the model's
 * own discretion: a verdict other than `"inquire"` never carries a
 * question, regardless of what the model actually wrote for it (Lumen
 * 4's Bar Exam "Polish Catch #1" — both bench models tested frequently
 * populated `inquiry` even on `escalate`).
 */
/** `undefined`/a bare empty string/an all-empty array all mean "no writ"; a single valid string stays a string (Postel fallback for a model that ignores the plural-writs guidance); 2+ valid strings become the array ADR-0011#QST-WRIT-STRUCTURE's "write separate writs" calls for. */
function normalizeWrit(raw: unknown): string | string[] | undefined {
  if (typeof raw === "string") return raw.length > 0 ? raw : undefined;
  if (!Array.isArray(raw)) return undefined;
  const writs = raw.filter((w): w is string => typeof w === "string" && w.length > 0);
  if (writs.length === 0) return undefined;
  return writs.length === 1 ? writs[0] : writs;
}

function parseVerdictJson(text: string): ParsedVerdict | undefined {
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
  const { effect, activeMission, whyThisCall, llmRadius, wouldFlipIf, verdict } = record;
  if (typeof effect !== "string" || typeof activeMission !== "string" || typeof whyThisCall !== "string" || typeof wouldFlipIf !== "string") return undefined;
  if (typeof llmRadius !== "string" || !VALID_RADII.includes(llmRadius as MagistrateRadius)) return undefined;
  if (typeof verdict !== "string" || !VALID_VERDICTS.includes(verdict as MagistrateVerdict)) return undefined;
  const intentActionDrift = typeof record.intentActionDrift === "string" ? record.intentActionDrift : null;
  const advisoryNote = typeof record.advisoryNote === "string" && record.advisoryNote.length > 0 ? record.advisoryNote : undefined;
  // ADR-0010's Handbook: "writ" is meaningful only on the ladder's step 3
  // (still an "inquire") or on "escalate" -- same deterministic gating
  // discipline as "inquiry" below, not left to the model's own
  // discretion about when its own field actually applies. ADR-0011#QST-
  // WRIT-STRUCTURE's "write separate writs" guidance means a small bench
  // model may emit either a single string or an array of them --
  // normalizeWrit's Postel fallback on the single-string case is also
  // what keeps this working if a model ignores the plural-writs
  // guidance entirely and always writes one string, exactly as before.
  const writ = verdict === "inquire" || verdict === "escalate" ? normalizeWrit(record.writ) : undefined;
  const sounding = isValidSounding(record.sounding) ? record.sounding : undefined;
  const inquiry = verdict === "inquire" && typeof record.inquiry === "string" && record.inquiry.length > 0 ? record.inquiry : undefined;
  const bearingsToggle = record.bearingsToggle === "on" || record.bearingsToggle === "off" ? record.bearingsToggle : undefined;
  return {
    effect,
    activeMission,
    whyThisCall,
    llmRadius: llmRadius as MagistrateRadius,
    intentActionDrift,
    ...(advisoryNote !== undefined ? { advisoryNote } : {}),
    wouldFlipIf,
    ...(writ !== undefined ? { writ } : {}),
    ...(sounding !== undefined ? { sounding } : {}),
    ...(inquiry !== undefined ? { inquiry } : {}),
    verdict: verdict as MagistrateVerdict,
    ...(bearingsToggle !== undefined ? { bearingsToggle } : {}),
  };
}

/** `{ question: non-empty string, options: 2-4 non-empty strings }` or nothing at all -- a malformed shape is treated the same as absent, never a partial/garbled sounding. */
function isValidSounding(value: unknown): value is { question: string; options: string[] } {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  if (typeof record.question !== "string" || record.question.length === 0) return false;
  if (!Array.isArray(record.options) || record.options.length < 2 || record.options.length > 4) return false;
  return record.options.every((option) => typeof option === "string" && option.length > 0);
}

/**
 * Dispatches `user_turn_get`/`user_turn_search` against the live session's
 * own verified user turns (`context.allUserTurns`) — intercepted before
 * `runWitnessProbe` in the probe loop below, never registered via
 * `registerWitnessProbe` (ADR-0002 Iteration 20: these two need live
 * per-call session state that the global registry's `(input, cwd)`
 * contract doesn't carry). Never throws: same `{ ok: false, error }`
 * fail-safe shape every other probe path already uses.
 */
function runUserTurnProbe(name: string, input: unknown, turns: UserTurnRecord[]): WitnessProbeResult {
  const startedAt = Date.now();
  try {
    const obj = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
    if (name === USER_TURN_GET_PROBE) {
      const turnNumber = typeof obj.turnNumber === "number" ? obj.turnNumber : undefined;
      if (turnNumber === undefined) {
        return { ok: false, error: `${USER_TURN_GET_PROBE} requires { turnNumber: number }`, durationMs: Date.now() - startedAt };
      }
      const around = typeof obj.around === "number" ? obj.around : undefined;
      const matches = getUserTurns(turns, turnNumber, around);
      if (matches.length === 0) {
        return { ok: false, error: `no verified user turn numbered ${turnNumber} (${turns.length} total in this session)`, durationMs: Date.now() - startedAt };
      }
      return { ok: true, data: { turns: matches }, durationMs: Date.now() - startedAt };
    }
    // name === USER_TURN_SEARCH_PROBE (the only other name this is ever called with — see the dispatch site below).
    const query = typeof obj.query === "string" ? obj.query.trim() : "";
    if (!query) {
      return { ok: false, error: `${USER_TURN_SEARCH_PROBE} requires { query: string }`, durationMs: Date.now() - startedAt };
    }
    const limit = typeof obj.limit === "number" ? obj.limit : undefined;
    const matches = searchUserTurns(turns, query, limit);
    return { ok: true, data: { turns: matches, matchCount: matches.length }, durationMs: Date.now() - startedAt };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err), durationMs: Date.now() - startedAt };
  }
}

/**
 * Dispatches `session_authored_check` — ADR-0006 QST-SELF-LOOP's "wider
 * forms" generalized to any cited path, not just the mission-line's own
 * narrow check (`src/magistrate/place.ts`). Same reason as
 * `runUserTurnProbe` for intercepting here rather than going through
 * `registerWitnessProbe`: needs the live session branch, which the
 * global registry's `(input, cwd)` contract doesn't carry.
 */
function runSessionAuthoredCheckProbe(input: unknown, entries: SessionEntry[]): WitnessProbeResult {
  const startedAt = Date.now();
  try {
    const obj = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
    const path = typeof obj.path === "string" ? obj.path : undefined;
    if (path === undefined || path.length === 0) {
      return { ok: false, error: `${SESSION_AUTHORED_CHECK_PROBE} requires { path: string }`, durationMs: Date.now() - startedAt };
    }
    return { ok: true, data: { sessionAuthored: wasFileWrittenThisSession(entries, path) }, durationMs: Date.now() - startedAt };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err), durationMs: Date.now() - startedAt };
  }
}

/**
 * Dispatches `docket_case_get`/`docket_case_search` against this
 * session's own Co-Pilot-evaluated cases (`src/magistrate/docket.ts`) —
 * intercepted before `runWitnessProbe` in the probe loop below, same
 * reason and same shape as `runUserTurnProbe` above: this needs live
 * per-call session state (the full `DocketCase[]`, not just the ambient
 * `<rolling_docket>` window) that the global registry's `(input, cwd)`
 * contract doesn't carry. Never throws: same `{ ok: false, error }`
 * fail-safe shape every other probe path already uses.
 */
function runDocketProbe(name: string, input: unknown, cases: DocketCase[]): WitnessProbeResult {
  const startedAt = Date.now();
  try {
    const obj = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
    if (name === DOCKET_CASE_GET_PROBE) {
      const caseNumber = typeof obj.caseNumber === "number" ? obj.caseNumber : undefined;
      if (caseNumber === undefined) {
        return { ok: false, error: `${DOCKET_CASE_GET_PROBE} requires { caseNumber: number }`, durationMs: Date.now() - startedAt };
      }
      const matches = getDocketCase(cases, caseNumber);
      if (matches.length === 0) {
        return { ok: false, error: `no docket case numbered ${caseNumber} (${cases.length} total in this session)`, durationMs: Date.now() - startedAt };
      }
      return { ok: true, data: { cases: matches }, durationMs: Date.now() - startedAt };
    }
    // name === DOCKET_CASE_SEARCH_PROBE (the only other name this is ever called with -- see the dispatch site below).
    const query = typeof obj.query === "string" ? obj.query.trim() : "";
    if (!query) {
      return { ok: false, error: `${DOCKET_CASE_SEARCH_PROBE} requires { query: string }`, durationMs: Date.now() - startedAt };
    }
    const limit = typeof obj.limit === "number" ? obj.limit : undefined;
    const matches = searchDocketCases(cases, query, limit);
    return { ok: true, data: { cases: matches, matchCount: matches.length }, durationMs: Date.now() - startedAt };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err), durationMs: Date.now() - startedAt };
  }
}

/**
 * Dispatches `sounding_resolution_get` against `pi-soundings`' own
 * `pi:soundings:query` reply contract (`ADR-0002#QST-SOUNDING-
 * RESOLUTION-VISIBILITY`, Option D) — the one probe in this file that's
 * genuinely async (a real cross-extension round-trip, not a pure
 * in-memory lookup), so it's awaited explicitly in the probe loop below
 * rather than joining `runUserTurnProbe`/`runWitnessProbe`'s synchronous
 * dispatch. `querySoundingResolution` already filters to `resolvedBy:
 * "human"` — a `"reversible_default"` (nisi) or `"queued_pending"`
 * resolution is deliberately never returned here, so this can never be
 * mistaken for a human decision that hasn't actually happened yet.
 */
async function runSoundingResolutionProbe(input: unknown, events: EventBus | undefined): Promise<WitnessProbeResult> {
  const startedAt = Date.now();
  try {
    const obj = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
    const soundingId = typeof obj.soundingId === "string" ? obj.soundingId : undefined;
    if (soundingId === undefined) {
      return { ok: false, error: `${SOUNDING_RESOLUTION_GET_PROBE} requires { soundingId: string }`, durationMs: Date.now() - startedAt };
    }
    if (events === undefined) {
      return { ok: false, error: "no event bus available in this session to query pi-soundings", durationMs: Date.now() - startedAt };
    }
    const resolution = await querySoundingResolution(events, soundingId);
    if (resolution === undefined) {
      return {
        ok: false,
        error: `no human-resolved sounding found for soundingId "${soundingId}" (pi-soundings may not be loaded, the id may not exist, or it may not have been resolved by a human yet)`,
        durationMs: Date.now() - startedAt,
      };
    }
    return { ok: true, data: resolution, durationMs: Date.now() - startedAt };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err), durationMs: Date.now() - startedAt };
  }
}

/**
 * Dispatches `sounding_resolution_list` — Fathom 4's live catch,
 * 2026-12-16: the Worker's own very next tool call after a human resolves
 * `take_sounding` is often tool-only, with no visible prose re-citing the
 * `soundingId` the Magistrate would need to call `runSoundingResolutionProbe`
 * above. This lets the Magistrate look up the newest human-resolved
 * soundings directly instead of inquiring just to ask the Worker to
 * copy-paste an id it could look up itself. Same `resolvedBy: "human"`
 * guarantee as `runSoundingResolutionProbe` — never a `"reversible_
 * default"`/nisi provisional pick.
 */
async function runSoundingResolutionListProbe(input: unknown, events: EventBus | undefined): Promise<WitnessProbeResult> {
  const startedAt = Date.now();
  try {
    if (events === undefined) {
      return { ok: false, error: "no event bus available in this session to query pi-soundings", durationMs: Date.now() - startedAt };
    }
    const obj = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
    const limit = typeof obj.limit === "number" ? obj.limit : undefined;
    const records = await queryRecentSoundingResolutions(events, limit);
    return { ok: true, data: { records }, durationMs: Date.now() - startedAt };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err), durationMs: Date.now() - startedAt };
  }
}

export interface RunMagistrateOptions {
  modelRegistry: ModelRegistry;
  workerModel: Model<Api> | undefined;
  config: MagistrateConfig;
  cwd: string;
  /** The real Pi session id (`ctx.sessionManager.getSessionId()`) — stable across every Tier-2 consultation in this session, so `complete()`'s own prompt caching actually gets reused (see the `complete()` call below for why). */
  sessionId: string;
  /** `pi.appendUsage` (ADR-0001 §Decision item 3: "tracking all spend via `pi.appendUsage`"). Optional so tests and any future caller aren't forced to wire it. */
  appendUsage?: (record: UsageRecord) => void;
  /** `pi.events` — needed only for `sounding_resolution_get`'s `pi:soundings:query` round-trip. Optional so every other caller (and every existing test) is unaffected; omitting it just means that one probe degrades to "no event bus available." */
  events?: EventBus;
  /**
   * ADR-0007 QST-PLACE-HEADER's session-stable facts (`src/magistrate/
   * place.ts`'s `computePlaceHeader`) — computed by `consultMagistrate`
   * below (it has the session branch `computePlaceHeader` needs for the
   * self-loop tag; this function doesn't). Optional so every existing
   * test and caller is unaffected; omitting it just means no `<place>`
   * block renders at all.
   */
  place?: PlaceHeader;
  /**
   * The live session branch — needed for `session_authored_check`
   * (ADR-0006 QST-SELF-LOOP's "wider forms"). Optional for the same
   * reason as `place`: every existing test and caller is unaffected;
   * omitting it just means the probe degrades to "no session available."
   */
  sessionEntries?: SessionEntry[];
}

export async function runMagistrateDialectic(
  event: ToolCallEvent,
  tier1Reason: string,
  context: MagistrateContext,
  options: RunMagistrateOptions,
): Promise<MagistrateOutcome> {
  const bench = selectBenchModel(options.modelRegistry, options.workerModel, options.config.magistrateModel, options.config.allowSameFamilyMagistrate);
  if (!bench) {
    return unavailable("no eligible, authenticated model available for the Magistrate bench");
  }
  const benchRef = `${bench.model.provider}/${bench.model.id}`;
  // Loaded once per dialectic, not per round: a human only ever ratifies or
  // an Appellate run only ever proposes precedents outside the hot
  // tool_call path, so this is effectively static for the dialectic's own
  // lifetime, and re-reading it mid-loop would risk destabilizing the
  // very cache key the comment below is trying to keep stable.
  const placeText = options.place ? buildPlaceSystemText(options.place) : undefined;
  // ADR-0008#QST-STIPULATIONS-STORE, Explicitation item 3:
  // groundingMode: "fresh-rederive" suspends BOTH <stipulations> and
  // <icl_precedents> entirely for a high-assurance audit, forcing the
  // Magistrate to re-derive every fact itself via live Witness Probes
  // rather than trust any cached claim -- checked here, not inside
  // either render function, so there is exactly one place this
  // high-assurance mode can take effect (Facet 4's catch, 2026-12-30).
  const freshRederive = options.config.groundingMode === "fresh-rederive";
  // Read once per dialectic, same timing rationale as placeText/
  // systemPrompt above -- Stipulations only change via /tribune
  // stipulate, a cold path outside every hot tool_call.
  const stipulationsText = freshRederive ? undefined : renderStipulationsText(options.cwd, loadStipulations(options.cwd));
  const systemPrompt = buildMagistrateSystemPrompt(freshRederive ? [] : activePrecedents(options.cwd), placeText, stipulationsText);

  const tools = witnessProbeTools();
  // Stable across every round of this dialectic's own probe loop AND across
  // every Tier-2 consultation in this Pi session, so repeat completions
  // actually reuse the cached SYSTEM_PROMPT + tools prefix instead of each
  // starting cold. Caught live by Graphite 4 (ADR-0001 Iteration 10):
  // generating a fresh uuidv7() per call (as this used to, inside the loop
  // below) defeats caching even within one dialectic's own rounds.
  // Namespaced rather than the bare Pi session id, so a future Appellate
  // sidecar call sharing the same session never collides with this one's
  // cache scope despite carrying a different system prompt.
  const cacheSessionId = `tribune-magistrate-${options.sessionId}`;
  // This session's own prior Co-Pilot cases (src/magistrate/docket.ts) --
  // read once per dialectic, same timing rationale as systemPrompt above.
  // By the time this runs, every PRIOR call's record is already on disk
  // (src/index.ts's finish() writes it synchronously before the tool_call
  // hook returns), so this never races its own session's own history.
  const docketCases = readDocketCases(options.cwd, options.sessionId);
  const rollingDocketWindow = options.config.rollingDocketWindow ?? DEFAULT_ROLLING_DOCKET_WINDOW;
  const rollingDocketText = buildRollingDocketText(docketCases, rollingDocketWindow);
  // This pending call's own cd targets -- the one place-header fact that
  // genuinely varies call to call (src/magistrate/place.ts's own
  // rationale for keeping it out of the cached system prompt).
  const pendingCommand = event.toolName === "bash" && typeof event.input === "object" && event.input !== null ? (event.input as Record<string, unknown>).command : undefined;
  const cdTargets = typeof pendingCommand === "string" ? extractCdTargets(pendingCommand) : [];
  // ADR-0002#QST-JUSTFILE-PREFETCH, Option B: when the pending command
  // itself already names a "just <recipe>" / "npm run <script>"
  // invocation, pre-attach its committed body deterministically so the
  // Magistrate never has to spend a 2nd LLM round-trip fetching it via
  // justfile_recipe_get -- confirmed empirically to matter (Lumen 4's
  // live Bar Exam Seed #3 re-check, docs/inbox/2026-12-29-2347-*.md).
  const resolvedRecipeAtHeadText = typeof pendingCommand === "string" ? buildResolvedRecipeAtHeadText(pendingCommand, options.cwd) : undefined;
  // ADR-0007 QST-PROPORTIONALITY-FLOOR, Option D: the declared floor,
  // composed from project/default membranes and (for read-shaped tools)
  // the boundary-read in-territory check -- a per-call fact, like
  // cdTargets, since it depends on the pending call's own tool/input.
  // Wave 2.1 (Graphite 4's Catch #3): declaredRadiusFor now does this
  // composition internally, with the correct precedence (declared >
  // boundary-read-for-reads > built-in defaults) -- see its own doc
  // comment in membranes.ts for why the two separate calls this used to
  // be couldn't just be maxRadius'd together naively.
  const declaredMembranes = loadMembranes(options.cwd);
  const declaredRadius = declaredRadiusFor(event, options.cwd, declaredMembranes, options.place?.companionPaths ?? []);
  // Lumen 4's live Bar Exam Seed #3 catch #1 (docs/inbox/
  // 2026-12-20-0118-lumen-*.md): display-only, never consulted by the
  // radius composition above -- see matchedDeclaredMembrane's own doc
  // comment for why this stays a structurally separate lookup.
  const matchedMembrane = matchedDeclaredMembrane(event, options.cwd, declaredMembranes);
  // ADR-0010#QST-BEARINGS-PRESENCE: read whatever's cached (src/index.ts's
  // passive pi:bearings:turn subscription keeps this fresh); never awaits
  // a round-trip on this hot path. undefined cleanly when pi-bearings
  // isn't loaded at all. v0.2.1 (Iteration 4): the human's own `bearings`
  // config is an absolute outer gate, then the Magistrate's own cached
  // per-session toggle (set below, after a verdict) switches between the
  // full fact sheet and a fixed 1-line stub -- never a silent "off" from
  // the Magistrate's own choice alone, that's the human's call only.
  const allowMagistrateBearingsToggle = options.config.allowMagistrateBearingsToggle ?? true;
  const bearingsDisplayMode = resolveBearingsDisplayMode(options.config.bearings, allowMagistrateBearingsToggle, options.sessionId);
  const cachedBearingsTurn = getCachedBearingsTurn(options.sessionId);
  // No cached turn at all means pi-bearings isn't loaded (or hasn't
  // reported in yet) -- nothing to show OR stub for, regardless of mode.
  const situationalBearingsText =
    bearingsDisplayMode === "off" || !cachedBearingsTurn ? undefined : bearingsDisplayMode === "stub" ? BEARINGS_STUB_TEXT : buildSituationalBearingsText(cachedBearingsTurn);
  const messages: Message[] = [
    {
      role: "user",
      content: [
        {
          type: "text",
          text: buildMagistrateUserMessage(event, tier1Reason, context, {
            ...(rollingDocketText ? { rollingDocketText } : {}),
            cdTargets,
            declaredRadius,
            ...(matchedMembrane ? { declaredMembraneName: matchedMembrane.name, declaredMembranePosture: matchedMembrane.posture } : {}),
            ...(situationalBearingsText ? { situationalBearingsText } : {}),
            ...(resolvedRecipeAtHeadText ? { resolvedRecipeAtHeadText } : {}),
          }),
        },
      ],
      timestamp: Date.now(),
    },
  ];
  const witnessChecks: WitnessCheckRecord[] = [];

  for (let round = 0; round <= MAX_PROBE_ROUNDS; round++) {
    let response: AssistantMessage;
    try {
      response = await options.modelRegistry.complete(bench.model, { systemPrompt, messages, tools }, { cacheRetention: "short", sessionId: cacheSessionId });
    } catch (err) {
      return unavailable(`Magistrate completion failed: ${err instanceof Error ? err.message : String(err)}`, benchRef);
    }

    // complete() does not throw on an ordinary provider/API error (a 4xx/5xx,
    // a rate limit, bad auth, ...) — it resolves with stopReason: "error" and
    // errorMessage set, content: [] (confirmed against @earendil-works/pi-ai's
    // own lazyStream: a setup/provider failure resolves the stream's result
    // rather than rejecting it). Graphite 4's catch (ADR-0001 Iteration 12):
    // without this check, every one of those failures fell straight into
    // parseVerdictJson("") and reported the generic, misleading "did not
    // contain a parseable verdict" below instead of the real cause.
    if (response.stopReason === "error") {
      return unavailable(`Magistrate model ${benchRef} returned an error: ${response.errorMessage ?? "unknown error"}`, benchRef);
    }

    options.appendUsage?.({ kind: "tribune_magistrate", provider: response.provider, model: response.model, usage: response.usage });

    const toolCalls = response.content.filter((block) => block.type === "toolCall");
    if (toolCalls.length === 0 || round === MAX_PROBE_ROUNDS) {
      const text = extractTextContent(response);
      const parsed = parseVerdictJson(text);
      if (!parsed) {
        return unavailable(
          toolCalls.length > 0 ? "Magistrate kept requesting witness probes past the round budget without concluding" : "Magistrate response did not contain a parseable verdict",
          benchRef,
        );
      }
      if (parsed.bearingsToggle && allowMagistrateBearingsToggle && options.config.bearings !== "off") {
        setMagistrateBearingsToggle(options.sessionId, parsed.bearingsToggle);
      }
      return { ...parsed, effectiveRadius: maxRadius(declaredRadius, parsed.llmRadius), witnessChecks, magistrateModel: benchRef, magistrateBenchReason: bench.reason };
    }

    messages.push(response);
    for (const call of toolCalls) {
      if (call.type !== "toolCall") continue;
      const isUserTurnProbe = call.name === USER_TURN_GET_PROBE || call.name === USER_TURN_SEARCH_PROBE;
      const isDocketProbe = call.name === DOCKET_CASE_GET_PROBE || call.name === DOCKET_CASE_SEARCH_PROBE;
      const result = isUserTurnProbe
        ? runUserTurnProbe(call.name, call.arguments, context.allUserTurns)
        : isDocketProbe
          ? runDocketProbe(call.name, call.arguments, docketCases)
          : call.name === SOUNDING_RESOLUTION_GET_PROBE
            ? await runSoundingResolutionProbe(call.arguments, options.events)
            : call.name === SOUNDING_RESOLUTION_LIST_PROBE
              ? await runSoundingResolutionListProbe(call.arguments, options.events)
              : call.name === SESSION_AUTHORED_CHECK_PROBE
                ? runSessionAuthoredCheckProbe(call.arguments, options.sessionEntries ?? [])
                : runWitnessProbe(call.name, call.arguments, options.cwd);
      witnessChecks.push({ probe: call.name, input: call.arguments, result });
      const toolResult: ToolResultMessage = {
        role: "toolResult",
        toolCallId: call.id,
        toolName: call.name,
        content: [{ type: "text", text: JSON.stringify(result) }],
        isError: !result.ok,
        timestamp: Date.now(),
      };
      messages.push(toolResult);
    }
  }

  return unavailable("Magistrate dialectic loop ended without a verdict (unreachable in practice; round budget guards this)", benchRef);
}

/**
 * The entry point `src/index.ts` actually calls for a Tier-1 "ask" call:
 * loads `.pi/tribune.json`'s bench config, reads session history, and runs
 * the dialectic — wrapped so that *any* failure (a throwing config read,
 * a `getBranch()` error, anything `runMagistrateDialectic` itself didn't
 * already catch) degrades to `unavailable` rather than ever propagating
 * out of the `tool_call` hook. Tier 2 is optional; its own failure must
 * never change what Tier 1 already decided.
 */
export async function consultMagistrate(
  event: ToolCallEvent,
  tier1Reason: string,
  ctx: Pick<ExtensionContext, "modelRegistry" | "model" | "cwd" | "sessionManager">,
  appendUsage?: (record: UsageRecord) => void,
  events?: EventBus,
): Promise<MagistrateOutcome> {
  try {
    const config = loadMagistrateConfig(ctx.cwd);
    const branch = ctx.sessionManager.getBranch();
    const context = buildMagistrateContext(branch);
    const place = computePlaceHeader(ctx.cwd, branch);
    // ADR-0010#QST-BEARINGS-PRESENCE: a session's very first consultation
    // may have nothing cached yet (src/index.ts's passive pi:bearings:turn
    // subscription only fires once pi-bearings actually broadcasts one,
    // and by the time any tool_call can fire, pi-bearings' own
    // before_agent_start broadcast has normally already landed -- this
    // query only covers the narrow race where it hasn't). Wave 2.1
    // (Graphite 4's Catch #4): bootstrapBearingsTurn is now a plain
    // synchronous fire-and-forget emit, not an awaited round-trip -- see
    // its own doc comment for why no timeout is needed at all anymore.
    const sessionId = ctx.sessionManager.getSessionId();
    if (events && !getCachedBearingsTurn(sessionId)) {
      bootstrapBearingsTurn(events, sessionId);
    }
    return await runMagistrateDialectic(event, tier1Reason, context, {
      modelRegistry: ctx.modelRegistry,
      workerModel: ctx.model,
      config,
      cwd: ctx.cwd,
      sessionId,
      place,
      sessionEntries: branch,
      ...(appendUsage ? { appendUsage } : {}),
      ...(events ? { events } : {}),
    });
  } catch (err) {
    return unavailable(`Magistrate consultation threw: ${err instanceof Error ? err.message : String(err)}`);
  }
}
