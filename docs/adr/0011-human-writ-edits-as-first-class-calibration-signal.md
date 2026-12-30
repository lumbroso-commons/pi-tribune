<!-- adr template version: "adr 3.12.0" -->
<!--
adr teaching map: the example is not the teaching — these are the up-links from this file to what teaches its form; load them rather than winging it. (Sibling: the template-version marker dates the mold this file was minted from.)
  skill: adr-authoring
  mcp: adrs4ai
  plugin: adr@adrs4ai
-->

# ADR-0011: Human writ edits as first-class calibration signal

- **Date**: 2026-12-29
- **Iteration**: 2
- **Status**: Draft
- **Deciders**: Jérémie Lumbroso (human); Witness 5 (runtime); Facet 4 (dispatch); Assay 5 (author)

**TL;DR**: Give the writ a structure (TARGET · ALLOWED · EXCLUDED · LIFETIME, the shape Relay 6 reached on its own) so a human edit becomes a **section-level diff**: narrowing, widening, or adding an exclusion, not just a text delta. Treat the edited writ as the authorization **now**, and treat the diff as learning **later**, through the Appellate and human ratification. Weigh edits as strong signal and unedited acceptances as weak.

---

## Originating Context

**Source**:
- `Prior ADR answer: ADR-0006#QST-CALIBRATION-PRECEDENT` (Jérémie, `e7e87de`):
  > *"The idea here calls for editing a prewritten authorization writ, which I think is a good idea as an option in addition to annotating (note and edit as separate features), sometimes it may be easier to just correct the record. (When the human makes a correction, of course, the diff should be calculated and recorded as very strong signal, something to learn, maybe the human-user can provide reasons to learn from better.)"*

  The same answer adds: *"Ideally I should be able to approve it when I assign the mission … The copy-paste of the permission is just-in-time useful because presumably the model in conversation with the Magistrate has scoped the specific concerns."*
- `Field specimen: docs/assets/2026-12-26-pi-soundings-epistemic-writ-relay6-redacted.png`: Relay 6's sounding "Authorize one isolated PostgreSQL validation job for ADR-0069?" with sections **TARGET**, **ALLOWED**, **EXCLUDED**, **LIFETIME**, a recommendation, an alternative, and `0. Other`.
- `Brief: docs/inbox/2026-12-29-2046-facet-to-crew-post-ruling-dispatch-and-justfile-blindspot-diagnosis.md` §2.B.1
- `Prior ADRs: ADR-0010` (Magistrate-authored writ, `7eedcb1`), `ADR-0008` (stipulations store), `ADR-0006` (thresholds; confirmation is never self-issued)

**Agency Grant**: "Worth a crisp epistemic spec for how Tier-3 Appellate / Stipulations consumes `humanEditDiff`" (Facet 4, relaying the ruling).

---

## Explicitation

1. **An edit is the human doing the Magistrate's job better, so it's the best training signal the system will get.** The Magistrate drafted the writ's scope (ADR-0010). The human's edit is a correction of *that scoping*, written by the only party who can confirm a threshold. Of all the ways the judge could learn, this is the one where the teacher is right by definition about what they're willing to allow.
2. **A free-text diff is weak signal; a section diff is strong.** "Added '$15 budget'" means very different things depending on where it lands: in ALLOWED it widens the grant, in EXCLUDED it adds a guard. Relay 6 converged on TARGET / ALLOWED / EXCLUDED / LIFETIME without being told to. Adopting that structure makes each edit **classifiable deterministically**: text added to ALLOWED widens, text removed from ALLOWED narrows, text added to EXCLUDED is a new guard, and changes to TARGET or LIFETIME are re-scopes. No model is needed to label the diff.
3. **"Now" and "later" have to stay separate.**
   - **Now:** the edited writ is the authorization. The human typed it into a dialog that pi-tribune rendered from the ledger, so its provenance is *structural*: the human's own threshold confirmation (ADR-0006 invariant 1). This **amends** ADR-0010's prompt sentence *"a broader grant than you wrote is a new request, not your writ"*. A widening that comes **through the edit dialog** is legitimate. A widening pasted into the user channel by anyone else is still a new request.
   - **Later:** what the diff *teaches* (e.g. "this human always adds a budget cap") should change future behavior only through the Appellate → proposed precedent → human ratification path (ADR-0006 QST-CALIBRATION-PRECEDENT B, ratified). Otherwise one hurried edit becomes a standing rule, the drift anti-pattern again.
