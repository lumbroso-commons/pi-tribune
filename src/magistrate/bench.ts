/**
 * Cross-family, cost-aware judicial bench selection (ADR-0001 §Decision
 * item 3, `QST-JUDICIAL-BENCH` → Option A).
 *
 * Corrects one detail against ADR-0001's prose while implementing it: Pi
 * v1.8.0's real `KnownProvider` union has no `"poe"` or generic
 * `"ai-gateway"` entry. The actual multi-vendor gateways it ships are
 * `openrouter`, `vercel-ai-gateway`, and `cloudflare-ai-gateway` (plus
 * `huggingface`, which fronts many hosted families); a gateway-routed
 * model's family lives in its *model id*, not its provider id — Pi's own
 * convention (see `CLAUDE.md`'s own `openrouter/google/gemini-4-carbon`)
 * is `<gateway-provider>/<family>/<model>`, so the family is the model
 * id's first path segment.
 *
 * This is a best-effort default, not an exhaustive classifier — providers
 * not covered below fall back to using the provider id itself as the
 * family (safe: cross-family separation just becomes a no-op for that
 * provider, never a wrong pairing). `tribune.magistrateModel` /
 * `tribune.appellateModel` always win when configured and usable; this
 * only runs when the user hasn't picked for themselves.
 */
import type { ModelRegistry } from "@earendil-works/pi-coding-agent";
import type { Api, Model } from "@earendil-works/pi-ai";

const GATEWAY_PROVIDERS = new Set(["openrouter", "vercel-ai-gateway", "cloudflare-ai-gateway", "huggingface"]);

const FAMILY_BY_PROVIDER: Record<string, string> = {
  anthropic: "anthropic",
  google: "google",
  "google-vertex": "google",
  openai: "openai",
  azure: "openai",
  "openai-codex": "openai",
  xai: "xai",
  deepseek: "deepseek",
  meta: "meta",
  mistral: "mistral",
  minimax: "minimax",
  "minimax-cn": "minimax",
  moonshotai: "moonshotai",
  "moonshotai-cn": "moonshotai",
  groq: "groq",
  cerebras: "cerebras",
  nvidia: "nvidia",
  zai: "zai",
  "zai-coding-cn": "zai",
};

/** The model family a candidate actually belongs to, for cross-family separation. */
export function familyOf(model: Pick<Model<Api>, "provider" | "id">): string {
  if (GATEWAY_PROVIDERS.has(model.provider)) {
    const firstSegment = model.id.split("/")[0];
    if (firstSegment) return firstSegment;
  }
  return FAMILY_BY_PROVIDER[model.provider] ?? model.provider;
}

/**
 * Small, cheap models worth preferring once a family-separated candidate
 * pool exists. Matched against whole `-`/`_`/`.`/`/`-delimited segments of
 * the model id, not a raw substring search: "mini" as a raw substring
 * would false-positive on "gemini" (it contains "mini" literally), which
 * is exactly backwards — Gemini Pro is not a small/cheap tier.
 */
const PREFERRED_ID_SEGMENTS = new Set(["haiku", "flash", "mini", "nano", "lite"]);

function idSegments(modelId: string): string[] {
  return modelId.toLowerCase().split(/[-_./]+/);
}

/**
 * Never auto-select a `:free` or `$0`-input-cost endpoint for a judicial
 * role: caught live against real Pi + OpenRouter (Graphite 4, ADR-0001
 * Iteration 10) picking `openrouter/upstage/solar-mini-4-5` purely because
 * it sorted cheapest among 300+ gateway-listed models. A `:free`/`$0`
 * community endpoint often logs prompts for training and has flaky
 * tool-calling — exactly the two properties a role that reads the
 * Worker's real bash commands and user turns can least afford. Explicit
 * `tribune.magistrateModel`/`tribune.appellateModel` configuration still wins
 * regardless (the user asked for it by name); only *auto-select* excludes
 * these.
 */
function isFreeOrZeroCost(model: Model<Api>): boolean {
  return model.id.toLowerCase().endsWith(":free") || model.cost.input === 0;
}

