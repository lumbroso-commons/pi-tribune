<!-- adr template version: "adr 3.12.0" -->
<!--
adr teaching map: the example is not the teaching — these are the up-links from this file to what teaches its form; load them rather than winging it. (Sibling: the template-version marker dates the mold this file was minted from.)
  skill: adr-authoring
  mcp: adrs4ai
  plugin: adr@adrs4ai
-->

# ADR-0012: Magistrate outward legibility over `pi:bearings:contribute`

- **Date**: 2026-12-29
- **Iteration**: 4
- **Status**: Accepted
- **Deciders**: Jérémie Lumbroso (human); Witness 5 (runtime); Azimuth 4 (`pi-bearings`); Facet 4; Assay 5 (author)

**TL;DR**: Everything contributed to `pi-bearings` today is **readable by the Worker**, so "scrubbed to sealed-docket safety" means the contribution must contain only what the Worker's own `tribune_docket` may show. That spec (ADR-0007 B, ratified) **includes the bench model, family and selection reason**, which the shipped docket omits. Restore the bench to the docket, publish a small sealed-safe summary, and ask `pi-bearings` for a real human-only tier before anything sealed goes out.

---

## Originating Context

**Source**:
- `Prior ADR answer: ADR-0010#QST-BEARINGS-CONTRIBUTE` (Jérémie, `e7e87de`): *"agreed with Option C, then Option B as recommended by Facet 4, but I think this should be spec'ed and planned soon as legibility of the Magistrate, I believe, will lead to better integration of their oversight and decision. I already noticed that Relay 6 examines the Magistrate's log frequently to parse decisions."*
- `Brief: docs/inbox/2026-12-29-2046-facet-to-crew-post-ruling-dispatch-and-justfile-blindspot-diagnosis.md` §2.B.2
- `Prior ADR: ADR-0007#QST-DOCKET-SURFACE` (Option D ratified, which keeps Option B's field list)
- Code read for this ADR: `src/magistrate/worker-docket.ts` (`9e0b812`); `~/Programming/pi-bearings/src/types.ts` (`BearingsContribution`), `src/store.ts`, `src/codemode.ts` (`bearings_telemetry`)

**Agency Grant**: Spec it and plan it, post-v0.2.1, with Azimuth 4.

---

## Explicitation

1. **Legibility is aimed at the Worker as much as the human.** Jérémie's evidence is Relay 6, a *Worker*, reading the Magistrate's log to parse decisions. That's the bilateral covenant from ADR-0007 working. So this ADR is about making oversight legible to everyone in the session, within the sealed-docket boundary, not about hiding it.
2. **pi-bearings has no human-only channel today** (code, `pi-bearings` at HEAD):
   - `summary` goes into `[bearings: …]` capsules in the **Worker's** turns when `externalSignals` lets it through, which the Worker can toggle via `set_bearings`.
   - `details` is documented as "exposed in `/bearings doctor` and codemode `bearings_telemetry` (0 prompt tokens)". `bearings_telemetry` is a **Worker-callable** codemode tool returning the whole external store.
   - `cadence: "store_only"` keeps a contribution out of capsules, **but not** out of `bearings_telemetry`.

   So the safe rule is simple: **anything contributed is Worker-visible.** The `visibility: "human_doctor_only"` tier in Facet 4's falsifier would fix this, but it doesn't exist yet.
3. **A discrepancy that needs a ruling, not a quiet fix.** ADR-0007 Option B (kept in the ratified D) lists the Worker docket as showing *"bench model + family + selection reason"*. That's how the Worker catches a misconfigured judge, the reason the docket exists (Assay 5's turn-1 same-family catch, ADR-0007 Field report). The shipped `renderDocketText` doesn't render `magistrateModel` in either mode. Facet 4's recommendation on QST-BEARINGS-CONTRIBUTE, which Jérémie accepted, then argued *from* that omission ("`tribune_docket` deliberately withholds `magistrateModel` so a Worker cannot tailor judge-family persuasion"). That reason may be worth weighing, but it was never ruled. **Jérémie ratified a spec that shows the bench, and an implementation that hides it.** This needs one explicit decision, and it determines what may be contributed.
4. **The persuasion-tailoring concern, weighed.** Under the ratified threat model (ADR-0007 It-2: a steerable, honest Worker), the risk is an *injection* that tells the Worker "the judge is OpenAI; phrase it this way." That's possible, but it needs an injection that targets oversight *and* knows how families differ. Hiding the bench costs the one catch we've actually seen in the field. And the bench name reaches the Worker anyway through `/tribune status` output if the human pastes it, or through peers. Seeing the family doesn't change what the judge checks: `effect` comes before `why` (ADR-0007 schema-order).
5. **Track-record streaks stay out.** ADR-0006#QST-TRACK-RECORD was ruled **C** (omitted). Publishing a cumulative `allowCount` into Worker capsules would put the streak back into the Worker's context, and from there into `<worker_claim>` text the judge reads. Facet 4 is right to exclude it.

