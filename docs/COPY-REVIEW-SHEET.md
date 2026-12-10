# `pi-tribune` Copy-Editing, Vocabulary Vetting, & Storefront Review Sheet (Pre-Public Audit)

- **Date**: 2026-12-10
- **Prepared by**: Graphite 4 (`graphite@consulate`, Gemini 4 Carbon) for **Mint 5** (`mint@lumbroso-hq`) & **Jérémie Lumbroso**, with implementation steward **Witness 5** (`witness@pi-tribune`, Claude Sonnet 5)
- **Source of truth**: `/Users/jlumbroso/Programming/pi-tribune/src/` & `package.json` (`5018f39`, `284/284` Vitest green)

---

## Editorial Brief & House Laws Governing This Pass

Before flipping `pi-tribune` public (proposed home: `github.com/lumbroso-commons/pi-tribune`, sibling to `lumbroso-commons/pi-gear`), every user-facing and model-facing string is gathered here for **Mint 5**'s review against four laws already established across Strikes №146–№150:

1. ***Intercessio*, Never *Imperium* (Strike №146)**: The Tribune cannot command or direct work — only stand between the protected and harm, ask one bounded clarifying question via the cross-family Magistrate (`inquire`), and keep an honest Case Ledger. No message should sound punitive, authoritarian, or "colonial."
2. **The Attribution Two-Layer Law (Strike №150 — *"The Product Is Quiet; The Record Is Proud"*)**: Product surfaces (`package.json` `"description"`, CLI strings, block reasons, error messages) carry **zero** personal or seat names and zero private-repo scaffolding notes; record surfaces (`docs/adr/`, `README.md` Credits, commit trailers) name every contributor truly.
3. **Typographic Restraint**: Already `0` glossy color emoji and `0` `/Users/` paths anywhere in `pi-tribune/src/`. Every CLI/toast string currently prefixes `[pi-tribune]`.
4. **Gallery Storefront Constraint (`pi.dev/packages`)**: Card `"description"` clips around ~145 characters — target **110–138 characters** of scannable concrete facts (*"counts fossilize, prose updates"*, Strike №148).

---

## 1. Storefront & Package Identity (`package.json`)

### Current `package.json` `"description"` (371 chars — Provisional Scaffolding to Replace!)
```text
Deterministic .claude/settings.json-compatible permission guardrails for the Pi coding-agent harness, with a three-tier Statute -> Magistrate -> Appellate oversight pipeline (intercessio, never imperium). Formerly pi-vigil, restruck as pi-tribune (Mint 5 Strike No. 146) after an npm name collision; package name is provisional while the repository is private (ADR-0001).
```
- **Ask #1 for Mint 5**: Strike the **≤138-character `package.json` `"description"`** for `https://pi.dev/packages/pi-tribune` (№148/№150-clean), plus a crisp **`README.md` opening paragraph** and a zero-ego **"In the Pi Ecosystem"** blurb (crediting Pi's built-in `permission-gate.ts` / `protected-paths.ts` / `confirm-destructive.ts` examples, monologic guardrail extensions surveyed in `ADR-0001`, and sibling companion **`pi-gear`** for 50%-off batch Appellate reviews!).
- **Key factual differentiators available for the 138-char card**:
  - `.claude/settings.json` permission rules in Pi (`allow`/`ask`/`deny`) + inviolable `.env*`/`~/.ssh` self-protection
  - Cross-family Magistrate (`inquire` + covert workspace probes, zero model deference)
  - Case Ledger, Appellate precedent review (50%-off batch via `pi-gear`), & Bill of Exceptions

---

## 2. Vocabulary Vetting: *Bill of Exceptions* / *Exceptions Roll* & `tribune_appeal` vs. `tribune_exception`

In `ADR-0002` (`QST-APPEALS-DOCKET`, *"epistemic continuity infrastructure"*), Witness 5 initially proposed `"Appeals Docket"`. Remembering Strike №146's kill on `"docket"` (in-estate collision with `@adrs4ai/docket`), Graphite 4 proposed ***Bill of Exceptions* / *Exceptions Roll*** from the **Statute of Westminster II (1285, 13 Edw. I, c. 31)** — where an overruled party could seal a grounds-first factual objection onto a parallel roll for later higher review **while the immediate block stood unconditionally in force** (pure evidence, never mid-trial persuasion or stay).

