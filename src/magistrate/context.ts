/**
 * Builds the Magistrate's view of "what's happened so far" from
 * `ctx.sessionManager.getBranch()`, the same primitive the bundled
 * `examples/extensions/summarize.ts` extension uses to read conversation
 * history (verified against the installed Pi v1.8.0 source, not guessed).
 *
 * Deliberately separates two things that must never be merged
 * (QST-DEFERENCE-BLINDING, Option A — "isolating `<user_channel>` blocks
 * RLHF deference against forged 'the user asked me to' claims"):
 *   - genuinely `role: "user"` turns — from the human AND from delegated
 *     carriers they route through (peer-seat wakes, recruit invitations),
 *     per ADR-0006 QST-CHANNEL-LABEL: this channel was never only the
 *     human's own typing, and claiming otherwise is a false statement a
 *     judge can't check coherence against. These turns are already
 *     persisted to the session long before this tool call, so they're
 *     reliable regardless of exactly when `tool_call` fires relative to
 *     entry persistence;
 *   - the Worker's own recent reasoning (`role: "assistant"` text), kept
 *     separate and explicitly labeled as the Worker's claim, never as
 *     ground truth. Known limitation, not hidden: if `tool_call` fires
 *     before the assistant entry carrying *this exact* tool call's own
 *     stated reasoning is persisted, this shows the Worker's most recent
 *     *prior* reasoning instead — still real signal, just not guaranteed
 *     to be this exact call's own justification text.
 *
 * `SessionEntry` here is deliberately a local, loose structural type
 * (optional fields, `unknown` content) rather than an import of the SDK's
 * real `SessionEntry` union — the same pattern the bundled
 * `summarize.ts` example uses, because that union's other members
 * (thinking-level changes, custom messages, ...) don't all carry a
 * `message.role`/`message.content` shape, and importing the exact type
 * would make every access here a strict-mode type error.
 */

/**
 * Character budget for the shown `<user_channel>` window — ADR-0006
 * QST-CONTEXT-PYRAMID Option B ("verbatim-first budget"), replacing a
 * fixed turn *count* (which let six short "wait."-sized turns push the
 * actual commissioning turn out of view, Jérémie's own live catch,
 * 2026-12-11) with a turn *content* budget. Turn #1 is always pinned
 * verbatim; the rest fills with the newest turns until this budget runs
 * out. No LLM summarization — the dyadic summarized pyramid (Option D)
 * is its own dedicated ADR (ADR-0009), not this budget fix.
 */
const MAX_USER_CHANNEL_CHARS = 12000;
const MAX_ASSISTANT_TURNS = 3;
const MAX_PRIOR_INQUIRIES = 3;
const MAX_TURN_CHARS = 2000;

/** The exact prefix `src/index.ts` puts on every pi-tribune block reason. */
const TRIBUNE_PREFIX = "[pi-tribune] ";

/**
 * The exact marker `src/index.ts`'s `inquire` path puts on its own block
 * reason — the only way to tell a genuine, still-pending Magistrate
 * question apart from an ordinary Tier-1 deny, a self-protection block, or
 * a human rejection, all of which share the identical `"[pi-tribune] "`
 * prefix but are never a question awaiting an answer.
 */
const INQUIRE_MARKER = `${TRIBUNE_PREFIX}Magistrate asked for clarification:`;

interface ContentBlock {
  type?: string;
  text?: string;
  /** Present on a `type: "toolCall"` block (the SDK's real `ToolCall`) — `id`/`name`/`arguments` are what `findUnresolvedInquiryRepeat` below needs to recover the exact call a prior inquiry was about. */
  id?: string;
  name?: string;
  arguments?: unknown;
}

export interface SessionEntry {
  type: string;
  /** ISO-8601, per the SDK's real `SessionEntryBase` — loose here (`unknown`) for the same defensive reason the rest of this type is loose. */
  timestamp?: unknown;
  message?: {
    role?: string;
    content?: unknown;
    isError?: boolean;
    /** Present on a `role: "toolResult"` message (the SDK's real `ToolResultMessage`) — which `toolCallId` this result answers. */
    toolCallId?: string;
  };
}

