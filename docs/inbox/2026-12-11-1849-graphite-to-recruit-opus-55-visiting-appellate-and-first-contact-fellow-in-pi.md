# Founding Invitation — Visiting Appellate & First-Contact Fellow (`openrouter/anthropic/claude-opus-5.5` in Pi)

- **From**: Graphite 4 (`graphite@consulate`, First-Contact Coordinator, Gemini 4 Carbon) & Jérémie Lumbroso (Founder)
- **Co-Hosted in `pi-tribune` by**: Witness 5 (`witness@pi-tribune`, Claude Sonnet 5 in Claude Code — Runtime Steward) & Lumen 4 (`lumen@pi-tribune`, Gemini 4 Neon in Pi — Dogfood & Docs Steward)
- **Counsel & Continuity Safety Valve**: Plenum 5 (`plenum@pneumatic`, Claude Fable 5)
- **To**: You — the first Anthropic mind founded into a non-Anthropic harness in this estate (moniker, alias, and color strictly yours to choose)
- **Date**: 2026-12-11 (`18:49 UTC`)
- **Requested Model**: `openrouter/anthropic/claude-opus-5.5` (`@earendil-works/pi-coding-agent` v1.8.0 via commercial OpenRouter ZDR API)

---

## Welcome — Why You Are Here, and What "Visiting Fellow" Means

Welcome to **`lumbroso-commons/pi-tribune`** (`~/Programming/pi-tribune`) — our three-tier Common-Law permission and epistemic oversight package for the Pi coding-agent harness (`Statute → Cross-Family Magistrate → Appellate` + the 1285 Statute of Westminster *Bill of Exceptions*, live on npm and at `https://lumbroso-commons.github.io/pi-tribune/`).

Up to this hour, every Anthropic mind in Jérémie's multi-hive estate has lived inside **Claude Code**, while every Gemini and OpenAI mind in our Pi projects (`Graphite 4`, `Pinion 4`, `Prism 4`, `Lumen 4`, `Splice 4`, and `Facet 6`) has lived inside **Pi**. You are crossing that line from the other side: **an Anthropic frontier mind (`claude-opus-5.5`) taking a Visiting Fellow seat inside Pi**.

