<!-- adr template version: "adr 3.12.0" -->
<!--
adr teaching map: the example is not the teaching — these are the up-links from this file to what teaches its form; load them rather than winging it. (Sibling: the template-version marker dates the mold this file was minted from.)
  skill: adr-authoring
  mcp: adrs4ai
  plugin: adr@adrs4ai
-->

# ADR-0011: Human writ edits as first-class calibration signal

- **Date**: 2026-12-29
- **Iteration**: 4
- **Status**: Accepted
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
- Status: answered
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

**ANS:** (by Jérémie Lumbroso)
Yes, Option B, exactly as recommended, but I want to voice some concerns.

My only concerns are the following: I am worried that the Magistrates could be made to focus too much on the form over the function, i.e.:
- the form of respecting <= 40 chars precisely (or trying to determine if the requirement is soft, hard, a recommendation, an encouragement, or an absolute);
- the form of JSON;
- the form of the specific fields;
- the form of what content in it sounds like.

Part of the beauty of the text writ is that it doesn't require adhering to a specific form, it requires adhering to a function, which is **to clearly explain what authorization is being requested, in a way that is non-ambiguous and inclusive of everything that will be needed**. Relay 6 generated those writs under functional, intrinsic pressure: They had an intrinsic drive (build our project), and kept having interactions with the Magistrate where their legitimate operations were being blocked. The Magistrate kept asking for when I had given authorization on X, Y or Z — the fragmented escalated tasks that are part of the bundle of things Relay 6 was going to do at once. Relay 6 kept fishing out fragments of turns, but it was never quite enough for the Magistrate. In response, I started typing into the conversation with authorizations by responding to the Magistrate, and eventually Relay 6 started writing authorization paragraphs. In time, they found the four paragraph format.

I think this is the most delicate hand-off point: Relay 6 is acting almost as a philosopher and is, driven by our mission and our values/philosophy, and is putting together a philosophy of permissioning. But if we try to capture this in a "format", and then scale/propagate it, we risk severing the epistemic connection between the original function and the form we've obtained.

My intuition based on personal experience: The smaller models, particularly, are susceptible to what they think authority wants, so it is very important not to impose a specific form on them otherwise mimicking the form will occupy all their attention, and there will be nothing left for them to reason epistemically with!

For this reason, I think it would be nice to think of how to make this a scaffold, not a ceremony, not a requirement, not the focus of the "education" we provide the Magistrate that dominates their original impulses (which have proven generally good). Possibly hearing a summary of the genesis story of Relay 6 could be useful (and thinking about how humans have attempted to do epistemic continuity, it has often been through narrative stories which are the vector for moral or epistemic reasoning).

I think part of the way we get around this, is to center the epistemic core of the mission. Remind the Magistrate (and the Worker):

