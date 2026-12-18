import type { FeedEvent, Flag, FlagCode, ParseResult, ZoneId } from "./types.js";

/** A pointer back to the feed event that caused something. */
export interface EventRef {
  index: number;
  time: string;
  at: number;
}

/** What we know about a dinosaur's whereabouts. */
export type DinoLocation =
  | { status: "in_zone"; zone: ZoneId; since: EventRef }
  /** Added, but no location update has arrived yet. */
  | { status: "never_reported" }
  /** Its latest location update was rejected, so its old zone can no longer be trusted. */
  | { status: "unknown"; becauseOfEvent: number; message: string };

/** The details from a valid dino_added event. */
export interface DinoProfile {
  name: string;
  species: string;
  herbivore: boolean;
  digestionHours: number;
  addedBy: EventRef;
}

export interface DinoState {
  id: number;
  /** null: the feed mentions this dinosaur but never validly added it, so its diet is unknown. */
  profile: DinoProfile | null;
  firstSeen: EventRef;
  /** Set while the dinosaur is out of the park. */
  removedBy: EventRef | null;
  location: DinoLocation;
  lastFed: EventRef | null;
  /** Every feed event about this dinosaur, applied or rejected, in replay order. */
  eventIndexes: number[];
}

export interface ZoneHistory {
  zone: ZoneId;
  /** Maintenance passes, oldest first. */
  maintenance: EventRef[];
  /** Every time a dinosaur moved into this zone, oldest first. */
  arrivals: { dinoId: number; ref: EventRef }[];
}

export interface ReplayResult {
  received: number;
  /** Indexes of events that were applied, in replay order. */
  appliedIndexes: number[];
  /** All flags from parsing and replaying, sorted by event index. */
  flags: Flag[];
  dinos: DinoState[];
  zones: Map<ZoneId, ZoneHistory>;
}

/**
 * Tiebreak for events with the same timestamp. A dinosaur must be added before
 * it can move, and removed only after everything else at that moment.
 * The feed is newest first, so without this, simply reversing it would replay
 * McGroggity's move to B7 before he was ever added.
 */
const KIND_ORDER: Record<FeedEvent["kind"], number> = {
  dino_added: 0,
  dino_location_updated: 1,
  dino_fed: 2,
  maintenance_performed: 3,
  dino_removed: 4,
};

type LostLocationFlag = Flag & { dinoId: number };

type Step =
  | { type: "event"; event: FeedEvent; sortAt: number; order: number; index: number }
  | { type: "lost_location"; flag: LostLocationFlag; sortAt: number; order: number; index: number };

/**
 * Replays the parsed events in time order and builds the state of every
 * dinosaur and zone. It does not look at the clock: deciding what is safe
 * "now" is the evaluate step's job.
 *
 * @param parsed   the output of parseFeed
 * @param rawItems the original feed items, so replay flags can show the evidence
 */
