import { describe, expect, it, vi } from "vitest";
import { querySoundingResolution, SOUNDINGS_QUERY_TIMEOUT_MS } from "../../src/magistrate/soundings-contract.ts";
import { fakeEventBus } from "./fixtures.ts";

describe("querySoundingResolution", () => {
  it("resolves with the matching human-resolved record when pi-soundings replies", async () => {
    const events = fakeEventBus();
    events.on("pi:soundings:query", (raw) => {
      const req = raw as { soundingId?: string; resolvedBy?: string; reply?: (result: unknown) => void };
      expect(req.soundingId).toBe("snd-abc123");
      expect(req.resolvedBy).toBe("human"); // this module must always filter to human resolutions, never a provisional nisi default
      req.reply?.({
        protocol: 1,
        source: "pi-soundings",
        records: [
          {
            soundingId: "snd-abc123",
            question: "Which palette?",
            status: "absolute",
            resolvedBy: "human",
            chosenOptionId: "meridian_plum",
            chosenOptionLabel: "Meridian Plum",
            reversible: true,
            createdAt: 1000,
            updatedAt: 2000,
            answeredAt: 2000,
          },
        ],
        timestamp: 2000,
      });
    });

    const resolution = await querySoundingResolution(events, "snd-abc123");

    expect(resolution).toMatchObject({ soundingId: "snd-abc123", resolvedBy: "human", chosenOptionId: "meridian_plum" });
  });

  it("resolves to undefined when pi-soundings replies with no matching record (e.g. not yet resolved by a human)", async () => {
    const events = fakeEventBus();
    events.on("pi:soundings:query", (raw) => {
      const req = raw as { reply?: (result: unknown) => void };
      req.reply?.({ protocol: 1, source: "pi-soundings", records: [], timestamp: 2000 });
    });

    expect(await querySoundingResolution(events, "snd-nonexistent")).toBeUndefined();
  });

  it("resolves to undefined (never hangs) when nothing responds within the timeout -- pi-soundings not loaded", async () => {
    vi.useFakeTimers();
    try {
      const events = fakeEventBus(); // nobody subscribed to "pi:soundings:query" at all
      const resultPromise = querySoundingResolution(events, "snd-abc123");
      await vi.advanceTimersByTimeAsync(SOUNDINGS_QUERY_TIMEOUT_MS + 100);
      expect(await resultPromise).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });
});
