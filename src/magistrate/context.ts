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
}

export interface SessionEntry {
  type: string;
  message?: {
    role?: string;
    content?: unknown;
    isError?: boolean;
  };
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

export interface MagistrateContext {
  verifiedUserTurns: string;
  workerClaim: string;
  /** Set only when at least one prior pi-tribune block exists in this session — see `priorTribuneInquiries` above. */
  priorTribuneInquiries?: string;
}

export function buildMagistrateContext(entries: SessionEntry[]): MagistrateContext {
  const userTurns = lastTextTurns(entries, "user", MAX_USER_TURNS);
  const assistantTurns = lastTextTurns(entries, "assistant", MAX_ASSISTANT_TURNS);
  const inquiries = priorTribuneInquiries(entries, MAX_PRIOR_INQUIRIES);
  return {
    verifiedUserTurns: userTurns.length > 0 ? userTurns.join("\n---\n") : "(no prior user turns in this session)",
    workerClaim: assistantTurns.length > 0 ? assistantTurns.join("\n---\n") : "(no prior Worker reasoning text in this session)",
    ...(inquiries.length > 0 ? { priorTribuneInquiries: inquiries.join("\n---\n") } : {}),
  };
}
