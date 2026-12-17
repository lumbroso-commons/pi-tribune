import { describe, expect, it, vi } from "vitest";
import { queryRecentSoundingResolutions, querySoundingResolution, SOUNDINGS_QUERY_TIMEOUT_MS } from "../../src/magistrate/soundings-contract.ts";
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

describe("queryRecentSoundingResolutions", () => {
  function record(id: string, answeredAt: number) {
    return { soundingId: id, question: "Which palette?", status: "absolute" as const, resolvedBy: "human" as const, reversible: true, createdAt: answeredAt - 100, updatedAt: answeredAt, answeredAt };
  }

  it("queries with no soundingId at all, filtered to human resolutions only (Fathom 4's live catch, 2026-12-16)", async () => {
    const events = fakeEventBus();
    events.on("pi:soundings:query", (raw) => {
      const req = raw as { soundingId?: string; resolvedBy?: string; reply?: (result: unknown) => void };
      expect(req.soundingId).toBeUndefined();
      expect(req.resolvedBy).toBe("human");
      req.reply?.({ protocol: 1, source: "pi-soundings", records: [record("snd-1", 1000)], timestamp: 1000 });
    });

    expect(await queryRecentSoundingResolutions(events)).toEqual([record("snd-1", 1000)]);
  });

  it("sorts newest-first by answeredAt, falling back to updatedAt when answeredAt is absent", async () => {
    const events = fakeEventBus();
    const noAnsweredAt = { soundingId: "snd-no-answered-at", question: "Q", status: "absolute" as const, resolvedBy: "human" as const, reversible: true, createdAt: 1, updatedAt: 1500 };
    events.on("pi:soundings:query", (raw) => {
      const req = raw as { reply?: (result: unknown) => void };
      req.reply?.({ protocol: 1, source: "pi-soundings", records: [record("snd-oldest", 1000), record("snd-newest", 3000), noAnsweredAt], timestamp: 3000 });
    });

    const results = await queryRecentSoundingResolutions(events);
    expect(results.map((r) => r.soundingId)).toEqual(["snd-newest", "snd-no-answered-at", "snd-oldest"]);
  });

  it("caps at 5 even when more human-resolved records exist, and clamps a caller-requested limit above 5 back down to 5", async () => {
    const events = fakeEventBus();
    const records = Array.from({ length: 8 }, (_, i) => record(`snd-${i}`, i));
    events.on("pi:soundings:query", (raw) => {
      const req = raw as { reply?: (result: unknown) => void };
      req.reply?.({ protocol: 1, source: "pi-soundings", records, timestamp: 8 });
    });

    expect(await queryRecentSoundingResolutions(events)).toHaveLength(5);
    expect(await queryRecentSoundingResolutions(events, 999)).toHaveLength(5);
  });

  it("resolves to [] (never hangs, never throws) when nothing responds within the timeout -- pi-soundings not loaded", async () => {
    vi.useFakeTimers();
    try {
      const events = fakeEventBus();
      const resultPromise = queryRecentSoundingResolutions(events);
      await vi.advanceTimersByTimeAsync(SOUNDINGS_QUERY_TIMEOUT_MS + 100);
      expect(await resultPromise).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });
});
