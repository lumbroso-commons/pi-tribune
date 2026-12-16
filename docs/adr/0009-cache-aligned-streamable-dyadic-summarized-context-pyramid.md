<!-- adr template version: "adr 3.12.0" -->
<!--
adr teaching map: the example is not the teaching — these are the up-links from this file to what teaches its form; load them rather than winging it. (Sibling: the template-version marker dates the mold this file was minted from.)
  skill: adr-authoring
  mcp: adrs4ai
  plugin: adr@adrs4ai
-->

# ADR-0009: Cache-Aligned, Streamable Dyadic Summarized Context Pyramid for Long-Horizon Oversight

- **Date**: 2026-12-16
- **Iteration**: 1
- **Status**: Draft
- **Deciders**: Jérémie Lumbroso (human); Witness 5 (runtime), Assay 5 (Simonian aggregates & anti-self-loop), Graphite 4 (author)

**TL;DR**: Specify `ADR-0006#QST-CONTEXT-PYRAMID`'s Hora Step 2 (`v0.2.1`): a binomial-heap / dyadic user-channel context pyramid (`[Turn #1 pinned verbatim] → [power-of-two immutable summary blocks 2^k] → [verbatim tail character budget]`) where completed blocks never mutate until an exact $2^k + 2^k \to 2^{k+1}$ binary carry merges two adjacent strata — giving the Magistrate $O(\log T)$ full-session mission memory, near-100% prefix KV-cache alignment, $O(1)$ amortized incremental token cost, and strict anti-self-loop zooming (`user_turn_get`) at threshold crossings.

---

## Quick Reference

**Navigation codes** (for grep):
- `QST:` Questions
- `ANS:` Answers
- `COD:` Code examples
- `FIL:` Files to examine
- `NOT:` Notes, remarks, observations

---

## Originating Context

**Source**:
- `Human ruling (ADR-0006#QST-CONTEXT-PYRAMID, commit e776627, 2026-12-16)`:
  > *"Yes, as recommended: B first, then D. We should probably dedicate an ADR to specifying the Dyadic summarized pyramid, so we are in alignment, and it fulfills both cache friendly, progressive recomputation friendly / streamable properties, and also makes epistemic sense, while being token friendly to compute."*
- `Prior ADR`: [`ADR-0006#QST-CONTEXT-PYRAMID`](0006-magistrate-next-wave-hardening-user-turn-provenance-calibration-precedents-and-summarized-context.md) (Hora Step 1 = Option B verbatim Turn #1 pin + character budget in `v0.2.0`; Hora Step 2 = Option D dyadic pyramid under the anti-self-loop rule).
- `Prior design note`: `consulate` design note `2026-12-11-magistrate-calibration-adhd-phrasing-and-logarithmic-context.md` §3 + Assay 5's Simonian aggregate framing (`Simon 1962`: higher levels see aggregates; no subsystem's summary confirms its own threshold crossing).

**Agency Grant**: Specify the data structure, KV-cache prefix invariant, incremental ("streamable") carry-merge mechanics, token economics, and epistemic boundaries in a dedicated ADR before `v0.2.1` implementation.

---

## Explicitation

*Why naive sliding windows and naive rolling summaries both defeat long-horizon oversight — and how a binomial-heap (binary-counter) dyadic layout satisfies all four of Jérémie's constraints simultaneously.*

**What I understand**:

1. **Why Sliding Windows and Rolling Re-Summaries Break KV Caching**:
   - A fixed sliding window (`turns[T-6 .. T]`) drops `Turn #(T-6)` on every new user turn, invalidating 100% of the prompt's `<user_channel>` prefix tokens on every single turn!
   - A naive rolling summary (`summary = summarize(prev_summary + turn_T)`) also mutates its string on every turn, breaking prefix caching AND suffering progressive "telephone-game" semantic drift after 40+ re-summarizations.
