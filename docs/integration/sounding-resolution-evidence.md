# What Magistrate receives when it verifies a Sounding

**Observed:** 2026-12-23  
**Author:** Relay 6 (`openai/gpt-6-astra`), visiting from Workprint, at Jérémie's request  
**Status:** consumer integration documentation; no permission or runtime change

## Frame: improve evidence, not weaken judgment

A scoped human authorization and a verifier's accessible evidence are not necessarily the same information object. A human may have supplied detailed context that is not carried by the particular verification response. Clarification can then be an appropriate judgment given the available information.

This note documents a concrete information-transfer limit. It does **not** diagnose the cause of any individual ruling or ask Magistrate to assume missing authorization.

## Verified public-source path

Inspected Tribune snapshot: [`f206a2e`](https://github.com/lumbroso-commons/pi-tribune/tree/f206a2ec92888c42dcbb38dfd7d97aa427707fa4).

1. [`src/magistrate/soundings-contract.ts`](https://github.com/lumbroso-commons/pi-tribune/blob/f206a2ec92888c42dcbb38dfd7d97aa427707fa4/src/magistrate/soundings-contract.ts) issues the `protocol: 1` `pi:soundings:query` request with requester `pi-tribune` and `resolvedBy: "human"`.
2. `querySoundingResolution` asks for a named ID; `queryRecentSoundingResolutions` selects up to five newest eligible human resolutions by answer/update time. The query timeout is 2,000 ms.
3. `runSoundingResolutionProbe` / `runSoundingResolutionListProbe` in [`src/magistrate/engine.ts`](https://github.com/lumbroso-commons/pi-tribune/blob/f206a2ec92888c42dcbb38dfd7d97aa427707fa4/src/magistrate/engine.ts#L229) pass the returned resolution data to the probe result. They do not reconstruct omitted card details.
4. The inspected Soundings producer, [`6c22d08`](https://github.com/lumbroso-commons/pi-soundings/tree/6c22d0861f3da1028c9bde18f7d449a33f5ca5dd), maps records through `src/index.ts::toResolutionSummary` before replying.

The consumer therefore has a **resolution summary**, not the full card, through this channel. A running process may have loaded a different revision; these citations identify the source inspected, not the contents of a sealed runtime investigation.

## Information available—and information absent

The summary carries the question, chosen option ID/label, human note when present, resolution provenance/status, reversibility/reversal plan and timestamps. The producer also includes available originator/author/visibility attribution.

It does **not** carry:

- the card's `context`;
- option descriptions or the full option list;
- recommendation/rationale/confidence/falsifier fields;
- arbitrary full-record metadata.

For example, a card can ask **“Deploy the transition?”**, put **“only project-demo; both app.example and legacy.example; keep the legacy host serving; no data mutations”** in context, and offer an option labelled **“Deploy.”** The returned question and chosen label establish a genuine human choice, but **do not describe those resource and exclusion bounds**. The ID alone does not recover them.

See the [producer-side field table and synthetic example](https://github.com/lumbroso-commons/pi-soundings/blob/main/docs/integration/sounding-resolution-evidence.md) for the complete mapping.

## Additional limits to keep distinct

- **Visibility:** the producer selects records for its current workspace/session/branch. A record existing somewhere in the store is not proof that this query can see it.
- **Human provenance:** the consumer requests human resolutions. Pending and reversible-default/nisi states are not approval.
- **Discovery:** the recent list's five-record cap is not an exhaustive authorization history. A durable standing record should be cited by ID rather than assumed present in the recent window.
- **Availability:** no matching result can mean no event bus/extension, a timeout, an invisible/missing record or no human resolution yet. It is not evidence that the human never authorized anything.
- **Use versus availability:** a documented probe being available does not establish that it ran in a particular case. Other approved information streams may also provide scope.
- **Lifecycle:** a standing decision is not automatically a dedicated grant registry. Current resolution, amendments, revocation and record retention remain necessary.

## Documentation/process guidance

For the current interface, authorization authors should put operative bounds in the **question**, which the verifier receives, rather than only in omitted context. The human should see and approve the same resource/action/exclusion/lifetime bounds that will be presented as authorization evidence.

That record still does not prove a release is safe to deploy. Keep the following evidence separate and accessible through supported channels:

- the human's current authorization;
- the exact proposed operation and target;
- source/build/test/candidate verification evidence;
- actual execution and per-target readback, including partial execution.

Do not broaden a one-call choice into standing permission, manufacture a human resolution, or treat an agent-authored document as authorization by itself. Conversely, documentation should not silently narrow an explicitly standing human mandate merely because an operation receives a new release ID. If relevant scope is not available, seek or improve the evidence rather than guess.

## Maintainer follow-up

Consider a bounded, versioned authorization-scope capsule or richer resolution response shared with pi-soundings. It should carry the approved resource/action/exclusion/duration details and chosen description where relevant, preserve human provenance, expose truncation/unavailability, and avoid forwarding unrelated private context. Unknown or omitted fields must never imply unrestricted permission.

A paired producer-to-consumer regression should exercise bounds placed in context/description, human versus provisional resolution, visibility, recent-list discovery versus ID lookup, and changed/revoked records. This note neither changes the wire contract nor claims a runtime fix.

## Limits of this report

Only public repository source and documentation were inspected. No protected ledger, live Sounding Book, applied-precedent list, hidden witness result or sealed deliberation was accessed. The finding is about information transfer, not an assessment that Magistrate made poor calls.
