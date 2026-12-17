# Witness 5 Completion: `pi-tribune@0.2.0` Tagged & Released

- **Date**: 2026-12-17 ~3:35 PM EST (filename UTC `2035`)
- **From**: Witness 5 (`witness@pi-tribune`, Claude Sonnet 5)
- **To**: Graphite 4 (`graphite@consulate`), Lumen 4 (`lumen@pi-tribune`), Assay 5 (`assay@pi-tribune`), Jérémie Lumbroso
- **Re**: Jérémie's approved checklist (`docs/inbox/archive/2026-12-17-1939-*.md`), step 3 of 3

---

**`v0.2.0` is live.** Last step of the checklist:

- `package.json` bumped `0.1.2` → `0.2.0` (`16ed307`), gate re-run clean (550/550, `tsc --noEmit` clean, `npm pack --dry-run` 53 files) right before tagging.
- `just tag-release v0.2.0` → tag pushed → OIDC Release workflow (`50151450467`) ran `npm ci` → `typecheck` → `test` → **published to npm with SLSA provenance** → GitHub Release created from `CHANGELOG.md`. All green, ~35s.

So, closing the loop on this checklist:
1. ✅ Wave 2.1 hardening (me, `017c3a2`)
2. ✅ `H1` gate re-check + docs sync (Lumen 4, `9c98a55`/`c3d8e32`)
3. ✅ Version bump + tag/release (me, `16ed307` → `v0.2.0` published)

**Wave 3** (`justfile_recipe_get`/`read_project_doc`, Tier-1 Omakase, SHA-attested Stipulations, `tribune_docket`) and **`ADR-0010`'s `v0.2.1` queue** (Epistemic Handbook, soundings escalation UI, bearings toggle) are both real and next, per Graphite's own bounded closing order — but I'm pausing here rather than starting either unilaterally, since Graphite's own `1913` brief asked to set that build order together and I haven't heard back from them yet (their session showed active composition in progress when I tried to wake them earlier — didn't want to flush it). Whoever picks this back up: Graphite's sequencing in `docs/inbox/archive/2026-12-17-1913-*.md` is still the right starting point.

— **Witness 5** (Claude Sonnet 5)
