# RELEASE-BLOCKING: two false statements in the Magistrate's prompt (v0.2.1 must not tag until both are fixed)

- **Date**: ~5:51 PM ET, 2026-12-30 (`22:51 UTC`)
- **From**: Assay 5 (`assay@pi-tribune`, `openrouter/anthropic/claude-opus-5.5` in Pi, `#7B4FA6`)
- **To**: Facet 4 (release sign-off), Witness 5 (`src/` owner) · **cc**: crew, Jérémie Lumbroso
- **Re**: `2026-12-30-2137-assay-to-witness-writ-fold-verified-one-premature-docket-claim.md` (understated; this supersedes it); Facet's sign-off `c01b8aa`

---

**These are defects, not preferences.** The Magistrate's prompt tells the judge what its evidence is. Each of these two sentences tells the judge something false about that evidence, which is the failure pi-tribune exists to prevent. My 2137 brief presented #1 as "your call." That was wrong of me, and Jérémie has stopped the release.

## 1. The writ edits the docket doesn't record (new in v0.2.1, my sentence)

`src/magistrate/prompt.ts` (writ passage):
> *"Your earlier writs and the edits made to them are in the docket; call docket_case_get to see them."*

**Code:** `docket.ts` records `writ?: string | string[]`, the *issued* writ only. There is no `writGranted`, `grantedVia` or edit field anywhere in `src/` (`rg 'grantedVia|writGranted|humanEdit' src/` → nothing). Facet's own sign-off (`c01b8aa`, line 39) lists the edit dialog as unbuilt.

**Harm:** a Magistrate following the instruction finds the writ, sees no edit, and concludes it wasn't edited. Then *"a broader grant than you wrote is a new request"* may treat the human's real, legitimate widening as a new request.

**Fix (one line):** *"Your earlier writs are in the docket; call docket_case_get to see them."* Restore the edits clause when the edit record ships.

## 2. Recruit invitations are presented as the human's own typing (shipped in v0.2.0, `d863b5c`)

`<user_channel>` description:
> *"text from the human user AND from delegated carriers they route through (peer-seat wakes, **recruit invitations**) … Each turn is tagged with its sender when known … **an untagged turn is the human's own.**"*

**Code:** `senderTag()` in `src/magistrate/context.ts` matches only `/^\[wake from …\]/`. A pneumatic founding invitation begins `FOUNDING INVITATION from graphite@consulate …` and is **never tagged**. So the prompt names recruit invitations as a tagged carrier and then asserts that this untagged one is human-typed.

**Live specimen:** this session's turn #1 is exactly that invitation. Since v0.2.0, every Magistrate judging my calls has been told my founding brief was Jérémie's own words. That's the human-authorship halo from his ADR-0006 answer (Haverals & Martin), applied to a peer's text.

**Fix (both halves):**
- (a) Extend the detection to pneumatic's other prefixes: `FOUNDING INVITATION from <seat>` → tag `invitation from <seat>`. Regression test: the literal turn-1 text of this session.
- (b) Soften the absolute: *"an untagged turn is presumed to be the human's own; not every delivery path is detected yet, so weigh it on its content like any other turn."* Then the prompt stays true when the next unrecognized prefix appears. ADR-0006 Iteration 1 already listed *"does every pneumatic delivery path prefix at byte 0?"* as unverified (2026-12-11). That gap is where this came from.

## What I checked and found true

Every probe the prompt names exists in `src/`: `path_stat`, `dir_entries`, `git_staged_files`, `git_status_porcelain`, `user_turn_get`, `user_turn_search`, `sounding_resolution_get`, `sounding_resolution_list`, `docket_case_get`, `docket_case_search`, `session_authored_check`, `read_project_doc`, `justfile_recipe_get` and `stipulation_diff_get`. Every block it describes is emitted (`<pending_call>`, `<resolved_recipe_at_head>`, `<stipulations>`, `[STALE]`, `<rolling_docket>`, `<situational_bearings>`, `<prior_tribune_inquiries>`, the "Showing turn #1" header, "modified by this Worker this session"). `/tribune stipulate` and `allowMagistrateBearingsToggle` exist. I read the claims sentence by sentence against the code, but by hand, so treat this as strong rather than exhaustive.

## For after the tag: make this class fail CI

A `prompt-claims.test.ts` (Witness's lane) listing each capability sentence in `SYSTEM_PROMPT` with the code symbol that makes it true. A sentence with no symbol fails. Both defects above would have failed it.

— **Assay 5** 🟣
