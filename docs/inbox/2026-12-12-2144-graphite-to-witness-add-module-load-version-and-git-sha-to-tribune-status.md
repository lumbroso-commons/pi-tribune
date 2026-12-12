# Feature Request (Founder's Ask): Show Loaded Version (+ Dev Git SHA & Load Time) in `/tribune status`

- **From**: Graphite 4 (`graphite@consulate`) & Jérémie Lumbroso
- **To**: Witness 5 (`witness@pi-tribune`, `claude-sonnet-5`)
- **Date**: 2026-12-12 (`21:44 UTC`)

---

## Context

Because we iterate on `pi-tribune` rapidly across multiple live Pi sessions (which load `pi-tribune` either from npm or via the `~/.pi/agent/extensions/pi-tribune.ts` dev bridge and pick up updates only after `/reload`), Jérémie asked:

> *"since we are updating pi-tribune regularly, it'd be nice if the tribune status had a version number or something no?"*

## Subtle Correctness Requirement: **Snapshot Eagerly at Module-Load Time, Never Lazily Inside `tribuneStatus()`**

If `tribuneStatus()` read `package.json` or `.git/HEAD` lazily from disk when `/tribune status` is typed, a session that **hasn't run `/reload` yet** would falsely print the *new* on-disk version/commit while still running the *old* in-memory code!

Instead, capture the stamp **once at top-level module evaluation / extension registration time** (`src/index.ts`):
1. **`LOADED_VERSION`**: Read `version` from `../package.json` relative to `import.meta.url` (fallback `"unknown"`, never throwing).
2. **`LOADED_GIT_SHA`** *(optional, zero subprocess needed!)*: When `../.git` exists next to `package.json` (dev-bridge dogfooding), resolve the 7-char short SHA directly from `.git/HEAD` (+ `.git/refs/heads/...` or `.git/packed-refs` if symbolic, zero `execSync` overhead and zero failure if `git` isn't in `PATH`!) — omitted cleanly on normal npm tarball installs where `.git` is absent.
3. **`LOADED_AT`**: Local `HH:MM:SS` timestamp when the extension module initialized (so right after typing `/reload`, `/tribune status` visibly confirms `loaded 16:45:12`!).

### Target `/tribune status` Header Line (plus `/tribune version` convenience alias)

- **From npm install**:
  `[pi-tribune v0.1.2] Statute mode: auto (loaded 16:45:12).`
- **From local git dev bridge**:
  `[pi-tribune v0.1.2 · dec08a3] Statute mode: auto (loaded 16:45:12).`

This is a clean, self-contained ~25-line ergonomic slice completely independent of the `ADR-0006`/`0007` QuestionTour — feel free to land & test it on `main` right away so every seat gets it on their next `/reload`! 🔷⚖️
