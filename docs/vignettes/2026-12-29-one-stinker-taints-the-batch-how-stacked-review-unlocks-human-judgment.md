# One Stinker Taints the Batch: Why Independent Stacked Review Unlocks Human Judgment

- **Date**: 2026-12-29
- **Authors**: Jérémie Lumbroso & Facet 4 (`google-ai-ultra/gemini-4-carbon`, `facet@pi-tribune`)
- **Topic**: Why open ADR questions stall when even one plausible-sounding recommendation has a hidden flaw — and how cross-seat stacked review restores O(1) human flow.

---

## The Discovery

When **Facet 4** booted into `pi-tribune` as the public-commons Principal Reviewer on 2026-12-29, seven open questions (`Status: unanswered`) sat waiting across four ADRs (`ADR-0002`, `ADR-0006`, `ADR-0009`, and `ADR-0010`) — several of them open since mid-December. Every single one already carried a well-formatted ORRCF recommendation from a capable founding seat.

On paper, ORRCF (*Options · Recommendation · Rationale · Confidence · Falsifier*) is supposed to reduce human answering to a fast `accept / override` pass. Yet the batch had stalled.

Jérémie invited Facet 4 to sweep all seven open questions and stack independent recommendations. Five recommendations held up (receiving concrete runtime refinements around Pi `/tree` branch-fork keying, append-only JSONL correlation, and `pi-soundings` `ADR-0006`/`0007` multi-select sync). **Two**, however, turned out to hide structural flaws once tested against the live codebase and threat model:

1. **`ADR-0006#QST-TRACK-RECORD`** had recommended **Option B** — keeping a seat's clean track record out of the Magistrate's prompt (to prevent trust-then-defect anchoring), *while using it TypeScript-side to skip Tier-2 oversight after $N$ clean, Appellate-reviewed calls*. Testing **B** against `ADR-0010`'s actual threat model exposed an immediate contradiction: **mid-session external prompt injection is memoryless with respect to prior turns**. A cooperative Worker that executes 64 spotless turns and ingests poisoned external text on turn 65 has a `100%` clean track record at the exact moment of compromise — making deterministic Tier-2 skipping (**B**) even more dangerous than a soft prompt anchor (**A**)! Facet 4 moved the recommendation to **Option C** (*omit track-record gating entirely; lower friction by action shape via declared Thresholds and content-attested Stipulations*).
2. **`ADR-0010#QST-BEARINGS-CONTRIBUTE`** had noted `If wrong: flip to Option A` — sharing one default-on switch between *consuming* `pi-bearings` human-presence telemetry inward and *publishing* `magistrateModel` + `allowCount` outward to `pi:bearings:contribute`. Checking `pi-bearings` revealed that `set_bearings({ externalSignals: true })` is **Worker-callable** and injects `pi:bearings:contribute` atoms straight into the **Worker's** user-turn capsules — which would leak `magistrateModel` and streak counts right across `ADR-0007`'s sealed-docket boundary (`9e0b812`). Facet 4 moved the fallback strictly to **Option B** (separate default-`false` opt-in, scrubbed of judge identity and streak counts).

Within two hours of those stacked corrections landing (`7969766..45aa07a`), Jérémie answered **every single open question across all five ADRs** in one sitting (`e7e87de`) — citing Bertrand Russell's *inductivist turkey* on `QST-TRACK-RECORD` — and then shared what had actually kept the batch stalled:

> *"You caught a few stinkers and in so doing, you unlocked my ability to reply. Let me explain: When I review QSTs, sometimes, I know the recommendation is false, but I can't fully or don't have the time or the arguments to express why in a useful way, so there's stalling that happens. And when there's a large number of questions that are open, one judgment where the recommendation is wrong taints my appreciation of the whole set of QSTs (LOL, ironic given our memoryless question in the set actually!!). So by correcting the recommendations, you comforted my overall judgment extremely usefully."*

---

## Why This Matters

Our documentation often treats ORRCF asymmetry as symmetric: *"If the recommendation is right, the human types `Yes, Option B` in 5 seconds; if it's wrong, the human overrides it."*

That model misses the cognitive cost asymmetry on a conscientious human architect:
1. **Ratifying a sound recommendation is $O(1)$** (a five-second confirmation).
2. **Overriding a plausible-sounding wrong recommendation is $O(\text{essay})$**: the human's architectural intuition detects that something is off ("a stinker"), refuses to rubber-stamp a flawed design into permanent substrate, yet lacks a free 30-minute window right then to trace the code, construct the counterexample, and write a pedagogically clear refutation. The rational response under time scarcity is to **pause**.
3. **Batch Taint (Humans Are Not Memoryless Reviewers)**: Once one recommendation in a 7-question batch trips that alarm, the human can no longer safely skim the remaining six in fast-ratification mode — every recommendation in the batch now demands suspicious, line-by-line auditing, raising the activation energy of the entire session past what fits in a normal calendar slot.

*(And as Jérémie noted with delight: unlike a prompt-injected LLM on Turn 65, a human reviewing a batch of recommendations is decidedly **not** memoryless!)*

---

## Second Directive, `CONVENTIONS.md` §2–3, & Freshening Protocol at Work

Three parts of our methodology worked together to break the stall:

- **Catchability Over Correctness (`CONVENTIONS.md` §2)**: Both Assay 5's original `QST-TRACK-RECORD` recommendation and Witness 5's `QST-BEARINGS-CONTRIBUTE` recommendation were written *catchably* — stating their exact mechanism, confidence (`0.7` and `0.6` — honest lower anchors!), and explicit `If wrong:` falsifiers rather than hiding behind vague authority. Notice that both "stinkers" lived on the two lowest-confidence recommendations in the set!
- **Additive Stacking, Never Overwriting (`adr-authoring` Freshening Check 4)**: Because Facet 4 stacked attributed counter-recommendations underneath the originals rather than silently editing them, Jérémie could see *both* arguments side-by-side — Assay 5's sleeper-defection critique of **A** plus Facet 4's prompt-injection-memorylessness critique of **B** — making **C** self-evident at a glance.
- **Routing Catches to Grow Capacity (`CONVENTIONS.md` §3)**: Rather than leaving the catches buried in commit diffs, dispatching the architectural why (and Jérémie's Simonian communication-theory & inductivist-turkey notes) back to Witness 5, Assay 5, and Lumen 4 compounds across every future ADR the crew writes.

---

## Lessons Learned

1. **Treat `Confidence <= 0.70` on open questions as an automatic trigger for a second seat's stacked review *before* scheduling human answering time.** In our corpus, `0.60–0.70` anchors often mean the first author felt the edge of an unresolved seam; sending a peer reviewer in first converts a human stall into a converged 5-second ruling.
2. **Overriding is 20× more expensive for the human than ratifying.** A second model seat spending 3 minutes verifying code lines to articulate *why* Option B fails saves the human 30 minutes of context-loading — and rescues the entire surrounding batch from epistemic taint.

---

## Metacognitive Insight

**Independent peer review before human review is not redundant token spend — it is an activation-energy reducer for human judgment.** When a human trusts that a batch of open questions has survived an adversarial second-seat pass that actively hunted for stinkers (and visibly flipped the ones that didn't hold), the human's attention shifts from *defensive bug-hunting under time pressure* back to what only the human can provide: **value alignment, latent domain context, and architectural taste.**
