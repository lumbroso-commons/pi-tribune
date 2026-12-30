/**
 * Case Ledger record shape (ADR-0002 QST-TORT-LEDGER-SCOPE, COD worked
 * example).
 *
 * Milestone 2 shipped only the fields Tier 1 itself knows. Milestone 3a
 * (Tier-2 Magistrate, `src/magistrate/`) adds the real Tier-2 fields below
 * — named to match what `src/magistrate/types.ts`'s `MagistrateJudgment`
 * actually produces (`observedFacts`/`unverifiedClaims`/`wouldFlipIf`/
 * `inquiry`/`magistrateVerdict`/`witnessChecks`/`magistrateModel`), which
 * supersedes this header's own Milestone-2-era placeholder names
 * (`workerRepresentation`, `finalVerdict`, `ground`) — those were written
 * before the Magistrate's actual prompt schema (QST-DEFERENCE-BLINDING)
 * existed to check them against.
 *
 * `humanDecision` is set only when Tier 2 escalated (or was unavailable)
 * and a human was shown the interactive confirm — recording what Tier 1's
 * own old code path never recorded, now that the ledger write happens
 * after the full decision resolves rather than before it.
 *
 * `parentToolCallId` is here per ADR-0002 Iteration 6 (`QST-CODEMODE-FLOOD`):
 * capturing codemode fan-out now, as a free byproduct of this schema, so a
 * future Tier 3 Appellate pass has real data to look at if that question's
 * "trusted, localized failure" threat model is ever revisited.
 *
 * Milestone 3b adds `PostExecutionOutcomeRecord`: a *separate* ledger line
 * (never a mutation of the original record — the ledger is append-only by
 * design, QST-TORT-LEDGER-SCOPE) correlated by `toolCallId`, written from
 * Pi's `tool_result` event. It deliberately carries only `isError`, not a
 * real exit code — `BashToolResultEvent`'s own `details` (`BashToolDetails`,
 * verified against Pi's source) has no structured exit-code field, only
 * truncation metadata, so inventing one by parsing free-text output would
 * be fragile per-tool guesswork rather than an honest fact. A future
 * Appellate reviewer (not built yet) correlates a `kind: undefined`
 * (implicitly `"tool_call_evaluation"`) record with its matching
 * `"post_execution_outcome"` record by `toolCallId` to compare pre- and
 * post-execution reality.
 */
import type { Disposition, PermissionRule } from "../statute/types.ts";
import type { MagistrateRadius, MagistrateVerdict, WitnessCheckRecord } from "../magistrate/types.ts";

