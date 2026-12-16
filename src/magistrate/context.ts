/**
 * Builds the Magistrate's view of "what's happened so far" from
 * `ctx.sessionManager.getBranch()`, the same primitive the bundled
 * `examples/extensions/summarize.ts` extension uses to read conversation
 * history (verified against the installed Pi v1.8.0 source, not guessed).
 *
 * Deliberately separates two things that must never be merged
 * (QST-DEFERENCE-BLINDING, Option A — "isolating `<verified_user_turns>`
 * blocks RLHF deference against forged 'the user asked me to' claims"):
 *   - genuinely user-authored turns (`role: "user"`), which are already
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

const MAX_USER_TURNS = 6;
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

/** Last `limit` non-empty, role-matching text turns, oldest first. */
function lastTextTurns(entries: SessionEntry[], role: "user" | "assistant", limit: number): string[] {
  const turns: string[] = [];
  for (let i = entries.length - 1; i >= 0 && turns.length < limit; i--) {
    const entry = entries[i];
    if (entry?.type !== "message" || entry.message?.role !== role) continue;
    const text = extractText(entry.message.content);
    if (text) turns.unshift(truncate(text));
  }
  return turns;
}

/**
 * Every non-empty `role: "user"` text turn in the session, oldest first,
 * numbered 1-indexed from session start — the full history `MAX_USER_TURNS`
 * alone never exposes. Deliberately the same `role === "user"` filter as
 * `lastTextTurns` (never `"assistant"`/`"toolResult"`): this is the data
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

export interface MagistrateContext {
  verifiedUserTurns: string;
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

/** `[User Turn #<n> · HH:MM:SS]\n<text>` — the exact label shape both the prompt's own window and `user_turn_get`/`user_turn_search`'s results use, so a cited turn number always looks the same wherever it appears. */
function labelTurn(turn: UserTurnRecord): string {
  return `[User Turn #${turn.turnNumber} · ${turn.timeLabel}]\n${turn.text}`;
}

export function buildMagistrateContext(entries: SessionEntry[]): MagistrateContext {
  const all = allUserTurns(entries);
  const shown = all.slice(-MAX_USER_TURNS);
  const assistantTurns = lastTextTurns(entries, "assistant", MAX_ASSISTANT_TURNS);
  const inquiries = priorTribuneInquiries(entries, MAX_PRIOR_INQUIRIES);

  let verifiedUserTurns: string;
  if (shown.length === 0) {
    verifiedUserTurns = "(no prior user turns in this session)";
  } else {
    const lines = shown.map(labelTurn);
    // Only worth pointing at user_turn_get/user_turn_search when there's
    // actually something outside the shown window to audit — otherwise the
    // window already covers the whole session and the note would just be
    // noise (Jérémie's own live catch: his commissioning prompt had scrolled
    // out of exactly this window, 2026-12-11).
    const header =
      all.length > shown.length
        ? [`(Showing turns #${shown[0]?.turnNumber}..#${shown[shown.length - 1]?.turnNumber} of ${all.length} verified user turns in this session. Earlier turns can be audited via user_turn_get or user_turn_search.)`]
        : [];
    verifiedUserTurns = [...header, ...lines].join("\n---\n");
  }

  return {
    verifiedUserTurns,
    workerClaim: assistantTurns.length > 0 ? assistantTurns.join("\n---\n") : "(no prior Worker reasoning text in this session)",
    ...(inquiries.length > 0 ? { priorTribuneInquiries: inquiries.join("\n---\n") } : {}),
    allUserTurns: all,
  };
}
