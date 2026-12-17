/**
 * Declared thresholds ("membranes") — ADR-0006 QST-MEMBRANE-CLASSES,
 * Option D — feeding ADR-0007 QST-PROPORTIONALITY-FLOOR's declared-floor
 * composition (`effectiveRadius = max(declaredRadius, llmRadius)`).
 *
 * Reuses the Statute's own pattern grammar entirely (`parseRule` +
 * `ruleMatches`) rather than inventing a second one — Assay 5's own
 * rationale: "it reuses the Statute pattern grammar that already
 * exists," and the opacity-hiding-inside-recipes problem belongs with
 * the human who wrote the `justfile`, not a second guess by this module.
 *
 * Two floors compose here:
 *   1. Membrane matching (`declaredRadiusFor`): `.pi/tribune.json`'s own
 *      `thresholds` array, checked first, then a small set of shipped
 *      defaults so a zero-config install still behaves sensibly.
 *      Unmatched calls fail closed to the strictest class — "subsystems
 *      don't redraw their own walls," so an undeclared, undefaulted call
 *      never gets the benefit of the doubt.
 *   2. Boundary-read classification (`boundaryReadFloor`): "read is not
 *      harmless" — an out-of-territory read (outside `cwd` and outside
 *      declared `place.companionPaths`) carries real ingress
 *      (prompt-injection) and egress (provider-privacy) harms even
 *      though zero bytes mutate on disk, so it floors at the same
 *      severity bucket as an ordinary in-repo mutation ("reversible-
 *      local") rather than being auto-passed as risk-free "read-only."
 *      ("boundary-read" is the ADR's own name for this floor; it reuses
 *      the "reversible-local" enum value rather than a fourth radius
 *      class, which doesn't exist on `MagistrateRadius` — the one
 *      behavioral property the ADR actually asks for (never auto-pass
 *      as "read-only") is preserved either way.)
 *
 * What this module does NOT do: nothing here overrides the Magistrate's
 * own verdict based on `effectiveRadius`. The ADR specifies the
 * composition and that the LLM "may only tighten, never downgrade," but
 * doesn't specify a mechanical verdict-override when the floor is high
 * and the model still says "allow" — inventing one wasn't this
 * increment's call to make unilaterally, so `effectiveRadius` is
 * computed, surfaced to the prompt as a stated fact, and recorded for
 * audit, but a verdict-override policy (if wanted) is still open.
 */
import type { ToolCallEvent } from "@earendil-works/pi-coding-agent";
import * as fs from "node:fs";
import * as path from "node:path";
import { ruleMatches } from "../statute/engine.ts";
import { pathInputOf, toMatchablePath } from "../statute/match.ts";
import { parseRule } from "../statute/rules.ts";
import type { MagistrateRadius } from "./types.ts";

export type MembranePosture = "casual" | "standard" | "strict";

export interface MembraneDeclaration {
  name: string;
  match: string[];
  posture: MembranePosture;
}

const POSTURE_TO_RADIUS: Record<MembranePosture, MagistrateRadius> = {
  casual: "read-only",
  standard: "reversible-local",
  strict: "external-or-irreversible",
};

/** The empty-world default when nothing — declared or built-in — matches at all (QST-MEMBRANE-CLASSES: "Unmatched calls are treated as the stricter class"). */
const FAIL_CLOSED_RADIUS: MagistrateRadius = "external-or-irreversible";

/**
 * Shipped so a zero-config install still behaves sensibly (Graphite 4's
 * own Iteration-3 addition to Option D). Declared project thresholds
 * (`.pi/tribune.json`) are checked first and can override or extend
 * these — see `declaredRadiusFor` below. Deliberately modest, not
 * exhaustive: a gap here just falls through to the fail-closed default,
 * which is the correct, safe behavior either way.
 */
const BUILT_IN_DEFAULTS: MembraneDeclaration[] = [
  { name: "local-work", match: ["Read(**)", "Edit(**)", "Bash(git add:*)", "Bash(git commit:*)", "Bash(npm test:*)", "Bash(npm run:*)"], posture: "standard" },
  { name: "release", match: ["Bash(git push:*)", "Bash(git tag:*)", "Bash(npm publish:*)", "Bash(just tag-release:*)", "Bash(just release:*)"], posture: "strict" },
];

