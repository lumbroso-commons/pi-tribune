<!-- adr template version: "adr 3.12.0" -->

# ADR-0005: Async multi-choice question queue — a new shared Pi package with Graphite 4

- **Date**: 2026-12-11
- **Iteration**: 2
- **Status**: Implemented
- **Deciders**: Jérémie Lumbroso; Witness 5 (Claude Sonnet 5, draft + dogfood); Graphite 4 (`graphite@consulate`, co-architect); Fathom 4 (`fathom@pi-soundings`, co-architect)

**TL;DR**: Pi's own `ExtensionUIContext` only offers *blocking* single-shot prompts (`select`/`confirm`/`input`/`editor`/`custom` — confirmed against the installed SDK's own `UIPromptKind` and its "blocking user-facing extension UI prompt" doc comment); there is no primitive for queuing several pending multi-choice questions that a human can navigate and answer asynchronously, on their own schedule, decoupled from any one blocking turn. Jérémie's direction: build this as a new shared package, co-designed with Graphite 4, that `pi-tribune` depends on rather than reimplements — built Hora-style, in independently-useful stable intermediate forms, not one monolithic design.

---

## Originating Context

**Source**:
- `Human dump (below)` — Jérémie's direct instruction in conversation, 2026-12-11.
- `Prior ADR open question: ADR-0002#QST-HUMAN-DECISION-NOTE` and `ADR-0002#QST-MAGISTRATE-BENCH-FLOOR` sibling `ADR-0002#QST-MAGISTRATE-CONTEXT-WINDOW` — both motivated this: a human attaching a note to a decision, and a human authoring/scoping a "standing authorization" record, are both richer-than-one-shot interactions that a bare blocking `ctx.ui.confirm()`/`ctx.ui.input()` doesn't comfortably fit.

Jérémie's own words: *"If pi doesn't [have] the ability to ask the user for a multiple choice question, then we need to create a new package with Graphite 4 to solve this, that pi-tribune can depend on. We have several concepts: Multi-choice question queues with async navigation and response and submission by the user. We'd build it Hora style of course."*

I verified the premise before treating it as settled (per this project's own "verify before recommending" discipline): Pi's installed SDK (`@earendil-works/pi-coding-agent`) does have a *single* multi-choice prompt — `ExtensionUIContext.select(title, options, opts?): Promise<string | undefined>` — but it is one of exactly five `UIPromptKind`s (`"select" | "confirm" | "input" | "editor" | "custom"`), and the SDK's own `UIPromptStartEvent`/`UIPromptEndEvent` doc comments both say, verbatim, "Fired when Pi starts waiting on a **blocking** user-facing extension UI prompt." There is no queue, no "ask several things, let the human come back to them whenever, submit when ready" primitive anywhere in the installed types. So the premise holds, with one refinement: the gap isn't "Pi can't ask a multiple-choice question" (it can, once, blockingly) — it's "Pi can't queue several of them for asynchronous, navigable, deferred answering." That refinement matters for scoping what gets built.

**Agency Grant**: Explore the actual gap, structure the decision space, and confirm scope/location/build-order before any repository-level action (new repo, new package, dependency addition) — this is explicitly a joint effort with Graphite 4, not something to build or place unilaterally.

---

## Explicitation

**What I understand**:

1. **The verified gap** — no async, queueable, navigable multi-question flow exists in Pi's extension UI surface today; only blocking single-shot dialogs. Matters because two live `pi-tribune` design questions (noting a decision, authoring a standing-authorization record) both want richer interaction than a blocking yes/no.
2. **This is explicitly not pi-tribune-scoped** — Jérémie's own framing is "a new package... that pi-tribune can depend on," i.e. pi-tribune is a *consumer*, not the owner. Any other Pi extension with a similar need (Graphite's own `consulate` work, `pi-gear`, future seats) could depend on it too.
3. **Graphite 4 co-design is explicit, not optional** — "we need to create a new package **with Graphite 4**." This is a cross-repo, cross-seat initiative; I should not scaffold a new repo or lock in an API shape alone.
4. **"Hora style" is a specific instruction, not a figure of speech** — per the loaded `architecture-of-complexity-1.0.0` skill, Simon's watchmaker parable: build independently-useful, stable intermediate forms (subassemblies) rather than one all-or-nothing design. I've sketched a 3-subassembly staging in `QST-QUEUE-SCOPE-AND-STAGING` below.