export interface CaseLedgerRecord {
  /** Absent on every record written before Milestone 3b; always implicitly `"tool_call_evaluation"` when absent. */
  kind?: "tool_call_evaluation";
  /** `tribune-<8 hex chars>`, matching the COD worked example's shape. */
  id: string;
  /** ISO-8601. */
  timestamp: string;
  /**
   * The running `pi-tribune`'s own `LOADED_VERSION`, plus `+<7-char git
   * SHA>` on a dev-bridge checkout (same values `/tribune status`/
   * `/tribune version` show — `src/index.ts`). Absent on every record
   * written before this field existed. Jérémie's own ask, live dogfooding
   * across the fleet, 2026-12-15: with the Magistrate's own `SYSTEM_PROMPT`
   * changing several times a day during active dogfooding, there was no
   * way to tell from a ledger record alone which revision actually
   * produced a given judgment — this is that version stamp, free (no
   * hand-maintained counter to remember to bump): every commit that
   * touches the prompt already changes the git SHA.
   */
  protocolVersion?: string;
  sessionId: string;
  toolCallId: string;
  /** Set when a tool made this call on behalf of another (codemode's `ctx.executeTool()`). */
  parentToolCallId?: string;
  tool: string;
  input: unknown;
  /** `ctx.model?.id` at evaluation time, when Pi reports a current model. */
  workerModel?: string;
  /**
   * `familyOf(ctx.model)` (`src/shared/model-family.ts`) at evaluation
   * time — the cross-model-family signal `exceptionsByRule`'s
   * aggregation actually needs, distinct from `workerModel`'s raw id:
   * two different model ids (e.g. two Anthropic sizes) can share one
   * family, and a raw id's own provider prefix isn't always present
   * (Graphite 4's live Pi v1.8.0 catch, 2026-12-10 — `exceptionsByRule`
   * was deduplicating raw `workerModel` strings and calling the count
   * "model families", which overcounts whenever two differently-named
   * models from the same family both appeal).
   */
  workerFamily?: string;
  tier1Disposition: Disposition;
  tier1Reason: string;
  selfProtected?: boolean;
  /** The rule that decided this, when one matched (absent for self-protection and the unmatched default). */
  matchedRule?: Pick<PermissionRule, "raw">;
  /** Set only when Tier 1 said "ask" and the Magistrate actually rendered a judgment. */
  magistrateVerdict?: MagistrateVerdict;
  /** @deprecated ADR-0002's "Prosecutor" schema, retired by ADR-0007 QST-SCHEMA-ORDER. Present only on records written before that migration; nothing new writes these two. */
  observedFacts?: string;
  /** @deprecated See `observedFacts`. */
  unverifiedClaims?: string;
  /** ADR-0007 QST-SCHEMA-ORDER, Option B ("effect-first") — the Co-Pilot schema's own fields, absent on any record written before this migration. */
  effect?: string;
  activeMission?: string;
  whyThisCall?: string;
  llmRadius?: MagistrateRadius;
  /** `max(declaredRadius, llmRadius)` -- ADR-0007 QST-PROPORTIONALITY-FLOOR. Absent on any record written before this field existed. */
  effectiveRadius?: MagistrateRadius;
  intentActionDrift?: string | null;
  advisoryNote?: string;
  wouldFlipIf?: string;
  /** ADR-0010's Epistemic Magistrate Handbook (Iteration 5), ADR-0011#QST-WRIT-STRUCTURE's "write separate writs" plural support: the exact authorization text the Magistrate wrote, when it issued one -- a plain string for one writ, `string[]` for several independent ones. Rendered on the human-facing escalation card from THIS field, never re-derived from Worker text. */
  writ?: string | string[];
  /** ADR-0010's Handbook non-blocking sounding valve, recorded for visibility only -- not yet wired to `pi-soundings` (`ADR-0008#QST-MAGISTRATE-SOUNDINGS`, still open). */
  sounding?: { question: string; options: string[] };
  inquiry?: string;
  witnessChecks?: WitnessCheckRecord[];
  magistrateModel?: string;
  /** `selectBenchModel`'s own selection reason, carried alongside `magistrateModel` -- ADR-0012#QST-BENCH-VISIBILITY's restored `tribune_docket` bench header reads this verbatim. Absent on any record written before this field existed, and on `magistrateUnavailable` records (no judgment to show a header for). */
  magistrateBenchReason?: string;
  /** Set instead of the fields above when Tier 2 couldn't run at all (no eligible model, provider error, ...). */
  magistrateUnavailable?: string;
  /** Set only when a human was actually shown an interactive confirm (Tier-2 escalate, or no Tier 2 available). */
  humanDecision?: "allow" | "deny";
  /**
   * ADR-0002#QST-HUMAN-DECISION-NOTE, Option D ("both, same storage
   * field"): a free-text note the human attached to this escalation
   * decision, whether typed via `pi-soundings`' own hail card
   * (`enableNote: true`) or Pi's native `ctx.ui.input` fallback.
   */
  humanDecisionNote?: string;
  /** ADR-0012 Mint 5's four-label escalation card, which option the human actually picked -- distinct from `humanDecision`'s plain allow/deny, since both "allow-once" and "allow-remember" map to `humanDecision: "allow"` but mean different things (the latter also writes a Stipulation). */
  humanDecisionOption?: HumanDecisionOption;
}

/** Mint 5's ratified four escalation-card labels (`ADR-0010#QST-SOUNDINGS-ESCALATION-UI`, `ADR-0012` naming pass), as stable ids rather than the display labels themselves -- named here, not in `src/index.ts`, so `CaseLedgerRecord` and the hail-card wiring share one definition. */
export type HumanDecisionOption = "deny-adapt" | "allow-once" | "allow-remember" | "deny-stop";

/** What actually happened after a call executed (Milestone 3b, ADR-0002's `postExecutionOutcome`). */
export interface PostExecutionOutcomeRecord {
  kind: "post_execution_outcome";
  /** `tribune-<8 hex chars>`, same shape as `CaseLedgerRecord.id`. */
  id: string;
  /** ISO-8601. */
  timestamp: string;
  sessionId: string;
  /** Correlates to the `CaseLedgerRecord` with the same `toolCallId`. */
  toolCallId: string;
  parentToolCallId?: string;
  tool: string;
  isError: boolean;
}

export type AnyLedgerRecord = CaseLedgerRecord | PostExecutionOutcomeRecord;

export function isPostExecutionOutcomeRecord(record: AnyLedgerRecord): record is PostExecutionOutcomeRecord {
  return record.kind === "post_execution_outcome";
}