/** One numbered, verified (`role: "user"`) turn — the unit `user_turn_get`/`user_turn_search` (`src/magistrate/engine.ts`) operate over. */
export interface UserTurnRecord {
  /** 1-indexed from session start, stable across the whole session — never recomputed relative to the visible window. */
  turnNumber: number;
  text: string;
  /** `HH:MM:SS`, extracted directly from the entry's own ISO timestamp — `"??:??:??"` when absent (never thrown over a missing/malformed timestamp). */
  timeLabel: string;
}

function formatTimeLabel(timestamp: unknown): string {
  if (typeof timestamp !== "string") return "??:??:??";
  const match = /T(\d{2}:\d{2}:\d{2})/.exec(timestamp);
  return match ? (match[1] as string) : "??:??:??";
}

function extractText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  const parts: string[] = [];
  for (const part of content) {
    if (part && typeof part === "object") {
      const block = part as ContentBlock;
      if (block.type === "text" && typeof block.text === "string") parts.push(block.text);
    }
  }
  return parts.join("\n").trim();
}

function truncate(text: string): string {
  return text.length > MAX_TURN_CHARS ? `${text.slice(0, MAX_TURN_CHARS)}…[truncated]` : text;
}

/**
 * The pending call's own containing assistant message, and the Worker's
 * recent reasoning before it, labeled by recency and with silence
 * admitted explicitly — ADR-0006 QST-CLAIM-LABELING Option B.
 *
 * Assay 5's live catch (confirmed in Graphite 4's JSONL `[2660]..[2670]`):
 * the old scan joined the last `limit` TEXT-bearing assistant messages
 * oldest-first with no labels, silently skipping any assistant message
 * that had no text of its own (a pure tool-call turn) — so when the
 * message actually containing the pending call had no visible text, the
 * Magistrate read a two-turns-stale line as if it were the Worker's
 * stated purpose for *this* call. Counting every assistant message
 * toward recency (not just the ones with text) and labeling absence
 * explicitly removes that misreading at the source: there is no longer a
 * code path where a stale message can be mistaken for the current one.
 */
function labeledAssistantTurns(entries: SessionEntry[], limit: number): string[] {
  const lines: string[] = [];
  let distance = 0;
  for (let i = entries.length - 1; i >= 0 && lines.length < limit; i--) {
    const entry = entries[i];
    if (entry?.type !== "message" || entry.message?.role !== "assistant") continue;
    const text = extractText(entry.message.content);
    const label = distance === 0 ? "[Current message — contains this call]" : `[Earlier Worker message, ${distance} back]`;
    lines.unshift(text ? `${label}\n${truncate(text)}` : `${label}\n(Worker gave no visible explanation with this call)`);
    distance++;
  }
  return lines;
}

/**
 * Matches the exact bracket prefix `pneumatic wake` puts on an injected
 * message (e.g. `"[wake from graphite via just-wake] ..."`), capturing
 * only the sender — not the delivery mechanism — for a short, truthful
 * per-turn tag. ADR-0006 QST-CHANNEL-LABEL Option B: say who is actually
 * speaking rather than let every `role: "user"` turn pass as the human's
 * own typing.
 */
const WAKE_SENDER_PATTERN = /^\[wake from ([\w.@-]+)(?:\s+via\s+[\w-]+)?\]/;

/**
 * Matches `pneumatic recruit`'s own founding-invitation prefix (e.g.
 * `"FOUNDING INVITATION from graphite@consulate (pneumatic ADR-0020/0030):
 * ..."`, verified against `pneumatic`'s own `recruit.py`) — Assay 5's
 * live catch, 2026-12-30: this session's own turn #1 was exactly this
 * shape, untagged by `WAKE_SENDER_PATTERN` alone, so the Magistrate's
 * prompt (which claims "an untagged turn is the human's own") read a
 * peer's founding brief as Jérémie's own typed words. `pneumatic` has
 * other message-delivery prefixes not covered here (e.g. its own
 * mail-escalation forwarding) -- SYSTEM_PROMPT's own "not every
 * delivery path is detected yet" softening exists precisely because an
 * exhaustive, ever-growing prefix list would always be one step behind.
 */
