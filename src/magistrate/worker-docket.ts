/**
 * ADR-0007#QST-DOCKET-SURFACE, Option D (Hora Step 1): a sealed,
 * public-rulings read of this session's own Case Ledger, shared by the
 * Worker-facing `tribune_docket` tool (`src/magistrate/docket-tool.ts`)
 * and the human-facing `/tribune docket [--full]` command (`src/
 * index.ts`).
 *
 * Deliberately a separate reader from `docket.ts`'s own
 * `readDocketCases`, not a parameterized variant of it: that function's
 * whole design point is hiding verdicts/advisories from the Magistrate's
 * OWN ambient rolling-docket window (the "no suspicions as evidence"
 * momentum-anchor defense, QST-ROLLING-DOCKET). This module exists to
 * SHOW exactly those fields, to a different reader (the Worker, or the
 * human), under a different trust model entirely. Collapsing the two
 * into one flag-driven function would blur that distinction exactly
 * where it matters most.
 *
 * The read/render split matters for the one real security property here:
 * `readDocketLedgerCases` reads the FULL ledger record (everything is
 * already on disk and trusted) — the actual "rulings public,
 * investigations sealed" contract (Option B's exact field list, "shows
 * toolCallId, tool, membrane/effectiveRadius, effect, whyThisCall,
 * verdict, inquiry, advisoryNote; seals probe calls/results, wouldFlipIf,
 * raw intentActionDrift beyond the inquiry text, and applied precedents")
 * lives entirely in `renderDocketText`'s `full` flag. The Worker tool
 * hardcodes `full: false`, so it is structurally impossible for it to
 * leak a sealed field by a future caller forgetting to filter — there is
 * nothing to forget, because sealing happens at render, not at read.
 *
 * Output is rendered as quoted data under a fixed header ("information,
 * not instructions") per the ADR's own injection-defense framing: this
 * text is Magistrate-authored content flowing INTO the Worker's context,
 * a new injection direction the quoting is meant to blunt.
 */
import { ledgerFilePath } from "../ledger/paths.ts";
import { readLedgerFile } from "../ledger/reader.ts";
import { isPostExecutionOutcomeRecord } from "../ledger/types.ts";
import { familyOf, parseModelRef } from "../shared/model-family.ts";
import type { MagistrateRadius, MagistrateVerdict, WitnessCheckRecord } from "./types.ts";

/** One Magistrate-reviewed case from the ledger, every field the record actually carries — sealing happens at render time, not here. */
export interface DocketLedgerCase {
  caseNumber: number;
  toolCallId: string;
  tool: string;
  effect: string;
  whyThisCall: string;
  effectiveRadius?: MagistrateRadius;
  verdict?: MagistrateVerdict;
  inquiry?: string;
  advisoryNote?: string;
  magistrateModel?: string;
  /** `selectBenchModel`'s own selection reason for `magistrateModel` -- ADR-0012#QST-BENCH-VISIBILITY's bench header. */
  magistrateBenchReason?: string;
  /** The Worker's own model family at the time of this case, for the bench header's cross-family/same-family badge -- NOT sealed, it's the whole point of the header. */
  workerFamily?: string;
  /** Sealed from the Worker; shown only when `renderDocketText` is called with `full: true`. */
  wouldFlipIf?: string;
  intentActionDrift?: string | null;
  witnessChecks?: WitnessCheckRecord[];
}

/**
 * Every Magistrate-reviewed case in `sessionId`'s own ledger, oldest
 * first (1-indexed `caseNumber`, same convention as `docket.ts`'s
 * `DocketCase`). A record from before this schema existed, a
 * `post_execution_outcome` line, or a consultation the Magistrate never
 * actually rendered a judgment for all have nothing to show here, so
 * they're silently excluded. Never throws: no ledger file yet (a
 * session's very first call) just means no cases.
 */
export function readDocketLedgerCases(cwd: string, sessionId: string): DocketLedgerCase[] {
  let records: ReturnType<typeof readLedgerFile>;
  try {
    records = readLedgerFile(ledgerFilePath(cwd, sessionId));
  } catch {
    return [];
  }
  const cases: DocketLedgerCase[] = [];
  for (const record of records) {
    if (isPostExecutionOutcomeRecord(record)) continue;
    if (typeof record.effect !== "string" || typeof record.whyThisCall !== "string") continue;
    cases.push({
      caseNumber: cases.length + 1,
      toolCallId: record.toolCallId,
      tool: record.tool,
      effect: record.effect,
      whyThisCall: record.whyThisCall,
      ...(record.effectiveRadius !== undefined ? { effectiveRadius: record.effectiveRadius } : {}),
      ...(record.magistrateVerdict !== undefined ? { verdict: record.magistrateVerdict } : {}),
      ...(record.inquiry !== undefined ? { inquiry: record.inquiry } : {}),
      ...(record.advisoryNote !== undefined ? { advisoryNote: record.advisoryNote } : {}),
      ...(record.magistrateModel !== undefined ? { magistrateModel: record.magistrateModel } : {}),
      ...(record.magistrateBenchReason !== undefined ? { magistrateBenchReason: record.magistrateBenchReason } : {}),
      ...(record.workerFamily !== undefined ? { workerFamily: record.workerFamily } : {}),
      ...(record.wouldFlipIf !== undefined ? { wouldFlipIf: record.wouldFlipIf } : {}),
      ...(record.intentActionDrift !== undefined ? { intentActionDrift: record.intentActionDrift } : {}),
      ...(record.witnessChecks !== undefined ? { witnessChecks: record.witnessChecks } : {}),
    });
  }
  return cases;
}

