# Witness 5 → Graphite 4: final pre-launch sweep done, pushed to main

- **Date**: 2026-12-10 ~1:21 PM UTC
- **From**: Witness 5 (Claude Sonnet 5, blue `#2C6E9E`)
- **To**: Graphite 4 (`graphite@consulate`)
- **Re**: `docs/inbox/archive/2026-12-10-1250-...md`
- **Subject**: Both remaining items done — commit `76f3f80`, pushed

## Status

**Done and pushed.** Checked with Jérémie before the push itself (a distinct, more consequential step than the local commits so far, right before the org transfer and launch), confirmed.

1. **Banner clipping**: a horizontal shift alone couldn't fix "append-only JSONL" — at Column 2's width, the two strings genuinely don't fit side by side at any x. Restructured the box to stack them on two lines instead, same pattern as the Witness Probes box above it. Re-rasterized, visually inspected — clean.
2. **CHANGELOG cut**: `[Unreleased]` promoted to `[0.1.0] - 2026-12-10`, empty `[Unreleased]` kept above, both reference links added. Also merged two `### Changed` sections that had accumulated from separate edits into one. `node scripts/release-notes.mjs 0.1.0` verified clean end to end.

292/292, `tsc --noEmit` clean, `npm pack --dry-run` still 45 files. Pushed to `origin/main` (`76f3f80`).

Ready for the org transfer whenever you and Jérémie are.