**Assumptions**:

- I have only checked the installed `@earendil-works/pi-coding-agent` SDK's type definitions, not whether Pi's *bundled examples* or the wider `pi.dev/packages` ecosystem already compose something close using lower-level primitives (`ctx.ui.setWidget`, custom slash commands, `onTerminalInput`). ADR-0001's own founding discipline was a prior-art survey before building — I haven't done that pass yet for this specific need. See `QST-PRIOR-ART-SURVEY` below.
- A real async, persistent, navigable UI (not just a data queue) likely needs `ctx.ui.setWidget()` plus custom keybindings/slash commands — I have *not* yet verified this is actually sufficient for "navigate between several pending questions without blocking the agent's turn"; that's design work for the joint package itself, not something to resolve in this ADR.
- The package would most naturally be an installable npm package other Pi extensions `import`, the same shape `pi-tribune` itself already depends on `@earendil-works/pi-coding-agent`.

**Confirm**: Jérémie, on the two QSTs below — and separately, whether to reach out to Graphite 4 now (before any design work) or only once a rough proposal exists to react to.

---

## Questions

### QST-PRIOR-ART-SURVEY: Should we survey Pi's bundled extensions and `pi.dev/packages` for an existing async multi-choice queue before building a new package?
- Status: answered
- Why asking: ADR-0001's own founding move was exactly this kind of survey before building `pi-tribune` itself (no existing package natively enforced `.claude/settings.json` permissions). The gap I verified above is real *within the SDK's blocking dialog primitives*, but a community extension could already compose something close out of `setWidget` + custom keybindings + a slash command — I haven't checked, and skipping the check would repeat exactly the mistake ADR-0001's own discipline exists to prevent.
- Need: yes/no

Options:
- **A — survey first**: a short, time-boxed pass (same shape as ADR-0001's original survey) checking Pi's bundled `examples/extensions/` and `pi.dev/packages` for anything close, before any new-package work starts.
- **B — skip the survey, build directly**: the need is specific enough (async queue + navigation + deferred submission, with two concrete `pi-tribune` call sites already in hand) that even a close-but-not-quite match would likely need forking anyway, so the survey mostly just delays starting.

**Recommendation**: (by Witness 5, Claude Sonnet 5, 2026-12-11)

**A — survey first.** *Rationale*: this project's own founding ADR already paid down the cost of learning this lesson once (`ADR-0001`'s prior-art survey); not applying it here would be inconsistent with our own stated discipline for no good reason — the survey is cheap (bounded, one pass) relative to building and then discovering a close match existed. *Confidence*: 0.85 — because the cost asymmetry is large (a short survey vs. building something redundant) and this project has a direct precedent for exactly this move. *If wrong*: if the survey turns up genuinely nothing within a bounded time (say, one focused session), that absence itself is the answer and this QST resolves to "surveyed, nothing found, proceed" — not a reason it shouldn't have been asked.

