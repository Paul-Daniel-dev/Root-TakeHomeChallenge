import { describe, expect, it } from "vitest";
import { parseFeed } from "./parse.js";

const T = "2026-12-13T09:15:46.577Z";

/** Parses one raw item and returns everything about it. */
function parseOne(item: unknown) {
  const result = parseFeed([item]);
  return {
    event: result.events[0],
    rejected: result.flags.filter((f) => f.severity === "rejected"),
    warnings: result.flags.filter((f) => f.severity === "warning"),
  };
}

describe("parseFeed: valid events", () => {
  it("parses dino_added as sent by the live feed", () => {
    const { event, rejected, warnings } = parseOne({
      kind: "dino_added",
      name: "McGroggity",
      species: "Tyrannosaurus rex",
      gender: "male",
      id: 1032,
      digestion_period_in_hours: 48,
      herbivore: false,
      park_id: 1,
      time: T,
    });
    expect(rejected).toEqual([]);
    expect(warnings).toEqual([]);
    expect(event).toMatchObject({
      kind: "dino_added",
      index: 0,
      dinoId: 1032,
      digestionHours: 48,
      herbivore: false,
      at: Date.parse(T),
    });
  });

  it("parses a valid location update", () => {
    const { event, rejected } = parseOne({
      kind: "dino_location_updated",
      location: "H11",
      dinosaur_id: 1039,
      park_id: 1,
      time: T,
    });
    expect(rejected).toEqual([]);
    expect(event).toMatchObject({ kind: "dino_location_updated", dinoId: 1039, zone: "H11" });
  });

  it("accepts the grid's corners A0 and Z15", () => {
    for (const location of ["A0", "Z15"]) {
      const { event } = parseOne({ kind: "maintenance_performed", location, park_id: 1, time: T });
      expect(event).toMatchObject({ zone: location });
    }
  });

  it("applies dino_fed with dinosaur_id, but warns that the docs say id", () => {
    const { event, warnings } = parseOne({ kind: "dino_fed", dinosaur_id: 1039, park_id: 1, time: T });
    expect(event).toMatchObject({ kind: "dino_fed", dinoId: 1039 });
    expect(warnings.map((w) => w.code)).toEqual(["UNDOCUMENTED_ID_FIELD"]);
  });
});

describe("parseFeed: rejected events", () => {
  it("rejects V16 (row out of range) but still records which dinosaur it was", () => {
    const { event, rejected } = parseOne({
      kind: "dino_location_updated",
      location: "V16",
      dinosaur_id: 1032,
      park_id: 1,
      time: T,
    });
    expect(event).toBeUndefined();
    expect(rejected).toHaveLength(1);
    expect(rejected[0]).toMatchObject({ code: "INVALID_LOCATION", dinoId: 1032 });
  });

  it.each(["h11", "H05", "AA1", "11H", " H11", ""])("rejects malformed location %j", (location) => {
    const { rejected } = parseOne({ kind: "maintenance_performed", location, park_id: 1, time: T });
    expect(rejected[0]?.code).toBe("INVALID_LOCATION");
  });

  it.each([null, "hello", 42, [1, 2]])("rejects non-object item %j", (item) => {
    expect(parseOne(item).rejected[0]?.code).toBe("NOT_AN_OBJECT");
  });

  it("rejects an unknown kind", () => {
    const { rejected } = parseOne({ kind: "dino_teleported", id: 1, park_id: 1, time: T });
    expect(rejected[0]?.code).toBe("UNKNOWN_KIND");
  });

  it.each(["yesterday", "2026-13-45T99:00:00Z", 1765000000000, undefined])(
    "rejects bad time %j",
    (time) => {
      const { rejected } = parseOne({ kind: "dino_fed", id: 1032, park_id: 1, time });
      expect(rejected[0]?.code).toBe("INVALID_TIME");
    },
  );

  it("rejects dino_added without a herbivore flag (safety-critical)", () => {
    const { rejected } = parseOne({
      kind: "dino_added",
      name: "Mystery",
      species: "Unknown",
      id: 2000,
      digestion_period_in_hours: 24,
      park_id: 1,
      time: T,
    });
    expect(rejected[0]?.code).toBe("INVALID_FIELD");
  });

  it("rejects an event for another park", () => {
    const { rejected } = parseOne({ kind: "dino_fed", id: 1032, park_id: 2, time: T });
    expect(rejected[0]?.code).toBe("WRONG_PARK");
  });

  it("rejects id and dinosaur_id that disagree", () => {
    const { rejected } = parseOne({ kind: "dino_fed", id: 1, dinosaur_id: 2, park_id: 1, time: T });
    expect(rejected[0]?.code).toBe("ID_FIELD_MISMATCH");
  });
});

describe("parseFeed: nothing is silently dropped", () => {
  it("accounts for every item as either applied or rejected", () => {
    const items: unknown[] = [
      { kind: "dino_fed", dinosaur_id: 1039, park_id: 1, time: T },
      { kind: "dino_location_updated", location: "V16", dinosaur_id: 1032, park_id: 1, time: T },
      { kind: "maintenance_performed", location: "O4", park_id: 1, time: T },
      { kind: "mystery" },
      null,
    ];
    const result = parseFeed(items);
    const rejected = result.flags.filter((f) => f.severity === "rejected");

    expect(result.received).toBe(5);
    expect(result.events.length + rejected.length).toBe(result.received);
    // Every index appears exactly once across applied events and rejections
    const seen = [...result.events.map((e) => e.index), ...rejected.map((f) => f.index)].sort(
      (a, b) => a - b,
    );
    expect(seen).toEqual([0, 1, 2, 3, 4]);
  });
});