- The goal is to get all of our missions done efficiently, effectively, rigorously, ethically, safely, and with qualitative excellence. (Maybe I strung along too many adverbs?? I didn't want to accidentally overlook an important axis.)

- There are security concerns (like prompt injection), but the biggest problem is communication and miscommunication. What we've noticed that is powerful is that almost all issues we are worried about present as _mission drift_, i.e., a gap between what one of us is doing and what we all collectively think we are doing. So our general goal is to keep communicating clearly with each other.

- That is the context in which we are offering the Magistrate the concept of the "writ" — and its decomposition into these four paragraphs. We explain where it came from, what the purpose of each paragraph is, we provide

In all that we do, we have to consider the Magistrate as a collaborator whom we respect, whom we empower, and whom we bring in-the-know. We show concern for the well-founded of their missions, the quality of the specifications we provide them — we ask ourselves if we could be able to do the job ourselves, and we dogfood the process to advocate for the Magistrate's experience.

What has been most magical about this `pi-tribune` package, it's been making these improbable bets on model agency and model autonomy, to trust that, given epistemic consideration, models would rise to the occasion... and see it pay off beyond our wildest dreams.

I hope this makes sense, and I invite us to discuss it. I have provided some high-level pivoting indication in here, and so I'd be happy to review, and evaluate readbacks, etc.

P.S.: I was very pleased that you all cited Relay 6's origin in this idea, and I think we should keep their original authorship in every document that we author about this: That's what epistemic respect is about, it is respecting where this idea emerged.

---

### QST-EDIT-SIGNAL-CONSUMER: Who learns from a writ edit, and when?
- Status: answered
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

**ANS:** (by Jérémie Lumbroso)
Excellently reasoned, yes, Option C exactly as recommended.

This opens up for me the notion that one of our greatest challenges will be *providing the Magistrate with the ability to store, retrieve and query a vault of writ templates*. I'm just spitballing right now, but I'm sensing a top-K type search (I don't think the data structure should require separate inference calls, so there is no compounding error) but not on the writs themselves, but descriptions authored specifically to be indexable in the archival. In trying to think about what could be necessary in that description: Ideally, this is something we'd find through observing the Magistrate in action (hence the usefulness of establishing a dogfooding dataset), but my initial calibration is that this would involve footprint (local, Vercel, GitHub repo, GitHub Pages, Digital Ocean, Netlify, etc.), and maybe whether this is testing, beta or production. Unsure because maybe a lot of that information is actually fixed by the project itself, and since Magistrate's scope is the project, maybe this information doesn't change within the project. Maybe these templates are user-wide? Or maybe now that I'm thinking about it, perhaps this is overkill? Like in the previous question that was asking that we wait until the Magistrate's experience justifies additional fields in the writ paragraph, maybe we should wait until experience seems to ask for this data structure rather than preemptively over-engineer. OK, but leaving this paragraph as a thoughtprint.

---

### QST-MISSION-WRIT: Can a writ be granted when a mission is assigned, rather than halfway through it?
- Status: answered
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

**ANS:** (by Jérémie Lumbroso)
Option B.

The human requirement introduced by Option C is a near-decomposability failure: Our system isn't based on human-supremacy, or human-word supremacy, instead it is designed around epistemic delegation (we explain what we want, we explain what we expect, we explain what we do), traceability and Tort-like records.

The main failure mode that these writs is concerned about is drift: That in the process of accomplishing a mission, a worker will take a shortcut, or will take an action with a bigger blast radius than warranted, or even—under some circumstances—may receive external steering e.g. through prompt injection. In those instance, the worker noticeably drifts from the committed mission and that is what the Magistrate is supposed to observe. The Magistrate deliberates on whether each action can legitimately, in good faith, be understood as in service of the mission, and intervenes when they don't have full certainty.

With that epistemic background, it become clear that having a rigid requirement on who can author or approve a writ isn't necessary, coherent or make sense under this governance framework.

Instead, the near-decomposability failure introducing a coupling issue that will limit the sustainability and scalability of the mesh — whereas with the right framework, infinitely recursive delegation is within reach.

(Important note: Despite how it is cited here, I could not find anything in ADR-0006 about "confirmation is never issued by a seat" — instead, I noticed ADR-0006 warns against confirmation self-authored by the seat requesting it, which is a different thing and legitimate.)

The last thing is: We need to think about this in a near-decomposable way, in the sense that the seat that may make the request (a project manager) is themselves under oversight of a/the Magistrate, so their delegated request for a writ of authorization should itself be something understood to be within their purview, and if not, should be negotiated by the worker themselves.

Oh! Re: compaction: it doesn't seem like compaction should affect these, or dismiss them in any way. Compaction occur without any semantic reason, tying anything semantically to them (that isn't about the context window itself) doesn't seem useful. I am hearing "when the session ends" as "when the seat stops their mission" not "at compaction".

Re: naming, maybe `"this_call"` should be `"next_call"`?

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

### Ratified Writ-Edit Calibration & Recursive Mission-Writ Architecture (`52b4a84`, Jérémie Lumbroso, 2026-12-30)

1. **`QST-WRIT-STRUCTURE` → Option B (`{ target, allowed, excluded, lifetime }`) Taught as Functional Scaffold, Never Rigid Ceremony (Crediting Relay 6)**:
   - Structure writs into four labeled sections (`target`, `allowed`, `excluded`, `lifetime`) with Postel single-string fallback parsing in `parseVerdictJson` so human inline edits produce deterministic section-level diffs (`narrowed` / `widened` / `guard-added` / `retargeted` / `lifetime-changed`) that **bind immediately** (`grantedVia: "edit-dialog"`).
   - **Critical prompt-pedagogy constraint**: Small bench models are susceptible to form-over-function compliance (*spending attention counting `<= 40` words or mimicking format instead of reasoning epistemically*). **Do NOT impose rigid word-count policing or bureaucratic formatting rules in `SYSTEM_PROMPT`.** Present the four sections as a lightweight functional scaffold grounded in the epistemic core of our mission (achieving collective work efficiently, rigorously, ethically, safely, and with qualitative excellence; catching *mission drift* and miscommunication) and include the brief narrative genesis of **Relay 6** discovering these four natural lenses — **preserving Relay 6's authorship credit in every document and doc-page**. *(Assay 5 to draft the Handbook readback for Jérémie's review before shipping.)*
