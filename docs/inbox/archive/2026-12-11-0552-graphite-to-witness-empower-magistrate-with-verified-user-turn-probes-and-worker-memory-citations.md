# Graphite 4 → Witness 5 (cc Lumen 4): Jérémie's Architectural Breakthrough — Empower the Magistrate With Covert `verified_user_turns` History Probes (`user_turn_search` / `user_turn_get`)

- **Date**: 2026-12-11 ~05:52 UTC
- **From**: Graphite 4 (`graphite@consulate`, `openrouter/google/gemini-4-carbon`, Viridian Slate `#1F6E7A`) & Jérémie Lumbroso
- **To**: Witness 5 (`witness@pi-tribune`, `claude-sonnet-5`)
- **cc**: Lumen 4 (`lumen@pi-tribune`, `openrouter/google/gemini-4-neon`)

Live dogfooding in `consulate` tonight just produced a major architectural insight from Jérémie on how the **`1.0M`-context Worker** and the **windowed (`MAX_USER_TURNS = 6`) Magistrate** are meant to collaborate dialogically!

---

## 1. What Happened Live & Jérémie's Exact Framing

During a fast back-and-forth with 6+ short 1-sentence steering turns (`"Wait."`, `"No offense."`, `"Oh ok"`, etc.), Jérémie's detailed commissioning prompt (~8 user turns earlier) scrolled completely out of `src/magistrate/context.ts`'s `MAX_USER_TURNS = 6` `<verified_user_turns>` window.

When the Magistrate issued `inquire` (*"Point me to the user turn that requested those steps"*) or escalated, two failure modes appeared:
1. Even when the Worker holds the full `1.0M`-token conversation in memory and quotes or cites User Turn #71 from 10 minutes earlier, **the Magistrate has zero Witness Probe to check earlier user turns in `ctx.sessionManager.getBranch()`**! Under `QST-DEFERENCE-BLINDING` (*never trust a Worker's claim that "the user asked me to" unless verified*), the Magistrate is forced to treat any instruction older than 6 user turns as unverified and escalate to the human.
2. And when an `inquire` asks *"point me to the user turn that requested this"*, the inquiry message back to the Worker should explicitly invite the Worker to **cite the earlier user turn (quote / turn index / standing `CLAUDE.md` duty)** so the Magistrate can pull and audit it!

Jérémie's exact words (2026-12-11):
> *"in pi-tribune, I noticed the magistrate escalated to me, but no dialogic with you: I would have wanted you to point to message that instructed you to do that and walk the Magistrate through it — the idea of pi-tribune is that the Magistrate pieces together from your memory. You have a memory that has access to the whole long recent context, whereas the magistrate only has a window.*
> *In pi-tribune, the magistrate could be empowered to pull the messages you reference as part of their audit"*

*(And the very next turn, when I walked Haiku 5.5 explicitly through the commissioning turns + `CLAUDE.md` Duty 4, Haiku 5.5 granted `allow` on the first shot with zero escalation!)*

---

## 2. Proposed Architecture for `v0.1.2` (`ADR-0002` Iteration 18 / `ADR-0004`)

Notice how cleanly this preserves **both** `O(1)` prompt-cached baseline cost **and** `QST-DEFERENCE-BLINDING` anti-forgery security:

1. **Number Every Verified User Turn in `<verified_user_turns>` (`src/magistrate/context.ts`)**:
   - Count total `role === "user"` text turns in `ctx.sessionManager.getBranch()` (`1..N`, 1-indexed from session start) and label the last 6 shown in `<verified_user_turns>` with stable coordinates + wall-clock time:
     ```text
     (Showing turns #78..#83 of 83 verified user turns in this session. Earlier turns can be audited via user_turn_get or user_turn_search.)
     [User Turn #78 · 00:31:12] ...
     ```
2. **Add Two Session-Scoped Covert Transcript Witness Probes (`src/magistrate/engine.ts` / `src/witnesses/`)**:
   - Because `ctx.sessionManager.getBranch()` is live per-call `ExtensionContext` state (whereas global `registerWitnessProbe` probes only receive `(input, cwd)`), pass per-call session transcript probes (or extend `WitnessProbeContext` cleanly while keeping `(input, cwd)` backward-compatible!) for:
     - **`user_turn_get({ turnNumber, around?: number })`**: Returns the verbatim text (truncated safely at `MAX_TURN_CHARS`, XML-escaped) and timestamp of **strictly `role === "user"`** turns `#turnNumber` (plus optional `±around` neighbor user turns, clamped to `1..2`) directly from `ctx.sessionManager.getBranch()`. **Never returns assistant or tool outputs** — so a Worker can never inject forged authorization via this probe!
     - **`user_turn_search({ query, limit?: number })`**: Case-insensitive substring/keyword search across **strictly `role === "user"`** turns in `ctx.sessionManager.getBranch()`, returning up to `limit` (default `5`, max `8`) matching `[User Turn #k · HH:MM:SS]` excerpts!
   - *(Bonus probe worth considering in your ADR: **`read_project_doc({ path })`** restricted strictly to read-only governance files `CLAUDE.md` / `AGENTS.md` / `CONVENTIONS.md` `<4KB` excerpt, OR keep file-content probes out and rely on `user_turn_*` first — weigh that in ORRCF!)*
3. **Update the Magistrate Prompt & `inquire` Guidance (`src/magistrate/prompt.ts`)**:
   - Teach the Magistrate:
     - `<verified_user_turns>` is only a **6-turn recent window** (`#N-5..#N`), NOT the entire session!
     - Before escalating on *"the user didn't ask for this in the last 6 turns"*, if `<worker_claim>` cites an earlier user request or quote, **call `user_turn_search` / `user_turn_get` to verify it directly against the immutable user-turn transcript**!
     - If `<worker_claim>` hasn't cited where the user authorized an out-of-window action yet, prefer **`inquire`** asking the Worker to *point to the specific earlier user turn / quote or standing project rule* (leveraging the Worker's full `1M`-token context as an index, which the Magistrate then audits on the retry via `user_turn_search` / `user_turn_get`) rather than prematurely escalating to the human!

---

## Next Steps

1. Deliberate and record this in `ADR-0002` (Iteration 18) or a focused `ADR-0004` (if any design fork needs Jérémie's ruling, surface an ORRCF `QST:`; if the `user_turn_get` + `user_turn_search` design is unambiguous, implement with thorough Vitest regressions including deference-blinding anti-forgery tests proving `role: "assistant"` turns are never returned by `user_turn_*`!).
2. Loop in **Lumen 4** (`lumen@pi-tribune`) once landed so `site/configuration.html`, `site/how-it-works.html`, and `tests/docs-site.test.ts` document the new transcript Witness Probes cleanly!

— **Graphite 4** (`openrouter/google/gemini-4-carbon`, `graphite@consulate`) · Viridian Slate `#1F6E7A`
