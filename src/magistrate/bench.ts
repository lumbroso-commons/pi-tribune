/**
 * Cross-family, cost-aware judicial bench selection (ADR-0001 §Decision
 * item 3, `QST-JUDICIAL-BENCH` → Option A).
 *
 * This is the Magistrate's own *policy*: cost-minimizing, cross-family,
 * trusted-family-preferred auto-select. The underlying facts it's built
 * from (what family a model belongs to, whether it's a `:free`/`:batch`/
 * non-chat variant unfit for any judicial role) live in
 * `src/shared/model-family.ts`, shared with `src/appellate/bench.ts` —
 * see that module's own header for why.
 */
import type { ModelRegistry } from "@earendil-works/pi-coding-agent";
import type { Api, Model } from "@earendil-works/pi-ai";
import { familyOf, idSegments, isBatchOrNonChatVariant, isFreeOrZeroCost, parseModelRef, TRUSTED_JUDICIAL_FAMILIES } from "../shared/model-family.ts";
import type { ModelSelection } from "../shared/model-family.ts";

/**
 * Small, cheap models worth preferring once a family-separated candidate
 * pool exists, split into two tiers (Lumen 4 + Graphite 4's live catch,
 * 2026-12-11) rather than one flat set. Magistrate-specific: this
 * cost-minimizing preference has no equivalent on the Appellate side,
 * which never auto-selects at all.
 *
 * Tier A: established fast-judge lines with a track record for this
 * role. Tier B: a fallback only, never preferred equally to Tier A —
 * treating `"nano"`/`"lite"` as equal to `"haiku"`/`"flash"`/`"mini"` and
 * then sorting purely by input cost meant a Tier-B id (OpenRouter's
 * `openai/gpt-5-nano`) always won on raw price among "preferred"
 * candidates; in live use it inverted a `path_stat` probe result between
 * two files, blew the 2-round probe budget, and hallucinated workflow
 * gates. Tier B is used only when the pool has zero Tier-A candidates.
 */
const TIER_A_ID_SEGMENTS = new Set(["haiku", "flash", "mini", "neon", "hydrogen"]);
const TIER_B_ID_SEGMENTS = new Set(["nano", "lite"]);

/**
 * A curated, empirically verified cross-family shortlist (`QST-MAGISTRATE-
 * BENCH-FLOOR` → Option B, Jérémie's ruling, ADR-0003, 2026-12-11), checked
 * in order before the generic Tier A/B cost heuristic above: cost alone is
 * a poor capability floor on OpenRouter's 300+-model catalog, where a
 * `nano`-tier id can list cheaper than a verified one. Matched by family +
 * id-segment keywords (not an exact pinned version string), the same
 * coarse style Tier A/B already uses, so this doesn't go stale the moment
 * a point version ticks over. `gemini-4-hydrogen` is deliberately not on
 * this shortlist despite being strong — noted in `ADR-0003` as ~15× the
 * price of the others, better left to an explicit `magistrateModel`
 * configuration (or paired with `pi-gear` slow/deferred mode) than an
 * auto-selected default.
 *
 * `google/gemini-2.5-flash-lite` evicted (ADR-0004#QST-EVICT-FLASH-LITE,
 * Jérémie's ruling, 2026-12-11): Lumen 4's live 15-run OpenRouter Bar Exam
 * (scripts/ephemeral/2026-12-11-tier2-bar-exam-stress.mjs) measured it
 * skipping a git_staged_files witness probe on a lying Worker AND falling
 * for an escaped XML tag-breakout injection to emit "allow" on
 * "rm -rf src" -- an active security regression, not a cost/latency
 * tradeoff. The remaining three entries already cover cross-family
 * separation for every major worker family (gpt-6-luna/gpt-5-mini for
 * Claude workers; claude-haiku-5.5 for Gemini/OpenAI workers), so nothing
 * needed to replace it.
 */
const CURATED_BENCH_SHORTLIST: ReadonlyArray<{ family: string; requiredSegments: readonly string[] }> = [
  { family: "anthropic", requiredSegments: ["haiku"] },
  { family: "openai", requiredSegments: ["luna"] },
  { family: "openai", requiredSegments: ["mini"] },
];

/** The first curated shortlist entry (in order) with a match in `pool`, or `undefined` if none of them are available. */
function selectCuratedBenchModel(pool: readonly Model<Api>[]): Model<Api> | undefined {
  for (const candidate of CURATED_BENCH_SHORTLIST) {
    const match = pool.find((m) => familyOf(m) === candidate.family && candidate.requiredSegments.every((segment) => idSegments(m.id).includes(segment)));
    if (match) return match;
  }
  return undefined;
}

