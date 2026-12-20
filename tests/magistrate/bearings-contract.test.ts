import { afterEach, describe, expect, it } from "vitest";
import {
  BEARINGS_STUB_TEXT,
  bootstrapBearingsTurn,
  buildSituationalBearingsText,
  cacheBearingsTurn,
  clearCachedBearingsTurn,
  clearMagistrateBearingsToggles,
  deriveHumanPresent,
  getCachedBearingsTurn,
  resolveBearingsDisplayMode,
  setMagistrateBearingsToggle,
  type BearingsTurnEvent,
} from "../../src/magistrate/bearings-contract.ts";
import { fakeEventBus } from "./fixtures.ts";

function turn(overrides: Partial<BearingsTurnEvent> = {}): BearingsTurnEvent {
  return {
    protocol: 1,
    source: "pi-bearings",
    triggerSource: "human_interactive",
    humanIdleMs: 0,
    paneAttached: true,
    terminalFocused: true,
    queuedBeforePrevEndMs: null,
    timestamp: Date.now(),
    ...overrides,
  };
}

describe("deriveHumanPresent", () => {
  it("uses the canonical humanPresent boolean when pi-bearings v0.3.0+ already provides one, even if it contradicts the raw signals", () => {
    expect(deriveHumanPresent(turn({ humanPresent: false, paneAttached: true, terminalFocused: true, humanIdleMs: 0 }))).toBe(false);
    expect(deriveHumanPresent(turn({ humanPresent: true, paneAttached: false }))).toBe(true);
  });

  it("falls back to Azimuth 4's own v0.2.0 formula when humanPresent is absent: present unless the pane detached, or the terminal lost focus AND the human has been idle 5+ minutes", () => {
    expect(deriveHumanPresent(turn({ paneAttached: true, terminalFocused: true, humanIdleMs: 0 }))).toBe(true);
    expect(deriveHumanPresent(turn({ paneAttached: false }))).toBe(false);
    expect(deriveHumanPresent(turn({ paneAttached: true, terminalFocused: false, humanIdleMs: 300_000 }))).toBe(false);
    // Focus lost but idle well under 5 minutes -- still present (e.g. glanced at another window briefly).
    expect(deriveHumanPresent(turn({ paneAttached: true, terminalFocused: false, humanIdleMs: 1000 }))).toBe(true);
  });
});

describe("cacheBearingsTurn / getCachedBearingsTurn / clearCachedBearingsTurn", () => {
  afterEach(() => {
    clearCachedBearingsTurn();
  });

  it("caches a well-formed event and makes it readable", () => {
    cacheBearingsTurn(turn({ triggerSource: "peer_wake", triggerSender: "graphite" }));
    expect(getCachedBearingsTurn()).toMatchObject({ triggerSource: "peer_wake", triggerSender: "graphite" });
  });

  it("ignores a malformed payload (wrong protocol/source) rather than caching garbage", () => {
    cacheBearingsTurn({ protocol: 2, source: "pi-bearings" });
    expect(getCachedBearingsTurn()).toBeUndefined();
    cacheBearingsTurn({ protocol: 1, source: "someone-else" });
    expect(getCachedBearingsTurn()).toBeUndefined();
    cacheBearingsTurn(null);
    expect(getCachedBearingsTurn()).toBeUndefined();
  });

  it("the most recent cached turn always wins, overwriting an earlier one", () => {
    cacheBearingsTurn(turn({ triggerSource: "human_interactive" }));
    cacheBearingsTurn(turn({ triggerSource: "peer_wake" }));
    expect(getCachedBearingsTurn()?.triggerSource).toBe("peer_wake");
  });
});

describe("bootstrapBearingsTurn", () => {
  afterEach(() => {
    clearCachedBearingsTurn();
  });

  it("caches the turn when pi-bearings answers pi:bearings:query by broadcasting pi:bearings:turn directly -- the real contract (Wave 2.1 Catch #4): no reply callback, no round-trip, synchronous", () => {
    const events = fakeEventBus();
    // Mirrors what src/index.ts's own passive subscription does in production, and what the real pi-bearings@0.3.2 does on receiving a query: broadcast, don't reply().
    events.on("pi:bearings:turn", cacheBearingsTurn);
    events.on("pi:bearings:query", (raw) => {
      const req = raw as { requester?: string };
      expect(req.requester).toBe("pi-tribune");
      events.emit("pi:bearings:turn", turn({ triggerSource: "async_callback" }));
    });

    bootstrapBearingsTurn(events, "s1");
    expect(getCachedBearingsTurn()?.triggerSource).toBe("async_callback");
  });

  it("returns immediately and leaves the cache empty (never throws) when nobody is listening -- pi-bearings not loaded", () => {
    const events = fakeEventBus(); // nobody subscribed to "pi:bearings:query" at all
    const startedAt = Date.now();
    expect(() => bootstrapBearingsTurn(events, "s1")).not.toThrow();
    expect(Date.now() - startedAt).toBeLessThan(50); // no timer to wait out anymore -- it's a plain synchronous emit
    expect(getCachedBearingsTurn()).toBeUndefined();
  });
});

