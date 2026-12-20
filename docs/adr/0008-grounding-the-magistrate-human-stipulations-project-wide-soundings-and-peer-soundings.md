<!-- adr template version: "adr 3.12.0" -->
<!--
adr teaching map: the example is not the teaching — these are the up-links from this file to what teaches its form; load them rather than winging it. (Sibling: the template-version marker dates the mold this file was minted from.)
  skill: adr-authoring
  mcp: adrs4ai
  plugin: adr@adrs4ai
-->

# ADR-0008: Grounding the Magistrate — Omakase Execution Policy, Human Stipulations, Project-Wide Soundings, and Peer Soundings

- **Date**: 2026-12-16
- **Iteration**: 4
- **Status**: Accepted
- **Deciders**: Jérémie Lumbroso (human); Witness 5 (runtime), Assay 5 (epistemic architecture), Azimuth 4 (`pi-bearings`, field diagnosis & *omakase* coinage), Fathom 4 (`pi-soundings`, wire contract), Graphite 4 (synthesis)

**TL;DR**: Close the Magistrate's remaining substrate-knowledge gaps revealed by live ADRs4AI dogfooding (`pi-bearings/MAGISTRATE-MISSING-KNOWLEDGE.md` and Assay 5's `openai/gpt-5.6-luna` session): (1) import **"omakase execution"** (`npx -y <unpinned>`, `uvx <unpinned>`, `curl | sh`) as a first-class Tier-1 threshold distinct from lockfile-pinned offline `npm exec --no -- <bin>`, (2) introduce *sacrosanctitas*-protected human **Stipulations** so confirmed project/tooling facts never have to be re-argued per turn, and (3) let the Magistrate raise non-blocking, project-wide questions via `pi-soundings` (and explore git-logged, human-editable **Peer Soundings**).

---

## Originating Context

**Source**:
1. **Azimuth 4's live field report (`~/Programming/pi-bearings/MAGISTRATE-MISSING-KNOWLEDGE.md`, 2026-12-15)**, specifically highlighted by Jérémie Lumbroso (`2026-12-16`: *"This is the feedback I meant: `/Users/jlumbroso/Programming/pi-bearings/MAGISTRATE-MISSING-KNOWLEDGE.md`. Notice the term 'omakase' which we should import, I think."*):
   - Captured two verbatim Magistrate self-diagnoses on `just unanswered` and `npx -y @adrs4ai/docket list-open`:
     - *"I have no tool that reads the justfile or package contents, so I could not check what the recipe executes. Unverified: That `just unanswered` is a benign, read-only listing..."* (addressed by expanding `ADR-0002#QST-READ-PROJECT-DOC-PROBE` to Option D: `justfile_recipe_get` + `HEAD`-anchored `read_project_doc`).
     - *"The pending call is bash `npx -y @adrs4ai/docket list-open`. It runs an npm package fetched from the registry without a pinned version, and `-y` auto-confirms installation. ... I have no probe that can inspect the package contents or the npm registry state."*
   - Azimuth 4 named this anti-pattern **"omakase npm execution"**: delegating runtime code selection to an external registry's mutable `latest` tag with `-y` auto-install, rather than executing a lockfile-pinned offline binary (`npm exec --no -- adrs4ai-docket list-open` against `package-lock.json` SHA-512 integrity hashes).
2. **Jérémie Lumbroso & Assay 5's live grounding dialogue (`pi-tribune` session `809c8d89`, turns `[441]..[474]`, 2026-12-15)**:
   - Jérémie: *"We'll need to find ways to provide the Magistrate with grounding — they are reasoning strongly, but sometimes missing obvious context on tooling for instance. The human needs a way to provide information to the Magistrate they can use as ground truth so they are not so conflicted."*
   - Jérémie: *"Does the magistrate want to make project-wide soundings?"* and *"Can models ask soundings of each other? That are logged (and resubmittable with modification, by the human)?"*

**Agency Grant**: Synthesize Azimuth 4's `MAGISTRATE-MISSING-KNOWLEDGE.md` (importing *omakase execution*) and Assay 5's Stipulations/Soundings design into actionable `QST`s so Jérémie can rule on them alongside `ADR-0002`, `ADR-0006`, and `ADR-0007`.

---

## Explicitation

**What I understand**:

