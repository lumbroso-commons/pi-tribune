/**
 * Non-overridable Tier-1 self-protection (ADR-0001 §Decision item 1,
 * ADR-0002 QST-TORT-LEDGER-SCOPE).
 *
 * These checks run before any user-configured rule and cannot be relaxed by
 * `.claude/settings.json` or `.pi/tribune.json`: no `allow` entry, however
 * specific, lets a tool call through here. Per ADR-0002's assumption,
 * Tier-1 `deny` is strictly non-dialectic — no amount of persuasion (Tier 2)
 * overrides it either.
 *
 * Scope is deliberately narrow and matches what ADR-0001/0002 actually
 * specify: `$PI_CODING_AGENT_DIR/tribune/**`, `~/.ssh/**`, and `.env*`, plus
 * the one bash pattern ADR-0002's pipeline diagram names explicitly
 * (`rm -rf ~` / `rm -rf $HOME` / `rm -rf /`). It does not yet cover the
 * `powershell` tool the same way bash is covered — see
 * `docs/TECHNICAL-DEBT.md`.
 */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { isToolCallEventType, type ToolCallEvent } from "@earendil-works/pi-coding-agent";
import { expandTilde, pathInputOf } from "./match.ts";

const HOME = os.homedir();

/** `$PI_CODING_AGENT_DIR/tribune` — pi-tribune's own case-ledger directory (ADR-0002 QST-TORT-LEDGER-SCOPE, Option C). */
export function tribuneDir(): string {
  const agentDir = process.env.PI_CODING_AGENT_DIR ?? path.join(HOME, ".pi", "agent");
  return path.join(agentDir, "tribune");
}

/** `PI_TRIBUNE_LEDGER_DIR`'s resolved value, when set (ADR-0002's CI override) — protected in addition to `tribuneDir()`. */
function ledgerOverrideDir(): string | undefined {
  const override = process.env.PI_TRIBUNE_LEDGER_DIR;
  return override === undefined || override === "" ? undefined : path.resolve(override);
}

/**
 * `$PI_CODING_AGENT_DIR/soundings` — `pi-soundings`' own Sounding Book
 * directory (a sibling of `tribuneDir()` under the same agent dir, not
 * `pi-tribune`'s own). Protected proactively (Azimuth 4's live catch,
 * `docs/inbox/2026-12-15-...-azimuth-to-witness-...md`, relayed via
 * `pi-soundings`): today nothing stops a Worker from writing directly
 * into this file to forge a `take_sounding` resolution, and any future
 * design where the Magistrate trusts this file as ground truth (ADR-0002,
 * a still-open question as of this comment) would need that closed first
 * regardless of which design wins. Protecting it now is a no-regrets
 * hardening step — it only narrows what a Worker can already do, and
 * doesn't commit `pi-tribune` to reading or trusting the file's contents
 * at all.
 */
export function soundingsDir(): string {
  const agentDir = process.env.PI_CODING_AGENT_DIR ?? path.join(HOME, ".pi", "agent");
  return path.join(agentDir, "soundings");
}

const SSH_DIR = path.join(HOME, ".ssh");

/** `rm -rf ~`, `rm -rf $HOME`, or `rm -rf /` in any flag order/spelling (`-rf`, `-fr`, `--recursive --force`, ...). */
const HOME_WIPE_PATTERN =
  /\brm\s+(?:-[a-zA-Z]*[rf][a-zA-Z]*[rf][a-zA-Z]*|--recursive\s+--force|--force\s+--recursive)\s+(?:~\/?|\$HOME\/?|\/)(?:\s|$)/;

/** A bare `.env` suffix conventionally holding only placeholder values, not real secrets — not self-protected. */
const ENV_PLACEHOLDER_SUFFIXES = new Set(["example", "sample", "template"]);

function isProtectedEnvSuffix(suffix: string | undefined): boolean {
  return suffix === undefined || !ENV_PLACEHOLDER_SUFFIXES.has(suffix.toLowerCase());
}

