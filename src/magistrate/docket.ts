/**
 * The Magistrate's own rolling view of its prior rulings THIS session
 * (ADR-0007 QST-ROLLING-DOCKET, Option B — "show the thread, not the
 * suspicions or the scores"):
 *   - The ambient window (`buildRollingDocketText`) carries only
 *     `[#n · tool · effect · whyThisCall]` — explicitly NO advisory
 *     notes, NO drift text, NO verdicts. Those are exactly the
 *     fixation/momentum-anchor mechanisms the self-sustaining-inquiry
 *     trap already proved dangerous (`priorTribuneInquiries`,
 *     `src/magistrate/context.ts`): continuity of INTENT is welcome,
 *     continuity of the judge's own past SUSPICIONS is not.
 *   - The on-demand "SCIF" probes (`docket_case_get`/`docket_case_search`,
 *     Jérémie's own ANS: "a peek, volatile context inference call... we
 *     don't think there's ever a reason to hide things") give the
 *     Magistrate deliberate, full access to any one past case's complete
 *     record when it actively chooses to look — the same
 *     ambient-window-restricted / on-demand-full split already proven by
 *     `user_turn_get`/`user_turn_search` (ADR-0002 Iteration 20).
 *
 * Reads this session's own Case Ledger file directly. `src/index.ts`'s
 * `finish()` writes that file synchronously (`fs.appendFileSync`, never
 * batched or deferred) before the `tool_call` hook returns, so every
 * prior call's record is already on disk by the time this session's next
 * call consults the Magistrate again.
 */
import { ledgerFilePath } from "../ledger/paths.ts";
import { readLedgerFile } from "../ledger/reader.ts";
import { isPostExecutionOutcomeRecord } from "../ledger/types.ts";

/** Ambient window default (`rollingDocketWindow` in `.pi/tribune.json`) — `0` degrades cleanly to QST-ROLLING-DOCKET's Option C (stateless). */
export const DEFAULT_ROLLING_DOCKET_WINDOW = 8;

export const DOCKET_CASE_GET_PROBE = "docket_case_get";
export const DOCKET_CASE_SEARCH_PROBE = "docket_case_search";

const DEFAULT_DOCKET_SEARCH_LIMIT = 5;
const MAX_DOCKET_SEARCH_LIMIT = 8;

/**
 * One Co-Pilot-evaluated case this session has already produced, numbered
 * 1-indexed from this session's own first such case. `writ` is the one
 * deliberate exception to this module's own "no verdicts/drift/advisories"
 * design (ADR-0010's Handbook, Assay 5's Iteration 5 seam (b)): a
 * previously-issued Falsification Writ isn't a suspicion to avoid
 * anchoring on, it's an authorization the Magistrate itself already wrote
 * down — `docket_case_get` surfaces it specifically so a later consultation
 * can check a human's pasted grant against what was actually asked for,
 * rather than trusting a Worker's own retelling of it.
 */
export interface DocketCase {
  caseNumber: number;
  tool: string;
  effect: string;
  whyThisCall: string;
  activeMission: string;
  writ?: string | string[];
  /**
   * The same deliberate exception as `writ` above, for the same reason:
   * a sounding the Magistrate itself filed isn't a suspicion to avoid
   * anchoring on, it's a question THEY themselves already asked --
   * surfaced in `buildRollingDocketText` below so "you have not asked
   * it before this session" (`SYSTEM_PROMPT`'s own sounding-filing
   * condition) is actually checkable, not a stateless judge being told
   * to observe an invariant it had zero channel to see (Facet 4's live
   * catch, 2026-12-30).
   */
  sounding?: { question: string; options: string[] };
}

/**
 * Every Co-Pilot-evaluated case in this session's own ledger file, oldest
 * first. A record from before this schema existed (no `effect`/
 * `whyThisCall`), a `post_execution_outcome` line, or a consultation the
 * Magistrate never actually rendered a judgment for (unavailable) all
 * have nothing to show here, so they're silently excluded rather than
 * surfaced as blanks. Never throws: a session with no ledger file yet
 * (its very first call) just has no docket.
 */
export function readDocketCases(cwd: string, sessionId: string): DocketCase[] {
  let records: ReturnType<typeof readLedgerFile>;
  try {
    records = readLedgerFile(ledgerFilePath(cwd, sessionId));
  } catch {
    return [];
  }
  const cases: DocketCase[] = [];
  for (const record of records) {
    if (isPostExecutionOutcomeRecord(record)) continue;
    if (typeof record.effect !== "string" || typeof record.whyThisCall !== "string" || typeof record.activeMission !== "string") continue;
    cases.push({
      caseNumber: cases.length + 1,
      tool: record.tool,
      effect: record.effect,
      whyThisCall: record.whyThisCall,
      activeMission: record.activeMission,
      ...(record.writ !== undefined ? { writ: record.writ } : {}),
      ...(record.sounding !== undefined ? { sounding: record.sounding } : {}),
    });
  }
  return cases;
}

/**
 * The ambient `<rolling_docket>` block text, or `undefined` when there's
 * nothing to show (no prior cases, or `window <= 0` — QST-ROLLING-DOCKET
 * Option C, fully stateless).
 */
export function buildRollingDocketText(cases: DocketCase[], window: number): string | undefined {
  if (window <= 0 || cases.length === 0) return undefined;
  const shown = cases.slice(-window);
  const lines = shown.map((c) => {
    const base = `[#${c.caseNumber} · ${c.tool} · ${c.effect} · ${c.whyThisCall}]`;
    return c.sounding ? `${base} [sounding filed: "${c.sounding.question}"]` : base;
  });
  const previousMission = shown[shown.length - 1]?.activeMission;
  const header = previousMission ? [`Previous reading of the mission: ${previousMission}`] : [];
  return [...header, ...lines].join("\n");
}

/** `docket_case_get({ caseNumber })` — the one case with that number, or an empty array if none exists. */
export function getDocketCase(cases: DocketCase[], caseNumber: number): DocketCase[] {
  return cases.filter((c) => c.caseNumber === caseNumber);
}

/** `docket_case_search({ query, limit? })` — case-insensitive substring search across every case's `effect`/`whyThisCall`, not just the ambient window. */
export function searchDocketCases(cases: DocketCase[], query: string, limit = DEFAULT_DOCKET_SEARCH_LIMIT): DocketCase[] {
  const needle = query.toLowerCase();
  const cap = Math.max(1, Math.min(MAX_DOCKET_SEARCH_LIMIT, Math.trunc(limit)));
  return cases.filter((c) => c.effect.toLowerCase().includes(needle) || c.whyThisCall.toLowerCase().includes(needle)).slice(0, cap);
}