export function replay(parsed: ParseResult, rawItems: unknown[]): ReplayResult {
  const flags: Flag[] = [...parsed.flags];
  const appliedIndexes: number[] = [];
  const dinos = new Map<number, DinoState>();
  const zones = new Map<ZoneId, ZoneHistory>();

  const addFlag = (
    severity: Flag["severity"],
    code: FlagCode,
    message: string,
    index: number,
    kind: string,
    dinoId?: number,
  ) => flags.push({ index, severity, code, message, kind, dinoId, raw: rawItems[index] });

  const zoneHistory = (zone: ZoneId): ZoneHistory => {
    let history = zones.get(zone);
    if (!history) {
      history = { zone, maintenance: [], arrivals: [] };
      zones.set(zone, history);
    }
    return history;
  };

  /** Finds a dinosaur, or creates an unidentified one if the feed never added it. */
  const findDino = (dinoId: number, ref: EventRef, kind: string): DinoState => {
    const existing = dinos.get(dinoId);
    if (existing) return existing;
    addFlag(
      "warning",
      "UNKNOWN_DINO",
      `Dinosaur ${dinoId} was never (validly) added, so its diet and digestion time are unknown`,
      ref.index,
      kind,
      dinoId,
    );
    const created: DinoState = {
      id: dinoId,
      profile: null,
      firstSeen: ref,
      removedBy: null,
      location: { status: "never_reported" },
      lastFed: null,
      eventIndexes: [],
    };
    dinos.set(dinoId, created);
    return created;
  };

  /**
   * An event about a removed dinosaur means the feed thinks it's still around.
   * Ignoring it could hide a carnivore, so treat the dinosaur as back in the park.
   */
  const checkNotRemoved = (dino: DinoState, index: number, kind: string) => {
    if (!dino.removedBy) return;
    addFlag(
      "warning",
      "EVENT_AFTER_REMOVAL",
      `Dinosaur ${dino.id} was removed by event #${dino.removedBy.index}, but this later event refers to it; treating it as back in the park`,
      index,
      kind,
      dino.id,
    );
    dino.removedBy = null;
  };

  const steps: Step[] = [
    ...parsed.events.map(
      (event): Step => ({
        type: "event",
        event,
        sortAt: event.at,
        order: KIND_ORDER[event.kind],
        index: event.index,
      }),
    ),
    ...parsed.flags.filter(isLostLocation).map(
      (flag): Step => ({
        type: "lost_location",
        flag,
        sortAt: peekTime(flag.raw),
        order: KIND_ORDER.dino_location_updated,
        index: flag.index,
      }),
    ),
  ];

  // Oldest first, then kind order, then original feed position.
  // (Infinity - Infinity is NaN, which is falsy, so ties on an unreadable time fall through.)
  steps.sort((a, b) => a.sortAt - b.sortAt || a.order - b.order || a.index - b.index);

  for (const step of steps) {
    if (step.type === "lost_location") {
      const { flag } = step;
      const dino = dinos.get(flag.dinoId);
      // If we have never seen this dinosaur there is no old zone to distrust.
      // The rejected flag itself still shows in the flags list.
      if (dino) {
        checkNotRemoved(dino, flag.index, "dino_location_updated");
        dino.location = { status: "unknown", becauseOfEvent: flag.index, message: flag.message };
        dino.eventIndexes.push(flag.index);
      }
      continue;
    }

    const { event } = step;
    const ref: EventRef = { index: event.index, time: event.time, at: event.at };

    switch (event.kind) {
      case "dino_added": {
        const existing = dinos.get(event.dinoId);
        if (existing?.profile && !existing.removedBy) {
          addFlag(
            "rejected",
            "DUPLICATE_ADD",
            `Dinosaur ${event.dinoId} was already added by event #${existing.profile.addedBy.index} and is still in the park`,
            event.index,
            event.kind,
            event.dinoId,
          );
          existing.eventIndexes.push(event.index);
          continue; // not applied
        }
        const dino: DinoState = existing ?? {
          id: event.dinoId,
          profile: null,
          firstSeen: ref,
          removedBy: null,
          location: { status: "never_reported" },
          lastFed: null,
          eventIndexes: [],
        };
        dino.profile = {
          name: event.name,
          species: event.species,
          herbivore: event.herbivore,
          digestionHours: event.digestionHours,
          addedBy: ref,
        };
        dino.removedBy = null;
        dino.eventIndexes.push(event.index);
        dinos.set(dino.id, dino);
        break;
      }

      case "dino_location_updated": {
        const dino = findDino(event.dinoId, ref, event.kind);
        checkNotRemoved(dino, event.index, event.kind);
        dino.location = { status: "in_zone", zone: event.zone, since: ref };
        dino.eventIndexes.push(event.index);
        zoneHistory(event.zone).arrivals.push({ dinoId: dino.id, ref });
        break;
      }

      case "dino_fed": {
        const dino = findDino(event.dinoId, ref, event.kind);
        checkNotRemoved(dino, event.index, event.kind);
        dino.lastFed = ref;
        dino.eventIndexes.push(event.index);
        break;
      }

      case "dino_removed": {
        const dino = findDino(event.dinoId, ref, event.kind);
        dino.removedBy = ref;
        dino.eventIndexes.push(event.index);
        break;
      }

      case "maintenance_performed":
        zoneHistory(event.zone).maintenance.push(ref);
        break;
    }

    appliedIndexes.push(event.index);
  }

  flags.sort((a, b) => a.index - b.index);

  return {
    received: parsed.received,
    appliedIndexes,
    flags,
    dinos: [...dinos.values()].sort((a, b) => a.id - b.id),
    zones,
  };
}

/**
 * A rejected location update for a known dinosaur means its last zone is stale.
 * Events for another park are left out: they say nothing about our animals.
 */
function isLostLocation(flag: Flag): flag is LostLocationFlag {
  return (
    flag.severity === "rejected" &&
    flag.kind === "dino_location_updated" &&
    flag.code !== "WRONG_PARK" &&
    flag.dinoId !== undefined
  );
}

/** The time of a rejected event, if readable. Unreadable times sort last (treated as most recent). */
function peekTime(raw: unknown): number {
  if (typeof raw === "object" && raw !== null && "time" in raw && typeof raw.time === "string") {
    const at = Date.parse(raw.time);
    if (!Number.isNaN(at)) return at;
  }
  return Number.POSITIVE_INFINITY;
}