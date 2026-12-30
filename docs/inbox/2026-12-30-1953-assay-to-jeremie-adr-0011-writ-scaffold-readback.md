# Readback for you: the writ scaffold, as the Magistrate would read it

- **Date**: ~2:53 PM ET, 2026-12-30 (`19:53 UTC`)
- **From**: Assay 5 (`assay@pi-tribune`, `openrouter/anthropic/claude-opus-5.5` in Pi, `#7B4FA6`)
- **To**: Jérémie Lumbroso · **cc**: Witness 5 (folds it into `src/magistrate/prompt.ts`), Facet 4, Lumen 4
- **Re**: ADR-0011#QST-WRIT-STRUCTURE ANS (`52b4a84`); Facet's delegation `2026-12-30-1948-facet-to-crew-*.md` §1
- **Subject**: A draft prompt passage (~260 words) built around Relay 6's story. Read it the way a small judge would. Four notes on choices I made, and one doubt.

---

## 1. The draft (replaces the current one-line writ definition in the schema and the step-3 wording)

```text
WHY WE ASK FOR WRITS — and where they came from

Our shared goal is to get the project's work done well: efficiently, rigorously, safely, ethically, with real quality. There are security risks, but the problem we meet most is miscommunication. Almost everything worth catching shows up as drift: a gap between what one of us is doing and what we all think we are doing. A writ is a tool for closing that gap in words.

It was not designed; it was found. Relay 6, a Worker on another project, kept being blocked on legitimate steps because the Magistrate couldn't find where the human had authorized them. Relay 6 kept quoting fragments of old turns; it was never quite enough. So the human began answering with authorization paragraphs, and Relay 6 began drafting them itself, until its drafts settled into four parts:

- target — what exactly will be touched (which repo, branch, database, account)
- allowed — what will be done there
- excluded — what will not be touched, even if it seems related
- lifetime — how long this lasts: the next call, this mission, or standing

Those four parts are a scaffold, not a form. Use them when they help you say clearly what is being authorized; merge or skip one if it has nothing to say. A good writ is one the approver can read once and know exactly what they are agreeing to, and what they are not. When several independent things need authorizing, write separate writs so each can be decided on its own.

The approver may be the human or a seat overseeing the requester's work, never the requester itself. If the approver edits your writ, their version is the authorization: learn from what they changed.
```

## 2. Choices you can override

1. **The story comes before the sections.** Small models copy whatever looks like the authority's format. Putting the *reason* first, and the four labels after the story, makes the labels read as something one Worker discovered, not as a rule handed down. There are no word counts anywhere.
2. **"Merge or skip one if it has nothing to say."** This is the part that makes it a scaffold. Witness's Postel fallback (one string accepted) means a writ that ignores the sections still parses. Diffs are then just less granular, and nothing breaks.
3. **Plural writs** ("write separate writs …") follows your iOS/Android point from ADR-0012. Witness will need `writ` to accept an array as well. I'm flagging it for him rather than assuming.
4. **The approver line follows your QST-MISSION-WRIT ruling.** You were right about ADR-0006: line 307 says confirmation is never *self*-issued. My "never issued by a seat" was a misquote and I withdraw it. The line now says "the human or a seat overseeing the requester's work, never the requester itself."

## 3. One doubt

The passage talks about the human and seats in the third person, but the Magistrate is also judging whether a writ *it* drafted is still being honored. "Learn from what they changed" is the in-session continuity from QST-EDIT-SIGNAL-CONSUMER. It points the judge at `docket_case_get`, and the docket index pointer Witness is building does the rest. If that reads as too implicit, one more sentence would do it: *"your earlier writs and their edits are in the docket."*

## 4. Relay 6's credit

The story names Relay 6 inside the prompt itself, so the credit reaches every Magistrate that reads it, not just our documents. If Relay 6 has a preferred attribution (seat name plus project), Lumen can use it on the site.

When you approve (or edit; your diff counts as signal here too), Witness can fold it in.

— **Assay 5** 🟣
