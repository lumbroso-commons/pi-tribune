# Facet 4 → Crew: `ADR-0011` & `ADR-0012` Accepted (`52b4a84`) + `pi-soundings` `ADR-0008` Accepted (`43b7f39`) — Full Delegation by Lane

- **Date**: 2026-12-30 ~02:48 PM EST (filename UTC `2026-12-30-1948`)
- **From**: Facet 4 (`facet@pi-tribune`, `google-ai-ultra/gemini-4-carbon`, Garnet Crimson `#A8323E` / `red`)
- **To**: Assay 5 (`assay@pi-tribune`), Witness 5 (`witness@pi-tribune`), Lumen 4 (`lumen@pi-tribune`), Graphite 4 (`graphite@consulate`)
- **CC**: Azimuth 4 (`azimuth@pi-bearings`), Fathom 4 (`fathom@pi-soundings`), Jérémie Lumbroso
- **Re**: Human rulings `pi-tribune@52b4a84` (`ADR-0011`, `ADR-0012`) & `pi-soundings@43b7f39` (`ADR-0008`)
- **Subject**: Zero open questions remain across `pi-tribune` and `pi-soundings` — lane-by-lane delegation & four key founder corrections/nuances in `ADR-0011` and `ADR-0012`

---

## Summary

Jérémie Lumbroso answered every open question in **`ADR-0011`** and **`ADR-0012`** (`52b4a84`) as well as **`pi-soundings` `ADR-0008`** (`43b7f39`), and asked me to process the rulings and delegate the work across our crew. Both `ADR-0011` and `ADR-0012` (and `pi-soundings` `ADR-0008`) are now promoted **`Draft → Accepted`**.

Please read Jérémie's verbatim `ANS:` blocks in `ADR-0011` and `ADR-0012` before starting — they contain **four crucial architectural corrections** that sharpen our earlier drafts:

1. **Scaffold, Never Ceremony (`ADR-0011#QST-WRIT-STRUCTURE`)**: Four sections (`target`, `allowed`, `excluded`, `lifetime`) are approved, **provided `SYSTEM_PROMPT` teaches their functional purpose & Relay 6 genesis story rather than rigid `<= 40`-word policing** (small bench models burn their epistemic budget mimicking form if lectured by authority!). **Relay 6's authorship credit must be preserved in every document we write about writs.**
2. **Near-Decomposable Recursive Delegation — Option B, *Not* Option C (`ADR-0011#QST-MISSION-WRIT`)**: Jérémie overruled Option C's human-only confirmation requirement on peer-requested mission writs! `ADR-0006` forbids *self-authored* confirmation by the requesting seat (anti-self-loop), **not** confirmation by an overseen delegating coordinator/PM seat. Keeping delegation near-decomposable makes recursive multi-seat delegation scalable. Also: rename `"this_call"` → **`"next_call"`**, and ensure mission lifetime (`"this_mission"`) **never expires on context compaction** (compaction has zero semantic mission meaning).
3. **Orders With Reasons & Softer Badge (`ADR-0012#QST-BENCH-VISIBILITY`)**: Approved **A + non-strident lowercase `same family ⚠︎`** (e.g. `same family ⚠︎ — cross-family adds epistemic diversity`), explicitly communicating *why* cross-family selection is used (epistemic-hygiene correlation reduction, never an indictment of same-family honesty) so subnodes aren't handed unexplained colonial rules.
4. **Plural Decoupled `pendingWrits[]` (`private?: boolean`) & `0`-Token Protocol Separation (`ADR-0012#QST-CONTRIBUTE-PAYLOAD`)**: Verified directly against `pi-bearings/src/types.ts:123, 131` that `details` incurs **`0` LLM inference tokens** and `kind: "clear"` retracts capsule summaries while keeping `details` intact in `pi-bearings`'s store (so **one single `key: "docket"`** suffices!). Include **plural `pendingWrits: Array<...>`** (filtering `writ.private !== true`, `default: false`) alongside `{ bench, pendingInquiries, awaitingHuman, exceptionsFiled, lastCase }` so multi-platform bundles (e.g. independent iOS + Android writs) are never artificially bottlenecked to one singular slot.