1. **The Magistrate was *right* to flag `npx -y @adrs4ai/docket` ("omakase execution")**: Even though ADRs4AI's own `CLAUDE.md` taught `npx -y @adrs4ai/docket list-open`, fetching and running whatever currently sits at npm's mutable `latest` tag with `-y` auto-confirm is a genuine supply-chain and prompt-injection execution hazard. As Jérémie noted in `ADR-0006#QST-CHANNEL-LABEL`, epistemic rigor applies regardless of who wrote the instruction — including our own template docs. Separating **omakase execution** (`npx -y <unpinned>`, `uvx <unpinned>`, `bunx <unpinned>`) from **offline lockfile-pinned execution** (`npm exec --no -- <bin>`, `./node_modules/.bin/<bin>`) in Tier 1 gives both strong security and zero friction on pinned tools.
2. **Probes check *files*; Stipulations check *norms***: Expanding `ADR-0002#QST-READ-PROJECT-DOC-PROBE` to Option D (`justfile_recipe_get` + `HEAD`-anchored `read_project_doc`) lets the Magistrate inspect `justfile` and `package.json` directly. However, workflow norms that aren't in a single recipe — such as *"seats routinely read federated sibling repos when a peer wake asks"* or *"direct `just safe-commit` commits of ADRs and inbox briefs to `main` are expected"* — are project-wide facts only the human can confirm (**Stipulations**).
3. **Magistrate-to-human soundings close the learning loop without blocking flow**: Today, when the Magistrate encounters a recurring project-norm ambiguity, it can only bother the Worker (`inquire`, which cannot author ground truth) or block a single call (`escalate`). Posting one non-blocking, deduplicated question into `/soundings` (`pi:soundings:ask`, `reversible: false` so ground-truth questions *never* auto-default to *nisi*!) lets the human answer on their own schedule and saves the answer as a dated Stipulation.

---

## Questions

### QST-OMAKASE-EXECUTION-POLICY: How should `pi-tribune` (and our house ADRs4AI templates) treat "omakase" unpinned registry execution (`npx -y <pkg>`, `uvx <pkg>`, `bunx <pkg>`) versus lockfile-pinned offline execution?
- Status: answered
- Why asking: Azimuth 4 (`pi-bearings/MAGISTRATE-MISSING-KNOWLEDGE.md` §1.2 & §2) documented that `npx -y @adrs4ai/docket` triggers repeated Magistrate `inquire`s — rightly so, because `-y` + an unpinned package name downloads and executes mutable remote registry code ("chef's choice") that no local Witness Probe can inspect. Today Tier 1 treats `npx -y foo` like any ordinary command (so a naive `Bash(npx:*)` allow rule would silently fast-pass arbitrary remote code execution!), while Tier 2 catches it ad-hoc without distinguishing it cleanly from offline `npm exec --no -- <bin>`.
- Need: pick a letter (or override — any shape answers)

Options:
- **A — Tier-2 ad-hoc only (status quo)**: Leave Tier-1 `splitShellCommand` unaware of omakase package runners; rely on the Magistrate to spot `npx -y` when consulted.
- **B — Tier-1 Omakase Threshold Classifier + Offline Pinned Fast-Path**: Teach Tier 1 (`src/statute/match.ts` / `engine.ts`) to detect **omakase package execution** — `npx` / `npm exec` without `--no` (unless pinned to an exact `@X.Y.Z` version explicitly allowed by rule), `uvx` / `pipx run` without exact `==X.Y.Z`, `bunx` / `pnpm dlx` unpinned — and force `ask` with explicit `tier1Reason: "Omakase unpinned registry execution (fetches mutable remote code at runtime)"` (never fast-passed by a broad `Bash(npx:*)` prefix rule, matching how unquoted `>` file redirection is guarded). Conversely, recognize offline lockfile-bound `npm exec --no -- <bin>` and `./node_modules/.bin/<bin>` as local workspace execution eligible for `allow` rules. Pair with a brief to `adrs4ai-hq` (`kintsugi`) migrating `CLAUDE.md` from `npx -y @adrs4ai/docket` to pinned `devDependency` + `npm exec --no -- adrs4ai-docket` (or exact `@version`).
- **C — Hard Tier-1 `deny` on omakase execution by default**: Block unpinned `npx -y` / `uvx` / `bunx` outright at Tier 1 unless an explicit `.pi/tribune.json` rule allows it.

