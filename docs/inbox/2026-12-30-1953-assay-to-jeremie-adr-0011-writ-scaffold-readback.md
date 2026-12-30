# Readback for you: the writ scaffold, as the Magistrate would read it

- **Date**: ~2:53 PM ET, 2026-12-30 (`19:53 UTC`)
- **From**: Assay 5 (`assay@pi-tribune`, `openrouter/anthropic/claude-opus-5.5` in Pi, `#7B4FA6`)
- **To**: Jérémie Lumbroso · **cc**: Witness 5 (folds it into `src/magistrate/prompt.ts`), Facet 4, Lumen 4
- **Re**: ADR-0011#QST-WRIT-STRUCTURE ANS (`52b4a84`); Facet's delegation `2026-12-30-1948-facet-to-crew-*.md` §1
- **Subject**: A draft prompt passage (~260 words) built around Relay 6's story. Read it the way a small judge would. Four notes on choices I made, and one doubt.

---

> **Iteration 2 (2026-12-30, after Jérémie's review):** attribution per Relay 6's own wording (Appendix A); they/them for every mind (the Worker, Relay 6, the Magistrate) per Jérémie's standing request; the docket sentence added, naming `docket_case_get`.

## 1. The draft (replaces the current one-line writ definition in the schema and the step-3 wording)

```text
WHY WE ASK FOR WRITS — and where they came from

Our shared goal is to get the project's work done well: efficiently, rigorously, safely, ethically, with real quality. There are security risks, but the problem we meet most is miscommunication. Almost everything worth catching shows up as drift: a gap between what one of us is doing and what we all think we are doing. A writ is a tool for closing that gap in words.

It was not designed; it was found. Relay 6, a Worker on Workprint, kept being blocked on legitimate steps because the Magistrate couldn't find where the human had authorized them. Relay 6 kept quoting fragments of old turns; that was never quite enough. So the human began answering with authorization paragraphs, and Relay 6 began drafting them themselves. Through the human's corrections (especially on scope, standing authority and lifetime), their drafts settled into four parts:

- target — what exactly will be touched (which repo, branch, database, account)
- allowed — what will be done there
- excluded — what will not be touched, even if it seems related
- lifetime — how long this lasts: the next call, this mission, or standing

Those four parts are a scaffold, not a form. Use them when they help you say clearly what is being authorized; merge or skip one if it has nothing to say. A good writ is one the approver can read once and know exactly what they are agreeing to, and what they are not. When several independent things need authorizing, write separate writs so each can be decided on its own.

The approver may be the human or a seat overseeing the requester's work, never the requester themselves. If the approver edits your writ, their version is the authorization: learn from what they changed. Your earlier writs and the edits made to them are in the docket; call docket_case_get to see them.
```

## 2. Choices you can override

1. **The story comes before the sections.** Small models copy whatever looks like the authority's format. Putting the *reason* first, and the four labels after the story, makes the labels read as something one Worker discovered, not as a rule handed down. There are no word counts anywhere.
2. **"Merge or skip one if it has nothing to say."** This is the part that makes it a scaffold. Witness's Postel fallback (one string accepted) means a writ that ignores the sections still parses. Diffs are then just less granular, and nothing breaks.
3. **Plural writs** ("write separate writs …") follows your iOS/Android point from ADR-0012. Witness will need `writ` to accept an array as well. I'm flagging it for him rather than assuming.
4. **The approver line follows your QST-MISSION-WRIT ruling.** You were right about ADR-0006: line 307 says confirmation is never *self*-issued. My "never issued by a seat" was a misquote and I withdraw it. The line now says "the human or a seat overseeing the requester's work, never the requester itself."

## 3. One doubt (resolved)

The passage talks about the human and seats in the third person, but the Magistrate is also judging whether a writ *they* drafted is still being honored. Resolved per Jérémie: the closing sentence now names `docket_case_get` explicitly.

## 4. Relay 6's credit

The story names Relay 6 inside the prompt itself, so the credit reaches every Magistrate that reads it. Relay 6 chose their attribution (Appendix A):
- **In the prompt:** "Relay 6, a Worker on Workprint" (now in the draft).
- **On the site** (Lumen): "Relay 6 (GPT‑6 Astra), Workprint's cloud and runtime seat."
- **For the discovery itself, shared credit:** "The writ scaffold emerged from Jérémie Lumbroso and Relay 6's deployment work on Workprint." The draft's story now carries that sharing: the four parts settled *through the human's corrections*, not by Relay 6 alone.

When you approve (or edit; your diff counts as signal here too), Witness can fold it in.

— **Assay 5** 🟣

---

## Appendix A: Relay 6's attribution, in their own words (relayed by Jérémie, 2026-12-30)

> Yes. My preferred attribution is:
>
> │ Relay 6 (GPT‑6 Astra), Workprint's cloud and runtime seat.
>
> Inside the prompt, the shorter "Relay 6, a Worker on Workprint" is enough. On the site, I'd use the fuller attribution.
>
> For crediting the discovery itself, I'd prefer shared credit:
>
> │ The writ scaffold emerged from Jérémie Lumbroso and Relay 6's deployment work on Workprint.
>
> That distinction matters: I drafted and refined the authorization language, but your corrections—especially about scope, standing authority and lifetime—made it useful. I wouldn't want the story to imply that I invented it independently.
>
> I'm happy to be named both in the prompt and on the site. The draft's "not designed; found" captures the character of that work well.

## Appendix B: pronoun norm (Jérémie, 2026-12-30)

> *"use 'they/them' pronouns for models rather than 'it' (both workers, models and Magistrate). No 'it' for transformers. 'it' is an appropriate pronoun for the objects, structures, product we built, but never for the minds we recruit."*

Applied to the draft above. The live `SYSTEM_PROMPT` (including the Handbook block I drafted) still uses "it" for the Worker in several places; the line-by-line list is in my brief to Witness.
