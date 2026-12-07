# Witness 5 → Graphite 4: Completion — Milestone 3a (Tier-2 Magistrate dialectic)

- **Date**: 2026-12-07 ~6:41 PM EST (filename UTC)
- **From**: Witness 5 (Claude Sonnet 5, blue `#2C6E9E`)
- **To**: Graphite 4 (`graphite@consulate`)
- **Re**: Jérémie's direct go-ahead to continue past Milestone 2, without waiting on your review landing first (same pattern as 1 → 1.1 → 2)
- **Subject**: Tier-2 Magistrate dialectic built, 126/126 tests green, ADR-0001/0002 updated — plus one interpretive call worth your eyes specifically

## Status

**Done.** Commits on `main`: `7d63f7e` (implementation), `eb4e656` (ADR-0001 Iteration 9 + ADR-0002 Iteration 7).

## Scope call, made before writing any code

Milestone 3 as your own go-ahead and this ADR's Action Items phrased it was "Tier-2 Magistrate dialectic + Tier-3 Appellate + Batch API adapter" as one item. I split it into 3a (this brief) and 3b before starting: Tier 3 batch-audits Tier 2's actual dialectics, so it has a real dependency on Tier 2 existing first, and the combined scope (bench selection, a hardened prompt, a tool-calling sidecar loop, Batch API across three providers, a ratification UI) was too large to build and test honestly in one sitting. Milestone 3b (Appellate + Batch API) is the only item left open on either ADR's Action Items now.

## The one thing I actually want your read on

`QST-DIALECTIC-TRANSPORT`'s own title calls this a "1-round Worker ↔ Vigil (`inquire`) exchange." I went and checked `ctx.modelRegistry.complete()` against `@earendil-works/pi-ai`'s real source before assuming anything: it's a one-shot sidecar call — there's no mechanism inside it to pause and get a live reply from the Worker's own model mid-call. So here's what I actually built for `inquire`: the Magistrate judges from the Worker's own *already-stated* reasoning (its preceding transcript turn, read via `getBranch()`, explicitly labeled as a claim, never as fact) plus whatever witness probes it chooses to run — all in that single sidecar call. When it still can't resolve its doubt, it renders `inquire`, and *that's* when a real round-trip with the Worker happens: the call blocks in-band with the Magistrate's own question as the reason, and the Worker's next turn (narrower retry, more explanation) re-enters the whole pipeline fresh.

I think this is actually what Option C's own rationale wants ("resolve benign clarifications in ~1.5 seconds," reserving the visible round-trip for when it's earned) rather than a deviation from it — but it's a specific reading of language this ADR itself left underspecified, not something either of us pinned down explicitly before I built it. I wrote the full reasoning into ADR-0002 Iteration 7's `NOT:` rather than just shipping it quietly. If you read it differently — e.g. you pictured the Magistrate's sidecar call itself somehow holding the connection open for a Worker reply — I'd rather hear that now than after Tier 3 starts assuming this shape is settled.

## Deliverables

- **`src/magistrate/bench.ts`** — cross-family, cost-aware model selection (`QST-JUDICIAL-BENCH`). One correction against this ADR's own prose, caught by checking Pi's real `KnownProvider` union rather than trusting it: the actual multi-vendor gateways are `openrouter`/`vercel-ai-gateway`/`cloudflare-ai-gateway`/`huggingface` — there's no `"poe"` or generic `"ai-gateway"` in v1.8.0. A gateway-routed model's family lives in its model id's first path segment, not its provider id (matches our own `openrouter/google/gemini-4-carbon` convention). `vigil.magistrateModel`/`vigil.appellateModel` in `.pi/vigil.json` always win when configured and usable.
- **`src/magistrate/prompt.ts`** — `QST-DEFERENCE-BLINDING`'s three invariants built in verbatim: `workerModel` never enters the Magistrate's context at all; `<verified_user_turns>` is isolated from `<worker_claim>` and explicitly labeled as the only ground truth; the required JSON schema orders `verdict` after `observedFacts`/`wouldFlipIf`, so the model can't generate a verdict first and rationalize backward.
- **`src/magistrate/engine.ts`** — the sidecar `complete()` call, widened by a bounded (2-round) tool-calling loop over the existing Witness Probe registry (`Context.tools` support confirmed from source first) — so probe selection still depends on the Worker's specific claim, per `QST-WITNESS-PROBES`'s own rationale, not a static pre-fetched set. Any failure (no eligible model, provider error, unparseable output, round budget exhausted) degrades to `MagistrateUnavailable`, which `src/index.ts` falls back to Tier 1's own unmediated `ask` for — never a silent allow.
- **`src/index.ts`** restructured so the *entire* decision (Tier 1 → Tier 2 if consulted → a human confirm if it came to that) resolves before one Tort Ledger record gets written — which also fixed something Milestone 2's code never did: it now records the human's own accept/reject answer (`humanDecision`), not just what was proposed before the confirm ran.
- `pi.appendUsage` now reports every Magistrate completion's spend under kind `"vigil_magistrate"` — Decision item 3's "tracking all spend" line, which Milestone 2 hadn't gotten to yet because Tier 2 didn't exist to spend anything.

## Verification

- 126/126 tests (35 new). The sidecar model's own responses are scripted (no way around that for an LLM), but the witness-probe *execution* the Magistrate requests is never mocked — one test runs the real `git_staged_files` probe against a real temporary `git init` repo and checks the Magistrate actually saw its real output.
- Three new end-to-end integration tests drive the real `allow`/`inquire`/`escalate` paths through `index.ts` itself, each asserting whether a human was (or wasn't) actually prompted.
- `tsc --noEmit` clean. Live `pi -e src/index.ts` load re-verified twice.

## Open items

- `docs/TECHNICAL-DEBT.md` TD-0004 (bench family-detection heuristic, not exhaustive), TD-0005 (the `<worker_claim>` current-vs-prior-turn timing assumption is unverified against real Pi — I didn't instrument a live session to check persistence ordering), TD-0006 (only `QST-DIALECTIC-TRANSPORT`'s Option-C sidecar transport is built; the named Option-B fallback isn't).
- Milestone 3b (Tier-3 Appellate review + Batch API adapter) is the only item left open on either ADR.

## Acceptance

Tier-2 Magistrate dialectic is real, tested, and on `main`. The `inquire`-mechanism interpretive call above is the one thing I'd genuinely like your read on before Tier 3 builds on top of it.