describe("getCachedBearingsTurn subagent/session scoping (Wave 2.1 Catch #4 point 2)", () => {
  afterEach(() => {
    clearCachedBearingsTurn();
  });

  it("keeps a per-session cache: one subagent's turn doesn't overwrite another's", () => {
    cacheBearingsTurn(turn({ sessionId: "subagent-a", triggerSource: "peer_wake", triggerSender: "a" }));
    cacheBearingsTurn(turn({ sessionId: "subagent-b", triggerSource: "human_interactive" }));
    expect(getCachedBearingsTurn("subagent-a")?.triggerSender).toBe("a");
    expect(getCachedBearingsTurn("subagent-b")?.triggerSource).toBe("human_interactive");
  });

  it("falls back to the \"main\" entry when the requested sessionId has no cached turn of its own -- the common v0.2.0 case (no sessionId tagged on the broadcast at all)", () => {
    cacheBearingsTurn(turn({ triggerSource: "peer_wake" })); // no sessionId -- lands under "main"
    expect(getCachedBearingsTurn("some-real-session-id")?.triggerSource).toBe("peer_wake");
  });

  it("returns undefined when neither the requested session nor \"main\" has anything cached", () => {
    expect(getCachedBearingsTurn("nothing-cached-for-this-one")).toBeUndefined();
  });
});

describe("buildSituationalBearingsText", () => {
  it("returns undefined when nothing is cached -- the per-call block is omitted entirely", () => {
    expect(buildSituationalBearingsText(undefined)).toBeUndefined();
  });

  it("renders triggerSource, the sender when known, and the derived humanPresent", () => {
    const text = buildSituationalBearingsText(turn({ triggerSource: "peer_wake", triggerSender: "graphite", humanIdleMs: 45, queuedBeforePrevEndMs: null }));
    expect(text).toContain("triggerSource: peer_wake (sender: graphite)");
    expect(text).toContain("humanPresent: true");
    expect(text).toContain("humanIdleMs: 45");
    expect(text).not.toContain("queuedBeforePrevEndMs"); // null -- omitted, not printed as "null"
  });

  it("includes queuedBeforePrevEndMs when a real mid-stream overlap was recorded", () => {
    const text = buildSituationalBearingsText(turn({ queuedBeforePrevEndMs: 6000 }));
    expect(text).toContain("queuedBeforePrevEndMs: 6000");
  });

  it("omits the sender parenthetical when triggerSender is absent (e.g. a direct human_interactive turn)", () => {
    const text = buildSituationalBearingsText(turn({ triggerSource: "human_interactive" }));
    expect(text).toContain("triggerSource: human_interactive");
    expect(text).not.toContain("sender:");
  });

  it("renders pi-bearings@0.3.5's new interveningNonHumanTurns/interveningNonHumanAgeMs fields when reported (ADR-0010 Iteration 4)", () => {
    const text = buildSituationalBearingsText(turn({ interveningNonHumanTurns: 3, interveningNonHumanAgeMs: 4500 }));
    expect(text).toContain("interveningNonHumanTurns: 3 (ageMs: 4500)");
  });

  it("omits interveningNonHumanTurns entirely when it's 0 (nothing intervened -- not worth a line)", () => {
    const text = buildSituationalBearingsText(turn({ interveningNonHumanTurns: 0 }));
    expect(text).not.toContain("interveningNonHumanTurns");
  });

  it("renders draftStartedBeforePrevEndMs when the human began typing before the prior turn finished streaming", () => {
    const text = buildSituationalBearingsText(turn({ draftStartedBeforePrevEndMs: 1200 }));
    expect(text).toContain("draftStartedBeforePrevEndMs: 1200");
  });

  it("omits draftStartedBeforePrevEndMs when null or absent (older pi-bearings, or no overlap)", () => {
    expect(buildSituationalBearingsText(turn({ draftStartedBeforePrevEndMs: null }))).not.toContain("draftStartedBeforePrevEndMs");
    expect(buildSituationalBearingsText(turn({}))).not.toContain("draftStartedBeforePrevEndMs");
  });
});

describe("resolveBearingsDisplayMode (ADR-0010 granular dual-agency ruling)", () => {
  afterEach(() => {
    clearMagistrateBearingsToggles();
  });

  it("the human's bearings: \"off\" is an absolute outer gate, regardless of the Magistrate's own cached toggle", () => {
    setMagistrateBearingsToggle("s1", "on");
    expect(resolveBearingsDisplayMode("off", true, "s1")).toBe("off");
  });

  it("defaults to full display when nothing has been toggled (unset human setting, no Magistrate choice yet)", () => {
    expect(resolveBearingsDisplayMode(undefined, true, "s1")).toBe("full");
    expect(resolveBearingsDisplayMode("on", true, "s1")).toBe("full");
  });

  it("switches to stub once the Magistrate has toggled itself off for this session, when allowed", () => {
    setMagistrateBearingsToggle("s1", "off");
    expect(resolveBearingsDisplayMode("on", true, "s1")).toBe("stub");
    expect(resolveBearingsDisplayMode(undefined, true, "s1")).toBe("stub");
  });

  it("ignores the Magistrate's own toggle entirely when allowMagistrateToggle is false -- stays full", () => {
    setMagistrateBearingsToggle("s1", "off");
    expect(resolveBearingsDisplayMode("on", false, "s1")).toBe("full");
  });

  it("keeps each session's own toggle independent", () => {
    setMagistrateBearingsToggle("s1", "off");
    expect(resolveBearingsDisplayMode("on", true, "s1")).toBe("stub");
    expect(resolveBearingsDisplayMode("on", true, "s2")).toBe("full");
  });

  it("a later \"on\" choice in the same session reverses an earlier \"off\"", () => {
    setMagistrateBearingsToggle("s1", "off");
    setMagistrateBearingsToggle("s1", "on");
    expect(resolveBearingsDisplayMode("on", true, "s1")).toBe("full");
  });
});

describe("BEARINGS_STUB_TEXT", () => {
  it("is a non-empty, self-explanatory one-liner naming the exact re-enable mechanism", () => {
    expect(BEARINGS_STUB_TEXT.length).toBeGreaterThan(0);
    expect(BEARINGS_STUB_TEXT).toContain("bearingsToggle");
    expect(BEARINGS_STUB_TEXT).toContain("on");
  });
});
