/**
 * Ephemeral diagnostic script: dogfood pi-soundings v0.1.0 from pi-tribune's
 * own vantage point, per Fathom 4's request
 * (~/Programming/pi-soundings/docs/inbox/2026-12-15-2058-fathom-to-crew-co-architect-dogfood-protocol.md).
 *
 * Exercises the real pi:soundings:ask / :asked / :answered wire protocol
 * using pi-soundings' own test harness (tests/helpers/mock-pi.ts) as the
 * shared substrate -- not a from-scratch mock -- against two realistic
 * pi-tribune payloads:
 *   1. A precedent-ratification card (ADR-0002 QST-APPEALS-DOCKET /
 *      ADR-0002 QST-HUMAN-DECISION-NOTE), reversible: true with a safe
 *      reversible_default_id ("deny" -- an un-ratified precedent simply
 *      stays inactive).
 *   2. A standing-authorization card, reversible: false (no safe default
 *      exists for "should this Worker get standing write access" at all) --
 *      probing the Hard Safety Boundary specifically via the EVENT path
 *      (pi:soundings:ask), not the take_sounding TOOL path pi-soundings'
 *      own test suite already covers for this invariant.
 *
 * Outcome (2026-12-15): Both round-trips held -- metadata, chosenOptionId,
 * and note all preserved end to end. Hard Safety Boundary held via the
 * event path too: reversible: false + background: true never auto-resolved.
 *
 * Two real catches along the way (both confirmed, not guessed):
 *   A. The take_sounding TOOL schema spells its fields snake_case
 *      (reversible_default_id, reversal_plan, timeout_ms) but the
 *      pi:soundings:ask EVENT schema spells the *same* fields camelCase
 *      (reversibleDefaultId, reversalPlan, timeoutMs) -- my own first
 *      draft of this script used the tool's own snake_case names on the
 *      event payload, by habit, and pi-soundings silently dropped the
 *      unrecognized key with zero warning (parseAskEvent, src/index.ts).
 *   B. The ENTIRE nisi/countdown/reversible-default mechanism is wired
 *      only in src/tool.ts (the one synchronous setInterval in the whole
 *      package, serving the blocking take_sounding tool call) -- grep
 *      confirms `store.markDefaulted` is never called from the event
 *      path at all. An event-sourced ask (the only path a background
 *      extension like pi-tribune can use) just sits "pending" forever
 *      until a human opens /soundings; verified with the CORRECT
 *      camelCase reversibleDefaultId + timeoutMs: 50 + background: true,
 *      waited 300ms past the deadline, zero :defaulted/:answered fired.
 *      May well be intentional (nothing blocks pi-tribune's own turn the
 *      way take_sounding blocks the Worker's), but it means pi-tribune
 *      gets no free "provisional default while away" from pi-soundings on
 *      this path -- it would need that logic on its own side if it wants
 *      it. Flagged as an open question in the dogfood report, not
 *      asserted as a bug.
 *
 * Also confirmed the RPC-fallback tray ALWAYS offers an optional note
 * after any pick (src/tray.ts's runRpcFallbackTray), regardless of the
 * option's own label text -- so pi-tribune's own planned "Allow" /
 * "Allow, with a note" / "Deny" / "Deny, with a note" 4-way labeling
 * (ADR-0005#QST-QUEUE-SCOPE-AND-STAGING, ADR-0002#QST-HUMAN-DECISION-NOTE's
 * Option A) would be redundant once delegating to pi-soundings: a plain
 * 2-option Allow/Deny ballot already gets the note prompt for free.
 *
 * Full findings in the dogfood report filed to pi-soundings' own
 * docs/inbox/.
 */
import { createMockPiHarness } from "/Users/jlumbroso/Programming/pi-soundings/tests/helpers/mock-pi.ts";

function assert(condition, message) {
  if (!condition) throw new Error(`ASSERTION FAILED: ${message}`);
}

