/**
 * The Witness Probe registry: extensible by design (ADR-0001
 * QST-WITNESS-PROBES's answer — "design this mechanism well enough to
 * allow to be extended"). Anyone with access to this module's exports
 * (pi-tribune's own code, not a worker's tool calls) can register a new
 * probe under a new name; nothing here assumes the four built-ins
 * (`src/witnesses/probes.ts`) are the only ones that will ever exist.
 */
import type { WitnessProbe, WitnessProbeResult } from "./types.ts";

/** A probe's own description/JSON-schema, as handed to the Magistrate's tool declaration (`src/magistrate/prompt.ts`'s `witnessProbeTools`). */
export interface WitnessProbeSchema {
  description: string;
  parameters: object;
}

interface RegisteredProbe {
  probe: WitnessProbe;
  schema?: WitnessProbeSchema;
}

const registry = new Map<string, RegisteredProbe>();

/**
 * `schema` is optional (Lumen 4's live catch, ADR-0003, 2026-12-11): a
 * custom probe registered without one previously had no way to tell the
 * Magistrate what arguments it actually takes, falling through to a
 * generic `{ properties: {} }` declaration in `witnessProbeTools()` —
 * leaving the Magistrate blind to a custom probe's real parameters, the
 * same gap the four built-in probes avoid only because `prompt.ts`
 * hand-wrote a schema for each of their fixed names specifically.
 */
export function registerWitnessProbe(name: string, probe: WitnessProbe, schema?: WitnessProbeSchema): void {
  registry.set(name, schema !== undefined ? { probe, schema } : { probe });
}

export function getWitnessProbe(name: string): WitnessProbe | undefined {
  return registry.get(name)?.probe;
}

/** A registered probe's own schema, when it was given one at registration time. */
export function getWitnessProbeSchema(name: string): WitnessProbeSchema | undefined {
  return registry.get(name)?.schema;
}

export function listWitnessProbeNames(): string[] {
  return [...registry.keys()];
}

/** Clears every registered probe, built-ins included — test-only (full re-registration is cheap). */
export function clearWitnessProbes(): void {
  registry.clear();
}

/**
 * Runs a registered probe by name. Never throws: an exception from the
 * probe itself is caught and turned into the same `{ ok: false, error }`
 * shape a probe's own internal failure handling already uses, so a single
 * misbehaving probe can't take down whatever's calling it (Tier 2's
 * dialectic loop, eventually).
 */
export function runWitnessProbe(name: string, input: unknown, cwd: string): WitnessProbeResult {
  const entry = registry.get(name);
  if (entry === undefined) {
    return { ok: false, error: `no witness probe registered under "${name}"`, durationMs: 0 };
  }
  const startedAt = Date.now();
  try {
    return entry.probe(input, cwd);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err), durationMs: Date.now() - startedAt };
  }
}
