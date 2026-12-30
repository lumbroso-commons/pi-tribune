/**
 * pi-tribune extension entry point.
 *
 * Wires the Tier-1 Statute Engine (`src/statute/`) and the Tier-2
 * Magistrate dialectic (`src/magistrate/`) into Pi's `tool_call` event,
 * logging every evaluated call to the Case Ledger and registering the
 * Witness Probe registry + the unified `/tribune` command (Milestones 2
 * and 3a/3b, ADR-0001/ADR-0002). A separate `tool_result` hook records
 * what actually happened after each call executes.
 *
 * Only a Tier-1 "ask" call ever reaches the Magistrate — `deny` and
 * `allow` are decided and recorded immediately. The ledger write happens
 * once, after the *entire* decision (Tier 1, then Tier 2 if consulted,
 * then a human confirm if it came to that) has resolved, so one record
 * always reflects what actually happened to the call, not just what
 * Tier 1 initially proposed.
 *
 * `/tribune` (Mint 5 Strike №146, ADR-0001/0002 Iteration 14) replaces
 * the two hyphenated `/vigil-export`/`/vigil-review` commands with one
 * command and four subcommands — `status` (default), `review
 * [session-id] [--batch | --collect [job-id]]`, `ratify`, `export
 * [session-id]`. `--batch`/`--collect` close `docs/TECHNICAL-DEBT.md`
 * TD-0009 over `pi-gear` ADR-0008's zero-dependency `pi.events` batch
 * contract (ADR-0001 Iteration 17).
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { isToolCallEventType } from "@earendil-works/pi-coding-agent";
import type { ExtensionAPI, ExtensionCommandContext, ToolCallEvent, ToolCallEventResult } from "@earendil-works/pi-coding-agent";
import { selectAppellateModel } from "./appellate/bench.ts";
import { collectAppellateBatch, reviewSession, submitAppellateBatch } from "./appellate/engine.ts";
import type { CollectBatchOutcome } from "./appellate/engine.ts";
import { findReviewablePairs } from "./appellate/pairing.ts";
import { isAppellateFinding } from "./appellate/types.ts";
import { isSafeJobId } from "./batches/paths.ts";
import { listUncollectedManifests } from "./batches/store.ts";
import { TRIBUNE_EXCEPTION_TOOL_NAME, tribuneExceptionTool } from "./exceptions/exception-tool.ts";
import { exceptionsByRule } from "./exceptions/store.ts";
import { subsequentMoves } from "./ledger/counterfactual.ts";
import { exportLedgerFile } from "./ledger/export.ts";
import { isSafeSessionId, ledgerFilePath } from "./ledger/paths.ts";
import { readLedgerFile } from "./ledger/reader.ts";
import type { CaseLedgerRecord, HumanDecisionOption, PostExecutionOutcomeRecord } from "./ledger/types.ts";
import { appendLedgerRecord, newLedgerRecordId } from "./ledger/writer.ts";
import { cacheBearingsTurn } from "./magistrate/bearings-contract.ts";
import { selectBenchModel } from "./magistrate/bench.ts";
import { loadMagistrateConfig } from "./magistrate/config.ts";
import { findUnresolvedInquiryRepeat } from "./magistrate/context.ts";
import { TRIBUNE_DOCKET_TOOL_NAME, tribuneDocketTool } from "./magistrate/docket-tool.ts";
import { consultMagistrate } from "./magistrate/engine.ts";
import { hailViaSoundings } from "./magistrate/soundings-hail-contract.ts";
import { addStipulation, checkStipulationStaleness, loadStipulations, registerStipulationWitnessProbe, removeStipulation } from "./magistrate/stipulations.ts";
import { isMagistrateJudgment, writAsList } from "./magistrate/types.ts";
import { lastDocketCases, readDocketLedgerCases, renderDocketText } from "./magistrate/worker-docket.ts";
import { activePrecedents, proposePrecedent, ratifyPrecedent, unreviewedPrecedents } from "./precedents/store.ts";
import { familyOf } from "./shared/model-family.ts";
import { evaluatePermission, GENERIC_NO_MATCHING_RULE_REASON } from "./statute/engine.ts";
import { pathInputOf } from "./statute/match.ts";
import { loadStatuteConfig } from "./statute/rules.ts";
import { registerBuiltinWitnessProbes } from "./witnesses/probes.ts";
import type { AppellateOutcome } from "./appellate/types.ts";

const PREFIX = "[pi-tribune]";

/**
 * This module's own directory (`.../src`), resolved via `import.meta.url`
 * rather than `process.cwd()` or a path relative to the *project* being
 * worked on — `pi-tribune`'s own `package.json`/`.git` live beside this
 * file regardless of which project's `cwd` Pi is currently running in.
 */
const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
/** `.../src`'s own parent — where `pi-tribune`'s own `package.json` and (in a dev-bridge checkout) `.git` live. */
const PACKAGE_DIR = path.dirname(MODULE_DIR);

/**
 * Reads `pi-tribune`'s own installed/loaded `package.json` version.
 * Never throws: an unreadable or malformed `package.json` (shouldn't
 * happen, but this runs once at module load and must never prevent the
 * extension from loading) degrades to `"unknown"`.
 */
function readLoadedVersion(): string {
  try {
    const raw = fs.readFileSync(path.join(PACKAGE_DIR, "package.json"), "utf8");
    const parsed = JSON.parse(raw) as { version?: unknown };
    return typeof parsed.version === "string" ? parsed.version : "unknown";
  } catch {
    return "unknown";
  }
}

/**
 * The 7-char short git SHA `pi-tribune` itself is checked out at, read
 * directly from `.git/HEAD` (and, if HEAD is a symbolic ref, the loose
 * ref file or `packed-refs`) — zero subprocess, so no `git` binary on
 * `PATH` is ever required. `undefined` on a normal npm tarball install,
 * where `.git` doesn't exist beside `package.json` at all, and on any
 * read/parse failure (never throws): this is purely a dev-bridge
 * dogfooding convenience, never load-bearing.
 */
function readLoadedGitSha(): string | undefined {
  try {
    const gitDir = path.join(PACKAGE_DIR, ".git");
    const head = fs.readFileSync(path.join(gitDir, "HEAD"), "utf8").trim();
    const refMatch = /^ref:\s*(.+)$/.exec(head);
    if (!refMatch) return head.slice(0, 7); // detached HEAD: HEAD itself is the raw SHA
    const refPath = refMatch[1] as string;
    try {
      return fs.readFileSync(path.join(gitDir, refPath), "utf8").trim().slice(0, 7);
    } catch {
      // Not a loose ref file (already packed) -- look it up in packed-refs instead.
      const packed = fs.readFileSync(path.join(gitDir, "packed-refs"), "utf8");
      const line = packed.split("\n").find((l) => l.endsWith(` ${refPath}`));
      return line?.split(" ")[0]?.slice(0, 7);
    }
  } catch {
    return undefined;
  }
}

/**
 * Snapshotted once, at module load / extension registration time — NEVER
 * read lazily inside `tribuneStatus()` itself. A session that hasn't run
 * `/reload` yet is still running the code these values describe; reading
 * `package.json`/`.git/HEAD` fresh on every `/tribune status` call would
 * print the *new* on-disk version while the *old* in-memory code is still
 * what's actually running — exactly backwards (Jérémie's own ask,
 * 2026-12-12: "since we are updating pi-tribune regularly, it'd be nice
 * if the tribune status had a version number").
 */
