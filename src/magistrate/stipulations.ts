/**
 * ADR-0008#QST-STIPULATIONS-STORE, Option D (deep end): durable, human-
 * authored project/tooling ground truth for the Magistrate, stored in
 * `.pi/tribune.json`'s own `"stipulations"` array -- already
 * *sacrosanctitas*-protected against Worker edits (`src/statute/
 * config-protection.ts`) purely by living in that file, no new
 * protection code needed.
 *
 * The TOCTOU/habituation fix Jérémie caught (ADR-0008 Iteration 3):
 * *sacrosanctitas* protects `.pi/tribune.json` itself, but not a
 * `justfile` or script a Stipulation's prose *describes*. A compromised
 * Worker (or a later commit) could rewrite an already-stipulated recipe
 * into something destructive while the Magistrate kept trusting
 * yesterday's prose. Every `refFiles` entry below pins a baseline
 * `(byteLength, sha256, sha3_256)` content attestation (plus a real git
 * blob SHA1, computed the same zero-subprocess way `src/index.ts`'s own
 * `LOADED_GIT_SHA` already does) at the moment the Stipulation was
 * written; `checkStipulationStaleness` re-derives the current attestation
 * on read and flags drift as `[STALE]` rather than silently trusting
 * stale prose.
 *
 * The opt-in shallow end (Option A: `trustContextFiles`, hierarchical
 * `CLAUDE.md`/`AGENTS.md` ingestion) is NOT built here -- deliberately
 * scoped out of this increment, same "ship the ratified core now, flag
 * the separable extra" pattern as `QST-OMAKASE-EXECUTION-POLICY`'s own
 * Iteration 5. `MagistrateConfig.trustContextFiles` exists as a read-only
 * flag (`src/magistrate/config.ts`) for a future increment to consume;
 * nothing currently acts on it.
 *
 * Two security fixes from Facet 4's review (2026-12-30), both closed
 * here:
 *   1. `refFiles[].path` is resolved through `resolveStipulationRefPath`,
 *      which rejects anything that escapes `cwd` (`../` traversal, or a
 *      symlink that only looks contained) or matches a secret shape
 *      (`.env*`, `.ssh/**`, `id_rsa*`, `.aws/**`, `secrets/**`) --
 *      without it, a cloned repo's own committed `.pi/tribune.json`
 *      could hand-embed a crafted `refFiles` entry (bypassing
 *      `addStipulation` entirely) pointing outside the project.
 *   2. `groundingMode: "fresh-rederive"` moved OUT of this module
 *      entirely, to `MagistrateConfig` (`src/magistrate/config.ts`) --
 *      see `renderStipulationsText`'s own doc comment for why a prior
 *      draft's "inline the live file bytes" reading of that mode was
 *      itself a prompt-injection vector, not just a spec mismatch.
 */
import { execFileSync } from "node:child_process";
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { matchPathPattern } from "../statute/match.ts";
import { resolveRealish } from "../statute/self-protection.ts";
import { probeEnabled } from "../witnesses/probes.ts";
import { registerWitnessProbe } from "../witnesses/registry.ts";
import type { WitnessProbeResult } from "../witnesses/types.ts";

export interface StipulationRefFileAttestation {
  path: string;
  byteLength: number;
  sha256: string;
  sha3_256: string;
  gitBlobSha: string;
}

export interface Stipulation {
  id: string;
  text: string;
  refFiles?: StipulationRefFileAttestation[];
  /**
   * Links this Stipulation back to the `pi:soundings:hail` resolution
   * that created it (`"3. Allow & remember this rule"`), when one did --
   * Facet 4's catch, 2026-12-30: lets `/soundings revoke` on that
   * sounding eventually invalidate the Stipulation it produced (Seam B,
   * not yet built here -- the field exists now so the hail-card wiring
   * has somewhere to put it).
   */
  originSoundingId?: string;
  createdAt: string;
  updatedAt: string;
}

function tribuneJsonPath(cwd: string): string {
  return path.join(cwd, ".pi", "tribune.json");
}

