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

  it("matches by petname when the Worker cited the SND-<HANDLE> form instead of the raw soundingId (regression: the old r.soundingId === soundingId check silently dropped every petname-cited lookup, even though pi-soundings' own producer had already resolved it correctly)", async () => {
    const events = fakeEventBus();
    events.on("pi:soundings:query", (raw) => {
      const req = raw as { soundingId?: string; reply?: (result: unknown) => void };
      expect(req.soundingId).toBe("SND-RELEASE-GATE"); // the Magistrate passes the petname straight through, unmodified
      req.reply?.({
        protocol: 1,
        source: "pi-soundings",
        records: [
          {
            soundingId: "snd-7f3a9c21", // producer resolved the petname to its real raw id before replying
            petname: "SND-RELEASE-GATE",
            question: "Ship v0.2.1 today?",
            status: "absolute",
            resolvedBy: "human",
            chosenOptionId: "yes",
            chosenOptionLabel: "Yes",
            reversible: true,
            createdAt: 1000,
            updatedAt: 2000,
            answeredAt: 2000,
          },
        ],
        timestamp: 2000,
      });
    });

    const resolution = await querySoundingResolution(events, "SND-RELEASE-GATE");
    expect(resolution).toMatchObject({ soundingId: "snd-7f3a9c21", petname: "SND-RELEASE-GATE", chosenOptionId: "yes" });
  });

  it("matches even when the Worker cited the petname lowercase/unprefixed (e.g. \"release-gate\") -- Fathom 4's catch, 2026-12-30: the producer's own resolveSoundingFromRecords normalizes case/prefix server-side, but a prior fix here re-filtered on the RAW unnormalized string against the already-normalized r.petname, silently dropping this exact case", async () => {
    const events = fakeEventBus();
    events.on("pi:soundings:query", (raw) => {
      const req = raw as { soundingId?: string; reply?: (result: unknown) => void };
      expect(req.soundingId).toBe("release-gate"); // passed straight through, unmodified -- normalization is the producer's job
      req.reply?.({
        protocol: 1,
        source: "pi-soundings",
        records: [
          {
            soundingId: "snd-7f3a9c21",
            petname: "SND-RELEASE-GATE", // producer's own normalized form -- would never equal the raw "release-gate" string
            question: "Ship v0.2.1 today?",
            status: "absolute",
            resolvedBy: "human",
            chosenOptionId: "yes",
            chosenOptionLabel: "Yes",
            reversible: true,
            createdAt: 1000,
            updatedAt: 2000,
            answeredAt: 2000,
          },
        ],
        timestamp: 2000,
      });
    });

    const resolution = await querySoundingResolution(events, "release-gate");
    expect(resolution).toMatchObject({ soundingId: "snd-7f3a9c21", petname: "SND-RELEASE-GATE", chosenOptionId: "yes" });
  });

  it("passes a superseded-by-ID redirect straight through rather than treating it as not found (ADR-0002#QST-SOUNDING-EVIDENCE-CAPSULE)", async () => {
    const events = fakeEventBus();
    events.on("pi:soundings:query", (raw) => {
      const req = raw as { reply?: (result: unknown) => void };
      req.reply?.({
        protocol: 1,
        source: "pi-soundings",
        records: [
          {
            soundingId: "snd-old-revision",
            question: "[superseded — verify supersededById]",
            status: "superseded",
            supersededById: "snd-new-revision",
            reversible: true,
            createdAt: 1000,
            updatedAt: 2000,
          },
        ],
        timestamp: 2000,
      });
    });

    const resolution = await querySoundingResolution(events, "snd-old-revision");
    expect(resolution).toMatchObject({ status: "superseded", supersededById: "snd-new-revision" });
  });

  it("carries the bounded evidence capsule fields through (context, chosen-option description/preview, scopeTruncated) -- not just the question/chosen-option-id/provenance it used to carry", async () => {
    const events = fakeEventBus();
    events.on("pi:soundings:query", (raw) => {
      const req = raw as { reply?: (result: unknown) => void };
      req.reply?.({
        protocol: 1,
        source: "pi-soundings",
        records: [
          {
            soundingId: "snd-abc123",
            question: "Which palette?",
            context: "Brand guidelines require a palette that passes WCAG AA against both light and dark backgrounds.",
            status: "absolute",
            resolvedBy: "human",
            chosenOptionId: "meridian_plum",
            chosenOptionLabel: "Meridian Plum",
            chosenOptionDescription: "A muted plum that passes AA contrast on both themes.",
            uncheckedOptionIds: ["solar_amber", "glacier_blue"],
            scopeTruncated: true,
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
    expect(resolution).toMatchObject({
      context: "Brand guidelines require a palette that passes WCAG AA against both light and dark backgrounds.",
      chosenOptionDescription: "A muted plum that passes AA contrast on both themes.",
      uncheckedOptionIds: ["solar_amber", "glacier_blue"],
      scopeTruncated: true,
    });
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