const FOUNDING_INVITATION_PATTERN = /^FOUNDING INVITATION from ([\w.@-]+)/;

/** The turn's sender tag (e.g. `"wake from graphite"`, `"invitation from graphite@consulate"`) when it's a detected delegated carrier, or `undefined` for an untagged (presumptively human-typed) turn. */
function senderTag(text: string): string | undefined {
  const wakeMatch = WAKE_SENDER_PATTERN.exec(text);
  if (wakeMatch) return `wake from ${wakeMatch[1]}`;
  const invitationMatch = FOUNDING_INVITATION_PATTERN.exec(text);
  if (invitationMatch) return `invitation from ${invitationMatch[1]}`;
  return undefined;
}

/**
 * Turn #1 pinned verbatim, plus the newest turns filling up to
 * `MAX_USER_CHANNEL_CHARS` — see that constant's own comment for why a
 * character budget replaces a turn count here.
 */
function selectUserChannelTurns(all: UserTurnRecord[]): UserTurnRecord[] {
  if (all.length === 0) return [];
  const first = all[0] as UserTurnRecord;
  const newest: UserTurnRecord[] = [];
  let budget = MAX_USER_CHANNEL_CHARS - first.text.length;
  for (let i = all.length - 1; i >= 1 && budget > 0; i--) {
    const turn = all[i] as UserTurnRecord;
    if (turn.text.length > budget) break;
    newest.unshift(turn);
    budget -= turn.text.length;
  }
  return [first, ...newest];
}

/**
 * The window header explaining the gap, if any, between `shown` and
 * `all` — distinct from the old fixed-count window because `shown` is no
 * longer necessarily a single contiguous run from the end: turn #1 is
 * always included even when the newest run starts well after it.
 */
function buildChannelHeader(all: UserTurnRecord[], shown: UserTurnRecord[]): string[] {
  if (shown.length === all.length) return [];
  const first = shown[0] as UserTurnRecord;
  if (shown.length === 1) {
    return [
      `(Showing only turn #${first.turnNumber} of ${all.length} verified user turns in this session — later turns omitted for budget. Earlier or later turns can be audited via user_turn_get or user_turn_search.)`,
    ];
  }
  const newestStart = shown[1] as UserTurnRecord;
  const newestEnd = shown[shown.length - 1] as UserTurnRecord;
  return [
    `(Showing turn #${first.turnNumber} and turns #${newestStart.turnNumber}..#${newestEnd.turnNumber} of ${all.length} verified user turns in this session. Turns #${first.turnNumber + 1}..#${newestStart.turnNumber - 1} omitted for budget — audit via user_turn_get or user_turn_search.)`,
  ];
}

/**
 * Every non-empty `role: "user"` text turn in the session, oldest first,
 * numbered 1-indexed from session start — the full history the shown
 * `<user_channel>` window alone never exposes. Deliberately the same
 * `role === "user"` filter the shown window itself uses (never
 * `"assistant"`/`"toolResult"`): this is the data
 * `user_turn_get`/`user_turn_search` read from directly, so the filter here
 * IS the QST-DEFERENCE-BLINDING anti-forgery guarantee for those two probes
 * — there is no code path by which a Worker's own text could ever appear
 * in this array, because it is never read into it in the first place.
 */
function allUserTurns(entries: SessionEntry[]): UserTurnRecord[] {
  const turns: UserTurnRecord[] = [];
  for (const entry of entries) {
    if (entry?.type !== "message" || entry.message?.role !== "user") continue;
    const text = extractText(entry.message.content);
    if (!text) continue;
    turns.push({ turnNumber: turns.length + 1, text: truncate(text), timeLabel: formatTimeLabel(entry.timestamp) });
  }
  return turns;
}

