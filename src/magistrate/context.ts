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

/** The exact prefix `src/index.ts` puts on an `inquire` verdict's block reason — the only way to tell a real pi-tribune inquiry apart from an ordinary tool error. */
const TRIBUNE_PREFIX = "[pi-tribune] ";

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
 * Last `limit` pi-tribune-blocked `toolResult` messages, oldest first — the
 * only signal available (a plain session scan, not dedicated state) that
 * the Worker already saw a pi-tribune block before. Imprecise in one way,
 * harmlessly: Tier 1's own `deny` blocks use the identical `"[pi-tribune] "`
 * prefix (`src/index.ts`), so a prior hard deny on an unrelated earlier
 * call can show up here labeled as a "prior inquiry" even though it
 * wasn't a question. Distinguishing the two would need dedicated
 * in-session state this scan doesn't have; harmless because the
 * Magistrate is only ever asked not to repeat the *same pending intent*,
 * and an unrelated past deny doesn't read as the same intent regardless
 * of the label.
 */
function priorTribuneInquiries(entries: SessionEntry[], limit: number): string[] {
  const found: string[] = [];
  for (let i = entries.length - 1; i >= 0 && found.length < limit; i--) {
    const entry = entries[i];
    if (entry?.type !== "message" || entry.message?.role !== "toolResult" || entry.message.isError !== true) continue;
    const text = extractText(entry.message.content);
    if (text.startsWith(TRIBUNE_PREFIX)) found.unshift(truncate(text));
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
