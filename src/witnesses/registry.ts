/**
 * The Witness Probe registry: extensible by design (ADR-0001
 * QST-WITNESS-PROBES's answer — "design this mechanism well enough to
 * allow to be extended"). Anyone with access to this module's exports
 * (pi-tribune's own code, not a worker's tool calls) can register a new
 * probe under a new name; nothing here assumes the four built-ins
 * (`src/witnesses/probes.ts`) are the only ones that will ever exist.
 */
import type { WitnessProbe, WitnessProbeResult } from "./types.ts";

const registry = new Map<string, WitnessProbe>();

export function registerWitnessProbe(name: string, probe: WitnessProbe): void {
  registry.set(name, probe);
}

export function getWitnessProbe(name: string): WitnessProbe | undefined {
  return registry.get(name);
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
  const probe = registry.get(name);
  if (probe === undefined) {
    return { ok: false, error: `no witness probe registered under "${name}"`, durationMs: 0 };
  }
  const startedAt = Date.now();
  try {
    return probe(input, cwd);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err), durationMs: Date.now() - startedAt };
  }
}