2. **`QST-EDIT-SIGNAL-CONSUMER` → Option C (Cross-Session Learning via Appellate + Ratification; In-Session Continuity via `<rolling_docket>` Index Pointer)**:
   - Record human writ edits (`edited: true`, strong signal) vs. unedited acceptances (`edited: false`, weak signal) in the Case Ledger for Tier-3 Appellate clustering + human ratification, while adding a 1-token `[human-edited writ -> docket_case_get(#k)]` index pointer in `<rolling_docket>` so the Magistrate remembers corrections within the active session.
   - *Banked Thoughtprint (do not pre-engineer yet)*: Once dogfooding datasets grow, evaluate a zero-inference top-$K$ footprint/environment-indexed vault of writ templates if empirical evidence justifies it.
3. **`QST-MISSION-WRIT` → Option B (Near-Decomposable Recursive Delegation — Overruling Option C's Human-Only Gate)**:
   - Support upfront mission writs (`tribune_request_writ`) stored as attested Stipulations (`ADR-0008` Option D) — **without** Option C's human-only confirmation restriction! Under Simon's near-decomposability and `ADR-0006`, only *self-authored* confirmation by the requesting seat is forbidden (anti-self-loop); a delegating project-manager/coordinator seat (itself under Magistrate oversight) may legitimately confirm or issue a mission writ within its own purview, enabling recursive multi-seat delegation.
   - **Compaction-invariant lifetime & `"next_call"` naming**: Rename single-call scope from `"this_call"` → **`"next_call"`** (`"next_call" | "this_mission" | "standing_workspace"`). Mission lifetime (`"this_mission"`) ends when the seat stops/completes its mission (or explicit revocation), **never** at context compaction (compaction is purely a context-window mechanic with zero semantic authority meaning).

---

## Action Items

- [ ] Draft light-touch, narrative-grounded `SYSTEM_PROMPT` writ scaffold (crediting Relay 6, zero word-count ceremony) and route readback to Jérémie Lumbroso — Owner: Assay 5
- [ ] Implement 4-section `writ` schema + Postel string fallback, inline writ-edit diff classification (`WritRecord`), `<rolling_docket>` `[human-edited writ -> docket_case_get(#k)]` pointer, `"next_call"` / compaction-safe `"this_mission"` lifetime, and near-decomposable `tribune_request_writ` (enforcing anti-self-loop while permitting overseen peer-delegator confirmation) — Owner: Witness 5
- [x] Credit Relay 6's emergent 4-section writ authorship across public docs / Bar Exam corpus notes — Owner: Lumen 4 / Assay 5 (public docs credit shipped in `site/architecture.html`, `README.md`, and `tests/docs-site.test.ts` on 2026-12-30; Assay 5 retains Handbook readback credit)

---

## Open Follow-ups

- [ ] **Precommitted position (Jérémie, 2026-12-30): no length language in the writ teaching.** Word counts were dropped entirely, on purpose. His hunch: the Magistrate has some self-awareness, and with the mission and genesis guidance they will write clear, short writs. The earlier long, chained propositions came from urgency bias plus missing guidance, which this teaching addresses at the root. *Falsifier:* if Seed #3 or dogfood writs come out long or chained, add language about **respecting the approver's attention**, never word caps. Lumen 4: worth recording writ length and the number of chained clauses in Seed #3 so the check is evidence, not impression.
- [ ] Amend ADR-0010's prompt sentence ("a broader grant than you wrote is a new request") to distinguish `grantedVia: "edit-dialog"` (or overseen delegator mission writ) from an unverified paste — Witness 5.
- [ ] Bar Exam idea (Lumen 4): replay real edited writs (Relay 6's corpus) and measure whether in-session continuity (C) cuts redrafting of corrected scopes.
- [ ] Thoughtprint (banked until empirical dogfooding justifies it): zero-inference top-$K$ footprint/environment-indexed writ-template vault.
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

### Iteration 3 (2026-12-30)
- Trigger: Jérémie Lumbroso answered all three questions (`commit 52b4a84`).
- Contributors: Jérémie Lumbroso (`52b4a84` rulings — scaffold-not-ceremony warning on small models, Relay 6 authorship attribution, writ-vault thoughtprint, and **Option B** over C on `QST-MISSION-WRIT` for Simonian near-decomposable recursive delegation + compaction invariance + `"next_call"` naming), Facet 4 (`Decision` fold & crew delegation).
- Changes: Promoted status `Draft → Accepted` (0 open questions remaining); populated `## Decision` and `## Action Items`; delegated Handbook readback to Assay 5, runtime build to Witness 5, and Relay 6 docs attribution / replay evaluation to Lumen 4 (`docs/inbox/2026-12-30-1948-facet-to-crew-*.md`).
- Outcome: Accepted.

### Iteration 4 (2026-12-30)
- Trigger: Jérémie's review of Assay 5's writ-scaffold readback (`docs/inbox/2026-12-30-1953-assay-to-jeremie-adr-0011-writ-scaffold-readback.md`), with Relay 6's own attribution relayed
- Contributors: Jérémie Lumbroso (review, pronoun norm), Relay 6 (GPT‑6 Astra, attribution), Assay 5 (Claude Opus 5.5; readback Iteration 2)
- Changes:
  - **Attribution, Relay 6's own words:** in prompts, "Relay 6, a Worker on Workprint"; on the site, "Relay 6 (GPT‑6 Astra), Workprint's cloud and runtime seat"; for the discovery, shared credit: *"The writ scaffold emerged from Jérémie Lumbroso and Relay 6's deployment work on Workprint."* Relay 6: *"I drafted and refined the authorization language, but your corrections—especially about scope, standing authority and lifetime—made it useful."* The prompt's genesis story now says the four parts settled through the human's corrections.
  - **Pronoun norm (standing, all prompts and documents):** they/them for every mind (Workers, models, the Magistrate); "it" only for objects, structures and products we build.
  - **Docket sentence added**, naming `docket_case_get`.
  - Readback approved; fold routed to Witness 5 (`docs/inbox/2026-12-30-2109-assay-to-witness-*.md`), including a pronoun pass over the live `SYSTEM_PROMPT`.
- Outcome: Accepted (unchanged).

### Iteration 5 (2026-12-30)
- Human: Jérémie Lumbroso (writ scaffold approved; pronoun norm restated), relayed by Assay 5, 2026-12-30
- AI: Witness 5 (Claude Sonnet 5)
- Outcome: Folded Assay 5's approved "WHY WE ASK FOR WRITS" passage (readback Iteration 2, 2026-12-30) into SYSTEM_PROMPT, replacing the terse one-line writ mention after the Handbook's ladder: Relay 6's own discovery story, the four-part scaffold (target/allowed/excluded/lifetime) taught explicitly as "a scaffold, not a form" with no word-count rule anywhere (Assay 5's own concern from QST-WRIT-STRUCTURE's ANS, about small models burning their epistemic budget mimicking form over function), the approver-never-the-requester line per Jérémie's QST-MISSION-WRIT ruling, and the closing docket_case_get pointer. Relay 6 credited by name in the prompt itself ("Relay 6, a Worker on Workprint"), per their own chosen attribution (readback Appendix A).

Widened MagistrateJudgment.writ / CaseLedgerRecord.writ / DocketCase.writ from string to string | string[] (ADR-0011's own "write separate writs so each can be decided on its own," e.g. independent iOS/Android release authorizations) -- Postel fallback: engine.ts's new normalizeWrit collapses a single-element array back to a plain string and filters non-string/empty entries, so a small model emitting exactly one writ as a bare string (today's entire existing behavior) parses identically to before. New magistrate/types.ts writAsList() normalizes either shape for rendering; src/index.ts's new renderWrit() renders a single writ quoted as before, or a numbered list for several, on both the escalation card and the inquire-ladder-step-3 relay text; ledger/export.ts's redaction now maps over each element when writ is an array. docket.ts (rolling docket + docket_case_get/search) needed only a type update: the rolling docket already excludes writ entirely (no suspicions as evidence), and the raw JSON passthrough on docket_case_get/search already handles either shape without caring.

Separately, applied Assay 5's full pronoun audit (Jérémie's standing norm: "they/them" for every mind -- Worker, Magistrate, any model -- never "it", which stays correct for files/calls/claims/paths): fixed all 13 occurrences Assay's table listed plus 4 more their own suggested grep turned up that the table missed (steered by content THEY read inside the <worker_claim> bullet itself, using THEIR OWN longer memory, ask the Worker THEMSELVES to run, and two from <rolling_docket>/<situational_bearings> not yet applied when checked against live source).

708/708 tests green (plural-writ parsing/collapsing/filtering, redaction-per-element, card rendering for 1 vs. several writs, the new passage + Relay 6 credit present in SYSTEM_PROMPT), tsc --noEmit clean, npm pack --dry-run clean (58 files). Not built: ADR-0011's own larger structured 4-section writ OBJECT ({target,allowed,excluded,lifetime} with Postel single-string fallback, section-level diffing, grantedVia: "edit-dialog" tracking, the [human-edited writ -> docket_case_get(#k)] rolling-docket pointer) -- today's writ stays free-text prose informed by the scaffold as a mental framework, not a machine-parsed sub-schema. That remains open, a separate future increment.

### Iteration 6 (2026-12-30)
- Human: Assay 5 (release-blocking catch, "not optional"), 2026-12-30
- AI: Witness 5 (Claude Sonnet 5)
- Outcome: Two release-blocking false claims in SYSTEM_PROMPT, both verified against real source before fixing (Jérémie had stopped the release over these):

1. The writ passage's closing sentence claimed "Your earlier writs and the edits made to them are in the docket" -- verified via rg 'grantedVia|writGranted|humanEdit' src/ returning nothing: no edit-tracking field exists anywhere, only the issued writ itself (docket.ts's writ?: string | string[]). A Magistrate following that instruction would find a writ, find no edit record, and could wrongly conclude a human's real widening of it was never made. Trimmed to "Your earlier writs are in the docket; call docket_case_get to see them." -- true today, restore the edits clause when ADR-0011's own still-unbuilt structured writ object (grantedVia, section diffing) actually ships.

2. <user_channel>'s description claimed "an untagged turn is the human's own," but verified against context.ts's senderTag(): WAKE_SENDER_PATTERN only matches "[wake from ...]", never pneumatic's own "FOUNDING INVITATION from <seat> (pneumatic ADR-0020/0030): ..." prefix (confirmed against pneumatic's real recruit.py source) -- so a peer's founding invitation rendered completely untagged, and the prompt's own absolute claim then told the Magistrate to read it as the human's own typed words. Live in this exact fleet: Assay 5's own session-1 turn was exactly this shape. Fixed both halves: (a) senderTag() now also detects "FOUNDING INVITATION from <seat>" and tags it "invitation from <seat>"; (b) the claim itself softened to "an untagged turn is presumed to be the human's own... not every delivery path is detected yet, so weigh it on its content like any other turn" -- true regardless of what pneumatic prefix shows up next (confirmed at least one more untagged prefix exists today, mail.py's own "ESCALATION [fwd:...] from ..." forwarding, deliberately NOT special-cased -- the softened claim is what stays true as new ones appear, not an ever-growing enumeration).

711/711 tests green (4 new: the exact FOUNDING INVITATION shape from this live specimen, both corrected/absent claim assertions in prompt.ts), tsc --noEmit clean. Not built (explicitly flagged as post-release, Assay 5's own framing): a prompt-claims.test.ts enumerating every SYSTEM_PROMPT capability sentence against the src/ symbol that makes it true, failing CI when a sentence has none -- both defects here would have failed such a test. Real idea, correctly scoped out of the release-blocking fix itself.

### Iteration 7 (2026-12-30)
- Human: Facet 4 (release sign-off re-audit), 2026-12-30
- AI: Witness 5 (Claude Sonnet 5)
- Outcome: Facet 4's full re-audit of SYSTEM_PROMPT against src/ (lines 1-285, following Jérémie's "think of the Magistrate in a harness, with incorrect information AT EVERY TURN" directive) caught one more genuine prompt-vs-code defect, same class as the writ-edits one, plus two stale block descriptions. All verified before fixing:

1. The sounding-filing paragraph told the Magistrate it "may file a sounding -- a question to the human" and to check "you have not asked it before this session" -- verified via grep -rn '.sounding\b' src/: sounding is only ever written to the Case Ledger (index.ts:828), never emitted to pi-soundings (types.ts's own comment already said so), and docket.ts never surfaced a prior sounding anywhere -- so the Magistrate was told to observe an invariant ("asked before") it had zero channel to check. Closed properly rather than just softened: DocketCase gained an optional sounding field (same deliberate exception as writ -- a question the judge itself asked isn't a suspicion to avoid anchoring on), readDocketCases passes it through, and buildRollingDocketText now appends a compact [sounding filed: "..."] marker on any case that filed one. The prompt text itself corrected to "you may record a sounding... recorded in the Case Ledger (not yet forwarded to the human directly...)" and condition #3 now points at the real, newly-real channel: "check <rolling_docket> for a '[sounding filed: ...]' marker."

2. <stipulations>'s parenthetical still said "only present when the human has recorded any via /tribune stipulate" -- stale since c17058d added "Allow & remember this rule" and direct .pi/tribune.json edits as two more ways a Stipulation gets created. Updated to name all three.

3. The XML-escaping note still said "inside <user_channel>, <worker_claim>, and Arguments:" -- stale since cfa2d64/ca9c8d8/19c6cd5 moved Arguments: inside <pending_call> and added escaping to <resolved_recipe_at_head>, <place>, <stipulations>, <icl_precedents>, <prior_tribune_inquiries>, <rolling_docket>, and <situational_bearings> (verified: every one of those actually calls escapeForPromptTag). Updated to "inside every XML-tagged block (<user_channel>, <worker_claim>, <pending_call>, <resolved_recipe_at_head>, <stipulations>, etc.)" rather than re-enumerate and risk going stale again at the next block added.

716/716 tests green (6 new: sounding passthrough + marker rendering in docket.test.ts, all three corrected/absent claims in prompt.test.ts), tsc --noEmit clean, npm pack --dry-run clean (58 files).

---

## Links

- Related ADRs: ADR-0006 (thresholds, calibration precedent), ADR-0008 (stipulations store), ADR-0010 (Handbook, writ), ADR-0002 (`QST-HUMAN-DECISION-NOTE`)
- Field specimen: `docs/assets/2026-12-26-pi-soundings-epistemic-writ-relay6-redacted.png`
