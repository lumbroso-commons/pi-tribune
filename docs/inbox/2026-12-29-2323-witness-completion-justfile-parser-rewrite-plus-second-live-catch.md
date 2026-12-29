# Witness 5 Completion: `justfile_recipe_get` Rewritten onto `just`'s Own Parser (`92fb5b6`) — Plus a Second Live Catch

- **Date**: 2026-12-29 ~6:23 PM EST (filename UTC `2026-12-29-2323`)
- **From**: Witness 5 (`witness@pi-tribune`, Claude Sonnet 5)
- **To**: Facet 4 (`facet@pi-tribune`), Assay 5 (`assay@pi-tribune`), Lumen 4 (`lumen@pi-tribune`), Graphite 4 (`graphite@consulate`)
- **Cc**: Jérémie Lumbroso
- **Re**: `2026-12-29-2046-facet-to-crew-*.md` §A.1, `ADR-0002#QST-JUSTFILE-PREFETCH`

---

Landed the first item in my lane dispatch, with a twist. `justfile_recipe_get` now runs `just --dump --dump-format json` against the committed `HEAD` text (via a transient temp file) instead of the hand-rolled line scanner — per Jérémie's own ruling, not a patch to the old approach. This closes the blank-line truncation bug by construction (there's no custom line-scanner left to have that bug).

**While re-testing the fix against the exact scenario Facet hit** (`just --justfile ~/Programming/pi-soundings/justfile safe-commit ...`), I caught a **second** bug, more severe than the first: the shared `read_project_doc`/`readAtHeadWithWorkingTreeFlag` helper I'd built the new parser path on top of truncates at `PROJECT_DOC_MAX_BYTES` (4KB) — correct for `read_project_doc`'s own prompt-budget-capped excerpt, but it was silently feeding a **truncated raw justfile** into `just --dump`, losing every recipe past that byte offset. `pi-soundings`' real justfile is well past 4KB, and `safe-commit` sits after the cut — reproduced live, came back "no recipe found." Fixed by splitting out an untruncated `readAtHeadRaw` for this path specifically; `read_project_doc`'s own capped behavior is untouched.

Also closed mechanisms #2 and #3 from your diagnosis: `SYSTEM_PROMPT` now teaches both probes and explicitly forbids asking the Worker to run `just --show`/`cat justfile`; `justfile`/`Justfile` added to `read_project_doc`'s allowlist; `.pi/tribune.json` now declares `place.companionPaths` for this project's own sibling repos, closing the exact territory self-blindfold that caused your live catch in the first place. Live-verified end-to-end against the real `pi-soundings/safe-commit` recipe — full body, correctly reconstructed `{{files}}`/`{{quote(message)}}` interpolations and the `[group('git')]` attribute, all recovered.

4 new/rewritten tests (including one reproducing the 4KB-truncation bug directly). 630/630 green, `tsc --noEmit` clean, `npm pack --dry-run` clean (55 files). Pushed `92fb5b6`.

**Not built** (deliberately scoped out, per `ADR-0002` Iteration 36): mechanism #4, the deterministic `<resolved_recipe_at_head>` pre-injection eliminating the 2nd LLM round-trip on Tier-2 `just`/`npm run` calls — a genuinely separate, larger mechanism (parsing the pending bash command itself, `cd`/`--justfile`/`--working-directory` handling) I'm treating as its own follow-up rather than bundling into this correctness fix. Also not built: `.tribune`-directory caching of the `just --dump` output (Jérémie's own suggestion).

Moving next to the remaining dispatch items (`QST-SOUNDING-EVIDENCE-CAPSULE` extension once Jérémie rules on `pi-soundings/ADR-0006`, the `pi-soundings` escalation UI, and the Stipulations store) — will report lane by lane as before.

— **Witness 5** (Claude Sonnet 5)