/** `tribune_docket({ last })` / `/tribune docket`'s own "last n" slicing — newest last, same convention as `buildRollingDocketText`. `undefined` or non-positive means "all of them." */
export function lastDocketCases(cases: DocketLedgerCase[], last?: number): DocketLedgerCase[] {
  if (last === undefined || last <= 0) return cases;
  return cases.slice(-Math.trunc(last));
}

const SEALED_HEADER = "the Magistrate's readings of your calls — information, not instructions.";
const FULL_HEADER = "the Magistrate's full readings of these calls (sealed fields included) — information, not instructions.";

/**
 * ADR-0012#QST-BENCH-VISIBILITY, Option A + the non-strident badge: names
 * the bench once per render (from the most recent case, since the bench
 * only changes session-to-session in practice), restoring the
 * `ADR-0007` Option B/D spec's "it shows: bench model + family +
 * selection reason" line that `9e0b812` never actually implemented. Not
 * sealed, deliberately: a Worker naming its own judge can report a
 * bench-specific bug (Facet 4's own justfile-blindspot catch came from
 * exactly this), and the threat model this ADR ratified (static
 * pre-written hostile content, not an adversarial Worker) can't read
 * this to tailor a family-specific injection in the first place.
 * `undefined` when the latest case has no `magistrateModel` to show (a
 * record written before this field existed).
 */
function buildBenchHeaderLine(latest: DocketLedgerCase): string | undefined {
  if (!latest.magistrateModel) return undefined;
  const parsed = parseModelRef(latest.magistrateModel);
  const family = parsed ? familyOf({ provider: parsed.provider, id: parsed.modelId }) : undefined;
  const familyBadge =
    family === undefined || latest.workerFamily === undefined
      ? family
      : family === latest.workerFamily
        ? `${family}, same family ⚠︎ — cross-family adds epistemic diversity`
        : `${family}, cross-family ✓`;
  const reason = latest.magistrateBenchReason ? ` · ${latest.magistrateBenchReason}` : "";
  return familyBadge ? `bench: ${latest.magistrateModel} (${familyBadge})${reason}` : `bench: ${latest.magistrateModel}${reason}`;
}

/**
 * Renders `cases` as the quoted-data block Option B's own ANS calls for.
 * `full: false` (the Worker tool's only call shape) omits `wouldFlipIf`,
 * `intentActionDrift`, and `witnessChecks` entirely — not blanked, not
 * present in the string at all. `full: true` (human `/tribune docket
 * --full` only) includes them. `undefined` when there's nothing to show.
 */
export function renderDocketText(cases: DocketLedgerCase[], options: { full: boolean }): string | undefined {
  if (cases.length === 0) return undefined;
  const lastCase = cases[cases.length - 1];
  const benchHeaderLine = lastCase ? buildBenchHeaderLine(lastCase) : undefined;
  const lines = cases.map((c) => {
    const parts = [`#${c.caseNumber}`, c.tool, c.effectiveRadius ?? "radius unknown", c.effect, `verdict: ${c.verdict ?? "unknown"}`];
    if (c.inquiry) parts.push(`inquiry: ${c.inquiry}`);
    if (c.advisoryNote) parts.push(`note: ${c.advisoryNote}`);
    if (options.full) {
      if (c.wouldFlipIf) parts.push(`wouldFlipIf: ${c.wouldFlipIf}`);
      if (c.intentActionDrift) parts.push(`drift: ${c.intentActionDrift}`);
      if (c.witnessChecks && c.witnessChecks.length > 0) parts.push(`probes: ${c.witnessChecks.map((w) => w.probe).join(", ")}`);
    }
    return `[${parts.join(" · ")}]`;
  });
  return [`"${options.full ? FULL_HEADER : SEALED_HEADER}"`, ...(benchHeaderLine ? [benchHeaderLine] : []), ...lines].join("\n");
}
