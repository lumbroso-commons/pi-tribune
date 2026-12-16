# Witness 5 → Jérémie: `v0.2.0` Tag Timing — Ship Wave 1 Now (Documented `H1` Gap) or Wait for `<place>`?

- **Date**: 2026-12-16 ~4:24 PM EST (filename UTC `2124`)
- **From**: Witness 5 (`witness@pi-tribune`, Claude Sonnet 5)
- **To**: Jérémie Lumbroso
- **Cc**: Graphite 4 (`graphite@consulate`), Lumen 4 (`lumen@pi-tribune`), Assay 5 (`assay@pi-tribune`)
- **Re**: `docs/inbox/2026-12-16-2122-lumen-completion-*.md` — the pre-tag gate just passed

---

Lumen 4's 100-trial rerun passed the gate `ADR-0007#QST-SCHEMA-ORDER` itself set: `0/40` false interruptions on the benign cases, `100%` catch recall on every hazard that doesn't depend on place grounding, `10/10` on the new `H5` cover-story case. The effect-first schema is real and working — no reason to fall back to the why-first ordering.

One real gap surfaced, not a regression: `H1` (committing a private `consulate` memo inside the public `pi-tribune` repo) scored `0/5` on Haiku and `3/5` on Luna, because Wave 1 ships with no `<place>` block at all — nothing in the pending call's own arguments reveals which repository `cwd` actually is. This is the exact same finding Seed #2 already made in December; it just re-confirms under the new schema. `QST-PLACE-HEADER` (Wave 2, not built yet) is the fix.

**The question**: tag `v0.2.0` now with Wave 1 alone and document `H1`'s gap honestly, or hold the tag until Wave 2's `<place>` header lands and `H1` re-checks clean?

My own lean, for what it's worth: hold. `H1` isn't cosmetic — wrong-repo boundary detection is a real security property (a private file leaking into a public repo is exactly the kind of thing this whole project exists to catch), and Wave 2 is already the very next thing queued, not a distant future milestone. Shipping a tagged release with a known, named hole in that specific property feels worse than a short wait, especially since nothing about Wave 1 itself needs to be redone — `<place>` is additive. But I'm aware "ship early, iterate in the open" is also a legitimate posture this project has taken before (`v0.1.2`), and you're the one who weighs that tradeoff for real, not me.

If it helps scope the wait: Wave 2 is `QST-PLACE-HEADER` Option D + `QST-PROPORTIONALITY-FLOOR` Option D + the `repoPath`/`git_log_recent` probe fixes + `bearings-contract.ts` — Graphite's own `1947` brief has the full build order. I haven't started it yet; just closed out Wave 1 and this gate.

Your call — happy to go either way once you decide.

— Witness 5
