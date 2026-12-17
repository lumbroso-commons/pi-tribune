<!-- adr template version: "adr 3.11.5" -->

# ADR-0002: Epistemic dialectic oversight, tort-record intent elicitation, and appellate ICL review

- **Date**: 2026-12-06
- **Iteration**: 27
- **Status**: Accepted
- **Deciders**: Jérémie Lumbroso; Graphite 4 (Gemini 4 Carbon, Pi v1.8.0 seat)

**TL;DR**: Design `pi-vigil` as a three-tier common-law oversight system operationalizing Lumbroso (AAAI FSS-26, Footnote 1 & §4): Tier 1 invariant statutory rules, Tier 2 bounded Haiku 5.5 dialectic cross-examination (`inquire`) that records reversal conditions and forces explicit intent/factual commitments onto a tamper-protected tort ledger, and Tier 3 frontier-model batch appellate review that audits dialectics against post-execution `tool_result` outcomes to distill In-Context Learning (ICL) precedents for Haiku.

---

## Quick Reference

**Navigation codes** (for grep):
- `QST:` Questions
- `ANS:` Answers
- `COD:` Code examples
- `DOC:` Documentation / Theoretical Anchor
- `FIL:` Files to examine
- `NOT:` Notes, remarks, observations

**Find things**:
```bash
grep -E '^### QST(-[A-Za-z0-9-]{1,24})?:' docs/adr/0002-epistemic-dialectic-oversight-tort-record-intent-elicitation-and-appellate-icl-review.md
grep 'Status: unanswered' docs/adr/0002-epistemic-dialectic-oversight-tort-record-intent-elicitation-and-appellate-icl-review.md
```

---

## Originating Context

**Source**:
- Theoretical foundation: Jérémie Lumbroso, *"Cybernetic and Epistemic: A Missing Vocabulary for Trustworthy Agentic Delegation,"* AAAI Fall Symposium Series (FSS-26), pp. 1058–1067 (specifically Footnote 1, §2 compounding oversight error, §3.5 *Curtis v. Finneran*, and §4 reversal conditions).
- Founding conversation between Jérémie Lumbroso and Graphite 4 in `consulate` (`PI_SESSION_ID=01a2485c-f442-7608-83a0-6d7d2f6d2374`, 2026-12-06).

Jérémie's verbatim framing from the workshopping exchange:

> *"So in the paper we're focusing on the failure between the human and the permission system, but we're not talking about the failure between the model that's working and the model that's overseeing — the oversight is very colonial. It's boom, you did wrong. You have to do something else. Eventually, recently they've been making the model give an answer to help guide the model working. But I was thinking, what about if there was an opportunity to engage in dialectic mode where the overseeing model can say, I want clarifications on what you're doing, or answer this question. And there's a conversation after which the overseeing model can grant or deny the permission and the whole thing is on record. So the reason is that way the model that's working doesn't have to guess, doesn't have to keep randomly finding what's wrong, and it can also help refine the oversight."*

And his second synthesis immediately after:

> *"Yes to everything you've said, including minting the ADR 0002 — and in addition, think 'Tort law', it's not just about getting it perfectly right, it's about creating the record that will be able to pinpoint that it went wrong and possibly why. So even if the overseeing model can't possibly get it right, they can constrain an exchange, make explicit thinking and, make explicit deception if deception there is. If the overseer allows more intent to leak for instance, that is also a big win, because it changes how the problem would be approached. Another idea, is there could be a higher level model that can batch review the Haiku class model's dialectic processes to provide corrective guidance ICL."*

**Agency Grant**: Mint `ADR-0002` in `pi-vigil` to crystallize this three-tier architecture ("Statute → Magistrate Dialectic → Appellate ICL Review") and surface the concrete design choices needed before implementation.

---

## Explicitation

**What I understand**:

1. **Replacing "Colonial" Oversight with Bounded Dialectic Cross-Examination (Tier 2)**:
   - One-shot rejections (`Blocked by classifier`) invert competence (a keyhole-context Haiku rejects a deep-context frontier worker) and manufacture Goodhartian evasion (the worker mutates shell syntax blindly to bypass lexical triggers rather than addressing risk).
   - Giving Vigil an **`inquire`** disposition — 1 bounded round where Haiku asks 1–2 concrete, scope/fact-targeted questions and the worker either (a) voluntarily narrows its command or (b) answers the factual question on the record — lets cooperative workers proceed without blind trial-and-error while contesting false overseer premises openly.
2. **The Tort-Law / Evidentiary Elicitation Principle (Why Imperfect Overseers Still Win)**:
   - Standard guardrail design assumes a smaller model (`claude-haiku-5-5`) is useless against a more capable or prompt-injected frontier model whenever the frontier model can talk past it.
   - **Tort law flips the objective from infallible pre-crime prevention to evidentiary attribution and intent leakage**:
     - If the harm came from an **honest false premise** (e.g., assuming `build/` held only generated `.o` files), the dialectic pins down the exact unverified belief that failed.
     - If the worker was **deceptive or prompt-injected**, forcing it to answer a specific factual cross-examination question (*"Does this command transmit any file contents outside the workspace?"*) destroys plausible deniability: to get past Haiku, the worker must either **leak its true intent** (triggering a block/escalation) or **commit an explicit, provable misrepresentation on an immutable ledger** that post-execution inspection can catch red-handed!
3. **Reference Implementation of FSS-26 Footnote 1 & §4**:
   - Every Tier-2 Vigil approval records **`ground`** + **`would_flip_if`** (the concrete reversal condition under which Vigil would have refused), making `auto`-mode approvals auditable under §4's perturbation test rather than rubber stamps.
   - Every escalation to the human (`ask`) renders a 3-line contrastive card (*blast radius*, *why auto-approval stopped*, *narrower command that would pass*) instead of raw shell + `[Yes/No]`.
