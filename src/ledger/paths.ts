/**
 * Case Ledger path layout (ADR-0002 QST-TORT-LEDGER-SCOPE, Option C):
 * `<ledgerBaseDir>/--<cwd-slug>--/<session-id>.jsonl`.
 *
 * `cwdSlug` reproduces Pi's own session-directory encoding exactly
 * (verified against the installed `@earendil-works/pi-coding-agent` v1.8.0
 * source, `core/session-manager.js`: `` `--${resolvedCwd.replace(/^[/\\]/, "").replace(/[/\\:]/g, "-")}--` ``),
 * so the ledger nests under the same per-project naming Pi's own
 * `~/.pi/agent/sessions/` already uses — not a format invented here.
 */
import * as path from "node:path";
import { tribuneDir } from "../statute/self-protection.ts";

export function cwdSlug(cwd: string): string {
  const resolved = path.resolve(cwd);
  return `--${resolved.replace(/^[/\\]/, "").replace(/[/\\:]/g, "-")}--`;
}

/** `tribuneDir()/ledgers`, or `PI_TRIBUNE_LEDGER_DIR` when set (ADR-0002's CI override). */
export function ledgerBaseDir(): string {
  const override = process.env.PI_TRIBUNE_LEDGER_DIR;
  return override === undefined || override === "" ? path.join(tribuneDir(), "ledgers") : path.resolve(override);
}

export function ledgerDirFor(cwd: string): string {
  return path.join(ledgerBaseDir(), cwdSlug(cwd));
}

export function ledgerFilePath(cwd: string, sessionId: string): string {
  return path.join(ledgerDirFor(cwd), `${sessionId}.jsonl`);
}

/**
 * `/tribune export [session-id]` / `/tribune review [session-id]` take their
 * session id from a human-typed command argument — `path.join` happily
 * resolves a `../`-laden one, letting a crafted argument read a ledger
 * (or write an export file) outside the intended directory entirely
 * (Graphite 4's cross-family catch, ADR-0001 Iteration 10). Reject any
 * path separator or `..` outright rather than trying to canonicalize —
 * a real session id never legitimately needs either.
 */
export function isSafeSessionId(sessionId: string): boolean {
  return sessionId.length > 0 && !/[/\\]/.test(sessionId) && !sessionId.includes("..");
}