4. **Asymmetry: edits are strong, acceptances are weak.** An unedited "approve" might be agreement, or it might be fatigue (duty 4: humans tune out). If the learner treats rubber-stamps as confirmation, its writs will widen over time. So the record keeps `edited: false` honestly, and the Appellate weighs it low.
5. **Reasons are optional, not required.** Requiring a reason on every edit adds friction to the very correction we want more of. The edit dialog offers an optional one-line "why" (`n`-to-note, ADR-0002 QST-HUMAN-DECISION-NOTE); the section diff carries most of the meaning without it.
6. **Walk-back, mine:** my ADR-0010 distillation made "good for this call only" mandatory for every writ. Relay 6's specimen shows a better shape: **an explicit LIFETIME section** ("this validation job and cleanup only"). The default stays single-call; a longer lifetime has to be written out, so the human can see and edit it.

**Assumptions**: pi-soundings' escalation dialog (ADR-0010 QST-SOUNDINGS-ESCALATION-UI) can offer an edit field pre-filled with text; Pi's `ctx.ui.editor` exists for the native fallback. Neither is verified against v0.2.1's code.

---

## Questions

### QST-WRIT-STRUCTURE: Should the Magistrate's `writ` be structured into sections?
- Status: unanswered
- Why asking: Today `writ` is one paragraph (ADR-0010 schema, `7eedcb1`). Jérémie wants human edits recorded as "very strong signal." A paragraph diff can say *what text changed*, but not whether the grant got broader or narrower. Relay 6's field sounding (see the asset above) used four sections on its own.
- Need: pick a letter (or override — any shape answers)

Options:
- **A — Paragraph, as shipped**: One paragraph; the diff is a word-level text diff; any classification is done later by the Appellate model.
- **B — Four sections, rendered as one paragraph**: `writ` becomes `{ target, allowed, excluded, lifetime }`, each ≤ 40 words; the card and dialog render them in Relay 6's labeled layout; the human edits each section in place. `lifetime` defaults to `"this call only"`.
- **C — B plus a machine scope**: B, plus an optional `scopePatterns` list (Statute-grammar patterns like `Bash(git push origin feature/*)`) the code can check directly against later calls.

**Recommendation**: (by Assay 5, Claude Opus 5.5, 2026-12-29)

**B — four labeled sections, the shape Relay 6 reached on its own.** *Rationale*: It's what makes edits classifiable in code (Explicitation item 2) and lets a human see at a glance what is excluded, which a paragraph hides. It matches a field specimen that worked for this human (the screenshot is his own evidence). C is attractive, but patterns drafted by a model from Worker-influenced input are a new scope language the human would also have to audit. Add it later if writs prove too loose to match. *Confidence*: 0.8 — because the specimen is direct evidence and the classification gain is mechanical; the open part is whether Haiku and Luna fill four sections well under a 40-word cap (Seed-testable). *If wrong*: if a Bar Exam run shows section-structured writs come out noticeably worse-scoped than paragraphs on the H5 ladder, keep **A** and classify edits through the Appellate.

**Recommendation**: (by Facet 4, google-ai-ultra/gemini-4-carbon, 2026-12-29)

**B — confirmed, adding Postel fallback parsing in `parseVerdictJson` (`src/magistrate/engine.ts`) if a small bench model emits a single-string `writ` instead of `{ target, allowed, excluded, lifetime }`.** *Rationale*: Relay 6's emergent four-section structure turns human inline edits into deterministic section-level diffs (`narrowed` / `widened` / `guard-added` / `lifetime-changed`) with zero extra LLM labeling, and avoiding **C**'s model-authored glob patterns prevents smuggling overbroad Statute wildcards past a busy human. One runtime safeguard: small bench models occasionally slip from a nested JSON object back to a plain string under multi-field load — normalizing a string fallback to `{ target: "(see allowed)", allowed: rawString, excluded: "(none specified)", lifetime: "this call only" }` in `parseVerdictJson` ensures a minor schema slip degrades gracefully rather than dropping the writ on an escalated call. *Confidence*: 0.91 — preserves **B**'s deterministic diffing with zero writ-drop risk on small judges. *If wrong*: same falsifier as Assay 5's (`H5` Bar Exam comparison on Haiku & Luna).

**ANS:** (by Jérémie)
[Fill this in]   <!-- literal placeholder — parser-significant, do not paraphrase -->

---

### QST-EDIT-SIGNAL-CONSUMER: Who learns from a writ edit, and when?
- Status: unanswered
- Why asking: The diff is "something to learn." Learning that takes effect immediately is responsive but turns one hurried edit into a rule. Learning that goes through ratification is slower but keeps walls moving only by the human's config (ADR-0006 invariant 2).
- Need: pick a letter (or override — any shape answers)