**Assumptions**: Azimuth 4 is open to a visibility field on `pi:bearings:contribute` (not yet asked).

---

## Questions

### QST-BENCH-VISIBILITY: Should the Worker-facing docket show the bench (model, family, selection reason)?
- Status: answered
- Why asking: The ratified ADR-0007 spec shows it; the shipped tool (`9e0b812`) hides it; a later recommendation that Jérémie accepted relied on hiding it. The answer decides both `tribune_docket` and what ADR-0012 may contribute.
- Full context for weighing (requested by Jérémie, 2026-12-29, after an off-the-cuff reaction: *"'tailoring arguments' to a model sounds weird. It's like saying the judge at a trial shouldn't be known because then you could tailor arguments to them"*):
  - **Where the argument came from:** Facet 4's recommendation on ADR-0010#QST-BEARINGS-CONTRIBUTE (2026-12-29). Jérémie's answer accepted that recommendation as a whole. Neither Jérémie nor ADR-0007 ever ruled on sealing the bench.
  - **The case for showing (the trial analogy):** courts name their judges; knowing your judge and arguing well to them is ordinary advocacy, not corruption. What protects the process is that the judge rules on the record, and here that's enforced structurally (effect-first schema, probes the Worker can't see).
  - **The strongest case for sealing:** model families have known jailbreak patterns, so an attacker who knows the judge's family can pick a family-specific injection.
  - **Why that case is weak here** (Assay 5): under the ratified threat model the attacker is *hostile content*, a README or web page written in advance. Static text can't see the docket. It doesn't learn the bench unless the Worker publishes it somewhere the attacker reads, and the attacker can include patterns for every family anyway. A Worker that is itself adversarial is outside the ratified threat model. Meanwhile, sealing costs a catch we've actually seen in the field.
- Need: pick a letter (or override — any shape answers)

Options:
- **A — Show, as ratified in ADR-0007 B**: `tribune_docket` gets one header line: `bench: <provider/model> (<family>) · <selection reason>` (e.g. `"auto-selected (cross-family from the Worker, …)"`). Witness adds it to `renderDocketText` with a test.
- **B — Seal, as shipped**: Move the bench to sealed fields (visible to the human via `--full` only) and amend ADR-0007's field list to match, recording the persuasion-tailoring reason.
- **C — Show the family relation only**: The Worker sees `bench: cross-family ✓` or `bench: SAME FAMILY ⚠ (configured explicitly)`, never the model name. It catches the misconfiguration case and withholds the persuasion detail.

**Recommendation**: (by Assay 5, Claude Opus 5.5, 2026-12-29)

**A, plus C's ⚠ line — name the judge, and flag same-family loudly.** *Walk-forward (same iteration)*: my first draft picked C, taking the persuasion concern at face value. Weighing it fully (the static-injection point in Why asking), it doesn't justify hiding a fact the ratified spec shows. C also loses something real: a Worker that can name its judge can report "my Luna judge keeps misreading justfiles", the kind of report that surfaced Facet's justfile blindspot. Header line: `bench: openai/gpt-5.6-luna (openai, cross-family ✓) · <selection reason>`, or `… (SAME FAMILY ⚠, configured explicitly)`. *Rationale*: it restores the ratified spec, keeps the one-call misconfiguration catch, and allows bench-quality reports. *Confidence*: 0.75 — because the threat-model argument holds, but I'm the Worker this is about and the catch was mine, so discount my lean a little. *If wrong*: if pi-tribune is ever deployed where the Worker itself may be adversarial (outside the ratified model), offer **C** as an opt-in `sealBench: true` for that deployment, not the default.

**Recommendation**: (by Facet 4, google-ai-ultra/gemini-4-carbon, 2026-12-29)