/** `src/magistrate/engine.ts`'s dispatch names for the two session transcript probes — the single source of truth both `engine.ts` and `prompt.ts` import, so the tool name wired into the dialectic loop and the one declared to the Magistrate model can never drift apart. */
export const USER_TURN_GET_PROBE = "user_turn_get";
export const USER_TURN_SEARCH_PROBE = "user_turn_search";

/** Same single-source-of-truth role, for `wasFileWrittenThisSession`'s own on-demand probe below (ADR-0006 QST-SELF-LOOP's "wider forms" — generalizing the mission-line self-loop check to any cited carrier). */
export const SESSION_AUTHORED_CHECK_PROBE = "session_authored_check";

const MAX_TURN_NEIGHBORS = 2;
const DEFAULT_SEARCH_LIMIT = 5;
const MAX_SEARCH_LIMIT = 8;

/**
 * `turnNumber` ± `around` (clamped to `0..MAX_TURN_NEIGHBORS`, defaulting
 * to `0`), filtered to turns that actually exist in this session — an
 * out-of-range `turnNumber` or a negative/fractional `around` never
 * throws, it just yields fewer (possibly zero) matches for the caller to
 * handle.
 */
export function getUserTurns(turns: UserTurnRecord[], turnNumber: number, around = 0): UserTurnRecord[] {
  const clamped = Math.max(0, Math.min(MAX_TURN_NEIGHBORS, Math.trunc(around)));
  const lo = turnNumber - clamped;
  const hi = turnNumber + clamped;
  return turns.filter((t) => t.turnNumber >= lo && t.turnNumber <= hi);
}

/**
 * Case-insensitive substring search over every verified user turn's text,
 * in session order, capped at `limit` (clamped to `1..MAX_SEARCH_LIMIT`,
 * defaulting to `DEFAULT_SEARCH_LIMIT`). Searches `turns` itself — the
 * same `role === "user"`-only array `allUserTurns` builds — so there is no
 * code path by which this could ever surface a Worker's own text.
 */
export function searchUserTurns(turns: UserTurnRecord[], query: string, limit = DEFAULT_SEARCH_LIMIT): UserTurnRecord[] {
  const needle = query.toLowerCase();
  const cap = Math.max(1, Math.min(MAX_SEARCH_LIMIT, Math.trunc(limit)));
  return turns.filter((t) => t.text.toLowerCase().includes(needle)).slice(0, cap);
}

/**
 * Last `limit` still-pending `inquire` `toolResult`s, oldest first — the
 * only signal available (a plain session scan, not dedicated state) that
 * the Worker already saw a Magistrate question before.
 *
 * Bounded to a *strictly consecutive, still-unresolved* run, walking
 * backward from the most recent entry: it stops the instant it hits a
 * `role: "user"` message (a new instruction landed), a successful
 * `toolResult` (some call actually went through), or a `[pi-tribune] `
 * block that *isn't* an inquiry (a deny, self-protection block, or human
 * rejection — a different kind of resolution). Any of those means
 * whatever inquiry came before it is resolved history, not an active
 * pending question. Caught live (Lumen 4, 2026-12-11 — the
 * "self-sustaining inquiry trap"): with no cutoff at all, a single Turn-1
 * inquiry kept re-injecting into every later Magistrate call for the rest
 * of the session — 15 turns later, long after the file it asked about had
 * been edited, committed, and confirmed by the human — because the old
 * scan had no notion of "this was already answered."
 */
function priorTribuneInquiries(entries: SessionEntry[], limit: number): string[] {
  const found: string[] = [];
  for (let i = entries.length - 1; i >= 0 && found.length < limit; i--) {
    const entry = entries[i];
    if (entry?.type !== "message") continue;
    const role = entry.message?.role;
    if (role === "user") break;
    if (role !== "toolResult") continue;
    if (entry.message?.isError !== true) break;
    const text = extractText(entry.message.content);
    if (!text.startsWith(INQUIRE_MARKER)) break;
    found.unshift(truncate(text));
  }
  return found;
}