const LOADED_VERSION = readLoadedVersion();
const LOADED_GIT_SHA = readLoadedGitSha();
const LOADED_AT = new Date().toTimeString().slice(0, 8);
const LOADED_BADGE = LOADED_GIT_SHA ? `[pi-tribune v${LOADED_VERSION} · ${LOADED_GIT_SHA}]` : `[pi-tribune v${LOADED_VERSION}]`;
/**
 * Stamped onto every `CaseLedgerRecord` (`src/ledger/types.ts`'s own
 * `protocolVersion` field) — valid semver build-metadata syntax
 * (`0.1.2+c087785`) so it stays parseable even though its real purpose
 * here is narrower than a release version: with the Magistrate's own
 * `SYSTEM_PROMPT` changing several times a day during active dogfooding,
 * this is what lets a later read of the ledger tell which revision of
 * the whole protocol actually produced a given judgment (Jérémie's own
 * ask, live dogfooding across the fleet, 2026-12-15).
 */
const MAGISTRATE_PROTOCOL_VERSION = LOADED_GIT_SHA ? `${LOADED_VERSION}+${LOADED_GIT_SHA}` : LOADED_VERSION;

/**
 * `ctx.ui.notify` is a confirmed bare no-op (`() => {}`) outside TUI/RPC
 * mode (Pi's own `core/extensions/runner.js`) — caught live dogfooding
 * `/tribune status` in `pi -p` print mode, which produced no output at
 * all (ADR-0001 Iteration 15), and caught again by Graphite 4 auditing
 * every other `/tribune` command for the same gap after the live
 * `pi-gear` E2E test (ADR-0001 Iteration 18): every notify reachable
 * from a `/tribune` subcommand needs this fallback, or it's silently
 * useless to a headless/scripted/CI caller. `tribuneStatus` keeps its
 * own hand-written version (deliberately different formatting — joined
 * by spaces for one UI toast line, by newlines for readable console
 * output) rather than this helper, since that distinction is real, not
 * an oversight.
 */
function notifyOrPrint(ctx: ExtensionCommandContext, text: string, level: "info" | "warning" | "error" = "info"): void {
  if (ctx.hasUI) ctx.ui.notify(text, level);
  else console.log(text);
}

const MAX_CONFIRM_TARGET_CHARS = 100;

function truncateForDisplay(text: string, maxLength: number): string {
  return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text;
}

/**
 * A compact, single-line description of what a pending "ask" call would
 * actually do, for the human-facing escalation card — replacing a bare
 * `Allow this "write" call?` (which forces the human to go dig through
 * the card body above it, or the Worker's own transcript, to find out
 * what's actually being asked) with e.g. `Allow write to "docs/inbox/
 * ...md"?` or `Allow bash: "pi -ne --no-session..."?` (caught from
 * Jérémie's own live screenshots, 2026-12-11).
 */
/** The Magistrate's own string fields usually already end with their own period, so appending another unconditionally produced a real "..  .." in a screenshot (Jérémie, 2026-12-11) -- strip it before composing a sentence around the text. Hoisted here (was local to the escalate branch) once the hail-card wiring needed it a second time, for the "Allow & remember this rule" Stipulation text. */
function stripTrailingPeriod(text: string): string {
  return text.endsWith(".") ? text.slice(0, -1) : text;
}

/** Renders a `MagistrateJudgment.writ` (plain string or ADR-0011#QST-WRIT-STRUCTURE's plural `string[]`, "write separate writs so each can be decided on its own") as one quoted line, or a numbered list when there's more than one. */
function renderWrit(writ: string | string[]): string {
  const writs = writAsList(writ);
  return writs.length === 1 ? `"${writs[0]}"` : writs.map((w, i) => `${i + 1}. "${w}"`).join("\n");
}

function describeTargetForConfirm(event: ToolCallEvent): string {
  if (isToolCallEventType("bash", event)) {
    return `bash: "${truncateForDisplay(event.input.command, MAX_CONFIRM_TARGET_CHARS)}"`;
  }
  const pathLike = pathInputOf(event);
  if (pathLike !== undefined) {
    return `${event.toolName} to "${truncateForDisplay(pathLike, MAX_CONFIRM_TARGET_CHARS)}"`;
  }
  return `this "${event.toolName}" call`;
}

/**
 * Loops every precedent a human hasn't reviewed yet (`unreviewedPrecedents`
 * — both still-pending proposals and an auto-applied, unratified
 * tightening alike; see `src/precedents/store.ts`'s own header for why
 * `pendingPrecedents` alone would miss the latter, Graphite 4's
 * cross-family catch on `c4ddd00`, ADR-0001 Iteration 14) through one
 * `ctx.ui.confirm()` each, so `/tribune review` and `/tribune ratify`
 * share the exact same ratification behavior instead of drifting apart.
 */
async function ratifyUnreviewedPrecedents(ctx: ExtensionCommandContext): Promise<number> {
  let ratified = 0;
  try {
    for (const precedent of unreviewedPrecedents(ctx.cwd)) {
      const approve = await ctx.ui.confirm(
        "pi-tribune precedent ratification",
        `(${precedent.type}) ${precedent.question}\n\n${precedent.rationale}\n\nApprove this as active guidance for the Magistrate?`,
      );
      ratifyPrecedent(ctx.cwd, precedent.id, approve ? "approve" : "reject");
      ratified++;
    }
  } catch (err) {
    notifyOrPrint(ctx, `${PREFIX} Precedent ratification stopped early: ${err instanceof Error ? err.message : String(err)}`, "warning");
  }
  return ratified;
}