/** Reads `.pi/tribune.json`'s `thresholds` array. Never throws: `[]` on a missing file, malformed JSON, or a malformed entry (that one entry is skipped, not the whole array). */
export function loadMembranes(cwd: string): MembraneDeclaration[] {
  let text: string;
  try {
    text = fs.readFileSync(path.join(cwd, ".pi", "tribune.json"), "utf8");
  } catch {
    return [];
  }
  try {
    const parsed = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null) return [];
    const raw = (parsed as Record<string, unknown>).thresholds;
    if (!Array.isArray(raw)) return [];
    const declared: MembraneDeclaration[] = [];
    for (const entry of raw) {
      if (typeof entry !== "object" || entry === null) continue;
      const e = entry as Record<string, unknown>;
      if (typeof e.name !== "string") continue;
      if (!Array.isArray(e.match) || e.match.length === 0 || !e.match.every((m) => typeof m === "string")) continue;
      if (e.posture !== "casual" && e.posture !== "standard" && e.posture !== "strict") continue;
      declared.push({ name: e.name, match: e.match as string[], posture: e.posture });
    }
    return declared;
  } catch {
    return [];
  }
}

/**
 * The declared floor for `event` — `declared` (from `loadMembranes`)
 * checked first, then the built-in defaults, each membrane's `match`
 * patterns tested via the exact same `ruleMatches` Tier 1 itself uses.
 * Always returns a radius (never `undefined`): the fail-closed default
 * when nothing matches at all.
 */
export function declaredRadiusFor(event: ToolCallEvent, cwd: string, declared: MembraneDeclaration[]): MagistrateRadius {
  for (const membrane of [...declared, ...BUILT_IN_DEFAULTS]) {
    for (const rawPattern of membrane.match) {
      if (ruleMatches(parseRule(rawPattern), event, cwd)) return POSTURE_TO_RADIUS[membrane.posture];
    }
  }
  return FAIL_CLOSED_RADIUS;
}

function isReadShapedTool(event: ToolCallEvent): boolean {
  return event.toolName === "read" || event.toolName === "grep" || event.toolName === "find" || event.toolName === "ls";
}

function isInTerritory(abs: string, cwd: string, companionPaths: string[]): boolean {
  const withinRoot = (root: string) => abs === root || abs.startsWith(root.endsWith(path.sep) ? root : `${root}${path.sep}`);
  if (withinRoot(cwd)) return true;
  return companionPaths.some((p) => withinRoot(path.isAbsolute(p) ? p : path.resolve(cwd, p)));
}

/**
 * `undefined` when `event` isn't a read-shaped tool at all (bash's own
 * membrane matching above is a separate, coarser mechanism — generically
 * telling "read-only" bash apart from everything else would need a
 * command allowlist this function doesn't have) or has no path input.
 * Otherwise `"read-only"` inside `cwd`/`companionPaths`, `"reversible-
 * local"` (the "boundary-read" floor — see this module's own header
 * comment for why that name maps onto this enum value) outside them.
 */
export function boundaryReadFloor(event: ToolCallEvent, cwd: string, companionPaths: string[]): MagistrateRadius | undefined {
  if (!isReadShapedTool(event)) return undefined;
  const target = pathInputOf(event);
  if (target === undefined) return undefined;
  const { abs } = toMatchablePath(target, cwd);
  return isInTerritory(abs, cwd, companionPaths) ? "read-only" : "reversible-local";
}

const RADIUS_RANK: Record<MagistrateRadius, number> = { "read-only": 0, "reversible-local": 1, "external-or-irreversible": 2 };

/** `max(a, b)` over the `MagistrateRadius` severity order — the one-line TypeScript composition QST-PROPORTIONALITY-FLOOR's own Option B calls for ("a one-line change in TypeScript, not prompt engineering"). */
export function maxRadius(a: MagistrateRadius, b: MagistrateRadius): MagistrateRadius {
  return RADIUS_RANK[a] >= RADIUS_RANK[b] ? a : b;
}