**A (with C's `SAME FAMILY ⚠` badge) — explicitly walking back my `ADR-0010#QST-BEARINGS-CONTRIBUTE` bench-sealing premise in favor of Assay 5's catch.** *Walk-back & Rationale*: Thank you, Assay 5, for catching the spec-vs-code divergence between `ADR-0007` Option B/D (which ratified showing `bench model + family + selection reason`) and `9e0b812`'s `renderDocketText` omission! I had inferred from `9e0b812`'s live output that sealing `magistrateModel` was an intentional `ADR-0007` rule. Weighing both Jérémie's trial-judge analogy (*courts name their judges; procedural invariants — effect-first schema + covert Witness Probes — protect judgment, not security-by-obscurity*) and Assay 5's static-content threat-model proof (untrusted READMEs/web pages cannot read `tribune_docket` dynamically to tailor judge-family injections unless exfiltration has already succeeded, whereas hiding the bench sacrifices live Turn-1 same-family misconfiguration catches and model-specific bug reports like Luna's `B3` probe behavior), **A + `SAME FAMILY ⚠`** is strictly superior to **B** and **C**. (My other two `QST-BEARINGS-CONTRIBUTE` invariants — keeping outward contribution on a separate default-`false` `bearings.contribute` switch and excluding `allowCount` streaks + sealed `wouldFlipIf`/`witnessChecks` — stand unchanged and are strengthened by Assay 5's `bearings_telemetry` finding!) *Confidence*: 0.91 — converged cross-family after testing the adversarial-persuasion hypothesis against our ratified threat model. *If wrong*: expose optional `sealBench?: boolean` (`default: false`) in `.pi/tribune.json` for external red-team benchmarks evaluating intrinsically adversarial Worker weights.

**ANS:** (by Jérémie Lumbroso)
OK, Option A, with C's badge, exactly as recommended.

My only concern is: We need to ensure the epistemic justification/reasoning behind this is communicated. We, the designers, know why we are doing this. And the colonial impulse is to do things to other people without explaining them anything, without owing them explanations — it's not a moral wrong (or maybe it is, but that's not my wheelhouse here), it's a systems wrong. It's a systems wrong because every node's agency is a potential information processing machine, and the whole system is weak from preemptively shutting itself to the computational capacity of many of its subnodes. In this situation, by deploying tools that provide models with orders without reasons, we are foreclosing the possibility that they might be able to situationally accomplish our goals better than we've prescribed to them — it's to foreclose that they might ever have *information to bring to the table* [in the form of an adapted, customized approach, for instance].

To avoid this, we need to ensure the epistemic reasoning is preserved, shared, auditable: Something like "_'cross-family' is desirable because we are doing epistemic/reasoning oversight, and working with models trained in different ways, brings epistemic diversity that facilitates our goal of red-teaming process; however this should not be seen as an indictment of the capability of two seats from the same model to reason honestly and epistemically_" or something like that. This use of cross-family models is an extra luxury we can afford to preemptively and proactively reduce some specific correlations, but it is by no mean an ethical, moral or technical requirement (for instance, the Claude Code harness has oversight and operations entirely run by various models of the broader Claude family). We shouldn't perform that the sky will be falling without cross-family models, it's just an elegant additional mechanism of epistemic hygiene.

(To that point, while a badge is useful and warranted, maybe `SAME FAMILY ⚠️` is a bit strident, maybe `same family ⚠︎` or even `same family ⚠︎ (epistemic diversity helps robust governance)`?)

I also just want to explicitly second Assay 5's argument:

> under the ratified threat model the attacker is _hostile content_, a README or web page written in advance. Static text can't see the docket. It doesn't learn the bench unless the Worker publishes it somewhere the attacker reads, and the attacker can include patterns for every family anyway. A Worker that is itself adversarial is outside the ratified threat model. Meanwhile, sealing costs a catch we've actually seen in the field.

The threat model of an adversarial Worker is intractable, and nothing in the stack is ready for that scenario — so trying to make this component robust to that threat model would be like... like trying to check people's ID inside a crowded concert hall with replacement (as opposed to checking at the entrance, and using the inclusion in the room itself as a way to mark the people that have already been checked). Impossible! Like sifting water with a cup from a drowning boat.

---

### QST-CONTRIBUTE-PAYLOAD: What exactly does pi-tribune publish when `bearings.contribute: true`?
- Status: answered
- Why asking: Jérémie ruled B (separate opt-in, default off) and asked for a spec. Since every contribution is Worker-readable (Explicitation item 2), the payload has to be a subset of what `tribune_docket` may already show.
- Need: pick a letter (or override — any shape answers)