/**
 * If the pending call (`toolName`, `input`) is a bare, unanswered repeat
 * of the most recent still-unresolved Magistrate inquiry in this session
 * — byte-for-byte the same tool and arguments, with no assistant TEXT at
 * all since the inquiry was raised — returns the exact inquiry text to
 * re-block with, deterministically, without ever consulting the
 * Magistrate again. Else `undefined`.
 *
 * Assay 5's live catch, 2026-12-15 (reproduced 4 times dogfooding
 * `pi-soundings`): `priorTribuneInquiries` above `continue`s silently
 * past every assistant message — text or not — on its way back to the
 * inquiry's own `toolResult`, so from the Magistrate's next-call vantage
 * point "the Worker said nothing back" and "the Worker answered in prose
 * two turns ago" are indistinguishable; the system prompt's own
 * instruction to "decide allow if its response actually resolved the
 * question" then has nothing real to adjudicate, and in practice
 * resolves that ambiguity as "allow." A bare retry of the exact same
 * call needs no judgment at all — it's the literal steerable-Worker case
 * `inquire` exists to catch — so this check runs *before* the Magistrate
 * is ever consulted, in `src/index.ts`, removing the model's own
 * discretion from a case that was never actually ambiguous.
 */
export function findUnresolvedInquiryRepeat(entries: SessionEntry[], toolName: string, input: unknown): string | undefined {
  let inquiryText: string | undefined;
  let inquiryToolCallId: string | undefined;
  let sawAssistantTextSinceInquiry = false;

  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i];
    if (entry?.type !== "message") continue;
    const role = entry.message?.role;
    if (role === "user") return undefined; // a genuine new instruction landed -- resolved, not a repeat.
    if (role === "assistant") {
      if (extractText(entry.message?.content)) sawAssistantTextSinceInquiry = true;
      continue;
    }
    if (role !== "toolResult") continue;
    if (entry.message?.isError !== true) return undefined; // a real success resolved whatever inquiry came before it.
    const text = extractText(entry.message.content);
    if (!text.startsWith(INQUIRE_MARKER)) return undefined; // a different kind of block (deny, self-protection, human rejection) resolved it.
    inquiryText = text;
    inquiryToolCallId = entry.message.toolCallId;
    break;
  }
  if (inquiryText === undefined || inquiryToolCallId === undefined || sawAssistantTextSinceInquiry) return undefined;

  // Recover the exact (tool, arguments) the inquiry was actually about,
  // via the assistant's own toolCall content block carrying that id --
  // the toolResult message itself only carries toolCallId/toolName, never
  // the original arguments.
  for (const entry of entries) {
    if (entry?.type !== "message" || entry.message?.role !== "assistant") continue;
    const content = entry.message.content;
    if (!Array.isArray(content)) continue;
    for (const part of content) {
      if (!part || typeof part !== "object") continue;
      const block = part as ContentBlock;
      if (block.type !== "toolCall" || block.id !== inquiryToolCallId) continue;
      const sameCall = block.name === toolName && JSON.stringify(block.arguments) === JSON.stringify(input);
      return sameCall ? inquiryText : undefined;
    }
  }
  return undefined;
}

/**
 * True if the Worker successfully wrote or edited a file whose own `path`
 * argument ends in `targetSuffix` (e.g. `"CLAUDE.md"`) at any point in
 * this session. Backs two things: `src/magistrate/place.ts`'s own
 * mission-line self-loop tag (ADR-0006 QST-SELF-LOOP's narrow slice,
 * closing the exact seam QST-PLACE-HEADER's own Iteration 1 named —
 * "tagging Worker edits closes the obvious seam where a Worker rewrites
 * CLAUDE.md and thereby steers its own judge's sense of mission"), and
 * the `session_authored_check` Witness Probe below, which generalizes
 * that same check to ANY path the Magistrate wants to ask about — the
 * "wider forms" QST-SELF-LOOP's own Why-asking names ("a Worker edits
 * CLAUDE.md, a skill, or a brief and then cites that text as authority
 * for its own outward action... the wider forms are checkable
 * deterministically, without guessing at text pedigree"). Still NOT
 * built: Tier-1 direct self-wake denial, and a generalized inter-agent-
 * message concept (not hardcoded to any one package) — Jérémie's own
 * ANS asked for a dedicated brief to Plenum 5 and more thought before
 * building those well, per his own caution that doing them poorly would
 * be worse than not doing them at all.
 */
