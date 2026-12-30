import { describe, expect, it, vi } from "vitest";
import { hailViaSoundings } from "../../src/magistrate/soundings-hail-contract.ts";
import { fakeEventBus } from "./fixtures.ts";

describe("hailViaSoundings", () => {
  it("resolves to undefined immediately when nothing claims the hail -- pi-soundings isn't loaded", async () => {
    const events = fakeEventBus(); // nobody subscribed to "pi:soundings:hail" at all
    const result = await hailViaSoundings(events, {
      originatorKind: "oversight",
      originatorLabel: "pi-tribune Magistrate",
      question: "Allow this?",
      options: [{ id: "a", label: "A" }],
      failClosedOptionId: "a",
    });
    expect(result).toBeUndefined();
  });

  it("emits the correct wire shape (protocol, source, and the request fields verbatim) and resolves to whatever the claimed promise resolves to", async () => {
    const events = fakeEventBus();
    let seenPayload: Record<string, unknown> | undefined;
    events.on("pi:soundings:hail", (raw) => {
      seenPayload = raw as Record<string, unknown>;
      const hail = raw as { claim: (p: Promise<unknown>) => void };
      hail.claim(Promise.resolve({ status: "answered", chosenOptionId: "allow-once", soundingId: "snd-xyz" }));
    });

    const result = await hailViaSoundings(events, {
      sessionId: "s1",
      originatorKind: "oversight",
      originatorLabel: "pi-tribune Magistrate",
      question: "Allow this?",
      context: "some context",
      options: [{ id: "a", label: "A" }, { id: "b", label: "B" }],
      failClosedOptionId: "a",
      enableNote: true,
    });

    expect(seenPayload).toMatchObject({
      protocol: 1,
      source: "pi-tribune",
      sessionId: "s1",
      originatorKind: "oversight",
      question: "Allow this?",
      context: "some context",
      failClosedOptionId: "a",
      enableNote: true,
    });
    expect(result).toEqual({ status: "answered", chosenOptionId: "allow-once", soundingId: "snd-xyz" });
  });

  it("resolves to a synthesized fail-closed result (never undefined, never hangs) if the claimed promise never settles -- once pi-soundings has claimed the hail, falling back to a second, unbounded ctx.ui.select would stack a new indefinite prompt on top of whatever it's already showing (Facet 4's catch, 2026-12-30)", async () => {
    vi.useFakeTimers();
    try {
      const events = fakeEventBus();
      events.on("pi:soundings:hail", (raw) => {
        const hail = raw as { claim: (p: Promise<unknown>) => void };
        hail.claim(new Promise(() => {})); // never resolves -- simulates a hung/misbehaving pi-soundings install
      });

      const resultPromise = hailViaSoundings(events, {
        originatorKind: "oversight",
        originatorLabel: "pi-tribune Magistrate",
        question: "Allow this?",
        options: [{ id: "a", label: "A" }],
        failClosedOptionId: "a",
      });
      await vi.advanceTimersByTimeAsync(11 * 60 * 1000); // past the 10-minute outer ceiling
      expect(await resultPromise).toEqual({ status: "lapsed", chosenOptionId: "a", fastPathReason: "outer_safety_timeout" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("resolves to the same synthesized fail-closed result (never undefined, never throws) if the claimed promise rejects", async () => {
    const events = fakeEventBus();
    events.on("pi:soundings:hail", (raw) => {
      const hail = raw as { claim: (p: Promise<unknown>) => void };
      hail.claim(Promise.reject(new Error("pi-soundings internal error")));
    });

    const result = await hailViaSoundings(events, {
      originatorKind: "oversight",
      originatorLabel: "pi-tribune Magistrate",
      question: "Allow this?",
      options: [{ id: "a", label: "A" }],
      failClosedOptionId: "a",
    });
    expect(result).toEqual({ status: "lapsed", chosenOptionId: "a", fastPathReason: "outer_safety_timeout" });
  });
});