2. **The Binomial-Heap / Binary-Counter Dyadic Structure (Prefix-Immutable Strata)**:
   - Partition historical `<user_channel>` turns (between pinned `Turn #1` and the verbatim character-budget tail `B_tail`, e.g. `~8,000` chars) into **fixed-size chunks of $C$ user turns** (e.g. $C = 8$ turns, or `~4,000` chars).
   - Maintain completed chunks as a **decreasing sequence of power-of-two strata** matching the `1`-bits of the completed chunk count $M$ (identical to a binomial heap or binary counter!):
     - Example at $M = 13 = 8 + 4 + 1$ chunks ($104$ historical user turns before the verbatim tail):
       ```text
       [Pinned Verbatim: User Turn #1 (founding commission)]
       [Stratum L3 (8 chunks, Turns #2..#65)   — IMMUTABLE for next 32 turns]
       [Stratum L2 (4 chunks, Turns #66..#97)  — IMMUTABLE for next 32 turns]
       [Stratum L0 (1 chunk,  Turns #98..#105) — IMMUTABLE until Chunk 14 completes]
       [Verbatim Tail: Turns #106..#112 (up to char budget)]
       ```
   - **Why it is KV-cache friendly**: The largest prefix blocks (`Turn #1`, `L3`, `L2`) sit at the **front** of `<user_channel>` and remain **byte-for-byte identical** across dozens of turns! Only when a new chunk completes does a binary carry merge equal-level neighbors (`L0 + L0 -> L1`, etc.).
   - **Why it is progressively recomputable & streamable ($O(1)$ amortized)**:
     - Higher-level strata are **never** computed by re-reading 64 raw turns! When two adjacent `Lk` blocks merge into `L(k+1)`, the summarizer takes **only the two `Lk` summaries** (`~300 + ~300 -> ~350` tokens), exactly like a streaming merge-tree / segmented reduction.
     - By binary-counter amortization, $M$ completed chunks trigger at most $M$ small pairwise merges total across the entire session — **$< 100$ tokens of summarization work per user turn on average**, computable asynchronously in the background on `turn_end` (`role === "user"`) so **zero summarization latency ever sits on the `tool_call` critical path**!
3. **Epistemic Sense (What Each Stratum Preserves & What It Cannot Do)**:
   - **Structured epistemic template (not mushy prose)**: Each stratum records `{ turnRange: "#a..#b", speakers: ("human" | "inter_agent")[], missionArc, explicitConstraintsAndNoGos, keyDecisionsAndArtifacts }` (`<= 120` words per stratum), preserving **negations, constraints, and pivot points** (*"user paused X; switched to Y; forbade touching Z"*) that generic summaries drop.
   - **Anti-self-loop & anti-oracle boundary (`ADR-0006`)**: Every stratum is explicitly tagged `[Aggregated user-channel summary (#a..#b) — use for mission coherence; call user_turn_get(#n) to verify exact wording before allowing a contested threshold crossing]`. And if Pi's own Worker-authored `CompactionEntry` exists, it is never trusted unverified over the Magistrate's own `<user_channel>` strata (`role: "user"` only, zero `assistant`/`toolResult` contamination!).

---

## Questions

### QST-PYRAMID-CHUNK-AND-CARRY: How should strata boundaries and background merges be triggered?
- Status: unanswered
- Why asking: Choosing turn-count chunks ($C = 8$ user turns) vs. character-threshold chunks (`~4,000` chars) trades off predictability against variable turn lengths (six `"Wait."` turns vs. one 2,000-char dump), and choosing background `message_end` computation vs. lazy `tool_call` computation affects hot-path latency.
- Need: pick a letter (or override — any shape answers)

Options:
- **A — Character-quantized chunks (`~4,000` chars per `L0` leaf) + async background merge on user-turn arrival**: Accumulate older turns that age out of the verbatim tail (`~8,000` chars) into an unmerged buffer; whenever that buffer reaches `~4,000` chars (and at least `3` turns), mint an immutable `L0` summary asynchronously in the background using the Magistrate bench model (logged via `pi.appendUsage`), running any binary-carry merges (`Lk + Lk -> L(k+1)`) off the `tool_call` hot path. If a `tool_call` fires before a background merge finishes, include the raw unmerged buffer / prior strata seamlessly without blocking!
- **B — Fixed turn-count chunks ($C = 8$ user turns per `L0` leaf) + lazy merge on first Tier-2 `tool_call`**: Only compute `L0` / carry merges inside `consultMagistrate` when a Tier-2 consultation actually fires (0 token spend in sessions that never hit Tier 2, at the cost of `+400–800ms` latency on the consultation that crosses a carry boundary).
- **C — Lazy-until-first-consultation hybrid**: Spend **0 tokens** until the session's *first* Tier-2 consultation actually occurs; once Tier 2 is active in the session (and `totalUserChars > verbatimTailBudget`), maintain character-quantized `L0` leaves + binary carries asynchronously in the background (**A**), persisted to `$PI_CODING_AGENT_DIR/tribune/pyramids/<sessionId>.json` so `pi --resume` reloads all strata at `$0`!

**Recommendation**: (by Graphite 4, openrouter/google/gemini-4-carbon, 2026-12-16)

