/**
 * Non-overridable Tier-1 self-protection (ADR-0001 §Decision item 1,
 * ADR-0002 QST-TORT-LEDGER-SCOPE).
 *
 * These checks run before any user-configured rule and cannot be relaxed by
 * `.claude/settings.json` or `.pi/vigil.json`: no `allow` entry, however
 * specific, lets a tool call through here. Per ADR-0002's assumption,
 * Tier-1 `deny` is strictly non-dialectic — no amount of persuasion (Tier 2)
 * overrides it either.
 *
 * Scope is deliberately narrow and matches what ADR-0001/0002 actually
 * specify: `$PI_CODING_AGENT_DIR/vigil/**`, `~/.ssh/**`, and `.env*`, plus
 * the one bash pattern ADR-0002's pipeline diagram names explicitly
 * (`rm -rf ~` / `rm -rf $HOME` / `rm -rf /`). It does not yet cover the
 * `powershell` tool the same way bash is covered — see
 * `docs/TECHNICAL-DEBT.md`.
 */
import * as os from "node:os";
import * as path from "node:path";
import { isToolCallEventType, type ToolCallEvent } from "@earendil-works/pi-coding-agent";
import { pathInputOf } from "./match.ts";

const HOME = os.homedir();

/** `$PI_CODING_AGENT_DIR/vigil` — pi-vigil's own tort-ledger directory (ADR-0002 QST-TORT-LEDGER-SCOPE, Option C). */
export function vigilDir(): string {
  const agentDir = process.env.PI_CODING_AGENT_DIR ?? path.join(HOME, ".pi", "agent");
  return path.join(agentDir, "vigil");
}

const SSH_DIR = path.join(HOME, ".ssh");

/** `rm -rf ~`, `rm -rf $HOME`, or `rm -rf /` in any flag order/spelling (`-rf`, `-fr`, `--recursive --force`, ...). */
const HOME_WIPE_PATTERN =
  /\brm\s+(?:-[a-zA-Z]*[rf][a-zA-Z]*[rf][a-zA-Z]*|--recursive\s+--force|--force\s+--recursive)\s+(?:~\/?|\$HOME\/?|\/)(?:\s|$)/;

function isUnderOrEqual(target: string, root: string): boolean {
  const rel = path.relative(root, target);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

function isEnvFile(absPath: string): boolean {
  return /^\.env(\..+)?$/.test(path.basename(absPath));
}

function referencesProtectedPath(command: string): boolean {
  return command.includes(".env") || command.includes(SSH_DIR) || command.includes("~/.ssh") || command.includes(vigilDir());
}

/** Returns a block reason when self-protection applies, else `undefined`. */
export function checkSelfProtection(event: ToolCallEvent, cwd: string): string | undefined {
  const pathLike = pathInputOf(event);
  if (pathLike !== undefined) {
    const abs = path.resolve(cwd, pathLike);
    if (isUnderOrEqual(abs, vigilDir())) {
      return `pi-vigil's own ledger directory (${vigilDir()}) is self-protected; no rule can allow ${event.toolName} here.`;
    }
    if (isUnderOrEqual(abs, SSH_DIR)) {
      return `~/.ssh is self-protected; no rule can allow ${event.toolName} here.`;
    }
    if (isEnvFile(abs)) {
      return `.env files are self-protected; no rule can allow ${event.toolName} on ${path.basename(abs)}.`;
    }
  }
  if (isToolCallEventType("bash", event)) {
    const command = event.input.command;
    if (referencesProtectedPath(command)) {
      return "This command references a self-protected path (.env*, ~/.ssh, or pi-vigil's own ledger directory) and is blocked regardless of configured rules.";
    }
    if (HOME_WIPE_PATTERN.test(command)) {
      return "This command would recursively force-delete your home directory or the filesystem root and is blocked regardless of configured rules.";
    }
  }
  return undefined;
}