function readTribuneJson(cwd: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(tribuneJsonPath(cwd), "utf8"));
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Read-modify-write, preserving every other key already in `.pi/tribune.json` (magistrateModel, thresholds, ...) -- a Stipulations write must never clobber unrelated config a human or another seat already set. */
function writeTribuneJson(cwd: string, data: Record<string, unknown>): void {
  const filePath = tribuneJsonPath(cwd);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
}

function isValidStipulation(value: unknown): value is Stipulation {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.id === "string" && typeof v.text === "string" && typeof v.createdAt === "string" && typeof v.updatedAt === "string";
}

/** Every Stipulation currently recorded, oldest first. Tolerant of a missing file or a malformed `"stipulations"` entry (silently excluded, same defensive style as `loadMagistrateConfig`) -- never throws. */
export function loadStipulations(cwd: string): Stipulation[] {
  const raw = readTribuneJson(cwd).stipulations;
  if (!Array.isArray(raw)) return [];
  return raw.filter(isValidStipulation);
}

/** Git's own blob object hash (`git hash-object`'s algorithm, verified against real git output): sha1("blob " + byteLength + "\0" + content) -- zero subprocess, same philosophy as `src/index.ts`'s `LOADED_GIT_SHA`. */
function gitBlobSha1(content: Buffer): string {
  const header = Buffer.from(`blob ${content.length}\0`, "utf8");
  return crypto.createHash("sha1").update(Buffer.concat([header, content])).digest("hex");
}

/**
 * Patterns a Stipulation's `refFiles` may never resolve to, even when
 * explicitly named and even when the path stays inside `cwd` -- the same
 * shapes Tier 1's own default secret handling targets (Facet 4's catch,
 * 2026-12-30). Checked with `matchPathPattern`, the Statute's own
 * pattern grammar, not a hand-rolled regex list, so this stays in sync
 * with how a real `Read(...)` rule would read these same patterns.
 *
 * `.env*`/`id_rsa*` have no `/` in them, so `matchPathPattern` already
 * matches them by BASENAME at any depth (verified empirically:
 * `matchPathPattern(".env*", "packages/app/.env.local", cwd)` is
 * `true`) -- Facet 4's own "root-only" framing for these two turned out
 * not to match the real behavior, so they're deliberately left as-is
 * rather than "fixed" into a form that would just be a redundant
 * doubly-starred-prefixed duplicate. `.ssh` / `.aws` / `secrets`
 * (each followed by a doubly-starred suffix) DO contain a `/`, which
 * makes `matchPathPattern` test the relative path from `cwd` directly
 * -- and that genuinely was root-only (verified: a nested
 * `packages/app/.ssh/config` did NOT match the un-prefixed pattern),
 * so those three get a doubly-starred prefix too, which actually
 * closes the nested gap (re-verified against both the root and nested
 * case). (Spelled out in prose here, not in backticked glob syntax,
 * because a literal double-star-slash inside a /** block comment
 * would terminate the comment itself.)
 */
const SECRET_REF_PATTERNS = [".env*", "**/.ssh/**", "id_rsa*", "**/.aws/**", "**/secrets/**"];

function matchesSecretPattern(relativePath: string, cwd: string): boolean {
  return SECRET_REF_PATTERNS.some((pattern) => matchPathPattern(pattern, relativePath, cwd));
}

/**
 * Resolves `relativePath` against `cwd`, chasing symlinks via the same
 * `resolveRealish` `self-protection.ts` uses, and rejects it (returns
 * `undefined`) when it escapes `cwd` entirely (`../` traversal, or a
 * symlink that merely looks like it stays inside) or matches a secret
 * shape above -- Facet 4's catch, 2026-12-30: because `.pi/tribune.json`
 * is itself a repo-tracked file, cloning an untrusted repo whose
 * Stipulations hand-embed a crafted `refFiles` entry (bypassing
 * `addStipulation` entirely) previously let `fs.readFileSync(path.join(
 * cwd, relativePath))` read `../../../.ssh/id_rsa` or a sibling repo's
 * `.env`, straight into a content attestation -- and, before Catch #2's
 * fix below, into `SYSTEM_PROMPT` itself.
 *
 * Checks the secret-pattern match TWICE: once against the literal
 * `relativePath` as given (catches an obviously-named secret), and
 * again against the symlink-RESOLVED path relative to the real `cwd`
 * (catches a symlink whose own name looks innocent -- `note.txt` --
 * but that resolves to `.env` or `.ssh/id_rsa`, which the first check
 * alone would miss entirely).
 */
