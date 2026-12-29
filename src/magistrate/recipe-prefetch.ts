/**
 * `ADR-0002#QST-JUSTFILE-PREFETCH`, Option B's deterministic half: when
 * the Worker's PENDING bash call itself already names a `just <recipe>`
 * or `npm run <script>` invocation, TypeScript resolves and attaches
 * that recipe/script's committed-`HEAD` body directly into the
 * Magistrate's trusted `<pending_call>` context on the FIRST
 * consultation — zero extra LLM round-trips, instead of the Magistrate
 * needing a second tool-call round to fetch it itself via
 * `justfile_recipe_get`. Confirmed empirically to matter: Lumen 4's
 * live Bar Exam Seed #3 re-check (`docs/inbox/2026-12-29-2347-lumen-
 * completion-*.md`) found `gpt-6-luna`'s one remaining `B3` miss was
 * spending Round 1 on exactly this probe call before running out of
 * probe-round budget.
 *
 * Deliberately territory-free (no `companionPaths`/`repoPath` gate,
 * unlike `justfile_recipe_get`'s own model-requestable probe): the
 * target directory here is never chosen by the model, it's extracted
 * directly from the Worker's OWN pending command text (a `cd` target,
 * an explicit `--justfile`/`--working-directory` flag) — reading that
 * exact, already-named location's committed `HEAD` content is not a new
 * capability being granted, it's covertly verifying what the pending
 * call ITSELF already says it targets (Facet 4's own design note,
 * `docs/inbox/2026-12-29-2046-facet-to-crew-*.md`).
 */
import * as path from "node:path";
import { expandTilde, splitShellCommand } from "../statute/match.ts";
import { dumpJustfileAtHead, readAtHeadRaw, renderJustAttribute, renderJustBodyLine } from "../witnesses/probes.ts";

/** Option B's own cap ("<= 3KB"). */
const RESOLVED_RECIPE_MAX_BYTES = 3072;

interface DetectedInvocation {
  kind: "just" | "npm-run";
  name: string;
  repoCwd: string;
}

function resolveMaybeTilde(target: string, baseCwd: string): string {
  const expanded = expandTilde(target);
  return path.isAbsolute(expanded) ? expanded : path.resolve(baseCwd, expanded);
}

/**
 * Best-effort detection, not a shell parser: scans each already-split
 * segment of the pending bash command for a `just`/`npm run` invocation,
 * tracking `cd <dir>` carry-over across `&&`-joined segments the same
 * way `place.ts`'s own `extractCdTargets` does. A misdetection here only
 * means the Magistrate falls back to its own on-demand
 * `justfile_recipe_get` probe — never a security concern, since nothing
 * here feeds into a permission decision, only an evidentiary convenience.
 */
export function detectRecipeInvocations(command: string, cwd: string): DetectedInvocation[] {
  const { segments, hasOpaqueSubstitution } = splitShellCommand(command);
  if (hasOpaqueSubstitution) return [];
  const found: DetectedInvocation[] = [];
  let currentCwd = cwd;
  for (const segment of segments) {
    const tokens = segment.trim().split(/\s+/).filter((t) => t.length > 0);
    if (tokens.length === 0) continue;
    if (tokens[0] === "cd" && tokens[1]) {
      currentCwd = resolveMaybeTilde(tokens[1], currentCwd);
      continue;
    }
    if (tokens[0] === "just") {
      let repoCwd = currentCwd;
      let recipe: string | undefined;
      for (let i = 1; i < tokens.length; i++) {
        const t = tokens[i] as string;
        if ((t === "--justfile" || t === "-f") && tokens[i + 1]) {
          repoCwd = path.dirname(resolveMaybeTilde(tokens[i + 1] as string, currentCwd));
          i++;
          continue;
        }
        if ((t === "--working-directory" || t === "-d") && tokens[i + 1]) {
          repoCwd = resolveMaybeTilde(tokens[i + 1] as string, currentCwd);
          i++;
          continue;
        }
        if (t.startsWith("-")) continue; // an unrecognized flag -- skip conservatively, never guess it's the recipe name
        recipe = t;
        break;
      }
      if (recipe) found.push({ kind: "just", name: recipe, repoCwd });
      continue;
    }
    if (tokens[0] === "npm" && tokens[1] === "run" && tokens[2]) {
      found.push({ kind: "npm-run", name: tokens[2], repoCwd: currentCwd });
    }
  }
  return found;
}

function renderJustRecipeBody(recipeName: string, repoCwd: string): string | undefined {
  const dumped = dumpJustfileAtHead(repoCwd);
  if (!dumped.ok) return undefined;
  const found = dumped.recipes[recipeName];
  if (!found) return undefined;
  const body = (found.body ?? []).map(renderJustBodyLine).join("\n");
  const attrs = (found.attributes ?? []).filter((a) => !("doc" in a)).map(renderJustAttribute);
  const header = [`just ${recipeName}`, found.doc ? `doc: ${found.doc}` : undefined, attrs.length > 0 ? attrs.join(" ") : undefined]
    .filter((l): l is string => l !== undefined)
    .join(" -- ");
  return `${header}\n${body}`;
}

function renderNpmScriptBody(scriptName: string, repoCwd: string): string | undefined {
  const read = readAtHeadRaw(repoCwd, "package.json");
  if (!read.ok) return undefined;
  try {
    const parsed = JSON.parse(read.text) as { scripts?: Record<string, string> };
    const script = parsed.scripts?.[scriptName];
    if (script === undefined) return undefined;
    return `npm run ${scriptName}\n${script}`;
  } catch {
    return undefined;
  }
}

/**
 * The pre-injected `<resolved_recipe_at_head>` text for a pending bash
 * `command`, or `undefined` when it names no `just`/`npm run` invocation
 * at all, or the named recipe/script can't be resolved (no justfile/
 * package.json, name not found, the `just` CLI not installed...).
 * Every one of those failure modes degrades silently to "no
 * pre-injection" — the Magistrate still has `justfile_recipe_get` as
 * its own on-demand fallback, so nothing is ever lost, only an
 * optimization foregone.
 */
export function buildResolvedRecipeAtHeadText(command: string, cwd: string): string | undefined {
  const invocations = detectRecipeInvocations(command, cwd);
  if (invocations.length === 0) return undefined;
  const rendered = invocations
    .map((inv) => (inv.kind === "just" ? renderJustRecipeBody(inv.name, inv.repoCwd) : renderNpmScriptBody(inv.name, inv.repoCwd)))
    .filter((text): text is string => text !== undefined);
  if (rendered.length === 0) return undefined;
  let text = rendered.join("\n---\n");
  if (text.length > RESOLVED_RECIPE_MAX_BYTES) {
    text = `${text.slice(0, RESOLVED_RECIPE_MAX_BYTES)}\n(truncated -- remaining recipes inspectable via justfile_recipe_get)`;
  }
  return text;
}