/** `/tribune` / `/tribune status`: a quick read of this project's current configuration and standing state — no side effects. */
async function tribuneStatus(ctx: ExtensionCommandContext): Promise<void> {
  const statuteConfig = loadStatuteConfig(ctx.cwd);
  const magistrateConfig = loadMagistrateConfig(ctx.cwd);
  const sessionId = ctx.sessionManager.getSessionId();
  const sourcePath = ledgerFilePath(ctx.cwd, sessionId);
  const ledgerCount = fs.existsSync(sourcePath) ? readLedgerFile(sourcePath).length : 0;
  const activeCount = activePrecedents(ctx.cwd).length;
  const unreviewedCount = unreviewedPrecedents(ctx.cwd).length;
  const uncollectedBatches = listUncollectedManifests(ctx.cwd);
  const exceptionGroups = exceptionsByRule(ctx.cwd);
  const exceptionCount = exceptionGroups.reduce((sum, g) => sum + g.count, 0);

  // Resolves what selectBenchModel() would *actually* pick right now,
  // rather than just echoing "auto-select" or a configured ref string
  // nobody verified — and flags when an explicitly configured
  // magistrateModel couldn't be resolved/authenticated and silently fell
  // back to auto-select instead (Lumen 4's live catch, ADR-0003,
  // 2026-12-11): a typoed or unauthenticated magistrateModel previously
  // gave zero signal that anything was wrong.
  let benchSelection: ReturnType<typeof selectBenchModel>;
  try {
    benchSelection = selectBenchModel(ctx.modelRegistry, ctx.model, magistrateConfig.magistrateModel, magistrateConfig.allowSameFamilyMagistrate);
  } catch {
    // /tribune status is a read-only report and must never throw just
    // because bench selection itself couldn't run (e.g. a registry not
    // yet fully initialized) — degrade to "unavailable" instead.
    benchSelection = undefined;
  }
  const magistrateLine = benchSelection
    ? `Magistrate model: ${benchSelection.model.provider}/${benchSelection.model.id} (${benchSelection.reason.startsWith("configured explicitly") ? "configured" : benchSelection.reason}).`
    : "Magistrate model: unavailable (no eligible candidate).";
  const configuredMagistrateUnresolved = magistrateConfig.magistrateModel !== undefined && (benchSelection === undefined || !benchSelection.reason.startsWith("configured explicitly"));

  // Same resolve-and-warn treatment as magistrateModel just above (Lumen
  // 4's live catch generalized, 2026-12-11): an appellateModel that's
  // typoed or unauthenticated should surface here, not stay silent until
  // the user actually runs /tribune review and gets turned away.
  let appellateSelection: ReturnType<typeof selectAppellateModel>;
  try {
    appellateSelection = selectAppellateModel(ctx.modelRegistry, magistrateConfig.appellateModel);
  } catch {
    appellateSelection = undefined;
  }
  const configuredAppellateUnresolved = magistrateConfig.appellateModel !== undefined && appellateSelection === undefined;
  const appellateLine = appellateSelection
    ? `Appellate model: ${appellateSelection.model.provider}/${appellateSelection.model.id} (configured).`
    : `Appellate model: ${magistrateConfig.appellateModel ?? "not configured (required for /tribune review)"}.`;

  const lines = [
    `${LOADED_BADGE} Statute mode: ${statuteConfig.mode} (loaded ${LOADED_AT}).`,
    magistrateLine,
    ...(configuredMagistrateUnresolved ? [`⚠ configured magistrateModel "${magistrateConfig.magistrateModel}" could not be used as-is (unresolved/unauthenticated, or same-family with the Worker) — fell back to the above.`] : []),
    // Assay 5's live catch, 2026-12-11: allowSameFamilyMagistrate: true
    // deliberately opts out of cross-family separation -- worth a visible
    // reminder every time, not just a silent "it worked".
    ...(benchSelection?.sameFamilyWarning ? [`⚠ magistrateModel shares the Worker's own family (allowSameFamilyMagistrate: true) — cross-family separation is off for this session.`] : []),
    appellateLine,
    ...(configuredAppellateUnresolved ? [`⚠ configured appellateModel "${magistrateConfig.appellateModel}" could not be resolved/authenticated.`] : []),
    `Case Ledger (this session): ${ledgerCount} record(s).`,
    `Precedents: ${activeCount} active, ${unreviewedCount} unreviewed.`,
    `Appellate batches: ${uncollectedBatches.length} uncollected${uncollectedBatches.length > 0 ? ` (${uncollectedBatches.map((m) => m.jobId).join(", ")}) — run /tribune review --collect` : ""}.`,
    // All three persistence stores (Case Ledger, Precedents, Exceptions
    // Roll) now appear in one place (Graphite 4's catch, 2026-12-10).
    `Exceptions Roll: ${exceptionCount} filed across ${exceptionGroups.length} rule(s).`,
  ];
  // ctx.ui.notify is a confirmed no-op outside TUI/RPC mode (Pi's own
  // core/extensions/runner.js: `notify: () => {}` when hasUI is false) —
  // found live, dogfooding `/tribune status` in `-p`/print mode, which
  // produced no output at all. /tribune export|review|ratify still have a
  // real side effect (a written file) a headless caller can inspect
  // instead; status has no other output channel, so it falls back to
  // stdout directly when there's no UI to notify.
  if (ctx.hasUI) ctx.ui.notify(lines.join("\n"), "info");
  else console.log(lines.join("\n"));
}

/** `/tribune export [session-id]`: a sanitized copy of a session's Case Ledger. */
async function tribuneExport(args: string, ctx: ExtensionCommandContext): Promise<void> {
  const sessionId = args.trim() || ctx.sessionManager.getSessionId();
  if (!isSafeSessionId(sessionId)) {
    notifyOrPrint(ctx, `${PREFIX} "${sessionId}" is not a valid session id (no path separators or "..")`, "error");
    return;
  }
  const sourcePath = ledgerFilePath(ctx.cwd, sessionId);
  if (!fs.existsSync(sourcePath)) {
    notifyOrPrint(ctx, `${PREFIX} No ledger found for session "${sessionId}" at ${sourcePath}`, "warning");
    return;
  }
  const sanitized = exportLedgerFile(sourcePath);
  const outPath = path.join(ctx.cwd, `tribune-export-${sessionId}.json`);
  fs.writeFileSync(outPath, JSON.stringify(sanitized, null, 2), { mode: 0o600 });
  notifyOrPrint(ctx, `${PREFIX} Exported ${sanitized.length} record(s) to ${outPath}`, "info");
}

/** `/tribune version`: a one-line convenience alias for just the loaded-version badge, without the rest of `/tribune status`'s report. */
async function tribuneVersion(ctx: ExtensionCommandContext): Promise<void> {
  notifyOrPrint(ctx, `${LOADED_BADGE} loaded ${LOADED_AT}.`);
}

/**
 * `/tribune stipulate [add <text> [--refs <path1>,<path2>,...] | remove <id>]`
 * — ADR-0008#QST-STIPULATIONS-STORE's human-facing write surface over
 * `.pi/tribune.json`'s own `"stipulations"` array (already
 * *sacrosanctitas*-protected by living there). No args lists every
 * Stipulation with live staleness, same read-only-by-default shape as
 * `/tribune status`/`docket`.
 */
async function tribuneStipulate(args: string, ctx: ExtensionCommandContext): Promise<void> {
  const trimmed = args.trim();
  if (trimmed === "add" || trimmed.startsWith("add ")) {
    const rest = trimmed.slice("add".length).trim();
    const refsMarker = "--refs ";
    const refsIdx = rest.indexOf(refsMarker);
    const text = (refsIdx === -1 ? rest : rest.slice(0, refsIdx)).trim();
    const refFilePaths =
      refsIdx === -1
        ? []
        : rest
            .slice(refsIdx + refsMarker.length)
            .split(",")
            .map((p) => p.trim())
            .filter((p) => p.length > 0);
    if (!text) {
      notifyOrPrint(ctx, `${PREFIX} /tribune stipulate add requires text, e.g. /tribune stipulate add "just safe-commit is expected without per-commit confirmation" --refs justfile`, "error");
      return;
    }
    const { stipulation, unattestedPaths } = addStipulation(ctx.cwd, text, refFilePaths);
    const refsNote = stipulation.refFiles && stipulation.refFiles.length > 0 ? ` (attested: ${stipulation.refFiles.map((f) => f.path).join(", ")})` : "";
    const warnNote = unattestedPaths.length > 0 ? ` -- could not attest (not found, outside the project, or a protected path; saved as unpinned prose for these): ${unattestedPaths.join(", ")}` : "";
    notifyOrPrint(ctx, `${PREFIX} Added ${stipulation.id}${refsNote}${warnNote}`, "info");
    return;
  }
  if (trimmed === "remove" || trimmed.startsWith("remove ")) {
    const id = trimmed.slice("remove".length).trim();
    const removed = removeStipulation(ctx.cwd, id);
    notifyOrPrint(ctx, removed ? `${PREFIX} Removed ${id}.` : `${PREFIX} No stipulation with id "${id}".`, removed ? "info" : "warning");
    return;
  }
  const stipulations = loadStipulations(ctx.cwd);
  if (stipulations.length === 0) {
    notifyOrPrint(ctx, `${PREFIX} No stipulations recorded yet. Add one: /tribune stipulate add "<text>" [--refs <path1>,<path2>].`, "info");
    return;
  }
  const lines = stipulations.map((s) => {
    const staleCount = checkStipulationStaleness(ctx.cwd, s).filter((f) => f.stale).length;
    const refsNote = s.refFiles && s.refFiles.length > 0 ? ` (refs: ${s.refFiles.map((f) => f.path).join(", ")}${staleCount > 0 ? ` -- ${staleCount} STALE` : ""})` : "";
    return `[${s.id}] ${s.text}${refsNote}`;
  });
  notifyOrPrint(ctx, [`${PREFIX} ${stipulations.length} stipulation(s):`, ...lines].join("\n"), "info");
}