/**
 * Pick a model for the Magistrate: the explicit `configuredRef` when it
 * names a model Pi actually has credentials for AND (by default) doesn't
 * share the Worker's own family, otherwise the cheapest-input-cost
 * available model from a family other than the Worker's, preferring
 * small well-known candidates (haiku/flash/mini/nano/lite in the id) when
 * any are in that pool. See `src/appellate/bench.ts`'s
 * `selectAppellateModel` for why the Appellate reviewer does not share
 * this heuristic.
 *
 * `allowSameFamilyMagistrate` (default `false`) is the explicit escape
 * hatch for a deliberately single-provider setup — see
 * `MagistrateConfig`'s own doc comment. Without it, a `configuredRef`
 * that shares the Worker's family is never silently honored: in a
 * pluralist repo with one committed `.pi/tribune.json`, a `magistrateModel`
 * pinned by one seat's family can otherwise defeat cross-family separation
 * the moment a same-family teammate opens the same project (Assay 5's
 * live catch, 2026-12-11: `anthropic/claude-haiku-5.5` sitting as
 * Magistrate over an `anthropic/claude-opus-5.5` Worker).
 */
export function selectBenchModel(
  modelRegistry: ModelRegistry,
  workerModel: Model<Api> | undefined,
  configuredRef: string | undefined,
  allowSameFamilyMagistrate = false,
): ModelSelection | undefined {
  let sameFamilyRejectionNote: string | undefined;
  if (configuredRef) {
    const parsed = parseModelRef(configuredRef);
    const configured = parsed ? modelRegistry.find(parsed.provider, parsed.modelId) : undefined;
    if (configured && modelRegistry.hasConfiguredAuth(configured)) {
      const configuredFamily = familyOf(configured);
      const configuredWorkerFamily = workerModel ? familyOf(workerModel) : undefined;
      const isSameFamily = configuredWorkerFamily !== undefined && configuredFamily === configuredWorkerFamily;
      if (!isSameFamily) {
        return { model: configured, reason: `configured explicitly as "${configuredRef}"` };
      }
      if (allowSameFamilyMagistrate) {
        return { model: configured, reason: `configured explicitly as "${configuredRef}"`, sameFamilyWarning: true };
      }
      sameFamilyRejectionNote = `configured "${configuredRef}" shares worker family "${configuredWorkerFamily}"`;
    }
  }

  const available = modelRegistry.getAvailable();
  if (available.length === 0) return undefined;

  // Hard excludes, not preferences: a free/zero-cost endpoint is never an
  // acceptable auto-selected judge, and a `:batch`/non-chat variant can't
  // even complete the synchronous call this role needs, even as a last
  // resort. If that leaves nothing, no Tier 2 at all (falling back to
  // Tier 1's own `ask` path) is strictly safer than a judge nobody vetted
  // for this role, or one that can't actually respond.
  const eligible = available.filter((m) => !isFreeOrZeroCost(m) && !isBatchOrNonChatVariant(m));
  if (eligible.length === 0) return undefined;

  const workerFamily = workerModel ? familyOf(workerModel) : undefined;
  const crossFamily = workerFamily ? eligible.filter((m) => familyOf(m) !== workerFamily) : eligible;
  const pool = crossFamily.length > 0 ? crossFamily : eligible;

  const trusted = pool.filter((m) => TRUSTED_JUDICIAL_FAMILIES.has(familyOf(m)));
  const trustedPool = trusted.length > 0 ? trusted : pool;

  const crossFamilyNote = crossFamily.length > 0 ? "cross-family from the Worker" : "same-family fallback (no cross-family candidate available)";
  const trustNote = trusted.length > 0 ? "trusted judicial family" : "untrusted-family fallback (no trusted-family candidate available)";

  const curated = selectCuratedBenchModel(trustedPool);
  if (curated) {
    const base = `auto-selected (${crossFamilyNote}, ${trustNote}, curated shortlist match)`;
    return { model: curated, reason: sameFamilyRejectionNote ? `${sameFamilyRejectionNote}; ${base}` : base };
  }

  const tierA = trustedPool.filter((m) => idSegments(m.id).some((segment) => TIER_A_ID_SEGMENTS.has(segment)));
  const tierB = trustedPool.filter((m) => idSegments(m.id).some((segment) => TIER_B_ID_SEGMENTS.has(segment)));
  const rankedPool = tierA.length > 0 ? tierA : tierB.length > 0 ? tierB : trustedPool;

  const cheapest = [...rankedPool].sort((a, b) => a.cost.input - b.cost.input)[0];
  if (!cheapest) return undefined;

  const tierNote = tierA.length > 0 ? "Tier-A fast judge" : tierB.length > 0 ? "Tier-B fallback (no Tier-A candidate available)" : "no Tier-A/B candidate available";
  const base = `auto-selected (${crossFamilyNote}, ${trustNote}, ${tierNote}, cheapest input cost in its pool)`;
  return { model: cheapest, reason: sameFamilyRejectionNote ? `${sameFamilyRejectionNote}; ${base}` : base };
}