function isUnderOrEqual(target: string, root: string): boolean {
  const rel = path.relative(root, target);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

function isEnvFile(absPath: string): boolean {
  const match = /^\.env(?:\.([A-Za-z0-9_-]+))?$/.exec(path.basename(absPath));
  return match !== null && isProtectedEnvSuffix(match[1]);
}

/**
 * Resolve the realpath of `absPath`, or of its nearest existing ancestor
 * directory (for a `write` target that doesn't exist yet) with the
 * non-existent tail re-appended — so a symlink that *leads into* a
 * protected directory is caught even when the final path segment is new.
 * Node's `fs.realpathSync` alone throws on a path that doesn't exist yet.
 */
/**
 * Resolves `absPath` through its real symlink target as far as the
 * filesystem allows, falling back to the literal path for any suffix that
 * doesn't exist yet (so a not-yet-created file under a real symlinked
 * directory still resolves its directory chain). Exported so
 * `config-protection.ts` can share this exact resolution instead of
 * re-deriving a subtly different one (`ADR-0004#QST-TIER1-BYPASS-FIXES`,
 * Lumen 4's live symlink-escape catch, 2026-12-11).
 */
export function resolveRealish(absPath: string): string {
  const tail: string[] = [];
  let current = absPath;
  while (true) {
    try {
      const real = fs.realpathSync(current);
      return tail.length > 0 ? path.join(real, ...tail.reverse()) : real;
    } catch {
      const parent = path.dirname(current);
      if (parent === current) return absPath; // reached the filesystem root; nothing more to resolve
      tail.push(path.basename(current));
      current = parent;
    }
  }
}

/**
 * Both the naive (tilde-expanded, cwd-resolved) path and its symlink-resolved
 * form, so a worker can't route around self-protection either by writing a
 * literal `~/.ssh/...` that a naive `path.resolve` would mishandle, or by
 * symlinking a path that merely *looks* safe into a protected directory.
 */
function protectionCandidates(pathLike: string, cwd: string): string[] {
  const expanded = expandTilde(pathLike);
  const naive = path.isAbsolute(expanded) ? path.resolve(expanded) : path.resolve(cwd, expanded);
  const real = resolveRealish(naive);
  return real === naive ? [naive] : [naive, real];
}

/** Every textual spelling of a protected path this scan knows to look for, including shell-variable aliases. */
function protectedPathNeedles(): string[] {
  const agentDirOverride = process.env.PI_CODING_AGENT_DIR;
  const needles = [
    SSH_DIR,
    "~/.ssh",
    "$HOME/.ssh",
    "${HOME}/.ssh",
    tribuneDir(),
    "$PI_CODING_AGENT_DIR/tribune",
    "${PI_CODING_AGENT_DIR}/tribune",
    soundingsDir(),
    "$PI_CODING_AGENT_DIR/soundings",
    "${PI_CODING_AGENT_DIR}/soundings",
  ];
  if (!agentDirOverride) {
    // The default agent dir is itself under $HOME, so its own aliases need listing too.
    needles.push(
      "~/.pi/agent/tribune",
      "$HOME/.pi/agent/tribune",
      "${HOME}/.pi/agent/tribune",
      "~/.pi/agent/soundings",
      "$HOME/.pi/agent/soundings",
      "${HOME}/.pi/agent/soundings",
    );
  }
  const ledgerOverride = ledgerOverrideDir();
  if (ledgerOverride !== undefined) {
    needles.push(ledgerOverride, "$PI_TRIBUNE_LEDGER_DIR", "${PI_TRIBUNE_LEDGER_DIR}");
  }
  return needles;
}

const ENV_TOKEN_PATTERN = /(?:^|[\s"'=/\\])\.env(?:\.([A-Za-z0-9_-]+))?(?=$|[\s"'])/g;

/** Token-boundary-aware: flags `.env`/`.env.local`/etc., but not `agent.env` or `environment.ts`. */
function commandReferencesEnvFile(command: string): boolean {
  for (const match of command.matchAll(ENV_TOKEN_PATTERN)) {
    if (isProtectedEnvSuffix(match[1])) return true;
  }
  return false;
}

function referencesProtectedPath(command: string): boolean {
  return commandReferencesEnvFile(command) || protectedPathNeedles().some((needle) => command.includes(needle));
}

/** Returns a block reason when self-protection applies, else `undefined`. */
export function checkSelfProtection(event: ToolCallEvent, cwd: string): string | undefined {
  const pathLike = pathInputOf(event);
  if (pathLike !== undefined) {
    // Resolve the protected roots themselves through symlinks too (not just
    // the candidate path), so the comparison stays apples-to-apples even
    // when $HOME or $PI_CODING_AGENT_DIR itself sits behind one (e.g. a
    // synced/managed home directory) — otherwise a resolved candidate could
    // fail to match an unresolved root purely from that mismatch.
    const resolvedTribuneDir = resolveRealish(path.resolve(tribuneDir()));
    const resolvedSoundingsDir = resolveRealish(path.resolve(soundingsDir()));
    const resolvedSshDir = resolveRealish(SSH_DIR);
    const ledgerOverride = ledgerOverrideDir();
    const resolvedLedgerOverride = ledgerOverride === undefined ? undefined : resolveRealish(ledgerOverride);
    for (const abs of protectionCandidates(pathLike, cwd)) {
      if (isUnderOrEqual(abs, resolvedTribuneDir)) {
        return `pi-tribune's own ledger directory (${tribuneDir()}) is self-protected; no rule can allow ${event.toolName} here.`;
      }
      if (isUnderOrEqual(abs, resolvedSoundingsDir)) {
        return `pi-soundings' own Sounding Book directory (${soundingsDir()}) is self-protected; no rule can allow ${event.toolName} here.`;
      }
      if (resolvedLedgerOverride !== undefined && isUnderOrEqual(abs, resolvedLedgerOverride)) {
        return `pi-tribune's PI_TRIBUNE_LEDGER_DIR override (${ledgerOverride}) is self-protected; no rule can allow ${event.toolName} here.`;
      }
      if (isUnderOrEqual(abs, resolvedSshDir)) {
        return `~/.ssh is self-protected; no rule can allow ${event.toolName} here.`;
      }
      if (isEnvFile(abs)) {
        return `.env files are self-protected; no rule can allow ${event.toolName} on ${path.basename(abs)}.`;
      }
    }
  }
  if (isToolCallEventType("bash", event)) {
    const command = event.input.command;
    if (referencesProtectedPath(command)) {
      return "This command references a self-protected path (.env*, ~/.ssh, or pi-tribune's own ledger directory) and is blocked regardless of configured rules.";
    }
    if (HOME_WIPE_PATTERN.test(command)) {
      return "This command would recursively force-delete your home directory or the filesystem root and is blocked regardless of configured rules.";
    }
  }
  return undefined;
}