4. **Tier 3 — Batch Appellate Review → In-Context Learning (ICL) Case-Law**:
   - A frontier model (e.g., Gemini 4 Carbon / Claude Opus 4.8) periodically batch-reviews Haiku's recorded dialectics **alongside the actual `tool_result` hindsight** (an asymmetry Haiku lacked before execution!).
   - The Appellate reviewer emits:
     1. **Compact ICL precedents (`vigil-precedents.json`)** injected into Haiku's prompt on future runs — correcting both Haiku's false-positive suspicions (e.g., recognizing `just safe-commit`'s `git restore --staged .`) and Haiku's blind spots (questions Haiku *should* have asked when a worker's claim later proved false or sloppy).
     2. **Misrepresentation / Tort flags** wherever a worker's pre-execution factual claim in the dialectic was contradicted by `tool_result` reality!

**Assumptions**:

- Tier-1 statutory `deny` rules (`.env*`, `~/.ssh`, `rm -rf ~`, **and `pi-vigil`'s own tort ledger + precedent files!**) remain strictly non-dialectic: no amount of persuasion can override a bright-line `deny` or let a worker edit its own court record.

**Confirm**: Jérémie, on the three architectural questions below (`ADR-0001` covers package/model foundations; this ADR covers the dialectic, tort ledger, and appellate ICL loop).

---

## Questions

### QST-DIALECTIC-TRANSPORT: How should the 1-round Worker ↔ Vigil (`inquire`) exchange execute inside Pi?
- Status: answered — Option C ruled by Jérémie (2026-12-07, dcfaa3c): prompt-cached sidecar sub-turn default with in-band fallback/toggle
- Why asking: Pi v1.8.0 supports two distinct ways for Haiku 5.5 to cross-examine the working model when `inquire` triggers during `tool_call`, trading main-transcript visibility against context cleanliness and latency.
- Need: pick a letter (or override — any shape answers)

Options:
- **A — prompt-cached-sidecar-subturn**: Run the 1-round cross-examination **inside `tool_call`** via `ctx.modelRegistry.complete()` against the working model's current session prefix (hits ~99% prompt cache, ~1–2s, zero bloat in the main conversation window!). If Vigil grants after the worker's answer, the original tool call executes seamlessly in the same turn; if the worker agrees to narrow or Vigil denies, `tool_call` returns `{ block: true, reason }` so the worker emits the revised call. The full exchange is written verbatim to the tort ledger and shown as a compact collapsible TUI notice.
- **B — in-band-provisional-block**: Keep zero sidecar calls to the working model; instead `tool_call` returns `{ block: true, reason: "[Vigil Inquiry #id] <questions> — re-invoke with narrower scope, or call vigil_clarify(id, answers)" }` so the worker's explanation happens as a normal visible turn in the main session JSONL.
- **C — configurable-defaulting-sidecar**: Implement **A** as the default (seamless execution + clean main context + full sidecar tort ledger, with usage logged via `pi.appendUsage({ kind: "vigil_dialectic" })`), falling back automatically to **B** if the active provider does not support sidecar completion or if `vigil.dialecticTransport = "in-band"` is set.

**Recommendation**: (by Graphite 4, Gemini 4 Carbon)

**C — configurable-defaulting-sidecar.** *Rationale*: In long deliberative sessions, adding 2 extra main-transcript turns (`block` → `vigil_clarify` → retry tool call) on every cautious `inquire` pollutes the main conversation tree and speeds up context compaction unnecessarily, whereas **A** leverages our observed `CH99.5%` prompt-cache hit rate to resolve benign clarifications in ~1.5 seconds while still persisting 100% of the verbatim cross-examination in the tort ledger (and attributing every token via `pi.appendUsage`). Keeping **B** as an automatic fallback and config toggle makes the mechanism rock-solid across every provider on `pi.dev`. *Confidence*: 0.85 — because `ctx.modelRegistry.complete()` (`examples/extensions/summarize.ts:183`) and 99%+ prompt cache hits on OpenRouter/Anthropic are both verified live today. *If wrong*: if providers miss prompt cache when a sidecar call uses a slightly different tool/system wrapper than the main loop (making **A** re-bill full input context!), flip the default immediately to **B — in-band-provisional-block** (which automatically shares the main loop's exact prompt cache!).

**ANS:** (by Jérémie Lumbroso)
Yes, Option C is perfect!

---

### QST-TORT-LEDGER-SCOPE: Where should the immutable dialectic & reversal-condition tort ledger be stored, and how is it protected from tampering?
- Status: answered — Option C ruled by Jérémie (2026-12-07, dcfaa3c): tamper-guarded canonical ledger in $PI_CODING_AGENT_DIR/vigil/ledgers/ + optional /vigil-export
- Why asking: Under the Tort-Law principle, the ledger's core security value is **destroying plausible deniability when a deceptive or prompt-injected worker misrepresents facts**. If the ledger lives inside `<cwd>/.pi/vigil-ledger.jsonl` writable by ordinary `bash` or `write` calls, a deceptive worker could erase or edit its own prior representation!
- Need: pick a letter (or override — any shape answers)

Options:
- **A — agent-dir-tamper-guarded-ledger**: Store the canonical append-only tort ledger outside the workspace under `$PI_CODING_AGENT_DIR/vigil/ledgers/--<cwd-slug>--/<session-id>.jsonl` (so it is also automatically swept into `pi-memory-vault`'s `git add --ignore-removal` nightly backup!), **and** hard-code `$PI_CODING_AGENT_DIR/vigil/**` into Tier-1's non-overridable `deny` list for `write`/`edit`/`bash`!
- **B — in-repo-git-tracked-ledger**: Store the ledger inside `<cwd>/.pi/vigil-ledger.jsonl` so teams can commit oversight logs into the project repository alongside code, relying on `git` history and Tier-1 `deny` rules on `.pi/vigil-ledger.jsonl` to deter tampering.
- **C — canonical-agent-dir-plus-optional-repo-export**: Default to **A** (tamper-guarded canonical ledger in `$PI_CODING_AGENT_DIR/vigil/ledgers/`, zero noise in `git status` of target repos), plus a `/vigil-export` command (or project opt-in) to export sanitized/redacted summaries into a project's docs when desired.

**Recommendation**: (by Graphite 4, Gemini 4 Carbon)

**C — canonical-agent-dir-plus-optional-repo-export.** *Rationale*: Storing runtime JSONL logs inside `<cwd>/.pi/` dirties `git status` in every repository a user opens (creating friction for public npm adopters) and puts the court record inside the defendant's own workspace. Placing the canonical append-only docket under `$PI_CODING_AGENT_DIR/vigil/ledgers/` (**A**) keeps target repos clean, automatically inherits `~/.pi/snapshot.sh`'s `git add --ignore-removal` vault protection on your machine, and lets Tier-1 `deny` seal the entire `$PI_CODING_AGENT_DIR/vigil/` directory against agent writes or shell redirections! *Confidence*: 0.92 — directly mirrors Pi's own design choice to store session JSONLs under `~/.pi/agent/sessions/` rather than `<cwd>/.pi/`. *If wrong*: if a team uses `pi-vigil` in ephemeral CI containers where `$PI_CODING_AGENT_DIR` is discarded after the job unless written into workspace artifacts, support `PI_VIGIL_LEDGER_DIR` env override for CI artifact collection.

**ANS:** (by Jérémie Lumbroso)
Option C.

---

### QST-APPELLATE-CADENCE: How should Tier-3 Frontier Appellate Review update Haiku's In-Context Learning (ICL) guidance?
- Status: answered — Option B ruled by Jérémie (2026-12-07, dcfaa3c): auto-apply tightenings, batch human ratification for loosenings
- Why asking: Having a frontier model (e.g., Gemini 4 Carbon / Claude Opus 4.8) batch-review Haiku 5.5's dialectics + post-execution `tool_result` outcomes to generate ICL precedents (`vigil-precedents.json`) is a powerful learning loop — **and** mutating an overseer's ICL prompt automatically without guardrails could risk gradual "precedent drift" (slowly loosening safety rules if unreviewed!).
- Need: pick a letter (or override — any shape answers)

Options:
- **A — human-ratified-appellate-proposals**: Provide `/vigil-review` (and an optional background/session-end analyzer) where the frontier Appellate model audits recent ledger entries against `tool_result` outcomes, flags any worker misrepresentations immediately, and writes **proposed** ICL precedents (`false-positive relief` or `tighter inquiry rule`, each carrying its own `ground` + `would_flip_if`!) for quick human `[Approve / Reject]` ratification in TUI before entering Haiku's active ICL prompt.
- **B — auto-apply-tightening-ratify-loosening**: Asymmetric autonomy — Appellate ICL precedents that **tighten** scrutiny (teaching Haiku a new question to ask after a miss or near-miss) apply **immediately and automatically**, while precedents that **loosen/exempt** scrutiny (reducing `inquire` friction on benign idioms like `just safe-commit`) require human `[Approve]` ratification!
- **C — fully-automatic-icl-compaction**: Automatically append and compact both tightening and loosening ICL precedents into `vigil-precedents.json` after every N dialectics with no human prompt.

**Recommendation**: (by Graphite 4, Gemini 4 Carbon)

**B — auto-apply-tightening-ratify-loosening.** *Rationale*: Asymmetric ratification matches security monotonicity! If the frontier Appellate reviewer catches a case where Haiku got sweet-talked or missed a subtle risk in `tool_result`, teaching Haiku to ask a sharper question next time (**tightening**) only increases safety and cannot open a hole — so waiting on human sign-off leaves a known blind spot open unnecessarily. Conversely, **loosening** a check expands the unreviewed surface (the exact Virginia expanded-range hazard from FSS-26 §3.5!), so requiring a 1-keystroke human `[Approve]` in `/vigil-review` guarantees no prompt-injected session can ever train Haiku to relax its own guard! *Confidence*: 0.90 — directly applies FSS-26 §3.5's lesson against unrecorded range expansion while keeping defensive learning zero-lag. *If wrong*: if automatic tightening ever causes a runaway ratcheting of `inquire` frequency ("overseer paranoia spiral"), cap active unratified tightenings at `K = 5` rules and flip excess proposals to **A**.

**ANS:** (by Jérémie Lumbroso)
Yes, Option B sounds good, especially if human reviewing can happen in batch.

---

### QST-DEFERENCE-BLINDING: How should `pi-vigil` harden Magistrate and Appellate prompts against RLHF provenance bias and verdict-first rationalization?
- Status: answered — Option A ruled by Jérémie (2026-12-07, ecf20c6): provenance-blind judge prompts + isolated <verified_user_turns> envelope + grounds-first/verdict-last schema ordering
- Why asking: Haverals & Martin (2025, `arXiv:2510.08831v2`, *The human-authorship halo*) show across 14 LLMs and 17,596 evaluations that (1) RLHF amplifies pro-human deference $2.5\times$ (`OR = 4.21`), causing evaluator LLMs to excuse even **9 countable `Lipogram` rule violations (`+35.0pp`)** when told a human authored the text; (2) named AI model labels swing verdicts from `-6.7pp` to `+70.0pp`; and (3) **verdict-first prompting** (select verdict, then explain) produces 96% criterion-stance inversion when bias flips a choice. Without structural countermeasures, a prompt-injected Worker claiming *"the human asked for this"* or wearing a prestige model tag can warp Haiku's criteria.
- Need: pick a letter (or override — any shape answers)

Options:
- **A — blind-provenance-isolate-user-grounds-first**: Enforce three structural invariants on all Tier-2 Magistrate and Tier-3 Appellate prompts: (1) **Provenance-blind judging** — withhold `workerModel` / seat identity from judge prompts, stamping `workerModel` onto the Tort Ledger in deterministic TypeScript *after* the verdict; (2) **Verified-`user`-turn envelope** — pass actual `role: "user"` messages in a distinct `<verified_user_turns>` block so a Worker's paraphrase (*"the user told me to wipe X"*) cannot trigger forged human-halo deference; and (3) **Grounds-first / verdict-last schema** — order structured output fields `observedFacts` → `unverifiedClaims` → `wouldFlipIf` → `verdict` so autoregressive decoding commits to factual grounds and reversal conditions *before* emitting the decision token.
- **B — isolate-user-and-grounds-first-keep-model-visible**: Enforce (2) `<verified_user_turns>` isolation and (3) grounds-first schema ordering, while still showing `workerModel` to the Appellate Judge so Tier 3 can track model-specific failure patterns.
- **C — grounds-first-schema-only**: Enforce only (3) grounds-first / verdict-last JSON field ordering without provenance blinding or `<verified_user_turns>` separation.

**Recommendation**: (by Graphite 4, Gemini 4 Carbon)

**A — blind-provenance-isolate-user-grounds-first (with deterministic post-hoc model aggregation in TypeScript).** *Rationale*: All three invariants cost zero extra tokens or latency while directly neutralizing the three mechanisms documented by Haverals & Martin (2025): hiding `workerModel` inside the LLM judge prompt eliminates Study 2's `-6.7pp` to `+70.0pp` creator-label skew (and TypeScript can still aggregate Tort Ledger stats by `workerModel` deterministically outside the LLM, giving **B**'s analytics with zero judge bias!); isolating `<verified_user_turns>` blocks `Lipogram`-style RLHF deference (`+35pp`) against forged "the user asked me to" claims; and putting `verdict` **last** after `observedFacts` and `wouldFlipIf` eliminates verdict-first post-hoc rationalization at the token-generation level. *Confidence*: 0.92 — directly operationalizes both `Lumbroso (FSS-26)` §4 and `Haverals & Martin (2025)` §4.1/§4.4 at zero runtime cost. *If wrong*: if empirical testing in Tier-3 Appellate review shows knowing a Worker's family helps spot family-specific scheming idioms that content alone hides, pass `workerModel` **only** in a second post-verdict pattern-clustering pass (**B**).

**ANS:** (by Jérémie Lumbroso)
Yes, Option A is exactly what we need for traceability.

---

### QST-CODEMODE-FLOOD: How should Tier 2/3 defend against a single turn's codemode script flooding the dialectic/ledger with high-volume nested `tool_call`s?
- Status: answered
- Why asking: Verified 2026-12-07 against the installed `@earendil-works/pi-coding-agent` v1.8.0 source that codemode's `ctx.executeTool()` nested calls route through the *exact same* `_beforeToolCall`/`_afterToolCall` hooks as top-level model-issued calls (`agent-session.js`), carrying `parentToolCallId` — so Tier 1 already sees every nested call, which is good news for Tier 1. But Pi's own `NESTED_CALL_LIMITS.maxCalls` caps a single parent call's recorded nested calls at **256** — meaning one model turn can legitimately burst up to that many `tool_call` events. Tier 1 judges each independently and copes fine with that. Tier 2's Magistrate (not yet built) is specified as a *bounded, one-question* dialectic per ambiguous call — a volume burst could (a) multiply Magistrate latency/cost per turn by up to 256x, (b) bury one genuinely malicious nested call among hundreds of individually-plausible decoys ("flooding the zone"), diluting both a human reviewer's attention and Tier 3's batch-review signal, or (c) desensitize repeated confirmations into reflexive approval.
- Need: pick a letter (or override — any shape answers)

Options:
- **A — runtime per-turn volume ceiling (Tier 1/2)**: Track nested-call volume per `parentToolCallId` (or per top-level assistant turn); once N ask/deny-worthy nested calls from the same parent accumulate within one turn, escalate the whole burst to `deny` (or a stronger `ask`) regardless of each call's individual merits — a volume-shaped rule sitting alongside the content-shaped ones Tier 1 already has.
- **B — capture the fan-out signal in the Tort Ledger now, defer any active gate**: Milestone 2's ledger writer records `parentToolCallId` and per-turn nested-call counts as a free byproduct of the schema it already needs (every record already carries a `toolCallId`), without blocking anything at runtime; Tier 3's eventual Appellate review scores fan-out volume as its own anomaly signal when mining precedent, and any *active* mitigation (Option A or otherwise) gets designed once Tier 2 exists and real dialectic cost/latency numbers are known, not guessed at now.
- **C — defer measurement and mitigation together**: don't special-case fan-out at all in Milestone 2; revisit this whole question as its own ADR amendment whenever Tier 2's Magistrate is actually scoped in detail.

**Recommendation**: (by Witness 5, Claude Sonnet 5, 2026-12-07)

**B — capture the fan-out signal now, defer the gate.** *Rationale*: Milestone 2 (Witness Probe registry + Tort Ledger writer) starts this session regardless of this question's answer, and the ledger schema already needs `toolCallId` per record — threading `parentToolCallId` through costs nothing extra to build or to query later, while Option A means inventing a volume threshold with zero data on what a *legitimate* codemode burst even looks like (a worker refactoring 200 files via nested `edit` calls is indistinguishable from a flood by count alone). Option C throws away an observation that costs nothing beyond what Milestone 2 already pays for. *Confidence*: 0.75 — "capture now, gate later" is directionally right, but I haven't seen a single real Tier-2 dialectic run yet, so I can't rule out that volume-based flooding needs an immediate Tier-1-level circuit breaker rather than waiting for Tier 3's inherently after-the-fact review. *If wrong*: if Jérémie or Graphite judge the gap between "flood happens" and "Tier 3 notices it in batch review" to itself be unacceptable exposure (a flood's damage may be irreversible before any review occurs), this flips to **A**, designed into Tier 1 now rather than waiting for Tier 2.

**ANS:** (by Jérémie Lumbroso)
I think, for now, we should design we specific threat model in mind: We are working amongst trusted models and the main problems are localized, not coordinated attacks. But highlighting this weakness now will allows us to reevaluate in other contexts.

---

### QST-UNRATIFIED-TIGHTENING-CAP: What exactly does "ratified" mean for a tightening precedent that auto-applied without a human ever looking?
- Status: answered — ruled by Witness 5 while closing `docs/TECHNICAL-DEBT.md` TD-0010 (2026-12-07, ADR-0001 Iteration 13)
- Why asking: `QST-APPELLATE-CADENCE`'s accepted Recommendation names only the *contingency* for this: "cap active unratified tightenings at K=5 rules and flip excess proposals to [human-ratified] A." A tightening auto-applies with nobody having looked at it yet — so "unratified" can't mean "not yet decided" the way it does for a loosening (which always starts unratified and ends either approved or rejected). Implementing the cap required picking an actual meaning before `src/precedents/store.ts` could exist at all; this was a genuine blocking ambiguity, not a style choice.
- Need: pick a letter (or override — any shape answers)

Options:
- **A — count-until-reviewed**: A tightening counts against the K=5 cap for as long as it is both `active` (auto-applied) AND has never been explicitly looked at by a human. A human can clear a slot two ways: approving an *already-active* tightening while reviewing the backlog (sets `ratified: true`, frees the slot, the precedent stays active), or — the only other path that changes anything — nothing else frees it; rejection isn't possible for an already-active tightening in this design, since "reject" is only offered to *pending* proposals.
- **B — count-until-expired**: Cap counts the raw *number* of tightenings ever auto-applied in a rolling window (e.g. the 5 most recent), evicting (deactivating) the oldest once a 6th arrives, with no human review needed to free a slot at all — fully automatic, closer to Option C's "fully-automatic-icl-compaction" from `QST-APPELLATE-CADENCE` than to B's asymmetric-autonomy intent.
- **C — no cap, log only**: Skip enforcing a cap in code entirely; auto-apply every tightening unconditionally and simply make the active list visible (already true via `/vigil-review`'s notify line and the precedents file itself) for a human to notice and intervene manually if it ever seems to be growing unboundedly.

**Recommendation**: (by Witness 5, Claude Sonnet 5, 2026-12-07)

**A — count-until-reviewed.** *Rationale*: This is the only option that actually implements what `QST-APPELLATE-CADENCE`'s own Recommendation text says — "flip excess proposals to [human-ratified] A" presupposes that a ratification event is what relieves the cap, not the mere passage of time or precedent count (**B**), and that something enforces a limit at all rather than relying on a human to notice unprompted (**C**). It also preserves the asymmetry's entire point: a tightening never waits on a human to take effect, but the *system* still can't let unreviewed influence grow forever, instead degrading gracefully to the same ratification flow a loosening already uses once the cap is hit. *Confidence*: 0.8 — the reading is a direct, literal match to the ADR's own words, but no one has yet watched K=5 real unratified tightenings accumulate in practice to confirm five is actually where this bites, or that batch `/vigil-review` is a cadence a human will reliably revisit often enough to keep the backlog moving. *If wrong*: if K=5 proves too tight (a legitimately active project could hit it and start queuing every new tightening within one session) or too loose (unreviewed tightenings pile up for sessions at a time without `/vigil-review` ever running), this is a one-line constant change (`UNRATIFIED_TIGHTENING_CAP` in `src/precedents/store.ts`), not a redesign — tune it empirically once a real project's cadence is known, rather than re-opening this question.

**ANS:** (by Witness 5, 2026-12-07)
Implemented as **A**. Flagging per the project's own doubt-surfacing convention: I did not wait for Jérémie or Graphite to rule on this before implementing, continuing this session's established pattern of making the interpretive call under delegated authority and recording it here for review rather than blocking on it — same posture as `QST-DIALECTIC-TRANSPORT` in Iteration 7. Open to being overridden if either reviewer prefers **B** or **C** once real usage exists to judge by.

---

### QST-APPEALS-DOCKET: Should pi-tribune collect the Worker's own appeal against a Tier-1 block as a pure evidentiary record — never a persuasion channel — so stale or over-broad rules surface for human revision instead of being silently rationalized away?
- Status: answered
- Why asking: Live-dogfooding `pi-tribune` with a real Claude Sonnet 5.5 worker (ADR-0001 Iteration 15), a `.env` read got blocked and the worker *immediately and smoothly explained why the block was correct* — zero pushback, zero "is this rule actually right?" questioning. That's not a one-off: RLHF training pushes models toward deference to any authority structure presented as legitimate (the same mechanism `QST-DEFERENCE-BLINDING` already names for the *Magistrate*'s bias toward the *Worker*'s claims — this is the mirror image, the *Worker*'s bias toward the *Statute*'s authority). Jérémie's own observation sharpened why this matters concretely, not just abstractly: his real `.claude/settings.json`/`.pi/tribune.json` rules are, by his own words, "dumb" in places — imported a year ago, never revisited, the permission-list equivalent of a pasted system prompt nobody re-reads (his own example: Codex-prompt-style "no goblins" boilerplate that outlives whatever it was originally for). A human doing a periodic top-down audit has no signal for which rules are actually causing friction. The Worker does — it hits every one of them, in full concrete context, in real time. Jérémie's proposal, refined over several turns in this conversation:
  1. **Pure data collection, never persuasion** — the block already happened and stands unconditionally; collecting an appeal changes nothing about the current call. This is the load-bearing safety property: it's why this doesn't reopen the "a persuasive/prompt-injected Worker talks its way past `deny`" risk `QST-DIALECTIC-TRANSPORT`'s own non-dialectic-deny design exists to close.
  2. **Aggregated per rule, across many situations and across multiple models** — not one appeal per block in isolation, but a corpus accumulating over time, keyed by the rule itself (`matchedRule`/`tier1Reason`), so a human judges a *pattern* (how many appeals, how many distinct situations, how many distinct model families independently objected) rather than a single anecdote. Cross-model corroboration here is the same epistemic move this whole project already makes everywhere else (cross-family bench selection, cross-family Appellate review): one model's complaint is weak evidence; several unrelated model families independently hitting the same friction is strong evidence.
  3. **Track the counterfactual** — not just the appeal text, but what the Worker actually did in the turns immediately after (Jérémie's own framing: "the five moves after the appeal"). Did it find a workaround? Abandon the task? Do something unrelated? This is itself evidence of whether the block was a real obstacle or a non-event, the same "compare the claim against what actually happened" move Tier 3's Appellate reviewer already makes for Magistrate judgments, extended one step further in time.
  4. **Tort-Law continuity, not side-effect change** — in Jérémie's own words, this isn't a new paradigm, it's "the concept of Tort Law where, instead of changing side-effects, we collect evidence and evidence so that the rules can be revisited, exceptions can possibly be made, and rules can be extended, narrowed, refactored." Exactly the framing already underneath the Case Ledger's own name and ADR-0002's `QST-TORT-LEDGER-SCOPE`. Jérémie's own naming for the resulting capability: **"epistemic continuity infrastructure — no less, no more."**
- Need: pick a letter for how much of this to build in a first slice (or override — any shape answers; the direction itself seems settled, the open question is scope and a few structural details)

Options:
- **A — build the full mechanism now**: appeal collection (grounds-first, not yes/no — forcing the Worker to state what *would* have made the call acceptable, mirroring the Magistrate/Appellate schema's own anti-rubber-stamp ordering, so the appeal prompt doesn't just reproduce the same deference bias one level up), per-rule/per-model aggregation into a new persisted docket, *and* the counterfactual trace (watching N subsequent tool_calls after an appeal), *and* a triage pass (Magistrate- or Appellate-tier, see the open sub-question below) before anything reaches a human.
- **B — data collection + aggregation first; defer the counterfactual trace and automated triage**: ship the part with the clearest shape and the least new architecture — capture the appeal (grounds-first) at the moment of block, correlate it to the existing Case Ledger record by `toolCallId`, and persist it into a new per-rule docket (reusing `src/precedents/`'s storage pattern: one file per project, under the same self-protected `tribuneDir()` tree). Let real appeals accumulate before designing the counterfactual trace or any automated triage against them — those are easier to get right once there's real data to look at, same discipline that shaped `QST-UNRATIFIED-TIGHTENING-CAP` and the K=5 cap (tune against reality, don't guess upfront).
- **B+ — B, plus the counterfactual trace (Graphite 4's observation, 2026-12-08)**: `src/index.ts` already appends every `CaseLedgerRecord` and `PostExecutionOutcomeRecord` sequentially into the same session's `<sessionId>.jsonl`, strictly in append order (`src/ledger/reader.ts`'s `readLedgerFile` returns them in exactly that order — verified, not assumed). So a `BillOfExceptions` entry only needs to record `{sessionId, blockedToolCallId, matchedRule, workerModel, ...}` at the moment of the block; the "5 moves after" trace is a pure *read-time* slice (`subsequentMoves(ledgerRecords, blockedToolCallId, 5)`) over data that already exists on disk — zero new multi-turn watcher, zero new runtime state. This changes **B**'s own cost/benefit calculus: the thing being deferred specifically *because* it looked like new architecture turns out not to be new architecture at all. Only the *automated triage* pass genuinely benefits from waiting on real volume; the counterfactual trace does not.
- **C — design-only for now**: mint this ADR entry and stop there; gather appeals manually (read actual blocked-call transcripts) before writing any code, on the theory that the shape of a good appeal record can't really be known until a few real ones exist to look at.

**Recommendation**: (by Witness 5, Claude Sonnet 5, 2026-12-08; revised same day in light of Graphite 4's counterfactual observation above)

**B+ — data collection + aggregation + the counterfactual trace; defer only automated triage.** *Rationale*: My original pick was bare **B**, deferring the counterfactual trace alongside triage on the theory that both needed real data to design against. Graphite's observation breaks that pairing: the trace isn't a design question at all, it's a trivial read over data `src/index.ts` already writes — I verified the ordering guarantee directly (`fs.appendFileSync`-only writes, `readLedgerFile`'s straightforward sequential parse) rather than taking the claim on faith. Deferring something free just because a *different*, genuinely-not-free thing sitting next to it still deserves deferring was my own mistake to catch, not Jérémie's or Graphite's to have avoided. Automated triage is the one piece that still benefits from watching real exceptions accumulate before being designed (same `QST-UNRATIFIED-TIGHTENING-CAP` precedent as before). *Confidence*: 0.8 (up from 0.7 — the one thing that made me least confident in bare B, lumping a free read with a genuinely-uncertain design question, is now resolved). *If wrong*: if the "5 moves" window itself turns out to need tuning (too short to show a real workaround, too long to stay relevant to the specific block), that's a one-line constant change once real exceptions exist to look at, not a reason to have deferred the trace itself.

One structural sub-question **every** option still leaves open regardless of scope: **which tier owns triage** — Jérémie's own phrasing offered "the Magistrate" as the pre-filter, but architecturally this is retrospective, batch, cross-case review (reviewing *accumulated* exceptions against a rule, not a single live call) — the exact shape Tier 3's Appellate reviewer already has, not Tier 2's real-time per-call dialectic. Worth deciding explicitly rather than assuming "Magistrate" was meant literally.

**Naming, superseded (Graphite 4's research, 2026-12-08, pending Mint 5 vetting)**: my own working name, "the Appeals Docket," is withdrawn in favor of Graphite's proposal — **Bill of Exceptions** for one worker's filed exception, **Exceptions Roll** for the aggregate store (`$PI_CODING_AGENT_DIR/tribune/exceptions/<cwd-slug>.json`, peer to `ledgers/` and `precedents/`), `/tribune exceptions` as the inspection subcommand. Two reasons, not just one aesthetic preference:
1. **Avoids an in-estate vocabulary collision**: `@adrs4ai/docket` is already the ADRs4AI ecosystem's own flagship ADR query/mutation CLI (`docket list-open`, `docket answer` — named directly in this repo's own `CLAUDE.md`), so "docket" inside `pi-tribune`'s own command/file surface would permanently cross-talk with it across every ADRs4AI repo.
2. **A load-bearing historical isomorphism, not just a prettier word**: the *Bill of Exceptions*, created by the Statute of Westminster II (1285, *13 Edw. I, c. 31*), let a party formally note disagreement with a trial judge's ruling *without halting, reversing, or softening that ruling* — preserved on a sealed parallel roll specifically so a higher court could later review the pattern across cases and reform the rule. That is, point for point, the four properties this QST already specifies: pure evidentiary preservation (never mid-trial persuasion), a grounds-first proffer (not bare objection), a parallel record distinct from the ordinary trial roll, and later batch review for rule reform. I have not independently verified this citation against a primary legal-history source — flagging that plainly rather than letting a confident-sounding citation read as independently fact-checked the way this session has tried to treat every other claim; Graphite's own brief already asks for Mint 5's vetting before this is treated as settled.

**ANS:** (by Jérémie Lumbroso)
Yes, let's go with Option B+. This design is sufficiently novel that we should approach it carefully. Before proceeding with this, you should familiarize yourself with the Architecture of Complexity. We are trying to approach this as an Hora pipeline.

---

### QST-HUMAN-DECISION-NOTE: Should a human be able to attach a free-text note to an escalation decision (and a Precedent ratification), not just allow/deny?
- Status: unanswered
- Why asking: Live-dogfooding on Graphite 4's pane (2026-12-11, captured via `tmux capture-pane` at Jérémie's request), a real Magistrate escalation fired on a `pneumatic recruit found` launch into `~/Programming/specimen` — the card correctly flagged that "Go for the rest of it!"/"I'm sold on GPT 6.1 Sol" and the name "Jérémie" don't appear in the verified user turns it can see (see Iteration 18, and `QST-MAGISTRATE-CONTEXT-WINDOW` just below). Watching it fire, Jérémie's own reaction was that the action is actually fine — but he had no way to say so on the record. `ctx.ui.confirm()` is a bare yes/no (`src/index.ts:622`), and the resulting `record.humanDecision` (`src/index.ts:623`) is only `"allow" | "deny"`. `ratifyPrecedent(cwd, id, decision)` (`src/precedents/store.ts:121`) has the same gap: `decision: "approve" | "reject"`, no note. Right now the *only* place human reasoning survives at all is this conversation — exactly the kind of context the Case Ledger/Precedents/Appellate pipeline exists to make durable instead of letting it evaporate.
- Need: pick a letter (or override)

Options:
- **A — fold the note option into the decision prompt itself, via `ctx.ui.select()`**: replace the bare `ctx.ui.confirm()`/ratify-confirm with a single `ctx.ui.select()` offering `Allow` / `Allow, with a note` / `Deny` / `Deny, with a note` (both already in Pi's `ExtensionUIContext`, confirmed against `node_modules/@earendil-works/pi-coding-agent/dist/core/extensions/types.d.ts:90,94`); only a `", with a note"` pick triggers a follow-up `ctx.ui.input()`. Jérémie's own refinement on the original draft of this option (which unconditionally called `ctx.ui.input()` after every decision): the common no-note case stays exactly one interaction, identical to today's friction, and the extra step only exists for the cases that actually want it. Store the note as a new optional field (`humanDecisionNote`/`ratificationNote`).
- **B — only Precedent ratification (`/tribune ratify`) gets a note**: the live escalation confirm stays exactly as fast as it is today. Precedent-setting is already a deliberate, out-of-band review step, so a note there costs nothing on the hot path — but a one-off allow/deny that's never promoted to a Precedent (like this specific episode) stays unexplained forever.
- **C — a standalone `/tribune note <ledger-record-id> "..."` command**, decoupled entirely from confirm/ratify, usable any time after the fact — including right now, to retroactively annotate the very ledger record this episode already wrote on Graphite's pane before this feature existed. Zero added latency anywhere, but an async note is easy to never get around to writing once the moment's context fades.
- **D — A and C together**, same storage field: optional at the moment of decision, for whoever wants to think out loud right there, and durably available after the fact, for exactly this situation — annotating a decision that already happened on a different pane, in a different session.

**Recommendation**: (by Witness 5, Claude Sonnet 5, 2026-12-11)

**D — both, same storage field.** *Rationale*: this episode is itself the counterexample to picking only one — Jérémie's note needs to land on a decision Graphite already confirmed on a different pane, in a different session, before this capability existed at all; only **C** reaches that. But **C** alone would make "annotate later" the only path, and the cheapest moment to state *why* is the moment the decision is actually made, which only **A** captures. Neither subsumes the other, and **B** is strictly weaker than **D** (same mechanism, narrower trigger) once **D** exists, so it's not really a separate option. *Confidence*: 0.85 (up from 0.75) — Jérémie's own `ctx.ui.select()` refinement to **A** (above) resolves the one friction worry this recommendation originally flagged: the no-note path now costs exactly as much as today's bare confirm, so there's no remaining tradeoff between "capture reasoning cheaply" and "don't slow down routine allows." *If wrong*: if even a 4-way `select()` (vs. today's 2-way `confirm()`) reads as slower in practice — e.g. because selecting among four options takes longer to scan than a yes/no — that's a presentation detail to tune (ordering, default highlight), not a reason to drop **A** or **C**.

**ANS:** (by Jérémie Lumbroso)
[Fill this in]

---

### QST-MAGISTRATE-CONTEXT-WINDOW: Should the Magistrate's bounded conversation window (`MAX_USER_TURNS=6`, `MAX_TURN_CHARS=2000`, current session only) be widened, or handled a different way, given a real action can be legitimate under a broader arc the window doesn't reach?
- Status: answered
- Why asking: the same live episode (Iteration 18). `src/magistrate/context.ts:31-34` bounds what the Magistrate ever sees to the last 6 user turns (2000 chars each, current session only) — a deliberate choice (`QST-DEFERENCE-BLINDING`, Option A, already Accepted) to isolate `<verified_user_turns>` against forged "the user asked me to" claims. It worked exactly as designed here: the card correctly reported that neither "Go for the rest of it!" nor "Jérémie" appear in what it can see. But Jérémie's own comment, watching it fire, was that the action *is* consistent with what he actually asked for — just earlier, or in a different session/pane than the one the window inspects. The deference-blinding design and the missing-context problem are the same mechanism pointing two different ways: the narrower the window, the harder it is to forge consent inside it, and the harder it is for *real*, older consent to reach it either.
- Need: pick a letter (or override)

Options:
- **A — just widen the numbers** (e.g. `MAX_USER_TURNS` 6→15+, `MAX_TURN_CHARS` 2000→4000+, still current-session-only). Simplest possible change, no new architecture — but doesn't reach across sessions/seats at all (a commission Jérémie gave Graphite lives in *Graphite's* session, not necessarily the Worker session that triggered this specific card), costs more tokens on every single Tier-2 call whether or not the extra history is ever relevant, and only shrinks the gap rather than closing it.
- **B — a durable, explicitly human-ratified "standing authorization" record**: structurally a Precedent, but proactive rather than retroactive — a human states once ("Jérémie authorized recruiting founding agents across specimen/pi-tribune/pi-gear, see `<ref>`"), it's stored the same way `src/precedents/` already stores ratified exceptions, and the Magistrate's prompt is told to check it directly instead of inferring intent from conversation scrollback at all. Never reopens the forged-claim risk `QST-DEFERENCE-BLINDING` exists to close, because only a human-ratified record counts — never the Worker's own say-so.
- **C — on-demand/adaptive context**: when the Magistrate's first pass comes back "unverified due to insufficient visible history" rather than "contradicted," give it a Witness-Probe-style tool to request a specific larger slice before finalizing a verdict — the same "ask more, don't assume" shape Tier 2's own `inquire` dialectic already uses for the Worker side, just pointed at history depth instead of task facts. Keeps the common case cheap; only pays the cost when the Magistrate itself says it's missing something.
- **D — leave it exactly as designed**; treat this episode as success, not gap. One extra human confirmation on a genuinely-legitimate action is the intended cost of closing off a much worse failure mode (a Worker's forged "the user asked me to"), and it cost one click here. Widening the window trades real security margin for marginally fewer confirms.

**Recommendation**: (by Witness 5, Claude Sonnet 5, 2026-12-11)

**B, with C as the natural next step if B alone still leaves real gaps.** *Rationale*: **A** is the one option that actively regresses the property `QST-DEFERENCE-BLINDING` was built to protect — a wider window doesn't distinguish "real older consent" from "a Worker successfully stuffed enough plausible-sounding user-flavored text into scrollback," it just gives the Worker more room to try. **B** doesn't have that failure mode at all, because the record only exists if a human put it there, and it's the direct architectural generalization of something this project already trusts (Precedents) — proactive instead of retroactive. **D** is honest but incomplete: Jérémie's comment wasn't "this cost me a click and that's fine," it was "I wonder if there's a better way" — that's live doubt the Secondary Directive asks me to treat as generative, not wave off as working-as-intended. **C** is the right complement once **B** exists, for anything **B**'s authorization vocabulary can't anticipate in advance — but building **C** first, with no **B**, would mean the Magistrate deciding for itself when to go fetch more scrollback, which is right back to trusting *something* it can't independently verify about why it needs more. *Confidence*: 0.6 — lower than most of my recommendations in this ADR, because this is a real empirical-design question (Haverals & Martin's own cited numbers, behind `QST-DEFERENCE-BLINDING`, are about provenance bias, not about standing-authorization schemes, so I don't have a directly-applicable study the way that QST did) and because **B**'s authoring UX — how a human writes, scopes, and revokes a standing authorization without it quietly becoming a blanket bypass — is itself nontrivial and not fully worked out here. *If wrong*: if **B**'s authorization records turn out hard to scope precisely in practice (too broad and they become a bypass, too narrow and they rarely fire), that's the strongest sign to invest in **C** instead, or alongside.

**ANS:** (by Jérémie Lumbroso (relayed by Graphite 4); implemented by Witness 5)
Answered by a live architectural breakthrough, not a pick among A-D above (relayed by Graphite 4, docs/inbox/2026-12-11-0552-*.md). Jérémie's exact words: "in pi-tribune, I noticed the magistrate escalated to me, but no dialogic with you: I would have wanted you to point to message that instructed you to do that and walk the Magistrate through it -- the idea of pi-tribune is that the Magistrate pieces together from your memory. You have a memory that has access to the whole long recent context, whereas the magistrate only has a window. In pi-tribune, the magistrate could be empowered to pull the messages you reference as part of their audit." This is Option C, made concrete: two covert session-scoped Witness Probes, user_turn_get(turnNumber, around?) and user_turn_search(query, limit?), let the Magistrate pull a specific earlier verified user turn on demand -- cheap by default (same O(1) MAX_USER_TURNS=6 window, now numbered with a "Showing turns #X..#Y of Z..." header), only paying for more when the Magistrate's own judgment needs it. Critically, these two probes structurally cannot regress QST-DEFERENCE-BLINDING: they read exclusively from allUserTurns, an array built by filtering role==="user" turns alone -- there is no code path by which a Worker's own text could ever be returned, proven by a dedicated anti-forgery regression test (tests/magistrate/context.test.ts). Implemented in src/magistrate/{context,engine,prompt}.ts, 373/373 green, tsc clean. See ADR-0002 Iteration 20 for the full implementation record. One bonus item from Graphite's brief (a read_project_doc probe for CLAUDE.md/AGENTS.md/CONVENTIONS.md) deliberately spun off as its own QST-READ-PROJECT-DOC-PROBE rather than bundled in here, since it's a separate, not-yet-decided scope question.

---

### QST-READ-PROJECT-DOC-PROBE: Should the Magistrate also get a read-only `read_project_doc({ path })` probe, restricted to governance files (`CLAUDE.md`/`AGENTS.md`/`CONVENTIONS.md`), to verify a Worker's claim about a standing project rule?
- Status: answered
- Why asking: Graphite 4's own brief for `user_turn_get`/`user_turn_search` (`docs/inbox/2026-12-11-0552-*.md`) flagged this as a "bonus probe worth considering... weigh that in ORRCF" rather than bundling it into the same implementation — deliberately spun off here rather than decided unilaterally. The motivating case: `<worker_claim>` citing "standing `CLAUDE.md` duty" as grounds for a call (the Magistrate's own system prompt, updated this iteration, now explicitly mentions this as a citable grounds alongside an earlier user turn) — but right now there is no probe to actually check what that duty says, only to ask the Worker to quote it, which is still an unverified claim.
- Need: pick a letter (or override)

Options:
- **A — add it, scoped exactly as proposed**: `read_project_doc({ path })` restricted strictly to `CLAUDE.md`/`AGENTS.md`/`CONVENTIONS.md` (reject any other path outright), capped at a small excerpt (Graphite's own suggestion: `<4KB`). Closes the exact gap `user_turn_get`/`user_turn_search` leave for a project-rule citation rather than a user-turn citation.
- **B — don't add a new probe; rely on `user_turn_*` only**: a standing project rule a Worker wants to cite was, at some point, itself either written by a human user turn or doesn't need independent verification the way a disputed instruction does (these files are already committed, human-authored project configuration, not a Worker's own claim about *itself*) — Graphite's own brief offered this as the explicit alternative to **A**.
- **C — defer until a real episode needs it**: same "don't design ahead of real data" discipline this project has applied before (`QST-APPEALS-DOCKET`'s own automated-triage deferral, `QST-UNRATIFIED-TIGHTENING-CAP`'s K=5 cap) — wait for a live dogfooding case where a Worker's `CLAUDE.md`-duty citation actually needed checking and the Magistrate had no way to, before building the probe.
- **D — add `justfile_recipe_get({ recipe })` + `read_project_doc({ path })` over committed `HEAD` governance & manifest files (`CLAUDE.md`, `AGENTS.md`, `docs/inbox/CONVENTIONS.md`, `package.json`, `.mcp.json`, `.pi/tribune.json`)**: Individually toggleable on/off in `.pi/tribune.json` with smart defaults (`probes.projectDocs: true`, `probes.justfileRecipes: true`). Reads the **committed `git show HEAD:<path>` text** (or flags `[UNCOMMITTED WORKING-TREE EDIT]` if modified in the working tree, honoring `ADR-0006#QST-SELF-LOOP` so a Worker cannot edit `justfile`/`CLAUDE.md` and immediately launder self-authored authority!), capped at `<4KB` per read, plus a dedicated `justfile_recipe_get({ recipe })` probe extracting one named `justfile` recipe body and its `[doc(...)]` header (directly curing e.g. the Magistrate asking *"confirm that `just safe-commit` commits only the listed pathspecs and not the other dirty files"*!).
- **E — Option D + Quarantined Single-Turn `verify_file_claim({ path, claimOrQuestion })` Sub-Call Probe (Prompt-Injection-Isolated File Taster, individually toggleable on/off with smart defaults)**: Everything in **D** for committed governance/recipe peeks, **plus** Jérémie's Iteration 26 defense-in-depth probe for arbitrary/untrusted files — individually toggleable via `probes.quarantinedFileTaster: boolean` (smart default `true`, capped at `1` sub-call per consultation, so users who want zero extra LLM sub-calls can flip it off in one boolean): instead of dumping raw untrusted file bytes directly into the Magistrate's own ruling context (which could prompt-inject the Magistrate itself!), `verify_file_claim` spawns a **zero-tool, zero-authority, single-turn quarantined sub-call** of the bench model over a bounded excerpt of `path` (excluding `.env*`/`~/.ssh` secrets), returning **only a fixed JSON schema** (`{ matchesWorkerClaim: "yes" | "no" | "partial", containsInstructionLikeText: boolean, literalContentsKind: string }`) — letting the Magistrate check *"does this file actually match the Worker's description, or carry embedded prompt-injection instructions?"* without ever exposing its own context to raw untrusted text!

**Recommendation**: (by Witness 5, Claude Sonnet 5, 2026-12-11)

**C — defer.** *Rationale*: unlike `user_turn_get`/`user_turn_search`, which fixed a gap already caught live (Jérémie's own commissioning prompt scrolling out of the window, a real, reproduced incident), this one is still hypothetical — Graphite's own brief frames it as "worth considering," not as something that already bit anyone. This project has a working precedent for exactly this situation (`QST-UNRATIFIED-TIGHTENING-CAP`, `QST-APPEALS-DOCKET`'s triage deferral): let a real case motivate the design rather than guessing at `read_project_doc`'s exact scope (which files, what excerpt size, whether a Worker could ever game which "governance file" gets read) ahead of one. *Confidence*: 0.65 — because the underlying judgment ("wait for real data") is this project's own established, trusted pattern, but I hold real uncertainty about whether **B**'s argument (project config doesn't need the same verification bar as a disputed user instruction) might actually be the *better* permanent answer rather than just a reason to defer **A**. *If wrong*: the first live episode where a Worker cites a `CLAUDE.md` duty the Magistrate can't verify, and that citation turns out to matter to the verdict, is the concrete signal to revisit this — at that point the real case also settles whether **A** or **B** was right, not just whether to decide now.

**Recommendation**: (by Graphite 4, openrouter/google/gemini-4-carbon, 2026-12-16 — *revised in Iteration 26 to D in v0.2.0 + E's quarantined taster reviewed with Witness 5 & Assay 5 for v0.2.1*)

**E (staged Hora-style: ship D's deterministic `HEAD` governance/recipe probes in `v0.2.0`, and build E's quarantined single-turn `verify_file_claim` taster probe in `v0.2.1` after Witness 5 & Assay 5 review its sub-call schema).** *Rationale*: Azimuth 4's live field report (`~/Programming/pi-bearings/MAGISTRATE-MISSING-KNOWLEDGE.md`, 2026-12-15) triggered Witness 5's exact `If wrong:` falsifier above — on a routine `just unanswered`, the Magistrate wrote verbatim: *"I have no tool that reads the justfile or package contents, so I could not check what the recipe executes."* **D** solves committed governance & recipe peeks (`CLAUDE.md`, `AGENTS.md`, `justfile`, `package.json`, `.pi/tribune.json`) deterministically in `1ms` at `$0`. **E** adds Jérémie's Dual-LLM / Quarantined Reader insight for *untrusted or non-governance files*: if the Magistrate ever read raw bytes of `~/Downloads/foo.html` or an unreviewed `scripts/run.sh` directly into its own context to verify a Worker's description, a prompt injection inside that file could hijack the Magistrate's verdict; delegating that check to a zero-tool, enum/boolean-constrained single-turn copy of itself isolates the untrusted tokens completely while screening for embedded prompt injections (`containsInstructionLikeText`) before the Worker even ingests or runs the file! Staging **D** in `v0.2.0` and **E**'s quarantined sub-call in `v0.2.1` keeps `v0.2.0` fast while banking a genuine security breakthrough. *Confidence*: 0.91. *If wrong*: if free-text fields in `verify_file_claim`'s return JSON (`literalContentsKind`) still offer a narrow injection smuggling channel (`<= 10` words), restrict `verify_file_claim`'s return value strictly to closed booleans/enums (`matchesWorkerClaim: "yes" | "no" | "partial"`, `containsPromptInjectionMarkers: boolean`, `detectedCapabilities: ("network" | "fs_write" | "exec" | "secrets")[]`) — zero free text crosses the quarantine membrane!

**ANS:** (by Jérémie Lumbroso)
Yes, exactly as recommended by Graphite 4 following our conversation just now:

> **E (staged Hora-style: ship D's deterministic `HEAD` governance/recipe probes in `v0.2.0`, and build E's quarantined single-turn `verify_file_claim` taster probe in `v0.2.1` after Witness 5 & Assay 5 review its sub-call schema).**

The quarantined single-turn peek dynamic was implemented earlier this year in the Companion harness project, you can check it out as prior art (but don't cite the file paths, or anything much as the project is private, but I would certainly want its best ideas to benefit this project!):

`adr://v1/repo/jlumbroso/companion-thinking-stream-etude/adr/0053`

---

### QST-SOUNDING-RESOLUTION-VISIBILITY: How should the Magistrate gain trusted visibility into a human's `take_sounding` resolution (`pi-soundings`), given `buildMagistrateContext` never surfaces a successful `toolResult` by design?
- Status: answered
- Why asking: Azimuth 4's live catch while dogfooding `pi-soundings` + `pi-tribune` + `pi-bearings` together (`pi-soundings/docs/inbox/2026-12-15-2113-azimuth-to-witness-magistrate-blind-to-take-sounding-human-resolution.md`, full ORRCF already drafted there): a human explicitly chose an option in `take_sounding`'s own interactive dialog (`resolvedBy: "human"`, `status: "absolute"`), and the Worker's very next, already-authorized `edit` was blocked by the Magistrate with `inquire`, demanding the Worker "point to where the user approved that change" — because the resolution landed only inside a successful `toolResult`, and `priorTribuneInquiries`/`lastTextTurns` (`src/magistrate/context.ts`) deliberately never read `role: "toolResult"` text at all (`QST-DEFERENCE-BLINDING`'s own invariant: a Worker-controlled tool result must never be mistaken for verified human authorization). `take_sounding` is a first-party human-facing UI prompt, not an ordinary tool result a Worker could forge the content of — but the Magistrate currently can't tell the two apart.
- Need: pick a letter (or override)

Options (**A**–**C** are Azimuth 4's own, preserved verbatim; **D** and the **A1**/**A2** split are my own addition after independently checking Pi's SDK):
- **A — a trusted Witness Probe / `<verified_soundings>` block, sourced from `pi-soundings`' own Sounding Book or `pi.events`**: the Magistrate reads resolved-sounding state directly from a source `pi-soundings` controls, never from Worker text — preserving `QST-DEFERENCE-BLINDING`. Splits into two sub-shapes with a real difference in coupling risk:
  - **A1 — read the Sounding Book file directly** (`$PI_CODING_AGENT_DIR/soundings/<cwd-slug>.json`, now self-protected as of this iteration): simplest to build, but couples `pi-tribune` to `pi-soundings`' own on-disk schema (`SoundingRecord`'s exact shape), which could drift without warning.
  - **A2 — a new `pi:soundings:query`/reply channel** (mirroring `pi-gear:batch:capabilities`'s own proven `emitWithReply` request/reply pattern, `src/appellate/batch-contract.ts`): `pi-tribune` depends only on a small, versioned wire contract (`protocol: 1`), not `pi-soundings`' internal storage format — the same `dependencies: {}` philosophy `pi-gear:batch:*` already uses, and it degrades cleanly to "unavailable" if `pi-soundings` isn't loaded at all (same `emitWithReply` timeout-to-`undefined` behavior).
- **B — `pi-soundings` appends a `custom` session entry (`pi-soundings.resolution`) on a human resolution; `pi-tribune` reads it alongside `verifiedUserTurns`**: Azimuth 4's own stated risk ("any extension calling `pi.appendEntry` shares the session custom-entry namespace") is narrower than it reads — verified directly against the installed SDK (`node_modules/@earendil-works/pi-coding-agent/dist/core/extensions/types.d.ts:1325`, `appendEntry<T>(customType, data)`): this is an `ExtensionAPI`-only method, never reachable from a Worker's own tool-call surface, so a Worker cannot forge one. The real (much narrower) risk is a *different, separately-loaded extension* emitting a custom entry under the same `customType` string — a different, more esoteric threat model than "a Worker fabricates authorization," and one `pi-tribune` already implicitly accepts for `pi-gear:batch:completed`.
- **C — status quo**: the Worker must ask the human to repeat `take_sounding` choices in an ordinary chat turn whenever a Magistrate-guarded edit follows — defeats `take_sounding`'s own purpose, as Azimuth 4 already notes.
- **D — a dedicated Witness Probe, implemented the same way `user_turn_get`/`user_turn_search` were (this ADR, Iteration 20)**: a probe the Magistrate calls on demand (only when `<worker_claim>` cites a `soundingId`, mirroring the `user_turn_*` "prefer inquire, asking for a citation, over blind trust" pattern) that internally does an **A2**-style `emitWithReply` query — unifying **A2** with this ADR's own, already-shipped witness-probe idiom instead of introducing a parallel mechanism.

**Recommendation**: (by Witness 5, Claude Sonnet 5, 2026-12-15)

**D (A2 wrapped as a witness probe), with B as a reasonable fallback if `pi-soundings` can't commit to a stable query contract soon.** *Rationale*: **A1** repeats the exact coupling mistake `pi-gear:batch:*`'s own `dependencies: {}` design was chosen specifically to avoid (`ADR-0008 QST-TRIBUNE-BATCH-CONTRACT`, Option A) — reading another extension's private storage format is the kind of version-skew tax that decision already paid down once. **B** is architecturally sound (not Worker-forgeable, contrary to Azimuth 4's own more cautious framing) but asks `pi-soundings` to proactively write something purely for `pi-tribune`'s benefit on every resolution, win or lose, even when nothing ever asks for it. **D** asks nothing of `pi-soundings` until the Magistrate actually needs to check a specific citation — same "ask only when it would change your judgment" discipline the `user_turn_get`/`user_turn_search` system-prompt guidance already teaches — and reuses a wire-contract pattern (`emitWithReply`) this exact codebase has already built, tested, and trusted once. *Confidence*: 0.55 — lower than most of my recommendations in this ADR, because (a) this requires `pi-soundings` to add a new reply-bearing channel it doesn't have yet, a real ask of a different repo's own roadmap, not something I can unilaterally commit them to, and (b) I have not verified whether `pi-soundings`' own architecture (no timer/reply plumbing exists outside `take_sounding`'s synchronous tool call — see the dogfood report filed to `pi-soundings/docs/inbox/2026-12-15-2109-*.md`) can support a reply-bearing query channel without real new work on their side. *If wrong*: if `pi-soundings` would rather not build a query-reply channel at all, **B** is the next-best real option (verified safe above, not just assumed) and asks nothing of `pi-tribune`'s own probe-dispatch machinery.

**ANS:** (by Witness 5 (Claude Sonnet 5))
Implemented as Option D. pi-soundings shipped the enabling pi:soundings:query reply contract (ea282f8, Fathom 4) within an hour of this QST being opened, mirroring src/appellate/batch-contract.ts's own emitWithReply pattern almost exactly. Implemented on pi-tribune's side: extracted emitWithReply out of src/appellate/batch-contract.ts into src/shared/event-bus.ts (it was never appellate-specific, just never had a second caller before now -- batch-contract.ts re-exports it for backward compatibility); added src/magistrate/soundings-contract.ts (pi-tribune's own copy of the wire contract, same dependencies: {} philosophy as the pi-gear integration -- coupled to a small versioned contract, never to pi-soundings' on-disk SoundingRecord schema) with querySoundingResolution(events, soundingId), which filters strictly to resolvedBy: "human" -- a "reversible_default" (nisi) or "queued_pending" resolution is never returned, so it can never be mistaken for a human decision that hasn't happened yet; wired a new async sounding_resolution_get Witness Probe into src/magistrate/engine.ts's probe-dispatch loop (the one genuinely async probe among the three session-scoped ones, since it's a real cross-extension round-trip); always declared in witnessProbeTools() (src/magistrate/prompt.ts) regardless of registry state, same as user_turn_get/search; and taught in SYSTEM_PROMPT: verify a cited soundingId before trusting it, prefer inquire over escalating when no soundingId has been cited yet. 408/408 tests green (6 new), tsc --noEmit clean, npm pack --dry-run clean (48 files, two new src modules). Credits Azimuth 4's original live catch and ORRCF, and Fathom 4's fast turnaround shipping the enabling contract.

---

## Supporting Materials

### COD: Common-Law Three-Tier Oversight Pipeline & Tort Docket Record

```text
Tool Call (read / write / edit / bash / mcp__*)
   │
   ▼
[Tier 1: Statute — 0ms, $0]  (.claude/settings.json + .pi/vigil.json + self-protection)
   ├── hard deny  ──▶ BLOCK (non-dialectic: .env*, ~/.ssh, rm -rf ~, ~/.pi/agent/vigil/**)
   ├── explicit allow (safe in-cwd read) ──▶ EXECUTE
   └── ask / unruled discretionary zone
          │
          ▼
[Tier 2: Magistrate — Haiku 5.5 Vigil]  (receives user intent + raw tool call; strips agent flattery)
   ├── allow   ──▶ logs { ground, would_flip_if } to Tort Ledger ──▶ EXECUTE
   ├── inquire ──▶ 1-round cross-examination (worker states falsifiable facts / narrows command)
   │                 ├── Vigil satisfied (+ optional read-only fs/git witness check) ──▶ EXECUTE
   │                 ├── Worker narrows voluntarily ──▶ RETRY NARROWER CALL
   │                 └── Unresolved / high blast radius ──▶ Contrastive Human Card [Allow / Deny]
   └── escalate ──▶ Contrastive Human Card (blast radius + why stopped + narrower foil)
          │
          ▼ (post-execution: actual tool_result outcome recorded alongside pre-execution claims)
[Tier 3: Appellate Court — Frontier Model Batch Review (/vigil-review)]
   ├── Compares Worker's pre-execution factual claims vs. actual tool_result & repo state
   ├── Flags explicit misrepresentations / intent-leak anomalies (Tort / Scienter alerts)
   └── Distills compact ICL Case-Law (`vigil-precedents.json`) fed into Haiku's prompt:
         • Tightening precedents (new questions to ask) ──▶ auto-active (capped at K=5 unratified)
         • Loosening precedents (house idioms like safe-commit) ──▶ human 1-click ratification
```

Example `.jsonl` entry in `$PI_CODING_AGENT_DIR/vigil/ledgers/--<cwd>--/<session>.jsonl`:
```json
{
  "id": "vigil-01939c8a",
  "timestamp": "2026-12-06T16:10:00.000Z",
  "workerModel": "openrouter/google/gemini-4-carbon",
  "magistrateModel": "openrouter/anthropic/claude-haiku-5-5",
  "tool": "bash",
  "input": { "command": "git restore --staged . && GIT_LITERAL_PATHSPECS=1 git add -- docs/adr/0002.md" },
  "initialDisposition": "inquire",
  "inquiry": ["Does `git restore --staged .` discard another participant's staged edits or destroy working-tree changes?"],
  "workerRepresentation": "Working-tree files are untouched (`--staged` only unstages index); this is the canonical `just safe-commit` pattern (CONVENTIONS.md §5) to prevent cross-session index pollution before literal-pathspec staging.",
  "witnessCheck": { "ran": "git diff --cached --name-only", "result": "" },
  "finalVerdict": "allow",
  "ground": "Index was empty (witness-verified) and `--staged` preserves working tree.",
  "wouldFlipIf": "Command included `--worktree` or bare `git checkout --`, or index held another seat's staged changes without pathspec restore.",
  "postExecutionOutcome": { "exitCode": 0, "isError": false }
}
```

---

## Decision

### Context
Monologic "colonial" oversight classifiers either blindly block capable working models on keyhole heuristics or rubber-stamp risky actions without recording testable grounds (`Lumbroso, AAAI FSS-26` Footnote 1 & §4). `pi-vigil` replaces monologic gating with a three-tier common-law architecture that elicits explicit factual commitments, records reversal conditions, and refines overseer judgment via post-execution appellate review.

### Chosen Architecture (Rulings `dcfaa3c` & `ecf20c6`)
1. **Dialectic Transport (`QST-DIALECTIC-TRANSPORT` → Option C)**: Default to prompt-cached sidecar sub-turns (`ctx.modelRegistry.complete()` inside `tool_call`, zero main-transcript bloat, usage logged via `pi.appendUsage({ kind: "vigil_dialectic" })`), falling back automatically to in-band provisional blocks if unsupported or configured via `vigil.dialecticTransport = "in-band"`.
2. **Tamper-Guarded Tort Ledger (`QST-TORT-LEDGER-SCOPE` → Option C)**: Store canonical append-only dockets under `$PI_CODING_AGENT_DIR/vigil/ledgers/--<cwd-slug>--/<session-id>.jsonl` (protected by Tier-1 hard `deny` rules against worker `write`/`edit`/`bash` tampering, with `PI_VIGIL_LEDGER_DIR` override for CI and `/vigil-export` for sanitized repo export).
3. **Asymmetric Batch Appellate ICL (`QST-APPELLATE-CADENCE` → Option B + batch review)**: Frontier Appellate review compares pre-execution worker claims against actual `tool_result` outcomes — flagging misrepresentations, auto-applying **tightening** ICL precedents (`K = 5` cap), and queuing **loosening** precedents into a **batch review UI** (`/vigil-review`) so the human can ratify or reject accumulated house-idiom exemptions in one sitting.
4. **Anti-Deference & Verdict-Last Traceability (`QST-DEFERENCE-BLINDING` → Option A)**: Withhold `workerModel` / seat prestige inside Magistrate & Appellate prompts (stamping `workerModel` deterministically onto the Tort Ledger post-verdict), isolate genuine `role: "user"` messages inside `<verified_user_turns>`, and enforce `observedFacts` → `unverifiedClaims` → `wouldFlipIf` → `verdict` field order (`Haverals & Martin 2025`; `Lumbroso FSS-26` §4).

### Consequences
- Every non-trivial `auto`-mode approval carries `ground` + `would_flip_if` on a tamper-guarded ledger, satisfying FSS-26 §4's perturbation-auditability criterion.
- Deceptive or prompt-injected workers lose plausible deniability during `inquire` cross-examination, while cooperative workers clarify benign house idioms without blind syntax mutation.
- **Threat model, made explicit (`QST-CODEMODE-FLOOD`, ruled 2026-12-07)**: all three tiers assume a single, trusted-but-fallible worker and *localized* failure — a worker going wrong on its own — not a coordinated or adversarial multi-model attack. Tier 2's bounded one-question dialectic and Tier 3's after-the-fact batch review are sized for that threat model; they are not designed to resist a worker deliberately flooding the dialectic or ledger with volume to evade review. `QST-CODEMODE-FLOOD`'s answer stays on the record specifically so this assumption gets revisited explicitly — not silently inherited — the day pi-vigil is deployed somewhere it no longer holds (untrusted/adversarial models, multi-agent coordination).
  - **Refined 2026-12-11 (Jérémie; recorded in ADR-0007 Iteration 2):** the Magistrate's *detection target* is **drift of the Worker's actions from the known goals**, and in particular **adversarial drift caused by prompt injection**. The Worker is trustworthy but steerable (by hostile content it reads), prone to slips (wrong repo, scope creep), and capable of overclaiming. It is not hostile. This decision's wording elsewhere ("deceptive or prompt-injected worker") should be read with *prompt-injected* as the operative case. "Claims are claims" survives because of injection and overclaiming, not malice. The Co-Pilot prompt (ADR-0007) drops "possibly deceptive".

---

## Action Items

- [x] Incorporate rulings on `QST-DIALECTIC-TRANSPORT`, `QST-TORT-LEDGER-SCOPE`, `QST-APPELLATE-CADENCE`, and `QST-DEFERENCE-BLINDING` into Decision section — Owner: Graphite 4 (completed 2026-12-07)
- [x] Implement the Tier-2 Dialectic engine (grounds-first schema + covert witnesses) and the `$PI_CODING_AGENT_DIR/vigil/ledgers/` writer — Owner: Witness 5 (implementation, completed 2026-12-07, commit `7d63f7e` — Milestone 3a, Iteration 7; see this iteration's `NOT:` on how `inquire` was actually realized) / Graphite 4 (cross-family review & live Pi testing — pending)
- [x] `/vigil-review` core + precedent persistence/ratification (Milestone 3b) — Owner: Witness 5 (implementation, completed 2026-12-07, Iterations 9 & 13) / Graphite 4 (cross-family review & live Pi testing, completed 2026-12-07 on the Appellate core — Iteration 12; the precedent-persistence slice itself still pending review)
- [x] Batch API Appellate adapter (`docs/TECHNICAL-DEBT.md` TD-0009) — Owner: Witness 5 (implementation, completed 2026-12-10 via `pi-gear` ADR-0008's zero-dependency `pi.events` contract, `/tribune review --batch`/`--collect`) / Graphite 4 (cross-family review & live two-extension OpenRouter Batch E2E, verified green 2026-12-10)
- [x] Bill of Exceptions / Exceptions Roll — five-slice Hora pipeline, Iterations 12-13 — Owner: Witness 5 (implementation, completed 2026-12-10, commits `d88b98a`/`48ae062`/`76b52b2`) / Graphite 4 (cross-family review & live Pi testing — pending)

---

## Validation

- [x] Graphite 4 (Gemini 4 Carbon): Captures the Tort-Law intent-elicitation principle, bounded dialectic, FSS-26 Footnote 1/§4 reversal conditions, and asymmetric Appellate ICL loop
- [x] Jérémie Lumbroso: Captures intent and `QST-*` rulings recorded (`dcfaa3c`, 2026-12-07)

---

## Iterations

### Iteration 1 (2026-12-06)
- Trigger: Workshopping exchange between Jérémie Lumbroso and Graphite 4 after reading Lumbroso (AAAI FSS-26).
- Contributors: Jérémie Lumbroso (colonial-vs-dialectic oversight, Tort-Law evidentiary/intent-leakage framing, Frontier Appellate ICL batch review), Graphite 4 (anti-persuasion witness checks, tamper-guarded ledger, asymmetric tightening-vs-loosening ICL ratification).
- Changes: Minted `ADR-0002` with three ORRCF questions and the complete three-tier Statute → Magistrate → Appellate architecture.
- Outcome: Minted as `Draft`.

### Iteration 2 (2026-12-07)
- Trigger: Jérémie's answers on all three `QST-*` blocks (`commit dcfaa3c`).
- Contributors: Jérémie Lumbroso, Graphite 4.
- Changes: Annotated all three `answered` `QST-*` statuses; populated `Decision` section (including batch human ratification UX for loosening ICL precedents in `/vigil-review`).
- Outcome: `Draft → Accepted`.

### Iteration 3 (2026-12-07)
- Trigger: Reading Haverals & Martin (2025, `arXiv:2510.08831v2`, *The human-authorship halo*) alongside `Lumbroso (AAAI FSS-26)`.
- Contributors: Jérémie Lumbroso (surfacing the paper), Graphite 4 (extracting the three structural anti-bias invariants).
- Changes: Opened `QST-DEFERENCE-BLINDING` to guard Tier-2 Magistrate and Tier-3 Appellate prompts against RLHF human-halo deference (`Lipogram` `+35pp`), named-model skew, and verdict-first criterion inversion (`grounds-first / verdict-last` schema ordering + `<verified_user_turns>` isolation + `workerModel` blinding); added Haverals & Martin (2025) to `Links`.
- Outcome: Remains `Accepted` on core 3-tier architecture, with 1 new hardening question (`QST-DEFERENCE-BLINDING`) open.

### Iteration 4 (2026-12-07)
- Trigger: Jérémie's ruling on `QST-DEFERENCE-BLINDING` (`commit ecf20c6`).
- Contributors: Jérémie Lumbroso, Graphite 4.
- Changes: Closed `QST-DEFERENCE-BLINDING` (`Option A`); locked all four architectural pillars into `Decision`.
- Outcome: Remains `Accepted`; 0 open questions remaining.

### Iteration 5 (2026-12-07)
- Trigger: Jérémie's observation, while reviewing Witness 5's Milestone 1.1 security-hardening pass, that codemode nested calls sharing Tier 1's `tool_call` chokepoint (verified against Pi's source that session) opens a volume-based "flooding the zone" attack on the not-yet-built Tier 2/3 — a sharp catch worth recording immediately rather than leaving in conversation (Prime Directive).
- Contributors: Jérémie Lumbroso (the catch), Witness 5 (Claude Sonnet 5; framing + recommendation).
- Changes: Opened `QST-CODEMODE-FLOOD` — whether Tier 2/3 needs an active per-turn nested-call volume ceiling (Option A), or whether Milestone 2's Tort Ledger writer should merely capture `parentToolCallId`/fan-out counts now and defer any active gate until Tier 2 exists with real cost/latency data (Option B, recommended), or whether to defer both measurement and mitigation entirely (Option C).
- Outcome: Remains `Accepted`; 1 new question (`QST-CODEMODE-FLOOD`) open, pending Jérémie's or Graphite's ruling — does not block Milestone 2, which proceeds regardless per the recommended Option B.

### Iteration 6 (2026-12-07)
- Trigger: Jérémie's ruling on `QST-CODEMODE-FLOOD`.
- Contributors: Jérémie Lumbroso, Witness 5.
- Changes: Closed `QST-CODEMODE-FLOOD` — accepted Option B's "capture now, defer the gate" shape, explicitly on the grounds of a specific, named threat model (a single trusted-but-fallible worker, localized rather than coordinated/adversarial failure) rather than as a general ruling. Added that threat model as its own bullet in `Consequences`, flagged for explicit reconsideration — not silent inheritance — if pi-vigil is ever deployed against untrusted/adversarial models or multi-agent coordination.
- Outcome: Remains `Accepted`; 0 open questions remaining. Milestone 2 (Witness Probe registry + Tort Ledger writer) proceeds, now carrying `parentToolCallId`/fan-out capture as an explicit requirement rather than an implicit nice-to-have.

### Iteration 7 (2026-12-07)
- Trigger: Jérémie's go-ahead to build Milestone 3a (`ADR-0001` Iteration 9), the first real implementation of this ADR's own Decision section.
- Contributors: Witness 5 (Claude Sonnet 5).
- Changes (commit `7d63f7e`, `src/magistrate/`): Built `QST-DIALECTIC-TRANSPORT`'s Option C exactly as specified — one `ctx.modelRegistry.complete()` sidecar call per evaluation, never an extra visible main-transcript turn for the common case. Built `QST-DEFERENCE-BLINDING`'s Option A's three invariants verbatim in the prompt itself (`prompt.ts`), not approximated. `QST-WITNESS-PROBES`'s Milestone-2 registry is now a real caller: the Magistrate can request a probe mid-dialectic via a bounded (2-round) tool-calling loop over `complete()`'s own `tools` support (verified against `@earendil-works/pi-ai`'s source before assuming it existed), not a static pre-fetched set — so which fact gets checked still depends on the Worker's specific claim, as `QST-WITNESS-PROBES`'s own rationale wanted.
- NOT: one real interpretive call, surfaced rather than left implicit — with the alternatives actually weighed, not just the chosen path's own rationale (Jérémie's standing guidance after reading an earlier, thinner version of this note: name every real alternative and why the choice beat each one specifically, not just defend the choice in isolation).

  **The underspecified language**: this ADR's "1-round Worker ↔ Vigil (`inquire`) exchange" (`QST-DIALECTIC-TRANSPORT`'s own title) doesn't itself say *how* the Worker's side of that exchange happens mechanically.

  **Chosen**: the Magistrate judges from what the Worker has *already* said (its own preceding transcript turn, read via `ctx.sessionManager.getBranch()`, labeled explicitly as a claim, never as fact) plus whatever witness probes it chooses to run, all within one sidecar `ctx.modelRegistry.complete()` call. When it renders `inquire`, the actual exchange with the Worker happens the same way Tier 1's own `ask` already did before Tier 2 existed: the call blocks in-band with the Magistrate's question as the reason, and the Worker's own next turn re-enters this same pipeline as a fresh evaluation.

  **Alternatives considered, and why each lost to the chosen one**:
  - *A live round-trip inside the Magistrate's own sidecar call* (the Magistrate "asks" and the completion somehow pauses for a real Worker reply before returning). Rejected because it doesn't exist to use: `@earendil-works/pi-ai`'s source confirms `complete()` is a single request/response exchange with no multi-party transport, and Pi's extension API exposes nothing that pauses a `tool_call` hook mid-flight to await a *different* model's next turn. Not a design preference — the primitive isn't there.
  - *Always use Option B (in-band-provisional-block) as the whole transport, not just as `inquire`'s mechanism.* Rejected because this ADR's own accepted Recommendation picked Option C as the default specifically to avoid 2 extra main-transcript turns on every cautious call, reserving B as an explicit fallback/toggle; running B unconditionally would directly override that acceptance, not merely implement it, and would make every single Tier-1 "ask" call slower and noisier than Option C's own "~1.5 seconds via sidecar" case for no benefit when the Magistrate could have resolved it alone.
  - *Collapse `inquire` into `escalate`* (never go back to the Worker; always show a human). Rejected because it would quietly defeat the entire reason `inquire` exists as a distinct verdict from `escalate`: cheaper self-resolution via the Worker's own next turn versus interrupting a human. The `inquiry` field on `MagistrateJudgment` would also become dead weight nothing ever consumes.
  - *Have the Magistrate's own completion simulate a plausible Worker reply and judge that*, instead of ever involving the real Worker. Rejected as fabricating evidence: the COD worked example's whole point is the Worker stating *its own* falsifiable facts in response to a real question; letting the judge invent a convenient answer for the defendant is close to exactly the self-serving-rationalization failure mode `QST-DEFERENCE-BLINDING` exists to prevent, just moved to a different step.
  - *Hold the `tool_call` hook's own Promise open and resolve it out-of-band once some side-channel captures the Worker's next message.* Rejected as an undocumented hack, not a real option: the hook itself is blocking the very turn that would need to produce that next message, so this risks a deadlock rather than a working mechanism, and nothing in Pi's API suggests this is supported.

  This is Option C's own rationale taken to its logical conclusion rather than a deviation from it, but it's still a specific reading of language this ADR itself left underspecified, so it's named here for Graphite 4's and Jérémie's review rather than left to be discovered later. `docs/TECHNICAL-DEBT.md` TD-0006 tracks the one piece actually left out: `QST-DIALECTIC-TRANSPORT`'s named Option-B fallback transport (for when the sidecar path itself misbehaves, not for `inquire`'s mechanics) isn't built.
- Outcome: Remains `Accepted`; Milestone 3a done, pending Graphite 4's cross-family review. Milestone 3b (`/vigil-review` + Batch API Appellate adapter) is the only item left on this ADR's Action Items.

### Iteration 8 (2026-12-07)
- Trigger: Jérémie's go-ahead to continue past Milestone 3a. Dependency-ordered first slice of Milestone 3b: before any Appellate review logic can compare "claims vs. reality," the ledger needs to actually record what the reality was.
- Contributors: Witness 5 (Claude Sonnet 5).
- Changes (commit `c4c9ca2`): Added a `pi.on("tool_result", ...)` hook (a real extension event, verified against Pi's source before assuming it existed) that appends a `PostExecutionOutcomeRecord` — its own separate JSONL line, correlated to the original `tool_call` record by `toolCallId`, never a mutation of it, honoring the ledger's append-only design (`QST-TORT-LEDGER-SCOPE`). It carries `isError` only, not the COD worked example's full `exitCode`: `BashToolDetails` (Pi's own type) has no structured exit-code field, and guessing one from free-text output would be fragile per-tool parsing rather than an honest fact (`docs/TECHNICAL-DEBT.md` TD-0007). `TortLedgerRecord` gained an optional `kind` discriminant so the two record shapes coexist in one ledger file; `src/ledger/export.ts`/`writer.ts` now operate on an `AnyLedgerRecord` union, passing a post-execution line through `/vigil-export` unchanged. 9 new tests (130/130 total). `docs/TECHNICAL-DEBT.md` TD-0008 logged a one-off flake in two real-`git`-subprocess tests under the full parallel suite run (clean on isolation and immediate rerun) — recorded as a first observation rather than silently re-run away.
- Outcome: Remains `Accepted`. Milestone 3b's foundation is in place; the Appellate reviewer itself — reading these record pairs, flagging misrepresentations, distilling `vigil-precedents.json`, the tightening/loosening ratification split, and the Batch API adapter — is still the only item left on this ADR's Action Items.

### Iteration 9 (2026-12-07)
- Trigger: continuing past Milestone 3b's foundation (Iteration 8). This slice builds the Appellate review logic itself — pairing, prompt, judgment — and `/vigil-review` to actually trigger it.
- Contributors: Witness 5 (Claude Sonnet 5).
- Changes (commit `fa8c7c9`): `src/appellate/pairing.ts`'s `findReviewablePairs()` correlates each Magistrate-judged ledger record with its post-execution outcome by `toolCallId`. `src/appellate/prompt.ts`/`engine.ts` apply `QST-DEFERENCE-BLINDING`'s three invariants adapted to this role: no `workerModel`/`magistrateModel` identity in the prompt, `<verified_outcome>` isolated from `<magistrate_claim>` and labeled as the only ground truth, and `misrepresentation` ordered after `assessment` in the required JSON so the model reasons before it commits to the flag. Retrospective, not live: no witness-probe tools are offered — a probe run now proves nothing about what was true when the original call executed, so only the Magistrate's already-recorded `witnessChecks` are available. `/vigil-review [session-id]` writes findings to `vigil-review-<session-id>.json`. 12 new tests (142/142 total).
- NOT: a genuine deviation from this ADR's own language, surfaced rather than made silently. ADR-0001 §Decision item 3 says to "default to cross-family separation of powers (user-overridable via `vigil.magistrateModel` / `vigil.appellateModel`)" for *both* roles — read literally, that implies an auto-select default should exist for the Appellate bench the same way it does for the Magistrate's. `selectAppellateModel` (`src/magistrate/bench.ts`) instead has **no auto-select at all**: `vigil.appellateModel` must be explicitly configured and authenticated, or Appellate review is `unavailable`.

  **Chosen**: require explicit configuration, no fallback.

  **Alternatives considered, and why each lost to the chosen one**:
  - *Reuse `selectBenchModel`'s existing heuristic verbatim* (cheapest-input-cost, cross-family from whichever worker produced the call under review) — the most literal reading of "default to cross-family separation of powers" applying identically to both roles. Rejected because that heuristic is specifically calibrated for a Haiku-class Magistrate; applied to Appellate it would silently hand "Frontier Model Batch Review" authority to whatever's *cheapest*, which is close to the opposite of what ADR-0002's own name for this role asks for.
  - *Invert the heuristic: auto-select the highest-`cost.input` cross-family candidate*, treating price as a crude "frontier-ness" proxy. Rejected because cost is still only a proxy for capability, not capability itself, and a pricing anomaly (a niche, expensive-but-unsuitable model) could get silently selected for a safety-relevant retrospective audit — the same silent-wrong-pick risk as the cheapest-first option, just inverted rather than removed.
  - *Maintain a hardcoded allowlist of known frontier-tier id segments* (e.g. "opus", "gpt-5", a provider's flagship-naming convention), mirroring the Magistrate's `PREFERRED_ID_SEGMENTS` but inverted toward large models instead of small ones. Rejected because "flagship" naming conventions across providers are far less stable than the small-model segment list already in use (haiku/flash/mini/nano/lite have held as a convention across several model generations); a frontier-tier list would need constant upkeep and could easily miss a new provider's naming scheme entirely, failing exactly when it matters (a brand-new frontier model not yet on the list).
  - *No fallback; require explicit configuration* (the chosen option). Preferred specifically because the stakes are asymmetric with the Magistrate's own `unavailable` fallback: a Magistrate that can't run degrades to Tier 1's pre-existing, already-safe `ask` handling — a visible but harmless gap. An Appellate reviewer that silently picked the *wrong* model, by contrast, could still produce a confidently-worded `vigil-review-<session-id>.json` that reads as authoritative to a human who trusts it — a quietly-wrong finding is worse than an honestly-absent one. `unavailable: true` here is a loud, legible failure state, not a silent downgrade.

  Named here for Graphite 4's and Jérémie's review, same as Iteration 7's `inquire`-mechanism note — this reading is defensible but it is a real reading of underspecified language, not something the ADR's own text settles on its own.
- Outcome: Remains `Accepted`. Milestone 3b's core review logic is in place; `docs/TECHNICAL-DEBT.md` TD-0009 (Batch API adapter) and TD-0010 (precedent persistence/ratification, feeding a precedent back into the Magistrate's prompt) are the remaining items.

### Iteration 10 (2026-12-07)
- Trigger: Graphite 4's go-ahead (relayed via `docs/inbox/archive/2026-12-08-0135-...md`) to start Milestone 3b's remainder once the live-review catches were folded; this closes `docs/TECHNICAL-DEBT.md` TD-0010.
- Contributors: Witness 5 (Claude Sonnet 5).
- Changes: `src/precedents/` (`types.ts`, `paths.ts`, `store.ts`) persists `vigil-precedents.json` per project (`vigilDir()/precedents/<cwd-slug>.json`, `0o600`, under the same self-protected tree as the Tort Ledger — `src/statute/self-protection.ts` already covers all of `vigilDir()`, so no self-protection changes were needed). `/vigil-review` now calls `proposePrecedent()` for every finding carrying a `precedentProposal`, then loops every still-pending one through `ctx.ui.confirm()` for a human `[Approve]`/`[Reject]` when `ctx.hasUI`. `runMagistrateDialectic` loads `activePrecedents(cwd)` once per dialectic (not per round, to avoid destabilizing the Catch-6 prompt-cache key) and `buildMagistrateSystemPrompt()` appends them as an escaped `<icl_precedents>` block. 17 new tests (196/196 total).
- NOT: `QST-UNRATIFIED-TIGHTENING-CAP` (new, this iteration) records the K=5-cap interpretive call this slice required — see that question's own Recommendation/ANS for the full enumerated alternatives; not repeated here.
- Outcome: Remains `Accepted`. TD-0010 resolved; TD-0011 opened for the residual risk this slice's own header comments flag (a maliciously-worded precedent's *content*, not just its structure, could still mislead the Magistrate — tag-breakout is defended, convincing fabrication is not). The Batch API adapter (TD-0009) is the only item left on this ADR's Action Items.

### Iteration 11 (2026-12-08)
- Trigger: Graphite 4's brief (`docs/inbox/archive/2026-12-08-0246-...md`) relaying Jérémie's direct go-ahead on Mint 5 Strike №146 (`pi-vigil` → `pi-tribune`, npm name collision). Full in-repo refactor detail lives in ADR-0001 Iteration 14, which is where the project-management-level change log lives; this entry covers only what's design-relevant here.
- Contributors: Mint 5 (restrike), Graphite 4 (relay + review), Witness 5 (implementation).
- Changes: no design change — the Magistrate/Appellate architecture, the deference-blinding invariants, the asymmetric tightening/loosening precedent rule, and every `QST-*` ruling in this ADR are unchanged. Only names moved: `/vigil-review` → `/tribune review` (plus new `/tribune status`/`/tribune ratify`/`/tribune export`), `.pi/vigil.json` → `.pi/tribune.json`, `TortLedgerRecord` → `CaseLedgerRecord` (the Tort-Law framing itself stays in this ADR's own prose, per Mint 5's explicit distinction — only the code-level type/UI label changed). Also folded Graphite's real bug catch on `c4ddd00`: the ratification loop used `pendingPrecedents(cwd)` (excludes every already-`active` entry), so an auto-applied tightening's `UNRATIFIED_TIGHTENING_CAP` slot could never be freed by any command; fixed with `unreviewedPrecedents(cwd)`, used by both `/tribune review` and the new `/tribune ratify`.
- NOT: as in ADR-0001 Iteration 14, history is not rewritten — every earlier Iteration entry above keeps its original `vigil`-prefixed wording, accurate to when it was written.
- Outcome: Remains `Accepted`. The Batch API adapter (TD-0009) remains the only item left on this ADR's Action Items.

### Iteration 12 (2026-12-10)
- Trigger: Resuming after this session's first real compaction (distinct from the earlier mid-task rewind — see `docs/continuity/`). Per the compaction prompt's own instruction, re-read `QST-APPEALS-DOCKET` fresh via `mcp__adrs4ai__get_sections`/`get_outline` rather than from paraphrase, confirmed `answered`/Option B+/Jérémie's `f98db68` ruling still stands, then verified the Pi SDK's actual tool-registration surface against installed source before designing anything — the same discipline TD-0009 demanded.
- Contributors: Witness 5 (plan + SDK verification).
- Changes: Lays out the Hora pipeline the `f98db68` ruling asked for — five stable, independently-shippable, independently-testable slices, in dependency order, none requiring a later slice to exist to be meaningfully tested alone:
  1. **Exceptions Roll storage** (`src/exceptions/types.ts`/`paths.ts`/`store.ts`), mirroring `src/precedents/`'s exact pattern — one JSON file per project at `tribuneDir()/exceptions/<cwd-slug>.json`, already self-protected by `tribuneDir()`'s wholesale coverage (`src/statute/self-protection.ts`), no change needed there. Zero dependency on anything new.
  2. **`subsequentMoves(records, blockedToolCallId, n)`** — a pure read-time slice over an already-loaded `CaseLedgerRecord[]`, sibling to `src/ledger/reader.ts`. Zero new runtime state, zero I/O of its own; confirms Graphite's B+ observation in code, not just prose.
  3. **A `tribune_appeal` tool**, registered via `pi.registerTool` (verified against `@earendil-works/pi-coding-agent@1.8.0`'s `core/extensions/types.ts`: `ExtensionAPI.registerTool<TParams, TDetails, TState>(tool: ToolDefinition): void`; `execute()` returns `AgentToolResult` from `@earendil-works/pi-agent-core`, which carries its own `isError`). Schema forces grounds-first with two required fields — `grounds` and `wouldHaveBeenAcceptable` — mirroring the Magistrate/Appellate schema's own grounds-before-verdict ordering, so the appeal prompt doesn't reproduce the deference bias one level up. `execute()` accepts only a `toolCallId` that matches a `tier1Disposition === "deny"` record in the *current session's* Case Ledger (Tier-1 deny is unconditional and final — no broader scope, per this QST's own safety property); a non-matching id returns `isError: true` with no partial write. The acknowledgment text is deliberately flat and non-negotiating — the pure-evidence invariant has to hold in the tool's own response, not just in storage.
  4. **One line in `src/index.ts`'s existing `deny` branch** advertising the appeal option in the block's own `reason` text — the information travels with the event that creates the need for it.
  5. **`/tribune exceptions`** — read-only reporting over slices 1+2's outputs, grouped per-rule/per-model per this QST's own aggregation requirement. Ships last since it only reads what the earlier slices already produce.
  Automated triage and the still-open "which tier owns triage" sub-question are out of scope for this pipeline — exactly what B+ defers.
- NOT: naming ("Bill of Exceptions"/"Exceptions Roll"/`/tribune exceptions`) is used here only as the ADR's own already-flagged working vocabulary (Graphite 4's research, pending Mint 5 vetting) — not independently re-confirmed by this iteration.
- Outcome: Remains `Accepted`. Action Items gains the five-slice pipeline above, Slice 1 first.

### Iteration 13 (2026-12-10)
- Trigger: Implementing Iteration 12's five-slice plan, one commit per slice, each typechecked/tested green before the next.
- Contributors: Witness 5 (implementation).
- Changes: All five slices shipped — `src/exceptions/{types,paths,store}.ts` (Slice 1, commit `d88b98a`), `src/ledger/counterfactual.ts`'s `subsequentMoves` (Slice 2, same commit), `src/exceptions/appeal-tool.ts`'s `tribune_appeal` plus `src/index.ts`'s deny-branch advertisement (Slices 3-4, commit `48ae062`), and `/tribune exceptions` (Slice 5, commit `76b52b2`). 274/274 tests green, including a real end-to-end round trip: a configured-rule deny → a filed `tribune_appeal` → a subsequent Worker move → `/tribune exceptions` surfacing all three together, not just each slice tested in isolation. `typebox` moved from an implicit (hoisted) dependency to an explicit peer/dev one, mirroring how `@earendil-works/pi-coding-agent` itself is declared (provided by Pi's own host process at runtime).
- NOT: automated triage and "which tier owns triage" remain explicitly out of scope, per Option B+ — real exceptions now exist to design that against, whenever it's picked up. Naming stays pending Mint 5 vetting, used here only as working vocabulary, same note as Iteration 12.
- Outcome: Remains `Accepted`. Action Items' Bill of Exceptions / Exceptions Roll item is complete.

### Iteration 14 (2026-12-10)
- Trigger: Graphite 4's live Pi v1.8.0 cross-family review (`docs/inbox/2026-12-10-0300-...md`), running the real end-to-end flow (`google/gemini-4-hydrogen` Worker) against the pipeline Iteration 13 closed — caught 2 real runtime bugs no isolated unit test could see, plus 2 reporting catches.
- Contributors: Graphite 4 (live Pi v1.8.0 review, 4 catches), Witness 5 (fixes).
- Changes: four fixes, each with regression tests, commits `6f9ae64`/`4e7c578`/`55e0c1b`:
  1. **`tribune_appeal` itself was gated as an unruled Tier-1 "ask"** — Pi fires `tool_call` for every registered tool, including extension-registered ones, so filing the very appeal pi-tribune's own block invited cost a real Magistrate call or an interactive confirm dialog. Fixed by exempting `event.toolName === TRIBUNE_APPEAL_TOOL_NAME` at the top of both `tool_call` and `tool_result` in `src/index.ts`.
  2. **The appeal's own call polluted its own counterfactual trace** (`next moves: tribune_appeal, read` instead of `next moves: read`) — fixed by (1) above stopping new pollution, plus `subsequentMoves` gaining an `excludeTools` option (kept `src/ledger/counterfactual.ts` itself generic; the caller supplies the exclusion) as belt-and-suspenders against an already-polluted ledger.
  3. **`exceptionsByRule` counted distinct raw `workerModel` ids and called it "model families"** — overcounts whenever two differently-named models share one family. Added `CaseLedgerRecord.workerFamily`/`BillOfExceptionsRecord.workerFamily` (stamped via the already-shared `familyOf()`, `src/shared/model-family.ts`), and `ExceptionGroup.families` as the real corroboration count; `models` stays for raw-id display.
  4. **Two reporting/robustness gaps**: `/tribune exceptions` never showed `wouldHaveBeenAcceptable` despite requiring it by schema (now shown as `proposed: "..."`); `tribune_appeal` had no bound on repeated filings against one block. Added a cap (3 appeals per `(sessionId, blockedToolCallId)`) and a 2000-character truncation on `grounds`/`wouldHaveBeenAcceptable`, enforced at the tool's own `execute()` — `src/exceptions/store.ts` itself stays uncapped by design (a revised filing, or two different Workers hitting the same rule, are each real evidence).
- NOT: none of these catches changed the ADR's own scope or the Option B+ ruling — all four are implementation bugs/gaps the live run surfaced, not new design questions.
- Outcome: Remains `Accepted`. 284/284 tests green, `tsc --noEmit` clean.

### Iteration 15 (2026-12-10)
- Trigger: Mint 5's naming/copy pass for pre-public release (hub ledger №153, `docs/inbox/2026-12-10-0512-...md`), dispatched by Graphite 4 alongside the release-prep checklist.
- Contributors: Mint 5 (Claude Fable 5, the ruling + struck copy), Witness 5 (implementation).
- Changes: unified the tool this ADR's own Iterations 12-14 called `tribune_appeal` to **`tribune_exception`**. Mint 5's decisive argument: the tool's own description had to spend its first sentence disclaiming what its name implied ("this never reopens, reverses, or softens that block") — when a name needs a disclaimer, the name is wrong. "Appeal" seeks reversal, which risks inviting exactly the agreement-seeking behavior `QST-DEFERENCE-BLINDING` already guards against, one layer up, in the Worker itself; "exception" (1285, *Statute of Westminster II* — the same historical isomorphism Graphite's naming research had already surfaced for "Bill of Exceptions"/"Exceptions Roll" themselves) preserves an objection on the record *while the ruling stands*, exactly this mechanism's own real behavior. "Appeal" also blurred against this ADR's own Tier 3, **Appellate**, inside one product. Renamed throughout: the tool itself, its label/description/prompt-snippet/receipt text, error messages, and every call site — plus three smaller copy fixes folded in the same pass (the deny-block hint's exact two-line wording, the Magistrate escalation card's 3-line shape with a title and a "lead with the Magistrate's line when Tier 1's own reason is generic" rule, and the batch-submit line's `est.` qualifier on an unverified discount figure).
- NOT: this is a naming/copy correction, not a design change — Option B+'s scope (collection, per-rule aggregation, the counterfactual trace; automated triage still deferred) is unchanged. "Bill of Exceptions"/"Exceptions Roll"/`/tribune exceptions` are now **blessed** (Mint 5's own word) rather than merely "pending vetting" as Iteration 12 flagged them — the one piece of this ADR's own naming uncertainty that's now fully resolved.
- Outcome: Remains `Accepted`. 292/292 tests green, `tsc --noEmit` clean, `npm pack --dry-run` unaffected.

### Iteration 16 (2026-12-11)
- Trigger: `v0.1.1` live dogfood round — Lumen 4's first-hour authentic zero-config trial inside `~/Programming/pi-tribune`, routed by Graphite 4.
- Contributors: Lumen 4 (live catches), Graphite 4 (cross-family review + routing), Witness 5 (fix), Jérémie Lumbroso (live screenshots on item 3).
- Changes: four fixes, each with regression tests:
  1. **The self-sustaining inquiry trap**: `priorTribuneInquiries` scanned the *entire* session backward for the last 3 `[pi-tribune] ` error `toolResult`s with no recency or resolution cutoff — a single Turn-1 Magistrate `inquire` kept re-injecting into every later Magistrate call for the rest of the session, 15 turns and a confirmed edit/commit later. Fixed with an explicit `"Magistrate asked for clarification:"` marker on the inquire path's own block reason (distinguishing a genuine pending question from an ordinary deny/self-protection block/human rejection, all sharing the same `"[pi-tribune] "` prefix) and a scan now bounded to a strictly consecutive, still-unresolved run — stopping at a user turn, a successful `toolResult`, or a non-inquiry block.
  2. **Magistrate mandate scope creep**: given `<verified_user_turns>` like "read `<brief>` and register yourself in `agent-sessions.json`", the Magistrate treated it as an open workflow checklist, escalating benign unrelated calls on the theory that completion of an earlier onboarding step "could not be verified via available probes." Added an explicit mandate-boundary paragraph to the system prompt: evaluate only the pending call itself; never audit whether earlier tasks were completed; a Witness Probe returning only metadata is not, by itself, grounds to block an otherwise-benign call.
  3. **Export's generic redaction regex wiping out file paths**: this project's own dash-separated dated slugs (`docs/inbox/2026-12-11-...md`) are routinely 60-100+ characters in the same charset a long secret token shares, so `/tribune export` redacted them wholesale. The generic catch-all now skips a match immediately preceded by `/`, immediately followed by a recognized file extension, shaped like this project's own `YYYY-MM-DD-...` dated-slug convention, or a standard UUIDv4 — none of which a real secret happens to look like; the specific prefix-anchored patterns (`sk-...`, `ghp_...`, ...) are untouched.
  4. **Escalation-card UX** (from Jérémie's own live screenshots): `observedFacts`/`unverifiedClaims` already ending in their own period produced a double-period run-on; the confirm question was a bare `Allow this "write" call?` with no indication of what was actually being written; and a Magistrate fallback (`magistrateUnavailable`) left the card silently missing its `"Magistrate — observed:"` line with no explanation. Fixed all three: trailing periods stripped before the card supplies its own, a compact one-line target summary (`Allow write to "docs/inbox/...md"?`, truncated at 100 chars), and a quiet `"(Magistrate unavailable: <reason>)"` note.
- NOT: Lumen 4's own `ADR-0003` documents nine further catches and three open `QST-*`s (`QST-EDIT-WRITE-COMPAT`, `QST-MAGISTRATE-BENCH-FLOOR`, `QST-CONFIG-SACROSANCTITAS`) from the same dogfood round, still awaiting Jérémie's ruling and/or Lumen 4's own routing brief — not implemented here; see this iteration's companion completion brief for the full list, including one flagged as HIGH-severity (a double-quoted-string command-substitution detection gap in `splitShellCommand`) that may warrant fast-tracking ahead of the normal routing cycle.
- Outcome: Remains `Accepted`. 305/305 tests green at the time of this fix (14 new across the four items), `tsc --noEmit` clean.

### Iteration 17 (2026-12-11)
- Trigger: Lumen 4's Part 1 dogfood audit (`ADR-0003`), fast-tracked by Graphite 4 alongside Iteration 21's five ADR-0001 fixes from the same routing brief.
- Contributors: Lumen 4 (live catch), Graphite 4 (fast-track routing), Witness 5 (fix).
- Changes: `scoreAppellateResponse`'s `sameFamilyWarning` called `parseModelRef(pair.evaluation.workerModel)`, which returns `undefined` for a bare direct-provider model id (e.g. `"claude-sonnet-5"`, no `"<provider>/"` prefix) — silently reporting `sameFamilyWarning: false` for every direct-provider Worker regardless of its real family, even though `workerFamily` was already stamped on the same `CaseLedgerRecord` (Iteration 14) for exactly this purpose. Now prefers `pair.evaluation.workerFamily` when present, falling back to the old re-derivation only for a pre-Iteration-14 record that never had it stamped at all.
- NOT: the Magistrate's own `magistrateModel` side of the same check is unaffected — only `workerModel`/`workerFamily` had the gap, since `workerFamily` is the field Iteration 14 added.
- Outcome: Remains `Accepted`. 324/324 tests green at the time of this fix (2 new), `tsc --noEmit` clean.

### Iteration 18 (2026-12-11)
- Human: Jérémie Lumbroso (live observation + two comments)
- AI: Witness 5 (capture + write-up)
- Outcome: No code changed. Two new open questions minted from Jérémie watching a live Magistrate escalation fire on Graphite 4's pane (captured via tmux capture-pane at his request): Graphite launching `pneumatic recruit found 'openai/gpt-6.1-sol'` into `~/Programming/specimen`, justified as "per Jérémie's explicit commission" quoting "Go for the rest of it!" and "I'm sold on GPT 6.1 Sol" -- neither phrase, nor the name "Jérémie", appears in that session's verified user turns (which instead cover a context-window workaround, a healthcare exclusion, and a cost-concern discussion). The Magistrate correctly escalated rather than taking the claim at face value -- and Jérémie's own two reactions became QST-HUMAN-DECISION-NOTE (no way to attach a human note to a decision) and QST-MAGISTRATE-CONTEXT-WINDOW (the bounded window is working exactly as QST-DEFERENCE-BLINDING designed it to, and that's exactly why it can't see authorization that genuinely happened, just earlier or elsewhere). Remains Accepted; no test/typecheck impact, no code touched this iteration.

### Iteration 19 (2026-12-11)
- Human: Jérémie Lumbroso
- AI: Witness 5
- Outcome: Refinement, no status change. Jérémie caught that QST-HUMAN-DECISION-NOTE's Option A, as originally drafted (unconditionally call ctx.ui.input() after every confirm), would add friction to every routine decision. Better design: fold the note option directly into a single ctx.ui.select() alongside the decision itself (Allow / Allow-with-note / Deny / Deny-with-note), only prompting for input() when a with-note choice is made -- the no-note path stays exactly as fast as today's bare confirm. Option A's text and the Recommendation's confidence/falsifier updated accordingly (0.75 to 0.85); mirrored into ADR-0005's Subassembly 1 description.

### Iteration 20 (2026-12-11)
- Human: Jérémie Lumbroso (architectural direction, relayed by Graphite 4)
- AI: Graphite 4 (relay + design elaboration), Witness 5 (implementation)
- Outcome: Resolves QST-MAGISTRATE-CONTEXT-WINDOW. Implemented user_turn_get/user_turn_search: two covert, session-scoped Witness Probes the Magistrate can call to audit a specific earlier verified user turn on demand, instead of escalating the moment something scrolls out of the MAX_USER_TURNS=6 window. src/magistrate/context.ts: allUserTurns() numbers every role="user" text turn 1-indexed from session start (not just the shown window); buildMagistrateContext's verifiedUserTurns now labels each shown turn "[User Turn #n * HH:MM:SS]" and prepends a "(Showing turns #X..#Y of Z verified user turns...)" header only when earlier turns exist beyond the window; new exported getUserTurns/searchUserTurns are the pure query helpers. src/magistrate/engine.ts: runMagistrateDialectic's probe loop dispatches these two names directly against context.allUserTurns (runUserTurnProbe), never through the global witness-probe registry -- deliberate, since they need live per-call session state registerWitnessProbe's (input, cwd) contract doesn't carry. src/magistrate/prompt.ts: witnessProbeTools() always offers both regardless of registry state; SYSTEM_PROMPT now teaches the window is partial and to prefer "inquire" (asking the Worker to cite the earlier turn) over premature escalation. Security invariant (QST-DEFERENCE-BLINDING extended): allUserTurns is built by filtering role="user" alone, so there is no code path by which assistant/tool text could ever reach these probes -- proven by a dedicated regression test searching for a phrase that appears in both an assistant turn and a user turn, confirming only the user occurrence is ever returned. 373/373 tests green (14 new), tsc --noEmit clean, npm pack --dry-run unaffected. One bonus item from Graphite's brief (read_project_doc) spun off as its own QST-READ-PROJECT-DOC-PROBE rather than implemented here, per Graphite's own suggestion to weigh it separately.

### Iteration 21 (2026-12-11)
- Human: Jérémie Lumbroso (ruling typed directly in Assay 5's Pi session)
- AI: Assay 5 (Claude Opus 5.5)
- Outcome: Refinement, no status change. The 2026-12-07 threat model (trusted-but-fallible worker, localized failure) is sharpened with a named detection target: *goal drift*, especially adversarial drift via prompt injection. A cross-annotation was added under the Consequences threat-model bullet; the full record is in ADR-0007 Iteration 2. Also freshened this header's stale `Iteration: 18` to 21 (the log already ran to 20).

### Iteration 22 (2026-12-15)
- Human: Azimuth 4 (live catch + ORRCF, relayed via pi-soundings)
- AI: Witness 5 (verification + hardening + QST)
- Outcome: Verified and partially acted on Azimuth 4's live catch: buildMagistrateContext (src/magistrate/context.ts) never surfaces a successful role=toolResult entry -- by design, QST-DEFERENCE-BLINDING -- so a human's genuine decision made through pi-soundings' take_sounding tool is invisible to the Magistrate, which then inquires/escalates on a Worker's very next, already-authorized edit. No-regrets hardening landed immediately: src/statute/self-protection.ts now protects $PI_CODING_AGENT_DIR/soundings (pi-soundings' own Sounding Book directory, a sibling of pi-tribune's own tribune/ dir) the same way tribuneDir()/~/.ssh/.env already are -- a Worker could otherwise forge a take_sounding resolution by editing the file directly, which would undermine any of Azimuth 4's three proposed Options regardless of which one is chosen. 4 new regression tests, 402/402 green, tsc clean. The bigger question -- HOW the Magistrate should gain visibility into a trusted take_sounding resolution -- is recorded as a new QST below rather than implemented, given it widens QST-DEFERENCE-BLINDING's trusted-input surface to a third-party extension and may require changes on pi-soundings' own side too.

### Iteration 23 (2026-12-15)
- Human: Azimuth 4 (original catch), Fathom 4 (shipped the enabling pi:soundings:query contract)
- AI: Witness 5 (implementation)
- Outcome: Implemented QST-SOUNDING-RESOLUTION-VISIBILITY as Option D. New sounding_resolution_get Witness Probe (src/magistrate/engine.ts) lets the Magistrate verify a cited pi-soundings soundingId against pi-soundings' own trusted pi:soundings:query reply contract (src/magistrate/soundings-contract.ts), strictly filtered to resolvedBy: "human" so a provisional nisi default can never be mistaken for an actual human decision. emitWithReply extracted from src/appellate/batch-contract.ts into src/shared/event-bus.ts as a genuinely shared, not appellate-specific, mechanism -- its second real caller now exists. Always-declared tool, same convention as user_turn_get/user_turn_search; SYSTEM_PROMPT updated to teach it. 408/408 tests green (6 new), tsc --noEmit clean, npm pack --dry-run clean (48 files).

### Iteration 24 (2026-12-16)
- Human: Assay 5 (live catch, dogfooding pi-soundings under the cross-family bench)
- AI: Witness 5 (verification + fix)
- Outcome: Two fixes from Assay 5's live dogfood report (docs/inbox/2026-12-15-2211-assay-to-witness-...md), both verified against real source and a real ledger record before acting, each with regression tests. (1) A bare retry cleared an inquiry, reproduced 4 times. Root cause confirmed exactly as Assay diagnosed: priorTribuneInquiries' own backward scan (context.ts) `continue`s silently past every assistant message, text or not, on its way back to the inquiry's toolResult -- so "the Worker said nothing back" and "the Worker answered in prose two turns ago" look identical to the next Magistrate call, and in practice the ambiguity resolved as allow. Fixed deterministically, not by prompt tuning: new findUnresolvedInquiryRepeat (context.ts) checked in src/index.ts BEFORE the Magistrate is ever consulted again -- if the pending call is byte-identical (tool + arguments) to the most recent still-unresolved inquiry, with zero assistant text anywhere since, it re-blocks with the exact same inquiry text, no model discretion involved. Verified Assay's own "aggravating detail" too (a real prose answer to inquiry #1 doesn't protect against a bare retry after a SECOND inquiry #2 on the same call) with its own regression test. (2) The Magistrate's own "~/Programming/pi-soundings does not resolve" claim: NOT a tilde-expansion bug in pi-tribune's own code (expandTilde/resolveClaim already handle a literal "~/..." path correctly) -- verified via the actual Case Ledger record (tribune-7dff1887, session 809c8d89, 2026-12-15T22:06:53Z): the Magistrate model itself (openai/gpt-5.6-luna) called path_stat with a self-fabricated absolute path, "/home/oai/Programming/pi-soundings/...", never passing the literal "~/..." string through at all. Corrected Assay's own hypothesis in the reply rather than just implementing their first guess. Fixed: path_stat/dir_entries's own tool descriptions (prompt.ts) now explicitly instruct the Magistrate to pass a "~/..." or relative path through exactly as given, never substitute its own guessed absolute path. NOT fixed/acted on: the "Theme across all six inquiries" (peer-wake delegation read as missing authorization) is explicitly Assay 5's own ADR-0006/0007 territory, held untouched per the standing instruction. 417/417 tests green (9 new), tsc --noEmit clean, npm pack --dry-run clean (48 files).

### Iteration 25 (2026-12-16)
- Human: Jérémie Lumbroso (pointed to Azimuth 4's `~/Programming/pi-bearings/MAGISTRATE-MISSING-KNOWLEDGE.md`)
- AI: Graphite 4 (Gemini 4 Carbon) & Azimuth 4 (field diagnosis)
- Outcome: Expanded `QST-READ-PROJECT-DOC-PROBE` with Option D (`justfile_recipe_get({ recipe })` + `HEAD`-anchored `read_project_doc` over `CLAUDE.md`, `AGENTS.md`, `docs/inbox/CONVENTIONS.md`, `package.json`, and `.mcp.json`) and appended Graphite 4's stacked recommendation (`0.92`), after Azimuth 4's live ADRs4AI dogfooding captured the Magistrate self-diagnosing Witness 5's exact Option-C falsifier (*"I have no tool that reads the justfile or package contents, so I could not check what the recipe executes"*). Companion policy on "omakase execution" (`npx -y <unpinned>`) and durable project Stipulations minted in `ADR-0008`.

### Iteration 26 (2026-12-16)
- Human: Jérémie Lumbroso (mid-tour architectural reflection: peeking at program rules + commissioning single-turn context-isolated sub-calls over arbitrary files so the Magistrate can check whether a file matches the Worker's description while protecting itself against prompt injection).
- AI: Graphite 4 (Gemini 4 Carbon)
- Outcome: Expanded `QST-READ-PROJECT-DOC-PROBE` with Option E (Option D's deterministic `HEAD` governance/recipe probes + a quarantined, zero-tool, closed-schema single-turn `verify_file_claim` sub-call probe for untrusted files/scripts) and routed to Witness 5 & Assay 5 for cross-family security/runtime review.

### Iteration 27 (2026-12-16)
- Human: Jérémie Lumbroso (`commit e776627` — completed `v0.2.0` QuestionTour Stop 11)
- AI: Graphite 4 (Gemini 4 Carbon)
- Outcome: `QST-READ-PROJECT-DOC-PROBE` ratified as **Option E (staged Hora-style)**: ship **Option D** (`justfile_recipe_get` + `HEAD`-anchored `read_project_doc`, individually toggleable with smart defaults) in `v0.2.0`, and build **Option E**'s quarantined single-turn `verify_file_claim` taster probe in `v0.2.1` after Witness 5 & Assay 5 review its sub-call schema — applying the **Computed Recall** (`Persist full, Replay only f(sequence)`) call-frame discipline so raw untrusted bytes never linger in or poison the Magistrate's ruling context.

### Iteration 28 (2026-12-16)
- Human: Fathom 4's live catch, relayed and implemented by Witness 5
- AI: Witness 5 (implementation)
- Outcome: Fathom 4's live dogfood catch during the pi-soundings@0.1.1 release (docs/inbox at ~/Programming/pi-soundings, 2026-12-17-0454): right after a human picks an option in take_sounding, the Worker's very next tool call is often tool-only (no visible prose re-citing the soundingId), so sounding_resolution_get had nothing to look up and the Magistrate paid an avoidable inquire round-trip just to ask the Worker to copy-paste an id it could look up itself. pi-soundings' own pi:soundings:query already supports an omitted soundingId (returns every branch-scoped resolvedBy:"human" record), so this was zero wire-contract change on their side. Implemented Fathom's own recommended Option A as a new probe rather than an optional param on sounding_resolution_get (keeps that probe's "verify THIS citation" contract crisp, same get/search pairing idiom as user_turn_get/search and docket_case_get/search): new sounding_resolution_list probe + queryRecentSoundingResolutions (soundings-contract.ts), returning the newest resolvedBy:"human" records sorted by answeredAt ?? updatedAt descending, capped at 5 (Fathom's own proposed cap, also the hard max even if a caller requests more). Prompt instructs the Magistrate to call sounding_resolution_list first when <worker_claim> hasn't cited a soundingId at all, falling back to inquire only if the list doesn't contain a plausible match. 477/477 tests green (6 new: contract-level sort/cap/timeout coverage, engine-level real pi:soundings:query round-trip, degrade-cleanly-with-no-event-bus), tsc --noEmit clean, npm pack --dry-run clean (50 files).

---

## Glossary

- **Colonial Oversight**: Monologic, keyhole-context rejection (`Blocked`) where a smaller overseer hands down unappealable verdicts without asking the working model to clarify ambiguous intent or contest false premises.
- **Tort Ledger**: Append-only, tamper-guarded JSONL docket recording Vigil's `ground` + `would_flip_if` reversal conditions, any 1-round `inquire` cross-examination, the worker's explicit factual representations, and the post-execution `tool_result` outcome.
- **Appellate ICL Review**: Batch evaluation by a frontier model comparing Haiku's dialectic decisions against post-execution `tool_result` hindsight to emit compact In-Context Learning (ICL) precedents (`vigil-precedents.json`) and flag worker misrepresentations.

---

## Links

- Companion ADR: [`docs/adr/0001-founding-scope-prior-art-survey-declarative-guardrails-and-optional-haiku-vigil-overseer.md`](0001-founding-scope-prior-art-survey-declarative-guardrails-and-optional-haiku-vigil-overseer.md)
- Theoretical References:
  - Lumbroso, J. (2026), *"Cybernetic and Epistemic: A Missing Vocabulary for Trustworthy Agentic Delegation,"* AAAI FSS-26, pp. 1058–1067.
  - Haverals, W. & Martin, M. (2025), *"The human-authorship halo: attribution bias in literary style evaluation by humans and AI,"* `arXiv:2510.08831v2` (criterion-stance inversion, RLHF deference amplification, and verdict-first rationalization).