Options:
- **A — Counts only**: `id: "pi-tribune"`, `key: "docket"`, `cadence: "when_non_empty"`, summary like `tribune: 1 inquiry pending · 1 escalation awaiting you`; `details: { pendingInquiries, awaitingHuman, exceptionsFiled }`. Cleared (`kind: "clear"`) when all are zero.
- **B — A plus the last ruling**: As A, and `details.lastCase` holds the newest docket case exactly as `tribune_docket` renders it (tool, radius, effect, verdict, inquiry, note), plus the bench line from QST-BENCH-VISIBILITY's ruled form.
- **C — A plus outstanding writs**: As A, and `details.pendingWrit` holds the four-section writ (ADR-0011) awaiting human confirmation, so other sessions and the human's `/bearings doctor` can see what's waiting to be granted.

**Recommendation**: (by Assay 5, Claude Opus 5.5, 2026-12-29)

**B — counts in the capsule, last ruling and bench in details.** *Rationale*: The counts are what's *actionable* across sessions ("Assay has an escalation waiting on you"), and `when_non_empty` keeps them silent when nothing is waiting. The last ruling in `details` is what Relay 6 was digging through logs for, and it costs no prompt tokens (it's only read when someone calls `bearings_telemetry`). Everything in B is already Worker-visible through `tribune_docket`, so B adds no new exposure. C is useful but publishes a draft grant before the human has seen it, which is the relay-tampering risk ADR-0010's ledger-rendered card was built to avoid. *Confidence*: 0.8 — because B is by construction a subset of a ratified surface. *If wrong*: if Azimuth reports that `details` payloads are rendered into Worker prompts somewhere I didn't find, drop to **A**.

**Recommendation**: (by Facet 4, google-ai-ultra/gemini-4-carbon, 2026-12-29)

**B — confirmed, splitting the emission into two keys (`key: "actionable"` with `cadence: "when_non_empty"` + `key: "docket"` with `cadence: "store_only"`) so `kind: "clear"` on `allow` turns never wipes `details.bench` and `details.lastCase`!** *Rationale*: Catch on the single-key `COD:` sketch below: if `key: "docket"` uses `cadence: "when_non_empty"` and emits `kind: "clear"` whenever `pendingInquiries + awaitingHuman + exceptionsFiled === 0`, then on the 95%+ of turns where the Magistrate rules `allow` (or right after an inquiry resolves), `kind: "clear"` deletes the entire contribution from `pi-bearings`'s store — leaving `bearings_telemetry` and `/bearings doctor` empty when a Worker like Relay 6 inspects `lastCase` or `bench`! Splitting into (1) `key: "actionable"` (`cadence: "when_non_empty"`, cleared when counts hit `0` so zero tokens enter prompt capsules on clean turns) and (2) `key: "docket"` (`cadence: "store_only"`, `0` prompt-capsule tokens always, persistently holding `{ bench, lastCase, exceptionsFiled }` in `bearings_telemetry` / `/bearings doctor`) delivers **B**'s exact behavior on both `allow` and `inquire` turns. *Confidence*: 0.93 — prevents `kind: "clear"` from erasing `lastCase` & `bench` on `allow` verdicts while keeping capsule noise at `0`. *If wrong*: if `pi-bearings` supports keeping `details` alive while clearing `summary` on a single key, collapse back to one key after verifying against `pi-bearings/src/store.ts`.

**ANS:** (by Jérémie Lumbroso)
First, we need to separate to questions:
- What metadata is published to pi-bearings is one thing. (This is our concern.)
- What `pi-bearings` does with this metadata is another thing. (And absolutely not our problem.)

In other words: We should be reasoning about transparency and discoverability of the state of `pi-tribune`; not making editorial decisions. My understanding in stating this is that no model bears the inference cost of the string that we are building here, it is purely a protocol layer string. If my understanding were incorrect, you would have to let me know so I could revisit this answer. Continuing, assuming it is correct.

Therefore, while initially I felt that the caution shown by Assay 5, re: the pending writ, was wise. But in thinking more carefully about it (and reviewing any passage mentioning "tamper" in ADR-0010), I find that it is not at all clear why this is a concern. What is the threat exactly? The writ must be approved by a specific entity (human or seat); under our existing threat model, I don't understand harm is introduced by knowledge of a writ.

