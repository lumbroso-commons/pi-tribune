/**
 * `pi-tribune`'s own pinned batch manifest (`pi-gear` ADR-0008 `COD`
 * invariant 4, "jurisdiction-clean self-protection"): `pi-tribune`
 * persists `{ jobId, sessionId, cwd, appellateModel, submittedAt }`
 * under its own already-sacrosanct `tribuneDir()` tree so a later
 * `/tribune review --collect` — possibly in a brand-new Pi process,
 * hours later — knows which Appellate model actually produced the
 * batch (so `sameFamilyWarning` can't drift if `.pi/tribune.json`
 * changes in between) without needing to know anything about
 * `pi-gear`'s own `gear-jobs/` directory at all.
 */

export interface BatchManifest {
  /** `pi-gear`'s own durable primary key for this job. */
  jobId: string;
  providerJobId: string;
  sessionId: string;
  cwd: string;
  /** `<provider>/<model-id>`, pinned at submit time — never re-read from live config at collect time. */
  appellateModel: string;
  wireMechanism: "batch" | "deferred";
  itemCount: number;
  estimatedColdCostUsd?: number;
  submittedAt: number;
  /** Set once `/tribune review --collect` has successfully scored this job's results. */
  collectedAt?: number;
}