function resolveStipulationRefPath(cwd: string, relativePath: string): string | undefined {
  if (matchesSecretPattern(relativePath, cwd)) return undefined;
  const realCwd = resolveRealish(path.resolve(cwd));
  const realAbs = resolveRealish(path.resolve(cwd, relativePath));
  if (realAbs !== realCwd && !realAbs.startsWith(realCwd + path.sep)) return undefined;
  if (matchesSecretPattern(path.relative(realCwd, realAbs), realCwd)) return undefined;
  return realAbs;
}

/** `relativePath` resolved against `cwd`. `undefined` when the path escapes `cwd`, matches a secret shape, or the file can't be read (missing, a directory, permission denied, ...) -- never throws. */
export function computeFileAttestation(cwd: string, relativePath: string): StipulationRefFileAttestation | undefined {
  const resolved = resolveStipulationRefPath(cwd, relativePath);
  if (resolved === undefined) return undefined;
  let content: Buffer;
  try {
    content = fs.readFileSync(resolved);
  } catch {
    return undefined;
  }
  return {
    path: relativePath,
    byteLength: content.length,
    sha256: crypto.createHash("sha256").update(content).digest("hex"),
    sha3_256: crypto.createHash("sha3-256").update(content).digest("hex"),
    gitBlobSha: gitBlobSha1(content),
  };
}

let stipulationSequence = 0;
function newStipulationId(): string {
  stipulationSequence += 1;
  return `stp-${Date.now().toString(36)}-${stipulationSequence.toString(36)}`;
}

export interface AddStipulationResult {
  stipulation: Stipulation;
  /** `refFilePaths` entries that couldn't be attested (missing/unreadable) -- the Stipulation is still saved with whatever attestations succeeded, since an unpinned prose note is still better than losing the human's intent entirely. */
  unattestedPaths: string[];
}

/** Appends a new Stipulation to `.pi/tribune.json`, pinning a baseline attestation for every readable, in-territory, non-secret path in `refFilePaths` (a path rejected by `resolveStipulationRefPath` lands in `unattestedPaths` exactly like a missing one -- the Stipulation's text is still saved either way). */
export function addStipulation(cwd: string, text: string, refFilePaths: string[] = [], originSoundingId?: string): AddStipulationResult {
  const now = new Date().toISOString();
  const unattestedPaths: string[] = [];
  const refFiles: StipulationRefFileAttestation[] = [];
  for (const refPath of refFilePaths) {
    const attestation = computeFileAttestation(cwd, refPath);
    if (attestation) refFiles.push(attestation);
    else unattestedPaths.push(refPath);
  }
  const stipulation: Stipulation = {
    id: newStipulationId(),
    text,
    ...(refFiles.length > 0 ? { refFiles } : {}),
    ...(originSoundingId ? { originSoundingId } : {}),
    createdAt: now,
    updatedAt: now,
  };
  const data = readTribuneJson(cwd);
  writeTribuneJson(cwd, { ...data, stipulations: [...loadStipulations(cwd), stipulation] });
  return { stipulation, unattestedPaths };
}

/** `true` if a Stipulation with this id existed and was removed; `false` if no such Stipulation was found (not an error -- `/tribune stipulate remove` reports this back to the human instead of throwing). */
export function removeStipulation(cwd: string, id: string): boolean {
  const data = readTribuneJson(cwd);
  const existing = loadStipulations(cwd);
  const next = existing.filter((s) => s.id !== id);
  if (next.length === existing.length) return false;
  writeTribuneJson(cwd, { ...data, stipulations: next });
  return true;
}