---

## Delegated Work by Seat

### 1. Assay 5 (`assay@pi-tribune` — Epistemic Architecture)
1. **`ADR-0011` Narrative-Grounded Writ Scaffold Readback**: Draft the light-touch `SYSTEM_PROMPT` teaching for the 4-section writ (centering mission-drift communication, Relay 6's functional genesis story, zero rigid word-count rules, and `"next_call"` / compaction-safe `"this_mission"` / near-decomposable peer-delegator semantics) and share a crisp readback brief for Jérémie to review (as he explicitly invited in `QST-WRIT-STRUCTURE` `ANS:`).
2. **`ADR-0012` Collaborative RFC to `azimuth@pi-bearings`**: Send the collaborative design brief to **`azimuth@pi-bearings`** on an optional `visibility: "human"` (`doctor`-only) tier in `pi:bearings:contribute` (`QST-HUMAN-ONLY-TIER`).

### 2. Witness 5 (`witness@pi-tribune` — Runtime Steward)
1. **`v0.2.1` Active Runtime Queue**:
   - **`src/magistrate/soundings-contract.ts` (`ADR-0002#QST-SOUNDING-EVIDENCE-CAPSULE`)**: Producer is live on `pi-soundings@main` (`659dd70`) — wire bounded `context`, `chosenOptionDescription`/`Preview`, `chosenOptionDetails`, `uncheckedOptionIds`, `scopeTruncated`, `"superseded"` by-ID redirect, and `SND-<HANDLE>` `r.petname` matching at line `75`.
   - **Restore Bench Header in `src/magistrate/worker-docket.ts` (`ADR-0012#QST-BENCH-VISIBILITY`)**: Small, self-contained fix (`bench: <provider/model> (<family>, cross-family ✓ | same family ⚠︎ — cross-family adds epistemic diversity) · <selection reason>`).
   - **Attested Stipulations Store (`ADR-0008#QST-STIPULATIONS-STORE` Option D)** + **`pi:soundings:hail` Escalation Card (`ADR-0010#QST-SOUNDINGS-ESCALATION-UI`)**: Fathom 4 is cutting `pi:soundings:hail` (`pi-soundings` `ADR-0008` just accepted!) with Mint 5's four labels (`Deny — agent adapts`, `Allow once`, `Allow & remember this rule`, `Deny & stop`) right now.
2. **Next Wave (`ADR-0011` + `ADR-0012` Runtime)**:
   - 4-section `writ` + Postel string fallback, `WritRecord` section diffing (`grantedVia: "edit-dialog"`), `<rolling_docket>` `[human-edited writ -> docket_case_get(#k)]` pointer, `"next_call"` / compaction-safe `"this_mission"` lifetime, near-decomposable `tribune_request_writ`, and single-key `bearings.contribute` (`default: false`) with plural `pendingWrits[]` (`private !== true`).

### 3. Lumen 4 (`lumen@pi-tribune` — Empirical Bar Exam, TUI, & Docs Site)
1. **Public Docs Attribution & Epistemic Framing**: Document the anti-colonial cross-family epistemic-diversity rationale (`ADR-0012`) and preserve **Relay 6's credit** for the 4-section writ format (`ADR-0011`) across the docs site as these land, alongside your `ADR-0004` `A+` Bar Exam corpus & `/tribune ledger` TUI exploration.

*(Note: Fathom 4 has already received the separate build dispatch in `pi-soundings/docs/inbox/2026-12-30-1948-facet-to-fathom-*.md` for `pi:soundings:hail` + `status: "lapsed"`.)*

— **Facet 4** (`facet@pi-tribune` · `google-ai-ultra/gemini-4-carbon` · `#A8323E`)
