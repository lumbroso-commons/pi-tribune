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
 */
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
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
   * `"attested-cache"` (default): trust `text` as true until a referenced
   * file's attestation drifts. `"fresh-rederive"` (`supersecure`):
   * additionally render each `refFiles` entry's own CURRENT live content
   * (bounded, see `FRESH_REDERIVE_CONTENT_MAX_CHARS`) into the Magistrate's
   * prompt alongside `text`, so a high-assurance audit lets the Magistrate
   * verify the file itself rather than trust a cached human summary of
   * it -- the ADR's own "1-boolean toggle for high-assurance audits"
   * framing, interpreted as "show the Magistrate the real bytes," not
   * merely "run the staleness check" (which `attested-cache` already
   * does on every read regardless of this flag).
   */
  groundingMode?: "attested-cache" | "fresh-rederive";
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

/** `relativePath` resolved against `cwd`. `undefined` when the file can't be read (missing, a directory, permission denied, ...) -- never throws. */
export function computeFileAttestation(cwd: string, relativePath: string): StipulationRefFileAttestation | undefined {
  let content: Buffer;
  try {
    content = fs.readFileSync(path.join(cwd, relativePath));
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

/** Appends a new Stipulation to `.pi/tribune.json`, pinning a baseline attestation for every readable path in `refFilePaths`. */
export function addStipulation(cwd: string, text: string, refFilePaths: string[] = [], groundingMode?: Stipulation["groundingMode"]): AddStipulationResult {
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
    ...(groundingMode ? { groundingMode } : {}),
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

/** Bounded the same way `pi-soundings`' own evidence-capsule fields are (`SOUNDINGS_CONTEXT_MAX_CHARS`) -- a consistent, already-reviewed bound for "enough to verify, not enough to bloat every call." */
const FRESH_REDERIVE_CONTENT_MAX_CHARS = 1000;

/**
 * The Magistrate-facing rendering of every Stipulation, one line each:
 * `[stp-id] <text> (refs: <path>[, <path>...])`, with any stale ref
 * flagged inline and pointed at `stipulation_diff_get` for detail, and
 * (on a `groundingMode: "fresh-rederive"` entry) each ref file's own
 * current, bounded content appended underneath for direct verification.
 * `undefined` when there are no Stipulations at all, so the caller can
 * omit the whole `<stipulations>` block rather than render an empty one.
 */
export function renderStipulationsText(cwd: string, stipulations: Stipulation[]): string | undefined {
  if (stipulations.length === 0) return undefined;
  const lines = stipulations.map((s) => {
    const staleness = checkStipulationStaleness(cwd, s);
    const staleNotes = staleness
      .filter((f) => f.stale)
      .map((f) => (f.missing ? `${f.path} [STALE: file no longer exists]` : `${f.path} [STALE: content changed since this was written -- call stipulation_diff_get({ stipulationId: "${s.id}", path: "${f.path}" }) for the diff]`));
    const refsNote = s.refFiles && s.refFiles.length > 0 ? ` (refs: ${s.refFiles.map((f) => f.path).join(", ")}${staleNotes.length > 0 ? ` -- ${staleNotes.join("; ")}` : ""})` : "";
    const freshLines =
      s.groundingMode === "fresh-rederive" && s.refFiles
        ? s.refFiles
            .map((f) => {
              let liveText: string;
              try {
                liveText = fs.readFileSync(path.join(cwd, f.path), "utf8");
              } catch {
                return undefined;
              }
              const clipped = liveText.length > FRESH_REDERIVE_CONTENT_MAX_CHARS ? `${liveText.slice(0, FRESH_REDERIVE_CONTENT_MAX_CHARS)}… [clipped]` : liveText;
              return `  fresh-rederive ${f.path}: ${JSON.stringify(clipped)}`;
            })
            .filter((line): line is string => line !== undefined)
            .join("\n")
        : "";
    return `[${s.id}] ${s.text}${refsNote}${freshLines ? `\n${freshLines}` : ""}`;
  });
  return lines.join("\n");
}

/** `stipulation_diff_get({ stipulationId, path })` — the Witness Probe `renderStipulationsText`'s own `[STALE]` note points the Magistrate at, so it can see exactly what changed instead of only that something did. */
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
  return { ok: true, data: diff, durationMs: Date.now() - startedAt };
}

/** Idempotent (same convention as `registerBuiltinWitnessProbes`): safe to call more than once. Kept as its own registration function, called alongside `registerBuiltinWitnessProbes()` in `src/index.ts`, rather than folded into `src/witnesses/probes.ts` itself — that module stays free of any import from `src/magistrate/`, preserving the one-way dependency direction (`magistrate` → `witnesses`, never the reverse) the rest of this codebase already keeps (e.g. `src/shared/model-family.ts`'s own extraction rationale). */
export function registerStipulationWitnessProbe(): void {
  registerWitnessProbe("stipulation_diff_get", stipulationDiffGet, {
    description:
      'Check whether a Stipulation\'s referenced file has drifted since the Stipulation was written -- returns { path, missing, stale, baseline: {byteLength, sha256, sha3_256, gitBlobSha}, current? }. Use this when a <stipulations> entry is flagged "[STALE]" to see exactly what changed (or that the file no longer exists at all) before deciding how much weight to give that Stipulation\'s text.',
    parameters: { type: "object", properties: { stipulationId: { type: "string" }, path: { type: "string" } }, required: ["stipulationId", "path"] },
  });
}