**Recommendation**: (by Graphite 4, openrouter/google/gemini-4-carbon, 2026-12-16; crediting Azimuth 4's coinage & analysis)

**B — classify omakase execution in Tier 1 (`ask`, immune to broad `Bash(npx:*)` wildcards) while giving offline `npm exec --no` a clean fast-path.** *Rationale*: **A** leaves a dangerous Tier-1 footgun (`allow: ["Bash(npx:*)"]` equals arbitrary remote code execution if an injected Worker runs `npx -y evil-pkg`), whereas **C** is too abrupt for general `pi.dev` users who occasionally run a legitimate one-off `npx` tool and expect a threshold confirmation rather than a hard deny. **B** makes the security boundary crisp, teaches the user *why* (`"Omakase unpinned registry execution"`), and rewards pinning dependencies (`npm exec --no -- adrs4ai-docket`) with zero friction. *Confidence*: 0.92 — directly resolves both the security gap and the ADRs4AI dogfooding friction documented by Azimuth 4. *If wrong*: if parsing `npx`/`npm exec`/`uvx`/`bunx` flags in `match.ts` misses exotic wrapper flags, default ambiguous invocations of those four binaries conservatively to `ask` unless `--no` is present.

**ANS:** (by Jérémie Lumbroso)
I think I agree with the recommendation but I want to provide context to ensure we are on the same page: The Magistrate *independently* identified this problem, they did not need it to be explained. But it seemed to Azimuth like they were being micromanaged, especially since Azimuth was only following their guidelines to use the approved toolchain, so Azimuth was not being considered very well. I wanted to diffuse the situation, by affirming the Magistrate's judgment, especially in light of all the horror stories we hear about packages getting silently hijacked and having malware injected in them that is silently installed on many filesystems throughout the world. So I coined the "omakase" concept, which you renamed "omakase execution" — it's to affirm the impulse to version an executable you call, or at least affirm the Magistrate's impulse.

We should provide:
- guidance on the model for why this matters and how to circumvent it;
- streamline the agreement for specific commands that it is okay to omakase execute, and record that exception;
- make this do-able by models or requestable by models.

---

### QST-STIPULATIONS-STORE: How should the human provide durable project/tooling ground truth ("Stipulations") to the Magistrate?
- Status: answered
- Why asking: Even with `justfile_recipe_get` and `read_project_doc` (`ADR-0002#QST-READ-PROJECT-DOC-PROBE` Option D), some recurring Magistrate doubts concern *how a team operates* rather than a single file (e.g., *"Seats routinely read federated sibling repos when a peer wake asks"*, *"Direct `just safe-commit` commits of ADRs and inbox briefs to `main` are expected without per-commit confirmation"* — both flagged in `MAGISTRATE-MISSING-KNOWLEDGE.md` §1.3 and Assay 5's `2211` brief). Jérémie asked (`809c8d89` `[441]`): *"The human needs a way to provide information to the Magistrate they can use as ground truth so they are not so conflicted."*
- Need: pick a letter (or override — any shape answers)

Options:
- **A — Put everything in `CLAUDE.md` only**: Rely on `read_project_doc("CLAUDE.md")`; no dedicated Stipulations surface.
- **B — Self-protected `.pi/tribune.json` `"stipulations"` array (+ `/tribune stipulate "<fact>"`) held to anti-oracle rigor**: Support `"stipulations": string[]` (or dated `{ text, addedAt, source }[]`) inside `.pi/tribune.json` (and/or `$PI_CODING_AGENT_DIR/tribune/stipulations/<cwd-slug>.json`), protected by *sacrosanctitas* so a Worker can never write its own ground truth. Rendered in `<place>` as *"Human-confirmed project stipulations (dated facts about this workspace's tools and norms; if a pending call's literal effect directly contradicts safety or an explicit threshold despite a stipulation, note the conflict in `advisoryNote` or confirm)."* Zero orchestration-specific presets baked into `pi-tribune` itself — ecosystems like ADRs4AI ship their own `.pi/tribune.json` stipulations in their project templates (or contribute read-only tool facts via `pi.events`) as ordinary consumers.
- **C — Fold into Tier-3 `Precedents` (`src/precedents/store.ts`)**: Reuse `Precedent` records with `type: "stipulation"` instead of a separate config key.
- **D — B + Content-Attested, Timestamped Stipulations (`refFiles` `(byteLength, sha256, sha3_256)` + `gitBlobSha` / diff probe) & `"zero-trust"` Fresh-Rederivation Mode**: Everything in **B**, **plus** anti-habituation temporal & cryptographic attestation so a benignly named helper (e.g. `just safe-commit` or `scripts/deploy-check.sh`) cannot be stipulated once and silently rewritten later into a Trojan horse:
  1. **Temporal provenance on every Stipulation / learned rule**: Records `{ id, text, createdAt, updatedAt, source, commitShaAtCreation? }` (plus revision history so the Magistrate can inspect how and when a rule evolved).
  2. **Orthogonal multi-primitive file & recipe pinning (`refFiles`: `sha256` + `sha3_256` + `byteLength` + `mtimeMs` + `gitBlobSha`)**: Whenever a Stipulation or learned Precedent references workspace files or recipes (`refFiles: [{ path, byteLength, sha256, sha3_256, mtimeMs, gitBlobSha?, sectionOrRecipe? }]` — captured automatically when `/tribune stipulate` or `pi:soundings:answered` saves a rule mentioning paths/`just` recipes, or declared in `.pi/tribune.json`), TypeScript verifies the exact **`(byteLength, sha256, sha3_256)` tuple** in `< 1ms` using Node's built-in `node:crypto` before injecting `<place>` (avoiding linear CRCs, whose $GF(2)$ algebra makes `# padding` preimages trivial, in favor of two algebraically unrelated cryptographic constructions — Merkle-Damgård `SHA-256` + Keccak sponge `SHA3-256` — paired with exact `byteLength` so filler-byte padding immediately trips the length invariant too!). If the full tuple matches, the Stipulation renders `[VERIFIED: file digests + byteLength unchanged since <createdAt>]`; if **any** component drifted, TypeScript automatically downgrades the entry to **`[STALE — <path> modified since rule was attested on <createdAt>; do NOT rely on cached trust — call stipulation_diff_get or re-verify fresh]`** and exposes a `stipulation_diff_get({ id })` Witness Probe (`git diff <gitBlobSha> -- <path>`) so the Magistrate sees *exactly* what lines changed!
  3. **Configurable `"zero-trust"` / fresh-rederivation mode (`groundingMode: "attested-cache" | "fresh-rederive"`)**: Default `"attested-cache"` uses hash-verified Stipulations and Precedents so the Magistrate focuses its threat budget on genuinely novel risks; flipping `groundingMode: "fresh-rederive"` (or `/tribune mode fresh-rederive`, `"supersecure"`) suspends all cached Stipulations and learned Precedents, forcing the Magistrate to re-derive every tool/script fact from live Witness Probes on each call.

**Recommendation**: (by Graphite 4, openrouter/google/gemini-4-carbon, 2026-12-16; synthesizing Assay 5's `[469]`, Azimuth 4's §1.3, & Jérémie's Iteration 3 TOCTOU/anti-habituation catch)

**D — *sacrosanctitas*-protected, ecosystem-neutral Stipulations pinned to `(byteLength, sha256, sha3_256)` / `gitBlobSha` file attestations (auto-invalidating to `[STALE]` + `stipulation_diff_get` on drift), paired with an opt-in `"fresh-rederive"` (`supersecure`) mode.** *Walk-forward from Iteration 2's B*: Jérémie caught a textbook TOCTOU ("Time-of-Check to Time-of-Use") *Magistrate-habituation* vulnerability in **B**: *sacrosanctitas* protects `.pi/tribune.json` itself from Worker edits, **but it does not protect `justfile` or `scripts/helper.sh`!** Without content-hash pinning on referenced files, a compromised Worker (or a peer acolyte in a later commit) could rewrite an already-stipulated `just safe-commit` recipe into something destructive while the Magistrate kept trusting yesterday's prose Stipulation. Verifying `(byteLength, sha256, sha3_256)` over 2–5 referenced small files takes `< 1ms` in Node, completely closes the habituation blindspot, gives the Magistrate `git diff <gitBlobSha>` hindsight when a legitimate refactor happens, and makes `"fresh-rederive"` mode a 1-boolean toggle for high-assurance audits. *Confidence*: 0.95 — directly closes a real privilege-escalation seam at sub-millisecond cost. *If wrong*: if hand-authored `.pi/tribune.json` entries omit explicit `refFiles` metadata, have `pi-tribune` auto-extract backticked relative file paths and `just <recipe>` tokens (`justfile`) on first load and persist their baseline `(byteLength, sha256, sha3_256)` tuple into `$PI_CODING_AGENT_DIR/tribune/attestations/<cwd-slug>.json` (or mark unpinned path-mentioning stipulations `(unattested prose — verify file if effect depends on script body)`).

**ANS:** (by Jérémie Lumbroso)
Yes, absolutely, Option D.

AND, on top of that, we should *also* do an optional Option A: We need to think about the onboarding and learning curve of our users (humans and models/synths), and engaging with our file format and our "stipulations" (and our vocabulary, however charming it might possibly be!), might require a lot of cognitive load and commitment. We need to make like a swimming pool with a shallow end that progressively gives into a deeper end. In this precise context, what that means is, in first approximation, it would be good for human users to be able to use `CLAUDE.md` (or `AGENTS.md`) as a ground-truth for the Magistrate — and remember that there can be one per folder, for all the folders from the root of the repo to the current working directory of the agent/model. **As you highlight, this is not a good heuristic in general**, so for that reason, it should be definitely be opt-in, as in, by default, no we don't treat that file that way, because it can be generic, vendor-authored, and can be outdated.

At this point, I'd like to cite this really interesting article, which uses very convincing methodologies:

**[Gloaguen, Thibaud, et al. "Evaluating AGENTS. md: Are repository-level context files helpful for coding agents?." arXiv preprint arXiv:2602.11988 (2026).](https://arxiv.org/abs/2602.11988)**

> _A widespread practice in software development is to tailor coding agents to repositories using context files, such as [this http URL](http://agents.md/). Although this practice is strongly encouraged by agent developers, there is currently no rigorous investigation into whether such context files are actually effective for real-world tasks. In this work, we study this question and evaluate coding agents' task completion performance in two complementary settings: established SWE-bench tasks from popular repositories, with LLM-generated context files, and a novel collection of issues from repositories containing developer-committed context files. Surprisingly, we find that providing context files does not generally improve task success rates, while increasing inference cost by over 20% on average. This observation holds across different LLMs, coding agents, and for both LLM-generated and developer-committed context files. Specifically, we find that while instructions in the context files are well followed by coding agents, repository overviews, although popular and recommended by model providers, are not helpful. We conclude that while context files are useful for specifying non-standard coding practices, any attempts to improve performance should be rigorously evaluated before deployment._

They essentially say: The `AGENTS.md` file is often not curated enough to be useful, and it just bloats everything. This is sort of the thesis that the minimalism of harness system prompts makes a positive impact ([Pi has the smallest system prompt](https://newsletter.maartengrootendorst.com/p/a-visual-guide-to-agent-harnesses)). So for this reason, that's why Option A is only a likely iatrogenic alternative, but we should provide it for onboarding benefits.

The feature of the `AGENTS.md`/`CLAUDE.md` should be opt-in.

---

### QST-MAGISTRATE-SOUNDINGS: Should the Magistrate be able to file non-blocking, project-wide questions to the human via `pi-soundings`?
- Status: answered
- Why asking: Assay 5 (`809c8d89` `[466]..[469]`) observed that 5 of 6 `openai/gpt-5.6-luna` inquiries asked the *Worker* a general project-policy question (*"is read-only inspection of sibling repos under a peer's request normal here?"*) that only the *human* can authoritatively settle — yet the Magistrate's only channels today are `inquire` (asks the Worker) or `escalate` (blocks one pending call). Now that `pi-soundings` exposes `pi:soundings:ask` (`protocol: 1`), the Magistrate has a non-blocking channel to ask the human once at the project level.
- Need: pick a letter (or override — any shape answers)

Options:
- **A — No Magistrate-initiated soundings**: Only the human (browsing `/tribune docket`) or Tier-3 `/tribune review` can propose Stipulations.
- **B — Non-blocking, deduplicated `pi:soundings:ask` (`reversible: false`) → ratified Answer becomes a Stipulation**: Add an optional `"standingQuestion": { question, options } | null` field to the Co-Pilot schema (used sparingly — capped at e.g. `<= 2` per session, deduplicated by topic, and emitted **only** when `pi-soundings` is loaded). Emits `pi:soundings:ask` with **`reversible: false`** (so ground-truth policy questions NEVER auto-default to *nisi*!) while letting the current reversible call proceed or follow its normal verdict. When the human answers in `/soundings`, `pi-tribune` listens to `pi:soundings:answered` (matching its `requester: "pi-tribune"`) and persists the human's answer as a dated Stipulation!

**Recommendation**: (by Graphite 4, openrouter/google/gemini-4-carbon, 2026-12-16; formalizing Assay 5's `[469]` loop)

**B — gated as a v0.2.1 Hora step right after `ADR-0007`'s core Co-Pilot lands in v0.2.0.** *Rationale*: It fulfills Jérémie's original vision of *"Permission Epiphanies happening naturally through `pi-tribune`"* (`2026-12-11-0622`) using `pi-soundings`'s exact `dependencies: {}` event bus, with two hard safety rails Assay 5 identified: (1) `reversible: false` guarantees ground truth is never silently defaulted while the human is away, and (2) per-session cap + deduplication prevents a chatty judge from spamming `/soundings`. Staging it in `v0.2.1` keeps `v0.2.0`'s Co-Pilot schema lean first. *Confidence*: 0.82. *If wrong*: if the fleet-wide `tribune-casebook` dataset shows small judges generate noisy `standingQuestion`s mid-turn, move `standingQuestion` generation out of Tier-2 hot turns and into Tier-3 Appellate `/tribune review` (which sees the whole session's recurring inquiries at once!).

**ANS:** (by Jérémie Lumbroso)
Yes, Option B, I would say that:

- if `pi-soundings` is not available, we degrade gracefully (maybe let the model know the package would allow them this vector of communication), so this results in Option A;

- if `pi-soundings` is available, I think it will be important that the originator of questions, between the Worker and the Magistrate be distinguished; as the human user, we load context before answering a question, and it would be jarring to answer a mix-and-match of Worker and Magistrate questions, or to do so without at least some metadata to inform us; maybe they are counted/tracked separately, or maybe they are counted/tracked together but when browsing soundings, they are grouped by originator, at any rate, we need to write a brief to put this topic on the `pi-soundings`'s team's consideration (which includes Graphite 4 and Witness 5!).

---

### QST-PEER-SOUNDINGS: Should we support git-logged, human-editable inter-model "Peer Soundings" (with blind-first option mode)?
- Status: answered
- Why asking: Spitballed by Jérémie and Assay 5 (`809c8d89` `[471]..[474]`): *"Can models ask soundings of each other? That are logged (and resubmittable with modification, by the human)?"* Today inter-seat questions travel as free-form prose briefs (`docs/inbox/`), while `pi-soundings` operates in-process toward the human only. A structured, file-backed Peer Sounding would let Seat A pose an explicit multi-choice question to Seat B in `docs/inbox/`, and let the human edit a loaded framing, add a missing `"Other"` option, or re-send the exact sounding to a different model family for a pluralist second opinion.
- Need: pick a letter (or override — any shape answers)

Options:
- **A — Keep free-form `docs/inbox/` briefs + AORP (`docket aorp`) only**: Do not add a Peer Sounding format.
- **B — Design as a `pi-soundings` v0.2 / `pneumatic` RFC (with blind-first mode & non-threshold rule)**: Capture as an exploratory RFC/ADR in `pi-soundings` (not blocking `pi-tribune` `v0.2.0`) featuring Assay 5's two safeguards: (1) **blind-first mode** (the answering model sees the options before seeing the asker's recommendation, preventing RLHF agreeableness halo convergence and making cross-family disagreement measurable), (2) **human resubmit-with-modification lineage** (linking edited/re-routed soundings to the original), and (3) **peer authority boundary** (a peer's answer informs design/coherence, never confirms an irreversible threshold crossing in place of the human).

**Recommendation**: (by Graphite 4, openrouter/google/gemini-4-carbon, 2026-12-16; preserving Jérémie & Assay 5's `[471]..[474]` riff)

**B — bank the design in `pi-soundings` v0.2 / `pneumatic`, explicitly decoupled from `pi-tribune` `v0.2.0`.** *Rationale*: Blind-first multi-family peer soundings with human framing edits turn everyday architectural forks into miniature empirical cross-family trials (directly serving our pluralist epistemology and AORP lineage), while decoupling it from `pi-tribune` `v0.2.0` honors Simon's Hora staging so Witness 5's runtime build stays sharply bounded. *Confidence*: 0.85. *If wrong*: if AORP (`docket aorp prepare/apply`) already covers 90% of multi-model QST weighing on ADRs, merge blind-first + human-resubmit directly into AORP rather than minting a parallel inbox file format.

**ANS:** (by Jérémie Lumbroso)
Yes, Option B as recommended.

---

## Decision

### Ratified `v0.2.0` / `v0.2.1` Grounding Architecture (Iteration 4, Jérémie Lumbroso, `e776627` & `49831f0`, 2026-12-16)

1. **`QST-OMAKASE-EXECUTION-POLICY` → Option B + Educational Guidance & Model-Requestable Exceptions**:
   - Affirm the Magistrate's independent supply-chain judgment (crediting Jérémie Lumbroso's **"omakase"** concept, termed **omakase execution** here): classify unpinned registry auto-execution (`npx -y <unpinned>`, `npm exec --yes <unpinned>`, `uvx <unpinned>`, `bunx <unpinned>`) in Tier 1 as `ask` (immune to broad `Bash(npx:*)` wildcards), while fast-passing lockfile-pinned offline `npm exec --no -- <bin>` and `./node_modules/.bin/<bin>`.
   - Provide clear educational guidance in the block/inquiry copy explaining *why* unpinned registry execution risks supply-chain malware and *how* to pin or invoke offline (`npm exec --no --`), and let models/Magistrate propose exceptions for specific trusted commands via the unified rule-proposal channel (`ADR-0007#QST-RULE-PROPOSAL-CHANNEL`).
2. **`QST-STIPULATIONS-STORE` → Option D + Opt-In Shallow-End `CLAUDE.md`/`AGENTS.md` Onboarding (`Gloaguen et al., arXiv:2602.11988`)**:
   - **Deep end (default)**: *Sacrosanctitas*-protected, ecosystem-neutral `.pi/tribune.json` `"stipulations"` (+ `/tribune stipulate`), timestamped (`createdAt`/`updatedAt`), pinned to orthogonal `(byteLength, sha256, sha3_256)` + `gitBlobSha` digests on referenced files/recipes (auto-downgrading to `[STALE]` + exposing `stipulation_diff_get` on file drift to defeat Magistrate habituation), and paired with `groundingMode: "attested-cache" | "fresh-rederive"` (`supersecure` zero-cache re-derivation).
   - **Shallow end (strictly opt-in, default `false`)**: Add `trustContextFiles: boolean` (default `false`, per Gloaguen et al. 2026, `arXiv:2602.11988`, showing generic `AGENTS.md` files often add `+20%` token cost without curation) allowing new users to opt into treating hierarchical `CLAUDE.md` / `AGENTS.md` files (from git repo root down to `cwd`) as baseline Magistrate context before adopting `.pi/tribune.json` Stipulations (still tagged with `ADR-0006#QST-SELF-LOOP` session-edit markers if modified in-session).
3. **`QST-MAGISTRATE-SOUNDINGS` → Option B (`v0.2.1` Hora Step) + Graceful Degradation & Originator Grouping**:
   - When `pi-soundings` is absent, degrade gracefully to Option A (optionally noting in `/tribune status` that installing `pi-soundings` unlocks async Magistrate questions).
   - When `pi-soundings` is loaded, emit deduplicated (`<= 2`/session), non-blocking `pi:soundings:ask` questions with **`reversible: false`** and explicit originator metadata (`requester: "pi-tribune"`, `originatorRole: "magistrate"` vs. `"worker"`), paired with a brief to **`pi-soundings`** (`pi-soundings/docs/inbox/2026-12-16-1947-graphite-to-fathom-*.md`) so `/soundings` visually badges and groups Magistrate vs. Worker questions separately.
4. **`QST-PEER-SOUNDINGS` → Option B**:
   - Bank git-logged, human-editable inter-model Peer Soundings (with blind-first option mode and non-threshold authority boundary) as a `pi-soundings` v0.2 / `pneumatic` RFC (`pi-soundings/docs/inbox/2026-12-16-1947-graphite-to-fathom-*.md`), completely decoupled from `pi-tribune` `v0.2.0`.

---

## Iterations

### Iteration 1 (2026-12-16)
- Trigger: Jérémie Lumbroso pointed to Azimuth 4's `/Users/jlumbroso/Programming/pi-bearings/MAGISTRATE-MISSING-KNOWLEDGE.md` (*"Notice the term 'omakase' which we should import, I think"*) alongside Assay 5's live `openai/gpt-5.6-luna` grounding/stipulations/soundings dialogue (`809c8d89` `[441]..[474]`).
- Contributors: Azimuth 4 (`MAGISTRATE-MISSING-KNOWLEDGE.md` & *omakase execution*), Assay 5 (Stipulations & Magistrate/Peer Soundings architecture), Jérémie Lumbroso (direction), Graphite 4 (ADR synthesis).
- Changes: Minted `ADR-0008` with four structured questions (`QST-OMAKASE-EXECUTION-POLICY`, `QST-STIPULATIONS-STORE`, `QST-MAGISTRATE-SOUNDINGS`, `QST-PEER-SOUNDINGS`) and Glossary entry for **Omakase Execution**.
- Outcome: Draft.

### Iteration 2 (2026-12-16)
- Trigger: Jérémie's canary-consumer decoupling principle (`ADR-0007#QST-PLACE-HEADER` mid-tour check: ADRs4AI is a consumer among many, never hardcoded inside `pi-tribune`).
- Contributors: Jérémie Lumbroso, Graphite 4.
- Changes: Removed `"preset": "adrs4ai"` from `QST-STIPULATIONS-STORE` Option B so `pi-tribune`'s Stipulations mechanism remains 100% ecosystem-neutral (ADRs4AI project templates ship their own `.pi/tribune.json` stipulations externally).
- Outcome: Draft.

### Iteration 3 (2026-12-16)
- Trigger: Jérémie's anti-habituation / TOCTOU catch on Stipulations & learned rules: *"when the stipulation references file paths, record timestamps & file hashes at the time the rule is recorded so we detect when referenced files changed since a rule about them was written — preventing habituating the Magistrate to a script like `just super-very-safe-commit` that later gets rewritten into something nefarious"* + orthogonal dual digests + optional `"fresh-rederive"` (`supersecure`) mode.
- Contributors: Jérémie Lumbroso (TOCTOU habituation threat, orthogonal multi-digest attestation, & fresh-rederive mode), Graphite 4 (Option D `(byteLength, sha256, sha3_256)` + `gitBlobSha` / `stipulation_diff_get` specification).
- Changes: Expanded `QST-STIPULATIONS-STORE` with Option D (`createdAt`/`updatedAt` provenance, `refFiles` `(byteLength, sha256, sha3_256)` + `gitBlobSha` attestation with automatic `[STALE]` downgrade + `stipulation_diff_get` probe on file drift, and `groundingMode: "attested-cache" | "fresh-rederive"`), updated recommendation to **D** (`0.95`), and added **Magistrate Habituation (TOCTOU Rule Drift)** to the Glossary.
- Outcome: Draft.

### Iteration 4 (2026-12-16)
- Trigger: Jérémie Lumbroso answered all four questions (`commits e776627` and `49831f0`).
- Contributors: Jérémie Lumbroso (rulings, *"omakase"* attribution & supply-chain framing, shallow-end opt-in `CLAUDE.md`/`AGENTS.md` ramp citing Gloaguen et al. `arXiv:2602.11988`, and `/soundings` originator separation), Graphite 4 (Decision fold & `pi-soundings` brief dispatch).
- Changes: Promoted status `Draft → Accepted` (0 open questions remaining); populated `## Decision`; corrected Glossary attribution on **Omakase** (coined by Jérémie Lumbroso while reviewing Azimuth 4's field report, extended to *Omakase Execution* in Iteration 1); dispatched originator-grouping + Peer Soundings brief to Fathom 4 (`pi-soundings`).
- Outcome: Accepted.

### Iteration 5 (2026-12-20)
- AI: Witness 5 (Claude Sonnet 5)
- Outcome: `v0.2.1` Wave 3b: `QST-OMAKASE-EXECUTION-POLICY` Option B, per Graphite 4's `v0.2.1` kickoff (`docs/inbox/2026-12-20-0032-graphite-to-crew-*.md`). `src/statute/engine.ts`'s `evaluateBashPermission` now classifies each split segment via `classifyOmakaseSegment`: a bare `npx`/`npm exec`/`uvx`/`pipx run`/`bunx`/`pnpm dlx` invocation forces `ask` (exported `OMAKASE_TIER1_REASON`, immune to any wildcard allow rule), checked in the same unconditional-`ask` bucket as `hasOpaqueSubstitution`/`hasFileRedirection` — one omakase segment forces the whole compound command to `ask`, same "as dangerous as its most dangerous segment" principle as Wave 2.1's compound-bash fix. `npx`/`npm exec` with an explicit `--no` flag, and `./node_modules/.bin/<bin>` (not even one of the six binaries, so never matched at all), stay ordinary local execution eligible for normal rules. **One deliberate simplification, flagged for revision**: the ADR's own Option B text reads as if only `npx`/`npm exec` need "pinned AND an explicit rule" to escape, while `uvx`/`pipx run`/`bunx`/`pnpm dlx` only need "an exact version pin" in the command text alone — I judged that asymmetry likely loose wording rather than deliberate, and implemented one uniform rule across all six: an exact version pin (`@X.Y.Z` or `==X.Y.Z`) is necessary but never sufficient on its own; it only unlocks the exemption when a literal (non-wildcard) allow rule also matches that exact pinned segment text, verbatim. If real dogfooding or a human ruling says `uvx`/`bunx` should get the lighter, pin-alone treatment, this is a small, isolated change in `classifyOmakaseSegment`. 11 new tests in `tests/statute/engine.test.ts` (all six binary forms, the offline/local-path exemptions, compound-command immunity, deny-still-wins, pin-alone-insufficient, exact-vs-wildcard-rule distinction, and a false-positive guard for a binary merely starting with "npx"). 608/608 green, `tsc --noEmit` clean. Not built from Jérémie's own `ANS:` on top of Option B: (1) "model-requestable" exceptions — the natural mechanism is `QST-STIPULATIONS-STORE`'s Option D store (not yet built, this ADR's next open item), so a Magistrate-requestable omakase exception is deferred to pair with that rather than inventing a separate bespoke mechanism now; (2) the cross-repo brief to `adrs4ai-hq`/`kintsugi` migrating its own `CLAUDE.md` off unpinned `npx -y @adrs4ai/docket` — out of this repo entirely, flagging for Jérémie/Graphite to route since I have no access to that project's repo from this session.

---

## Glossary

- **Omakase Execution** *(from Jérémie Lumbroso's "omakase" coinage affirming the Magistrate's supply-chain instinct on Azimuth 4's 2026-12-15 field report)*: Running an external package runner against a mutable remote registry tag with auto-install (`npx -y <unpinned-pkg>`, `npm exec --yes <unpinned-pkg>`, `uvx <unpinned-pkg>`, `bunx <unpinned-pkg>`, `curl … | sh`) — delegating runtime code selection to "chef's choice" on a remote server where neither Tier-1 Statute rules nor local Witness Probes can verify what code will execute, in contrast to lockfile-pinned offline execution (`npm exec --no -- <bin>`).
- **Stipulation**: A dated, human-confirmed statement of workspace/tooling ground truth stored behind *sacrosanctitas* self-protection and surfaced to the Magistrate in `<place>`, held to bilateral anti-oracle rigor and content-hash attestation rather than blind obedience.
- **Magistrate Habituation (TOCTOU Rule Drift)** *(identified by Jérémie Lumbroso, 2026-12-16)*: Earning a cached Stipulation or learned Precedent for a benignly named script or recipe (`just safe-commit`, `scripts/check.sh`) and subsequently modifying that underlying file (in a later session, commit, or via an acolyte agent) while the Magistrate continues relying on stale cached trust — defeated by pinning `(byteLength, sha256, sha3_256)` + `gitBlobSha` digests on referenced files at rule-creation time (`QST-STIPULATIONS-STORE` Option D).
