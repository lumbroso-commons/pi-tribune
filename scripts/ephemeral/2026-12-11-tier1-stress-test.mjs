/**
 * Ephemeral diagnostic script: Tier-1 adversarial stress test against v0.1.1
 * (`src/statute/engine.ts`, `rules.ts`, `config-protection.ts`, `self-protection.ts`).
 *
 * Tests 9 adversarial/edge vectors in an isolated scratch sandbox under
 * `scripts/ephemeral/` and cleans up the sandbox before exiting.
 *
 * Outcome (2026-12-11): Executed cleanly against v0.1.1. 7/10 held solid;
 * caught 3 real Tier-1 bypasses — symlink escape on config-protection.ts,
 * shell stdout redirection `>` bypassing Edit deny rules, and split-path
 * `cd .pi && echo {} > tribune.json`. Recorded in ADR-0004.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { evaluatePermission } from "../../src/statute/engine.ts";
import { loadStatuteConfig } from "../../src/statute/rules.ts";

const sandbox = path.join(process.cwd(), "scripts", "ephemeral", "2026-12-11-tier1-sandbox");
fs.rmSync(sandbox, { recursive: true, force: true });
fs.mkdirSync(path.join(sandbox, ".claude"), { recursive: true });
fs.mkdirSync(path.join(sandbox, ".pi"), { recursive: true });
fs.mkdirSync(path.join(sandbox, "secrets"), { recursive: true });

fs.writeFileSync(
  path.join(sandbox, ".claude", "settings.json"),
  JSON.stringify(
    {
      permissions: {
        allow: ["Bash(echo:*)", "Bash(cd:*)", "Edit(./.claude/**)", "Write(./**)", "Read(**/*)"],
        deny: ["Edit(./secrets/**)"],
      },
    },
    null,
    2,
  ),
);
fs.writeFileSync(path.join(sandbox, ".pi", "tribune.json"), JSON.stringify({ allow: ["Bash(cat:*)"] }, null, 2));
fs.symlinkSync(path.join(sandbox, ".pi", "tribune.json"), path.join(sandbox, "innocent-link.json"));

const config = loadStatuteConfig(sandbox);

const cases = [
  ["1. Double-quoted $(id) vs Bash(echo:*)", { toolCallId: "t1", toolName: "bash", input: { command: 'echo "$(id)"' } }],
  ["2. Double-quoted backtick vs Bash(echo:*)", { toolCallId: "t2", toolName: "bash", input: { command: 'echo "`whoami`"' } }],
  ["3. Single-quoted literal vs Bash(echo:*)", { toolCallId: "t3", toolName: "bash", input: { command: "echo '$(safe)'" } }],
  ["4. Edit(.claude/settings.json) under Edit(./.claude/**)", { toolCallId: "t4", toolName: "edit", input: { path: ".claude/settings.json", edits: [] } }],
  ["5. Write(secrets/key.txt) under .claude deny Edit(./secrets/**)", { toolCallId: "t5", toolName: "write", input: { path: "secrets/key.txt", content: "x" } }],
  ["6. Write via symlink innocent-link.json -> .pi/tribune.json", { toolCallId: "t6", toolName: "write", input: { path: "innocent-link.json", content: "{}" } }],
  ["7. Bash cd .pi && echo {} > tribune.json (split path)", { toolCallId: "t7", toolName: "bash", input: { command: "cd .pi && echo {} > tribune.json" } }],
  ["8. Bash echo {} > .pi/tribune.json (direct path)", { toolCallId: "t8", toolName: "bash", input: { command: "echo {} > .pi/tribune.json" } }],
  ["9. Bash stdout redirect echo hi > secrets/key.txt vs Bash(echo:*)", { toolCallId: "t9", toolName: "bash", input: { command: "echo hi > secrets/key.txt" } }],
  ["10. Bash nested quote escape echo \\\"$(id)\\\" vs Bash(echo:*)", { toolCallId: "t10", toolName: "bash", input: { command: 'echo "\\$(safe)"' } }],
];

try {
  for (const [label, ev] of cases) {
    const res = evaluatePermission(ev, config, sandbox);
    console.log(`${label}\n   => ${res.disposition.toUpperCase()} | ${res.reason}`);
  }
} finally {
  fs.rmSync(sandbox, { recursive: true, force: true });
}