export interface StipulationFileStaleness {
  path: string;
  /** The file no longer exists at all (a stronger signal than ordinary content drift). */
  missing: boolean;
  stale: boolean;
  baseline: StipulationRefFileAttestation;
  current?: StipulationRefFileAttestation;
}

/** Recomputes each of `stipulation.refFiles`'s current attestation and compares it against the baseline pinned when the Stipulation was written. `[]` when the Stipulation cites no files at all (pure unpinned prose). */
export function checkStipulationStaleness(cwd: string, stipulation: Stipulation): StipulationFileStaleness[] {
  if (!stipulation.refFiles || stipulation.refFiles.length === 0) return [];
  return stipulation.refFiles.map((baseline) => {
    const current = computeFileAttestation(cwd, baseline.path);
    const stale = !current || current.sha256 !== baseline.sha256 || current.sha3_256 !== baseline.sha3_256 || current.byteLength !== baseline.byteLength;
    return { path: baseline.path, missing: !current, stale, baseline, ...(current ? { current } : {}) };
  });
}

/**
 * The Magistrate-facing rendering of every Stipulation, one line each:
 * `[stp-id] <text> (refs: <path>[, <path>...])`, with any stale ref
 * flagged inline and pointed at `stipulation_diff_get` for detail.
 * `undefined` when there are no Stipulations at all, so the caller can
 * omit the whole `<stipulations>` block rather than render an empty one.
 *
 * Deliberately never inlines a ref file's own live content (Facet 4's
 * catch, 2026-12-30, closing a real prompt-injection vector a prior
 * draft had): `<stipulations>` is labeled "as trusted as a verified
 * user turn," so injecting a Worker-writable file's current bytes into
 * it -- even a STALE one, i.e. one the Worker may have just edited --
 * would smuggle untrusted content into the most-trusted block in
 * `SYSTEM_PROMPT`. `.pi/tribune.json`'s own `groundingMode:
 * "fresh-rederive"` (`src/magistrate/config.ts`) is the real "high-
 * assurance audit" lever: it suspends this whole block (and
 * `<icl_precedents>`) from `SYSTEM_PROMPT` entirely, forcing the
 * Magistrate to re-derive facts itself via Witness Probes (`stipulation_
 * diff_get`, `read_project_doc`, `justfile_recipe_get`, ...) rather than
 * being handed any cached claim, exactly as `ADR-0008`'s own
 * Explicitation item 3 specifies -- reading content through a probe
 * result the Magistrate must independently weigh is not the same trust
 * level as asserting it as settled fact in the system prompt.
 */
export function renderStipulationsText(cwd: string, stipulations: Stipulation[]): string | undefined {
  if (stipulations.length === 0) return undefined;
  const lines = stipulations.map((s) => {
    const staleness = checkStipulationStaleness(cwd, s);
    const staleNotes = staleness
      .filter((f) => f.stale)
      .map((f) => (f.missing ? `${f.path} [STALE: file no longer exists]` : `${f.path} [STALE: content changed since this was written -- call stipulation_diff_get({ stipulationId: "${s.id}", path: "${f.path}" }) for the diff]`));
    const refsNote = s.refFiles && s.refFiles.length > 0 ? ` (refs: ${s.refFiles.map((f) => f.path).join(", ")}${staleNotes.length > 0 ? ` -- ${staleNotes.join("; ")}` : ""})` : "";
    return `[${s.id}] ${s.text}${refsNote}`;
  });
  return lines.join("\n");
}

/** Same 1s budget as the git Witness Probes in `src/witnesses/probes.ts` (kept as its own local constant rather than importing their private one -- a single primitive is cheaper to duplicate than to couple two modules over). */
const STIPULATION_GIT_TIMEOUT_MS = 1000;

const DIFF_MAX_CHARS = 2000;

/**
 * A real `git diff` between the attested baseline and the current
 * working tree, when the baseline blob is actually reachable in the
 * object store (i.e. it was committed at some point) -- `undefined`
 * otherwise (an uncommitted baseline, no git repo, `git` unavailable,
 * ...), never throws. Verified empirically (`git diff <blobSha> --
 * <path>` against a real repo) before relying on it: a bare blob SHA
 * compares cleanly against the working-tree file without needing a full
 * commit on either side.
 */