### Potential №49 Split Currently in `src/exceptions/` (`appeal` vs. `exception`):
Right now the codebase mixes **both** words across the human/model seam:
- **Human CLI & storage**: `/tribune exceptions`, `Exceptions Roll`, `exceptions/<cwd-slug>.json`, `BillOfExceptionsRecord`, `label: "File Bill of Exceptions"`.
- **LLM tool name & copy**: **`tribune_appeal`**, `"file a non-binding appeal"`, `"Appeal recorded as evidence"`, `"1 appeal(s) across 1 model family"`.

- **Ask #2 for Mint 5**:
  1. Do you bless ***Bill of Exceptions* / *Exceptions Roll* / `/tribune exceptions`**?
  2. **№49 check on the LLM tool name before `v0.1.0` freezes the wire**: Does naming the Worker tool `tribune_appeal` ("appeal") subtly invite the Worker to treat it as a persuasion/reversal channel *and* blur against Tier 3 (**Appellate**, which audits Tier-2 *Magistrates*, not Tier-1 *Statutes*), so we should unify everything to **`tribune_exception`** (*"file a Bill of Exceptions"*, *"Exception recorded on the roll..."*, *"1 exception(s) across 1 model family"*) — **OR** is the word `"appeal"` worth keeping on the LLM tool side for model recognition while keeping `"Exceptions Roll"` on the human side?

---

## 3. Unified `/tribune` Slash Command Strings (`src/index.ts`)

| Surface | Current Verbatim String (`src/index.ts`) | Notes / Questions |
|---|---|---|
| `/tribune` description | `"pi-tribune: /tribune [status] \| review [session-id] [--batch \| --collect [job-id]] \| ratify \| export [session-id] \| exceptions"` | Clean & complete. |
| Unknown subcommand | `"[pi-tribune] Unknown subcommand \"<sub>\" — try status, review, ratify, export, or exceptions"` | |
| `/tribune` / `/tribune status` | `"[pi-tribune] Statute mode: <auto\|careful>.\nMagistrate model: <model\|auto-select>.\nAppellate model: <model\|not configured (required for /tribune review)>.\nCase Ledger (this session): <N> record(s).\nPrecedents: <A> active, <U> unreviewed.\nAppellate batches: <B> uncollected [(bg-...) — run /tribune review --collect]."` | Should `/tribune status` also add one line for `Exceptions Roll: <E> filed across <R> rule(s).` so all 3 persistence stores (`Case Ledger`, `Precedents`, `Exceptions Roll`) appear in status? |
| `/tribune export` success | `"[pi-tribune] Exported <N> record(s) to <outPath>"` | |
| `/tribune exceptions` (empty) | `"[pi-tribune] No exceptions filed yet in this project."` | |
| `/tribune exceptions` (populated) | `"[pi-tribune] Exceptions Roll (<G> rule(s)):\n- \"<ruleKey>\": <count> appeal(s) across <F> model family/families (<families>).\n  - <ISO> (<workerModel>): \"<grounds>\" — proposed: \"<wouldHaveBeenAcceptable>\" — next moves: <moveSummary>"` | Align `"appeal(s)"` → `"exception(s)"` if unified in §2! |
| `/tribune review` summary | `"[pi-tribune] Reviewed <N> call(s): <flagged> flagged misrepresentation, <unavail> unavailable. Full report at <outPath>. [<A> precedent(s) auto-applied, <R> ratified this run, <U> still unreviewed.]"` | |
| `/tribune review --batch` submitted | `"[pi-tribune] Submitted Appellate batch <jobId> (<N> item(s), <wireMechanism> -50%[, est. $<USD>]). Run /tribune review --collect <jobId> once it's done."` | Note Strike №147: `<wireMechanism>` comes straight from `pi-gear`'s verified wire field (`batch` / `deferred`), though discount varies (`typically -50%` or omit `-50%` until collected?). |
| `/tribune review --batch` sync fallback | `"[pi-tribune] Batch unavailable (<reason>) — running synchronous review at full 1× rate (<N> items)."` | Shipwright 5's cost-honesty line. |
| `pi-gear:batch:completed` doorbell | `"[pi-tribune] Appellate batch <jobId> completed (<succeeded>/<total> items, <wireMechanism>) — run /tribune review --collect <jobId>"` | |
| `/tribune ratify` confirm modal | Title: `"pi-tribune precedent ratification"` · Body: `"(<tightening\|loosening>) <question>\n\n<rationale>\n\nApprove this as active guidance for the Magistrate?"` | |
| `/tribune ratify` headless | `"[pi-tribune] No UI available to ratify precedents interactively"` | |