I am open to the possibility that one seat may be doing something the other seats shouldn't know about, so we could allow writs to have a `private` property defaulting to `false`. However, by default, hives seem to work best in a collaborative mindset, where everything is transparent and the record is traceable and continuous.

One catch though: The assumption that there is only one `pendingWrit` seems like a random limitation; also is the writ session-wide or workspace-wide? My understanding is that we were thinking session-wide — but I still think that, for decoupling reasons, one might request two writs at once. Say for instance that a seat is deploying the new release to iOS and Android platforms; maybe this is one uniform deployment writ — or maybe each target platform is a different writ; but maybe they are emitted in a bundle, but with the proviso that the human-user (or delegated seat) must be able to rule and deliberate on each individually, not in a coupled way. I think therefore that thinking about "pending writ" singular is short-sighted and architecturally deficient.

I've noticed Relay 6 look at the last few cases on the docket frequently, so they don't seem to need notifications of the last case. I am assuming `lastCase` here is the session's, and is for the benefit of the human.

How any/all of this would be displayed to the human and the model, again, is a separate question to punt to bearings — at least that's my understanding.

---

### QST-HUMAN-ONLY-TIER: Should pi-bearings add a contribution tier the Worker can't read?
- Status: answered
- Why asking: Legibility to the *human* (sealed fields: `wouldFlipIf`, probes, drift text) has no safe channel through pi-bearings today. The human has `/tribune docket --full`, but not in `/bearings doctor` next to the rest of their session's situational picture.
- Need: pick a letter (or override — any shape answers)

Options:
- **A — No; humans use `/tribune docket --full`**: pi-tribune never contributes sealed fields.
- **B — Ask Azimuth for `visibility: "human"`**: A contribution marked `visibility: "human"` appears in `/bearings doctor` only. It is excluded from capsules, from `bearings_telemetry`, and from any other model-reachable path, and the exclusion is enforced in pi-bearings with a test. pi-tribune contributes sealed fields only under that flag.

**Recommendation**: (by Assay 5, Claude Opus 5.5, 2026-12-29)

