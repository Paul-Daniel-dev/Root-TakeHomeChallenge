import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseFeed } from "./parse.js";
import { replay } from "./replay.js";

/** Parses and replays a list of raw items, like the server will. */
function run(items: unknown[]) {
  return replay(parseFeed(items), items);
}

const realFeed: unknown[] = JSON.parse(
  readFileSync(new URL("./fixtures/test-data.json", import.meta.url), "utf8"),
);

const added = (id: number, time: string, herbivore = false) => ({
  kind: "dino_added",
  name: `Dino ${id}`,
  species: "Testosaurus",
  id,
  digestion_period_in_hours: 48,
  herbivore,
  park_id: 1,
  time,
});
const moved = (id: number, location: string, time: string) => ({
  kind: "dino_location_updated",
  location,
  dinosaur_id: id,
  park_id: 1,
  time,
});
const removed = (id: number, time: string) => ({ kind: "dino_removed", id, park_id: 1, time });

describe("replay: ordering", () => {
  it("adds a dinosaur before moving it when both share a timestamp (feed is newest first)", () => {
    const t = "2026-12-07T09:15:46.577Z";
    // Same order as the real feed: the add is listed first, the move second
    const result = run([added(1032, t), moved(1032, "B7", t)]);
    const dino = result.dinos[0];
    expect(dino?.location).toMatchObject({ status: "in_zone", zone: "B7" });
    expect(result.flags.filter((f) => f.code === "UNKNOWN_DINO")).toEqual([]);
  });

  it("gives the same answer whichever order the feed lists same-time events in", () => {
    const t = "2026-12-07T09:15:46.577Z";
    const a = run([added(1032, t), moved(1032, "B7", t)]);
    const b = run([moved(1032, "B7", t), added(1032, t)]);
    expect(a.dinos[0]?.location).toMatchObject({ status: "in_zone", zone: "B7" });
    expect(b.dinos[0]?.location).toMatchObject({ status: "in_zone", zone: "B7" });
    expect(b.flags.filter((f) => f.code === "UNKNOWN_DINO")).toEqual([]);
  });
});

describe("replay: the real feed from 2026-12-17", () => {
  const result = run(realFeed);
  const dino = (id: number) => result.dinos.find((d) => d.id === id);

  it("accounts for all 30 events: 25 applied, 5 rejected", () => {
    const rejected = result.flags.filter((f) => f.severity === "rejected");
    expect(result.received).toBe(30);
    expect(result.appliedIndexes).toHaveLength(25);
    expect(rejected).toHaveLength(5);
    expect(rejected.map((f) => f.index)).toEqual([1, 8, 12, 21, 22]); // V16, A16, Z16 moves; A16, V16 maintenance
  });

  it("does NOT leave McGroggity in B7: his move to V16 was rejected, so his location is unknown", () => {
    const rex = dino(1032);
    expect(rex?.profile).toMatchObject({ species: "Tyrannosaurus rex", herbivore: false });
    expect(rex?.location).toMatchObject({ status: "unknown", becauseOfEvent: 1 });
    expect(rex?.lastFed?.index).toBe(4);
  });

  it("puts Nina in H11: her later valid move replaces the rejected Z16 one", () => {
    const nina = dino(1039);
    expect(nina?.location).toMatchObject({ status: "in_zone", zone: "H11" });
    expect(nina?.lastFed?.index).toBe(0);
  });

  it("marks Anne as removed by event #2", () => {
    expect(dino(1047)?.removedBy?.index).toBe(2);
  });

  it("has Jeff's location unknown because of A16", () => {
    expect(dino(1035)?.location).toMatchObject({ status: "unknown", becauseOfEvent: 8 });
  });

  it("records zone history: B7 had McGroggity arrive, O4 was maintained", () => {
    expect(result.zones.get("B7")?.arrivals.map((a) => a.dinoId)).toEqual([1032]);
    expect(result.zones.get("O4")?.maintenance.map((m) => m.index)).toEqual([6]);
  });
});

describe("replay: unusual sequences", () => {
  it("tracks a dinosaur that was never added, with an unknown diet", () => {
    const result = run([moved(7, "C3", "2026-12-01T00:00:00Z")]);
    expect(result.dinos[0]).toMatchObject({ id: 7, profile: null });
    expect(result.dinos[0]?.location).toMatchObject({ status: "in_zone", zone: "C3" });
    expect(result.flags.map((f) => f.code)).toContain("UNKNOWN_DINO");
  });

  it("treats a removed dinosaur that moves again as back in the park", () => {
    const result = run([
      added(5, "2026-12-01T00:00:00Z"),
      removed(5, "2026-12-02T00:00:00Z"),
      moved(5, "D4", "2026-12-03T00:00:00Z"),
    ]);
    expect(result.dinos[0]?.removedBy).toBeNull();
    expect(result.flags.map((f) => f.code)).toContain("EVENT_AFTER_REMOVAL");
  });

  it("rejects a second add for a dinosaur already in the park", () => {
    const result = run([added(5, "2026-12-01T00:00:00Z"), added(5, "2026-12-02T00:00:00Z", true)]);
    const rejected = result.flags.filter((f) => f.severity === "rejected");
    expect(rejected.map((f) => f.code)).toEqual(["DUPLICATE_ADD"]);
    expect(result.dinos[0]?.profile?.herbivore).toBe(false); // the first add stands
    expect(result.appliedIndexes.length + rejected.length).toBe(result.received);
  });

  it("makes the location unknown when a rejected move has an unreadable time", () => {
    const result = run([
      added(5, "2026-12-01T00:00:00Z"),
      moved(5, "D4", "2026-12-02T00:00:00Z"),
      moved(5, "D99", "not a time"),
    ]);
    expect(result.dinos[0]?.location).toMatchObject({ status: "unknown", becauseOfEvent: 2 });
  });
});