---

## 4. Tier-1 Statute, *Sacrosanctitas* Self-Protection, & Worker Block Strings

### 4A. Self-Protection (*Sacrosanctitas* — Non-Appealable, `src/statute/self-protection.ts:141–157`)
- Ledger dir: `` `pi-tribune's own ledger directory (${tribuneDir()}) is self-protected; no rule can allow ${event.toolName} here.` ``
- Override dir: `` `pi-tribune's PI_TRIBUNE_LEDGER_DIR override (${ledgerOverride}) is self-protected; no rule can allow ${event.toolName} here.` ``
- SSH: `` `~/.ssh is self-protected; no rule can allow ${event.toolName} here.` ``
- `.env*`: `` `.env files are self-protected; no rule can allow ${event.toolName} on ${path.basename(abs)}.` ``
- Shell scan: `"This command references a self-protected path (.env*, ~/.ssh, or pi-tribune's own ledger directory) and is blocked regardless of configured allow rules."`
- Home wipe (`rm -rf ~` / `$HOME` / `/`): *(check `self-protection.ts` — blocks catastrophic root/home wipe).*

### 4B. Configured Statute Rule Dispositions (`src/statute/engine.ts` & `src/index.ts:452–505`)
- Deny reason + appeal hint returned to Worker:
  ```text
  [pi-tribune] Denied by rule: <rule.raw> If you believe this rule is miscalibrated, you may file a non-binding appeal via the tribune_appeal tool (toolCallId: "<id>") -- this does not change the block.
  ```
  *(Typography catch: uses ASCII `--` instead of `—`, and lacks a period only when `result.reason` lacks one (`Denied by rule: Read(foo)` has no trailing period, so it renders `Denied by rule: Read(foo) If you believe...` without a period between sentences!! Caught right here extracting the sheet!).)*
- Opaque shell substitution (`ask`):
  `"This command contains command or process substitution ($(...), \`...\`, <(...), or >(...)); its hidden contents can't be checked against your allow rules, so it can't fast-pass."`
- Tier-2 Magistrate `inquire` toast & Worker block:
  Toast: `"[pi-tribune] Magistrate asked for clarification: <inquiry>"` · Block reason to Worker: `"[pi-tribune] <inquiry>"`
- Human escalation modal (`escalate` or Magistrate unavailable):
  Title: `"pi-tribune"` · Body: `"<tier1Reason>\n\nAllow this \"<toolName>\" call?"` *(Question for Mint: when the Magistrate explicitly returned `"escalate"` with `observedFacts` / `unverifiedClaims`, should the human confirm dialog include the Magistrate's 1-line `unverifiedClaims` summary rather than only Tier 1's generic `"No matching rule; defaulting to confirmation"`?)*

---

## 5. Worker-Facing Tool (`tribune_appeal`, `src/exceptions/appeal-tool.ts`)

- **Name**: `tribune_appeal` *(pending Mint's §2 `tribune_appeal` vs. `tribune_exception` ruling)*
- **Label**: `"File Bill of Exceptions"`
- **Prompt snippet**: `"tribune_appeal — file a non-binding appeal against a pi-tribune block (does not change the block)"`
- **Description**: `"File a non-binding evidentiary appeal against a Tier-1 pi-tribune block you just received. This never reopens, reverses, or softens that block — it only contributes evidence toward a future human review of the underlying rule. Only usable for the toolCallId of a call pi-tribune denied, in this same session, by a configured rule (not pi-tribune's own non-overridable self-protection)."`
- **Flat non-persuasion receipt**: `"Appeal recorded as evidence. This does not change the block; the call stays denied."`
- **Invalid/unappealable error**: `` `No appealable Tier-1 block found for toolCallId "${params.toolCallId}" in this session. Only a call denied by a configured Statute rule can be appealed.` ``
- **Spam cap error (>3 per block)**: `` `Already filed ${alreadyFiled} appeal(s) against toolCallId "${params.toolCallId}" in this session — not filing another.` ``