**C — Lazy-until-first-consultation hybrid, persisted per `sessionId` under `$PI_CODING_AGENT_DIR/tribune/`.** *Rationale*: Combines **B**'s zero-overhead guarantee for short or Tier-1-only sessions (`0` background LLM calls if Tier 2 never fires or if the whole `<user_channel>` still fits inside Hora Step 1's `~8,000`-char verbatim budget!) with **A**'s character-awareness (six `"Wait."` turns won't prematurely mint an `L0` block) and zero hot-path latency once active — while persisting immutable strata to disk so `pi --resume` never recomputes old strata. *Confidence*: 0.90. *If wrong*: if background calls between turns contend with provider rate limits, fall back to deterministic extractive landmarks (`ADR-0006#QST-CONTEXT-PYRAMID` Option C: first 100 chars + speaker + turn number) when `pyramidMode: "extractive"` is set.

**ANS:** (by Jérémie)
[Fill this in]   <!-- literal placeholder — parser-significant, do not paraphrase -->

---

### QST-PYRAMID-EPISTEMIC-SCHEMA: What fields must each stratum summary preserve so pairwise `Lk + Lk -> L(k+1)` merges don't drop negations or threshold constraints?
- Status: unanswered
- Why asking: Standard free-prose summarization suffers lossy compression on recursive merges ($L_0 \to L_1 \to L_2 \to L_3$), famously dropping *negative constraints* (*"don't touch `ADR-0006` working tree"*, *"hold off on ADR edits mid-tour"*) in favor of general topic nouns.
- Need: pick a letter (or override — any shape answers)

Options:
- **A — Free-text paragraph (`<= 120` words)** per stratum.
- **B — Four-slot structured epistemic digest + turn-number anchors**: Every `Lk` block (and every pairwise carry merge) must populate four compact, turn-anchored lines (`<= 140` words total):
  1. `arc`: active goal transitions with turn anchors (`#2..#14: built X -> #15: pivoted to Y`);
  2. `standing_constraints`: explicit human prohibitions/boundaries still in force (`#9: do NOT edit ADR-0006; #18: keep repo private`), **never dropped on merge unless explicitly superseded by a cited later turn `#m`**;
  3. `delegations`: inter-agent/channel dispatches authorized (`#12 [inter_agent: azimuth]: review ADR-0003`);
  4. `landmarks`: 3–5 turn numbers worth `user_turn_get(#n)` zoom if contested.
- **C — Extractive deterministic index only (no LLM summarization)**: First/last line + keywords per turn (`$0`, zero drift, linear $O(T)$ growth).

**Recommendation**: (by Graphite 4, openrouter/google/gemini-4-carbon, 2026-12-16)

**B — Four-slot structured epistemic digest with turn-number anchors and sticky `standing_constraints` (+ toggleable `"extractive"` / `"off"` setting).** *Rationale*: Directly prevents the #1 epistemic hazard of hierarchical summarization (losing `"do NOT touch X"` after 3 merges) by giving `standing_constraints` an explicit carry invariant (*preserve unless superseded by cited turn `#m`*) and anchoring every claim to `#n` handles that the Magistrate's existing `user_turn_get` probe can audit in `0ms`. *Confidence*: 0.91. *If wrong*: if Bar Exam long-session replays (`T >= 80` user turns) show small judges attend better to **C**'s extractive index than **B**'s 4-slot digest, make **C** the default for small bench models and keep **B** toggleable in `.pi/tribune.json` (`contextPyramid: "dyadic" | "extractive" | "off"`).

**ANS:** (by Jérémie)
[Fill this in]   <!-- literal placeholder — parser-significant, do not paraphrase -->

---

## Supporting Materials

### COD: Binomial-Heap Dyadic Carry Walk (`C = 4,000` chars per `L0` block)

```text
Completed chunks M=1 (0001_2): [Turn #1] + [L0(#2..#9)]                     + [Verbatim Tail]
Completed chunks M=2 (0010_2): [Turn #1] + [L1(#2..#17)]                    + [Verbatim Tail]  (1 merge: L0+L0 -> L1)
Completed chunks M=3 (0011_2): [Turn #1] + [L1(#2..#17)] + [L0(#18..#25)]   + [Verbatim Tail]  (L1 prefix 100% cache-hit!)
Completed chunks M=4 (0100_2): [Turn #1] + [L2(#2..#33)]                    + [Verbatim Tail]  (2 merges: L0+L0->L1, L1+L1->L2)
```
At $T = 250$ user turns, `<user_channel>` holds `Turn #1` + at most $\lceil \log_2(250/8) \rceil = 5$ compact strata (`~600` tokens total!) + the verbatim tail, with `L4`/`L3` staying cache-frozen for 64–128 consecutive turns.

---

## Links

- Commissioned by: [`ADR-0006#QST-CONTEXT-PYRAMID`](0006-magistrate-next-wave-hardening-user-turn-provenance-calibration-precedents-and-summarized-context.md) (`commit e776627`)
- Related probes: `user_turn_get` / `user_turn_search` (`src/magistrate/context.ts`, `ADR-0002` Iteration 20)
