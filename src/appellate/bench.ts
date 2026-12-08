/**
 * Appellate bench selection (ADR-0001 §Decision item 3; ADR-0002
 * Iteration 9's `NOT:` note has the full enumerated alternatives for why
 * this deliberately does not share `src/magistrate/bench.ts`'s
 * auto-select heuristic).
 *
 * Moved out of `src/magistrate/bench.ts` (2026-12-08, applying Herbert
 * Simon's "Architecture of Complexity"): the Appellate's own selection
 * policy had no business physically living inside the Magistrate's own
 * module — same coupling smell as `src/appellate/engine.ts` importing
 * family-detection logic from there, just more direct. The facts both
 * tiers' policies are built from live in `src/shared/model-family.ts`.
 */
import type { ModelRegistry } from "@earendil-works/pi-coding-agent";
import { parseModelRef } from "../shared/model-family.ts";
import type { ModelSelection } from "../shared/model-family.ts";

/**
 * Pick a model for the Appellate reviewer (Milestone 3b) — deliberately
 * NOT `selectBenchModel` with different numbers. That function's
 * auto-select heuristic prefers the *cheapest* candidate, which is
 * correct for a Haiku-class Magistrate but exactly backwards for
 * ADR-0002's "Frontier Model Batch Review": picking the cheapest model
 * when nothing is configured would silently hand frontier-grade review
 * authority to whatever's least capable, not most. Rather than guess at
 * a "most capable" heuristic from cost alone (an even cruder proxy than
 * "cheapest" already is for the Magistrate), this requires explicit
 * configuration — `tribune.appellateModel` in `.pi/tribune.json` — and
 * returns `undefined` (unavailable) otherwise, same fail-safe shape as
 * `MagistrateUnavailable`: no Appellate review happening at all is
 * strictly safer than reviewing with a model nobody chose for the job.
 */
export function selectAppellateModel(modelRegistry: ModelRegistry, configuredRef: string | undefined): ModelSelection | undefined {
  if (!configuredRef) return undefined;
  const parsed = parseModelRef(configuredRef);
  const configured = parsed ? modelRegistry.find(parsed.provider, parsed.modelId) : undefined;
  if (!configured || !modelRegistry.hasConfiguredAuth(configured)) return undefined;
  return { model: configured, reason: `configured explicitly as "${configuredRef}"` };
}