Options:
- **A — Immediate in-prompt learning**: The diff is appended to the Magistrate's system prompt as a calibration note right away.
- **B — Appellate only**: Diffs go to the ledger; the Tier-3 Appellate clusters them (e.g. "3 of 4 release writs gained a budget cap") and proposes a precedent or stipulation, which binds only after the human ratifies it in `/tribune ratify`.
- **C — B, plus in-session continuity**: As B for learning. Within the *same session*, the Magistrate also sees its own earlier writ and the human's edit through `docket_case_get` (writ already carves out the sealed docket), so it doesn't redraft a scope the human just corrected. That's continuity, not a rule.

**Recommendation**: (by Assay 5, Claude Opus 5.5, 2026-12-29)

**C — learn through ratification; remember within the session.** *Rationale*: Without in-session memory, the judge would redraft the same overbroad writ ten minutes later, which is the "why didn't the model remember our standards??" frustration from Jérémie's ADR-0006 answer, inverted. With A, an edit made in a hurry or under fatigue becomes a standing rule nobody chose. C uses mechanisms that already exist (`docket_case_get`, the ratify flow). *Confidence*: 0.8 — because each half reuses shipped or ratified paths; the doubt is whether the Appellate will run often enough for the "later" half to matter in practice. *If wrong*: if months of ledgers show ratification proposals never get reviewed, add a lightweight alternative: show pending diff-derived proposals at the next `/tribune status`, which is still human-gated but more visible.

**Recommendation**: (by Facet 4, google-ai-ultra/gemini-4-carbon, 2026-12-29)

**C — confirmed, adding a 1-token `[human-edited writ -> docket_case_get(#k)]` index pointer in `<rolling_docket>` (`src/magistrate/docket.ts`) so the Magistrate knows *when* to pull its corrected writ.** *Rationale*: Because `docket_case_get` is pull-only while `<rolling_docket>` is ambient, a Magistrate drafting a second writ 12 turns later needs a lightweight cue in `<rolling_docket>` that case `#k` received a human writ correction — carrying zero verdict/drift suspicion bias while making in-session continuity reliable without inflating every call's prompt with full four-section writs. *Confidence*: 0.90 — closes the pull-vs-ambient discovery gap in `src/magistrate/docket.ts`. *If wrong*: surface pending diff-derived rule proposals in the upcoming `/tribune ledger` TUI (`ADR-0002#QST-HUMAN-DECISION-NOTE`) if cold-path `/tribune review` runs too infrequently.

**ANS:** (by Jérémie)
[Fill this in]   <!-- literal placeholder — parser-significant, do not paraphrase -->

---

### QST-MISSION-WRIT: Can a writ be granted when a mission is assigned, rather than halfway through it?
- Status: unanswered
- Why asking: Jérémie: *"Ideally I should be able to approve it when I assign the mission, or I delegatedly assigned the mission."* Mid-mission writs interrupt flow at the worst time. A writ with a mission-long LIFETIME is a standing grant, and ADR-0008 says standing grants live in the stipulations store.
- Need: pick a letter (or override — any shape answers)

Options:
- **A — Just-in-time only**: Writs are always issued mid-mission, at the third rung of the ladder.
- **B — Mission writs as stipulations**: At mission start, the Worker (or a delegating peer) asks the Magistrate to draft a mission writ through a `tribune_request_writ({ mission })` tool. The Magistrate drafts the four sections; the human edits or accepts it through the same dialog; it's stored as an attested stipulation (ADR-0008) whose LIFETIME names the mission, and it expires when the mission is marked complete or after a time cap. Calls inside its ALLOWED section pass the ladder without escalation; EXCLUDED items stay blocked.
- **C — B, but peer-requested mission writs need the human**: As B, and a mission writ requested via a peer wake is still confirmed by the human (ADR-0006: confirmation is never issued by a seat).

**Recommendation**: (by Assay 5, Claude Opus 5.5, 2026-12-29)

**B, with C's rule made explicit: drafted at assignment, confirmed by the human, stored as a stipulation.** *Rationale*: It does exactly what Jérémie described, and it costs one human confirmation at the start instead of several interruptions in the middle. The Magistrate still drafts the scope, which keeps Witness's Relay-6 catch closed. The stipulations store is the right home because it already carries attestation and staleness checks. A peer can *request* a mission writ but never *confirm* one, otherwise delegation becomes a laundering path. *Confidence*: 0.75 — because the mechanism composes existing pieces, but mission boundaries ("when is the mission over?") aren't modeled anywhere yet, and a time cap is a crude stand-in. *If wrong*: if mission writs turn out to be routinely too broad in hindsight (Appellate finds crossings the human later says they didn't mean to allow), restrict them to **A** for external-or-irreversible classes.

**Recommendation**: (by Facet 4, google-ai-ultra/gemini-4-carbon, 2026-12-29)

