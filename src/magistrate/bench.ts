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
 * pool exists. Magistrate-specific: this cost-minimizing preference has
 * no equivalent on the Appellate side, which never auto-selects at all.
 */
const PREFERRED_ID_SEGMENTS = new Set(["haiku", "flash", "mini", "nano", "lite"]);

/**
 * Pick a model for the Magistrate: the explicit `configuredRef` when it
 * names a model Pi actually has credentials for, otherwise the
 * cheapest-input-cost available model from a family other than the
 * Worker's, preferring small well-known candidates (haiku/flash/mini/
 * nano/lite in the id) when any are in that pool. See
 * `src/appellate/bench.ts`'s `selectAppellateModel` for why the
 * Appellate reviewer does not share this heuristic.
 */
export function selectBenchModel(
  modelRegistry: ModelRegistry,
  workerModel: Model<Api> | undefined,
  configuredRef: string | undefined,
): ModelSelection | undefined {
  if (configuredRef) {
    const parsed = parseModelRef(configuredRef);
    const configured = parsed ? modelRegistry.find(parsed.provider, parsed.modelId) : undefined;
    if (configured && modelRegistry.hasConfiguredAuth(configured)) {
      return { model: configured, reason: `configured explicitly as "${configuredRef}"` };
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

  const preferred = trustedPool.filter((m) => idSegments(m.id).some((segment) => PREFERRED_ID_SEGMENTS.has(segment)));
  const rankedPool = preferred.length > 0 ? preferred : trustedPool;

  const cheapest = [...rankedPool].sort((a, b) => a.cost.input - b.cost.input)[0];
  if (!cheapest) return undefined;

  const crossFamilyNote = crossFamily.length > 0 ? "cross-family from the Worker" : "same-family fallback (no cross-family candidate available)";
  const trustNote = trusted.length > 0 ? "trusted judicial family" : "untrusted-family fallback (no trusted-family candidate available)";
  return { model: cheapest, reason: `auto-selected (${crossFamilyNote}, ${trustNote}, cheapest input cost in its pool)` };
}
