/**
 * Cross-tier model-selection primitives — pure facts about a model
 * (which family it belongs to, whether it's usable at all for a
 * synchronous judicial role), shared between the Magistrate's own
 * auto-select policy (`src/magistrate/bench.ts`) and the Appellate's
 * (`src/appellate/bench.ts`). Extracted from `src/magistrate/bench.ts`
 * (2026-12-08, applying Herbert Simon's "Architecture of Complexity":
 * `src/appellate/engine.ts` importing these straight from
 * `src/magistrate/bench.ts` meant Appellate depended on Magistrate's own
 * module for logic that was never actually Magistrate-specific — the
 * dependency edge pointed the wrong way relative to what the code
 * actually was). Each tier's own *policy* (cost-minimizing auto-select
 * for the Magistrate; explicit-config-only for the Appellate) stays in
 * that tier's own file; only the shared facts live here.
 */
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

/**
 * The model family a candidate actually belongs to, for cross-family
 * separation. A gateway-routed model's family lives in its *model id*,
 * not its provider id — Pi's own convention (see `CLAUDE.md`'s own
 * `openrouter/google/gemini-4-carbon`) is `<gateway-provider>/<family>/
 * <model>`, so the family is the model id's first path segment. This is
 * a best-effort default, not an exhaustive classifier — providers not
 * covered above fall back to using the provider id itself as the family
 * (safe: cross-family separation just becomes a no-op for that
 * provider, never a wrong pairing).
 */
export function familyOf(model: Pick<Model<Api>, "provider" | "id">): string {
  if (GATEWAY_PROVIDERS.has(model.provider)) {
    const firstSegment = model.id.split("/")[0];
    if (firstSegment) {
      // OpenRouter's own "always-latest" aliases carry a leading "~"
      // (verified directly against this package's bundled
      // providers/data/openrouter.json: "~anthropic/claude-haiku-latest",
      // "~google/gemini-hydrogen-latest", ...) — without stripping it,
      // familyOf returned "~anthropic" instead of "anthropic", missing
      // TRUSTED_JUDICIAL_FAMILIES and every cross-family equality check
      // for any alias id (Lumen 4's live catch, ADR-0003, 2026-12-11).
      return firstSegment.startsWith("~") ? firstSegment.slice(1) : firstSegment;
    }
  }
  return FAMILY_BY_PROVIDER[model.provider] ?? model.provider;
}

/** A model id split on its whole `-`/`_`/`.`/`/`-delimited segments, lowercased — not a raw substring search: "mini" as a raw substring would false-positive on "gemini" (it contains "mini" literally), which is exactly backwards. */
export function idSegments(modelId: string): string[] {
  return modelId.toLowerCase().split(/[-_./]+/);
}

/**
 * Never auto-select a `:free` or `$0`-input-cost endpoint for a
 * judicial role: caught live against real Pi + OpenRouter (Graphite 4,
 * ADR-0001 Iteration 10) picking `openrouter/upstage/solar-mini-4-5`
 * purely because it sorted cheapest among 300+ gateway-listed models. A
 * `:free`/`$0` community endpoint often logs prompts for training and
 * has flaky tool-calling — exactly the two properties a judicial role
 * reading the Worker's real bash commands and user turns can least
 * afford. Explicit `tribune.magistrateModel`/`tribune.appellateModel`
 * configuration still wins regardless (the user asked for it by name);
 * only *auto-select* excludes these.
 */
export function isFreeOrZeroCost(model: Model<Api>): boolean {
  return model.id.toLowerCase().endsWith(":free") || model.cost.input === 0;
}

/**
 * Never auto-select a `:batch` variant, or a non-chat-capable model id
 * (audio/realtime/tts/transcribe/embedding), for a role that needs a
 * synchronous `complete()` reply: caught live against real Pi +
 * OpenRouter (Graphite 4, ADR-0001 Iteration 12) picking
 * `anthropic/claude-haiku-5.5:batch` ($0.05/M, half the price of the
 * synchronous `anthropic/claude-haiku-5.5` at $0.10/M) purely because it
 * sorted cheapest — `:batch` variants exist for providers' own
 * asynchronous Batch APIs and fail a normal synchronous `complete()`
 * call; confirmed against this package's own bundled OpenRouter model
 * data (`providers/data/openrouter.json`) that every `:batch` entry
 * carries the identical `type: "chat"` as its synchronous counterpart,
 * so nothing in the registry's own typing already excludes it. Same
 * explicit-config-always-wins carve-out as `isFreeOrZeroCost` above.
 */
const NON_CHAT_ID_SEGMENTS = new Set(["audio", "realtime", "tts", "transcribe", "embedding"]);

export function isBatchOrNonChatVariant(model: Model<Api>): boolean {
  if (model.id.toLowerCase().endsWith(":batch")) return true;
  return idSegments(model.id).some((segment) => NON_CHAT_ID_SEGMENTS.has(segment));
}

/**
 * Families with a track record as general-purpose, well-resourced model
 * providers — preferred for an auto-selected judicial role over an
 * arbitrary third-party family a multi-vendor gateway happens to expose
 * (same OpenRouter catch as `isFreeOrZeroCost` above: 300+ models means
 * "cheapest cross-family" can land on a niche, unvetted vendor). This is
 * a preference with a fallback, not a hard exclude: an arbitrary family
 * is still allowed when nothing trusted is available.
 */
export const TRUSTED_JUDICIAL_FAMILIES = new Set(["anthropic", "google", "openai", "xai"]);

/** A model chosen for a judicial role (Magistrate or Appellate), plus why. */
export interface ModelSelection {
  model: Model<Api>;
  reason: string;
  /** True only when an explicitly configured Magistrate was honored despite sharing the Worker's own family, via `allowSameFamilyMagistrate: true` — a deliberate opt-out of cross-family separation, worth flagging even though it's not blocked (Assay 5's live catch, 2026-12-11). */
  sameFamilyWarning?: boolean;
}

/** Parses a `<provider>/<model-id>` ref, matching how Pi itself scopes a model (e.g. `.pi/tribune.json`'s `magistrateModel`/`appellateModel`). */
export function parseModelRef(ref: string): { provider: string; modelId: string } | undefined {
  const slash = ref.indexOf("/");
  if (slash <= 0 || slash === ref.length - 1) return undefined;
  return { provider: ref.slice(0, slash), modelId: ref.slice(slash + 1) };
}