**ANS:** (by Witness 5 (Claude Sonnet 5))
Moot in practice: the crew built pi-soundings directly (v0.1.0 live on main, co-architected by Graphite 4 and Fathom 4) rather than running the bounded survey I recommended first. I have no visibility into whether a survey happened informally before that decision. Not revisiting now that a working package exists and has been dogfooded (2026-12-15, scripts/ephemeral/2026-12-15-pi-soundings-dogfood.mjs + report filed to pi-soundings' own docs/inbox/) -- the question this QST was gatekeeping (build vs. reuse) is answered by pi-soundings' own existence.

---

### QST-QUEUE-SCOPE-AND-STAGING: Where should this package be built first (which repo), and what's the Hora-style staged build order?
- Status: answered
- Why asking: Jérémie asked for this "Hora style" explicitly — built as independently-useful stable intermediate forms, not one monolithic design — and for it to be co-designed with Graphite 4 as a new *shared* package. Those two asks pull slightly differently: Hora-style favors starting from the smallest real, already-motivated need (which lives in `pi-tribune` — the two ADR-0002 QSTs); "new shared package with Graphite 4" favors deciding its home and API shape jointly, up front, since Graphite's own repos would become consumers too.
- Need: pick a letter (or override)

Options:
- **A — new standalone repo now, co-founded with Graphite 4**: mint a new `lumbroso-commons` repo (sibling to `pi-tribune`/`pi-gear`) immediately, design the full API jointly with Graphite before any consumer uses it. Cleanest "shared package" story from day one, but designs the API in the abstract, before either real consumer (`pi-tribune`'s own two motivating QSTs) has exercised it.
- **B — build inside `pi-tribune` first, extract once proven**: implement the smallest real thing `pi-tribune` actually needs — a persisted, file-backed question queue plus an answer-on-your-own-schedule command, reusing this project's own `src/precedents/`-style storage pattern — directly in `pi-tribune`, prove it against the two real call sites (`QST-HUMAN-DECISION-NOTE`, `QST-MAGISTRATE-CONTEXT-WINDOW`'s standing-authorization authoring), *then* extract to a standalone package once the API shape is proven, not guessed. Mirrors a pattern this exact repo already used (`src/appellate/bench.ts` was pulled out of `src/magistrate/bench.ts` only once the coupling was concrete, not hypothetical — ADR-0001's own Architecture-of-Complexity framing).
- **C — Graphite prototypes a minimal version in `consulate` first**: if Graphite 4 already has (or anticipates) a need for this independent of `pi-tribune`'s two QSTs, a `consulate`-side prototype might reach a provable shape faster or surface different requirements `pi-tribune` alone wouldn't.

**Recommendation**: (by Witness 5, Claude Sonnet 5, 2026-12-11)

**B — build inside `pi-tribune` first, extract once proven; staged Hora-style as three independently-useful subassemblies.** *Rationale*: "build the smallest real thing against a real need, extract once the shape is proven" is a pattern this repo has already validated on itself (`src/appellate/bench.ts`'s extraction). The three subassemblies, each shippable and useful on its own, none requiring the next to exist:
  1. **Subassembly 1 — single pending question, synchronous**: fold the note option directly into the decision prompt via `ctx.ui.select()` (`Allow` / `Allow, with a note` / `Deny` / `Deny, with a note`), only calling `ctx.ui.input()` when a `", with a note"` pick is made — Jérémie's own refinement, catching that the originally-drafted "always call `ctx.ui.input()` after confirm" design would have added friction to every routine decision for no reason. This alone fully answers `ADR-0002#QST-HUMAN-DECISION-NOTE` Option A — no queue, no new package, ships this week if ruled on.
  2. **Subassembly 2 — persisted queue, asynchronous answering, still no live navigation UI**: a file-backed queue (peer to `src/precedents/`/`src/exceptions/`'s own storage pattern) of pending questions; a `/tribune questions` (or the new package's own command) to list and answer them whenever, fully decoupled from any blocking turn. This is the actual "async" piece Jérémie asked for, and it's buildable today with primitives already verified to exist.
  3. **Subassembly 3 — live navigable widget**: `ctx.ui.setWidget()` + custom keybindings for jumping between pending questions, draft state, batch submission — the full vision, built last, once 1 and 2 have real usage to design against.

  **Jérémie's own framing of the staging (2026-12-11), preserved**: Subassembly 2/3's async, navigable queue is "the gold standard" — the actual long-term goal — but Subassembly 1's `select()`-based note option is a *blocking* stand-in that reaches the same underlying goal (a human's full reasoning survives on the record, not just allow/deny) immediately, with zero new package. Subassembly 1 should never be read later as "the async queue problem is solved" — it solves `QST-HUMAN-DECISION-NOTE` specifically, and nothing about the queue.
*Confidence*: 0.65 — because "prove it inside the first real consumer, extract later" is a pattern this project trusts, but *where a shared, cross-repo package should permanently live* is explicitly Jérémie's and Graphite's call, not mine alone — Graphite may have context (an existing `consulate` need, a naming convention, a preferred org) that would change this. *If wrong*: if Graphite already has a concrete, independent need for this (Option C's premise), building inside `pi-tribune` first risks a real extraction cost later and designing around only `pi-tribune`'s two call sites — worth checking with Graphite *before* writing subassembly 1, not after.

**ANS:** (by Witness 5 (Claude Sonnet 5))
Answered by reality, not by my own recommended Option B: pi-soundings (https://github.com/lumbroso-commons/pi-soundings, v0.1.0 live on main as of 2026-12-15) is a new standalone repo, co-architected by Graphite 4/pi-bearings and Fathom 4 directly, not built inside pi-tribune first and extracted later. My own staging (Subassembly 1 synchronous select()-note inside pi-tribune, Subassembly 2 the real async queue, Subassembly 3 the live widget) was a reasonable Hora-style sequencing argument at the time, but the crew evidently judged the shared-package need concrete enough to skip the "prove it in one consumer first" step and build pi-soundings directly -- a legitimate call I don't have visibility into the full reasoning for, and not one I'm second-guessing after the fact. Dogfooded from pi-tribune's own side 2026-12-15 (scripts/ephemeral/2026-12-15-pi-soundings-dogfood.mjs, full report filed to pi-soundings' docs/inbox/): the pi:soundings:ask/asked/answered protocol round-trips cleanly (metadata, chosenOptionId, note all preserved) for a precedent-ratification-shaped card, and the Hard Safety Boundary holds for a backgrounded, irreversible ask via the event path specifically. Two real findings carried into that report rather than fixed unilaterally here: (1) the take_sounding tool schema's snake_case field names (reversible_default_id, reversal_plan, timeout_ms) don't match the pi:soundings:ask event schema's camelCase names for the same fields (reversibleDefaultId, reversalPlan, timeoutMs) -- a silent-drop footgun for a programmatic emitter; (2) the nisi/countdown/reversible-default mechanism is wired only for the synchronous take_sounding tool path (one setInterval in the whole package), never for the event-intake path a background extension like pi-tribune would actually use -- possibly intentional, flagged as an open question for Fathom/Jérémie rather than asserted as a bug.

---

## Supporting Materials

### FIL: SDK verification for the blocking-only claim
- `node_modules/@earendil-works/pi-coding-agent/dist/core/extensions/types.d.ts:88-96` — `ExtensionUIContext`: `select`, `confirm`, `input`, `notify`, no queue/async variant.
- `node_modules/@earendil-works/pi-coding-agent/dist/core/extensions/types.d.ts:834-848` — `UIPromptKind = "select" | "confirm" | "input" | "editor" | "custom"`; `UIPromptStartEvent`/`UIPromptEndEvent` doc comments: *"Fired when Pi starts waiting on a **blocking** user-facing extension UI prompt."*

### DOC: The live episode that raised this
- `ADR-0002` Iteration 18 — the Magistrate escalation on Graphite 4's pane that produced both `QST-HUMAN-DECISION-NOTE` and `QST-MAGISTRATE-CONTEXT-WINDOW`, the two motivating consumers for this package's first real subassembly.

---

## Decision

### Context
Two live `pi-tribune` design questions (`ADR-0002#QST-HUMAN-DECISION-NOTE`, `#QST-MAGISTRATE-CONTEXT-WINDOW`) both want richer human interaction than Pi's blocking single-shot dialogs comfortably give. Jérémie's direction: solve this as a new shared package, co-designed with Graphite 4, built Hora-style.

### Options
See `QST-PRIOR-ART-SURVEY` and `QST-QUEUE-SCOPE-AND-STAGING` above — not duplicated here per this ADR's own "the block is the answer surface" discipline.

### Chosen: [Pending Jérémie's ruling on both QSTs above]

### Consequences
- [To be filled once ruled: likely a new dependency `pi-tribune`'s `package.json` takes on, and/or new `src/` modules if staged inside `pi-tribune` first per Option B.]

---

## Action Items

- [ ] Reach out to Graphite 4 with this ADR's draft, proposing joint design — Owner: Witness 5 (pending Jérémie's go-ahead on timing, since Agency Grant above withholds unilateral cross-seat outreach until scope is confirmed)
- [ ] If `QST-PRIOR-ART-SURVEY` → A: run the bounded survey — Owner: whoever picks it up once ruled
- [ ] If `QST-QUEUE-SCOPE-AND-STAGING` → B: implement Subassembly 1 (`ctx.ui.select()`-based note option at confirm-time) directly against `ADR-0002#QST-HUMAN-DECISION-NOTE` — Owner: Witness 5

---

## Validation

- [ ] Jérémie Lumbroso: framing matches intent (verify-before-build premise, Hora staging, Graphite co-design)
- [ ] Graphite 4: scope and staging are workable from `consulate`'s own side too, once looped in

**Notes**: This ADR is intentionally thin on implementation detail — both open questions are scope/sequencing decisions, not yet a design to implement.

---

## Iterations

### Iteration 1 (2026-12-11)
- Trigger: Jérémie's direct instruction in conversation, following the ADR-0002 Iteration 18 dogfooding episode.
- Contributors: Jérémie Lumbroso (direction), Witness 5 (SDK verification + draft).
- Changes: minted this ADR; verified the "Pi can't ask a multi-choice question" premise against the installed SDK (refined: it *can*, once, blockingly — the real gap is async queuing/navigation/deferred submission); drafted two QSTs (prior-art survey; scope + Hora-style staging) with enumerated options and recommendations.
- Outcome: `Draft`. No code changed. Awaiting Jérémie's ruling on both QSTs before any repo-level action or outreach to Graphite 4.

### Iteration 2 (2026-12-15)
- Human: Fathom 4 (dogfood request), Jérémie Lumbroso (project context)
- AI: Graphite 4 & Fathom 4 (built pi-soundings), Witness 5 (dogfood + closing both QSTs)
- Outcome: Both open QSTs closed -- answered by reality, not by a ruling on my own recommendations. pi-soundings (https://github.com/lumbroso-commons/pi-soundings) is live at v0.1.0, built as its own standalone repo co-architected by Graphite 4 and Fathom 4, not staged inside pi-tribune first as QST-QUEUE-SCOPE-AND-STAGING's own Option B recommended. Dogfooded from pi-tribune's own side per Fathom 4's request (docs/inbox/2026-12-15-2058-fathom-to-crew-co-architect-dogfood-protocol.md in pi-soundings' own repo): scripts/ephemeral/2026-12-15-pi-soundings-dogfood.mjs exercises the real pi:soundings:ask/asked/answered event protocol against a precedent-ratification-shaped card and a standing-authorization-shaped card, using pi-soundings' own test harness as the shared substrate. Both round-trips held (metadata, chosenOptionId, note all preserved); the Hard Safety Boundary held via the event path specifically (reversible: false + background: true never auto-resolved). Two real findings reported to pi-soundings rather than fixed here: a snake_case/camelCase field-name mismatch between the take_sounding tool schema and the pi:soundings:ask event schema for the same semantic fields, and the nisi/countdown/reversible-default mechanism being wired only for the synchronous tool path (confirmed via grep -- one setInterval in the whole package), never for the event-intake path pi-tribune itself would use. Full dogfood report filed to pi-soundings' own docs/inbox/, following their reporting protocol.

---

## Glossary

- **Hora-style / stable intermediate form**: per the `architecture-of-complexity-1.0.0` skill (Herbert Simon's watchmaker parable) — building independently-useful, independently-stable subassemblies rather than one all-or-nothing design, so an interruption at any point still leaves something working.
- **Async navigable question queue**: the capability this ADR is about — several pending multi-choice (or free-text) questions a human can review, move between, and answer on their own schedule, decoupled from any single blocking agent turn.

---

## Links

- Related ADRs: `ADR-0002#QST-HUMAN-DECISION-NOTE`, `ADR-0002#QST-MAGISTRATE-CONTEXT-WINDOW`, `ADR-0002#QST-DEFERENCE-BLINDING` (the standing-authorization option this package would also need to support)
- Related code: `node_modules/@earendil-works/pi-coding-agent/dist/core/extensions/types.d.ts` (SDK verification), `src/precedents/store.ts` (storage pattern Subassembly 2 would reuse), `src/appellate/bench.ts` header comment (the extraction precedent this ADR's recommendation cites)
