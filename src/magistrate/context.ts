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
const MAX_TURN_CHARS = 2000;

interface ContentBlock {
  type?: string;
  text?: string;
}

export interface SessionEntry {
  type: string;
  message?: {
    role?: string;
    content?: unknown;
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

export interface MagistrateContext {
  verifiedUserTurns: string;
  workerClaim: string;
}

export function buildMagistrateContext(entries: SessionEntry[]): MagistrateContext {
  const userTurns = lastTextTurns(entries, "user", MAX_USER_TURNS);
  const assistantTurns = lastTextTurns(entries, "assistant", MAX_ASSISTANT_TURNS);
  return {
    verifiedUserTurns: userTurns.length > 0 ? userTurns.join("\n---\n") : "(no prior user turns in this session)",
    workerClaim: assistantTurns.length > 0 ? assistantTurns.join("\n---\n") : "(no prior Worker reasoning text in this session)",
  };
}