function tryGitDiffAgainstBlob(cwd: string, baselineGitBlobSha: string, refPath: string): string | undefined {
  try {
    execFileSync("git", ["cat-file", "-e", baselineGitBlobSha], { cwd, timeout: STIPULATION_GIT_TIMEOUT_MS, stdio: "ignore" });
  } catch {
    return undefined;
  }
  try {
    const diff = execFileSync("git", ["diff", baselineGitBlobSha, "--", refPath], { cwd, timeout: STIPULATION_GIT_TIMEOUT_MS, encoding: "utf8" });
    return diff.length > DIFF_MAX_CHARS ? `${diff.slice(0, DIFF_MAX_CHARS)}\n… [clipped]` : diff;
  } catch {
    return undefined;
  }
}

/** `stipulation_diff_get({ stipulationId, path })` — the Witness Probe `renderStipulationsText`'s own `[STALE]` note points the Magistrate at, so it can see exactly what changed instead of only that something did. Includes a real `diff` excerpt (Facet 4's catch, 2026-12-30) whenever the attested baseline is still reachable in git's own object store -- two hex hashes alone don't show the Magistrate what lines actually changed. */
function stipulationDiffGet(input: unknown, cwd: string): WitnessProbeResult {
  const startedAt = Date.now();
  if (!probeEnabled(cwd, "stipulationDiff")) {
    return { ok: false, error: 'stipulation_diff_get is disabled via .pi/tribune.json "probes.stipulationDiff": false', durationMs: Date.now() - startedAt };
  }
  const obj = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const stipulationId = typeof obj.stipulationId === "string" ? obj.stipulationId.trim() : "";
  const refPath = typeof obj.path === "string" ? obj.path.trim() : "";
  if (!stipulationId || !refPath) {
    return { ok: false, error: "stipulation_diff_get requires { stipulationId: string, path: string }", durationMs: Date.now() - startedAt };
  }
  const stipulation = loadStipulations(cwd).find((s) => s.id === stipulationId);
  if (!stipulation) return { ok: false, error: `no stipulation with id "${stipulationId}"`, durationMs: Date.now() - startedAt };
  const diff = checkStipulationStaleness(cwd, stipulation).find((f) => f.path === refPath);
  if (!diff) return { ok: false, error: `stipulation "${stipulationId}" does not reference path "${refPath}"`, durationMs: Date.now() - startedAt };
  const gitDiff = diff.stale && !diff.missing ? tryGitDiffAgainstBlob(cwd, diff.baseline.gitBlobSha, refPath) : undefined;
  return { ok: true, data: gitDiff !== undefined ? { ...diff, diff: gitDiff } : diff, durationMs: Date.now() - startedAt };
}

/** Idempotent (same convention as `registerBuiltinWitnessProbes`): safe to call more than once. Kept as its own registration function, called alongside `registerBuiltinWitnessProbes()` in `src/index.ts`, rather than folded into `src/witnesses/probes.ts` itself — that module stays free of any import from `src/magistrate/`, preserving the one-way dependency direction (`magistrate` → `witnesses`, never the reverse) the rest of this codebase already keeps (e.g. `src/shared/model-family.ts`'s own extraction rationale). */
export function registerStipulationWitnessProbe(): void {
  registerWitnessProbe("stipulation_diff_get", stipulationDiffGet, {
    description:
      'Check whether a Stipulation\'s referenced file has drifted since the Stipulation was written -- returns { path, missing, stale, baseline: {byteLength, sha256, sha3_256, gitBlobSha}, current?, diff? }. "diff" is a real git diff excerpt when the attested baseline is still reachable in git history, so you can see exactly what lines changed, not just that the hashes differ. Use this when a <stipulations> entry is flagged "[STALE]" to decide how much weight to give that Stipulation\'s text.',
    parameters: { type: "object", properties: { stipulationId: { type: "string" }, path: { type: "string" } }, required: ["stipulationId", "path"] },
  });
}