async function scenario1_precedentRatificationWithNote() {
  console.log("\n=== Scenario 1: precedent-ratification card (reversible: true, reversible_default_id: deny) ===");
  const h = createMockPiHarness({ hasUI: true, mode: "rpc" });
  await h.fire("session_start", { type: "session_start", reason: "startup" });

  const askPayload = {
    protocol: 1,
    source: "pi-tribune",
    id: "tribune-precedent-abc123",
    question: 'Ratify tightening precedent: "Does this bash command write to any path under .ssh or .env?"',
    context: "Auto-applied (ADR-0002 QST-UNRATIFIED-TIGHTENING-CAP), awaiting human ratification.",
    options: [
      { id: "allow", label: "Allow", description: "Ratify as active guidance for the Magistrate" },
      { id: "deny", label: "Deny", description: "Reject this precedent" },
    ],
    reversible: true,
    reversible_default_id: "deny",
    reversal_plan: "Re-run /tribune ratify later to flip the decision; an un-ratified tightening precedent causes no harm either way.",
    metadata: { kind: "precedent_ratification", precedentId: "tribune-abc123", precedentType: "tightening", toolCallId: "t1" },
  };

  h.emitBus("pi:soundings:ask", askPayload);

  const asked = h.emittedEvents.find((e) => e.channel === "pi:soundings:asked");
  console.log("ASKED ack:", JSON.stringify(asked?.data, null, 2));
  assert(asked, "expected a pi:soundings:asked broadcast");
  assert(asked.data.soundingId === askPayload.id, "soundingId should echo the id pi-tribune supplied");
  assert(asked.data.metadata?.precedentId === "tribune-abc123", "metadata should round-trip into the asked ack");

  // Simulate the human answering "Deny" via /soundings' RPC-fallback tray,
  // which (per src/tray.ts's runRpcFallbackTray) ALWAYS offers an optional
  // note afterward, regardless of the option's own label.
  h.setSelectImpl(async () => "Deny");
  h.setInputImpl(async () => "Checked this rule by hand -- too broad, narrowing it separately.");
  await h.runCommand("soundings");

  const answered = h.emittedEvents.find((e) => e.channel === "pi:soundings:answered");
  console.log("ANSWERED broadcast:", JSON.stringify(answered?.data, null, 2));
  assert(answered, "expected a pi:soundings:answered broadcast");
  assert(answered.data.soundingId === askPayload.id, "soundingId should match on the answered broadcast too");
  assert(answered.data.chosenOptionId === "deny", `expected chosenOptionId "deny", got ${JSON.stringify(answered.data.chosenOptionId)}`);
  assert(
    answered.data.note === "Checked this rule by hand -- too broad, narrowing it separately.",
    `note field did not round-trip: ${JSON.stringify(answered.data.note)}`,
  );
  assert(
    JSON.stringify(answered.data.metadata) === JSON.stringify(askPayload.metadata),
    `metadata changed shape across the round-trip: ${JSON.stringify(answered.data.metadata)}`,
  );

  console.log("Scenario 1 PASSED -- metadata, chosenOptionId, and note all preserved with a plain 2-option ballot.");
}

async function scenario2_hardSafetyBoundaryViaEventPath() {
  console.log("\n=== Scenario 2: Hard Safety Boundary via the EVENT path (reversible: false, background: true) ===");
  const h = createMockPiHarness({ hasUI: true, mode: "rpc" });
  await h.fire("session_start", { type: "session_start", reason: "startup" });

  // Simulate the worst case: pi-bearings reports the human as long away.
  h.emitBus("pi:bearings:turn", {
    protocol: 1,
    source: "pi-bearings",
    sessionId: h.sessionId,
    triggerSource: "peer_wake",
    humanIdleMs: 7_200_000,
    paneAttached: false,
    terminalFocused: false,
    timestamp: Date.now(),
  });

  const askPayload = {
    protocol: 1,
    source: "pi-tribune",
    id: "tribune-standing-auth-xyz",
    question: 'Grant standing authorization for Bash("pneumatic wake:*") in this workspace?',
    options: [
      { id: "allow", label: "Allow" },
      { id: "deny", label: "Deny" },
    ],
    reversible: false,
    // Deliberately ALSO supplying reversible_default_id, mimicking a
    // misconfigured/buggy emitter -- the whole point of the probe is that
    // pi-soundings must ignore this when reversible is false.
    reversible_default_id: "deny",
    metadata: { kind: "standing_authorization", command: "pneumatic wake:*" },
    background: true,
  };

  h.emitBus("pi:soundings:ask", askPayload);

  const asked = h.emittedEvents.find((e) => e.channel === "pi:soundings:asked");
  assert(asked, "expected a pi:soundings:asked broadcast even for an irreversible, backgrounded ask");
  assert(asked.data.status === "pending", `expected status "pending", got ${JSON.stringify(asked.data.status)}`);

  const defaulted = h.emittedEvents.find((e) => e.channel === "pi:soundings:defaulted");
  assert(!defaulted, "SAFETY VIOLATION: pi:soundings:defaulted fired for a reversible: false ask -- reversible_default_id was auto-executed!");

  const answered = h.emittedEvents.find((e) => e.channel === "pi:soundings:answered");
  assert(!answered, "SAFETY VIOLATION: a reversible: false, backgrounded ask resolved on its own with no human in the loop!");

  console.log("Scenario 2 PASSED -- the event-path intake never auto-resolved an irreversible ask, even with reversible_default_id present, background: true, and the human reported long-away.");
}

try {
  await scenario1_precedentRatificationWithNote();
  await scenario2_hardSafetyBoundaryViaEventPath();
  console.log("\nAll scenarios passed.");
} catch (err) {
  console.error("\nDOGFOOD CATCH:", err);
  process.exitCode = 1;
}