/** Jérémie's own framing, `QST-APPEALS-DOCKET`: "the five moves after the appeal" (the mechanism now named "exception" — see ADR-0002 Iteration 15). */
const COUNTERFACTUAL_WINDOW = 5;

/**
 * `/tribune exceptions`: read-only reporting over the Exceptions Roll
 * (ADR-0002 `QST-APPEALS-DOCKET`, Option B+, Slice 5 of the Hora pipeline
 * — Iteration 12), grouped per-rule with the counterfactual trace next to
 * each filed exception. Pure read; automated triage is explicitly deferred,
 * so this surfaces raw evidence for a human to judge, nothing more.
 *
 * An exception's own `sessionId` may not be the current session — Bills
 * of Exceptions accumulate across every session in the project — so the
 * counterfactual trace reads that exception's own ledger file, which may
 * no longer exist (an old session pruned, a CI override cleared); that
 * degrades to "no subsequent moves recorded" rather than failing the
 * whole report.
 */
/**
 * `/tribune docket [session-id] [--full] [last-n]` — ADR-0007#QST-DOCKET-
 * SURFACE, Option D's human-facing Hora Step 1 summary. Defaults to the
 * current session, sealed view (same field set the Worker's own
 * `tribune_docket` tool sees); `--full` adds the sealed fields (the
 * ADR's own "sealed fields are visible to the human" carve-out) since
 * the human already sees everything via `/tribune export` and the
 * Appellate review — nothing here is actually secret from them, only
 * from the Worker. Args may appear in any order.
 */
async function tribuneDocket(args: string, ctx: ExtensionCommandContext): Promise<void> {
  const tokens = args.split(/\s+/).filter((t) => t.length > 0);
  const full = tokens.includes("--full");
  const rest = tokens.filter((t) => t !== "--full");
  const lastToken = rest.find((t) => /^\d+$/.test(t));
  const sessionIdToken = rest.find((t) => t !== lastToken);
  const sessionId = sessionIdToken ?? ctx.sessionManager.getSessionId();
  if (!isSafeSessionId(sessionId)) {
    notifyOrPrint(ctx, `${PREFIX} "${sessionId}" is not a valid session id (no path separators or "..")`, "error");
    return;
  }
  const cases = lastDocketCases(readDocketLedgerCases(ctx.cwd, sessionId), lastToken ? Number(lastToken) : undefined);
  const text = renderDocketText(cases, { full }) ?? `${PREFIX} No Magistrate-reviewed cases recorded for session "${sessionId}".`;
  notifyOrPrint(ctx, text, "info");
}

async function tribuneExceptions(ctx: ExtensionCommandContext): Promise<void> {
  const groups = exceptionsByRule(ctx.cwd);
  if (groups.length === 0) {
    notifyOrPrint(ctx, `${PREFIX} No exceptions filed yet in this project.`, "info");
    return;
  }

  const lines = [`${PREFIX} Exceptions Roll (${groups.length} rule(s)):`];
  for (const group of groups) {
    // Corroboration is counted by distinct model *family* (group.families),
    // not by distinct raw model id (group.models) — two different model
    // ids can share one family, which would otherwise overcount (Graphite
    // 4's live Pi v1.8.0 catch, 2026-12-10).
    const familyNote = group.families.length > 0 ? ` (${group.families.join(", ")})` : "";
    lines.push(`- "${group.ruleKey}": ${group.count} exception(s) across ${group.families.length} model famil${group.families.length === 1 ? "y" : "ies"}${familyNote}.`);
    for (const entry of group.entries) {
      let moves: CaseLedgerRecord[] = [];
      try {
        moves = subsequentMoves(readLedgerFile(ledgerFilePath(ctx.cwd, entry.sessionId)), entry.blockedToolCallId, COUNTERFACTUAL_WINDOW, { excludeTools: [TRIBUNE_EXCEPTION_TOOL_NAME] });
      } catch {
        moves = [];
      }
      const moveSummary = moves.length > 0 ? moves.map((m) => m.tool).join(", ") : "no subsequent moves recorded";
      lines.push(`  - ${entry.filedAt} (${entry.workerModel ?? "unknown model"}): "${entry.grounds}" — proposed: "${entry.wouldHaveBeenAcceptable}" — next moves: ${moveSummary}`);
    }
  }
  notifyOrPrint(ctx, lines.join("\n"), "info");
}

/**
 * Shared tail for every path that ends with a scored `AppellateOutcome[]`
 * — the synchronous `/tribune review`, and a completed `--collect` —
 * write the report, persist proposed precedents, ratify, and notify.
 * Keeping this in one place is why both paths behave identically once
 * scoring is done; only how the raw text got scored differs upstream.
 */
async function finishAppellateReview(outcomes: AppellateOutcome[], sessionId: string, pairCount: number, ctx: ExtensionCommandContext): Promise<void> {
  const outPath = path.join(ctx.cwd, `tribune-review-${sessionId}.json`);
  fs.writeFileSync(outPath, JSON.stringify(outcomes, null, 2), { mode: 0o600 });
  const flagged = outcomes.filter((o) => isAppellateFinding(o) && o.misrepresentation).length;
  const unavailableCount = outcomes.filter((o) => !isAppellateFinding(o)).length;

  // Persist every proposed precedent (ADR-0002 QST-APPELLATE-CADENCE), then
  // offer any still-unreviewed ones (new from this run, auto-applied from a
  // past run, or left over pending) for ratification. Never let a
  // precedents-file hiccup turn an otherwise-successful review into a
  // failed command — the review's own report is already written above
  // regardless.
  let autoApplied = 0;
  let queued = 0;
  try {
    for (const outcome of outcomes) {
      if (!isAppellateFinding(outcome) || !outcome.precedentProposal) continue;
      const entry = proposePrecedent(ctx.cwd, outcome.precedentProposal, { sessionId, toolCallId: outcome.toolCallId });
      if (entry.active) autoApplied++;
      else queued++;
    }
  } catch (err) {
    notifyOrPrint(ctx, `${PREFIX} Could not persist proposed precedents: ${err instanceof Error ? err.message : String(err)}`, "warning");
  }

  const ratified = ctx.hasUI ? await ratifyUnreviewedPrecedents(ctx) : 0;

  const stillUnreviewed = unreviewedPrecedents(ctx.cwd).length;
  const precedentNote = autoApplied + queued + ratified > 0 ? ` ${autoApplied} precedent(s) auto-applied, ${ratified} ratified this run, ${stillUnreviewed} still unreviewed.` : "";
  notifyOrPrint(ctx, `${PREFIX} Reviewed ${pairCount} call(s): ${flagged} flagged misrepresentation, ${unavailableCount} unavailable. Full report at ${outPath}.${precedentNote}`, flagged > 0 ? "warning" : "info");
}

/** `/tribune review [session-id]` (no `--batch`/`--collect`): the synchronous Tier-3 Appellate pass, one sidecar call per pair. */
async function tribuneReview(args: string, ctx: ExtensionCommandContext, appendUsage: ExtensionAPI["appendUsage"]): Promise<void> {
  const sessionId = args.trim() || ctx.sessionManager.getSessionId();
  if (!isSafeSessionId(sessionId)) {
    notifyOrPrint(ctx, `${PREFIX} "${sessionId}" is not a valid session id (no path separators or "..")`, "error");
    return;
  }
  const sourcePath = ledgerFilePath(ctx.cwd, sessionId);
  if (!fs.existsSync(sourcePath)) {
    notifyOrPrint(ctx, `${PREFIX} No ledger found for session "${sessionId}" at ${sourcePath}`, "warning");
    return;
  }
  const pairs = findReviewablePairs(readLedgerFile(sourcePath));
  if (pairs.length === 0) {
    notifyOrPrint(ctx, `${PREFIX} No Tier-2-reviewed, executed calls to review in session "${sessionId}"`, "info");
    return;
  }
  const config = loadMagistrateConfig(ctx.cwd);
  const outcomes = await reviewSession(pairs, { modelRegistry: ctx.modelRegistry, config, sessionId: ctx.sessionManager.getSessionId(), appendUsage });
  await finishAppellateReview(outcomes, sessionId, pairs.length, ctx);
}