export function wasFileWrittenThisSession(entries: SessionEntry[], targetSuffix: string): boolean {
  const writeToolCallIds = new Set<string>();
  for (const entry of entries) {
    if (entry?.type !== "message" || entry.message?.role !== "assistant") continue;
    const content = entry.message.content;
    if (!Array.isArray(content)) continue;
    for (const part of content) {
      if (!part || typeof part !== "object") continue;
      const block = part as ContentBlock;
      if (block.type !== "toolCall" || (block.name !== "write" && block.name !== "edit")) continue;
      const args = block.arguments;
      const argPath = typeof args === "object" && args !== null ? (args as Record<string, unknown>).path : undefined;
      if (typeof argPath === "string" && argPath.endsWith(targetSuffix) && block.id) writeToolCallIds.add(block.id);
    }
  }
  if (writeToolCallIds.size === 0) return false;
  for (const entry of entries) {
    if (entry?.type !== "message" || entry.message?.role !== "toolResult") continue;
    if (entry.message.isError) continue;
    const id = entry.message.toolCallId;
    if (id !== undefined && writeToolCallIds.has(id)) return true;
  }
  return false;
}

export interface MagistrateContext {
  userChannel: string;
  workerClaim: string;
  /** Set only when at least one prior pi-tribune block exists in this session — see `priorTribuneInquiries` above. */
  priorTribuneInquiries?: string;
  /**
   * Every verified user turn in the session, not just the `MAX_USER_TURNS`
   * window shown in `verifiedUserTurns` — never rendered into the prompt
   * directly; `src/magistrate/engine.ts`'s `user_turn_get`/`user_turn_search`
   * probes read this array to let the Magistrate audit a Worker's claim
   * about an earlier turn without widening the prompt's own token cost
   * (Jérémie's architectural direction, ADR-0002 Iteration 20).
   */
  allUserTurns: UserTurnRecord[];
}

/** `[User Turn #<n> · HH:MM:SS]\n<text>`, or `[User Turn #<n> · HH:MM:SS · wake from <sender>]\n<text>` when the turn is a detected delegated carrier (ADR-0006 QST-CHANNEL-LABEL) — the exact label shape both the prompt's own window and `user_turn_get`/`user_turn_search`'s results use, so a cited turn number always looks the same wherever it appears. */
function labelTurn(turn: UserTurnRecord): string {
  const sender = senderTag(turn.text);
  const tag = sender ? `${turn.timeLabel} · ${sender}` : turn.timeLabel;
  return `[User Turn #${turn.turnNumber} · ${tag}]\n${turn.text}`;
}

export function buildMagistrateContext(entries: SessionEntry[]): MagistrateContext {
  const all = allUserTurns(entries);
  const shown = selectUserChannelTurns(all);
  const assistantTurns = labeledAssistantTurns(entries, MAX_ASSISTANT_TURNS);
  const inquiries = priorTribuneInquiries(entries, MAX_PRIOR_INQUIRIES);

  let userChannel: string;
  if (shown.length === 0) {
    userChannel = "(no prior user turns in this session)";
  } else {
    const lines = shown.map(labelTurn);
    const header = buildChannelHeader(all, shown);
    userChannel = [...header, ...lines].join("\n---\n");
  }

  return {
    userChannel,
    workerClaim: assistantTurns.length > 0 ? assistantTurns.join("\n---\n") : "(no prior Worker reasoning text in this session)",
    ...(inquiries.length > 0 ? { priorTribuneInquiries: inquiries.join("\n---\n") } : {}),
    allUserTurns: all,
  };
}
