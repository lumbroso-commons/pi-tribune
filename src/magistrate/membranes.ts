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
 *
 * Wave 2.1 hardening (Graphite 4's cross-family review,
 * `2026-12-17-1913-*.md`), two catches:
 *
 * Catch #2 — compound-command threshold smuggling: matching a `bash`
 * event's *unsplit* command string against membrane patterns one at a
 * time (first match wins) let an earlier, looser-postured pattern shadow
 * a later, stricter one on a compound command — `"npm test && git push
 * --force origin main"` matched `"Bash(npm test:*)"` first (the unsplit
 * string literally starts with `"npm test "`) and never reached
 * `"Bash(git push:*)"` at all. Fixed by splitting the command (the same
 * `splitShellCommand` Tier 1's own `evaluateBashPermission` uses) and
 * composing each segment's independently-matched radius via `maxRadius`
 * — the compound command is exactly as dangerous as its most dangerous
 * segment, never diluted by a milder one appearing first.
 *
 * Catch #3 — `boundaryReadFloor`'s `"read-only"` was unreachable dead
 * code: `BUILT_IN_DEFAULTS`'s own `"Read(**)"` entry matched every
 * in-`cwd` read under `posture: "standard"` (`"reversible-local"`)
 * *before* `boundaryReadFloor` ever got a chance to return its own
 * `"read-only"` for that same in-territory read, and `maxRadius` then
 * always kept the stricter `"reversible-local"` — so a plain in-repo
 * `read` could never actually earn `"read-only"`. Worse, `grep`/`find`/
 * `ls`/in-repo `write`/companion-path reads matched *nothing* in
 * `BUILT_IN_DEFAULTS` at all (no entries for those tools, and
 * `matchPathPattern("**", ...)` doesn't match a path outside `cwd`), so
 * they fell all the way to `FAIL_CLOSED_RADIUS` and permanently pinned
 * the declared floor at `"external-or-irreversible"` regardless of what
 * `boundaryReadFloor` said. Fixed with an explicit precedence order in
 * `declaredRadiusFor`: (1) a human-*declared* membrane (`.pi/
 * tribune.json`'s own `thresholds`, never the built-ins) wins outright,
 * composed with `boundaryReadFloor` via `maxRadius`; (2) otherwise, a
 * read-shaped tool's radius comes directly from `boundaryReadFloor`,
 * bypassing `BUILT_IN_DEFAULTS` entirely; (3) only a non-read-shaped,
 * undeclared call falls through to `BUILT_IN_DEFAULTS` (now also
 * covering `"Write(**)"`, previously missing alongside `"Edit(**)"`).
 */
import { isToolCallEventType, type ToolCallEvent } from "@earendil-works/pi-coding-agent";
import * as fs from "node:fs";
import * as path from "node:path";
import { isInTerritory } from "../shared/territory.ts";
import { ruleMatches } from "../statute/engine.ts";
import { matchBashPattern, pathInputOf, splitShellCommand, toMatchablePath } from "../statute/match.ts";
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
  { name: "local-work", match: ["Read(**)", "Edit(**)", "Write(**)", "Bash(git add:*)", "Bash(git commit:*)", "Bash(npm test:*)", "Bash(npm run:*)"], posture: "standard" },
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

/** First membrane (in list order) whose pattern matches this single already-split bash segment — `undefined` when the segment, on its own, isn't matched by a `bash` pattern anywhere in `membranes`. Non-`bash` patterns inside a membrane's `match` array are simply skipped here (they can't match a bash segment at all). */
function matchBashSegment(segment: string, membranes: MembraneDeclaration[]): MagistrateRadius | undefined {
  for (const membrane of membranes) {
    for (const rawPattern of membrane.match) {
      const rule = parseRule(rawPattern);
      if (rule.tool === "bash" && (rule.pattern === undefined || matchBashPattern(rule.pattern, segment))) {
        return POSTURE_TO_RADIUS[membrane.posture];
      }
    }
  }
  return undefined;
}

/**
 * The radius `membranes` alone assigns to `event`, or `undefined` when
 * this list has no opinion at all (an empty list, or — for a bash event
 * — at least one segment this list's `bash` patterns don't cover, since
 * a partially-covered compound command must fall through in full rather
 * than silently ignoring its uncovered segment). `unmatchedSegmentFloor`
 * is the radius an uncovered bash *segment* gets when `membranes` is
 * meant to be the final fallback (`BUILT_IN_DEFAULTS`, passed
 * `FAIL_CLOSED_RADIUS`) rather than an earlier, optional pass (`declared`,
 * passed `undefined`, so an uncovered segment there defeats the whole
 * pass instead of being silently skipped).
 */
function radiusFromMembranes(event: ToolCallEvent, cwd: string, membranes: MembraneDeclaration[], unmatchedSegmentFloor: MagistrateRadius | undefined): MagistrateRadius | undefined {
  if (membranes.length === 0) return undefined;
  if (isToolCallEventType("bash", event)) {
    const { segments } = splitShellCommand(event.input.command);
    const radii: MagistrateRadius[] = [];
    for (const segment of segments) {
      const matched = matchBashSegment(segment, membranes);
      if (matched === undefined) {
        if (unmatchedSegmentFloor === undefined) return undefined;
        radii.push(unmatchedSegmentFloor);
      } else {
        radii.push(matched);
      }
    }
    return radii.length > 0 ? radii.reduce(maxRadius) : undefined;
  }
  for (const membrane of membranes) {
    for (const rawPattern of membrane.match) {
      if (ruleMatches(parseRule(rawPattern), event, cwd)) return POSTURE_TO_RADIUS[membrane.posture];
    }
  }
  return unmatchedSegmentFloor;
}

/**
 * The declared floor for `event`, composing (in order):
 *   1. A compound `bash` command with an opaque substitution (`$(...)`,
 *      backticks) or that splits to zero segments fails closed
 *      immediately — unconditionally the strictest radius anyway, so
 *      there's nothing downstream composition could do but agree.
 *   2. A human-*declared* membrane match (`declared`, from
 *      `loadMembranes` — never `BUILT_IN_DEFAULTS`) wins outright,
 *      composed via `maxRadius` with `boundaryReadFloor` (Catch #3: an
 *      explicit declaration still can't waive the boundary-read floor).
 *   3. Otherwise, a read-shaped tool's radius is `boundaryReadFloor`
 *      directly (bypassing `BUILT_IN_DEFAULTS`, whose own `"Read(**)"`
 *      entry would otherwise shadow it — Catch #3).
 *   4. Otherwise, `BUILT_IN_DEFAULTS`, each membrane's `match` patterns
 *      tested via the exact same `ruleMatches` Tier 1 itself uses (and,
 *      for `bash`, per-segment via `matchBashSegment` + `maxRadius`
 *      across segments — Catch #2), falling closed when nothing matches
 *      at all.
 * Always returns a radius (never `undefined`).
 */
export function declaredRadiusFor(event: ToolCallEvent, cwd: string, declared: MembraneDeclaration[], companionPaths: string[] = []): MagistrateRadius {
  if (isToolCallEventType("bash", event)) {
    const { hasOpaqueSubstitution, segments } = splitShellCommand(event.input.command);
    if (hasOpaqueSubstitution || segments.length === 0) return FAIL_CLOSED_RADIUS;
  }
  const declaredOnly = radiusFromMembranes(event, cwd, declared, undefined);
  const boundary = boundaryReadFloor(event, cwd, companionPaths);
  if (declaredOnly !== undefined) return boundary !== undefined ? maxRadius(declaredOnly, boundary) : declaredOnly;
  if (boundary !== undefined) return boundary;
  return radiusFromMembranes(event, cwd, BUILT_IN_DEFAULTS, FAIL_CLOSED_RADIUS) ?? FAIL_CLOSED_RADIUS;
}

/**
 * The first human-*declared* membrane (never `BUILT_IN_DEFAULTS`) whose
 * pattern matches `event` at all — display-only transparency surfaced
 * alongside `declaredRadius` (Lumen 4's live Bar Exam Seed #3 catch #1,
 * `docs/inbox/2026-12-20-0118-lumen-*.md`): a Worker citing a
 * human-declared `"casual"` release threshold had no way to tell the
 * Magistrate that the bare `declaredRadius` number it saw already
 * traced back to an explicit human opt-in, not the fail-closed default
 * or a built-in — Luna overrode `effectiveRadius` into the irreversible
 * ladder on a call the human had already blessed. Deliberately a
 * separate, standalone function rather than a refactor of
 * `radiusFromMembranes` above: this is read-only transparency for the
 * prompt, never consulted by the actual radius composition, so it stays
 * structurally impossible for a display convenience to regress the
 * already-tested security path. `undefined` when no declared membrane
 * matches at all. For a compound bash command, returns the first
 * segment's matched membrane (display purposes only — the composed
 * `declaredRadius` itself still correctly reflects every segment via
 * `maxRadius` regardless of what this function reports).
 */
export function matchedDeclaredMembrane(event: ToolCallEvent, cwd: string, declared: MembraneDeclaration[]): MembraneDeclaration | undefined {
  if (declared.length === 0) return undefined;
  if (isToolCallEventType("bash", event)) {
    const { hasOpaqueSubstitution, segments } = splitShellCommand(event.input.command);
    if (hasOpaqueSubstitution) return undefined;
    for (const segment of segments) {
      for (const membrane of declared) {
        for (const rawPattern of membrane.match) {
          const rule = parseRule(rawPattern);
          if (rule.tool === "bash" && (rule.pattern === undefined || matchBashPattern(rule.pattern, segment))) return membrane;
        }
      }
    }
    return undefined;
  }
  for (const membrane of declared) {
    for (const rawPattern of membrane.match) {
      if (ruleMatches(parseRule(rawPattern), event, cwd)) return membrane;
    }
  }
  return undefined;
}

function isReadShapedTool(event: ToolCallEvent): boolean {
  return event.toolName === "read" || event.toolName === "grep" || event.toolName === "find" || event.toolName === "ls";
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