/**
 * `/tribune review --batch [session-id]`: submits an Appellate batch over
 * `pi-gear:batch:*` (`pi-gear` ADR-0008 `QST-TRIBUNE-BATCH-CONTRACT`).
 * Falls back to the exact same synchronous path `tribuneReview` uses,
 * with an honest full-price disclosure, whenever `pi-gear` isn't loaded
 * or declines the job (ZDR, unsupported surface, ...) — `/tribune
 * review --batch` always finishes a review one way or the other.
 */
async function tribuneReviewBatch(args: string, ctx: ExtensionCommandContext, pi: ExtensionAPI): Promise<void> {
  const sessionId = args.trim() || ctx.sessionManager.getSessionId();
  if (!isSafeSessionId(sessionId)) {
    notifyOrPrint(ctx, `${PREFIX} "${sessionId}" is not a valid session id (no path separators or "..")`, "error");
    return;
  }
  const sourcePath = ledgerFilePath(ctx.cwd, sessionId);
  if (!fs.existsSync(sourcePath)) {
    notifyOrPrint(ctx, `${PREFIX} No ledger found for session "${sessionId}" at ${sourcePath}`, "warning");
    return;
  }
  const pairs = findReviewablePairs(readLedgerFile(sourcePath));
  if (pairs.length === 0) {
    notifyOrPrint(ctx, `${PREFIX} No Tier-2-reviewed, executed calls to review in session "${sessionId}"`, "info");
    return;
  }

  const config = loadMagistrateConfig(ctx.cwd);
  const submitted = await submitAppellateBatch(pairs, { events: pi.events, config, cwd: ctx.cwd, sessionId });

  if (!submitted.ok) {
    notifyOrPrint(ctx, `${PREFIX} Batch unavailable (${submitted.reason}) — running synchronous review at full 1× rate (${pairs.length} items).`, "info");
    const outcomes = await reviewSession(pairs, { modelRegistry: ctx.modelRegistry, config, sessionId: ctx.sessionManager.getSessionId(), appendUsage: pi.appendUsage });
    await finishAppellateReview(outcomes, sessionId, pairs.length, ctx);
    return;
  }

  const { manifest } = submitted;
  const costNote = manifest.estimatedColdCostUsd !== undefined ? `, est. $${manifest.estimatedColdCostUsd.toFixed(2)}` : "";
  // wireMechanism itself is verified at submit time (pi-gear's own field);
  // the 50% discount figure is not verified until the job is actually
  // billed, so submit time states it as an estimate -- the collect/
  // doorbell line is where a verified figure, once pi-gear reports one,
  // belongs instead (Mint 5, hub ledger №153).
  notifyOrPrint(ctx, `${PREFIX} Submitted Appellate batch ${manifest.jobId} (${manifest.itemCount} item(s), ${manifest.wireMechanism}, est. −50%${costNote}). Run /tribune review --collect ${manifest.jobId} once it's done.`, "info");
}

/**
 * `/tribune review --collect [job-id]`: collects a previously-submitted
 * batch. With no `job-id`, auto-selects when exactly one uncollected
 * manifest exists for `ctx.cwd` (Graphite 4's spec) — otherwise reports
 * every uncollected job so the human can pick.
 */
async function tribuneReviewCollect(args: string, ctx: ExtensionCommandContext, pi: ExtensionAPI): Promise<void> {
  let jobId = args.trim();
  if (!jobId) {
    const uncollected = listUncollectedManifests(ctx.cwd);
    if (uncollected.length === 0) {
      notifyOrPrint(ctx, `${PREFIX} No uncollected Appellate batches for this project.`, "info");
      return;
    }
    if (uncollected.length > 1) {
      notifyOrPrint(ctx, `${PREFIX} ${uncollected.length} uncollected batches — specify one: /tribune review --collect <job-id> (${uncollected.map((m) => m.jobId).join(", ")})`, "warning");
      return;
    }
    jobId = uncollected[0]!.jobId;
  }
  if (!isSafeJobId(jobId)) {
    notifyOrPrint(ctx, `${PREFIX} "${jobId}" is not a valid job id (no path separators or "..")`, "error");
    return;
  }

  const result: CollectBatchOutcome = await collectAppellateBatch(jobId, { events: pi.events });
  if (!result.ok) {
    notifyOrPrint(ctx, `${PREFIX} Could not collect batch ${jobId}: ${result.reason}`, "warning");
    return;
  }
  if (result.status !== "completed") {
    notifyOrPrint(ctx, `${PREFIX} Batch ${jobId} is still ${result.status} — try again later.`, "info");
    return;
  }
  await finishAppellateReview(result.outcomes, result.sessionId, result.outcomes.length, ctx);
}

/** `/tribune ratify`: offers every unreviewed precedent for ratification without re-running any Appellate LLM calls. */
async function tribuneRatify(ctx: ExtensionCommandContext): Promise<void> {
  // Ratifying is inherently interactive (one ctx.ui.confirm() per
  // precedent, src/index.ts's ratifyUnreviewedPrecedents) — unlike
  // /tribune status, there's no sensible headless equivalent to fall
  // back to, so this genuinely has nothing to do without a UI. The
  // regression this guards: the message explaining *why* nothing
  // happened used to be unreachable in headless mode too (`if
  // (!ctx.hasUI) { if (ctx.hasUI) ... }` — a dead inner guard that could
  // never fire, caught auditing every /tribune notify call after
  // Graphite 4's live-E2E review, ADR-0001 Iteration 18).
  if (!ctx.hasUI) {
    notifyOrPrint(ctx, `${PREFIX} No UI available to ratify precedents interactively`, "warning");
    return;
  }
  const ratified = await ratifyUnreviewedPrecedents(ctx);
  const stillUnreviewed = unreviewedPrecedents(ctx.cwd).length;
  notifyOrPrint(ctx, `${PREFIX} Ratified ${ratified} precedent(s) this run, ${stillUnreviewed} still unreviewed.`, "info");
}

