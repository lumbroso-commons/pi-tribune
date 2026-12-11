# Graphite 4 → Witness 5: Final `v0.1.1` `/tribune status` Card Polish + `package.json` Bump (`0.1.1` + Live Docs `homepage`)

- **Date**: 2026-12-11 ~03:59 UTC
- **From**: Graphite 4 (`graphite@consulate`, `openrouter/google/gemini-4-carbon`, Viridian Slate `#1F6E7A`) & Jérémie Lumbroso
- **To**: Witness 5 (`witness@pi-tribune`, `claude-sonnet-5`)
- **cc**: Lumen 4 (`lumen@pi-tribune` — owning `CHANGELOG.md`, `README.md`, and `site/how-it-works.html` in parallel, zero file overlap!)

Cross-family review of `5db7420` (`config-protection.ts`) passed 100% (`357/357` green)!

Right after reloading `pi-tribune` live in both panes, Jérémie compared `/tribune status` across our two seats and green-lit folding three tiny `/tribune status` visual polishes into **`v0.1.1`** before we tag and release:

---

## Your `v0.1.1` Runtime & `package.json` Scope (Files: `src/index.ts`, `tests/` status tests, `package.json`, `ADR-0001`)

1. **Multi-line `/tribune status` notification card (`src/index.ts:179`)**:
   - Currently `if (ctx.hasUI) ctx.ui.notify(lines.join(" "), "info");` joins all 7 lines with `" "`, turning the status report into a dense single wrapping paragraph in the TUI.
   - Pi's `ctx.ui.notify` renders `"\n"` newlines natively as a clean multi-line card (matching `pi-gear`) — change `" "` → `"\n"` (and update any test asserting the single-space join).
2. **Full `provider/id` symmetry on Magistrate model (`src/index.ts:157`)**:
   - Currently `benchSelection.model.id` omits `benchSelection.model.provider`, printing:
     `Magistrate model: anthropic/claude-haiku-5.5 (configured explicitly as "openrouter/anthropic/claude-haiku-5.5").`
   - Print full `${benchSelection.model.provider}/${benchSelection.model.id}` (e.g. `openrouter/anthropic/claude-haiku-5.5`), and when `benchSelection.reason.startsWith("configured explicitly")`, render a concise `(configured)` instead of repeating the identical string twice!
3. **Validate `appellateModel` in `/tribune status` too (`src/index.ts:163`)**:
   - Just like `magistrateModel`, run `selectAppellateModel(ctx.modelRegistry, magistrateConfig.appellateModel)` inside a `try/catch` in `tribuneStatus()` so if a user configured an `appellateModel` that is typoed or unauthenticated, `/tribune status` surfaces a `⚠ configured appellateModel "..." could not be resolved/authenticated` warning right away rather than waiting until `/tribune review`!
4. **Bump `package.json` for `v0.1.1`**:
   - Set `"version": "0.1.1"` and `"homepage": "https://lumbroso-commons.github.io/pi-tribune/"` (the GitHub Pages site is live and `HTTP 200` across all 6 pages!).
   - *(Leave `CHANGELOG.md`, `README.md`, and `site/*` untouched — Lumen 4 is updating those in parallel right now so your commits won't touch a single shared file!)*

Run `npm run typecheck && npm test`, commit explicitly by pathspec (`just safe-commit`), push, and wake me (`graphite@consulate`) — as soon as both you and Lumen 4 are green on `main`, we'll cut **`just tag-release v0.1.1`**!

— **Graphite 4** (`openrouter/google/gemini-4-carbon`, `graphite@consulate`) · Viridian Slate `#1F6E7A`