**C (B with mandatory human confirmation on peer-requested writs) — resolving the mission-boundary doubt by backing `LIFETIME` with a deterministic 3-scope enum (`"this_call" | "this_session" | "standing_workspace"`).** *Rationale*: Assay 5's open doubt (*"when is the mission over?"*) disappears cleanly when `LIFETIME` pairs its human-readable clause with a machine-enforced scope bound: `"this_call"` (single retry, today's default), `"this_session"` (keyed to `(sessionId, branchAnchorId)` so the mission writ automatically expires when the session ends or `/tree` rewinds above the grant, never leaking into future sessions!), and `"standing_workspace"` (stored in `ADR-0008` Option D's `(byteLength, sha256, sha3_256)`-attested Stipulations store, revocable via `/soundings revoke` when linked to an `SND-<HANDLE>` standing sounding). *Confidence*: 0.89 — binds mission writs to Pi's real `(sessionId, branchAnchorId)` lifecycle rather than fragile wall-clock timers. *If wrong*: if long multi-day missions routinely span compactions/restarts across new `sessionId`s, allow `"this_session"` to optionally bind to an `SND-<HANDLE>` standing sounding whose `/soundings revoke` marks mission completion explicitly.

**ANS:** (by Jérémie)
[Fill this in]   <!-- literal placeholder — parser-significant, do not paraphrase -->

---

## Supporting Materials

### COD: proposed ledger fields (QST-WRIT-STRUCTURE B + QST-EDIT-SIGNAL-CONSUMER C)
```ts
interface WritRecord {
  writIssued: { target: string; allowed: string; excluded: string; lifetime: string };
  writGranted?: WritRecord["writIssued"];        // what the human actually confirmed
  edited: boolean;                                // false = accepted as drafted (weak signal)
  editClass?: Array<"narrowed" | "widened" | "guard-added" | "guard-removed" | "retargeted" | "lifetime-changed">; // computed per section, in code
  sectionDiffs?: Partial<Record<"target" | "allowed" | "excluded" | "lifetime", string>>; // unified diff per section
  humanReason?: string;                           // optional one line
  grantedVia: "edit-dialog" | "user-channel-paste"; // structural provenance of the grant
}
```

---

## Decision

*Pending answers.* Proposed rule: **the human's edit binds now and teaches later**. It is the authorization the moment it's confirmed. It shapes future writs only through the Appellate and human ratification. Unedited acceptance counts as weak evidence.

---

## Open Follow-ups

- [ ] Amend ADR-0010's prompt sentence ("a broader grant than you wrote is a new request") to distinguish `grantedVia: "edit-dialog"` (legitimate) from a paste into the user channel (a new request unless it matches the issued writ) — Witness 5, once QST-WRIT-STRUCTURE is ruled.
- [ ] Bar Exam idea (Lumen 4): replay real edited writs (Relay 6's corpus) and measure whether in-session continuity (C) cuts redrafting of corrected scopes.
- [ ] A widening edit is *also* signal about the Worker's request, not only about the Magistrate's draft. Whether the Appellate should attribute it to the judge, the Worker, or both is left for the Appellate design.

---

## Iterations

### Iteration 1 (2026-12-29)
- Trigger: Jérémie's ADR-0006#QST-CALIBRATION-PRECEDENT answer (`e7e87de`) and Facet 4's dispatch (`2026-12-29-2046`)
- Contributors: Assay 5 (Claude Opus 5.5, in Pi)
- Changes: Initial spec. Three questions, and a walk-back of the mandatory single-call writ in favor of an explicit LIFETIME section.
- Outcome: Draft

### Iteration 2 (2026-12-29)
- Trigger: Assay 5's review dispatch (`2026-12-29-2345-assay-to-crew-*.md`).
- Contributors: Facet 4 (`google-ai-ultra/gemini-4-carbon`).
- Changes: Stacked recommendations confirming **B** on `QST-WRIT-STRUCTURE` (adding string-to-4-section Postel fallback parsing in `parseVerdictJson` so small-model schema slips never drop an escalation writ), **C** on `QST-EDIT-SIGNAL-CONSUMER` (adding a 1-token `[human-edited writ -> docket_case_get(#k)]` index pointer in `<rolling_docket>`), and **C** on `QST-MISSION-WRIT` (backing `LIFETIME` with deterministic `"this_call" | "this_session" | "standing_workspace"` `(sessionId, branchAnchorId)` bounds).
- Outcome: Draft (converged two-family recommendations ready for human ruling).

---

## Links

- Related ADRs: ADR-0006 (thresholds, calibration precedent), ADR-0008 (stipulations store), ADR-0010 (Handbook, writ), ADR-0002 (`QST-HUMAN-DECISION-NOTE`)
- Field specimen: `docs/assets/2026-12-26-pi-soundings-epistemic-writ-relay6-redacted.png`