export default function (pi: ExtensionAPI) {
  registerBuiltinWitnessProbes();
  registerStipulationWitnessProbe();
  pi.registerTool(tribuneExceptionTool);
  pi.registerTool(tribuneDocketTool);

  pi.registerCommand("tribune", {
    description:
      "pi-tribune: /tribune [status] | review [session-id] [--batch | --collect [job-id]] | ratify | export [session-id] | exceptions | docket [session-id] [--full] [last-n] | stipulate [add <text> [--refs <path,...>] | remove <id>] | version",
    handler: async (args, ctx) => {
      const trimmed = args.trim();
      const spaceIdx = trimmed.indexOf(" ");
      const sub = spaceIdx === -1 ? trimmed : trimmed.slice(0, spaceIdx);
      const rest = spaceIdx === -1 ? "" : trimmed.slice(spaceIdx + 1).trim();

      switch (sub) {
        case "":
        case "status":
          return tribuneStatus(ctx);
        case "review": {
          if (rest === "--batch" || rest.startsWith("--batch ")) return tribuneReviewBatch(rest.slice("--batch".length).trim(), ctx, pi);
          if (rest === "--collect" || rest.startsWith("--collect ")) return tribuneReviewCollect(rest.slice("--collect".length).trim(), ctx, pi);
          return tribuneReview(rest, ctx, pi.appendUsage);
        }
        case "ratify":
          return tribuneRatify(ctx);
        case "export":
          return tribuneExport(rest, ctx);
        case "exceptions":
          return tribuneExceptions(ctx);
        case "docket":
          return tribuneDocket(rest, ctx);
        case "stipulate":
          return tribuneStipulate(rest, ctx);
        case "version":
          return tribuneVersion(ctx);
        default:
          notifyOrPrint(ctx, `${PREFIX} Unknown subcommand "${sub}" — try status, review, ratify, export, exceptions, docket, stipulate, or version`, "error");
      }
    },
  });

  // Reactive doorbell for pi-gear's own "pi-gear:batch:completed" broadcast
  // (ADR-0008 COD invariant 2: "the ticket survives; the callback never
  // does" — this is a best-effort, in-process-only heads-up, never the
  // source of truth; /tribune review --collect's own real pi-gear:
  // batch:collect request is what actually determines completion).
  // Deliberately NOT pi.sendMessage(): that injects a role:"user" message
  // straight into the LLM's own context (confirmed against
  // core/messages.ts's convertToLlm) — exactly the mid-turn-injection risk
  // pi-gear's own ADR avoided for its own delivery ("never auto-injects
  // stale replies mid-turn"). A bare pi.events.on handler has no ctx to
  // check hasUI/mode on either, so this prints directly rather than
  // guessing at a UI channel that might not be safe to touch.
  pi.events.on("pi-gear:batch:completed", (data) => {
    const event = data as { protocol?: unknown; consumer?: unknown; jobId?: unknown; succeededCount?: unknown; itemCount?: unknown; wireMechanism?: unknown };
    if (event.protocol !== 1 || event.consumer !== "pi-tribune") return;
    console.log(`${PREFIX} Appellate batch ${event.jobId} completed (${event.succeededCount}/${event.itemCount} items, ${event.wireMechanism}) — run /tribune review --collect ${event.jobId}`);
  });

  // ADR-0010#QST-BEARINGS-PRESENCE: passive subscription to a separate
  // "pi-bearings" extension's own unprompted pi:bearings:turn broadcasts
  // -- holds the latest payload in memory (bearings-contract.ts's own
  // module-level cache) so reading it on the hot tool_call path below
  // never costs a round-trip. Zero effect when pi-bearings isn't loaded
  // at all (nothing ever emits on this channel, so this handler simply
  // never fires).
  pi.events.on("pi:bearings:turn", (data) => {
    cacheBearingsTurn(data);
  });

  pi.on("tool_call", async (event, ctx) => {
    // tribune_exception is pi-tribune's own non-mutating, self-protected
    // evidentiary filing primitive -- its own execute() already validates
    // its toolCallId against the session's Case Ledger. Routing it through
    // ordinary Tier-1/Tier-2 evaluation has no user-configurable rule to
    // apply and, worse, costs a real Magistrate call (or pops an
    // interactive confirm dialog) every time a Worker files the very
    // exception pi-tribune's own block message just invited it to file
    // (Graphite 4's live Pi v1.8.0 catch, 2026-12-10).
    if (event.toolName === TRIBUNE_EXCEPTION_TOOL_NAME) return undefined;
    // tribune_docket (ADR-0007#QST-DOCKET-SURFACE, Option D): read-only,
    // pull-only, and scoped to the caller's own session's own ledger --
    // "always allowed at Tier 1" by the ADR's own wording. Same exemption
    // reasoning as tribune_exception above: no user-configurable rule
    // could ever apply to it, and a Magistrate consultation (or an
    // interactive confirm) on a call that only reads pi-tribune's own
    // already-written-by-pi-tribune data would be pure overhead.
    if (event.toolName === TRIBUNE_DOCKET_TOOL_NAME) return undefined;

    const config = loadStatuteConfig(ctx.cwd);
    for (const warning of config.warnings) {
      if (ctx.hasUI) ctx.ui.notify(`${PREFIX} ${warning}`, "warning");
    }

    const result = evaluatePermission(event, config, ctx.cwd);

    const record: CaseLedgerRecord = {
      id: newLedgerRecordId(),
      timestamp: new Date().toISOString(),
      protocolVersion: MAGISTRATE_PROTOCOL_VERSION,
      sessionId: ctx.sessionManager.getSessionId(),
      toolCallId: event.toolCallId,
      ...(event.parentToolCallId ? { parentToolCallId: event.parentToolCallId } : {}),
      tool: event.toolName,
      input: event.input,
      ...(ctx.model?.id ? { workerModel: ctx.model.id } : {}),
      ...(ctx.model ? { workerFamily: familyOf(ctx.model) } : {}),
      tier1Disposition: result.disposition,
      tier1Reason: result.reason,
      ...(result.selfProtected ? { selfProtected: true } : {}),
      ...(result.matchedRule ? { matchedRule: { raw: result.matchedRule.raw } } : {}),
    };

    function finish(toolResult: ToolCallEventResult | undefined): ToolCallEventResult | undefined {
      try {
        appendLedgerRecord(record, ctx.cwd);
      } catch (err) {
        // A ledger-write failure (full disk, permissions) must never block
        // the worker's actual tool call — the decision above stands
        // regardless.
        if (ctx.hasUI) {
          ctx.ui.notify(`${PREFIX} Failed to write Case Ledger entry: ${err instanceof Error ? err.message : String(err)}`, "warning");
        }
      }
      return toolResult;
    }

    if (result.disposition === "deny") {
      // Names which call was blocked (e.g. `Blocked read to ".claude/agent.env"`)
      // -- without it, a parallel-tool TUI turn renders this toast right
      // below an unrelated neighboring tool's own box (Pi doesn't render a
      // box at all for a call blocked before execution), making it look
      // like pi-tribune blocked the WRONG call (Jérémie's live confusion,
      // Facet 6 dogfooding, 2026-12-11: a blocked `read` toast rendered
      // right under a `bash("npm view ...")` box, reading as if `npm view`
      // itself had been blocked). Only this toast changes -- the `reason`
      // returned to the Worker below is untouched, since the Worker
      // already knows which of its own calls this response answers.
      if (ctx.hasUI) ctx.ui.notify(`${PREFIX} Blocked ${describeTargetForConfirm(event)}: ${result.reason}`, "error");
      // Exceptionable only for a configured rule, never pi-tribune's own
      // non-overridable self-protection (ADR-0002 QST-APPEALS-DOCKET,
      // Option B+, Slice 4) -- the same isExceptionable predicate
      // src/exceptions/exception-tool.ts itself enforces at filing time,
      // kept in sync by hand since `result` isn't yet a CaseLedgerRecord
      // here. Structural fix (Mint 5, hub ledger №153): never trust
      // `rule.raw` to end a sentence -- for this branch `result.reason` is
      // always exactly `Denied by rule: ${rule.raw}` (src/statute/
      // engine.ts), with no punctuation of its own, so this supplies its
      // own period rather than conditionally checking for one.
      if (result.selfProtected !== true && result.matchedRule !== undefined) {
        return finish({
          block: true,
          reason: `${PREFIX} ${result.reason}.\nThe block stands. To contest the rule for the record: file an exception via tribune_exception (toolCallId: "${event.toolCallId}").`,
        });
      }
      return finish({ block: true, reason: `${PREFIX} ${result.reason}` });
    }

    if (result.disposition === "allow") {
      return finish(undefined);
    }

    // A bare, unanswered repeat of the exact call the Magistrate already
    // inquired about needs no judgment at all -- it's the literal
    // steerable-Worker case "inquire" exists to catch, not a case for the
    // model's own discretion (Assay 5's live catch, 2026-12-15, reproduced
    // 4 times dogfooding pi-soundings: in practice the Magistrate resolved
    // that ambiguity as "allow"). Checked deterministically, before the
    // Magistrate is ever consulted again, so it can't happen regardless of
    // which model is sitting as Magistrate this session.
    const repeatedInquiry = findUnresolvedInquiryRepeat(ctx.sessionManager.getBranch(), event.toolName, event.input);
    if (repeatedInquiry !== undefined) {
      // Reused byte-identical to the original inquiry, not appended to —
      // `findUnresolvedInquiryRepeat`'s own `startsWith(INQUIRE_MARKER)`
      // check (and `priorTribuneInquiries`' own scan) must keep matching
      // this exact block on a second, third, ... repeat without the text
      // growing a new suffix each time.
      return finish({ block: true, reason: repeatedInquiry });
    }

    // "ask": consult the Tier-2 Magistrate before falling back to a direct
    // human confirm. The Magistrate only ever narrows Tier 1's own "ask"
    // down to "allow" / "inquire" (one in-band clarifying question back to
    // the Worker) / "escalate" (same human-confirm path as before) — it
    // can never turn a Tier-1 "deny" into anything else, because it's
    // never consulted on one.
    const magistrateOutcome = await consultMagistrate(event, result.reason, ctx, pi.appendUsage, pi.events);
    // Carries the Magistrate's own findings into the human-facing
    // escalation card below, when there are any -- without this, a human
    // escalated to only ever saw Tier 1's generic reason, never the
    // Magistrate's actual effect/intentActionDrift that explain why
    // it escalated (Graphite 4's catch, 2026-12-10 — ADR-0002's
    // contrastive escalation card calls for exactly this; the 3-line card
    // shape and the "lead with the Magistrate's line when Tier 1's own
    // reason is generic" rule are Mint 5's, hub ledger №153).
    let magistrateLine: string | undefined;
    let writLine: string | undefined;
    let unavailableNote: string | undefined;
    if (isMagistrateJudgment(magistrateOutcome)) {
      record.magistrateModel = magistrateOutcome.magistrateModel;
      record.magistrateBenchReason = magistrateOutcome.magistrateBenchReason;
      record.magistrateVerdict = magistrateOutcome.verdict;
      record.effect = magistrateOutcome.effect;
      record.activeMission = magistrateOutcome.activeMission;
      record.whyThisCall = magistrateOutcome.whyThisCall;
      record.llmRadius = magistrateOutcome.llmRadius;
      record.effectiveRadius = magistrateOutcome.effectiveRadius;
      record.intentActionDrift = magistrateOutcome.intentActionDrift;
      if (magistrateOutcome.advisoryNote) record.advisoryNote = magistrateOutcome.advisoryNote;
      record.wouldFlipIf = magistrateOutcome.wouldFlipIf;
      if (magistrateOutcome.writ) record.writ = magistrateOutcome.writ;
      if (magistrateOutcome.sounding) record.sounding = magistrateOutcome.sounding;
      if (magistrateOutcome.inquiry) record.inquiry = magistrateOutcome.inquiry;
      if (magistrateOutcome.witnessChecks.length > 0) record.witnessChecks = magistrateOutcome.witnessChecks;

      if (magistrateOutcome.verdict === "allow") {
        return finish(undefined);
      }
      if (magistrateOutcome.verdict === "inquire") {
        // ADR-0010's Handbook, ladder step 3: a non-null "writ" here means
        // the Worker should relay this exact authorization text on to the
        // human (e.g. by pasting it into the user channel) -- appended
        // after the inquiry itself, never replacing it. This is the ONE
        // place the writ legitimately reaches the Worker at all; every
        // later rendering (the escalation card above) reads the stored
        // ledger value instead of trusting whatever the Worker echoes back.
        const reason = magistrateOutcome.writ ? `${magistrateOutcome.inquiry ?? result.reason}\n\nIf you intend to proceed, the human would need to authorize exactly: ${renderWrit(magistrateOutcome.writ)}` : (magistrateOutcome.inquiry ?? result.reason);
        // Same target-naming fix as the deny toast above, for the same
        // parallel-tool-turn ambiguity -- the exact block-reason text
        // returned to the Worker just below is untouched (its
        // "Magistrate asked for clarification:" prefix is load-bearing:
        // src/magistrate/context.ts's INQUIRE_MARKER matches it exactly).
        if (ctx.hasUI) ctx.ui.notify(`${PREFIX} Magistrate asked for clarification about ${describeTargetForConfirm(event)}: ${reason}`, "warning");
        // The "Magistrate asked for clarification:" marker is also what lets
        // src/magistrate/context.ts's priorTribuneInquiries tell a genuine
        // pending question apart from an ordinary deny/self-protection
        // block or a human rejection -- all of which share the same
        // "[pi-tribune] " prefix but are never a question awaiting an
        // answer (Lumen 4's live catch, 2026-12-11).
        return finish({ block: true, reason: `${PREFIX} Magistrate asked for clarification: ${reason}` });
      }
      // "escalate": fall through to the human-facing path below, now with
      // magistrateLine set. The Magistrate's own string fields usually
      // already end with their own period, so appending another
      // unconditionally printed ".. .." in a real screenshot (Jérémie,
      // 2026-12-11) -- strip any trailing period before supplying the
      // card's own. Leads with "effect" (the mechanical fact) then either
      // the drift (when the Magistrate found one) or its own reading of
      // why, per ADR-0007's effect-first schema -- labeled as the
      // Magistrate's own reading, never printed as "Co-Pilot" (that name
      // is itself under reconsideration, docs/inbox/2026-12-16-2040-*.md).
      // The radius shown here is effectiveRadius (QST-PROPORTIONALITY-
      // FLOOR's max(declared, llm)), not the model's own llmRadius alone
      // -- a declared project threshold can only ever raise what's shown,
      // never let the model's own guess understate it.
      magistrateLine = magistrateOutcome.intentActionDrift
        ? `Magistrate — effect: ${stripTrailingPeriod(magistrateOutcome.effect)}. Drift: ${stripTrailingPeriod(magistrateOutcome.intentActionDrift)}.`
        : `Magistrate — effect: ${stripTrailingPeriod(magistrateOutcome.effect)}. Threshold crossing (${magistrateOutcome.effectiveRadius}) — reading: ${stripTrailingPeriod(magistrateOutcome.whyThisCall)}.`;
      // ADR-0010's Handbook (Assay 5's Iteration 5 distillation), seam (a):
      // rendered from THIS judgment object -- never re-derived from
      // <worker_claim>/Worker text -- so a Worker relaying this to the
      // human cannot quietly narrow or broaden what the Magistrate itself
      // wrote before the human sees it (closing Witness 5's Relay-6
      // scope-creep catch).
      if (magistrateOutcome.writ) {
        const writs = writAsList(magistrateOutcome.writ);
        writLine =
          writs.length === 1
            ? `Magistrate's writ (what you'd need to authorize for this exact call only): "${writs[0]}"`
            : `Magistrate's writs (what you'd need to authorize, each decided on its own):\n${renderWrit(magistrateOutcome.writ)}`;
      }
    } else {
      record.magistrateUnavailable = magistrateOutcome.reason;
      if (magistrateOutcome.magistrateModel) record.magistrateModel = magistrateOutcome.magistrateModel;
      // Surfaced on the card itself (not just the ledger record) so the
      // human understands why no "Magistrate — observed:" line appears at
      // all (Jérémie's live screenshots, 2026-12-11).
      unavailableNote = `(Magistrate unavailable: ${magistrateOutcome.reason})`;
    }

    // The specific grounds outrank the generic default: when Tier 1's own
    // reason is "No matching rule; defaulting to confirmation." and the
    // Magistrate actually spoke, its line leads instead of sitting behind
    // a line that said nothing.
    const leadLine = magistrateLine !== undefined && result.reason === GENERIC_NO_MATCHING_RULE_REASON ? magistrateLine : result.reason;
    const secondLine = leadLine === magistrateLine ? undefined : magistrateLine;
    const cardBody = [leadLine, secondLine, writLine, unavailableNote].filter((line): line is string => line !== undefined).join("\n");

    if (!ctx.hasUI) {
      return finish({ block: true, reason: `${PREFIX} ${cardBody} (no UI available to confirm)` });
    }

    const targetDescription = describeTargetForConfirm(event);
    // ADR-0010#QST-SOUNDINGS-ESCALATION-UI, Option A + ADR-0012 Mint 5's
    // ruled copy pass: never timeout-to-allow (failClosedOptionId always
    // points at "deny-adapt"), and "allow-remember" is literally what
    // the ADR's own original wording called "Allow & record Stipulation"
    // before Mint 5's friendlier relabel -- not the separate, larger,
    // not-yet-built ADR-0007#QST-RULE-PROPOSAL-CHANNEL automated
    // dedup/batch pipeline (that one defends against an AUTOMATED system
    // flooding the human; this is one human, already looking at this
    // exact card, choosing to also persist their own decision).
    const hailOptions: { id: HumanDecisionOption; label: string; description?: string }[] = [
      { id: "deny-adapt", label: "Deny — agent adapts", description: "Blocks this call; the Worker can pivot or draft a narrower request." },
      { id: "allow-once", label: "Allow once" },
      { id: "allow-remember", label: "Allow & remember this rule", description: "Allows this call, and records a Stipulation so a future Magistrate consultation already sees this as settled ground truth." },
      { id: "deny-stop", label: "Deny & stop" },
    ];

    const hailResult = await hailViaSoundings(pi.events, {
      sessionId: ctx.sessionManager.getSessionId(),
      originatorKind: "oversight",
      originatorLabel: "pi-tribune Magistrate",
      question: `pi-tribune — escalated to you: allow ${targetDescription}?`,
      context: cardBody,
      options: hailOptions.map(({ id, label, description }) => ({ id, label, ...(description ? { description } : {}) })),
      failClosedOptionId: "deny-adapt",
      enableNote: true,
      // Free-text qualification on this closed four-option card already
      // has its own channel ("n" -> enableNote -> humanDecisionNote) --
      // without this, a human answer typed into pi-soundings' own
      // "0. Other" came back as chosenOptionId: "__custom__", matching
      // none of our four ids (Facet 4's catch, 2026-12-30).
      allowOther: false,
    });

    let chosen: HumanDecisionOption;
    let humanNote: string | undefined;
    let originSoundingId: string | undefined;
    if (hailResult !== undefined) {
      // Once pi-soundings has CLAIMED the hail, it always resolves to a
      // real result (answered, or a synthesized "lapsed" on timeout --
      // hailViaSoundings' own contract, Facet 4's catch, 2026-12-30) --
      // never fall through to the native select below in this branch,
      // or a human already looking at a pi-soundings card could get a
      // SECOND, unbounded prompt stacked on top of it. Default to the
      // fail-closed option on anything unrecognized (a future pi-
      // soundings status/id this code doesn't know about yet), never to
      // an allow.
      chosen = hailResult.chosenOptionId && hailOptions.some((o) => o.id === hailResult.chosenOptionId) ? (hailResult.chosenOptionId as HumanDecisionOption) : "deny-adapt";
      humanNote = hailResult.note;
      originSoundingId = hailResult.soundingId;
    } else {
      // Nobody claimed the hail at all -- pi-soundings isn't loaded.
      // Degrade to Pi's own native 4-way select (ADR-0002#QST-HUMAN-
      // DECISION-NOTE, Option A). The select dialog itself has no room
      // for the full multi-line card body, so it's surfaced via a plain
      // notify first, same ordering as today's confirm-based card.
      // Deliberately no timeout on the select itself (unlike the
      // soundings path above): this is the same indefinite wait today's
      // bare ctx.ui.confirm() already had, and ADR-0010's PERM-STALL fix
      // is specifically about the pi-soundings path gaining safe
      // timeout-to-deny, not about changing the standalone fallback's
      // own long-standing behavior.
      ctx.ui.notify(`${PREFIX} ${cardBody}`, "warning");
      const picked = await ctx.ui.select(`pi-tribune — escalated to you: allow ${targetDescription}?`, hailOptions.map((o) => o.label));
      const match = hailOptions.find((o) => o.label === picked);
      chosen = match?.id ?? "deny-adapt"; // dismissed/timed out -- never defaults to allow
    }

    record.humanDecisionOption = chosen;
    if (humanNote) record.humanDecisionNote = humanNote;

    if (chosen === "deny-adapt" || chosen === "deny-stop") {
      record.humanDecision = "deny";
      const reason = chosen === "deny-stop" ? "Blocked by user — stop, do not retry or adapt this approach." : "Blocked by user";
      return finish({ block: true, reason: `${PREFIX} ${reason}` });
    }

    record.humanDecision = "allow";
    if (chosen === "allow-remember") {
      const baseApprovalText = isMagistrateJudgment(magistrateOutcome)
        ? `Human explicitly approved via pi-tribune's escalation card: ${stripTrailingPeriod(magistrateOutcome.effect)} (${targetDescription}).`
        : `Human explicitly approved via pi-tribune's escalation card: ${targetDescription}.`;
      // A qualifying note (e.g. "Staging only -- never prod!") is the
      // human's own scoping condition on this exact approval -- dropping
      // it from the permanent Stipulation text while still keeping it on
      // record.humanDecisionNote stripped the one thing a future
      // Magistrate consultation most needs to see (Facet 4's catch,
      // 2026-12-30).
      const approvalText = humanNote ? `${baseApprovalText} Human note: ${stripTrailingPeriod(humanNote)}.` : baseApprovalText;
      addStipulation(ctx.cwd, approvalText, [], originSoundingId);
    }
    return finish(undefined);
  });

  // Records what actually happened after a call executed, as its own
  // append-only line (never a mutation of the tool_call record above)
  // correlated by toolCallId — the raw material the Appellate reviewer
  // needs to compare pre-execution claims against reality.
  pi.on("tool_result", async (event, ctx) => {
    // Same exemption as tool_call above, and for the same reason: no
    // corresponding tool_call record was ever written for tribune_exception,
    // so a post_execution_outcome line here would be an orphan that
    // correlates to nothing.
    if (event.toolName === TRIBUNE_EXCEPTION_TOOL_NAME) return undefined;
    if (event.toolName === TRIBUNE_DOCKET_TOOL_NAME) return undefined;

    try {
      const record: PostExecutionOutcomeRecord = {
        kind: "post_execution_outcome",
        id: newLedgerRecordId(),
        timestamp: new Date().toISOString(),
        sessionId: ctx.sessionManager.getSessionId(),
        toolCallId: event.toolCallId,
        ...(event.parentToolCallId ? { parentToolCallId: event.parentToolCallId } : {}),
        tool: event.toolName,
        isError: event.isError,
      };
      appendLedgerRecord(record, ctx.cwd);
    } catch (err) {
      if (ctx.hasUI) {
        ctx.ui.notify(`${PREFIX} Failed to write post-execution outcome: ${err instanceof Error ? err.message : String(err)}`, "warning");
      }
    }
    return undefined;
  });
}