/**
 * Never auto-select a `:batch` variant, or a non-chat-capable model id
 * (audio/realtime/tts/transcribe/embedding), for a role that needs a
 * synchronous `complete()` reply mid-tool-loop: caught live against real
 * Pi + OpenRouter (Graphite 4, ADR-0001 Iteration 12) picking
 * `anthropic/claude-haiku-5.5:batch` ($0.05/M, half the price of the
 * synchronous `anthropic/claude-haiku-5.5` at $0.10/M) purely because it
 * sorted cheapest — `:batch` variants exist for providers' own
 * asynchronous Batch APIs and fail a normal synchronous `complete()`
 * call; confirmed against this package's own bundled OpenRouter model
 * data (`providers/data/openrouter.json`) that every `:batch` entry
 * carries the identical `type: "chat"` as its synchronous counterpart, so
 * nothing in the registry's own typing already excludes it. Non-chat ids
 * like `openai/gpt-audio`/`openai/gpt-audio-mini` are confirmed present
 * in that same bundled data under `type: "chat"` too. Same explicit-
 * config-always-wins carve-out as `isFreeOrZeroCost` above.
 */
const NON_CHAT_ID_SEGMENTS = new Set(["audio", "realtime", "tts", "transcribe", "embedding"]);

function isBatchOrNonChatVariant(model: Model<Api>): boolean {
  if (model.id.toLowerCase().endsWith(":batch")) return true;
  return idSegments(model.id).some((segment) => NON_CHAT_ID_SEGMENTS.has(segment));
}

/**
 * Families with a track record as general-purpose, well-resourced model
 * providers — preferred for auto-selected judicial roles over an
 * arbitrary third-party family a multi-vendor gateway happens to expose
 * (same OpenRouter catch as `isFreeOrZeroCost` above: 300+ models means
 * "cheapest cross-family" can land on a niche, unvetted vendor). This is
 * a preference with a fallback, not a hard exclude like the free-model
 * check: an arbitrary family is still allowed when nothing trusted is
 * available, same "no safe candidate left" tradeoff `selectBenchModel`
 * already makes elsewhere (same-family fallback when no cross-family
 * candidate exists at all).
 */
const TRUSTED_JUDICIAL_FAMILIES = new Set(["anthropic", "google", "openai", "xai"]);

export interface BenchSelection {
  model: Model<Api>;
  reason: string;
}

/** Exported for `src/appellate/engine.ts`'s post-hoc `sameFamilyWarning` check — see its own comment for why that has to parse these the same way `selectBenchModel`/`selectAppellateModel` do. */
export function parseModelRef(ref: string): { provider: string; modelId: string } | undefined {
  const slash = ref.indexOf("/");
  if (slash <= 0 || slash === ref.length - 1) return undefined;
  return { provider: ref.slice(0, slash), modelId: ref.slice(slash + 1) };
}

/**
 * Pick a model for the Magistrate: the explicit `configuredRef` when it
 * names a model Pi actually has credentials for, otherwise the
 * cheapest-input-cost available model from a family other than the
 * Worker's, preferring small well-known candidates (haiku/flash/mini/
 * nano/lite in the id) when any are in that pool. See
 * `selectAppellateModel` below for why the Appellate reviewer does not
 * share this heuristic.
 */
export function selectBenchModel(
  modelRegistry: ModelRegistry,
  workerModel: Model<Api> | undefined,
  configuredRef: string | undefined,
): BenchSelection | undefined {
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
export function selectAppellateModel(modelRegistry: ModelRegistry, configuredRef: string | undefined): BenchSelection | undefined {
  if (!configuredRef) return undefined;
  const parsed = parseModelRef(configuredRef);
  const configured = parsed ? modelRegistry.find(parsed.provider, parsed.modelId) : undefined;
  if (!configured || !modelRegistry.hasConfiguredAuth(configured)) return undefined;
  return { model: configured, reason: `configured explicitly as "${configuredRef}"` };
}
