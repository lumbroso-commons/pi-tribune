/**
 * Precedent persistence and the asymmetric ratification rule (ADR-0002
 * `QST-APPELLATE-CADENCE`, Option B, ANS: "especially if human reviewing
 * can happen in batch"):
 *
 *   - A "tightening" proposal (a sharper question the Magistrate should
 *     have asked) auto-applies immediately — `active: true` the moment
 *     it's written — UNLESS `UNRATIFIED_TIGHTENING_CAP` currently-active,
 *     not-yet-`ratified` tightenings already exist, in which case it
 *     queues as `active: false` instead, exactly like a loosening.
 *   - A "loosening" proposal (relaxing an existing caution) always
 *     queues as `active: false` and needs an explicit human approval
 *     before it ever reaches the Magistrate's prompt.
 *
 * The cap's own interpretive call (TD-0010's own flagged gap, closed
 * here): ADR-0002's Recommendation only specifies the *contingency* —
 * "cap active unratified tightenings at K=5 rules and flip excess
 * proposals to [human-ratified] A" — without saying what "ratified"
 * means for a tightening that auto-applied without anyone looking.
 * Chosen reading: a tightening counts against the cap for as long as it
 * is both `active` AND unreviewed; a human ratifying an already-active
 * tightening (reviewing the backlog, not approving a pending one) clears
 * its slot the same way rejecting or approving a pending proposal does.
 * This keeps the asymmetry's whole point intact — a tightening never
 * waits on a human to take effect — while still bounding how much
 * unreviewed influence can accumulate before a human has to look.
 *
 * Read failures (missing file, corrupt JSON) degrade to an empty
 * precedent list rather than throwing: a project with no precedents yet
 * is a normal, safe state, and a Magistrate consultation should never
 * fail *because* its optional case-law couldn't be read. Write failures
 * (a full disk, permissions) are NOT swallowed here, same discipline as
 * `src/ledger/writer.ts` — the caller (`src/index.ts`) decides how to
 * degrade, since silently losing a ratification decision is not the
 * same kind of harmless gap as a missing read.
 */
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import type { PrecedentProposal } from "../appellate/types.ts";
import { precedentsFilePath } from "./paths.ts";
import type { Precedent, PrecedentsFile } from "./types.ts";

export const UNRATIFIED_TIGHTENING_CAP = 5;

export function newPrecedentId(): string {
  return `tribune-${crypto.randomBytes(4).toString("hex")}`;
}

export function loadPrecedents(cwd: string): Precedent[] {
  const filePath = precedentsFilePath(cwd);
  if (!fs.existsSync(filePath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf-8")) as PrecedentsFile;
    return Array.isArray(parsed.precedents) ? parsed.precedents : [];
  } catch {
    return [];
  }
}

function savePrecedents(cwd: string, precedents: Precedent[]): void {
  const filePath = precedentsFilePath(cwd);
  fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
  const payload: PrecedentsFile = { precedents };
  fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), { encoding: "utf-8", mode: 0o600 });
  fs.chmodSync(filePath, 0o600); // same belt-and-suspenders as the ledger writer: mode only applies on initial creation.
}

/** Every currently-active precedent — what actually reaches the Magistrate's prompt right now. */
export function activePrecedents(cwd: string): Precedent[] {
  return loadPrecedents(cwd).filter((p) => p.active);
}

/** Every precedent still awaiting a human's first look (not yet active, not yet rejected). */
export function pendingPrecedents(cwd: string): Precedent[] {
  return loadPrecedents(cwd).filter((p) => !p.active && p.rejectedAt === undefined);
}

/**
 * Every precedent a human has never actually looked at — `pendingPrecedents`
 * above, PLUS an auto-applied tightening (`active: true, ratified` absent)
 * nobody has ratified yet. Graphite 4's cross-family catch on `c4ddd00`
 * (ADR-0001 Iteration 14): the ratification UI previously looped
 * `pendingPrecedents` only, which by definition excludes every
 * already-`active` tightening — so once `UNRATIFIED_TIGHTENING_CAP`
 * auto-applied tightenings existed, their cap slots stayed permanently
 * full with no command able to review or free them; `proposePrecedent`'s
 * own cap check (`p.active && !p.ratified`) was correct, but nothing ever
 * surfaced those entries to a human to act on. This is the function the
 * ratification UI should loop instead.
 */
export function unreviewedPrecedents(cwd: string): Precedent[] {
  return loadPrecedents(cwd).filter((p) => !p.ratified && p.rejectedAt === undefined);
}

/**
 * Appends one newly-proposed precedent, applying the asymmetric
 * tightening/loosening rule above. Returns the stored entry (so the
 * caller can report whether it auto-applied or queued).
 */
export function proposePrecedent(cwd: string, proposal: PrecedentProposal, source: { sessionId: string; toolCallId: string }): Precedent {
  const precedents = loadPrecedents(cwd);
  const unratifiedTighteningCount = precedents.filter((p) => p.type === "tightening" && p.active && !p.ratified).length;
  const autoApply = proposal.type === "tightening" && unratifiedTighteningCount < UNRATIFIED_TIGHTENING_CAP;
  const entry: Precedent = {
    id: newPrecedentId(),
    type: proposal.type,
    question: proposal.question,
    rationale: proposal.rationale,
    proposedAt: new Date().toISOString(),
    sourceSessionId: source.sessionId,
    sourceToolCallId: source.toolCallId,
    active: autoApply,
  };
  precedents.push(entry);
  savePrecedents(cwd, precedents);
  return entry;
}

/** Approves or rejects a precedent by id — ratifying an already-active tightening (clearing its cap slot) or a still-pending proposal (activating it) alike. Returns `undefined` if no precedent with that id exists. */
export function ratifyPrecedent(cwd: string, id: string, decision: "approve" | "reject"): Precedent | undefined {
  const precedents = loadPrecedents(cwd);
  const entry = precedents.find((p) => p.id === id);
  if (!entry) return undefined;
  if (decision === "approve") {
    entry.active = true;
    entry.ratified = true;
  } else {
    entry.active = false;
    entry.rejectedAt = new Date().toISOString();
  }
  savePrecedents(cwd, precedents);
  return entry;
}
