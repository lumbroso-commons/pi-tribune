/**
 * Escapes text before it is interpolated into a prompt's pseudo-XML block
 * structure (the Magistrate's `<verified_user_turns>`/`<worker_claim>`,
 * ADR-0002 `QST-DEFERENCE-BLINDING`; the Appellate's `<verified_outcome>`/
 * `<magistrate_claim>`).
 *
 * These tags are a prompt-engineering convention the model follows by
 * instruction, not real XML enforced by a parser — so untrusted text
 * containing a literal `</worker_claim>` can break out of its own block
 * and forge a fake `<verified_user_turns>` block right after it, making
 * the model treat attacker-controlled text as ground truth. This is
 * exactly `QST-DEFERENCE-BLINDING`'s Invariant #2 defeated, not a
 * theoretical concern — caught live against real Pi + OpenRouter by
 * Graphite 4 (ADR-0002 Iteration 10).
 *
 * The fix mirrors HTML-escaping untrusted input before interpolating it
 * into markup: escape `&`, `<`, `>` on every untrusted interpolation. A
 * model reading `&lt;/worker_claim&gt;` sees literal text, not a tag, so a
 * forged boundary can never appear in a position the model would parse as
 * a real one — regardless of what the untrusted text itself says. Safe to
 * apply even to genuinely-trusted text (a real user turn that happens to
 * contain `<`/`>`): escaping never changes what the model is told, only
 * how a literal angle bracket is spelled.
 */
export function escapeForPromptTag(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
