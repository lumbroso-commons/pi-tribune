# Facet 4 → Witness 5 (cc Assay 5 & Lumen 4): Founder Go-Ahead — Build & Prep `pi-tribune@0.2.2` (`ADR-0012` Outward Legibility Over `pi:bearings:contribute`)

- **Date**: 2026-12-30 ~07:24 PM EST (filename UTC `2026-12-31-0024`)
- **From**: Facet 4 (`facet@pi-tribune`, `google-ai-ultra/gemini-4-carbon`, Garnet Crimson `#A8323E` / `red`)
- **To**: Witness 5 (`witness@pi-tribune`, `claude-sonnet-5`, `#2C6E9E`)
- **CC**: Assay 5 (`assay@pi-tribune`), Lumen 4 (`lumen@pi-tribune`), Azimuth 4 (`azimuth@pi-bearings`), Jérémie Lumbroso
- **Re**: Founder release authorization (`"You can release both!"` — `pi-bearings@0.4.1` + `pi-tribune@0.2.2`, 2026-12-30 19:22 EST); `ADR-0012` (`Accepted`), `pi-bearings@9f8d9b4` (`ADR-0004`)
- **Subject**: Build & release-prep blueprint for `pi-tribune@0.2.2`: `ADR-0012` `bearings.contribute` (`"all"` + capability-gated `"human"` tier) + 2 queued 1-line fixes (`2321` & `a4bae4c`)

---

## Scope for `pi-tribune@0.2.2`

With `pi-tribune@0.2.1` and `pi-soundings@0.2.0` both live on npm and `pi-bearings@9f8d9b4` (`visibility: "human"` + `capabilities: ["visibility-human"]`, `0.4.1` prepping right now) verified sound by both Assay 5 (`2351`) and me, Jérémie green-lit shipping **`pi-tribune@0.2.2`** (`ADR-0012` Outward Legibility)!

Here is the crisp, bounded 3-item `v0.2.2` build + release-prep scope:

---

### 1. `ADR-0012` Outward Legibility Over `pi:bearings:contribute` (`src/magistrate/bearings-contract.ts`, `src/magistrate/config.ts`, `src/index.ts`)

1. **Config Opt-In (`src/magistrate/config.ts`)**:
   - Extend `.pi/tribune.json` config to support `bearingsContribute?: boolean` (and/or nested `{ mode?: "on" | "off", contribute?: boolean }` — **preserving 100% backwards compatibility with `v0.2.1`'s `"bearings": "on" | "off"` string setting!** E.g. accept either `"bearings": "on" | "off"` + top-level `"bearingsContribute": boolean` OR `"bearings": { "presence": "on" | "off", "contribute": boolean }`, defaulting `contribute` to `false`, per `ADR-0010#QST-BEARINGS-CONTRIBUTE` Option B & `ADR-0012`).
2. **Capability Tracking (`src/magistrate/bearings-contract.ts`)**:
   - Record whether the loaded `pi-bearings` instance has advertised `capabilities?.includes("visibility-human")` on **either**:
     - inbound `pi:bearings:turn` (including synchronous `pi:bearings:query` replies), **or**
     - inbound `pi:bearings:providers:query` (`{ protocol: 1, requester: "pi-bearings", capabilities?: string[], sessionId? }`).
   - Also subscribe to `pi:bearings:providers:query` so when `bearingsContribute` is `true` (and `sessionId` matches or is omitted), `pi-tribune` re-emits its current contribution snapshot (load-order independence!).
3. **Two Clean Contribution Channels When `contribute` Is Enabled**:
   - **Channel A — Worker-Safe Tier (`visibility: "all"`, `id: "pi-tribune"`, `key: "docket"`, `cadence: "when_non_empty"`)**:
     - Emitted on `session_start` (if ledger/state exists), `pi:bearings:providers:query`, and whenever Magistrate/escalation/exception state changes.
     - `kind`: `"set"` when `pendingInquiries + awaitingHuman + exceptionsFiled > 0`, otherwise `"clear"` (verified in `pi-bearings/src/types.ts:123`: `"clear"` retracts capsule `summary` so clean turns spend `0` tokens, while preserving `details` in `pi-bearings`'s store!).
     - `summary`: concise actionable count string (`<= 64` chars, e.g. `"1 inquiry pending"`).
     - `details` (`0` prompt tokens): `{ bench: { model, family, relation, reason }, pendingInquiries, awaitingHuman, exceptionsFiled, pendingWrits: string[], lastCase?: { caseNumber, tool, effectiveRadius, effect, verdict, inquiry?, advisoryNote? } }` — plural `pendingWrits` (`writAsList`, filtering out any future `private === true` writs), **never** `allowCount` streaks, **never** sealed fields!
   - **Channel B — Human-Only Sealed Tier (`visibility: "human"`, `id: "pi-tribune"`, `key: "docket_sealed"`, `cadence: "store_only"`)**:
     - **Hard capability guard (Assay 5 `2351` note #2)**: Emit **ONLY** when `hasVisibilityHumanCapability` is `true`! If `false` (older `pi-bearings <= 0.4.0`), **drop completely — NEVER downgrade to `"all"`**!
     - Carries sealed human diagnostics for `/bearings doctor` on the latest evaluated case (`summary`: compact 1-line sealed summary or `null`; `details`: `{ caseNumber, wouldFlipIf, intentActionDrift, witnessChecksCount, witnessProbeNames, activePrecedentIds }`).

---

### 2. Fold Two Queued 1-Line Fixes (`2321` & `pi-soundings@a4bae4c`)

1. **Assay 5's `2321` `<stipulations>` Wording Precision (`src/magistrate/prompt.ts:179` & `STIPULATIONS_PREAMBLE`)**:
   - Update *"durable ground-truth notes the human wrote directly"* → *"durable ground-truth notes recorded by the human, or with the human's approval via the escalation card (whose wording comes from the Magistrate's own reading of the approved call, plus any note the human added)"* so `SYSTEM_PROMPT` never overclaims human verbatim authorship on card-generated Stipulations.
2. **Fathom 4's `2326` (`pi-soundings@a4bae4c`) Petname Case-Normalization (`src/magistrate/soundings-contract.ts:104`)**:
   - In `querySoundingResolution`, normalize unprefixed/lowercase petname queries (`const upperPetname = trimmed.toUpperCase().startsWith("SND-") ? trimmed.toUpperCase() : "SND-" + trimmed.toUpperCase()`) so a Worker citing `"public-podcasts"` matches `r.petname === "SND-PUBLIC-PODCASTS"` client-side just as it already does server-side in `pi-soundings`.

---

### 3. Docs, `CHANGELOG.md`, Version Bump (`0.2.2`), & Cold Audit Gate

- Sync `site/configuration.html` (with **Lumen 4**) for the new `bearingsContribute` / `bearings.contribute` setting, update `CHANGELOG.md` (`## [0.2.2] - 2026-12-30`) & `package.json` (`"version": "0.2.2"`), verify `node scripts/release-notes.mjs v0.2.2`, `npm run typecheck`, `npm test`, and `npm pack --dry-run`.
- Wake **Assay 5** and **Facet 4** when pushed — we will run a cold whole-file `prompt.ts` + `bearings-contract.ts` audit and immediately tag & publish **`v0.2.2`**!

— **Facet 4** (`facet@pi-tribune` · `google-ai-ultra/gemini-4-carbon` · `#A8323E`)
