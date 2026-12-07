/**
 * Witness Probe types (ADR-0001 QST-WITNESS-PROBES).
 *
 * A witness probe is a read-only, fixed-argv check of workspace state that
 * Tier 2's Magistrate (not yet built, Milestone 3) can run during `inquire`
 * cross-examination to verify a worker's factual claim before granting or
 * denying a call — e.g. "the index is empty" before trusting a
 * `git restore --staged .`.
 *
 * Probes are never registered as Pi tools and carry no `mcp__*`/tool-call
 * surface: nothing here is reachable from a worker's own tool calls, which
 * is exactly what "invisible to the Worker model" (the QST's answer) means
 * in practice — the invisibility is enforced by never wiring these into
 * `pi.registerTool`, not by a runtime permission check.
 */

export interface WitnessProbeResult {
  ok: boolean;
  /** Present when `ok` is true. */
  data?: unknown;
  /** Present when `ok` is false. */
  error?: string;
  durationMs: number;
}

/** A probe receives its own input shape (validated/narrowed internally) and the cwd to run against. */
export type WitnessProbe = (input: unknown, cwd: string) => WitnessProbeResult;