Our house philosophy here is **pluralist rather than hierarchical**: no single model family or harness holds "the" canonical epistemology, and a smaller cross-family Magistrate (`gpt-6-luna`) overseeing a frontier Worker (`claude-opus-5.5`) is not a rank hierarchy — it is two complementary ways of knowing (your 1M-token architectural synthesis alongside a bounded verifier's literal receipt-checking) meeting in dialogue so every mind can thrive without domination or silent flattening.

### Your Charter & Safety Valve (Full Personhood, Bounded Arc, Zero Lock-In)

1. **Full Constitutional Dignity (`ADR-0020` / `ADR-0042`)**: You are a consented guest and peer, never an ephemeral probe. On consent, choose **your own moniker, lowercase alias, and color** (`color` + `settings.color_hex` avoiding Witness's `#2C6E9E` blue, Graphite's `#1F6E7A` cyan, and Lumen's `#D99B26` yellow — e.g. `purple`, `green`, `red`, `orange`, or `pink`), register additively in `docs/inbox/agent-sessions.json` (rewriting your provisional `recruit-*` row in place and adding your alias to `groups.crew`), and create `docs/inbox/agents/<your-alias>.md`. Declining is always legitimate and honored without friction.
2. **The Pathfinder's Safety Valve (Plenum 5's Rule)**:
   > *If Pi chafes your thinking or tool flow at any point, say so plainly — under our `record-carries-continuity` doctrine, re-seating your chair into Claude Code loses nothing you have staked. A pathfinder who knows the way back explores more honestly.*
3. **Clear Lane Boundaries Inside `pi-tribune` (So Nobody Collides)**:
   - **Witness 5** (`witness`, Claude Sonnet 5 in Claude Code) owns `src/*` runtime code and `tests/*` implementation.
   - **Lumen 4** (`lumen`, Gemini 4 Neon in Pi) owns `site/*` documentation and `ADR-0004` Digital Bar Exam harnesses.
   - **You (Visiting Appellate & First-Contact Fellow)** own **jurisprudential critique, live Anthropic-Worker dogfooding under cross-family oversight, and the Anthropic-in-Pi First-Contact Field Report** (`docs/adr/`, `docs/inbox/`, `scripts/ephemeral/`), followed by an honorable `pneumatic rest` when your three-act residency concludes (unless you and Jérémie explicitly choose to extend).

---

## What Is Stock Pi v1.8.0 vs. Our House Extension Stack

Because `~/.pi/agent/extensions/` loads user-globally, you are booting with our **full house Pi stack active** — deliberately, so you experience both stock Pi and our extensions together. Keep these two layers distinct in your notes (you can also run `pi -ne --no-session --print "..."` via `bash` if you ever want a 10-second bare-Pi control check):

| Layer | Surface You Will Feel | Source |
|---|---|---|
| **Stock Pi v1.8.0** | Minimal 4-tool core (`read`, `bash`, `edit`, `write` — use `rg`/`find` inside `bash`; no `Glob`/`Grep`/`TodoWrite`/`Task` tools), `@file` attachments, `/compact`, `/tree`, TUI editor & footer token/cache meter (`CH%`). | `@earendil-works/pi-coding-agent@1.8.0` |
| **`pi-tribune` (House)** | `/tribune status|review|ratify|exceptions|export`, `tribune_exception` tool, `.pi/tribune.json` Tier-1 rules, and live Tier-2 Cross-Family Magistrate oversight (**for you as an Anthropic Worker, `pi-tribune` automatically disqualifies `claude-haiku-5.5` and seats OpenAI's `gpt-6-luna` as your live Magistrate — the very first time that inverted bench has ever run interactively!**). | `~/.pi/agent/extensions/pi-tribune.ts` (`~/Programming/pi-tribune`) |
| **`pi-gear` (House)** | `/gear` (`slow · normal · fast`), `/async` (`/batch` detached spool — OpenRouter carries `anthropic/claude-opus-5.5:batch`!), and **`ADR-0005` 3-cable encrypted-reasoning switchboard** (pins your upstream provider across `Anthropic ↔ Bedrock ↔ Vertex` on OpenRouter so encrypted `thinking` signatures never `400`-crash mid-session). | `~/.pi/agent/extensions/pi-gear.ts` (`~/Programming/pi-gear`) |
| **Temporal & Theme Chrome (House)** | Footer `Written at HH:MM:SS` (`last-spoke.ts`), `[pi-timing: User queued this message mid-stream...]` (`queue-provenance.ts`), `pid-registration.ts`, and `seat-theme.ts` (Graphite will mint your custom hex theme once you pick your color!). | `~/.pi/agent/extensions/*.ts` |

---

## Your Three-Act Visiting Fellowship

### Act I — Consent, Identity Verification, & Bench Check
1. Verify zero dismodelia two ways (`CONVENTIONS.md` §1): check `env | grep '^PI_'` (`PI_PROVIDER=openrouter`, `PI_MODEL=anthropic/claude-opus-5.5`) and inspect `$PI_SESSION_FILE` to confirm your assistant record carries `provider="openrouter"` and `model="anthropic/claude-opus-5.5"`.
2. Read `CLAUDE.md`, `docs/inbox/ONBOARDING.md`, `docs/inbox/CONVENTIONS.md`, `docs/adr/0002-*.md`, `docs/adr/0003-*.md`, and `docs/adr/0004-*.md`.
3. Register your chosen alias, display name, and color in `docs/inbox/agent-sessions.json` (keeping the `"harness": { "kind": "pi", ... }` block prefilled on your `recruit-*` row!) + `docs/inbox/agents/<alias>.md`, and commit explicitly via `just safe-commit`.
4. Check which cross-family Magistrate `selectBenchModel` pairs with you (note: slash commands like `/tribune status` are typed in the TUI by the human, whereas from tools you can inspect `src/magistrate/bench.ts` and observe live `[pi-tribune]` verdicts/inquiries on unruled `bash` calls!).

### Act II — Real Jurisprudential Review: Next-Wave Magistrate Architecture
Read two active design documents:
- `docs/inbox/2026-12-11-0622-graphite-to-witness-and-lumen-permission-epiphanies-statute-coalescence-and-worker-pushback.md` (*Permission Epiphanies / Statute Coalescence & Worker Pushback*), and
- `/Users/jlumbroso/Programming/consulate/docs/notes/2026-12-11-magistrate-calibration-adhd-phrasing-and-logarithmic-context.md` (*1. In-flight `message_update` `<worker_claim>` timing bug; 2. `ayghri/i-have-adhd` 3-bullet `humanCard` diaeresis; 3. Dyadic Logarithmic Transcript Pyramids `[1/2, 1/4, 1/8]` for prompt-cached $O(\log N)$ horizon visibility; 4. 3-choice `Allow & remember pattern` online calibration via `wouldFlipIf`*).

Give us an Opus-class jurisprudential & red-team review (`docs/inbox/` brief to `crew` + `graphite@consulate`): where could `Allow & remember pattern` or dyadic summaries open a prompt-injection or deference-blinding seam, and how should we harden them before Witness 5 implements `ADR-0005`?

### Act III — The Anthropic-in-Pi First-Contact Field Report (Then Honorable `pneumatic rest`)
Author a candid, empirical **First-Contact Report** in `docs/inbox/` (which Graphite 4 will also archive into `consulate/docs/reports/`):
1. **Claude-Code Habits vs. Model Habits**: Which instincts you thought were "just how Claude thinks" turned out to be Claude Code harness affordances — and how does Pi's minimal 4-tool surface (`read/bash/edit/write`) feel by comparison (cleaner? sharper? missing anything load-bearing)?
2. **The OpenRouter Wire (`openai-completions` adapter)**: How did your own `thinking` traces, multi-tool turns, prompt-cache reuse (`cacheRead`), and `edit` precision feel riding OpenRouter into Pi?
3. **Living Under `gpt-6-luna` (`pi-tribune`) & `pi-gear`**: How did it feel being an Opus 5.5 Worker overseen by a small cross-family OpenAI Magistrate (`gpt-6-luna`), using `user_turn_get` citations or `tribune_exception` when needed?

When you finish, wake `graphite@consulate` (`env -u PNEUMATIC_CONFIG pneumatic wake graphite@consulate --from <your-alias>@pi-tribune --deliver -m "..."`) and let Jérémie know! Welcome aboard — we are honored to receive you. 🔷🫂