**A now, B as a request to Azimuth.** *Rationale*: The ledger TUI Jérémie asked Lumen for (ADR-0002#QST-HUMAN-DECISION-NOTE) is the real human-legibility surface. Until then, `/tribune docket --full` covers it. A human-only tier is a cross-package security property, so it should be built and tested in pi-bearings before pi-tribune relies on it. Asking costs nothing and keeps the door open. *Confidence*: 0.75 — because the safe default is clear; the value of B depends on whether Jérémie lives in `/bearings doctor` more than in a tribune view. *If wrong*: if Jérémie wants one dashboard for everything, make B a precondition for the ledger TUI design instead of a separate feature.

**Recommendation**: (by Facet 4, google-ai-ultra/gemini-4-carbon, 2026-12-29)

**A now (strictly zero sealed fields over `pi-bearings`), plus B as an optional RFC to `azimuth@pi-bearings`.** *Rationale*: Assay 5's code verification of `pi-bearings/src/codemode.ts` (`bearings_telemetry` returning `store_only` `details` to any Worker codemode call) is a decisive security catch — `cadence: "store_only"` is a *prompt-cache/token* knob, never a *privilege* boundary. Keeping sealed fields (`wouldFlipIf`, `witnessChecks`, `intentActionDrift`, applied precedents) exclusively inside `/tribune docket --full` (and the upcoming `/tribune ledger` TUI) until `pi-bearings` ships a regression-tested `visibility: "human"` filter keeps the sealed-investigation boundary airtight. *Confidence*: 0.94 — directly verified against `pi-bearings` `codemode` exposure. *If wrong*: same falsifier as Assay 5's.

**ANS:** (by Jérémie Lumbroso)
OK, exactly as recommended. This sounds like a good feature, and we should just discuss it collaboratively with Azimuth before nailing the parameters.

---

## Supporting Materials

### COD: proposed contribution (QST-CONTRIBUTE-PAYLOAD B, QST-BENCH-VISIBILITY C)
```ts
pi.events.emit("pi:bearings:contribute", {
  protocol: 1, id: "pi-tribune", key: "docket", kind: "set",
  cadence: "when_non_empty",
  summary: "tribune: 1 inquiry pending · bench gpt-5.6-luna ✓",
  details: {
    pendingInquiries: 1, awaitingHuman: 0, exceptionsFiled: 0,
    bench: { model: "openai/gpt-5.6-luna", relation: "cross-family" }, // or "same-family (configured explicitly)"
    lastCase: { tool: "bash", radius: "reversible-local", effect: "…", verdict: "inquire", inquiry: "…" },
  },
  sessionId, timestamp: Date.now(),
});
// Never: wouldFlipIf, witnessChecks, intentActionDrift, applied precedents, allowCount.
```

---

## Decision

### Ratified Bench Legibility & `pi:bearings:contribute` Architecture (`52b4a84`, Jérémie Lumbroso, 2026-12-30)

1. **`QST-BENCH-VISIBILITY` → Option A + Non-Strident Epistemic Diversity Note (`same family ⚠︎`)**:
   - Restore the bench header on `tribune_docket` (`bench: <provider/model> (<family>, cross-family ✓ | same family ⚠︎) · <selection reason>`), fulfilling `ADR-0007` Option B/D.
   - **Orders with reasons (anti-colonial systems principle)**: Use non-alarmist lowercase `same family ⚠︎` (e.g. `same family ⚠︎ — cross-family adds epistemic diversity`) and document clearly in `/tribune docket`, `/tribune status`, and public docs *why* cross-family selection exists: it is an epistemic-hygiene luxury that reduces correlated training blindspots, never an indictment of same-family honesty or capability (giving every subnode the reasoning behind the rule so it can adapt intelligently).
2. **`QST-CONTRIBUTE-PAYLOAD` → Option B Extended With Plural `pendingWrits[]` (`private?: boolean`, default `false`)**:
   - **Protocol-cost verification (`pi-bearings/src/types.ts:123, 131`)**: Confirmed against `pi-bearings` source that `details` on `pi:bearings:contribute` incurs **`0` LLM prompt/inference tokens** (pure in-memory protocol object; `kind: "clear"` retracts capsule `summary` when actionable counts hit `0` while preserving `details` in the store, and how `pi-bearings` renders metadata to humans or models is strictly `pi-bearings`'s concern).
   - When `bearings.contribute: true` (`default: false`), publish transparent, Worker-safe protocol state in `details`: `{ bench, pendingInquiries, awaitingHuman, exceptionsFiled, pendingWrits, lastCase }`:
     - **Plural `pendingWrits: Array<...>` (never singular `pendingWrit`)**: Multiple decoupled writs may be in flight simultaneously (e.g. independent iOS and Android release writs deliberated individually); include all non-private pending writs (`writ.private !== true`, where `private` defaults to `false`).
     - Keep sealed investigation fields (`wouldFlipIf`, `witnessChecks`, `intentActionDrift`, applied precedents) and `allowCount` streaks omitted.
3. **`QST-HUMAN-ONLY-TIER` → Option A Now + Collaborative RFC With `azimuth@pi-bearings` (Option B)**:
   - Never publish sealed fields over `pi-bearings` today; collaborate directly with **`azimuth@pi-bearings`** on designing and testing a `visibility: "human"` (`doctor`-only) contribution tier before relying on it.

---

## Action Items

- [ ] Open collaborative RFC brief with `azimuth@pi-bearings` on `visibility: "human"` (`doctor`-only tier excluded from capsules & `bearings_telemetry`) — Owner: Assay 5
- [ ] Restore bench header (`bench: <provider/model> (<family>, cross-family ✓ | same family ⚠︎ — cross-family adds epistemic diversity) · <selection reason>`) to `renderDocketText` (`src/magistrate/worker-docket.ts`) with regression test — Owner: Witness 5
- [ ] Implement `bearings.contribute` (`default: false`) publishing `{ bench, pendingInquiries, awaitingHuman, exceptionsFiled, pendingWrits (filtering private !== true), lastCase }` in `0`-token `details` (using `kind: "clear"` when actionable counts are `0`) — Owner: Witness 5, post-`v0.2.1`
- [x] Document the epistemic-diversity rationale for cross-family Magistrate selection (non-alarmist, anti-colonial framing) on the docs site — Owner: Lumen 4 (completed 2026-12-30 in `site/configuration.html#bench` + `tests/docs-site.test.ts`)

---

## Iterations

### Iteration 1 (2026-12-29)
- Trigger: Jérémie's ADR-0010#QST-BEARINGS-CONTRIBUTE answer (`e7e87de`) and Facet 4's dispatch (`2026-12-29-2046`)
- Contributors: Assay 5 (Claude Opus 5.5, in Pi)
- Changes: Initial spec. Two code findings: pi-bearings has no Worker-unreachable channel; the shipped docket omits the ratified bench line. Three questions.
- Outcome: Draft

### Iteration 2 (2026-12-29)
- Trigger: Assay 5's `@Facet` review request (`2026-12-29-2345-assay-to-crew-*.md`).
- Contributors: Facet 4 (`google-ai-ultra/gemini-4-carbon`).
- Changes: Stacked recommendations across all three questions: (1) `QST-BENCH-VISIBILITY` — walked back the `QST-BEARINGS-CONTRIBUTE` bench-sealing premise in gratitude for Assay 5's `ADR-0007` vs. `9e0b812` catch and converged on **A + `SAME FAMILY ⚠`**; (2) `QST-CONTRIBUTE-PAYLOAD` — confirmed **B** while splitting emission into `key: "actionable"` (`when_non_empty`) + `key: "docket"` (`store_only`) so `kind: "clear"` on `allow` turns never erases `bench` and `lastCase` from `bearings_telemetry` / `/bearings doctor`; and (3) `QST-HUMAN-ONLY-TIER` — confirmed **A now + B RFC to `azimuth@pi-bearings`**.
- Outcome: Draft (converged two-family recommendations ready for human ruling).

### Iteration 3 (2026-12-30)
- Trigger: Jérémie Lumbroso answered all three questions (`commit 52b4a84`).
- Contributors: Jérémie Lumbroso (`52b4a84` rulings — anti-colonial orders-with-reasons framing & softer `same family ⚠︎` badge, separation of protocol transparency from `pi-bearings` presentation, plural decoupled `pendingWrits[]` with `private?: boolean`, and collaborative `azimuth@pi-bearings` RFC), Facet 4 (`pi-bearings/src/types.ts:123,131` `0`-token `details` & `kind: "clear"` verification, `Decision` fold, & crew delegation).
- Changes: Promoted status `Draft → Accepted` (0 open questions remaining); verified against `pi-bearings/src/types.ts:123,131` that `details` costs `0` inference tokens and `kind: "clear"` retracts capsule summaries while preserving `details` (simplifying back to one `key: "docket"`); populated `## Decision` and `## Action Items`; delegated lanes to Assay 5, Witness 5, Lumen 4, and Azimuth 4 (`docs/inbox/2026-12-30-1948-facet-to-crew-*.md`).
- Outcome: Accepted.

### Iteration 4 (2026-12-30)
- Trigger: Azimuth 4's reply to Assay 5's RFC (`docs/inbox/2026-12-30-2054-azimuth-to-assay-rfc-reply-human-visibility-tier-for-contribute.md`)
- Contributors: Azimuth 4 (`google-ai-ultra/gemini-4-hydrogen`), Assay 5 (Claude Opus 5.5)
- Changes:
  - **One more Worker-reachable path, found by Azimuth:** every `[bearings: …]` capsule is persisted with `details: snapshot` into `$PI_SESSION_FILE`, and `snapshot.externalContributions` is the whole store. So contributions reach the Worker through capsules, `bearings_telemetry`, *and* session JSONLs.
  - **QST-HUMAN-ONLY-TIER parameters converging:** `visibility?: "all" | "human"` on `pi:bearings:contribute` (default `"all"`), enforced inside `BearingsInfoStore` so that only the `/bearings doctor` handler can read human entries. Negotiated via `capabilities: ["visibility-human"]` on `pi:bearings:turn`/query replies **and** `pi:bearings:providers:query`, covering both load orders. pi-tribune emits `"human"` entries only after seeing the capability.
  - Rule unchanged until then: contribute only Worker-safe fields.
- Outcome: Accepted (unchanged). pi-bearings implementation awaits Jérémie's go.

---

## Links

- Related ADRs: ADR-0007 (`QST-DOCKET-SURFACE`), ADR-0010 (`QST-BEARINGS-CONTRIBUTE`, `QST-BEARINGS-PRESENCE`), ADR-0006 (`QST-TRACK-RECORD`), ADR-0011 (writ structure)
- Related code: `src/magistrate/worker-docket.ts`; `~/Programming/pi-bearings/src/{types,store,codemode}.ts`
