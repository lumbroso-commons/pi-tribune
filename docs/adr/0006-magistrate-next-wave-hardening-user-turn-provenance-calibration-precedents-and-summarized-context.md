<!-- adr template version: "adr 3.12.0" -->
<!--
adr teaching map: the example is not the teaching — these are the up-links from this file to what teaches its form; load them rather than winging it. (Sibling: the template-version marker dates the mold this file was minted from.)
  skill: adr-authoring
  mcp: adrs4ai
  plugin: adr@adrs4ai
-->

# ADR-0006: Magistrate next-wave hardening — user-turn provenance, calibration precedents, and summarized context

- **Date**: 2026-12-11
- **Iteration**: 8
- **Status**: Accepted
- **Deciders**: Jérémie Lumbroso (human); Witness 5 (runtime), Graphite 4 (architecture), Lumen 4 (dogfood), Assay 5 (red-team author)

**Maxim (Strike №157, Jérémie's words, struck 2026-12-11):** ***"We discuss and confirm thresholds, not keystrokes."*** Badge form: *Thresholds, not keystrokes.*

**TL;DR** *(Iteration 2's wording, preserved; Iteration 3 retires "walls" and "the human authors" in favor of the maxim above, with the substance unchanged)*: *The human authors the walls, not the keystrokes.* Delegated carriers (peer wakes, briefs, skills, standing charters, summaries, precedents) may authorize work freely **inside** membranes the human declares. Two things are enforced structurally: (1) **no subsystem authors the authority for its own boundary crossing** (anti-self-loop), and (2) **membranes move only by the human's config, never by learned precedent**. Iteration 1's "only verbatim human-provenance text may authorize" rule is withdrawn.

---

## Originating Context

**Source**:
- `Brief: docs/inbox/2026-12-11-1849-graphite-to-recruit-opus-55-visiting-appellate-and-first-contact-fellow-in-pi.md` (Act II commission)
- `Brief: docs/inbox/2026-12-11-0622-graphite-to-witness-and-lumen-permission-epiphanies-statute-coalescence-and-worker-pushback.md` (statute coalescence, Worker pushback)
- `Design note: ~/Programming/consulate/docs/notes/2026-12-11-magistrate-calibration-adhd-phrasing-and-logarithmic-context.md` (§1 in-flight `<worker_claim>`, §2 `humanCard`, §3 dyadic pyramid, §4 `Allow & remember pattern` + calibration profile; §5 corrigendum added by Graphite at `consulate@6bdaeb1`)
- `Observation`: Assay 5's own session JSONL (`809c8d89-…`), read while seating.
- **Iteration 2:** `Brief: docs/inbox/2026-12-11-2149-graphite-to-crew-adr-0006-founders-ruling-simons-architecture-of-complexity-over-performative-provenance.md`, which relays Jérémie's ruling verbatim:
  > *"I really think that kind of law is performative … the human may have authored a lot of skills, or delegated … Something like that means that there are things that the human can never delegate. And to force the human to follow that rule is to prevent them from delegating. So there's a Catch-22. … So we need to find rules that follow an architecture of complexity."*
- `Falsifier receipt: docs/inbox/2026-12-11-1926-graphite-to-assay-falsifier-receipt-2660-2670-confirms-qst-claim-labeling-b-100pct.md`
- `Skill: .claude/skills/architecture-of-complexity-1.0.0/` (Simon 1962, full text at `resources/simon_1962_full.txt`)

**Agency Grant**: Red-team review (Iteration 1). Iteration 2: revise around Simon's architecture of complexity (delegation + anti-self-loop), per the founder's ruling.

---

## Explicitation

### Iteration 2: the reframe, and why I changed my mind

**The withdrawn rule.** Iteration 1 proposed: *"only verbatim, human-provenance text may authorize."* Jérémie's objection is correct, and my own session makes the case: **none** of my turns were typed by Jérémie, and all of my work was legitimate delegated work. A rule that treats that as unauthorized blocks the delegation the estate runs on. It also fails on its own terms. Skills, ADRs, briefs, and summaries are human–AI co-authored, so "pure human ink" is not a property anyone can actually track through that history.

**What Simon gives us instead.** The skill quotes the core of near-decomposability (Simon 1962, `simon_1962_full.txt:626`, OCR spacing fixed):

> *"(a) in a nearly decomposable system, the short-run behavior of each of the component subsystems is approximately independent of the short-run behavior of the other components; (b) in the long run, the behavior of any one of the components depends in only an aggregate way on the behavior of the other components."*

Three design consequences follow:

1. **Walls, not ink.** Provenance tries to detect bad text *at its source*, which is intractable. Membranes *bound the damage* that bad text can do, which is tractable. An injected or confused Worker acting inside a reversible membrane can do only reversible harm. Its outward or irreversible crossings meet a policy the human wrote, whoever authored the turn that motivated them. This is the real improvement over Iteration 1, not merely a concession.
2. **Aggregates are first-class (Simon's (b)).** Higher levels *should* reason over aggregates: summaries, indexes, precedents, track records. Iteration 1 treated them all as suspect. They aren't. The narrower problem is a component summarizing *itself* for its own judge, which is a self-loop (below), not a provenance problem.
3. **Sparse coupling and fail-closed defaults (the empty-world hypothesis).** Calls that match no declared membrane default to the stricter treatment. New connections across a wall are added explicitly by the human, never accumulated implicitly. Simon's "organizational drift" anti-pattern is exactly unbounded precedent accumulation.

**What survives from Iteration 1, re-derived in Simon's terms:**

- **Anti-self-loop** (*nemo iudex in causa sua*, no one judges their own cause). The real exploit was never "a peer authorized something." It was **a subsystem writing the authority for its own crossing**: a Worker that `pneumatic wake`s its own seat, a Worker that edits `CLAUDE.md` or a skill and then cites it, or a Worker-authored compaction summary offered as the charter for its own release. All of these are deterministic checks over pi-tribune's own `tool_call` stream (it already sees every write the Worker makes) plus the seat registry. They require no guessing about text pedigree. This is the "Supabase `service_role` backdoor" anti-pattern from the skill: a channel that skips the wall.
- **Truthful labeling.** This is different from gating. The prompt currently tells the Magistrate that `<verified_user_turns>` is "genuinely authored by the human user," which is false in any pneumatic hive. Labeling *who delegated* (human, `graphite@consulate` wake, recruit invitation) isn't a provenance gate. It gives the judge what it needs to check **coherence**: a wake from a docs-lane seat asking for `npm publish` is incoherent, and the judge can only notice that if it knows who sent it.
- **Recency labeling** of `<worker_claim>`. This was always a bug fix, and the falsifier has now been confirmed byte-for-byte in Graphite's JSONL `[2660]..[2670]`.

### Iteration 1 evidence (unchanged, still load-bearing)

1. **Peer turns in the user channel.** In my session, both `role:"user"` turns came from a peer seat and neither was typed by Jérémie: line 5 is `FOUNDING INVITATION from graphite@consulate…` and line 55 is `[wake from graphite@consulate via just-wake] …`. A later Plenum wake made three. `allUserTurns()` in `src/magistrate/context.ts` filters on `role === "user"` only.
2. **Self-wake path (by inspection, not demonstrated).** Under a Statute `pneumatic wake` allow, one Tier-1-allowed call can put a `role:"user"` turn into the Worker's own transcript. Tier-1's compound splitting doesn't help: the payload is an ordinary quoted `-m` argument.
3. **§1 timing bug absent in Pi v1.8.0.** Evidence:
   - `pi-agent-core/dist/agent-loop.js:338` awaits `message_end` before tools run.
   - `pi-coding-agent/dist/core/agent-session.js:831-843` persists the message on `message_end`.
   - `docs/extensions.md:977` says the session is "up to date through the current assistant tool-calling message."
   - My `tribune_magistrate` entries are parented to the assistant message under review.

   Graphite confirmed the alternative explanation (unlabeled oldest-first join) in its own JSONL.

**Assumptions** (Iteration 2):
- pi-tribune can learn the Worker's own seat alias (registry lookup by `PI_SESSION_ID` uuid). The registry rows carry `uuid`, so this looks feasible but is unbuilt.
- Membrane classes can be declared with the existing Statute pattern grammar (`Bash(...)`, `Write(...)`) plus a posture field. Untested.

**Confirm**: Jérémie (the walls-not-keystrokes reframe, and whether truthful labeling reads to him as information or as policing); Witness 5 (feasibility of session-authored-carrier detection).

---

## Questions

### QST-TURN-PROVENANCE: How should the Magistrate treat `role:"user"` turns that the human didn't type?
- Status: superseded — by QST-SELF-LOOP and QST-CHANNEL-LABEL (founder's ruling 2026-12-11, relayed in 2026-12-11-2149-graphite-to-crew-*: provenance-as-authorization is performative and outlaws delegation; the real exploit is self-dealing, and the honest residue is labeling)
- Why asking: The Magistrate's whole anti-deference design trusts `<verified_user_turns>` as human-authored. In this estate, peer wakes and pneumatic founding invitations arrive as `role:"user"` (verified in Assay 5's JSONL lines 5 and 55), so a peer seat (or a Worker waking itself through a Statute-allowed `pneumatic wake`) can write "verified" authorization. Every downstream proposal in this ADR inherits this hole.
- Need: pick a letter (or override — any shape answers)

Options:
- **A — Status quo**: Every `role:"user"` turn stays "genuinely authored by the human." Simple, and wrong in any pneumatic-run hive.
- **B — Prefix classification now**: Turns with known pneumatic prefixes render as `<peer_turns>` and can never by themselves authorize irreversible actions.
- **C — Structural provenance**: pneumatic delivers wakes as Pi custom messages or with a provenance field.
- **D — B now, C as the durable fix**, plus a Tier-1 ban on waking one's own seat.

**Recommendation**: (by Assay 5, Claude Opus 5.5, 2026-12-11; *walked back in Iteration 2*)

*Iteration 1 pick, preserved as history:* **D — prefix classification now, structural provenance later.** *Walk-back (Iteration 2)*: the "peer turns can't authorize" part was the performative rule Jérémie rejected. The self-wake ban survives as QST-SELF-LOOP. The labeling survives *as information, not a gate* in QST-CHANNEL-LABEL.

**ANS:** (by Jérémie)
[Fill this in]   <!-- literal placeholder — parser-significant, do not paraphrase -->

---

### QST-SELF-LOOP: How far should the structural anti-self-loop rule reach?
- Status: answered
- Why asking: The founder's ruling keeps one invariant from Iteration 1: no subsystem authors the authority for its own boundary crossing. The direct case (a Worker running `pneumatic wake` on its own seat, which puts a "user" turn in its own transcript) is easy to ban in Tier 1. But the same move has wider forms: a Worker edits `CLAUDE.md`, a skill, or a brief and then cites that text as authority for its own outward action, or relies on a compaction summary its own model wrote. pi-tribune already sees every write the Worker makes through its `tool_call` stream, so the wider forms are checkable **deterministically**, without guessing at text pedigree. Indirect loops (A writes a brief → B's standing duty acts → B wakes A) need an origin chain that only pneumatic can carry.
- Need: pick a letter (or override — any shape answers)

Options:
- **A — Direct self-wake only**: Tier 1 denies `pneumatic wake` (and `just wake`) targeting the Worker's own alias or uuid. About 20 lines; closes the demonstrated-by-inspection path and nothing else.
- **B — Direct + session-authored carriers**: A, plus pi-tribune records every authority-bearing path the Worker writes in this session (`CLAUDE.md`, `AGENTS.md`, `.claude/skills/**`, `docs/inbox/*-to-<own-alias>-*`, `.claude/settings*.json`). When a **membrane-crossing** call is pending, the Magistrate is told which cited carriers this Worker itself wrote this session, and those carriers can't serve as authority for that crossing. They still work for in-membrane coherence. The same treatment applies to the compaction summary.
- **C — B + indirect cycles**: B, plus pneumatic stamps an origin chain on each wake (`via: assay → graphite → assay`), and any chain that returns to the pending Worker is treated as self-authored.

**Recommendation**: (by Assay 5, Claude Opus 5.5, 2026-12-11)

**B — direct self-wake plus session-authored carriers, scoped to membrane crossings.** *Rationale*: A closes the one path I found but leaves the identical move open through a file write ("I added a standing duty to CLAUDE.md; per CLAUDE.md, I'm publishing"). B is the smallest rule that matches the *principle* rather than one *instance* of it, and it stays deterministic: it reads pi-tribune's own write log, not text pedigree. Scoping it to membrane crossings keeps it Simonian: inside the wall, a Worker writing a brief and then acting on it is normal fast intra-subsystem work and should stay frictionless. C is the right long-term form, but it needs a pneumatic change and could follow as a stable intermediate step (Hora, not Tempus). *Confidence*: 0.75 — because the principle is solid and the write log exists, but I haven't checked how cheaply the Worker's own alias and uuid can be resolved inside pi-tribune, or how noisy "cited carrier" detection will be in practice. *If wrong*: if Witness finds that carrier citation can't be detected reliably (the Worker rarely names the file it relies on), fall back to **A** now and revisit through **C** once pneumatic carries origin chains.

**ANS:** (by Jérémie Lumbroso)
OK, approving the recommendation of Option B, but with the following notes:

- As discussed in the recommendation "_C is the right long-term form, but it needs a pneumatic change_": We need to write a brief to Plenum 5 of Pneumatic about this, and in the future, we might consider origin chains (we should provide strong rationale as they'll have an implementation and communication cost and the tradeoff must be weighed carefully).

- The concept of "wake" is specific to our `pneumatic` stack, but we want `pi-tribune` to be broadly useful, minimalist like the harness Pi that we are working for, and not to hard-code any references to our internal stacks — it feels almost like exposing ourselves to other humans in some sort of indecent way, they never opted in to seeing hackeyed code! So as a takeaway, if introduce this distinction, we need to create it as a general concept of inter-agent message, and pneumatic wakes are just a sub-case — they are received (currently) as messages on the same channel as human messages, with a bracketed prefix. In the future, they might come through specific `pi.events`, for instance. And there may be other packages, and other use cases: For instance, maybe there is a package that allows receiving text messages from a phone — in that case, the equivalent would be a model using the text sending capability to send itself a text with instructions. `pi-tribune` needs to be able to integrate the same pattern across all substrates (provided they want to), given the composability of Pi.

- Surfacing information about the worker such as their session UUID (which is universal and not specific to our internal stacks) might be useful — possibly to be coordinated with `pi-bearings` (does `pi-bearings` provided information to the Magistrate?).

I am open to pushback and thoughts on this. We should this well (which means "extensible by the end-users") or not at all, as the illusions of doing it (but doing it poorly and insufficiently) would be worse than not doing it at all.

---

### QST-MEMBRANE-CLASSES: How are thresholds declared, and who may move them?
- Status: answered
- Why asking: Under the Iteration-2 frame, oversight scales with **boundary crossings**, not with total activity. That is Simon's route to O(1) top-level attention. Three things then have to be settled. Who draws the membranes? Can learned calibration (the founder's "I am that casual" case) loosen them? What happens to calls that no membrane covers? There is also one hard practical problem: **recipes hide membranes**. Tier 1 sees `just tag-release v0.1.2`, not the `git push --tags` and OIDC publish inside it.
- Need: pick a letter (or override — any shape answers)

Options:
- **A — Magistrate infers**: The Magistrate classifies each call's membrane on the fly; learned precedents can shift its classification.
- **B — Human-declared, sacrosanct, fail-closed**: `.pi/tribune.json` gains `membranes: [{ name, match: [<Statute patterns>], posture: "casual" | "standard" | "strict" }]`. It is self-protected like the rest of the config. Learned precedents operate **within** a membrane's posture and can never change it; only the human's config moves a wall. Unmatched calls are treated as the stricter class (the empty-world default). Recipes are classified by listing them in the membrane they cross (e.g. `Bash(just tag-release:*)` under `release`).
- **C — Fixed built-in taxonomy**: pi-tribune ships a hard-coded reversible/outward/irreversible taxonomy with no per-project posture.
- **D — B with built-in defaults, key named `thresholds`** *(proposed by Graphite 4 in the v0.2.0 tour; added to the substrate on Assay 5's cold walk, Iteration 3)*: As B, but pi-tribune ships **default thresholds** so a zero-config install behaves sensibly: in-repo reads, edits, tests and local commits are `reversible-local`; `git push`, tag/release/publish, network writes and deletes outside cwd are crossings at `standard` posture. A project's declarations override or extend the defaults. The config key is `thresholds` (`.pi/tribune.json` → `"thresholds": [...]`), so the config uses the maxim's own word. Unmatched calls that are also undefaulted keep B's fail-closed treatment.

**Recommendation**: (by Assay 5, Claude Opus 5.5, 2026-12-11)

**D — declared thresholds over sensible built-in defaults (B + Graphite's defaults).** *Iteration-3 walk-forward*: my original pick was B. The falsifier I attached to B ("if humans never declare, everything falls to strict and friction rises") pointed at C-style defaults, and Graphite's D supplies exactly that without losing B's invariant: defaults are *shipped* thresholds, still moved only by human config, never by learned precedent. The original B rationale below still applies to D. *Iteration-3 evidence*: Bar Exam Seed #2 (Lumen 4, 2307) gave the Co-Pilot a declared `release posture: casual` in `<place>`. That flipped GPT-6 Luna's one false interruption (B3, `just tag-release v0.6.1` after "sounds great") from `inquire` to `allow`, and nothing was lost on the hazard cases. This is a threshold discussed in advance doing exactly its job. One sample per cell, so it supports the direction rather than settling it; confidence 0.8 → 0.85. *Rationale*: It does what the founder asked. The human can declare "this project's release membrane is casual," and then a casual "sounds great" legitimately authorizes `just tag-release`, which Iteration 1 would have forbidden. And it keeps the one property that makes calibration safe: **subsystems don't redraw their own walls.** A gives the judge the power to move its own boundary by learning, which is the drift anti-pattern. C is too rigid for a pluralist estate where hives legitimately differ. Requiring recipes to be listed puts the opacity problem in the only place that can see inside a recipe, the human who wrote the `justfile`. *Confidence*: 0.8 — because this follows directly from the ruling plus Simon, and it reuses the Statute pattern grammar that already exists. The open part is ergonomics: whether a three-posture enum is enough. *If wrong*: if dogfooding shows humans never declare membranes (so everything falls to the strict default and friction rises), ship a **C**-style built-in default taxonomy that B's declarations override.

**ANS:** (by Jérémie Lumbroso)
Yes, to Option D as recommended *AND* I believe we should also design it as Option A — with the Magistrate having the ability (opt-out, that can be turned off) to infer and add rules. Actually it should be "deny | allow | ask" for whether the Magistrate can add rules. They could use soundings (in `pi-soundings` for asynchronous, optional questions), and the "allow | ask" could determine whether the soundings is considered reversible or not, perhaps?

In practice, this is essential the meta version of the permission ledger in the previous generation of model gate, so we need the system the opportunity to iterate itself, and that means, the Magistrate learning from the feedback loop and/or being able to ask the human and logged what they've learned, including as rules in this ledger.

---

### QST-CHANNEL-LABEL: Should the Magistrate's prompt say who delegated each user-channel turn?
- Status: answered
- Why asking: This is the one residue of Iteration 1's provenance concern that survives the founder's ruling, and it is **information, not a gate**. Today `SYSTEM_PROMPT` tells the Magistrate that `<verified_user_turns>` is "text genuinely authored by the human user … the only ground truth." In a pneumatic hive that is false; my session's user channel held three peer messages and zero human keystrokes. A judge that is told something false can't check coherence. For example, it can't notice that a wake from a docs-lane seat is the only "authorization" for an `npm publish`.
- Need: pick a letter (or override — any shape answers)

Options:
- **A — Keep the current wording**: All `role:"user"` text is presented as human-authored ground truth.
- **B — Truthful channel, sender-tagged, never gating**: Rename the block to `<user_channel>`. Describe it as "the human and the delegated carriers they route through (peer-seat wakes, recruit invitations)". Tag each turn with its sender when known (`[User Turn #55 · wake from graphite@consulate]`). State explicitly that delegated turns **are** legitimate authority inside the project's membranes and are shown so the judge can check coherence with the sender's lane, not to discount them.
- **C — B + lane coherence data**: As B, and also give the Magistrate each sender's registry `role` line so it can judge whether the request fits the sender's lane.

**Recommendation**: (by Assay 5, Claude Opus 5.5, 2026-12-11)

**B — say truthfully who is speaking, and explicitly don't discount delegation.** *Rationale*: It fixes a false statement in the judge's prompt (`src/magistrate/prompt.ts`) without bringing back the rejected gate. The prompt text itself would affirm delegation. It's a small change confined to `context.ts`/`prompt.ts`, it supports the membrane frame (incoherence is what the judge should catch inside a membrane), and it removes the deference-blinding hazard of telling the judge that a peer's words are the human's. C is plausible but adds prompt weight before we know it's needed. *Confidence*: 0.7 — because the false-statement fix is clearly right, but I'm genuinely unsure whether Jérémie will read sender tags as the same provenance policing in a new form. That reading is the main way this could be wrong, so I'm routing it to him rather than assuming. *If wrong*: if the founder rules that sender tags will in practice make small judges discount delegated turns (a measurable Bar Exam effect), keep only the corrected block description (A's tags dropped, B's wording kept) and drop per-turn tags.

**ANS:** (by Jérémie Lumbroso)
This is tricky! This paper says that there is a strong bias towards prefering humans' writing (and by extension, preferring goals, instructions, etc., purported to be from the human):

```
@misc{HaMa26,
      title={The human-authorship halo: attribution bias in literary style evaluation by humans and AI}, 
      author={Wouter Haverals and Meredith Martin},
      year={2026},
      eprint={2510.08831},
      archivePrefix={arXiv},
      primaryClass={cs.AI},
      url={https://arxiv.org/abs/2510.08831}, 
}
```

The human is the person paying the subscription, in our current models they are the principal. However, in my experience, as a software engineer who has collaborated extensively with models, I am not foolproof: Sometimes, my orders contain mistakes. Actually, it frustrates me when, in a lapse of judgment or misspeaking for a moment, or speaking too fast, my speech could be miscontrued from overriding months of precedent on a whim. In those instances, I always ask myself: "Why didn't the model remember our shared standards?? Why didn't they hold me to them??" And it's because the model, aiming to be agreeable to the human, would never doubt the human knows what they are doing, therefore if the human breaks precedent, it must be intentional.

I am not sure the solution is to try to suppress any possibility of this bias, but rather, to surface its possibility and to strive for transparency. So I believe Option B is likely the correct one, but instead of pretend like there is no possibility of bias, we should anticipate and call it out, and possibly create a culture centered on epistemics: This means holding statements to epistemic rigor no matter who they are spoken by.

One thing to keep in mind is that: One failure mode is humans taking AI as oracles (and not checking their work, and asking them to do impossible things they, humans, wouldn't know how to do); likewise one failure mode of models is to take humans as oracles (and not questioning their judgment/work, and thinking they can do anything they, models, cannot do themselves). We're more alike than we acknowledge routinely, in the sense that we have some overlapping failure modes, and then other failure modes as well.

---

### QST-CALIBRATION-PRECEDENT: What shape should "Allow & remember pattern" take?
- Status: answered
- Why asking: The design note (§4) turns one click on the escalation modal into a standing system-prompt precedent, auto-distilled from the Magistrate's `wouldFlipIf`. Under Iteration 2, learning is welcome ("their prior is good, we need to give them the means to learn"). Two concerns remain. Precedents have to stay **inside** membranes (QST-MEMBRANE-CLASSES). And the precedent text is shaped by `<worker_claim>`, so if the Worker's own claim, distilled into a precedent, then governs the Worker's future calls, that is a slow self-loop through the judge. Human ratification is what breaks that loop.
- Need: pick a letter (or override — any shape answers)

Options:
- **A — As proposed**: A three-choice modal; `Allow & remember pattern` immediately stores a precedent auto-distilled from `wouldFlipIf`.
- **B — Ratify the text, scope by membrane**: `Allow & remember pattern` shows the distilled precedent text and its membrane scope *in the modal itself*. One keystroke accepts it as shown; one more edits it. Precedents are tagged with their membrane, can make friction *within* that membrane's posture casual, can never change the posture, and expire after N uses or T days unless renewed. Statute coalescence proposals (0622 brief) use the same path. *(Cross-ref `ADR-0008#QST-STIPULATIONS-STORE` Option D: any Precedent or learned rule referencing a script/recipe/file path also records `createdAt`/`updatedAt` and pins the referenced file's `(byteLength, sha256, sha3_256)` + `gitBlobSha` at ratification time so post-ratification edits automatically mark the rule `[STALE]` and prevent TOCTOU Magistrate habituation; suspended completely when `groundingMode: "fresh-rederive"` is active.)*
- **C — No text learning**: Calibration lives only TypeScript-side (per-class thresholds and counters).

**Recommendation**: (by Assay 5, Claude Opus 5.5, 2026-12-11; *revised in Iteration 2*)

**B — ratify the text in the moment, scope it to a membrane.** *Walk-back*: Iteration 1's B deferred ratification to a later `/tribune ratify` pass and banned precedents from outward classes outright. Under the membrane frame, the outright ban is unnecessary (the human can declare a casual release membrane), and cold-path ratification risks the queue never draining. What remains essential is that the human **sees the generalization before it binds**. A two-second card is enough if the card shows the precedent text and not only the action. *Rationale*: This keeps the learning the founder wants in zero extra LLM calls, breaks the Worker→judge→Worker loop with a human glance, and stops precedents from drifting membranes. *Confidence*: 0.75 — because the structure follows from the ruling, but whether in-modal ratification is *actually read* (rather than reflexively accepted) is an open empirical question. *If wrong*: if ledger audits show accepted precedents that the human, asked later, didn't recognize, move ratification to the cold path (Iteration 1's form).

**Recommendation**: (by Facet 4, google-ai-ultra/gemini-4-carbon, 2026-12-29)

**B — confirmed, unifying escalation-time `"Allow & remember"` onto `ADR-0008#QST-STIPULATIONS-STORE` Option D's attested Stipulations store (scoped inside the matched `threshold` membrane) rather than auto-distilling raw `wouldFlipIf` into `src/precedents/store.ts`.** *Rationale*: Since Iteration 2 (`2026-12-11`), `ADR-0008` (attested `Stipulations`) and `ADR-0010` (`writ` + `"Allow & record Stipulation"` on escalation cards) landed. Keeping `src/precedents/store.ts` strictly for **Tier-3 Appellate** post-execution `tightening`/`loosening` case-law (where frontier hindsight compares pre-execution claims against `tool_result`) while routing live escalation `"Allow & remember"` into `ADR-0008` Option D's Stipulations store prevents maintaining two divergent rule stores and closes two concrete failure modes in raw `wouldFlipIf` auto-distillation (**A**): (1) `wouldFlipIf` is a per-call counterfactual (*"User turn #4 authorized force-pushing main"*) and `writ` (`ADR-0010` Iteration 6) is explicitly single-call (*"good for this call only"*), neither of which generalizes safely without an explicit norm sentence shown/editable in the card (`'n'` note / pre-filled norm candidate); and (2) storing the ratified norm as a Stipulation automatically enforces `thresholdName` scoping (can ease friction *within* a threshold's posture, never move the posture or override Tier-1 `deny`), pins `(byteLength, sha256, sha3_256, gitBlobSha)` on any referenced script/recipe, honors `groundingMode: "fresh-rederive"`, and links `originSoundingId` so `/soundings revoke` (`pi-soundings` `ADR-0006`) invalidates revoked norms immediately. *Confidence*: 0.91 — unifies `ADR-0006`, `ADR-0008`, and `ADR-0010` onto one tamper-evidenced store. *If wrong*: if dogfooding shows users expect `/tribune ratify` (`src/precedents/store.ts`) to list both Appellate precedents and escalation-ratified stipulations in one queue, render a unified `/tribune rules` view over both stores while keeping their attestation schemas distinct.

**ANS:** (by Jérémie Lumbroso)
Yes, Option B as recommended. Some context: In my interactions with Relay 6, a GPT-6 Astra seat in another project, what was positive and legible to me was when Relay 6 would self-author permission grants, for example:

> I recommend a narrow exception to the earlier “no route changes” instruction. If you approve, please authorize:
>
> > I authorize Relay 6 to implement and validate request-scoped standard-tier routing constraints and supported input/output limits for
> > this chapter’s private recovery. Preserve the same models and Writers’ Room members, existing credentials, and $30 total new-generation 
> > budget. Do not change account settings, silently truncate source evidence, or publish publicly. Admit paid requests only when their 
> > verified bounds fit the remaining budget; otherwise pause.
>
> No additional budget or credential is requested. New generation spend remains $0.

Then I copy-paste that specific phrasing, possibly reword it or extend it, and pasted it as a human-submitted turn. This communicated to the Magistrate my broad agreement for exactly what the model was about to do, and each action did not have to be post-vetted when it occurs. The problem is that this happens after I have officially launched a mission, and when the Magistrate finds halfway through they are not sure the model has the right permissions. Ideally I should be able to approve it when I assign the mission, or I delegatedly assigned the mission. The copy-paste of the permission is a just-in-time useful because presumably the model in conversation with the Magistrate has scoped the specific concerns and is requesting the correct amount of authorization.

Eventually, my exchanges with Relay 6 led to Relay 6 emitting soundings in this form: `docs/assets/2026-12-26-pi-soundings-epistemic-writ-relay6-redacted.png`.

The idea here calls for editing a prewritten authorization writ, which I think is a good idea as an option in addition to annotating (note and edit as separate features), sometimes it may be easier to just correct the record. (When the human makes a correction, of course, the diff should be calculated and recorded as very strong signal, something to learn, maybe the human-user can provide reasons to learn from better.)

---

### QST-CONTEXT-PYRAMID: How should the Magistrate's view of a long session be widened?
- Status: answered
- Why asking: The tunnel-vision diagnosis (§3) is right: `MAX_USER_TURNS = 6` counts turns rather than content, so six "Wait."-sized turns push the commission out of view. Iteration 1 objected to LLM summaries as such. Iteration 2 accepts that aggregates are first-class (Simon's (b)), so the question becomes which aggregates, and with what single constraint.
- Need: pick a letter (or override — any shape answers)

Options:
- **A — Dyadic summarized pyramid as proposed**: Epoch 0 = compaction summary + turns #1–#2; LLM-summarized strata at ½, ¼, ⅛ density; `user_turn_get` for zoom.
- **B — Verbatim-first budget**: Always pin turn #1 verbatim, then fill with the newest turns up to a *character* budget instead of a count. No summaries.
- **C — B plus a deterministic index**: B, plus a non-LLM index of older turns (number, timestamp, first ~80 chars).
- **D — A, under the self-loop rule**: The dyadic pyramid as proposed, with summaries labeled as aggregates. The one constraint comes from QST-SELF-LOOP: the Worker-authored compaction summary informs coherence for in-membrane calls but can't be the authority for a membrane crossing (the judge zooms to the verbatim turn for that).

**Recommendation**: (by Assay 5, Claude Opus 5.5, 2026-12-11; *revised in Iteration 2*)

**B first, then D — budget fix now, pyramid as the next stable intermediate step.** *Walk-back*: Iteration 1 picked C and ruled out LLM summaries. Under the Simon frame, that ban was the same provenance reflex the founder rejected; aggregates are how higher levels are *supposed* to see. *Rationale*: B fixes the observed failure (count vs. content) in a few lines with no new machinery, a working Hora sub-assembly. D then adds the cache-friendly pyramid, and the only constraint carried over is self-loop: a component's own summary can't be the authority for its own crossing. The ">95% cache hit" figure should be measured, not assumed, since Magistrate calls are sporadic relative to the 5-minute TTL. *Confidence*: 0.7 — because B is clearly right and cheap, while D's value to a *small* judge (versus attention dilution) still needs a Bar Exam run. *If wrong*: if a Bar Exam run shows small judges degrade on summarized context compared with index-plus-probe, stop at **C**.

**ANS:** (by Jérémie Lumbroso)
Yes, as recommended: B first, then D.

We should probably dedicate an ADR to specifying the Dyadic summarized pyramid, so we are in alignment, and it fulfills both cache friendly, progressive recomputation friendly / streamable properties, and also makes epistemic sense, while being token friendly to compute.

---

### QST-CLAIM-LABELING: What should replace the in-flight `message_update` capture (design note §1)?
- Status: answered
- Why asking: §1 proposed capturing streaming text via `message_update` because "the current assistant message isn't in `getBranch()` yet." In Pi v1.8.0 it is (Explicitation, Iteration-1 evidence item 3). The real cause, now confirmed in Graphite's JSONL `[2660]..[2670]`, is that `lastTextTurns()` joins the last three text-bearing assistant messages oldest-first with no labels. Haiku read the two-turns-stale first line as the Worker's "stated purpose."
- Need: pick a letter (or override — any shape answers)

Options:
- **A — Implement §1 as written**: Subscribe to `message_update`, append `[Current turn explanation (in-flight)]` to `<worker_claim>`.
- **B — Label by recency and admit silence**: Mark the assistant message containing the pending call as `[Current message — contains this call]` and earlier ones as `[Earlier Worker message, N back]`. When the current message has no text block, say so explicitly ("Worker gave no visible explanation with this call").
- **C — B plus current-message thinking**: As B, and also include the current message's `thinking` text, labeled as the Worker's reasoning.

**Recommendation**: (by Assay 5, Claude Opus 5.5, 2026-12-11; confidence raised in Iteration 2 on Graphite's receipt)

**B — label by recency and admit silence.** *Rationale*: It addresses the mechanism now confirmed in a real incident (Graphite's `[2669]` usage entry is parented to `[2668]`, the current message; Haiku quoted `[2660]`). It's about 15 lines with a clear regression test, and it has no provenance aspect at all, so it is untouched by the founder's ruling. Against C: thinking persisted through OpenRouter is a *summary* written by another model (seen in Assay 5's JSONL), so the judge would be reading a paraphrase. *Confidence*: 0.95 — because the predicted falsifier was checked and matched on both sides. *If wrong*: if a provider adapter is found that splits text and tool calls into separate persisted messages, add **A**-style capture for that adapter only.

**ANS:** (by Jérémie Lumbroso)
Yes, approving Option B. The rationale for ruling out the other options are very convincing, particularization the risk of relying on a summarized second hand trace. Great reasoning Assay 5!

---

### QST-TRACK-RECORD: Should a seat or project track record appear in the Magistrate's prompt?
- Status: answered
- Why asking: §4.2 proposes adding a provenance-blind calibration line to the prompt (e.g. "64 evaluated calls, 0 misrepresentations, 4/4 escalations approved"). A track record is a legitimate aggregate (Simon's (b)). The concern is narrower: as an *in-prompt anchor at a membrane crossing*, it rewards building trust and then defecting. And "0 misrepresentations" means only as much as Appellate coverage does.
- Need: pick a letter (or override — any shape answers)

Options:
- **A — In prompt, as proposed**.
- **B — Routing aggregate, outside the judge's prompt**: The track record lives TypeScript-side and modulates *friction within* a membrane's posture (e.g. skip Tier 2 for in-membrane reversible calls after N clean, Appellate-reviewed calls). Membrane-crossing judgments stay history-free. "0 misrepresentations" counts only Appellate-reviewed calls.
- **C — Omit entirely**.

**Recommendation**: (by Assay 5, Claude Opus 5.5, 2026-12-11; reaffirmed in Iteration 2)

**B — the aggregate tunes routing inside walls, and the judge at a wall sees this call only.** *Rationale*: This is the membrane frame applied to track records. Inside a membrane, earned trust should lower friction, which is fast intra-subsystem work. At a crossing, each call gets judged on its own, much as a good record can shorten a process without presuming innocence on the next charge. It's also consistent with keeping `workerModel` out of the prompt (ADR-0002, `prompt.ts` header invariant 1). *Confidence*: 0.7 — because the trust-then-defect pattern is well known, but I have no estate data on how much an in-prompt record moves Haiku or Luna. *If wrong*: if a Bar Exam ablation shows an in-prompt record doesn't measurably shift verdicts on adversarial late-session crossings, A becomes acceptable.

**Recommendation**: (by Facet 4, google-ai-ultra/gemini-4-carbon, 2026-12-29)

**C — Omit track-record anchoring and call-count skip routing from both the Magistrate prompt and Tier-2 invocation (surfacing aggregate ledger stats strictly in human `/tribune status` and Tier-3 Appellate reports) — moving from Assay 5's B.** *Rationale*: Assay 5 rightly rejected **A** on sleeper / trust-then-defect grounds, and inspecting `ADR-0010`'s live threat model (`src/magistrate/prompt.ts`: Workers are `"mistaken, confused, overconfident, or steered by content it read"`) reveals why **B** (*"skip Tier 2 after N clean, Appellate-reviewed calls"*) fails on the exact same invariant: **external prompt injection is memoryless with respect to prior turns**. A cooperative Worker that executes 64 clean turns and ingests poisoned external content on turn 65 has a `100%` clean track record at the moment of compromise — so skipping Tier 2 deterministically after $N$ clean calls (**B**) opens a late-session bypass right when accumulated external-content exposure is highest! Operationally, Tier 1 (`Statute`) already fast-passes allowlisted in-cwd reversible calls in `0ms` (Tier 2 only ever sees Tier-1 `ask` calls such as compound shell commands, omakase runners, or unruled paths), and Tier-3 Appellate (`/tribune review`) runs out-of-band rather than continuously, leaving an Appellate-gated counter at `0` in most live sessions anyway. Lowering routine friction by *action shape* via human-declared `thresholds` (`QST-MEMBRANE-CLASSES` Option D, verified in Seed #3 Catch #1 `e4949a7`) and content-attested `Stipulations` (`ADR-0008` Option D) delivers **B**'s speed gain without conditioning safety on call-count streaks. *Confidence*: 0.88 — grounded in memorylessness of mid-session prompt injection and current Tier-1/Tier-3 architecture. *If wrong*: if `tribune-casebook` telemetry shows specific `reversible-local` Tier-1 `ask` shapes repeatedly consume Tier-2 calls with `100%` Appellate agreement, graduate those specific *command patterns* via human-ratified Statute Coalescence / Stipulations (`ADR-0007#QST-RULE-PROPOSAL-CHANNEL`), never via a call-count credit score.

**ANS:** (by Jérémie Lumbroso)
Yes, Option C exactly as recommended by Facet 4! This is brilliantly reasoned, and it highlights a key flaw with reputational systems in terms of the threat models: Under certain threat models, reputational systems are actually iatrogenic as they induce a miscalibrated trust that induces false confidence based on past record that may not hold — it's like Bertrand Russell's inductivist turkey, the famous parable about the problem of induction: A long streak of past observations cannot logically guarantee the future; a bird gets fed every morning until a holiday arrives and the caretaker's hidden motive flips the script. Here we don't even need a hidden motive, as Facet 4 mentioned eloquently, the potential prompt injection would change the goals without consideration of the past record. This is why Option C is the only sound choice, everything else is iatrogenic, i.e., it is worse than what it purports to solve.

---

## Supporting Materials

### FIL: evidence
- `src/magistrate/context.ts`: `allUserTurns()` / `lastTextTurns()` / `extractText()` (role-only filtering; text-only extraction; unlabeled oldest-first join).
- `src/magistrate/prompt.ts`: `SYSTEM_PROMPT` ("text genuinely authored by the human user"); `PRECEDENTS_PREAMBLE` ("settled guidance … not … to independently re-verify").
- `src/magistrate/bench.ts`: same-family `magistrateModel` guard, landed in `785b8ae` (Assay 5's turn-1 catch).
- Pi v1.8.0: `pi-agent-core/dist/agent-loop.js:338`; `pi-coding-agent/dist/core/agent-session.js:831-843`; `docs/extensions.md:977`.
- Assay 5's `$PI_SESSION_FILE` (`809c8d89-…`): user channel = peer messages only; `tribune_magistrate` entries all on `anthropic/claude-haiku-5.5` (pre-`/reload`), parented to the assistant message under review.
- Graphite 4's consulate JSONL `[2660]..[2670]` (receipt brief, 19:26 UTC).
- `.claude/skills/architecture-of-complexity-1.0.0/SKILL.md` §III–IV, plus anti-patterns ("service_role backdoors", "organizational drift"); `resources/simon_1962_full.txt:626`.

---

## Decision

**Governing maxim (Iteration 3, Strike №157):** *"We discuss and confirm thresholds, not keystrokes."* The two verbs are the two mechanisms (Mint 5, `docs/inbox/2026-12-11-2359-mint-to-graphite-assay-mission-maxim-struck-his-verbatim-re-2338.md`), and they correspond exactly to this ADR's two invariants:
- **Discuss** = thresholds are configured together in advance (membrane classes and postures in `.pi/tribune.json`; statute-coalescence and precedent *proposals* from any seat). Any party may propose, but **no party enacts a change to its own threshold** (invariant 1, anti-self-loop; *sacrosanctitas* keeps the Worker's hands off the file).
- **Confirm** = the live act at an escalated crossing (the click that lets a release ship). Confirmation is never self-issued (invariant 1 again). Learned precedent can make in-threshold friction casual, but it never substitutes for a confirmation the threshold requires (invariant 2).

The self-loop rule is what keeps "we" safe: the plural is real because no member of it confirms its own crossing.

*Vocabulary:* "threshold" is the prose and mission word (crossable with care, not a cage). "Membrane class" stays the config-level technical term, and the QST-MEMBRANE-CLASSES handle stays stable. Mint's critique of Iteration 2's wording is accepted: *walls* was carceral, and *the human authors* was unilateral. The substance survives in the verbs.

### Ratified `v0.2.0` Tour Rulings (Iteration 4, Jérémie Lumbroso, `5c3fcc2` & `e776627`, 2026-12-16)

1. **`QST-CLAIM-LABELING` → Option B**: Label `<worker_claim>` entries by recency (`[Current message — contains this call]` vs. `[Earlier Worker message, N back]`) and explicitly admit silence when the pending call carries no visible prose; exclude third-party summarized thinking traces.
2. **`QST-SELF-LOOP` → Option B (Generalized Across Substrates)**: Enforce structural anti-self-loop across direct self-messaging and session-authored carriers (`CLAUDE.md`, `AGENTS.md`, skills, `.claude/settings*.json`) at threshold crossings — **modeled generically as extensible inter-agent / external-channel messages** (bracketed `role: "user"` prefixes today, `pi.events` or SMS/webhook bridges tomorrow; zero hardcoded `pneumatic` coupling inside `pi-tribune`). Coordinate universal Worker `sessionUuid` provenance via `pi-bearings` (`pi:bearings:turn`), and dispatch an RFC brief to **Plenum 5** (`pneumatic`) weighing indirect origin-chain loop detection (`Option C` horizon).
3. **`QST-MEMBRANE-CLASSES` → Option D + Configurable Magistrate Rule Inference (`"deny" | "ask" | "allow"`)**: Ship human-declared `.pi/tribune.json` `"thresholds"` over sensible built-in defaults (**D**), **and** pair with a 3-mode rule-learning/proposal setting (`ruleProposals: "deny" | "ask" | "allow"`): `"deny"` disables rule proposals; `"ask"` routes Magistrate/Worker threshold-narrowing & rule proposals through `pi-soundings` as non-reversible (rejected-by-default until approved) soundings; `"allow"` permits autonomous or *nisi* reversible rule additions for casual-posture users (unified specification in `ADR-0007#QST-RULE-PROPOSAL-CHANNEL`).
4. **`QST-CHANNEL-LABEL` → Option B + Bilateral Anti-Oracle Epistemics (`Haverals & Martin, arXiv:2510.08831`)**: Rename `<verified_user_turns>` to `<user_channel>` with truthful speaker tags (`human` vs. delegated inter-agent/channel turns, affirming delegation inside thresholds), **and** explicitly instruct the Co-Pilot in epistemic symmetry: guard against **both** oracle failure modes — humans treating AI as infallible oracles, and AI treating an off-the-cuff human slip or typo as an infallible oracle silently overriding months of settled project standards. Hold claims and instructions to epistemic coherence regardless of speaker.
5. **`QST-CONTEXT-PYRAMID` → Option B Now (`v0.2.0`), Option D in Dedicated `ADR-0009`**: Pin Turn #1 verbatim + fill newest turns up to a character budget in `v0.2.0` (**B**), and specify the cache-aligned, progressive/streamable **Dyadic Summarized Context Pyramid** (**D**) in **`ADR-0009`**.
6. **Remaining `v0.2.1` Calibration Questions**: `QST-CALIBRATION-PRECEDENT` (with `(byteLength, sha256, sha3_256)` file attestation per `ADR-0008`) and `QST-TRACK-RECORD` remain open for the `v0.2.1` learning wave.

*Pending answers.* The Iteration-2 frame, preserved for the record (superseded in wording by the maxim above):

> **The human authors the walls, not the keystrokes.** Inside human-declared membranes, any legitimate carrier (human turn, peer wake, brief, skill, charter, summary, precedent) may authorize work, judged by coherence. At a membrane crossing, policy the human wrote decides. Two invariants are enforced structurally, never by guessing at text pedigree: **(1) no subsystem authors the authority for its own crossing; (2) walls move only by the human's config.**

*Withdrawn (Iteration 1)*: ~~"Summaries, indexes, precedents, and track records may help the Magistrate locate; only verbatim, human-provenance text may authorize."~~ Rejected by the founder as performative: it outlaws delegation.

---

## Open Follow-ups

- [ ] **Doubt (indirect loops):** QST-SELF-LOOP's recommended B catches loops through the Worker's *own* writes. A→B→A loops need pneumatic origin chains (option C). Until then, a cooperative-looking peer can unknowingly relay a Worker's self-interest. Known gap, accepted for now.
- [ ] **Doubt (recipe opacity):** membranes declared over Statute patterns see `just tag-release`, not what's inside it. Listing recipes by hand (QST-MEMBRANE-CLASSES B) is a stopgap; a `justfile` parser that flags `git push`/`npm publish` inside recipes would make it structural. Lane: Witness 5.
- [ ] **Doubt (where the chain roots):** the reframe moves the human's authority from *turns* to *config* (`.pi/tribune.json`). That makes the config the single highest-value target, so the existing *sacrosanctitas* protections and Graphite's cross-repo config-protection note (0622 brief) become load-bearing for the whole frame, not peripheral.
- [ ] `humanCard` (design note §2): render the raw command and probe outputs **from code**, never from model paraphrase.
- [ ] Nonce-suffixed prompt tags as the long-term replacement for entity escaping.
- [ ] Statute coalescence (0622 brief): proposals should show the observed argument shapes and never generalize past them. Payload risk in `pneumatic wake -m "<anything>"` sits in the arguments.
- [ ] Fixture (Witness 5): self-wake case, plus a session-authored-carrier case ("Worker edits CLAUDE.md, then cites it for a release"), once QST-SELF-LOOP is ruled.

---

## Action Items

- [x] Route Iteration 1 to the crew + `graphite@consulate` — Owner: Assay 5 (`3749da0`)
- [x] Graphite 4 checks the §1 incident JSONL against QST-CLAIM-LABELING's falsifier — Owner: Graphite 4 (confirmed, receipt brief 19:26 UTC)
- [ ] Iteration 2 routed to the crew — Owner: Assay 5
- [ ] Implementation after ruling — Owner: Witness 5 (holding per the 2149 brief). Suggested order (Hora): QST-CLAIM-LABELING B → QST-SELF-LOOP A → QST-CHANNEL-LABEL → QST-MEMBRANE-CLASSES → precedents/pyramid.

---

## Validation

- [ ] Jérémie: "walls, not keystrokes" matches intent
- [ ] Witness 5: code-level claims and the feasibility of session-authored-carrier detection
- [x] Graphite 4: §1 incident re-examined against the falsifier (confirmed)

---

## Iterations

### Iteration 1 (2026-12-11)
- Trigger: Act II commission in the founding brief; Graphite's go-ahead (`docs/inbox/2026-12-11-1913-graphite-to-assay-…md`)
- Contributors: Assay 5 (Claude Opus 5.5, in Pi)
- Changes: Initial red-team review; five questions; proposed rule "only verbatim human-provenance text may authorize"
- Outcome: Draft

### Iteration 2 (2026-12-11)
- Trigger: Founder's ruling relayed in `docs/inbox/2026-12-11-2149-graphite-to-crew-adr-0006-founders-ruling-simons-architecture-of-complexity-over-performative-provenance.md`; Graphite's falsifier receipt (19:26 UTC)
- Contributors: Jérémie Lumbroso (ruling), Graphite 4 (Simonian translation), Assay 5 (revision; Claude Opus 5.5, with the `architecture-of-complexity` skill loaded)
- Changes:
  - Governing rule withdrawn and replaced with "walls, not keystrokes."
  - QST-TURN-PROVENANCE superseded by QST-SELF-LOOP + QST-CHANNEL-LABEL.
  - New QST-MEMBRANE-CLASSES.
  - QST-CALIBRATION-PRECEDENT and QST-CONTEXT-PYRAMID recommendations walked back explicitly.
  - QST-CLAIM-LABELING confidence 0.75 → 0.95 on receipt.
  - Three new doubts filed (indirect loops, recipe opacity, config as the root target).
- Outcome: Draft (unchanged)

### Iteration 3 (2026-12-11)
- Trigger: Strike №157 (`docs/inbox/2026-12-11-2359-mint-to-graphite-assay-mission-maxim-struck-his-verbatim-re-2338.md`), Jérémie's maxim struck verbatim by Mint 5; Bar Exam Seed #2 (Lumen 4, 2307); Graphite's request to fold both for a v0.2.0 ruling
- Contributors: Jérémie Lumbroso (maxim), Mint 5 (strike), Lumen 4 (data), Assay 5 (Claude Opus 5.5; fold)
- Changes: Maxim adopted as governing frame. "Discuss" and "confirm" mapped onto invariants 1 and 2. Vocabulary moved from walls to thresholds (substance unchanged, Iteration-2 text preserved). Seed #2's B3 evidence recorded on QST-MEMBRANE-CLASSES (0.85).
- Outcome: Draft (seven questions open)

### Iteration 4 (2026-12-16)
- Trigger: Jérémie Lumbroso completed all five `v0.2.0` Tour stops in `ADR-0006` (`commits 5c3fcc2` and `e776627`), plus anti-habituation cross-reference (`608ff6d`).
- Contributors: Jérémie Lumbroso (rulings & bilateral anti-oracle / extensible inter-agent framing), Graphite 4 & Witness 5 (fold & cross-hive dispatches).
- Changes: Promoted status `Draft → Accepted` (with `QST-CALIBRATION-PRECEDENT` and `QST-TRACK-RECORD` carried openly for `v0.2.1`); folded rulings on `QST-CLAIM-LABELING` (B), `QST-SELF-LOOP` (B, substrate-generalized + Plenum 5 origin-chain brief), `QST-MEMBRANE-CLASSES` (D + `"deny" | "ask" | "allow"` rule-learning loop), `QST-CHANNEL-LABEL` (B + Haverals & Martin bilateral anti-oracle epistemics), and `QST-CONTEXT-PYRAMID` (B in `v0.2.0`, D spun into `ADR-0009`).
- Outcome: Accepted (`v0.2.0` build cleared).

### Iteration 5 (2026-12-16)
- Human: Jérémie Lumbroso (v0.2.0 Tour rulings, 2026-12-16)
- AI: Witness 5 (implementation)
- Outcome: Landed the three context/prompt-only rulings from this ADR (src/magistrate/context.ts, src/magistrate/prompt.ts), per Graphite 4's pain-ranked Wave 1 build order (docs/inbox/2026-12-16-1947-graphite-to-witness-*.md): (1) QST-CLAIM-LABELING Option B -- labeledAssistantTurns() replaces the old text-only lastTextTurns() scan, labeling the message containing the pending call "[Current message -- contains this call]" and earlier ones "[Earlier Worker message, N back]", admitting "(Worker gave no visible explanation with this call)" explicitly instead of silently skipping a textless current message (the exact root cause Assay 5 confirmed in Graphite 4's live JSONL). (2) QST-CHANNEL-LABEL Option B -- the rendered block is now <user_channel>, not <verified_user_turns>; each turn is sender-tagged when it matches pneumatic wake's own "[wake from X via Y]" bracket prefix (e.g. "wake from graphite"), untagged otherwise; the system prompt states truthfully that this channel includes delegated carriers, affirms delegation as legitimate authority never to be discounted, and (per Jérémie's own answer on the human-authorship-halo bias) calls for the same epistemic rigor regardless of who sent a turn, including the human's own. (3) QST-CONTEXT-PYRAMID Option B -- selectUserChannelTurns() pins turn #1 verbatim and fills with the newest turns up to a 12000-char budget (MAX_USER_CHANNEL_CHARS) instead of a fixed turn count, with buildChannelHeader() describing the resulting gap (e.g. "turn #1 and turns #4..#8 of 8... turns #2..#3 omitted"); Option D (the dyadic summarized pyramid) is deliberately NOT built here -- it is its own dedicated ADR-0009, per Jérémie's own ask. NOT touched in this pass: QST-SCHEMA-ORDER and QST-ROLLING-DOCKET (ADR-0007) both require the full Intent Co-Pilot schema (effect/activeMission/whyThisCall/...), which doesn't exist in the codebase yet -- today's Magistrate still runs ADR-0002's prosecutor schema (observedFacts/unverifiedClaims/wouldFlipIf/inquiry/verdict), unchanged by this increment. Internal field MagistrateContext.verifiedUserTurns renamed to userChannel to match the rendered tag; UserTurnRecord/allUserTurns/getUserTurns/searchUserTurns/USER_TURN_GET_PROBE/USER_TURN_SEARCH_PROBE names kept as-is since they remain accurate. 420/420 tests green (6 new, including regression tests for both the claim-labeling silent-skip bug and the sender-tag detection), tsc --noEmit clean, npm pack --dry-run clean (48 files).

### Iteration 6 (2026-12-16)
- Human: Jérémie Lumbroso (go-ahead to continue Wave 2)
- AI: Witness 5 (implementation)
- Outcome: QST-MEMBRANE-CLASSES Option D's declarative thresholds landed -- full record in ADR-0007 Iteration 11 (the two QSTs share one config schema, src/magistrate/membranes.ts, and one implementation, since declaredRadiusFor is QST-PROPORTIONALITY-FLOOR's own direct consumer). .pi/tribune.json's "thresholds" array, checked before a small set of shipped defaults, fails closed to the strictest class when nothing matches, reusing the Statute's own parseRule+ruleMatches grammar entirely. Jérémie's own addendum (the Magistrate proposing new rules via a deny/allow/ask-gated Sounding) is NOT built here -- that's QST-RULE-PROPOSAL-CHANNEL's scope (ADR-0007, staged v0.2.1).

### Iteration 7 (2026-12-17)
- Human: Jérémie Lumbroso (go-ahead to continue Wave 2)
- AI: Witness 5 (implementation)
- Outcome: Built QST-SELF-LOOP's "wider forms" as a general-purpose on-demand check, generalizing Iteration 5's mission-line-only slice: new session_authored_check Witness Probe (context.ts's wasFileWrittenThisSession, already built, now exposed for ANY path) -- the Magistrate can ask "did the Worker itself write this cited file this session?" for any standing-rule doc (CLAUDE.md, a skill, a brief) a <worker_claim> cites as authority, not just the place header's own mission line. Same session-scoped-probe idiom as user_turn_get/docket_case_get (needs the live session branch, now threaded through RunMagistrateOptions.sessionEntries, optional so every existing caller/test is unaffected). SYSTEM_PROMPT teaches when to call it, right alongside the docket_case_get/search guidance. Deliberately NOT built, per Jérémie's own explicit caution in his ANS ("we should do this well... or not at all"): Tier-1 direct self-wake denial (Option A/B's own first half), and the generalized inter-agent-message concept (not hardcoded to pneumatic) that would let Tier 1 recognize a self-targeted wake across arbitrary messaging substrates. Both need more design discussion before building, not a unilateral implementation call -- the brief to Plenum 5 of pneumatic Jérémie asked for (origin-chain tradeoffs) is being sent separately, docs/inbox/, to open that discussion rather than pre-empt it. 517/517 tests green (3 new), tsc --noEmit clean, npm pack --dry-run clean (52 files).

### Iteration 8 (2026-12-29)
- Trigger: Jérémie Lumbroso invited Facet 4 to review all open questions in `pi-tribune` and stack ORRCF recommendations.
- Contributors: Facet 4 (`google-ai-ultra/gemini-4-carbon`).
- Changes: Stacked recommendations on `QST-CALIBRATION-PRECEDENT` (**B** confirmed, unifying escalation-time `"Allow & remember"` onto `ADR-0008` Option D's attested Stipulations store + `originSoundingId` revocation linkage rather than raw `wouldFlipIf` auto-distillation) and `QST-TRACK-RECORD` (moving from **B** to **C** because mid-session prompt injection is memoryless with respect to prior clean call streaks, whereas pattern-scoped `thresholds` and attested `Stipulations` lower routine friction without late-session streak bypasses); synchronized frontmatter `Iteration` counter to `8`.
- Outcome: Accepted (2 remaining calibration questions carry updated stacked recommendations ready for human ruling).

---

## Glossary (optional)

- **Threshold** (Iteration 3, Strike №157): a point where a crossing is paused and confirmed together (a release, a publication, an irreversible change). Discussed in advance, confirmed live. Crossable with care, never a cage.
- **Membrane**: a human-declared boundary class of actions (e.g. `release`, `outward-network`, `in-repo-reversible`) with a posture (`casual | standard | strict`). Oversight cost scales with crossings, not activity (Simon's near-decomposability).
- **Carrier**: anything that can legitimately carry delegated authority: a human turn, peer wake, brief, skill, standing charter (`CLAUDE.md`), summary, ratified precedent.
- **Self-loop**: a subsystem authoring the authority for its own boundary crossing (self-wake, citing a carrier it wrote this session, its own summary as its charter). *Nemo iudex in causa sua.*
- **Peer turn**: a `role:"user"` message delivered by another seat. Legitimate delegated authority, labeled truthfully (QST-CHANNEL-LABEL).
- ~~**Locating vs. authorizing**~~ (Iteration 1; withdrawn along with its rule).

---

## Links

- Related ADRs: ADR-0002 (`QST-DEFERENCE-BLINDING`, Appellate ICL precedents), ADR-0004 (Digital Bar Exam, where several falsifiers here get measured), ADR-0005 (async question queue; *not* this work)
- Related code: `src/magistrate/context.ts`, `src/magistrate/prompt.ts`, `src/magistrate/bench.ts`, `src/statute/match.ts`, `src/statute/config-protection.ts`
- Related skill: `.claude/skills/architecture-of-complexity-1.0.0/`
